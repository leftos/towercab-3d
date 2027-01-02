//! The observations WebSocket, which carries aircraft positions from every data source to remote browsers.

use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::Duration;

use axum::{
    body::Body,
    extract::{
        ws::{Message, WebSocket},
        State, WebSocketUpgrade,
    },
    http::Response,
};
use futures_util::{Sink, SinkExt, Stream, StreamExt};
use serde::{Deserialize, Serialize};
use tauri::{Emitter, Manager};
use tokio::sync::{broadcast, mpsc, watch};
use tokio::time::{interval_at, timeout, Instant, Interval, MissedTickBehavior};

use super::{server_stopped, ServerState};
use crate::model_cache::generation::CacheGeneration;

/// The time between two pings to a page, and between two heartbeats.
const PING_INTERVAL: Duration = Duration::from_secs(10);
/// How many pings in a row a page may leave without sending any frame.
const MAX_UNANSWERED_PINGS: u8 = 3;
/// The longest one message to a page may take.
const SEND_LIMIT: Duration = Duration::from_secs(10);
/// How many requests of one page may wait to be served.
const MAX_WAITING_REQUESTS: usize = 64;
/// Tells the main window the number of a socket that has had its greeting, so that it sends that socket the earlier
/// reports of aircraft being pushed back.
const SOCKET_READY_EVENT: &str = "observations-socket-ready";
/// The number of the next observations socket. No number is used twice while the app runs, also not after the server
/// stopped and started again.
static NEXT_SOCKET: AtomicU64 = AtomicU64::new(1);

/// Observation data broadcast to remote clients
/// Contains position data from any source (VATSIM, vNAS, RealTraffic)
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ObservationData {
    pub callsign: String,
    pub latitude: f64,
    pub longitude: f64,
    pub altitude: f64,
    pub heading: f64,
    /// Whether the heading is the aircraft's own and not its track; absent from a host that predates the field
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub heading_is_true: Option<bool>,
    pub groundspeed: f64,
    /// The groundspeed is a seed, not measured, so a remote screen learns no resting height from the sample;
    /// absent on the wire when it is measured
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub groundspeed_is_seed: Option<bool>,
    pub ground_track: Option<f64>,
    pub vertical_rate: Option<f64>,
    pub on_ground: Option<bool>,
    /// Height above the ground in metres (vNAS), so remote screens run the host's ground-contact rule;
    /// absent on the wire for sources without one
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub height_above_ground: Option<f64>,
    pub pitch: Option<f64>,
    pub roll: Option<f64>,
    /// Data source: "vatsim", "vnas", or "realtraffic"
    pub source: String,
    /// When the observation was made (Unix timestamp in ms)
    pub observed_at: u64,
    /// When the observation was received locally (Unix timestamp in ms)
    pub received_at: u64,
    /// How long a round of the source's poller takes (ms), so remote screens keep and delay its aircraft as the host
    /// does; absent on the wire for sources without one
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub round_ms: Option<u64>,
    /// How far behind the source's clock the host draws its ADS-B aircraft (ms), so remote screens draw them at the same
    /// moment; absent on the wire for the other sources
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub drawn_delay_ms: Option<f64>,
    // Metadata
    pub type_code: Option<String>,
    pub origin: Option<String>,
    pub destination: Option<String>,
    pub flight_rules: Option<String>,
}

/// The end of one source's data for an aircraft, as the host broadcasts it
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceDropData {
    pub callsign: String,
    pub source: String,
    /// The report the aircraft carries on from; null when the host has none
    pub seed: Option<ObservationData>,
    /// When the drop came (Unix timestamp in ms, the host clock)
    pub at: u64,
}

/// The earlier reports of one aircraft being pushed back, for a page that did not see the push begin
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AircraftHistoryData {
    pub callsign: String,
    pub observations: Vec<ObservationData>,
    /// When VATSIM last listed the aircraft with no newer report (Unix timestamp in ms, the host clock), if it did
    pub last_listed_at: Option<u64>,
}

