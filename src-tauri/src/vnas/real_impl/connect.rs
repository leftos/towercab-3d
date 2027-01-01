//! Connecting to vNAS, and applying what the service reports to the status.

use super::state::{announce, VnasState};
use crate::vnas::status_rules::{
    apply_forced_end_error, connect_result_write, forward_events, resync_action, ConnectOutcome,
    StatusEvent,
};
use crate::vnas::types::{SessionEndInfo, SessionKind, SessionState, VnasAircraft};
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::sync::broadcast;
use tokio::task::AbortHandle;
use towercab_3d_vnas::{
    JoinedSession, SessionState as VnasSessionState, VnasError, VnasEvent, VnasService,
};

/// Abort the event forwarder and wait until it has stopped, so no event it was still
/// draining is applied or emitted afterwards.
pub(super) async fn stop_event_forwarder(state: &VnasState) {
    let Some(forwarder) = state.abort_event_forwarder() else {
        return;
    };
    if let Err(e) = forwarder.await {
        if !e.is_cancelled() {
            tracing::warn!("[vNAS] event forwarder failed: {e}");
        }
    }
}

/// Bring the status up to date with `service` after the forwarder lost events: read
/// its state, its joined session and its forcible end reason, then apply the re-sync
/// (`resync_action`) through the forwarder's connect epoch `epoch` and announce what it
/// wrote. Runs inline on the forwarder's task, after the events it
/// still held.
async fn resync_with_service(app: AppHandle, service: Arc<VnasService>, epoch: u64) {
    let service_state = SessionState::from(service.state().await);
    let joined = service
        .joined_session()
        .await
        .map(|joined| (joined.session, SessionKind::from(joined.kind)));
    let forced_reason = service.forced_end_reason().await;
    let state = app.state::<VnasState>();
    let writes = state.with_cell_if_epoch(epoch, |cell| {
        let resync = resync_action(
            cell.status.state,
            cell.session.token(),
            service_state,
            joined,
            forced_reason,
        );
        let writes = cell.apply_resync(resync);
        announce(&app, cell, &writes.events);
        writes
    });
    let Some(writes) = writes else {
        tracing::debug!("[vNAS] A newer connect or a disconnect owns the status; no re-sync");
        return;
    };
    tracing::info!("[vNAS] Re-synced with the service: {:?}", writes.events);
    if let Some(generation) = writes.joined_generation {
        tokio::spawn(remember_session(
            Arc::clone(&service),
            app.clone(),
            generation,
        ));
    }
}

/// A session change the service reported: a bare state, or a join carrying the joined
/// session (its state is `Subscribing`).
enum ReportedSessionChange {
    State(SessionState),
    Joined(JoinedSession),
}

/// Connect to vNAS after successful authentication.
/// This establishes the SignalR WebSocket connection.
#[tauri::command]
pub async fn vnas_connect(app: AppHandle, state: State<'_, VnasState>) -> Result<(), String> {
    // Check if authenticated
    let service = state
        .current_service()
        .await
        .ok_or("Not authenticated - complete OAuth first")?;

    if !service.is_authenticated().await {
        return Err("Not authenticated - complete OAuth first".into());
    }

    // Guard against double-connect (can happen with React Strict Mode). A newer
    // connect or a disconnect from here on makes every status write below a no-op.
    let Some(epoch) = begin_connect(&app, &state) else {
        return Ok(());
    };
    if !is_current_service(&state, &service).await {
        // A disconnect took the service out before `Connecting` was written over its
        // reset: put the reset's state back.
        publish_connect_state(&app, &state, epoch, SessionState::Disconnected, None);
        abandon_detached_connect(&state, &service, None).await;
        return Ok(());
    }

    // Start forwarding events before connecting, so no event the connect triggers
    // (such as a background session join) is missed. The previous forwarder is
    // stopped before the new receiver subscribes, so no event reaches both and is
    // emitted twice.
    stop_event_forwarder(&state).await;
    let event_tx = state.event_tx.clone();
    let app_for_events = app.clone();
    let service_for_events = Arc::clone(&service);
    let app_for_resync = app.clone();
    let service_for_resync = Arc::clone(&service);
    let events = service.events();
    let forwarder = tokio::spawn(forward_events(
        events,
        move |event| {
            forward_event(
                &app_for_events,
                &service_for_events,
                &event_tx,
                epoch,
                event,
            );
        },
        move || {
            resync_with_service(
                app_for_resync.clone(),
                Arc::clone(&service_for_resync),
                epoch,
            )
        },
    ));
    let forwarder_abort = forwarder.abort_handle();
    state.replace_event_forwarder(forwarder);

    // Connect to SignalR hub
    let connected = service.connect().await;
    if !publish_connect_result(&app, &state, &service, epoch, connected).await? {
        abandon_detached_connect(&state, &service, Some(&forwarder_abort)).await;
    }
    Ok(())
}

