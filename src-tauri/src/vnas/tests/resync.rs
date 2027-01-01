use super::*;

#[tokio::test]
async fn lag_applies_retained_events_then_resyncs_once_then_continues() {
    let (tx, events) = tokio::sync::broadcast::channel::<u32>(2);
    for event in 0..5 {
        tx.send(event).expect("send");
    }
    let log = std::sync::Arc::new(parking_lot::Mutex::new(Vec::<String>::new()));
    let handled = std::sync::Arc::clone(&log);
    let resynced = std::sync::Arc::clone(&log);
    // The re-sync sends one more event and drops the last sender, so the forwarder
    // returns once it has applied that event.
    let mut late = Some(tx);
    let forwarder = forward_events(
        events,
        move |event| handled.lock().push(format!("event {event}")),
        move || {
            let log = std::sync::Arc::clone(&resynced);
            let sender = late.take();
            async move {
                log.lock().push("resync".to_string());
                if let Some(sender) = sender {
                    sender
                        .send(5)
                        .expect("the forwarder should still be receiving");
                }
            }
        },
    );

    tokio::time::timeout(std::time::Duration::from_secs(10), forwarder)
        .await
        .expect("the forwarder hung instead of returning once the sender was dropped");

    assert_eq!(
        *log.lock(),
        ["event 3", "event 4", "resync", "event 5"].map(String::from)
    );
}

#[test]
fn resync_rejoins_when_the_crate_joined_another_session() {
    let resync = resync_action(
        SessionState::Connected,
        Some(7_u64),
        SessionState::Subscribing,
        Some((8, SessionKind::Room)),
        None,
    );
    let join = ResyncChange::Join {
        token: 8,
        kind: SessionKind::Room,
    };
    assert_eq!(resync.change, join);
    assert_eq!(resync.forced_end, None);
}

#[test]
fn resync_drops_the_session_the_crate_no_longer_has() {
    let resync = resync_action(
        SessionState::Connected,
        Some(7_u64),
        SessionState::WaitingForSession,
        None,
        None,
    );
    let end = ResyncChange::End(SessionState::WaitingForSession);
    assert_eq!(resync.change, end);
}

#[test]
fn resync_never_moves_the_same_session_backwards() {
    let joined = Some((7_u64, SessionKind::Crc));
    let behind = resync_action(
        SessionState::Connected,
        Some(7),
        SessionState::Subscribing,
        joined,
        None,
    );
    assert_eq!(behind.change, ResyncChange::Keep);

    let ahead = resync_action(
        SessionState::Subscribing,
        Some(7),
        SessionState::Connected,
        joined,
        None,
    );
    assert_eq!(ahead.change, ResyncChange::Advance(SessionState::Connected));
}

#[test]
fn resync_restores_a_missed_kick_reason() {
    let reason = "Removed from the room".to_string();
    let resync = resync_action(
        SessionState::Connected,
        Some(7_u64),
        SessionState::Disconnected,
        None,
        Some(reason.clone()),
    );
    let end = ResyncChange::End(SessionState::Disconnected);
    assert_eq!(resync.change, end);
    assert_eq!(resync.forced_end, Some(reason));
}

#[test]
fn resync_to_a_new_session_clears_the_old_one_and_stores_the_new_one() {
    let (mut cell, old_generation) = cell_in_session(SessionState::Connected, &["KOAK"]);
    let resync = resync_action(
        cell.status.state,
        cell.session.token(),
        SessionState::Subscribing,
        Some((8, SessionKind::Room)),
        None,
    );

    let writes = cell.apply_resync(resync);

    assert!(cell.status.subscribed_facilities.is_empty());
    assert!(cell.pending_subscribes.is_empty());
    assert_eq!(cell.status.state, SessionState::Subscribing);
    assert_eq!(cell.session.token(), Some(8));
    assert_eq!(cell.session.kind(), Some(SessionKind::Room));
    let generation = writes
        .joined_generation
        .expect("the new session's generation");
    let airports = vec!["OAK".to_string()];
    assert!(!cell
        .session
        .store_airports_of_session(old_generation, 8, airports.clone()));
    assert!(cell
        .session
        .store_airports_of_session(generation, 8, airports));
    let joined = state_event(SessionState::Subscribing, Some(generation));
    assert_eq!(writes.events, vec![joined, cleared()]);
}

