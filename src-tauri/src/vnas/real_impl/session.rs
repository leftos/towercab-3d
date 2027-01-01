//! Reading the vNAS status and session, and disconnecting.

use super::connect::stop_event_forwarder;
use super::state::{cache_cell, VnasState};
use crate::vnas::types::{SessionState, VnasStatus};
use tauri::{AppHandle, State};

/// Get the current vNAS connection status
#[tauri::command]
pub fn vnas_get_status(state: State<'_, VnasState>) -> VnasStatus {
    // Update caches so sync functions return current data, under the lock the status is
    // read under: a writer's newer values are never cached over
    let cell = state.status.read();
    cache_cell(&cell);
    cell.reported()
}

/// Check if vNAS feature is available
#[tauri::command]
pub fn vnas_is_available() -> bool {
    true
}

/// Disconnect from vNAS.
#[tauri::command]
pub async fn vnas_disconnect(app: AppHandle, state: State<'_, VnasState>) -> Result<(), String> {
    // Disconnect service if connected. The write guard is released before the
    // disconnect awaits, so no command queues behind it meanwhile. A failure is only
    // logged: the reset and the emits below run regardless.
    let service = state.service.write().await.take();
    if let Some(service) = service {
        if let Err(e) = service.disconnect().await {
            tracing::warn!("[vNAS] Disconnect failed: {e}");
        }
    }

    // The forwarder may not have emitted the service's final `Disconnected` yet, and
    // may still be draining queued events. Stop it before the reset, so no late state
    // lands after it, and announce the end of the session here instead.
    stop_event_forwarder(&state).await;

    // Reset status, dropping subscriptions and subscribes in flight; a connect still
    // in flight writes no status after this. The forwarder may already have emitted the
    // service's own `Disconnected`, so the frontend can see it twice; the events are
    // idempotent there.
    state.reset_for_disconnect(&app);

    tracing::debug!("vNAS disconnected");
    Ok(())
}

/// Check if vNAS is currently connected.
#[tauri::command]
pub fn vnas_is_connected(state: State<'_, VnasState>) -> bool {
    state.status().state == SessionState::Connected
}

/// Check if vNAS is authenticated.
#[tauri::command]
pub fn vnas_is_authenticated(state: State<'_, VnasState>) -> bool {
    matches!(
        state.status().state,
        SessionState::Connecting
            | SessionState::JoiningSession
            | SessionState::Subscribing
            | SessionState::Connected
    )
}

/// Get the ARTCC ID for the current session.
/// Returns None if not connected to a session.
#[tauri::command]
pub async fn vnas_get_session_artcc(state: State<'_, VnasState>) -> Result<Option<String>, String> {
    let service = state
        .current_service()
        .await
        .ok_or_else(|| "vNAS service not initialized".to_string())?;

    Ok(service.artcc_id().await)
}

/// Get the list of airport ICAOs that support 1Hz updates in the current session.
///
/// This resolves the session's facilities (e.g., "NCT" TRACON) into their
/// constituent airports (e.g., KSFO, KOAK, KSJC) using the vNAS Data API. A YAAT room
/// session's airports are its position ids as given (e.g. "OAK"), with no lookup.
/// Returns an empty list while no session is joined, or while the service is in one the
/// host has not applied yet.
#[tauri::command]
pub async fn vnas_get_session_airports(state: State<'_, VnasState>) -> Result<Vec<String>, String> {
    let service = state
        .current_service()
        .await
        .ok_or_else(|| "vNAS service not initialized".to_string())?;

    // Only the airports are kept, and only while they belong to the session the host
    // holds: the join stored the token and kind, and the crate's current session may
    // already be newer than the one the host has applied.
    let Some(session) = service.session_airports().await else {
        return Ok(Vec::new());
    };
    if !state.store_session_airports(session.session, session.airports.clone()) {
        tracing::debug!("[vNAS] Airports of a session the host does not hold; not returned");
        return Ok(Vec::new());
    }
    Ok(session.airports)
}