/// Messages sent over the observations WebSocket
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase", tag = "type")]
pub enum ObservationMessage {
    /// Batch of aircraft observations
    #[serde(rename = "observations")]
    Observations { data: Vec<ObservationData> },

    /// Aircraft removals (disconnected from network)
    #[serde(rename = "removals")]
    Removals { callsigns: Vec<String> },

    /// Sources whose data ended, with what each aircraft carries on from
    #[serde(rename = "source_drops")]
    SourceDrops {
        drops: Vec<SourceDropData>,
        sent_at: u64,
    },

    /// The earlier reports of an aircraft being pushed back, for one page that has just connected
    #[serde(rename = "history")]
    History {
        /// The number of the socket it is for; every other socket passes it over
        #[serde(skip)]
        socket: u64,
        aircraft: AircraftHistoryData,
        sent_at: u64,
    },

    /// Current vNAS subscriptions (sent on connect and when changed)
    #[serde(rename = "subscriptions")]
    Subscriptions { facilities: Vec<String> },

    /// The vNAS session's airports and the subscriptions, sent when the airports change
    #[cfg_attr(not(feature = "vnas"), allow(dead_code))] // only the vNAS build looks airports up
    #[serde(rename = "session_facilities")]
    SessionFacilities {
        session_facilities: Vec<String>,
        subscribed_facilities: Vec<String>,
    },

    /// Initial state sent on WebSocket connect
    #[serde(rename = "init")]
    Init {
        session_facilities: Vec<String>,
        subscribed_facilities: Vec<String>,
        vnas_state: String,
        /// The model cache's generation last announced (see `ModelCache`)
        cache_generation: u64,
    },

    /// The model cache was cleared or its folder changed: a page drops every converted model it knows
    /// when `generation` is another number than the last it was told
    #[serde(rename = "model_cache")]
    ModelCache { generation: u64 },

    /// vNAS connection state change (broadcast to remote clients)
    #[serde(rename = "vnas_state")]
    VnasState { state: String },

    /// Airport synchronization for RealTraffic mode
    /// When using RealTraffic, all clients must be synced to the same airport
    #[serde(rename = "airport_sync")]
    AirportSync {
        /// The ICAO code of the synced airport (null if no airport selected)
        icao: Option<String>,
        /// Whether RealTraffic mode is active (airport sync only applies in RT mode)
        realtraffic_active: bool,
    },

    /// Sent at the end of the greeting and at every ping, since a page's script cannot see pings and judges its
    /// socket by what it hears
    #[serde(rename = "heartbeat")]
    Heartbeat,
}

impl ObservationMessage {
    /// Whether the socket of this number sends the message to its page
    fn is_for(&self, id: u64) -> bool {
        match self {
            Self::History { socket, .. } => *socket == id,
            _ => true,
        }
    }
}

/// Request from remote client (vNAS subscription or airport change)
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClientRequest {
    /// Action type: "subscribe" | "unsubscribe" | "set_airport"
    pub action: String,
    /// Facility ID for subscribe/unsubscribe actions
    #[serde(default)]
    pub facility_id: Option<String>,
    /// Airport ICAO for set_airport action
    #[serde(default)]
    pub icao: Option<String>,
}

/// WebSocket handler for unified observations from all data sources
///
/// Remote browsers connect to this WebSocket to receive real-time aircraft
/// position updates from all sources (VATSIM, vNAS, RealTraffic). The host
/// app relays observations to this endpoint via Tauri commands.
///
/// ## Message Types
/// - `init`: Sent on connect with session/subscription state and the model cache's generation
/// - `observations`: Batch of aircraft position updates
/// - `removals`: Aircraft that have disconnected
/// - `source_drops`: Sources whose data ended, with what each aircraft carries on from
/// - `history`: After connect, the earlier reports of one aircraft being pushed back
/// - `subscriptions`: Current vNAS subscriptions (when changed)
/// - `session_facilities`: The session's airports with the subscriptions, when the airports change
/// - `vnas_state`: vNAS connection state (when changed)
/// - `airport_sync`: On connect and when the airport synced for RealTraffic changes
/// - `model_cache`: The model cache's new generation, when it was cleared or its folder changed
/// - `heartbeat`: On connect and every 10 s, so the page can tell a quiet host from a lost one
///
/// ## Client Messages
/// Clients can send subscription requests:
/// ```json
/// {"action": "subscribe", "facilityId": "SFO"}
/// ```
pub(super) async fn observations_websocket_handler(
    ws: WebSocketUpgrade,
    State(state): State<Arc<ServerState>>,
) -> Response<Body> {
    tracing::info!("[Observations WS] Upgrade request received");
    // Subscribe before the upgrade, so no message falls between the response and the relay
    let messages = state.observations_tx.subscribe();
    let stopped = state.stop_tx.subscribe();
    ws.on_upgrade(move |socket| handle_observations_websocket(socket, state, messages, stopped))
}

