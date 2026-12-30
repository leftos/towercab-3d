# Camera and viewports

Where the camera stands and how it moves: input, follow modes, the tower point and saved offsets, bookmarks, the main view and its insets, how often each view draws, and the Babylon overlay that is kept in step with the camera. How an inset is fed and talks to the main window is in [inset-architecture.md](../inset-architecture.md). Back to the [index](../architecture.md).

## Tasks

Files are in the order to read them, under `src/renderer/` except `tests/`, `scripts/`, `src-tauri/`, `docs/` and `USER_GUIDE.md`, which are at the repo root.

| Task | Files, in order | Deep doc |
|---|---|---|
| Where the default 3D camera stands (height, ground, per scenery or tower position) | `services/ModService.ts` (`getDefaultCamera`) → `stores/airportStore.ts` (`defaultEye`, `setTowerGround`) → `hooks/useTowerGround.ts` → `utils/towerHeight.ts` (`heightOverField`, `getTowerPosition`) → `utils/groundedModel.ts` (`terrainReady`) → `hooks/useCesiumCamera.ts` → `stores/viewportStore.ts` (`lookAtPosition`, offsets) → `tests/useTowerGround.test.ts` → `tests/viewportStore.defaultCamera.test.ts` | "Tower Point and Saved Offsets" below |
| Camera behaviour | `hooks/useCesiumCamera.ts` → `utils/orbitLag.ts` → `hooks/interpolation/interpolationClock.ts` → `utils/cameraGround.ts` → `utils/terrainCache.ts` (`fineGroundHeight`) → `hooks/useCameraInput.ts` → `hooks/useBabylonOverlay.ts` → `stores/viewportStore.ts` → `utils/orbitLag.test.ts`, `hooks/useCesiumCamera.orbitLag.test.ts`, `hooks/interpolation/interpolationClock.test.ts` | "Camera State Flow" below |
| Add or change a camera mode (tower follow, orbit, or a new one such as on-plane or director) | `types/camera.ts` (`FollowMode`, `ViewportCameraState`) → `stores/viewportStore.ts` (`followAircraft`, `followAircraftInOrbit`, `setFollowMode`, `toggleFollowMode`) → `hooks/useCesiumCamera.ts` (the per-frame follow branches) → `utils/cameraGeometry.ts` → `utils/viewingContext.ts` → `hooks/useCameraInput.ts` (keys, what breaks a follow) → `utils/inputVelocity.ts` → `hooks/useTouchInput.ts` → `components/UI/AircraftPanel.tsx`, `GlobalSearchPanel.tsx`, `ControlsBar.tsx`, `TouchControls.tsx`, `MagnificationIndicator.tsx` → `types/shared-worker.ts` (`CameraStateUpdate`) → `components/Viewport/InsetCesiumViewer.tsx` → `utils/insetCamera.ts` → `utils/insetCameraReporter.ts` → `stores/viewport/globalSettingsSync.ts` and `services/airportChecks.ts` (the modes a saved or imported view may hold) → `hooks/useAgentHarness.ts` → `types/harness.ts` → `hooks/useCesiumCamera.test.ts`, `utils/insetCamera.test.ts`, `utils/insetCameraReporter.test.ts` | "Camera State Flow" and "Footguns" below |
| Move the camera to a preset (defaults, bookmarks, a go-to button) | `stores/viewportStore.ts` (`resetToDefault`, `resetToAppDefault`, `loadBookmark`, `goToCab`, `stopFollowing`, `setViewMode`) → `stores/airportStore.ts` (`defaultEye`) → `services/ModService.ts` (`getDefaultCamera`, `hasDefaultCameraInCab`, `getScenery`) → `hooks/useCabInUse.ts` → `hooks/useCesiumCamera.ts` → `hooks/useCameraInput.ts` → `components/UI/ControlsBar.tsx` with `ControlsBar.css`, `MoreMenu.tsx`, `ReplayControls.tsx` → `components/Viewport/InsetCesiumViewer.tsx` → `utils/insetCamera.ts` → `tests/viewportStore.defaultCamera.test.ts`, `components/UI/ControlsBar.cab.test.ts` | "Camera State Flow", "Tower Point and Saved Offsets", "Bookmark System" below |
| Move a bundled tower position | `scripts/shipping/data-generation/measured_tower_eyes.csv` → `scripts/shipping/data-generation/scrape-tower-positions.py --measured-only` → `services/ModService.ts` → `utils/towerHeight.ts` → `utils/cameraGeometry.ts` | "Tower Point and Saved Offsets" below |
| Send something the main window computes to its insets (weather, settings, a new message) | `types/shared-worker.ts` → `services/SettingsSharedWorkerService.ts` → `workers/shared-data.worker.ts` → `hooks/useSharedWorkerConsumer.ts` → `components/InsetApp.tsx` → `hooks/useInsetStoreSync.ts` → `hooks/useInsetStoreSync.test.ts` | [inset-architecture.md](../inset-architecture.md), "Communication Channels" |
| How fast each view draws (frame caps, inset loop, frame timing, inset turns) | `components/CesiumViewer/CesiumViewer.tsx` (`targetFrameRate`, inset loop effect) → `utils/insetRenderLoop.ts` → `utils/insetTurns.ts` → `hooks/useInsetTurns.ts` → `hooks/useFrameListeners.ts` → `utils/performanceMonitor.ts` → `utils/frameStats.ts` → `hooks/useAgentHarness.ts` (`perf`, `insetTurns`) | [inset-architecture.md](../inset-architecture.md), "Rendering" |
| The viewport system | `stores/viewportStore.ts` → `components/Viewport/ViewportManager.tsx` → `components/Viewport/ViewportContainer.tsx` → `components/Viewport/InsetCesiumViewer.tsx` → `hooks/useDragResize.ts` | "Multi-Viewport Architecture" below, [inset-architecture.md](../inset-architecture.md) |
| Make a graphics setting apply live, or change what an inset draws | `hooks/useCesiumViewer.ts` → `utils/viewportGraphics.ts` → `hooks/useViewportGraphics.ts` → `components/CesiumViewer/CesiumViewer.tsx` → `utils/insetRenderLoop.ts` → `hooks/useTerrainQuality.ts` → `hooks/useCesiumLighting.ts` → `hooks/useInsetStoreSync.ts` → `components/UI/settings/registry/scene.ts` | "Multi-Viewport Architecture" and "Step 1" below; "Hook Call Order" in the [index](../architecture.md) |

