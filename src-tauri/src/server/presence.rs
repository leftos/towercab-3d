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
use tokio::sync::broadcast;

use super::ServerState;

/// WebSocket handler for remote client presence tracking.
///
/// Remote browsers connect to this endpoint when they load the app.
/// The server tracks connected clients and emits events to notify the
/// desktop app UI of changes.
pub(super) async fn presence_websocket_handler(
    ws: WebSocketUpgrade,
    State(state): State<Arc<ServerState>>,
) -> Response<Body> {
    // Subscribe before the upgrade, so no change or stop falls between the response and the relay
    let changes = state.scenery_changes.subscribe();
    let stopped = state.shutdown_tx.subscribe();
    ws.on_upgrade(move |socket| handle_presence_websocket(socket, state, changes, stopped))
}

/// Handle a presence WebSocket connection
async fn handle_presence_websocket(
    socket: WebSocket,
    state: Arc<ServerState>,
    changes: broadcast::Receiver<String>,
    stopped: broadcast::Receiver<()>,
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
    mut stopped: broadcast::Receiver<()>,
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
            _ = stopped.recv() => break,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::SocketAddr;

    use axum::Router;

    use crate::server::test_support::upgrade_request;

    /// Bounds a wait on the relay that only a broken socket reaches.
    const RELAY_GUARD: std::time::Duration = std::time::Duration::from_secs(15);

    /// The channel state a test relay serves from.
    #[derive(Clone)]
    struct RelayState {
        changes: broadcast::Sender<String>,
        stopped: broadcast::Sender<()>,
        /// A receiver to serve the next connection from, in place of a fresh subscription.
        waiting: Arc<std::sync::Mutex<Option<broadcast::Receiver<String>>>>,
    }

    impl RelayState {
        fn new(capacity: usize) -> Self {
            let (changes, _) = broadcast::channel(capacity);
            let (stopped, _) = broadcast::channel(1);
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
            .route("/api/presence", axum::routing::get(relay_test_handler))
            .with_state(state);
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind a free port");
        let addr = listener.local_addr().expect("listener address");
        let service = app.into_make_service_with_connect_info::<SocketAddr>();
        let task = tokio::spawn(async move {
            let _ = axum::serve(listener, service).await;
        });
        (addr, task)
    }

    /// A WebSocket client on a raw socket, so tests read the exact bytes the relay sends.
    struct RelayClient {
        stream: tokio::net::TcpStream,
    }

    impl RelayClient {
        /// Sends a masked text frame, as a browser does.
        async fn send_text(&mut self, text: &str) {
            use tokio::io::AsyncWriteExt;
            let payload = text.as_bytes();
            assert!(payload.len() < 126, "the test frame fits one length byte");
            let mut frame = vec![0x81, 0x80 | payload.len() as u8, 0, 0, 0, 0];
            frame.extend_from_slice(payload);
            self.stream.write_all(&frame).await.expect("send a frame");
            self.stream.flush().await.expect("flush the frame");
        }

        /// The next frame's opcode and payload, or `None` once the server closed the socket.
        async fn next_frame(&mut self) -> Option<(u8, Vec<u8>)> {
            tokio::time::timeout(RELAY_GUARD, read_frame(&mut self.stream))
                .await
                .expect("a frame or a close within the hang guard")
        }

        /// Waits until the server closes the socket; a close frame before the end is fine.
        async fn expect_closed(&mut self) {
            loop {
                match self.next_frame().await {
                    None => return,
                    Some((0x8, _)) => {}
                    Some((opcode, payload)) => {
                        panic!("the socket stayed open: opcode {opcode}, payload {payload:?}")
                    }
                }
            }
        }
    }

    /// Reads one WebSocket frame from the server, or `None` at the end of the stream.
    async fn read_frame(stream: &mut tokio::net::TcpStream) -> Option<(u8, Vec<u8>)> {
        use tokio::io::AsyncReadExt;
        let mut first = [0u8; 1];
        if stream.read(&mut first).await.expect("read a frame") == 0 {
            return None;
        }
        let mut second = [0u8; 1];
        stream
            .read_exact(&mut second)
            .await
            .expect("read the frame length");
        let opcode = first[0] & 0x0f;
        let mut length = usize::from(second[0] & 0x7f);
        if length == 126 {
            let mut extended = [0u8; 2];
            stream
                .read_exact(&mut extended)
                .await
                .expect("read the frame length");
            length = usize::from(u16::from_be_bytes(extended));
        } else if length == 127 {
            let mut extended = [0u8; 8];
            stream
                .read_exact(&mut extended)
                .await
                .expect("read the frame length");
            length = usize::try_from(u64::from_be_bytes(extended)).expect("a frame length");
        }
        let mut payload = vec![0u8; length];
        stream
            .read_exact(&mut payload)
            .await
            .expect("read the frame payload");
        Some((opcode, payload))
    }

    /// Opens a WebSocket to the test relay at `addr` and returns the client once it is upgraded.
    async fn upgrade_client(addr: SocketAddr) -> RelayClient {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let mut stream = tokio::net::TcpStream::connect(addr).await.expect("connect");
        let request = upgrade_request("/api/presence", "127.0.0.1:8765", "http://127.0.0.1:8765");
        stream
            .write_all(request.as_bytes())
            .await
            .expect("send the upgrade request");
        let mut head = Vec::new();
        let mut byte = [0u8; 1];
        loop {
            let read = tokio::time::timeout(RELAY_GUARD, stream.read(&mut byte))
                .await
                .expect("an upgrade response within the hang guard")
                .expect("read the upgrade response");
            assert!(read > 0, "closed before the upgrade response ended");
            head.push(byte[0]);
            if head.ends_with(b"\r\n\r\n") {
                break;
            }
        }
        let head = String::from_utf8(head).expect("a text upgrade response");
        assert!(head.starts_with("HTTP/1.1 101"), "{head}");
        RelayClient { stream }
    }

    #[tokio::test]
    async fn presence_change_is_sent_as_the_typed_frame_and_ignores_client_messages() {
        let state = RelayState::new(16);
        let (addr, task) = start_relay(state.clone()).await;
        let mut client = upgrade_client(addr).await;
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

        let mut client = upgrade_client(addr).await;
        client.expect_closed().await;
        task.abort();
    }

    #[tokio::test]
    async fn presence_server_stop_closes_the_socket() {
        let state = RelayState::new(16);
        let (addr, task) = start_relay(state.clone()).await;
        let mut client = upgrade_client(addr).await;

        state.stopped.send(()).expect("a subscriber");
        client.expect_closed().await;
        task.abort();
    }
}
