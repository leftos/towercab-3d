# Aircraft drawing

How the interpolated aircraft are drawn: which of them a window works out, their models, the pushback tugs, their datablocks and leader lines, and the flight phase shown for them. The interpolated state comes from [aircraft-timeline.md](aircraft-timeline.md), their height, contact and gear from [aircraft-contact.md](aircraft-contact.md), and their light is in [sky-and-light.md](sky-and-light.md). Back to the [index](../architecture.md).

## Tasks

Files are in the order to read them, under `src/renderer/` except `tests/`, `scripts/`, `src-tauri/`, `docs/` and `USER_GUIDE.md`, which are at the repo root.

| Task | Files, in order | Deep doc |
|---|---|---|
| Aircraft rendering (motion, models, datablocks) | `hooks/useAircraftInterpolation.ts` → `components/CesiumViewer/CesiumViewer.tsx` → `hooks/useCesiumViewer.ts` (the pool of `Cesium.Model` primitives: aircraft are pooled primitives, not entities) → `hooks/useAircraftModels.ts` (pool slots and model swaps) → `utils/aircraft/drawnAircraft.ts` (what the last frame showed) → `utils/aircraft/modelPool.ts` (slot choice, release, load bookkeeping, hidden-model updates) → `utils/modelOrientation.ts` (`aircraftModelHeading`) → `hooks/useCesiumLabels.ts` → `tests/modelPool.test.ts` → `tests/motion/` | "The model pool" and "Step 5" below; [aircraft-timeline.md](aircraft-timeline.md); [aircraft-contact.md](aircraft-contact.md) |
| Change aircraft model orientation, scale or anchors (the ground points measured on a model) | `hooks/interpolation/timelineState.ts` (pitch and roll) → `hooks/interpolation/flareAttitude.ts` → `hooks/useAircraftModels.ts` (the model matrix and height offset) → `utils/aircraft/modelPool.ts` (`drawnPlacement`) → `utils/modelOrientation.ts` (`aircraftModelHeading`) → `services/AircraftModelService.ts` (`scale`, `rotationOffset`) → `utils/aircraft/closestScale.ts` (`closestMatchScale`) → `utils/aircraft/matchModel.ts` (its closest matches) → `services/AircraftDimensionsService.ts` → `public/aircraft-dimensions.json` → `utils/gltfAnimationParser.ts` (`getModelGroundData`) → `types/mod.ts` → `MODDING.md` → `hooks/useAircraftModels.test.ts`, `tests/modelPool.test.ts`, `utils/aircraft/closestScale.test.ts` | "The model pool" and "Step 5" below; "Task Index" in the [index](../architecture.md) for the axes |
| Read something from a model file (ground height, nose wheel, clips) | `utils/gltfAnimationParser.ts` → `utils/gltf/groundDataComputation.ts` → `utils/gltf/noseWheelReader.ts` → `utils/gltf/noseWheel.ts` → `utils/gltf/types.ts` → `hooks/useAircraftModels.ts` → `scripts/shipping/conversion/convert_fsltl_batch.py` → `tests/modelGroundData.test.ts`, `tests/builtinNoseWheels.test.ts`, `utils/gltf/noseWheel.test.ts`, `utils/gltf/noseSteering.test.ts`, `utils/gltf/noseWheelFaults.test.ts` | "What is read from a model file" below |
| Change the pushback tug (when it shows, where it stands, how it is drawn, its lamps and night light) | `utils/aircraft/pushbackTug.ts` → `constants/pushbackTug.ts` → `utils/tugPlacement.ts` → `utils/tugTracker.ts` (what is kept for each aircraft from frame to frame) → `utils/tugModel.ts` (the nose of the model drawn, the poses of the tug's parts) → `utils/gltf/noseWheel.ts` → `utils/gltf/noseSteering.ts` → `utils/gltfAnimationParser.ts` (`poseClip`) → `utils/noseWheelSteering.ts` → `utils/aircraft/runwayGeometry.ts` (`isOnRunway`) → `hooks/usePushbackTugs.ts` → `utils/tugReport.ts` → `utils/tugPool.ts` → `utils/sceneryLight.ts` (`createTugShader`) → `utils/lampFlash.ts` → `utils/facadeNight.ts` → `hooks/useAircraftDataSource.ts` (the beacon's clock) → `hooks/useAircraftModels.ts` → `utils/aircraft/drawnAircraft.ts` (what was drawn) → `stores/timeline/sourceDropRemoval.ts` → `stores/droppedSamples.ts` → `hooks/useAgentHarness.ts` → `types/harness.ts` (`TugsHandle`) → `types/settings.ts` → `stores/settingsStore.ts` → `components/UI/settings/registry/models.ts` (the setting) → `scripts/dev/tugs/pushReplay.ts` → `tests/motion/pushbackTug.test.ts`, `utils/aircraft/pushbackTug.test.ts`, `utils/gltf/noseSteering.test.ts`, `utils/tugPlacement.test.ts`, `utils/tugTracker.test.ts`, `utils/tugModel.test.ts`, `utils/tugPool.test.ts`, `hooks/usePushbackTugs.test.ts`, `hooks/usePushbackTugs.night.test.ts`, `utils/sceneryLight.test.ts`, `utils/tugReport.test.ts`, `stores/pushbackTugsSetting.test.ts`, `tests/pushReplay.test.ts` | "The pushback tugs" below; [pushback-tug.md](../plans/pushback-tug.md) |
| Which aircraft a window processes and draws (range and distance filters) | `hooks/useAircraftInterpolation.ts` → `stores/aircraftTimelineStore.ts` (`getInterpolatedStates`) → `stores/vatsimStore.ts` (`setReferencePosition`, `refilterPilots`) → `components/CesiumViewer/CesiumViewer.tsx` (`setRefPosIfChanged`) → `stores/viewportStore.ts` (`followAircraft`) → `hooks/useRenderCulling.ts` → `hooks/useAircraftFiltering.ts` → `hooks/useCesiumLabels.ts` → `tests/motion/interpolationRange.test.ts` | "Which aircraft are drawn" below |
| Change when VATSIM reads touchdown and Rollout | `utils/aircraft/flightPhaseDetector.ts` (`isTouchedDown`) → `utils/aircraft/phaseStabilization.ts` (`readGround`) → `utils/aircraft/drawnContact.ts` (`isDrawnOnTerrain`) → `utils/aircraft/phaseStabilization.ts` (`reportedMotion`) → `hooks/interpolation/groundBlend.ts` (`groundBlendWeightFor`) → `tests/motion/harness.ts` → `tests/motion/vatsimTouchdown.test.ts` → `tests/motion/motion.test.ts` → `tests/motion/phase.test.ts` | "Flight phases and runway labels" below |
| Change a runway label (Lined up, Rolling, Rollout) | `utils/aircraft/runwayStay.ts` → `utils/aircraft/phaseStabilization.ts` → `tests/motion/rollLabels.test.ts` | "Flight phases and runway labels" below |
| Change which runway or end a label names | `utils/aircraft/runwayGeometry.ts` → `utils/aircraft/flightPhaseDetector.ts` → `utils/aircraft/phaseStabilization.ts` (`updateRunway`) → `utils/aircraft/runwayStay.ts` → `utils/aircraft/runwayGeometry.test.ts`, `tests/motion/runwayNames.test.ts` | "Flight phases and runway labels" below |
| Use an aircraft's flight phase elsewhere, or feed a flight-phase or shot director | `utils/aircraft/types.ts` → `utils/aircraft/flightPhaseDetector.ts` (`detectFlightPhase`) → `utils/aircraft/phaseStabilization.ts` → `constants/flightPhase.ts` → `utils/smartSort.ts` (`calculateSmartSort`) → `components/UI/AircraftPanel.tsx` (the one caller) → `hooks/useAircraftInterpolation.ts` → `stores/aircraftTimelineStore.ts` → `services/RunwayService.ts` → `types/airport.ts` → `tests/motion/phase.test.ts` | "Flight phases and runway labels" below |
| Datablocks and leader lines (draw, layout, click, weather culling, hiding behind buildings) | `hooks/useCesiumLabels.ts` → `hooks/labelWingspan.ts` (leader line wingspan) → `utils/labelLayout.ts` → `hooks/useDatablockLayer.ts` → `utils/datablockDraw.ts` → `stores/datablockPositionStore.ts` → `hooks/useLabelFollowClick.ts` → `hooks/useInsetLabelClickGuard.ts` → `components/CesiumViewer/CesiumViewer.tsx` (`findAircraftAtPosition`) → `hooks/useDatablockWeather.ts` → `utils/weatherVisibility.ts` → `utils/drawnFog.ts` → `hooks/useLabelOcclusion.ts` → `hooks/labelOcclusion.glsl.ts` → `utils/labelOcclusion.ts` → `hooks/useSceneryModels.ts` → `utils/groundedModel.ts` → `tests/weatherVisibility.test.ts`, `tests/labelLayout.bounds.test.ts`, `hooks/labelWingspan.test.ts`, `hooks/useLabelOcclusion.test.ts`, `utils/labelOcclusion.test.ts` | "Step 6" below |
| Change which lights of an aircraft are on, or how its flashes are shifted | `utils/aircraft/lightState.ts` → `utils/aircraft/runwayGeometry.ts` (`runwayUnder`) → `utils/aircraft/lightState.test.ts` | "The aircraft's lights" below |

