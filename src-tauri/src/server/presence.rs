//! The presence WebSocket, which counts connected remote clients and tells them of scenery changes
//! and of saved airport data.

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
use futures_util::{stream::SplitSink, SinkExt, StreamExt};
use serde::Serialize;
use tauri::Emitter;
use tokio::sync::{
    broadcast::{self, error::RecvError},
    watch,
};

use super::{server_stopped, ServerState};
use crate::settings::news;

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
    let airport_news = news::subscribe();
    let stopped = state.stop_tx.subscribe();
    ws.on_upgrade(move |socket| {
        handle_presence_websocket(socket, state, changes, airport_news, stopped)
    })
}

/// Handle a presence WebSocket connection
async fn handle_presence_websocket(
    socket: WebSocket,
    state: Arc<ServerState>,
    changes: broadcast::Receiver<String>,
    airport_news: broadcast::Receiver<()>,
    stopped: watch::Receiver<bool>,
) {
    // Increment connected client count and emit event
    let count = state.connected_clients.fetch_add(1, Ordering::SeqCst) + 1;
    tracing::info!("[Presence] Remote client connected (total: {})", count);
    let _ = state.app_handle.emit("remote-clients-changed", count);

    relay_changes(socket, changes, airport_news, stopped).await;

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

/// The notice a browser gets when a page saved airport data. It names nothing, so the browser reads
/// the settings again.
#[derive(Serialize)]
struct AirportsChangedMessage {
    #[serde(rename = "type")]
    kind: &'static str,
}

/// Sends `notice` as a JSON text frame, and returns whether the socket took it.
async fn send_notice(sender: &mut SplitSink<WebSocket, Message>, notice: &impl Serialize) -> bool {
    let Ok(text) = serde_json::to_string(notice) else {
        return false;
    };
    sender.send(Message::Text(text)).await.is_ok()
}

/// Relays scenery changes and airport news to a presence socket, ignoring what the browser sends.
/// A lagged change receiver and a server stop each end the relay and close the socket; lagged
/// airport news is sent as one notice.
async fn relay_changes(
    socket: WebSocket,
    mut changes: broadcast::Receiver<String>,
    mut airport_news: broadcast::Receiver<()>,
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
                if !send_notice(&mut sender, &message).await {
                    break;
                }
            }
            news = airport_news.recv() => {
                let message = AirportsChangedMessage {
                    kind: "airports_changed",
                };
                if news == Err(RecvError::Closed) || !send_notice(&mut sender, &message).await {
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
        airport_news: broadcast::Sender<()>,
        stopped: watch::Sender<bool>,
        /// A receiver to hear the airport news of the next connection with.
        waiting_news: Arc<std::sync::Mutex<Option<broadcast::Receiver<()>>>>,
        /// A receiver to serve the next connection from, in place of a fresh subscription.
        waiting: Arc<std::sync::Mutex<Option<broadcast::Receiver<String>>>>,
    }

    impl RelayState {
        fn new(capacity: usize) -> Self {
            let (changes, _) = broadcast::channel(capacity);
            let (airport_news, _) = broadcast::channel(capacity);
            let (stopped, _) = watch::channel(false);
            Self {
                changes,
                airport_news,
                stopped,
                waiting_news: Arc::default(),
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
        let waiting_news = state
            .waiting_news
            .lock()
            .expect("lock the waiting news")
            .take();
        let airport_news = waiting_news.unwrap_or_else(|| state.airport_news.subscribe());
        let stopped = state.stopped.subscribe();
        ws.on_upgrade(move |socket| relay_changes(socket, changes, airport_news, stopped))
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

    /// The next frame, which has to be text.
    async fn next_text(client: &mut RelayClient) -> String {
        let (opcode, payload) = client.next_frame().await.expect("a frame");
        assert_eq!(opcode, 0x1, "a text frame");
        String::from_utf8(payload).expect("UTF-8")
    }

    #[tokio::test]
    async fn airport_news_is_sent_as_the_typed_frame() {
        let state = RelayState::new(16);
        let (addr, task) = start_relay(state.clone()).await;
        let mut client = RelayClient::connect(addr, SOCKET_PATH).await;

        state.airport_news.send(()).expect("a subscriber");

        let text = next_text(&mut client).await;
        assert_eq!(text, r#"{"type":"airports_changed"}"#);
        task.abort();
    }

    #[tokio::test]
    async fn lagged_airport_news_is_sent_once() {
        let state = RelayState::new(1);
        let lagged = state.airport_news.subscribe();
        for _ in 0..5 {
            state.airport_news.send(()).expect("a subscriber");
        }
        *state.waiting_news.lock().expect("lock the waiting news") = Some(lagged);
        let (addr, task) = start_relay(state.clone()).await;
        let mut client = RelayClient::connect(addr, SOCKET_PATH).await;

        // One notice for the four missed, and one for the news the channel still holds
        for _ in 0..2 {
            let text = next_text(&mut client).await;
            assert_eq!(text, r#"{"type":"airports_changed"}"#);
        }
        state
            .changes
            .send("KSFO".to_string())
            .expect("a subscriber");
        let text = next_text(&mut client).await;
        assert_eq!(text, r#"{"type":"scenery_changed","code":"KSFO"}"#);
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
