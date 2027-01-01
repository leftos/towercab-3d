//! What the host knows of the vNAS session and status, behind one lock.

use super::status_rules::{
    apply_connect_state, apply_forced_end_error, apply_session_change, is_session_live,
    session_change_events, settle_subscribe_failure, Resync, ResyncChange, StatusEvent,
    SubscribeFailure, SubscribeOutcome,
};
use super::types::{Environment, SessionEndInfo, SessionKind, SessionState, VnasStatus};
#[cfg(any(feature = "vnas", test))]
use crate::server::ObservationMessage;
use parking_lot::RwLock;

/// What the host knows of the joined session: the token naming it for subscribes (`T`),
/// its kind and its airports, and a generation that moves on every session change.
///
/// A value read before a session change is stored only if the generation it was read
/// under is still the current one, so nothing of an ended session outlives its change.
#[cfg(any(feature = "vnas", test))]
#[derive(Debug)]
pub(super) struct SessionCell<T> {
    token: Option<T>,
    kind: Option<SessionKind>,
    airports: Vec<String>,
    pub(super) generation: u64,
}

#[cfg(any(feature = "vnas", test))]
impl<T> Default for SessionCell<T> {
    fn default() -> Self {
        Self {
            token: None,
            kind: None,
            airports: Vec::new(),
            generation: 0,
        }
    }
}

#[cfg(any(feature = "vnas", test))]
impl<T: Copy + Eq> SessionCell<T> {
    pub(super) fn token(&self) -> Option<T> {
        self.token
    }

    /// The joined session's serial: the generation it was joined under, `None` while no
    /// session is joined.
    pub(super) fn serial(&self) -> Option<u64> {
        self.token.is_some().then_some(self.generation)
    }

    pub(super) fn kind(&self) -> Option<SessionKind> {
        self.kind
    }

    pub(super) fn airports(&self) -> &[String] {
        &self.airports
    }

    /// Keep the joined session's airports, unless the generation moved since
    /// `generation` was read. Returns whether they were accepted (`keep_airports`).
    pub(super) fn store_airports(&mut self, generation: u64, airports: Vec<String>) -> bool {
        if self.generation != generation {
            return false;
        }
        self.keep_airports(airports);
        true
    }

    /// Keep a lookup's answer for the joined session. An empty answer, which a failed
    /// lookup also gives, leaves the list the session already has.
    fn keep_airports(&mut self, airports: Vec<String>) {
        if !airports.is_empty() {
            self.airports = airports;
        }
    }

    /// Whether `token` names the joined session this cell holds.
    fn holds(&self, token: T) -> bool {
        self.token == Some(token)
    }

    /// Keep `airports` as the joined session's, only while `token` names the joined
    /// session: airports read from a session that has since changed are not kept. Returns
    /// whether they were accepted (`keep_airports`).
    pub(super) fn store_airports_of(&mut self, token: T, airports: Vec<String>) -> bool {
        if !self.holds(token) {
            return false;
        }
        self.keep_airports(airports);
        true
    }

    /// Keep `airports` as the joined session's, only while the generation is still
    /// `generation` and `token` names the joined session: the service's current session
    /// can be newer than the one the host has applied. Returns whether they were stored.
    pub(super) fn store_airports_of_session(
        &mut self,
        generation: u64,
        token: T,
        airports: Vec<String>,
    ) -> bool {
        self.holds(token) && self.store_airports(generation, airports)
    }

    /// Forget the token, the kind and the airports.
    pub(super) fn forget(&mut self) {
        self.token = None;
        self.kind = None;
        self.airports.clear();
    }

    /// Move the generation on: whatever was read before is not stored.
    pub(super) fn bump(&mut self) {
        self.generation += 1;
    }

    /// End the joined session: forget it and move the generation on, so nothing read of
    /// it before is stored.
    pub(super) fn end(&mut self) {
        self.forget();
        self.bump();
    }

    /// Join a new session: end the one stored, then keep the new session's token and kind
    /// under the generation that moved to. Returns that generation.
    pub(super) fn join(&mut self, token: T, kind: SessionKind) -> u64 {
        self.end();
        self.token = Some(token);
        self.kind = Some(kind);
        self.generation
    }
}