/// Serve one page: relay to it until its socket ends, and answer its requests in the order they came.
async fn handle_observations_websocket(
    socket: WebSocket,
    state: Arc<ServerState>,
    messages: broadcast::Receiver<ObservationMessage>,
    stopped: watch::Receiver<bool>,
) {
    let registration = SocketRegistration::new(&state.observation_sockets);
    let (requests, waiting) = mpsc::channel(MAX_WAITING_REQUESTS);
    let synced_airport = state.synced_airport.read().ok().and_then(|g| g.clone());
    let cache_generation = state.app_handle.state::<CacheGeneration>().announced();
    let app_handle = state.app_handle.clone();
    let feed = SocketFeed {
        id: next_socket_id(),
        greeting: greeting(
            synced_airport,
            is_realtraffic_active(&state),
            cache_generation,
        ),
        on_greeted: Box::new(move |id| tell_main_window(&app_handle, id)),
        messages,
        stopped,
        requests,
    };
    let (sender, receiver) = socket.split();
    let relay = async {
        let end = relay_observations(sender, receiver, feed, registration).await;
        tracing::info!("[Observations WS] Socket ended: {:?}", end);
    };
    // Requests run beside the relay, so a slow one holds up no aircraft, and one under way is never cut off
    tokio::join!(relay, serve_requests(&state, waiting));
}

fn next_socket_id() -> u64 {
    NEXT_SOCKET.fetch_add(1, Ordering::Relaxed)
}

/// Asks the main window for the earlier reports that the page of a socket needs (see `SOCKET_READY_EVENT`).
fn tell_main_window(app_handle: &tauri::AppHandle, id: u64) {
    if let Err(e) = app_handle.emit_to("main", SOCKET_READY_EVENT, id) {
        tracing::error!("[Observations WS] No earlier reports for socket {id}: {e}");
    }
}

/// What a page is told first: the vNAS session and subscriptions with the model cache's generation, then the synced
/// airport. The heartbeat at the end lets the page judge this socket by its silence from the start.
fn greeting(
    synced_airport: Option<String>,
    realtraffic_active: bool,
    cache_generation: u64,
) -> Vec<ObservationMessage> {
    vec![
        ObservationMessage::Init {
            session_facilities: crate::vnas::get_session_facilities_sync(),
            subscribed_facilities: crate::vnas::get_subscribed_facilities_sync(),
            vnas_state: crate::vnas::get_state_sync(),
            cache_generation,
        },
        ObservationMessage::AirportSync {
            icao: synced_airport,
            realtraffic_active,
        },
        ObservationMessage::Heartbeat,
    ]
}

fn is_realtraffic_active(state: &ServerState) -> bool {
    state
        .realtraffic_active
        .read()
        .ok()
        .map(|g| *g)
        .unwrap_or(false)
}

/// What the host holds for one open socket, removed on drop whichever way the socket ends.
struct SocketRegistration {
    open_sockets: Arc<AtomicUsize>,
}

impl SocketRegistration {
    fn new(open_sockets: &Arc<AtomicUsize>) -> Self {
        let count = open_sockets.fetch_add(1, Ordering::SeqCst) + 1;
        tracing::info!("[Observations WS] Client connected (total: {})", count);
        Self {
            open_sockets: open_sockets.clone(),
        }
    }
}

