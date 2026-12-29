//! The observations WebSocket, which carries aircraft positions from every data source to remote browsers.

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
use serde::{Deserialize, Serialize};
use tauri::Emitter;

use super::ServerState;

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

    /// Current vNAS subscriptions (sent on connect and when changed)
    #[serde(rename = "subscriptions")]
    Subscriptions { facilities: Vec<String> },

    /// Initial state sent on WebSocket connect
    #[serde(rename = "init")]
    Init {
        session_facilities: Vec<String>,
        subscribed_facilities: Vec<String>,
        vnas_state: String,
    },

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
/// - `init`: Sent on connect with session/subscription state
/// - `observations`: Batch of aircraft position updates
/// - `removals`: Aircraft that have disconnected
/// - `source_drops`: Sources whose data ended, with what each aircraft carries on from
/// - `subscriptions`: Current vNAS subscriptions (when changed)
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
    ws.on_upgrade(move |socket| handle_observations_websocket(socket, state))
}

/// Handle a unified observations WebSocket connection
async fn handle_observations_websocket(socket: WebSocket, state: Arc<ServerState>) {
    let (mut sender, mut receiver) = socket.split();

    // Subscribe to observations broadcast channel
    let mut obs_rx = state.observations_tx.subscribe();

    tracing::info!("[Observations WS] Client connected");

    // Send initial state (vNAS session and subscription info)
    let init_msg = ObservationMessage::Init {
        session_facilities: crate::vnas::get_session_facilities_sync(),
        subscribed_facilities: crate::vnas::get_subscribed_facilities_sync(),
        vnas_state: crate::vnas::get_state_sync(),
    };
    if let Ok(json) = serde_json::to_string(&init_msg) {
        if sender.send(Message::Text(json)).await.is_err() {
            tracing::warn!("[Observations WS] Failed to send init message");
            return;
        }
    }

    // Send current airport sync state (for RealTraffic mode)
    let (synced_airport, rt_active) = {
        let airport = state.synced_airport.read().ok().and_then(|g| g.clone());
        let active = state
            .realtraffic_active
            .read()
            .ok()
            .map(|g| *g)
            .unwrap_or(false);
        (airport, active)
    };
    let airport_sync_msg = ObservationMessage::AirportSync {
        icao: synced_airport,
        realtraffic_active: rt_active,
    };
    if let Ok(json) = serde_json::to_string(&airport_sync_msg) {
        if sender.send(Message::Text(json)).await.is_err() {
            tracing::warn!("[Observations WS] Failed to send airport sync message");
            return;
        }
    }

    // Clone state for request handling
    let state_for_requests = state.clone();

    // Spawn a task to forward observations to the WebSocket
    let send_task = tokio::spawn(async move {
        while let Ok(message) = obs_rx.recv().await {
            match serde_json::to_string(&message) {
                Ok(json) => {
                    if sender.send(Message::Text(json)).await.is_err() {
                        break; // Client disconnected
                    }
                }
                Err(e) => {
                    tracing::error!("[Observations WS] Serialization error: {}", e);
                }
            }
        }
    });

    // Handle incoming messages (subscription/airport requests from remote clients)
    while let Some(msg) = receiver.next().await {
        match msg {
            Ok(Message::Text(text)) => {
                // Try to parse as client request
                if let Ok(request) = serde_json::from_str::<ClientRequest>(&text) {
                    handle_client_request(&state_for_requests, request).await;
                }
            }
            Ok(Message::Close(_)) => {
                tracing::info!("[Observations WS] Client requested close");
                break;
            }
            Ok(_) => {
                // Ignore other message types
            }
            Err(e) => {
                tracing::error!("[Observations WS] Error: {}", e);
                break;
            }
        }
    }

    // Clean up
    send_task.abort();
    tracing::info!("[Observations WS] Client disconnected");
}

/// Handle a client request (vNAS subscription or airport change)
async fn handle_client_request(state: &Arc<ServerState>, request: ClientRequest) {
    let app_handle = &state.app_handle;

    match request.action.as_str() {
        "subscribe" => {
            let facility_id = match request.facility_id {
                Some(id) => id,
                None => {
                    tracing::warn!("[Observations WS] subscribe action missing facility_id");
                    return;
                }
            };
            tracing::info!(
                "[Observations WS] Remote client requesting subscription to {}",
                facility_id
            );
            // The host checks the facility against the held session's list as it claims it
            if let Err(e) = crate::vnas::subscribe_facility_internal(app_handle, &facility_id).await
            {
                tracing::warn!(
                    "[Observations WS] Failed to subscribe to {}: {}",
                    facility_id,
                    e
                );
            }
        }
        "unsubscribe" => {
            let facility_id = match request.facility_id {
                Some(id) => id,
                None => {
                    tracing::warn!("[Observations WS] unsubscribe action missing facility_id");
                    return;
                }
            };
            tracing::info!(
                "[Observations WS] Remote client requesting unsubscription from {}",
                facility_id
            );
            if let Err(e) =
                crate::vnas::unsubscribe_facility_internal(app_handle, &facility_id).await
            {
                tracing::warn!(
                    "[Observations WS] Failed to unsubscribe from {}: {}",
                    facility_id,
                    e
                );
            }
        }
        "set_airport" => {
            // Remote client is requesting to change the synced airport
            // This only applies in RealTraffic mode
            let rt_active = state
                .realtraffic_active
                .read()
                .ok()
                .map(|g| *g)
                .unwrap_or(false);

            if !rt_active {
                tracing::debug!("[Observations WS] set_airport ignored - RealTraffic not active");
                return;
            }

            let icao = request.icao;
            tracing::info!(
                "[Observations WS] Remote client requesting airport change to {:?}",
                icao
            );

            // Update the synced airport
            if let Ok(mut guard) = state.synced_airport.write() {
                *guard = icao.clone();
            }

            // Broadcast the airport change to all clients (including the host)
            let msg = ObservationMessage::AirportSync {
                icao,
                realtraffic_active: true,
            };
            let _ = state.observations_tx.send(msg);

            // Emit event to notify the host app
            let _ = app_handle.emit("remote-airport-changed", ());
        }
        _ => {
            tracing::warn!("[Observations WS] Unknown action: {}", request.action);
        }
    }
}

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
            pitch: None,
            roll: None,
            source: "vnas".to_string(),
            observed_at: 1,
            received_at: 2,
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
}
