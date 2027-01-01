use super::*;
use parking_lot::RwLock;

#[test]
fn claim_is_granted_only_for_the_held_session() {
    let mut cell = StatusCell::<u64>::default();
    let refused = |asked, held| Err(ClaimRefusal::OtherSession { asked, held });
    assert_eq!(cell.claim_subscribe(None, "OAK"), refused(None, None));
    assert_eq!(cell.claim_subscribe(Some(0), "OAK"), refused(Some(0), None));

    let old = join(&mut cell, 7);
    let held = join(&mut cell, 8);
    assert_eq!(
        cell.claim_subscribe(Some(old), "OAK"),
        refused(Some(old), Some(held))
    );
    assert_eq!(cell.claim_subscribe(None, "OAK"), refused(None, Some(held)));
    assert!(cell.pending_subscribes.is_empty());

    let granted = claim(&mut cell, held, "OAK");
    assert_eq!(granted.session, 8);
    assert_eq!(granted.epoch, cell.connect_epoch);

    cell.reset_for_disconnect();
    assert_eq!(
        cell.claim_subscribe(Some(held), "OAK"),
        refused(Some(held), None)
    );
}

#[test]
fn remote_claim_needs_the_facility_in_the_held_list() {
    let mut cell = StatusCell::<u64>::default();
    assert_eq!(
        cell.claim_remote_subscribe("OAK"),
        Err(ClaimRefusal::NotOffered)
    );
    join(&mut cell, 7);
    assert!(cell.session.store_airports_of(7, vec!["OAK".to_string()]));

    assert_eq!(
        cell.claim_remote_subscribe("SFO"),
        Err(ClaimRefusal::NotOffered)
    );
    let granted = cell.claim_remote_subscribe("OAK").expect("OAK is offered");
    assert_eq!(granted.session, 7);

    join(&mut cell, 8);
    assert_eq!(
        cell.claim_remote_subscribe("OAK"),
        Err(ClaimRefusal::NotOffered)
    );
}

#[test]
fn a_facility_is_claimed_once() {
    let (mut cell, serial) = connected_cell();
    let oak = claim(&mut cell, serial, "OAK");
    let again = Err(ClaimRefusal::AlreadyClaimed);
    assert_eq!(cell.claim_subscribe(Some(serial), "OAK"), again);
    claim(&mut cell, serial, "SFO");

    assert_eq!(cell.finish_subscribe(&oak), list(&["OAK"]));

    assert_eq!(cell.claim_subscribe(Some(serial), "OAK"), again);
    assert_eq!(cell.status.subscribed_facilities, ["OAK".to_string()]);
}

#[test]
fn unsubscribe_while_pending_wins_and_keeps_the_newer_claim() {
    let (mut cell, serial) = connected_cell();
    let stale = claim(&mut cell, serial, "OAK");
    assert_eq!(cell.remove_facility("OAK"), list(&[]));
    assert!(cell.remove_facility("OAK").is_empty());
    let current = claim(&mut cell, serial, "OAK");

    assert!(!cell.release_claim(&stale));
    assert!(cell.finish_subscribe(&stale).is_empty());
    assert!(cell.status.subscribed_facilities.is_empty());

    assert_eq!(cell.finish_subscribe(&current), list(&["OAK"]));
}

#[test]
fn pending_subscribe_releases_its_claim_on_drop() {
    let (cell, serial) = connected_cell();
    let status = RwLock::new(cell);
    let begin = || {
        let claim = status.write().claim_subscribe(Some(serial), "OAK").ok()?;
        Some(PendingSubscribe::new(&status, claim))
    };
    {
        let _pending = begin().expect("first claim");
        assert!(begin().is_none());
    }

    let pending = begin().expect("claim after release");
    let events = pending.settle(|cell, claim| cell.finish_subscribe(claim));

    assert_eq!(events, list(&["OAK"]));
    assert!(begin().is_none());
}

