use super::state::VnasState;
use crate::vnas::status_rules::forward_events;
use crate::vnas::types::{SessionState, VnasStatus};
use tokio::sync::broadcast;
use towercab_3d_vnas::VnasEvent;

fn subscribed(state: &VnasState) -> Vec<String> {
    state.status().subscribed_facilities
}

#[tokio::test]
async fn replacing_the_event_forwarder_aborts_the_previous_one() {
    let state = VnasState::new();
    let (alive_tx, alive_rx) = tokio::sync::oneshot::channel::<()>();
    state.replace_event_forwarder(tokio::spawn(async move {
        let _alive = alive_tx;
        std::future::pending::<()>().await;
    }));

    state.replace_event_forwarder(tokio::spawn(std::future::pending::<()>()));

    // The aborted task drops its future, and with it the sender.
    let ended = tokio::time::timeout(std::time::Duration::from_secs(5), alive_rx).await;
    assert!(
        matches!(ended, Ok(Err(_))),
        "previous forwarder still running"
    );
}

#[tokio::test]
async fn event_forwarder_continues_after_lag() {
    let (tx, events) = broadcast::channel(2);
    for i in 0..5 {
        tx.send(VnasEvent::AircraftDisconnected(format!("LAG{i}")))
            .expect("send");
    }
    let (seen_tx, mut seen) = tokio::sync::mpsc::unbounded_channel();
    let forwarder = tokio::spawn(forward_events(
        events,
        move |event| {
            if let VnasEvent::AircraftDisconnected(callsign) = event {
                let _ = seen_tx.send(callsign);
            }
        },
        || async {},
    ));

    let limit = std::time::Duration::from_secs(2);
    for expected in ["LAG3", "LAG4"] {
        let callsign = tokio::time::timeout(limit, seen.recv()).await;
        assert_eq!(callsign, Ok(Some(expected.to_string())));
    }
    tx.send(VnasEvent::AircraftDisconnected("AFTER".to_string()))
        .expect("the forwarder should still be receiving after the lag");
    let callsign = tokio::time::timeout(limit, seen.recv()).await;
    assert_eq!(callsign, Ok(Some("AFTER".to_string())));

    drop(tx);
    tokio::time::timeout(limit, forwarder)
        .await
        .expect("the forwarder should return once the sender is dropped")
        .expect("forwarder task");
}

#[test]
fn update_status_applies_changes() {
    let state = VnasState::new();
    state.set_error(Some("old".to_string()));

    state.update_status(|status| {
        status.subscribed_facilities.push("OAK".to_string());
        status.error = None;
    });

    assert_eq!(subscribed(&state), vec!["OAK".to_string()]);
    assert_eq!(state.status().error, None);
}

#[test]
fn update_status_if_epoch_refuses_after_disconnect_reset() {
    let state = VnasState::new();
    let epoch = state.status.read().connect_epoch;
    let connecting = |status: &mut VnasStatus| status.state = SessionState::Connecting;
    assert!(state.update_status_if_epoch(epoch, connecting));

    state.status.write().reset_for_disconnect();

    assert!(!state.update_status_if_epoch(epoch, connecting));
    assert_eq!(state.status().state, SessionState::Disconnected);
    assert!(state.update_status_if_epoch(state.status.read().connect_epoch, connecting));
}
