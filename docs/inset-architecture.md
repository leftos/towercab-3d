# Inset Viewport Architecture

This document explains how inset viewports work in TowerCab 3D, including the iframe isolation, SharedWorker communication, and data flow patterns.

## Overview

Inset viewports are additional Cesium viewers that run in **isolated iframes**. This isolation is required because Cesium has internal resource sharing bugs that prevent 3D buildings from rendering correctly when multiple viewers exist in the same browsing context.

```
┌─────────────────────────────────────────────────────────────┐
│ Main App (index.html)                                       │
│ ┌─────────────────────────────────────────────────────────┐ │
│ │ Main CesiumViewer                                       │ │
│ │ - Aircraft interpolation loop                           │ │
│ │ - Sends aircraft observations to insets                 │ │
│ └─────────────────────────────────────────────────────────┘ │
│ ┌─────────────┐ ┌─────────────┐                             │
│ │ Inset iframe│ │ Inset iframe│  (isolated browsing ctx)   │
│ │ (inset.html)│ │ (inset.html)│                             │
│ └─────────────┘ └─────────────┘                             │
└─────────────────────────────────────────────────────────────┘
```

## Key Files

### Main App Side

| File | Purpose |
|------|---------|
| `components/Viewport/InsetCesiumViewer.tsx` | Wrapper that creates iframe, handles postMessage communication |
| `hooks/useInsetBinoculars.ts` | Both sides of an inset's binoculars: the main window's requests and closes, the inset's report |
| `services/SettingsSharedWorkerService.ts` | Sends settings, weather, token, airport, aircraft observations, removals, clears and model info to insets via SharedWorker, and a new inset's history |
| `stores/timeline/pushHistory.ts` | Which aircraft a new inset gets the history of, and how a history is merged into a timeline store |
| `workers/shared-data.worker.ts` | SharedWorker that carries everything between the main window and its insets |
| `hooks/useInsetTurns.ts`, `utils/insetTurns.ts` | The main window's arbiter that lets insets take turns drawing (see "Taking Turns") |

### Inset Side (runs inside iframe)

| File | Purpose |
|------|---------|
| `components/InsetApp.tsx` | Root component for inset, orchestrates data reception |
| `hooks/useSharedWorkerConsumer.ts` | Receives the SharedWorker messages and feeds observations to the inset's timeline store |
| `hooks/useInsetStoreSync.ts` | Syncs received data to local Zustand stores |
| `stores/insetSceneryStore.ts` | Holds the airport scenery the main window sent |
| `hooks/useSceneryModels.ts` | Draws that scenery (runs in the main window too) |
| `hooks/useAircraftInterpolation.ts` | The inset's own interpolation loop over its timeline store |
| `utils/insetRenderLoop.ts` | The inset's own render loop (`startInsetRenderLoop`), started by `CesiumViewer` |

### Shared Types

| File | Purpose |
|------|---------|
| `types/shared-worker.ts` | SharedWorker message types |

## Communication Channels

The main window and its insets share one SharedWorker (`shared-data.worker.ts`). It caches the token, settings, weather, imagery, airport and model info, and sends them to an inset when it registers. Observations are not cached: a new inset's timeline fills as they arrive, except for the aircraft under a push ("A new inset's history"). The first inset to open resets the cached model info (`aircraft-cleared`), since the worker hears of no removal while there is no inset.

```
Main App                    SharedWorker                 Inset
   │                            │                          │
   │ cesium-token ─────────────>│                          │
   │ settings-update ──────────>│                          │
   │ weather-update ───────────>│                          │
   │                            │<──────── register-inset  │
   │                            │ (sends cached data) ────>│
   │<────── register-inset ─────│                          │
   │ aircraft-history ─────────>│──── aircraft-history ───>│
   │                            │                          │
   │ imagery-update ───────────>│───── imagery-update ────>│
   │ airport-update ───────────>│───── airport-update ────>│
   │ observations-update ──────>│── observations-update ──>│
   │ aircraft-removals ────────>│─── aircraft-removals ───>│
   │ source-drops ─────────────>│────── source-drops ─────>│
   │ aircraft-cleared ─────────>│──── aircraft-cleared ───>│
   │ model-info-update ────────>│─── model-info-update ───>│
```

