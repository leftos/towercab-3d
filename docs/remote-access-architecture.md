# Remote Browser Access Architecture

This document explains how TowerCab 3D serves the React app to remote browsers (iPad, tablets, other PCs) via the built-in HTTP server, including the Rust backend, API abstraction layer, observation relay, and touch input handling.

## Overview

The Tauri desktop app runs an **HTTP server** (axum, port 8765) that serves the compiled React frontend and REST APIs to browsers on the local network. This enables multi-device scenarios where a controller can use an iPad at a remote location while the host PC handles all data fetching, model conversion, and settings storage.

```
┌─────────────────────────────────────────────────────────────────────┐
│ HOST (Desktop - Tauri)                                              │
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│  ┌─────────────────┐   ┌─────────────────┐   ┌─────────────────┐   │
│  │ VATSIM API      │   │ vNAS (optional) │   │ RealTraffic     │   │
│  │ (15s updates)   │   │ (1Hz updates)   │   │ (~2-3s updates) │   │
│  └────────┬────────┘   └────────┬────────┘   └────────┬────────┘   │
│           │                     │                     │            │
│           └─────────────────────┴─────────────────────┘            │
│                                 │                                   │
│                    broadcast_observations()                         │
│                                 │                                   │
│                    ┌────────────▼────────────┐                     │
│                    │ OBSERVATIONS_TX         │                     │
│                    │ (broadcast channel)     │                     │
│                    └────────────┬────────────┘                     │
│                                 │                                   │
│    ┌────────────────────────────▼─────────────────────────────┐    │
│    │ HTTP Server (axum, port 8765)                            │    │
│    │                                                          │    │
│    │  Static Files: /, /index.html, /assets/*                 │    │
│    │  Settings API: /api/global-settings                      │    │
│    │  Mods API: /api/mods/discover, /api/mods/file/*          │    │
│    │  MSFS API: /api/msfs/models, /api/msfs/convert           │    │
│    │  Observations WS: /api/observations/ws                   │    │
│    │  Presence WS: /api/presence                              │    │
│    │  CORS Proxy: /api/proxy, /api/realtraffic/*              │    │
│    └──────────────────────────────────────────────────────────┘    │
│                                                                     │
└───────────────────────────────────┬─────────────────────────────────┘
                                    │
                           (HTTP/WebSocket)
                           (Local Network by default)
                                    │
        ┌───────────────────────────┴───────────────────────────┐
        │                                                       │
┌───────▼───────────────────────┐       ┌───────▼───────────────────────┐
│ REMOTE CLIENT 1 (iPad)        │       │ REMOTE CLIENT 2 (Browser)     │
├───────────────────────────────┤       ├───────────────────────────────┤
│                               │       │                               │
│ isRemoteMode() = true         │       │ isRemoteMode() = true         │
│ isTauri() = false             │       │ isTauri() = false             │
│                               │       │                               │
│ useRemoteObservations()       │       │ useRemoteObservations()       │
│ useTouchInput() (enabled)     │       │ (mouse input)                 │
│ RemoteStatusIndicator         │       │ RemoteStatusIndicator         │
│ DeviceOptimizationPrompt      │       │                               │
│                               │       │                               │
└───────────────────────────────┘       └───────────────────────────────┘
```

## Key Files

### Rust Backend

| File | Purpose |
|------|---------|
| `src-tauri/src/server/` | HTTP server (axum), one module per group of endpoints (see "HTTP Server (Rust)") |
| `src-tauri/src/lib.rs` | Tauri commands for observation broadcasting |
| `src-tauri/src/settings.rs` | GlobalSettings struct and file I/O |
| `src-tauri/src/msfs.rs` | MSFS model detection, indexing, cache scan |
| `src-tauri/src/conversion.rs` | The one owner of every model conversion (host and remote): limits, timeout, shared jobs |
| `src-tauri/src/mods.rs` | Mod directory scanning and tower positions |

### Frontend (Remote Mode Support)

| File | Purpose |
|------|---------|
| `utils/remoteMode.ts` | Remote vs Tauri mode detection |
| `utils/tauriApi.ts` | Unified API abstraction layer |
| `hooks/useRemoteObservations.ts` | WebSocket client for observations |
| `hooks/useRemoteVnasSubscription.ts` | Auto vNAS subscription management |
| `hooks/useTouchInput.ts` | Touch gestures for camera control |
| `stores/remoteStatusStore.ts` | Connection status tracking |
| `components/UI/RemoteStatusIndicator.tsx` | Live/Stale/Disconnected indicator |

## Mode Detection

The frontend detects whether it's running in Tauri (desktop) or remote (browser) mode:

```typescript
// src/renderer/utils/remoteMode.ts

export function isRemoteMode(): boolean {
  return !('__TAURI__' in window) && !('__TAURI_INTERNALS__' in window)
}

export function isTauriMode(): boolean {
  return ('__TAURI__' in window) || ('__TAURI_INTERNALS__' in window)
}

export function getApiBaseUrl(): string {
  if (isRemoteMode()) {
    return window.location.origin  // e.g., http://192.168.1.100:8765
  }
  return 'http://localhost:8765'   // Vite dev server on 5173, backend on 8765
}
```

