//! The managed vNAS state, its caches for synchronous readers, and the events that announce its changes.

use crate::vnas::cells::StatusCell;
use crate::vnas::status_rules::{is_session_live, StatusEvent};
use crate::vnas::types::{Environment, SessionState, VnasAircraft, VnasStatus};
use parking_lot::{Mutex, RwLock};
use std::sync::{Arc, Mutex as StdMutex};
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::{broadcast, RwLock as TokioRwLock};
use tokio::task::{Id as TaskId, JoinHandle};
use towercab_3d_vnas::{SessionToken, VnasService};

// =========================================================================
// MODULE-LEVEL CACHES (for sync access from server/observations.rs WebSocket handler)
// =========================================================================
// These mirror the Tauri-managed VnasState so that the sync helper functions
// (get_state_sync, get_session_facilities_sync, get_subscribed_facilities_sync)
// can return real data without needing async access to Tauri managed state.

static CACHED_VNAS_STATE: StdMutex<Option<String>> = StdMutex::new(None);
static CACHED_SESSION_FACILITIES: StdMutex<Vec<String>> = StdMutex::new(Vec::new());
static CACHED_SUBSCRIBED_FACILITIES: StdMutex<Vec<String>> = StdMutex::new(Vec::new());

/// Update the cached vNAS state string (for sync access from server/observations.rs)
fn cache_state(state: SessionState) {
    let state_str = serde_json::to_string(&state)
        .unwrap_or_default()
        .trim_matches('"')
        .to_string();
    if let Ok(mut guard) = CACHED_VNAS_STATE.lock() {
        *guard = Some(state_str);
    }
}

/// Update the cached session facilities (for sync access from server/observations.rs)
/// from `cell`, which the caller holds locked, and tell the remote browsers when the
/// list changed. The send runs no listener, so it is safe under that lock.
fn cache_session_facilities(cell: &StatusCell<SessionToken>) {
    if let Ok(mut guard) = CACHED_SESSION_FACILITIES.lock() {
        if let Some(news) = cell.session_news(&guard) {
            crate::broadcast_observation_message(news);
        }
        *guard = cell.session.airports().to_vec();
    }
}

/// Update the cached subscribed facilities (for sync access from server/observations.rs)
fn cache_subscribed_facilities(facilities: &[String]) {
    if let Ok(mut guard) = CACHED_SUBSCRIBED_FACILITIES.lock() {
        *guard = facilities.to_vec();
    }
}

/// Write the host caches from `cell`, which the caller holds locked, so they never show a
/// status another writer has replaced.
pub(super) fn cache_cell(cell: &StatusCell<SessionToken>) {
    cache_state(cell.status.state);
    cache_subscribed_facilities(&cell.status.subscribed_facilities);
    cache_session_facilities(cell);
}

/// Announce what the caller just wrote to `cell`: refresh the host caches and emit
/// `events` to the frontend, in order.
///
/// `cell` comes from the status write lock the caller still holds, so events leave in the
/// order of the writes they announce. Tauri calls Rust listeners inside `emit`: one that
/// reads the status here would deadlock, so no Rust code may listen to these events and
/// read it.
pub(super) fn announce(app: &AppHandle, cell: &StatusCell<SessionToken>, events: &[StatusEvent]) {
    if events.is_empty() {
        return;
    }
    cache_cell(cell);
    for event in events {
        let emitted = match event {
            StatusEvent::State(change) => {
                tracing::info!("[vNAS] Session state changed: {:?}", change.state);
                app.emit("vnas-state-changed", change)
            }
            StatusEvent::Subscriptions(list) => app.emit("vnas-subscriptions-changed", list),
            StatusEvent::Error(error) => app.emit("vnas-error", error),
        };
        if let Err(e) = emitted {
            tracing::warn!("[vNAS] Announcing {event:?} failed: {e}");
        }
    }
}

/// vNAS state managed by Tauri (real implementation)
pub struct VnasState {
    pub(super) status: RwLock<StatusCell<SessionToken>>,
    /// The vNAS service instance (uses tokio RwLock for async access). Callers clone
    /// the `Arc` out with `current_service` and hold no guard across a call on it.
    pub(super) service: TokioRwLock<Option<Arc<VnasService>>>,
    /// The task forwarding the service's events to the frontend
    event_forwarder: Mutex<Option<JoinHandle<()>>>,
    /// Channel for broadcasting aircraft updates to frontend/WebSocket
    pub(super) event_tx: broadcast::Sender<VnasAircraft>,
    /// App handle for emitting events
    pub(super) app_handle: RwLock<Option<AppHandle>>,
    /// Last processed OAuth callback URL (for deduplication)
    pub(super) last_oauth_callback: RwLock<Option<String>>,
}

