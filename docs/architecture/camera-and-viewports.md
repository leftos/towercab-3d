# Camera and viewports

Where the camera stands and how it moves: input, follow modes, the tower point and saved offsets, bookmarks, the main view and its insets, and how often each view draws. How an inset is fed and talks to the main window is in [inset-architecture.md](../inset-architecture.md). Back to the [index](../architecture.md).

## Tasks

Files are in the order to read them, under `src/renderer/` except `tests/`, `scripts/`, `src-tauri/`, `docs/` and `USER_GUIDE.md`, which are at the repo root.

| Task | Files, in order | Deep doc |
|---|---|---|
| Where the default 3D camera stands (height, ground, per scenery or tower position) | `services/ModService.ts` (`getDefaultCamera`) → `stores/airportStore.ts` (`defaultEye`, `setTowerGround`) → `hooks/useTowerGround.ts` → `utils/towerHeight.ts` (`heightOverField`, `getTowerPosition`) → `utils/groundedModel.ts` (`terrainReady`) → `hooks/useCesiumCamera.ts` → `stores/viewportStore.ts` (`lookAtPosition`, offsets) → `tests/useTowerGround.test.ts` → `tests/viewportStore.defaultCamera.test.ts` | "Tower Point and Saved Offsets" below |
| Camera behaviour, the flights to an airport and to the globe included | `hooks/useCesiumCamera.ts` → `hooks/cameraFlights.ts` → `stores/viewport/mainFlight.ts` → `hooks/topdownCentre.ts` → `utils/orbitLag.ts` → `hooks/interpolation/interpolationClock.ts` → `utils/cameraGround.ts` → `utils/terrainCache.ts` (`fineGroundHeight`) → `hooks/useCameraInput.ts` → `stores/viewportStore.ts` → `utils/orbitLag.test.ts`, `hooks/useCesiumCamera.orbitLag.test.ts`, `hooks/interpolation/interpolationClock.test.ts` | "Camera State Flow" below |
| Add or change a camera mode (tower follow, orbit, or a new one such as on-plane or director) | `types/camera.ts` (`FollowMode`, `ViewportCameraState`) → `stores/viewportStore.ts` (`followAircraft`, `followAircraftInOrbit`, `setFollowMode`, `toggleFollowMode`) → `stores/viewport/followStart.ts` → `hooks/useCesiumCamera.ts` (the per-frame follow branches) → `utils/cameraGeometry.ts` → `utils/viewingContext.ts` → `hooks/useCameraInput.ts` (keys, what breaks a follow) → `utils/inputVelocity.ts` → `hooks/useTouchInput.ts` → `components/UI/AircraftPanel.tsx`, `GlobalSearchPanel.tsx`, `ControlsBar.tsx`, `TouchControls.tsx`, `MagnificationIndicator.tsx` → `types/shared-worker.ts` (`CameraStateUpdate`) → `components/Viewport/InsetCesiumViewer.tsx` → `utils/insetCamera.ts` → `utils/insetCameraReporter.ts` → `stores/viewport/globalSettingsSync.ts` and `services/airportChecks.ts` (the modes a saved or imported view may hold) → `hooks/useAgentHarness.ts` → `types/harness.ts` → `hooks/useCesiumCamera.test.ts`, `utils/insetCamera.test.ts`, `utils/insetCameraReporter.test.ts` | "Camera State Flow" and "Footguns" below |
| Move the camera to a preset (defaults, bookmarks, a go-to button) | `stores/viewportStore.ts` (`resetToDefault`, `resetToAppDefault`, `loadBookmark`, `goToCab`, `stopFollowing`, `setViewMode`) → `stores/viewResets.ts` → `hooks/cameraFlights.ts` (`useFlightEndedByNewCamera`) → `stores/airportStore.ts` (`defaultEye`) → `services/ModService.ts` (`getDefaultCamera`, `hasDefaultCameraInCab`, `getScenery`) → `hooks/useCabInUse.ts` → `hooks/useCesiumCamera.ts` → `hooks/useCameraInput.ts` → `components/UI/ControlsBar.tsx` with `ControlsBar.css`, `MoreMenu.tsx`, `ReplayControls.tsx` → `components/Viewport/InsetCesiumViewer.tsx` → `utils/insetCamera.ts` → `tests/viewportStore.defaultCamera.test.ts`, `components/UI/ControlsBar.cab.test.ts` | "Camera State Flow", "Tower Point and Saved Offsets", "Bookmark System" below |
| Lay a temporary zoom or aim over a view without changing it (the binoculars), or find who reads the field of view | `stores/binocularStore.ts` → `stores/binocularPress.ts` → `hooks/useBinocularKeys.ts` → `hooks/useBinocularCamera.ts` → `hooks/binocularCamera.ts` → `utils/binocularAim.ts`, `utils/binoculars.ts` → `hooks/binocularEnds.ts` → `hooks/binocularInput.ts`, `hooks/binocularHeldKeys.ts` → `hooks/useCameraInput.ts`, `hooks/useCameraWheel.ts`, `hooks/useTouchInput.ts` → `hooks/useInsetBinoculars.ts` → `components/UI/BinocularOverlay.tsx`, `BinocularButton.tsx` → `hooks/useCesiumCamera.ts` (flights and follow writes) → `hooks/useRenderCulling.ts` (reads the field of view) → `components/UI/MagnificationIndicator.tsx` | "Binoculars" below |
| Move a bundled tower position | `scripts/shipping/data-generation/measured_tower_eyes.csv` → `scripts/shipping/data-generation/scrape-tower-positions.py --measured-only` → `services/ModService.ts` → `utils/towerHeight.ts` → `utils/cameraGeometry.ts` | "Tower Point and Saved Offsets" below |
| Save a tower position file (Shift+click) | `components/UI/ControlsBar.tsx` → `services/towerPositionSave.ts` → `utils/cameraGeometry.ts` → `utils/tauriApi.ts` → `src-tauri/src/mods/tower_positions.rs` → `src-tauri/src/server/tower_positions.rs` → `scripts/dev/mods.ts` → `services/towerPositionFiles.ts` → `services/ModService.ts` → `components/UI/ReplaceTowerPositionDialog.tsx` → `services/towerPositionSave.test.ts` | "Tower Point and Saved Offsets" below |
| Send, clear or replay something between the main window and its insets (weather, settings, aircraft, models, a new message) | `stores/aircraftTimelineStore.ts` → `hooks/useAircraftModels.ts` → `types/shared-worker.ts` → `services/SettingsSharedWorkerService.ts` → `workers/shared-data.worker.ts` → `hooks/useSharedWorkerConsumer.ts` → `components/InsetApp.tsx` → `hooks/useInsetStoreSync.ts` → `hooks/useInsetStoreSync.test.ts`, `tests/insetModels.test.ts`, `tests/sourceDrops.test.ts` | [inset-architecture.md](../inset-architecture.md), "Communication Channels" |
| Report something set in an inset back to the main window | `components/InsetApp.tsx` → `utils/insetCameraReporter.ts` → `types/shared-worker.ts` → `components/Viewport/InsetCesiumViewer.tsx` → `utils/insetCamera.ts` → `stores/viewport/globalSettingsSync.ts` | [inset-architecture.md](../inset-architecture.md), "Persistence" |
| How fast each view draws (frame caps, inset loop, frame timing, inset turns) | `components/CesiumViewer/CesiumViewer.tsx` (`targetFrameRate`, inset loop effect) → `utils/insetRenderLoop.ts` → `utils/insetTurns.ts` → `hooks/useInsetTurns.ts` → `hooks/useFrameListeners.ts` → `utils/performanceMonitor.ts` → `utils/frameStats.ts` → `hooks/useAgentHarness.ts` (`perf`, `insetTurns`) | [inset-architecture.md](../inset-architecture.md), "Rendering" |
| What the performance monitor (F1) shows and copies (rows, figures, "Details", "Copy text") | `components/UI/PerformanceHUD.tsx` → `utils/performanceReport.ts` → `utils/performanceFacts.ts` → `utils/performanceMonitor.ts` → `utils/frameStats.ts` → `types/performance.ts` → `utils/copyText.ts` → `utils/performanceReport.test.ts`, `utils/performanceFacts.test.ts`, `utils/performanceMonitor.test.ts`, `components/UI/PerformanceHUD.test.ts` | "File map" below |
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