**Why this works:**
- **Tauri desktop app**: Injects `__TAURI__` and `__TAURI_INTERNALS__` globals
- **Browser via HTTP**: Neither global exists when loaded from the HTTP server

## API Abstraction Layer

The `tauriApi.ts` module provides a unified interface that branches based on mode:

```
┌─────────────────────────────────────────────────────────────────────┐
│ tauriApi.ts - Unified API Layer                                     │
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│  modApi                                                             │
│  ├─ readModManifest()    → Tauri: invoke() | Browser: fetch()      │
│  ├─ readTowerPositions() → Tauri: invoke() | Browser: fetch()      │
│  └─ updateTowerPosition()→ Tauri: invoke() | Browser: PUT          │
│                                                                     │
│  globalSettingsApi                                                  │
│  ├─ read()  → Tauri: invoke() | Browser: GET /api/global-settings  │
│  └─ write() → Tauri: invoke() | Browser: POST /api/global-settings │
│              (BLOCKED in inset iframes to prevent corruption)      │
│                                                                     │
│  httpServerApi (Tauri only)                                         │
│  ├─ start(port) → ServerStatus                                     │
│  ├─ stop()                                                          │
│  └─ getStatus() → ServerStatus                                     │
│                                                                     │
│  convertToAssetUrl(filePath, type)                                  │
│  ├─ Tauri: asset://localhost/path/to/file.glb                      │
│  └─ Browser: /api/msfs/modelname.glb or /api/mods/aircraft/...     │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
```

`shellApi.openExternal` opens a URL in the system browser on the desktop and in a new tab in a remote browser; the map credit strip's links use it, so remote browsers show and follow the same strip as the desktop.

### Inset Iframe Protection

Inset viewports (see `inset-architecture.md`) run in isolated iframes. These must NOT write to global settings:

```typescript
// src/renderer/utils/tauriApi.ts

export function isInsetContext(): boolean {
  const params = new URLSearchParams(window.location.search)
  return params.has('viewportId') && params.has('parentOrigin')
}

// In globalSettingsApi.write():
if (isInsetContext()) {
  console.log('[globalSettingsApi] Blocked write from inset context')
  return  // Silently fail - insets receive settings via SharedWorker
}
```

## HTTP Server (Rust)

The server is implemented in `src-tauri/src/server/` using **axum**. `mod.rs` holds `ServerState`, `start_server`, the router (`create_router`) and the shared error texts.

`access.rs` decides which clients and origins may connect, and `paths.rs` contains request paths. Each other module serves one group of endpoints. A log line's target carries the module's name.

### Server State

```rust
pub struct ServerState {
    pub app_handle: tauri::AppHandle,
    pub dist_path: PathBuf,
    pub observations_tx: broadcast::Sender<ObservationMessage>,
    pub connected_clients: AtomicUsize,
    pub synced_airport: RwLock<Option<String>>,
    pub realtraffic_active: RwLock<bool>,
    pub scenery_changes: broadcast::Sender<String>,
    pub shutdown_tx: broadcast::Sender<()>,
}
```

### API Endpoints