impl Drop for SocketRegistration {
    fn drop(&mut self) {
        let count = self.open_sockets.fetch_sub(1, Ordering::SeqCst) - 1;
        tracing::info!("[Observations WS] Client disconnected (total: {})", count);
    }
}

/// Why a page's socket ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum SocketEnd {
    /// The page closed it, or the connection broke
    PageClosed,
    /// The page sent no frame through `MAX_UNANSWERED_PINGS` pings
    Silent,
    SendFailed,
    /// A message took longer than `SEND_LIMIT`
    SendStalled,
    /// The socket missed messages it cannot name, so the page must reconnect for a fresh start
    Lagged,
    /// The page sent requests faster than the host serves them
    TooManyRequests,
    ServerStopped,
}

/// What a socket's relay works from.
struct SocketFeed {
    /// The socket's number, from `next_socket_id`; a page is never told it
    id: u64,
    /// Sent before anything else
    greeting: Vec<ObservationMessage>,
    /// Called with the socket's number once the greeting is sent
    on_greeted: Box<dyn FnOnce(u64) + Send>,
    messages: broadcast::Receiver<ObservationMessage>,
    stopped: watch::Receiver<bool>,
    /// Takes the page's requests
    requests: mpsc::Sender<ClientRequest>,
}

/// Relays the host's messages to a page and its requests to the host, until the first reason to end.
/// The socket and its registration are gone when this returns.
async fn relay_observations<S, R>(
    sender: S,
    receiver: R,
    feed: SocketFeed,
    registration: SocketRegistration,
) -> SocketEnd
where
    S: Sink<Message, Error = axum::Error> + Unpin,
    R: Stream<Item = Result<Message, axum::Error>> + Unpin,
{
    let _registration = registration;
    let mut stopped = feed.stopped;
    let mut pings = interval_at(Instant::now() + PING_INTERVAL, PING_INTERVAL);
    // After the host's own sleep one ping is due, not every one it slept through
    pings.set_missed_tick_behavior(MissedTickBehavior::Delay);
    let relay = SocketRelay {
        id: feed.id,
        sender,
        receiver,
        messages: feed.messages,
        requests: feed.requests,
        pings,
        unanswered_pings: 0,
    };
    tokio::select! {
        biased;
        _ = server_stopped(&mut stopped) => SocketEnd::ServerStopped,
        end = relay.run(feed.greeting, feed.on_greeted) => end,
    }
}

/// One page's socket while it is open.
struct SocketRelay<S, R> {
    id: u64,
    sender: S,
    receiver: R,
    messages: broadcast::Receiver<ObservationMessage>,
    requests: mpsc::Sender<ClientRequest>,
    pings: Interval,
    /// Pings sent since the page's last frame
    unanswered_pings: u8,
}

