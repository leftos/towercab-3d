use super::*;

#[test]
fn session_change_clears_subscriptions_on_subscribing_and_waiting() {
    for new_state in [
        SessionState::Subscribing,
        SessionState::WaitingForSession,
        SessionState::Disconnected,
    ] {
        let mut status = subscribed_status(&["OAK"]);
        assert!(
            apply_session_change(&mut status, new_state),
            "{new_state:?}"
        );
        assert_eq!(status.state, new_state);
        assert!(status.subscribed_facilities.is_empty(), "{new_state:?}");
    }
    for new_state in [SessionState::Connected, SessionState::JoiningSession] {
        let mut status = subscribed_status(&["OAK"]);
        assert!(
            !apply_session_change(&mut status, new_state),
            "{new_state:?}"
        );
        assert_eq!(status.subscribed_facilities, vec!["OAK".to_string()]);
    }
}

#[test]
fn stale_token_or_own_disconnect_sets_no_error() {
    let cases = [
        (SubscribeFailure::StaleSession, false),
        (SubscribeFailure::StaleSession, true),
        (SubscribeFailure::Failed, true),
        (SubscribeFailure::NotConnected, true),
    ];
    for (failure, disconnecting) in cases {
        let mut status = subscribed_status(&["OAK"]);
        let settled = settle_subscribe_failure(&mut status, failure, disconnecting, "boom");
        assert_eq!(
            settled,
            SubscribeOutcome::Ignore,
            "{failure:?}, disconnecting {disconnecting}"
        );
        assert_eq!(
            status.error, None,
            "{failure:?}, disconnecting {disconnecting}"
        );
    }

    let mut status = subscribed_status(&["OAK"]);
    let settled = settle_subscribe_failure(&mut status, SubscribeFailure::Failed, false, "boom");
    assert_eq!(settled, SubscribeOutcome::ShowError);
    assert_eq!(status.error, Some("boom".to_string()));
}

#[test]
fn not_connected_after_forced_end_keeps_the_kick_reason() {
    let mut status = subscribed_status(&["OAK"]);
    status.last_session_end = session_end("Removed from the room", true);
    apply_session_change(&mut status, SessionState::Disconnected);
    assert!(apply_forced_end_error(
        &mut status,
        Some("Removed from the room".to_string())
    ));

    let settled = settle_subscribe_failure(
        &mut status,
        SubscribeFailure::NotConnected,
        false,
        "Not connected",
    );

    assert_eq!(settled, SubscribeOutcome::Ignore);
    assert_eq!(status.error, Some("Removed from the room".to_string()));
}

#[test]
fn forcible_end_reason_kept_until_next_connect() {
    let mut status = subscribed_status(&["OAK"]);
    status.last_session_end = session_end("Removed from the room", true);
    apply_session_change(&mut status, SessionState::Disconnected);
    assert!(apply_forced_end_error(
        &mut status,
        Some("Removed from the room".to_string())
    ));

    apply_session_change(&mut status, SessionState::WaitingForSession);
    apply_session_change(&mut status, SessionState::Subscribing);
    assert_eq!(
        status.last_session_end,
        session_end("Removed from the room", true)
    );

    apply_connect_state(&mut status, SessionState::Connecting, None);
    assert_eq!(status.last_session_end, None);
    assert_eq!(status.error, None);
    assert!(!apply_forced_end_error(
        &mut status,
        Some("Removed from the room".to_string())
    ));
    assert_eq!(status.error, None);
}

#[test]
fn forced_end_error_needs_a_forcible_end_and_a_reason() {
    let mut status = subscribed_status(&[]);
    status.last_session_end = session_end("Room closed", false);
    assert!(!apply_forced_end_error(
        &mut status,
        Some("Room closed".to_string())
    ));
    status.last_session_end = session_end("Removed from the room", true);
    assert!(!apply_forced_end_error(&mut status, None));
    assert_eq!(status.error, None);
}

#[test]
fn room_end_reason_cleared_on_next_subscribing() {
    let mut status = subscribed_status(&["OAK"]);
    status.last_session_end = session_end("Room closed", false);
    status.error = Some("SignalR connection error: join refused".to_string());

    apply_session_change(&mut status, SessionState::WaitingForSession);
    assert_eq!(status.last_session_end, session_end("Room closed", false));

    apply_session_change(&mut status, SessionState::Subscribing);
    assert_eq!(status.last_session_end, None);
    assert_eq!(status.error, None);
}