| Route | Method | Purpose |
|-------|--------|---------|
| `/` | GET | Serve React app (index.html) |
| `/assets/*` | GET | Static assets (JS, CSS, images) |
| `/api/global-settings` | GET | Read the remote view of the global settings (see "Settings exposed to remote clients") |
| `/api/global-settings` | POST | Write global settings through `merge_remote_write`; answers with the remote view of what was stored |
| `/api/mods/discover` | GET | List every mod folder: `[{id, path, modType, isGitRepo, repoName, official}]`; `path` is relative to the mods root (case kept, e.g. `mods/scenery/KOAK`), `id` is that path lowercased and is how `disabledMods` names the mod. Scenery installed in the store (`official: true`) follows the user's mods: `path` is `mods/.official/{ICAO}/{version}`, `id` is `mods/.official/{icao}` without the version, so an update keeps it |
| `/api/mods/aircraft` | GET | List aircraft mods: `[{name, manifest}]` (no `path`) |
| `/api/mods/file/*path` | GET | Serve any file under the mods root by its relative path (GLB models, manifests). A path under `.official/` comes from the scenery store instead, only as `{ICAO}/{version}/{manifest.json or model}` of a completely downloaded version; the list, unfinished files and a `.official` folder in the mods root are never served |
| `/api/mods/aircraft/*path` | GET | Serve a file from one aircraft mod |
| `/api/msfs/index` | GET | List the host's FSLTL and AIG source models from memory: `{fsltl, aig, totalCount, complete}`, each model only `{source, modelName, aircraftType, airlineCode, atcId}` (no folder or file paths). Only sources that are enabled and whose package is installed in the current Community folder are sent. `complete` is false until each of them has been listed in this session; meanwhile an unlisted one sends last session's models from its cache file, if any. A browser with an incomplete list, or whose first request met a network error or a 5xx, asks again every 10 seconds for at most 15 minutes, then logs a line telling the user to reload. A corrupt cache file is a logged warning and an incomplete list; a failure answers `Failed to get model index`, with the detail in the host log |
| `/api/msfs/models` | GET | List converted MSFS models: each only `{model_key, file_name, file_size, converter_version}` (no file path); the GLB is `/api/msfs/{file_name}`, a sanitized name that is not the model key; a failure answers `Failed to list converted models`, with the detail in the host log |
| `/api/msfs/*path` | GET | Serve converted GLB files: only a top-level name ending `.glb` that does not start with `.`, so a converter's `.{name}.{pid}.tmp` file and anything in a subfolder is 404 |
| `/api/msfs/convert` | POST | Request on-the-fly conversion of a model by `model_name`, looked up in the host's model index (the sources `/api/msfs/index` sends) before anything waits; a model not found while one of them is not yet listed answers the same 503 as a refusal for load; `texture_scale` must be `full`, `2k`, `1k` or `512` (anything else is 400) but the conversion uses the host's `msfsModels.textureScale`. A GLB already in the cache that passes the cache scan's check and is of the current converter version is answered without converting; any other is converted again. Runs through the host's conversion owner (see `docs/msfs-model-conversion.md`, "Conversion Owner"): remote browsers share 1 of the 2 converter slots, 1 in flight per device (IP), at most 8 requests waiting, a wait of over 2 minutes or a run of over 5 minutes ends the request. A client that disconnects (tab closed or reloaded) cancels its conversion only while it is still queued, no other device waits for it and no host ever asked for it; a running one finishes. A refusal for load (busy, queue full, waited too long) is HTTP 503 with `Retry-After: 30` and body `{"success":false,"error":"busy"}`; the browser retries up to 3 times. Any other failure answers `error: "Model conversion failed"`, with the detail in the host log |
| `/api/tower-positions` | GET | Read custom tower positions |
| `/api/tower-positions/:icao` | PUT | Update tower position |
| `/api/tower-position-overrides` | GET | List the ICAO codes with a user tower position (`mods/tower-positions/`), as a JSON array |
| `/api/vmr-rules` | GET | Parse and serve VMR rules |
| `/api/airport-surfaces` | GET | The bundled airport taxiway and apron polygons, decompressed from `airport-surfaces.json.gz`; a missing file answers 404, a read failure `Could not load airport surfaces` |
| `/api/aerodromes` | GET | The bundled OSM aerodrome boundaries of towered airports, decompressed from `aerodromes.json.gz`; a missing file answers 404, a read failure `Could not load aerodromes` |
| `/api/observations/ws` | WS | Observations WebSocket |
| `/api/presence` | WS | Remote client presence tracking and official scenery change notices |
| `/api/realtraffic/*` | POST | CORS proxy for RealTraffic API |
| `/api/proxy` | GET | CORS proxy (VATSIM, Aviation Weather) |
| `/api/log` | POST | Remote client logging endpoint |
| `/api/diagnostic` | POST | Save a diagnostic file on the host; answers `{filename}` only. A remote browser's Export Diagnostic dialog reads "Saved on the host as:" and the file name |

Dev builds only: under `pnpm run vite:headless` (port 5174; never `pnpm run dev`, `vite preview` or a build) the Vite dev server answers a read-only subset of this table itself, for headless agent checks (`scripts/dev/devApi.ts`; recipe in `DRIVING_CONVENTIONS.md`, rule headless-first-render-checks).

It serves `/api/global-settings` GET, the mod routes, `/api/tower-positions` GET, `/api/tower-position-overrides`, `/api/airport-surfaces`, `/api/aerodromes`, `/api/proxy` and `/api/dev-health`, and passes `/api/realtraffic/*` to Vite's proxy.

Official scenery comes from no store there: the mod routes list the airport folders of the serving tree's `scenery/` (or `TC3D_SCENERY_DIR`) under the version in each airport's `manifest.json`, and serve only `.official/{ICAO}/{version}/{manifest.json or model.glb}` of that version from it.

It differs from the desktop server: loopback sockets only (no private LAN ranges) with its own `Host` and `Origin` check, a 403 for `Sec-Fetch-Mode: navigate` and cross-site requests, `/api/proxy` limited to the METAR URL, `POST /api/global-settings` and `/api/log` answered 204 and dropped, other writes 405, WebSocket upgrades under `/api/` closed, and the ion token replaced by a placeholder with `/api/ion/v1/assets/<id>/endpoint` forwarding to Cesium ion.

The desktop server is unchanged.

### Request path containment

