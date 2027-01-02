# Remote access architecture

This document gives the overview of how TowerCab 3D serves the React app to remote browsers (iPad, tablets, other PCs) via the built-in HTTP server: the parts, how each side starts, and the design principles. The three docs below hold the details.

## Where to read

| Doc | What it covers |
|-----|----------------|
| [remote-server.md](./remote-server.md) | The host's HTTP server: endpoints, access checks, global settings sync and the CORS proxy |
| [remote-sockets.md](./remote-sockets.md) | The WebSocket side: observations, vNAS subscriptions, the status indicator and presence |
| [remote-browser.md](./remote-browser.md) | The browser side: mode detection, the API layer, touch input and device presets |

## Tasks

Files are in the order to read them, under `src/renderer/` except `src-tauri/`, `scripts/` and `tests/`, which are at the repo root.

| Task | Files, in order | Deep doc |
|---|---|---|
| How insets and remote browsers hear that an aircraft was removed or a source's data ended | `stores/aircraftTimelineStore.ts` → `stores/aircraftRemovalListeners.ts` → `services/SettingsSharedWorkerService.ts` (`broadcastRemovals`, `broadcastSourceDrops`) → `src-tauri/src/server/relay_commands.rs` (`broadcast_source_drops`) → `src-tauri/src/server/observations.rs` (`Removals`, `SourceDrops`) → `hooks/useSharedWorkerConsumer.ts` → `hooks/useRemoteObservations.ts` (`toSourceDrops`) | [remote-sockets.md](remote-sockets.md) |
| What a remote browser receives for each aircraft | `services/SettingsSharedWorkerService.ts` (`toRemoteObservation`) → `src-tauri/src/server/observations.rs` (`ObservationData`) → `types/remote.ts` (`RemoteObservationData`) → `hooks/useRemoteObservations.ts` (`toTimelineObservation`) → `stores/aircraftTimelineStore.ts` → `tests/remoteObservations.test.ts` | [remote-sockets.md](remote-sockets.md) |
| Change how a lost remote socket is noticed, closed or reconnected, or how the server's stop closes sockets | `src-tauri/src/server/observations.rs` (`SocketRelay`, `SocketEnd`) → `src-tauri/src/server/presence.rs` → `src-tauri/src/server/mod.rs` (`server_stopped`) → `src-tauri/src/lib.rs` (`stop_http_server`) → `services/remoteSocket.ts` → `hooks/useRemoteObservations.ts` → `hooks/usePresenceWebSocket.ts` → `src-tauri/src/server/test_support.rs` → `hooks/useRemoteObservations.test.ts` | [remote-sockets.md](remote-sockets.md), "Connection Life" |
| Add or change an endpoint of the remote server, or its access checks | `src-tauri/src/server/mod.rs` (`create_router`) → `src-tauri/src/server/access.rs` → the endpoint group's module in `src-tauri/src/server/` → `src-tauri/src/server/paths.rs` → `utils/tauriApi.ts` → for a file route's desktop twin, `src-tauri/src/mods.rs` and `src-tauri/src/files.rs` → for the proxy, `src-tauri/src/server/proxy.rs` with `services/metarBoxCache.ts` → `src-tauri/src/lib.rs` (the server's start with the app) → `src-tauri/src/server/test_support.rs` and the tests in `src-tauri/src/server/access.rs` | [remote-server.md](remote-server.md), "API Endpoints" |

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
│    │  CORS Proxy: /api/proxy                                  │    │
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

## Remote Mode Architecture

```
Desktop App (Tauri + React)
├─ Rust Backend (src-tauri/src/)
│   ├─ lib.rs - App initialization, Tauri commands
│   └─ server/ - axum HTTP server (port 8765)
│        ├─ Static file serving (/assets/, /index.html)
│        ├─ Mods API (/api/mods/*)
│        │    ├─ GET /api/mods/discover - List mod folders (relative path + id)
│        │    ├─ GET /api/mods/aircraft - List aircraft mods
│        │    └─ GET /api/mods/file/* - Serve mod files, and installed official scenery under .official/
│        ├─ Settings API (/api/global-settings)
│        │    ├─ GET /api/global-settings - Get global settings (remote view, no host-only secrets)
│        │    └─ PATCH /api/global-settings - Merge a browser's changes (host-owned fields kept)
│        └─ Tower Positions API (/api/tower-positions/*)
│             └─ PUT /api/tower-positions/:icao - Update tower position
│
└─ React Frontend (src/renderer/)
    ├─ Desktop Mode (isTauri() = true)
    │   ├─ Direct Tauri command invocations
    │   ├─ File system access via Tauri
    │   └─ Local settings in localStorage
    │
    └─ Remote Mode (isRemoteMode() = true)
        ├─ HTTP API calls to host PC
        ├─ Touch controls (useTouchInput.ts)
        │    ├─ Single-finger drag: rotate camera
        │    ├─ Two-finger pinch: zoom
        │    ├─ Two-finger rotate: heading
        │    └─ Virtual joystick: WASD movement
        ├─ DeviceOptimizationPrompt (suggest optimized settings)
        └─ RemoteIndicator (show connection status)

Detection: remoteMode.ts
├─ isRemoteMode(): !('__TAURI__' in window)
├─ getApiBaseUrl(): window.location.origin in remote mode
└─ getHostname(): window.location.hostname in remote mode
```

## Key Files

### Rust Backend

| File | Purpose |
|------|---------|
| `src-tauri/src/server/` | HTTP server (axum), one module per group of endpoints (see "HTTP Server (Rust)" in [remote-server.md](./remote-server.md)) |
| `src-tauri/src/server/relay_commands.rs` | Tauri commands that relay the main window's aircraft: observations, removals, source drops, pushback history |
| `src-tauri/src/lib.rs` | `broadcast_observation_message`, and the commands for subscriptions, vNAS state and the synced airport |
| `src-tauri/src/settings.rs` | GlobalSettings struct and file I/O |
| `src-tauri/src/msfs/` | MSFS model detection (`mod.rs`), indexing (`listing.rs`) |
| `src-tauri/src/model_cache.rs` | The converted-model cache folder and which files in it a browser may fetch |
| `src-tauri/src/conversion.rs` | The one owner of every model conversion (host and remote): limits, timeout, shared jobs |
| `src-tauri/src/mods.rs` | Mod directory scanning |
| `src-tauri/src/mods/tower_positions.rs` | Reading, merging and saving tower position files |

### Frontend (Remote Mode Support)

| File | Purpose |
|------|---------|
| `utils/remoteMode.ts` | Remote vs Tauri mode detection |
| `utils/tauriApi.ts` | Unified API abstraction layer |
| `hooks/useRemoteObservations.ts` | WebSocket client for observations |
| `services/remoteSocket.ts` | The observations socket's life: connect, reconnect, replace a silent one |
| `hooks/useRemoteVnasSubscription.ts` | Auto vNAS subscription management |
| `hooks/useTouchInput.ts` | Touch gestures for camera control |
| `stores/remoteStatusStore.ts` | Connection status tracking |
| `components/UI/RemoteStatusIndicator.tsx` | Live/Stale/Disconnected indicator |

## Initialization Sequence

### Host Startup

1. App launches, React frontend mounts
2. Settings store loads from `localStorage` (local) and Tauri commands (global)
3. User enables "Remote access" in settings
4. `httpServerApi.start(8765)` invokes Rust backend
5. Server binds to `0.0.0.0:8765`, begins serving

### Remote Client Connection

1. User navigates to `http://<host-ip>:8765`
2. Server serves `index.html` and assets
3. React app mounts, `isRemoteMode()` returns `true`
4. `useRemoteObservations` connects to `/api/observations/ws`
5. Server sends `init` message with vNAS session info and the model cache's generation
6. `globalSettingsStore` fetches settings via `GET /api/global-settings`
7. Cesium viewer initializes with host's Ion token
8. Observations begin flowing and aircraft appear; those being pushed back come with their earlier reports ([remote-sockets.md](./remote-sockets.md), "Pushback History")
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
│  │  ├─ broadcast_subscriptions()    ├─ relay_commands.rs                │  │
│  │  └─ broadcast_airport_sync()     │   ├─ broadcast_observations()     │  │
│  │                                  │   ├─ broadcast_aircraft_removals()│  │
│  │                                  │   ├─ broadcast_source_drops()     │  │
│  │                                  │   └─ send_aircraft_history()      │  │
│  │                                  ├─ OBSERVATIONS_TX channel          │  │
│  │                                  ├─ REST API handlers                │  │
│  │                                  ├─ WebSocket handlers               │  │
│  │                                  └─ Access middleware                │  │
│  │                                                                       │  │
│  │  settings.rs                     msfs/                               │  │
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
The shared copy of the global settings is the host's file. Remote browsers read it via API (minus host-only secrets), send back only what they changed, and cannot change host-owned fields. A browser also keeps each airport's default views, bookmarks and label position in its own `viewport-store`.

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
