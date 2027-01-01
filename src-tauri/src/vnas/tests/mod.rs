mod browser_news;
mod cells;
mod model;
mod resync;
mod sign_in;
mod status_rules;
mod subscribe;

use super::cells::*;
use super::status_rules::*;
use super::types::*;

fn subscribed_status(facilities: &[&str]) -> VnasStatus {
    VnasStatus {
        state: SessionState::Connected,
        subscribed_facilities: facilities.iter().map(|f| f.to_string()).collect(),
        error: None,
        ..VnasStatus::default()
    }
}

fn state_event(state: SessionState, session_serial: Option<u64>) -> StatusEvent {
    StatusEvent::State(StateChange {
        state,
        session_serial,
    })
}

fn cleared() -> StatusEvent {
    StatusEvent::Subscriptions(Vec::new())
}

/// Join session `token` and return its serial.
fn join(cell: &mut StatusCell<u64>, token: u64) -> u64 {
    let joined = cell.apply_join(token, SessionKind::Crc);
    joined.expect("a new session joins").generation
}

fn session_end(reason: &str, forcible: bool) -> Option<SessionEndInfo> {
    Some(SessionEndInfo {
        reason: reason.to_string(),
        forcible,
    })
}

/// A status cell in `state` holding session 7, with `facilities` subscribed and a
/// subscribe for KSFO in flight; also returns the generation session 7 was joined under.
fn cell_in_session(state: SessionState, facilities: &[&str]) -> (StatusCell<u64>, u64) {
    let mut cell = StatusCell::<u64> {
        status: VnasStatus {
            state,
            ..subscribed_status(facilities)
        },
        ..StatusCell::default()
    };
    let generation = cell.session.join(7, SessionKind::Crc);
    cell.pending_subscribes.insert("KSFO".to_string(), 1);
    (cell, generation)
}

/// A cell in session 7, `Connected`, nothing subscribed or in flight; also its serial.
fn connected_cell() -> (StatusCell<u64>, u64) {
    let mut cell = StatusCell::<u64>::default();
    let serial = join(&mut cell, 7);
    cell.apply_session_state(SessionState::Connected);
    (cell, serial)
}

fn claim(cell: &mut StatusCell<u64>, serial: u64, facility_id: &str) -> SubscribeClaim<u64> {
    cell.claim_subscribe(Some(serial), facility_id)
        .expect("facility should be claimable")
}

fn list(facilities: &[&str]) -> Vec<StatusEvent> {
    vec![StatusEvent::Subscriptions(
        facilities.iter().map(|f| f.to_string()).collect(),
    )]
}

const ALL_STATES: [SessionState; 7] = [
    SessionState::Disconnected,
    SessionState::Authenticating,
    SessionState::Connecting,
    SessionState::JoiningSession,
    SessionState::WaitingForSession,
    SessionState::Subscribing,
    SessionState::Connected,
];
