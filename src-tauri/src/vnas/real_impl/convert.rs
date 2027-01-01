//! Conversions between the private crate's types and the frontend's.

use crate::vnas::types::{Environment, SessionKind, SessionState, VnasAircraft};
use std::time::{SystemTime, UNIX_EPOCH};
use towercab_3d_vnas::{
    Environment as VnasEnvironment, SessionKind as VnasSessionKind,
    SessionState as VnasSessionState, TowerCabAircraftDto,
};

impl From<VnasSessionKind> for SessionKind {
    fn from(kind: VnasSessionKind) -> Self {
        match kind {
            VnasSessionKind::Crc => SessionKind::Crc,
            VnasSessionKind::Room => SessionKind::Room,
        }
    }
}

impl From<Environment> for VnasEnvironment {
    fn from(env: Environment) -> Self {
        match env {
            Environment::Live => VnasEnvironment::Live,
            Environment::Sweatbox1 => VnasEnvironment::Sweatbox1,
            Environment::Sweatbox2 => VnasEnvironment::Sweatbox2,
            Environment::Test => VnasEnvironment::Test,
            Environment::YaatLocal => VnasEnvironment::YaatLocal,
            Environment::Yaat1 => VnasEnvironment::Yaat1,
        }
    }
}

impl From<VnasSessionState> for SessionState {
    fn from(state: VnasSessionState) -> Self {
        match state {
            VnasSessionState::Disconnected => SessionState::Disconnected,
            VnasSessionState::Authenticating => SessionState::Authenticating,
            VnasSessionState::Connecting => SessionState::Connecting,
            VnasSessionState::JoiningSession => SessionState::JoiningSession,
            VnasSessionState::WaitingForSession => SessionState::WaitingForSession,
            VnasSessionState::Subscribing => SessionState::Subscribing,
            VnasSessionState::Connected => SessionState::Connected,
        }
    }
}

impl From<&TowerCabAircraftDto> for VnasAircraft {
    fn from(dto: &TowerCabAircraftDto) -> Self {
        let timestamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);

        Self {
            callsign: dto.aircraft_id.clone(),
            type_code: dto.type_code.clone(),
            is_heavy: dto.is_heavy,
            lat: dto.location.lat,
            lon: dto.location.lon,
            true_heading: dto.true_heading,
            true_ground_track: dto.true_ground_track,
            altitude_true: dto.altitude_true,
            altitude_agl: dto.altitude_agl,
            voice_type: dto.voice_type as u8,
            timestamp,
        }
    }
}
