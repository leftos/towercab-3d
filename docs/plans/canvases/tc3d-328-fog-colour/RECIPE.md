# Rebuilding the fog colour stills

`index.html` compares three ways of colouring the weather fog. The stills in `img/` come from the headless dev page with `shader.patch` applied, a throwaway change that is not in the source.

## Set-up

1. In a tree at 086c64db, run `pnpm install --frozen-lockfile`, then `git apply --unidiff-zero docs/plans/canvases/tc3d-328-fog-colour/shader.patch`. Undo it afterwards with the same command and `-R`.
2. Start `pnpm exec vite --mode headless --port 5328 --strictPort` and check that `/api/dev-health` answers `"ionToken":true`.
3. Open the page in a tab of its own in headless Edge at 1600 x 900 (`docs/DRIVING_CONVENTIONS.md`), select KBOS through the airport store, and hide everything but the canvases.
4. Call `updateWeatherSettings({ fogIntensity: 1, visibilityScale: 1, enableWeatherInterpolation: false, stageQuality: 'high' })`. Night darkening stays off, its default.

## Lanes

The patch reads `window.__tc3dMock` every frame; an empty object draws today's fog.

| Field | Meaning | A | B | C |
| --- | --- | --- | --- | --- |
| `lane` | which formula | 0 | 1 | 2 |
| `tint` | day colour | unused | fog .62 .66 .70, mist .67 .70 .73, haze .70 .66 .58, smoke .50 .43 .36 | as B |
| `curve` | `smoothstep` edges on the sine of the sun's height, for fog and clouds | -0.1, 0.25 | -0.2, 0.1 | as B |
| `glowColor` | colour added toward a low sun | unused | 1.0 .72 .42 | as B |
| `glow` | its strength and the power of the cosine | unused | 0.15, 8; strength 0 under the overcast | as B |
| `skyShare` | share of the horizon sky | unused | unused | 0.5 |

The glow fades in between sines -0.12 and 0 and out between 0.06 and 0.35. A first look had it at strength 0.25 and power 6, also under the overcast; that turned smoke orange and lit the mist under a solid cloud.

Lane C computes the sky per pixel: `czm_computeScattering` 1.5 degrees above the horizon in the pixel's direction, with the sky atmosphere's own light intensity (50) and anisotropy (0.9), then Cesium's tonemapping, gamma and night alpha. The mix is scaled up where its luminance would fall below lane B's. The cloud's own colour takes the curve but no tint and no sky.

## Page helpers

```js
const app = __tc3d, C = __tc3dCesium, scene = app.viewer.scene, weather = app.stores.weather

function set({ heading, hour, visib, layers, mock }) {
  window.__tc3dMock = mock
  app.stores.settings.getState().updateCesiumSettings({ timeMode: 'fixed', fixedTimeHour: hour })
  app.weatherStage.set({ camera: null })
  app.lightning.setClock(performance.now())
  app.camera.set({ heading, pitch: -3, fov: 60 })
  const state = weather.getState()
  state.setDebugOverriding(true)
  weather.setState({
    useInterpolation: false,
    interpolatedWeather: null,
    currentMetar: { ...state.currentMetar, visib, skyObscured: false, precipitation: [], hasThunderstorm: false },
    precipitation: { ...state.precipitation, active: false, types: [], hasThunderstorm: false },
    cloudLayers: layers,
  })
}

async function park(type, lat, lon, height, heading) {
  const { aircraftModelHeading } = await import('/utils/modelOrientation.ts')
  const turn = new C.HeadingPitchRoll(aircraftModelHeading(heading, 0), 0, 0)
  const modelMatrix = C.Transforms.headingPitchRollToFixedFrame(C.Cartesian3.fromDegrees(lon, lat, height), turn)
  scene.primitives.add(await C.Model.fromGltfAsync({ url: './' + type + '.glb', modelMatrix }))
}
```

Parked models (type, latitude, longitude, height above the ellipsoid, heading):

```js
await park('b738', 42.36493, -71.01274, -23.9, 300)
await park('a320', 42.36357, -71.01162, -24.1, 118)
await park('e190', 42.36266, -71.01084, -24.1, 210)
await park('b773', 42.35983, -71.00722, -23.3, 250)
await park('b752', 42.3627, -71.00493, -23.6, 70)
await park('a320', 42.35899, -70.99984, -23.6, 330)
await park('b773', 42.37263, -71.02343, -23.5, 120)
await park('b738', 42.37371, -71.02627, -23.5, 200)
await park('a320', 42.37216, -71.02189, -23.4, 30)
await park('e190', 42.37244, -71.02078, -23.4, 330)
```

## Stills

| Name | Heading | Hour | Sun |
| --- | --- | --- | --- |
| noon | 120 | 12 | 24.3 degrees up |
| toward | 120 | 7.72 | 1.6 degrees up, bearing 124 |
| away | 325 | 7.72 | as toward |
| night | 120 | 22 | 58.7 degrees below |

The sun heights are those of 25 December: the app's fixed time is on today's date, so another day needs another hour for the low sun.

| Row | `visib` | `layers` |
| --- | --- | --- |
| fog | 1 | none |
| haze | 4 | none |
| smoke | 3 | none |
| ovc | 3, with the mist colour | `[{ type: 'OVC', altitude: 243.8, coverage: 1 }]` |

For each still call `set`, wait 6 s, wait for `scene.globe.tilesLoaded`, and read back the store's visibility and layer count and the stage's `u_mockLane` and `u_visibility`. Then screenshot the canvas area (2, 50, 1596 x 800) and save it at 1276 x 640 as JPEG at quality 84.

Brightness is 0.2126 R + 0.7152 G + 0.0722 B of the screen values, averaged over x 200 to 1400, y 270 to 310 of the canvas. The ground and sky figures come from the same views at 10 miles, where no fog is drawn, after 12 s of easing.

## Review copy

```bash
uv run --no-project python ~/.claude/tools/mock-embed/embed_media.py docs/plans/canvases/tc3d-328-fog-colour/index.html .tmp/mocks/tc3d-328-fog-colour
```
