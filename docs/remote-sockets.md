# Remote Sockets

This document covers what travels between the host and remote browsers over WebSockets: observations, vNAS subscriptions, connection status and presence. It is part of [Remote access architecture](./remote-access-architecture.md).

## Observations Broadcasting

All data sources (VATSIM, vNAS, RealTraffic) are unified into a single broadcast channel. The main window puts its aircraft into it with the commands in `src-tauri/src/server/relay_commands.rs`.

A main window watching a buffer replay still broadcasts each live update as it arrives, so insets and remote browsers stay live; with an imported file open it broadcasts none (`docs/architecture/aircraft-replay.md`, "Live updates during a buffer replay").

### Unified Observation Format

```rust
#[derive(Serialize, Deserialize)]
pub struct ObservationData {
    pub callsign: String,
    pub latitude: f64,
    pub longitude: f64,
    pub altitude: f64,
    pub heading: f64,
    // The heading is the aircraft's own, not its track; "headingIsTrue" on the wire, absent when None
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub heading_is_true: Option<bool>,
    pub groundspeed: f64,
    // The groundspeed is a seed; "groundspeedIsSeed" on the wire, absent when None
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub groundspeed_is_seed: Option<bool>,
    // null on the wire when the source does not report them
    pub ground_track: Option<f64>,
    pub vertical_rate: Option<f64>,
    pub on_ground: Option<bool>,
    // Height above ground in metres (vNAS); "heightAboveGround" on the wire, absent when None
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub height_above_ground: Option<f64>,
    pub pitch: Option<f64>,
    pub roll: Option<f64>,
    pub source: String,       // "vatsim" | "vnas" | "realtraffic"
    pub observed_at: u64,     // Unix timestamp (ms)
    pub received_at: u64,
    // How long a round of the source's poller takes (ms); "roundMs" on the wire, absent when None
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub round_ms: Option<u64>,
    // The host's delay as it received this (ms, ADS-B only); "drawnDelayMs" on the wire, absent when None
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub drawn_delay_ms: Option<f64>,
    pub type_code: Option<String>,
    pub origin: Option<String>,
    pub destination: Option<String>,
    pub flight_rules: Option<String>,
}
```

`groundTrack`, `verticalRate` and `onGround` are `null` when the source gives none (VATSIM all three, vNAS the vertical rate). They are never filled with a stand-in: the remote timeline derives them from positions as the host does, so both screens draw the aircraft alike. `toRemoteObservation` in `SettingsSharedWorkerService.ts` builds the message, and a missing key reads as `null`.

`heightAboveGround` carries vNAS's height above ground (metres) so a remote screen decides ground contact by the same rule the host runs (`docs/architecture/aircraft-contact.md`, "Ground contact and gear"). VATSIM and RealTraffic observations omit the key, and a remote browser treats a missing key (also what an older host sends) as no height. `SettingsSharedWorkerService.ts` puts the field on the batch it hands the host, and `toTimelineObservation` in `useRemoteObservations.ts` (typed by `RemoteObservationData` in `types/remote.ts`) copies it onto the timeline observation.

`groundspeedIsSeed` is `true` when the groundspeed is a seed (`docs/architecture/aircraft-timeline.md`, "vNAS groundspeed") and absent when it is measured. A remote screen learns no resting height from such a sample, as the host does. An older host sends no key, which reads as measured. It travels the same path as `heightAboveGround`.

`headingIsTrue` says whether the heading is the aircraft's own; it is `false` where the data had none and the heading is the track. A remote screen then draws the heading, or works it out from the positions, as the host does. An older host sends no key, which reads as true for vNAS and VATSIM and as not true for any other source. It travels the same path as `heightAboveGround`.

`roundMs` is how long a round of the source's poller takes, which RealTraffic and ADS-B reports carry once it is known. A remote screen keeps a silent aircraft by it as the host does. It delays ADS-B aircraft not by the round but by `drawnDelayMs`, the host's delay, which may have a fraction (`docs/architecture/aircraft-timeline.md`, "The ADS-B clock"). It travels the same path as `heightAboveGround`.

### WebSocket Message Types