/// Write a session state the service reported into `status` (`apply_session_change`)
/// and, when the session changed, end the joined session in `session`. Returns whether
/// the session changed.
#[cfg(any(feature = "vnas", test))]
pub(super) fn apply_session_change_with_cell<T: Copy + Eq>(
    status: &mut VnasStatus,
    session: &mut SessionCell<T>,
    new_state: SessionState,
) -> bool {
    let dropped = apply_session_change(status, new_state);
    if dropped {
        session.end();
    }
    dropped
}

/// The status reported to the frontend, plus the facilities whose hub subscribe is in
/// flight, the joined session (`T` is its token) and the connect epoch. One lock guards
/// them all, so checking and claiming a facility is one step, and so is checking the
/// connect epoch and writing under it.
#[cfg(any(feature = "vnas", test))]
#[cfg_attr(not(feature = "vnas"), allow(dead_code))] // the claim counter is read only by the vNAS build
#[derive(Debug)]
pub(super) struct StatusCell<T> {
    pub(super) status: VnasStatus,
    /// Facility id → the token of the claim that owns its in-flight subscribe.
    pub(super) pending_subscribes: std::collections::HashMap<String, u64>,
    /// The last claim token handed out; each claim takes the next one.
    pub(super) last_claim_token: u64,
    /// The joined session's token for `subscribe_towercab` (never leaves the host), its
    /// kind (reported as the status's `session_kind`) and its airports.
    pub(super) session: SessionCell<T>,
    /// Bumped by every sign-in's start (`begin_sign_in`), every connect's start
    /// (`begin_connect`) and every disconnect's reset; a writer holding an older value (a
    /// sign-in or a connect that a newer one or a disconnect overtook, or a connect's event
    /// forwarder) writes nothing.
    pub(super) connect_epoch: u64,
}

#[cfg(any(feature = "vnas", test))]
impl<T> Default for StatusCell<T> {
    fn default() -> Self {
        Self {
            status: VnasStatus::default(),
            pending_subscribes: std::collections::HashMap::new(),
            last_claim_token: 0,
            session: SessionCell::default(),
            connect_epoch: 0,
        }
    }
}

/// A connect `StatusCell::begin_connect` started: its epoch and the events announcing it.
#[cfg(any(feature = "vnas", test))]
#[derive(Debug, PartialEq, Eq)]
pub(super) struct StartedConnect {
    pub(super) epoch: u64,
    pub(super) events: Vec<StatusEvent>,
}

/// A join `StatusCell::apply_join` applied: the generation (and serial) the session was
/// joined under and the events announcing it.
#[cfg(any(feature = "vnas", test))]
#[derive(Debug, PartialEq, Eq)]
pub(super) struct AppliedJoin {
    pub(super) generation: u64,
    pub(super) events: Vec<StatusEvent>,
}

/// A facility claimed for one hub subscribe, with what the subscribe needs, all read under
/// the lock that granted the claim.
#[cfg(any(feature = "vnas", test))]
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct SubscribeClaim<T> {
    facility_id: String,
    /// Names this claim: an unsubscribe or a session change cancels it, and a newer claim of
    /// the facility has another token
    claim_token: u64,
    /// The session to name to the hub
    pub(super) session: T,
    /// The connect epoch the claim was granted under
    pub(super) epoch: u64,
}

/// Why `StatusCell` refused to claim a facility.
#[cfg(any(feature = "vnas", test))]
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum ClaimRefusal {
    /// The caller saw another session than the held one, or none is held
    OtherSession {
        asked: Option<u64>,
        held: Option<u64>,
    },
    /// The held session does not offer the facility
    NotOffered,
    /// The facility is subscribed, or a subscribe for it is in flight
    AlreadyClaimed,
}

#[cfg(any(feature = "vnas", test))]
impl<T: Copy + Eq> StatusCell<T> {
    /// The status as the frontend sees it: the kind and the serial are the session cell's.
    pub(super) fn reported(&self) -> VnasStatus {
        VnasStatus {
            session_kind: self.session.kind(),
            session_serial: self.session.serial(),
            ..self.status.clone()
        }
    }

    /// End the session in progress with `new_state`, whatever that state is: no
    /// subscriptions, no subscribes in flight, no joined session. Returns the events
    /// announcing it.
    fn end_session(&mut self, new_state: SessionState) -> Vec<StatusEvent> {
        apply_session_change(&mut self.status, new_state);
        self.status.subscribed_facilities.clear();
        self.pending_subscribes.clear();
        self.session.end();
        session_change_events(new_state, None, true)
    }

