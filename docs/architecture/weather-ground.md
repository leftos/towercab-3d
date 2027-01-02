# Snow and water on the ground

Snow and water lying on the ground, reckoned from a day of reports, how the weather stage draws them, the drifting and blowing snow the wind carries over it, and the ground's wetness in rain. Part of [Weather](weather.md). Back to the [index](../architecture.md).

## Tasks

Files are in the order to read them, under `src/renderer/` except `tests/`, `scripts/`, `src-tauri/`, `docs/` and `USER_GUIDE.md`, which are at the repo root.

| Task | Files, in order | Deep doc |
|---|---|---|
| Change the snow and water lying on the ground (its reports, reckoning or hold), or draw standing water as puddles | `services/MetarService.ts` (`fetchHistory`) → `utils/groundSnow.ts` → `stores/weather/groundHistory.ts` → `stores/weather/groundState.ts` → `stores/weatherStore.ts` → `utils/serializedWeather.ts` → `hooks/useInsetStoreSync.ts` → `hooks/weather/groundSnowHandle.ts` → `components/UI/GroundStateLine.tsx` → `stores/weatherStore.groundState.test.ts`; drawing puddles, after `groundSnow.ts` and `groundState.ts`: `utils/groundWetness.ts` → `hooks/useGroundWetness.ts` → `utils/weatherStageGates.ts` → `hooks/useCesiumWeatherStages.ts` → `hooks/weather/createWeatherStage.ts` → `hooks/weather/compositeStage.glsl.ts` → `constants/weather.ts` (`WET_GROUND_LOOK`, `FILM_PUDDLES`) → `scripts/dev/stills/page.ts` → `scripts/dev/stills/plan.ts` | [Snow and water on the ground](#snow-and-water-on-the-ground) and [wet ground](#step-4-usecesiumweatherstages-wet-ground) below |
| Change how lying snow is drawn, or what it leaves clean | `hooks/weather/snowCover.glsl.ts` → `hooks/weather/compositeStage.glsl.ts` → `hooks/weather/createWeatherStage.ts` → `hooks/useSnowCover.ts` → `utils/snowLook.ts` → `utils/weatherStageGates.ts` → `hooks/useCesiumWeatherStages.ts` → `utils/waterMark.ts` → `utils/seaMirror.glsl.ts` → `utils/groundLine.ts` → `hooks/useSceneryModels.ts` (`inSceneDepth`) → `utils/groundedModel.ts` → `utils/sceneryLight.ts` (`COVERED_LINES`, `TOWER_SNOW_LINES`) → `utils/towerSnow.ts` → `hooks/weather/snowCover.glsl.test.ts`, `hooks/useSceneryModels.snow.test.ts` | [Drawing the snow](#drawing-the-snow) below |
| Change how drifting or blowing snow is drawn, how it moves with the wind, or where it lies | `hooks/weather/blowingSnow.glsl.ts` → `constants/weather.ts` (`BLOWING_SNOW`) → `hooks/weather/blowingSnowPictures.ts` → `utils/precipitationDrops.ts` (`stepSnowDrift`) → `hooks/useSnowCover.ts` → `hooks/weather/lowSky.glsl.ts` → `hooks/weather/compositeStage.glsl.ts` → `hooks/weather/createWeatherStage.ts` → `utils/weatherStageGates.ts` → `utils/waterMark.ts` → `utils/seaMirror.glsl.ts` → `hooks/weather/blowingSnow.glsl.test.ts`, `hooks/weather/blowingSnowPictures.test.ts`, `hooks/weather/blowingSnowStage.test.ts` | [Drawing drifting and blowing snow](#drawing-drifting-and-blowing-snow) below |

## Snow and water on the ground

The weather stage draws its snow ("Drawing the snow" below) and its standing water, as pools on wet ground ("Step 4", wet ground). The debug panel shows it, and the inset's weather payload carries it as `groundState`.

In airport mode each weather request also asks for the last day's reports of the airport (`fetchHistory`), at each refresh too, and each report that comes joins them (`stores/weather/groundHistory.ts`, 24 hours at most). A history takes the place of the reports kept, but for those newer than its newest; a failed or empty reply keeps them.

`groundStateFrom` reckons the state from them, once a history request for the station has ended, if only by failing. `weatherStore.groundState` goes with the airport's weather, and nearest-station and blended weather have none.

After a switch the last station's state stays until the new report or a failure: wet ground compares its `stationIcao`, lying snow does not. A debug override keeps the reports'.

Readers take `groundStateInForce` (`stores/weather/groundState.ts`): `heldGroundState` while `holdGroundState` holds one, else `groundState`. Clearing the weather keeps the held one. A failed history request, or reports the state cannot be worked out from, log a console warning.

### Drawing the snow

Snow is a term of the weather composite pass, over the finished picture (`SNOW_COVER` in `hooks/weather/snowCover.glsl.ts`), after wet ground and before the lightning flash, fog and clouds. `useSnowCover` takes the depth from the state in force, and `utils/snowLook.ts` says how a depth looks.

It is drawn under Weather effects and Rain and snow, in every view and at every quality. Far snow fades into the haze, and into CesiumJS's own fog only while that fog is drawn.

Terrain, 3D buildings and the scenery in the globe's depth copy turn white where level. Where the scene's depth is nearer than that copy a model stands in front and stays clean: aircraft, vehicles, cabs, control towers, and scenery whose manifest sets `takesSnow` false. Runways and taxiways are covered like any ground. Lakes and rivers painted into the water mask stay clean like the sea ("The Sea" in [sky-and-light](sky-and-light.md)); without an airport's shapes, only the water the terrain came with stays clean.

A control tower has a snow shader of its own (`TOWER_SNOW_LINES` in `utils/sceneryLight.ts`), which `utils/towerSnow.ts` switches on with the stage's snow; its glowing faces stay clean.

**One signal says how far a pixel is open to snow, and whether it is terrain:** the alpha of the scene's colour (`utils/waterMark.ts`). It is 0 for shut, `TERRAIN_ALPHA` for open land on the globe and 1 for everything else that is open.

It is written only while a viewport draws snow, lying or blowing (`markWater`). `snowGround` and `blowingSnow` read it, only through `openShare` and `isTerrain` (`SNOW_LIGHT`); the composite then writes alpha 1.

- The globe's shader writes 0 on water, painted lakes and rivers included, and `TERRAIN_ALPHA` on land (`utils/seaMirror.glsl.ts`); both come with the water patch ("The Sea" in [sky-and-light](sky-and-light.md)).
- Scenery in the depth copy writes 0 (with OIT) where a material is a lamp, its strongest emissive channel over `SNOW_LAMP_GLOW`; softer glow takes the snow, and cut-out (MASK) materials take it in full (`COVERED_LINES`).
- See-through things leave the share of the picture that shows through them, since CesiumJS's translucent composite is patched to keep it.
- A measuring line on the ground takes its own opacity off (`utils/groundLine.ts`).
- Everything else opaque writes 1. The haze stage keeps the alpha.

### Drawing drifting and blowing snow

A report of drifting (DRSN) or blowing (BLSN) snow (`weatherStore.precipitation.blowingSnow`) adds a second snow term to the composite (`blowingSnowGlsl` in `hooks/weather/blowingSnow.glsl.ts`), after lying snow and before the lightning flash, fog and clouds. It is drawn under Weather effects and Rain and snow, in every view and at every quality.

`useBlowingSnow` (`hooks/useSnowCover.ts`) puts two tiling pictures on the viewer's context (painted once per window, `blowingSnowPictures.ts`) and steps their drift in `preRender` with the reported wind and gusts, on the lightning clock (`lightningNow`). Where the pictures cannot be made, a `[BlowingSnow]` console error says so and none is drawn.

A pattern lies along one wind: after a larger turn a new one fades in over it (`stepSnowDrift`), so the far parts never sweep over the field.

Heights are over the ground under the camera (`u_blowGround`). On terrain the snow fades out far higher than on what stands on it (`BLOWING_SNOW.groundBandM`, told apart by `isTerrain`), so a higher runway keeps it while hills and roofs stay clear. Water, lamps and what stands behind something see-through take the lower band. The tower cab gets none.

- Drifting snow is a sheet over the ground alone: none on models or where the alpha is 0 (water, lamps), and it fades out with distance.
- Blowing snow also has a body over the ground (`BLOWING_SNOW.bodyM`), thicker in front of models, and is an even veil where the alpha is 0. Far off it runs into the tone of the low sky (`LOW_SKY` in `lowSky.glsl.ts`, [Fog and cloud light](weather-clouds.md#fog-and-cloud-light)).

## Wetness in rain

Rain wets the ground; snow and ice pellets do not. `nextGroundWetness` (utils/groundWetness.ts) ramps the wetness by real elapsed time, a minimised window's included, towards what the rain rate keeps up (`WETTING_S`, `DRYING_S`); the first weather of a place applies at once.

The wetness of the reports ("Snow and water on the ground") is the least the film starts with, taken once at each place, when its weather and reports are both in.

Another airport's ground is dry until its weather comes, and leaving an airport keeps the ground. A camera jump without an airport holds it until the next weather, and a cleared weather store dries it by the ramp.

## Contracts

### Hook steps

Order: the [index](../architecture.md), "Hook Call Order". The stage itself is in [Step 4](weather-clouds.md#step-4-usecesiumweatherstages).

#### Step 4: useCesiumWeatherStages, wet ground

- Wet ground: useGroundWetness (hooks/useGroundWetness.ts, pure model in utils/groundWetness.ts) steps the wetness in `preRender` with no timers, ahead of the stage's own listeners, whether or not it is drawn; the stage's uniforms only read it

  Pools come from `standingMm` of the state in force, for the airport on screen while weather is held; `nextStandingWater` eases a rise over `WETTING_S`. `poolShare`, `poolNoiseFrom` and `poolShine` size and shine them (`setLook` overrides the shine), and they fade with the film

  The composite pass (`wetGround`, `mirroredLight`, `puddles`; strengths in `WET_GROUND_LOOK`) darkens level surfaces, roofs included, and adds a sheen (below), puddles and mirrored light, which shows only what is on screen

  It also draws rain splashes (`splashLight`; `WET_GROUND_SPLASHES`) from rain alone (not drizzle or hail), only near the camera (gone at `endM`) and near the terrain height sampled along the view line (`splashGround`), so roofs and high wings get none

  The sheen is the fog's colour, turned at most halfway (`SHEEN_MOST_SHARE`) to the clear sky's low colour as the cloud cover and the rain allow (`writeSheen` in `utils/weatherLight.ts`; the cover is the drawn fog's, and eases by itself where no fog is drawn, `utils/sheenCover.ts`; `u_sheenToward`, `u_sheenAway`)

  It takes that most up to 2/8 cover and none from 5/8 or with the sky obscured, and fades with rain, drizzle or hail, gone at 1 mm/h (`rainRamp`); with Day and night light off it still goes by the drawn cover

  The splash rate ramps with the falling drops' build-up and thin-out times (`stepSplashRamp`), stepped with the wetness; `rainRamp` does the same for all the rain, drizzle and hail

  It shares `surfaceNormal` with the lightning flash, and `placeCab` (hooks/useCesiumPrecipitation.ts) with the drops, so the camera's tower cab stays dry

## File map

- `utils/groundSnow.ts`: snow and water lying on the ground, reckoned from a day of reports (`groundStateFrom`)
- `stores/weather/groundHistory.ts`: the last day's reports of the airport's station and the state from them
- `stores/weather/groundState.ts`: `StationGroundState`, which state is in force (`groundStateInForce`), equality
- `hooks/weather/groundSnowHandle.ts`: the test hook's `groundSnow` handle
- `components/UI/GroundStateLine.tsx`: the weather debug panel's line on the ground
- `hooks/weather/snowCover.glsl.ts`, `hooks/useSnowCover.ts`, `utils/snowLook.ts`: lying snow in the composite, its uniforms and its look
- `hooks/weather/blowingSnow.glsl.ts`, `hooks/weather/blowingSnowPictures.ts`, `hooks/weather/lowSky.glsl.ts`: drifting and blowing snow in the composite, its pictures and the pale low sky; its uniforms are in `useSnowCover.ts` and its drift in `utils/precipitationDrops.ts`
- `hooks/useGroundWetness.ts`, `utils/groundWetness.ts`: the wetness of the ground and its pools

## Tests

- `stores/weatherStore.groundState.test.ts`: the ground state through requests, failures, airports and holds; `components/UI/WeatherDebugPanel.test.ts`: its line in the panel.
- `utils/groundSnow.test.ts`, `utils/groundWetness.test.ts`, `hooks/useGroundWetness.test.ts`, `hooks/weather/snowCover.glsl.test.ts` and `hooks/useSceneryModels.snow.test.ts`: the reckoning, the wetness and the drawn snow.
- `hooks/weather/blowingSnow.glsl.test.ts`, `hooks/weather/blowingSnowPictures.test.ts`, `hooks/weather/blowingSnowStage.test.ts` and `utils/precipitationDrops.test.ts`: drifting and blowing snow.