/// Start a connect (`StatusCell::begin_connect`) and, when it started, announce
/// `Connecting` under the same status write lock. Returns the
/// connect's epoch, or `None` while a session is connecting or active.
fn begin_connect(app: &AppHandle, state: &VnasState) -> Option<u64> {
    let mut cell = state.status.write();
    let started = cell.begin_connect()?;
    announce(app, &cell, &started.events);
    Some(started.epoch)
}

/// Apply one service event to the managed status and pass it on to the frontend.
///
/// Status writes go through the connect epoch `epoch` of the connect that started this
/// forwarder: once a newer connect or a disconnect moved it, they write and emit
/// nothing.
fn forward_event(
    app: &AppHandle,
    service: &Arc<VnasService>,
    event_tx: &broadcast::Sender<VnasAircraft>,
    epoch: u64,
    event: VnasEvent,
) {
    match event {
        VnasEvent::AircraftUpdate(aircraft_list) => {
            for dto in aircraft_list {
                let aircraft = VnasAircraft::from(&dto);
                let _ = event_tx.send(aircraft.clone());

                // Emit to frontend via Tauri event
                let _ = app.emit("vnas-aircraft-update", &aircraft);
            }
        }
        VnasEvent::AircraftDisconnected(callsign) => {
            tracing::info!("[vNAS] Aircraft disconnected: {}", callsign);
            let _ = app.emit("vnas-aircraft-disconnected", &callsign);
        }
        VnasEvent::SessionStateChanged(new_state) => {
            if new_state == VnasSessionState::Subscribing {
                tracing::warn!(
                    "vNAS: SessionStateChanged(Subscribing) without SessionJoined; the join token is unknown"
                );
            }
            let change = ReportedSessionChange::State(new_state.into());
            forward_session_state(app, service, epoch, change);
        }
        VnasEvent::SessionJoined(joined) => {
            let change = ReportedSessionChange::Joined(joined);
            forward_session_state(app, service, epoch, change);
        }
        VnasEvent::SessionEnded { reason, forcible } => {
            tracing::info!(forcible, "[vNAS] Session ended: {reason}");
            app.state::<VnasState>()
                .update_status_if_epoch(epoch, |status| {
                    status.last_session_end = Some(SessionEndInfo { reason, forcible });
                });
        }
        VnasEvent::Error(error) => {
            tracing::info!("[vNAS] Error: {}", error);
            app.state::<VnasState>().with_cell_if_epoch(epoch, |cell| {
                let error = error.to_string();
                cell.status.error = Some(error.clone());
                announce(app, cell, &[StatusEvent::Error(error)]);
            });
        }
    }
}

/// Apply a session state the service reported and announce it.
///
/// A join stores the joined session's token and kind with the state and looks its
/// airports up in the background, under the generation the join moved to; on
/// `Disconnected` after a forcible end it shows the end's reason. Writes and announces
/// nothing once the connect epoch moved past `epoch`.
///
/// A join is applied as `Subscribing`, a session change, then the joined session's
/// token and kind, all under one status write lock, so they are stored under the
/// generation the change moved to and a claim never meets the change without them.
fn forward_session_state(
    app: &AppHandle,
    service: &Arc<VnasService>,
    epoch: u64,
    change: ReportedSessionChange,
) {
    let state = app.state::<VnasState>();
    let applied = state.with_cell_if_epoch(epoch, |cell| {
        let (events, joined_generation) = match change {
            ReportedSessionChange::State(new_state) => (cell.apply_session_state(new_state), None),
            ReportedSessionChange::Joined(joined) => {
                match cell.apply_join(joined.session, joined.kind.into()) {
                    Some(join) => (join.events, Some(join.generation)),
                    None => (Vec::new(), None),
                }
            }
        };
        announce(app, cell, &events);
        let status = &cell.status;
        let forced_end = status.state == SessionState::Disconnected
            && status.last_session_end.as_ref().is_some_and(|e| e.forcible);
        (joined_generation, forced_end)
    });
    let Some((joined_generation, forced_end)) = applied else {
        tracing::debug!("[vNAS] A newer connect or a disconnect owns the status; state ignored");
        return;
    };
    if let Some(generation) = joined_generation {
        tokio::spawn(remember_session(
            Arc::clone(service),
            app.clone(),
            generation,
        ));
    } else if forced_end {
        tokio::spawn(show_forced_end_reason(
            Arc::clone(service),
            app.clone(),
            epoch,
        ));
    }
}