#[test]
fn session_change_drops_subscriptions_and_subscribes_in_flight() {
    for new_state in [
        SessionState::Subscribing,
        SessionState::WaitingForSession,
        SessionState::Disconnected,
    ] {
        let (mut cell, serial) = connected_cell();
        let oak = claim(&mut cell, serial, "OAK");
        cell.finish_subscribe(&oak);
        let sfo = claim(&mut cell, serial, "SFO");

        let events = cell.apply_session_state(new_state);

        assert_eq!(events, vec![state_event(new_state, None), cleared()]);
        assert!(cell.finish_subscribe(&sfo).is_empty(), "{new_state:?}");
        assert!(cell.status.subscribed_facilities.is_empty());
        assert_eq!(cell.session.token(), None);
    }
}

#[test]
fn other_session_states_keep_subscriptions() {
    let (mut cell, serial) = connected_cell();
    let oak = claim(&mut cell, serial, "OAK");
    cell.finish_subscribe(&oak);

    let events = cell.apply_session_state(SessionState::Connected);

    assert_eq!(
        events,
        vec![state_event(SessionState::Connected, Some(serial))]
    );
    assert_eq!(cell.status.subscribed_facilities, ["OAK".to_string()]);
}

#[test]
fn repeated_join_changes_nothing() {
    let (mut cell, serial) = connected_cell();
    let oak = claim(&mut cell, serial, "OAK");
    cell.finish_subscribe(&oak);
    let sfo = claim(&mut cell, serial, "SFO");

    assert_eq!(cell.apply_join(7, SessionKind::Crc), None);

    assert_eq!(cell.status.state, SessionState::Connected);
    assert_eq!(cell.session.serial(), Some(serial));
    assert_eq!(cell.finish_subscribe(&sfo), list(&["OAK", "SFO"]));
}

#[test]
fn failed_subscribe_shows_its_error_only_while_it_owns_the_facility() {
    let fail = |cell: &mut StatusCell<u64>, claim: &SubscribeClaim<u64>| {
        cell.fail_subscribe(claim, SubscribeFailure::Failed, false, "boom")
    };
    let cancels: [fn(&mut StatusCell<u64>); 4] = [
        |cell| {
            join(cell, 8);
        },
        |cell| {
            cell.apply_session_state(SessionState::WaitingForSession);
        },
        |cell| {
            cell.reset_for_disconnect();
        },
        |cell| {
            cell.remove_facility("OAK");
        },
    ];
    for (case, cancel) in cancels.into_iter().enumerate() {
        let (mut cell, serial) = connected_cell();
        cell.status.error = None;
        let oak = claim(&mut cell, serial, "OAK");

        cancel(&mut cell);

        assert_eq!(fail(&mut cell, &oak), SubscribeOutcome::Ignore, "{case}");
        assert_eq!(cell.status.error, None, "{case}");
    }

    let (mut cell, serial) = connected_cell();
    let oak = claim(&mut cell, serial, "OAK");
    assert_eq!(fail(&mut cell, &oak), SubscribeOutcome::ShowError);
    assert_eq!(cell.status.error, Some("boom".to_string()));
    assert!(cell.claim_subscribe(Some(serial), "OAK").is_ok());
}

#[test]
fn new_service_forgets_the_held_session_and_announces_its_end() {
    let ended = vec![state_event(SessionState::Disconnected, None), cleared()];
    let (mut cell, _) = connected_cell();
    cell.status.last_session_end = session_end("Removed from the room", true);

    assert_eq!(cell.forget_service(), ended);

    assert_eq!(cell.status.state, SessionState::Disconnected);
    assert_eq!(cell.reported().session_kind, None);
    assert_eq!(cell.reported().session_serial, None);
    assert_eq!(cell.status.last_session_end, None);
    assert!(cell.forget_service().is_empty());

    // The OAuth callback only runs while the host is authenticating
    let (mut cell, _) = connected_cell();
    cell.status.state = SessionState::Authenticating;
    assert_eq!(cell.forget_service(), ended);
    assert_eq!(cell.status.state, SessionState::Authenticating);
}

#[test]
fn a_connect_leaves_no_session_behind() {
    let (mut cell, _) = connected_cell();
    cell.status.state = SessionState::Disconnected;

    let started = cell.begin_connect().expect("the connect starts");

    assert_eq!(cell.session.serial(), None);
    assert_eq!(
        started.events,
        vec![
            state_event(SessionState::Disconnected, None),
            cleared(),
            state_event(SessionState::Connecting, None),
        ]
    );
}
