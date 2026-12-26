# Rebuilding the rain and snow amounts mock

`index.html` compares three pairs of amounts for Medium and Low weather quality (TC3D-331, "Add a quality preset for rain and snow"). Its pictures and loops are over 1 MB, so they are not in git; this file rebuilds them under `.tmp/mocks/tc3d-331-rain-quality-src/`.

Option B, Medium 0.75 and Low 0.45, was chosen, and `precipitationShare` in `WEATHER_STAGE_PRESETS` holds those values.

## Set-up

1. In a tree that has `precipitationShare` in `WEATHER_STAGE_PRESETS` (`src/renderer/constants/weather.ts`), start `pnpm exec vite --mode headless --port 5192 --strictPort` and check that `/api/dev-health` answers `"ionToken":true`. Follow `docs/DRIVING_CONVENTIONS.md`.
2. Save the script below as `shoot.py` in a scratch folder `RAW`. It drives a headless Edge of its own. No source file is changed: the share is set on the running page.
3. `uv run --no-project --with playwright==1.64.1 python shoot.py RAW 1,0.75,0.6,0.5,0.45,0.3,0.2` writes the loop frames and `cost.json`; add `nocost` to leave the cost out.

## What is held still

- KSFO from the tower, heading 30, pitch -5, field of view 60, 1920 x 1080, fixed time 13:00, only the canvases shown.
- Overcast at 1524 m, visibility 10 miles, wind 280 at 8 kt without gusts, the weather quality on High. The script changes the share of the High preset itself, so clouds and fog never change.
- The page's clock (`performance.now`) is replaced and stepped by hand. A share gets 26 steps of 240 ms, which is longer than the drops take to build up or thin out; then the fall and drift are set to zero and 20 steps of 1/60 s follow. Every share of one weather therefore shows the same drops, only fewer.
- Take all loops in one run: the clouds and map detail differ slightly between runs.

## Stills

For light, moderate and heavy rain and heavy snow, and each share, call `__m.settle(type, intensity, share)`, wait three frames, read the count back with `__m.read()` and take a screenshot of the page as `<weather>-<share in percent, three digits>.png` (`heavy-030.png`, `snow-100.png`). The page's stills were taken this way in one session of the `playwright-headless` browser.

| Weather | Drops at share 1 |
| --- | --- |
| light rain | 16,808 |
| moderate rain | 63,343 |
| heavy rain | 150,000 |
| heavy snow | 200,000 |

## Media

`IMG` is `.tmp/mocks/tc3d-331-rain-quality-src/img`.

```bash
for f in light-*.png moderate-*.png heavy-*.png snow-*.png; do
  n=${f%.png}
  ffmpeg -y -i "$f" -c:v libwebp -quality 86 -compression_level 6 "$IMG/$n.webp"
  ffmpeg -y -i "$f" -vf crop=640:360:1000:300 -c:v libwebp -quality 92 -compression_level 6 "$IMG/$n-cut.webp"
done
for d in clip-*; do
  ffmpeg -y -framerate 60 -i "$d/%03d.png" -c:v libvpx-vp9 -crf 24 -b:v 0 -pix_fmt yuv420p -row-mt 1 "$IMG/moving-${d#clip-}.webm"
done
```

## Review copy

Copy `index.html` beside `img/` in the `-src` folder, then embed it and copy the one file out.

```bash
uv run --no-project python ~/.claude/tools/mock-embed/embed_media.py .tmp/mocks/tc3d-331-rain-quality-src/index.html .tmp/mocks/tc3d-331-rain-quality
cp .tmp/mocks/tc3d-331-rain-quality/index.html .tmp/mocks/tc3d-331-rain-quality.html
```

## Cost

The script reads `__tc3d.perf().current.gpuCesiumMs` after every frame for 12 s, 8 s after each change, in the order off, 1, 0.6, 0.3, off, three times over. For the median and for the 95th percentile, the table gives the middle of the three runs and their range.

## shoot.py

