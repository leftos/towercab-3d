use super::*;

/// Begin a sign-in on `cell` and return its epoch.
fn begin_sign_in(cell: &mut StatusCell<u64>) -> u64 {
    cell.begin_sign_in(Environment::Live);
    cell.pending_sign_in().expect("a begun sign-in is pending")
}

#[test]
fn a_replaced_sign_ins_failure_leaves_the_newer_one_pending() {
    let mut cell = StatusCell::<u64>::default();
    let replaced = begin_sign_in(&mut cell);
    let newer = begin_sign_in(&mut cell);

    assert!(!cell.fail_sign_in(replaced, "late".to_string()));

    assert_eq!(cell.pending_sign_in(), Some(newer));
    assert_eq!(cell.status.error, None);
}

#[test]
fn a_cancelled_sign_ins_failure_writes_nothing() {
    let mut cell = StatusCell::<u64>::default();
    let cancelled = begin_sign_in(&mut cell);
    cell.reset_for_disconnect();

    assert!(!cell.fail_sign_in(cancelled, "late".to_string()));

    assert_eq!(cell.status.state, SessionState::Disconnected);
    assert_eq!(cell.status.error, None);
}

#[test]
fn the_pending_sign_ins_failure_disconnects_with_its_error() {
    let mut cell = StatusCell::<u64>::default();
    let pending = begin_sign_in(&mut cell);

    assert!(cell.fail_sign_in(pending, "refused".to_string()));

    assert_eq!(cell.status.state, SessionState::Disconnected);
    assert_eq!(cell.status.error.as_deref(), Some("refused"));
    assert_eq!(cell.pending_sign_in(), None);
}

#[test]
fn a_new_sign_in_shuts_out_the_old_forwarder() {
    let mut cell = StatusCell::<u64>::default();
    let forwarder = cell.begin_connect().expect("the connect starts").epoch;
    join(&mut cell, 7);
    cell.status.error = Some("old".to_string());

    let events = cell.begin_sign_in(Environment::Yaat1);

    let ended = vec![state_event(SessionState::Disconnected, None), cleared()];
    assert_eq!(events, ended);
    let late = cell.if_epoch(forwarder, |c| {
        c.apply_session_state(SessionState::Connected)
    });
    assert_eq!(late, None);
    assert!(cell.pending_sign_in().is_some());
    assert_eq!(cell.session.token(), None);
    assert_eq!(cell.status.environment, Environment::Yaat1);
    assert_eq!(cell.status.error, None);
}

#[test]
fn no_sign_in_is_pending_after_a_disconnect_or_a_connect() {
    let mut cell = StatusCell::<u64>::default();
    assert_eq!(cell.pending_sign_in(), None);

    begin_sign_in(&mut cell);
    cell.reset_for_disconnect();
    assert_eq!(cell.pending_sign_in(), None);

    begin_sign_in(&mut cell);
    cell.begin_connect().expect("the connect starts");
    assert_eq!(cell.pending_sign_in(), None);
}

#[test]
fn an_overtaken_sign_in_finds_a_live_session_only_once_the_newer_one_connects() {
    let mut cell = StatusCell::<u64>::default();
    let overtaken = begin_sign_in(&mut cell);

    cell.reset_for_disconnect();
    assert!(!is_session_live(cell.status.state));

    begin_sign_in(&mut cell);
    assert!(!is_session_live(cell.status.state));

    cell.begin_connect().expect("the newer sign-in connects");
    assert!(!cell.fail_sign_in(overtaken, "late".to_string()));
    assert!(is_session_live(cell.status.state));
    assert_eq!(cell.status.error, None);
}

#[test]
fn a_link_with_no_sign_in_pending_is_refused_unless_a_session_is_live() {
    for state in ALL_STATES {
        let no_session = [SessionState::Disconnected, SessionState::Authenticating];
        assert_eq!(
            is_session_live(state),
            !no_session.contains(&state),
            "{state:?}"
        );
    }
}