    /// End the joined session as `Disconnected` if one is held, so the write that follows
    /// never leaves a session behind. Returns the events announcing the end.
    fn end_held_session(&mut self) -> Vec<StatusEvent> {
        if self.session.token().is_none() {
            return Vec::new();
        }
        self.end_session(SessionState::Disconnected)
    }

    /// Apply a session state the service reported (`apply_session_change_with_cell`);
    /// when the session changed, also drop every subscribe in flight. Returns the events
    /// announcing it.
    pub(super) fn apply_session_state(&mut self, new_state: SessionState) -> Vec<StatusEvent> {
        let dropped =
            apply_session_change_with_cell(&mut self.status, &mut self.session, new_state);
        if dropped {
            self.pending_subscribes.clear();
        }
        session_change_events(new_state, self.session.serial(), dropped)
    }

    /// Apply a join the service reported: `Subscribing` (`apply_session_change`), every
    /// subscribe in flight dropped, then the joined session's token and kind stored under
    /// the generation the join moved to (`SessionCell::join`). A join of the session already
    /// held changes nothing and returns `None`.
    pub(super) fn apply_join(&mut self, token: T, kind: SessionKind) -> Option<AppliedJoin> {
        if self.session.holds(token) {
            return None;
        }
        apply_session_change(&mut self.status, SessionState::Subscribing);
        self.pending_subscribes.clear();
        let generation = self.session.join(token, kind);
        let events = session_change_events(SessionState::Subscribing, Some(generation), true);
        Some(AppliedJoin { generation, events })
    }

    /// Start a sign-in to `environment`: end a session still held, write `Authenticating`
    /// with no error and no session end, and bump the connect epoch, so an older sign-in,
    /// connect or event forwarder writes nothing from here on. Returns the events announcing
    /// the end of a session still held; `Authenticating` itself is not announced.
    pub(super) fn begin_sign_in(&mut self, environment: Environment) -> Vec<StatusEvent> {
        let events = self.end_held_session();
        self.status.state = SessionState::Authenticating;
        self.status.environment = environment;
        self.status.error = None;
        self.status.last_session_end = None;
        self.connect_epoch += 1;
        events
    }

    /// The epoch of the sign-in waiting for its callback link, `None` while none is.
    pub(super) fn pending_sign_in(&self) -> Option<u64> {
        (self.status.state == SessionState::Authenticating).then_some(self.connect_epoch)
    }

    /// Write a failed sign-in's `error` and `Disconnected`, unless the connect epoch moved
    /// since `epoch` was read: a newer sign-in, a connect or a disconnect owns the status
    /// then. Returns whether it wrote.
    pub(super) fn fail_sign_in(&mut self, epoch: u64, error: String) -> bool {
        self.if_epoch(epoch, |cell| {
            cell.status.state = SessionState::Disconnected;
            cell.status.error = Some(error);
        })
        .is_some()
    }

    /// Start a connect: refused (`None`) while a session is connecting or active,
    /// otherwise writes `Connecting` (`apply_connect_state`), bumps the connect epoch and
    /// returns it. Every later write of that connect and of its event forwarder goes
    /// through `if_epoch` with it, so a connect or a forwarder a newer connect or a
    /// disconnect overtook writes nothing.
    pub(super) fn begin_connect(&mut self) -> Option<StartedConnect> {
        if is_session_live(self.status.state) {
            return None;
        }
        let events = self.apply_connect_state(SessionState::Connecting, None);
        self.connect_epoch += 1;
        Some(StartedConnect {
            epoch: self.connect_epoch,
            events,
        })
    }

    /// Write a state a connect publishes (the free `apply_connect_state`), ending a session
    /// still held first: neither a connect that starts nor one that failed has one. Returns
    /// the events announcing it.
    pub(super) fn apply_connect_state(
        &mut self,
        new_state: SessionState,
        error: Option<String>,
    ) -> Vec<StatusEvent> {
        let mut events = self.end_held_session();
        apply_connect_state(&mut self.status, new_state, error);
        events.extend(session_change_events(new_state, None, false));
        events
    }

    /// Run `f` on the cell unless the connect epoch moved since `epoch` was read; returns
    /// what `f` returned, or `None` when it did not run.
    pub(super) fn if_epoch<R>(&mut self, epoch: u64, f: impl FnOnce(&mut Self) -> R) -> Option<R> {
        (self.connect_epoch == epoch).then(|| f(self))
    }