## Which aircraft are drawn

**Draw range.** Each frame `useAircraftInterpolation.ts` passes `getInterpolatedStates` a `DrawRange`: the reference position, the data radius (`aircraftDataRadiusNM`) and the callsigns any viewport follows, which are kept at any distance. With no reference position nothing is worked out.

The store leaves out an aircraft more than `DRAW_RANGE_MARGIN_NM` past the radius before working out its position (`isBeyondDrawRange`: the newest stored observation in live playback, else the position at display time), and the hook then drops what it did work out beyond the exact radius (`isOutsideDrawRadius`).

A skipped aircraft loses its last rendered position and reconciliation and, in live playback, has its display delay settled at its target (`skipAircraft`), so it comes back at its true place; its timeline, last known heading and learned resting height stay.

```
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

## Flight phases and runway labels

Flight phase detection (`utils/aircraft/flightPhaseDetector.ts` raw phase, `phaseStabilization.ts` dwell and sticky exits) runs on the aircraft's displayed time (`InterpolatedAircraftState.displayTime`), not the wall clock, so a label follows the drawn aircraft live and in replay.

**Which runway.** On the ground an aircraft is on a runway (`occupiedRunway`, `utils/aircraft/runwayGeometry.ts`) when it is on its surface and points within `RUNWAY_ALIGNMENT_DEG` of the line between the two ends' coordinates, and the name is the end it points away from. Of several it takes the one it fits best, across and in direction together. One on a surface that it does not point along is only crossing it: it reads Taxi, with no runway.

The surface reaches half the runway's width plus `RUNWAY_WIDTH_BUFFER_FT` either side of that line, between the two ends and past each of them by what the runway's length has over the distance between the ends, at any heading (`isOnRunway`): in the data an end's coordinate may be its displaced threshold. Past that pavement only an aircraft along the runway is on it, for `RUNWAY_END_MARGIN_FT`; one standing across there is not, and may read Hold short.

An end without both coordinates has none, and a runway with such an end, or with ends closer than `RUNWAY_MIN_LINE_FT`, has no surface. Finals and climb-outs aligned with a runway take their end along the same line (`findAlignedRunway`), or by the end's heading where the ends are one point.

The name belongs to the phase shown (`updateRunway`, `phaseStabilization.ts`), so it does not change while another phase waits out its dwell, and a roll keeps it through a frame with no runway. Rollout after a landing keeps the end landed on, also through a backtrack or a helicopter's hover-taxi, until the aircraft flies again, taxis off the runway, or is shown Rolling at `ROLL_CERTAIN_SPEED_KTS` or more; a later rollout then names the end that takeoff ran from.

The phase clock holds through the small backward steps of live display time; a step back larger than `DISPLAY_TIME_REGRESSION_TOLERANCE_MS` (a replay scrubbed back), or a jump forward of more than 30 s, drops the aircraft's phase state and history. An airport change drops every aircraft's in `calculateSmartSort`, before the first detection against the new runways, and so does deselecting the airport (`resetPhases` in `airportStore.ts`).

Opening a file drops every aircraft's too ("Opening a file" in [aircraft-replay.md](aircraft-replay.md)).

Touchdown is read from the source: vNAS ground contact (`inContact`, when it reports a height above ground) or the ground flag (RealTraffic, ADS-B). Over the runway after an approach an aircraft at `ROLL_MIN_SPEED_KTS` or more reads Short final until then, naming the runway under it and the end its track runs along; a slower one, as in a hover, gets a runway surface label.

Once shown Rollout, it reads Short final again only at `SHORT_FINAL_AGAIN_MIN_SPEED_KTS` or more, or leaves the runway labels by climbing away.

A source that says nothing of ground contact (VATSIM, and vNAS recordings with neither field) is read from the picture (`hasTouchedDownAsDrawn`): the aircraft has touched down when it is drawn fully on the terrain (`isDrawnOnTerrain`).

One whose reports read too high is never drawn there, so it also counts when the shared `inContact` holds and it is running level while slowing or slow (under `GROUND_MAX_SPEED_KTS`). Level means descending less than `LEVEL_TOUCHDOWN_MAX_DESCENT_FPM`, and no frame that climbs faster than `CLIMBING_THRESHOLD_FPM` counts.

Level and slowing are read from the reports the drawn position lies between (`reportedMotion`), since a frame's own rates are not measured on slow frames and in fast replay. Without such reports only a slow aircraft counts, level by the frame's rate.

Once shown rolling an aircraft is let go later than it was taken, so the label does not flicker: it stays down while the shared contact holds and it is not climbing, and in a climb while drawn under `TOUCHDOWN_AGL_FT`.

Two limits: a touch and go that reads about 30 ft high shows Go-around and never Rollout, and a landing that reads high on a falling runway shows Rollout only once it slows.

While the newest report shown is from vNAS, RealTraffic or ADS-B (`isReportedOften`), an aligned aircraft on the runway is labelled from its stay there (`utils/aircraft/runwayStay.ts`): evidence of a landing, whether it was called Rolling, the lowest speed since the landing, a stop since, and how it was first seen.

A landing is evidenced by an approach, or for an aircraft first seen on the runway by its speed, a steady or falling speed and its flight plan (`isFirstSeenLanding`); speed gained on the runway never is. It reads Rollout until it takes off again (`takesOffAgain`): well above its lowest speed at `ROLL_CERTAIN_SPEED_KTS` or more, or accelerating away from a stop on the ground.

With no landing it reads Lined up below `ROLL_MIN_SPEED_KTS`; above that it reads Rolling once accelerating, at `ROLL_CERTAIN_SPEED_KTS` or more, or if already called Rolling, and Lined up otherwise. The labels still wait out their dwell, except on an aircraft's first frame.

VATSIM keeps the scored rule: an aligned aircraft below `ROLL_MIN_SPEED_KTS` reads Lined up, and above it a roll is told from a landing by scores (`classifyRollPhase`). A confirmed landing roll keeps Rollout at low speed until the aircraft turns off or taxis.

The measured acceleration (`computeWindowedAcceleration`) scores only at `ROLL_ACCELERATION_MIN_SPEED_KTS` or more, since a VATSIM aircraft below that may be taxiing or slowing into a line-up.

No source reads Climbing or Go-around on the ground. A go-around needs a sustained approach behind it and, from vNAS, RealTraffic or ADS-B, `GO_AROUND_MIN_GAIN_FT` gained over the lowest recent height, and after a touchdown a new approach counts only once `NEW_APPROACH_MIN_HEIGHT_FT` above it.

## The model pool

The aircraft model pool preloads its `Cesium.Model` primitives (`AIRCRAFT_POOL_SIZE`), and `utils/aircraft/modelPool.ts` holds its bookkeeping: each slot's URL and FSLTL flag describe the model in it or on its way into it (an empty URL names none). A released slot is hidden and keeps both, and an aircraft first gets a free slot that already holds its file. A hidden model whose textures are ready is updated only every `HIDDEN_MODEL_UPDATE_INTERVAL` frames, spread over the pool.

While the wanted model is being converted or loaded, or after its load failed, the slot goes on showing the model it has, drawn with the rotation offset and scale that model was last drawn with (`drawnPlacement`), never the wanted one's.

The scale is per model-frame axis: x runs along the fuselage, y along the wings and z is height, so a closest match takes its length ratio on x, its wingspan ratio on y and their average on z (`closestMatchScale`, `utils/aircraft/closestScale.ts`), and the height offset scales by z.

```
Model Loading Failure
    ├─ Logs error to console
    ├─ Restores the slot's record of the model it still holds (an emptied URL stays empty)
    └─ Retries on the next frame