## Camera State Flow

### Per-Viewport Camera Management

```
User Input (keyboard/mouse)
    ↓
useCameraInput(viewer, viewportId)
    ├─ Reads this viewport's camera state
    ├─ Calculates delta based on input
    └─ Calls the store's camera actions (adjustHeading, adjustPitch, adjustFov, moveForward, ...)
         ↓
viewportStore (each action writes the active viewport)
    ↓ [per-viewport state in viewports]
    ├─ Main viewport: { id: 'main', cameraState: {...} }
    ├─ Inset 1: { id: 'uuid-1', cameraState: {...} }
    └─ Inset 2: { id: 'uuid-2', cameraState: {...} }
         ↓
useCesiumCamera(viewer, viewportId)
    ├─ Reads cameraState for this viewport
    ├─ Applies heading/pitch/FOV to Cesium camera
    └─ Handles follow modes (tower/orbit)
         ↓
viewer.camera.setView()
    ↓ [sync every frame]
useBabylonCameraSync()
    ├─ Reads Cesium camera position/rotation
    ├─ Converts to ENU coordinates
    └─ Updates Babylon camera matrix

Camera State Structure:
{
  viewMode: '3d' | 'topdown',
  heading: 0-360,
  pitch: -90 to 90,
  fov: 10-120,
  positionOffset: {x, y, z},
  topdownAltitude: meters,
  followingCallsign: string | null,
  followMode: 'tower' | 'orbit',
  orbitDistance: 50-5000 meters,
  orbitHeading: 0-360,
  orbitPitch: -89 to 89,
  preFollowState: {...} | null  // Saved state before following
}
```

