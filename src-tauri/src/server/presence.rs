//! The presence WebSocket, which counts connected remote clients and tells them of scenery changes.

use std::sync::atomic::Ordering;
use std::sync::Arc;

use axum::{
    body::Body,
    extract::{
        ws::{Message, WebSocket},
        State, WebSocketUpgrade,
    },
    http::Response,
};
use futures_util::{SinkExt, StreamExt};
use serde::Serialize;
use tauri::Emitter;
use tokio::sync::{broadcast, watch};

use super::{server_stopped, ServerState};

/// WebSocket handler for remote client presence tracking.
///
/// Remote browsers connect to this endpoint when they load the app.
/// The server tracks connected clients and emits events to notify the
/// desktop app UI of changes.
pub(super) async fn presence_websocket_handler(
    ws: WebSocketUpgrade,
    State(state): State<Arc<ServerState>>,
) -> Response<Body> {
    // Subscribe before the upgrade, so no change falls between the response and the relay
    let changes = state.scenery_changes.subscribe();
    let stopped = state.stop_tx.subscribe();
    ws.on_upgrade(move |socket| handle_presence_websocket(socket, state, changes, stopped))
}

/// Handle a presence WebSocket connection
async fn handle_presence_websocket(
    socket: WebSocket,
    state: Arc<ServerState>,
    changes: broadcast::Receiver<String>,
    stopped: watch::Receiver<bool>,
) {
    // Increment connected client count and emit event
    let count = state.connected_clients.fetch_add(1, Ordering::SeqCst) + 1;
    tracing::info!("[Presence] Remote client connected (total: {})", count);
    let _ = state.app_handle.emit("remote-clients-changed", count);

    relay_changes(socket, changes, stopped).await;

    // Decrement connected client count and emit event
    let count = state.connected_clients.fetch_sub(1, Ordering::SeqCst) - 1;
    tracing::info!("[Presence] Remote client disconnected (total: {})", count);
    let _ = state.app_handle.emit("remote-clients-changed", count);
}

/// The notice a browser gets when an airport's official scenery changed.
#[derive(Serialize)]
struct SceneryChangedMessage {
    #[serde(rename = "type")]
    kind: &'static str,
    code: String,
}

/// Relays scenery changes to a presence socket, ignoring what the browser sends.
/// A lagged change receiver and a server stop each end the relay and close the socket.
async fn relay_changes(
    socket: WebSocket,
    mut changes: broadcast::Receiver<String>,
    mut stopped: watch::Receiver<bool>,
) {
    let (mut sender, mut receiver) = socket.split();
    loop {
        tokio::select! {
            message = receiver.next() => match message {
                Some(Ok(Message::Close(_))) | Some(Err(_)) | None => break,
                _ => {} // Ignore other messages
            },
            change = changes.recv() => {
                // A lagged receiver missed changes it cannot name, so the page must reconnect and compare
                let Ok(code) = change else { break };
                let message = SceneryChangedMessage {
                    kind: "scenery_changed",
                    code,
                };
                let Ok(text) = serde_json::to_string(&message) else {
                    break;
                };
                if sender.send(Message::Text(text)).await.is_err() {
                    break;
                }
            }
            _ = server_stopped(&mut stopped) => break,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::SocketAddr;

    use axum::Router;

    use crate::server::test_support::{serve_on_loopback, RelayClient};

    const SOCKET_PATH: &str = "/api/presence";

    /// The channel state a test relay serves from.
    #[derive(Clone)]
    struct RelayState {
        changes: broadcast::Sender<String>,
        stopped: watch::Sender<bool>,
        /// A receiver to serve the next connection from, in place of a fresh subscription.
        waiting: Arc<std::sync::Mutex<Option<broadcast::Receiver<String>>>>,
    }

    impl RelayState {
        fn new(capacity: usize) -> Self {
            let (changes, _) = broadcast::channel(capacity);
            let (stopped, _) = watch::channel(false);
            Self {
                changes,
                stopped,
                waiting: Arc::default(),
            }
        }
    }

    /// Serves one presence socket with `relay_changes`, as the route does.
    async fn relay_test_handler(
        ws: WebSocketUpgrade,
        State(state): State<RelayState>,
    ) -> Response<Body> {
        let waiting = state
            .waiting
            .lock()
            .expect("lock the waiting receiver")
            .take();
        let changes = waiting.unwrap_or_else(|| state.changes.subscribe());
        let stopped = state.stopped.subscribe();
        ws.on_upgrade(move |socket| relay_changes(socket, changes, stopped))
    }

    /// Serves `relay_test_handler` on a free loopback port.
    async fn start_relay(state: RelayState) -> (SocketAddr, tokio::task::JoinHandle<()>) {
        let app = Router::new()
            .route(SOCKET_PATH, axum::routing::get(relay_test_handler))
            .with_state(state);
        serve_on_loopback(app).await
    }

    #[tokio::test]
    async fn presence_change_is_sent_as_the_typed_frame_and_ignores_client_messages() {
        let state = RelayState::new(16);
        let (addr, task) = start_relay(state.clone()).await;
        let mut client = RelayClient::connect(addr, SOCKET_PATH).await;
        client
            .send_text(r#"{"action":"set_airport","icao":"KSFO"}"#)
            .await;

        state
            .changes
            .send("KSFO".to_string())
            .expect("a subscriber");

        let (opcode, payload) = client.next_frame().await.expect("a frame");
        assert_eq!(opcode, 0x1, "a text frame");
        assert_eq!(
            String::from_utf8(payload).expect("UTF-8"),
            r#"{"type":"scenery_changed","code":"KSFO"}"#
        );
        task.abort();
    }

    #[tokio::test]
    async fn presence_lagged_receiver_gets_its_socket_closed() {
        let state = RelayState::new(16);
        let lagged = state.changes.subscribe();
        for number in 0..17 {
            state
                .changes
                .send(format!("K{number:03}"))
                .expect("a subscriber");
        }
        *state.waiting.lock().expect("lock the waiting receiver") = Some(lagged);
        let (addr, task) = start_relay(state.clone()).await;

        let mut client = RelayClient::connect(addr, SOCKET_PATH).await;
        client.expect_closed().await;
        task.abort();
    }

    #[tokio::test]
    async fn presence_server_stop_closes_the_socket() {
        let state = RelayState::new(16);
        let (addr, task) = start_relay(state.clone()).await;
        let mut client = RelayClient::connect(addr, SOCKET_PATH).await;

        state.stopped.send_replace(true);
        client.expect_closed().await;
        task.abort();
    }

    #[tokio::test]
    async fn presence_socket_that_subscribes_after_the_stop_is_closed() {
        let state = RelayState::new(16);
        state.stopped.send_replace(true);
        let (addr, task) = start_relay(state).await;
        let mut client = RelayClient::connect(addr, SOCKET_PATH).await;
        client.expect_closed().await;
        task.abort();
    }
}