**Message Types:**
- `cesium-token`: Cesium Ion access token
- `settings-update`: Graphics, camera, aircraft settings
- `weather-update`: Fog density, visibility, sky obscuration, obscuration kind, cloud layers, wind, precipitation, ground state (`useInsetStoreSync` puts it in the inset's weather store, so its clouds drift with it, from where the main view's stand (see "Cloud drift"), and its rain and snow are drawn, fewer drops in a smaller inset)
- `imagery-update`: Imagery provider settings
- `airport-update`: Current airport ICAO, name, position, elevation, time zone (the building lights follow its local hour), tower height (`insetTowerHeight`: the view origin's where the tower position has one) and scenery
- `register-inset`: Inset registers with viewportId; the worker passes it on to the main window
- `aircraft-history`: Earlier samples of the aircraft being pushed back (`PushHistory`), to one new inset, or to each inset of a browser page that the host has just sent them; not cached
- `observations-update`: Raw aircraft observations with their metadata
- `aircraft-removals`: Aircraft that have left
- `source-drops`: A source's data ended for some aircraft (`SourceDrop[]`: callsign, source, VATSIM seed, time); not cached
- `aircraft-cleared`: The main window cleared all its aircraft (no payload; a change of traffic source, entering or leaving an imported replay); the worker drops its cached model info and each inset empties its timelines and models; never sent to remote browsers
- `model-info-update`: The models the main window picked, by callsign, sent when they change
- `inset-log`: Log lines from an inset to the main window
- `inset-scenery-error`: A scenery model error of an inset (`SceneryErrorReport`), for the main window to list; not cached

## Aircraft Data Flow

### Main App (Producer)

```
aircraftTimelineStore (new observations, removals, source drops and clears)
       │
       ▼
settingsSharedWorkerService.broadcastObservations / broadcastRemovals / broadcastSourceDrops / broadcastCleared
  (registered with registerBroadcastCallbacks, registerDropBroadcastCallback and
   registerClearBroadcastCallback; sent while there are insets)
       │
       ▼
shared-data.worker.ts (SharedWorker)
       │
       ▼
Each inset iframe
```

### Model Info

`useAircraftModels` in the main window hands every aircraft's model to `broadcastModelInfo` (a map of callsign to `ModelInfo`) each frame. `SettingsSharedWorkerService` posts only those that differ from its record of sent models, which it keeps equal to the worker's cache while an inset is open: a removal drops the callsign from both, a clear empties both. A model still converting and an aircraft without a timeline are left out.

### Inset (Consumer)

```
useSharedWorkerConsumer (enableObservationAutoFeed, set by InsetApp)
       │
       ▼
The inset's own aircraftTimelineStore
       │
       ▼
useAircraftInterpolation (the inset's own animation loop)
  - Fills sharedInterpolatedStates
       │
       ▼
useCesiumLabels (postRender callback)
  - Reads sharedInterpolatedStates each frame
  - Draws the labels on the 2D datablock canvas
```

### A new inset's history

Without its earlier samples a new inset would find no push in an aircraft first seen in mid-push, or after it with the tug yet to leave. So the worker, having sent a new inset the cached data, passes its `register-inset` on to the main window, which answers that inset alone over the port of the live reports: no report falls between.

`historiesOfPushes` picks each aircraft whose live list holds a push, that a frame drawn now would show, and whose tug is not gone for good. Its history is that list without ADS-B samples, with its metadata. Nothing is sent when there is none, during a replay or with a file open. Other aircraft start without their past.

The inset's `addHistory`, in live playback alone, merges each history past the admission of live reports, for which its samples are too old (`admitHistories`). A sample both hold is there once, and the inset's own copy stays.

A remote browser is sent the same histories by the host (`remote-sockets.md`, "Pushback History"). Its `addHistory` hands each on to the page's insets over the port of the live reports (`registerHistoryBroadcastCallback`).

### Source Drops

An inset hears of a vNAS drop when it happens on the main window, live or while the main window watches a buffer replay. The return to live sends no drop again. The inset's `applySourceDrops` strips the dropped source's observations, then keeps the aircraft, holds it where the inset last drew it, or removes it (`docs/architecture/aircraft-timeline.md`, "vNAS drop hold"). After a lost message, the inset keeps preferring the last vNAS data until the preference for recent vNAS (`VNAS_PREFERENCE_THRESHOLD_MS`) ends.

### Interpolation in Insets

The main window sends raw observations, not interpolated positions, and each inset interpolates them with the same timeline code as the main view. Its loop runs on every screen refresh, whether or not the inset draws that frame.

## Rendering

Cesium's default render loop is off for an inset (`useDefaultRenderLoop: false` in `useCesiumViewer`, without `requestRenderMode`). `startInsetRenderLoop` calls `viewer.resize()` then `viewer.render()` on animation frames, at most the inset frame rate setting's frames a second (Same as main view uses the main view's), whether or not the camera moves.

`viewer.render()` advances the viewer's clock, so the inset draws the sun, sky and night at the chosen time of day, as the main view does. A scene render error stops the loop for good for that viewer and is logged once.

### Taking Turns

All windows share one page thread. While the main view cannot keep up with three or more insets, at most two of them (`INSET_TURNS_DRAWS_PER_FRAME`) draw per main view frame, the longest waiting first. There is no setting and no message on screen; with one or two insets every inset always draws.

`useInsetTurns` in the main window creates the arbiter (`InsetTurns`), reports each main frame to it and sets `window.__insetTurns`. Each inset's loop reaches it through `window.parent` (`createInsetTurnsClient`): it asks before a draw and reports the draw's time after it. An inset never depends on the main window to draw: with no arbiter, or one that throws, it draws, and every inset draws while the main view has stopped drawing frames.

Turns start when, for a while, the main view's frames are late and the work of drawing every inset does not fit the frame interval. All draw again once it has fitted with room to spare for a while, or too few insets are left. A wait that proves too short is doubled. The thresholds and waits are the `INSET_TURNS_*` constants in `constants/rendering.ts`.

The load counts each window's drawing and one run of each window's interpolation loop (`utils/interpolationWork.ts`) per main frame, so it is a lower bound on a screen faster than the frame rate cap. It is page thread time only: a device whose graphics card is the limit is not recognised.

### Lightning

An inset has no thunderstorm of its own, and lightning does not go over the SharedWorker. The main window decides the storm and starts the flashes, in a top-down view too, and publishes them as `window.__mainLightning` (`publishLightning` in `hooks/useLightning.ts`).

Each inset reads it through `window.parent` in `preRender` (`readMainLightning`), so it flashes with the main view, with the strength timed on the main window's clock. Without a main window to read, or where the inset's own view draws no flashes (top-down, no logarithmic depth buffer), it stays dark. With lightning or weather effects off, no flash is made at all.

### Cloud drift

An inset steps its own cloud drift, and starts it from the main view's: at its first step with a cloud layer it reads `window.__mainCloudDrift(layers)` through `window.parent` (`hooks/weather/mainDrift.ts`) and copies the drift and the noise origin, once.

Every view steps its drift all the time (`runDrift`), also in top-down and with weather effects off, and the main view steps the copy it hands out on to the moment of reading. The inset keeps its own noise origin when the main view's is too far from the inset's anchor, as at another airport. Without a main window to read it starts from rest.

## Airport Scenery

Inset windows load no mods, so the main window sends them the airport's scenery inside `airport-update`. `modService.getInsetScenery` returns a copy whose model URLs load in any window. It leaves out the scenery's cab, whose replaced buildings join the removed ones.

`useInsetStoreSync` puts it in `insetSceneryStore`, dropping a copy equal to the one held so the models do not reload. The inset draws it while **Buildings in insets** is on and **3D buildings** is **All**; an inset never draws the tower and cab alone.

A scenery model that fails to load in an inset, or has no glowing material of the name that should flash, is listed by the main window. `useSharedWorkerConsumer` has the inset's `modService` send each such error as `inset-scenery-error` (`forwardSceneryErrors`), and the main window adds it under **Errors** (`listSceneryError`), once for each mod, model and kind of error.

## Iframe Communication (postMessage)

In addition to SharedWorkers, iframes use `postMessage` for direct communication:

### Inset → Main (via postMessage)

- `inset-ready`: Cesium viewer initialized
- `inset-focus`: User clicked in inset; the main window activates it and gives its iframe the keyboard, also when it was active already
- `camera-change`: Camera state changed, including the followed aircraft and follow mode
- `binoculars`: Whether this inset is zoomed through the binoculars, at first and at each change
- `error`: Error occurred in inset

### Main → Inset (via postMessage)

- `camera-update`: Parent updating inset camera
- `follow-aircraft`: Start following an aircraft
- `stop-following`: Stop following
- `set-activated`: Whether this inset is the active viewport
- `set-area-share`: The inset's drawn share of the main view's area
- `set-label-clicks-taken`: Whether clicks on labels belong to the main window's measuring tool or pending label direction
- `request-focus`: Request iframe to take keyboard focus
- `binoculars`: Press, release, change of strength or close of this inset's binoculars (`BinocularRequest`)

## Persistence

An inset page saves nothing. It shares `localStorage` with the main window, so its persisted stores go through `pageStorage` (`utils/tauriApi.ts`), which reads and never writes there: an inset's older copy must not replace what the main window saved.

At load it reads the main window's `viewport-store` (saved views, current airport, label position), `settings-store` and `aircraft-filter-store`. Settings the main window sends over the SharedWorker then update the inset's stores in memory only. It skips the migrations that write storage and never syncs to the global settings.

What is changed in an inset is saved by the main window. The inset sends `camera-change` with the fields the main window does not hold: heading, pitch, field of view, position offsets, orbit distance, heading and pitch, followed aircraft and follow mode (`utils/insetCameraReporter.ts`). Heading and pitch that only a follow moved are not sent on their own.

The main window applies them to that viewport (`applyInsetCamera`) and saves its views without the followed aircraft.

## Inset Detection

Code can detect if it's running in an inset context:

```typescript
// src/renderer/utils/tauriApi.ts
export function isInsetContext(): boolean {
  const params = new URLSearchParams(window.location.search)
  return params.has('viewportId') && params.has('parentOrigin')
}
```

Inset URLs look like: `/inset.html?viewportId=abc123&parentOrigin=http://localhost:1420`

`inset.html` is a second entry of the production build, listed beside `index.html` in `build.rolldownOptions.input` (`vite.config.ts`). Vite ignores `build.rollupOptions` when both are set, so an input there is dropped; `builtPagesPlugin` (`scripts/dev/builtPages.ts`) fails a build that lacks either page.

## Debugging Insets

When driving the app, click an inset before dragging in it: the first right-drag on an inactive inset only activates it.

### Log Forwarding

An inset's `insetLog` (`hooks/useSharedWorkerConsumer.ts`) logs to its own console and posts an `inset-log` message through the SharedWorker. The main window logs it, so it appears in `temp/console.log` as `[Inset:<viewportId>] <message>`.

### Common Issues

1. **No or few aircraft in a new inset**: observations are not cached, so its timeline fills as they arrive; only the aircraft under a push come with their earlier samples.

2. **Static datablocks**: The `useCesiumLabels` hook reads `interpolatedAircraft` in a postRender callback. Ensure the Map is being updated.

## Initialization Sequence

### Main App

1. `App.tsx` renders and initializes `settingsSharedWorkerService`
2. User creates inset viewport via UI
3. `ViewportManager` renders `InsetCesiumViewer` wrapper
4. Wrapper creates iframe with `inset.html?viewportId=...&parentOrigin=...`

### Inset

1. `inset.html` loads, renders `InsetApp` component
2. `useSharedWorkerConsumer` connects to settings SharedWorker, registers with viewportId
3. `useInsetStoreSync` populates local Zustand stores from received data
4. Once `cesiumToken` is received and stores ready, `CesiumViewer` renders
5. `useAircraftInterpolation` starts the inset's interpolation loop
6. `useCesiumLabels` sets up postRender callback to update labels each frame
7. Inset sends `inset-ready` to parent via postMessage

## Architecture Diagram

```
┌──────────────────────────────────────────────────────────────┐
│ MAIN APP                                                     │
│                                                              │
│  aircraftTimelineStore      settings, weather, airport,      │
│        │                    imagery and token stores         │
│        ▼                          │                          │
│  settingsSharedWorkerService ◄────┘    InsetCesiumViewer     │
│        │                               (iframe wrapper)      │
│  InsetTurns (window.__insetTurns)            ▲               │
└────────┼──────────────▲──────────────────────┼───────────────┘
         ▼              │ request, drew,       │ postMessage
  shared-data.worker    │ leave                │
         │              │                      │
┌────────┼──────────────┼──────────────────────┼───────────────┐
│ INSET (inset.html)    │                      ▼               │
│        ▼              │                   InsetApp           │
│  useSharedWorkerConsumer                                     │
│        │                                                     │
│        ├──► useInsetStoreSync (populates stores)             │
│        ▼                                                     │
│  aircraftTimelineStore ──► useAircraftInterpolation          │
│                                   │                          │
│                                   ▼                          │
│  CesiumViewer (isInset) ──► useCesiumLabels (per render)     │
│        │                                                     │
│        └──► startInsetRenderLoop ── asks InsetTurns          │
└──────────────────────────────────────────────────────────────┘
```