```python
"""Clips and cost of the rain shares, in a private headless Edge."""
import json, os, statistics, sys
from playwright.sync_api import sync_playwright

RAW = sys.argv[1]
SHARES = [float(s) for s in sys.argv[2].split(',')] if sys.argv[2] else []
CSS = """.viewport-content{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;z-index:99999!important;background:#000} .viewport-content > *:not(:has(canvas)):not(canvas){display:none!important} .cesium-viewer-bottom,.cesium-viewer-toolbar,.cesium-credit-lightbox-overlay{display:none!important}"""
LIB = r"""async () => {
  const real = performance.now.bind(performance), st = { clk: null }
  performance.now = () => st.clk ?? real()
  const M = await import('/constants/weather.ts'), scene = __tc3d.viewer.scene
  const prim = () => { for (let i = 0; i < scene.primitives.length; i++) { const p = scene.primitives.get(i); if (p?.rain?.ramp && p.snow) return p } return null }
  const frames = n => new Promise(r => { let k = 0; const off = scene.postRender.addEventListener(() => { if (++k >= n) { off(); r() } }) })
  const step = async ms => { st.clk += ms; await frames(2) }
  const weather = (type, intensity) => { const w = __tc3d.stores.weather; w.setState({ useInterpolation: false, interpolatedWeather: null, currentMetar: { ...w.getState().currentMetar, visib: 10, skyObscured: false },
      cloudLayers: [{ type: 'OVC', altitude: 1524, coverage: 1 }],
      wind: { speed: 8, direction: 280, gustSpeed: null, isVariable: false },
      precipitation: { active: !!type, types: type ? [{ type, intensity, code: 'X' }] : [], hasThunderstorm: false } }) }
  const zero = () => { const p = prim(); for (const f of p.fields) f.fallenM.fill(0); p.wind.offsetEastM = 0; p.wind.offsetNorthM = 0; p.timeS = 0 }
  const read = () => { const p = prim(); return { rain: p.rain.count, snow: p.snow.count, drawnRain: p.rain.command?.instanceCount ?? 0, tiles: scene.globe.tilesLoaded, failed: p.failed } }
  const settle = async (type, intensity, share) => { weather(type, intensity); M.WEATHER_STAGE_PRESETS.high.precipitationShare = share; for (let k = 0; k < 26; k++) await step(240); zero(); for (let k = 0; k < 20; k++) await step(1000 / 60) }
  const sample = async ms => { const out = [], t0 = real(); const off = scene.postRender.addEventListener(() => out.push(__tc3d.perf().current.gpuCesiumMs)); await new Promise(r => setTimeout(r, ms)); off(); return { ms: real() - t0, v: out.filter(x => x >= 0), win: __tc3d.perf().window } }
  window.__m = { st, real, M, prim, frames, step, weather, zero, read, settle, sample }
}"""
SETUP = r"""() => {
  const s = __tc3d.stores, w = s.weather
  s.settings.getState().updateWeatherSettings({ enableWeatherInterpolation: false, stageQuality: 'high', precipitationIntensity: 1, showPrecipitation: true, showWeatherEffects: true, fogIntensity: 1, visibilityScale: 1 })
  s.settings.getState().updateCesiumSettings({ timeMode: 'fixed', fixedTimeHour: 13 })
  w.getState().setDebugOverriding(true)
  __tc3d.camera.set({ heading: 30, pitch: -5, fov: 60 })
}"""

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='msedge', headless=True)
    page = browser.new_page(viewport={'width': 1920, 'height': 1080})
    page.goto('http://localhost:5192/?airport=KSFO', wait_until='domcontentloaded')
    page.wait_for_function('() => !!window.__tc3d', timeout=90000)
    page.wait_for_timeout(8000)
    page.add_style_tag(content=CSS)
    page.evaluate(SETUP)
    page.evaluate(LIB)
    page.evaluate("() => { __m.weather('rain', 'heavy') }")
    page.wait_for_timeout(8000)
    page.wait_for_function('() => __tc3d.viewer.scene.globe.tilesLoaded', timeout=60000)
    print('ready', flush=True)
    page.evaluate("async () => { __m.st.clk = __m.real(); __tc3d.lightning.setClock(1000000); await __m.settle('rain', 'heavy', 1); await __m.frames(3) }")
    page.screenshot(path=f'{RAW}/check-heavy-100.png')
    for share in SHARES:
        out = f'{RAW}/clip-{round(share * 100):03d}'
        os.makedirs(out, exist_ok=True)
        page.evaluate("async s => __m.settle('rain', 'moderate', s)", share)
        for f in range(180):
            page.evaluate('() => __m.step(1000 / 60)')
            page.screenshot(path=f'{out}/{f:03d}.png', clip={'x': 1000, 'y': 300, 'width': 640, 'height': 360})
            if f % 30 == 0:
                print('clip', share, f, flush=True)
        print('clip', share, json.dumps(page.evaluate('() => __m.read()')), flush=True)
    page.evaluate('() => { __m.st.clk = null; __tc3d.lightning.setClock(null) }')
    rows = []
    for rnd in range(0 if 'nocost' in sys.argv else 3):
        for label, share in (('off', 1), ('1', 1), ('0.6', 0.6), ('0.3', 0.3), ('off-end', 1)):
            on = not label.startswith('off')
            page.evaluate("([on, s]) => { __m.weather(on ? 'rain' : null, 'heavy'); __m.M.WEATHER_STAGE_PRESETS.high.precipitationShare = s }", [on, share])
            page.wait_for_timeout(8000)
            r = page.evaluate('() => __m.sample(12000)')
            v = sorted(r['v'])
            state = page.evaluate('() => __m.read()')
            row = {'round': rnd, 'rain': label, 'count': state['rain'], 'n': len(v), 'ms': round(r['ms']), 'median': round(statistics.median(v), 3), 'p95': round(v[int(len(v) * 0.95)], 3),
                   'winMedian': round(r['win']['gpuCesiumMs']['median'], 3), 'winP95': round(r['win']['gpuCesiumMs']['p95'], 3), 'frame': round(r['win']['frameInterval']['median'], 1)}
            rows.append(row)
            print(json.dumps(row), flush=True)
    if rows:
        json.dump(rows, open(f'{RAW}/cost.json', 'w'), indent=1)
    page.evaluate("() => { __m.M.WEATHER_STAGE_PRESETS.high.precipitationShare = 1 }")
    browser.close()
```
