# Remote Browser Access Architecture

This document gives the overview of how TowerCab 3D serves the React app to remote browsers (iPad, tablets, other PCs) via the built-in HTTP server: the parts, how each side starts, and the design principles. The three docs below hold the details.

## Where to read

| Doc | What it covers |
|-----|----------------|
| [remote-server.md](./remote-server.md) | The host's HTTP server: endpoints, access checks, global settings sync and the CORS proxy |
| [remote-sockets.md](./remote-sockets.md) | The WebSocket side: observations, vNAS subscriptions, the status indicator and presence |
| [remote-browser.md](./remote-browser.md) | The browser side: mode detection, the API layer, touch input and device presets |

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
| `src-tauri/src/server/` | HTTP server (axum), one module per group of endpoints (see "HTTP Server (Rust)" in [remote-server.md](./remote-server.md)) |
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
