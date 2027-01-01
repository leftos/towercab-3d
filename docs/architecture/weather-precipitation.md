# Rain, snow and cab glass

The falling rain and snow, where it ends under the clouds, and the droplets on the tower cab glass. Lightning is in [weather-clouds.md](weather-clouds.md), wet ground in [weather-ground.md](weather-ground.md). Part of [Weather](weather.md). Back to the [index](../architecture.md).

## Tasks

Files are in the order to read them, under `src/renderer/` except `tests/`, `scripts/`, `src-tauri/`, `docs/` and `USER_GUIDE.md`, which are at the repo root.

| Task | Files, in order | Deep doc |
|---|---|---|
| Rain, snow, lightning and wet ground | `services/MetarService.ts` → `stores/weatherStore.ts` → `hooks/useCesiumPrecipitation.ts` → `hooks/weather/rainShare.ts` → `utils/rainCeiling.ts` → `utils/cloudForm.ts` → `utils/weatherStage.ts` → `utils/weatherLight.ts` (`weatherLevel`) → `utils/naturalSkyColours.ts` → `utils/precipitationDrops.ts` → `hooks/weather/precipitation.glsl.ts` (rain and snow) → `hooks/useLightning.ts` (insets read the main window's flashes through `window.__mainLightning`) → `utils/lightning.ts` → `utils/cloudNoise.ts` (`stormsWithin`) → `hooks/useGroundWetness.ts` → `utils/groundWetness.ts` → `hooks/useCesiumWeatherStages.ts` → `hooks/weather/cloudStage.glsl.ts` → `hooks/weather/compositeStage.glsl.ts` → `constants/weather.ts` (lightning, `WET_GROUND_LOOK`) | [Weather Data Flow](weather.md#weather-data-flow), [Step 4](weather-clouds.md#step-4-usecesiumweatherstages), [wet ground](weather-ground.md#step-4-usecesiumweatherstages-wet-ground) and [Step 4b](weather-clouds.md#step-4b-usecesiumweather) |
| The cost of rain and snow, its quality preset, or a new rain effect (wet ground, glass) | `hooks/useCesiumPrecipitation.ts` → `hooks/weather/precipitation.glsl.ts` → `utils/precipitationDrops.ts` → `hooks/useGroundWetness.ts` → `utils/groundWetness.ts` → `constants/qualityLevels.ts` → `constants/weather.ts` (`WEATHER_STAGE_PRESETS`, `WET_GROUND_LOOK`) → `utils/weatherStage.ts` → `hooks/useCesiumWeatherStages.ts` → `hooks/weather/compositeStage.glsl.ts` → `utils/towerHeight.ts` → `hooks/useInsetStoreSync.ts` | [Weather Data Flow](weather.md#weather-data-flow), [Step 4](weather-clouds.md#step-4-usecesiumweatherstages) and [Step 4b](weather-clouds.md#step-4b-usecesiumweather) |
| Draw something on the tower cab glass, or ask whether the camera is in the cab | `hooks/useCesiumPrecipitation.ts` (`placeCab`) → `utils/cabBounds.ts` (`cabMiddle`, `setCabBounds`) → `hooks/weather/cabGlass.ts` → `utils/towerHeight.ts` → `utils/precipitationDrops.ts` | [Weather Data Flow](weather.md#weather-data-flow) and [useCesiumPrecipitation](#after-step-4c-usecesiumprecipitation) below |

## Contracts

### Hook steps

Order: the [index](../architecture.md), "Hook Call Order".

#### Step 4: the share of rain and snow

- The stage registers how much of the rain and snow its viewer draws at the camera's height (`registerRainShare`, `stageRainShare` in hooks/weather/rainShare.ts), which useCesiumPrecipitation reads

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

## File map

- `hooks/useCesiumPrecipitation.ts`: the rain and snow drops, and the cab glass pass
- `hooks/weather/precipitation.glsl.ts`, `utils/precipitationDrops.ts`: the drops' shader, counts, sizes, ramps and wind
- `hooks/weather/rainShare.ts`, `utils/rainCeiling.ts`: how much is drawn under the clouds
- `hooks/weather/cabGlass.ts`, `hooks/weather/cabGlass.glsl.ts`: raindrops on the cab windows

## Tests

- `hooks/useCesiumPrecipitation.test.ts`, `utils/precipitationDrops.test.ts`, `utils/rainCeiling.test.ts`, `hooks/weather/rainShare.test.ts`, `hooks/weather/cabGlass.test.ts` and `utils/cabBounds.test.ts`.