impl<S, R> SocketRelay<S, R>
where
    S: Sink<Message, Error = axum::Error> + Unpin,
    R: Stream<Item = Result<Message, axum::Error>> + Unpin,
{
    async fn run(
        mut self,
        greeting: Vec<ObservationMessage>,
        on_greeted: Box<dyn FnOnce(u64) + Send>,
    ) -> SocketEnd {
        for message in &greeting {
            if let Err(end) = self.send(message).await {
                return end;
            }
        }
        on_greeted(self.id);
        loop {
            if let Err(end) = self.step().await {
                return end;
            }
        }
    }

    /// Handles the next event. A frame that already came counts before the ping that would find it missing.
    async fn step(&mut self) -> Result<(), SocketEnd> {
        tokio::select! {
            biased;
            frame = self.receiver.next() => self.receive(frame),
            _ = self.pings.tick() => self.ping().await,
            message = self.messages.recv() => match message {
                Ok(message) if message.is_for(self.id) => self.send(&message).await,
                Ok(_) => Ok(()),
                Err(_) => Err(SocketEnd::Lagged),
            },
        }
    }

    fn receive(&mut self, frame: Option<Result<Message, axum::Error>>) -> Result<(), SocketEnd> {
        self.unanswered_pings = 0;
        match frame {
            Some(Ok(Message::Text(text))) => self.queue_request(&text),
            Some(Ok(Message::Close(_))) | None => Err(SocketEnd::PageClosed),
            Some(Ok(_)) => Ok(()),
            Some(Err(e)) => {
                tracing::warn!("[Observations WS] Receive failed: {}", e);
                Err(SocketEnd::PageClosed)
            }
        }
    }

    fn queue_request(&self, text: &str) -> Result<(), SocketEnd> {
        match serde_json::from_str::<ClientRequest>(text) {
            Ok(request) => self
                .requests
                .try_send(request)
                .map_err(|_| SocketEnd::TooManyRequests),
            Err(e) => {
                tracing::warn!("[Observations WS] Ignored an unreadable request: {}", e);
                Ok(())
            }
        }
    }

    async fn ping(&mut self) -> Result<(), SocketEnd> {
        if self.unanswered_pings >= MAX_UNANSWERED_PINGS {
            return Err(SocketEnd::Silent);
        }
        self.unanswered_pings += 1;
        self.send_frame(Message::Ping(Vec::new())).await?;
        self.send(&ObservationMessage::Heartbeat).await
    }

    async fn send(&mut self, message: &ObservationMessage) -> Result<(), SocketEnd> {
        match serde_json::to_string(message) {
            Ok(json) => self.send_frame(Message::Text(json)).await,
            Err(e) => {
                tracing::error!("[Observations WS] Serialization error: {}", e);
                Ok(())
            }
        }
    }

    async fn send_frame(&mut self, frame: Message) -> Result<(), SocketEnd> {
        match timeout(SEND_LIMIT, self.sender.send(frame)).await {
            Ok(Ok(())) => Ok(()),
            Ok(Err(e)) => {
                tracing::warn!("[Observations WS] Send failed: {}", e);
                Err(SocketEnd::SendFailed)
            }
            Err(_) => Err(SocketEnd::SendStalled),
        }
    }
}

/// Serves a page's requests one after another, those left when its socket ends included.
async fn serve_requests(state: &ServerState, mut waiting: mpsc::Receiver<ClientRequest>) {
    while let Some(request) = waiting.recv().await {
        handle_client_request(state, request).await;
    }
}

/// Handle a client request (vNAS subscription or airport change)
async fn handle_client_request(state: &ServerState, request: ClientRequest) {
    match request.action.as_str() {
        "subscribe" => subscribe_facility(&state.app_handle, request.facility_id).await,
        "unsubscribe" => unsubscribe_facility(&state.app_handle, request.facility_id).await,
        "set_airport" => set_synced_airport(state, request.icao),
        _ => tracing::warn!("[Observations WS] Unknown action: {}", request.action),
    }
}

async fn subscribe_facility(app_handle: &tauri::AppHandle, facility_id: Option<String>) {
    let Some(facility_id) = facility_id else {
        tracing::warn!("[Observations WS] subscribe action missing facility_id");
        return;
    };
    tracing::info!(
        "[Observations WS] Remote client requesting subscription to {}",
        facility_id
    );
    // The host checks the facility against the held session's list as it claims it
    if let Err(e) = crate::vnas::subscribe_facility_internal(app_handle, &facility_id).await {
        tracing::warn!(
            "[Observations WS] Failed to subscribe to {}: {}",
            facility_id,
            e
        );
    }
}

async fn unsubscribe_facility(app_handle: &tauri::AppHandle, facility_id: Option<String>) {
    let Some(facility_id) = facility_id else {
        tracing::warn!("[Observations WS] unsubscribe action missing facility_id");
        return;
    };
    tracing::info!(
        "[Observations WS] Remote client requesting unsubscription from {}",
        facility_id
    );
    if let Err(e) = crate::vnas::unsubscribe_facility_internal(app_handle, &facility_id).await {
        tracing::warn!(
            "[Observations WS] Failed to unsubscribe from {}: {}",
            facility_id,
            e
        );
    }
}

