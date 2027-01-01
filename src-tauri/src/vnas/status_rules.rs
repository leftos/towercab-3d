//! The rules by which the vNAS status changes, and the events that announce a change.

use super::types::{SessionKind, SessionState, VnasStatus};
use serde::Serialize;

/// Why a hub subscribe failed, as far as showing it to the user goes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[cfg_attr(not(feature = "vnas"), allow(dead_code))] // only the vNAS build subscribes
pub(super) enum SubscribeFailure {
    /// The session the subscribe named is no longer the joined one; the next session's
    /// `Subscribing` subscribes again
    StaleSession,
    /// The service has no connection: torn down meanwhile (a kick, or a disconnect)
    NotConnected,
    /// Any other failure
    Failed,
}

/// What the host does about a failed hub subscribe.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[cfg_attr(not(feature = "vnas"), allow(dead_code))] // only the vNAS build subscribes
pub(super) enum SubscribeOutcome {
    /// The failure was written as the status error and is returned to the caller
    ShowError,
    /// Not a failure worth showing; nothing changes
    Ignore,
}

/// Write a session state the service reported into `status`.
///
/// The hub drops a connection's subscriptions whenever its session changes, so
/// `Disconnected`, `WaitingForSession` and `Subscribing` (a new session) clear them; the
/// caller (`StatusCell::apply_session_state`) then drops its subscribes in flight, and
/// `apply_session_change_with_cell` ends the joined session too. Reaching `Subscribing` also clears the
/// error (a refused room join leaves one behind while waiting) and a non-forcible session
/// end. Returns whether the subscriptions were cleared.
#[cfg_attr(not(feature = "vnas"), allow(dead_code))] // the vNAS forwarder's rule, tested in both builds
pub(super) fn apply_session_change(status: &mut VnasStatus, new_state: SessionState) -> bool {
    status.state = new_state;
    let dropped = matches!(
        new_state,
        SessionState::Disconnected | SessionState::WaitingForSession | SessionState::Subscribing
    );
    if dropped {
        status.subscribed_facilities.clear();
    }
    if new_state == SessionState::Subscribing {
        status.error = None;
        if status
            .last_session_end
            .as_ref()
            .is_some_and(|end| !end.forcible)
        {
            status.last_session_end = None;
        }
    }
    dropped
}

/// Whether `state` is a session connecting or active. A connect then does nothing, so a
/// callback link that comes with no sign-in pending is accepted only then: with no session
/// either, it belongs to a sign-in that is over.
#[cfg_attr(not(feature = "vnas"), allow(dead_code))] // the vNAS sign-in's and connect's rule, tested in both builds
pub(super) fn is_session_live(state: SessionState) -> bool {
    matches!(
        state,
        SessionState::Connecting
            | SessionState::JoiningSession
            | SessionState::WaitingForSession
            | SessionState::Subscribing
            | SessionState::Connected
    )
}

/// What `vnas-state-changed` carries: the state, and the serial of the session it belongs to.
#[cfg_attr(not(feature = "vnas"), allow(dead_code))] // the vNAS forwarder's events, tested in both builds
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct StateChange {
    pub(super) state: SessionState,
    /// `None` while no session is joined
    pub(super) session_serial: Option<u64>,
}

/// One frontend event announcing a status change.
#[cfg_attr(not(feature = "vnas"), allow(dead_code))] // the vNAS forwarder's events, tested in both builds
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum StatusEvent {
    /// `vnas-state-changed`
    State(StateChange),
    /// `vnas-subscriptions-changed` with the whole list
    Subscriptions(Vec<String>),
    /// `vnas-error`
    Error(String),
}