Go-to actions (`resetToDefault`, `resetToAppDefault`, `loadBookmark`, `goToCab`) write a preset to the active viewport in place of a delta. `goToCab` ("Back to Cab" in the Defaults menu, and the replay bar's "Cab" button) also sets 3D and ends a follow and a look-at.

### Orbit Follow Lag

In a 3D orbit follow the camera's angle and height trail the aircraft by the "Orbit camera lag" setting (`camera.orbitCameraLag`; 0 is none). Tower and top-down follow have no such lag.

`utils/orbitLag.ts` solves a first-order lag exactly over the time between two draws, with the target moving evenly between them, so the place reached does not depend on how that time is cut into frames. The lag starts again on the target when the followed aircraft changes.

That time is `interpolationFrameMs` (`hooks/interpolation/interpolationClock.ts`), which `runInterpolationFrame` moves forward with each frame of aircraft states it works out, not the time of the camera's own draw.

It steps by `performance.now` live and paused, and by the replay time passed over the playback speed while a replay plays. The first frame after playback starts or the speed changes, and a step that does not go forward or is too long to be playback (a seek), go by `performance.now`.

### Tower Point and Saved Offsets

A tower position (`view3d` in a tower position file, or a scenery mod's `cameraPosition`) is the point the tower's eye stands at. The bundled files take it from `scripts/shipping/data-generation/measured_tower_eyes.csv` where the airport has a row there, and from the FAA Digital Obstacle File elsewhere. A measured file also holds `view3d.viewOrigin`, the point that saved position offsets count from.

`resolveCameraPoint` (`utils/towerHeight.ts`) places the main view's camera: an untouched view (no offset on any axis) stands at the tower position, and a moved or saved one counts its offsets from the view origin (`offsetBase`, `utils/cameraGeometry.ts`), so correcting a tower position leaves it where it was. Without a view origin both count from the tower position. The first move of an untouched view starts from where it stands (`moveOffset`), so nothing jumps.

A topdown view ignores the height offset, and one centred on a 2D position or on a followed aircraft does not count from the tower (`towerOfOffsets`, `stores/viewportStore.ts`). Insets stand over the airport's centre at the view origin's height where there is one (`insetTowerHeight`).

A camera's `height`, and the store's `towerHeight`, are over the field elevation. A scenery camera may also give `heightAboveGround`, over the ground drawn at the scenery's `groundPlace` (its tower model, else its cab; a used cab-only mod with a camera brings its own). `useTowerGround` (main view only) samples the terrain there, and again on each `terrainProviderChanged`, whether or not 3D buildings are drawn.

`setTowerGround` keeps the sample in `towerGround` and `defaultEye` resolves through it (`heightOverField`), so readers, a reset and the insets get one field-relative height. A new ground moves the eye up or down and leaves saved offsets, heading and pitch. A live scenery update leaves them too, unless the airport's camera moved: its lat, lon or `height` differs, or `heightAboveGround` changes from one number to another.

Until a real terrain sample, and without a `groundPlace`, the camera stands at `height`. A later sample that fails keeps the ground it has.

`goToCab` goes where the reset to the app default (`resetToAppDefault`, Shift+Home) goes in 3D: it writes the airport's default eye and the app's 3D camera at it, with no offsets. It is offered only where that eye is the one inside the cab (`ModService.hasDefaultCameraInCab`): the drawn scenery has a cab with a camera, and `getDefaultCamera` gives that very camera.

`useCabInUse` answers `hidden`, `disabled` (during the flight that ends a follow, which writes its own heading over the camera when it lands) or `ready`.

### Bookmark System

```
User types ".42." (CommandInput, or the touch controls)
    ↓
viewportStore.saveBookmark(slot=42, name?)
    ├─ Reads the active viewport's cameraState
    └─ Stores it in airportViewportConfigs[current airport].bookmarks[42]
         ↓
         ├──→ persist: localStorage 'viewport-store'
         └──→ scheduleGlobalSync (debounced; flushPendingGlobalSync on close)
                  ↓
              globalSettingsStore.setViewports() → globalSettingsApi.write()
                  ├─ Desktop: write_global_settings → global-settings.json
                  └─ Remote: POST /api/global-settings

User types ".42" (no trailing dot)
    ↓
viewportStore.loadBookmark(slot=42)
    ├─ Reads airportViewportConfigs[current airport].bookmarks[42]
    └─ Applies it to the active viewport's cameraState
         ↓
useCesiumCamera detects the change and moves the camera
```

A saved default view (`saveCurrentAsDefault`) takes the same path. A page reads the views in `global-settings.json` when it loads (`loadFromGlobalSettings`), so another device sees a new bookmark on its next load.

The sync works by comparing configs, so an action that changes a saved view builds new config objects rather than editing the stored ones. An inset never syncs, and `globalSettingsApi.write` blocks a write from one.

## Multi-Viewport Architecture

### Viewport Lifecycle

```
viewportStore
├─ viewports: Viewport[]
│   ├─ { id: 'main', isInset: false, cameraState: {...}, layout: {...} }
│   ├─ { id: 'uuid-1', isInset: true, position: {...}, size: {...}, cameraState: {...} }
│   └─ { id: 'uuid-2', isInset: true, position: {...}, size: {...}, cameraState: {...} }
├─ activeViewportId: 'main' | 'uuid-X'
└─ airportViewportConfigs: per airport { viewports, activeViewportId, default3d, default2d, bookmarks, datablockPosition }

ViewportManager (renders all viewports)
├─ Main Viewport (always visible)
│   ├─ Full screen, z-index: 0
│   └─ <CesiumViewer viewportId="main" isInset={false} />
│
└─ Inset Viewports (overlay, draggable/resizable)
    ├─ Inset 1: z-index: 1001
    │   └─ <InsetCesiumViewer viewportId="uuid-1" />
    │        └─ <CesiumViewer viewportId="uuid-1" isInset={true} />
    │
    └─ Inset 2: z-index: 1002
        └─ <InsetCesiumViewer viewportId="uuid-2" />
             └─ <CesiumViewer viewportId="uuid-2" isInset={true} />

Performance Optimizations for Insets:
- Frames: Cesium's default render loop is off; `startInsetRenderLoop` (utils/insetRenderLoop.ts) draws up to the inset frame rate setting, whether or not the camera moves
- Turns: with three or more insets and a main view that cannot keep up, at most two draw per main frame (utils/insetTurns.ts; [inset-architecture.md](../inset-architecture.md), "Taking Turns")
- MSAA: the inset MSAA setting (2x, 4x or match main)
- Shadows, 3D buildings, outlines and tile preloading: each off unless its inset setting is on
- Terrain screen-space error: the inset terrain setting (16, 12 or match main)
- Tile cache: the inset cache setting (50, 200 or match main), trimmed at exactly that size (the main view trims at ten times its size)
```

### Viewport Activation

```
User clicks on inset viewport
    ↓
ViewportContainer onClick handler
    ↓
viewportStore.setActiveViewport(viewportId)
    ↓
activeViewportId updated
    ↓
    ├──→ useCameraInput reads activeViewportId
    │      └─ Only processes input for active viewport
    │
    ├──→ ViewportContainer applies cyan border to active
    │
    └──→ ControlsBar shows active viewport's camera state
```

```
Viewport Optimizations for Insets
    ├─ MSAA from the inset setting (2x, 4x or match main)
    ├─ Shadows, 3D buildings, outlines and tile preloading from their inset switches
    ├─ Terrain screen-space error from the inset setting (16, 12 or match main)
    └─ Tile cache from the inset setting (50, 200 or match main), with no ten-times trim allowance
```

## Babylon.js Hook Decomposition

### Orchestrator Pattern

useBabylonOverlay was refactored from a monolithic hook into a thin orchestrator that composes specialized hooks:

```
useBabylonOverlay (Orchestrator)
    ├─ 1. useBabylonScene({ canvas })
    │      ├─ Creates Babylon.Engine with transparent background and adaptToDeviceRatio
    │      │  (the engine sizes the canvas to CSS size × devicePixelRatio)
    │      ├─ Creates Babylon.Scene with MSAA 4x anti-aliasing
    │      ├─ Creates FreeCamera (synchronized with Cesium)
    │      ├─ Adds hemispheric and directional lighting
    │      └─ Handles canvas resizing and resource disposal
    │
    ├─ 2. useBabylonRootNode({ scene, cesiumViewer })
    │      ├─ Creates root TransformNode at ENU origin (tower location)
    │      ├─ Setups ENU transformation matrices (enuToFixed, fixedToEnu)
    │      ├─ Samples Cesium terrain for geoid offset calculation
    │      ├─ Provides getters for matrices and terrain offset
    │      └─ Disposes root node on unmount or airport change
    │
    └─ 3. useBabylonCameraSync({ cesiumViewer, camera, getFixedToEnu })
           ├─ Reads Cesium camera position/rotation/FOV
           ├─ Converts ECEF → ENU using fixedToEnu matrix
           ├─ Extracts Euler angles from direction/up vectors
           ├─ Updates Babylon camera position/rotation/FOV
           └─ Handles both 3D perspective and top-down modes
```

### Hook Call Order (Critical!)

```typescript
// Correct order - each hook depends on previous ones
const { engine, scene, camera, sceneReady } = useBabylonScene({ canvas })
const { setupRootNode } = useBabylonRootNode({ scene, cesiumViewer })
const { syncCamera } = useBabylonCameraSync({ cesiumViewer, camera, getFixedToEnu })

// WRONG - camera sync before scene initialization
const { syncCamera } = useBabylonCameraSync({ cesiumViewer, camera, getFixedToEnu })  // ❌ camera is null!
const { camera } = useBabylonScene({ canvas })
```

### Benefits of Decomposition

**For LLM Agents:**
- A much smaller orchestrator file
- Clear hook boundaries with single responsibilities
- Easier to locate specific functionality (search for "root node" → useBabylonRootNode)
- Better code search results (specialized files vs monolith)

**For Developers:**
- Modular architecture (test hooks independently)
- Reusable hooks (use useBabylonScene alone for non-overlay cases)
- Clear separation of concerns (scene vs transforms vs camera)
- Easier to add features (modify one hook, not monolith)
- Simpler debugging (smaller scope per hook)

**Memory Management:**
Each hook manages its own resource disposal:
- useBabylonScene → engine, scene, camera
- useBabylonRootNode → root transform node
- useBabylonCameraSync → no resources (stateless calculations)

## Contracts

### Stores

The [index](../architecture.md) lists every store with its area.

```
airportStore
├─ currentAirport: Airport | null
├─ towerHeight: number (meters above the field elevation)
├─ towerGround: TowerGround | null (sampled ground at the scenery's groundPlace)
├─ customTowerPosition: View3dPosition | null (see "Tower Point and Saved Offsets")
└─ Used by:
     ├─ CesiumViewer (terrain offset calculation; time zone and longitude for useBuildingLitHour)
     ├─ useCesiumCamera (tower position)
     ├─ useCesiumPrecipitation (tower viewpoint, for the dry cylinder)
     ├─ useCesiumWeatherStages (the same cylinder, for the wet ground)
     ├─ useLabelOcclusion (another airport shows every label)
      └─ useBabylonOverlay (root node setup)
```

```
viewportStore (PRIMARY CAMERA STORE)
├─ viewports: Viewport[]
├─ activeViewportId: string
├─ airportViewportConfigs: bookmarks, default views, insets, label position
├─ Saved in: localStorage, and synced to globalSettingsStore (shared across devices)
└─ Used by:
     ├─ useCesiumCamera (read/write camera state)
     ├─ useCameraInput (write camera deltas, touch controls in remote mode)
     ├─ ViewportManager (render viewports)
     └─ ControlsBar (display camera state, bookmark buttons)
```

### Hook steps

Where each step stands in the order is in the [index](../architecture.md), "Hook Call Order".

#### Step 1: useCesiumViewer

useCesiumViewer(containerRef, viewportId, settings)

- Creates Cesium.Viewer instance
- Configures scene (lighting, fog, terrain)
- Initializes model pool (100 Cesium.Model primitives)
- Applies graphics settings live (useViewportGraphics; an HDR change rebuilds every draw command) and attaches or removes the outline stage (utils/silhouetteStage.ts)
- Returns: { viewer, modelPoolRefs, silhouetteRefs }

#### Step 6: useBabylonOverlay

useBabylonOverlay({ cesiumViewer: viewer, canvas })

- Creates Babylon.js scene on top of Cesium
- Syncs Babylon camera with Cesium camera (ENU transform)
- Renders the scene, which draws nothing

IMPORTANT: Babylon overlay MUST be initialized AFTER Cesium viewer
is fully set up, as it depends on viewer camera for synchronization.

#### Step 9: useCesiumCamera

useCesiumCamera(viewer, viewportId, interpolatedAircraft)

- Syncs Cesium camera with viewport camera state
- Implements tower-based camera positioning
- Handles aircraft following (tower/orbit modes)
- Manages smooth camera transitions
- Clamps above the ground using fine loaded tiles only (fineGroundHeight): while tiles reload, the last fine height within CAMERA_GROUND_HOLD_METERS holds; without one the camera is not clamped and is placed again once fine ground is there (utils/cameraGround.ts)
- Turns off Cesium's own lift of a camera below the terrain
- Makes up once, after the flight, for a placement that a running flight drops

#### After the hooks above: useFrameListeners

useFrameListeners(viewer, { babylonOverlay, ... })

- Attaches the Cesium scene's per-frame listeners once per viewer; every option is read through a ref refreshed on each render, so a re-render never re-attaches them
- Phase marks for performanceMonitor, GPU timers (main viewport only) and the once-per-viewer `[GPU] Cesium renderer=...` log
- In postRender: Babylon syncCamera + render, the weather store's updateCameraPosition and the auto-airport-switch position

#### After useFrameListeners: useInsetTurns

useInsetTurns(viewer, { isInset, maxFps })

- Main window only: the arbiter of inset turns; it comes after the hooks that draw in postRender, so their work counts as the main view's

## File map

- `components/CesiumViewer/CesiumViewer.tsx`: orchestrates hooks
- `components/Viewport/`: ViewportManager, ViewportContainer, InsetCesiumViewer
- `hooks/`: Core Cesium hooks (useCesiumViewer, useTerrainQuality, etc.)
- `hooks/`: Camera hooks (useCesiumCamera, useCameraInput, etc.)
- `hooks/`: Frame hook (useFrameListeners: per-frame Babylon sync and render, GPU timers, camera-position tracking)
- `hooks/`: Babylon hooks (useBabylonOverlay, useBabylonCameraSync, etc.)
- `stores/airportStore.ts`
- `stores/viewportStore.ts`: PRIMARY CAMERA STORE
- `utils/enuTransforms.ts`: coordinate conversions
- `utils/orbitLag.ts`: the orbit follow camera's lag
- `hooks/interpolation/interpolationClock.ts`: the clock that goes forward with the drawn aircraft states
- `utils/towerHeight.ts`: tower position calculation
- `utils/frameStats.ts`: median/p95 over a rolling sample window
- `utils/performanceMonitor.ts`: phase timers, GPU timers, longtask attribution, 300-frame window in dev builds
- `types/airport.ts`: Airport data structures, tower height
- `types/babylon.ts`: scene options, ENU transforms, weather visibility
- `types/camera.ts`: ViewMode, FollowMode, CameraState, etc.
- `types/performance.ts`: PerformanceMetrics, FrameWindowSummary
- `types/viewport.ts`: Viewport, ViewportLayout, etc.
- `constants/babylon.ts`: scene/camera settings, visibility thresholds, lighting
- `constants/camera.ts`: FOV/pitch limits, speeds

## Footguns

- **A new per-viewport camera field** goes into `CameraStateUpdate` (`types/shared-worker.ts`) and both ways between the main window and an inset, or insets silently drop it.

  To the inset (`camera-update`): `buildCameraPayload` in `components/Viewport/InsetCesiumViewer.tsx` and `applyInsetCameraMessage` in `utils/insetCamera.ts`. From the inset (`camera-change`): the field lists in `utils/insetCameraReporter.ts`.

## Tests

- `tests/viewportStore.defaultCamera.test.ts`, `tests/useCesiumCamera.test.ts`, `tests/useTowerGround.test.ts` and `tests/orbitDefaults.test.ts`: where the camera stands.
- `stores/viewportStore.insetPersistence.test.ts` and `hooks/useInsetStoreSync.test.ts`: insets.
