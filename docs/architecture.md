# TowerCab 3D Architecture

## Overview

TowerCab 3D is a React-based desktop application using Tauri 2, featuring dual 3D rendering engines (CesiumJS for globe/terrain/aircraft, Babylon.js as an overlay that draws nothing), a 2D canvas for aircraft labels, and real-time VATSIM data integration.

**Remote Browser Access:** The Tauri app runs an HTTP server (Rust axum, port 8765) serving the React app to browsers on the local network (other addresses only when `server.allowNonLocalClients` is on). Remote mode enables iPad/tablet access with touch controls while sharing global settings (minus host-only secrets) and mods from the host PC; see `remote-access-architecture.md`.

## Task Index

"I need to change X, which files?" Files are in the order to read them, under `src/renderer/` except `tests/motion/`, `scripts/` and `USER_GUIDE.md`, which are at the repo root.

| Task | Files, in order | Deep doc |
|---|---|---|
| Aircraft rendering (motion, models, datablocks) | `hooks/useAircraftInterpolation.ts` → `components/CesiumViewer/CesiumViewer.tsx` → `hooks/useCesiumViewer.ts` (the pool of `Cesium.Model` primitives: aircraft are pooled primitives, not entities) → `hooks/useAircraftModels.ts` (pool slots and model swaps) → `utils/aircraft/modelPool.ts` (slot choice, release, load bookkeeping, hidden-model updates) → `utils/modelOrientation.ts` (`aircraftModelHeading`) → `hooks/useCesiumLabels.ts` → `tests/modelPool.test.ts` → `tests/motion/` | "Aircraft Data Flow", "Hook Call Order" below |
| Which aircraft a window processes and draws (range and distance filters) | `hooks/useAircraftInterpolation.ts` → `stores/aircraftTimelineStore.ts` (`getInterpolatedStates`) → `stores/vatsimStore.ts` (`setReferencePosition`, `refilterPilots`) → `components/CesiumViewer/CesiumViewer.tsx` (`setRefPosIfChanged`) → `stores/viewportStore.ts` (`followAircraft`) → `hooks/useRenderCulling.ts` → `hooks/useAircraftFiltering.ts` → `hooks/useCesiumLabels.ts` → `tests/motion/interpolationRange.test.ts` | "Aircraft Data Flow" below |
| Change ground contact, drawn height or attitude of an aircraft | `hooks/useAircraftInterpolation.ts` → `hooks/interpolation/` (`timelineState.ts`, `groundContact.ts`, `correctHeight.ts`, `restOffset.ts`, `groundBlend.ts`, `clampTransition.ts`, `flareAttitude.ts`) → `utils/aircraft/` (`restingHeight.ts`, `raisedRest.ts`, `hoverContact.ts`) → `tests/motion/` | "Aircraft Data Flow" below |
| Find your way in the aircraft timeline code | `stores/aircraftTimelineStore.ts` (the store's state, actions and broadcast callbacks), then in `stores/timeline/`: `storeState.ts` (the state and action types), `sampleAdmission.ts` (admitting a sample, reported types, surviving a prune), `drawnSamples.ts` (which samples a frame draws from), `vnasStillness.ts` (still and stopped vNAS aircraft, cadence), `displayDelay.ts` (the display delay), `motionMath.ts` (interpolation, extrapolation, headings), `drawState.ts` (what earlier frames left), `recordedTimelines.ts` (what a replay or saved file keeps), `sourceDropRemoval.ts` (source drops, removals), `interpolateTimeline.ts` (one aircraft's drawn state for a frame), `frameClock.ts` (display time, bracket fractions, draw range), `motionPastSamples.ts` (motion past the newest sample), `reportDrawing.ts` (drawing toward a report, headings), `bracketGaps.ts` (gaps closed within a bracket), `heldPointDrawing.ts` (stopped and held points), `drawnHeight.ts` (height above ground), `settleRuns.ts` (height runs for contact and resting height) | "Aircraft Data Flow" below |
| A vNAS aircraft's bracket and the parked-silence hold | `stores/timeline/drawnSamples.ts` (`filterObservationsForSource`) → `stores/timeline/interpolateTimeline.ts` (`interpolateTimeline`) → `stores/timeline/frameClock.ts` (`bracketFraction`) → `stores/timeline/drawnHeight.ts` (`heightAboveGroundAt`) → `stores/timeline/vnasStillness.ts` (`holdsUntilLastCadence`), `stores/observationSearch.ts` (`findBracketingObservations`) → `utils/aircraft/reportEase.ts` → `hooks/interpolation/contactFrame.ts` (`isSeek`) → `hooks/interpolation/contactHold.ts` (`contactHoldAt`) → `tests/motion/contactHold.test.ts` → `tests/motion/parkedVnas.test.ts` → `tests/motion/reportEase.test.ts` | "Aircraft Data Flow" below |
| Where a drawn aircraft starts when it heads for its next report (no standing frame, no jump) | `stores/timeline/interpolateTimeline.ts` (`interpolateTimeline`) → `stores/timeline/reportDrawing.ts` (`restartReason`, `arrivesAtBefore`) → `stores/timeline/frameClock.ts` (`rampStartDisplayTime`) → `stores/timeline/drawState.ts` (`lastDrawnDisplayTime`, `LAST_DRAWN_TIME_MAX_GAP_MS`) → `tests/motion/steadyMotion.test.ts` → `tests/motion/parkedVnas.test.ts` | "From one bracket to the next" below |
| A sample from arrival to the timeline (clocks, drops, ordering), and drawing past the last sample | `src-tauri/src/vnas.rs` (`From<&TowerCabAircraftDto>`) → `stores/vnasStore.ts` (`handleAircraftUpdate`, `nextGroundspeed`) → `stores/aircraftTimelineStore.ts` (`addObservation`, `addObservationBatch`) → `stores/timeline/sampleAdmission.ts` (`admitObservation`, `survivesPrune`) → `stores/timeline/drawnSamples.ts` (`filterObservationsForSource`) → `stores/timeline/motionPastSamples.ts` (`motionPastSample`) → `stores/timeline/interpolateTimeline.ts` (`interpolateTimeline`) → `stores/timeline/motionMath.ts` (`extrapolatePosition`) → `utils/aircraft/samplesEnd.ts` → `utils/aircraft/reportEase.ts` → `hooks/useAircraftInterpolation.ts` (the draw gate) → `tests/motion/samplesEnd.test.ts` → `tests/motion/reportEase.test.ts` → `tests/motion/vnasSilence.test.ts` → `tests/motion/clockStep.test.ts` → `tests/vnasSessionEnd.test.ts`, `tests/vnasStore.groundspeed.test.ts` at the repo root | "Aircraft Data Flow" below |
| Resting height: learning, type confirmation, very tall and rotorcraft types | `utils/aircraft/restingHeight.ts` → `constants/aircraft-timeline.ts` → `hooks/interpolation/typeRest.ts` (`typeRestConfirmed`, `contactRestFor`) → `hooks/interpolation/restOffset.ts` (`restOffsetTarget`) → `stores/timeline/settleRuns.ts` (`lastTwoHeightsEndingAt`) → `tests/motion/restingHeight.test.ts` → `tests/motion/laneB.test.ts` | "Aircraft Data Flow" below |
| Change what buffer replay or return to live does to a drawn aircraft, or a source drop during replay | `stores/replayStore.ts` (`goLive`, `seekTo`, `stepForward`) → `stores/heldUpdates.ts` → `stores/aircraftTimelineStore.ts` (`keptForLater`, `dropSourceObservations`, `applySourceDrops`, `releaseHeldUpdates`, `clearInterpolationState`) → `stores/timeline/bracketGaps.ts` (`bracketPriorFrame`) → `stores/timeline/sourceDropRemoval.ts` (`applyDrops`) → `stores/timeline/displayDelay.ts` (`delayAfterFrame`, `resumesLive`) → `stores/timeline/drawState.ts` (`followsLiveFrame`) → `hooks/interpolation/playbackMode.ts` (`handlePlaybackModeChange`) → `services/SettingsSharedWorkerService.ts` (`broadcastSourceDrops`) → `workers/shared-data.worker.ts` → `hooks/useSharedWorkerConsumer.ts` → `tests/vnasSessionEnd.test.ts`, `tests/sourceDrops.test.ts` at the repo root → `tests/motion/reportEase.test.ts` | "Aircraft Data Flow" below |
| Change what an instant replay or a saved replay shows (which aircraft are there, when and where each is drawn, what a file holds) | `stores/displayLagLog.ts` → `stores/displayOffsets.ts` → `stores/recordedObservations.ts` → `stores/droppedSamples.ts` → `stores/observationSearch.ts` → `stores/timeline/recordedTimelines.ts` (`keepDroppedRun`, `keepRemoved`, `drawnTimelines`) → `stores/timeline/drawnSamples.ts` (`drawnList`) → `stores/aircraftTimelineStore.ts` (`getRecordedTimelines`) → `stores/timeline/frameClock.ts` (`frameTiming`, `isAbsentFromRecording`) → `stores/replayStore.ts` (`exportReplay`) → `services/DiagnosticService.ts` → `types/aircraft-timeline.ts` → `tests/replayLag.test.ts`, `tests/replayPresence.test.ts`, `tests/replayBuffer.test.ts`, `tests/vnasSessionEnd.test.ts`, `tests/dropPlayback.test.ts` at the repo root | "Aircraft Data Flow" below |
| Change how long recorded traffic is kept (live limits, replay buffer, held updates) | `constants/aircraft-timeline.ts` → `constants/replay.ts` (`KEPT_SAMPLES_MARGIN_MS`) → `stores/pruneObservations.ts` → `stores/droppedSamples.ts` → `stores/timeline/recordedTimelines.ts` (`keptLimit`, `keepPruned`) → `stores/aircraftTimelineStore.ts` (`pruneStaleAircraft`) → `stores/heldUpdates.ts` → `stores/olderUpdates.ts` → `stores/replayStore.ts` (`addSnapshot`) → `tests/replayBuffer.test.ts`, `tests/replayRelease.test.ts` at the repo root | "Aircraft Data Flow" below |
| Change when VATSIM reads touchdown and Roll Out | `utils/aircraft/flightPhaseDetector.ts` (`isTouchedDown`) → `utils/aircraft/phaseStabilization.ts` (`readGround`) → `utils/aircraft/drawnContact.ts` (`isDrawnOnTerrain`) → `utils/aircraft/phaseStabilization.ts` (`reportedMotion`) → `hooks/interpolation/groundBlend.ts` (`groundBlendWeightFor`) → `tests/motion/harness.ts` → `tests/motion/vatsimTouchdown.test.ts` → `tests/motion/motion.test.ts` → `tests/motion/phase.test.ts` | "State Management" below |
| Change a runway label (Lined Up, Rolling, Roll Out) | `utils/aircraft/runwayStay.ts` → `utils/aircraft/phaseStabilization.ts` → `tests/motion/rollLabels.test.ts` | "State Management" below |
| How a helicopter or other hovering type is drawn (contact, height over terrain, terrain sampling) | `utils/aircraft/restingHeight.ts` (`isHoveringType`) → `utils/aircraft/hoverContact.ts` → `stores/timeline/motionPastSamples.ts` (`silenceAround`) → `stores/timeline/drawnHeight.ts` (`silentHoverHeight`) → `utils/aircraft/terrainSampling.ts` → `hooks/useGroundAircraftTerrain.ts` → `hooks/interpolation/hoverState.ts` (`trackHoverType`, `hoverContact`) → `hooks/interpolation/restOffset.ts` (`hoverRestOffset`) → `hooks/interpolation/terrainHeight.ts` (`terrainSampleFor`) → `tests/motion/helicopter.test.ts` | "Aircraft Data Flow" below |
| The tower cab | `utils/sceneryManifest.ts` (role `cab`) → `services/ModService.ts` (`getScenery`, `combineWithCab`, `usedCab`, `hasDefaultCameraInCab`) → `hooks/useAirportScenery.ts` → `hooks/useCabInUse.ts` (whether "Back to Cab" is offered) → `stores/viewportStore.ts` (`goToCab`) → `hooks/useSceneryModels.ts` → `utils/cabView.ts` (`isInsideCab`, `cabParts`) → `utils/groundedModel.ts` (`addGroundedModel`) → `utils/towerHeight.ts` (`resolveGroundHeight`) → `utils/modelOrientation.ts` (`towerModelMatrix`) → `utils/sceneryLight.ts` (`applyCabLight`) → `utils/naturalLight.ts` (`cabShare`) | "Hook Call Order" below, step 4c |
| Where the default 3D camera stands (height, ground, per scenery or tower position) | `services/ModService.ts` (`getDefaultCamera`) → `stores/airportStore.ts` (`defaultEye`, `setTowerGround`) → `hooks/useTowerGround.ts` → `utils/towerHeight.ts` (`heightOverField`, `getTowerPosition`) → `utils/groundedModel.ts` (`terrainReady`) → `hooks/useCesiumCamera.ts` → `stores/viewportStore.ts` (`lookAtPosition`, offsets) → `tests/useTowerGround.test.ts` → `tests/viewportStore.defaultCamera.test.ts` | "Tower Point and Saved Offsets" below |
| Terrain flattening, reloading the ground, what stands on it following | `hooks/useTerrainFlattening.ts` → `services/AirportPolygonService.ts` → `terrain/FlatteningTerrainProvider.ts` → `utils/terrainCache.ts` (`reloadGlobeTiles`, `announceGroundChange`) → `utils/groundedModel.ts` → `utils/cameraGround.ts` → `tests/useTerrainFlattening.test.ts` | "Hook Call Order" below, step 2a |
| Camera behaviour | `hooks/useCesiumCamera.ts` → `utils/cameraGround.ts` → `utils/terrainCache.ts` (`fineGroundHeight`) → `hooks/useCameraInput.ts` → `hooks/useBabylonOverlay.ts` → `stores/viewportStore.ts` | "Camera State Flow" below |
| Move the camera to a preset (defaults, bookmarks, a go-to button) | `stores/viewportStore.ts` (`resetToDefault`, `resetToAppDefault`, `loadBookmark`, `goToCab`, `stopFollowing`, `setViewMode`) → `stores/airportStore.ts` (`defaultEye`) → `services/ModService.ts` (`getDefaultCamera`, `hasDefaultCameraInCab`, `getScenery`) → `hooks/useCabInUse.ts` → `hooks/useCesiumCamera.ts` → `hooks/useCameraInput.ts` → `components/UI/ControlsBar.tsx` with `ControlsBar.css`, `MoreMenu.tsx`, `ReplayControls.tsx` → `components/Viewport/InsetCesiumViewer.tsx` → `utils/insetCamera.ts` → `tests/viewportStore.defaultCamera.test.ts`, `components/UI/ControlsBar.cab.test.ts` | "Camera State Flow", "Tower Point and Saved Offsets", "Bookmark System" below |
| Move a bundled tower position | `scripts/shipping/data-generation/measured_tower_eyes.csv` → `scripts/shipping/data-generation/scrape-tower-positions.py --measured-only` → `services/ModService.ts` → `utils/towerHeight.ts` → `utils/cameraGeometry.ts` | "Tower Point and Saved Offsets" below |
| Datablocks and leader lines (draw, layout, click, weather culling, hiding behind buildings) | `hooks/useCesiumLabels.ts` → `hooks/labelWingspan.ts` (leader line wingspan) → `utils/labelLayout.ts` → `hooks/useDatablockLayer.ts` → `utils/datablockDraw.ts` → `stores/datablockPositionStore.ts` → `hooks/useLabelFollowClick.ts` → `hooks/useInsetLabelClickGuard.ts` → `components/CesiumViewer/CesiumViewer.tsx` (`findAircraftAtPosition`) → `hooks/useDatablockWeather.ts` → `utils/weatherVisibility.ts` → `utils/drawnFog.ts` → `hooks/useLabelOcclusion.ts` → `hooks/labelOcclusion.glsl.ts` → `utils/labelOcclusion.ts` → `hooks/useSceneryModels.ts` → `utils/groundedModel.ts` → `tests/weatherVisibility.test.ts`, `tests/labelLayout.bounds.test.ts`, `hooks/labelWingspan.test.ts`, `hooks/useLabelOcclusion.test.ts`, `utils/labelOcclusion.test.ts` | "Hook Call Order" step 7 below |
| Read the frame's depth (what each depth texture holds) | `hooks/useCesiumPrecipitation.ts` → `hooks/weather/cabGlass.ts` → `hooks/weather/cloudStage.glsl.ts` → `hooks/useLabelOcclusion.ts` | "Reading the Frame's Depth" below |
| Weather effects | `services/MetarService.ts` → `stores/weatherStore.ts` → `hooks/useCesiumWeatherStages.ts` → `hooks/weather/cloudStage.glsl.ts` → `utils/weatherStage.ts` → `utils/cloudForm.ts` → `utils/weatherInterpolation.ts` → `utils/cloudDeckGeometry.ts` → `hooks/useCesiumWeather.ts` → `hooks/useDatablockWeather.ts` → `utils/weatherVisibility.ts` → `stores/settingsStore.ts` → `constants/weather.ts` (`WEATHER_STAGE_PRESETS`) | "Weather Data Flow" below |
| Change the weather fog's colour | `hooks/weather/cloudStage.glsl.ts` (`fogColor`, `sunFacing`) → `hooks/useCesiumWeatherStages.ts` → `utils/weatherLight.ts` (`ViewWeatherLight`) → `utils/haze.ts` → `utils/naturalSkyColours.ts` → `utils/weatherStage.ts` → `constants/weather.ts` → `utils/weatherLight.test.ts` → `hooks/weather/cloudStage.glsl.test.ts` | "Weather Data Flow" below |
| Carry a new METAR field to the stage and insets | `utils/metarParser.ts` → `services/MetarService.ts` → `types/weather.ts` → `utils/weatherInterpolation.ts` → `stores/weatherStore.ts` → `services/SettingsSharedWorkerService.ts` → `types/shared-worker.ts` → `hooks/useInsetStoreSync.ts` → `hooks/useCesiumWeatherStages.ts` | "Weather Data Flow" below |
| Send something the main window computes to its insets (weather, settings, a new message) | `types/shared-worker.ts` → `services/SettingsSharedWorkerService.ts` → `workers/shared-data.worker.ts` → `hooks/useSharedWorkerConsumer.ts` → `components/InsetApp.tsx` → `hooks/useInsetStoreSync.ts` → `hooks/useInsetStoreSync.test.ts` | [inset-architecture.md](inset-architecture.md), "Communication Channels" |
| Rain, snow, lightning and wet ground | `services/MetarService.ts` → `stores/weatherStore.ts` → `hooks/useCesiumPrecipitation.ts` → `utils/weatherLight.ts` (`weatherLevel`) → `utils/precipitationDrops.ts` → `hooks/weather/precipitation.glsl.ts` (rain and snow) → `hooks/useLightning.ts` (insets read the main window's flashes through `window.__mainLightning`) → `utils/lightning.ts` → `utils/cloudNoise.ts` (`stormsWithin`) → `hooks/useGroundWetness.ts` → `utils/groundWetness.ts` → `hooks/useCesiumWeatherStages.ts` → `hooks/weather/cloudStage.glsl.ts` → `constants/weather.ts` (lightning, `WET_GROUND_LOOK`) | "Weather Data Flow", "Hook Call Order" steps 4 and 4b below |
| The cost of rain and snow, its quality preset, or a new rain effect (wet ground, glass) | `hooks/useCesiumPrecipitation.ts` → `hooks/weather/precipitation.glsl.ts` → `utils/precipitationDrops.ts` → `hooks/useGroundWetness.ts` → `utils/groundWetness.ts` → `constants/qualityLevels.ts` → `constants/weather.ts` (`WEATHER_STAGE_PRESETS`, `WET_GROUND_LOOK`) → `utils/weatherStage.ts` → `hooks/useCesiumWeatherStages.ts` → `hooks/weather/cloudStage.glsl.ts` → `utils/towerHeight.ts` → `hooks/useInsetStoreSync.ts` | "Weather Data Flow", "Hook Call Order" steps 4 and 4b below |
| Draw something on the tower cab glass, or ask whether the camera is in the cab | `hooks/useCesiumPrecipitation.ts` (`placeCab`) → `utils/cabBounds.ts` (`cabMiddle`, `setCabBounds`) → `hooks/weather/cabGlass.ts` → `utils/towerHeight.ts` → `utils/precipitationDrops.ts` | "Weather Data Flow", "Hook Call Order" below |
| What moves in the weather (cloud drift, rain slant, the wind) | `utils/metarParser.ts` (`parseWind`) → `utils/weatherInterpolation.ts` (`interpolateWind`) → `stores/weatherStore.ts` (`wind`) → `hooks/useCesiumWeatherStages.ts` → `utils/cloudDrift.ts` → `hooks/weather/cloudStage.glsl.ts` → `hooks/useCesiumPrecipitation.ts` → `utils/precipitationDrops.ts` (`stepDropWind`) → `services/SettingsSharedWorkerService.ts` → `hooks/useInsetStoreSync.ts` → `hooks/useLightning.ts` (`lightningNow`, the clock both steps read) | "Weather Data Flow", "Hook Call Order" step 4 below |
| Change which cloud a METAR layer is drawn as, the shape of the clouds or their noise | `constants/weather.ts` (`CLOUD_NOISE`, `CLOUD_THICKNESS_M`, `CLOUD_SHEETS`, `CLOUD_CELLS`, `CLOUD_STORM`) → `utils/cloudForm.ts` → `utils/weatherStage.ts` → `utils/cloudNoise.ts` → `scripts/dev/cloudNoise.ts` → `public/cloud-noise/` → `utils/cloudNoiseTexture.ts` → `hooks/useCesiumWeatherStages.ts` → `hooks/weather/cloudStage.glsl.ts` → `utils/cloudForm.test.ts`, `utils/cloudNoiseTexture.test.ts`, `hooks/useCesiumWeatherStages.test.ts`, `hooks/weather/cloudStage.glsl.test.ts`, `tests/cloudNoise.test.ts` at the repo root | "Hook Call Order" step 4 below; [cloud types: rules, shares and cost](plans/canvases/tc3d-332-cloud-types/RECIPE.md); [the noise change](plans/canvases/tc3d-335-clouds/RECIPE.md) |
| Change the cloud pass's resolution, jitter or upsample | `constants/weather.ts` (`WEATHER_STAGE_PRESETS`) → `hooks/useCesiumWeatherStages.ts` (`createStage`, `useWeatherStageComposite`) → `hooks/weather/cloudStage.glsl.ts` (cloud `main`, `sceneDistance`, composite `main`) → `utils/weatherStage.ts` (`stagePresetForViewport`) → `hooks/weather/cloudStage.glsl.test.ts`, `hooks/useCesiumWeatherStages.test.ts` | "Hook Call Order" step 4 below; [cost](plans/canvases/tc3d-332-cloud-types/RECIPE.md) |
| Change how clouds are lit (sun, shadow, night, flash, sunset colour) | `hooks/weather/cloudStage.glsl.ts` (`cloudLight`, `cellShade`, `flashLight`, `shadowColor`) → `utils/weatherLight.ts` → `utils/naturalSkyColours.ts` → `hooks/useCesiumWeatherStages.ts` → `utils/weatherStage.ts` (`layerSunShade`) → `constants/weather.ts` → `hooks/weather/cloudStage.glsl.test.ts`, `utils/weatherLight.test.ts` | "Weather Data Flow" below; [measuring the cost](plans/canvases/tc3d-332-cloud-types/RECIPE.md) |
| What the sky shows (colours, sun, moon, stars, and what hides them) | `hooks/useNaturalSky.ts` → `utils/naturalSky.ts` → `utils/naturalSky.glsl.ts` → `utils/naturalSkyColours.ts` → `utils/naturalStars.ts` and `utils/starCatalogue.ts` (stars) → `components/CesiumViewer/CesiumViewer.tsx` (the effect that hides the stars under an overcast) → `hooks/weather/cloudStage.glsl.ts` → `hooks/useNaturalSky.test.ts`, `utils/naturalSky.test.ts`, `utils/naturalSkyColours.test.ts` | "The Sky" below |
| How far hills and buildings fade into the distance (haze, engine fog) | `hooks/useHaze.ts` → `utils/haze.ts` → `utils/hazeStage.glsl.ts` → `utils/naturalSkyColours.ts` → `hooks/useCesiumWeather.ts` → `utils/weatherStage.ts` (`sceneFogValues`) → `utils/haze.test.ts`, `hooks/useHaze.test.ts` | "The Haze" below |
| Draw on water (the sea's colour, the terrain's water mask) | `hooks/useCesiumViewer.ts` → `terrain/FlatteningTerrainProvider.ts` → `hooks/useSeaMirror.ts` → `utils/seaMirror.ts` → `utils/seaMirror.glsl.ts` → `utils/naturalSkyColours.ts` → `hooks/useHaze.ts` → `utils/seaMirror.test.ts` | "The Sea" below |
| METAR parsing and the values derived from it (precipitation, wind, cover, ceiling culling, drawn layer cap) | `utils/metarParser.ts` → `utils/metarDerived.ts` → `services/MetarService.ts` → `stores/weatherStore.ts` → `utils/weatherInterpolation.ts` → `utils/weatherVisibility.ts` → `utils/weatherStage.ts` → `components/UI/WeatherDebugPanel.tsx` → `utils/metarParser.test.ts`, `utils/metarDerived.test.ts`, `stores/weatherStore.test.ts` | "Weather Data Flow" below |
| Which aircraft the weather hides (labels, Nearby Aircraft filter, insets) | `utils/weatherVisibility.ts` → `utils/drawnFog.ts` → `hooks/useDatablockWeather.ts` → `hooks/useCesiumLabels.ts` → `hooks/useAircraftFiltering.ts` → `hooks/useCesiumWeatherStages.ts` → `tests/weatherVisibility.test.ts` | "Weather Data Flow" below |
| How fast each view draws (frame caps, inset loop, frame timing, inset turns) | `components/CesiumViewer/CesiumViewer.tsx` (`targetFrameRate`, inset loop effect) → `utils/insetRenderLoop.ts` → `utils/insetTurns.ts` → `hooks/useInsetTurns.ts` → `hooks/useFrameListeners.ts` → `utils/performanceMonitor.ts` → `utils/frameStats.ts` → `hooks/useAgentHarness.ts` (`perf`, `insetTurns`) | [inset-architecture.md](inset-architecture.md), "Rendering" |
| Change how CesiumJS is bundled, or add a check to the production build | `vite.config.ts` (`plugins`, `codeSplitting`) → `scripts/dev/stripCesiumDebug.ts` (a production build drops Cesium's argument checks; the dev server, the tests and the desktop app's fast dev build keep them) → `scripts/dev/chunkCycles.ts` → `scripts/dev/builtPages.ts` → `scripts/dev/cesiumAssets.ts` → `tests/stripCesiumDebug.test.ts` → `docs/plans/canvases/tc3d-498-measure/measure.mjs` (timing a built page) | - |
| The viewport system | `stores/viewportStore.ts` → `components/Viewport/ViewportManager.tsx` → `components/Viewport/ViewportContainer.tsx` → `components/Viewport/InsetCesiumViewer.tsx` → `hooks/useDragResize.ts` | "Multi-Viewport Architecture" below, [inset-architecture.md](inset-architecture.md) |
| How insets and remote browsers hear that an aircraft was removed or a source's data ended | `stores/aircraftTimelineStore.ts` → `stores/aircraftRemovalListeners.ts` → `services/SettingsSharedWorkerService.ts` (`broadcastRemovals`, `broadcastSourceDrops`) → `src-tauri/src/lib.rs` (`broadcast_source_drops`) → `src-tauri/src/server/observations.rs` (`Removals`, `SourceDrops`) → `hooks/useSharedWorkerConsumer.ts` → `hooks/useRemoteObservations.ts` (`toSourceDrops`) | [remote-sockets.md](remote-sockets.md) |
| What a remote browser receives for each aircraft | `services/SettingsSharedWorkerService.ts` (`toRemoteObservation`) → `src-tauri/src/server/observations.rs` (`ObservationData`) → `types/remote.ts` (`RemoteObservationData`) → `hooks/useRemoteObservations.ts` (`toTimelineObservation`) → `stores/aircraftTimelineStore.ts` → `tests/remoteObservations.test.ts` | [remote-sockets.md](remote-sockets.md) |
| Add or change an endpoint of the remote server, or its access checks | `src-tauri/src/server/mod.rs` (`create_router`) → `src-tauri/src/server/access.rs` → the endpoint group's module in `src-tauri/src/server/` → `src-tauri/src/server/paths.rs` → `utils/tauriApi.ts` | [remote-server.md](remote-server.md), "API Endpoints" |
| Move a cab in the app (Reposition) | `components/UI/mods/ModItems.tsx` → `hooks/useTowerPositioningStart.ts` → `stores/towerPositioningStore.ts` → `hooks/useCameraInput.ts` → `hooks/cabWizardPlacement.ts` with `hooks/useSceneryModels.ts` → `components/UI/TowerPositioningOverlay.tsx` → `services/cabPlacementSave.ts` | "Hook Call Order" below, step 4c; [MODDING.md](../MODDING.md#repositioning-a-tower-cab-in-app) |
| Scenery mods (manifest, discovery, registry, default camera, Mods and Scenery screen) | `utils/sceneryManifest.ts` → `types/mod.ts` → `services/ModService.ts` (`getScenery`, `getDefaultCamera`, `subscribe`, `reloadOfficialScenery`) → `services/sceneryChanges.ts` → `stores/airportStore.ts` (`selectAirport`, `followDefaultCamera`) → `hooks/useAirportScenery.ts` → `src-tauri/src/mods.rs` with `scripts/dev/mods.ts` → `components/UI/ModsModal.tsx` → `components/UI/mods/` → `utils/modsScreen.ts`; the modder's checker: `src-tauri/resources/check_scenery.py` → `scripts/scenery/test_check_scenery.py`, with `tests/fixtures/scenery-manifest-cases.json`, read by its tests and by `tests/sceneryManifest.test.ts` | [MODDING.md](../MODDING.md) |
| Name a mod that does not load under Errors | `services/ModService.ts` (`loadDiscoveredMod`, `modError`) → `utils/modsScreen.ts` (`modErrorEntries`) → `components/UI/mods/ModErrorsPage.tsx`; the mod's kind is read by `src-tauri/src/mods.rs`, `scripts/dev/mods.ts` and `src-tauri/resources/check_scenery.py` | [MODDING.md](../MODDING.md#turn-an-old-tower-mod-into-a-scenery-package) |
| Follow or command an official scenery change | `src-tauri/src/scenery/commands.rs` → `src-tauri/src/lib.rs` → `src-tauri/src/server/presence.rs` (`relay_changes`) → `hooks/usePresenceWebSocket.ts` → `services/sceneryChanges.ts` → `services/ModService.ts` (`reloadOfficialScenery`, `staleOfficialScenery`) → `stores/airportStore.ts` (`followDefaultCamera`) → `stores/viewportStore.ts` (`turnMainViewIfUnmoved`, `clearEyeOffsets`) → `hooks/useCesiumCamera.ts` (`takeOff`, `land`) → `services/SettingsSharedWorkerService.ts` → `hooks/useInsetStoreSync.ts` → `tests/viewportStore.defaultCamera.test.ts` | "Hook Call Order" below, step 4c |
| Drawing scenery models, what 3D Buildings draws, hiding the buildings they replace, their day and night light, scenery in insets | `utils/buildings3D.ts` → `hooks/useSceneryModels.ts` → `utils/groundedModel.ts` → `utils/sceneryHiding.ts` → `utils/buildingStyle.ts` (`setHiddenBuildings`) → `utils/sceneryLight.ts` → `utils/cabView.ts` → `services/ModService.ts` (`getInsetScenery`, `reportSceneryModelError`) → `hooks/useInsetStoreSync.ts` → `stores/insetSceneryStore.ts` → `tests/sceneryOnDemand.test.ts` | "Hook Call Order" below, step 4c; [inset-architecture.md](inset-architecture.md) |
| Animate or gate part of a scenery model | `utils/sceneryLight.ts` → `hooks/useSceneryModels.ts` → `hooks/useLampFlash.ts` → `utils/lampFlash.ts` → `utils/groundedModel.ts` → `tests/useSceneryModels.test.ts` | "Hook Call Order" below, step 4c |
| Add a model role that draws by its own rule | `types/mod.ts` → `services/ModService.ts` → `hooks/useSceneryModels.ts` → `utils/cabView.ts` → `utils/sceneryLight.ts` | "Hook Call Order" below, step 4c |
| Official scenery on the host (signed list, downloads, install, cancel, remove, sweep, status, the window's commands) | `src-tauri/src/scenery/mod.rs` → `list.rs` → `store.rs` → `fetch.rs` → `commands.rs` → `tests.rs`, all in that folder; then `services/SceneryService.ts` → `services/SceneryService.test.ts` | "Official Scenery Store" below |
| Offer or show official scenery in the UI | `services/SceneryService.ts` → `stores/sceneryStore.ts` → `utils/sceneryCards.ts` → `utils/modsScreen.ts` → `hooks/useSceneryPictures.ts` → `components/UI/ModsModal.tsx` → `components/UI/mods/`; the offers: `utils/sceneryOffers.ts` → `hooks/useSceneryOfferGate.ts` → `components/UI/SceneryBanner.tsx` → `components/UI/ScenerySplash.tsx` → `components/UI/AirportSelector.tsx`; tests: `utils/sceneryOffers.test.ts`, `hooks/useSceneryOfferGate.test.ts`, `components/UI/SceneryBanner.test.ts`, `components/UI/ScenerySplash.test.ts`, `components/UI/dialogModalStack.test.ts`, `tests/sceneryStore.test.ts`, `tests/sceneryCards.test.ts`, `tests/sceneryFocus.test.ts`, `tests/modsScreen.test.ts`, `tests/useSceneryPictures.test.ts` | "Official Scenery Store" below |
| Publish official scenery | `scripts/scenery/publish.ts` → `scripts/scenery/publish/` → `src-tauri/src/scenery/list.rs` → `tests/publishScenery.test.ts` | [scenery-publishing.md](scenery-publishing.md) |
| Run or check a headless Blender job for a scenery model | `scripts/scenery/blender-job.ps1` → `.gate/toolchain.toml` → `scripts/scenery/common/` | [agents/modeller.md](agents/modeller.md) |
| Move or add official scenery files, or see them in dev | `scenery/{ICAO}/` → `scripts/scenery/{airport}/` with `scripts/scenery/common/manifest.py` → `scripts/scenery/dev-store.ts` → `scripts/dev/mods.ts` → `scripts/dev/devApi.ts` → `src-tauri/src/mods.rs` → `src-tauri/src/scenery/store.rs` | [agents/modeller.md](agents/modeller.md) |
| Add a tower cab to an airport's official scenery | `docs/modelling/README.md` → `docs/modelling/briefs/koak-cab.md` → `scripts/scenery/koak/cab_cut.py` → `scripts/scenery/koak/cab.py` → `scripts/scenery/common/cab_*.py` → `scripts/scenery/koak/tower.py` → `scripts/scenery/common/manifest.py` → `scripts/scenery/publish/checks.ts` (`cabOf`) → `CREDITS.md` | [modelling/README.md](modelling/README.md#bringing-in-another-authors-tower-cab) |
| MSFS model indexing, the index cache, or what a remote browser gets from it | `src-tauri/src/msfs.rs` (`index_source` → `plan_index` → `scan_package`; `ModelIndexStore`, `load_model_cache`, `save_model_cache`, `remote_index`, `find_index_entry`; the `tests` module) → `src-tauri/src/server/msfs_models.rs` (`/api/msfs/*`) → `services/MSFSModelConversionService.ts` (`initialize`, `buildFsltlIndex`, `fetchRemoteModelIndex`) → `stores/globalSettingsStore.ts` (`updateMsfsModels`) → `components/UI/settings/panels/ModelSourcesPanel.tsx`, `VmrFilesPanel.tsx`, `ModelCachePanel.tsx` (`settings/registry/models.ts`) | [msfs-model-conversion.md](msfs-model-conversion.md), "Model Index Cache"; [remote-server.md](remote-server.md) |
| Which glTF a livery's model comes from (attachments, LOD choice, aircraft.cfg parsing, borrowed models) | `src-tauri/src/msfs.rs` (`parse_aircraft_cfg_str` → `find_gltf_in_model_dir`, `is_attachment_gltf` → `AircraftFolder::own_model_gltf` → `ModelRegistry` → `IndexContext::resolve`) | [msfs-model-conversion.md](msfs-model-conversion.md), "Livery Texture Folder Order" |
| Converter tests, or the GLB source lookup | `scripts/shipping/conversion/test_*.py` → `scripts/debugging/lookup_glb_source.py` → `.claude/rules/msfs-conversion.md` | [msfs-model-conversion.md](msfs-model-conversion.md), "Debugging" |
| MSFS model conversion: a livery fails to convert, job file, paths, output names, GLB check | `src-tauri/src/conversion.rs` → `scripts/shipping/conversion/convert_fsltl_batch.py` → `src-tauri/src/msfs.rs` (`read_glb_extras`, `convert_msfs_model`, `texture_cfg_fallbacks`) → `services/MSFSModelConversionService.ts` | [msfs-model-conversion.md](msfs-model-conversion.md), "Conversion Owner" |
| Conversion queue: limits, timeouts, kill, cancel, shared jobs, what a remote gets back | `src-tauri/src/conversion.rs` (`ConversionOwner`, `acquire_permits`, `execute`, the `tests` module) → `src-tauri/src/server/msfs_models.rs` (`request_msfs_conversion`, `convert_for_remote`) → `services/MSFSModelConversionService.ts` (`executeRemoteConversion`, `handleRefusal`) | [msfs-model-conversion.md](msfs-model-conversion.md), "Conversion Owner"; [remote-server.md](remote-server.md) |
| Which liveries a headless page, a still or a film take draws | `services/MSFSModelConversionService.ts` (`fetchRemoteModelIndex`, `loadRemoteConvertedModels`) → `services/AircraftModelService.ts` (`checkMsfsModel`) → `hooks/useAircraftModels.ts` → `scripts/dev/devApi.ts` → `scripts/dev/msfsModels.ts` → `scripts/dev/film/exportModels.ts` → `tests/devApiModels.test.ts` | [DRIVING_CONVENTIONS.md](DRIVING_CONVENTIONS.md) |
| Imagery provider, its fallback and its colours | `components/UI/settings/registry/connections.ts` → `stores/globalSettingsStore.ts` → `components/CesiumViewer/CesiumViewer.tsx` → `hooks/useImageryProvider.ts` → `utils/imagerySwitch.ts` → `hooks/useInsetStoreSync.ts` → `tests/imagerySwitch.test.ts`, `tests/googleCredits.test.ts` | "Imagery Provider" below |
| Map provider credits | `hooks/useCesiumViewer.ts` → `utils/mapCredits.ts` → `components/UI/settings/registry/about.ts` → `components/UI/settings/panels/AboutPanel.tsx` → `components/CesiumViewer/CesiumViewer.css` → `hooks/useImageryProvider.ts` → `utils/googleCredits.ts` → `hooks/useMapCreditBand.ts` → `assets/styles/global.css` → `components/UI/TouchControls.css` → `tests/mapCredits.test.ts` | "Map Provider Credits" below |
| Add a facade class, or type a building from new OSM tags or a new lookup source | `utils/buildingStyle.ts` (`FacadeClass`, `CLASS_RULES`) → `utils/facadeShader.ts` (`FACADE_GRAMMARS`, `FACADE_LIGHTS`, `WALL_TONES`, `facadeLook`) → `types/buildingTypes.ts` → `services/BuildingTypeService.ts` → `scripts/shipping/data-generation/build-building-types.py` (`FILTER_EXPRESSIONS`, `OUTLINE_KEYS`, `TYPING_KEYS`, `JOIN_TIERS`), `faa_obstacles.py` and `overture_places.py` beside it → `utils/buildingStyle.test.ts`, `utils/facadeShader.test.ts`, `scripts/shipping/data-generation/test_build_building_types.py` | "OSM Buildings Facades" below, [building-type-lookup.md](building-type-lookup.md) |
| Change the building shape fallback (hangar, garage, house), the aerodrome fences, or when buildings restyle | `utils/buildingStyle.ts` → `utils/airportBuildingTyping.ts` → `services/AerodromeService.ts` → `utils/buildingBaseLookup.ts` (the drain) → `components/CesiumViewer/CesiumViewer.tsx` → `utils/buildingStyle.test.ts` → `utils/airportBuildingTyping.test.ts` | "OSM Buildings Facades" below; `docs/building-type-lookup.md` |
| Change the building floor-line lookup (read-back, skip rules, lookup texture) | `utils/buildingBaseLookup.ts` → `utils/buildingFaces.ts` → `utils/facadeShader.ts` → `components/CesiumViewer/CesiumViewer.tsx` → `utils/buildingBaseLookup.test.ts` → `utils/buildingLookupFakes.test-support.ts` | "OSM Buildings Facades" below |
| Change how wall faces link into runs, or what closed, longest or the run band do to the look | `utils/buildingFaces.ts` → `constants/rendering.ts` → `utils/facadeFit.ts` → `utils/facadeShader.ts` → `utils/buildingFaces.test.ts` → `utils/facadeFit.test.ts` → `utils/facadeShader.test.ts` | "OSM Buildings Facades" below |
| How day, dusk and night light each layer (ground, buildings, scenery, cab, aircraft), how dark the night gets (Night Brightness), or where the OSM buildings' sky light is taken from | `hooks/useSunElevation.ts` → `constants/lighting.ts` → `utils/naturalLight.ts` → `hooks/useNaturalLight.ts` → `utils/moonLight.ts` → `utils/surfaceLight.ts` → `utils/sceneryLight.ts` → `utils/facadeNight.ts` → `hooks/useBuildingNightLight.ts` → `hooks/useAircraftModels.ts` → `hooks/useBuildingSky.ts` → `utils/environmentMap.ts` (`holdSkyAt`) → `utils/naturalLight.test.ts`, `hooks/useNaturalLight.test.ts`, `utils/surfaceLight.test.ts`, `utils/sceneryLight.test.ts`, `utils/facadeNight.test.ts`, `hooks/useBuildingNightLight.test.ts`, `tests/modelPool.test.ts`, `tests/buildingSkyFrame.test.ts` | "Environment-Map Lighting" below; [osm-facade-art-direction.md](osm-facade-art-direction.md), "Night" |
| How many windows are lit, how bright and what colour | `utils/facadeShader.ts` (`FACADE_LIGHTS`) → `utils/facadeFit.ts` (`litShareAt`) → `constants/lighting.ts` → `utils/facadeNight.ts` → `hooks/useBuildingLitHour.ts` → `utils/facadeFit.test.ts` | [osm-facade-art-direction.md](osm-facade-art-direction.md), "Night"; "OSM Buildings Facades" below |
| Sun shadow strength and who receives shadows | `utils/shadowDarkness.ts` → `hooks/useCesiumLighting.ts` → `components/CesiumViewer/CesiumViewer.tsx` (`cabShadowDarkness`) → `utils/cabShadow.ts` → `hooks/useSceneryModels.ts` (`shadowMode`) → `hooks/useBuildingSky.ts` (`useBuildingShadowMode`) → `hooks/useAircraftModels.ts` → `utils/shadowDarkness.test.ts`, `hooks/useCesiumLighting.test.ts`, `tests/cabShadow.test.ts` | "Hook Call Order" below, step 3 |
| The light and shadow inside a scenery tower cab | `utils/sceneryLight.ts` (`applyCabLight`, `SceneryShaders.cabShaderFor`) → `utils/cabShadow.ts` → `hooks/useSceneryModels.ts` (`shadowMode`, `lightModel`, `applyCabs`) → `utils/cabView.ts` → `constants/lighting.ts` → `hooks/useCesiumLighting.ts` → `utils/shadowDarkness.ts` (`cabShadowDarkness`) → `components/CesiumViewer/CesiumViewer.tsx` → `utils/naturalLight.ts` (`cabShare`) → `utils/shadowDarkness.test.ts` → `utils/sceneryLight.test.ts` → `tests/cabShadow.test.ts` → `tests/useSceneryModels.test.ts` | "Environment-Map Lighting" and "Hook Call Order" below, step 4c |
| What time the scene shows (sun, fixed time, the building lights' local hour) | `components/CesiumViewer/CesiumViewer.tsx` (time effect) → `hooks/useSunElevation.ts` → `types/airport.ts` (`tz`) → `hooks/useBuildingLitHour.ts` → `utils/localHour.ts` → `hooks/useInsetStoreSync.ts` | "OSM Buildings Facades" below |
| What a device gets by default (quality levels and the Graphics Quality choice, Custom, device presets and prompt) | `utils/deviceDetection.ts` → `constants/qualityLevels.ts` → `utils/qualityLevel.ts` → `utils/devicePreset.ts` → `stores/settingsStore.ts` → `components/UI/DeviceOptimizationPrompt.tsx` → `components/UI/settings/GraphicsQualitySelect.tsx` → `components/UI/settings/registry/scene.ts` → `stores/settingsStore.test.ts` | "Settings Persistence Flow" below |
| The Settings drawer shell, or what blocks camera keys and closes on Escape | `components/UI/SettingsDrawer.tsx` → `components/UI/settings/drawerRules.ts` → `components/UI/settings/drawerHooks.ts` → `components/UI/settings/SearchField.tsx` → `stores/uiFeedbackStore.ts` → `App.tsx` → `hooks/useCameraInput.ts` → `components/UI/CommandInput.tsx` → `components/UI/ReplayControls.tsx` | "Settings drawer shell" below |
| Add or change a row of the Settings drawer | `components/UI/settings/registry/types.ts` → `registry/defineSetting.ts` → `registry/index.ts` (and the category file beside it) → `components/UI/settings/settingAccess.ts` → `settingFormat.ts` → `pageRules.ts` → `CategoryPage.tsx` → `SettingRow.tsx` → `SettingTags.tsx` → `SettingControls.tsx` → `SettingsDrawer.css` → `registry/index.test.ts`, `SettingRow.test.ts` | "Settings registry and rows" below |
| Settings search, the Changed filter, or where a result leads | `components/UI/SettingsDrawer.tsx` → `components/UI/settings/drawerView.ts` → `settingSearch.ts` → `ResultsPage.tsx` → `changedFilter.ts` → `changedHooks.ts` → `pageRules.ts` → `drawerHooks.ts` (`useDrawerPlace`) → `MarkedText.tsx` → `settingSearch.test.ts`, `drawerView.test.ts`, `changedFilter.test.ts`, `ResultsPage.test.ts` | "Settings drawer search and filter" below |
| A setting that needs a restart, or how the app restarts | `components/UI/settings/restartWait.ts` → `components/UI/settings/changedHooks.ts` (`useWaitingIds`) → `components/UI/SettingsDrawer.tsx` and `settings/SettingRow.tsx` (the buttons) → `services/UpdateService.ts` → `stores/realTrafficStore.ts` (`signOut`) → `stores/globalSettingsStore.ts` (`msfsUpdatesSaved`) → `src-tauri/src/lib.rs` (`restart_app`, `wait_for_previous_app`, `joined_webview2_args`) → `components/UI/settings/restartWait.test.ts` | "Settings waiting for a restart" below |
| Remove a per-device setting | `types/settings.ts` → `stores/settingsStore.ts` (the clamp, `migrateOldSettings`, `importSettings`, `MIGRATIONS` and the persist `version`) → `stores/nightSettingsMigration.ts` (a removal's migration step) → `components/UI/settings/registry/` → `services/unregisteredSettings.ts` → `services/flatFileKeys.ts` → `stores/settingsStore.test.ts` | "Settings Persistence Flow" below |
| Change what settings export or import writes | `components/UI/settings/registry/` (`fileKeys`, `registry/fileKeys.test.ts`) → `services/unregisteredSettings.ts` → `services/settingsFileLeaves.ts` → `services/SettingsTreeBuilder.ts` → `services/ExportImportService.ts` → `stores/settingsStore.ts` (`importSettings`, the Electron settings) → `services/settingsFileContents.ts` → `services/settingsImport.ts` → `services/airportParts.ts` → `services/airportChecks.ts` → `components/UI/ExportWizardModal.tsx` → `components/UI/ImportModal.tsx` → `tests/exportImportService.test.ts` | "Settings Persistence Flow" below |
| Model axes and orientation (which way a model's glTF front and sides face) | `utils/modelOrientation.ts` → `utils/modelOrientation.test.ts` → `MODDING.md` | The axis convention paragraph below this table |
| What is saved, where, and by which window | `utils/tauriApi.ts` (`pageStorage`, `isInsetContext`, `globalSettingsApi`) → `stores/viewportStore.ts` → `stores/viewport/globalSettingsSync.ts` → `stores/viewport/viewportMigrations.ts` → `stores/globalSettingsStore.ts` → `stores/settingsStore.ts` → `stores/aircraftFilterStore.ts` → `components/Viewport/InsetCesiumViewer.tsx` → `components/InsetApp.tsx` → `stores/viewportStore.insetPersistence.test.ts` | "Settings Persistence Flow" below, [inset-architecture.md](inset-architecture.md), "Persistence" |
| Make a graphics setting apply live, or change what an inset draws | `hooks/useCesiumViewer.ts` → `utils/viewportGraphics.ts` → `hooks/useViewportGraphics.ts` → `components/CesiumViewer/CesiumViewer.tsx` → `utils/insetRenderLoop.ts` → `hooks/useTerrainQuality.ts` → `hooks/useCesiumLighting.ts` → `hooks/useInsetStoreSync.ts` → `components/UI/settings/registry/scene.ts` | "Multi-Viewport Architecture", "Hook Call Order" below |
| Change how runways and pavement are flattened, or what clears the terrain | `hooks/useTerrainFlattening.ts` → `services/AirportPolygonService.ts` → `services/AirportSurfacesService.ts` → `terrain/FlatteningTerrainProvider.ts` → `utils/terrainCache.ts` → `components/CesiumViewer/CesiumViewer.tsx` (Clear Terrain Cache) → `terrain/FlatteningTerrainProvider.test.ts` | [plans/terrain-flattening-review.md](plans/terrain-flattening-review.md) |
| Change where runway end heights come from | `services/RunwayService.ts` → `utils/fieldElevation.ts` → `services/AirportPolygonService.ts` → `public/runway-elevations.json` → `scripts/shipping/data-generation/build-runway-elevations.py` → `services/RunwayService.test.ts`, `services/AirportPolygonService.test.ts` | "Runway Heights" |
| A keyboard shortcut | `hooks/useCameraInput.ts` (camera) or `App.tsx` (global) → `components/UI/KeyboardCheatsheet.tsx` → `USER_GUIDE.md` (shortcuts section) | |
| Take stills or film a take of the running app (development scripts) | `scripts/dev/stills/shoot.ts` → `scripts/dev/stills/plan.ts` → `scripts/dev/stills/page.ts` → `scripts/dev/stills/session.ts` → `scripts/dev/stills/browser.ts` → `scripts/dev/film/film.ts` → `scripts/dev/film/filmPlan.ts` → `scripts/dev/film/filmPath.ts` → `scripts/dev/film/filmReplay.ts` → `scripts/dev/film/filmPage.ts` → `scripts/dev/film/filmTake.ts` → `scripts/dev/film/filmApp.ts` → `scripts/dev/film/filmBuild.ts` and `scripts/dev/devTools.ts` (the build with the test hook) → `scripts/dev/film/filmClock.ts` → `scripts/dev/film/filmRender.ts` → `scripts/dev/film/filmRenderPage.ts` → `hooks/useAgentHarness.ts` → `types/harness.ts` → `stores/weatherStageStore.ts` → `tests/stillsScript.test.ts`, `tests/filmScript.test.ts`, `tests/filmPage.test.ts`, `tests/filmApp.test.ts`, `tests/filmClock.test.ts`, `tests/filmRender.test.ts`, `tests/devTools.test.ts` at the repo root | [stills](DRIVING_CONVENTIONS.md#take-app-stills-with-the-tracked-script), [film](DRIVING_CONVENTIONS.md#film-a-take-with-the-tracked-script) |
| Release and packaging (version, installers, macOS signing, updater feed) | `.claude/skills/prepare-release/SKILL.md` → `.github/workflows/release.yml` → `scripts/shipping/build/macos/` → `scripts/shipping/release/` → `src-tauri/tauri.conf.json`, `src-tauri/tauri.macos.conf.json` → `scripts/shipping/build/build_converter.py`, `scripts/shipping/build/fsltl_converter.spec` → `scripts/shipping/build/vnas.js` | [macos-code-signing.md](macos-code-signing.md) |

The aircraft and the cab share one axis convention: `compassToModelHeading` points the glTF +Z axis along a compass bearing; aircraft add 180 so their nose is on -Z, and the cab adds 90 (`towerModelMatrix`) so its +X faces north at manifest `rotation` 0, the convention KOAK's mod is tuned to. Scenery models are placed by the same `towerModelMatrix`. A scenery model's ground lines start `[useSceneryModels]`.

## Data Flow

### Remote Mode Architecture

```
Desktop App (Tauri + React)
├─ Rust Backend (src-tauri/src/)
│   ├─ main.rs - App initialization, Tauri commands
│   └─ server/ - axum HTTP server (port 8765)
│        ├─ Static file serving (/assets/, /index.html)
│        ├─ Mods API (/api/mods/*)
│        │    ├─ GET /api/mods/discover - List mod folders (relative path + id)
│        │    ├─ GET /api/mods/aircraft - List aircraft mods
│        │    └─ GET /api/mods/file/* - Serve mod files, and installed official scenery under .official/
│        ├─ Settings API (/api/global-settings)
│        │    ├─ GET /api/global-settings - Get global settings (remote view, no host-only secrets)
│        │    └─ POST /api/global-settings - Update global settings (host-owned fields kept)
│        └─ Tower Positions API (/api/tower-positions/*)
│             └─ PUT /api/tower-positions/{icao} - Update tower position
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

### Aircraft Data Flow (VATSIM & RealTraffic)

```
Data Source (VATSIM: 15s updates | RealTraffic: ~2-3s updates)
    ↓ [VATSIM: fetch every 1s | RealTraffic: WebSocket push]
VatsimService.fetchVatsimData() OR RealTrafficService
    ↓
vatsimStore.setVatsimData()
    ├─ pilots: Map<callsign, Pilot>
    ├─ aircraftStates: Map<callsign, AircraftState>
    └─ lastUpdate: timestamp
         ↓
useAircraftInterpolation() [60 Hz singleton]
    ├─ Reads aircraftStates every frame
    ├─ Applies physics-based interpolation
    └─ Returns: interpolatedAircraft Map
         ↓
         ├──→ CesiumViewer (60Hz rendering)
         │      ├─ useAircraftModels
         │      │    └─ Updates Cesium.Model pool positions
         │      └─ useCesiumLabels
         │           ├─ Leaves out aircraft behind buildings or terrain (useLabelOcclusion)
         │           ├─ Projects labels with overlap detection
         │           └─ useDatablockLayer draws labels and leader lines on a 2D canvas
         │
         └──→ useBabylonOverlay (60Hz rendering)
                └─ Babylon scene, which draws nothing (rain and snow are useCesiumPrecipitation's; clouds, METAR fog, lightning and wet ground the Cesium weather stage's)

Note: AircraftPanel uses useAircraftFiltering for 1Hz UI updates
```

**Draw range.** Each frame `useAircraftInterpolation.ts` passes `getInterpolatedStates` a `DrawRange`: the reference position, the data radius (`aircraftDataRadiusNM`) and the callsigns any viewport follows, which are kept at any distance. With no reference position nothing is worked out.

The store leaves out an aircraft more than `DRAW_RANGE_MARGIN_NM` past the radius before working out its position (`isBeyondDrawRange`: the newest stored observation in live playback, else the position at display time), and the hook then drops what it did work out beyond the exact radius (`isOutsideDrawRadius`).

A skipped aircraft loses its last rendered position and reconciliation and, in live playback, has its display delay settled at its target (`skipAircraft`), so it comes back at its true place; its timeline, last known heading and learned resting height stay.

**Ground contact and gear.** vNAS observations carry the simulator's height above ground (`heightAboveGround`, metres, 1 Hz; built in `vnasStore.ts`, carried to remote browsers by the observation messages).

`stores/timeline/interpolateTimeline.ts` interpolates it to the displayed instant, between the two samples bracketing it, so after a parked silence the height stays at the held sample and moves to the first one after it only over the last `VNAS_CADENCE_MS` (1 s) before it (`bracketFraction`; `holdsUntilLastCadence` in `stores/timeline/vnasStillness.ts`); a late one is eased to instead ("Late samples after a stop", below).

`updateContact` (`interpolation/groundContact.ts`) turns it into `inContact` per frame.

vNAS reports the height of a reference point, not of the wheels, so an aircraft standing still reads a steady height, its resting height R, which varies by type and by simulator.

`utils/aircraft/restingHeight.ts` learns R per aircraft (by normalized callsign) and per normalized aircraft type, each as the middle one of the last 9 vNAS samples of a fixed-wing type (a hovering type, below, never learns one) under 5 kt and from -3 to 16 ft, or to 25 ft for a very tall type (`VERY_TALL_TYPES`: MD11, B742, B743, B744, B748, B74S, BLCF, A388, A124, A225, C5, C5M; `RESTING_HEIGHT_MAX_TALL_SAMPLE_METERS`), 3 samples to learn.

A sample whose groundspeed is a seed (`groundspeedIsSeed`, **vNAS groundspeed** below) teaches neither the aircraft's R nor its type's.

R is always a real sample, never a mean, since one type can rest at two heights, by simulator. An even count has two middle samples: the aircraft's own window takes the one on its newest sample's side, the type's window the one nearer the type's value in force, so two parked aircraft that report in turn do not flip it. One callsign holds at most `RESTING_HEIGHT_MAX_SAMPLES_PER_CALLSIGN` of its type's samples, so one parked aircraft cannot fill that window.

An aircraft's R is its own, else its type's until it has learned its own (`restingHeightSourceFor` says which).

`restingHeightFor` returns the height the parked tests and the flare take as it is: the raised rest (below) while the aircraft has one, else R.

The type table is kept for the session; an aircraft's own R is forgotten (`forgetCallsign`) when the store removes the aircraft, when the timelines are cleared, and when a source's named type changes from one real type to another (`isRestingTypeChange`: a case or whitespace difference, a placeholder, or a type named for the first time is no change).

The store remembers the last real type each source named (`reportedTypesByCallsign` in `stores/timeline/sampleAdmission.ts`; `namesType` skips missing and placeholder types, so a placeholder or null type keeps a source's remembered type and does not prevent a later forget).

Each source is compared with its own last type only. A new vNAS type (a simulator swap) always forgets. A VATSIM or RealTraffic type (a flight-plan refile) never forgets the R of an aircraft vNAS has named, and for an aircraft vNAS never named it forgets only when the same source names a new type, so alternating VATSIM and RealTraffic types forget nothing.

Every removal path, including dropping a source's last observations when the vNAS feed is dropped (hub disconnect, `dropSourceObservations`), forgets the aircraft's own R and its remembered types (`forgetAircraftRest`).

The aircraft's type, which picks the drawn model, the datablock type and the resting-height key, is the last type vNAS named, until vNAS names another type or the aircraft is removed.

The VATSIM or RealTraffic flight-plan type is drawn only for an aircraft vNAS has never named, so a parked aircraft does not flip after vNAS goes quiet. Insets and remote browsers receive, on the single vNAS path, the type vNAS sent rather than the drawn type.

Contact and the drawn height take its own R, or its type's R only once confirmed: two consecutive samples of the aircraft's own sit within 1 ft of the type's R and no more than 0.5 ft apart (`TYPE_REST_CONFIRM_MAX_OFFSET_METERS`, `TYPE_REST_CONFIRM_MAX_STEP_METERS`; `typeRestConfirmed` in `interpolation/typeRest.ts`, over `TimelineInterpolationResult.lastTwoHeights`, which the store fills with `lastTwoHeightsEndingAt` for aircraft without an own R). The confirmation is per callsign, type and height: it clears on a null height, a seek of more than 2 s beyond what the anchor's offset moved (`isSeek`), a playback mode change, removal, a type change, the type's R moving more than 1 ft from the confirmed value, or the aircraft climbing above 100 ft raw out of contact (`dropTypeRestConfirmation`). After that climb the drawn height eases up by R over 0.25 s. Until then nothing is taken off the drawn height and lane B decides contact; the flare still uses the type's R before confirmation. An arrival whose only R is its type's enters contact about 0.2 s after touchdown, when its first two samples at rest confirm it.

Once contact has an R (own or confirmed type), it is entered within 3 ft over R and left above 5 ft over R, and lane B's memory ends.

With neither, lane B decides (`DROP_CONTACT_*` in `constants/aircraft-timeline.ts`; `laneBContact` in `interpolation/laneB.ts`; tests in `tests/motion/laneB.test.ts`). Entry needs a run of at least 3 vNAS height samples (`DROP_CONTACT_SETTLE_MIN_SAMPLES`) spanning at least 2.5 s (`DROP_CONTACT_SETTLE_SPAN_MS`) and ending at the bracket's `after` sample, that moves 3 ft or less, at or below 16 ft, after a descent; the descent memory flips at a 3 ft move, and an aircraft first seen counts as after a descent. The store computes the run (`settleRunEndingAt`, delivered as `TimelineInterpolationResult.settleRun`) only for aircraft with no own R. The entry cap of 16 ft stays for every type.

On entry the aircraft gets a provisional resting height (R-hat), the second-lowest sample of the run, which follows the height down while in contact. Contact is left above R-hat + 5 ft and re-entered below R-hat + 3 ft, with no rate exit, so a bounce under 5 ft stays in contact. Out of contact the aircraft is drawn R-hat lower, a share that fades linearly from all of it at 25 ft raw to none at 100 ft (`DROP_CONTACT_REST_DROP_HEIGHT_METERS`), where R-hat is dropped. A discrete change of what is taken off (an R learned, R-hat taken or dropped, a switch to a source without height) eases over 0.25 s (`RESTING_HEIGHT_EASE_MS`) from what the old R took off on that frame, so a change between 25 and 100 ft does not jump the drawn height; the ease runs on accumulated forward frame time (a step back holds it), and a change of share regime starts it even when the value is unchanged.

The rule's per-aircraft memory (`sharedLaneBStateRef`) restarts as at first sight on a seek (`isSeek`): display time moving more than 2 s either way (`DROP_CONTACT_SEEK_MS`, e.g. a replay seek or a paused frame loop) beyond what `displayAnchorOffsetMs` moved, so a forward change of the anchor's offset over 2 s does not restart it.

The same seek also clears the contact hold below, with or without a learned R and on any switch into or out of replay or imported mode; the drawn resting offset (`sharedRestOffsetStateRef`) restarts with it, so an aircraft with no learned R is drawn at its raw height at once rather than easing a stale offset out.

A backward seek also restarts the drawn offset of an aircraft with a learned R; a forward one does not (hovering types, below, restart on either). While an aircraft has no R, or only an unconfirmed type R, a change of contact eases the drawn height by a smoothstep over 1 s of elapsed display time (`DROP_CONTACT_EASE_MS`, `transitionProgress`); with an own or confirmed type R it eases by a fixed step per frame. A raised rest changes both (below).
Display time that goes back before the start of the timed ease starts it anew from the last drawn height (`rewindClampEase`). More than `DROP_CONTACT_SEEK_MS` before the start it first had, in one step or many, the ease is dropped and the target drawn; entering or leaving replay drops it too. An ease that starts while another runs takes the last drawn height as its source.

Contact hold (`contactHoldAt`, `startsHold` in `interpolation/contactHold.ts`; `heldOrRuledContact`, `startsInContact` in `groundContact.ts`; for an aircraft with a height, learned R or not): when an aircraft in contact first has its height go over the contact exit height, it stays in contact if the bracket's earlier sample is a still vNAS sample and the bracket moved under 500 m (`CONTACT_HOLD_MAX_ARM_STEP_M`; `TimelineInterpolationResult.bracketStartStopped`, `bracketStartsStopped` in `stores/timeline/vnasStillness.ts`).

A sample is still when its last step and the 3 s before it are under `STOPPED_SPEED_KTS`, or when its average speed from the previous stored vNAS sample is under it, however long the gap between them, and that sample was still, so stillness carries across a vNAS silence while that earlier sample is still stored (`isStillVnasSample`).

A burst of high vNAS heights (a simulator reposition or reload) then does not lift a parked aircraft, with or without VATSIM reports during a long silence, since the bracket holds the stopped sample until the last cadence.

While a height eases to a late sample ("Late samples after a stop", below), also once a drop hold, a report or another bracket has taken that ease over, and on the frame it closes, the aircraft also counts as moving from a stop (`movesFromStop`), so the hold can start after that bracket has ended.

A single repeated position on a takeoff roll follows a moving sample, so it never arms the hold. A display-time move that the change of `displayAnchorOffsetMs` (display time less the frame's time) explains is not a seek and carries the hold: the drawn list switching source, the delay moving (a stopped aircraft's snap included), a carried anchor or a drop hold, below.

After a null height, an aircraft that was in contact at its last height and comes back on a stopped bracket start resumes in contact. It leaves contact once its height has stayed over the exit for 5 s of display time (`CONTACT_HOLD_MS`), then eases up as usual, except that the hold of an aircraft that may have a raised rest goes on while it is slow and low (`outlastsHold`, below); a height back under the exit ends the hold.

While held, lane B's memory is frozen but for its frame time, so the burst neither drops nor sets a provisional resting height.

A hovering type (below) is never held. A seek, a null height, a playback mode change and removal clear the hold. `tests/motion/contactHold.test.ts` covers it.

Raised rest (`utils/aircraft/raisedRest.ts`, pure rules; kept per callsign in `restingHeight.ts`, applied in `interpolation/groundContact.ts` and `restOffset.ts`): a simulator can report a parked aircraft tens of feet over its R for the rest of its taxi, so the height such an aircraft is seen standing or taxiing at is taken as what it rests at. Only a named fixed-wing type may have one (`mayHaveRaisedRest`): never a placeholder, a rotorcraft, or the generic `BALL`, `SHIP`, `UHEL` and `GYRO`.

Slow and low (`isSlowAndLow`) means a known speed under 25 kt (`RAISED_REST_MAX_SPEED_KTS`) at a raw height at or below 100 ft (`RAISED_REST_MAX_HEIGHT_METERS`).

It is taken (`takesRaisedRest`) from the shortest run of the drawn list that spans at least 5 s (`RAISED_REST_SPAN_MS`), ends where the settle run does, moves 3 ft or less and is slow and low throughout; the run's speed also counts the straight line from its oldest sample to its newest (`RaisedRestRun.maxSpeedKts`). The raised rest is the run's second-lowest sample.

The displayed height must also be raised (`isRaisedHeight`): over 5 ft above what the aircraft rests at so far (its raised rest, else R, else R-hat), or above 16 ft with none of them, so one is not ended and taken in turn. Taking one puts the aircraft in contact, ends a running contact hold and lane B's memory.

While it has one, contact is decided over it: entered below 3 ft over it, or up to 5 ft over it while slow and low (`entersRaisedRest`), and left above 5 ft over it only when not slow and low (`leavesRaisedRest`). In contact it follows the second-lowest of the last 3 samples down, never up (`loweredRaisedRest`).

It ends (`endsRaisedRest`, `updateRaisedRest`) once the raised rest itself has come down within 3 ft of the aircraft's R (own or confirmed type), when the height is over 200 ft above it (`RAISED_REST_FADE_END_METERS`), or when the type may no longer have one. A backward seek, a playback mode change, a type change and removal clear it; a forward seek and a null height keep it.

The drawn height takes off R (nothing without one) plus the raised rest's excess over R: all of the excess up to 50 ft over the raised rest (`RAISED_REST_FADE_START_METERS`), fading linearly to none at 200 ft (`raisedRestShare`), so a climb shows no jump. Taking or dropping one eases over `RESTING_HEIGHT_EASE_MS`, and entering contact over it eases over `DROP_CONTACT_EASE_MS` (`easesContactChange`). `tests/motion/raisedRest.test.ts` covers it.

Hovering types (`isHoveringType` in `utils/aircraft/restingHeight.ts`: the rotorcraft types and the generic `BALL`, `SHIP`, `UHEL` and `GYRO`) with a height above ground take none of the contact rules above and never teach a resting height. `utils/aircraft/hoverContact.ts` decides their contact from the steadiness of that height, not from speed. Its `HOVER_*` limits are estimates until a helicopter is recorded.

With an R (the height read standing on the gear), contact is entered below R + 0.5 ft and left above R + 1.5 ft. A steady run confirms R or moves it: at least 3 samples spanning 5 s, within 0.25 ft of each other, none over 16 ft or over 1.5 ft above R (before there is one, above the lowest height read). While there is no R, or only one from before a change of hovering type, 30 s of steadiness at or below 16 ft gives it. In contact R also follows a steady run down.

Samples 2 s or more apart have a silence between them (`HOVER_SILENCE_MIN_MS`). R read across one is open: it works at once, and stays open until 5 s of samples after it confirm it. A lift-off keeps it; a hover gives back the R before (`openRestAfter`). A steady run never crosses a dropout, a silence the aircraft moved through (`endsDropout`).

An aircraft first seen at or below 16 ft and under 5 kt stands on the ground until it rises 1.5 ft or moves half a foot within 5 s; any other starts out of contact. vNAS silence after a sample it stands after (`silenceAround` in `stores/timeline/motionPastSamples.ts`), at or below 16 ft, counts as steadiness, since vNAS sends nothing while nothing changes.

The next sample can show otherwise (`afterSilenceBefore`): one further off than the expected roll-out means a dropout, and an R that took the 30 s run stays only when the sample is level with it.

`HoverState` in `interpolation/hoverState.ts` keeps three things apart. The bounds are the samples at which the type changed, so a seek finds them again. The memory is what reading the samples up to display time gave, read again after a seek. The contact adds the silence since. A seek or other traffic (a playback mode change or loaded timelines, `noteOtherTraffic`) redraws the aircraft with no ease.

The state is dropped with the aircraft, with its hovering type, and on other traffic. A correction from one hovering type to another keeps what was learned; a change from a named type that does not hover starts afresh from the newest sample with a height. A null height ends contact and keeps the memory. Without a height above ground (VATSIM, RealTraffic) a hovering type is drawn like any other aircraft.

vNAS is as silent for a still hover at any height, so `heightAboveGroundAt` keeps the newest sample's height through the silence (`silentHoverHeight`) until a later report shows 5 kt or more, or lies 50 m or more away (`hasLeftHover`). While a report's altitude differs from that sample's by more than 25 ft, the height moves by that difference (`silentHeightAt`).

Out of contact it is drawn at terrain + height above ground - R (R taken as 0 before there is one) up to 100 ft, fading to the reported altitude by 300 ft; without a terrain sample R is taken off the reported altitude. The under-5 kt terrain clamp does not apply to it: contact alone says it is on the ground.

A step eases over `DROP_CONTACT_EASE_MS` (`isOtherHoverDrawing`): another R, a sample coming or going, display time passing the newest height sample either way, and past it each terrain sample that differs and each change of more than 5 ft in one frame in the height above ground (`HOVER_HEIGHT_STEP_METERS`).

Its terrain is sampled while its height above ground is under 300 ft, however high the ground is over the airport (`isTerrainSampled` in `utils/aircraft/terrainSampling.ts`). Samples arrive late, so each is paired with the source's ground of its instant (reported altitude less height above ground, from the observations), where that is the ground at the drawn place (`sourceGroundIsCurrent`). An unpaired one never replaces a paired one (`pairedTerrainAfter`).

Out of contact, `terrainSampleFor` moves the paired sample along by what the source's ground has changed since, so a late sample hides no hill. It does so only while the aircraft is drawn within 10 m of its bracket's position (`SOURCE_GROUND_MAX_OFFSET_METERS`; 2 m while held at its first sample). Farther off, and past the newest height sample (where that ground stands still), the newest terrain sample is used unshifted. `tests/motion/helicopter.test.ts` covers the hovering types.

In contact the aircraft sits on the sampled terrain; airborne it is drawn at the reported height (a hovering type as above). Lane C draws a vNAS aircraft R lower whenever it has an own or confirmed type R, on the ground and in the air, easing in over 0.25 s (`RESTING_HEIGHT_EASE_MS`) when R is first learned; a raised rest takes more off (above). `interpolatedAltitude` is the drawn height.

Datablocks and the Aircraft panel show `InterpolatedAircraftState.reportedAltitude` (also on the shared-worker DTO): the drawn height plus what was taken off it, scaled by one less the terrain blend weight (`groundBlendWeight`).

So out of contact it follows the source's altitude (plus the near-ground offset and any ease), and clamped to the terrain it is the drawn terrain height, not the source's altitude.

The vNAS 50/80 ft `onGround` flag stays on the observation for labels only: a vNAS observation without a height (old replays, the brief mixed VATSIM/vNAS window) gives no drawing ground flag (`drawingGroundFlag`), so the landing and departure blends apply. A source without a height takes `inContact` from the drawn result of those blends.

**Sample clocks.** A vNAS sample's `observedAt` is the host PC's clock on arrival (`From<&TowerCabAircraftDto>` in `vnas.rs`), a VATSIM report's is the feed's own time, a RealTraffic report's is its API's timestamp, and `receivedAt` is the clock of the PC that stores either.

When that clock steps back far enough that a new sample was received before the newest stored one of its source, `admitObservation` takes it and drops that source's samples observed at or after it. Every aircraft's drawn time goes back once by the step; a VATSIM aircraft's returns forward with its first report received after the step, since the reports received before it then count as late (below).

**Sample order.** A timeline holds its samples by `observedAt`, samples of one time in the order received (`insertByObservedAt`). A sample is late when one of its own source observed later was received before it (`onTimeGoingBack` in `stores/observationSearch.ts`); it takes its place by observed time, and the still-run starts of the samples observed after it, with their stop decisions for a vNAS sample, are made again (`forgetStopDecisionsAfter`).

The host's clock, which stamps a vNAS `observedAt`, can be set back while the storing page's clock has not stepped.

A second late vNAS sample in a row, observed after the first and with the same `observedAt - receivedAt` within `CLOCK_STEP_OFFSET_TOLERANCE_MS`, shows it (`hostClockStepStart`). Then the stored vNAS samples from before the step and the display-time anchor move onto the new clock (`onSteppedClock`, `delayOnSteppedClock`), so the aircraft is drawn on without a stand or a jump, and exports carry the moved times.

A drop hold's point does not move. Two really late vNAS samples with equal offsets read as such a step.

**vNAS groundspeed.** vNAS sends no groundspeed, so `vnasStore.ts` measures it (`nextGroundspeed`): the straight line from the sample at or just before `SPEED_SPAN_MS` (3 s) earlier.

`REPEAT_DELIVERY_MAX_MS` and `SPEED_GAP_MS` are in `constants/aircraft-timeline.ts`, read by `vnasStore.ts` and `stores/timeline/`. Overlapping subscriptions deliver a sample several times, some copies late, so a delivery that repeats a recorded position within `REPEAT_DELIVERY_MAX_MS` (0.9 s), or carries the newest sample's timestamp, changes nothing.

A still sample reads 0 under `STILL_SPEED_MAX_KTS`. Every delivery still reaches the timeline with its own time.

A gap of `SPEED_GAP_MS` (5 s) or a step back in time restarts the record from the timeline's last known speed, or 0, as a new record starts. A gap restart at exactly the last position reads 0 instead, which is measured.

A speed not measured from positions is a seed, and its observation carries `groundspeedIsSeed`: a new record's first sample, one earlier than the newest, a gap restart anywhere but the last position, and each delivery that keeps such a speed.

**Stopped vNAS aircraft.** vNAS sends nothing for an aircraft that stands still, so `stores/timeline/interpolateTimeline.ts` treats the silence after a stopped vNAS sample as parking (`isStoppedVnasSample` in `stores/timeline/vnasStillness.ts`).

A sample is stopped when the aircraft is on the ground (height above ground at most 5 ft over the aircraft's resting height, its raised rest while it has one, that 5 ft being the contact exit height, or at most 5 ft raw while it has neither; for a hovering type, at most 16 ft raw, `HOVER_MAX_REST_METERS`, since vNAS is as silent for a still hover) and its last step is under `STOPPED_SPEED_KTS` (2 kt), and either the step before it or its speed over `VNAS_STOP_WINDOW_MS` (3 s) is too.

A sample without a height is never held. A step here runs between samples at least `REPEAT_DELIVERY_MAX_MS` (0.9 s) apart, so copies of one sample never read as a stop.

Speeds are measured between vNAS samples, never taken from the reported groundspeed. The newest observation, if stopped, is held through the silence: no extrapolation, groundspeed 0, no ground track, vertical rate 0.

The display-delay statistics read the receive intervals between consecutive on-time (not late) samples.

Such an interval counts toward the display-delay statistics (`calculateObservationIntervals`, `carriesCadence`) only when both its samples are from one source, it is at most `VNAS_PREFERENCE_THRESHOLD_MS` (30 s), and it is at most `CADENCE_ANY_MOTION_MAX_MS` (3 s) or the aircraft moved across it: at least `STOPPED_SPEED_KTS` (2 kt) for vNAS and the other sources, `VATSIM_MOVING_MIN_SPEED_KTS` (5 kt) for two VATSIM reports, measured from the two positions and never from a reported groundspeed.

An interval between two sources never counts, and only the still intervals below depend on the aircraft's type or height. So a line-up wait, a stop the stop test misses, a keyboard stop, a crawl, a hold-short or stale VATSIM reports of a parked aircraft neither raise the delay toward its cap nor play the takeoff roll fast.

While the newest sample of the drawn list is stopped (`isNewestStill`), an interval between two vNAS samples it stood still across, up to 30 s, counts as `VNAS_CADENCE_MS` (1 s) whatever its length, since a parked aircraft's samples come at irregular gaps, and the measured target floors at that plus `DYNAMIC_DELAY_JITTER_BUFFER_MS` (about 1.15 s).

It stood still across two vNAS samples when they are less far apart than `STOPPED_SPEED_KTS` covers in the time between them or in `VNAS_STOP_WINDOW_MS`, whichever is shorter (`isStillVnasInterval`), so about 3 m at most: a slow taxi across a long gap does not read as parked. A hovering type's height must be level too, since climbing straight up is moving.

Stopped here means a stopped sample, or on the ground with a trailing run of still vNAS steps, however far apart in time, spanning at least `VNAS_STOP_WINDOW_MS`.

Once display time has reached where the aircraft came to rest (`stillRunStartAt`), the delay falls at `DYNAMIC_DELAY_STOPPED_DECREASE_RATE` instead of `DYNAMIC_DELAY_MAX_DECREASE_RATE` (100 ms/s), and at once when every counted interval was a still one. With no interval counting, the target delay stays at its last value, or at the source delay from first sight.

**From one bracket to the next.** Each time display time passes a sample, or a report's arrival prunes the oldest one, the way to the later sample starts anew (`restartReason`). Its start place and start time have to belong together, or the aircraft stands still for a frame or jumps.
A live aircraft starts where the last frame drew it, at the display time of that frame and at most this frame's own time back (`lastDrawnDisplayTime`), so a lag goes on closing evenly; one that stood exactly at a sample leaves it no earlier than that sample's time.

With an imported file open, an aircraft that was on its way to exactly the bracket's earlier sample starts at that sample (`arrivesAtBefore`). After a gap of over 250 ms between two frames (`LAST_DRAWN_TIME_MAX_GAP_MS`), or without a frame before, it starts now, and so stands for that one frame: a way begun long before a sample would be travelled at the wrong speed.

When vNAS resumes, the bracket from the stopped sample to the first later one holds the aircraft where it was drawn (its stopped spot, or where VATSIM showed it during the silence) and moves it to that sample, when that is on time, only over the last `VNAS_CADENCE_MS` (1 s) before it, in position, height above ground, heading and track (`bracketFraction`, `rampStartDisplayTime`, `reconciliationFraction` in `stores/timeline/frameClock.ts`).

While held it reports groundspeed 0, no track and vertical rate 0, as the parked hold does. After 30 s of vNAS silence the timeline draws the mixed list (every source, late reports left out), where a hovering type may keep its height (above).

A moving vNAS aircraft that goes quiet is extrapolated or, when taxiing, slowed to a stand (below); VATSIM and RealTraffic aircraft extrapolate (a slow one with a single report waits at it: "One report left", below). `tests/motion/` covers it (`vnasSilence`, `parkedVnas`).

**Late samples after a stop.** A stopped vNAS aircraft whose next sample comes late, whose hold begins or ends, or that VATSIM drew meanwhile eases in heading and height straight to the later sample (`HoldGap.toLater`, `openLaterGap` in `utils/aircraft/reportEase.ts`). The ease waits while the bracket is held, turns at most 12 degrees a second, climbs or descends at most 4,000 ft/min and a new one takes at least 1 s. Carried onto the next sample, it closes no sooner than that sample.

A height more than 100 ft off is drawn there at once, and a sample more than 150 m away gets no ease. After a VATSIM report or with another gap still open, either case closes as under "Gaps between two reports" below.

The height above ground eases from its own last drawn value (`lastDrawnHeightM` in the delay state), and goes with the gap when a drop hold, a report or a plain bracket takes it over.

**Taxiing vNAS aircraft whose samples end.** A taxiing aircraft that goes quiet may have stopped without sending a still sample. Past its last sample it moves on for `SAMPLES_END_GRACE_MS` (1 s), slows over `SAMPLES_END_RAMP_MS` (3 s) and stands (`motionPastSample` in `stores/timeline/motionPastSamples.ts`; `utils/aircraft/samplesEnd.ts`). It reports the falling speed, then groundspeed 0, no track and vertical rate 0, with its heading unchanged.

It applies to a vNAS sample at resting height (the height test above), carried under `SAMPLES_END_MAX_SPEED_KTS` (30 kt) and not on a takeoff roll. The carried speed is the slower of the stored groundspeed and the last step. The stored one is used alone when a step is missing, or when the last step is over `SAMPLES_END_MAX_STEP_DROP_KTS` (10 kt) slower than the one before, read as a late repeat. Under `STOPPED_SPEED_KTS` the aircraft is held at its last sample.

The takeoff roll test compares the stored speed with that of the newest vNAS sample 3 to 6 s earlier, taken as 0 when vNAS was silent then or that sample was the first after `SPEED_GAP_MS` or more. A roll has gained `SAMPLES_END_MAX_GAIN_KTS` (4 kt) or more and its last step is faster than its stored speed. A roll, a faster or airborne aircraft, and one with no vNAS sample 3 s earlier are extrapolated at the stored speed for up to 30 s (`tests/motion/samplesEnd.test.ts`).

**Pruning.** `pruneStaleAircraft` removes an aircraft 30 s (`AIRCRAFT_TIMEOUT`) after its last stored data. An aircraft VATSIM still lists is kept longer: a VATSIM report observed no later than the newest stored sample is not stored (`isStaleVatsimReport`), but sets `lastListedAt`. While that is under 30 s old, a stopped aircraft (`isNewestStopped`) stays, and any other stays up to `LISTED_AIRCRAFT_TIMEOUT_MS` (60 s), long enough for VATSIM's next newer report (`survivesPrune`).

Within a timeline, adding a sample drops those observed more than 5 minutes (`MAX_OBSERVATION_AGE_MS`) before it was received; where that leaves fewer than two, the two received last stay (`pruneObservations` in `stores/pruneObservations.ts`). What is pruned goes to the kept samples ("What a saved file or a buffer replay holds of a dropped aircraft", below), except in an inset.

**Display time across source changes and drops.** Display time is anchored to the oldest on-time sample of the stored drawn list (`oldestOnTimeSample`; observed time plus the time since its receipt, less the delay); `displayAnchorOffsetMs` is display time less the frame's time.

A mixed list leaves out every other source's late report (`withoutLateReports`: one received after a vNAS sample observed later than it), so a late report never moves a vNAS aircraft's display time back (a VATSIM one like that is not even stored, above).

In live playback a backward change of the offset (a vNAS drop, the silence switch to VATSIM, a prune) is carried: display time runs at `DISPLAY_TIME_MIN_RATE` (half speed) or faster until the new lag is reached (`carriedAnchorOffset`), and a forward change is instant.

Buffer replay draws with the live delay state untouched (frozen delay, carried offset, hold, last drawn position and height above ground). An instant replay takes each aircraft's display time from its lag track instead (below), and every frame of it starts from the bracket (`bracketPriorFrame`). The first live frame after it is a seek for every aircraft (`resumesLive`): each is drawn at its live position and heading, or a drop hold's point, at once.

The LIVE button (`goLive`) clears drawn positions and reconciliation, as a replay seek or step does; pressed in live it changes nothing. Replay and diagnostic exports carry only the delay, its target, interval history and bump, none of the live-only fields.

**Live updates during a buffer replay.** The timelines do not change while a buffer replay is watched: `addObservation` and `addObservationBatch` broadcast each update to insets and remote browsers as it arrives and hold it in `stores/heldUpdates.ts` (`keptForLater`). Each aircraft's held updates stay within the replay buffer's duration plus `KEPT_SAMPLES_MARGIN_MS` of its newest, never less than `MAX_OBSERVATION_AGE_MS`, except that two stay whatever their age.

`removeAircraft` during a buffer replay holds the removal in the same order (`holdRemoval`), and with an imported file open is ignored.

When `goLive` leaves a buffer replay, `releaseHeldUpdates` applies what is held, without broadcasting the updates again, and prunes stale aircraft at once. On the first frame after the replay, aircraft that only the replay drew are taken out (`removeReplayOnlyEntries` in `interpolation/playbackMode.ts`). `clear` discards everything held. While an imported file is open, live updates are refused: neither held nor broadcast.

**A source drop during a buffer replay.** `dropSourceObservations` settles at once whom it takes and their VATSIM seeds (`findDrops`). `applySourceDrops` sends the drops on to insets (`docs/inset-architecture.md`, "Source Drops") and remote browsers (`docs/remote-sockets.md`, "Source Drops"), and holds them among the updates in the order they came (`holdDrops`).

On the return to live, `releaseHeldUpdates` works in rounds (`takeHeldRounds`): each aircraft's updates up to its next drop or removal, then those drops (`applyDrops`) and removals (`removeTimelines`). Updates the live limits would take out again by the end go straight to the kept samples (`takeOlderUpdates` in `stores/olderUpdates.ts`).

Each drop counts from its own time, so a drop hold still ends 30 s after the drop, and a recorded run ends at it. Removals are announced once, at the end, only for aircraft that did not come back. With an imported file open a drop is ignored.

**vNAS drop hold.** When the vNAS feed is dropped for an aircraft whose VATSIM pilot record is older (by observed time) than where it is drawn, the aircraft is held there instead of moving back to the record (`DropHold` in `DynamicDelayState`, from `dropHoldPoint`; `TimelineInterpolationResult.heldAtDrop`): the point is drawn first, display time freezes at the last drawn time while nothing newer is drawn, and the hold ends when a VATSIM report newer than the point is reached or 30 s (`VNAS_PREFERENCE_THRESHOLD_MS`) after the drop. A hold is never stored in the timeline and does not bump the delay.

**Host clock against VATSIM's.** A drop hold compares a time on the host's clock with VATSIM's ("Sample clocks" above), and the skew between them stands. A host clock ahead only lengthens a hold, which still ends within 30 s of the drop. Behind by more than the pilot record's age, no hold forms, and the aircraft steps back by at most the travel of that skew.

**What a saved file or a buffer replay holds of a dropped aircraft.** `stores/droppedSamples.ts` keeps what left a live timeline: what the live limits prune, what a source drop strips, and every removed aircraft with the end it was removed at.

It is kept for the replay buffer's duration plus `KEPT_SAMPLES_MARGIN_MS` (`keptLimit`), untrimmed outside live playback; `clear` empties it. An inset, which opens no replay, keeps no pruned samples, and limits what source drops stripped to `MAX_OBSERVATION_AGE_MS`.

`getRecordedTimelines` merges it with the live timelines into one recorded list per aircraft, in stretches, one per presence (`stretchesOf` in `stores/recordedObservations.ts`). It leaves out other sources' late reports and those inside a vNAS run. With an imported file open it gives the file's timelines. A buffer replay draws from it (`drawnTimelines`). No live frame reads it.

The merged map is kept until the timelines map or `droppedRevision()` changes; a prune, `goLive` from a replay (`releaseHeldUpdates`) and `clear` let it go. It holds copies of the samples, since stop decisions are cached per sample.

A replay export writes the recorded lists, from the buffer's duration plus `KEPT_SAMPLES_MARGIN_MS` before the newest sample received (`savedFrom`, `samplesFrom`); an open file is saved as loaded. A diagnostic package writes each live timeline as it is, or for one a source drop took samples from its recorded list, limited to `MAX_OBSERVATION_AGE_MS`, and the aircraft removed within that time.

**When an instant replay draws an aircraft.** A live frame writes down how far display time lay behind now (`noteLag` in `stores/displayLagLog.ts`; not in an inset), and each recorded timeline carries a lag track made from that log (`lagTrackOf` in `stores/displayOffsets.ts`). A simple model of each source's lag fills only the stretches live did not draw.

`frameTiming` reads the track in place of the anchor sample and the display delay. An aircraft is absent before its stretch's first sample was received, and one first seen moving until its second report (`isAbsentFromRecording`, `isBeforeSecondReport`).

The last sample of an ended run carries `sourceEnd { at, gone }`: `at` is when the run ended, later than the sample for an aircraft that stood, and `gone` says the aircraft was removed with it.

Import marks a timeline with a `sourceEnd`, or with vNAS and another source, `drawnWhole` (in memory only; `importedPlayback`), as is every recorded one a buffer replay draws. It is drawn from all its samples, without the 30 s preference for vNAS, so it follows its vNAS track to the drop and then goes to the first VATSIM report.

A gone aircraft is not drawn past `at` (`isAbsentFromRecording`). One that came back reappears at its next sample: the bracket up to it holds the earlier one. A file without the mark plays as any other recording, and the file version is the same with or without it.

**Easing to a new report.** On a live frame, when the report an aircraft is extrapolated from changes, it starts where it was drawn and closes the gap at a constant rate on top of its motion (`utils/aircraft/reportEase.ts`; `drawFromReport` in `stores/timeline/reportDrawing.ts`): a vNAS aircraft moving onto its next VATSIM report does not jump.

A frame that comes more than `DROP_CONTACT_SEEK_MS` (2 s) before or after the last one, or the first back from buffer replay, is a seek: no gap opens, an open one closes at once, and the aircraft is drawn without it.

The horizontal gap closes at `REPORT_EASE_SPEED_SHARE` (a quarter) of the report's speed, taken as at least `REPORT_EASE_MIN_SPEED_MPS` (10 m/s), over 3 to 15 s (`REPORT_EASE_MIN_MS`, `REPORT_EASE_MAX_MS`). Height and heading close over that time or longer.

Height closes at no more than 4,000 ft/min (`REPORT_EASE_MAX_CLIMB_MPS`). Heading turns at no more than 630 (`REPORT_EASE_TURN_DEG_KT_PER_S`) divided by the report's knots, in degrees a second, never under 3 or over 12 (`turnLimitDegPerS`).

A gap over `REPORT_REDRAW_GAP_MS` (15 s of flight), with more than `REPORT_REDRAW_BEHIND_MS` (7.5 s of flight) of it behind the aircraft, or over 3,000 ft of height (`REPORT_REDRAW_HEIGHT_M`) is not closed: the aircraft is redrawn at the report.

**Gaps between two reports.** Where display time is between two samples after extrapolation, as when a new report is ahead of it, the position reconciles as in any bracket, and heading and height close on the bracket's own: heading over `REPORT_EASE_MIN_MS`, height by the later sample, each longer by its limit. A bracket held until its last cadence closes them on the later sample instead, as after a late one (above).

What is still open carries on into later brackets with the time it has left. A height gap over 3,000 ft draws the bracket's height at once while the heading eases (`openedBracketGap`, `withHeightRedrawn`).

**Gaps while parked or held.** An aircraft that parks (the parked-silence hold, above) goes on closing its heading and height onto the stopped sample's, reporting groundspeed 0, no track and vertical rate 0 (`parkedReconciliation`).

An aircraft that parks straight after a report opens a gap in heading and height onto the stopped sample. Over 3,000 ft it is redrawn at the sample's height, except during a drop hold's release. One that parks on its way to another sample, as VATSIM draws it between two reports, eases to the stopped one as to a late sample, with the same limits.

A drop hold's point takes the height above ground last drawn, if any. A drop hold that starts on a point the aircraft has not reached closes the height onto that point by the point's time, or longer at no more than 4,000 ft/min, whatever drew the aircraft before, and drops an open heading gap (`holdEaseFrom`, `heldHeightGap`).

When the earlier sample of a bracket is replaced under a gap with a height part, as when a hold expires before its next report, the height opens anew from where the aircraft was drawn (`withBracketGap`).

An expired drop hold's release is the same ease, over `DROP_HOLD_RELEASE_MS` (15 s). Neither it nor a gap opened while it is still closing has a redraw limit. A bracket never carries on an extrapolation's reconciliation: it starts a new one from where the aircraft was drawn. `tests/motion/reportEase.test.ts` covers this and the single report below.

**One report left.** An aircraft first seen with a single moving report is not drawn until it has a second, but one drawn in the frame before stays drawn when a vNAS drop leaves it one (the draw gate in `useAircraftInterpolation.ts`). At 30 kt (`SAMPLES_END_MAX_SPEED_KTS`) and over, the airborne included, it flies up to and on from that report.

Under 30 kt, a live VATSIM or RealTraffic aircraft with one report, or with display time not yet at its report, eases to the report and stands there (`waitsAtReport`); once there it reports groundspeed 0, no track and vertical rate 0 until the next report.

`useAircraftModels.ts` feeds `inContact` and the data-source time to `updateGearAnimation` (`utils/gearAnimationController.ts`; inputs typed in `types/gear.ts`). In contact the gear is down. After contact ends, the gear retracts on positive climb once the aircraft has been out of contact 2 s of data time, over 8 s with an ease-out; that retract fires once per contact, after which the gear holds and extends only when descending below 2000 ft. The 150 ft climb rule takes over once the aircraft passes 150 ft out of contact or after a backward seek in replay. An aircraft not in contact since it was drawn (an airborne spawn, a go-around without touchdown) uses the 150 ft rule. `tests/motion/` covers it (`contact`, `gearRule`, `heightAboveGround`, `heightlessVnas`, `restingHeight`).

Right after the gear, `useAircraftModels.ts` feeds `updateSurfaceAnimation` (`utils/surfaceAnimationController.ts`) and applies the pose with `applySurfaceAnimation` (`gearAnimationController.ts`), for FSLTL/AIG models only. The controller runs on the data-source time of the frame (`aircraft.timestamp`), so a paused replay stops the wheels and holds a reverser mid-travel; the gear's own transition stays on the wall clock.

`surfaceFrameFor` builds the controller's frame from the aircraft state alone (its data time, `isReplay` and contact inputs), so the replay flag always matches the frame's data. A source with a height above ground (vNAS) uses the shared `inContact`. A source without one (VATSIM, RealTraffic) is in contact when the shared contact holds and either the blend weight did not come from the landing blend (`InterpolatedAircraftState.groundBlendDescending` false: the departure blend or the ground cases) or the aircraft is drawn fully on the terrain (`isDrawnOnTerrain` in `utils/aircraft/drawnContact.ts`, which the phase detector also reads: a weight of `DRAWN_ON_TERRAIN_BLEND_WEIGHT`, 0.99, or more). The landing case needs the stricter weight because the shared contact passes about 30 m up on a landing; the other cases do not, because on the rollout and taxi the weight falls below 0.99 whenever the reported altitude sits more than about 5 m above the sampled terrain.

Above 60 kt a source without a height is out of surface contact while it reports itself airborne in two consecutive samples (`InterpolatedAircraftState.reportedAirborne`, from RealTraffic's ground flag), so a low pass turns no wheel and deploys nothing, and one wrong sample changes nothing. At 60 kt or less the flag is not trusted, since some transponders report airborne while taxiing.

The rule keeps no state between frames, so first sight and a seek onto a rollout or taxi keep contact. The gear keeps the shared contact.

Spoilers deploy at a touchdown above 60 kt (`SURFACE_DEPLOY_MIN_GROUNDSPEED_KTS`) on every landing and stay out through the rollout. Reversers deploy 1.5 s after touchdown while the aircraft is above 60 kt and decelerating, and latch out until the rollout ends. Deceleration is the groundspeed change over a window of at least 0.5 s of data time (`SURFACE_DECELERATION_WINDOW_SECONDS`) measured by the controller itself, so it holds at low frame rates and in fast replay.

The rollout ends at 60 kt or when the groundspeed rises 10 kt above its minimum since touchdown (a touch-and-go). A touchdown is a contact after at least 2 s out of contact, so a contact flicker is not a second one. Wheels spin at groundspeed over a radius set by the type's wingspan (`wheelRadiusForWingspan`), backwards in a pushback, and coast linearly to zero over 5 s after liftoff. The pushback rule (`isPushingBack`, `utils/aircraft/pushback.ts`) is shared with the phase detector.

A seek snaps the spoilers and reversers to their targets and keeps the wheel phase. A step back in data time is a seek; so is a step forward of more than 5 s (`SURFACE_SEEK_SECONDS`) in replay, and a switch between replay and live; live, a longer forward gap just continues.

After a seek, or on first sight, an aircraft in contact deploys nothing for that rollout; one first seen out of contact is armed, so its next contact is a touchdown. `tests/motion/` covers it (`surfaceRule`, `surfaceScenario`, `surfaceClips`, `surfaceClipPlayback`).

### Weather Data Flow

```
Aviation Weather API (METAR)
    ↓ [fetch every 5 minutes]
metarService (services/MetarService.ts): fetchMetar, fetchNearestMetar, fetchNearestMetars
    │  present weather, wind, obscuration kind, sky obscuration (VV) and the CB and TCU suffix of a cloud group are read from the raw report, and visibility from the API's visib field ("6+" and "10+" read as 10 SM), by utils/metarParser.ts
    ↓
weatherStore (stores/weatherStore.ts): fetchWeather, fetchNearestWeather, fetchInterpolatedWeather
    ├─ currentMetar (visibility in statute miles) or interpolatedWeather (obscuration and sky obscuration from the nearest station)
    ├─ fogDensity
    ├─ cloudLayers: Array<{altitude (meters AGL), coverage, type, convective (CB, TCU or null)}>
    │      between stations, one layer per altitude band; a CB or TCU band (`bandConvective`) is a storm layer plus a layer of the others (`bandLayers`)
    ├─ precipitation (types, hasThunderstorm)
    └─ wind (between stations interpolated; variable only when every station with wind reports variable)
         ↓
         ├──→ useCesiumWeather
         │      └─ Applies fog density to Cesium scene (tuned from METAR visibility only while the stage draws no fog; otherwise held at Cesium's clear-weather values so terrain is not fogged twice)
         │
         ├──→ useCesiumWeatherStages
         │      ├─ Post-process stage drawing clouds and fog against scene depth at the Low/Medium/High quality preset, the clouds drifting with the wind (also in insets, which pick a preset by size; nothing in top-down, nor in a view with no logarithmic depth buffer, which shows only the globe's distance fog), and a thunderstorm's lightning (an inset draws the main window's flashes)
         │      └─ Also draws the ground wet in and after rain (useGroundWetness; not in insets or at Low quality)
         │
         ├──→ useCesiumPrecipitation
         │      └─ Rain and snow, with the wind, hidden behind the scene depth, as many drops and flakes as the weather quality preset draws, fewer in a smaller inset (not top-down)
         │      └─ Also draws rain droplets on the tower cab glass while the camera is in the cab (hooks/weather/cabGlass.ts; not in insets or at Low quality)
         │
         └──→ useDatablockWeather
                └─ Datablock weather visibility culling (utils/weatherVisibility.ts, off with weather effects off; the distance cull follows the fog the weather stage draws now, from utils/drawnFog.ts; the cloud cull follows showClouds and never applies in top-down)
```

The stage's fog density follows the reported visibility alone; its colour by day follows the obscuration kind (`stageFogTint`, `WEATHER_STAGE_FOG_TINTS`; none draws the `fog` grey).

`ViewWeatherLight` (`utils/weatherLight.ts`) works out the stage's light once a frame from the sun's height, the clouds' cover (`greatestCover`) and the sky's table; the shaders only mix its colours toward and away from the sun by where a pixel looks (`sunFacing`).

The fog keeps its tint by day. At a lower sun each channel changes as the haze's light does (`writeHazeLight`): away from the sun by the haze's own, toward it by a softened, half-grey share (`fogTowardLinear`). The fog's cover, 1 with the sky obscured, turns that light grey.

Cloud light takes `u_cloudLitToward`, `u_cloudLitAway` and `u_cloudShade` from `SKY_ROWS` at the sun's height (`writeCloudColours`). The shader adds a phase by the angle to the sun and three octaves for multiple scattering, with no further texture read, and rolls bright light off instead of clipping; every quality preset gets these.

The shadow side turns to the fog's colour of the hour under heavy cover, without its tint (`u_fogGreyToward`, `u_fogGreyAway`), and with its tint as far as visibility is low (`shadowColor`).

A weather step eases the tint and cover with the density and height over `WEATHER_STAGE_FOG_EASE_MS` (`nextFogEase`, `easedFog`); tint and cover apply at once while no density is shown, and switching the clouds applies the cover at once.

`lightLevel` (`utils/naturalLight.ts`) is the one measure of daylight; `weatherLevel` makes of it the level that rain, snow, wet ground and lightning flashes go by, 1 by day under any cover. Under cover, clouds and fog get darker from dusk on and by day look as under a clear sky. With Globe Lighting off all of it is drawn as by day.

Rain wets the ground; snow and ice pellets do not. `nextGroundWetness` (utils/groundWetness.ts) ramps the wetness by real elapsed time, a minimised window's included, towards what the rain rate keeps up (`WETTING_S`, `DRYING_S`); the first weather of a place applies at once.

Another airport's ground is dry until its weather comes, and leaving an airport keeps the ground. A camera jump without an airport holds it until the next weather, and a cleared weather store dries it by the ramp.

### Settings Persistence Flow

**Local Settings (graphics, UI preferences - per browser/device):**
```
User changes setting in SettingsDrawer
    ↓
settingsStore updaters (updateGraphicsSettings, updateUISettings, ...)
    ↓ [Zustand persist middleware]
localStorage.setItem('settings-store', ...)
    ↓ [on page reload]
localStorage.getItem('settings-store')
    ↓
settingsStore (rehydrated)
    ↓
Hooks observe changes via useSettingsStore()
    ↓
Apply settings to Cesium/Babylon
```

**Which page writes:** `settingsStore` (`settings-store`), `viewportStore` (`viewport-store`) and `aircraftFilterStore` (`aircraft-filter-store`) persist through `pageStorage` (`utils/tauriApi.ts`). An inset shares `localStorage` with the main window, so there `pageStorage` reads and never writes.

`viewport-store` holds each airport's views, insets, defaults, bookmarks and label position, the orbit settings and the current airport. The main page starts with no current airport (`currentAirportIcao` is null until one is picked), so picking one saves nothing over the last airport's views; an inset keeps the stored airport, which it reads its label position by.

**Quality levels:** `QUALITY_LEVELS` (`constants/qualityLevels.ts`) holds every value the Low, Medium, High and Ultra levels set, the 3D Buildings setting (`cesium.buildings3D`) included; the maximum frame rates, the replay length, the inset buildings switch and the cab-from-outside switch belong to no level. No level sets `buildings3D` to `cab`, so that value reads as `custom`.

The shown level is not stored: `matchQualityLevel` (`utils/qualityLevel.ts`) compares the settings with each level and reads `custom` when none matches.

What is stored is `chosenQualityLevel`, the level a setting is compared with to tell whether it was changed: applying a level or a device preset writes it, never as Custom, and changing a single setting or picking `custom` leaves it. A stored state without it gets the level its values match, else the device's default level (`migrateChosenQualityLevel`).

`applyQualityLevel` writes a level, first keeping a Custom set as the persisted `customQuality`, which picking `custom` writes back. Export leaves `customQuality` and `chosenQualityLevel` out. Import does not touch `customQuality`, and writes `chosenQualityLevel` when the settings then match a level (`withImportedLevel`). A reset clears `customQuality` and sets `chosenQualityLevel` to the default level.

`GraphicsQualitySelect`, at the top of the Scene page, shows the matched level and calls `applyQualityLevel`.

**Level costs:** on an RTX 4090 at 1080p in tower view, a frame took 8.9 ms at High, 11.6 ms at Ultra and 42.6 ms with everything at its highest. Outlines are off at every level for their GPU cost, and HDR because its cost is unmeasured and it can band. A later setting that changes drawing cost, such as a render resolution, joins `QUALITY_LEVELS`.

**Device presets:** `SETTINGS_PRESETS` in `constants/qualityLevels.ts` gives each device class a quality level and a replay length (`deviceSettingsPreset`: desktop without touch, High; `ipad` for every iPad and any other touch device not classed `mobile`, Medium; `mobile` for phones, Android tablets and low-end touch devices other than iPads, Low).

`applyPreset` writes both through `presetApplied` (`utils/devicePreset.ts`), leaving `cesium.buildings3D` as it was, writes the preset's level to `chosenQualityLevel`, and keeps a Custom set as `applyQualityLevel` does.

`DeviceOptimizationPrompt` offers a touch device's browser its preset, listing what it sets (`presetChangesList`). When its delay ends, `devicePromptChoice` shows it only if `presetWouldChange`; in the desktop app, or when nothing would change, it sets `deviceOptimizationPromptDismissed` without showing, so `TouchOnboarding`, which waits on that flag, follows.

A new or reset install takes `defaultSettingsPreset` (desktop in the desktop app, else the device's preset): its level (`defaultQualityLevel`), 3D Buildings setting included, and its replay length, with that level as `chosenQualityLevel`. The device's preset is read once per page (`DEVICE_PRESET`), so a window that crosses a width limit keeps the same defaults.

`DEFAULT_SETTINGS` is what migrations and import merge over, so an existing user keeps their values; a migration that adds building detail or weather quality takes them from the same level (`defaultBuildingEffects`, `defaultWeatherQuality`). Outside the desktop app, `storeFirstDefaults` writes a new install's defaults to `localStorage` at once, so they do not change between visits.

**Migrations:** `MIGRATIONS` in `settingsStore.ts` is the ordered table of named migration functions; a stored state older than an entry's version runs it, and `repairSettings` runs last, filling missing fields from the defaults and replacing a `weather.stageQuality` that is no preset with `defaultWeatherQuality` and a `cesium.buildings3D` that is none of its values with the default.

`importSettings`, which brings in the Electron version's settings (`MigrationService`), does the same for an imported weather quality. An older `show3DBuildings` switch, stored, kept for Custom or imported, is turned into `cesium.buildings3D` by `withBuildings3D` (`utils/buildings3D.ts`).

The older `aircraftShadowsOnly` switch becomes its opposite, `graphics.buildingShadows`, through `utils/buildingShadows.ts` (`withBuildingShadows`; an imported value that is neither on nor off takes the default). A stored state whose switch was on gets `buildingShadows` on only where a quality level then matches.

**Settings files:** `ExportImportService` writes a version 3 file holding only what was ticked: device settings in `localSettings`, shared ones in `globalSettings`, per-airport data in `airports`. The version stays 3 because the registry decides only which paths are written, not the layout, so version 3 files already saved keep importing. `settingsFileContents.ts` reads versions 1 to 3 into the current stores' paths.

The export and import trees come from `settingsGroups` (`settingsFileLeaves.ts`): each drawer category's sections, from the registry's `fileKeys`, then the values with no row (`unregisteredSettings.ts`). A file holds the ticked settings shared with remote browsers as well as the device's own, so a backup carries what the user set.

Settings marked `'machine'` (the rendering backend, the YAAT Local server URL, the server settings) are in no file, because they fit one PC's hardware and network. Keys and tokens are in no file either, so that a file can be passed on.

An import never writes `server.allowNonLocalClients`: a file must not be able to open the server to devices outside the local network.

`importTickedSettings` (`settingsImport.ts`) writes only the ticked values the file holds, each checked first; an invalid one is left out and counted, and a shared one that cannot be saved is put back. The traffic source stays as it is when the file asks for RealTraffic and there is no license key.

`airportParts.ts` imports the ticked parts of every airport in the file, each checked by `airportChecks.ts`. Nothing is imported until the shared settings have loaded.

The scenery answers, `ui.sceneryBannerDismissed` and `ui.sceneryAnnounced`, stay on the device: no file holds them, and a reset and an import both keep them (`keepingSceneryAnswers`), since they record what this device's user was asked.

**When the settings file cannot be read at start:** `initializeGlobalSettings` resolves only after a good read, so nothing after the first loading step runs. Until then `saveSettings` writes nothing, no migration runs, and `LoadingScreen` shows `SettingsFailureCard`: Retry, and for a damaged file on the desktop "Start over with defaults".

The host tells the two causes apart (`SettingsReadError` in `settings.rs`: `unavailable` or `damaged`); a remote browser only learns that the read failed. After a good read nothing stops the start: a listener or migration that throws is logged.

A one-time migration out of the page's storage runs only if it can record that it ran; otherwise it would put old values over newer ones at every start.

**Display and MSFS model migrations:** `applyDisplayMigration` and `applyMsfsMigration` in `globalSettingsStore.ts` run once per page, on the desktop. A migration with something to save marks itself `retry` before the save and `true` after a successful one, and does not run if page storage refuses the `retry` mark. A `retry` mark runs it again at the next start, unless a later successful save from `saveSettings`, or the MSFS migration's save, completes it first.

A page with the viewport migration's mark and no mark of a migration's own counts as migrated. Neither the start's automatic repair nor the Repair button (both `repairSettingsMigration`) clears these marks. The repair recovers empty FSLTL paths from the page's `settings-store`, with the cache folder they name (when none is set) and its VMR files, in one write.

**Choosing a cache folder:** on the desktop `updateMsfsModels` scans a newly chosen folder and adds its VMR files to `msfsModels.vmrFiles`; the folder chosen last wins over a scan still running.

**Leader distance on disk:** `serialize_leader_distance` (`settings.rs`) writes a whole `display.leaderDistance` as a JSON integer, so a build that reads the field as an integer still reads the file.

**Global Settings (cesiumIonToken, FSLTL paths, bookmarks - shared across devices):**
```
Tauri Mode (Desktop):
  User changes Cesium token → globalSettingsStore.setCesiumIonToken()
      ↓
  globalSettingsApi.write() → Tauri command: write_global_settings
      ↓
  File write: global-settings.json (app data dir)
      ↓ [on next app start or remote client connect]
  File read: read_global_settings
      ↓
  globalSettingsStore initialized

Remote Mode (Browser):
  User changes Cesium token → globalSettingsStore.setCesiumIonToken()
      ↓
  HTTP POST: /api/global-settings
      ↓
  Host PC Tauri backend merges it (host-owned fields kept) into global-settings.json
      ↓ [HTTP response]
  Browser globalSettingsStore updates
```

#### Settings drawer shell

`SettingsDrawer.tsx`, mounted by `ControlsBar`, is docked at the right edge: an icon rail (`settings/DrawerRail.tsx`, whose `DRAWER_CATEGORIES` lists the categories) beside a search field (`settings/SearchField.tsx`), the "Show advanced" switch and "Changed" button (`settings/DrawerOptions.tsx`), and the body: the current category's page, search results or the changed settings.

The rail puts a dot on a category that holds a changed setting (`changedCategories` in `settings/changedFilter.ts`; About never has one). The header holds the restart button while a setting waits for a restart.

`settings/drawerRules.ts` holds the pure width and Escape rules, `settings/drawerHooks.ts` the focus, Escape, shortcut and resize handling.

- **Input:** the drawer is not on the modal stack. `useDrawerFocus` keeps `uiFeedbackStore.isSettingsFocused` true while a control in it has the focus, and `isInputBlocked()` includes it; the replay keys and the `.` command check it directly.
- **Escape:** `useDrawerEscape` listens in the capture phase and calls `preventDefault` when it closes the drawer, so `useCameraInput` does not also stop following. Only with the focus in the drawer does it also stop the key's propagation; from elsewhere an open search, menu or popover closes with the drawer.

  An element marked `data-owns-escape` (an inset's name field, the map credits' lightbox, a filled search field, which Escape clears) keeps the key while focused. Repeats of a held Escape do nothing, in the drawer and the camera.
- **Opening:** `settingsOpenRequested` makes `ControlsBar` open the drawer, and `useDrawerShortcut` focuses the rail (the search field while results or the changed settings are shown) and acknowledges.
- **Import and export:** the General page asks with `uiFeedbackStore.requestSettingsTransfer`; `ControlsBar` opens the import or export modal, acknowledges, and reports an import's outcome through `showSettingsTransferMessage`, which the page shows as a line.
- **Keyboard shortcuts:** the Camera & Input page asks with `uiFeedbackStore.requestOpenCheatsheet`; `App.tsx` opens `KeyboardCheatsheet` and acknowledges, and the sheet gives the focus back when it closes.
- **Restart:** a change to a `restart: true` setting raises no dialog; see "Settings waiting for a restart" below.
- **Replay and diagnostic files:** `useReplayFileImport` (`settings/panels/useReplayFileImport.ts`) opens them for the Storage & Replay and Developer panels. The timeline store's loaders (`loadImportedTimelines`, `loadReplaySnapshots`) sort each aircraft's samples by observed time, since an older recording can hold a late one where it arrived.

  Why a file could not be used goes to `uiFeedbackStore.fileImportMessages`, which the panel shows as a line, even if it was closed while the file was read.
- **Width:** stored per device as `ui.settingsDrawerWidth` (`settingsStore`) and clamped when drawn. While the drawer is open beside the scene, the `--drawer-w` token holds the drawn width, and a `settings-drawer-width` window event follows each change for code that reads the token. A drawer that fills the window hides the panels, tools and tips it would cover (`SettingsDrawer.css`).

#### Settings registry and rows

The rows of the Settings drawer ([plans/archive/settings-drawer.md](plans/archive/settings-drawer.md)) are built from a registry. `CategoryPage.tsx` draws the pages listed in `registry/pages.ts` (`REGISTRY_PAGES`: General, Connections, Traffic & Labels, Aircraft Models, Scene, Weather, Camera & Input, Storage & Replay and Developer).

About is a registry page (`registry/about.ts`, `settings/panels/AboutPanel.tsx`). A new setting goes into its category's registry file.

`components/UI/settings/registry/` has one file of titled sections per category, and `SETTINGS` in `index.ts` is the flat list. A section's `items` are settings and `PanelItem`s (hand-written components, such as `DiagnosticPanel`, listed so a search can find them), which `SETTINGS` leaves out. 

A panel marked `tauriOnly` is left out in a remote browser, as is a section with nothing left to show. A panel marked `unlabelled` has its label written above it in search results.

A panel's action button that can become unavailable, by its own press included, is `settings/ActionButton.tsx`, which stays focusable (`aria-disabled`) so the focus stays in the drawer. The MSFS model panels and the imagery provider run their actions through `runPanelAction` (`settings/panels/panelAction.ts`), so an error shows in the panel whose action failed.

The Connections panels save through `trySave` (same file), which shows "Could not save ..." and leaves the value due for another try.

A token or key is a panel, never a registry entry, so it stays out of settings files, reset and the Changed view; `registry/fileKeys.test.ts` ("names no key or token") pins that no entry writes one. The panel is a `SecretSaveRow` or the license panel around `SecretInput`: dots with Show and Hide, no reset, never counted as changed. `settings/trafficSource.ts` switches the traffic with the data source, and `settings/remoteServer.ts` starts and stops the server and syncs the tray.

An entry is made by `deviceSetting` (`settingsStore`, with an optional Main/Insets `pair` from `deviceInsetValue`) or `sharedSetting` (`globalSettingsStore`), with `get` written before `set` so that the compiler checks the setter and the control against the value's type.

Each entry names its `fileKeys`: the dotted paths under which a settings file holds it (a Main/Insets pair names the main view's first), or `'machine'` for a setting of one machine. The field is required, so that no new setting is left out of settings files by omission. `registry/fileKeys.test.ts` checks the paths against what the entry writes.

`SettingRow` draws one entry with the controls of `SettingControls.tsx`; `settingAccess.ts` reads and writes it, and reports a failed save. A row counts as changed against `referenceSettings`: the values at `chosenQualityLevel` (`settingsAtLevel`) for a device setting, `DEFAULT_GLOBAL_SETTINGS` for a shared one. Reset writes that value.

The `axes` control draws the Invert X and Invert Y switches of one `AxisInvertSettings` value, and `settingAccess.ts` compares it flag by flag. A row whose `dependsOn` is unmet is disabled with its `reason`, a fixed text or a function of the settings. In a remote browser, `shownRowState` draws a shared row read-only (`isReadOnly` in `pageRules.ts`).

`pageContent` (`pageRules.ts`) decides what a page shows. While `ui.showAdvancedSettings` (per device, off by default) is off, settings marked `advanced` are left out and counted by the "Show {n} advanced settings here" button at the page's end. A changed one stays shown, and `useKeptIds` (`changedHooks.ts`) keeps its row in view after a reset.

A page that shows more than two sections starts with a link to each (`SectionLinks` in `CategoryPage.tsx`); `goToSection` scrolls the section to the top of the page and focuses its title. Search results and the Changed view have no such links.

`SettingTags.tsx` holds the tags. A section title names the scope of most of its rows (`sectionScope`): All devices, This device, or in a remote browser Set on the host PC. A row of the other scope carries its own tag. Advanced rows carry Expert, and `restart` rows Needs restart.

#### Settings drawer search and filter

`drawerView.ts` holds what fills the drawer: typing shows search results, "Changed {n}" shows the changed settings, and choosing a category goes back to its page. `catalog` (`settingSearch.ts`) lists every setting and panel of the registry pages that this device has.

`searchSettings` needs every typed word to match the label, keywords, section, category or hint (a panel by label and keywords only), best first, with advanced matches listed apart. `ResultsPage.tsx` draws both views with live rows, grouped under a "Category / Section" link; in search results and the Changed view only shared rows carry a scope tag.

The link leads to the group's first item on its page, which `useDrawerPlace` scrolls to, focuses and highlights; an advanced item turns "Show advanced" on. The Changed view gives each group a Reset section button (`changedFilter.ts`), which skips settings only the host PC may change, and keeps a reset row until the view is left.

A slider with a `format` function writes its value with it, as Local Time does (`formatTimeHour`). `SegmentedControl` can mark one option `unavailable`, with its reason, as Graphics Quality does for Custom. `ActiveRendererPanel` (`settings/panels/`) shows the renderer that `performanceMonitor` reports, under Graphics Backend.

#### Settings waiting for a restart

`settings/restartWait.ts` lists the `restart: true` settings that differ from the value the running app started with, so a setting put back to that value stops waiting. While any waits, the drawer header has a "… waits for a restart. Restart now" button and each waiting row a line with "Restart now". Nothing waits in a remote browser or an inset frame.

The start values are taken when the module loads, the shared ones once `globalSettingsStore` has initialized. They are kept in session storage, so a reload of the page does not move them; a secret's start value is kept in memory only.

`restartNow` runs these steps, and a press while it runs joins it:

1. Sign RealTraffic out (`realTrafficStore.signOut`, waiting at most 3 s), then wait at most 10 s for running model-settings saves (`msfsUpdatesSaved`). Both repeat while a sign-out found a session, since the user can connect again during the wait. A late sign-out clears only the session it names (`RealTrafficService`).
2. Flush the pending camera and inset sync (`flushPendingGlobalSync`) and write the shared settings.
3. Call the host command `restart_app` (`restartApp` in `UpdateService.ts`, which the update notification uses too).

A save that does not finish, a failed write or a failed restart shows "Could not restart the app". RealTraffic is then signed in again in the background, only if it was signed out here, is still the chosen source and is still disconnected.

On the host (`src-tauri/src/lib.rs`), `restart_app` calls `request_restart`, not `restart`, so that `RunEvent::Exit` runs and the window-state plugin saves the window's place and size. On Windows it first sets `TC3D_PREVIOUS_APP_PID`.

The new app reads and removes that variable and waits up to 10 s for the old process to end before it sets up WebView2, which refuses to create a window while the old app runs. It drops an inherited `--use-angle` flag (`joined_webview2_args`), so the Graphics Backend setting decides.

### Official Scenery Store

`src-tauri/src/scenery/` is the host's store for official airport scenery, which is published as releases of `leftos/towercab-3d-scenery`, apart from app releases; [scenery-publishing.md](scenery-publishing.md) says how to publish one. The app sweeps it at start, before a window or an HTTP request can read it, mod discovery lists its installed airports, and the commands in `commands.rs` work on it. The desktop window's Official scenery page uses those commands.

`SceneryStore` is the root folder and the locks on it, and needs no key. A `Publisher` holds the public key that lists are signed with and a `ScenerySource`; `HttpSource` is the HTTPS client that implements the trait. A refresh, an install and a card take a `Publisher`. Nothing updates by itself.

**The list** is one file: a `minisign` signature followed by the JSON whose exact bytes it signs. The JSON holds the list's `release`, a counter of publications, and its `airports`, each with a `code`, `name`, `version`, `format`, `files` (`name`, `size`, `sha256`), for its picture a `card` (`size`, `sha256`) and, for an airport with a tower cab, a `cab` (`{}`, or `{author}`).

The signature is checked before the JSON is parsed, and the saved list is verified again every time it is read; a damaged one counts as none.

An airport's `version` is three numbers of up to four digits without leading zeros (`SceneryVersion` in `version.rs`), compared as numbers. A file is downloaded from `https://github.com/leftos/towercab-3d-scenery/releases/download/{ICAO}-v{version}/{file}`, with no prefix on the file's name.

`0.0.0` is the dev copy, which `scripts/scenery/dev-store.ts` puts in the store by hand: it is valid on disk, refused in a list and older than every listed version.

An airport's `format` says what it takes to draw its files, and this app draws format 1 (`DRAWN_FORMAT`). One with a higher format stays in the list, reported as `needsNewerApp`, and an install of it is refused; its `files` are not read at all, so a newer layout does not cost the app the rest of the list.

A fetch of the list that is not complete after `LIST_TIMEOUT` (30 s) is given up as `unavailable`. A fetched list is refused whole, and the saved one stays, when:
- it is larger than `MAX_LIST_BYTES`, or its signature is missing, legacy, made with another key or does not match the bytes;
- its JSON does not parse, or its release is lower than the saved list's (at an equal release the saved list is kept);
- an airport code is not three or four capitals or digits, or is listed twice, an airport's version is missing, malformed or `0.0.0`, or its format is zero;
- the files of an airport in a format the app draws are not exactly one `manifest.json` and at least one `.glb` named in lower-case letters, digits and hyphens, or a name is listed twice;
- a code or a read file's model name is a Windows device name, its size is zero or above `MAX_FILE_BYTES`, or its checksum is not lower-case hex SHA-256.

**Folders** under the root:

```
list.txt                     the last accepted list, whole, with its signature
files/{ICAO}/{version}/      one version of an airport
cards/{ICAO}-{sha256}.webp   the card picture of a listed airport, installed or not
```

The installed version of an airport is the highest version folder that holds a `manifest.json`, so finding it needs no network and no list. A folder whose name is not exactly a version is ignored and left alone. An install fetches the manifest last, as `manifest.json.part`, and renames it once every file has its listed size and SHA-256 and is flushed to disk. A failed install deletes its folder, and an older installed version stays.

Removing an airport deletes its manifests, oldest first, then its folders. The sweep keeps each airport's installed version and deletes other versions, empty airport folders, temporary files and superseded cards. A link or junction in place of a store folder is neither followed nor deleted.

**Cards:** an airport's picture for its card is `card.webp` in its release, a name the list does not give. A `card` that is malformed, larger than `MAX_CARD_BYTES` or without a valid checksum is logged and counts as none, and the list stays valid. It is read whatever the airport's `format`.

**Cab:** the publisher takes `cab` from the manifest's model with role `"cab"`, and `author` from that model (1 to 60 characters once trimmed, on one line). A malformed `cab` is logged by the host and counts as none, and the list stays valid. An unchanged airport keeps its published entry, so it gains a `cab` only with a raised version. The card says "Includes the tower cab", with ", by {author}" when named (`cabNote` in `utils/sceneryCards.ts`).

`scenery_card` answers the path of the picture the saved list names, which `sceneryCard` in `SceneryService.ts` turns into an asset address. When it is not on disk it is fetched into memory, never past its listed size, checked against size and SHA-256, and written through a `.part` file.

Only the sweep at start deletes cards, so a path once answered stays good until the app ends: a refresh deletes none, and removing an airport leaves its card. The sweep deletes `.part` files and the cards the saved list does not name. Without a list it can read and trust it keeps every whole card.

**Locks:** an install takes the one download lock, then its airport's lock; a removal takes its airport's lock alone, so it waits for no other airport's download. The list lock is held from before the list is fetched until it is saved, never together with the others. Each airport's card has a lock of its own, which only calls for that card wait for.

Finding the installed version and reading status take none, and neither does the sweep, which runs before anything else can write.

**Cancel:** a cancel is heard while an install waits for its turn and downloads, until just before the manifest is renamed; after that the version is installed. A cancelled install deletes its folder. Removing an airport cancels that airport's install first.

**Status** needs the disk alone, and counts the saved list as none without a key. It holds every airport that is listed or installed (`code`, `name`, `installedVersion`, `listedVersion`, `listedSize`, `updateAvailable`, `needsNewerApp`, `hasCard`, `cab`: `{author}` with `author` null when unnamed, or null without a cab), the queued and running `downloads`, and how `store` and `list` could be read: `ok`, `none` or `unreadable`.

An update is offered, and an install downloads, only when the listed version is higher than the installed one.

**Commands** (`commands.rs`) are `scenery_status`, `scenery_refresh`, `scenery_install` (which also updates), `scenery_cancel`, `scenery_remove` and `scenery_card`. A failure reaches the page as `{kind, message}`. A second install of an airport whose install is queued or running is refused as `alreadyDownloading`.

`PUBLIC_KEY` holds the key the lists are signed with; a build without one answers `notAvailable` to refresh, install and card.

**Events:** `scenery-changed` (`{code}`) is sent only when an install renamed a manifest or a removal deleted one. `scenery-progress` (`{code, progress, doneBytes, totalBytes}`) is sent every 5 percent of a download and at its end.

`scenery-download-ended` (`{code, error}`) is sent once for every install the host took on, after it has let go of it and before any `scenery-changed` of it. `error` is null when the listed version or a newer one is installed; a download that fails after its cancel ends as `cancelled`. A refused second install sends none.

Whenever `scenery-changed` is sent, browsers on the network are told too, over the presence socket (`docs/remote-sockets.md`, "Presence Tracking").

The commands are the desktop window's alone: no HTTP route runs them. The page calls them through `services/SceneryService.ts`, which also cancels an install the host does not know of yet, and in a remote browser fails every call as `notAvailable`.

**In the page:** `stores/sceneryStore.ts` owns the calls, so closing the screen changes no download. The app starts it and fetches the list at each start, and the Official scenery page fetches it again when the screen opens. The page is `components/UI/mods/OfficialSceneryPage.tsx`, its card and page states and its focus rule are in `utils/sceneryCards.ts`, and `hooks/useSceneryPictures.ts` gets the pictures.

**Offers** (desktop only): `components/UI/SceneryBanner.tsx` offers the selected airport's scenery and follows the download started there, `components/UI/ScenerySplash.tsx` tells of official scenery, and `AirportSelector` marks airports that have it listed or installed. What each shows is decided in `utils/sceneryOffers.ts` (`sceneryBannerView`, `scenerySplashDecision`, `hasOfficialScenery`).

`useSceneryOfferGate` (`isOfferClear`) holds back the banner and the splash until the first-start prompts are done, and while a modal, controls bar screen, the airport picker, a command input or the tower positioning wizard is open.

`ui.sceneryBannerDismissed` holds the airports answered "Don't ask again", and `ui.sceneryAnnounced` those the user has been told of (null until the first splash is decided). "Not now" on the banner is kept in memory until the app ends.

A status answer that an ended or changed install overtook is dropped and read again. An install this page asked for ends by its own call; any other, such as one found at the host after a reload, ends by `scenery-download-ended`.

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

### Tower Point and Saved Offsets

A tower position (`view3d` in a tower position file, or a scenery package's `cameraPosition`) is the point the tower's eye stands at. The bundled files take it from `scripts/shipping/data-generation/measured_tower_eyes.csv` where the airport has a row there, and from the FAA Digital Obstacle File elsewhere. A measured file also holds `view3d.viewOrigin`, the point that saved position offsets count from.

`resolveCameraPoint` (`utils/towerHeight.ts`) places the main view's camera: an untouched view (no offset on any axis) stands at the tower position, and a moved or saved one counts its offsets from the view origin (`offsetBase`, `utils/cameraGeometry.ts`), so correcting a tower position leaves it where it was. Without a view origin both count from the tower position. The first move of an untouched view starts from where it stands (`moveOffset`), so nothing jumps.

A topdown view ignores the height offset, and one centred on a 2D position or on a followed aircraft does not count from the tower (`towerOfOffsets`, `stores/viewportStore.ts`). Insets stand over the airport's centre at the view origin's height where there is one (`insetTowerHeight`).

A camera's `height`, and the store's `towerHeight`, are over the field elevation. A scenery camera may also give `heightAboveGround`, over the ground drawn at the scenery's `groundPlace` (its tower model, else its cab; a used cab-only package with a camera brings its own). `useTowerGround` (main view only) samples the terrain there, and again on each `terrainProviderChanged`, whether or not 3D buildings are drawn.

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
- Turns: with three or more insets and a main view that cannot keep up, at most two draw per main frame (utils/insetTurns.ts; [inset-architecture.md](inset-architecture.md), "Taking Turns")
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

## Hook Call Order (Critical!)

### CesiumViewer Component Initialization

```
CesiumViewer Component Mount
    │
    ├─ 1. useCesiumViewer(containerRef, viewportId, settings)
    │      ├─ Creates Cesium.Viewer instance
    │      ├─ Configures scene (lighting, fog, terrain)
    │      ├─ Initializes model pool (100 Cesium.Model primitives)
    │      ├─ Applies graphics settings live (useViewportGraphics; an HDR change rebuilds every draw command) and attaches or removes the outline stage (utils/silhouetteStage.ts)
    │      └─ Returns: { viewer, modelPoolRefs, silhouetteRefs }
    │
    ├─ 2. useTerrainQuality(viewer, terrainScreenSpaceError, tileCacheSize), both from resolveViewportGraphics (utils/viewportGraphics.ts)
    │      ├─ Keeps maximumScreenSpaceError and tileCacheSize at this viewport's values
    │      └─ Evicts tiles before a changed error takes effect; a change arriving meanwhile is applied when eviction ends
    │
    ├─ 2a. useTerrainFlattening({ viewer, currentAirportIcao, runways, enabled, blendDistance })
    │      ├─ Wraps each terrain provider once, when it arrives (getFlatteningTerrainProvider), and levels the vertices inside the airport's polygons as tiles arrive
    │      ├─ A levelled tile keeps its water mask ("The Sea")
    │      ├─ Builds the polygons again when the runways or the airport surface data arrive late
    │      ├─ Reloads the globe's tiles in place (reloadGlobeTiles) when the globe may hold tiles of another shape: the ground blinks out once and comes back; the disk cache is kept, and only the Clear Terrain Cache button empties it
    │      └─ Announces a changed ground by raising terrainProviderChanged with the same provider (announceGroundChange), so what stands on the ground samples it again
    │
    ├─ 3. useSunElevation(viewer) (sun from Cesium's clock, geodetic up), then useCesiumLighting(viewer, lightingSettings)
    │      ├─ Sun elevation is computed first and passed in as lightingSettings.sunElevationDeg (null until known)
    │      ├─ Configures sun position and lighting
    │      ├─ Sets up shadow maps (size, distance, darkness)
    │      ├─ The ground only receives shadows, casting none, and takes no depth bias: CesiumJS scales the bias with distance, which would cut the lower parts of far shadows away
    │      ├─ Shadow darkness comes from sunShadowDarkness (utils/shadowDarkness.ts), in an effect of its own that rebuilds nothing: a shadow takes away only the sun's own part of the light (sunShare), so it softens as the sun sinks or clouds come, and is none at the horizon or under an overcast. The Shadow Darkness setting is the value by day; Globe Lighting off changes nothing in it
    │      ├─ A scenery tower cab's shader does not take this value: it has its own darkness, from cabShadowDarkness (step 4c)
    │      ├─ Sun shadows are off while sunElevationDeg is below the horizon (null keeps them on)
    │      └─ Updates runtime when settings change
    │
    ├─ 3a. useNaturalLight(viewer, outsideLight, hdr) (hooks/useNaturalLight.ts)
    │      ├─ outsideLight is the sun's height (null with Globe Lighting off), the greatest drawn cloud cover (0 with weather effects or clouds off) and the night floor (utils/naturalLight.ts)
    │      ├─ The night floor is Night Brightness (`graphics.nightBrightness`, range `NIGHT_BRIGHTNESS` in constants/lighting.ts): ground, buildings, scenery and aircraft follow it; sky, haze, clouds, fog and rain do not, and the cab ends at its own night level
    │      ├─ Darkens and tints the ground through scene.light, which CesiumJS multiplies globe pixels by; with HDR on the factor makes up for the tone mapping
    │      └─ The moon's material cancels the scene light's colour (utils/moonLight.ts), so it does not dim with the ground
    │
    ├─ 3c. useNaturalSky(viewer, sunElevation, isOvercast, airportElevationM) (hooks/useNaturalSky.ts)
    │      └─ Stands a NaturalSky in scene.skyAtmosphere and puts CesiumJS's sky back when it ends ("The Sky")
    │
    ├─ 4. useCesiumWeatherStages(viewer, { airportIcao, refLat, refLon, viewMode, isInset, insetAreaShare, cloudCover }), returning its gates
    │      ├─ Adds the cloud, fog, lightning and wet ground post-process stage (GLSL in hooks/weather/cloudStage.glsl.ts; pure helpers in utils/weatherStage.ts), kept after the silhouette stage so aircraft in cloud get no outline
    │      ├─ Knobs come from a quality preset (WEATHER_STAGE_PRESETS in constants/weather.ts, resolved by weatherStageQuality): the `weather.stageQuality` setting in the main view, `insetStageQuality` in an inset (the share of the main viewport its picture covers, title bar left out: at least 50% the main preset, at least 15% one step down, else Low). The main window measures the share (utils/insetAreaShare.ts): the first goes in the inset's URL, a changed one by `set-area-share` message once a resize settles.
    │      │  The default follows the device (`defaultWeatherQuality`): High without touch, Medium on every iPad (mini included) and other wide touch screens, Low on phones, Android tablets and low-end touch devices other than iPads; the desktop app is always High.
    │      │  A preset change rebuilds the stage only when resolutionScale changes, since Cesium reads textureScale at creation; steps, radius, depthAwareUpsample and the look knobs are read live
    │      ├─ The cloud pass draws at the preset's resolutionScale of the canvas; its march jitter depends on the pixel alone, so the grain stands still. Each texel marches to the scene depth of one full-resolution pixel (`cloudDepthUv`)
    │      │  The composite reads the clouds by texel (`upsampledCloud`), since Cesium creates the texture with nearest sampling: plain bilinear at Low and Medium; at High (`depthAwareUpsample`) from the texels that see the pixel's depth (`depthAwareWeights`), so edges follow buildings, hills and aircraft
    │      ├─ At High the cloud deck reaches 100 km (the preset's radius; Medium 60 km, Low 40 km) and curves down with the earth (d²/2R); a ray gathers from all layers on that curved datum in the order of distance (`marchLayers`). An overcast's underside takes the fog's colour of the hour so the deck meets what lies far off; clouds that stand apart have billowed tops (`billowedDepth`).
    │      │  Each layer is drawn as stratus, stratocumulus, cumulus, towering cumulus or cumulonimbus, with a thickness, by its cover, base and CB or TCU suffix (`cloudFormOf` in utils/cloudForm.ts, which also sets when a layer above cuts it off; `cloudFormUniforms` gives the shader its numbers)
    │      │  Stratus and stratocumulus are sheets, crossed in even steps (`marchSheet`); the rest stand apart, crossed in coarse steps that are retaken finer near a cloud (`marchCells`): cumulus and towering cumulus on the cell map, cumulonimbus on the storm map
    │      │  `stageHeldClouds` holds each layer's base, form, thickness and `capped` between stagings: a form until the layer is `CLOUD_FORM_HOLD` past a limit, matched within `CLOUD_LAYER_MOVED_FT` of its base; cleared with clouds off and on an airport or debug override change
    │      │  A layer with a BKN or OVC layer at least `CLOUD_LAYER_APART_M` above it (`layerSunShade`, `u_layerShade`) gets no direct sun on its tops, which light to the shadow side's colour; above a cumulonimbus or towering cumulus means a base at or above the middle of its slab
    │      │  `stageClouds` judges shade from every reported layer and draws only the lowest `WEATHER_STAGE_MAX_LAYERS`, which also set the lightning (`flashSetting`).
    │      │  CLOUD_STAGE_MAX_STEPS caps the shader's MAX_STEPS and the u_steps clamp; utils/cloudDeckGeometry.ts mirrors the shader geometry for tests
    │      ├─ Fog density fades in linearly between 10 and 8 SM of visibility (`stageFogFade`); a change of the visibility input, METAR or interpolated, eases the drawn density over 6 s with smoothstep (`nextFogEase`, `easedFogDensity`, stepped in the stage's `preRender`), while a visibilityScale, fog toggle or top-down/3-D change applies at once
    │      │  The fog thins with height over the preset's `fogHeightScale`. When the report has a vertical visibility group (`parseSkyObscured`; with interpolated weather, the nearest station's report) that height rises to the drawn visibility, the `visibilityScale` included (`stageFogHeightM`), which hides the open sky; it eases with the density (`easedFogHeightM`)
    │      ├─ While the stage draws fog, `useDrawnFogSource` registers its eased density and camera position as the window's source for `drawnFog` (utils/drawnFog.ts), which label and Aircraft Panel culling read; an inset window has its own
    │      ├─ Lightning: useLightning (hooks/useLightning.ts, pure model in utils/lightning.ts) steps the storm and its flashes in `preRender` with no timers, ahead of the stage's own listeners; the stage's uniforms only read it
    │      │  The main window alone decides the storm and starts the flashes, with weather effects and `showLightning` on, whether or not its own view draws them (`Lightning.runs`, `Lightning.enabled`)
    │      │  It publishes them as `window.__mainLightning` (`MainLightning`); an inset keeps no storm and reads that through `window.parent` in `preRender` (`readMainLightning`), dark without it
    │      │  Flashes start LIGHTNING_INTERVAL_MIN to LIGHTNING_INTERVAL_MAX apart, fixed in the world; they light the clouds from inside, then terrain, buildings and aircraft from the flash's side (nothing within 6 m, so the tower cab stays clean)
    │      │  With no BKN or OVC layer drawn, the open sky also glows low down toward the flash (`flashSetting`)
    │      │  With a cumulonimbus drawn, a flash takes its height and moves into a storm of the highest such layer between `LIGHTNING_DISTANCE_MIN_M` and `MAX_M`, within `LIGHTNING_CLOUD_BEARING_MAX_DEG` of its bearing, if there is one (`flashIntoCloud`, `cloudForFlash`)
    │      │  The storm follows weatherStore's thunderstorm report after THUNDERSTORM_ONSET_DELAY and THUNDERSTORM_CESSATION_DELAY; an airport change ends it until weather for the new airport is written,
    │      │  and a camera jump (WEATHER_CAMERA_JUMP_DEG) until the next weather write or WEATHER_REFRESH_INTERVAL; the first weather after either applies without a delay (`nextStormReport`)
    │      ├─ Wet ground: useGroundWetness (hooks/useGroundWetness.ts, pure model in utils/groundWetness.ts) steps the wetness in `preRender` with no timers, ahead of the stage's own listeners, whether or not it is drawn; the stage's uniforms only read it
    │      │  The composite pass (`wetGround`, `mirroredLight`, `puddles`; strengths in `WET_GROUND_LOOK`) darkens level surfaces, roofs included, and adds a sheen of the fog colour, puddles and mirrored light, which shows only what is on screen
    │      │  It also draws rain splashes (`splashLight`; `WET_GROUND_SPLASHES`) on the wet ground, from rain alone (not drizzle or hail), only near the camera (gone at `endM`) and near the terrain height sampled along the view line (`splashGround`), so roofs and high wings get none
    │      │  The splash rate ramps with the falling drops' build-up and thin-out times (`stepSplashRamp`), stepped with the wetness
    │      │  It shares `surfaceNormal` with the lightning flash, and `placeCab` (hooks/useCesiumPrecipitation.ts) with the drops, so the tower cab the camera is in stays dry
    │      ├─ Split in one file into useWeatherAnchor, useCloudNoise, useWeatherStageFrame and useWeatherStageComposite
    │      ├─ Reads showWeatherEffects, showClouds, showBabylonFog, showLightning, showPrecipitation, stageQuality, visibilityScale, fogIntensity (scales the fog's optical depth, which is ln 20 over the reported visibility at 1: `METAR_VISIBILITY_OPTICAL_DEPTH`, 5% contrast left), weatherStore.useInterpolation / interpolatedWeather.visibility
    │      │  Disabled when there is nothing to draw (no anchor frame, or no layers, no fog, no storm that can flash and no wet ground); it stays enabled between flashes, since Cesium frees a disabled stage's shaders
    │      ├─ Reads the live scene.logarithmicDepthBuffer, not graphics.enableLogDepth: without it the stage is hidden, one warning is logged if clouds or fog are wanted, and the view shows only the globe's distance fog, with no clouds, METAR fog, lightning or wet ground
    │      ├─ Cloud frame anchored on the airport (re-anchors past 100 m within it), or on the followed aircraft every 5 km in orbit-follow; terrain is resampled on terrainProviderChanged and retried each second on failure; ground changes between samples slide over 5 s
    │      ├─ Cloud noise is world-stable: the cloud pass looks it up in the axes of the noise origin, so a re-anchor does not move the pattern; puddles and splashes use the frame's own axes; the origin resets past 50 km
    │      ├─ Cloud shapes and torn edges (none at Low) come from tileable 3D noise: `utils/cloudNoise.ts` makes it, `scripts/dev/cloudNoise.ts` writes `public/cloud-noise/*.bin`; lightning lumps and puddles use value noise
    │      │  The cell map (`cloudCellMap`) and the storm map (`cloudStormMap`, `storms-512.bin`: per texel how near the middle of its storm and how strong that storm is) are 2D; the storm map's bytes also serve the CPU search for a flash's storm
    │      │  `utils/cloudNoiseTexture.ts` loads it once per window and puts it on each viewer's context; no clouds are drawn until it is there, and a failed download is tried again every 30 s
    │      │  `Texture3D` and `Texture` are private Cesium classes: a Cesium without them draws no clouds and logs once
    │      ├─ Cloud drift: `stepCloudDrift` (utils/cloudDrift.ts, pure) keeps an eased wind and one offset per layer slot, stepped once a frame in `preRender` on the lightning clock (`lightningNow`, which `setClock` holds) and passed as `u_layerDriftX` and `u_layerDriftY`, read in the shader through `g_drift`; the state lives with the viewer
    │      │  The velocity eases over `CLOUD_DRIFT_EASE_S` to the wind, to rest with none; a deck's speed rises evenly from the reported one at the ground to twice it at `CLOUD_DRIFT_SHEAR_TOP_M` above the ground and holds above; variable wind keeps the last known direction (none known: rest); gusts are unused. When the layers change, a slot takes over the offset of the nearest deck of its kind (CB or TCU, or neither), so a storm and the deck beside it never swap
    │      │  A wind change or a layer appearing moves no cloud at once: when layers change, each takes the offset of the previous deck with the nearest base
    │      └─ useWeatherStageDriveAids runs after useCesiumCamera (dev camera and test-aircraft aids)
    │
    ├─ 4b. useCesiumWeather(viewer, showWeatherEffects, showCesiumFog, fogDensity, stageDrawsFog)
    │      ├─ Runs after the stage hook and takes its stageDrawsFog (its `gates.fog` with an anchor frame); scene.fog.enabled follows showWeatherEffects && showCesiumFog
    │      ├─ Stage draws fog: scene.fog held at Cesium's clear-weather values (density 0.0006, visualDensityScalar 0.15, screenSpaceErrorFactor 2.0, minimumBrightness 0.03)
    │      └─ Stage draws no fog (including with no log depth): applies fog density from METAR visibility, with the visual density scalar and screen space error adjusted (pure helper sceneFogValues in utils/weatherStage.ts)
    │
    ├─ 4c. useHaze(viewer, { sunElevation, cloudCover, airportElevationM, viewMode, isFogTuned }) (hooks/useHaze.ts)
    │      ├─ Adds the haze's post-process stage once, before the outlines and the weather stage, and alone writes scene.fog.renderable ("The Haze")
    │      └─ Calls useSeaMirror with the same inputs, which changes the globe's water shader and switches globe.showWaterEffect on ("The Sea")
    │
    ├─ (then) useCesiumPrecipitation(viewer, { isInset, insetAreaShare, isTopDownView, cloudCover }) (rain, snow and droplets on the cab glass; insets draw no droplets; hidden in top-down)
    │      ├─ Instanced drops in boxes round the camera, one draw command each for rain and snow in Cesium's overlay pass, after every post-process stage (GLSL in hooks/weather/precipitation.glsl.ts; counts, sizes, ramps and wind in utils/precipitationDrops.ts)
    │      ├─ The shader discards drops behind the scene depth, and, while the camera is inside the dry cylinder, drops inside it (`placeCab`); the cylinder stands round the middle of the scenery's cab (`cabMiddle` in utils/cabBounds.ts, fed each frame by useSceneryModels), and round the tower viewpoint without a cab or when that middle is too far off to be the room's; lightning lights them (lightningStrength)
    │      ├─ Counts follow the METAR intensity as a rain rate (RAIN_RATE_MM_H) times the precipitationIntensity setting, cut to MAX_DROPS and then scaled by the `precipitationShare` of the `weather.stageQuality` preset, so each preset draws the same share of High's drops and flakes; an inset then draws all, half or a quarter of those by its area share (`insetDropShare`, the same area steps as `insetStageQuality`); they build up over DROP_BUILD_UP_S and thin out over DROP_THIN_OUT_S
    │      └─ Uses private Cesium renderer classes and fields: a missing one, or a shader error, draws no drops and logs once; one that only the glass needs, or a failure of the glass, stops the droplets alone
    │      ├─ Droplets on the glass (hooks/weather/cabGlass.ts, shader in cabGlass.glsl.ts): a third overlay command, pushed after the drops, copies the finished canvas as it runs and draws the copy refracted through beads and running streaks, so they bend the rain too
    │      │  Main view only. Drawn only while `placeCab` puts the camera in the cab, fading out in steep views; rain, drizzle and hail wet the glass over 8 s and it dries over 30 s. Another airport starts with dry glass, until newer weather is written or the debug panel overrides it. Off at Low quality or with `weather.showGlassDroplets` off
    │      │  Streaks follow the flow lines of the wind round the glass (`streakBearing`, with the same formula in the shader's `runnerAt`), which never cross. In a very wide view pitched almost straight up or down in strong wind, a few streaks can change as the camera turns, since the join of their columns is then in the picture
    │
    ├─ 4c. useSceneryModels(viewer, { scenery, buildings, ... }), returning a getter for the dev harness' `scenery`
    │      ├─ Called after step 9's useCesiumCamera and useWeatherStageDriveAids, not here, so the preRender listener that shows a cab reads this frame's camera; useAgentHarness is called after it
    │      ├─ useTowerGround(viewer, mainScenery, customTowerPosition), called at this point in the order, stands a camera with heightAboveGround on the terrain at the scenery's groundPlace ("Tower Point and Saved Offsets")
    │      ├─ Draws the airport scenery's models as far as the viewport draws 3D buildings (`buildingsInView`, `utils/buildings3D.ts`: all of them, the tower and cab models alone, or none; an inset draws all or none); the main window reads modService.getScenery through useAirportScenery, an inset reads insetSceneryStore
    │      ├─ Loads the tower and cab models in one effect and the others in a second, so a change between all and the tower cab alone reloads neither the tower nor the cab; with 3D buildings off, the cab the positioning wizard moves is loaded alone while the wizard is on it
    │      ├─ Loading and ground placement go through addGroundedModel (utils/groundedModel.ts): base on resolveGroundHeight (utils/towerHeight.ts: terrain sample, globe tile, else field elevation), sampled again on every terrainProviderChanged (the newest sample wins, a failed one keeps the ground); orientation through utils/modelOrientation.ts (shared with aircraft)
    │      ├─ The opaque parts of scenery models other than the tower and cab are drawn in Cesium's 3D Tiles pass (`inSceneDepth`, through the private `opaquePass` load option), so the globe depth copy holds them and they hide labels ("Reading the Frame's Depth"); the tower and cab are drawn with the aircraft
    │      ├─ A cab is loaded with its airport and shown while the camera is inside it (isInsideCab in utils/cabView.ts: its bounding sphere plus CAB_VIEW_MARGIN_M), and from outside too with cesium.showCabFromOutside while the scenery's tower can be drawn (a cab with no tower needs none); the cab the positioning wizard moves is drawn from everywhere (main view only); a loaded cab that is not shown keeps its replaced buildings hidden
    │      ├─ The wizard's cab is loaded through addWizardCab (hooks/cabWizardPlacement.ts), which reads towerPositioningStore for its position and matrix, so its offsets move it without reloading the glTF
    │      │  It reports the terrain under the cab to the store, samples it again on leaving Step 1 and on closing, and puts a cancelled cab back on its old ground
    │      ├─ A save (services/cabPlacementSave.ts) writes the manifest through utils/cabPlacementEdit.ts, or a copy under temp-manifests in the app data folder when the package's folder cannot be written
    │      │  After a save into the package, modService.reloadUserScenery reads it again and airportStore.followDefaultCamera takes its camera without turning the view
    │      ├─ cabParts (utils/cabView.ts) also picks the tower's glass: the preRender listener shows its cab_glass_clear node while the cab is drawn from outside, else its cab_glass node, and neither while the camera is inside, so the sun comes in through the windows, with no reload; an inset passes the setting as off
    │      ├─ getScenery adds the cab of a user package holding only a cab to the user's other scenery without one, else to the official; getInsetScenery leaves every cab out
    │      ├─ Scenery is loaded on demand. At start the app reads one manifest per installed airport and no model. Only the shown airport's models are requested, and a switch destroys them, one still loading when it lands
    │      │  So the number of airports must change neither the start by more than its manifests nor the memory in use. Code that keeps a reference to a scenery model past its airport breaks this rule
    │      ├─ Cesium's draw lists are such a reference: each pass's command count restarts every frame but its array never shortens, so commands past the count keep a removed model and its memory alive
    │      │  So removing a model (utils/groundedModel.ts) asks for a frame and, after the next one, cuts each list to its count through the private _defaultView.frustumCommandsList; if that field is missing it logs once
    │      ├─ tests/sceneryOnDemand.test.ts pins the on-demand rule; docs/plans/canvases/tc3d-540-scenery-memory/measure.mjs measures start time, memory and airport switches
    │      ├─ Follows the mod registry: modService.subscribe and getRegistryVersion announce the end of loadMods, which gives every caller one promise, each official-scenery re-read that changed it, and each reloadUserScenery; useSceneryModels, the Mods and Scenery screen and the insets' airport follow it too
    │      │  The default camera is read at selection, at a reset, after a wizard save and on an official scenery change (services/sceneryChanges.ts): the desktop window hears the scenery-changed event, a browser the presence socket's notice
    │      ├─ A first install of official scenery (not an update or a removal) also turns the main 3D view to its heading if the camera is unmoved since the airport's selection (viewportStore cameraAtSelection), judged on landing when it arrives during a flight (mainFlight, whose kind says which: to the airport, or back from a followed aircraft); insets keep theirs
    │      ├─ Hides OSM buildings through setHiddenBuildings (utils/buildingStyle.ts): removed ones once the scenery is drawn, replaced ones once their model can draw
    │      ├─ Lit by applySceneryLight: it darkens with the ground (lightFactors, utils/naturalLight.ts), with its own greyed day sky and ground bounce blended into a night sky in the ground's colour as the lamps come on ("Environment-Map Lighting"), reflections dimmed further at night, and shared CustomShaders (one steady, one per flashing rate) fade in the glTF emissive channel after dusk (utils/sceneryLight.ts)
    │      ├─ A cab is lit by applyCabLight instead: that sky with more ground bounce (CAB_DAY_BOUNCE), brightened by CAB_SKY_GAIN and darkening faster than the ground (cabShare), the sun's direct light out at the horizon and reflections cut at night. Its CustomShaders are its own (SceneryShaders.cabShaderFor) and carry CAB_SHADOW_MARKER; without a flashingLight the shader only holds the shadow darkness uniform, so the emissive light shows day and night
    │      ├─ CesiumViewer.tsx passes cabShadowDarkness (utils/shadowDarkness.ts) to useSceneryModels, which sets it on every cab shader (SceneryShaders.setCabShadow) as CAB_SHADOW_DARKNESS_UNIFORM
    │      ├─ A flashingLight material is marked in the glTF as it loads (utils/lampFlash.ts), and useLampFlash switches it by the wall clock on postUpdate, asking for a frame when a lamp changes at night
    │      └─ Models only cast shadows, while Building Shadows is on outside the top-down view (castShadows); a cab always receives them too, and also casts while the camera is inside it (shadowMode, applied each frame by applyCabs where it differs); a failed model (modService.reportSceneryModelError) or a flashing material that gives no light (reportSceneryFlashingLightMissing) is listed under Errors on the Mods and Scenery screen
    │
    ├─ 5. useAircraftModels(viewer, modelPoolRefs, interpolatedAircraft, ...)
    │      ├─ Assigns aircraft to model pool slots
    │      ├─ Updates model positions/rotations every frame
    │      ├─ Dynamically loads aircraft-specific models
    │      ├─ Applies non-uniform scaling per aircraft type
    │      └─ Darkens each model with the ground: `aircraftLight` (utils/surfaceLight.ts) for its light, and its colour by the same share, since CesiumJS mixes the colour in after lighting
    │
    ├─ 6. useBabylonOverlay({ cesiumViewer: viewer, canvas })
    │      ├─ Creates Babylon.js scene on top of Cesium
    │      ├─ Syncs Babylon camera with Cesium camera (ENU transform)
    │      └─ Renders the scene, which draws nothing
    │
    ├─ 7. useDatablockLayer(viewer, isTopDownView) and useDatablockWeather()
    │      ├─ The layer adds a 2D canvas over Cesium, above the Babylon canvas; each draw replaces the whole picture and every label click area, in CSS pixels
    │      └─ The weather check culls labels hidden by the drawn fog or a ceiling
    │
    ├─ (then) useLabelOcclusion(viewer, interpolatedAircraft, isTopDownView), returning the check of which labels buildings or terrain hide
    │      ├─ Each frame it tests the aircraft asked after: points on each (utils/labelOcclusion.ts) are drawn in the overlay pass against the globe depth copy (hooks/labelOcclusion.glsl.ts) and the pixels read back without waiting, one to three frames late
    │      ├─ Nothing nearer than 40 m hides a point, or than the far side of the cab the camera is in; the tower, the cab and aircraft are not in that depth
    │      ├─ A seen aircraft's label goes after half a second of hidden answers and returns at the first seen one; a new aircraft's label waits briefly for its first answer (`HiddenLabels`)
    │      ├─ A change between 3D and top-down, another airport, a replay jump or mode change, or a resized canvas shows every label and starts again; top-down hides none
    │      └─ Off with `aircraft.hideOccludedLabels` off. Uses private Cesium renderer classes and fields: a missing one, no WebGL2, no log depth or a shader error hides nothing and logs once
    │
    ├─ 8. useCesiumLabels({ viewer, layer, isDatablockVisibleByWeather, isLabelHidden, interpolatedAircraft, ... })
    │      ├─ Generates datablock text (callsign, type, alt, speed)
    │      ├─ Filters labels by distance/weather/search, then drops those behind buildings or terrain (never the followed one's) before the layout, so they take no room
    │      ├─ Calculates label positions with overlap detection, from each label's measured size
    │      └─ In its own postRender listener, hands the frame's labels to the layer; with no reference position it clears them
    │
    └─ 9. useCesiumCamera(viewer, viewportId, interpolatedAircraft)
           ├─ Syncs Cesium camera with viewport camera state
           ├─ Implements tower-based camera positioning
           ├─ Handles aircraft following (tower/orbit modes)
           ├─ Manages smooth camera transitions
           ├─ Clamps above the ground using fine loaded tiles only (fineGroundHeight): while tiles reload, the last fine height within CAMERA_GROUND_HOLD_METERS holds; without one the camera is not clamped and is placed again once fine ground is there (utils/cameraGround.ts)
           ├─ Turns off Cesium's own lift of a camera below the terrain
           └─ Makes up once, after the flight, for a placement that a running flight drops

    (after the buildings effects) useBuildingShadowMode(buildingsTileset, buildingsCastShadows), then useBuildingSky(viewer, buildingsTileset, currentAirport) (hooks/useBuildingSky.ts)
           └─ Holds the tileset's sky light at the airport's ground, else below the camera ("Environment-Map Lighting")

    (then) useBuildingNightLight(viewer, buildingsTileset, outsideLight)
           └─ Lights the OSM Buildings tileset as scenery models are lit, again whenever CesiumJS rebuilds its environment map (see "OSM Buildings Facades")

    (then) useBuildingLitHour(viewer, buildingsTileset, { airport, fixedHour })
           └─ Sets the facade shader's local hour, which decides how many windows are lit (see "OSM Buildings Facades")

    (then) useBuildingEffects(buildingsTileset, buildingEffects)
           └─ Sets the facade shader's distance fade from the building detail setting (see "OSM Buildings Facades")

    (after the hooks above) useFrameListeners(viewer, { babylonOverlay, ... })
           ├─ Attaches the Cesium scene's per-frame listeners once per viewer; every option is read through a ref refreshed on each render, so a re-render never re-attaches them
           ├─ Phase marks for performanceMonitor, GPU timers (main viewport only) and the once-per-viewer `[GPU] Cesium renderer=...` log
           └─ In postRender: Babylon syncCamera + render, the weather store's updateCameraPosition and the auto-airport-switch position

    (after useFrameListeners) useInsetTurns(viewer, { isInset, maxFps })
           └─ Main window only: the arbiter of inset turns; it comes after the hooks that draw in postRender, so their work counts as the main view's

    (after the hooks above) useLabelFollowClick(viewer, areClicksTaken)
           └─ A click or one-finger tap on a label follows its aircraft, except while measuring or waiting for a label direction

IMPORTANT: Babylon overlay MUST be initialized AFTER Cesium viewer
is fully set up, as it depends on viewer camera for synchronization.
```

### Hook Dependencies

```
useAircraftInterpolation (singleton, runs independently)
    └─ Provides interpolatedAircraft to:
         ├─ useAircraftModels
         ├─ useLabelOcclusion
         ├─ useCesiumLabels
         └─ useCesiumCamera (for follow mode)

useCesiumViewer
    └─ Provides viewer to:
         ├─ useTerrainQuality
         ├─ useCesiumLighting
         ├─ useCesiumWeather
         ├─ useCesiumPrecipitation
         ├─ useAircraftModels (also needs modelPoolRefs)
         ├─ useLabelOcclusion
         ├─ useCesiumLabels
         └─ useCesiumCamera

useBabylonOverlay
    └─ Depends on: cesiumViewer (must be initialized first)

useDatablockLayer, useDatablockWeather and useLabelOcclusion
    └─ Provide the layer, the weather check and the occlusion check to:
         └─ useCesiumLabels
```

## State Management (Zustand Stores)

Zustand stores manage application state.

### Store Relationships

```
globalSettingsStore (shared across devices)
├─ cesiumIonToken: string
├─ msfsModels: { communityPath, enableFsltl, enableAig, priority, textureScale, cacheDirectory, cacheLimitMB }
├─ airports: { defaultIcao, recentAirports }
├─ viewports: { airportConfigs, orbitSettings, lastAirportIcao }
├─ Persisted in: Tauri file system (global-settings.json)
├─ Synced via: HTTP API in remote mode
└─ Used by:
     ├─ CesiumViewer (Ion token)
     ├─ viewportStore (bookmarks, viewport layouts)
     ├─ datablockPositionStore (datablock positions)
     ├─ MSFSModelConversionService (MSFS paths, cache settings)
     └─ ModelMatchingPanel (model settings UI)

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

settingsStore
├─ Terrain quality (1-5)
├─ Graphics settings (shadows, fog, MSAA, etc.)
├─ Display settings (datablock mode, label distance, etc.)
└─ Used by:
     ├─ useCesiumViewer (viewer initialization)
     ├─ useTerrainQuality (quality setting)
     ├─ useCesiumLighting (shadow settings)
     ├─ useCesiumWeather (weather effect toggles)
     └─ All components (various display settings)

vatsimStore
├─ pilots: Map<callsign, Pilot>
├─ aircraftStates: Map<callsign, AircraftState>
├─ referencePosition: {lat, lon} (for distance filtering)
├─ dataSource: 'vatsim' | 'realtraffic'
└─ Used by:
     ├─ useAircraftInterpolation (read aircraftStates)
     ├─ AircraftPanel (pilot information, data source indicators)
     └─ RealTrafficService (populate aircraftStates)

weatherStore
├─ currentMetar: MetarData | null (visib in statute miles)
├─ interpolatedWeather: InterpolatedWeather | null
├─ cloudLayers: CloudLayer[]
├─ precipitation: PrecipitationState
├─ wind: WindState
├─ fogDensity: number (0-0.015)
├─ cameraPosition: { lat, lon } | null (written each frame through updateCameraPosition, which skips the write, and so the subscribers' re-render, when the position equals the stored one)
└─ Used by:
     ├─ useCesiumWeather (fog effects)
     ├─ useDatablockWeather (label culling)
     ├─ CesiumViewer (cloud cover for the light outside)
     ├─ useCesiumWeatherStages (clouds, METAR fog and cloud drift)
     ├─ useGroundWetness (wetness of the ground)
     └─ useCesiumPrecipitation (rain and snow)

measureStore
├─ isActive: boolean
├─ measurements: Measurement[]
├─ pendingPoint: Point | null
└─ Used by:
     ├─ CesiumViewer (measuring mode handlers)
     └─ MeasuringTool (UI display)

aircraftFilterStore
├─ searchQuery: string
├─ filterAirportTraffic: boolean
└─ Used by:
     ├─ useCesiumLabels (label filtering)
     ├─ useAircraftFiltering (list filtering for UI)
     └─ AircraftPanel (filter controls)

indexingStore
├─ fsltlProgress: number (0-100)
├─ aigProgress: number (0-100)
├─ status: string
└─ Used by:
     └─ InitializationOverlay (show MSFS indexing progress)

realTrafficStore
├─ isConnected: boolean
├─ connectionError: string | null
├─ lastUpdate: timestamp
└─ Used by:
     ├─ RealTrafficService (connection management)
     └─ ControlsBar (connection status)

vnasStore
├─ status: the host's `VnasStatus`; `state` and `sessionSerial` (which joined session it describes, null with none) come from `vnas-state-changed`, or from the status read of a page that missed it
├─ hostSessionKnown: whether a state event or a status read has told this page the host's session
├─ followPending: a joined session's follow has not started, so only the follow subscribes
├─ environmentReadFor: the serial of the last session whose own status read gave the store its environment
├─ lastUpdateTime: timestamp
├─ VATSIM feed: decided by the environment read for the joined session (`environmentReadFor`), whichever status read brings it. Outside Live it is stopped or its start held back; in Live it is started again when a session was why it was off
│  Until that read has come it stays as it was; a disconnect starts it. App start-up and the settings' data source switch start it through `startVatsimFeed()` in `useVnasEvents.ts`
├─ A failed first airport subscribe after a sign-in shows "Subscription failed: ..." and keeps the session
├─ A sign-in link whose `state` is not the pending sign-in's is refused (`vnas_handle_oauth_callback` answers false): the page stays on authenticating with an error, and the right link after it still signs in
├─ subscribeToFacility(icao): the only subscribe (additive, no replace variant). Concurrent callers for one facility share one in-flight promise (`inFlightSubscribes`), so airport load, session restore and the auto-subscribe effect send one hub subscribe
├─ handleSessionEnded(): clears the in-flight map, the per-aircraft maps, the facility lists and the session's vNAS timeline observations
└─ Used by:
     ├─ VnasService (session management)
     ├─ useVnasEvents (Tauri event listeners; each state goes through followSessionState, which calls handleSessionEnded at every state that ends the session in progress: disconnected, waitingForSession and subscribing; it also mirrors the host's `vnas-subscriptions-changed` list)
     └─ TopBar (connection status)

vNAS backend (src-tauri/src/vnas.rs, `vnas` feature)
├─ Subscribe claims: `StatusCell::claim_subscribe` grants a facility only for the held session the caller names by serial, with a token per claim; `finish_subscribe`, `fail_subscribe` and `release_claim` act only while that claim still owns the facility, so a subscribe from an ended session cannot clear a newer one's claim
│  `vnas_subscribe_facility` takes the `sessionSerial` the page held when it asked; a stale or missing one returns without error and without a hub call, and the joined session's follow subscribes
├─ One event forwarder per `vnas_connect`, started before the connect so no event is missed; a reconnect aborts and awaits the previous forwarder before the new receiver subscribes, so no event is emitted twice. The forwarder owns every status write after a successful connect.
│  Each connect fences older writers: `begin_connect` checks the active-session guard, writes `Connecting` and bumps a connect epoch under the status lock, and that connect's later writes and its forwarder's carry the epoch (`if_epoch`), so a losing concurrent connect or a forwarder outliving a disconnect writes nothing (a disconnect's reset bumps the epoch too). A connect that starts or fails ends a session still held first.
│  When the receiver lags, the forwarder applies the events it still holds, then re-syncs once from the crate's `state()` and `joined_session()` (`resync_action`): a session the host does not hold is joined as `Subscribing`, the same one never moves backwards (only `Connected` not yet reached is written), and a crate forced-end reason is shown once.
│  With no crate session, `Subscribing` or `Connected` is a torn read and writes nothing, since that session's end is still queued; any other state ends the held session
│  A bare `SessionStateChanged(Subscribing)` (a join announces itself with `SessionJoined`) logs a warning. A failed connect before the install writes `Disconnected` with its error from the connect's own result
├─ The joined session's airports are cached in the host, so remote browsers may subscribe only to them: every session change clears the list, airports are stored only while their token is the host's joined session, and a remote subscribe is checked against the list and claimed under one lock (`claim_remote_subscribe`)
├─ Status, session, serial and claims share one lock (`StatusCell`); a `Disconnected`, `WaitingForSession` or `Subscribing` state (the hub drops a connection's subscriptions when its session changes) drops every subscription, in-flight claim and the stored session token and kind that `subscribe_towercab` names.
│  `announce` writes the remote caches and emits the events while the writer still holds that lock, so events leave in write order
│  The join step (`VnasEvent::SessionJoined`) stores the token and kind with `Subscribing`, and a subscribe names the token its claim read, with no lookup. A CRC join subscribes at once and its airports are filled in later from the Data API (`remember_session`, `sessionFacilities` in `vnasStore`); a room join awaits them, since its airports need no lookup
├─ `VnasStatus.lastSessionEnd` (`{ reason, forcible }`) records a server-ended session: a non-forcible end (a YAAT room closing) clears when the next session is joined, a forcible one (a kick) at the next connect, and a kick's reason is also shown as the status error. A subscribe that fails with a stale session or with no connection (a kick tore it down) is ignored, so it never overwrites that reason (`settle_subscribe_failure`)
├─ On a session change the host emits `vnas-state-changed` (`{ state, sessionSerial }`) first, then the cleared `vnas-subscriptions-changed` list (`session_change_events`), so the frontend has dropped the old session's airports and holds its subscribes (`canSubscribe`, until the joined session is followed) before the cleared list re-runs the subscribe effects.
│  A `vnas_get_status` snapshot does not write `state` or `sessionSerial`, and writes session fields only when its serial is the store's (`available` always; `environment` too, but a read of another session never replaces the held session's own)
│  The exception (`adoptHostSession`): a `disconnected` page that has not heard of the host's session (a webview reload), or a state no event announces, adopts both, and the caller resubscribes the airport in view
└─ Session end (server `HandleSessionEnded` or user disconnect) reaches the frontend as the disconnected state, or as waitingForSession when the connection stays (a YAAT room ending), or as subscribing when a room switch joins the next session at once; the crate has already torn the session down (see the crate's docs/ARCHITECTURE.md "Session teardown")

aircraftTimelineStore
├─ applySourceDrops(drops): takes drops already found, here, from the main window or from the host; sends them on to insets and remote browsers, then applies or holds them.
├─ removeAircraft(callsign): held during a buffer replay, ignored with an imported file open.
├─ dropSourceObservations(source, callsigns?): held during a buffer replay ("A source drop during a buffer replay" in "Aircraft Data Flow (VATSIM & RealTraffic)"), ignored with an imported file open.
│  An aircraft the latest VATSIM pilot list still reports (VATSIM polling, list younger than AIRCRAFT_TIMEOUT in constants/aircraft-timeline.ts) keeps its timeline, seeded with a VATSIM observation from that list (`pilotToTimelineEntry` in vatsimStore); otherwise a timeline left empty is removed like removeAircraft, and one holding other sources keeps them.
│  When that pilot record is older than where the aircraft is drawn, the aircraft is held there rather than moved back (see "vNAS drop hold" in "Aircraft Data Flow (VATSIM & RealTraffic)").
│  What it strips is kept for saved files and buffer replays ("What a saved file or a buffer replay holds of a dropped aircraft", same section)
└─ Used by:
     ├─ vnasStore (handleSessionEnded drops 'vnas' for all timelines; removeAircraft on a hub disconnect drops it for one)
     └─ AircraftTimelineModal (debug visualization)

updateStore
├─ updateAvailable: boolean
├─ downloadProgress: number
├─ updateInfo: UpdateInfo | null
└─ Used by:
     ├─ UpdateNotification (update banner)
     └─ Settings General page (manual update check)

uiFeedbackStore
├─ toasts: Toast[]
├─ notifications: Notification[]
├─ barScreen: 'settings' | 'mods' | null (the controls bar screen that is open, so Settings and Mods and Scenery are never open together)
├─ isSettingsFocused, openModalCount, isCommandInputActive → isInputBlocked()
├─ openModalCount (the modal stack: pushModal, popModal)
└─ Used by:
     ├─ ToastContainer (toast display)
     ├─ ControlsBar (opens and closes its screens)
     ├─ CommandInput (does not open over Mods and Scenery)
     ├─ useSceneryOfferGate (holds scenery offers back under an open modal or screen)
     └─ Various components (show feedback)

towerPositioningStore (the positioning wizard, not persisted)
├─ step, the package and cab it is on, the cab's offsets and rotation, the camera to save, the ground under the cab, isSaving
└─ Used by:
     ├─ useCameraInput (wizard keys)
     ├─ TowerPositioningOverlay (panel and save)
     └─ useSceneryModels and cabWizardPlacement (the cab it moves)

sceneryStore (desktop only, not persisted; see "Official Scenery Store")
├─ airports, jobs, failures, removals, refreshState
└─ Used by:
     ├─ OfficialSceneryPage (cards and their actions)
     ├─ ModsButton and ModsModal (number of updates)
     └─ SceneryBanner, ScenerySplash and AirportSelector (scenery offers and the picker's mark)

replayStore
├─ snapshots: VatsimSnapshot[] (15s intervals, limited by time and count; emptied when the traffic source changes)
├─ playbackMode: 'live' | 'replay' | 'imported'
├─ currentIndex, segmentProgress, isPlaying, playbackSpeed
└─ Used by:
     ├─ useAircraftDataSource (provides unified data for live/replay)
     ├─ useReplayPlayback (playback engine)
     ├─ useLabelOcclusion (a jump or mode change shows every label)
     ├─ ControlsBar (replay controls UI)
     └─ vatsimStore (adds snapshots on VATSIM updates)

datablockPositionStore
├─ globalPosition: number (1-9 numpad-style, default 9 = top-right)
├─ perAircraftPositions: Map<callsign, number>
├─ autoRearrange: boolean
├─ Per-aircraft positions now in globalSettingsStore (shared across devices)
└─ Used by:
     ├─ useDatablockLayer (publishes each frame's label click areas)
     ├─ useCesiumLabels (label positioning)
     ├─ useLabelFollowClick, CesiumViewer (click hit-testing, label moving)
     ├─ useInsetLabelClickGuard (tells insets a direction is pending)
     └─ CommandInput (numpad position commands)

runwayStore
├─ runways: Runway[]
├─ currentAirport: string | null
└─ Used by:
     └─ AircraftPanel (smart sort via calculateSmartSort, which runs detectFlightPhase; runway badges)
```

Flight phase detection (`utils/aircraft/flightPhaseDetector.ts` raw phase, `phaseStabilization.ts` dwell and sticky exits) runs on the aircraft's displayed time (`InterpolatedAircraftState.displayTime`), not the wall clock, so a label follows the drawn aircraft live and in replay.

The phase clock holds through the small backward steps of live display time; a step back larger than `DISPLAY_TIME_REGRESSION_TOLERANCE_MS` (a replay scrubbed back), or a jump forward of more than 30 s, drops the aircraft's phase state and history. An airport change drops every aircraft's in `calculateSmartSort`, before the first detection against the new runways, and so does deselecting the airport (`resetPhases` in `airportStore.ts`).

Touchdown is read from the source: vNAS ground contact (`inContact`, when it reports a height above ground) or the ground flag (RealTraffic). Over the runway after an approach an aircraft reads Short Final until then.

A source that says nothing of ground contact (VATSIM, and vNAS recordings with neither field) is read from the picture (`hasTouchedDownAsDrawn`): the aircraft has touched down when it is drawn fully on the terrain (`isDrawnOnTerrain`).

One whose reports read too high is never drawn there, so it also counts when the shared `inContact` holds and it is running level while slowing or slow (under `GROUND_MAX_SPEED_KTS`). Level means descending less than `LEVEL_TOUCHDOWN_MAX_DESCENT_FPM`, and no frame that climbs faster than `CLIMBING_THRESHOLD_FPM` counts.

Level and slowing are read from the reports the drawn position lies between (`reportedMotion`), since a frame's own rates are not measured on slow frames and in fast replay. Without such reports only a slow aircraft counts, level by the frame's rate.

Once shown rolling an aircraft is let go later than it was taken, so the label does not flicker: it stays down while the shared contact holds and it is not climbing, and in a climb while drawn under `TOUCHDOWN_AGL_FT`.

Two limits: a touch and go that reads about 30 ft high shows Go Around and never Roll Out, and a landing that reads high on a falling runway shows Roll Out only once it slows.

While the newest report shown is from vNAS or RealTraffic (`isReportedOften`), an aligned aircraft on the runway is labelled from its stay there (`utils/aircraft/runwayStay.ts`): evidence of a landing, whether it was called Rolling, the lowest speed since the landing, a stop since, and how it was first seen.

A landing is evidenced by an approach, or for an aircraft first seen on the runway by its speed, a steady or falling speed and its flight plan (`isFirstSeenLanding`); speed gained on the runway never is. It reads Roll Out until it takes off again (`takesOffAgain`): well above its lowest speed at `ROLL_CERTAIN_SPEED_KTS` or more, or accelerating away from a stop.

With no landing it reads Lined Up below `ROLL_MIN_SPEED_KTS`; above that it reads Rolling once accelerating, at `ROLL_CERTAIN_SPEED_KTS` or more, or if already called Rolling, and Lined Up otherwise. The labels still wait out their dwell, except on an aircraft's first frame.

VATSIM keeps the scored rule: an aligned aircraft below `ROLL_MIN_SPEED_KTS` reads Lined Up, and above it a roll is told from a landing by scores (`classifyRollPhase`). A confirmed landing roll keeps Roll Out at low speed until the aircraft turns off or taxis.

The measured acceleration (`computeWindowedAcceleration`) scores only at `ROLL_ACCELERATION_MIN_SPEED_KTS` or more, since a VATSIM aircraft below that may be taxiing or slowing into a line-up.

No source reads Climbing or Go Around on the ground. A Go Around needs a sustained approach behind it and, from vNAS or RealTraffic, `GO_AROUND_MIN_GAIN_FT` gained over the lowest recent height, and after a touchdown a new approach counts only once `NEW_APPROACH_MIN_HEIGHT_FT` above it.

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
    ├─ useBabylonOverlay.syncCamera()
    │    ├─ Reads Cesium camera matrix
    │    ├─ Converts to ENU coordinates
    │    └─ Updates Babylon camera
    │
    ├─ useBabylonOverlay.render()
    │    └─ Renders the Babylon scene, which draws nothing
    │
    ├─ useLabelOcclusion sends for the pixels of its test drawn this frame
    │
    ├─ useCesiumLabels (its own listener) lays out the frame's labels
    │    └─ useDatablockLayer.draw() redraws labels and leader lines on the 2D canvas
    │
    └─ performanceMonitor.endFrame()
```

### The Sky

The app draws its own sky in place of CesiumJS's. `useNaturalSky` puts a `NaturalSky` (`utils/naturalSky.ts`) in `scene.skyAtmosphere`, whose `update` returns its own draw command, with the shaders in `utils/naturalSky.glsl.ts`. The sun's disc is part of it. It is drawn after the stars and before the moon, the ground and the weather.

`SKY_ROWS` (`utils/naturalSkyColours.ts`), colours by sun height, is the one home of the sky's colour, of the clouds' lit and shade colours and of how far the stars have come out.

The stars are the app's own too: `NaturalStars` (`utils/naturalStars.ts`, shaders in `utils/naturalStars.glsl.ts`) stands in `scene.skyBox`, so the scene draws it before the sky and the overcast effect in `CesiumViewer.tsx` hides it by `show`. It draws the stars brighter than magnitude 3 as one point each, the brightest first as the night falls, none under 10 degrees. Where CesiumJS's own sky is drawn, no star is.

`public/stars/bright-stars.json` holds them, a part of the HYG database under CC BY-SA 4.0 (`scripts/shipping/data-generation/build-bright-stars.py`). Keep the table out of the source files, whose licence is another, and keep the credit on the About page and in CREDITS.md. Its directions are of J2000; the page turns them to the date, since the matrix of CesiumJS's star box holds the Earth's turning alone. If the file cannot be read, no star is drawn and the console says so.

With Globe Lighting off the sky of `DAY_SKY_SUN_DEG` is drawn at every hour. An overcast, with clouds drawn or switched off, takes away the sun's disc and the light round it. With HDR on, the brightest colours near the sun are dimmed below the table on purpose (`beforeTonemapping`), so that orange does not turn yellow.

From high up the horizon lies lower. The glow and the sky's colours count it from the camera's height over the selected airport's elevation, so that a tower at a high airport sees the sky of one at sea level; the disc's setting counts it from the height over the ellipsoid. The terrain's height is not read: `globe.tilesLoaded` is always true inside the sky's update, so a coarse tile's height would stay.

CesiumJS's own sky is drawn while the sun's height is unknown, outside the 3D scene mode, above `MAX_CAMERA_HEIGHT_M`, and when ours cannot be built, which logs "[NaturalSky] The sky could not be built, so CesiumJS's own is drawn". CesiumJS's sun (`scene.sun`) is shown only in the frames that draw that sky, and never under an overcast; `NaturalSky.update` decides it once a frame. The renderer classes it needs are private to CesiumJS.

### The Haze

Far ground, hills, buildings and aircraft fade into a haze of the app's own, a post-process stage (`utils/haze.ts`, shader in `utils/hazeStage.glsl.ts`) that every viewport draws. CesiumJS's fog cannot do it: it takes no colour by direction and is darkened after sunset, which left far hills black against the glow.

The haze has the colour of the sky's lowest row (`SKY_ROWS`) in the direction of view, at 0.7 of its light by day and 0.55 from sunset on. Clouds turn it grey and darker. It covers half of what lies 20 km away over level ground and thins with height over the airport's elevation. Pixels that show the sky keep their colour.

It is light and not weather, so it draws with weather effects or Cesium fog off too. It does not draw in the top-down view, above `MAX_CAMERA_HEIGHT_M`, before the sun's height is known or without a logarithmic depth buffer. `drawnFog` and the hiding of labels know the METAR fog alone, never the haze.

CesiumJS keeps its fog to load less far terrain, but does not draw it (`scene.fog.renderable`), unless METAR visibility tunes it or the haze cannot draw in this viewer. That flag stays put when the view changes, since CesiumJS rebuilds every model's draw commands when it flips.

### The Sea

Water mirrors some of the evening sky. `useCesiumViewer` asks the world terrain for its water mask (Cesium ion sends it with every tile anyway, so it is no extra download) and makes the globe with `showWaterEffect` off. `useSeaMirror`, called from `useHaze` with the same inputs, replaces the body of CesiumJS's `computeWaterColor` in the globe's shader text, and only then switches `showWaterEffect` on, so CesiumJS's own blue water never shows.

Water takes about a fifth to a third of its colour from the sky (`skyColourAt` in `utils/naturalSkyColours.ts`), more toward the horizon and none when seen from more than 45 degrees above. The mirror is at full strength with the sun 5 degrees up or lower and gone from 20 degrees up. Clouds dim the mirrored sky and turn it grey; Night Brightness does not change it. It is off with Globe Lighting off, in the top-down view, above `MAX_CAMERA_HEIGHT_M` and before the sun's height is known.

Footgun: `FlatteningTerrainProvider` must keep the water mask on the tiles it levels. Without it, CesiumJS borrows the wrong piece of a coarser tile's mask and draws runways as water.

On a CesiumJS update, check `utils/seaMirror.ts`, which also reaches private globe and frame fields. When the shader's `computeWaterColor` is not found exactly once, one `[seaMirror]` console error names the CesiumJS version and the sea draws as before.

### Reading the Frame's Depth

Two depth pictures of a frame are read, and they differ in what they hold.

| Depth | Holds | Read by |
|-------|-------|---------|
| Scene depth: `globeDepth.depthStencilTexture`, and a post-process stage's `depthTexture` | Terrain, 3D Tiles and the opaque parts of every model, aircraft included; 1.0 where nothing is drawn | `hooks/useCesiumPrecipitation.ts` (drops), `hooks/weather/cabGlass.ts` (droplets), `hooks/weather/cloudStage.glsl.ts` |
| Globe depth copy: the colour texture of `globeDepth._copyDepthFramebuffer`, packed, 0 where nothing is drawn | What is drawn before the other models: terrain, 3D buildings and the scenery models other than the tower and cab; no aircraft | `hooks/useLabelOcclusion.ts` |

### Environment-Map Lighting

Cesium lights OSM buildings and aircraft models from a dynamic environment map whose ground hemisphere defaults to an olive. TowerCab 3D passes a neutral grey instead, as `environmentMapOptions` at creation (setting `groundColor` afterwards does not rebuild a computed map).

That environment map is a day sky at every hour, and its blue light leaves shaded walls dark. A scenery model and the OSM buildings tileset are instead given a copy of their own map's harmonics as their sky light (`applySceneryLight`, `utils/sceneryLight.ts`), greyed by `SCENERY_SKY_GREY` with a neutral ground bounce of `SCENERY_DAY_BOUNCE`: full on undersides, half on walls, none on roofs.

The copy blends into a night sky, a grey in the ground's colour (`groundTint`), as the lamps come on, and reflections are cut toward `SCENERY_NIGHT_REFLECTION`. By day reflections keep CesiumJS's sky, so glass stays blue, and a model or tileset whose map is not built yet is given a plain copy of CesiumJS's default harmonics.

`watchSkyMap` (`utils/sceneryLight.ts`) writes the light again each time CesiumJS rebuilds a map, for scenery models (`watchHarmonics` in `hooks/useSceneryModels.ts`) and for the tileset (`useBuildingNightLight`).

Each target keeps one coefficient array from the first write and it is edited in place, never set back to undefined: a tile captures the array when its draw commands are built.

**The buildings' sky is held at the airport.** CesiumJS writes the tileset's centre into its environment map manager before every render, and for a tileset whose centre lies below the ground it looks the map up in Earth-centred axes. `holdSkyAt` (`utils/environmentMap.ts`) gives the manager a `position` accessor of its own that ignores those writes, and sets the tileset's private `_initialClippingPlanesOriginMatrix` to the east-north-up frame of the place.

`useBuildingSky` (`hooks/useBuildingSky.ts`) holds it at the airport's ground. Without an airport it is the ground below the camera, checked after each rendered frame and moved once the camera is `CAMERA_SKY_STEP_METERS` (50 km) from where it was made.

A CesiumJS without those private parts makes `holdSkyAt` throw, naming its version; `tests/buildingSkyFrame.test.ts` pins the CesiumJS lines relied on.

**A model's sky never lies below the ellipsoid.** CesiumJS makes a model's map at the model's centre, and its radiance shader puts a place below the ellipsoid on it, where rays to the sky count as hitting the ground: at KSFO, 29 m below, models came out too dark. `keepSkyAboveEllipsoid` (`utils/environmentMap.ts`) lifts such a place to 5 m above it, on every grounded model and pooled aircraft as it loads. A new kind of model in the main scene needs the call too.

Aircraft take the map as it is; a scenery cab gets the scenery copy with the stronger ground bounce of `CAB_DAY_BOUNCE`, brightened by `CAB_SKY_GAIN` (`applyCabLight`), and darkens faster than the ground (`cabShare`).

**In a scenery cab, shadow takes the sun's light alone.** CesiumJS darkens the whole colour of a pixel in shadow, the sky's light and the light of a screen included. `utils/cabShadow.ts` wraps CesiumJS's private `ShadowMapShader.createShadowReceiveFragmentShader` before the first viewer is made, and in a shader that carries `CAB_SHADOW_MARKER` it moves the shadow onto the sun's part. Every other shader stays as CesiumJS made it.

A marked shader also takes its darkness from its own uniform, `CAB_SHADOW_DARKNESS_UNIFORM`, not from the shadow map. `cabShadowDarkness` (`utils/shadowDarkness.ts`) gives the Shadow Darkness setting itself with Globe Lighting on, where the cab's direct light already carries the sun's share, and takes that share off with Globe Lighting off. With Shadow Fading on, it also fades the shadow over the sun's last 6 degrees, as CesiumJS fades the shadow map's.

The edit looks for exact lines of `ShadowMapShader.js` and `LightingStageFS.glsl` in `@cesium/engine`. Where a new version lacks one, the cab keeps CesiumJS's shadow and one `[cabShadow]` error is logged; `tests/useSceneryModels.test.ts` runs the edit on CesiumJS's real text, so it goes red with such an upgrade.

The colour is `ENVIRONMENT_MAP_GROUND_COLOR` in `constants/lighting.ts`, wrapped by `neutralEnvironmentMapOptions()` in `utils/environmentMap.ts`. Creation sites: `createOsmBuildingsAsync` in `CesiumViewer.tsx`, `Model.fromGltfAsync` in `useCesiumViewer.ts`, `useAircraftModels.ts` and `utils/groundedModel.ts` (tower cab and scenery), and `ModelPreviewModal.tsx`. A new tileset or model creation site must pass the same options.

**Tone mapping is patched at start.** `utils/cesiumToneMapping.ts`, which `useCesiumViewer.ts` imports for its effect, changes one line of CesiumJS's built-in `czm_pbrNeutralTonemapping` before the first viewer is made. Without it, rounding takes nearly black fog colours below zero around sunset and sunrise, the gamma step turns them into NaN, and distant ground is drawn yellow.

It logs an error when a CesiumJS update has moved that line. The patch goes once CesiumJS clamps the value itself; its pull request 14125, with a plain ternary for the offset, cures the fault on Metal but not on Direct3D 11.

### Imagery Provider

`useImageryProvider` hands the Bing or Google choice to `utils/imagerySwitch.ts`. The old base layer stays until the new one is ready, a chosen provider and credential get one attempt, and a missing key or token swaps no layer. A failed Google load falls back to Bing where there is an ion token, with a main-view message once per key until that key loads. A failed load logs the provider and status code, never the error or the key.

### Map Provider Credits

The main viewer shows Cesium's own credit display as a strip above the controls bar, one line at the bottom right where it fits and wrapped between credits where it does not (on touch screens it starts at the bottom left and stops short of the touch button).

It holds the ion logo, ion's on-screen notices, "© OpenStreetMap contributors" (the OSM Buildings tileset is created with `showCreditsOnScreen`), the Google logo and copyright line with Google imagery, and a "Data attribution" link to Cesium's lightbox.

`attachGoogleCopyright` (`utils/googleCredits.ts`, attached by `useImageryProvider.ts`, never for an inset) asks `tile.googleapis.com/tile/v1/viewport` for that line: the visible rectangle top-down, else a 20 km box around the camera, when the camera settles and every 10 km of travel, at most every 30 s. The request URL holds the key, so never log it.

`creditContainerFor` in `utils/mapCredits.ts` gives an inset (and `ModelPreviewModal.tsx`) a detached div, so only the main view shows a strip. The strip is styled in `CesiumViewer.css`; `openMapCreditLink` (wired in `CesiumViewer.tsx`) sends its links through `shellApi.openExternal` and stops the click there, since the shell plugin's own click listener on the page body would open the link a second time, and `guardCreditLightbox` keeps the lightbox's Escape from reaching the camera.

The About page reads the same display through `readCesiumCreditHtml`; the main viewer registers it with `setMapCreditSource`.

Any other new-window request from the page (a middle-click, `window.open`) reaches `handle_new_window` in `src-tauri/src/lib.rs`: web and mail links go to the system browser, every other scheme is refused, and no second app window opens. `build_configured_windows` builds the main window in `.setup` with that handler, so the config's windows carry `create = false` at run time.

Footgun: the `--map-credits-h` token in `global.css` is the band above the controls bar kept clear for the strip. `useMapCreditBand` sets it at run time to the strip's measured height plus a margin and sends the window event `map-credit-band`, so code that reads a token in JavaScript must listen for it.

Any bottom-anchored overlay in the main view must clear the band, or `--bottom-clear` where it can also meet the touch button; the joystick tokens (`--joystick-bottom`, `--joystick-size`, `--joystick-reach`) place what must clear the joystick. The fourth default inset position in `getNextInsetPosition` is a fixed fraction, so it does not follow a wrapped strip.

### Runway Heights

A runway end's `elevationFt` is null when unknown; 0 is a height at sea level. The first of these that answers gives the height an end is flattened to:

1. The runway file (the live OurAirports file, or the bundled `runways.csv`).
2. `public/runway-elevations.json`, served with the page to the desktop app and remote browsers alike; `RunwayService` fills only ends without a height, and logs an error if the table cannot be read.
3. The other end's height.
4. The airport's field elevation (`fieldElevationFt` in `utils/fieldElevation.ts`, where 0 means unknown).

With none of these, `AirportPolygonService` does not flatten the runway and logs one warning that names it.

`scripts/shipping/data-generation/build-runway-elevations.py` builds the table from FAA NASR, USGS, Copernicus GLO-30, the other end and the field elevation, and refuses terrain readings of the sea; its docstring holds the run command. Its test needs no geodata package: `uv run --no-project --python 3.12 python -m unittest discover -s scripts/shipping/data-generation -p "test_build_runway_elevations.py" -v`.

### OSM Buildings Facades

To change how a building is typed, read `utils/buildingStyle.ts` (`classify`, `storeysAndWall`, the shape rules), `utils/buildingTags.ts`, `utils/buildingBaseLookup.ts` (`getTileFeatureStats`, the drain), `utils/buildingFaces.ts` (the face table), the tileset and airport effects in `CesiumViewer.tsx`, `utils/airportBuildingTyping.ts` (the airport effect's settle logic and `fenceArea`), `services/BuildingTypeService.ts` (the lookup), `services/AerodromeService.ts`, and the tests `utils/buildingStyle.test.ts`, `utils/buildingBaseLookup.test.ts`, `utils/buildingFaces.test.ts`, `utils/airportBuildingTyping.test.ts` and `services/BuildingTypeService.test.ts`; the lookup's data and build are in `scripts/shipping/data-generation/build-building-types.py` and `docs/building-type-lookup.md`; for how windows are fitted to a wall, `utils/facadeFit.ts` and `utils/facadeShader.ts`.

Where the viewport draws all 3D buildings (`buildingsInView`, `utils/buildings3D.ts`), the buildings effect in `CesiumViewer.tsx` creates the OSM Buildings tileset (`createOsmBuildingsAsync`) and sets both `tileset.customShader = createFacadeShader()` and the building style through `applyBuildingStyle(tileset)`. The facades have no on/off setting of their own; they ride the tileset. OSM `building:colour` tints (Cesium's default `cesium#color` style) no longer show.

`useBuildingShadowMode` (`hooks/useBuildingSky.ts`) sets `tileset.shadows`, cast only or off (Building Shadows, off in the top-down view), so a change of the setting loads no building again.

`utils/buildingStyle.ts` builds a `Cesium3DTileStyle` whose colour (a `StyleExpression` subclass reading each tag once per feature) packs the building's facade class (from `building`, `amenity`, `aeroway`, `service`, `tower:type` and the other tags in `CLASS_RULES`; red holds the class alone), storeys and a wall-height bucket into the RGB channels, each 228-255 with alpha 1 (near white, so no feature turns translucent). Styled content with no feature evaluates to white. `utils/facadeShader.ts` reads the colour back in the custom shader through `selectedFeatureIdStage()` and decodes it. `applyBuildingStyle` sets the tileset's colour blend to MIX at amount 0, so the packed colour itself is not multiplied into the lit result. The class picks the facade grammar and a wall palette; the hash (`featureHash`, a fraction of the building's latitude and longitude) is not packed but read from the tile's lookup texture (below) and picks one of four palette entries, so neighbours differ. A tile with no lookup yet draws its buildings in colour variant 0.

The same style's `show` hides the buildings and building parts that `setHiddenBuildings` names, for the airport's scenery (`hooks/useSceneryModels.ts`).

Lookup hint: `scripts/shipping/data-generation/build-building-types.py` writes `src/renderer/public/building-types/<ICAO>.json` for each towered airport (OSM tag sets keyed `w<id>`/`r<id>`, or `pw<id>`/`pr<id>` for a building part, a hint per building from a grouping-relation outline, a POI node in the footprint, a site area, an FAA Digital Obstacle File row (`faa_obstacles.py`: tanks, silos, hangars, control towers), a confident Overture Maps place in the footprint (`overture_places.py`) or a cargo name; no landuse priors) and `index.json` (`_meta`, the airports, the attribution).

`services/BuildingTypeService.ts` loads the index once (shared by `load` and `loadAttribution`, and a malformed airport or attribution list makes both reject) and the selected airport's file; `setBuildingTypeLookup` hands it to `buildingStyle.ts`. When a feature's own tags classify as GENERIC, `classifyFeature` classifies the lookup's hint tags for its element key (`elementKey`) instead; a part first tries what it has of its own ("Parts and control towers" below). The data is ODbL, with its licence, its README and the Overture places licence texts beside it.

Parts and control towers: a building part is classed first by its own `part#` control tower tags (the tag list of the first `CLASS_RULES` rule), then by the lookup's hint under its part key (`pw<id>` for a way, `pr<id>` for a relation, from `part#elementType` and `part#elementId`), and only then by its inherited, unprefixed tags and its parent's hint.

A part whose own `part#building:part` or `part#building` is `bridge` skips its part-key hint: in a terminal it is a bridge whatever its height tags say, and in any other parent it takes the parent's class. `man_made=tower` alone never makes a control tower, because it marks any mast.

The build script, not the app, types a tower's shaft (`building=tower_shaft` under the part key), because the app cannot see a part's siblings. It takes the untyped part under a tagged cab part, or, in a control tower mapped as a `type=building` relation with no tagged part, every untyped part below the highest top. The committed lookup data gains these entries only when it is next regenerated.

The data scripts' tests need `osmium` and `shapely`, and skip the osmium-tool smoke test when the tool is missing: `uv run --no-project --python 3.12 --with osmium --with shapely python -m unittest discover -s scripts/shipping/data-generation -p "test_*.py" -v`.

Shape fallback: a building whose own tags and lookup hint both leave GENERIC is typed by footprint shape from its tile's stats (`getTileFeatureStats`), by where its point (`cesium#latitude`/`cesium#longitude`) lies against the aerodrome fences. The fence is three-state (`FenceSide`: INSIDE the selected airport's boundary, OUTSIDE every loaded fence, or NEITHER, which is no position or another airport's fence), built by `fenceArea` in `utils/airportBuildingTyping.ts`. `fenceArea` returns null for a selected airport without a loaded boundary, which turns the shape fallback and its per-tile restyle off. The hangar and garage rules fire on INSIDE only. The hangar rule runs first: area at least `SHAPE_HANGAR_MIN_AREA_M2` (1,500 m²), `cesium#estimatedHeight` at most 20 m, storeys of 2 or fewer or untagged (a negative storey count counts as 0), and no tagged `min_height` or `building:min_level` above 0, since a hangar stands on the ground, gives HANGAR. Then area at least 1,000 m² with 4-8 storeys gives GARAGE, the storeys being tagged levels less `building:min_level`, or those counted from a tagged height (`heightStoreys`): round((height less `min_height`) / 3 m), less a `building:min_level` above 0 when no `min_height` is tagged, at least 0. The house rule fires on OUTSIDE only: an untyped `building=yes` that is not a part, with a footprint of `SHAPE_HOUSE_MIN_AREA_M2` to `SHAPE_HOUSE_MAX_AREA_M2` (50-400 m²), at most 2 storeys (tagged levels, else round((height less `min_height`) / 3 m), else `cesium#estimatedHeight` at most 8 m), and none of `name`, `shop`, `office`, `amenity`, `craft`, `tourism`, `leisure`, `healthcare`, `club`, `brand`, `operator`, gives HOUSE. The thresholds are the `SHAPE_*` constants in `buildingStyle.ts`. The class order is therefore own tags, lookup hint, shape, GENERIC; a building part puts what it has of its own ahead of these (above).

A shape-typed hangar or garage is a guess: a fire station inside the fence gets hangar walls (Oakland Fire Station No. 22, KSFO's United Cargo shed). Headless, KSFO had 9 and KOAK 10 buildings typed HANGAR and none GARAGE, nearly all untagged buildings of 1,500 m² or more at the 3 m default height.

The area test is set by `setShapeFallbackArea(area | null)` and the lookup by `setBuildingTypeLookup` in `buildingStyle.ts`; the airport effect in `CesiumViewer.tsx` runs `startAirportBuildingTyping`, which sets both and restyles once when the airport's lookup load settles (a failed load counts as no lookup; a superseded or unmounted effect applies nothing). Each window, main or inset iframe, holds its own area and lookup; only the main window's viewer clears them. It also loads the boundaries beside the lookup with every airport, so a failed load is tried again. An airport change restyles the whole tileset (`makeStyleDirty`), and so do boundaries that arrive after it was applied, when the airport has one: the area, null until then, is made and set first. A building draws generic until its tile's stats exist; `attachBuildingLookup`'s drain then restyles each tile a pass built, through the private `content.applyStyle(tileset.style)` (guarded, one console error per failing tile), while the fallback is on. `attachBuildingLookup` takes a required `restyleWhen` predicate for this (`isShapeFallbackOn`). `tagValueNumber` and `isBuildingPart` live in the leaf module `utils/buildingTags.ts`, so `buildingBaseLookup.ts` does not import `buildingStyle.ts`.

`services/AerodromeService.ts` loads the bundled aerodrome boundaries once (the Tauri resource `resources/aerodromes.json.gz`, or `/api/aerodromes` in a remote browser; a failed load rethrows and the next call retries) and answers `fenceOf(icao)` (the airport's inside test, or null without a loaded boundary) and `containsAny(lon, lat)` (inside any loaded fence). `containsAny` tests only the boundaries listed under the place's one-degree cell, in an index built on the first question after a load. Both check a cached bounding box first, and are inside when the point lies in some polygon's outer ring and in none of that polygon's holes (each hole belongs to its own outer ring, so an island inside another polygon's hole counts as inside).

A feature is a building part when it carries its own `part#elementId` (`isBuildingPart`); a part reads only its own `part#` tags for levels and height, never its parent building's. Height: a tagged `height` (the `part#` forms for a building part) less `min_height` and less a tagged roof; else, for a non-part, `cesium#estimatedHeight` less `min_height`. A building part with no tagged `part#height` has an unknown height (code 0) and uses the grammar's default storey. Tag numbers accept only a whole or decimal number with an optional `m` (one decimal comma allowed); `4;5` and `30 ft` count as absent. A tagged `roof:height` that is negative or at or above the total is ignored, and one leaving less than one 3 m storey is capped. Storeys are `building:levels` less `building:min_level`; the wall height packs in 2 m buckets, saturating at 54 m.

Classes come from `CLASS_RULES` in `buildingStyle.ts`, in priority order; the earlier rule wins when tags name two:

- control towers (`aeroway=tower`/`control_tower`, `building=control_tower`, `service=aircraft_control`, `tower:type=aircraft_control`/`air_traffic_control`/`airport_control`): grey concrete with narrow window strips, a dark catwalk band and a glazed blue-green cab, dark at night;
- tower shafts (`building=tower_shaft`, a lookup hint for the part under a cab): the same concrete and strips with no cab, dark at night;
- bridges (`building=bridge`, ahead of `aeroway=terminal`, and a part tagged `bridge` in a terminal): the terminal look, a skybridge where the wall is under 6 m;
- terminals (`building=terminal`/`transportation`/`train_station`, `aeroway=terminal`): a glass curtain wall, a skybridge only on a part under 6 m standing `RAISED_PART_M` or more above the ground;
- fire stations (`building=fire_station`, `amenity=fire_station`): apparatus doors;
- hotels (`building=hotel`/`motel`, `tourism=hotel`/`motel`): a window per room;
- parking garages (`building=parking`/`staircase`, `amenity=parking`, `parking=multi-storey`): open slab bands with no lit windows;
- hangars (hangar, industrial, manufacture, factory, `aeroway=hangar`): door panels and ribbed cladding with no windows, their panel seams and ribs box-filtered over the pixel footprint;
- warehouses (`building=warehouse`): tilt-up panels and dock doors;
- tanks (`building=storage_tank`/`tank`/`silo`, `man_made=storage_tank`/`silo`), carports (`building=carport`), static caravans (`building=static_caravan`) and canopies (`building=roof`/`canopy`): their own looks;
- domestic garages and sheds (`building=garage`/`garages`/`shed`/`hut`/`service`): a plain wall;
- houses (house, residential, detached, semidetached_house, terrace, bungalow, dormitory, cabin): small punched windows;
- retail (retail, supermarket, kiosk): storefronts;
- offices (office, commercial, hospital, clinic, college, university, mixed_use): continuous window bands;
- schools and civic buildings (`building=school`/`kindergarten`/`civic`/`public`/`government`/`library`/`community_centre`, `amenity=school`/`kindergarten`/`library`/`townhall`/`community_centre`/`courthouse`): the generic window grid and palette, with their own night lit shares;
- everything else, apartments included: the generic window grid.

Each class has its own look in `facadeShader.ts`, drawn on the fitted grid: framed, recessed windows with sills and mullions, glass, grime and contact darkening on grounded parts only (a part standing `RAISED_PART_M` above the building's ground gets none), and a per-building tint jitter (`tintFactor`, a second hash of the lookup hash) on the wall tone.

A roof (a normal within `FACADE_ROOF_COS` of up) gets no facade: it keeps the tiles' diffuse colour times `FACADE_ROOF_SHADE`.

Fire stations draw apparatus doors on their longest run and on an open run facing away from it (`doorRun`, `DOOR_OPPOSITE_COS`, `DOOR_OPPOSITE_SHARE`). House walls blank some whole bays and always keep one (`houseBayBlank`). Wall tones and brick are lightened (`WALL_LIGHTEN`). Static caravans get a day fill (`CARAVAN_DAY_FILL`): Cesium with HDR off applies a tonemap whose toe crushes a shaded white wall, so without the fill a shaded caravan reads grey.

At night each class lights a share of its windows that follows the local hour: `FACADE_LIGHTS` holds the share at each of `LIT_KNOT_HOURS`, and `litShareAt` (`utils/facadeFit.ts`, mirrored by the shader's `facadeLitShare`) runs linearly between them.

The lit windows cluster in `groupBays` along a row, in a warm, neutral and cool mix with some curtained (`windowLit`, `litGlow`), and a window goes dark at once, with no fade.

A distant lit pane glows by its share of the pixel (`paneCover`), boosted by `LIT_DISTANT_BOOST` once under a pixel; the far tint glows by the hour's share and the mean lit colour (`litMeanLinear`), unboosted. Safety lights (garage strips, canopies, hangar and dock lamps, the terminal wall light) ignore the hour; windows and shop signs follow it.

The hour is the `u_localHour` uniform, set by `useBuildingLitHour`: while fixed time is on with an airport selected, the slider's hour, which is sun time; otherwise the airport's civil hour, daylight saving included (`utils/localHour.ts`). Without a time zone or an airport it is the longitude's hour, the camera's longitude when no airport is selected. Insets get the airport's `tz` through `SerializedAirport`.

When tags name two classes, the earlier rule in `CLASS_RULES` wins. Live shader uniforms are `u_fade`, `u_fadeStart`, `u_fadeEnd`, `u_glassMean` and `u_localHour`.

Building detail (`cesium.buildingEffects`, `full` or `reduced`) sets `u_fade` through `useBuildingEffects`. At `reduced`, distant walls fade to the flat tint without windows by day; the fade eases out as night comes on (`facadeNight`), so nights look the same at both.

Night light on the tileset: `useBuildingNightLight` calls `applySceneryLight`, which also gives the sky and reflections of "Environment-Map Lighting", and applies `lightFactors` with `groundShare` (`utils/naturalLight.ts`) through `applySurfaceLight` (`utils/surfaceLight.ts`). A model takes its light from there, never from `scene.light`, which holds the ground's darkness.

The sun's direct light follows the sun's own part of the light on flat ground (`sunShare`), none at and below the horizon or under a full overcast, so it cannot light walls through the earth, and takes the ground's colour (`groundTint`). The ambient factor, which can pass 1, makes up the rest of the layer's share.

The facade shader adds light that no factor of CesiumJS reaches, so the hook tells it the light outside (`applyFacadeLight`, `utils/facadeLight.ts`): `u_dayShare`, the ground's share, scales the glass's reflection of the day sky and the day fills of caravans and canopies, and `u_nightOn` is 0 without a sun height, when no window is lit and the reflected sky takes no warm tint.

A scenery model's windows and lamps glow at `SCENERY_WINDOW_GLOW` of what its file holds, the level of the OSM buildings' windows. A light whose green is under `SCENERY_WINDOW_MIN_GREEN` of its red counts as a red lamp and keeps its strength, and so do flashing lamps and cabs.

With Globe Lighting off, or before the sun elevation is known, every factor is 1, the sky stays the day sky, reflections stay whole and scenery lamps stay dark. Emissive lit windows are not scaled, and no window of an OSM building is lit. `applySurfaceLight` always assigns `lightColor`, even at full light, because flipping it between defined and undefined rebuilds the draw commands of every drawn tile.

Grid and fade constants are `FACADE_*` in `constants/rendering.ts`, lit-window constants `LIT_*` in `utils/facadeFit.ts` and the per-class shares `FACADE_LIGHTS` in `utils/facadeShader.ts`.

The ground-hemisphere lighting is `utils/environmentMap.ts` with `constants/lighting.ts` (see above). Tests: `utils/buildingStyle.test.ts`, `utils/buildingTags.test.ts`, `utils/facadeShader.test.ts`, `utils/buildingBaseLookup.test.ts`, `utils/environmentMap.test.ts`. Design and options: `docs/plans/osm-buildings.md`; regression captures: `docs/plans/canvases/osm-facades/`.

Floor lines start at each building's own ground. The ion tiles carry no base height, and a tile's model origin can sit on the ellipsoid tens of kilometres away, so `utils/buildingBaseLookup.ts` measures it: when a tile loads (`attachBuildingLookup`, called beside `applyBuildingStyle`), it reads the tile's vertex and index buffers back once (WebGL2 only; a primitive's vertex count is the largest of its position and feature-id `count`s and its largest index plus one, since a Draco-decoded attribute keeps its glTF accessor's shorter `count`), takes each feature's lowest vertex along local up, and builds a per-tile two-row float lookup texture keyed by feature id (`LOOKUP_ROW_GROUND`, `LOOKUP_ROW_TOP`; the shader reads a row through `glslBuildingLookupRead(id, row)`). Row 0 holds the lowest vertex in model coordinates and the metres from the building's ground to it (a raised part's `min_height`). Row 1 holds an unused first channel (written 0), the hash (`featureHash`, also `TileFeatureStats.hash`), the feature's first face index and its face count in the tile's face table (0, 0 when it has none).

A tile is left without a lookup when any of its primitives cannot be read (among the reasons: an index `count` that does not match its buffer's size, an attribute that would run past its buffer, a runtime node with no primitive list) or when its primitives are drawn in different model frames. A tile with no primitives, as the tileset's empty root tile has none, is skipped without a log line. A tile is also left without one when its Cesium model lacks a private field the read uses ("Footgun" below). Vertices and triangles that are not finite are left out of the measurements and the face table.

The face table is a second per-tile float texture, built by `utils/buildingFaces.ts`: three RGBA32F texels per face (plane n,d; s0,s1,u0,L; the run's highest h0, the run's lowest h1, the run's first face index, 0), in rows whose width is a multiple of 3. Faces come per feature from its wall triangles, sorted strong first then largest first and grouped into planes within 0.05 m; runs chain faces into walls (below). A building keeps at most 256 faces (whole runs, longest first) and a tile 65,536 (features in id order). A face stops at the lower of its two end tops (`Face.endTop`, `capAtEnds`), so a gable end holds no rows above its eave. The tiles extrude walls along the ellipsoid normal while a feature's up is geocentric, so wall edges lean about 0.19 degrees from up in the Bay Area; a tolerance for a wall's top grows with height by `FACE_LEAN_SLOPE` (`endTops`), and tall leaning walls keep their full height. Runs link faces by their foot ends (`Face.foot0`, `foot1`): `footEnds` takes the lean out of every vertex, so the link limit is the same at any height. `TileFeatureStats` carries `up`, `north`, `lean`, `faceFirst` and `faceCount` for them.

A run chains faces end to end (`linkFaces`) across turns of at most `RUN_TURN_DEG`, smallest turn first. A link whose faces' tops differ by more than `FACE_TOP_JUMP_M` is kept only where one side's run is narrower than `RUN_STEP_MIN_M`, or the higher side's is narrower than `RUN_STEP_HIGH_MIN_M` (`rejoinStepped`). A rejoined run keeps one row band for all its faces, so its rows stay under the lowest of their tops.

A chain still open may close into a loop through turns up to `RUN_CLOSE_TURN_DEG` between faces whose tops do not differ that much (`closeLoops`, `keepsLoop`): at most `RUN_CLOSE_SHARE_MAX` of its joints that wide, no face over `RUN_CLOSE_FACE_SHARE_MAX` of its length, and the building within the face cap. With two or more wide joints, each run joined also keeps nearly its window band (`RUN_CLOSE_BOTTOM_M`, `RUN_CLOSE_TOP_M`) and stays on its side of `TOWER_STRIP_MIN_M`.

So a round control tower closes into one loop and draws the four window strips of a closed run (`facadeTowerStrips`), not one.

A custom shader has no per-tile uniform, so `installBuildingLookupStage()` wraps Cesium's private `BatchTexturePipelineStage.process`, which adds the `tc3d_buildingLookup` sampler and the `TC3D_BUILDING_LOOKUP` define to each tile's fragment shader and binds that tile's texture. The shader reads it only for a feature id inside the texture's width; any other id keeps the no-lookup defaults.

The same stage binds the face table as the fragment sampler `tc3d_buildingFaces` (WebGL2; a tile with no table gets a shared 3 by 1 zero texture); the facade shader reads it (below).

Builds run in `scene.postRender` under a per-frame budget (`BUILDING_LOOKUP_BUILD_BUDGET_MS`, 4 ms), and a tile builds across frames in steps: read-back, collect wall triangles (1,000 source triangles per step), group them into planes, link runs and caps, publish.

A grouping step sorts and groups wall triangles building by building, up to 1,000 triangles or at most 16,000 plane tests; a building over 1,000 is sorted in a step of its own, and a triangle's scan carries on in the next step. Linking finds the faces that may follow a face through a grid of face starts. A linking step ends after the building that passes 1,000 units of work (wall triangles read, faces linked, candidate pairs examined, and the links and faces looked at to rejoin stepped runs and close loops).

The budget is checked before every step, on the clock passed to `attachBuildingLookup` as its required fifth argument `now` (`CesiumViewer.tsx` passes `() => performance.now()`), and a tile's stats and textures appear only on its publishing render. The building lookup's build budget runs on that clock; tests pass a fixed or hand-advanced clock, never a `performance.now` spy. Textures are released as tiles unload.

A tile whose lookup is not built yet, or is skipped (too many features for the texture limit, unreadable geometry, a missing private model field, mixed model frames, no primitives, a build error, WebGL1), binds a 1 by 2 texture of `emptyLookupTexels()`, made by the same texture factory as built tiles (ground offset -1, hash 0, face range 0) and shows the flat far tint with no floor lines, in colour variant 0. Base, roof and footprint area stay on the CPU, through `getTileFeatureStats`.

Window fitting: the shader matches each wall fragment to its face in the building's slice of the face table (`facadeFace`: the stored face normal gives the along-wall coordinate, the first match wins, the loop is bounded by the 256-face cap) and fits whole windows to the face's run (`facadeFit`). A wall fragment that matches no face, or a tile whose table has no faces, draws plain wall: no windows, slab lines or hangar seams. Across the run, bays n = max(1, round(span / class bay)), with a `FACADE_PIER_M` (0.6 m) pier at each end of an open run and none on a closed loop (periodic), so windows cross the creases inside a run. Rows are fixed first from the wall height (the run's lowest face top less its highest face bottom; `fittedRows`): from the packed level count when the class uses levels, at least ceil(wall / 6 m) and at most the rows that fit at 2.4 m between two thinnest bands (`STOREY_MAX_M`, `STOREY_MIN_M`, `BAND_MIN_M`), at least 1. Then the base band (`FACADE_BASE_BAND_M`, 0.4 m) and parapet (`FACADE_PARAPET_M`, 0.8 m) shrink in proportion, each to no less than `BAND_MIN_M`, before a row is dropped (`fittedBands`), so a short wall keeps a row; a wall under `WALL_MIN_M` draws no openings. Every floor and round takes `FIT_EPS_M` so float32 fits the same rows as doubles. Each run fits on its own, so rows do not continue across stacked building parts. Slab lines and hangar seams follow the fitted grid and draw only inside it. The lit and glass pattern hashes the cell and the run's identity (its first face index), so walls do not repeat each other's pattern. `utils/facadeFit.ts` holds the TypeScript twins (`matchFace`, `fitOpening`, `windowHashes`) that the shader's GLSL mirrors line for line; `utils/facadeFit.test.ts` runs them and `utils/facadeShader.test.ts` pins the GLSL bodies.

The window picks clamp the row at 0 (`pickId`, `cellSeeds`, `groupSeed`), so a lit entry door's foot in the base band takes the ground row's light.

Console lines from `[buildingBaseLookup]`: `a building tile has unreadable primitives (...)` and `a building tile's primitives use different frames` (each once per tileset), `a tile has N features, more than the texture limit`, `a building tile's Cesium model is missing private field <field> (Cesium <version>)` (once per tileset), `WebGL1 cannot read buffers back`. Each ends `show no floor lines and get no shape types`: such a tile has no footprint stats, so the shape rules never type its buildings.

A tileset also logs once `a building tile has more wall faces than the face table holds; N of its features keep none, and their walls show no windows`.

A build that throws logs an error naming the tile (`the building lookup or face table build failed for tile <url>; its facades show no floor lines and get no shape types`).

Footgun: the lookup depends on private Cesium names (`BatchTexturePipelineStage.process`, `ShaderDestination`, `Texture`, `Sampler`, the tile content's `_model`, the model's `_sceneGraph._runtimeNodes`, a runtime primitive's `drawCommand` and the GPU buffer fields). The bind side is checked at startup: `installBuildingLookupStage()` throws, naming the Cesium version, when a name is missing. On the read side, a missing `_model`, `_sceneGraph`, `_runtimeNodes` or `drawCommand` logs the field and the Cesium version once per tileset and drops the tile; the GPU buffer fields are not checked by name, so a Cesium upgrade that renames one shows no floor lines, with at most the warnings above. Re-check `utils/buildingBaseLookup.ts` on every Cesium upgrade.

Footgun: a resource the app bundles (such as `aerodromes.json.gz`) goes into `bundle.resources` of both `src-tauri/tauri.conf.json` and `src-tauri/tauri.macos.conf.json`. The macOS config's array replaces the base one (JSON Merge Patch), so a resource listed only in the base file is missing from the macOS bundle.

### Coordinate Transform Pipeline

```
VATSIM Data (Geographic)
    lat/lon (degrees), altitude (feet MSL)
         ↓
         ├──→ Cesium Rendering Path
         │      ↓
         │   Cartesian3.fromDegrees(lon, lat, alt)
         │      ↓
         │   Cesium Cartesian3 (ECEF)
         │      ↓
         │   Aircraft model/Camera positioning in Cesium
         │
         └──→ Datablock Screen Space Path
                ↓
             viewer.scene.cartesianToCanvasCoordinates()
                ↓
             Screen Coordinates {x, y} (CSS pixels)
                ↓
             Label/leader line positioning on the 2D canvas

See: docs/coordinate-systems.md for detailed explanation
```

## Component Hierarchy

```
App.tsx (root)
├─ TopBar
│   ├─ AirportSelector (modal)
│   ├─ Zulu time display
│   └─ Connection status
│
├─ ViewportManager
│   ├─ Main CesiumViewer (always visible, full screen)
│   │   ├─ Cesium container
│   │   ├─ Babylon canvas overlay (draws nothing)
│   │   └─ Datablock canvas (labels and leader lines)
│   │
│   └─ Inset viewports (array, draggable/resizable)
│        └─ InsetCesiumViewer (delayed initialization)
│             └─ CesiumViewer (isInset=true)
│
├─ ControlsBar (bottom HUD)
│   ├─ Mode toggle (Main Controls / Replay Controls)
│   ├─ Main Controls Mode
│   │   ├─ Camera info (HDG/PIT/FOV or HDG/AGL)
│   │   ├─ View mode toggle (3D/TopDown)
│   │   ├─ Follow status display
│   │   ├─ Defaults menu (Back to Cab where the default camera is in a cab, set and restore default)
│   │   └─ Add inset viewport button
│   ├─ Replay Controls Mode (imported from ReplayControls.tsx)
│   │   ├─ Cab button (where the default camera is in a cab)
│   │   ├─ Playback controls (play/pause/step)
│   │   ├─ Timeline scrubber
│   │   └─ Speed selector
│   ├─ Mods and Scenery button (mods/ModsButton, in both modes; opens ModsModal)
│   ├─ Settings button (opens and closes SettingsDrawer, in both modes)
│   └─ Measure button
│
├─ SettingsDrawer (docked drawer: icon rail and one category page)
│   ├─ DrawerRail (the categories)
│   ├─ SearchField and DrawerOptions (Show advanced, Changed)
│   ├─ SearchPage or ChangedPage (ResultsPage.tsx, in place of the page)
│   └─ CategoryPage (the pages in registry/pages.ts: sections from settings/registry/)
│
├─ ExportWizardModal and ImportModal (opened from the General page; ControlsBar mounts them)
│
│   The About page (registry/about.ts) is a CategoryPage holding panels/AboutPanel.tsx:
│       ├─ App version
│       └─ Map data credits (utils/mapCredits.ts; the main view's own strip is Cesium's credit display, styled in CesiumViewer.css)
│
├─ ModsModal (Mods and Scenery screen: menu and page)
│   ├─ mods/OfficialSceneryPage (desktop only; a mods/SceneryCard per airport)
│   ├─ mods/YourModsPage (switches, Reposition, git repositories)
│   └─ mods/ModErrorsPage
│
├─ ContributeDialog (tower position contribution prompt)
│   └─ GitHub integration for sharing custom positions
│
├─ SceneryBanner (desktop only; offers the selected airport's official scenery)
│
├─ ScenerySplash (desktop only; tells of official scenery)
│
├─ AircraftPanel (right sidebar, collapsible)
│   ├─ Filter controls (search, airport traffic, distance)
│   └─ Aircraft list (sorted by distance)
│        └─ AircraftCard (click to follow, show route)
│
├─ GlobalSearchPanel (Ctrl+K, modal)
│   ├─ Search all VATSIM aircraft
│   └─ Teleport to aircraft or coordinates
│
├─ CommandInput (bottom, terminal-style)
│   ├─ Bookmark save/load (.XX syntax)
│   └─ Command history
│
└─ MeasuringTool (overlay when active)
    └─ Distance measurements on terrain
```

Footgun: a new dialog must register on the modal stack (`useModalRegistration`, or `pushModal` and `popModal` of `uiFeedbackStore`), or `SceneryBanner` and `ScenerySplash` lie over it, and camera keys and shortcuts act under it.

## UI Component Decomposition

### ControlsBar Refactoring

ControlsBar was refactored from a monolithic component into a modular system with a small orchestrator:

```
ControlsBar.tsx (main orchestrator)
    ├─ Imports specialized components based on mode
    ├─ Mode toggle state management
    └─ Delegates rendering to:
         ├─ ReplayControls.tsx
         │    ├─ Cab button (hooks/useCabInUse.ts)
         │    ├─ Playback controls (play/pause/step)
         │    ├─ Timeline scrubber with time display
         │    └─ Speed selector and LIVE button
         │
         ├─ ModsModal.tsx (Mods and Scenery screen)
         │    ├─ mods/OfficialSceneryPage.tsx (mods/SceneryCard.tsx; desktop only)
         │    ├─ mods/YourModsPage.tsx (mods/ModItems.tsx, mods/ModReposSection.tsx)
         │    └─ mods/ModErrorsPage.tsx
         │
         ├─ SettingsDrawer.tsx (category container)
         │    ├─ Docked drawer with an icon rail
         │    └─ Renders the current category's page; About is settings/panels/AboutPanel.tsx
         │         ├─ App version
         │         └─ Map data credits: Cesium ion logo, © OpenStreetMap contributors, the building-type ODbL line, the lines from building-types/index.json (BuildingTypeService.loadAttribution), then the credits Cesium collected
         │              for the terrain and imagery in use when the page opened (read once through utils/mapCredits.ts; the main viewer registers its CreditDisplay with setMapCreditSource in useCesiumViewer.ts)
         │
         ├─ ExportWizardModal.tsx and ImportModal.tsx (opened from the General page)
         │
         └─ ContributeDialog.tsx
              └─ GitHub contribution prompt for tower positions
```

**Utilities Created:**
- `utils/formatting.ts`: Shared time/angle formatting functions (`formatTime`, `formatAngle`)

**Key Changes:**
- FOV slider removed from controls bar (users use mouse wheel)
- Heading display no longer shows degree symbol (aviation convention)
- Settings are in a drawer, one page per category

**Benefits:**
- A much smaller main file
- Settings grouped by category for better UX
- Easier to locate and modify specific settings
- Reduced cognitive load for developers and AI agents
- Reusable formatting utilities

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

## Performance Optimizations

### Memory Management

The aircraft model pool preloads its `Cesium.Model` primitives (`AIRCRAFT_POOL_SIZE`), and `utils/aircraft/modelPool.ts` holds its bookkeeping: each slot's URL and FSLTL flag describe the model in it or on its way into it (an empty URL names none). A released slot is hidden and keeps both, and an aircraft first gets a free slot that already holds its file. A hidden model whose textures are ready is updated only every `HIDDEN_MODEL_UPDATE_INTERVAL` frames, spread over the pool.

```
Tile Caching Strategy
    ├─ In-memory: 50-5000 tiles (user configurable)
    ├─ Service Worker: 0.1-10 GB disk cache
    └─ Terrain quality changes: Evict cache before loading new tiles

Viewport Optimizations for Insets
    ├─ MSAA from the inset setting (2x, 4x or match main)
    ├─ Shadows, 3D buildings, outlines and tile preloading from their inset switches
    ├─ Terrain screen-space error from the inset setting (16, 12 or match main)
    └─ Tile cache from the inset setting (50, 200 or match main), with no ten-times trim allowance

Distance-Based Filtering
    ├─ VATSIM store filters pilots by distance from reference position
    ├─ Interpolation works out only the draw range (the data radius plus a margin, and followed aircraft)
    ├─ Render culling (hooks/useRenderCulling.ts) picks the closest aircraft within the data radius and camera frustum, up to the maximum count; the followed one is always among them
    │    ├─ labelAircraft: all of those picked, whatever their size on screen
    │    └─ filteredAircraft (models): leaves out those too small on screen (MIN_SCREEN_PERCENTAGE), never the followed one
    ├─ Labels filtered by labelVisibilityDistance setting
    ├─ A label without a model sizes its leader line from aircraftDimensionsService (hooks/labelWingspan.ts), so it starts no model conversion
    └─ Weather visibility culling hides labels beyond the drawn fog (utils/drawnFog.ts)
```

### Update Frequencies

```
VATSIM API: 15s actual updates, 1s poll interval
RealTraffic API: ~2-3s updates via WebSocket
Weather API: 5 minute refresh interval
Aircraft Interpolation: 60 Hz (every frame)
Aircraft Models: 60 Hz position updates
Aircraft Labels: 60 Hz projection updates
AircraftPanel List: 1 Hz refresh tick (UI only)
Frame-timing log: 5 second interval, written only below 50 FPS
```

## Error Handling

### Graceful Degradation

```
Cesium Ion Token Missing
    └─ Shows error in TopBar, viewer still functions with default imagery

VATSIM API Failure
    ├─ Retries on next poll interval (3s)
    └─ Shows connection status in TopBar

Weather API Failure
    ├─ Retries on next refresh (5 min)
    └─ Continues with last known weather data

Model Loading Failure
    ├─ Logs error to console
    ├─ Restores the slot's record of the model it still holds (an emptied URL stays empty)
    └─ Retries on the next frame

Terrain Sampling Failure
    ├─ Falls back to geoidOffset = 0
    └─ Aircraft positioning slightly off (~30m) but functional
```

## File Organization

```
src/renderer/
├─ components/
│   ├─ CesiumViewer/
│   │   └─ CesiumViewer.tsx (orchestrates hooks)
│   ├─ UI/
│   │   ├─ ControlsBar.tsx (main controls orchestrator)
│   │   ├─ ReplayControls.tsx (replay UI mode)
│   │   ├─ SettingsDrawer.tsx (docked settings drawer)
│   │   ├─ ModsModal.tsx (Mods and Scenery screen)
│   │   ├─ mods/ (its button, pages and mod cards)
│   │   ├─ ExportWizardModal.tsx, ImportModal.tsx (settings files)
│   │   ├─ ContributeDialog.tsx
│   │   ├─ settings/
│   │   │   ├─ CategoryPage.tsx (pages built from registry/)
│   │   │   ├─ DrawerRail.tsx (the categories)
│   │   │   ├─ SearchField.tsx, DrawerOptions.tsx, drawerView.ts (search field, switch, what fills the drawer)
│   │   │   ├─ ResultsPage.tsx, settingSearch.ts, changedFilter.ts, changedHooks.ts (search and Changed views)
│   │   │   ├─ pageRules.ts, SettingRow.tsx, SettingTags.tsx (what a page shows, rows and their tags)
│   │   │   ├─ registry/ (one file of settings per category)
│   │   │   └─ panels/ (hand-written rows; AboutPanel.tsx is the version and map data credits)
│   │   └─ ... (other UI components)
│   └─ Viewport/ (ViewportManager, ViewportContainer, InsetCesiumViewer)
│
├─ hooks/
│   ├─ Core Cesium hooks (useCesiumViewer, useTerrainQuality, etc.)
│   ├─ Aircraft hooks (useAircraftInterpolation, useAircraftModels, etc.)
│   ├─ interpolation/ (the interpolation loop's per-frame modules)
│   ├─ Camera hooks (useCesiumCamera, useCameraInput, etc.)
│   ├─ Frame hook (useFrameListeners: per-frame Babylon sync and render, GPU timers, camera-position tracking)
│   └─ Babylon hooks (useBabylonOverlay, useBabylonCameraSync, etc.)
│
├─ stores/
│   ├─ aircraftFilterStore.ts
│   ├─ aircraftRemovalListeners.ts (subscribers told when the timeline drops aircraft; imports nothing)
│   ├─ aircraftTimelineStore.ts (observation store: each aircraft's samples, actions and broadcasts)
│   ├─ airportStore.ts
│   ├─ datablockPositionStore.ts
│   ├─ displayLagLog.ts (how far display time lay behind in live frames; imports no store)
│   ├─ displayOffsets.ts (the lag an instant replay draws with; imports no store)
│   ├─ droppedSamples.ts (what left the live timelines, kept for saved files and buffer replays; imports no store)
│   ├─ globalSettingsStore.ts (shared across devices)
│   ├─ heldUpdates.ts (live updates, source drops and removals held during a buffer replay; imports no store)
│   ├─ indexingStore.ts (MSFS model indexing progress)
│   ├─ insetSceneryStore.ts (the airport scenery an inset received)
│   ├─ measureStore.ts
│   ├─ observationSearch.ts (searches of sample lists; imports no store)
│   ├─ olderUpdates.ts (held updates that go past the timeline on the return to live; imports no store)
│   ├─ pruneObservations.ts (what a live timeline keeps; imports no store)
│   ├─ realTrafficStore.ts (RealTraffic connection state)
│   ├─ recordedObservations.ts (a recording's lists, stretch by stretch; imports no store)
│   ├─ replayStore.ts
│   ├─ runwayStore.ts
│   ├─ sceneryStore.ts (official scenery: airports, installs, removals; desktop only, not persisted)
│   ├─ settingsStore.ts (local per-browser settings)
│   ├─ timeline/ (parts of the observation store)
│   ├─ uiFeedbackStore.ts
│   ├─ updateStore.ts
│   ├─ vatsimStore.ts
│   ├─ viewportStore.ts (PRIMARY CAMERA STORE)
│   ├─ vnasStore.ts (vNAS connection state)
│   ├─ weatherStageStore.ts (dev-only drive aids of the cloud and fog stage, not persisted)
│   └─ weatherStore.ts
│
├─ services/
│   ├─ VatsimService.ts (VATSIM API client)
│   ├─ MetarService.ts (METAR weather parsing)
│   ├─ RealTrafficService.ts (RealTraffic WebSocket client)
│   ├─ AircraftModelService.ts (model lookup and matching)
│   ├─ MSFSModelConversionService.ts (FSLTL/AIG model conversion)
│   ├─ AircraftDimensionsService.ts (aircraft size data for scaling)
│   ├─ ModService.ts (custom model loading)
│   ├─ RunwayService.ts (runway data for flight phase)
│   ├─ ExportImportService.ts, SettingsTreeBuilder.ts, settingsFile*.ts (settings files)
│   └─ UpdateService.ts (app update checking and the app restart)
│
├─ utils/
│   ├─ enuTransforms.ts (coordinate conversions)
│   ├─ formatting.ts (time/angle formatting utilities)
│   ├─ interpolation.ts (physics-based aircraft movement)
│   ├─ remoteMode.ts (Tauri vs browser detection, API base URL)
│   ├─ tauriApi.ts (unified API for Tauri commands and HTTP)
│   ├─ towerHeight.ts (tower position calculation)
│   ├─ frameStats.ts (median/p95 over a rolling sample window)
│   └─ performanceMonitor.ts (phase timers, GPU timers, longtask attribution, 300-frame window in dev builds)
│
├─ types/
│   ├─ aircraft-timeline.ts (debug timeline snapshots)
│   ├─ airport.ts (Airport data structures, tower height)
│   ├─ babylon.ts (scene options, ENU transforms, weather visibility)
│   ├─ camera.ts (ViewMode, FollowMode, CameraState, etc.)
│   ├─ exportImport.ts (settings backup/restore)
│   ├─ fsltl.ts (MSFS model types, MSFSModelSettings)
│   ├─ mod.ts (modding system types, manifest formats)
│   ├─ performance.ts (PerformanceMetrics, FrameWindowSummary)
│   ├─ realtraffic.ts (RealTraffic API types)
│   ├─ replay.ts (replay snapshots, playback state)
│   ├─ settings.ts (grouped settings interfaces)
│   ├─ vatsim.ts (Pilot, AircraftState, InterpolatedAircraftState)
│   ├─ viewport.ts (Viewport, ViewportLayout, etc.)
│   ├─ vnas.ts (vNAS session types)
│   └─ weather.ts (CloudLayer, FlightCategory, precipitation, etc.)
│
├─ constants/
│   ├─ api.ts (endpoints, poll intervals)
│   ├─ babylon.ts (scene/camera settings, visibility thresholds, lighting)
│   ├─ camera.ts (FOV/pitch limits, speeds)
│   ├─ units.ts (unit conversions, KNOTS_TO_MS)
│   ├─ rendering.ts (model pool, shadows, colors)
│   ├─ replay.ts (buffer size, snapshot interval)
│   └─ weather.ts (cloud/fog, lightning and wet ground params, layer geometry, animation)
│
└─ docs/
    ├─ coordinate-systems.md (detailed coordinate system documentation)
    └─ architecture.md (you are here)
```

## Further Reading

- [Coordinate Systems](./coordinate-systems.md) - Geographic, Cartesian3, ENU conversions
- [CLAUDE.md](../CLAUDE.md) - Development guide for LLM agents
- [Cesium Documentation](https://cesium.com/docs/)
- [Babylon.js Documentation](https://doc.babylonjs.com/)

External services:
- **Cesium ion**: terrain and imagery, with a user-provided access token (a free tier exists).
- **VATSIM data feed**: `https://data.vatsim.net/v3/vatsim-data.json`, polled every second.
- **RealTraffic**: optional real-world ADS-B traffic with about 2-3 s updates, with a license key subscription.
- **Airport database**: the `mwgg/Airports` raw JSON on GitHub, fetched at startup.
- **Runway database**: the OurAirports `runways.csv`, fetched live with a bundled fallback; missing end heights come from `runway-elevations.json` ("Runway Heights").
- **Aviation Weather**: `https://aviationweather.gov/api/data/metar` for METAR, refreshed every 5 minutes.
- **FSLTL and AIG models**: optional MSFS aircraft models from the Community folder, converted on the fly ([msfs-model-conversion.md](msfs-model-conversion.md)).