#[test]
fn connect_failure_keeps_its_error() {
    let mut status = subscribed_status(&[]);
    apply_connect_state(
        &mut status,
        SessionState::Disconnected,
        Some("boom".to_string()),
    );
    assert_eq!(status.error, Some("boom".to_string()));
    apply_connect_state(&mut status, SessionState::Subscribing, None);
    assert_eq!(status.error, Some("boom".to_string()));
}

#[test]
fn session_change_announces_the_state_before_the_cleared_subscriptions() {
    // The frontend clears its session airports and raises the follow on the state, so
    // the subscribe effects the cleared list re-runs find nothing of the old session
    assert_eq!(
        session_change_events(SessionState::Subscribing, Some(3), true),
        vec![state_event(SessionState::Subscribing, Some(3)), cleared()]
    );
    assert_eq!(
        session_change_events(SessionState::Disconnected, None, true),
        vec![state_event(SessionState::Disconnected, None), cleared()]
    );
    assert_eq!(
        session_change_events(SessionState::Connected, Some(3), false),
        vec![state_event(SessionState::Connected, Some(3))]
    );
}

#[test]
fn state_change_reaches_the_frontend_with_its_session_serial() {
    let change = StateChange {
        state: SessionState::WaitingForSession,
        session_serial: None,
    };
    assert_eq!(
        serde_json::to_value(change).unwrap(),
        serde_json::json!({ "state": "waitingForSession", "sessionSerial": null })
    );
    let mut cell = StatusCell::<u64>::default();
    let serial = join(&mut cell, 7);
    let json = serde_json::to_value(cell.reported()).unwrap();
    assert_eq!(json["sessionSerial"], serial);
    assert_eq!(json["sessionKind"], "crc");
}

#[test]
fn session_kind_reaches_the_frontend_as_crc_room_or_null() {
    let mut status = subscribed_status(&["OAK"]);
    let json = serde_json::to_value(&status).unwrap();
    assert_eq!(json["sessionKind"], serde_json::Value::Null);

    status.session_kind = Some(SessionKind::Room);
    let json = serde_json::to_value(&status).unwrap();
    assert_eq!(json["sessionKind"], "room");

    status.session_kind = Some(SessionKind::Crc);
    let json = serde_json::to_value(&status).unwrap();
    assert_eq!(json["sessionKind"], "crc");
}

#[test]
fn session_kind_cleared_whenever_the_session_changes() {
    for new_state in [
        SessionState::Subscribing,
        SessionState::WaitingForSession,
        SessionState::Disconnected,
    ] {
        let mut status = subscribed_status(&["OAK"]);
        let mut cell = SessionCell::<u64>::default();
        cell.join(7, SessionKind::Room);
        apply_session_change_with_cell(&mut status, &mut cell, new_state);
        assert_eq!(cell.kind(), None, "{new_state:?}");
    }
    for new_state in [SessionState::Connected, SessionState::JoiningSession] {
        let mut status = subscribed_status(&["OAK"]);
        let mut cell = SessionCell::<u64>::default();
        cell.join(7, SessionKind::Room);
        apply_session_change_with_cell(&mut status, &mut cell, new_state);
        assert_eq!(cell.kind(), Some(SessionKind::Room), "{new_state:?}");
    }
}

/// Write what a connect's result writes (`connect_result_write`) into `status`.
fn write_connect_result(status: &mut VnasStatus, outcome: ConnectOutcome) {
    if let Some((new_state, error)) = connect_result_write(outcome) {
        apply_connect_state(status, new_state, error);
    }
}

#[test]
fn connect_result_never_writes_over_connected() {
    // The forwarder applied the join and the subscribe before the connect returned.
    let mut status = subscribed_status(&[]);
    status.state = SessionState::Connecting;
    apply_session_change(&mut status, SessionState::Subscribing);
    apply_session_change(&mut status, SessionState::Connected);
    write_connect_result(&mut status, ConnectOutcome::Connected);
    assert_eq!(status.state, SessionState::Connected);

    // The connect returned between the join and the subscribe.
    let mut status = subscribed_status(&[]);
    status.state = SessionState::Connecting;
    apply_session_change(&mut status, SessionState::Subscribing);
    write_connect_result(&mut status, ConnectOutcome::Connected);
    apply_session_change(&mut status, SessionState::Connected);
    assert_eq!(status.state, SessionState::Connected);
}

#[test]
fn connect_result_writes_only_a_failure() {
    assert_eq!(connect_result_write(ConnectOutcome::Cancelled), None);
    assert_eq!(
        connect_result_write(ConnectOutcome::Failed("boom".to_string())),
        Some((SessionState::Disconnected, Some("boom".to_string())))
    );
}
