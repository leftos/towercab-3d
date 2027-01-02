//! The relay of one observations socket, tested over a real loopback connection.

use super::*;
use crate::server::test_support::{serve_on_loopback, RelayClient, RELAY_GUARD};

/// What a test socket is served from, and where it reports.
#[derive(Clone)]
struct RelayState {
    messages: broadcast::Sender<ObservationMessage>,
    stopped: watch::Sender<bool>,
    /// A receiver to serve the socket from, in place of a fresh subscription
    waiting: Arc<std::sync::Mutex<Option<broadcast::Receiver<ObservationMessage>>>>,
    open_sockets: Arc<AtomicUsize>,
    requests: mpsc::Sender<ClientRequest>,
    /// Gets the number of a socket that has had its greeting
    greeted: mpsc::UnboundedSender<u64>,
    /// Gets one entry for each frame the relay took from the page
    heard: mpsc::UnboundedSender<()>,
    /// Gets the reason the relay ended and the sockets still registered then
    ended: mpsc::UnboundedSender<(SocketEnd, usize)>,
}

/// Serves one observations socket with `relay_observations`, as the route does.
async fn relay_test_handler(
    ws: WebSocketUpgrade,
    State(state): State<RelayState>,
) -> Response<Body> {
    let waiting = state.waiting.lock().expect("lock the receiver").take();
    let greeted = state.greeted.clone();
    let feed = SocketFeed {
        id: next_socket_id(),
        greeting: vec![ObservationMessage::VnasState {
            state: "greeting".to_string(),
        }],
        on_greeted: Box::new(move |id| greeted.send(id).expect("the test listens")),
        messages: waiting.unwrap_or_else(|| state.messages.subscribe()),
        stopped: state.stopped.subscribe(),
        requests: state.requests.clone(),
    };
    ws.on_upgrade(move |socket| async move {
        let registration = SocketRegistration::new(&state.open_sockets);
        let (sender, receiver) = socket.split();
        let heard = state.heard.clone();
        let receiver = receiver.inspect(move |_| heard.send(()).expect("the test listens"));
        let end = relay_observations(sender, receiver, feed, registration).await;
        let open = state.open_sockets.load(Ordering::SeqCst);
        let _ = state.ended.send((end, open));
    })
}

/// Keeps tokio's paused clock from advancing by itself while the runtime waits on a real socket.
/// A test that hangs gets the clock back after `HANG_GUARD`, and its virtual guards then fail it.
struct HeldClock {
    _release: std::sync::mpsc::Sender<()>,
}

const HANG_GUARD: Duration = Duration::from_secs(120);

impl HeldClock {
    fn hold() -> Self {
        let (release, released) = std::sync::mpsc::channel();
        // The paused clock advances by itself only while no blocking task runs
        tokio::task::spawn_blocking(move || released.recv_timeout(HANG_GUARD));
        Self { _release: release }
    }
}

/// One page on a loopback socket, on a clock only the test moves.
struct RelayTest {
    client: RelayClient,
    messages: broadcast::Sender<ObservationMessage>,
    stopped: watch::Sender<bool>,
    open_sockets: Arc<AtomicUsize>,
    requests: mpsc::Receiver<ClientRequest>,
    greeted: mpsc::UnboundedReceiver<u64>,
    heard: mpsc::UnboundedReceiver<()>,
    ended: mpsc::UnboundedReceiver<(SocketEnd, usize)>,
    clock: HeldClock,
    server: tokio::task::JoinHandle<()>,
}

impl RelayTest {
    async fn start() -> Self {
        let (messages, _) = broadcast::channel(16);
        Self::start_from(messages, None).await
    }

    async fn start_from(
        messages: broadcast::Sender<ObservationMessage>,
        waiting: Option<broadcast::Receiver<ObservationMessage>>,
    ) -> Self {
        let (stopped, _) = watch::channel(false);
        let mut test = Self::connect(messages, waiting, stopped).await;
        let greeting = test.client.next_frame().await.expect("the greeting");
        assert_eq!(greeting.0, 0x1, "a text frame");
        test
    }

    /// Opens the page's socket and reads nothing from it yet.
    async fn connect(
        messages: broadcast::Sender<ObservationMessage>,
        waiting: Option<broadcast::Receiver<ObservationMessage>>,
        stopped: watch::Sender<bool>,
    ) -> Self {
        let clock = HeldClock::hold();
        let (requests_tx, requests) = mpsc::channel(MAX_WAITING_REQUESTS);
        let (greeted_tx, greeted) = mpsc::unbounded_channel();
        let (heard_tx, heard) = mpsc::unbounded_channel();
        let (ended_tx, ended) = mpsc::unbounded_channel();
        let state = RelayState {
            messages: messages.clone(),
            stopped: stopped.clone(),
            waiting: Arc::new(std::sync::Mutex::new(waiting)),
            open_sockets: Arc::default(),
            requests: requests_tx,
            greeted: greeted_tx,
            heard: heard_tx,
            ended: ended_tx,
        };
        let open_sockets = state.open_sockets.clone();
        let app = axum::Router::new()
            .route(SOCKET_PATH, axum::routing::get(relay_test_handler))
            .with_state(state);
        let (addr, server) = serve_on_loopback(app).await;
        let client = RelayClient::connect(addr, SOCKET_PATH).await;
        Self {
            client,
            messages,
            stopped,
            open_sockets,
            requests,
            greeted,
            heard,
            ended,
            clock,
            server,
        }
    }