/// Move every client, the host included, to `icao`. Only RealTraffic mode syncs airports.
fn set_synced_airport(state: &ServerState, icao: Option<String>) {
    if !is_realtraffic_active(state) {
        tracing::debug!("[Observations WS] set_airport ignored - RealTraffic not active");
        return;
    }
    tracing::info!(
        "[Observations WS] Remote client requesting airport change to {:?}",
        icao
    );

    if let Ok(mut guard) = state.synced_airport.write() {
        *guard = icao.clone();
    }

    // Broadcast the airport change to all clients (including the host)
    let _ = state.observations_tx.send(ObservationMessage::AirportSync {
        icao,
        realtraffic_active: true,
    });

    // Emit event to notify the host app
    let _ = state.app_handle.emit("remote-airport-changed", ());
}

#[cfg(test)]
mod relay_tests;

#[cfg(test)]
mod tests {
    use super::*;

    fn observation(height_above_ground: Option<f64>) -> ObservationData {
        ObservationData {
            callsign: "DAL123".to_string(),
            latitude: 37.72,
            longitude: -122.22,
            altitude: 10.0,
            heading: 90.0,
            groundspeed: 140.0,
            ground_track: Some(90.0),
            vertical_rate: Some(0.0),
            on_ground: Some(false),
            height_above_ground,
            groundspeed_is_seed: None,
            heading_is_true: None,
            pitch: None,
            roll: None,
            source: "vnas".to_string(),
            observed_at: 1,
            received_at: 2,
            round_ms: None,
            drawn_delay_ms: None,
            type_code: None,
            origin: None,
            destination: None,
            flight_rules: None,
        }
    }

    #[test]
    fn observation_height_above_ground_is_camel_case_when_present() {
        let json = serde_json::to_value(observation(Some(1.25))).unwrap();
        assert_eq!(json["heightAboveGround"], serde_json::json!(1.25));
    }

    #[test]
    fn observation_without_height_above_ground_omits_the_key() {
        let json = serde_json::to_value(observation(None)).unwrap();
        assert!(json.get("heightAboveGround").is_none(), "{json}");
        assert!(json.get("height_above_ground").is_none(), "{json}");
    }

    #[test]
    fn observation_from_a_payload_without_height_above_ground_has_none() {
        let mut json = serde_json::to_value(observation(Some(1.25))).unwrap();
        json.as_object_mut().unwrap().remove("heightAboveGround");
        let parsed: ObservationData = serde_json::from_value(json).unwrap();
        assert_eq!(parsed.height_above_ground, None);
    }

    #[test]
    fn observation_groundspeed_is_seed_is_camel_case_when_present() {
        let mut obs = observation(None);
        obs.groundspeed_is_seed = Some(true);
        let json = serde_json::to_value(obs).unwrap();
        assert_eq!(json["groundspeedIsSeed"], serde_json::json!(true));
    }

    #[test]
    fn observation_without_groundspeed_is_seed_omits_the_key() {
        let json = serde_json::to_value(observation(None)).unwrap();
        assert!(json.get("groundspeedIsSeed").is_none(), "{json}");
        assert!(json.get("groundspeed_is_seed").is_none(), "{json}");
    }

    #[test]
    fn observation_from_a_payload_without_groundspeed_is_seed_has_none() {
        let mut obs = observation(None);
        obs.groundspeed_is_seed = Some(true);
        let mut json = serde_json::to_value(obs).unwrap();
        json.as_object_mut().unwrap().remove("groundspeedIsSeed");
        let parsed: ObservationData = serde_json::from_value(json).unwrap();
        assert_eq!(parsed.groundspeed_is_seed, None);
    }

    #[test]
    fn observation_heading_is_true_is_camel_case_when_present() {
        for value in [true, false] {
            let mut obs = observation(None);
            obs.heading_is_true = Some(value);
            let json = serde_json::to_value(obs).unwrap();
            assert_eq!(json["headingIsTrue"], serde_json::json!(value));
        }
    }

    #[test]
    fn observation_without_heading_is_true_omits_the_key() {
        let json = serde_json::to_value(observation(None)).unwrap();
        assert!(json.get("headingIsTrue").is_none(), "{json}");
        assert!(json.get("heading_is_true").is_none(), "{json}");
    }