/// The events announcing `new_state` of the session `session_serial`, in emit order;
/// `dropped` says the change cleared the subscriptions. The state goes first: the frontend
/// drops the old session's airports and holds its subscribes for the joined session's
/// follow on the state, so the subscribe effects the cleared list then re-runs find nothing
/// of the old session to subscribe.
#[cfg_attr(not(feature = "vnas"), allow(dead_code))] // the vNAS forwarder's rule, tested in both builds
pub(super) fn session_change_events(
    new_state: SessionState,
    session_serial: Option<u64>,
    dropped: bool,
) -> Vec<StatusEvent> {
    let mut events = vec![StatusEvent::State(StateChange {
        state: new_state,
        session_serial,
    })];
    if dropped {
        events.push(StatusEvent::Subscriptions(Vec::new()));
    }
    events
}

/// How a connect (`VnasService::connect`) ended, as far as the status goes.
#[cfg_attr(not(feature = "vnas"), allow(dead_code))] // the vNAS connect's rule, tested in both builds
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum ConnectOutcome {
    /// The connect joined or is waiting for a session
    Connected,
    /// A teardown cancelled the connect
    Cancelled,
    /// The connect failed, with the error to show
    Failed(String),
}

/// What a connect's result writes into the status, if anything: the event forwarder
/// owns every state a connect that succeeded went through, and a cancelled connect's
/// teardown reports its own `Disconnected`, so only a failure writes (`Disconnected`
/// with its error).
#[cfg_attr(not(feature = "vnas"), allow(dead_code))] // the vNAS connect's rule, tested in both builds
pub(super) fn connect_result_write(
    outcome: ConnectOutcome,
) -> Option<(SessionState, Option<String>)> {
    match outcome {
        ConnectOutcome::Connected | ConnectOutcome::Cancelled => None,
        ConnectOutcome::Failed(error) => Some((SessionState::Disconnected, Some(error))),
    }
}

/// Pass every event from `events` to `handle` until the channel closes.
///
/// A receiver that falls more than the channel's capacity behind loses the oldest events.
/// The forwarder then applies every event it still holds, runs `resync` once, inline on
/// this task, so it reads the service's state after everything it applied and before
/// anything newer, and carries on.
#[cfg(any(feature = "vnas", test))]
pub(super) async fn forward_events<E, F, R, Fut>(
    mut events: tokio::sync::broadcast::Receiver<E>,
    mut handle: F,
    mut resync: R,
) where
    E: Clone,
    F: FnMut(E),
    R: FnMut() -> Fut,
    Fut: std::future::Future<Output = ()>,
{
    use tokio::sync::broadcast::error::{RecvError, TryRecvError};
    loop {
        match events.recv().await {
            Ok(event) => handle(event),
            Err(RecvError::Lagged(n)) => {
                tracing::warn!("[vNAS] event forwarder lagged, skipped {n} events; re-syncing");
                loop {
                    match events.try_recv() {
                        Ok(event) => handle(event),
                        Err(TryRecvError::Lagged(n)) => {
                            tracing::warn!(
                                "[vNAS] event forwarder lagged again, skipped {n} events"
                            );
                        }
                        Err(TryRecvError::Empty | TryRecvError::Closed) => break,
                    }
                }
                resync().await;
            }
            Err(RecvError::Closed) => return,
        }
    }
}

/// What a re-sync after lost events changes in the host's session state.
#[cfg_attr(not(feature = "vnas"), allow(dead_code))] // the vNAS forwarder's rule, tested in both builds
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum ResyncChange<T> {
    /// The host is up to date with the service's session
    Keep,
    /// Same session, further on: write the state
    Advance(SessionState),
    /// The service holds a session the host does not: join it
    Join { token: T, kind: SessionKind },
    /// The service holds no session: write its state and drop the ended session's rest
    End(SessionState),
}

/// A re-sync after lost events: the session change, and the reason of a forcible end the
/// service still holds, to show unless the host already shows it.
#[cfg_attr(not(feature = "vnas"), allow(dead_code))] // the vNAS forwarder's rule, tested in both builds
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Resync<T> {
    pub(super) change: ResyncChange<T>,
    pub(super) forced_end: Option<String>,
}