```

The main view also reports how each load ended (`tellLoadEnded` in `hooks/useAircraftModels.ts`), and a converted model that failed is looked up again ([Model Matching Flow](../msfs-model-index.md#model-matching-flow)). An inset reports nothing.

## What is read from a model file

`parseGroundDataFromUrl` (`utils/gltfAnimationParser.ts`) downloads a model file once and caches a `ModelGroundData` by URL: the lowest point with the gear up and down, the nose wheel (`noseWheel`) with its steering, and the node names and `model_scale` factor (`nodes`) that the lights of a converted model are fitted by. `useAircraftModels` uses the heights, and `usePushbackTugs` places a tug by the nose wheel of the model on screen and turns it by its steering ("The pushback tugs" below).

The heights of a glTF 2.0 file are those of its lowest vertex in the gear's pose (`computeMinYAtGearState`, `utils/gltf/groundDataComputation.ts`), since the box of a part posed turned reaches below the part. A part whose positions cannot be read counts with its box. A glTF 1.0 file's heights come from its accessors' `min` and `max` (`parseGroundDataGltf1`).

The nose wheel (`utils/gltf/noseWheelReader.ts`) of a glTF 2.0 file is found with the gear down, by the first of three rules that answers (`findNoseWheels`, `utils/gltf/noseWheel.ts`):

1. The node a centre wheel clip turns.
2. The frontmost small part on the centreline that ends within `GROUND_REACH_M` of the model's lowest point.
3. A share of the length behind the tip (`TIP_TO_WHEEL_SHARE`).

A file does not say which way its nose points, so both ends of both horizontal axes are kept, and `noseWheelAt` picks one by the model's yaw offset.

A glTF 1.0 file has no steering and goes by rule 3, unless it is a built-in file: `constants/builtinNoseWheels.ts` holds their wheels, matched by file name and both ends of the model. `scripts/dev/builtin-nose-wheels.ts` writes it from the model files and each type's real distance from nose tip to nose gear.

The steering (`utils/gltf/noseSteering.ts`) is the sweep of a nose steering clip, with its neutral at the middle of the sweep, or at its first key for a full turn (`FULL_TURN_DEG`), which is straight at both ends: an angle to the other side is counted back from the last key. It can reach far past a real nose wheel's limit, so what draws it holds the angle.

What a failure costs, each with a line in the log:

- A file that cannot be fetched or read is remembered until `clearAnimationCache` and not downloaded again; its aircraft stand at the fallback height offset.
- A nose wheel that cannot be read leaves `noseWheel` null, and the ground heights stand.
- A steering clip that cannot be read costs only the steering. A gear clip that the nose wheel reading cannot read leaves its parts at rest.

## The pushback tugs

`hooks/usePushbackTugs.ts` draws a tug at the nose of each aircraft being pushed back, while `graphics.pushbackTugs` is on (on by default; "Pushback tugs" in Settings, Aircraft models, "Look and motion"). Every view with aircraft runs it: the main view, insets and browsers.

It draws in `preRender` from the aircraft `useAircraftModels` says the frame shows, so it is called after that hook, or a tug would follow the frame before. Samples come from `drawnTimelines`, and what a source drop took from `droppedOf`.

An aircraft is searched for a push only once its samples show a backward step (`hasBackwardStep`, `utils/aircraft/pushbackTug.ts`), since a search over a long recording costs much. A window that has not loaded the runways or the aircraft dimensions, as an inset has not, loads them at the first such sample; until the runways are there every sample counts as on one.

The models have slots of their own, not the aircraft's (`TugPool`, `utils/tugPool.ts`; `TUG_POOL_SIZE`), loaded as pushes need them and counted in `aircraftModelLoads`. With more tugs than slots the nearest to the camera are drawn.

On a model with a steering clip the nose wheels stand at the angle of the tow bar or the low tug, hold it while the tug drives off and go straight as it fades (`NoseWheels`, `utils/noseWheelSteering.ts`, which poses the clip through `poseClip`). Straight is the clip's neutral. A model whose aircraft has no tug to draw in a frame is put straight again, as is every turned one when all is forgotten.

A tug has its own colours in every view, from straight above too.

After dusk its head lamps, tail lamps, lamp band and beacon glow, as far as `sceneryNightGlow` says, so by day and with Day and night light off nothing does. Every tug model of a window draws with one shader (`createTugShader`, `utils/sceneryLight.ts`), which colours the emissive light by the vertex colour. The hook owns that shader and destroys it after the pool.

`TugPool` marks the model's `beacon` material as flashing while it loads (`markFlashingMaterial`, `utils/lampFlash.ts`), and warns once for a model file that has none. The beacon flashes `TUG_BEACON_FLASHES_PER_MINUTE` times a minute by `getAircraftDataSource().timestamp`: the wall clock while live, the replay's clock otherwise.

A tug stands at its aircraft's height plus the difference in globe height between the two places, held within `MAX_GROUND_DIFFERENCE_M`, asked again as either moves and while tiles load.

Everything remembered goes with the setting, the airport and the viewer, when the timelines are emptied and when a file is opened or closed; an instant replay keeps it. A failed load logs `[Tugs] Failed to load` and is retried at the aircraft's next push; a tug that cannot be drawn logs `[Tugs] Could not draw the tug of` once for its aircraft.

The dev harness's `window.__tc3d.tugs` (`tugHandle`) answers for its own window: `state()` lists the tracked tugs, and `why(callsign)` says why an aircraft has none, with the reasons documented on `TugsHandle` (`types/harness.ts`) and worked out in `utils/tugReport.ts`. Neither call changes what is drawn or remembered.

All the work `usePushbackTugs` does in a frame is timed as `tugUpdate` (`performanceMonitor`), which `perf().current` and `perf().window` report.

`node scripts/dev/tugs/pushReplay.ts <flights|twenty> <out.json>` writes a replay file of made-up pushes at KSFO. An imported replay never reaches insets: entering one empties their traffic. Samples posted through `addObservationBatch` in the main window do reach them.

## The aircraft's lights

No feed tells a light switch, so `LightStates` (`utils/aircraft/lightState.ts`) tells the lights from what the aircraft does; nothing draws them yet. Its rows are in `groundPattern` and `offRunwayPattern`: airborne, on a roll, along or across a runway, pushed back, taxiing, stopped lately, parked. Navigation lights go by night alone.

It keeps the time of each callsign's last move, so that an aircraft that waits keeps its beacon for `RECENT_MOVE_MS`. When a replay is set back or skipped on, it asks the recorded data for that time again (`readLastMove`).

- Contact alone does not make an aircraft airborne or not: a vNAS aircraft at its gate reads as out of contact until its height has settled, so speed decides too.
- RealTraffic's parked flag stays set after an aircraft has taxied off. It darkens only one that has not moved lately.
- `runwayUnder` reaches a margin given by the caller past the pavement. `isOnRunway` reaches much farther and takes in hold lines and parallel taxiways at small fields.
- A track that is not known, and that of a standing aircraft, falls back to the heading. Give `track` as null where there is none.

Where each light of a converted model sits comes from its MSFS package. `aircraftLightsOf` (`services/aircraftLights.ts`) asks the host for the light lines and the datum, and `utils/aircraft/lightLines.ts` gives each its kind, colour and place.

A light at a position needs the datum and is scaled as the model's `model_scale` node is. A light at a node takes the model file's spelling of the name, and is dropped when the file has no such node.

## Coordinate Transform Pipeline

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

## Contracts

### Stores

The [index](../architecture.md) lists every store with its area.

```
aircraftFilterStore
├─ searchQuery: string
├─ filterAirportTraffic: boolean
└─ Used by:
     ├─ useCesiumLabels (label filtering)
     ├─ useAircraftFiltering (list filtering for UI)
     └─ AircraftPanel (filter controls)