impl VnasState {
    pub fn new() -> Self {
        let (event_tx, _) = broadcast::channel(1024);
        Self {
            status: RwLock::new(StatusCell::default()),
            service: TokioRwLock::new(None),
            event_forwarder: Mutex::new(None),
            event_tx,
            app_handle: RwLock::new(None),
            last_oauth_callback: RwLock::new(None),
        }
    }

    pub fn status(&self) -> VnasStatus {
        self.status.read().reported()
    }

    /// Apply `f` to the status under one write lock, so a change any other status
    /// writer makes between a separate read and write is never overwritten.
    pub fn update_status(&self, f: impl FnOnce(&mut VnasStatus)) {
        f(&mut self.status.write().status);
    }

    /// Apply `f` to the status unless a sign-in, a newer connect or a disconnect's reset has
    /// bumped the connect epoch since `epoch` was read. The compare and `f` run under
    /// one status write lock, the lock every bump happens under. Returns whether `f`
    /// ran.
    pub(super) fn update_status_if_epoch(
        &self,
        epoch: u64,
        f: impl FnOnce(&mut VnasStatus),
    ) -> bool {
        self.status
            .write()
            .if_epoch(epoch, |cell| f(&mut cell.status))
            .is_some()
    }

    /// Run `f` on the status cell under one write lock, unless the connect epoch moved
    /// since `epoch` was read; returns what `f` returned, or `None` when it did not run.
    pub(super) fn with_cell_if_epoch<R>(
        &self,
        epoch: u64,
        f: impl FnOnce(&mut StatusCell<SessionToken>) -> R,
    ) -> Option<R> {
        self.status.write().if_epoch(epoch, f)
    }

    /// The connect epoch now, for a writer that later checks it is still the current one.
    pub(super) fn connect_epoch(&self) -> u64 {
        self.status.read().connect_epoch
    }

    /// Start a sign-in (`StatusCell::begin_sign_in`) and announce the end of a session still
    /// held. The caller holds the service lock it stored the sign-in's service under, so a
    /// pending sign-in and its service are always seen together.
    pub(super) fn begin_sign_in(&self, app: &AppHandle, environment: Environment) {
        let mut cell = self.status.write();
        let events = cell.begin_sign_in(environment);
        announce(app, &cell, &events);
    }

    /// Whether the sign-in begun under `epoch` still waits for its callback link.
    pub(super) fn is_sign_in_pending(&self, epoch: u64) -> bool {
        self.status.read().pending_sign_in() == Some(epoch)
    }

    /// Whether a session is live now: the answer to the link of a sign-in that a newer one or
    /// a disconnect overtook.
    pub(super) fn has_live_session(&self) -> bool {
        is_session_live(self.status.read().status.state)
    }

    /// Write a failed sign-in's error and `Disconnected` (`StatusCell::fail_sign_in`), unless
    /// the connect epoch moved since `epoch` was read. Returns whether it wrote.
    pub(super) fn fail_sign_in(&self, epoch: u64, error: String) -> bool {
        self.status.write().fail_sign_in(epoch, error)
    }

    /// Reset the status after a disconnect (`StatusCell::reset_for_disconnect`) and
    /// announce it, so a connect's or a forwarder's status write lands before this reset
    /// or not at all.
    pub(super) fn reset_for_disconnect(&self, app: &AppHandle) {
        let mut cell = self.status.write();
        let events = cell.reset_for_disconnect();
        announce(app, &cell, &events);
    }

    /// Forget the previous service's sessions (`StatusCell::forget_service`) and announce
    /// the end of one still held. Called when a restored login's or a YAAT Local sign-in's
    /// service replaces the stored one.
    pub(super) fn forget_session(&self, app: &AppHandle) {
        let mut cell = self.status.write();
        let events = cell.forget_service();
        announce(app, &cell, &events);
    }

