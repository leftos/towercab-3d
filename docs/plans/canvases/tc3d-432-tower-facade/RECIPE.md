# TC3D-432 mock: a tower facade class for control towers

The mock page (`index.html`, which is not committed) shows the KSFO, KOAK and KSJC control towers, each from two poses (far and near) at 12:00 and 22:00. Every view has three lanes: Today (the class the tower's tags give now), Tower A and Tower B. That makes 3 fields x 2 poses x 2 hours x 3 lanes = 36 stills.

- **Prototype** (`prototype.patch`): adds class `TOWER: 15` and its shader branch `facadeTower`. A concrete shaft gets one narrow window strip centred on each run (four along a closed loop), and only when the feature is 12 m tall or more. Above the strip sits a 1 m dark catwalk band, then the cab: the top 4.5 m of the wall, glazed with dark mullions every 1.5 m under a 0.25 m dark fascia. The uniform `u_towerVariant` picks the look: 0 is A, with dark green-grey tinted glass that glows at night at a quarter of the HOTEL class's mean lit-window colour (`litMeanLinear(FACADE_LIGHTS[HOTEL])`). 1 is B, with blue-green glass whose Fresnel term is held at 0.45 or more so it reflects the sky, and no night glow. The patch adds no class rule, because the mock forces the class.
- **Forcing**: the driver wraps the tileset style's colour and writes class 15 into the red channel of the shot's elements only. It matches a feature on its own `part#elementId` when it has one, else on `elementId`, so forcing a part never repaints its parent.

| Field | Forced OSM ways | Tags | Notes |
|---|---|---|---|
| KSFO | 554547693 | building:part, aeroway=tower, man_made=tower, height 67.36, min_height 60, name "San Francisco International Airport Control Tower" | The cab on Terminal 2 (feature elementId 60500080). The shaft is part 462265110 (height 60, no name, no tower tag), so it is not forced. |
| KOAK | 614131973, 468786425 | 614131973: building:part, aeroway=tower, height 72; 468786425: building=yes, name "Oakland International Airport Control Tower" | Both drew; the part is matched on its part#elementId |
| KSJC | 614129592 | building=control_tower, aeroway=tower, man_made=tower, height 29.80 | |

## Media

The 36 stills (JPEG, 1,200 px wide) total 2.2 MB, so they are not committed, and neither is `index.html`; this recipe, `README.md` and `prototype.patch` are. The stills live in the untracked source folder `.tmp/mocks/tc3d-432-tower-facade-src/` of the `tc3d-432-mock` worktree, and in the review copy built from it. Every script the steps below run is reproduced at the end of this file; save each in the source folder under the name its heading gives.

## 1. Prototype and dev API

From the worktree root (`X:\dev\towercab-3d.wt\tc3d-432-mock\towercab-3d`, based on `feat/osm-facades` a7ae20c):

```powershell
pwsh -NoProfile -File X:/dev/towercab-3d/tools/gate.ps1 run --cd . --log .tmp/install.log --timeout 600 --slot light -- pnpm install --frozen-lockfile
git apply docs/plans/canvases/tc3d-432-tower-facade/prototype.patch
pwsh -NoProfile -File X:/dev/towercab-3d/tools/gate.ps1 run --cd . --log .tmp/tc.log --timeout 300 --slot heavy -- pnpm run typecheck
pnpm exec vite --mode headless --port 5175 --strictPort        # in the background; stop it when done
curl http://localhost:5175/api/dev-health                       # needs ionToken: true
```

Follow CLAUDE.md "E2E testing via Playwright MCP" for the transcript rules. When done: stop Vite, then `git apply -R docs/plans/canvases/tc3d-432-tower-facade/prototype.patch` and check that `git status --short -- src/` prints nothing.

## 2. Shoot

`ft-run.cjs` is a Node driver that stands in for the `playwright-headless` MCP server: it launches headless Edge with playwright-core 1.64.1. It takes the Vite port and the output folder as arguments, and writes `{name}-{hour}-{lane}.png` (a 1596×800 canvas clip). Run one field per gate run:

```bash
WT=X:/dev/towercab-3d.wt/tc3d-432-mock/towercab-3d
SRC=$WT/.tmp/mocks/tc3d-432-tower-facade-src
PW=M:/caches/npm/_npx/13ab0715f9f30c2e/node_modules/playwright-core   # any playwright-core 1.64.1
for icao in KSJC KOAK KSFO; do
  pwsh -NoProfile -File X:/dev/towercab-3d/tools/gate.ps1 run --cd "$WT" --log "$WT/.tmp/ft-$icao.log" --timeout 1500 --slot light -- \
    node "$SRC/ft-run.cjs" "$PW" "$SRC/shots.json" "$icao" 5175 "$SRC/shots"
done
```

Every run reported its tiles settled. Each `shot` line also lists the forced features hit per lane, as `ownId/elementId`.

### Poses

Each camera sits `distM` from the tower on the fixed `bearingDeg` (measured from the tower toward the airside), `heightM` above the tower's ground. It is aimed at `aimM` = the tower's height tag minus 2.25 m, the middle of the cab. Headings and pitches are the values the runs returned.

| Shot | bearingDeg | distM / heightM / aimM | FOV | Heading | Pitch |
|---|---:|---|---:|---:|---:|
| sfo-far | 270 | 400 / 20 / 65.11 | 50 | 90 | 6.4 |
| sfo-near | 270 | 100 / 30 / 65.11 | 45 | 90 | 19.3 |
| oak-far | 300 | 400 / 20 / 69.75 | 50 | 120 | 7.1 |
| oak-near | 300 | 100 / 30 / 69.75 | 45 | 120 | 21.7 |
| sjc-far | 120 | 400 / 20 / 27.55 | 50 | 300 | 1.1 |
| sjc-near | 120 | 100 / 30 / 27.55 | 45 | 300 | -1.4 |

## 3. Stills and review copy

```bash
cd $SRC && uv run --no-project --with pillow python -I build_media.py shots.json shots .
# index.html is not committed: write the page as $SRC/index.html before the next command
uv run --no-project python C:/Users/lefto/.claude/tools/mock-embed/embed_media.py $SRC/index.html $WT/.tmp/mocks/tc3d-432-tower-facade
npx playwright screenshot --full-page file:///$WT/.tmp/mocks/tc3d-432-tower-facade/index.html $WT/.tmp/mocks/review.png
```

`build_media.py` crops each shot to x 80-1516, y 100-740 and scales it to 1,200 px wide.

## Scripts

### `ft-run.cjs`

```js
// TC3D-432 tower-facade mock driver (after the TC3D-376 recipe's ft-run.cjs), standing in for the playwright-headless MCP
// server: launches headless Edge (1600x900, --disable-extensions), filters the per-frame GPU console line, opens the
// airport on the given Vite port, then runs ft-init.js, ft-aim.js and ft-shoot.js with the shots in <shots.json> under
// the airport's key, writing the PNGs to <out dir>.
// Usage: node ft-run.cjs <playwright-core dir> <shots.json> <ICAO> <port> <out dir>
const fs = require('node:fs');
const path = require('node:path');

async function main() {
  const [pwDir, shotsFile, icao, port, outDir] = process.argv.slice(2);
  if (!outDir) throw new Error('usage: node ft-run.cjs <playwright-core dir> <shots.json> <ICAO> <port> <out dir>');
  const { chromium } = require(pwDir);
  const here = __dirname;
  const load = (name) => eval(fs.readFileSync(path.join(here, name), 'utf8'));
  const shots = JSON.parse(fs.readFileSync(shotsFile, 'utf8'))[icao];
  if (!shots) throw new Error(`no shots for ${icao} in ${shotsFile}`);
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--disable-extensions'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    page.setDefaultTimeout(180000);
    await page.addInitScript(() => {
      const orig = console.log.bind(console);
      console.log = (...a) => {
        if (typeof a[0] === 'string' && a[0].startsWith('[GPU] Cesium renderer')) return;
        orig(...a);
      };
    });
    page.on('console', (m) => {
      // Query strings are cut, since a failed ion URL can carry a token.
      const text = m.text().replace(/\?\S*/g, '?…');
      if (text.startsWith('[ft]') || m.type() === 'error') console.log(`page ${m.type()}: ${text.slice(0, 200)}`);
    });
    page.on('pageerror', (e) => console.log(`pageerror: ${String(e.message).slice(0, 200)}`));
    let step = 'goto';
    const beat = setInterval(() => console.log(`still in ${step}`), 30000);
    const bounded = (name, ms, promise) => {
      step = name;
      console.log(`step ${name}`);
      return Promise.race([
        promise,
        new Promise((_, reject) => setTimeout(() => reject(new Error(`${name} hung past ${ms} ms`)), ms)),
      ]);
    };
    try {
      const url = `http://localhost:${port}/?airport=${icao}`;
      await bounded('goto', 120000, page.goto(url, { waitUntil: 'domcontentloaded' }));
      console.log('init', JSON.stringify(await bounded('init', 300000, load('ft-init.js')(page))));
      console.log('aim', JSON.stringify(await bounded('aim', 60000, load('ft-aim.js')(page))));
    } finally {
      clearInterval(beat);
    }
    await page.evaluate((s) => {
      window.__ftShots = s;
    }, shots);
    const out = await load('ft-shoot.js')(page, outDir);
    for (const row of out) console.log('shot', JSON.stringify(row));
  } finally {
    await browser.close();
  }
}

