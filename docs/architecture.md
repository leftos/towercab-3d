# TowerCab 3D Architecture

## Overview

TowerCab 3D is a React-based desktop application using Tauri 2, featuring 3D rendering in CesiumJS (globe, terrain, aircraft, weather), a 2D canvas for aircraft labels, and real-time VATSIM data integration.

**Remote access:** The Tauri app runs an HTTP server (Rust axum, port 8765) serving the React app to browsers on the local network (other addresses only when `server.allowNonLocalClients` is on). Remote mode enables iPad/tablet access with touch controls while sharing global settings (minus host-only secrets) and mods from the host PC; see `remote-access-architecture.md`.

This file is the index. `CLAUDE.md` has the commands and conventions.

## Areas

Find the area of the change, then read its doc: it holds the area's tasks, detail, stores, hook steps, file map, footguns and tests. Folders are under `src/renderer/` unless they start with `src-tauri/` or `scripts/`.

| Area | Owns | Folders | Doc |
|---|---|---|---|
| Aircraft timeline | A sample from arrival to the state a frame draws: clocks, brackets, holds, and the traffic sources with the vNAS session | `stores/timeline/`, `stores/`, `src-tauri/src/vnas/` | [`architecture/aircraft-timeline.md`](architecture/aircraft-timeline.md), RealTraffic in [`architecture/realtraffic.md`](architecture/realtraffic.md) |
| Replay and kept traffic | What replays and saved files show, updates and drops held during one, how long samples are kept | `stores/` | [`architecture/aircraft-replay.md`](architecture/aircraft-replay.md) |
| Ground contact | Contact, drawn height, resting heights, hovering types, gear and surfaces | `hooks/interpolation/`, `utils/aircraft/` | [`architecture/aircraft-contact.md`](architecture/aircraft-contact.md) |
| Aircraft drawing | Which aircraft are drawn, models, labels, flight phases | `hooks/`, `utils/aircraft/`, `scripts/ground-vehicles/` | [`architecture/aircraft-drawing.md`](architecture/aircraft-drawing.md) |
| Weather | METAR to clouds, fog, rain, snow, lightning, wet ground; what weather hides | `hooks/weather/`, `hooks/`, `utils/` | [`architecture/weather.md`](architecture/weather.md), then [reports](architecture/weather-reports.md), [clouds and fog](architecture/weather-clouds.md), [precipitation](architecture/weather-precipitation.md), [ground](architecture/weather-ground.md) |
| Sky and light | Sky, haze, sea, frame depth, environment maps, day and night light of each layer, shadows | `hooks/`, `utils/` | [`architecture/sky-and-light.md`](architecture/sky-and-light.md) |
| Buildings | OSM buildings: typing, measuring, facades, lit windows | `utils/`, `services/`, `scripts/shipping/data-generation/` | [`architecture/buildings.md`](architecture/buildings.md) |
| Scenery and the tower cab | Scenery mods, their models, the cab and its wizard, mods, the official store | `components/UI/mods/`, `services/`, `src-tauri/src/scenery/`, `scripts/scenery/` | [`architecture/scenery-and-cab.md`](architecture/scenery-and-cab.md) |
| Camera and viewports | Camera state, tower point, bookmarks, views and insets, frame loops | `components/CesiumViewer/`, `components/Viewport/`, `stores/viewport/` | [`architecture/camera-and-viewports.md`](architecture/camera-and-viewports.md) |
| Settings | What is saved and by whom, quality levels, settings files, the Settings drawer | `components/UI/settings/`, `services/`, `stores/` | [`architecture/settings.md`](architecture/settings.md) |
| Terrain and imagery | Terrain tiles, flattening, runway positions and heights, imagery, map credits | `terrain/`, `hooks/`, `services/` | [`architecture/terrain-and-imagery.md`](architecture/terrain-and-imagery.md) |
| User interface | The rest of the UI: bars, panels, dialogs, command input | `components/UI/` | [`architecture/ui.md`](architecture/ui.md) |
| Remote server and browsers | The HTTP server, what remote browsers receive, touch input | `src-tauri/src/server/` | [`remote-access-architecture.md`](remote-access-architecture.md) |
| MSFS models | FSLTL and AIG models: index, conversion, matching | `src-tauri/src/msfs/`, `src-tauri/src/conversion.rs`, `src-tauri/src/model_cache.rs`, `scripts/shipping/conversion/` | [`msfs-model-conversion.md`](msfs-model-conversion.md) |

