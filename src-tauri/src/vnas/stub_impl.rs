//! The vNAS commands of a build without the `vnas` feature.

use super::types::{Environment, VnasStatus};
use parking_lot::RwLock;
use tauri::{AppHandle, Manager, State};

/// Stub vNAS state managed by Tauri
pub struct VnasState {
    status: RwLock<VnasStatus>,
}

impl VnasState {
    pub fn new() -> Self {
        Self {
            status: RwLock::new(VnasStatus::default()),
        }
    }

    pub fn status(&self) -> VnasStatus {
        self.status.read().clone()
    }
}

impl Default for VnasState {
    fn default() -> Self {
        Self::new()
    }
}

const UNAVAILABLE_MSG: &str =
    "vNAS feature not enabled. Build with --features vnas for real-time updates.";

/// Get the current vNAS connection status
#[tauri::command]
pub fn vnas_get_status(state: State<'_, VnasState>) -> VnasStatus {
    state.status()
}

/// Check if vNAS feature is available
#[tauri::command]
pub fn vnas_is_available() -> bool {
    false
}

/// Try to restore a vNAS session from stored tokens (stub)
#[tauri::command]
pub async fn vnas_try_restore_session(
    _app: AppHandle,
    _state: State<'_, VnasState>,
    _environment: Environment,
) -> Result<bool, String> {
    // Feature not available, no tokens to restore
    Ok(false)
}

/// Start the vNAS OAuth authentication flow (stub)
#[tauri::command]
pub async fn vnas_start_auth(
    _app: AppHandle,
    _state: State<'_, VnasState>,
    _environment: Environment,
) -> Result<String, String> {
    Err(UNAVAILABLE_MSG.to_string())
}

/// Sign in to a local YAAT development server (stub)
#[tauri::command]
pub async fn vnas_yaat_local_sign_in(
    _app: AppHandle,
    _state: State<'_, VnasState>,
    _yaat_local_url: String,
    _cid: Option<String>,
) -> Result<(), String> {
    Err(UNAVAILABLE_MSG.to_string())
}

/// Handle OAuth callback from deep link (stub)
#[tauri::command]
pub async fn vnas_handle_oauth_callback(
    _app: AppHandle,
    _state: State<'_, VnasState>,
    _callback_url: String,
) -> Result<bool, String> {
    Err(UNAVAILABLE_MSG.to_string())
}

/// Connect to vNAS (stub)
#[tauri::command]
pub async fn vnas_connect(_state: State<'_, VnasState>) -> Result<(), String> {
    Err(UNAVAILABLE_MSG.to_string())
}

/// Subscribe to additional facility (stub)
#[tauri::command]
pub async fn vnas_subscribe_facility(
    _app: AppHandle,
    _state: State<'_, VnasState>,
    _facility_id: String,
    _session_serial: Option<u64>,
) -> Result<(), String> {
    Err(UNAVAILABLE_MSG.to_string())
}

/// Unsubscribe from a facility (stub)
#[tauri::command]
pub async fn vnas_unsubscribe_facility(
    _app: AppHandle,
    _state: State<'_, VnasState>,
    _facility_id: String,
) -> Result<(), String> {
    Ok(()) // No-op, always succeeds
}

/// Get currently subscribed facilities (stub)
#[tauri::command]
pub fn vnas_get_subscribed_facilities(_state: State<'_, VnasState>) -> Vec<String> {
    Vec::new()
}

/// Disconnect from vNAS (stub)
#[tauri::command]
pub async fn vnas_disconnect(_app: AppHandle, _state: State<'_, VnasState>) -> Result<(), String> {
    Ok(()) // No-op, always succeeds
}

/// Check if vNAS is currently connected (stub)
#[tauri::command]
pub fn vnas_is_connected(_state: State<'_, VnasState>) -> bool {
    false
}

/// Check if vNAS is authenticated (stub)
#[tauri::command]
pub fn vnas_is_authenticated(_state: State<'_, VnasState>) -> bool {
    false
}

/// Get the ARTCC ID for the current session (stub)
#[tauri::command]
pub async fn vnas_get_session_artcc(
    _state: State<'_, VnasState>,
) -> Result<Option<String>, String> {
    Err(UNAVAILABLE_MSG.to_string())
}

/// Get the session airports (stub)
#[tauri::command]
pub async fn vnas_get_session_airports(
    _state: State<'_, VnasState>,
) -> Result<Vec<String>, String> {
    Err(UNAVAILABLE_MSG.to_string())
}

/// Initialize vNAS state for Tauri app (stub)
pub fn init_vnas_state(app: &AppHandle) {
    app.manage(VnasState::new());
    tracing::info!("[vNAS] State initialized (stub - feature not enabled)");
}

// =========================================================================
// HELPER FUNCTIONS (stubs for server/observations.rs WebSocket handler)
// =========================================================================

/// Get the current vNAS state string synchronously (stub).
pub fn get_state_sync() -> String {
    "disconnected".to_string()
}

/// Get session facilities synchronously (stub).
pub fn get_session_facilities_sync() -> Vec<String> {
    Vec::new()
}

/// Get subscribed facilities synchronously (stub).
pub fn get_subscribed_facilities_sync() -> Vec<String> {
    Vec::new()
}

/// Subscribe to a facility internally (stub).
pub async fn subscribe_facility_internal(
    _app: &AppHandle,
    _facility_id: &str,
) -> Result<(), String> {
    Err(UNAVAILABLE_MSG.to_string())
}

/// Unsubscribe from a facility internally (stub).
pub async fn unsubscribe_facility_internal(
    _app: &AppHandle,
    _facility_id: &str,
) -> Result<(), String> {
    Ok(()) // No-op, always succeeds
}