    /// Reset the status after a disconnect: state `Disconnected`, no subscriptions or
    /// subscribes in flight, no error, no joined session. Bumps the connect epoch, so a
    /// connect's or a forwarder's write lands before this reset or not at all. Returns the
    /// events announcing it.
    pub(super) fn reset_for_disconnect(&mut self) -> Vec<StatusEvent> {
        self.connect_epoch += 1;
        let events = self.end_session(SessionState::Disconnected);
        self.status.error = None;
        events
    }

    /// Forget everything about the previous service's sessions: the joined one, if its end
    /// has not been applied yet, and how the last one ended. A sign-in under way keeps its
    /// `Authenticating`, which its callback needs. Returns the events announcing the end of
    /// a session still held.
    pub(super) fn forget_service(&mut self) -> Vec<StatusEvent> {
        let authenticating = self.status.state == SessionState::Authenticating;
        let events = self.end_held_session();
        if authenticating {
            self.status.state = SessionState::Authenticating;
        }
        self.status.last_session_end = None;
        events
    }

    /// The message telling remote browsers the session's airports and the subscriptions,
    /// only when the airports differ from `told`, the list they were last told.
    pub(super) fn session_news(&self, told: &[String]) -> Option<ObservationMessage> {
        let airports = self.session.airports();
        (airports != told).then(|| ObservationMessage::SessionFacilities {
            session_facilities: airports.to_vec(),
            subscribed_facilities: self.status.subscribed_facilities.clone(),
        })
    }

    /// Claim a facility for a hub subscribe on the session `serial` names, the one the
    /// caller saw. Refused when that is not the held session, or when the facility is
    /// subscribed or its subscribe in flight. Every claim is settled by one
    /// `finish_subscribe`, `fail_subscribe` or `release_claim` (`PendingSubscribe`).
    pub(super) fn claim_subscribe(
        &mut self,
        serial: Option<u64>,
        facility_id: &str,
    ) -> Result<SubscribeClaim<T>, ClaimRefusal> {
        let held = self.session.serial();
        let session = match self.session.token() {
            Some(token) if serial == held => token,
            _ => {
                return Err(ClaimRefusal::OtherSession {
                    asked: serial,
                    held,
                })
            }
        };
        let subscribed = &self.status.subscribed_facilities;
        if subscribed.iter().any(|f| f == facility_id)
            || self.pending_subscribes.contains_key(facility_id)
        {
            return Err(ClaimRefusal::AlreadyClaimed);
        }
        self.last_claim_token += 1;
        self.pending_subscribes
            .insert(facility_id.to_string(), self.last_claim_token);
        Ok(SubscribeClaim {
            facility_id: facility_id.to_string(),
            claim_token: self.last_claim_token,
            session,
            epoch: self.connect_epoch,
        })
    }

    /// `claim_subscribe` for a remote browser, which names no session: the facility must be
    /// one the held session offers, and the claim is for that session.
    pub(super) fn claim_remote_subscribe(
        &mut self,
        facility_id: &str,
    ) -> Result<SubscribeClaim<T>, ClaimRefusal> {
        if !self.session.airports().iter().any(|f| f == facility_id) {
            return Err(ClaimRefusal::NotOffered);
        }
        self.claim_subscribe(self.session.serial(), facility_id)
    }

    /// Release `claim` if it still owns its facility. Returns whether it did: an unsubscribe,
    /// a session change or a disconnect cancels a claim, and a newer claim of the facility
    /// is left alone.
    pub(super) fn release_claim(&mut self, claim: &SubscribeClaim<T>) -> bool {
        let owns = self.pending_subscribes.get(&claim.facility_id) == Some(&claim.claim_token);
        if owns {
            self.pending_subscribes.remove(&claim.facility_id);
        }
        owns
    }

    /// Record the facility of `claim` as subscribed, only while the claim still owns it.
    /// Returns the event announcing the new list, or nothing when the claim was cancelled.
    pub(super) fn finish_subscribe(&mut self, claim: &SubscribeClaim<T>) -> Vec<StatusEvent> {
        if !self.release_claim(claim) {
            return Vec::new();
        }
        self.status
            .subscribed_facilities
            .push(claim.facility_id.clone());
        vec![self.subscriptions_event()]
    }

