//! The vNAS types the frontend sees, shared by both builds.

use serde::{Deserialize, Serialize};

// =============================================================================
// FRONTEND TYPES (JSON-serializable for Tauri commands)
// These types are always available regardless of the vnas feature
// =============================================================================

/// vNAS environment for frontend
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Environment {
    #[default]
    Live,
    Sweatbox1,
    Sweatbox2,
    Test,
    /// A local YAAT development server; signs in with a dev login, never OAuth
    #[serde(rename = "yaatlocal")]
    YaatLocal,
    /// The public YAAT training server; signs in through VATSIM like Live
    #[serde(rename = "yaat1")]
    Yaat1,
}

/// Session state for frontend
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SessionState {
    #[default]
    Disconnected,
    Authenticating,
    Connecting,
    JoiningSession,
    /// TC3D connected before CRC - waiting for CRC to create session
    WaitingForSession,
    Subscribing,
    Connected,
    /// vNAS feature not compiled in
    Unavailable,
}

/// Aircraft position from vNAS (simplified for frontend)
/// Note: Only used when `vnas` feature is enabled, but kept public for API consistency
#[allow(dead_code)]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VnasAircraft {
    pub callsign: String,
    pub type_code: String,
    pub is_heavy: bool,
    pub lat: f64,
    pub lon: f64,
    pub true_heading: f64,
    pub true_ground_track: Option<f64>,
    pub altitude_true: f64,
    pub altitude_agl: f64,
    pub voice_type: u8, // 0=Unknown, 1=Full, 2=ReceiveOnly, 3=TextOnly
    pub timestamp: u64, // Unix timestamp ms
}

/// vNAS connection status for frontend
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VnasStatus {
    pub state: SessionState,
    pub environment: Environment,
    /// Currently subscribed facilities (supports multiple simultaneous subscriptions)
    pub subscribed_facilities: Vec<String>,
    pub error: Option<String>,
    /// Whether vNAS feature is compiled in
    pub available: bool,
    /// How the last joined session ended, when the server ended it. A non-forcible end
    /// (e.g. a YAAT room closing) is cleared when the next session is joined; a forcible
    /// one (a kick from the room) only at the next connect.
    pub last_session_end: Option<SessionEndInfo>,
    /// Where the joined session comes from, as its join reported it; `None` while no
    /// session is joined. `VnasState::status` fills it from the session cell, so a value
    /// written here through `update_status` is never reported.
    pub session_kind: Option<SessionKind>,
    /// Which joined session this status describes: a number that every session change moves
    /// on, `None` while no session is joined. `VnasState::status` fills it like
    /// `session_kind`. It never changes without a `vnas-state-changed` event carrying it.
    pub session_serial: Option<u64>,
}

/// Where the joined session comes from.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SessionKind {
    /// A controller's CRC session, on vNAS or YAAT
    Crc,
    /// A YAAT room session, joined with no CRC session
    Room,
}

/// Why the server ended the joined session.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionEndInfo {
    /// The server's reason, e.g. "Room closed" or "Removed from the room"
    pub reason: String,
    /// Whether the server forced the end (YAAT: a kick from the room), which disconnects
    pub forcible: bool,
}

impl Default for VnasStatus {
    fn default() -> Self {
        Self {
            #[cfg(feature = "vnas")]
            state: SessionState::Disconnected,
            #[cfg(not(feature = "vnas"))]
            state: SessionState::Unavailable,
            environment: Environment::Live,
            subscribed_facilities: Vec::new(),
            #[cfg(feature = "vnas")]
            error: None,
            #[cfg(not(feature = "vnas"))]
            error: Some("vNAS feature not enabled - using VATSIM HTTP polling".to_string()),
            #[cfg(feature = "vnas")]
            available: true,
            #[cfg(not(feature = "vnas"))]
            available: false,
            last_session_end: None,
            session_kind: None,
            session_serial: None,
        }
    }
}
