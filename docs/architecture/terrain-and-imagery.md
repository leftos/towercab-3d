# Terrain and imagery

The globe: terrain quality and tile caches, flattening the ground of an airport, painting lakes and rivers into the water mask, where runway positions and heights come from, the imagery provider and the map credits. What stands on the ground samples it again when it changes: scenery ([scenery-and-cab.md](scenery-and-cab.md)) and the camera ([camera-and-viewports.md](camera-and-viewports.md)). Back to the [index](../architecture.md).

## Tasks

Files are in the order to read them, under `src/renderer/` except `tests/`, `scripts/`, `src-tauri/`, `docs/` and `USER_GUIDE.md`, which are at the repo root.

| Task | Files, in order | Deep doc |
|---|---|---|
| Terrain flattening, reloading the ground, what stands on it following | `hooks/useTerrainFlattening.ts` → `services/AirportPolygonService.ts` → `terrain/FlatteningTerrainProvider.ts` → `utils/terrainCache.ts` (`reloadGlobeTiles`, `announceGroundChange`) → `utils/groundedModel.ts` → `utils/cameraGround.ts` → `tests/useTerrainFlattening.test.ts` | "Step 2a" below |
| Change what the globe treats as water (the terrain's water mask, shapes painted into it) | `hooks/useCesiumViewer.ts` → `services/waterService.ts` → `hooks/useAirportWater.ts` → `hooks/useWaterShapes.ts` → `utils/waterShapes.ts` → `terrain/paintedWaterProvider.ts` → `terrain/waterPaint.ts` → `utils/terrainCache.ts` → `utils/seaMirror.glsl.ts` → `utils/waterMark.ts` → `services/waterService.test.ts`, `hooks/useAirportWater.test.ts`, `utils/seaMirror.test.ts`, `hooks/useWaterShapes.test.ts`, `terrain/paintedWaterProvider.test.ts`, `terrain/waterPaint.test.ts` | "Lakes and rivers" below |
| Imagery provider, its fallback and its colours | `components/UI/settings/registry/connections.ts` → `stores/globalSettingsStore.ts` → `components/CesiumViewer/CesiumViewer.tsx` → `hooks/useImageryProvider.ts` → `utils/imagerySwitch.ts` → `hooks/useInsetStoreSync.ts` → `tests/imagerySwitch.test.ts`, `tests/googleCredits.test.ts` | "Imagery provider" below |
| Map provider credits | `hooks/useCesiumViewer.ts` → `utils/mapCredits.ts` → `components/UI/settings/registry/about.ts` → `components/UI/settings/panels/AboutPanel.tsx` → `components/CesiumViewer/CesiumViewer.css` → `hooks/useImageryProvider.ts` → `utils/googleCredits.ts` → `hooks/useMapCreditBand.ts` → `assets/styles/global.css` → `components/UI/TouchControls.css` → `tests/mapCredits.test.ts` | "Map Provider Credits" below |
| Change how runways and pavement are flattened, or what clears the terrain | `hooks/useTerrainFlattening.ts` → `services/AirportPolygonService.ts` → `services/AirportSurfacesService.ts` → `terrain/FlatteningTerrainProvider.ts` → `utils/terrainCache.ts` → `components/CesiumViewer/CesiumViewer.tsx` (Clear terrain cache) → `terrain/FlatteningTerrainProvider.test.ts` | [plans/terrain-flattening-review.md](../plans/terrain-flattening-review.md) |
| Change where runway end positions or heights come from | `services/RunwayService.ts` → `utils/fieldElevation.ts` → `services/AirportPolygonService.ts` → `utils/aircraft/runwayGeometry.ts` → `utils/aircraft/flightPhaseDetector.ts` → `hooks/usePushbackTugs.ts` → `components/UI/ControlsBar.tsx` → `public/runway-positions.json` → `public/runway-elevations.json` → `scripts/shipping/data-generation/build-runway-positions.py` → `scripts/shipping/data-generation/build-runway-elevations.py` → `scripts/shipping/data-generation/data_common.py` → `services/RunwayService.test.ts`, `services/AirportPolygonService.test.ts`, `scripts/shipping/data-generation/test_build_runway_positions.py` | "Runway Positions and Heights" |

## Tile caches

```
Tile Caching Strategy
    ├─ In-memory: 50-5000 tiles (user configurable)
    ├─ Service Worker: 2 GB disk cache of tiles, 7 days per entry (public/service-worker.js)
    └─ Terrain quality changes: Evict cache before loading new tiles
```

A release has the in-memory cache and, where the page can register one, the service worker. A development server's page on `localhost` or `127.0.0.1` unregisters the service worker and uses the dev server's web cache on disk instead, which the Clear terrain cache button does not empty ("Stills, films and dev runs download the web through this machine's cache" in [DRIVING_CONVENTIONS.md](../DRIVING_CONVENTIONS.md)).

## Runway Positions and Heights

`public/runway-positions.json` holds the FAA's position of both ends (the end of the pavement) of the US runways that OurAirports places more than 2 m off, or without coordinates. `RunwayService` applies it after parsing the runway file, and logs an error if the table cannot be read.

A runway moves only when the table has both its ends and every coordinate the file gives it lies along the table's line (`ACROSS_LINE_METERS`, `PAST_END_METERS`); otherwise neither end moves, and one warning covers the runways that lie elsewhere. A moved runway's length is the distance between its ends, its headings follow the line between them, and its displaced thresholds are 0. A runway that neither source gives any coordinates is dropped.

`scripts/shipping/data-generation/build-runway-positions.py` builds the table from FAA NASR, comparing it with the live and bundled runway files; its docstring holds the run command. Its test: `uv run --no-project --python 3.12 python -m unittest discover -s scripts/shipping/data-generation -p "test_build_runway_positions.py" -v`.

A runway end's `elevationFt` is null when unknown; 0 is a height at sea level. The first of these that answers gives the height an end is flattened to:

1. The runway file (the live OurAirports file, or the bundled `runways.csv`).
2. `public/runway-elevations.json`, served with the page to the desktop app and remote browsers alike; `RunwayService` fills only ends without a height, and logs an error if the table cannot be read.
3. The other end's height.
4. The airport's field elevation (`fieldElevationFt` in `utils/fieldElevation.ts`, where 0 means unknown).

With none of these, `AirportPolygonService` does not flatten the runway and logs one warning that names it.

`scripts/shipping/data-generation/build-runway-elevations.py` builds the table of heights from FAA NASR, USGS, Copernicus GLO-30, the other end and the field elevation, and refuses terrain readings of the sea; its docstring holds the run command. Its test needs no geodata package: `uv run --no-project --python 3.12 python -m unittest discover -s scripts/shipping/data-generation -p "test_build_runway_elevations.py" -v`.

## Imagery provider

`useImageryProvider` hands the Bing or Google choice to `utils/imagerySwitch.ts`. The old base layer stays until the new one is ready, a chosen provider and credential get one attempt, and a missing key or token swaps no layer. A failed Google load falls back to Bing where there is an ion token, with a main-view message once per key until that key loads. A failed load logs the provider and status code, never the error or the key.

## Map Provider Credits

The main viewer shows Cesium's own credit display as a strip above the controls bar, one line at the bottom right where it fits and wrapped between credits where it does not (on touch screens it starts at the bottom left and stops short of the touch button).

It holds the ion logo, ion's on-screen notices, "© OpenStreetMap contributors" (the OSM Buildings tileset is created with `showCreditsOnScreen`), the Google logo and copyright line with Google imagery, and a "Data attribution" link to Cesium's lightbox.

`attachGoogleCopyright` (`utils/googleCredits.ts`, attached by `useImageryProvider.ts`, never for an inset) asks `tile.googleapis.com/tile/v1/viewport` for that line: the visible rectangle top-down, else a 20 km box around the camera, when the camera settles and every 10 km of travel, at most every 30 s. The request URL holds the key, so never log it.

`creditContainerFor` in `utils/mapCredits.ts` gives an inset (and `ModelPreviewModal.tsx`) a detached div, so only the main view shows a strip. The strip is styled in `CesiumViewer.css`; `openMapCreditLink` (wired in `CesiumViewer.tsx`) sends its links through `shellApi.openExternal` and stops the click there, since the shell plugin's own click listener on the page body would open the link a second time, and `guardCreditLightbox` keeps the lightbox's Escape from reaching the camera.

The About page reads the same display through `readCesiumCreditHtml`; the main viewer registers it with `setMapCreditSource`.

Any other new-window request from the page (a middle-click, `window.open`) reaches `handle_new_window` in `src-tauri/src/lib.rs`: web and mail links go to the system browser, every other scheme is refused, and no second app window opens. `build_configured_windows` builds the main window in `.setup` with that handler, so the config's windows carry `create = false` at run time.

## Contracts

### Hook steps

Where each step stands in the order is in the [index](../architecture.md), "Hook Call Order".

#### Step 2: useTerrainQuality

useTerrainQuality(viewer, terrainScreenSpaceError, tileCacheSize), both from resolveViewportGraphics (utils/viewportGraphics.ts)

- Keeps maximumScreenSpaceError and tileCacheSize at this viewport's values
- Evicts tiles before a changed error takes effect; a change arriving meanwhile is applied when eviction ends

#### Step 2a: useTerrainFlattening

useTerrainFlattening({ viewer, currentAirportIcao, runways, enabled, blendDistance })

- Wraps each terrain provider once, when it arrives (getFlatteningTerrainProvider), and levels the vertices inside the airport's polygons as tiles arrive
- A levelled tile keeps its water mask ("The Sea" in [sky-and-light.md](sky-and-light.md))
- Builds the polygons again when the runways or the airport surface data arrive late
- Reloads the globe's tiles in place (reloadGlobeTiles) when the globe may hold tiles of another shape: the ground blinks out once and comes back; the disk cache is kept, and only the Clear terrain cache button empties it
- Announces a changed ground by raising terrainProviderChanged with the same provider (announceGroundChange), so what stands on the ground samples it again

#### Lakes and rivers: useWaterShapes, after step 2a

useWaterShapes(viewer, useAirportWater(icao)), in each view. `useAirportWater` asks `loadAirportWater` (`services/waterService.ts`) once per selected airport: the command `scenery_water` on the desktop, `/api/water/:icao` in a browser ([scenery-and-cab.md](scenery-and-cab.md#lakes-and-rivers-on-the-host)). `decodeWaterShapes(icao, file)` (`utils/waterShapes.ts`) reads the shapes from the file's JSON.

The shapes are null while loading, where the airport has none and after a failure (logged, and asked again once another airport has been selected); the terrain then keeps the water it came with.

- `getWaterPainter(provider).setShapes` (`terrain/paintedWaterProvider.ts`) wraps `requestTileGeometry` of each terrain provider once, beside the levelling's wrapper and in either order, since a levelled tile keeps the mask of the tile it came from
- `paintWater` (`terrain/waterPaint.ts`) raises the texels inside a shape and outside its holes to `LAKE_MASK`, on a copy of the tile's mask; sea stays sea, and a tile that came as all land gets a mask of its own
- Tiles coarser than `COARSEST_PAINTED_LEVEL` are not painted
- Water smaller than a texel of the mask breaks up far off
- When the shapes change or go, or the provider is replaced, the globe's tiles are loaded again if it may hold one to repaint (`hasFineTileIn` from that level)
- What a lake looks like and what it leaves free of snow: "The Sea" in [sky-and-light.md](sky-and-light.md)

### When something is missing

```
Cesium Ion Token Missing
    └─ Shows error in TopBar, viewer still functions with default imagery
```

```
Terrain Sampling Failure
    ├─ Falls back to geoidOffset = 0
    └─ Aircraft positioning slightly off (~30m) but functional
```

## File map

- `services/waterService.ts`, `hooks/useAirportWater.ts`: fetch the selected airport's lakes and rivers
- `hooks/useWaterShapes.ts`: hands the shapes to the viewer's terrain provider and reloads the tiles they change
- `services/RunwayService.ts`: runway ends and their heights, for flattening, flight phases, the pushback tugs and the look-at list
- `terrain/paintedWaterProvider.ts`: the terrain provider wrapper that paints arriving tiles
- `terrain/waterPaint.ts`: rasterises shapes into a tile's water mask
- `utils/waterShapes.ts`: the water shape type and the decoder of an airport's water file

## Footguns

- The `--map-credits-h` token in `global.css` is the band above the controls bar kept clear for the strip. `useMapCreditBand` sets it at run time to the strip's measured height plus a margin and sends the window event `map-credit-band`, so code that reads a token in JavaScript must listen for it.

  Any bottom-anchored overlay in the main view must clear the band, or `--bottom-clear` where it can also meet the touch button; the joystick tokens (`--joystick-bottom`, `--joystick-size`, `--joystick-reach`) place what must clear the joystick. The fourth default inset position in `getNextInsetPosition` is a fixed fraction, so it does not follow a wrapped strip.

## Tests

- `tests/useTerrainFlattening.test.ts`, `terrain/FlatteningTerrainProvider.test.ts`, `services/RunwayService.test.ts` and `services/AirportPolygonService.test.ts`: the ground.
- `services/waterService.test.ts`, `hooks/useAirportWater.test.ts`, `hooks/useWaterShapes.test.ts`, `terrain/paintedWaterProvider.test.ts`, `terrain/waterPaint.test.ts` and `utils/waterShapes.test.ts`: painted water.
- `tests/imagerySwitch.test.ts`, `tests/googleCredits.test.ts`, `tests/mapCredits.test.ts` and `tests/useMapCreditBand.test.ts`: imagery and credits.
