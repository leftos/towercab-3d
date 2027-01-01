# Weather

From a METAR report to what is drawn of it: clouds, fog, rain, snow, lightning, wet ground and droplets on the cab glass, and which aircraft the weather hides. The light it takes its colours from is in [sky-and-light.md](sky-and-light.md). Back to the [index](../architecture.md).

## Tasks

Files are in the order to read them, under `src/renderer/` except `tests/`, `scripts/`, `src-tauri/`, `docs/` and `USER_GUIDE.md`, which are at the repo root.

| Task | Files, in order | Deep doc |
|---|---|---|
| Weather effects | `services/MetarService.ts` → `stores/weatherStore.ts` → `hooks/useCesiumWeatherStages.ts` → `hooks/weather/createWeatherStage.ts` → `hooks/weather/cloudStage.glsl.ts` → `hooks/weather/compositeStage.glsl.ts` → `utils/weatherStage.ts` → `utils/weatherStageGates.ts` → `utils/cloudForm.ts` → `utils/weatherInterpolation.ts` → `utils/cloudDeckGeometry.ts` → `hooks/useCesiumWeather.ts` → `hooks/useDatablockWeather.ts` → `utils/weatherVisibility.ts` → `stores/settingsStore.ts` → `constants/weather.ts` (`WEATHER_STAGE_PRESETS`) | "Weather Data Flow" below |
| Change the weather fog's colour, or the sky colour wet ground mirrors | `hooks/weather/cloudStage.glsl.ts` (`fogColor`, `sunFacing`) → `hooks/useCesiumWeatherStages.ts` → `utils/weatherLight.ts` (`ViewWeatherLight`) → `utils/haze.ts` → `utils/naturalSkyColours.ts` → `utils/weatherStage.ts` → `constants/weather.ts` → `utils/weatherLight.test.ts` → `hooks/weather/cloudStage.glsl.test.ts` | "Weather Data Flow" below |
| Change how fog is drawn or mapped from visibility | `utils/weatherStage.ts` (`stageFogFade`, `stageFogDensity`, `stageFogHeightM`, `stageFogExtinction`) → `constants/weather.ts` (`METAR_VISIBILITY_OPTICAL_DEPTH`, `WEATHER_STAGE_PRESETS`) → `hooks/useCesiumWeatherStages.ts` → `hooks/weather/cloudStage.glsl.ts` → `utils/drawnFog.ts` (the fog labels are hidden by); where the stage draws no fog: `utils/metarDerived.ts` (`visibilityToFogDensity`) → `utils/weatherStage.ts` (`sceneFogValues`) → `hooks/useCesiumWeather.ts`; tests: `utils/weatherStage.test.ts`, `utils/metarDerived.test.ts`, `utils/drawnFog.test.ts`, `hooks/useCesiumWeatherStages.test.ts` | "Weather Data Flow", "Step 4" and "Step 4b" below |
| Carry a new METAR field to the stage and insets | `utils/metarParser.ts` → `utils/metarReport.ts` → `services/MetarService.ts` → `types/weather.ts` → `utils/weatherInterpolation.ts` → `stores/weatherStore.ts` → `services/SettingsSharedWorkerService.ts` → `utils/serializedWeather.ts` → `utils/serializedWeather.test.ts` → `types/shared-worker.ts` → `hooks/useInsetStoreSync.ts` → `hooks/useCesiumWeatherStages.ts` → `components/UI/WeatherDebugPanel.tsx` → `components/UI/MetarOverlay.tsx` → `scripts/dev/stills/plan.ts` → `scripts/dev/stills/page.ts` → `scripts/dev/stills/compare.ts`; between stations, `precipitation` comes only from one where something falls or thunders | "Weather Data Flow" below |
| Change when the weather API is asked, or which station answers | `services/MetarService.ts` → `services/metarBoxCache.ts` → `utils/metarBox.ts` → `constants/weather.ts` (`METAR_BOX_*`) → `stores/weatherStore.ts` → `App.tsx` → `components/CesiumViewer/CesiumViewer.tsx` → `services/metarBoxCache.test.ts`, `utils/metarBox.test.ts`, `stores/weatherStore.test.ts` | "Which requests are made" below |
| Ask the weather API for something new, or hold weather for tests and stills | `services/MetarService.ts` → `services/metarBoxCache.ts` → `scripts/dev/upstream.ts` → `src-tauri/src/server/proxy.rs` → `tests/devApi.test.ts` → `hooks/useAgentHarness.ts` → `types/harness.ts` → `scripts/dev/stills/plan.ts` → `scripts/dev/stills/page.ts` → `scripts/dev/film/filmPage.ts` | "Weather Data Flow" below |
| Rain, snow, lightning and wet ground | `services/MetarService.ts` → `stores/weatherStore.ts` → `hooks/useCesiumPrecipitation.ts` → `hooks/weather/rainShare.ts` → `utils/rainCeiling.ts` → `utils/cloudForm.ts` → `utils/weatherStage.ts` → `utils/weatherLight.ts` (`weatherLevel`) → `utils/naturalSkyColours.ts` → `utils/precipitationDrops.ts` → `hooks/weather/precipitation.glsl.ts` (rain and snow) → `hooks/useLightning.ts` (insets read the main window's flashes through `window.__mainLightning`) → `utils/lightning.ts` → `utils/cloudNoise.ts` (`stormsWithin`) → `hooks/useGroundWetness.ts` → `utils/groundWetness.ts` → `hooks/useCesiumWeatherStages.ts` → `hooks/weather/cloudStage.glsl.ts` → `hooks/weather/compositeStage.glsl.ts` → `constants/weather.ts` (lightning, `WET_GROUND_LOOK`) | "Weather Data Flow", "Step 4" and "Step 4b" below |
| Change the snow and water lying on the ground (its reports, reckoning or hold), or draw standing water as puddles | `services/MetarService.ts` (`fetchHistory`) → `utils/groundSnow.ts` → `stores/weather/groundHistory.ts` → `stores/weather/groundState.ts` → `stores/weatherStore.ts` → `utils/serializedWeather.ts` → `hooks/useInsetStoreSync.ts` → `hooks/weather/groundSnowHandle.ts` → `components/UI/GroundStateLine.tsx` → `stores/weatherStore.groundState.test.ts`; drawing puddles, after `groundSnow.ts` and `groundState.ts`: `utils/groundWetness.ts` → `hooks/useGroundWetness.ts` → `utils/weatherStageGates.ts` → `hooks/useCesiumWeatherStages.ts` → `hooks/weather/createWeatherStage.ts` → `hooks/weather/compositeStage.glsl.ts` → `constants/weather.ts` (`WET_GROUND_LOOK`, `FILM_PUDDLES`) → `scripts/dev/stills/page.ts` → `scripts/dev/stills/plan.ts` | "Snow and water on the ground" and "Step 4" below |
| Change how lying snow is drawn, or what it leaves clean | `hooks/weather/snowCover.glsl.ts` → `hooks/weather/compositeStage.glsl.ts` → `hooks/weather/createWeatherStage.ts` → `hooks/useSnowCover.ts` → `utils/snowLook.ts` → `utils/weatherStageGates.ts` → `hooks/useCesiumWeatherStages.ts` → `utils/waterMark.ts` → `utils/seaMirror.glsl.ts` → `utils/groundLine.ts` → `hooks/useSceneryModels.ts` (`inSceneDepth`) → `utils/groundedModel.ts` → `utils/sceneryLight.ts` (`COVERED_LINES`, `TOWER_SNOW_LINES`) → `utils/towerSnow.ts` → `hooks/weather/snowCover.glsl.test.ts`, `hooks/useSceneryModels.snow.test.ts` | "Drawing the snow" below |
| Give an inset what the main view's weather holds (lightning, cloud drift) | `hooks/useLightning.ts` → `hooks/weather/mainDrift.ts` → `hooks/useCesiumWeatherStages.ts` → `utils/cloudDrift.ts` → `hooks/useCesiumWeatherStages.test.ts` | "Step 4" below; [insets](../inset-architecture.md) |
| The cost of rain and snow, its quality preset, or a new rain effect (wet ground, glass) | `hooks/useCesiumPrecipitation.ts` → `hooks/weather/precipitation.glsl.ts` → `utils/precipitationDrops.ts` → `hooks/useGroundWetness.ts` → `utils/groundWetness.ts` → `constants/qualityLevels.ts` → `constants/weather.ts` (`WEATHER_STAGE_PRESETS`, `WET_GROUND_LOOK`) → `utils/weatherStage.ts` → `hooks/useCesiumWeatherStages.ts` → `hooks/weather/compositeStage.glsl.ts` → `utils/towerHeight.ts` → `hooks/useInsetStoreSync.ts` | "Weather Data Flow", "Step 4" and "Step 4b" below |
| Draw something on the tower cab glass, or ask whether the camera is in the cab | `hooks/useCesiumPrecipitation.ts` (`placeCab`) → `utils/cabBounds.ts` (`cabMiddle`, `setCabBounds`) → `hooks/weather/cabGlass.ts` → `utils/towerHeight.ts` → `utils/precipitationDrops.ts` | "Weather Data Flow" and "After step 4c: useCesiumPrecipitation" below |
| What moves in the weather (cloud drift, rain slant, the wind) | `utils/metarParser.ts` (`parseWind`) → `utils/weatherInterpolation.ts` (`interpolateWind`) → `stores/weatherStore.ts` (`wind`) → `hooks/useCesiumWeatherStages.ts` → `hooks/weather/mainDrift.ts` → `utils/cloudDrift.ts` → `hooks/weather/cloudStage.glsl.ts` → `hooks/useCesiumPrecipitation.ts` → `utils/precipitationDrops.ts` (`stepDropWind`) → `services/SettingsSharedWorkerService.ts` → `hooks/useInsetStoreSync.ts` → `hooks/useLightning.ts` (`lightningNow`, the clock both steps read) | "Weather Data Flow", "Step 4" below |
| Change which cloud a METAR layer is drawn as, the shape of the clouds or their noise | `constants/weather.ts` (`CLOUD_NOISE`, `CLOUD_THICKNESS_M`, `CLOUD_SHEETS`, `CLOUD_CELLS`, `CLOUD_STORM`) → `utils/cloudForm.ts` → `utils/weatherStage.ts` → `utils/cloudNoise.ts` → `scripts/dev/cloudNoise.ts` → `public/cloud-noise/` → `utils/cloudNoiseTexture.ts` → `hooks/useCesiumWeatherStages.ts` → `hooks/weather/cloudStage.glsl.ts` → `utils/cloudForm.test.ts`, `utils/cloudNoiseTexture.test.ts`, `hooks/useCesiumWeatherStages.test.ts`, `hooks/weather/cloudStage.glsl.test.ts`, `tests/cloudNoise.test.ts` at the repo root | "Step 4" below; [cloud types: rules, shares and cost](../plans/canvases/tc3d-332-cloud-types/RECIPE.md); [the noise change](../plans/canvases/tc3d-335-clouds/RECIPE.md) |
| Change the cloud pass's resolution, jitter or upsample | `constants/weather.ts` (`WEATHER_STAGE_PRESETS`) → `hooks/useCesiumWeatherStages.ts` (`useWeatherStageComposite`) → `hooks/weather/createWeatherStage.ts` (`createStage`) → `hooks/weather/cloudStage.glsl.ts` (cloud `main`) → `hooks/weather/sceneRay.glsl.ts` (`sceneDistance`) → `hooks/weather/compositeStage.glsl.ts` (`weatherCompositeFs`) → `utils/weatherStage.ts` (`stagePresetForViewport`) → `hooks/weather/cloudStage.glsl.test.ts`, `hooks/useCesiumWeatherStages.test.ts` | "Step 4" below; [cost](../plans/canvases/tc3d-332-cloud-types/RECIPE.md) |
| Change how clouds are lit (sun, shadow, night, flash, sunset colour) | `hooks/weather/cloudStage.glsl.ts` (`cloudLight`, `cellShade`, `flashLight`, `shadowColor`) → `utils/weatherLight.ts` → `utils/naturalSkyColours.ts` → `hooks/useCesiumWeatherStages.ts` → `utils/weatherStage.ts` (`layerSunShade`) → `constants/weather.ts` → `hooks/weather/cloudStage.glsl.test.ts`, `utils/weatherLight.test.ts` | "Weather Data Flow" below; [measuring the cost](../plans/canvases/tc3d-332-cloud-types/RECIPE.md) |
| METAR parsing and the values derived from it (precipitation, wind, cover, ceiling culling, drawn layer cap) | `utils/metarParser.ts` → `utils/metarDerived.ts` → `utils/metarReport.ts` → `services/MetarService.ts` → `stores/weatherStore.ts` → `utils/weatherInterpolation.ts` → `utils/weatherVisibility.ts` → `utils/weatherStage.ts` → `components/UI/WeatherDebugPanel.tsx` → `utils/metarParser.test.ts`, `utils/metarDerived.test.ts`, `stores/weatherStore.test.ts` | "Weather Data Flow" below |
| Which aircraft the weather hides (labels, Nearby aircraft filter, insets) | `utils/weatherVisibility.ts` → `utils/drawnFog.ts` → `hooks/useDatablockWeather.ts` → `hooks/useCesiumLabels.ts` → `hooks/useAircraftFiltering.ts` → `hooks/useCesiumWeatherStages.ts` → `tests/weatherVisibility.test.ts` | "Weather Data Flow" below |

## Weather Data Flow

```
Aviation Weather API (METAR)
    ↓ [fetch every 5 minutes]
metarService (services/MetarService.ts): fetchMetar, fetchNearestMetar, fetchNearestMetars
    │  present weather, wind, obscuration kind, sky obscuration (VV) and the CB and TCU suffix of a cloud group are read from the raw report, and visibility from the API's visib field ("6+" and "10+" read as 10 SM), by utils/metarParser.ts into one report a station by utils/metarReport.ts
    │  the requests and the station reports they bring are in services/metarBoxCache.ts ("Which requests are made" below)
    ↓
weatherStore (stores/weatherStore.ts): fetchWeather, fetchNearestWeather, fetchInterpolatedWeather
    ├─ currentMetar (visibility in statute miles) or interpolatedWeather (obscuration, sky obscuration and blowing snow from the nearest station)
    ├─ fogDensity
    ├─ cloudLayers: Array<{altitude (meters AGL), coverage, type, convective (CB, TCU or null)}>
    │      between stations, one layer per altitude band; a CB or TCU band (`bandConvective`) is a storm layer plus a layer of the others (`bandLayers`)
    ├─ precipitation (types, hasThunderstorm, blowingSnow)
    └─ wind (between stations interpolated; variable only when every station with wind reports variable)
         ↓
         ├──→ useCesiumWeather
         │      └─ Applies fog density to Cesium scene ("Step 4b" below)
         │
         ├──→ useCesiumWeatherStages
         │      ├─ Post-process stage drawing clouds, fog and a thunderstorm's lightning against scene depth, the clouds drifting with the wind ("Step 4" below; no clouds or fog in top-down)
         │      └─ Also draws the ground wet in and after rain, with pools of standing water (useGroundWetness; not in insets, top-down or at Low quality)
         │      └─ Also draws the snow lying on the ground (useSnowCover; every view and quality, top-down included)
         │
         ├──→ useCesiumPrecipitation
         │      └─ Rain and snow with the wind (not top-down; "After step 4c" below)
         │      └─ Also draws rain droplets on the tower cab glass while the camera is in the cab (hooks/weather/cabGlass.ts; not in insets or at Low quality)
         │
         └──→ useDatablockWeather
                └─ Datablock weather visibility culling (utils/weatherVisibility.ts, off with weather effects off; the distance cull follows the fog the weather stage draws now, from utils/drawnFog.ts; the cloud cull follows showClouds and never applies in top-down)
```

### Which requests are made

`MetarBoxCache` (`services/metarBoxCache.ts`) makes every METAR request. Stations are asked for by a box reaching `METAR_BOX_HALF_SIDE_NM` each way from a place (`metarBoxes`, utils/metarBox.ts), and each entry is kept by station.

A held box answers, without a request, any place whose `INTERPOLATION_RADIUS_NM` circle lies inside it, for `METAR_BOX_MAX_AGE_MS`: a nearby airport, the nearest station and interpolated weather share it. Asks for the same ground while a request is on its way share that request, while it is younger than `METAR_SHARED_REQUEST_MAX_AGE_MS`.

- An airport with a position reads its own station from the box, and is asked for by id only when the box does not hold it. Without a position (the film page's refresh) it is asked for by id.
- The nearest station and interpolated weather take only stations within their radius; the box's corners reach farther.
- A full answer (`METAR_BOX_MAX_ENTRIES`) may leave stations out, so it is not held, and the nearest station and interpolation ask once more with a box only as wide as their radius; if that request fails, they use the full answer's stations.
- A box across the 180th meridian is two requests; one that reaches a pole takes every longitude.
- `fetchHistory` asks by id and is not cached.

The stage's fog density follows the reported visibility alone; its colour by day follows the obscuration kind (`stageFogTint`, `WEATHER_STAGE_FOG_TINTS`; none draws the `fog` grey).

`ViewWeatherLight` (`utils/weatherLight.ts`) works out the stage's light once a frame from the sun's height, the clouds' cover (`greatestCover`) and the sky's table; the shaders only mix its colours toward and away from the sun by where a pixel looks (`sunFacing`).

The fog keeps its tint by day. At a lower sun each channel changes as the haze's light does (`writeHazeLight`): away from the sun by the haze's own, toward it by a softened, half-grey share (`fogTowardLinear`). The fog's cover, 1 with the sky obscured, turns that light grey.

Cloud light takes `u_cloudLitToward`, `u_cloudLitAway` and `u_cloudShade` from `SKY_ROWS` at the sun's height (`writeCloudColours`). The shader adds a phase by the angle to the sun and three octaves for multiple scattering, with no further texture read, and rolls bright light off instead of clipping; every quality preset gets these.

The shadow side turns to the fog's colour of the hour under heavy cover, without its tint (`u_fogGreyToward`, `u_fogGreyAway`), and with its tint as far as visibility is low (`shadowColor`).

A weather step eases the tint and cover with the density and height over `WEATHER_STAGE_FOG_EASE_MS` (`nextFogEase`, `easedFog`); tint and cover apply at once while no density is shown, and switching the clouds applies the cover at once.

`lightLevel` (`utils/naturalLight.ts`) is the one measure of daylight; `weatherLevel` makes of it the level that rain, snow, wet ground and lightning flashes go by, 1 by day under any cover. Under cover, clouds and fog get darker from dusk on and by day look as under a clear sky. With Day and night light off all of it is drawn as by day.

Rain wets the ground; snow and ice pellets do not. `nextGroundWetness` (utils/groundWetness.ts) ramps the wetness by real elapsed time, a minimised window's included, towards what the rain rate keeps up (`WETTING_S`, `DRYING_S`); the first weather of a place applies at once.

The wetness of the reports ("Snow and water on the ground") is the least the film starts with, taken once at each place, when its weather and reports are both in.

Another airport's ground is dry until its weather comes, and leaving an airport keeps the ground. A camera jump without an airport holds it until the next weather, and a cleared weather store dries it by the ramp.

### Snow and water on the ground

The weather stage draws its snow ("Drawing the snow" below) and its standing water, as pools on wet ground ("Step 4", wet ground). The debug panel shows it, and the inset's weather payload carries it as `groundState`.

In airport mode each weather request also asks for the last day's reports of the airport (`fetchHistory`), at each refresh too, and each report that comes joins them (`stores/weather/groundHistory.ts`, 24 hours at most). A history takes the place of the reports kept, but for those newer than its newest; a failed or empty reply keeps them.

`groundStateFrom` reckons the state from them, once a history request for the station has ended, if only by failing. `weatherStore.groundState` goes with the airport's weather, and nearest-station and blended weather have none.

After a switch the last station's state stays until the new report or a failure: wet ground compares its `stationIcao`, lying snow does not. A debug override keeps the reports'.

Readers take `groundStateInForce` (`stores/weather/groundState.ts`): `heldGroundState` while `holdGroundState` holds one, else `groundState`. Clearing the weather keeps the held one. A failed history request, or reports the state cannot be worked out from, log a console warning.

#### Drawing the snow

Snow is a term of the weather composite pass, over the finished picture (`SNOW_COVER` in `hooks/weather/snowCover.glsl.ts`), after wet ground and before the lightning flash, fog and clouds. `useSnowCover` takes the depth from the state in force, and `utils/snowLook.ts` says how a depth looks.

It is drawn under Weather effects and Rain and snow, in every view and at every quality. Far snow fades into the haze, and into CesiumJS's own fog only while that fog is drawn.

Terrain, 3D buildings and the scenery in the globe's depth copy turn white where level. Where the scene's depth is nearer than that copy a model stands in front and stays clean: aircraft, vehicles, cabs, control towers, and scenery whose manifest sets `takesSnow` false. Runways, taxiways and inland lakes are covered like any ground.

A control tower has a snow shader of its own (`TOWER_SNOW_LINES` in `utils/sceneryLight.ts`), which `utils/towerSnow.ts` switches on with the stage's snow; its glowing faces stay clean.

**One signal says how far a pixel is open to snow:** the alpha of the scene's colour, 1 for open, 0 for shut (`utils/waterMark.ts`). It is written only while a viewport draws snow (`markWater`), and `snowGround` is its reader; the composite then writes alpha 1.

- The globe's shader writes 0 on water (`utils/seaMirror.glsl.ts`).
- Scenery in the depth copy writes 0 (with OIT) where a material is a lamp, its strongest emissive channel over `SNOW_LAMP_GLOW`; softer glow takes the snow, and cut-out (MASK) materials take it in full (`COVERED_LINES`).
- See-through things leave the share of the picture that shows through them, since CesiumJS's translucent composite is patched to keep it.
- A measuring line on the ground takes its own opacity off (`utils/groundLine.ts`).
- Everything else opaque writes 1. The haze stage keeps the alpha.

## Contracts

### Stores

The [index](../architecture.md) lists every store with its area.

```
weatherStore
├─ currentMetar: MetarData | null (visib in statute miles)
├─ interpolatedWeather: InterpolatedWeather | null
├─ cloudLayers: CloudLayer[]
├─ precipitation: PrecipitationState
├─ wind: WindState
├─ fogDensity: number (0-0.015)
├─ groundState: StationGroundState | null (the airport's; see "Snow and water on the ground")
├─ heldGroundState: StationGroundState | null (read in its place; holdGroundState)
├─ cameraPosition: { lat, lon } | null (written each frame through updateCameraPosition, which skips the write, and so the subscribers' re-render, when the position equals the stored one)
└─ Used by the hooks in "Weather Data Flow" above, and CesiumViewer (cloud cover for the light outside)
```

### Hook steps

Where each step stands in the order is in the [index](../architecture.md), "Hook Call Order".

#### Step 4: useCesiumWeatherStages

useCesiumWeatherStages(viewer, { airportIcao, refLat, refLon, viewMode, isInset, insetAreaShare, cloudCover }), returning its gates

- Adds the cloud, fog, lightning, wet ground and lying snow post-process stage (built in hooks/weather/createWeatherStage.ts; GLSL in hooks/weather/cloudStage.glsl.ts for the cloud pass and compositeStage.glsl.ts for the composite; pure helpers in utils/weatherStage.ts, what is drawn in utils/weatherStageGates.ts), kept after the silhouette stage so aircraft in cloud get no outline
- Knobs come from a quality preset (WEATHER_STAGE_PRESETS in constants/weather.ts, resolved by weatherStageQuality): the `weather.stageQuality` setting in the main view, `insetStageQuality` in an inset (the share of the main viewport its picture covers, title bar left out: at least 50% the main preset, at least 15% one step down, else Low). The main window measures the share (utils/insetAreaShare.ts): the first goes in the inset's URL, a changed one by `set-area-share` message once a resize settles.

  The default follows the device (`defaultWeatherQuality`): High without touch, Medium on every iPad (mini included) and other wide touch screens, Low on phones, Android tablets and low-end touch devices other than iPads; the desktop app is always High.

  A preset change rebuilds the stage only when resolutionScale changes, since Cesium reads textureScale at creation; steps, radius, depthAwareUpsample and the look knobs are read live

- The cloud pass draws at the preset's resolutionScale of the canvas; its march jitter depends on the pixel alone, so the grain stands still. Each texel marches to the scene depth of one full-resolution pixel (`cloudDepthUv`)

  The composite reads the clouds by texel (`upsampledCloud`), since Cesium creates the texture with nearest sampling: plain bilinear at Low and Medium; at High (`depthAwareUpsample`) from the texels that see the pixel's depth (`depthAwareWeights`), so edges follow buildings, hills and aircraft

- At High the cloud deck reaches 100 km (the preset's radius; Medium 60 km, Low 40 km) and curves down with the earth (d²/2R); a ray gathers from all layers on that curved datum in the order of distance (`marchLayers`). An overcast's underside takes the fog's colour of the hour so the deck meets what lies far off; clouds that stand apart have billowed tops (`billowedDepth`).

  Each layer is drawn as stratus, stratocumulus, cumulus, towering cumulus or cumulonimbus, with a thickness, by its cover, base and CB or TCU suffix (`cloudFormOf` in utils/cloudForm.ts, which also sets when a layer above cuts it off; `cloudFormUniforms` gives the shader its numbers)

  Stratus and stratocumulus are sheets, crossed in even steps (`marchSheet`); the rest stand apart, crossed in coarse steps that are retaken finer near a cloud (`marchCells`): cumulus and towering cumulus on the cell map, cumulonimbus on the storm map

  `stageHeldClouds` holds each layer's base, form, thickness and `capped` between stagings: a form until the layer is `CLOUD_FORM_HOLD` past a limit, matched within `CLOUD_LAYER_MOVED_FT` of its base; cleared with clouds off and on an airport or debug override change

  A layer with a BKN or OVC layer at least `CLOUD_LAYER_APART_M` above it (`layerSunShade`, `u_layerShade`) gets no direct sun on its tops, which light to the shadow side's colour; above a cumulonimbus or towering cumulus means a base at or above the middle of its slab

  `stageClouds` judges shade from every reported layer and draws only the lowest `WEATHER_STAGE_MAX_LAYERS`, which also set the lightning (`flashSetting`).

  CLOUD_STAGE_MAX_STEPS caps the shader's MAX_STEPS and the u_steps clamp; utils/cloudDeckGeometry.ts mirrors the shader geometry for tests

- Fog density fades in linearly between 10 and 8 SM of visibility (`stageFogFade`); a change of the visibility input, METAR or interpolated, eases the drawn density over 6 s with smoothstep (`nextFogEase`, `easedFogDensity`, stepped in the stage's `preRender`), while a visibilityScale, fog toggle or top-down/3-D change applies at once

  The fog thins with height over the preset's `fogHeightScale`. When the report has a vertical visibility group (`parseSkyObscured`; with interpolated weather, the nearest station's report) that height rises to the drawn visibility, the `visibilityScale` included (`stageFogHeightM`), which hides the open sky; it eases with the density (`easedFogHeightM`)

- While the stage draws fog, `useDrawnFogSource` registers its eased density and camera position as the window's source for `drawnFog` (utils/drawnFog.ts), which label and aircraft panel culling read; an inset window has its own
- Lightning: useLightning (hooks/useLightning.ts, pure model in utils/lightning.ts) steps the storm and its flashes in `preRender` with no timers, ahead of the stage's own listeners; the stage's uniforms only read it

  The main window alone decides the storm and starts the flashes, with weather effects and `showLightning` on, whether or not its own view draws them (`Lightning.runs`, `Lightning.enabled`)

  It publishes them as `window.__mainLightning` (`MainLightning`); an inset keeps no storm and reads that through `window.parent` in `preRender` (`readMainLightning`), dark without it

  Flashes start LIGHTNING_INTERVAL_MIN to LIGHTNING_INTERVAL_MAX apart, fixed in the world; they light the clouds from inside, then terrain, buildings and aircraft from the flash's side (nothing within 6 m, so the tower cab stays clean)

  With no BKN or OVC layer drawn, the open sky also glows low down toward the flash (`flashSetting`)

  With a cumulonimbus drawn, a flash takes its height and moves into a storm of the highest such layer between `LIGHTNING_DISTANCE_MIN_M` and `MAX_M`, within `LIGHTNING_CLOUD_BEARING_MAX_DEG` of its bearing, if there is one (`flashIntoCloud`, `cloudForFlash`)

  The storm follows weatherStore's thunderstorm report after THUNDERSTORM_ONSET_DELAY and THUNDERSTORM_CESSATION_DELAY; an airport change ends it until weather for the new airport is written,

  and a camera jump (WEATHER_CAMERA_JUMP_DEG) until the next weather write or WEATHER_REFRESH_INTERVAL; the first weather after either applies without a delay (`nextStormReport`)

- Wet ground: useGroundWetness (hooks/useGroundWetness.ts, pure model in utils/groundWetness.ts) steps the wetness in `preRender` with no timers, ahead of the stage's own listeners, whether or not it is drawn; the stage's uniforms only read it

  Pools come from `standingMm` of the state in force, for the airport on screen while weather is held; `nextStandingWater` eases a rise over `WETTING_S`. `poolShare`, `poolNoiseFrom` and `poolShine` size and shine them (`setLook` overrides the shine), and they fade with the film

  The composite pass (`wetGround`, `mirroredLight`, `puddles`; strengths in `WET_GROUND_LOOK`) darkens level surfaces, roofs included, and adds a sheen (below), puddles and mirrored light, which shows only what is on screen

  It also draws rain splashes (`splashLight`; `WET_GROUND_SPLASHES`) on the wet ground, from rain alone (not drizzle or hail), only near the camera (gone at `endM`) and near the terrain height sampled along the view line (`splashGround`), so roofs and high wings get none

  The sheen is the fog's colour, turned at most halfway (`SHEEN_MOST_SHARE`) to the clear sky's low colour as the cloud cover and the rain allow (`writeSheen` in `utils/weatherLight.ts`; the cover is the drawn fog's, and eases by itself where no fog is drawn, `utils/sheenCover.ts`; `u_sheenToward`, `u_sheenAway`)

  It takes that most up to 2/8 cover and none from 5/8 or with the sky obscured, and fades with rain, drizzle or hail, gone at 1 mm/h (`rainRamp`); with Day and night light off it still goes by the drawn cover

  The splash rate ramps with the falling drops' build-up and thin-out times (`stepSplashRamp`), stepped with the wetness; `rainRamp` does the same for all the rain, drizzle and hail

  It shares `surfaceNormal` with the lightning flash, and `placeCab` (hooks/useCesiumPrecipitation.ts) with the drops, so the tower cab the camera is in stays dry

- Split in one file into useWeatherAnchor, useCloudNoise, useWeatherStageFrame and useWeatherStageComposite
- The stage registers how much of the rain and snow its viewer draws at the camera's height (`registerRainShare`, `stageRainShare` in hooks/weather/rainShare.ts), which useCesiumPrecipitation reads
- Reads showWeatherEffects, showClouds, showFog, showLightning, showPrecipitation, stageQuality, visibilityScale, fogIntensity (scales the fog's optical depth, which is ln 20 over the reported visibility at 1: `METAR_VISIBILITY_OPTICAL_DEPTH`, 5% contrast left), weatherStore.useInterpolation / interpolatedWeather.visibility

  Disabled when there is nothing to draw (no anchor frame, or no layers, no fog, no storm that can flash, no wet ground and no lying snow); it stays enabled between flashes, since Cesium frees a disabled stage's shaders

- Reads the live scene.logarithmicDepthBuffer, not graphics.enableLogDepth: without it the stage is hidden, one warning is logged if clouds or fog are wanted, and the view shows only the globe's distance fog, with no clouds, METAR fog, lightning, wet ground or lying snow
- Cloud frame anchored on the airport (re-anchors past 100 m within it), or on the followed aircraft every 5 km in orbit-follow; terrain is resampled on terrainProviderChanged and retried each second on failure; ground changes between samples slide over 5 s
- Cloud noise is world-stable: the cloud pass looks it up in the axes of the noise origin, so a re-anchor does not move the pattern; puddles and splashes use the frame's own axes; the origin resets past 50 km
- Cloud shapes and torn edges (none at Low) come from tileable 3D noise: `utils/cloudNoise.ts` makes it, `scripts/dev/cloudNoise.ts` writes `public/cloud-noise/*.bin`; lightning lumps and puddles use value noise (`hooks/weather/valueNoise.glsl.ts`)

  The cell map (`cloudCellMap`) and the storm map (`cloudStormMap`, `storms-512.bin`: per texel how near the middle of its storm and how strong that storm is) are 2D; the storm map's bytes also serve the CPU search for a flash's storm

  `utils/cloudNoiseTexture.ts` loads it once per window and puts it on each viewer's context; no clouds are drawn until it is there, and a failed download is tried again every 30 s

  `Texture3D` and `Texture` are private Cesium classes: a Cesium without them draws no clouds and logs once

- Cloud drift: `stepCloudDrift` (utils/cloudDrift.ts, pure) keeps an eased wind and one offset per layer slot, stepped once a frame in `preRender` on the lightning clock (`lightningNow`, which `setClock` holds) and passed as `u_layerDriftX` and `u_layerDriftY`, read in the shader through `g_drift`; the state lives with the viewer

  The velocity eases over `CLOUD_DRIFT_EASE_S` to the wind, to rest with none; a deck's speed rises evenly from the reported one at the ground to twice it at `CLOUD_DRIFT_SHEAR_TOP_M` above the ground and holds above; variable wind keeps the last known direction (none known: rest); gusts are unused. When the layers change, a slot takes over the offset of the nearest deck of its kind (CB or TCU, or neither), so a storm and the deck beside it never swap

  The stepping and the noise origin are in `hooks/weather/mainDrift.ts`. `runDrift` steps every view's drift all the time, also in top-down and with weather effects off, from the weather store's wind and clouds (`driftLayersOf`)

  It also publishes the main view's drift and noise origin as `window.__mainCloudDrift(layers)`, the drift stepped on to now with the caller's layers. An inset copies both once, in one read, at its first step with a layer (`copyMainDrift`), and goes on by its own clock. It leaves the origin when the reset rule would not keep it at its own anchor, as at another airport

- useWeatherStageDriveAids (hooks/useWeatherStageDriveAids.ts) runs after useCesiumCamera (dev camera and test-aircraft aids)

#### Step 4b: useCesiumWeather

useCesiumWeather(viewer, showWeatherEffects, showCesiumFog, fogDensity, stageDrawsFog)

- Runs after the stage hook and takes its stageDrawsFog (its `gates.fog` with an anchor frame); scene.fog.enabled follows showWeatherEffects && showCesiumFog
- Stage draws fog: scene.fog held at Cesium's clear-weather values (density 0.0006, visualDensityScalar 0.15, screenSpaceErrorFactor 2.0, minimumBrightness 0.03)
- Stage draws no fog (including with no log depth): applies fog density from METAR visibility, with the visual density scalar and screen space error adjusted (pure helper sceneFogValues in utils/weatherStage.ts)

#### After step 4c: useCesiumPrecipitation

useCesiumPrecipitation(viewer, { isInset, insetAreaShare, isTopDownView, cloudCover })

- Instanced drops in boxes round the camera, one draw command each for rain and snow in Cesium's overlay pass, after every post-process stage (GLSL in hooks/weather/precipitation.glsl.ts; counts, sizes, ramps and wind in utils/precipitationDrops.ts)
- The shader discards drops behind the scene depth, and, while the camera is inside the dry cylinder, drops inside it (`placeCab`); the cylinder stands round the middle of the scenery's cab (`cabMiddle` in utils/cabBounds.ts, fed each frame by useSceneryModels), and round the tower viewpoint without a cab or when that middle is too far off to be the room's; lightning lights them (lightningStrength)
- Counts follow the METAR intensity as a rain rate (RAIN_RATE_MM_H) times the precipitationIntensity setting, cut to MAX_DROPS and then scaled by the `precipitationShare` of the `weather.stageQuality` preset, so each preset draws the same share of High's drops and flakes; an inset then draws all, half or a quarter of those by its area share (`insetDropShare`, the same area steps as `insetStageQuality`); they build up over DROP_BUILD_UP_S and thin out over DROP_THIN_OUT_S
- Rain and snow end at the top of the clouds they fall from (`rainCeilingOf` in utils/rainCeiling.ts, over every reported layer, drawn or not): from the lowest layer the top climbs through each layer whose base is at most `RAIN_GAP_MAX_M` above the top reached so far

  From the first ceiling (`CLOUD_CEILING_COVERAGE_THRESHOLD`), CB or TCU it reaches, only those count; the top reached ends the rain. Until then a thinner layer is a step, and with no ceiling or storm in reach the highest top reached ends it

  Both counts scale by `rainShare` for the camera's height, measured as the cloud shader does: they thin out over the upper half of the layer that sets the top, at most `RAIN_FADE_MAX_M`. With no staged layer (clouds off or none reported) or no stage frame the share is 1. The droplets on the cab glass are left alone

  While the last drops thin out after the weather ended, the last end holds (`rainShare`'s `isFalling`). A share of 0 keeps the drops' graphics resources
- Uses private Cesium renderer classes and fields: a missing one, or a shader error, draws no drops and logs once; one that only the glass needs, or a failure of the glass, stops the droplets alone
- Raindrops on the cab windows (hooks/weather/cabGlass.ts, shader in cabGlass.glsl.ts): a third overlay command, pushed after the drops, copies the finished canvas as it runs and draws the copy refracted through beads and running streaks, so they bend the rain too

  Main view only. Drawn only while `placeCab` puts the camera in the cab, fading out in steep views; rain, drizzle and hail wet the glass over 8 s and it dries over 30 s. Another airport starts with dry glass, until newer weather is written or the debug panel overrides it. Off at Low quality or with `weather.showGlassDroplets` off

  Streaks follow the flow lines of the wind round the glass (`streakBearing`, with the same formula in the shader's `runnerAt`), which never cross. In a very wide view pitched almost straight up or down in strong wind, a few streaks can change as the camera turns, since the join of their columns is then in the picture

### When the weather API fails

A request that fails or finds no report is asked again at the next refresh. After a 429 or 503 no METAR request of any kind, the history included, goes out for `METAR_RATE_LIMIT_HOLD_MS`.

A request that gave the store no weather during that hold is asked again when it ends (`metarService.heldOffUntil`), by one timer in `weatherStore`, as is a nearest or interpolated refresh started during it. Any newer request, `stopAutoRefresh` and `clearWeather` end the timer.

`MetarService` answers a failed request from what it holds: an airport gets its station's last known report if it was asked for within `METAR_FALLBACK_MAX_AGE_MS`, the nearest station one from a box still fresh that the place lies in, and interpolation none. A held box or report still serves without a request.

What the store holds meanwhile depends on the place it belongs to, which `weatherStore` records in its closure (`WeatherOwner`):

- An airport request keeps only weather held for that airport.
- A nearest-station request keeps only nearest-station or blended weather whose own request was for a place within `NEAREST_METAR_RADIUS_NM`.
- A blended request (`fetchInterpolatedWeather`) drops nothing.

Anything not kept is dropped with the reports, fog, rain, clouds and wind (`failRequest`). The ground state is dropped with them. Under a debug override the rain, clouds, wind and their fetch time stay (`droppedWeather`), and releasing the override with no weather held clears the rain, clouds and wind.

## File map

- `services/MetarService.ts`: weather by airport, by nearest station and for interpolation (`metarService`)
- `services/metarBoxCache.ts`: the METAR requests, the held boxes and station reports, the rate-limit hold
- `utils/metarBox.ts`: the boxes stations are asked for by
- `utils/metarReport.ts`: one entry of the API's answer read into a report, and a report with its distance
- `utils/groundSnow.ts`: snow and water lying on the ground, reckoned from a day of reports (`groundStateFrom`)
- `stores/weather/groundHistory.ts`: the last day's reports of the airport's station and the state from them
- `stores/weather/groundState.ts`: `StationGroundState`, which state is in force (`groundStateInForce`), equality
- `hooks/weather/groundSnowHandle.ts`: the test hook's `groundSnow` handle
- `components/UI/GroundStateLine.tsx`: the weather debug panel's line on the ground
- `stores/weatherStore.ts`
- `hooks/weather/createWeatherStage.ts`: the stage and its uniforms
- `hooks/weather/compositeStage.glsl.ts`: the composite pass
- `hooks/weather/snowCover.glsl.ts`, `hooks/useSnowCover.ts`, `utils/snowLook.ts`: lying snow in the composite, its uniforms and its look
- `utils/weatherStageGates.ts`: what the stage draws in a viewport
- `stores/weatherStageStore.ts`: dev-only drive aids of the cloud and fog stage, not persisted
- `types/weather.ts`: CloudLayer, FlightCategory, precipitation, etc.
- `constants/weather.ts`: cloud/fog, lightning and wet ground params, layer geometry, animation

## Tests

- The `*.test.ts` files beside `utils/`, `services/`, `hooks/`, `hooks/weather/` and `stores/weatherStore.ts`: parsing, requests and their reuse, derived values, light, the shaders' text.
- `stores/weatherStore.groundState.test.ts`: the ground state through requests, failures, airports and holds; `components/UI/WeatherDebugPanel.test.ts`: its line in the panel.
- `tests/weatherVisibility.test.ts` and `tests/cloudNoise.test.ts`: what the weather hides, and the cloud noise files.
- `hooks/hookRenderer.testing.ts` and `hooks/weather/stageViewer.testing.ts`: the React stand-in and the fake viewer for hook tests.