main().then(
  () => {
    console.log('ft-run: done');
    // A leftover browser-connection handle kept node alive after close; exit explicitly.
    process.exit(0);
  },
  (e) => {
    console.log(`ft-run: FAILED ${e && e.stack ? e.stack.slice(0, 600) : e}`);
    process.exit(1);
  },
);
```

### `ft-init.js`

```js
async (page) => {
  // TC3D-432 tower-facade mock: buildings on (quality high), fixed 12:00, clouds off, the building style's colour
  // wrapped so the features in window.__ft.ids get the facade class window.__ft.cls (null = as tagged). A feature is
  // matched by its own part#elementId when it has one, else by elementId, so forcing a part never repaints its parent.
  // window.__ftSet(cls, variant) also sets the shader's u_towerVariant. Then the airport from the URL is selected.
  console.log('[ft] bringToFront');
  await page.bringToFront();
  console.log('[ft] wait for __tc3d');
  await page.waitForFunction(() => window.__tc3d !== undefined, null, { timeout: 120000 });
  console.log('[ft] page ready');
  await page.addStyleTag({ content: 'body * { visibility: hidden !important; } canvas { visibility: visible !important; }' });
  const icao = await page.evaluate(() => new URL(location.href).searchParams.get('airport') || 'KSFO');
  const out = await page.evaluate(async (icao) => {
    const t = window.__tc3d;
    t.stores.settings.getState().updateCesiumSettings({
      show3DBuildings: true,
      buildingQuality: 'high',
      timeMode: 'fixed',
      fixedTimeHour: 12,
    });
    t.stores.settings.getState().updateWeatherSettings({ showClouds: false, showWeatherEffects: false, showPrecipitation: false });
    const findTileset = () => {
      const prims = t.viewer.scene.primitives;
      for (let i = 0; i < prims.length; i++) {
        const p = prims.get(i);
        if (p && typeof p.makeStyleDirty === 'function' && p.tileLoad) return p;
      }
      return undefined;
    };
    let ts;
    for (let i = 0; i < 120 && !(ts = findTileset()); i++) await new Promise((r) => setTimeout(r, 250));
    if (!ts) return { error: 'no tileset' };
    console.log('[ft] tileset found');
    window.__ft = { ids: new Set(), cls: null, hits: {}, findTileset };
    const ownId = (f) => {
      const part = f.getProperty('part#elementId');
      return String(part !== undefined && part !== null ? part : f.getProperty('elementId'));
    };
    window.__ftWrap = () => {
      const tileset = findTileset();
      const col = tileset.style.color;
      if (!col.__ftWrapped) {
        const orig = col.evaluateColor.bind(col);
        col.evaluateColor = (f, result) => {
          const c = orig(f, result);
          const force = window.__ft;
          if (f === undefined || force.cls === null) return c;
          const id = ownId(f);
          if (!force.ids.has(id)) return c;
          c.red = (255 - force.cls) / 255;
          const key = id + '/' + String(f.getProperty('elementId'));
          force.hits[key] = (force.hits[key] || 0) + 1;
          return c;
        };
        col.evaluate = col.evaluateColor;
        col.__ftWrapped = true;
      }
      return tileset;
    };
    window.__ftSet = async (cls, variant = 0, frames = 10) => {
      window.__ft.cls = cls;
      const tileset = window.__ftWrap();
      tileset.customShader.setUniform('u_towerVariant', variant);
      tileset.makeStyleDirty();
      for (let i = 0; i < frames; i++) await new Promise((r) => requestAnimationFrame(() => r(null)));
    };
    const { useAirportStore } = await import('/stores/airportStore.ts');
    for (let i = 0; i < 120 && useAirportStore.getState().airports.size === 0; i++) {
      await new Promise((r) => setTimeout(r, 500));
    }
    useAirportStore.getState().selectAirport(icao);
    return { ok: true, icao };
  }, icao);
  console.log('[ft] selected', JSON.stringify(out));
  await page.waitForTimeout(12000);
  await page.evaluate(() => {
    window.__ftWrap();
  });
  return out;
}
```

### `ft-aim.js`

```js
async (page) => {
  // Installs window.__ftAim(spec): moves the main camera (WASD offsets from the tower eye) to distM from the tower on
  // the explicit bearingDeg (from the tower), heightM above the tower's ground, then aims it (lookAt for the heading)
  // at aimM above that ground.
  return await page.evaluate(() => {
    const t = window.__tc3d;
    const R = 6371008.8;
    const rad = (d) => (d * Math.PI) / 180;
    const deg = (r) => (r * 180) / Math.PI;
    window.__ftAim = async ({ lat, lon, bearingDeg, distM, heightM, aimM, fov }) => {
      const vs = t.stores.viewport.getState();
      vs.resetPosition();
      await new Promise((r) => setTimeout(r, 800));
      const eye = t.viewer.camera.positionCartographic;
      const eyeLat = deg(eye.latitude);
      const eyeLon = deg(eye.longitude);
      const camLat = lat + deg((distM * Math.cos(rad(bearingDeg))) / R);
      const camLon = lon + deg((distM * Math.sin(rad(bearingDeg))) / (R * Math.cos(rad(lat))));
      const north = rad(camLat - eyeLat) * R;
      const east = rad(camLon - eyeLon) * R * Math.cos(rad(eyeLat));
      const probe = eye.clone();
      probe.latitude = rad(lat);
      probe.longitude = rad(lon);
      probe.height = 0;
      const ground = t.viewer.scene.globe.getHeight(probe) ?? 0;
      vs.setPositionOffsetX(east);
      vs.setPositionOffsetY(north);
      vs.setPositionOffsetZ(ground + heightM - eye.height);
      await new Promise((r) => setTimeout(r, 800));
      t.lookAt(lat, lon, 0);
      await new Promise((r) => setTimeout(r, 2500));
      const cam = t.viewer.camera.positionCartographic;
      const pitch = deg(Math.atan2(ground + aimM - cam.height, distM));
      const c = t.camera.get();
      t.camera.set({ heading: c.heading, pitch, fov });
      await new Promise((r) => setTimeout(r, 1500));
      const p = t.viewer.camera.positionCartographic;
      const dN = rad(deg(p.latitude) - lat) * R;
      const dE = rad(deg(p.longitude) - lon) * R * Math.cos(rad(lat));
      return { ground, distM: Math.hypot(dN, dE), camH: p.height, ...t.camera.get() };
    };
    return { ok: true };
  });
}
```

### `ft-shoot.js`

```js
async (page, dir) => {
  // Shoots each shot of window.__ftShots = [{ name, ids, lat, lon, bearingDeg, distM, heightM, aimM, fov, hours,
  // lanes: [[lane, cls, variant]] }] (cls null = today's class) and writes {dir}/{name}-{hour}-{lane}.png
  // (1596x800 canvas clip). Only the shot's own elements are forced; each row reports the forced features hit.
  const clip = { x: 2, y: 50, width: 1596, height: 800 };
  const settle = () =>
    page.evaluate(async () => {
      const ts = window.__ft.findTileset();
      const globe = window.__tc3d.viewer.scene.globe;
      let stable = 0;
      for (let i = 0; i < 180 && stable < 6; i++) {
        stable = ts.tilesLoaded && globe.tilesLoaded ? stable + 1 : 0;
        await new Promise((r) => setTimeout(r, 500));
      }
      return stable >= 6;
    });
  const shots = await page.evaluate(() => window.__ftShots);
  const out = [];
  for (const shot of shots) {
    await page.evaluate((ids) => {
      window.__ft.ids = new Set(ids);
    }, shot.ids);
    for (const hour of shot.hours) {
      await page.evaluate((hour) => window.__tc3d.stores.settings.getState().updateCesiumSettings({ fixedTimeHour: hour }), hour);
      const pose = await page.evaluate((s) => window.__ftAim(s), shot);
      await page.waitForTimeout(2500);
      const settled = await settle();
      const hits = {};
      for (const [lane, cls, variant] of shot.lanes) {
        await page.evaluate(() => {
          window.__ft.hits = {};
        });
        await page.evaluate(([cls, variant]) => window.__ftSet(cls, variant, 10), [cls, variant]);
        await page.waitForTimeout(1000);
        await page.screenshot({ path: `${dir}/${shot.name}-${hour}-${lane}.png`, clip });
        hits[lane] = await page.evaluate(() => window.__ft.hits);
      }
      await page.evaluate(() => window.__ftSet(null, 0, 10));
      out.push({
        name: shot.name,
        hour,
        settled,
        distM: +pose.distM.toFixed(1),
        heading: +pose.heading.toFixed(1),
        pitch: +pose.pitch.toFixed(1),
        fov: pose.fov,
        hits,
      });
    }
  }
  return out;
}
```

### `shots.json`

```json
{
 "KSFO": [
  {"name":"sfo-far","ids":["554547693"],"lat":37.6159002,"lon":-122.3838058,"bearingDeg":270,"distM":400,"heightM":20,"aimM":65.11,"fov":50,"hours":[12,22],"lanes":[["today",null,0],["tower-a",15,0],["tower-b",15,1]]},
  {"name":"sfo-near","ids":["554547693"],"lat":37.6159002,"lon":-122.3838058,"bearingDeg":270,"distM":100,"heightM":30,"aimM":65.11,"fov":45,"hours":[12,22],"lanes":[["today",null,0],["tower-a",15,0],["tower-b",15,1]]}
 ],
 "KOAK": [
  {"name":"oak-far","ids":["614131973","468786425"],"lat":37.7194773,"lon":-122.2219121,"bearingDeg":300,"distM":400,"heightM":20,"aimM":69.75,"fov":50,"hours":[12,22],"lanes":[["today",null,0],["tower-a",15,0],["tower-b",15,1]]},
  {"name":"oak-near","ids":["614131973","468786425"],"lat":37.7194773,"lon":-122.2219121,"bearingDeg":300,"distM":100,"heightM":30,"aimM":69.75,"fov":45,"hours":[12,22],"lanes":[["today",null,0],["tower-a",15,0],["tower-b",15,1]]}
 ],
 "KSJC": [
  {"name":"sjc-far","ids":["614129592"],"lat":37.359673,"lon":-121.9316646,"bearingDeg":120,"distM":400,"heightM":20,"aimM":27.55,"fov":50,"hours":[12,22],"lanes":[["today",null,0],["tower-a",15,0],["tower-b",15,1]]},
  {"name":"sjc-near","ids":["614129592"],"lat":37.359673,"lon":-121.9316646,"bearingDeg":120,"distM":100,"heightM":30,"aimM":27.55,"fov":45,"hours":[12,22],"lanes":[["today",null,0],["tower-a",15,0],["tower-b",15,1]]}
 ]
}
```

### `build_media.py`

```python
"""Crops the TC3D-432 tower-facade shots into the page's stills.

Usage: uv run --no-project --with pillow python -I build_media.py <shots.json> <shots dir> <out dir>

For every shot, hour and lane in shots.json it reads {name}-{hour}-{lane}.png (a 1596x800 canvas clip from
ft-shoot.js), crops it to x 80-1516, y 100-740, scales it to 1,200 px wide and writes {name}-{hour}-{lane}.jpg.
"""

import json
import sys
from pathlib import Path

from PIL import Image

CROP = (80, 100, 1516, 740)
WIDTH = 1200


def main() -> None:
    shots_file, shots_dir, out_dir = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
    out_dir.mkdir(parents=True, exist_ok=True)
    count = total = 0
    for shots in json.loads(shots_file.read_text(encoding="utf-8")).values():
        for shot in shots:
            for hour in shot["hours"]:
                for lane, *_rest in shot["lanes"]:
                    stem = f"{shot['name']}-{hour}-{lane}"
                    img = Image.open(shots_dir / f"{stem}.png").convert("RGB").crop(CROP)
                    img = img.resize((WIDTH, round(img.height * WIDTH / img.width)), Image.LANCZOS)
                    target = out_dir / f"{stem}.jpg"
                    img.save(target, quality=82, optimize=True, progressive=True)
                    count += 1
                    total += target.stat().st_size
    print(f"{count} stills, {total} bytes")


if __name__ == "__main__":
    main()
```
