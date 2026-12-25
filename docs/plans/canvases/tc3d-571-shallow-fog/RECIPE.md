# Rebuilding the shallow fog stills

`index.html` asks whether a report of shallow or patchy fog (MIFG, BCFG) under a good visibility should draw a thin layer near the ground. The stills in `img/` come from the headless dev page, with no source change.

## Set-up

Start `pnpm exec vite --mode headless --port 5191 --strictPort` in the tree, open it in headless Edge at 1280 x 720 (`docs/DRIVING_CONVENTIONS.md`), select KBOS through the airport store, and hide everything but the canvases. Then, on `window.__tc3d`:

- `updateWeatherSettings({ fogIntensity: 1, visibilityScale: 1, enableWeatherInterpolation: false, stageQuality: 'high' })`
- `updateCesiumSettings({ timeMode: 'fixed', fixedTimeHour })`: 13 by day, 7.7 for sunrise (sun 1.5 degrees up on 25 December)
- Abort requests to `/api/proxy`, so that no METAR refresh replaces the forced visibility.

## Lanes

The stage reads its height scale from the preset object, so it is written at runtime:

```js
const { WEATHER_STAGE_PRESETS } = await import('/constants/weather.ts')
WEATHER_STAGE_PRESETS.high.fogHeightScale = 2
const weather = __tc3d.stores.weather
weather.getState().setDebugOverriding(true)
weather.setState({ currentMetar: { ...weather.getState().currentMetar, visib: 0.125, skyObscured: false }, cloudLayers: [] })
```

| Lane | visib (SM) | fogHeightScale (m) |
| --- | --- | --- |
| A | 10 | 400 |
| B | 0.125 | 2 |
| C | 0.25 | 6 |

The height is picked up on the next weather change, so force another visibility first, then the lane's. Wait 8 s for the ease and the terrain, and read `u_visibility` and `u_fogHeightScale` back from the stage.

## Views

Held with `__tc3d.weatherStage.set({ camera })` at 42.365764, -71.018442, heading 119.4:

- Tower: 65.4 m above the ellipsoid (89 m above the ground), pitch -3.
- High: 300 m above the ground (276.4 m above the ellipsoid), pitch -12.

Each still is the canvas area, 1276 x 620, saved as WebP at quality 82. The contrast figures compare lanes B and C with lane A against the fog's daylight colour, in a band across the field at each distance.

## Review copy

```bash
uv run --no-project python ~/.claude/tools/mock-embed/embed_media.py docs/plans/canvases/tc3d-571-shallow-fog/index.html .tmp/mocks/tc3d-571-shallow-fog
```
