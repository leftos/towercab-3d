use super::*;

#[test]
fn session_cell_join_replaces_the_older_session() {
    let mut cell = SessionCell::<u64>::default();
    let before = cell.join(7, SessionKind::Room);
    assert!(cell.store_airports(before, vec!["OAK".to_string()]));

    let after = cell.join(8, SessionKind::Crc);

    assert_eq!(cell.token(), Some(8));
    assert_eq!(cell.kind(), Some(SessionKind::Crc));
    assert!(cell.airports().is_empty());
    assert!(!cell.store_airports(before, vec!["OAK".to_string()]));
    assert_eq!(cell.token(), Some(8));
    assert!(cell.airports().is_empty());
    assert_eq!(after, cell.generation);
}

#[test]
fn session_cell_refuses_airports_from_an_older_generation() {
    let mut cell = SessionCell::<u64>::default();
    let generation = cell.join(7, SessionKind::Crc);

    cell.forget();
    cell.bump();

    assert!(!cell.store_airports(generation, vec!["KOAK".to_string()]));
    assert!(cell.airports().is_empty());
    assert!(cell.store_airports(cell.generation, vec!["KSFO".to_string()]));
    assert_eq!(cell.airports(), ["KSFO".to_string()]);
}

#[test]
fn begin_connect_refuses_a_second_connect() {
    let mut cell = StatusCell::<u64>::default();
    let first = cell
        .begin_connect()
        .expect("the first connect starts")
        .epoch;
    assert_eq!(cell.status.state, SessionState::Connecting);

    assert_eq!(cell.begin_connect(), None);

    assert_eq!(cell.connect_epoch, first);
    assert_eq!(cell.status.state, SessionState::Connecting);
}

#[test]
fn old_epoch_write_is_refused_after_a_newer_connect() {
    let mut cell = StatusCell::<u64>::default();
    let old = cell
        .begin_connect()
        .expect("the first connect starts")
        .epoch;
    let failed = |c: &mut StatusCell<u64>| {
        apply_connect_state(
            &mut c.status,
            SessionState::Disconnected,
            Some("boom".to_string()),
        );
    };
    assert!(cell.if_epoch(old, failed).is_some());
    let new = cell
        .begin_connect()
        .expect("a connect after the failure starts")
        .epoch;

    // The first connect's forwarder, still draining, reports a join.
    let joined = cell.if_epoch(old, |c| c.apply_session_state(SessionState::Subscribing));

    assert_eq!(joined, None);
    assert_eq!(cell.status.state, SessionState::Connecting);
    let joined = cell.if_epoch(new, |c| c.apply_session_state(SessionState::Subscribing));
    assert!(joined.is_some());
    assert_eq!(cell.status.state, SessionState::Subscribing);
}

#[test]
fn old_epoch_write_is_refused_after_disconnect() {
    let mut cell = StatusCell::<u64>::default();
    let epoch = cell.begin_connect().expect("the connect starts").epoch;

    cell.reset_for_disconnect();

    let joined = cell.if_epoch(epoch, |c| c.apply_session_state(SessionState::Subscribing));
    assert_eq!(joined, None);
    assert_eq!(cell.status.state, SessionState::Disconnected);
}

#[test]
fn airports_of_an_older_session_are_not_cached() {
    let mut cell = SessionCell::<u64>::default();
    cell.join(7, SessionKind::Crc);
    cell.join(8, SessionKind::Room);

    assert!(!cell.store_airports_of(7, vec!["KOAK".to_string()]));
    assert!(cell.airports().is_empty());
    assert!(cell.store_airports_of(8, vec!["OAK".to_string()]));
    assert_eq!(cell.airports(), ["OAK".to_string()]);

    cell.end();
    assert!(!cell.store_airports_of(8, vec!["OAK".to_string()]));
    assert!(cell.airports().is_empty());
}

#[test]
fn airports_of_another_session_under_the_same_generation_are_not_cached() {
    let mut cell = SessionCell::<u64>::default();
    let generation = cell.join(7, SessionKind::Crc);

    // The service has joined session 8 already; the host has not applied it yet.
    assert!(!cell.store_airports_of_session(generation, 8, vec!["KSFO".to_string()]));

    assert!(cell.airports().is_empty());
    assert!(cell.store_airports_of_session(generation, 7, vec!["KOAK".to_string()]));
    assert_eq!(cell.airports(), ["KOAK".to_string()]);
}

#[test]
fn session_cell_forget_clears_token_kind_and_airports() {
    let mut cell = SessionCell::<u64>::default();
    let generation = cell.join(7, SessionKind::Room);
    assert!(cell.store_airports(generation, vec!["OAK".to_string()]));

    cell.forget();

    assert_eq!(cell.token(), None);
    assert_eq!(cell.kind(), None);
    assert!(cell.airports().is_empty());
}
