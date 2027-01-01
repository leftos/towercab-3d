use super::*;

/// What the renderer holds, moved only by the events it is sent, by its own rules: a
/// session change (a state that ends or joins one, or another serial) drops the
/// subscriptions.
#[derive(Debug, PartialEq)]
struct RendererModel {
    state: SessionState,
    serial: Option<u64>,
    subscriptions: Vec<String>,
}

impl RendererModel {
    fn of(cell: &StatusCell<u64>) -> Self {
        let status = cell.reported();
        Self {
            state: status.state,
            serial: status.session_serial,
            subscriptions: status.subscribed_facilities,
        }
    }

    fn receive(&mut self, events: Vec<StatusEvent>) {
        for event in events {
            match event {
                StatusEvent::State(change) => {
                    let ends = matches!(
                        change.state,
                        SessionState::Disconnected
                            | SessionState::WaitingForSession
                            | SessionState::Subscribing
                    );
                    if ends || change.session_serial != self.serial {
                        self.subscriptions.clear();
                    }
                    self.state = change.state;
                    self.serial = change.session_serial;
                }
                StatusEvent::Subscriptions(list) => self.subscriptions = list,
                StatusEvent::Error(_) => {}
            }
        }
    }
}

/// A small fixed-seed generator (xorshift), so a failing run repeats.
struct Rng(u64);

impl Rng {
    fn below(&mut self, bound: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 % bound as u64) as usize
    }

    fn pick<V: Clone>(&mut self, values: &[V]) -> V {
        values[self.below(values.len())].clone()
    }
}

/// The host cell under random operations, with the renderer fed only by its events.
struct ModelRun {
    rng: Rng,
    cell: StatusCell<u64>,
    renderer: RendererModel,
    last_token: u64,
    /// Every session joined: its serial and its token
    joined: Vec<(u64, u64)>,
    claims: Vec<SubscribeClaim<u64>>,
}

impl ModelRun {
    /// A new session's token, or now and then the held one's again.
    fn some_token(&mut self) -> u64 {
        if let (Some(token), 0) = (self.cell.session.token(), self.rng.below(4)) {
            return token;
        }
        self.last_token += 1;
        self.last_token
    }

    fn join(&mut self) -> Vec<StatusEvent> {
        let token = self.some_token();
        let applied = self.cell.apply_join(token, SessionKind::Room);
        applied.map_or_else(Vec::new, |join| join.events)
    }

    fn resync(&mut self) -> Vec<StatusEvent> {
        let state = self.rng.pick(&ALL_STATES);
        let session = match self.rng.below(2) {
            0 => None,
            _ => Some((self.some_token(), SessionKind::Crc)),
        };
        let (host, held) = (self.cell.status.state, self.cell.session.token());
        let resync = resync_action(host, held, state, session, None);
        self.cell.apply_resync(resync).events
    }

    /// Claim for the renderer's session, an older one or none: a grant must name the
    /// session its caller saw.
    fn claim(&mut self) {
        let older = match self.joined.len() {
            0 => None,
            n => Some(self.joined[self.rng.below(n)].0),
        };
        let serial = self.rng.pick(&[self.renderer.serial, older, None]);
        let facility = self.rng.pick(&["OAK", "SFO", "SJC"]);
        if let Ok(claim) = self.cell.claim_subscribe(serial, facility) {
            let seen = serial.expect("a claim without a session was granted");
            assert!(
                self.joined.contains(&(seen, claim.session)),
                "a claim for session {seen} got the token of another"
            );
            self.claims.push(claim);
        }
    }

    fn settle_claim(&mut self) -> Vec<StatusEvent> {
        if self.claims.is_empty() {
            return Vec::new();
        }
        // Mostly the newest claim, now and then one a session change may have cancelled
        let index = match self.rng.below(3) {
            0 => self.rng.below(self.claims.len()),
            _ => self.claims.len() - 1,
        };
        let claim = self.claims.swap_remove(index);
        if self.rng.below(4) == 0 {
            self.cell
                .fail_subscribe(&claim, SubscribeFailure::Failed, false, "boom");
            return Vec::new();
        }
        self.cell.finish_subscribe(&claim)
    }

    fn connect(&mut self) -> Vec<StatusEvent> {
        let started = self.cell.begin_connect();
        started.map_or_else(Vec::new, |started| started.events)
    }

    fn step(&mut self) {
        let events = match self.rng.below(24) {
            0 => self.join(),
            1 => self
                .cell
                .apply_session_state(SessionState::WaitingForSession),
            2 => self.cell.reset_for_disconnect(),
            3 => self.connect(),
            4 => self.resync(),
            5 => self.cell.apply_session_state(SessionState::Connected),
            6 => {
                let facility = self.rng.pick(&["OAK", "SFO", "SJC"]);
                self.cell.remove_facility(facility)
            }
            7..=14 => {
                self.claim();
                Vec::new()
            }
            _ => self.settle_claim(),
        };
        self.renderer.receive(events);
        let session = &self.cell.session;
        if let (Some(serial), Some(token)) = (session.serial(), session.token()) {
            if !self.joined.contains(&(serial, token)) {
                self.joined.push((serial, token));
            }
        }
    }
}

#[test]
fn renderer_fed_by_events_always_matches_the_cell() {
    let cell = StatusCell::<u64>::default();
    let mut run = ModelRun {
        rng: Rng(0x9E37_79B9_7F4A_7C15),
        renderer: RendererModel::of(&cell),
        cell,
        last_token: 0,
        joined: Vec::new(),
        claims: Vec::new(),
    };
    let mut subscribed_steps = 0;
    for step in 0..5000 {
        run.step();
        assert_eq!(run.renderer, RendererModel::of(&run.cell), "step {step}");
        subscribed_steps += usize::from(!run.renderer.subscriptions.is_empty());
    }
    // The run reached what it is meant to test
    assert!(run.joined.len() > 100);
    assert!(subscribed_steps > 100);
}