```rust
pub enum ObservationMessage {
    Observations { data: Vec<ObservationData> },
    Removals { callsigns: Vec<String> },
    SourceDrops { drops: Vec<SourceDropData>, sent_at: u64 },
    History { socket: u64, aircraft: AircraftHistoryData, sent_at: u64 },   // "history"; "socket" is not on the wire
    Subscriptions { facilities: Vec<String> },
    SessionFacilities { session_facilities: Vec<String>, subscribed_facilities: Vec<String> },   // "session_facilities" on the wire
    Init { session_facilities: Vec<String>, subscribed_facilities: Vec<String>, vnas_state: String, cache_generation: u64 },
    ModelCache { generation: u64 },   // "model_cache" on the wire
    VnasState { state: String },
    AirportSync { icao: Option<String>, realtraffic_active: bool },
    Heartbeat,
}
```

### Connection Life

The host greets each observations socket with `init`, `airport_sync` and `heartbeat`, then sends a WebSocket ping and a `heartbeat` every 10 s. The heartbeat is for the page, whose script cannot see pings.

Each socket has a number, which the page is never told. Once the greeting is sent, the host emits `observations-socket-ready` with it to the main window ("Pushback History").

The host closes a socket (`SocketEnd` in `src-tauri/src/server/observations.rs`) in these cases, besides the page's own close and a broken connection:

- the page sent no frame through three pings, which is 30 to 40 s after its last one
- a send took more than 10 s
- the socket's receiver lagged behind the broadcast channel, so the page must reconnect for a fresh greeting
- more than 64 of the page's requests waited to be served
- the server stopped

The stop is a watch channel (`ServerState::stop_tx`), so a socket still connecting when the server stops is closed too. A page's requests are served beside the relay, in the order they came, so a slow one holds up no aircraft.

The page's side is `openRemoteSocket` in `src/renderer/services/remoteSocket.ts`. It connects again 3 s after a close. It replaces a socket that was silent for 30 s, which it checks every 10 s, when the page becomes visible and when the browser comes online. A host that never sent a heartbeat (an older one) may just be quiet, so its socket is kept until it closes.

### Model Cache Generation

`init` carries `cache_generation`, the model cache's generation last announced. A `{ type: "model_cache", generation }` message follows when the cache is cleared or its folder changes ([Cache Integrity](msfs-model-index.md#cache-integrity)).

### Session Airports

A browser may subscribe only to an airport of the host's vNAS session, and `init` carries the list only as it stands at the connect. The host sends `session_facilities`, with `init`'s two lists, whenever the session's airport list changes: a join, a lookup's answer, a change of session or its end. An empty answer to a lookup keeps the list the session already has.

The host sends it under the status lock (`cache_session_facilities` in `src-tauri/src/vnas/real_impl/state.rs`), so both lists are of the same moment. The browser sets both, and `useRemoteVnasSubscription` asks again for its airport if the host offers it and is not subscribed to it.

### Removals

The host announces a removed aircraft in a `removals` message. A removal that comes to a window watching a buffer replay, a remote browser included, is held and applied on its return to live (`docs/architecture/aircraft-replay.md`, "Live updates during a buffer replay"); the host announces its own held removals then.

### Source Drops

A remote browser hears of a vNAS drop when it happens on the host, live or while the host watches a buffer replay. The return to live sends no drop again.

The `source_drops` message is `{ drops: [{ callsign, source, seed, at }], sent_at }`, built from `SourceDropData`. `seed` is `null` or an observation in the unified format above.

`toSourceDrops` in `useRemoteObservations.ts` moves each drop's time and its seed's receive time to the browser's clock, so that each keeps its age. The browser's `applySourceDrops` then strips, holds or removes the aircraft as the host does (`docs/architecture/aircraft-timeline.md`, "vNAS drop hold"), and passes the drop on to its own insets.

After a lost or overtaken message, the browser keeps preferring the last vNAS data until the preference for recent vNAS (`VNAS_PREFERENCE_THRESHOLD_MS`) ends.

### Pushback History

A browser that connects, or connects again, is sent the earlier reports of each aircraft being pushed back, so that it shows the tugs already there. The main window answers `observations-socket-ready` with one `send_aircraft_history` command per aircraft (`sendHistoryToBrowser` in `SettingsSharedWorkerService.ts`). Which aircraft and which samples are as for a new inset (`docs/inset-architecture.md`, "A new inset's history").

The `history` message is `{ aircraft: { callsign, observations, lastListedAt }, sent_at }`, with observations in the unified format above. It takes the broadcast channel of the live reports: every socket receives it, and only the one it is for sends it to its page.

