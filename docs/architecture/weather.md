# Weather

From a METAR report to what is drawn of it: clouds, fog, rain, snow, lightning, wet ground and droplets on the cab glass, and which aircraft the weather hides. The light it takes its colours from is in [sky-and-light.md](sky-and-light.md). Back to the [index](../architecture.md).

## Subject docs

| Doc | Holds |
|---|---|
| [weather-reports.md](weather-reports.md) | METAR requests, parsing, interpolation, the weather store, a failing API, which aircraft the weather hides |
| [weather-clouds.md](weather-clouds.md) | The weather stage: clouds, fog, lightning, their light and drift, the fog of steps 4 and 4b |
| [weather-precipitation.md](weather-precipitation.md) | Falling rain and snow, droplets on the cab glass |
| [weather-ground.md](weather-ground.md) | Snow and water on the ground, drawn snow, drifting and blowing snow, wet ground and puddles |

## Tasks

Tasks that cross the subject docs; each subject doc has the rest. Files are in the order to read them, under `src/renderer/` except `tests/`, `scripts/`, `src-tauri/`, `docs/` and `USER_GUIDE.md`, which are at the repo root.

| Task | Files, in order | Deep doc |
|---|---|---|
| Weather effects | `services/MetarService.ts` → `stores/weatherStore.ts` → `hooks/useCesiumWeatherStages.ts` → `hooks/weather/createWeatherStage.ts` → `hooks/weather/cloudStage.glsl.ts` → `hooks/weather/compositeStage.glsl.ts` → `utils/weatherStage.ts` → `utils/weatherStageGates.ts` → `utils/cloudForm.ts` → `utils/weatherInterpolation.ts` → `utils/cloudDeckGeometry.ts` → `hooks/useCesiumWeather.ts` → `hooks/useDatablockWeather.ts` → `utils/weatherVisibility.ts` → `stores/settingsStore.ts` → `constants/weather.ts` (`WEATHER_STAGE_PRESETS`) | "Weather Data Flow" below |
| What moves in the weather (cloud drift, rain slant, the wind) | `utils/metarParser.ts` (`parseWind`) → `utils/weatherInterpolation.ts` (`interpolateWind`) → `stores/weatherStore.ts` (`wind`) → `hooks/useCesiumWeatherStages.ts` → `hooks/weather/mainDrift.ts` → `utils/cloudDrift.ts` → `hooks/weather/cloudStage.glsl.ts` → `hooks/useCesiumPrecipitation.ts` → `utils/precipitationDrops.ts` (`stepDropWind`, `stepSnowDrift`) → `hooks/useSnowCover.ts` (`useBlowingSnow`) → `services/SettingsSharedWorkerService.ts` → `hooks/useInsetStoreSync.ts` → `hooks/useLightning.ts` (`lightningNow`, the clock both steps read) | "Weather Data Flow" below, [Step 4](weather-clouds.md#step-4-usecesiumweatherstages) |

## Weather Data Flow

```
Aviation Weather API (METAR)
    ↓ [fetch every 5 minutes]
metarService (services/MetarService.ts): fetchMetar, fetchNearestMetar, fetchNearestMetars
    │  present weather, wind, obscuration kind, sky obscuration (VV) and the CB and TCU suffix of a cloud group are read from the raw report, and visibility from the API's visib field ("6+" and "10+" read as 10 SM), by utils/metarParser.ts into one report a station by utils/metarReport.ts
    │  the requests and the station reports they bring are in services/metarBoxCache.ts ("Which requests are made", weather-reports.md)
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
         │      └─ Applies fog density to Cesium scene ("Step 4b", weather-clouds.md)
         │
         ├──→ useCesiumWeatherStages
         │      ├─ Post-process stage drawing clouds, fog and a thunderstorm's lightning against scene depth, the clouds drifting with the wind ("Step 4", weather-clouds.md; no clouds or fog in top-down)
         │      └─ Also draws the ground wet in and after rain, with pools of standing water (useGroundWetness; not in insets, top-down or at Low quality)
         │      └─ Also draws the snow lying on the ground (useSnowCover; every view and quality, top-down included)
         │      └─ Also draws drifting and blowing snow streaming with the wind (useBlowingSnow; every view and quality, top-down included)
         │
         ├──→ useCesiumPrecipitation
         │      └─ Rain and snow with the wind (not top-down; "After step 4c", weather-precipitation.md)
         │      └─ Also draws rain droplets on the tower cab glass while the camera is in the cab (hooks/weather/cabGlass.ts; not in insets or at Low quality)
         │
         └──→ useDatablockWeather
                └─ Datablock weather visibility culling (utils/weatherVisibility.ts, off with weather effects off; the distance cull follows the fog the weather stage draws now, from utils/drawnFog.ts; the cloud cull follows showClouds and never applies in top-down)
```

## Tests

- The `*.test.ts` files beside `utils/`, `services/`, `hooks/`, `hooks/weather/` and `stores/weatherStore.ts`: parsing, requests and their reuse, derived values, light, the shaders' text.
- `hooks/hookRenderer.testing.ts` and `hooks/weather/stageViewer.testing.ts`: the React stand-in and the fake viewer for hook tests.