```

```
datablockPositionStore
├─ aircraftOverrides: Map<callsign, position> (1-9 numpad-style; session only)
├─ pendingDirection: the typed direction waiting for Enter or a click
├─ labelBounds: each frame's label boxes
├─ The airport's own label position is in viewportStore (shared across devices)
└─ Used by:
     ├─ useDatablockLayer (publishes each frame's label click areas)
     ├─ useCesiumLabels (label positioning)
     ├─ useLabelFollowClick, CesiumViewer (click hit-testing, label moving)
     ├─ useInsetLabelClickGuard (tells insets a direction is pending)
     └─ CommandInput (numpad position commands)
```

```
runwayStore
├─ runways: Runway[]
├─ currentAirport: string | null
└─ Used by:
     └─ AircraftPanel (smart sort via calculateSmartSort, which runs detectFlightPhase; runway badges)
```

### Hook steps

Where each step stands in the order is in the [index](../architecture.md), "Hook Call Order".

#### Step 5: useAircraftModels

useAircraftModels(viewer, modelPoolRefs, interpolatedAircraft, ...)

- Assigns aircraft to model pool slots
- Updates model positions/rotations every frame
- Dynamically loads aircraft-specific models
- Applies non-uniform scaling per aircraft type
- Returns a ref of the aircraft the last frame showed, by callsign (`DrawnAircraft`, `utils/aircraft/drawnAircraft.ts`): the model on screen and whether it stands in for the wanted one, its rotation offset and scale, position, heading, altitude and displayed time. The map is emptied as each frame starts, and each aircraft keeps its object while it holds a pool slot. `usePushbackTugs`, called next, reads it ("The pushback tugs" above)
- Lights each model and darkens it with the ground: `aircraftLight` and `applyAircraftLight` (utils/sceneryLight.ts) for its light ("Environment-Map Lighting" in [sky-and-light.md](sky-and-light.md)), and its colour by the same share, since CesiumJS mixes the colour in after lighting. A model whose glTF has no normals is drawn unlit (`isDrawnUnlit`; the MSFS converter keeps them): its light changes nothing, so the mixed-in colour alone darkens it (`unlitColour`, `unlitColorShare`)

#### Step 6: useDatablockLayer and useDatablockWeather

useDatablockLayer(viewer, isTopDownView) and useDatablockWeather()

- The layer adds a 2D canvas over Cesium; each draw replaces the whole picture and every label click area, in CSS pixels
- The weather check culls labels hidden by the drawn fog or a ceiling

#### After step 6: useLabelOcclusion

useLabelOcclusion(viewer, interpolatedAircraft, isTopDownView), returning the check of which labels buildings or terrain hide

- Each frame it tests the aircraft asked after: points on each (utils/labelOcclusion.ts) are drawn in the overlay pass against the globe depth copy (hooks/labelOcclusion.glsl.ts) and the pixels read back without waiting, one to three frames late
- Nothing nearer than 40 m hides a point, or than the far side of the cab the camera is in; the tower, the cab and aircraft are not in that depth
- A seen aircraft's label goes after half a second of hidden answers and returns at the first seen one; a new aircraft's label waits briefly for its first answer (`HiddenLabels`)
- A change between 3D and top-down, another airport, a replay jump or mode change, or a resized canvas shows every label and starts again; top-down hides none
- Off with `aircraft.hideOccludedLabels` off. Uses private Cesium renderer classes and fields: a missing one, no WebGL2, no log depth or a shader error hides nothing and logs once

#### Step 7: useCesiumLabels

useCesiumLabels({ viewer, layer, isDatablockVisibleByWeather, isLabelHidden, interpolatedAircraft, ... })

- Generates datablock text (callsign, type, alt, speed)
- Filters labels by distance/weather/search, then drops those behind buildings or terrain (never the followed one's) before the layout, so they take no room
- Calculates label positions with overlap detection, from each label's measured size
- In its own postRender listener, hands the frame's labels to the layer; with no reference position it clears them

#### After the hooks above: useLabelFollowClick

useLabelFollowClick(viewer, areClicksTaken)

- A click or one-finger tap on a label follows its aircraft, except while measuring or waiting for a label direction

## File map

- `hooks/`: Aircraft hooks (useAircraftInterpolation, useAircraftModels, etc.)
- `stores/aircraftFilterStore.ts`
- `stores/datablockPositionStore.ts`
- `stores/runwayStore.ts`
- `services/AircraftModelService.ts`: model lookup and matching
- `services/MSFSModelConversionService.ts`: FSLTL/AIG model conversion
- `services/AircraftDimensionsService.ts`: aircraft size data for scaling
- `services/aircraftLights.ts`, `utils/aircraft/lightLines.ts`: where each light of a converted aircraft sits, from its MSFS package
- `utils/aircraft/drawnAircraft.ts`: the record of the aircraft a frame shows
- `utils/noseWheelSteering.ts`: turns the nose wheels of aircraft models by their steering clip
- `utils/aircraft/runwayGeometry.ts`: an aircraft's place on a runway's surface, and the runway and end it is on
- `utils/aircraft/lightState.ts`: which of an aircraft's lights are on, and the shift of its flashes
- `utils/tugPool.ts`: the slots the pushback tug models are loaded into
- `utils/tugReport.ts`: what the harness says of the tugs, and why an aircraft has none
- `utils/gltfAnimationParser.ts`: animation and ground data of a model file, cached by URL
- `utils/gltf/`: reading a model file: clip names (`clipNames.ts`), ground heights, parts, nose wheel and steering
- `constants/builtinNoseWheels.ts`: the built-in models' nose wheels, written by `scripts/dev/builtin-nose-wheels.ts`
- `types/settings.ts`: MSFSModelSettings and the model sources
- `constants/rendering.ts`: model pool, shadows, colors

## Tests

- `tests/motion/`: which aircraft are worked out, phases and runway labels; `.claude/rules/motion-tests.md` has its rules.
- `tests/modelPool.test.ts`, `tests/labelLayout.bounds.test.ts` and the `*.test.ts` files beside the hooks and utils: the pool, label layout and label occlusion.
- `tests/modelGroundData.test.ts`, `tests/builtinNoseWheels.test.ts` and `utils/gltf/*.test.ts`: what is read from a model file.