Nothing keeps two commands to the host in order, so the main window's later observations, removals and source drops wait until the host has taken the history. A history that fails is logged and lets them through.

`toPushHistory` in `useRemoteObservations.ts` moves each receive time and `lastListedAt` to the browser's clock, so that each keeps its age. `addHistory` merges the history and hands it on to the browser's insets. A browser playing its own replay or file applies nothing.

### Data Flow

```
Host Frontend                  Rust Backend               Remote Client
      │                             │                          │
      │ VATSIM/vNAS/RealTraffic    │                          │
      │ data received              │                          │
      │                             │                          │
      │ broadcast_observations() ──>│                          │
      │ (Tauri command)            │                          │
      │                             │                          │
      │                    ┌────────▼────────┐                 │
      │                    │ OBSERVATIONS_TX │                 │
      │                    │ (256 msg buffer)│                 │
      │                    └────────┬────────┘                 │
      │                             │                          │
      │                             │<── /api/observations/ws  │
      │                             │    (WebSocket connect)   │
      │                             │                          │
      │                             │───── init ──────────────>│
      │                             │  (session_facilities,    │
      │                             │   subscribed_facilities, │
      │                             │   vnas_state,            │
      │                             │   cache_generation)      │
      │                             │───── airport_sync ──────>│
      │                             │───── heartbeat ─────────>│
      │                             │  (then every 10 s,       │
      │                             │   with a ping)           │
      │<── observations-socket-ready│                          │
      │    (Tauri event)            │                          │
      │ send_aircraft_history() ───>│                          │
      │ (one per pushed aircraft)   │───── history ───────────>│
      │                             │                          │
      │                             │───── observations ──────>│
      │                             │  (batch of aircraft)     │
      │                             │                          │
      │                             │───── removals ──────────>│
      │                             │  (disconnected aircraft) │
      │                             │                          │
      │ broadcast_source_drops() ──>│                          │
      │ (Tauri command)            │───── source_drops ──────>│
      │                             │  (ended sources, seeds)  │
      │                             │                          │
      │                             │<──── subscribe ──────────│
      │                             │  (facilityId: "JFK")     │
      │                             │                          │
      │                             │<──── set_airport ────────│
      │                             │  (RealTraffic mode)      │
      │                             │                          │
```

### Client-Side Reception

```typescript
// src/renderer/hooks/useRemoteObservations.ts

export function useRemoteObservations(): void {
  useEffect(() => {
    if (!isRemoteMode()) return

    const socket = openRemoteSocket(`${getApiBaseUrl().replace(/^http/, 'ws')}/api/observations/ws`, {
      onConnectedChange: (connected) => useRemoteStatusStore.getState().setWsConnected(connected),
      onMessage: (message) => applyMessage(message as WebSocketMessage),
    })

    return () => socket.stop()
  }, [])
}

function applyMessage(message: WebSocketMessage): void {
  switch (message.type) {
    case 'init':
      // Session and subscribed facilities, and the vNAS state, "disconnected" included
      applyInit(message)
      break

    case 'observations':
      // Convert to AircraftObservation format, add to timeline store
      applyObservations(message.data)
      break

    case 'removals':
      message.callsigns.forEach(removeAircraft)
      break

    case 'source_drops':
      applySourceDrops(toSourceDrops(message, Date.now()))
      break

    case 'history':
      addHistory(toPushHistory(message, Date.now()))
      break

    case 'subscriptions':
      setSubscribedFacilities(message.facilities)
      break

    case 'session_facilities':
      // The session's airports and the subscriptions, when the airports change
      applySessionFacilities(message)
      break

    case 'airport_sync':
      setAirportSync(message.icao, message.realtraffic_active)
      break

    case 'vnas_state':
      setStateOnly(message.state)
      break

    case 'model_cache':
      handOnGeneration(message.generation)
      break
  }
}
```

## vNAS Subscription Management

Remote clients can request vNAS facility subscriptions. A remote browser names no session: the host checks the facility against the held session's airport list and claims it under one lock (`claim_remote_subscribe` in `src-tauri/src/vnas/cells.rs`), and refuses it with a log line otherwise.