    /// Keep the joined session's airports and cache them as the session facilities
    /// (what remote clients see in the airport selector), unless the session changed
    /// since `generation` was read or `token` (the session the airports were read
    /// from) is not the joined session the host holds. The checks, the store and the
    /// cache write run under one status write lock. Returns whether they are for the session the host holds.
    pub(super) fn store_airports(
        &self,
        generation: u64,
        token: SessionToken,
        airports: Vec<String>,
    ) -> bool {
        let mut cell = self.status.write();
        if !cell
            .session
            .store_airports_of_session(generation, token, airports)
        {
            return false;
        }
        cache_session_facilities(&cell);
        true
    }

    /// Keep the airports of the session `token` names and cache them as the session
    /// facilities, only while it is the joined session the host holds. The check, the
    /// store and the cache write run under one status write lock. Returns whether it
    /// stored them.
    pub(super) fn store_session_airports(
        &self,
        token: SessionToken,
        airports: Vec<String>,
    ) -> bool {
        let mut cell = self.status.write();
        if !cell.session.store_airports_of(token, airports) {
            return false;
        }
        cache_session_facilities(&cell);
        true
    }

    #[cfg(test)]
    pub(super) fn set_error(&self, error: Option<String>) {
        self.status.write().status.error = error;
    }

    /// Remove a facility from the subscriptions, cancel any subscribe in flight for it and
    /// announce the list. Returns whether the facility was subscribed or pending.
    pub(super) fn remove_facility(&self, app: &AppHandle, facility_id: &str) -> bool {
        let mut cell = self.status.write();
        let events = cell.remove_facility(facility_id);
        announce(app, &cell, &events);
        !events.is_empty()
    }

    /// Keep `handle` as the event forwarder, aborting the forwarder it replaces.
    ///
    /// Every `vnas_connect` on the same service spawns a forwarder; without the abort
    /// each earlier one would keep emitting every update again.
    pub(super) fn replace_event_forwarder(&self, handle: JoinHandle<()>) {
        if let Some(previous) = self.event_forwarder.lock().replace(handle) {
            previous.abort();
        }
    }

    /// Drop the stored event forwarder's handle if it is the task `id`, leaving a
    /// newer connect's forwarder in place.
    pub(super) fn clear_event_forwarder_if(&self, id: TaskId) {
        let mut stored = self.event_forwarder.lock();
        if stored
            .as_ref()
            .is_some_and(|forwarder| forwarder.id() == id)
        {
            *stored = None;
        }
    }

    /// Abort the event forwarder, if one is running, and return its handle so the
    /// caller can wait for it to stop.
    pub(super) fn abort_event_forwarder(&self) -> Option<JoinHandle<()>> {
        let forwarder = self.event_forwarder.lock().take();
        if let Some(forwarder) = &forwarder {
            forwarder.abort();
        }
        forwarder
    }

    /// Clone the current service out of its lock, so no guard is held while a call on
    /// it awaits: a disconnect's write lock then never waits on one.
    pub(super) async fn current_service(&self) -> Option<Arc<VnasService>> {
        self.service.read().await.clone()
    }
}

impl Default for VnasState {
    fn default() -> Self {
        Self::new()
    }
}

/// Initialize vNAS state for Tauri app.
/// Call this in the Tauri setup closure.
pub fn init_vnas_state(app: &AppHandle) {
    app.manage(VnasState::new());
}

// =========================================================================
// HELPER FUNCTIONS (for server/observations.rs WebSocket handler)
// =========================================================================

/// Get the current vNAS state string synchronously (for WebSocket init message).
/// Returns "disconnected" if not set.
pub fn get_state_sync() -> String {
    CACHED_VNAS_STATE
        .lock()
        .ok()
        .and_then(|guard| guard.clone())
        .unwrap_or_else(|| "disconnected".to_string())
}

/// Get session facilities synchronously (for WebSocket init message).
/// Returns the cached session facilities from the most recent fetch.
pub fn get_session_facilities_sync() -> Vec<String> {
    CACHED_SESSION_FACILITIES
        .lock()
        .ok()
        .map(|guard| guard.clone())
        .unwrap_or_default()
}

/// Get subscribed facilities synchronously (for WebSocket init message).
/// Returns the cached subscribed facilities from the most recent state update.
pub fn get_subscribed_facilities_sync() -> Vec<String> {
    CACHED_SUBSCRIBED_FACILITIES
        .lock()
        .ok()
        .map(|guard| guard.clone())
        .unwrap_or_default()
}