Camera State Structure:
{
  viewMode: '3d' | 'topdown',
  heading: 0-360,
  pitch: -90 to 90,
  fov: 3-120,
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

Go-to actions (`resetView`, `resetToDefault`, `resetToAppDefault`, `loadBookmark`, `goToCab`) write a preset to the active viewport in place of a delta, and drop a look-at. `goToCab` ("Back to cab" in the Defaults menu, and the replay bar's "Cab" button) also sets 3D and ends a follow.

### Flights

A view flies to another airport (`isFlownTo`, `hooks/cameraFlights.ts`), the main view also from the globe, and flies back out to the globe when the airport is left. It is placed at once at an inset's first airport, and where the selection asked for that (`selectAirport(icao, { atOnce: true })`, kept as `placeAtOnce`): the airport in the page's address, and a browser's first one from its host.

- **Another airport, or none, during a flight** cancels it (`isFlightKept`), and the next one starts where the camera is.
- **From high up** (`GLOBE_ARRIVAL_LOOK_DOWN_HEIGHT`) a 3D flight to an airport looks down first and lifts its view on the way (`lookDownHeight`).
- **Field of view.** A flight from the globe, or one that cuts such a flight short, changes it on the way; others set it at the landing.
- **3D or top-down chosen on the way** is shown at the landing, with that mode's own heading and pitch (`holdTarget`).
- **A follow started on the way** goes back to the view from before the flight, not to the angles of that moment (`stores/viewport/followStart.ts`).
- **Auto-switch to the nearest airport** picks none during a main-view flight (`useAutoAirportSwitch`).
- **A hand turn** (mouse, touch, keys) does nothing while the main view flies, to an airport or back after a follow (`isMainFlying`, `stores/viewport/mainFlight.ts`).
- **A look-at** asked for on the way turns the view after the landing. Whatever gives the view another camera, mode or subject before then drops it (`NO_LOOK`): a go-to action, a follow that starts, ends or changes its mode, a switch between 3D and top-down, another active view, leaving for the globe. So does the first turn or pan by hand after the landing (`clearLookByHand`).
- **A go-to action during a flight** ends it and the view is placed at once (`tellViewSet`, `useFlightEndedByNewCamera`). The flight out to the globe goes on.
- **A replaced viewer**, or a view that goes away, drops its flight (`useFlightDroppedWithViewer`). The main view is placed with its heading and pitch from before the flight.

### Orbit Follow Lag

In a 3D orbit follow the camera's angle and height trail the aircraft by the "Orbit camera lag" setting (`camera.orbitCameraLag`; 0 is none). Tower and top-down follow have no such lag.

`utils/orbitLag.ts` solves a first-order lag exactly over the time between two draws, with the target moving evenly between them, so the place reached does not depend on how that time is cut into frames. The lag starts again on the target when the followed aircraft changes.

That time is `interpolationFrameMs` (`hooks/interpolation/interpolationClock.ts`), which `runInterpolationFrame` moves forward with each frame of aircraft states it works out, not the time of the camera's own draw.

It steps by `performance.now` live and paused, and by the replay time passed over the playback speed while a replay plays. The first frame after playback starts or the speed changes, and a step that does not go forward or is too long to be playback (a seek), go by `performance.now`.

### Tower Point and Saved Offsets

A tower position (`view3d` in a tower position file, or a scenery mod's `cameraPosition`) is the point the tower's eye stands at. The bundled files take it from `scripts/shipping/data-generation/measured_tower_eyes.csv` where the airport has a row there, and from the FAA Digital Obstacle File elsewhere. A measured file also holds `view3d.viewOrigin`, the point that saved position offsets count from.

A file saved with Shift+click holds the origin that the stored offsets counted from before the save, so they keep their places. A save from an active inset moves no view and counts from the next start. The file offered to the project on GitHub holds the bundled view origin or none, never one from the user's own file.

`resolveCameraPoint` (`utils/towerHeight.ts`) places the main view's camera: an untouched view (no offset on any axis) stands at the tower position, and a moved or saved one counts its offsets from the view origin (`offsetBase`, `utils/cameraGeometry.ts`), so correcting a tower position leaves it where it was. Without a view origin both count from the tower position. The first move of an untouched view starts from where it stands (`moveOffset`), so nothing jumps.

A topdown view ignores the height offset. One centred on a 2D position counts its offsets from `view2d.viewOrigin`, else from that centre (`topdownPoint`, `utils/cameraGeometry.ts`), and one following an aircraft counts from the aircraft (`towerOfOffsets`, `stores/viewportStore.ts`). Insets stand over the airport's centre at the view origin's height where there is one (`insetTowerHeight`).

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
                  └─ Remote: PATCH /api/global-settings

User types ".42" (no trailing dot)
    ↓
viewportStore.loadBookmark(slot=42)
    ├─ Reads airportViewportConfigs[current airport].bookmarks[42]
    └─ Applies it to the active viewport's cameraState
         ↓
useCesiumCamera detects the change and moves the camera
```

A saved default view (`saveCurrentAsDefault`) takes the same path. A page reads the default views, bookmarks and label positions in `global-settings.json` when it loads (`loadFromGlobalSettings`), and again when another page saves any of them, so another device sees a new bookmark without a reload and no camera moves ([settings.md](settings.md), "Settings Persistence Flow").

A save carries only what the page changed, each bookmark slot by itself ([settings.md](settings.md), "Settings Persistence Flow"). An airport whose last bookmark was deleted keeps an empty `bookmarks` map, which a load takes as none left; without the key, a device keeps its own.

The sync works by comparing configs, so an action that changes a saved view builds new config objects rather than editing the stored ones. An inset never syncs, and `globalSettingsApi.write` blocks a write from one.

A remote browser also keeps a camera for each address with a bookmark, and that one wins over the bookmark when the page loads ([remote-browser.md](../remote-browser.md), "Airport Links and the View After a Reload").

### Views Each Device Keeps

An airport's view (`viewports` and `activeViewportId` in `airportViewportConfigs`) stays in the device's `viewport-store`. `toGlobalAirportConfig` shares only default views, bookmarks and the label position, and the store syncs only when that shared form, the orbit settings or the last airport change, so a camera move posts nothing to the host.

An empty `viewports` list means the device has no view. `viewsToOpen` (`stores/viewport/deviceViews.ts`) then lays the airport's saved default view over a fresh main view, which holds the app's default.

Such a view is stored only once it differs from what opened (`openedView`, `isUntouched`), and the heading and pitch a flight writes do not count (`withFlightWritten`). A turn by hand does nothing during a flight ("Flights" above), so it does not change the stored view.

Every page of a device shares the one entry. `stores/viewport/viewStorage.ts` writes only what its page changed (each airport's view, each bookmark and each other shared value), judged by content, and a selection takes the view another page stored since (`latestOf`); bookmarks, default views and the label position stay the page's own, since the stored ones may be older than the host's.

`mainCamera` and `insets` in `global-settings.json` are never written. The desktop reads them once, for airports it has no view of (`takeSharedViews`, mark `viewport-store-device-views`). A browser lays each `tc3d-url-cam:{ICAO}` camera over that airport's view and removes the key (`takePlainUrlCameras`).

## Binoculars

A temporary zoom laid over one view (B, or the binocular button on a touch screen). It writes nothing to the kept view: `viewportStore` holds it unchanged, and the camera hooks go on writing it to Cesium. `binocularStore` is not saved and holds only the zoom (hold, aim, strength, how far it is open); the last strength is the device setting `camera.binocularStrength`, which has no row in the drawer.

- **Where it is written.** `useBinocularCamera` adds a `scene.preRender` listener after `useCesiumCamera`'s. Each frame `createBinocularCamera` (`hooks/binocularCamera.ts`) takes what the camera code wrote as the kept view (direction and up apart from the field of view), writes the zoomed aim and field of view in its place, and writes the kept ones back at the end. It never moves the camera.
- **Aim and strength.** A followed aircraft is tracked; else the direction under the pointer, read once at the press; else the middle of the view (no pointer over it, or the touch button). A strength is times the `FOV_DEFAULT` view, and a kept view narrower than that starts at its own (`startStrength`). The opening steps by drawn frames' `performance.now`.
- **Refused** on the bare globe with nothing followed, in the tower positioning wizard, during a main-view flight and while input is blocked (`zoomableCamera`, `stores/binocularPress.ts`). A press during a look-at turn finishes the turn first, then zooms.
- **Ends at once** (`watchBinocularEnds`, `hooks/binocularEnds.ts`; store subscribers run before React renders, so a flight starts from the kept camera): another airport, active view, view mode, follow mode or followed aircraft, a look-at turn set, a bookmark, the wizard, and a view reset or Back to cab.
- **Closes with the movement back** on a second tap, the release of a hold, Escape, the loss of the window's focus, a bar screen or anything that blocks input. Escape goes: modal or drawer, pending datablock, zoom, follow. A resize keeps the zoom.
- **A new action that puts a view somewhere** calls `tellViewReset` (`stores/viewResets.ts`) before it writes: it may change nothing the store subscribers can see, and must end the zoom all the same.
- **While zoomed** the wheel, a pinch, = and -, and the screen's + and - change the strength; a drag moves the aim unless an aircraft is tracked (`hooks/binocularInput.ts`).
- **Held keys.** A camera key or joystick held, or refused, during the zoom does nothing until it is let go, its repeats included, also after the zoom has closed (`hooks/binocularHeldKeys.ts`, `VirtualJoystick`). A drag or pinch the zoom took never moves the view (`createBinocularGesture`).
- **Insets.** Each window zooms its own view with its own store. The main window's touch button asks the active inset by message, and the inset reports whether it is zoomed (`hooks/useInsetBinoculars.ts`; [inset-architecture.md](../inset-architecture.md)). For what the inset cannot see, the main window closes its zoom. An inset keeps a changed strength only while it is open.
- **Over the picture** `BinocularOverlay` draws the frame (`utils/binocularFrame.ts`; a window taller than wide gets two tall fields) and the strength, above the datablocks and under the map credits. `useBinocularFrame` draws the frame ahead, in idle time once the canvas is there and after each resize, so the first opening does not pay for it. The magnification figure and the command line's idle hint hide meanwhile.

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

Leaving the airport for the main menu saves its views (an untouched one excepted), then closes the insets (`mainViewOnly`, `stores/viewport/mainViewOnly.ts`); they open again when the airport is picked.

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

## Contracts

### Stores

The [index](../architecture.md) lists every store with its area.

```
airportStore
├─ currentAirport: Airport | null
├─ towerHeight: number (meters above the field elevation)
├─ towerGround: TowerGround | null (sampled ground at the scenery's groundPlace)
├─ customTowerPosition: View3dPosition | null (see "Tower Point and Saved Offsets")
├─ placeAtOnce: boolean (the selection asked for no flight; see "Flights")
└─ Used by:
     ├─ CesiumViewer (terrain offset calculation; time zone and longitude for useBuildingLitHour)
     ├─ useCesiumCamera (tower position)
     ├─ useCesiumPrecipitation (tower viewpoint, for the dry cylinder)
     ├─ useCesiumWeatherStages (the same cylinder, for the wet ground)
     ├─ useLabelOcclusion (another airport shows every label)
     └─ useReferencePosition (the point VATSIM traffic is loaded around)
```

```
viewportStore (PRIMARY CAMERA STORE)
├─ viewports: Viewport[]
├─ activeViewportId: string
├─ airportViewportConfigs: per airport the views (main and insets), activeViewportId, default views, bookmarks, label position
├─ Saved in: localStorage; default views, bookmarks, label positions and orbit settings also sync to globalSettingsStore (shared)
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

#### Step 8: useCesiumCamera

useCesiumCamera(viewer, viewportId, interpolatedAircraft)

- Syncs Cesium camera with viewport camera state
- Implements tower-based camera positioning
- Handles aircraft following (tower/orbit modes)
- Manages smooth camera transitions
- Clamps above the ground using fine loaded tiles only (fineGroundHeight): while tiles reload, the last fine height within CAMERA_GROUND_HOLD_METERS holds; without one the camera is not clamped and is placed again once fine ground is there (utils/cameraGround.ts)
- Turns off Cesium's own lift of a camera below the terrain
- Flies between airports and the globe ("Flights" above)
- Places the camera again once fine ground is there, for a placement that a running flight drops in a 3D tower view with nothing followed

#### Step 8a: useBinocularCamera and useBinocularKeys

useBinocularCamera(viewer, viewportId, interpolatedAircraft, isInputEnabled), then useBinocularKeys(viewer, viewportId, isInputEnabled)

- Lays the zoom over what step 8 wrote ("Binoculars" above), so its preRender listener must be added after that one
- An inset that is not activated has neither, which ends its zoom

#### After the hooks above: useFrameListeners

useFrameListeners(viewer, { updateCameraPosition, setCameraGeoPosition, isInset, ... })

- Attaches the Cesium scene's per-frame listeners once per viewer; every option is read through a ref refreshed on each render, so a re-render never re-attaches them
- Phase marks for performanceMonitor (the main viewport also gives it its viewer, which the monitor reads facts from), GPU timers (main viewport only) and the once-per-viewer `[GPU] Cesium renderer=...` log
- In postRender: the weather store's updateCameraPosition and the auto-airport-switch position

#### After useFrameListeners: useInsetTurns

useInsetTurns(viewer, { isInset, maxFps })

- Main window only: the arbiter of inset turns; it comes after the hooks that draw in postRender, so their work counts as the main view's

## File map

- `components/CesiumViewer/CesiumViewer.tsx`: orchestrates hooks
- `components/Viewport/`: ViewportManager, ViewportContainer, InsetCesiumViewer
- `hooks/`: Core Cesium hooks (useCesiumViewer, useTerrainQuality, etc.)
- `hooks/`: Camera hooks (useCesiumCamera, useCameraInput, etc.)
- `hooks/cameraFlights.ts`: which picks start a flight, what ends one early (`useFlightEndedByNewCamera`, `useFlightDroppedWithViewer`), and what the stores hear of it
- `hooks/topdownCentre.ts`: where a top-down view is centred
- `hooks/`: Frame hook (useFrameListeners: performance phase marks, the GPU timer, camera-position tracking)
- `stores/airportStore.ts`
- `stores/viewportStore.ts`: PRIMARY CAMERA STORE
- `stores/viewport/deviceViews.ts`, `stores/viewport/viewStorage.ts`: the views a device keeps, and the storage entry its pages share
- `stores/binocularStore.ts`, `stores/binocularPress.ts`: the zoom's state, not saved, and what a press of the key or button does
- `stores/viewport/sharedAirports.ts`: what of the shared airport data a page changed, and what the host holds after it
- `stores/viewport/followStart.ts`: what a view's camera becomes when a follow starts
- `stores/viewport/mainFlight.ts`: the record of the main view's flight and `isMainFlying`
- `stores/viewResets.ts`: tells of a view about to be put back to a default (`tellViewReset`) or given a new camera (`tellViewSet`); imports no store
- `hooks/useBinocularCamera.ts`, `hooks/useBinocularKeys.ts`, `hooks/useInsetBinoculars.ts`, `hooks/useBinocularFrame.ts`: the binoculars' hooks
- `hooks/binocularCamera.ts`, `hooks/binocularEnds.ts`, `hooks/binocularInput.ts`, `hooks/binocularHeldKeys.ts`: the camera layer, its ends and its input
- `hooks/useCameraWheel.ts`: the mouse wheel over a view
- `hooks/pendingDatablock.ts`: Escape's cancel of a pending datablock position
- `components/UI/BinocularOverlay.tsx`, `BinocularButton.tsx`: the frame with the strength, and the touch button
- `utils/binocularAim.ts`, `utils/binoculars.ts`, `utils/binocularFrame.ts`: aim, strength and opening, and the frame picture
- `utils/orbitLag.ts`: the orbit follow camera's lag
- `hooks/interpolation/interpolationClock.ts`: the clock that goes forward with the drawn aircraft states
- `utils/towerHeight.ts`: tower position calculation
- `services/towerPositionSave.ts`: what a Shift+click save writes, asks and tells
- `services/towerPositionFiles.ts`: reads the tower positions the host serves
- `src-tauri/src/mods/tower_positions.rs`: the tower position files on the host, merged view by view
- `utils/frameStats.ts`: rolling sample windows, with their median or mean and p95
- `utils/performanceMonitor.ts`: phase timers, GPU timers, longtask attribution, 300-frame windows in every build
- `utils/performanceReport.ts`: the monitor's rows, its "Details" lines and the copied text
- `utils/performanceFacts.ts`: reads the setup, scene, settings and memory facts those tell
- `components/UI/PerformanceHUD.tsx`: the monitor on screen
- `types/airport.ts`: Airport data structures, tower height
- `types/camera.ts`: ViewMode, FollowMode, CameraState, etc.
- `types/performance.ts`: PerformanceMetrics, TimingSummary, FrameWindowSummary
- `types/viewport.ts`: Viewport, ViewportLayout, etc.
- `constants/camera.ts`: FOV/pitch limits, speeds

## Footguns

- **A new go-to action** calls `announceNewCamera` (`stores/viewportStore.ts`) before it writes and writes `NO_LOOK`, or a flight or a waiting look-at turns the view away from its camera.
- **A flight's heading and pitch** are written through `withFlightWritten`, or the flight counts as the user's move and the airport gets a stored view.
- **A new per-viewport camera field** goes into `CameraStateUpdate` (`types/shared-worker.ts`) and both ways between the main window and an inset, or insets silently drop it.

  To the inset (`camera-update`): `buildCameraPayload` in `components/Viewport/InsetCesiumViewer.tsx` and `applyInsetCameraMessage` in `utils/insetCamera.ts`. From the inset (`camera-change`): the field lists in `utils/insetCameraReporter.ts`.

## Tests

- `tests/viewportStore.defaultCamera.test.ts`, `tests/useCesiumCamera.test.ts`, `tests/useTowerGround.test.ts` and `tests/orbitDefaults.test.ts`: where the camera stands.
- `hooks/useBinocularCamera.test.ts`, `hooks/useBinocularKeys.test.ts`, `hooks/useCameraInput.binoculars.test.ts` and the other `*inocular*.test.ts` files: the binoculars.
- `stores/viewportStore.insetPersistence.test.ts` and `hooks/useInsetStoreSync.test.ts`: insets.
- `tests/viewportDeviceViews.test.ts` and `stores/viewport/deviceViews.test.ts`: what a device stores and what it shares.