## Task Index

"I need to change X, which files?" Only the tasks that no single area owns; files are in the order to read them, under `src/renderer/` except `tests/`, `scripts/` and the config files, which are at the repo root.

| Task | Files, in order | Deep doc |
|---|---|---|
| Change what a traffic report carries to insets and browsers | `types/aircraft-timeline.ts` → `types/remote.ts` → `services/SettingsSharedWorkerService.ts` → `types/shared-worker.ts` → `workers/shared-data.worker.ts` → `hooks/useSharedWorkerConsumer.ts` → `src-tauri/src/lib.rs` (`broadcast_*`) → `src-tauri/src/server/observations.rs` → `hooks/useRemoteObservations.ts` → `tests/remoteObservations.test.ts` | [remote-sockets.md](remote-sockets.md) |
| Change how CesiumJS is bundled, or add a check to the production build | `vite.config.ts` (`plugins`, `codeSplitting`) → `scripts/dev/stripCesiumDebug.ts` (a production build drops Cesium's argument checks; the dev server, the tests and the desktop app's fast dev build keep them) → `scripts/dev/chunkCycles.ts` → `scripts/dev/builtPages.ts` → `scripts/dev/cesiumAssets.ts` → `tests/stripCesiumDebug.test.ts` → `docs/plans/canvases/tc3d-498-measure/measure.mjs` (timing a built page) | - |
| Model axes and orientation (which way a model's glTF front and sides face) | `utils/modelOrientation.ts` → `utils/modelOrientation.test.ts` → `MODDING.md` | The axis convention paragraph below this table |
| Take stills, film a take of the running app, or cut the takes into a video (development scripts) | `scripts/dev/stills/shoot.ts` → `scripts/dev/stills/plan.ts` → `scripts/dev/stills/page.ts` → `scripts/dev/stills/session.ts` → `scripts/dev/stills/browser.ts` → `scripts/dev/film/film.ts` → `scripts/dev/film/filmPlan.ts` → `scripts/dev/film/filmPath.ts` → `scripts/dev/film/filmReplay.ts` → `scripts/dev/film/filmPage.ts` → `scripts/dev/film/filmTake.ts` → `scripts/dev/film/filmApp.ts` → `scripts/dev/film/filmBuild.ts` and `scripts/dev/devTools.ts` (the build with the test hook) → `scripts/dev/film/filmClock.ts` → `scripts/dev/film/filmRender.ts` → `scripts/dev/film/filmRenderPage.ts` → `scripts/dev/film/cut/cut.ts` → `scripts/dev/film/cut/cutPlan.ts` → `scripts/dev/film/cut/cutGraph.ts` → `scripts/dev/film/cut/cutTitles.ts` → `scripts/dev/film/cut/cutSound.ts` → `hooks/useAgentHarness.ts` → `types/harness.ts` → `stores/weatherStageStore.ts` → `tests/stillsScript.test.ts`, `tests/filmScript.test.ts`, `tests/filmPage.test.ts`, `tests/filmApp.test.ts`, `tests/filmClock.test.ts`, `tests/filmRender.test.ts`, `tests/devTools.test.ts`, `tests/filmCut.test.ts` at the repo root | [stills](DRIVING_CONVENTIONS.md#take-app-stills-with-the-tracked-script), [film](DRIVING_CONVENTIONS.md#film-a-take-with-the-tracked-script), [cut](DRIVING_CONVENTIONS.md#cut-the-showcase-video-with-the-tracked-script) |
| Change what the dev server downloads or caches, how the builders share the PC's cache, or how headless, stills and film pages reach Cesium ion | `scripts/dev/webCache/config.ts` → `scripts/dev/webCache/plugin.ts` → `scripts/dev/webCache/webCache.ts` → `scripts/dev/webCache/upstream.ts` → `scripts/dev/webCache/store.ts` → `scripts/dev/webCache/entry.ts` → `scripts/dev/webCache/shared/client.ts` → `scripts/dev/webCache/shared/service.ts` → `scripts/dev/webCache/shared/main.ts` → `scripts/dev/webCache/shared/register.ps1` → `utils/webCacheShim.ts` → `scripts/dev/devApi.ts` → `scripts/dev/upstream.ts` → `vite.config.ts` → `scripts/dev/film/filmServe.config.ts` → `scripts/dev/film/filmBuild.ts` → `scripts/dev/stills/session.ts` → `utils/devIonServer.ts` → `public/service-worker.js` → `tests/webCache.test.ts`, `tests/webCacheShim.test.ts`, `tests/devApi.test.ts`, `tests/devApi.vite.test.ts`, `tests/webCacheShared.test.ts` | [web cache](DRIVING_CONVENTIONS.md#stills-films-and-dev-runs-download-the-web-through-this-machines-cache) |
| Add or change a `__tc3d` harness call or a performance figure | `hooks/useAgentHarness.ts` → `types/harness.ts` → `hooks/useFrameListeners.ts` → `utils/performanceMonitor.ts` → `utils/frameStats.ts` → `types/performance.ts` → `components/UI/PerformanceHUD.tsx` → `docs/DRIVING_CONVENTIONS.md` | [App-side hook](DRIVING_CONVENTIONS.md#app-side-hook) |
| Release and packaging (version, installers, macOS signing, updater feed), a hotfix from a release tag | hotfix first: `~/.claude/docs/plan-operations.md`, "Hotfix" (land on `main`, then `cherry-pick -x` onto `hotfix/v{version}` cut from the last release tag); `.claude/skills/prepare-release/SKILL.md` → `.github/workflows/release.yml` → `scripts/shipping/build/macos/` → `scripts/shipping/release/` → `src-tauri/tauri.conf.json`, `src-tauri/tauri.macos.conf.json` → `scripts/shipping/build/build_converter.py`, `scripts/shipping/build/fsltl_converter.spec` → `scripts/shipping/build/vnas.js` | [macos-code-signing.md](macos-code-signing.md) |

The aircraft and the cab share one axis convention: `compassToModelHeading` points the glTF +Z axis along a compass bearing; aircraft add 180 so their nose is on -Z, and the cab adds 90 (`towerModelMatrix`) so its +X faces north at manifest `rotation` 0, the convention KOAK's mod is tuned to. Scenery models are placed by the same `towerModelMatrix`. A scenery model's ground lines start `[useSceneryModels]`.

## Layers

- **Rust host** (`src-tauri/src/`): owns the HTTP server, files on the host PC, the vNAS connection, model conversion and the official scenery store. Secrets other than the Cesium token, and host paths, never leave it.
- **`components/`**: React components; `CesiumViewer.tsx` composes the hooks of one view.
- **`hooks/`**: what runs in a view or each frame; the order they are called in matters (below).
- **`stores/`**: Zustand stores own the application state, and `viewportStore` all camera state. A helper file beside them that its file map says imports no store stays that way.
- **`services/`**: talk to the outside: feeds, METAR, model conversion, mods, settings files.
- **`utils/`**, **`types/`**, **`constants/`**: pure helpers, shared types, tuned values. `utils/remoteMode.ts` tells the desktop app from a remote browser, and `utils/tauriApi.ts` calls Tauri or HTTP accordingly.
- **`workers/`**: the shared worker that carries traffic to insets. An inset reads the saved state and never writes it.
- **`terrain/`**: the terrain provider that flattens airports.

## Hook Call Order

The order in which `CesiumViewer.tsx` calls its hooks is critical. The numbers are the steps the area docs name; each step's detail is in its area. `useAircraftInterpolation` is a singleton that runs independently and feeds steps 5, 6, 7 and 8.

- **1** `useCesiumViewer` ([camera-and-viewports](architecture/camera-and-viewports.md)): makes the viewer and the model pool, which every step below needs.
- **2** `useTerrainQuality`, **2a** `useTerrainFlattening`, then `useWaterShapes` ([terrain-and-imagery](architecture/terrain-and-imagery.md)): a changed ground is announced, and what stands on it samples it again.
- **3** `useSunElevation`, then `useCesiumLighting` ([sky-and-light](architecture/sky-and-light.md)): the sun's height is worked out first and passed in.
- **3a** `useNaturalLight`, **3c** `useNaturalSky` ([sky-and-light](architecture/sky-and-light.md)).
- **4** `useCesiumWeatherStages` ([weather](architecture/weather-clouds.md)): its stage stays after the silhouette stage, or aircraft in cloud get an outline.
- **4b** `useCesiumWeather` ([weather](architecture/weather-clouds.md)): takes step 4's `stageDrawsFog`, or terrain is fogged twice.
- **4c** `useHaze` ([sky-and-light](architecture/sky-and-light.md)): its stage goes before the outlines and the weather stage.
- Then `useCesiumPrecipitation` ([weather](architecture/weather-precipitation.md)): draws after every post-process stage.
- **4c** `useSceneryModels` ([scenery-and-cab](architecture/scenery-and-cab.md)): only `useTowerGround` is called here. The hook itself comes after step 8 and `useWeatherStageDriveAids`, or a cab is shown by the last frame's camera; `useAgentHarness` comes after it.
- **5** `useAircraftModels`, then `usePushbackTugs`, which draws at the aircraft the former shows ([aircraft-drawing](architecture/aircraft-drawing.md)).
- **6** `useDatablockLayer` and `useDatablockWeather`, then `useLabelOcclusion`, **7** `useCesiumLabels` ([aircraft-drawing](architecture/aircraft-drawing.md)): step 7 takes the layer and both checks.
- **8** `useCesiumCamera` ([camera-and-viewports](architecture/camera-and-viewports.md)).
- **8a** `useBinocularCamera`, then `useBinocularKeys` ([camera-and-viewports](architecture/camera-and-viewports.md)): the zoom is laid over the camera step 8 wrote, so its `preRender` listener comes after.
- After the buildings effects: `useBuildingShadowMode`, `useBuildingSky` ([sky-and-light](architecture/sky-and-light.md)), then `useBuildingNightLight`, `useBuildingLitHour`, `useBuildingEffects` ([buildings](architecture/buildings.md)).
- After the hooks above: `useReferencePosition` ([aircraft-timeline](architecture/aircraft-timeline.md)), `useFrameListeners`, then `useInsetTurns` ([camera-and-viewports](architecture/camera-and-viewports.md)), which follows the hooks that draw in `postRender` so that their work counts as the main view's; last `useLabelFollowClick` ([aircraft-drawing](architecture/aircraft-drawing.md)).

### Hook Dependencies

```
useAircraftInterpolation (singleton, runs independently)
    └─ Provides interpolatedAircraft to:
         ├─ useAircraftModels
         ├─ useLabelOcclusion
         ├─ useCesiumLabels
         ├─ useCesiumCamera (for follow mode)
         └─ useBinocularCamera (to track the followed aircraft)

useCesiumViewer
    └─ Provides viewer to:
         ├─ useTerrainQuality
         ├─ useCesiumLighting
         ├─ useCesiumWeather
         ├─ useCesiumPrecipitation
         ├─ useAircraftModels (also needs modelPoolRefs)
         ├─ usePushbackTugs (also needs the aircraft useAircraftModels shows)
         ├─ useLabelOcclusion
         ├─ useCesiumLabels
         ├─ useCesiumCamera
         ├─ useBinocularCamera
         └─ useBinocularKeys

useDatablockLayer, useDatablockWeather and useLabelOcclusion
    └─ Provide the layer, the weather check and the occlusion check to:
         └─ useCesiumLabels
```

## Rendering Pipeline

### Frame Rendering Sequence (60 FPS)

```
requestAnimationFrame
    ↓
1. useAircraftInterpolation
    ├─ Reads aircraftStates from store
    ├─ Calculates interpolated positions (physics-based)
    └─ Updates interpolatedAircraft Map (mutated in place)
         ↓
2. Cesium Scene Render
    ├─ Applies camera from viewport camera state
    ├─ Renders terrain, imagery, 3D buildings
    └─ Renders aircraft models from model pool
         ↓
3. Cesium postRender Event (listener attached by useFrameListeners)
    ├─ useAircraftModels updates (already done in preRender)
    ├─ useLabelOcclusion sends for the pixels of its test drawn this frame
    │
    ├─ useCesiumLabels (its own listener) lays out the frame's labels
    │    └─ useDatablockLayer.draw() redraws labels and leader lines on the 2D canvas
    │
    └─ performanceMonitor.endFrame()
```

## Stores

Zustand stores hold the state; the area doc says what is in each and who uses it.

| Store | Holds | Area |
|---|---|---|
| `globalSettingsStore` | settings shared across devices | [settings](architecture/settings.md) |
| `settingsStore` | settings of this device | [settings](architecture/settings.md) |
| `airportStore` | the airport, tower height, tower ground | [camera-and-viewports](architecture/camera-and-viewports.md) |
| `viewportStore` | all camera state, views, bookmarks | [camera-and-viewports](architecture/camera-and-viewports.md) |
| `binocularStore` | the zoom laid over a view, not saved | [camera-and-viewports](architecture/camera-and-viewports.md) |
| `vatsimStore` | pilots, reference position | [aircraft-timeline](architecture/aircraft-timeline.md) |
| `realTrafficStore` | RealTraffic connection | [realtraffic](architecture/realtraffic.md) |
| `vnasStore` | vNAS session and subscriptions | [aircraft-timeline](architecture/aircraft-timeline.md) |
| `aircraftTimelineStore` | each aircraft's samples | [aircraft-timeline](architecture/aircraft-timeline.md) |
| `replayStore` | snapshots, playback | [aircraft-replay](architecture/aircraft-replay.md) |
| `aircraftFilterStore` | search and traffic filter | [aircraft-drawing](architecture/aircraft-drawing.md) |
| `datablockPositionStore` | label positions | [aircraft-drawing](architecture/aircraft-drawing.md) |
| `runwayStore` | runways for phases and sorting | [aircraft-drawing](architecture/aircraft-drawing.md) |
| `weatherStore` | METAR, clouds, wind, fog density | [weather](architecture/weather-reports.md) |
| `towerPositioningStore` | the positioning wizard | [scenery-and-cab](architecture/scenery-and-cab.md) |
| `sceneryStore` | official scenery (desktop) | [scenery-and-cab](architecture/scenery-and-cab.md) |
| `uiFeedbackStore` | toasts, open screen, modal stack | [ui](architecture/ui.md) |
| `measureStore` | measurements | [ui](architecture/ui.md) |
| `indexingStore` | MSFS indexing progress | [ui](architecture/ui.md) |
| `updateStore` | app update | [ui](architecture/ui.md) |

## Integration Footguns

- A resource the app bundles (such as `aerodromes.json.gz`) goes into `bundle.resources` of both `src-tauri/tauri.conf.json` and `src-tauri/tauri.macos.conf.json`. The macOS config's array replaces the base one (JSON Merge Patch), so a resource listed only in the base file is missing from the macOS bundle.
- **A CesiumJS update** breaks what reaches its private parts: the footguns and patches in [sky-and-light](architecture/sky-and-light.md), [buildings](architecture/buildings.md), [clouds](architecture/weather-clouds.md) and [precipitation](architecture/weather-precipitation.md) say what to check.
- **A new global setting** needs the Rust struct and `FIELD_CLASSES` too (the `add-setting` skill).

## Test locations

Before writing a test or making one faster, read [TESTING_CONVENTIONS.md](TESTING_CONVENTIONS.md) and, for Vitest, [TS_CONVENTIONS.md](TS_CONVENTIONS.md).

- `tests/motion/`: the motion suite, how traffic is drawn (`.claude/rules/motion-tests.md`).
- `tests/`: tests that cross files; a unit's own test stands beside it as `*.test.ts`.
- `src-tauri/src/`: `tests` modules, and `scenery/tests.rs`. `scripts/`: `test_*.py` beside the Python scripts.

## Update Frequencies

```
VATSIM API: 15s actual updates, 1s poll interval
RealTraffic API: ~2-3s updates via HTTP polling
Weather API: 5 minute refresh interval
Aircraft Interpolation: 60 Hz (every frame)
Aircraft models: 60 Hz position updates
Aircraft Labels: 60 Hz projection updates
AircraftPanel List: 1 Hz refresh tick (UI only)
Frame-timing log: 5 second interval, written only below 50 FPS
```

## Deep docs

- [Coordinate Systems](./coordinate-systems.md) - Geographic, Cartesian3, ENU conversions
- [CLAUDE.md](../CLAUDE.md) - Development guide for LLM agents
- [Cesium Documentation](https://cesium.com/docs/)

External services:
- **Cesium ion**: terrain and imagery, with a user-provided access token (a free tier exists).
- **VATSIM data feed**: `https://data.vatsim.net/v3/vatsim-data.json`, polled every second.
- **RealTraffic**: optional real-world ADS-B traffic with about 2-3 s updates, with a license key subscription.
- **Airport database**: the `mwgg/Airports` raw JSON on GitHub, fetched at startup.
- **Runway database**: the OurAirports `runways.csv`, fetched live with a bundled fallback; misplaced US ends are moved by `runway-positions.json`, and missing end heights come from `runway-elevations.json` ("Runway Positions and Heights" in [terrain-and-imagery](architecture/terrain-and-imagery.md)).
- **Aviation Weather**: `https://aviationweather.gov/api/data/metar` for METAR, refreshed every 5 minutes.
- **FSLTL and AIG models**: optional MSFS aircraft models from the Community folder, converted on the fly ([msfs-model-conversion.md](msfs-model-conversion.md)).
