# Weather reports

The METAR reports: which are asked for, what is read from them, how they are kept and blended, what a failed request leaves, and which aircraft the weather hides. Part of [Weather](weather.md). Back to the [index](../architecture.md).

## Tasks

Files are in the order to read them, under `src/renderer/` except `tests/`, `scripts/`, `src-tauri/`, `docs/` and `USER_GUIDE.md`, which are at the repo root.

| Task | Files, in order | Deep doc |
|---|---|---|
| Carry a new METAR field to the stage and insets | `utils/metarParser.ts` → `utils/metarReport.ts` → `services/MetarService.ts` → `types/weather.ts` → `utils/weatherInterpolation.ts` → `stores/weatherStore.ts` → `services/SettingsSharedWorkerService.ts` → `utils/serializedWeather.ts` → `utils/serializedWeather.test.ts` → `types/shared-worker.ts` → `hooks/useInsetStoreSync.ts` → `hooks/useCesiumWeatherStages.ts` → `components/UI/WeatherDebugPanel.tsx` → `components/UI/MetarOverlay.tsx` → `scripts/dev/stills/plan.ts` → `scripts/dev/stills/page.ts` → `scripts/dev/stills/compare.ts`; between stations, `precipitation` comes only from one where something falls or thunders | [Weather Data Flow](weather.md#weather-data-flow) |
| Change when the weather API is asked, or which station answers | `services/MetarService.ts` → `services/metarBoxCache.ts` → `utils/metarBox.ts` → `constants/weather.ts` (`METAR_BOX_*`) → `stores/weatherStore.ts` → `App.tsx` → `components/CesiumViewer/CesiumViewer.tsx` → `services/metarBoxCache.test.ts`, `utils/metarBox.test.ts`, `stores/weatherStore.test.ts` | [Which requests are made](#which-requests-are-made) |
| Ask the weather API for something new, or hold weather for tests and stills | `services/MetarService.ts` → `services/metarBoxCache.ts` → `scripts/dev/upstream.ts` → `src-tauri/src/server/proxy.rs` → `tests/devApi.test.ts` → `hooks/useAgentHarness.ts` → `types/harness.ts` → `scripts/dev/stills/plan.ts` → `scripts/dev/stills/page.ts` → `scripts/dev/film/filmPage.ts` | [Weather Data Flow](weather.md#weather-data-flow) |
| METAR parsing and the values derived from it (precipitation, wind, cover, ceiling culling, drawn layer cap) | `utils/metarParser.ts` → `utils/metarDerived.ts` → `utils/metarReport.ts` → `services/MetarService.ts` → `stores/weatherStore.ts` → `utils/weatherInterpolation.ts` → `utils/weatherVisibility.ts` → `utils/weatherStage.ts` → `components/UI/WeatherDebugPanel.tsx` → `utils/metarParser.test.ts`, `utils/metarDerived.test.ts`, `stores/weatherStore.test.ts` | [Weather Data Flow](weather.md#weather-data-flow) |
| Which aircraft the weather hides (labels, Nearby aircraft filter, insets) | `utils/weatherVisibility.ts` → `utils/drawnFog.ts` → `hooks/useDatablockWeather.ts` → `hooks/useCesiumLabels.ts` → `hooks/useAircraftFiltering.ts` → `hooks/useCesiumWeatherStages.ts` → `tests/weatherVisibility.test.ts` | [Weather Data Flow](weather.md#weather-data-flow) |

## Which requests are made

`MetarBoxCache` (`services/metarBoxCache.ts`) makes every METAR request. Stations are asked for by a box reaching `METAR_BOX_HALF_SIDE_NM` each way from a place (`metarBoxes`, utils/metarBox.ts), and each entry is kept by station.

A held box answers, without a request, any place whose `INTERPOLATION_RADIUS_NM` circle lies inside it, for `METAR_BOX_MAX_AGE_MS`: a nearby airport, the nearest station and interpolated weather share it. Asks for the same ground while a request is on its way share that request, while it is younger than `METAR_SHARED_REQUEST_MAX_AGE_MS`.

- An airport with a position reads its own station from the box, and is asked for by id only when the box does not hold it. Without a position (the film page's refresh) it is asked for by id.
- The nearest station and interpolated weather take only stations within their radius; the box's corners reach farther.
- A full answer (`METAR_BOX_MAX_ENTRIES`) may leave stations out, so it is not held, and the nearest station and interpolation ask once more with a box only as wide as their radius; if that request fails, they use the full answer's stations.
- A box across the 180th meridian is two requests; one that reaches a pole takes every longitude.
- `fetchHistory` asks by id and is not cached.

## When the weather API fails

A request that fails or finds no report is asked again at the next refresh. After a 429 or 503 no METAR request of any kind, the history included, goes out for `METAR_RATE_LIMIT_HOLD_MS`.

A request that gave the store no weather during that hold is asked again when it ends (`metarService.heldOffUntil`), by one timer in `weatherStore`, as is a nearest or interpolated refresh started during it. Any newer request, `stopAutoRefresh` and `clearWeather` end the timer.

`MetarService` answers a failed request from what it holds: an airport gets its station's last known report if it was asked for within `METAR_FALLBACK_MAX_AGE_MS`, the nearest station one from a box still fresh that the place lies in, and interpolation none. A held box or report still serves without a request.

What the store holds meanwhile depends on the place it belongs to, which `weatherStore` records in its closure (`WeatherOwner`):

- An airport request keeps only weather held for that airport.
- A nearest-station request keeps only nearest-station or blended weather whose own request was for a place within `NEAREST_METAR_RADIUS_NM`.
- A blended request (`fetchInterpolatedWeather`) drops nothing.

Anything not kept is dropped with the reports, fog, rain, clouds and wind (`failRequest`). The ground state is dropped with them. Under a debug override the rain, clouds, wind and their fetch time stay (`droppedWeather`), and releasing the override with no weather held clears the rain, clouds and wind.

## Contracts

### Stores

Every store is in the [index](../architecture.md).

```
weatherStore
├─ currentMetar: MetarData | null (visib in statute miles)
├─ interpolatedWeather: InterpolatedWeather | null
├─ cloudLayers: CloudLayer[]
├─ precipitation: PrecipitationState
├─ wind: WindState
├─ fogDensity: number (0-0.015)
├─ groundState: StationGroundState | null (the airport's; see [Snow and water on the ground](weather-ground.md#snow-and-water-on-the-ground))
├─ heldGroundState: StationGroundState | null (read in its place; holdGroundState)
├─ cameraPosition: { lat, lon } | null (written each frame through updateCameraPosition, which skips the write, and so the subscribers' re-render, when the position equals the stored one)
└─ Used by the hooks in [Weather Data Flow](weather.md#weather-data-flow), and CesiumViewer (cloud cover for the light outside)
```

## File map

- `services/MetarService.ts`: weather by airport, by nearest station and for interpolation (`metarService`)
- `services/metarBoxCache.ts`: the METAR requests, the held boxes and station reports, the rate-limit hold
- `utils/metarBox.ts`: the boxes stations are asked for by
- `utils/metarReport.ts`: one entry of the API's answer read into a report, and a report with its distance
- `stores/weatherStore.ts`
- `types/weather.ts`: CloudLayer, FlightCategory, precipitation

## Tests

- `utils/metarParser.test.ts`, `utils/metarDerived.test.ts`, `utils/metarBox.test.ts`, `services/metarBoxCache.test.ts` and `stores/weatherStore.test.ts`: parsing, derived values, requests and their reuse.
- `tests/weatherVisibility.test.ts`: what the weather hides.