    #[test]
    fn observation_from_a_payload_without_heading_is_true_has_none() {
        let json = serde_json::to_value(observation(None)).unwrap();
        let parsed: ObservationData = serde_json::from_value(json).unwrap();
        assert_eq!(parsed.heading_is_true, None);
    }

    #[test]
    fn observation_round_ms_is_camel_case_when_present_and_read_back() {
        let mut obs = observation(None);
        obs.round_ms = Some(16_100);
        let json = serde_json::to_value(obs).unwrap();
        assert_eq!(json["roundMs"], serde_json::json!(16_100));
        let parsed: ObservationData = serde_json::from_value(json).unwrap();
        assert_eq!(parsed.round_ms, Some(16_100));
    }

    #[test]
    fn observation_without_round_ms_omits_the_key_and_reads_none() {
        let json = serde_json::to_value(observation(None)).unwrap();
        assert!(json.get("roundMs").is_none(), "{json}");
        assert!(json.get("round_ms").is_none(), "{json}");
        let parsed: ObservationData = serde_json::from_value(json).unwrap();
        assert_eq!(parsed.round_ms, None);
    }

    #[test]
    fn observation_drawn_delay_ms_keeps_its_fraction_and_is_read_back() {
        let mut obs = observation(None);
        obs.drawn_delay_ms = Some(5597.25);
        let json = serde_json::to_value(obs).unwrap();
        assert_eq!(json["drawnDelayMs"], serde_json::json!(5597.25));
        let parsed: ObservationData = serde_json::from_value(json).unwrap();
        assert_eq!(parsed.drawn_delay_ms, Some(5597.25));
    }

    #[test]
    fn observation_without_drawn_delay_ms_omits_the_key_and_reads_none() {
        let json = serde_json::to_value(observation(None)).unwrap();
        assert!(json.get("drawnDelayMs").is_none(), "{json}");
        let parsed: ObservationData = serde_json::from_value(json).unwrap();
        assert_eq!(parsed.drawn_delay_ms, None);
    }

    fn unknown_ground_observation() -> ObservationData {
        let mut obs = observation(None);
        obs.ground_track = None;
        obs.vertical_rate = None;
        obs.on_ground = None;
        obs
    }

    #[test]
    fn observation_unknown_ground_fields_serialize_as_null() {
        let json = serde_json::to_value(unknown_ground_observation()).unwrap();
        assert_eq!(
            json.get("groundTrack"),
            Some(&serde_json::Value::Null),
            "{json}"
        );
        assert_eq!(
            json.get("verticalRate"),
            Some(&serde_json::Value::Null),
            "{json}"
        );
        assert_eq!(
            json.get("onGround"),
            Some(&serde_json::Value::Null),
            "{json}"
        );
    }

    #[test]
    fn observation_null_ground_fields_deserialize_to_none() {
        let mut json = serde_json::to_value(observation(None)).unwrap();
        let object = json.as_object_mut().unwrap();
        object.insert("groundTrack".to_string(), serde_json::Value::Null);
        object.insert("verticalRate".to_string(), serde_json::Value::Null);
        object.insert("onGround".to_string(), serde_json::Value::Null);
        let parsed: ObservationData = serde_json::from_value(json).unwrap();
        assert_eq!(parsed.ground_track, None);
        assert_eq!(parsed.vertical_rate, None);
        assert_eq!(parsed.on_ground, None);
    }

    #[test]
    fn observation_from_a_payload_without_ground_fields_has_none() {
        let mut json = serde_json::to_value(observation(None)).unwrap();
        let object = json.as_object_mut().unwrap();
        object.remove("groundTrack");
        object.remove("verticalRate");
        object.remove("onGround");
        let parsed: ObservationData = serde_json::from_value(json).unwrap();
        assert_eq!(parsed.ground_track, None);
        assert_eq!(parsed.vertical_rate, None);
        assert_eq!(parsed.on_ground, None);
    }