```typescript
// src/renderer/hooks/useRemoteVnasSubscription.ts

// Auto-subscribe when user selects an airport
useEffect(() => {
  if (!isRemoteMode()) return
  if (!currentAirport) return

  const facilityId = normalizeIcao(currentAirport)  // "KJFK" → "JFK"

  if (sessionFacilities.includes(facilityId) && !subscribedFacilities.includes(facilityId)) {
    requestRemoteSubscription(facilityId)
  }
}, [currentAirport, sessionFacilities, subscribedFacilities])

function normalizeIcao(icao: string): string {
  // vNAS uses ICAO codes without K-prefix for US airports
  if (icao.length === 4 && icao.startsWith('K')) {
    return icao.slice(1)  // "KJFK" → "JFK"
  }
  return icao
}
```

## Remote Status Indicator

A compact status indicator shows connection health in the TopBar:

```typescript
// src/renderer/components/UI/RemoteStatusIndicator.tsx

function RemoteStatusIndicator() {
  const wsConnected = useRemoteStatusStore(state => state.wsConnected)
  const lastObservationTime = useRemoteStatusStore(state => state.lastObservationTime)
  const lastSource = useRemoteStatusStore(state => state.lastSource)

  // Don't render in Tauri mode
  if (!isRemoteMode()) return null

  // Use source-specific stale threshold
  const threshold = lastSource
    ? SOURCE_STALE_THRESHOLDS[lastSource]
    : SOURCE_STALE_THRESHOLDS.vatsim

  // Determine status
  let status: 'connected' | 'stale' | 'disconnected'

  if (!wsConnected) {
    status = 'disconnected'  // Red dot, "Disconnected"
  } else if (Date.now() - lastObservationTime > threshold) {
    status = 'stale'         // Yellow dot, "No data", "Xs ago"
  } else {
    status = 'connected'     // Green dot, "Live"
  }
}
```

### Source-Aware Stale Thresholds

Different data sources have different expected update intervals:

| Source | Update Interval | Stale Threshold |
|--------|-----------------|-----------------|
| vNAS | 1 second | 5 seconds |
| RealTraffic | ~3 seconds | 8 seconds |
| VATSIM | 15 seconds | 25 seconds |

The indicator tracks the most recent data source and applies the appropriate threshold.

### Status Store

```typescript
// src/renderer/stores/remoteStatusStore.ts

interface RemoteStatusState {
  wsConnected: boolean
  lastObservationTime: number
  observationCount: number        // For rate calculation
  countStartTime: number          // Reset every 10s
  lastSource: 'vatsim' | 'vnas' | 'realtraffic' | null
  realtrafficActive: boolean      // RealTraffic mode on host
  syncedAirport: string | null    // Current synced airport
}
```

## Presence Tracking

The host tracks connected remote clients via a separate WebSocket, which also tells them when official scenery changes and when a page saved airport data:

```
Remote Client                    Host Server
      │                              │
      │──── /api/presence WS ────────>│
      │                              │ connected_clients++
      │                              │ emit 'remote-clients-changed'
      │                              │
      │                              │ (displayed in settings UI:
      │                              │  "2 remote clients connected")
      │                              │
      │<──── scenery_changed ────────│
      │<──── airports_changed ───────│
      │                              │
      │<──── (disconnect) ───────────│
                                     │ connected_clients--
                                     │ emit 'remote-clients-changed'
```

**Scenery notices:** when an install or a removal changes an airport's official scenery, the host sends each connected browser one text frame, `{"type":"scenery_changed","code":"KSFO"}`. The browser re-reads that airport's scenery and then follows its default camera, as the desktop window does on `scenery-changed`. Messages the browser sends are ignored.

**Airport notices:** after a save that holds bookmarks, default views or label positions, the host sends each connected browser `{"type":"airports_changed"}`. It names nothing, so the browser reads `GET /api/global-settings` again, and moves no camera (`services/sharedAirportNews.ts`).

**Missed notices:** the host subscribes a socket to changes and to server stop before it answers the upgrade, so none falls between connecting and listening, and a socket still connecting when the server stops is closed too. It closes the socket when the socket's scenery change receiver lags or the server stops; lagged airport news is sent as one notice instead.

On every open the browser compares the official scenery it holds with the host's list (`staleOfficialScenery` in `ModService.ts`) and re-reads only the airports that differ. It also reads the global settings again, for airport data saved while it was not connected.

The browser reconnects after a close (`openPresence` in `usePresenceWebSocket.ts`). It also replaces the socket whenever the page becomes visible, since a device that slept may never see its socket close.