    /// Settle the failed subscribe of `claim` (`settle_subscribe_failure`), writing its
    /// error only while the claim still owns the facility: an error of an ended session or
    /// of a cancelled subscribe is not the current one's. `service_gone` says a disconnect
    /// took the service out.
    pub(super) fn fail_subscribe(
        &mut self,
        claim: &SubscribeClaim<T>,
        failure: SubscribeFailure,
        service_gone: bool,
        error: &str,
    ) -> SubscribeOutcome {
        if !self.release_claim(claim) {
            return SubscribeOutcome::Ignore;
        }
        let disconnecting = service_gone || self.connect_epoch != claim.epoch;
        settle_subscribe_failure(&mut self.status, failure, disconnecting, error)
    }

    /// Remove a facility from the subscriptions and cancel any subscribe in flight for it.
    /// Returns the event announcing the list, or nothing when it was neither.
    pub(super) fn remove_facility(&mut self, facility_id: &str) -> Vec<StatusEvent> {
        let was_pending = self.pending_subscribes.remove(facility_id).is_some();
        let subscribed = &mut self.status.subscribed_facilities;
        let count = subscribed.len();
        subscribed.retain(|f| f != facility_id);
        if was_pending || subscribed.len() != count {
            vec![self.subscriptions_event()]
        } else {
            Vec::new()
        }
    }

    /// The event announcing the subscriptions as they are now.
    fn subscriptions_event(&self) -> StatusEvent {
        StatusEvent::Subscriptions(self.status.subscribed_facilities.clone())
    }

    /// Apply a re-sync (`resync_action`) and return what it wrote, for the caller to
    /// announce.
    pub(super) fn apply_resync(&mut self, resync: Resync<T>) -> ResyncWrites {
        let mut writes = ResyncWrites::default();
        match resync.change {
            ResyncChange::Keep => {}
            ResyncChange::Advance(new_state) => writes.events = self.apply_session_state(new_state),
            ResyncChange::End(new_state) => writes.events = self.end_session(new_state),
            ResyncChange::Join { token, kind } => {
                if let Some(join) = self.apply_join(token, kind) {
                    writes.events = join.events;
                    writes.joined_generation = Some(join.generation);
                }
            }
        }
        if let Some(reason) = resync.forced_end {
            writes.events.extend(self.restore_forced_end(reason));
        }
        writes
    }

    /// Record a forcible end with `reason` and show it as the status error, unless it is
    /// already the error shown. Returns the event announcing it when it was newly shown.
    fn restore_forced_end(&mut self, reason: String) -> Option<StatusEvent> {
        if self.status.error.as_deref() == Some(reason.as_str()) {
            return None;
        }
        self.status.last_session_end = Some(SessionEndInfo {
            reason: reason.clone(),
            forcible: true,
        });
        apply_forced_end_error(&mut self.status, Some(reason.clone()))
            .then_some(StatusEvent::Error(reason))
    }
}

/// A claimed in-flight subscribe on the cell behind `status`; dropping it releases the claim.
///
/// Release on drop covers every way out of a subscribe: an early return, or a caller that
/// drops the future mid-await.
#[cfg(any(feature = "vnas", test))]
pub(super) struct PendingSubscribe<'a, T: Copy + Eq> {
    status: &'a RwLock<StatusCell<T>>,
    claim: SubscribeClaim<T>,
    settled: bool,
}

#[cfg(any(feature = "vnas", test))]
impl<'a, T: Copy + Eq> PendingSubscribe<'a, T> {
    pub(super) fn new(status: &'a RwLock<StatusCell<T>>, claim: SubscribeClaim<T>) -> Self {
        Self {
            status,
            claim,
            settled: false,
        }
    }

    /// Settle the claim with `f`, which runs under one status write lock and finishes or
    /// fails it; returns what `f` returned.
    pub(super) fn settle<R>(
        mut self,
        f: impl FnOnce(&mut StatusCell<T>, &SubscribeClaim<T>) -> R,
    ) -> R {
        self.settled = true;
        f(&mut self.status.write(), &self.claim)
    }
}

#[cfg(any(feature = "vnas", test))]
impl<T: Copy + Eq> Drop for PendingSubscribe<'_, T> {
    fn drop(&mut self) {
        if !self.settled {
            self.status.write().release_claim(&self.claim);
        }
    }
}

/// What a re-sync wrote: the events announcing it (a forcible end's reason newly shown as
/// the error included) and the generation a newly joined session was stored under.
#[cfg(any(feature = "vnas", test))]
#[derive(Debug, Default)]
pub(super) struct ResyncWrites {
    pub(super) events: Vec<StatusEvent>,
    pub(super) joined_generation: Option<u64>,
}