#[test]
fn resync_within_the_same_session_never_moves_backwards() {
    let joined = Some((7_u64, SessionKind::Crc));
    let (mut cell, _) = cell_in_session(SessionState::Connected, &["KOAK"]);
    let behind = resync_action(
        cell.status.state,
        cell.session.token(),
        SessionState::Subscribing,
        joined,
        None,
    );

    let writes = cell.apply_resync(behind);

    assert_eq!(cell.status.state, SessionState::Connected);
    assert_eq!(cell.status.subscribed_facilities, ["KOAK".to_string()]);
    assert!(writes.events.is_empty());

    let (mut cell, serial) = cell_in_session(SessionState::Subscribing, &["KOAK"]);
    let ahead = resync_action(
        cell.status.state,
        cell.session.token(),
        SessionState::Connected,
        joined,
        None,
    );

    let writes = cell.apply_resync(ahead);

    assert_eq!(cell.status.state, SessionState::Connected);
    assert_eq!(cell.status.subscribed_facilities, ["KOAK".to_string()]);
    assert_eq!(cell.session.token(), Some(7));
    assert_eq!(
        writes.events,
        vec![state_event(SessionState::Connected, Some(serial))]
    );
}

#[test]
fn resync_shows_a_forced_end_reason_once() {
    let reason = "Removed from the room".to_string();
    let (mut cell, _) = cell_in_session(SessionState::Connected, &["KOAK"]);
    let kicked = |cell: &StatusCell<u64>| {
        resync_action(
            cell.status.state,
            cell.session.token(),
            SessionState::Disconnected,
            None,
            Some(reason.clone()),
        )
    };

    let first = cell.apply_resync(kicked(&cell));

    let shown = StatusEvent::Error(reason.clone());
    assert!(first.events.contains(&shown));
    assert_eq!(cell.status.error, Some(reason.clone()));
    assert_eq!(cell.status.last_session_end, session_end(&reason, true));

    let second = cell.apply_resync(kicked(&cell));

    assert!(second.events.is_empty());
    assert_eq!(cell.status.error, Some(reason.clone()));
}

#[test]
fn dropping_change_clears_session_facilities() {
    for (new_state, kept) in [
        (SessionState::Connected, true),
        (SessionState::WaitingForSession, false),
        (SessionState::Disconnected, false),
    ] {
        let (mut cell, generation) = cell_in_session(SessionState::Subscribing, &[]);
        assert!(cell
            .session
            .store_airports(generation, vec!["OAK".to_string()]));

        cell.apply_session_state(new_state);

        assert_eq!(!cell.session.airports().is_empty(), kept, "{new_state:?}");
    }
}

#[test]
fn resync_rule_for_every_service_state() {
    let action = |host: SessionState, held: Option<u64>, service, session: Option<u64>| {
        let session = session.map(|token| (token, SessionKind::Room));
        resync_action(host, held, service, session, None).change
    };
    let joined = |token| ResyncChange::Join {
        token,
        kind: SessionKind::Room,
    };
    let torn = [SessionState::Subscribing, SessionState::Connected];
    for service in ALL_STATES {
        // A session the host does not hold is joined, whatever state was read
        for host in ALL_STATES {
            assert_eq!(action(host, None, service, Some(8)), joined(8));
            assert_eq!(action(host, Some(7), service, Some(8)), joined(8));
        }

        // The same session only moves on to Connected
        let ahead = if service == SessionState::Connected {
            ResyncChange::Advance(SessionState::Connected)
        } else {
            ResyncChange::Keep
        };
        let subscribing = SessionState::Subscribing;
        assert_eq!(action(subscribing, Some(7), service, Some(7)), ahead);
        let connected = SessionState::Connected;
        let same = action(connected, Some(7), service, Some(7));
        assert_eq!(same, ResyncChange::Keep, "{service:?}");

        // No service session: a torn read or an unchanged state writes nothing
        for host in ALL_STATES {
            let ended = if torn.contains(&service) {
                ResyncChange::Keep
            } else {
                ResyncChange::End(service)
            };
            assert_eq!(action(host, Some(7), service, None), ended);
            let without = if host == service {
                ResyncChange::Keep
            } else {
                ended
            };
            assert_eq!(action(host, None, service, None), without);
        }
    }
}

#[test]
fn resync_to_a_state_that_clears_nothing_still_drops_the_ended_session() {
    let (mut cell, _) = cell_in_session(SessionState::Connected, &["KOAK"]);
    let state = SessionState::JoiningSession;
    let resync = resync_action(cell.status.state, cell.session.token(), state, None, None);

    let writes = cell.apply_resync(resync);

    assert_eq!(writes.events, vec![state_event(state, None), cleared()]);
    assert!(cell.status.subscribed_facilities.is_empty());
    assert!(cell.pending_subscribes.is_empty());
    assert_eq!(cell.session.serial(), None);
}