    /// Moves the clock to the next ping and reads it with its heartbeat.
    async fn next_ping(&mut self) {
        tokio::time::advance(PING_INTERVAL).await;
        self.expect_ping().await;
    }

    async fn expect_ping(&mut self) {
        let (opcode, _) = self.client.next_frame().await.expect("a ping");
        assert_eq!(opcode, 0x9, "a ping frame");
        let (opcode, payload) = self.client.next_frame().await.expect("a heartbeat");
        assert_eq!(opcode, 0x1, "a text frame");
        assert_eq!(payload, br#"{"type":"heartbeat"}"#);
    }

    /// Sends a frame and waits until the relay took it.
    async fn send_heard(&mut self, opcode: u8, payload: &[u8]) {
        self.client.send_frame(opcode, payload).await;
        timeout(RELAY_GUARD, self.heard.recv())
            .await
            .expect("the relay hears the frame within the hang guard")
            .expect("the relay runs");
    }

    /// Waits until the relay reports that the greeting is sent, and returns the socket's number.
    async fn greeted_socket(&mut self) -> u64 {
        timeout(RELAY_GUARD, self.greeted.recv())
            .await
            .expect("the greeting is sent within the hang guard")
            .expect("the relay runs")
    }

    /// Reads one text frame as JSON.
    async fn next_message(&mut self) -> serde_json::Value {
        let (opcode, payload) = self.client.next_frame().await.expect("a message");
        assert_eq!(opcode, 0x1, "a text frame");
        serde_json::from_slice(&payload).expect("JSON")
    }

    fn assert_open(&mut self) {
        assert!(self.ended.try_recv().is_err(), "the socket ended");
        assert_eq!(self.open_sockets.load(Ordering::SeqCst), 1);
    }

    /// Waits for the relay's end and checks its reason and that its registration is gone.
    async fn expect_end(&mut self, expected: SocketEnd) {
        let end = timeout(RELAY_GUARD, self.ended.recv())
            .await
            .expect("the relay ends within the hang guard")
            .expect("the relay reports its end");
        assert_eq!(end, (expected, 0));
        self.server.abort();
    }
}

const SOCKET_PATH: &str = "/api/observations/ws";
const PONG: u8 = 0xA;

fn removal(callsign: &str) -> ObservationMessage {
    ObservationMessage::Removals {
        callsigns: vec![callsign.to_string()],
    }
}

fn history_for(socket: u64) -> ObservationMessage {
    ObservationMessage::History {
        socket,
        aircraft: AircraftHistoryData {
            callsign: "UAL1".to_string(),
            observations: Vec::new(),
            last_listed_at: Some(3),
        },
        sent_at: 4,
    }
}

#[tokio::test(start_paused = true)]
async fn a_history_reaches_its_own_socket_and_leaves_the_other_open() {
    let (messages, _) = broadcast::channel(16);
    let mut first = RelayTest::start_from(messages.clone(), None).await;
    let mut second = RelayTest::start_from(messages.clone(), None).await;
    let (own, other) = (first.greeted_socket().await, second.greeted_socket().await);
    assert_ne!(own, other);

    for message in [history_for(own), removal("AFTER")] {
        messages.send(message).expect("a subscriber");
    }

    assert_eq!(first.next_message().await["type"], "history");
    assert_eq!(
        first.next_message().await["callsigns"],
        serde_json::json!(["AFTER"])
    );
    assert_eq!(
        second.next_message().await["callsigns"],
        serde_json::json!(["AFTER"])
    );
    first.assert_open();
    second.assert_open();
    first.server.abort();
    second.server.abort();
}

#[tokio::test(start_paused = true)]
async fn a_history_keeps_its_place_among_the_reports_after_the_greeting() {
    let (messages, _) = broadcast::channel(16);
    let (stopped, _) = watch::channel(false);
    let mut test = RelayTest::connect(messages, None, stopped).await;
    let socket = test.greeted_socket().await;

    for message in [removal("BEFORE"), history_for(socket), removal("AFTER")] {
        test.messages.send(message).expect("a subscriber");
    }

    assert_eq!(test.next_message().await["state"], "greeting");
    assert_eq!(
        test.next_message().await["callsigns"],
        serde_json::json!(["BEFORE"])
    );
    assert_eq!(test.next_message().await["aircraft"]["callsign"], "UAL1");
    assert_eq!(
        test.next_message().await["callsigns"],
        serde_json::json!(["AFTER"])
    );
    test.server.abort();
}

#[tokio::test(start_paused = true)]
async fn socket_of_a_page_that_answers_pings_stays_open() {
    let mut test = RelayTest::start().await;
    test.assert_open();
    for _ in 0..3 * MAX_UNANSWERED_PINGS {
        test.next_ping().await;
        test.send_heard(PONG, b"").await;
    }
    test.assert_open();
    test.server.abort();
}

#[tokio::test(start_paused = true)]
async fn socket_of_a_silent_page_ends_after_the_third_ping() {
    let mut test = RelayTest::start().await;
    for _ in 0..MAX_UNANSWERED_PINGS {
        test.next_ping().await;
    }
    test.assert_open();

    tokio::time::advance(PING_INTERVAL).await;
    test.expect_end(SocketEnd::Silent).await;
    test.client.expect_closed().await;
}

#[tokio::test(start_paused = true)]
async fn any_frame_starts_the_count_of_pings_again() {
    let mut test = RelayTest::start().await;
    for _ in 1..MAX_UNANSWERED_PINGS {
        test.next_ping().await;
    }
    test.send_heard(0x1, br#"{"action":"subscribe","facilityId":"SFO"}"#)
        .await;
    let request = test.requests.try_recv().expect("the page's request");
    assert_eq!(request.facility_id.as_deref(), Some("SFO"));

    for _ in 0..MAX_UNANSWERED_PINGS {
        test.next_ping().await;
    }
    test.assert_open();
    tokio::time::advance(PING_INTERVAL).await;
    test.expect_end(SocketEnd::Silent).await;
}

#[tokio::test(start_paused = true)]
async fn an_hour_of_host_sleep_counts_as_one_ping() {
    let mut test = RelayTest::start().await;
    tokio::time::advance(Duration::from_secs(3600)).await;
    test.expect_ping().await;
    for _ in 1..MAX_UNANSWERED_PINGS {
        test.next_ping().await;
    }
    test.assert_open();
    test.server.abort();
}

#[tokio::test(start_paused = true)]
async fn a_send_that_hangs_ends_the_socket() {
    let mut test = RelayTest::start().await;
    // More than the system buffers for a client that reads nothing. Windows takes one write of any size while
    // its buffer has room, so only a later one hangs there.
    for _ in 0..4 {
        let callsigns = vec!["X".repeat(16 << 20)];
        test.messages
            .send(ObservationMessage::Removals { callsigns })
            .expect("a subscriber");
    }
    // With nothing left to do but wait, the clock moves on to the send limit
    drop(test.clock);
    let end = timeout(RELAY_GUARD, test.ended.recv()).await;
    assert_eq!(
        end.expect("the relay ends within the hang guard"),
        Some((SocketEnd::SendStalled, 0))
    );
    test.server.abort();
}

#[tokio::test(start_paused = true)]
async fn a_lagging_receiver_ends_the_socket() {
    let (messages, lagged) = broadcast::channel(16);
    for _ in 0..17 {
        messages
            .send(ObservationMessage::Heartbeat)
            .expect("a subscriber");
    }
    let mut test = RelayTest::start_from(messages, Some(lagged)).await;
    test.expect_end(SocketEnd::Lagged).await;
    test.client.expect_closed().await;
}

#[tokio::test(start_paused = true)]
async fn a_stopped_server_ends_the_socket() {
    let mut test = RelayTest::start().await;
    test.stopped.send_replace(true);
    test.expect_end(SocketEnd::ServerStopped).await;
    test.client.expect_closed().await;
}

#[tokio::test(start_paused = true)]
async fn a_socket_that_subscribes_after_the_stop_ends_at_once() {
    let (messages, _) = broadcast::channel(16);
    let (stopped, _) = watch::channel(false);
    stopped.send_replace(true);
    let mut test = RelayTest::connect(messages, None, stopped).await;
    test.expect_end(SocketEnd::ServerStopped).await;
    test.client.expect_closed().await;
}

#[tokio::test(start_paused = true)]
async fn one_waiting_request_too_many_ends_the_socket() {
    let mut test = RelayTest::start().await;
    let request = br#"{"action":"subscribe","facilityId":"SFO"}"#;
    for _ in 0..MAX_WAITING_REQUESTS {
        test.send_heard(0x1, request).await;
    }
    test.assert_open();
    assert_eq!(test.requests.len(), 64);

    test.send_heard(0x1, request).await;
    test.expect_end(SocketEnd::TooManyRequests).await;
    test.client.expect_closed().await;
}

#[tokio::test(start_paused = true)]
async fn a_page_that_closes_ends_the_socket() {
    let mut test = RelayTest::start().await;
    test.client.send_frame(0x8, b"").await;
    test.expect_end(SocketEnd::PageClosed).await;
}