/// Look the joined session's airports up and keep them, unless the session changed
/// again since `generation` was read or the service's current session (whose airports
/// it returns) is not the one the host holds. Its token and kind came with the join.
async fn remember_session(service: Arc<VnasService>, app: AppHandle, generation: u64) {
    let Some(session) = service.session_airports().await else {
        tracing::debug!("[vNAS] Session ended before its airports were read");
        return;
    };
    if !app
        .state::<VnasState>()
        .store_airports(generation, session.session, session.airports)
    {
        tracing::debug!("[vNAS] Session changed while its airports were read");
    }
}

/// Show the reason of the forcible end that disconnected the service as the status
/// error, unless a connect has started since (the connect epoch moved past `epoch`,
/// or it cleared the forcible session end).
async fn show_forced_end_reason(service: Arc<VnasService>, app: AppHandle, epoch: u64) {
    let Some(reason) = service.forced_end_reason().await else {
        return;
    };
    app.state::<VnasState>().with_cell_if_epoch(epoch, |cell| {
        if apply_forced_end_error(&mut cell.status, Some(reason.clone())) {
            tracing::info!("[vNAS] Removed from the session: {reason}");
            announce(&app, cell, &[StatusEvent::Error(reason)]);
        }
    });
}

/// Write a connect's `new_state` (and `error`, when given) into the status and announce
/// it, unless a newer connect or a disconnect has bumped the connect epoch since `epoch`
/// was read. Returns whether it published.
fn publish_connect_state(
    app: &AppHandle,
    state: &VnasState,
    epoch: u64,
    new_state: SessionState,
    error: Option<String>,
) -> bool {
    let published = state.with_cell_if_epoch(epoch, |cell| {
        let events = cell.apply_connect_state(new_state, error);
        announce(app, cell, &events);
    });
    published.is_some()
}

/// How `service.connect()` ended, as far as the status goes.
fn connect_outcome(connected: &Result<(), VnasError>) -> ConnectOutcome {
    match connected {
        Ok(()) => ConnectOutcome::Connected,
        Err(VnasError::ConnectCancelled) => ConnectOutcome::Cancelled,
        Err(e) => ConnectOutcome::Failed(e.to_string()),
    }
}

/// Publish what `service.connect()` returned (`connect_result_write`): only a failure
/// writes, through the connect's epoch. The event forwarder, started before the
/// connect, has published every state a connect that succeeded went through
/// (publishing it again would announce one join twice), and a cancelled connect's
/// teardown reports its own `Disconnected` through the forwarder.
///
/// Returns `Ok(false)`, having written nothing, when a disconnect took the service out:
/// the disconnect owns the status and the frontend, and an error would show
/// "Could not connect to vNAS" after the user's own disconnect. A failure a newer connect
/// overtook writes nothing and is not returned either, so it never shows over the
/// newer connect's status.
async fn publish_connect_result(
    app: &AppHandle,
    state: &VnasState,
    service: &Arc<VnasService>,
    epoch: u64,
    connected: Result<(), VnasError>,
) -> Result<bool, String> {
    if !is_current_service(state, service).await {
        return Ok(false);
    }
    let written = match connect_result_write(connect_outcome(&connected)) {
        Some((new_state, error)) => publish_connect_state(app, state, epoch, new_state, error),
        None => false,
    };
    match connected {
        Ok(()) => tracing::info!("vNAS connected to SignalR hub"),
        Err(VnasError::ConnectCancelled) => {
            tracing::info!("[vNAS] Connect cancelled by a server-side teardown");
        }
        Err(e) if written => return Err(e.to_string()),
        Err(e) => tracing::info!("[vNAS] Connect failed after a newer connect began: {e}"),
    }
    Ok(true)
}

/// Whether `service` is still the service in `state`, i.e. no disconnect took it out.
pub(super) async fn is_current_service(state: &VnasState, service: &Arc<VnasService>) -> bool {
    state
        .current_service()
        .await
        .is_some_and(|current| Arc::ptr_eq(&current, service))
}

/// Wind down a connect that a disconnect overtook: tear the detached service down
/// and stop this connect's event forwarder, if it started one, clearing the stored
/// one only if it is still this connect's. Writes no status and emits nothing: the
/// disconnect did both.
async fn abandon_detached_connect(
    state: &VnasState,
    service: &VnasService,
    forwarder: Option<&AbortHandle>,
) {
    tracing::info!("[vNAS] Disconnected while connecting; discarding the connection");
    if let Err(e) = service.disconnect().await {
        tracing::warn!("[vNAS] Disconnecting the discarded connection failed: {e}");
    }
    if let Some(forwarder) = forwarder {
        forwarder.abort();
        state.clear_event_forwarder_if(forwarder.id());
    }
}
