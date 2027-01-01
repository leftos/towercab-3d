//! Subscribing to facilities, for the desktop page and for remote browsers.

use super::connect::is_current_service;
use super::state::{announce, VnasState};
use crate::vnas::cells::{ClaimRefusal, PendingSubscribe};
use crate::vnas::status_rules::{SubscribeFailure, SubscribeOutcome};
use std::sync::Arc;
use tauri::{AppHandle, Manager, State};
use towercab_3d_vnas::{SessionToken, VnasError, VnasService};

/// Who asks for a hub subscribe.
enum SubscribeCaller {
    /// The desktop page, with the serial of the session it saw
    Page { session_serial: Option<u64> },
    /// A remote browser, which knows no serial: it may subscribe what the held session
    /// offers
    Remote,
}

/// Subscribe to a facility's TowerCabAircraft topic once, however many callers race.
///
/// The claim ties the subscribe to the session its caller saw: a caller that saw another
/// one, or finds the facility subscribed or its subscribe in flight, returns `Ok(false)`
/// without contacting the hub. The subscribe names the claimed session; on success it
/// records the facility and announces the new list (the service reports `Connected`).
async fn subscribe_once(
    app: &AppHandle,
    state: &VnasState,
    facility_id: &str,
    caller: SubscribeCaller,
) -> Result<bool, String> {
    let claimed = {
        let mut cell = state.status.write();
        match caller {
            SubscribeCaller::Page { session_serial } => {
                cell.claim_subscribe(session_serial, facility_id)
            }
            SubscribeCaller::Remote => cell.claim_remote_subscribe(facility_id),
        }
    };
    let claim = match claimed {
        Ok(claim) => claim,
        Err(refusal) => {
            log_refused_claim(facility_id, &refusal);
            return Ok(false);
        }
    };
    let session = claim.session;
    let pending = PendingSubscribe::new(&state.status, claim);

    let service = state
        .current_service()
        .await
        .ok_or("Not connected - call vnas_connect first")?;
    if let Err(e) = service.subscribe_towercab(facility_id, session).await {
        return subscribe_failed(state, &service, pending, e).await;
    }
    let recorded = pending.settle(|cell, claim| {
        let events = cell.finish_subscribe(claim);
        announce(app, cell, &events);
        !events.is_empty()
    });
    if !recorded {
        tracing::debug!(facility_id, "Subscribe finished after it was cancelled");
    }
    Ok(recorded)
}

/// Log why a subscribe never reached the hub.
fn log_refused_claim(facility_id: &str, refusal: &ClaimRefusal) {
    match refusal {
        ClaimRefusal::OtherSession { asked, held } => tracing::info!(
            facility_id,
            "[vNAS] Subscribe refused: asked for session {asked:?}, the host holds {held:?}"
        ),
        ClaimRefusal::NotOffered => tracing::warn!(
            facility_id,
            "[vNAS] Subscribe denied: not in the session's facilities"
        ),
        ClaimRefusal::AlreadyClaimed => {
            tracing::debug!(facility_id, "Already subscribed or subscribing to facility");
        }
    }
}

/// Settle a failed hub subscribe (`StatusCell::fail_subscribe`).
///
/// A stale session token (the session changed meanwhile), a service with no connection
/// (a kick tore it down, whose reason must stay shown), a claim cancelled meanwhile and a
/// subscribe cut off by the host's own disconnect are not failures: they set no error and
/// return `Ok(false)`. Anything else is shown as the status error and returned.
async fn subscribe_failed(
    state: &VnasState,
    service: &Arc<VnasService>,
    pending: PendingSubscribe<'_, SessionToken>,
    error: VnasError,
) -> Result<bool, String> {
    let failure = match error {
        VnasError::InvalidState(_) => SubscribeFailure::StaleSession,
        VnasError::NotConnected => SubscribeFailure::NotConnected,
        _ => SubscribeFailure::Failed,
    };
    let service_gone = !is_current_service(state, service).await;
    let message = error.to_string();
    let outcome =
        pending.settle(|cell, claim| cell.fail_subscribe(claim, failure, service_gone, &message));
    if outcome == SubscribeOutcome::Ignore {
        tracing::debug!(?failure, service_gone, "Subscribe dropped: {message}");
        return Ok(false);
    }
    Err(message)
}

/// Subscribe to TowerCabAircraft updates for an additional facility (additive).
///
/// Supports multiple simultaneous subscriptions within the same CRC session.
/// Does nothing if the facility is already subscribed or being subscribed.
///
/// # Arguments
/// * `facility_id` - ICAO code of the airport (e.g., "KBOS")
/// * `session_serial` - The `session_serial` of the session the caller saw; the subscribe
///   is skipped when that is no longer the joined one
#[tauri::command]
pub async fn vnas_subscribe_facility(
    app: AppHandle,
    state: State<'_, VnasState>,
    facility_id: String,
    session_serial: Option<u64>,
) -> Result<(), String> {
    let caller = SubscribeCaller::Page { session_serial };
    if subscribe_once(&app, &state, &facility_id, caller).await? {
        tracing::info!(facility_id, "Subscribed to TowerCabAircraft");
    }
    Ok(())
}

/// Unsubscribe from a facility.
///
/// Removes the facility from the subscribed list. Note that the SignalR
/// subscription may still be active until the session is refreshed.
///
/// # Arguments
/// * `facility_id` - ICAO code of the airport (e.g., "KBOS")
#[tauri::command]
pub async fn vnas_unsubscribe_facility(
    app: AppHandle,
    state: State<'_, VnasState>,
    facility_id: String,
) -> Result<(), String> {
    if state.remove_facility(&app, &facility_id) {
        tracing::info!(facility_id, "Unsubscribed from facility");
    }

    Ok(())
}

/// Get currently subscribed facilities
#[tauri::command]
pub fn vnas_get_subscribed_facilities(state: State<'_, VnasState>) -> Vec<String> {
    state.status().subscribed_facilities
}

/// Subscribe to a facility internally (for WebSocket subscription requests), if the held
/// session offers it.
/// This is the async version that can be called from the WebSocket handler.
pub async fn subscribe_facility_internal(app: &AppHandle, facility_id: &str) -> Result<(), String> {
    // Get the VnasState from Tauri's managed state
    let state = app.state::<VnasState>();

    if subscribe_once(app, &state, facility_id, SubscribeCaller::Remote).await? {
        tracing::info!(
            facility_id,
            "Subscribed to TowerCabAircraft via remote request"
        );
    }

    Ok(())
}

/// Unsubscribe from a facility internally (for WebSocket unsubscription requests).
/// This is the async version that can be called from the WebSocket handler.
pub async fn unsubscribe_facility_internal(
    app: &AppHandle,
    facility_id: &str,
) -> Result<(), String> {
    // Get the VnasState from Tauri's managed state
    let state = app.state::<VnasState>();

    // Drop the subscription, or cancel a subscribe in flight
    if !state.remove_facility(app, facility_id) {
        tracing::debug!(
            facility_id,
            "Not subscribed to facility, nothing to unsubscribe"
        );
        return Ok(());
    }

    tracing::info!(facility_id, "Unsubscribed from facility via remote request");

    Ok(())
}