Every route that builds a file path from a request resolves it with `resolve_within` in `server/paths.rs` and refuses a path that leaves its root: through `..`, a drive prefix, a UNC path, an NTFS stream (`:`), a symlink or junction (a dangling one included), or a name Windows cannot hold (`< > " | ? *`, control characters). `\` separates components like `/`. The static root (`dist`) is canonicalised once when the server starts; a missing `dist` fails the start.

- **Static files** (`/`, `/assets/*`, other paths): a refused path answers 404, never the SPA page. A missing file without a known asset extension still falls back to `index.html`.
- **Mod files** (`/api/mods/file/*`, `/api/mods/aircraft/*`) and **MSFS models** (`/api/msfs/*path`): 403 for a refused path, 404 for a missing file.
- **`PUT /api/tower-positions/{icao}`**: the code must be 3-4 ASCII letters, digits or `_` (e.g. `EK_2`), upper-cased to `<CODE>.json` in `tower-positions`; anything else is 400.
- **`POST /api/diagnostic`**: the filename must match `tc3d-diag-<middle>.tc3d-diag.json`, the middle made of ASCII letters, digits, `-`, `_` and `.`; anything else is 400.
- An I/O error while resolving a root or path answers 500 with the fixed text `Could not read the file` on every route above; the detail goes to the host log.

### Security

**Local Network Restriction:**

`auth_middleware` in `server/access.rs` runs before every handler and CORS answer. With `server.allowNonLocalClients` off (the default, `allow_non_local_clients` in Rust, read on every request so a change applies without a restart) it refuses with 403:
- a source IP that is not local (`is_local_network_ip`, below);
- a `Host` that is not a local name (`is_allowed_host`): a local-network IP literal, `localhost`, `*.local`, or a bare single-label name such as a Windows PC name (`DESKTOP-ABC`), with an optional port. A DNS-rebound page arrives under its own domain and is refused, as is a request without `Host`.

The settled rule for the open work in TC3D-217, not built yet: the private LAN suffixes `.lan`, `.home`, `.home.arpa`, `.internal`, `.fritz.box` and `.local` count as local host names only when the request's source IP is also local; from a non-local source they stay refused. There is no user-maintained allow-list.

With `allowNonLocalClients` on (Settings > Connections > "Allow devices outside the local network"), any source IP and any `Host` that is present are served; this is for VPN or internet access. The field defaults to off in both Rust and TypeScript, so existing settings files that held the old `requireLocalNetwork` value restrict by default and drop that key on the next host save.

**WebSocket Origin:** an upgrade (`/api/observations/ws`, `/api/presence`) is refused with 403 unless it has no `Origin` (a non-browser client), or an `http`/`https` `Origin` that is a local name (`is_local_host_name`) or equals the request's own `Host` (`is_same_origin`, the same-origin case that lets a VPN or internet client connect once non-local clients are allowed). This check applies whatever `allowNonLocalClients` says.

```rust
fn is_local_network_ip(ip: &IpAddr) -> bool {
    match ip {
        IpAddr::V4(ipv4) => {
            let octets = ipv4.octets();
            // 127.x.x.x (localhost)
            octets[0] == 127
            // 10.x.x.x (Class A private)
            || octets[0] == 10
            // 172.16.x.x - 172.31.x.x (Class B private)
            || (octets[0] == 172 && (16..=31).contains(&octets[1]))
            // 192.168.x.x (Class C private)
            || (octets[0] == 192 && octets[1] == 168)
            // 169.254.x.x (link-local)
            || (octets[0] == 169 && octets[1] == 254)
        }
        IpAddr::V6(ipv6) => {
            ipv6.is_loopback()
            || (ipv6.segments()[0] & 0xffc0) == 0xfe80  // fe80::/10 link-local
            || (ipv6.segments()[0] & 0xfe00) == 0xfc00  // fc00::/7 ULA
        }
    }
}
```

There is no bearer token or other credential: access is decided by the network rules above.

## Observations Broadcasting

All data sources (VATSIM, vNAS, RealTraffic) are unified into a single broadcast channel.

A main window watching a buffer replay still broadcasts each live update as it arrives, so insets and remote browsers stay live; with an imported file open it broadcasts none (`docs/architecture.md`, "Live updates during a buffer replay").

### Unified Observation Format

```rust
#[derive(Serialize, Deserialize)]
pub struct ObservationData {
    pub callsign: String,
    pub latitude: f64,
    pub longitude: f64,
    pub altitude: f64,
    pub heading: f64,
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
    pub type_code: Option<String>,
    pub origin: Option<String>,
    pub destination: Option<String>,
    pub flight_rules: Option<String>,
}
```

`groundTrack`, `verticalRate` and `onGround` are `null` when the source gives none (VATSIM all three, vNAS the vertical rate). They are never filled with a stand-in: the remote timeline derives them from positions as the host does, so both screens draw the aircraft alike. `toRemoteObservation` in `SettingsSharedWorkerService.ts` builds the message, and a missing key reads as `null`.

`heightAboveGround` carries vNAS's height above ground (metres) so a remote screen decides ground contact by the same rule the host runs (`docs/architecture.md`, "Ground contact and gear"). VATSIM and RealTraffic observations omit the key, and a remote browser treats a missing key (also what an older host sends) as no height. `SettingsSharedWorkerService.ts` puts the field on the batch it hands the host, and `toTimelineObservation` in `useRemoteObservations.ts` (typed by `RemoteObservationData` in `types/remote.ts`) copies it onto the timeline observation.

`groundspeedIsSeed` is `true` when the groundspeed is a seed (`docs/architecture.md`, "Aircraft Data Flow") and absent when it is measured. A remote screen learns no resting height from such a sample, as the host does. An older host sends no key, which reads as measured. It travels the same path as `heightAboveGround`.

### WebSocket Message Types

```rust
pub enum ObservationMessage {
    Observations { data: Vec<ObservationData> },
    Removals { callsigns: Vec<String> },
    SourceDrops { drops: Vec<SourceDropData>, sent_at: u64 },
    Subscriptions { facilities: Vec<String> },
    Init { session_facilities: Vec<String>, subscribed_facilities: Vec<String> },
    AirportSync { icao: Option<String>, realtraffic_active: bool },
}
```

### Source Drops

A remote browser hears of a vNAS drop when it happens on the host, live or while the host watches a buffer replay. The return to live sends no drop again.

The `source_drops` message is `{ drops: [{ callsign, source, seed, at }], sent_at }`, built from `SourceDropData`. `seed` is `null` or an observation in the unified format above.

`toSourceDrops` in `useRemoteObservations.ts` moves each drop's time and its seed's receive time to the browser's clock, so that each keeps its age. The browser's `applySourceDrops` then strips, holds or removes the aircraft as the host does (`docs/architecture.md`, "vNAS drop hold"), and passes the drop on to its own insets.

After a lost or overtaken message, the browser keeps preferring the last vNAS data until the preference for recent vNAS (`VNAS_PREFERENCE_THRESHOLD_MS`) ends.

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
      │                             │   subscribed_facilities) │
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
```

### Client-Side Reception

```typescript
// src/renderer/hooks/useRemoteObservations.ts

export function useRemoteObservations(): void {
  useEffect(() => {
    if (!isRemoteMode()) return

    const wsUrl = getApiBaseUrl().replace(/^http/, 'ws') + '/api/observations/ws'
    const ws = new WebSocket(wsUrl)

    ws.onmessage = (event) => {
      const message = JSON.parse(event.data)

      switch (message.type) {
        case 'init':
          setSessionFacilities(message.session_facilities)
          setSubscribedFacilities(message.subscribed_facilities)
          break

        case 'observations':
          // Convert to AircraftObservation format, add to timeline store
          addObservationBatch(message.data.map((obs) => toTimelineObservation(obs, Date.now())))
          break

        case 'removals':
          message.callsigns.forEach(removeAircraft)
          break

        case 'source_drops':
          applySourceDrops(toSourceDrops(message, Date.now()))
          break

        case 'subscriptions':
          setSubscribedFacilities(message.facilities)
          break

        case 'airport_sync':
          setAirportSync(message.icao, message.realtraffic_active)
          break
      }
    }
  }, [])
}
```

## vNAS Subscription Management

Remote clients can request vNAS facility subscriptions. A remote browser names no session: the host checks the facility against the held session's airport list and claims it under one lock (`claim_remote_subscribe` in `src-tauri/src/vnas.rs`), and refuses it with a log line otherwise.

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

## Touch Input Handling

The `useTouchInput` hook enables camera control on touch devices:

### Gesture Mapping

| Gesture | 3D/Tower View | Top-Down View | Orbit Follow |
|---------|---------------|---------------|--------------|
| Single-finger drag | Rotate camera | Pan map | Rotate orbit |
| Two-finger pinch | Zoom (FOV) | Altitude adjust | Distance adjust |
| Two-finger twist | Rotate heading | Rotate heading | Rotate heading |

### Implementation

```typescript
// src/renderer/hooks/useTouchInput.ts

export function useTouchInput(
  viewer: Cesium.Viewer | null,
  viewportId: string,
  options: UseTouchInputOptions = {}
): void {
  useEffect(() => {
    if (!isInputEnabled) return
    if (!viewer || viewer.isDestroyed()) return
    if (!isTouchDevice()) return  // Only enable on touch devices

    const handler = new Cesium.ScreenSpaceEventHandler(viewer.canvas)

    // Single-finger drag → camera rotation
    handler.setInputAction((movement) => {
      const deltaX = movement.endPosition.x - movement.startPosition.x
      const deltaY = movement.endPosition.y - movement.startPosition.y

      adjustHeading(viewportId, -deltaX * sensitivity)
      adjustPitch(viewportId, -deltaY * sensitivity)
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE)

    // Cesium's PINCH_MOVE format (different from documented TwoPointMotionEvent)
    handler.setInputAction((pinch: CesiumPinchMoveEvent) => {
      const prevDist = pinch.distance.startPosition.y
      const currDist = pinch.distance.endPosition.y
      const zoomDelta = (currDist - prevDist) * 0.5

      adjustFov(viewportId, -zoomDelta)
    }, Cesium.ScreenSpaceEventType.PINCH_MOVE)
  }, [viewer, viewportId, isInputEnabled])
}
```

### Smart Follow-Break Logic

```typescript
// Prevent accidental follow-break during pinch-to-zoom
const accumulatedMovementRef = useRef(0)

// On drag
accumulatedMovementRef.current += Math.sqrt(deltaX * deltaX + deltaY * deltaY)

// Only break follow after significant intentional movement
if (accumulatedMovementRef.current > 15 && !pinchStateRef.current.wasMultiTouch) {
  onBreakTowerFollow?.()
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

## Global Settings Sync

Settings are stored on the host and synced to remote clients:

### Settings Storage

**Host (Tauri):**
```
~/.config/towercab-3d/global-settings.json
```

The dev build keeps its own file in the `com.towercab.viewer.dev` app data folder (`%APPDATA%\com.towercab.viewer.dev\global-settings.json` on Windows), which `vite:headless` reads per request, never writes, and overrides with `TC3D_SETTINGS_FILE`.

**Remote (Browser):**
- Reads via `GET /api/global-settings`
- Writes via `POST /api/global-settings`
- Local per-browser settings in `localStorage` (not synced)
- Loading sends no write: in remote mode `initializeGlobalSettings()` and the viewport and display migrations skip their writes, so an iPad opening the page never changes the host's settings

A host save that finds `global-settings.json` unparseable first copies it to `global-settings.json.corrupt-{unix seconds}` beside it, then replaces the file with the settings being saved (the vNAS tokens it held are lost).

### Settings Flow

```
Host (Tauri)                            Remote (Browser)
     │                                        │
     │ User changes Cesium token              │
     │        ↓                               │
     │ globalSettingsStore.update()           │
     │        ↓                               │
     │ invoke('write_global_settings')        │
     │        ↓                               │
     │ File: global-settings.json             │
     │                                        │
     │                                        │ User changes a shared setting (e.g. bookmark)
     │                                        │        ↓
     │                                        │ globalSettingsStore.update()
     │                                        │        ↓
     │                                        │ POST /api/global-settings
     │                                        │        ↓
     │<─────────────────────────────────────────────────│
     │        ↓                               │
     │ Server merges, writes global-settings.json │
```

### Settings exposed to remote clients

Both directions go through `remote_view` and `merge_remote_write` in `settings.rs`, so a remote browser never reads a secret or changes what only the host should hold.

Host paths are not treated as secret, and converted GLBs embed their MSFS source folders (`gltfPath`, `textureDirs`); these responses still carry none: the shared settings, the MSFS model routes (`/api/msfs/index`, `/api/msfs/models`, `/api/msfs/convert`), the mod routes (`/api/mods/*`), `/api/diagnostic`, `/api/airport-surfaces` or `/api/aerodromes`, nor any error body:

- **Read** (`remote_view`, used by the GET and by the POST's response): the settings with `realtraffic.licenseKey` and `vnasTokens` blanked, and `imagery.googleMapsApiKey` blanked unless `imagery.provider` is `google`. The Cesium ion token is kept: the remote viewer cannot start without it.

  The host-private paths are blanked too: `fsltl.sourcePath`/`outputPath` and `msfsModels.communityPath`/`cacheDirectory` are `null` and `msfsModels.vmrFiles` is `[]`, so the shared settings carry no folder or file path on the host. Fields are blanked, not removed, because several have no serde default.
- **Write** (`merge_remote_write`): the incoming object with every host-owned, host-private and secret field copied back from the stored file: `server`, `renderingBackend`, `imagery.provider` and `imagery.googleMapsApiKey`, `fsltl.sourcePath`/`outputPath`, `msfsModels.communityPath`/`vmrFiles`/`cacheDirectory`, `msfsModels.enableFsltl`/`enableAig`/`cacheLimitMB`/`textureScale`, `realtraffic.licenseKey` and `vnasTokens`.

  The Cesium ion token is the one exception: a remote client may set it only while the host's is empty, and never overwrites one.
- Every field has a class in `FIELD_CLASSES`: **public** (remote clients see and change it), **host-owned** (they see it but never change it), **host-private** (a path on the host: they neither see nor change it) or **secret** (hidden unless they need it, never changed). A test in `settings.rs` walks every JSON path of a fully populated `GlobalSettings` and requires each to be classed, so a new field fails it until classified.
- `GET /api/global-settings` answers a 500 with exactly `Could not read the settings`, and `POST` with exactly `Could not save the settings`; the host log gets `[Server] Could not read the settings: <detail>` (or `Could not save ...`) at error level, since the detail can name the settings file's path.
- Every other remote-reachable 500 body is fixed text too, with the detail in the host log as `[Server] <message>: <detail>`. The texts: `/api/airport-surfaces` "Could not load airport surfaces"; `/api/aerodromes` "Could not load aerodromes"; the mod routes "Could not list mods"; `GET /api/tower-positions` "Could not read tower positions" and `PUT` "Could not save the tower position"; `/api/vmr-rules` "Could not read VMR rules".

  `/api/tower-position-overrides` answers "Could not list tower position overrides".

  `/api/diagnostic` answers "Could not save the diagnostic" (a remote browser shows it as the toast "Could not save the diagnostic"), and file serving and path checks "Could not read the file".
- `disabledMods` is a shared setting holding mod ids (`DiscoveredMod.id`, e.g. `mods/aircraft/b738`), never host paths. Saved absolute entries (a Windows drive, `\\?\`, UNC, or a macOS `/…` path) are rewritten to ids when the settings file is read and on a remote write; an entry with no `mods` folder or with `.`/`..` is dropped, logged once per process as `[Settings] Dropped <n> disabled-mod entries that name no mod folder`.

  The Mods and Scenery screen stores and compares ids. The desktop's `discover_all_mods` result gains `id` while its `path` stays absolute.
- A second test fills every path field with host paths and requires no string of the remote view to hold one or to look like an absolute path (a drive letter, `\\` or `/`); the `/api/msfs/index` and `/api/msfs/models` responses are checked the same way.

The host webview reads every field except `vnasTokens` (`read_global_settings` never returns them). Only Rust writes the tokens (`read_vnas_tokens` / `write_vnas_tokens`, used by `vnas.rs`): a host write keeps the tokens already in the file, and an empty ion token from the host keeps the stored one. `vnasTokens` is not in the TypeScript `GlobalSettings` type.

A settings export holds no keys or tokens and nothing from the `server` block, and an import takes nothing from that block, so an imported file cannot open the server to other networks.

## Device Optimization

Remote clients auto-detect device capabilities and suggest optimized settings. `deviceSettingsPreset` gives every iPad the iPad preset, whatever its size or tier; another touch device that is low tier or mobile gets the mobile preset. A browser stores its first defaults at once (`storeFirstDefaults`), so they do not change between visits.

```typescript
// Device tier detection
function getDevicePerformanceTier(): 'high' | 'medium' | 'low' {
  const memory = navigator.deviceMemory ?? 4  // GB
  const cores = navigator.hardwareConcurrency ?? 4

  if (memory < 4 || cores < 4) return 'low'
  if (memory >= 8 && cores >= 8) return 'high'
  return 'medium'
}

// Presets
const MOBILE_PRESET = {
  shadows: false,
  msaa: 1,
  terrainQuality: 'low',
  tileCache: 200
}

const IPAD_PRESET = {
  shadows: false,
  msaa: 2,
  terrainQuality: 'medium',
  tileCache: 500
}
```

## Presence Tracking

The host tracks connected remote clients via a separate WebSocket, which also tells them when official scenery changes:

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
      │                              │
      │<──── (disconnect) ───────────│
                                     │ connected_clients--
                                     │ emit 'remote-clients-changed'
```

**Scenery notices:** when an install or a removal changes an airport's official scenery, the host sends each connected browser one text frame, `{"type":"scenery_changed","code":"KSFO"}`. The browser re-reads that airport's scenery and then follows its default camera, as the desktop window does on `scenery-changed`. Messages the browser sends are ignored.

**Missed notices:** the host subscribes a socket to changes and to server stop before it answers the upgrade, so none falls between connecting and listening. It closes the socket when the socket's change receiver lags or the server stops.

On every open the browser compares the official scenery it holds with the host's list (`staleOfficialScenery` in `ModService.ts`) and re-reads only the airports that differ.

The browser reconnects after a close (`openPresence` in `usePresenceWebSocket.ts`). It also replaces the socket whenever the page becomes visible, since a device that slept may never see its socket close.

## CORS Proxy

Browser security prevents direct cross-origin requests. The server provides proxy endpoints:

| Endpoint | Proxies To |
|----------|------------|
| `/api/proxy?url=...` | VATSIM data API, Aviation Weather API, GitHub raw |
| `/api/realtraffic/auth` | RealTraffic authentication |
| `/api/realtraffic/traffic` | RealTraffic position data |
| `/api/realtraffic/deauth` | RealTraffic logout |

The proxy validates that URLs are on an allowed list before forwarding.

## Initialization Sequence

### Host Startup

1. App launches, React frontend mounts
2. Settings store loads from `localStorage` (local) and Tauri commands (global)
3. User enables "Remote Browser Access" in settings
4. `httpServerApi.start(8765)` invokes Rust backend
5. Server binds to `0.0.0.0:8765`, begins serving

### Remote Client Connection

1. User navigates to `http://<host-ip>:8765`
2. Server serves `index.html` and assets
3. React app mounts, `isRemoteMode()` returns `true`
4. `useRemoteObservations` connects to `/api/observations/ws`
5. Server sends `init` message with vNAS session info
6. `globalSettingsStore` fetches settings via `GET /api/global-settings`
7. Cesium viewer initializes with host's Ion token
8. Observations begin flowing, aircraft appear
9. If touch device, `DeviceOptimizationPrompt` suggests presets

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ HOST (Desktop - Tauri App)                                                  │
│                                                                             │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │ React Frontend                                                        │  │
│  │                                                                       │  │
│  │  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐       │  │
│  │  │ VatsimService   │  │ VnasService     │  │ RealTrafficSvc  │       │  │
│  │  │ (fetch 15s)     │  │ (SignalR+UDP)   │  │ (WebSocket)     │       │  │
│  │  └────────┬────────┘  └────────┬────────┘  └────────┬────────┘       │  │
│  │           │                    │                    │                 │  │
│  │           └────────────────────┴────────────────────┘                 │  │
│  │                                │                                      │  │
│  │              useAircraftDataSource (unified adapter)                  │  │
│  │                                │                                      │  │
│  │                  broadcast_observations() ──┐                         │  │
│  │                       (Tauri command)       │                         │  │
│  └─────────────────────────────────────────────┼────────────────────────┘  │
│                                                │                            │
│  ┌─────────────────────────────────────────────▼────────────────────────┐  │
│  │ Rust Backend (src-tauri/)                                            │  │
│  │                                                                       │  │
│  │  lib.rs                          server/                             │  │
│  │  ├─ broadcast_observations()     ├─ OBSERVATIONS_TX channel          │  │
│  │  ├─ broadcast_aircraft_removals()├─ REST API handlers                │  │
│  │  ├─ broadcast_source_drops()     │                                   │  │
│  │  ├─ broadcast_subscriptions()    ├─ WebSocket handlers               │  │
│  │  └─ broadcast_airport_sync()     └─ Access middleware                │  │
│  │                                                                       │  │
│  │  settings.rs                     msfs.rs                             │  │
│  │  ├─ GlobalSettings struct        ├─ Model detection                  │  │
│  │  └─ File I/O                     ├─ Index caching                    │  │
│  │                                   └─ Conversion pipeline              │  │
│  └──────────────────────────────────────────────────────────────────────┘  │
│                                           │                                 │
└───────────────────────────────────────────┼─────────────────────────────────┘
                                            │
                                   HTTP/WS (port 8765)
                                   Local Network by default
                                            │
           ┌────────────────────────────────┴────────────────────────────────┐
           │                                                                 │
┌──────────▼──────────────────────────┐   ┌──────────▼──────────────────────────┐
│ REMOTE CLIENT (iPad Safari)          │   │ REMOTE CLIENT (Chrome on PC)        │
│                                      │   │                                      │
│  remoteMode.ts                       │   │  remoteMode.ts                       │
│  ├─ isRemoteMode() = true           │   │  ├─ isRemoteMode() = true           │
│  └─ getApiBaseUrl() = http://...    │   │  └─ getApiBaseUrl() = http://...    │
│                                      │   │                                      │
│  tauriApi.ts                         │   │  tauriApi.ts                         │
│  ├─ modApi → HTTP GET /api/mods/    │   │  ├─ modApi → HTTP GET /api/mods/    │
│  ├─ globalSettingsApi → HTTP        │   │  ├─ globalSettingsApi → HTTP        │
│  └─ convertToAssetUrl → /api/msfs/  │   │  └─ convertToAssetUrl → /api/msfs/  │
│                                      │   │                                      │
│  useRemoteObservations.ts            │   │  useRemoteObservations.ts            │
│  └─ WebSocket /api/observations/ws  │   │  └─ WebSocket /api/observations/ws  │
│                                      │   │                                      │
│  useTouchInput.ts                    │   │  useCameraInput.ts                   │
│  ├─ Single-finger drag → rotate     │   │  └─ Mouse/keyboard input             │
│  ├─ Two-finger pinch → zoom         │   │                                      │
│  └─ Two-finger twist → heading      │   │                                      │
│                                      │   │                                      │
│  RemoteStatusIndicator               │   │  RemoteStatusIndicator               │
│  └─ Live/Stale/Disconnected         │   │  └─ Live/Stale/Disconnected         │
│                                      │   │                                      │
│  DeviceOptimizationPrompt            │   │  (not shown - desktop device)        │
│  └─ Apply iPad preset               │   │                                      │
│                                      │   │                                      │
└──────────────────────────────────────┘   └──────────────────────────────────────┘
```

## Design Principles

### 1. Single Source of Truth
Global settings live only on the host's file system. Remote browsers read via API (minus host-only secrets), never store locally, and cannot change host-owned fields.

### 2. Unified Data Format
All observation sources (VATSIM, vNAS, RealTraffic) convert to the same `ObservationData` struct before broadcast.

### 3. Conditional Branching
Every API call checks `isTauri()` and branches to either Tauri commands or HTTP requests.

### 4. Local Network Isolation
By default the server only accepts connections from private IP ranges (10.x, 172.16-31.x, 192.168.x, 169.254.x, localhost) that name this PC by IP address, `localhost`, `name.local` or its bare PC name. `server.allowNonLocalClients` lifts both checks; WebSocket `Origin` is checked either way.

### 5. Lazy Subscription
Remote clients request vNAS subscriptions only when viewing an airport, not pre-subscribing to all facilities.

### 6. Touch-First Mobile
Touch input is detected automatically and gesture handling is optimized for tablet use.

## Further Reading

- [Inset Viewport Architecture](./inset-architecture.md) - SharedWorker-based inset communication
- [Main Architecture](./architecture.md) - Overall application architecture
- [CLAUDE.md](../CLAUDE.md) - Development guide