    fn source_drops_json(seed: Option<ObservationData>) -> serde_json::Value {
        let message = ObservationMessage::SourceDrops {
            drops: vec![SourceDropData {
                callsign: "DAL123".to_string(),
                source: "vnas".to_string(),
                seed,
                at: 3,
            }],
            sent_at: 4,
        };
        serde_json::to_value(message).unwrap()
    }

    #[test]
    fn observation_source_drops_message_has_its_wire_names() {
        let json = source_drops_json(Some(observation(None)));
        assert_eq!(json["type"], serde_json::json!("source_drops"), "{json}");
        assert_eq!(json["sent_at"], serde_json::json!(4), "{json}");
        let drop = &json["drops"][0];
        assert_eq!(drop["callsign"], serde_json::json!("DAL123"), "{json}");
        assert_eq!(drop["source"], serde_json::json!("vnas"), "{json}");
        assert_eq!(drop["at"], serde_json::json!(3), "{json}");
        assert_eq!(drop["seed"]["receivedAt"], serde_json::json!(2), "{json}");
    }

    #[test]
    fn observation_source_drops_message_sends_a_missing_seed_as_null() {
        let json = source_drops_json(None);
        let seed = json["drops"][0].get("seed");
        assert_eq!(seed, Some(&serde_json::Value::Null), "{json}");
    }

    #[test]
    fn observation_source_drop_reads_the_json_the_service_sends() {
        let seed = serde_json::to_value(observation(Some(1.25))).unwrap();
        let json = serde_json::json!({
            "callsign": "DAL123", "source": "vnas", "seed": seed, "at": 3
        });
        let parsed: SourceDropData = serde_json::from_value(json).unwrap();
        assert_eq!(parsed.at, 3);
        assert_eq!(parsed.seed.map(|seed| seed.received_at), Some(2));
    }

    #[test]
    fn history_message_has_its_wire_names_and_names_no_socket() {
        let message = ObservationMessage::History {
            socket: 7,
            aircraft: AircraftHistoryData {
                callsign: "DAL123".to_string(),
                observations: vec![observation(None)],
                last_listed_at: None,
            },
            sent_at: 4,
        };
        let json = serde_json::to_value(message).unwrap();
        let sent = serde_json::to_value(observation(None)).unwrap();
        assert_eq!(
            json,
            serde_json::json!({
                "type": "history",
                "aircraft": { "callsign": "DAL123", "observations": [sent], "lastListedAt": null },
                "sent_at": 4,
            })
        );
    }

    #[test]
    fn heartbeat_message_has_its_wire_name() {
        let json = serde_json::to_value(ObservationMessage::Heartbeat).unwrap();
        assert_eq!(json, serde_json::json!({ "type": "heartbeat" }));
    }

    #[test]
    fn session_facilities_message_has_its_wire_names() {
        let message = ObservationMessage::SessionFacilities {
            session_facilities: vec!["SFO".to_string()],
            subscribed_facilities: vec!["OAK".to_string()],
        };
        let json = serde_json::to_value(message).unwrap();
        assert_eq!(
            json,
            serde_json::json!({
                "type": "session_facilities",
                "session_facilities": ["SFO"],
                "subscribed_facilities": ["OAK"],
            })
        );
    }

    #[test]
    fn model_cache_message_has_its_wire_names() {
        let message = ObservationMessage::ModelCache { generation: 7 };
        let json = serde_json::to_value(message).unwrap();
        assert_eq!(
            json,
            serde_json::json!({ "type": "model_cache", "generation": 7 })
        );
    }

    #[test]
    fn greeting_ends_with_a_heartbeat() {
        let json = serde_json::to_value(greeting(Some("KSFO".to_string()), true, 1_234)).unwrap();
        let messages = json.as_array().expect("a list of messages");
        let kinds: Vec<_> = messages.iter().map(|message| &message["type"]).collect();
        assert_eq!(kinds, ["init", "airport_sync", "heartbeat"], "{json}");
        assert_eq!(messages[0]["cache_generation"], 1_234, "{json}");
        assert_eq!(messages[1]["icao"], "KSFO", "{json}");
        assert_eq!(messages[1]["realtraffic_active"], true, "{json}");
    }
}