/// Bring the host up to date with the service after the forwarder lost events.
///
/// The token decides. A service session the host does not hold is joined as `Subscribing`,
/// whatever state was read: the frontend follows a session only from there. The same
/// session never moves backwards: only `Connected` the host has not reached yet is written.
///
/// With no service session, `Subscribing` or `Connected` is a torn read, the state read
/// before a session's end and the session after it, and the event of that end is still
/// queued: nothing is written. Any other state is written, unless the host is there already
/// with no session either. The service's forcible end reason (kept until its next connect)
/// comes along to be shown.
#[cfg_attr(not(feature = "vnas"), allow(dead_code))] // the vNAS forwarder's rule, tested in both builds
pub(super) fn resync_action<T: Copy + Eq>(
    host_state: SessionState,
    host_token: Option<T>,
    service_state: SessionState,
    service_session: Option<(T, SessionKind)>,
    forced_reason: Option<String>,
) -> Resync<T> {
    let change = match service_session {
        Some((token, _)) if host_token == Some(token) => {
            let ahead =
                service_state == SessionState::Connected && host_state != SessionState::Connected;
            if ahead {
                ResyncChange::Advance(SessionState::Connected)
            } else {
                ResyncChange::Keep
            }
        }
        Some((token, kind)) => ResyncChange::Join { token, kind },
        None => {
            let torn = matches!(
                service_state,
                SessionState::Subscribing | SessionState::Connected
            );
            if torn || (host_token.is_none() && host_state == service_state) {
                ResyncChange::Keep
            } else {
                ResyncChange::End(service_state)
            }
        }
    };
    Resync {
        change,
        forced_end: forced_reason,
    }
}

/// Write a state a connect publishes into `status`, with `error` when given. Starting a
/// connect (`Connecting`) clears the previous error and session end, a kick's included.
#[cfg_attr(not(feature = "vnas"), allow(dead_code))] // the vNAS connect's rule, tested in both builds
pub(super) fn apply_connect_state(
    status: &mut VnasStatus,
    new_state: SessionState,
    error: Option<String>,
) {
    if new_state == SessionState::Connecting {
        status.error = None;
        status.last_session_end = None;
    }
    status.state = new_state;
    if error.is_some() {
        status.error = error;
    }
}

/// Show a forcible end's `reason` as the status error, unless a connect has started since
/// (it cleared the forcible session end). Returns whether the error was set.
#[cfg_attr(not(feature = "vnas"), allow(dead_code))] // the vNAS forwarder's rule, tested in both builds
pub(super) fn apply_forced_end_error(status: &mut VnasStatus, reason: Option<String>) -> bool {
    let forced = status
        .last_session_end
        .as_ref()
        .is_some_and(|end| end.forcible);
    match reason {
        Some(reason) if forced => {
            status.error = Some(reason);
            true
        }
        _ => false,
    }
}

/// Settle a failed subscribe against `status`, writing `error` as the status error only
/// when it is shown.
///
/// A stale session is not a failure (the next one's follow subscribes again), and neither
/// is a service with no connection (a kick's reason must stay the shown error) or a subscribe the
/// host's own disconnect cut off; anything else is shown.
#[cfg_attr(not(feature = "vnas"), allow(dead_code))] // the vNAS subscribe's rule, tested in both builds
pub(super) fn settle_subscribe_failure(
    status: &mut VnasStatus,
    failure: SubscribeFailure,
    disconnecting: bool,
    error: &str,
) -> SubscribeOutcome {
    match failure {
        SubscribeFailure::StaleSession | SubscribeFailure::NotConnected => SubscribeOutcome::Ignore,
        _ if disconnecting => SubscribeOutcome::Ignore,
        SubscribeFailure::Failed => {
            status.error = Some(error.to_string());
            SubscribeOutcome::ShowError
        }
    }
}
