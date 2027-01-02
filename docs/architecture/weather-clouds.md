# Clouds, fog and lightning

The weather stage's clouds, fog and lightning, the light they take their colours from, and the drift of the clouds. Part of [Weather](weather.md). Back to the [index](../architecture.md).

## Tasks

Files are in the order to read them, under `src/renderer/` except `tests/`, `scripts/`, `src-tauri/`, `docs/` and `USER_GUIDE.md`, which are at the repo root.

| Task | Files, in order | Deep doc |
|---|---|---|
| Change the weather fog's colour, or the sky colour wet ground mirrors | `hooks/weather/cloudStage.glsl.ts` (`fogColor`, `sunFacing`) → `hooks/weather/lowSky.glsl.ts` → `hooks/useCesiumWeatherStages.ts` → `utils/weatherLight.ts` (`ViewWeatherLight`) → `utils/haze.ts` → `utils/naturalSkyColours.ts` → `utils/weatherStage.ts` → `constants/weather.ts` → `utils/weatherLight.test.ts` → `hooks/weather/cloudStage.glsl.test.ts` | [Fog and cloud light](#fog-and-cloud-light) |
| Change how fog is drawn or mapped from visibility | `utils/weatherStage.ts` (`stageFogFade`, `stageFogDensity`, `stageFogHeightM`, `stageFogExtinction`) → `constants/weather.ts` (`METAR_VISIBILITY_OPTICAL_DEPTH`, `WEATHER_STAGE_PRESETS`) → `hooks/useCesiumWeatherStages.ts` → `hooks/weather/cloudStage.glsl.ts` → `utils/drawnFog.ts` (the fog labels are hidden by); where the stage draws no fog: `utils/metarDerived.ts` (`visibilityToFogDensity`) → `utils/weatherStage.ts` (`sceneFogValues`) → `hooks/useCesiumWeather.ts`; tests: `utils/weatherStage.test.ts`, `utils/metarDerived.test.ts`, `utils/drawnFog.test.ts`, `hooks/useCesiumWeatherStages.test.ts` | [Fog and cloud light](#fog-and-cloud-light), [Step 4](#step-4-usecesiumweatherstages) and [Step 4b](#step-4b-usecesiumweather) below |
| Give an inset what the main view's weather holds (lightning, cloud drift) | `hooks/useLightning.ts` → `hooks/weather/mainDrift.ts` → `hooks/useCesiumWeatherStages.ts` → `utils/cloudDrift.ts` → `hooks/useCesiumWeatherStages.test.ts` | "Step 4" below; [insets](../inset-architecture.md) |
| Change which cloud a METAR layer is drawn as, the shape of the clouds or their noise | `constants/weather.ts` (`CLOUD_NOISE`, `CLOUD_THICKNESS_M`, `CLOUD_SHEETS`, `CLOUD_CELLS`, `CLOUD_STORM`) → `utils/cloudForm.ts` → `utils/weatherStage.ts` → `utils/cloudNoise.ts` → `scripts/dev/cloudNoise.ts` → `public/cloud-noise/` → `utils/cloudNoiseTexture.ts` → `hooks/useCesiumWeatherStages.ts` → `hooks/weather/cloudStage.glsl.ts` → `utils/cloudForm.test.ts`, `utils/cloudNoiseTexture.test.ts`, `hooks/useCesiumWeatherStages.test.ts`, `hooks/weather/cloudStage.glsl.test.ts`, `tests/cloudNoise.test.ts` at the repo root | "Step 4" below; [cloud types: rules, shares and cost](../plans/canvases/tc3d-332-cloud-types/RECIPE.md); [the noise change](../plans/canvases/tc3d-335-clouds/RECIPE.md) |
| Change the cloud pass's resolution, jitter, upsample, step length or grain | `constants/weather.ts` (`WEATHER_STAGE_PRESETS`, `CLOUD_NOISE`) → `utils/cloudNoiseTexture.ts` → `scripts/dev/stills/page.ts` → `hooks/useCesiumWeatherStages.ts` (`useWeatherStageComposite`) → `hooks/weather/createWeatherStage.ts` (`createStage`) → `hooks/weather/cloudStage.glsl.ts` (cloud `main`) → `hooks/weather/sceneRay.glsl.ts` (`sceneDistance`) → `hooks/weather/compositeStage.glsl.ts` (`weatherCompositeFs`) → `utils/weatherStage.ts` (`stagePresetForViewport`) → `hooks/weather/cloudStage.glsl.test.ts`, `hooks/useCesiumWeatherStages.test.ts` | "Step 4" below; [cost](../plans/canvases/tc3d-332-cloud-types/RECIPE.md) |
| Change how clouds are lit (sun, shadow, night, flash, sunset colour) | `hooks/weather/cloudStage.glsl.ts` (`cloudLight`, `cellShade`, `flashLight`, `shadowColor`) → `utils/weatherLight.ts` → `utils/naturalSkyColours.ts` → `hooks/useCesiumWeatherStages.ts` → `utils/weatherStage.ts` (`layerSunShade`) → `constants/weather.ts` → `hooks/weather/cloudStage.glsl.test.ts`, `utils/weatherLight.test.ts` | [Fog and cloud light](#fog-and-cloud-light); [measuring the cost](../plans/canvases/tc3d-332-cloud-types/RECIPE.md) |

## Fog and cloud light

The stage's fog density follows the reported visibility alone; its colour by day follows the obscuration kind (`stageFogTint`, `WEATHER_STAGE_FOG_TINTS`; none draws the `fog` grey).

`ViewWeatherLight` (`utils/weatherLight.ts`) works out the stage's light once a frame from the sun's height, the clouds' cover (`greatestCover`) and the sky's table; the shaders only mix its colours toward and away from the sun by where a pixel looks (`sunFacing`).

With blowing snow the fog low over the horizon turns to the snow's own pale tone (`blowFog` in `hooks/weather/lowSky.glsl.ts`), in the cloud pass and the composite alike (`fogAlongRay`), so clouds and sky run into one tone. It needs drawn fog.

The fog keeps its tint by day. At a lower sun each channel changes as the haze's light does (`writeHazeLight`): away from the sun by the haze's own, toward it by a softened, half-grey share (`fogTowardLinear`). The fog's cover, 1 with the sky obscured, turns that light grey.

Cloud light takes `u_cloudLitToward`, `u_cloudLitAway` and `u_cloudShade` from `SKY_ROWS` at the sun's height (`writeCloudColours`). The shader adds a phase by the angle to the sun and three octaves for multiple scattering, with no further texture read, and rolls bright light off instead of clipping; every quality preset gets these.

The shadow side turns to the fog's colour of the hour under heavy cover, without its tint (`u_fogGreyToward`, `u_fogGreyAway`), and with its tint as far as visibility is low (`shadowColor`).

A weather step eases the tint and cover with the density and height over `WEATHER_STAGE_FOG_EASE_MS` (`nextFogEase`, `easedFog`); tint and cover apply at once while no density is shown, and switching the clouds applies the cover at once.

`lightLevel` (`utils/naturalLight.ts`) is the one measure of daylight; `weatherLevel` makes of it the level that rain, snow, wet ground and lightning flashes go by, 1 by day under any cover. Under cover, clouds and fog get darker from dusk on and by day look as under a clear sky. With Day and night light off all of it is drawn as by day.

## Contracts

### Hook steps

Order: the [index](../architecture.md), "Hook Call Order".

#### Step 4: useCesiumWeatherStages

useCesiumWeatherStages(viewer, { airportIcao, refLat, refLon, viewMode, isInset, insetAreaShare, cloudCover }), returning its gates

- Adds the cloud, fog, lightning, wet ground, lying snow and drifting or blowing snow post-process stage (built in hooks/weather/createWeatherStage.ts; pure helpers in utils/weatherStage.ts), kept after the silhouette stage so aircraft in cloud get no outline
- Knobs come from a quality preset (WEATHER_STAGE_PRESETS in constants/weather.ts, resolved by weatherStageQuality): the `weather.stageQuality` setting in the main view, `insetStageQuality` in an inset (the share of the main viewport its picture covers, title bar left out: at least 50% the main preset, at least 15% one step down, else Low).

  The main window measures the share (utils/insetAreaShare.ts): the first goes in the inset's URL, a changed one by `set-area-share` message once a resize settles.

  The default follows the device (`defaultWeatherQuality`): High without touch, Medium on every iPad (mini included) and other wide touch screens, Low on phones, Android tablets and low-end touch devices other than iPads; the desktop app is always High.

  Clouds, lying snow or drifting or blowing snow coming or going rebuild the stage. A preset change rebuilds it only when resolutionScale changes, since Cesium reads textureScale at creation; steps, radius, depthAwareUpsample, stepCap and the look knobs are read live
- The cloud pass draws at the preset's resolutionScale of the canvas; its march jitter depends on the pixel alone, so the grain stands still. `stepCap` (High) caps a sheet's steps by distance, against horizon grain, and reads the noise no finer than a step (`g_readLod`). Each texel marches to the depth of one full-resolution pixel (`cloudDepthUv`)

  The composite reads the clouds by texel (`upsampledCloud`), since Cesium creates the texture with nearest sampling: plain bilinear at Low and Medium; at High (`depthAwareUpsample`) from the texels that see the pixel's depth (`depthAwareWeights`), so edges follow buildings, hills and aircraft
- At High the cloud deck reaches 100 km (the preset's radius; Medium 60 km, Low 40 km) and curves down with the earth (d²/2R); a ray gathers from all layers on that curved datum in the order of distance (`marchLayers`). An overcast's underside takes the fog's colour of the hour so the deck meets what lies far off; clouds that stand apart have billowed tops (`billowedDepth`).

  Each layer is drawn as stratus, stratocumulus, cumulus, towering cumulus or cumulonimbus, with a thickness, by its cover, base and CB or TCU suffix (`cloudFormOf` in utils/cloudForm.ts, which also sets when a layer above cuts it off; `cloudFormUniforms` gives the shader its numbers)

  Stratus and stratocumulus are sheets, crossed in even steps, capped by `stepCap` (`marchSheet`); the rest stand apart, crossed in coarse steps that are retaken finer near a cloud (`marchCells`): cumulus and towering cumulus on the cell map, cumulonimbus on the storm map

  `stageHeldClouds` holds each layer's base, form, thickness and `capped` between stagings: a form until the layer is `CLOUD_FORM_HOLD` past a limit, matched within `CLOUD_LAYER_MOVED_FT` of its base; cleared with clouds off and on an airport or debug override change

  A layer with a BKN or OVC layer at least `CLOUD_LAYER_APART_M` above it (`layerSunShade`, `u_layerShade`) gets no direct sun on its tops, which light to the shadow side's colour; above a cumulonimbus or towering cumulus means a base at or above the middle of its slab

  `stageClouds` judges shade from every reported layer and draws only the lowest `WEATHER_STAGE_MAX_LAYERS`, which also set the lightning (`flashSetting`).

  CLOUD_STAGE_MAX_STEPS caps the shader's MAX_STEPS and the u_steps clamp; utils/cloudDeckGeometry.ts mirrors the shader geometry for tests
- Fog density fades in linearly between 10 and 8 SM of visibility (`stageFogFade`); a change of the visibility input, METAR or interpolated, eases the drawn density over 6 s with smoothstep (`nextFogEase`, `easedFogDensity`, stepped in the stage's `preRender`), while a visibilityScale, fog toggle or top-down/3-D change applies at once

  The fog thins with height over the preset's `fogHeightScale`. When the report has a vertical visibility group (`parseSkyObscured`; with interpolated weather, the nearest station's report) that height rises to the drawn visibility, the `visibilityScale` included (`stageFogHeightM`), which hides the open sky; it eases with the density (`easedFogHeightM`)
- While the stage draws fog, `useDrawnFogSource` registers its eased density, height scale and extinction and the camera's position and height as the window's source for `drawnFog` (utils/drawnFog.ts), which label and aircraft panel culling and the lamps read; an inset window has its own
- Lightning: useLightning (hooks/useLightning.ts, pure model in utils/lightning.ts) steps the storm and its flashes in `preRender` with no timers, ahead of the stage's own listeners; the stage's uniforms only read it

  The main window alone decides the storm and starts the flashes, with weather effects and `showLightning` on, whether or not its own view draws them (`Lightning.runs`, `Lightning.enabled`)

  It publishes them as `window.__mainLightning` (`MainLightning`); an inset keeps no storm and reads that through `window.parent` in `preRender` (`readMainLightning`), dark without it

  Flashes start LIGHTNING_INTERVAL_MIN to LIGHTNING_INTERVAL_MAX apart, fixed in the world; they light the clouds from inside, then terrain, buildings and aircraft from the flash's side (nothing within 6 m, so the tower cab stays clean)

  With no BKN or OVC layer drawn, the open sky also glows low down toward the flash (`flashSetting`)

  With a cumulonimbus drawn, a flash takes its height and moves into a storm of the highest such layer between `LIGHTNING_DISTANCE_MIN_M` and `MAX_M`, within `LIGHTNING_CLOUD_BEARING_MAX_DEG` of its bearing, if there is one (`flashIntoCloud`, `cloudForFlash`)

  The storm follows weatherStore's thunderstorm report after THUNDERSTORM_ONSET_DELAY and THUNDERSTORM_CESSATION_DELAY; an airport change ends it until weather for the new airport is written,

  and a camera jump (WEATHER_CAMERA_JUMP_DEG) until the next weather write or WEATHER_REFRESH_INTERVAL; the first weather after either applies without a delay (`nextStormReport`)
- Reads showWeatherEffects, showClouds, showFog, showLightning, showPrecipitation, stageQuality, visibilityScale, fogIntensity (scales the fog's optical depth, which is ln 20 over the reported visibility at 1: `METAR_VISIBILITY_OPTICAL_DEPTH`, 5% contrast left), weatherStore.useInterpolation / interpolatedWeather.visibility

  Disabled when there is nothing to draw (no anchor frame, or no layers, no fog, no storm that can flash, no wet ground, no lying snow and no drifting or blowing snow); it stays enabled between flashes, since Cesium frees a disabled stage's shaders
- Reads the live scene.logarithmicDepthBuffer, not graphics.enableLogDepth: without it the stage is hidden, one warning is logged if clouds or fog are wanted, and the view shows only the globe's distance fog, with no clouds, METAR fog, lightning, wet ground, lying snow or drifting and blowing snow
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

## File map

- `hooks/useCesiumWeatherStages.ts`: step 4
- `hooks/weather/createWeatherStage.ts`: the stage and its uniforms
- `hooks/weather/cloudStage.glsl.ts`: the cloud pass
- `hooks/weather/compositeStage.glsl.ts`: the composite pass
- `hooks/weather/lowSky.glsl.ts`: the pale low sky of blowing snow, shared by both passes
- `utils/weatherStageGates.ts`: what the stage draws in a viewport
- `stores/weatherStageStore.ts`: dev-only drive aids of the stage, not persisted
- `constants/weather.ts`: cloud/fog, lightning and wet ground params, layer geometry, animation

## Tests

- `utils/cloudForm.test.ts`, `utils/cloudNoiseTexture.test.ts`, `utils/weatherStage.test.ts`, `utils/weatherLight.test.ts`, `utils/drawnFog.test.ts`, `utils/lightning.test.ts`, `hooks/useCesiumWeatherStages.test.ts` and `hooks/weather/cloudStage.glsl.test.ts`: forms, light, fog, lightning and the shaders' text.
- `tests/cloudNoise.test.ts`: the cloud noise files.
