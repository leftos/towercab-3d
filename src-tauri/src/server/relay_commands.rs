//! The Tauri commands the main window relays its aircraft to remote browsers with.

use super::observations::{
    AircraftHistoryData, ObservationData, ObservationMessage, SourceDropData,
};
use crate::broadcast_observation_message;

/// Tauri command to broadcast a batch of observations to remote clients
#[tauri::command]
pub fn broadcast_observations(observations: Vec<ObservationData>) {
    if observations.is_empty() {
        return;
    }
    broadcast_observation_message(ObservationMessage::Observations { data: observations });
}

/// Tauri command to broadcast aircraft removals to remote clients
#[tauri::command]
pub fn broadcast_aircraft_removals(callsigns: Vec<String>) {
    if callsigns.is_empty() {
        return;
    }
    broadcast_observation_message(ObservationMessage::Removals { callsigns });
}

/// Tauri command to broadcast source drops to remote clients, each with the report its aircraft carries on from
#[tauri::command]
pub fn broadcast_source_drops(drops: Vec<SourceDropData>, sent_at: u64) {
    if drops.is_empty() {
        return;
    }
    broadcast_observation_message(ObservationMessage::SourceDrops { drops, sent_at });
}

/// Tauri command to send one remote client the earlier reports of an aircraft being pushed back. They take the channel of
/// the live reports, which keeps them in order with those.
#[tauri::command]
pub fn send_aircraft_history(socket: u64, aircraft: AircraftHistoryData, sent_at: u64) {
    if aircraft.observations.is_empty() {
        return;
    }
    broadcast_observation_message(ObservationMessage::History {
        socket,
        aircraft,
        sent_at,
    });
}
