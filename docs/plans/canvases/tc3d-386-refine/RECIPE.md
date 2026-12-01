# TC3D-386 second mock: the refined facade looks

The page beside this file shows the refined facade looks (part A, 3865d4a, with fix rounds 1 to 4 in the `tc3d-386r` tree) against today's (`feat/osm-facades` eb317e6) on the first mock's buildings and cameras (`../tc3d-386-facade-detail/RECIPE.md`), in two lanes per section: **Today** draws each building as tagged, **Refined** forces the shot's one building to the class its section names.

A close-up set shows the Marriott at 100 m (HOTEL and OFFICE) and LAFD Fire Station 114 at 60 m, day and night. A frame-time table reads `__tc3d.perf()` at the KSFO and KOAK tower views, at resolution scale 1 and 2.

## Media

The stills (JPEG, 1,200 px wide) total under 5 MB, so they sit beside `index.html` in this folder. The untracked source folder `X:\dev\towercab-3d\.tmp\mocks\tc3d-386-refine-src\` of the main checkout holds the stills, the shot lists, `refined.patch`, `perf.json`, the gate logs and the build scripts; the review copy `X:\dev\towercab-3d\.tmp\mocks\tc3d-386-refine-review\index.html` embeds every still.

Every script below is reproduced at the end of this file; save each under the name its heading gives, the drivers in `X:\dev\towercab-3d\.playwright-mcp\` (gitignored, with an `ftshots386r\` folder) and the Python and JSON files in the source folder.

## 1. Tree, patch and dev API

The tree is `X:\dev\towercab-3d.wt\tc3d-386r\towercab-3d` (branch `tc3d-386r`), whose working tree holds the refined state uncommitted on top of 3865d4a. Today is eb317e6's `src/`. From the tree:

```bash
T=X:/dev/towercab-3d.wt/tc3d-386r/towercab-3d
SRC=X:/dev/towercab-3d/.tmp/mocks/tc3d-386-refine-src
git -C $T diff eb317e6 -- src/ > $SRC/refined.patch      # the refined state against Today
git -C $T diff --stat > $SRC/stat-before.txt
pnpm --dir $T exec vite --mode headless --port 5174 --strictPort   # in the background; stop it when done
curl http://localhost:5174/api/dev-health                          # needs ionToken: true
```

Follow CLAUDE.md "E2E testing via Playwright MCP" for the transcript rules: never read the ion token, the Google key or `/api/global-settings`. The class force writes `255 - class` into the style colour's red channel only: since d0d7781 the hash lives in the building lookup, so no hash state can be forced, and the caravan is its own class, CARAVAN 14.

## 2. Shoot

Vite serves whatever `src/` holds, so no run is stopped mid-edit and the order matters:

1. **Refined**, with the tree as it is: every field with `shots-refined.json`, KOAK and KSFO with `perf-fade`.
2. `git -C $T apply -R $SRC/refined.patch`; `git -C $T diff eb317e6 --stat -- src/` prints nothing.
3. **Today**: every field with `shots-today.json`, KOAK and KSFO with `perf`.
4. `git -C $T apply $SRC/refined.patch`, and `git -C $T diff --stat` matches `stat-before.txt`.

To reshoot Refined alone (Today's stills kept), run only step 1, then measure Today's frame time from a detached worktree at eb317e6 instead of reverting the patch, so the refined tree is never touched:

```bash
TD=X:/dev/towercab-3d/.tmp/wt-386-today
git -C $T worktree add --detach $TD eb317e6
pwsh -NoProfile -File X:/dev/towercab-3d/tools/gate.ps1 run --cd $TD --log X:/dev/towercab-3d/.tmp/wt-386-today-install.log --timeout 900 --slot light -- pnpm install --frozen-lockfile --prefer-offline
pnpm --dir $TD exec vite --mode headless --port 5174 --strictPort   # after the refined server and its vite.js child are stopped
run today-perf $SRC/shots-none.json KOAK perf;  run today-perf $SRC/shots-none.json KSFO perf   # T=$TD for these two
```

`shots-none.json` is `{}`, so the driver takes no stills and runs only the frame-time script. The dev API reads the settings file from the user profile, not the tree, so the worktree's server has the same ion token.

```bash
P=X:/dev/towercab-3d/.playwright-mcp
PW=M:/caches/npm/_npx/13ab0715f9f30c2e/node_modules/playwright-core   # any playwright-core 1.64.1
run() {  # run <lane> <shots.json> <ICAO> [perf|perf-fade]
  pwsh -NoProfile -File X:/dev/towercab-3d/tools/gate.ps1 run --cd "$T" --log "$SRC/logs/$1-$3.log" --timeout 1800 --slot light -- \
    node $P/ft386r-run.cjs "$PW" "$2" "$3" $4
}
run refined $SRC/shots-refined.json KSMF;  run refined $SRC/shots-refined.json KOAK perf-fade
run refined $SRC/shots-refined.json KVNY;  run refined $SRC/shots-refined.json KSJC
run refined $SRC/shots-refined.json KSFO perf-fade
# step 2, then:
run today $SRC/shots-today.json KSMF;  run today $SRC/shots-today.json KOAK perf
run today $SRC/shots-today.json KVNY;  run today $SRC/shots-today.json KSJC;  run today $SRC/shots-today.json KSFO perf
```

Every shot reported its tiles settled; a gate run took 32 s to 229 s. One KVNY run passed its command but the gate marked it failed on the page's WebSocket error lines (the headless page shows the host disconnected); its stills were complete.

### Cameras and source buildings

The cameras are the first mock's: each camera sits `distM` from the building on the bearing from the building toward the tower eye (plus `turnDeg`), `heightM` above its ground, aimed at `aimM` above it. `shots-refined.json` and `shots-today.json` give every pose. The close-up `close-office-sfo` has no Today still of its own: its Today is `close-hotel-sfo`'s, the same camera.

| Shot | Field | OSM way | Refined class |
|---|---|---|---|
| stair-smf | KSMF | 759869617 | GARAGE 1 |
| canopy-oak | KOAK | 468786430 | CARPORT 13 |
| tank-oak | KOAK | 1029079160 | TANK 12 |
| school-oak | KOAK | 348819789 | GENERIC 0 |
| wh-vny1, wh-vny2 | KVNY | 312880006, 312880003 | WAREHOUSE 9 |
| school-vny | KVNY | 430735535 | GENERIC 0 |
| fire-vny | KVNY | 430735719 | FIRE_STATION 10 |
| caravan-vny | KVNY | 429852462 | CARAVAN 14 |
| retail-sjc, retail-sjc2 | KSJC | 225010616, 225010615 | RETAIL 8 |
| apt-sjc | KSJC | 1257695492 | GENERIC 0 |
| carport-sjc | KSJC | 697249583 | CARPORT 13 |
| canopy-sjc | KSJC | 225007882 | CANOPY 7 |
| hotel-sjc | KSJC | 360669524 | HOTEL 11 |
| tank-sjc | KSJC | 219121137 | TANK 12 |
| util-sfo, util-sfo2 | KSFO | 586738087, 1155684933 | PLAIN 6 |
| apt-sfo | KSFO | 1041758863 | GENERIC 0 |
| hotel-sfo | KSFO | 24334778 | HOTEL 11 |
| bridge-sfo, bridge-sfo2 | KSFO | 933656604, 933656603 | TERMINAL 5 |
| fire-sfo | KSFO | 25373259 | FIRE_STATION 10 |
| close-hotel-sfo, close-office-sfo | KSFO | 24334778 | HOTEL 11, OFFICE 4 |

## 3. Frame time

`ft386r-perf.js`, run at the end of the KSFO and KOAK runs with no building forced: for 12:00 and 22:00 it resets the camera to the field's default tower view, waits until the tileset and globe report loaded for six checks in a row, waits 330 Cesium frames on `scene.postRender` (headless `requestAnimationFrame` runs near 100 Hz, Cesium at 60), and reads `__tc3d.perf().window`.

The readings are the median and p95 over the last 300 frames of `gpuCesiumMs`, `cesiumDraw`, `totalFrame` and `frameInterval`. With `perf-fade` it repeats both hours with `tileset.customShader.setUniform('u_fade', 1)` and sets it back to 0.

The driver sets `window.__ftScales = [1, 2]`, so every reading is taken at resolution scale 1 and again at 2: the script sets `viewer.resolutionScale` live before the settle wait and puts it back to 1 after the reading. The app has no setting for the scale, so nothing overrides it.

Headless Edge, 1600x900, device pixel ratio 1; the GPU timer gave real readings. The dev mods folder was missing, so no tower cab model was drawn. `gen_page.py` builds the table from `perf.json`, the `perf` lines of the four gate logs (`refined-KSFO`, `refined-KOAK`, `today-perf-KSFO`, `today-perf-KOAK`), each row tagged with its lane and field; the table compares each Refined row with Today at the same field, hour and scale.

## 4. Stills, page and review copy

```bash
CAN=$T/docs/plans/canvases/tc3d-386-refine
uv run --no-project --with pillow python -I $SRC/build_media.py $SRC $P/ftshots386r
uv run --no-project python -I $SRC/gen_page.py $SRC $CAN/index.html
cp $SRC/*.jpg $CAN/
uv run --no-project python C:/Users/lefto/.claude/tools/mock-embed/embed_media.py $CAN/index.html X:/dev/towercab-3d/.tmp/mocks/tc3d-386-refine-review
pwsh -NoProfile -File X:/dev/towercab-3d/tools/gate.ps1 run --cd "$T" --log "$SRC/logs/review-shot.log" --timeout 600 --slot light -- \
  node $P/ft386r-review-shot.cjs "$PW" X:/dev/towercab-3d/.tmp/mocks/tc3d-386-refine-review/index.html $SRC/sheets
```

`build_media.py` crops each shot to x 80-1516, y 100-740 and scales it to 1,200 px wide, as the first mock did. `sheet.py` tiles stills two across into a contact sheet for review. `ft386r-review-shot.cjs` loads the review copy, counts images that failed to decode, and screenshots its top, close-ups and frame-time table.

## Scripts

### `ft386r-run.cjs`

```js
// TC3D-386 refine mock driver (a copy of ft386-run.cjs): launches headless Edge (1600x900,
// --disable-extensions), filters the per-frame GPU console line, opens the airport, then runs ft386r-init.js,
// ft-aim.js and ft386r-shoot.js with the shots in <shots.json> under the airport's key, and, when the fourth
// argument is `perf` (u_fade as shipped) or `perf-fade` (also u_fade = 1), ft386r-perf.js for the frame-time
// readings at the tower cab's default view.
// Usage: node ft386r-run.cjs <playwright-core dir> <shots.json> <ICAO> [perf|perf-fade]
const fs = require('node:fs');
const path = require('node:path');

async function main() {
  const [pwDir, shotsFile, icao, perf] = process.argv.slice(2);
  const { chromium } = require(pwDir);
  const here = __dirname;
  const load = (name) => eval(fs.readFileSync(path.join(here, name), 'utf8'));
  const shots = JSON.parse(fs.readFileSync(shotsFile, 'utf8'))[icao] ?? [];
  const doPerf = perf === 'perf' || perf === 'perf-fade';
  if (shots.length === 0 && !doPerf) throw new Error(`no shots for ${icao} in ${shotsFile}`);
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
      await bounded('goto', 120000, page.goto(`http://localhost:5174/?airport=${icao}`, { waitUntil: 'domcontentloaded' }));
      console.log('init', JSON.stringify(await bounded('init', 300000, load('ft386r-init.js')(page))));
      console.log('aim', JSON.stringify(await bounded('aim', 60000, load('ft-aim.js')(page))));
    } finally {
      clearInterval(beat);
    }
    await page.evaluate((s) => {
      window.__ftShots = s;
    }, shots);
    const out = shots.length > 0 ? await load('ft386r-shoot.js')(page) : [];
    for (const row of out) console.log('shot', JSON.stringify(row));
    if (doPerf) {
      await page.evaluate((fades) => {
        window.__ftFades = fades;
      }, perf === 'perf-fade' ? [0, 1] : [0]);
      await page.evaluate(() => {
        window.__ftScales = [1, 2];
      });
      for (const row of await load('ft386r-perf.js')(page)) console.log('perf', JSON.stringify(row));
    }
  } finally {
    await browser.close();
  }
}

main().then(
  () => {
    console.log('ft386r-run: done');
    // A leftover browser-connection handle kept node alive after close; exit explicitly.
    process.exit(0);
  },
  (e) => {
    console.log(`ft386r-run: FAILED ${e && e.stack ? e.stack.slice(0, 600) : e}`);
    process.exit(1);
  },
);
```

### `ft386r-init.js`

```js
async (page) => {
  // TC3D-386 refine mock (a copy of ft386-init.js, class only: the hash lives in the lookup since d0d7781): buildings on (quality high), fixed 12:00,
  // clouds off, the building style's colour wrapped so window.__ft.ids get the facade class in window.__ft.cls
  // (null = as tagged, a number = that class), the airport from the URL selected, then 12 s for the switch.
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
    // Live METAR weather froze the page at some fields and clouds drew across walls; all weather effects are off.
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
    window.__ft = { ids: new Set(), cls: null, findTileset };
    window.__ftWrap = () => {
      const tileset = findTileset();
      const col = tileset.style.color;
      if (!col.__ftWrapped) {
        const orig = col.evaluateColor.bind(col);
        col.evaluateColor = (f, result) => {
          const c = orig(f, result);
          const force = window.__ft;
          if (f !== undefined && force.cls !== null && force.ids.has(String(f.getProperty('elementId')))) {
            c.red = (255 - force.cls) / 255;
          }
          return c;
        };
        col.evaluate = col.evaluateColor;
        col.__ftWrapped = true;
      }
      return tileset;
    };
    window.__ftSet = async (cls, frames = 10) => {
      window.__ft.cls = cls;
      window.__ftWrap().makeStyleDirty();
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
  // A block, never `() => window.__ftWrap()`: returning the tileset froze the page (evaluate-returns-plain-values).
  await page.evaluate(() => {
    window.__ftWrap();
  });
  return out;
}
```

### `ft-aim.js`

```js
async (page) => {
  // Installs window.__ftAim(spec): moves the main camera (WASD offsets from the tower eye) to `distM`
  // from the building on the bearing from the building toward the tower (plus `turnDeg`), at `heightM`
  // above the building's ground, then aims it (lookAt for the heading) at `aimM` above that ground.
  return await page.evaluate(() => {
    const t = window.__tc3d;
    const R = 6371008.8;
    const rad = (d) => (d * Math.PI) / 180;
    const deg = (r) => (r * 180) / Math.PI;
    window.__ftAim = async ({ lat, lon, distM, heightM, turnDeg = 0, aimM = 4, fov }) => {
      const vs = t.stores.viewport.getState();
      vs.resetPosition();
      await new Promise((r) => setTimeout(r, 800));
      const eye = t.viewer.camera.positionCartographic;
      const eyeLat = deg(eye.latitude);
      const eyeLon = deg(eye.longitude);
      const y = Math.sin(rad(eyeLon - lon)) * Math.cos(rad(eyeLat));
      const x = Math.cos(rad(lat)) * Math.sin(rad(eyeLat)) - Math.sin(rad(lat)) * Math.cos(rad(eyeLat)) * Math.cos(rad(eyeLon - lon));
      const bearing = (deg(Math.atan2(y, x)) + 360 + turnDeg) % 360;
      const camLat = lat + deg((distM * Math.cos(rad(bearing))) / R);
      const camLon = lon + deg((distM * Math.sin(rad(bearing))) / (R * Math.cos(rad(lat))));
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
      return { bearing, ground, cam: { lat: deg(p.latitude), lon: deg(p.longitude), h: p.height }, ...t.camera.get() };
    };
    return { ok: true };
  });
}
```

### `ft386r-shoot.js`

```js
async (page) => {
  // TC3D-386 refine mock (a copy of ft386-shoot.js writing ftshots386r/).
  // Shoots each building of window.__ftShots = [{ name, id, lat, lon, distM, heightM, aimM, fov, turnDeg, hours,
  // lanes: [[lane, cls]] }] (cls null = today's class, a number forces the class) and
  // writes ftshots386r/{name}-{hour}-{lane}.png (1596x800 canvas clip). Only the shot's own element is forced.
  const dir = 'X:/dev/towercab-3d/.playwright-mcp/ftshots386r/';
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
    await page.evaluate((id) => {
      window.__ft.ids = new Set([id]);
    }, shot.id);
    for (const hour of shot.hours) {
      await page.evaluate((hour) => {
        window.__tc3d.stores.settings.getState().updateCesiumSettings({ fixedTimeHour: hour });
      }, hour);
      const pose = await page.evaluate((s) => window.__ftAim(s), shot);
      await page.waitForTimeout(2500);
      const settled = await settle();
      for (const [lane, cls] of shot.lanes) {
        await page.evaluate((cls) => window.__ftSet(cls, 10), cls);
        await page.waitForTimeout(1000);
        await page.screenshot({ path: `${dir}${shot.name}-${hour}-${lane}.png`, clip });
      }
      await page.evaluate(() => window.__ftSet(null, 10));
      out.push({ name: shot.name, hour, settled, heading: +pose.heading.toFixed(1), pitch: +pose.pitch.toFixed(1), fov: pose.fov });
    }
  }
  return out;
}
```

### `ft386r-perf.js`

```js
async (page) => {
  // TC3D-386 refine mock: frame-time readings at the tower cab's default view. For 12:00 and 22:00 and each
  // u_fade value in window.__ftFades (default [0]; 1 is set with tileset.customShader.setUniform) and each
  // resolution scale in window.__ftScales (default [1]; set on viewer.resolutionScale, put back to 1 after), resets the
  // camera, waits for the tiles to settle, then 330 Cesium frames (scene.postRender, since headless rAF runs
  // near 100 Hz), and returns the median and p95 of gpuCesiumMs, cesiumDraw, totalFrame and frameInterval from
  // __tc3d.perf().window. Plain numbers only.
  const out = [];
  const fades = await page.evaluate(() => window.__ftFades ?? [0]);
  const scales = await page.evaluate(() => window.__ftScales ?? [1]);
  for (const scale of scales) {
  for (const fade of fades) {
    for (const hour of [12, 22]) {
      const row = await page.evaluate(
        async ({ hour, fade, scale }) => {
          const t = window.__tc3d;
          t.viewer.resolutionScale = scale;
          window.__ft.cls = null;
          const ts = window.__ft.findTileset();
          ts.makeStyleDirty();
          if (fade !== 0) ts.customShader.setUniform('u_fade', fade);
          t.stores.settings.getState().updateCesiumSettings({ fixedTimeHour: hour });
          t.stores.viewport.getState().resetPosition();
          const scene = t.viewer.scene;
          const globe = scene.globe;
          let stable = 0;
          for (let i = 0; i < 180 && stable < 6; i++) {
            stable = ts.tilesLoaded && globe.tilesLoaded ? stable + 1 : 0;
            await new Promise((r) => setTimeout(r, 500));
          }
          await new Promise((resolve) => {
            let n = 0;
            const off = scene.postRender.addEventListener(() => {
              if (++n >= 330) {
                off();
                resolve(null);
              }
            });
          });
          const w = t.perf().window;
          const pick = (k) => (w && w[k] ? { median: +w[k].median.toFixed(2), p95: +w[k].p95.toFixed(2) } : null);
          const res = {
            hour,
            fade,
            settled: stable >= 6,
            resolutionScale: t.viewer.resolutionScale,
            dpr: window.devicePixelRatio,
            gpuCesiumMs: pick('gpuCesiumMs'),
            cesiumDraw: pick('cesiumDraw'),
            totalFrame: pick('totalFrame'),
            frameInterval: pick('frameInterval'),
          };
          if (fade !== 0) ts.customShader.setUniform('u_fade', 0);
          t.viewer.resolutionScale = 1;
          return res;
        },
        { hour, fade, scale },
      );
      out.push(row);
    }
  }
  }
  return out;
}
```

### `ft386r-review-shot.cjs`

```js
// TC3D-386 refine mock: screenshots the review copy in headless Edge (top of page, the first section and the perf table).
// Usage: node ft386r-review-shot.cjs <playwright-core dir> <review index.html> <out dir>
const path = require('node:path');
async function main() {
  const [pwDir, page_, outDir] = process.argv.slice(2);
  const { chromium } = require(pwDir);
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--disable-extensions'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
    await page.goto('file:///' + page_.replace(/\\/g, '/'), { waitUntil: 'load' });
    await page.evaluate(async () => {
      for (const img of document.images) img.loading = 'eager';
      await Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))));
    });
    const broken = await page.evaluate(() => [...document.images].filter((i) => i.naturalWidth === 0).length);
    const total = await page.evaluate(() => document.images.length);
    console.log('images', total, 'broken', broken);
    await page.screenshot({ path: path.join(outDir, 'review-top.png') });
    await page.locator('#close').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(outDir, 'review-close.png') });
    await page.locator('#perf').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(outDir, 'review-perf.png') });
  } finally {
    await browser.close();
  }
}
main().then(() => process.exit(0), (e) => { console.log('FAILED', e && e.stack); process.exit(1); });
```

### `shots-refined.json`

```json
{
 "KSMF": [
  {
   "name": "stair-smf",
   "id": "759869617",
   "lat": 38.69182,
   "lon": -121.58815,
   "distM": 35,
   "heightM": 12,
   "aimM": 1.5,
   "turnDeg": 180,
   "fov": 50,
   "hours": [
    12
   ],
   "lanes": [
    [
     "refined",
     1
    ]
   ]
  }
 ],
 "KOAK": [
  {
   "name": "canopy-oak",
   "id": "468786430",
   "lat": 37.71921,
   "lon": -122.22162,
   "distM": 50,
   "heightM": 12,
   "aimM": 1.5,
   "fov": 50,
   "turnDeg": 180,
   "hours": [
    12
   ],
   "lanes": [
    [
     "refined",
     13
    ]
   ]
  },
  {
   "name": "tank-oak",
   "id": "1029079160",
   "lat": 37.71368,
   "lon": -122.20316,
   "distM": 70,
   "heightM": 16,
   "aimM": 1.5,
   "fov": 40,
   "hours": [
    12
   ],
   "lanes": [
    [
     "refined",
     12
    ]
   ]
  },
  {
   "name": "school-oak",
   "id": "348819789",
   "lat": 37.72761,
   "lon": -122.23855,
   "distM": 55,
   "heightM": 12,
   "aimM": 3,
   "fov": 50,
   "hours": [
    12,
    22
   ],
   "lanes": [
    [
     "refined",
     0
    ]
   ]
  }
 ],
 "KVNY": [
  {
   "name": "wh-vny1",
   "id": "312880006",
   "lat": 34.20967,
   "lon": -118.49299,
   "distM": 110,
   "heightM": 18,
   "aimM": 3,
   "fov": 50,
   "hours": [
    12
   ],
   "lanes": [
    [
     "refined",
     9
    ]
   ]
  },
  {
   "name": "wh-vny2",
   "id": "312880003",
   "lat": 34.20931,
   "lon": -118.49465,
   "distM": 80,
   "heightM": 16,
   "aimM": 5,
   "fov": 50,
   "hours": [
    12
   ],
   "lanes": [
    [
     "refined",
     9
    ]
   ]
  },
  {
   "name": "school-vny",
   "id": "430735535",
   "lat": 34.20808,
   "lon": -118.49328,
   "distM": 50,
   "heightM": 12,
   "aimM": 4,
   "fov": 50,
   "hours": [
    12,
    22
   ],
   "lanes": [
    [
     "refined",
     0
    ]
   ]
  },
  {
   "name": "fire-vny",
   "id": "430735719",
   "lat": 34.2159,
   "lon": -118.49372,
   "distM": 60,
   "heightM": 12,
   "aimM": 4,
   "fov": 50,
   "turnDeg": 13,
   "hours": [
    12,
    22
   ],
   "lanes": [
    [
     "refined",
     10
    ]
   ]
  },
  {
   "name": "caravan-vny",
   "id": "429852462",
   "lat": 34.20942,
   "lon": -118.49815,
   "distM": 30,
   "heightM": 8,
   "aimM": 2,
   "fov": 45,
   "hours": [
    12,
    22
   ],
   "lanes": [
    [
     "refined",
     14
    ]
   ]
  }
 ],
 "KSJC": [
  {
   "name": "retail-sjc",
   "id": "225010616",
   "lat": 37.35974,
   "lon": -121.93539,
   "distM": 90,
   "heightM": 14,
   "aimM": 3,
   "fov": 50,
   "hours": [
    12,
    22
   ],
   "lanes": [
    [
     "refined",
     8
    ]
   ]
  },
  {
   "name": "apt-sjc",
   "id": "1257695492",
   "lat": 37.35614,
   "lon": -121.93412,
   "distM": 90,
   "heightM": 20,
   "aimM": 9,
   "fov": 50,
   "hours": [
    12,
    22
   ],
   "lanes": [
    [
     "refined",
     0
    ]
   ]
  },
  {
   "name": "carport-sjc",
   "id": "697249583",
   "lat": 37.36393,
   "lon": -121.91717,
   "distM": 45,
   "heightM": 10,
   "aimM": 1.5,
   "fov": 50,
   "hours": [
    12
   ],
   "lanes": [
    [
     "refined",
     13
    ]
   ]
  },
  {
   "name": "canopy-sjc",
   "id": "225007882",
   "lat": 37.35622,
   "lon": -121.93853,
   "distM": 55,
   "heightM": 12,
   "aimM": 1.5,
   "fov": 50,
   "hours": [
    12
   ],
   "lanes": [
    [
     "refined",
     7
    ]
   ]
  },
  {
   "name": "retail-sjc2",
   "id": "225010615",
   "lat": 37.35944,
   "lon": -121.93477,
   "distM": 60,
   "heightM": 12,
   "aimM": 2.5,
   "fov": 50,
   "hours": [
    12,
    22
   ],
   "lanes": [
    [
     "refined",
     8
    ]
   ]
  },
  {
   "name": "hotel-sjc",
   "id": "360669524",
   "lat": 37.36617,
   "lon": -121.91351,
   "distM": 150,
   "heightM": 30,
   "aimM": 10,
   "fov": 50,
   "hours": [
    12,
    22
   ],
   "lanes": [
    [
     "refined",
     11
    ]
   ]
  },
  {
   "name": "tank-sjc",
   "id": "219121137",
   "lat": 37.38207,
   "lon": -121.9366,
   "distM": 45,
   "heightM": 14,
   "aimM": 5,
   "fov": 45,
   "hours": [
    12
   ],
   "lanes": [
    [
     "refined",
     12
    ]
   ]
  }
 ],
 "KSFO": [
  {
   "name": "util-sfo",
   "id": "586738087",
   "lat": 37.62576,
   "lon": -122.37634,
   "distM": 45,
   "heightM": 10,
   "aimM": 1.5,
   "fov": 50,
   "hours": [
    12
   ],
   "lanes": [
    [
     "refined",
     6
    ]
   ]
  },
  {
   "name": "apt-sfo",
   "id": "1041758863",
   "lat": 37.60034,
   "lon": -122.38528,
   "distM": 110,
   "heightM": 25,
   "aimM": 10,
   "fov": 50,
   "hours": [
    12,
    22
   ],
   "lanes": [
    [
     "refined",
     0
    ]
   ]
  },
  {
   "name": "hotel-sfo",
   "id": "24334778",
   "lat": 37.60222,
   "lon": -122.37017,
   "distM": 220,
   "heightM": 40,
   "aimM": 25,
   "fov": 50,
   "hours": [
    12,
    22
   ],
   "lanes": [
    [
     "refined",
     11
    ]
   ]
  },
  {
   "name": "bridge-sfo",
   "id": "933656604",
   "lat": 37.61774,
   "lon": -122.38397,
   "distM": 50,
   "heightM": 15,
   "aimM": 2,
   "fov": 50,
   "hours": [
    12
   ],
   "lanes": [
    [
     "refined",
     5
    ]
   ]
  },
  {
   "name": "fire-sfo",
   "id": "25373259",
   "lat": 37.62406,
   "lon": -122.39312,
   "distM": 140,
   "heightM": 26,
   "aimM": 4,
   "fov": 35,
   "hours": [
    12,
    22
   ],
   "lanes": [
    [
     "refined",
     10
    ]
   ]
  },
  {
   "name": "util-sfo2",
   "id": "1155684933",
   "lat": 37.61013,
   "lon": -122.39694,
   "distM": 70,
   "heightM": 14,
   "aimM": 1.5,
   "fov": 50,
   "hours": [
    12
   ],
   "lanes": [
    [
     "refined",
     6
    ]
   ]
  },
  {
   "name": "bridge-sfo2",
   "id": "933656603",
   "lat": 37.61747,
   "lon": -122.38322,
   "distM": 35,
   "heightM": 12,
   "aimM": 2,
   "fov": 50,
   "hours": [
    12
   ],
   "lanes": [
    [
     "refined",
     5
    ]
   ]
  },
  {
   "name": "close-hotel-sfo",
   "id": "24334778",
   "lat": 37.60222,
   "lon": -122.37017,
   "distM": 100,
   "heightM": 30,
   "aimM": 18,
   "fov": 50,
   "hours": [
    12,
    22
   ],
   "lanes": [
    [
     "refined",
     11
    ]
   ]
  },
  {
   "name": "close-office-sfo",
   "id": "24334778",
   "lat": 37.60222,
   "lon": -122.37017,
   "distM": 100,
   "heightM": 30,
   "aimM": 18,
   "fov": 50,
   "hours": [
    12,
    22
   ],
   "lanes": [
    [
     "refined",
     4
    ]
   ]
  }
 ]
}
```

### `shots-today.json`

```json
{
 "KSMF": [
  {
   "name": "stair-smf",
   "id": "759869617",
   "lat": 38.69182,
   "lon": -121.58815,
   "distM": 35,
   "heightM": 12,
   "aimM": 1.5,
   "turnDeg": 180,
   "fov": 50,
   "hours": [
    12
   ],
   "lanes": [
    [
     "today",
     null
    ]
   ]
  }
 ],
 "KOAK": [
  {
   "name": "canopy-oak",
   "id": "468786430",
   "lat": 37.71921,
   "lon": -122.22162,
   "distM": 50,
   "heightM": 12,
   "aimM": 1.5,
   "fov": 50,
   "turnDeg": 180,
   "hours": [
    12
   ],
   "lanes": [
    [
     "today",
     null
    ]
   ]
  },
  {
   "name": "tank-oak",
   "id": "1029079160",
   "lat": 37.71368,
   "lon": -122.20316,
   "distM": 70,
   "heightM": 16,
   "aimM": 1.5,
   "fov": 40,
   "hours": [
    12
   ],
   "lanes": [
    [
     "today",
     null
    ]
   ]
  },
  {
   "name": "school-oak",
   "id": "348819789",
   "lat": 37.72761,
   "lon": -122.23855,
   "distM": 55,
   "heightM": 12,
   "aimM": 3,
   "fov": 50,
   "hours": [
    12,
    22
   ],
   "lanes": [
    [
     "today",
     null
    ]
   ]
  }
 ],
 "KVNY": [
  {
   "name": "wh-vny1",
   "id": "312880006",
   "lat": 34.20967,
   "lon": -118.49299,
   "distM": 110,
   "heightM": 18,
   "aimM": 3,
   "fov": 50,
   "hours": [
    12
   ],
   "lanes": [
    [
     "today",
     null
    ]
   ]
  },
  {
   "name": "wh-vny2",
   "id": "312880003",
   "lat": 34.20931,
   "lon": -118.49465,
   "distM": 80,
   "heightM": 16,
   "aimM": 5,
   "fov": 50,
   "hours": [
    12
   ],
   "lanes": [
    [
     "today",
     null
    ]
   ]
  },
  {
   "name": "school-vny",
   "id": "430735535",
   "lat": 34.20808,
   "lon": -118.49328,
   "distM": 50,
   "heightM": 12,
   "aimM": 4,
   "fov": 50,
   "hours": [
    12,
    22
   ],
   "lanes": [
    [
     "today",
     null
    ]
   ]
  },
  {
   "name": "fire-vny",
   "id": "430735719",
   "lat": 34.2159,
   "lon": -118.49372,
   "distM": 60,
   "heightM": 12,
   "aimM": 4,
   "fov": 50,
   "turnDeg": 13,
   "hours": [
    12,
    22
   ],
   "lanes": [
    [
     "today",
     null
    ]
   ]
  },
  {
   "name": "caravan-vny",
   "id": "429852462",
   "lat": 34.20942,
   "lon": -118.49815,
   "distM": 30,
   "heightM": 8,
   "aimM": 2,
   "fov": 45,
   "hours": [
    12,
    22
   ],
   "lanes": [
    [
     "today",
     null
    ]
   ]
  }
 ],
 "KSJC": [
  {
   "name": "retail-sjc",
   "id": "225010616",
   "lat": 37.35974,
   "lon": -121.93539,
   "distM": 90,
   "heightM": 14,
   "aimM": 3,
   "fov": 50,
   "hours": [
    12,
    22
   ],
   "lanes": [
    [
     "today",
     null
    ]
   ]
  },
  {
   "name": "apt-sjc",
   "id": "1257695492",
   "lat": 37.35614,
   "lon": -121.93412,
   "distM": 90,
   "heightM": 20,
   "aimM": 9,
   "fov": 50,
   "hours": [
    12,
    22
   ],
   "lanes": [
    [
     "today",
     null
    ]
   ]
  },
  {
   "name": "carport-sjc",
   "id": "697249583",
   "lat": 37.36393,
   "lon": -121.91717,
   "distM": 45,
   "heightM": 10,
   "aimM": 1.5,
   "fov": 50,
   "hours": [
    12
   ],
   "lanes": [
    [
     "today",
     null
    ]
   ]
  },
  {
   "name": "canopy-sjc",
   "id": "225007882",
   "lat": 37.35622,
   "lon": -121.93853,
   "distM": 55,
   "heightM": 12,
   "aimM": 1.5,
   "fov": 50,
   "hours": [
    12
   ],
   "lanes": [
    [
     "today",
     null
    ]
   ]
  },
  {
   "name": "retail-sjc2",
   "id": "225010615",
   "lat": 37.35944,
   "lon": -121.93477,
   "distM": 60,
   "heightM": 12,
   "aimM": 2.5,
   "fov": 50,
   "hours": [
    12,
    22
   ],
   "lanes": [
    [
     "today",
     null
    ]
   ]
  },
  {
   "name": "hotel-sjc",
   "id": "360669524",
   "lat": 37.36617,
   "lon": -121.91351,
   "distM": 150,
   "heightM": 30,
   "aimM": 10,
   "fov": 50,
   "hours": [
    12,
    22
   ],
   "lanes": [
    [
     "today",
     null
    ]
   ]
  },
  {
   "name": "tank-sjc",
   "id": "219121137",
   "lat": 37.38207,
   "lon": -121.9366,
   "distM": 45,
   "heightM": 14,
   "aimM": 5,
   "fov": 45,
   "hours": [
    12
   ],
   "lanes": [
    [
     "today",
     null
    ]
   ]
  }
 ],
 "KSFO": [
  {
   "name": "util-sfo",
   "id": "586738087",
   "lat": 37.62576,
   "lon": -122.37634,
   "distM": 45,
   "heightM": 10,
   "aimM": 1.5,
   "fov": 50,
   "hours": [
    12
   ],
   "lanes": [
    [
     "today",
     null
    ]
   ]
  },
  {
   "name": "apt-sfo",
   "id": "1041758863",
   "lat": 37.60034,
   "lon": -122.38528,
   "distM": 110,
   "heightM": 25,
   "aimM": 10,
   "fov": 50,
   "hours": [
    12,
    22
   ],
   "lanes": [
    [
     "today",
     null
    ]
   ]
  },
  {
   "name": "hotel-sfo",
   "id": "24334778",
   "lat": 37.60222,
   "lon": -122.37017,
   "distM": 220,
   "heightM": 40,
   "aimM": 25,
   "fov": 50,
   "hours": [
    12,
    22
   ],
   "lanes": [
    [
     "today",
     null
    ]
   ]
  },
  {
   "name": "bridge-sfo",
   "id": "933656604",
   "lat": 37.61774,
   "lon": -122.38397,
   "distM": 50,
   "heightM": 15,
   "aimM": 2,
   "fov": 50,
   "hours": [
    12
   ],
   "lanes": [
    [
     "today",
     null
    ]
   ]
  },
  {
   "name": "fire-sfo",
   "id": "25373259",
   "lat": 37.62406,
   "lon": -122.39312,
   "distM": 140,
   "heightM": 26,
   "aimM": 4,
   "fov": 35,
   "hours": [
    12,
    22
   ],
   "lanes": [
    [
     "today",
     null
    ]
   ]
  },
  {
   "name": "util-sfo2",
   "id": "1155684933",
   "lat": 37.61013,
   "lon": -122.39694,
   "distM": 70,
   "heightM": 14,
   "aimM": 1.5,
   "fov": 50,
   "hours": [
    12
   ],
   "lanes": [
    [
     "today",
     null
    ]
   ]
  },
  {
   "name": "bridge-sfo2",
   "id": "933656603",
   "lat": 37.61747,
   "lon": -122.38322,
   "distM": 35,
   "heightM": 12,
   "aimM": 2,
   "fov": 50,
   "hours": [
    12
   ],
   "lanes": [
    [
     "today",
     null
    ]
   ]
  },
  {
   "name": "close-hotel-sfo",
   "id": "24334778",
   "lat": 37.60222,
   "lon": -122.37017,
   "distM": 100,
   "heightM": 30,
   "aimM": 18,
   "fov": 50,
   "hours": [
    12,
    22
   ],
   "lanes": [
    [
     "today",
     null
    ]
   ]
  }
 ]
}
```

### `build_media.py`

```python
"""Builds the TC3D-386 refine mock's stills.

Usage: uv run --no-project --with pillow python -I build_media.py <src dir> <shots dir>

Crops every shot named in <src dir>/shots-today.json and shots-refined.json ({name}-{hour}-{lane}.png, a
1596x800 canvas clip from ft386r-shoot.js) to x 80-1516, y 100-740, scales it to 1,200 px wide and writes
{name}-{hour}-{lane}.jpg into <src dir>.
"""

import json
import sys
from pathlib import Path

from PIL import Image

CROP = (80, 100, 1516, 740)
WIDTH = 1200

def shots_in(path: Path) -> list[dict]:
    return [shot for field in json.loads(path.read_text(encoding="utf-8")).values() for shot in field]

def main() -> None:
    src, shots_dir = Path(sys.argv[1]), Path(sys.argv[2])
    count = total = 0
    for shot in shots_in(src / "shots-today.json") + shots_in(src / "shots-refined.json"):
        for hour in shot["hours"]:
            for lane, _cls in shot["lanes"]:
                stem = f"{shot['name']}-{hour}-{lane}"
                img = Image.open(shots_dir / f"{stem}.png").convert("RGB").crop(CROP)
                img = img.resize((WIDTH, round(img.height * WIDTH / img.width)), Image.LANCZOS)
                target = src / f"{stem}.jpg"
                img.save(target, quality=82, optimize=True, progressive=True)
                count += 1
                total += target.stat().st_size
    print(f"{count} stills, {total} bytes")

if __name__ == "__main__":
    main()
```

### `sheet.py`

```python
"""Review aid: tiles the given shots (PNG canvas clips or cropped JPEGs) two across, 600 px wide each, into one JPEG.

Usage: uv run --no-project --with pillow python -I sheet.py <out.jpg> <shot>...
"""

import sys
from pathlib import Path

from PIL import Image

CROP = (80, 100, 1516, 740)
TILE_W = 600

def main() -> None:
    out, shots = Path(sys.argv[1]), [Path(p) for p in sys.argv[2:]]
    tiles = []
    for shot in shots:
        img = Image.open(shot).convert("RGB")
        if shot.suffix == ".png":
            img = img.crop(CROP)
        tiles.append(img.resize((TILE_W, round(img.height * TILE_W / img.width)), Image.LANCZOS))
    cols = min(len(tiles), 2)
    rows = (len(tiles) + cols - 1) // cols
    th = tiles[0].height
    sheet = Image.new("RGB", (cols * TILE_W, rows * th), "black")
    for i, tile in enumerate(tiles):
        sheet.paste(tile, ((i % cols) * TILE_W, (i // cols) * th))
    sheet.save(out, quality=80)

if __name__ == "__main__":
    main()
```

### `gen_page.py`

```python
"""Writes the TC3D-386 refine mock page from shots-refined.json, perf.json and the text below.

Usage: uv run --no-project python -I gen_page.py <src dir> <out index.html>
"""

import html
import json
import sys
from pathlib import Path

# (section id, title, buildings, refined class, one line on the Refined lane)
SECTIONS = [
    ("canopy", "1. Canopy and carport", ["canopy-oak", "canopy-sjc"], "CARPORT 13 / CANOPY 7",
     "Fuel canopy: brand fascia on a dark drip line, light soffit, the far side seen through below, posts every 8 m. The KOAK solar roof takes the carport look: a thin steel edge over a PV underside and thin posts."),
    ("warehouse", "2. Warehouse / industrial", ["wh-vny1", "wh-vny2"], "WAREHOUSE 9",
     "Tilt-up panels with joints and reveals, or ribbed metal by hash; dock doors in black shelters with a lamp over each on walls of 6.1 m or more."),
    ("retail", "3. Retail", ["retail-sjc", "retail-sjc2"], "RETAIL 8",
     "Storefront on the ground row only: bulkhead, glass with mullions and a transom, tenant piers, one muted sign per tenant, blank wall above; at night most tenants lit warm at their own intensity."),
    ("utility", "4. Utility / service shed", ["util-sfo", "util-sfo2"], "PLAIN 6",
     "A small blank structure: wall, base band, coping and grime only, in the lightened tones."),
    ("apartments", "5. Apartments", ["apt-sjc", "apt-sfo"], "GENERIC 0",
     "The GENERIC grammar on the fitted rows, framed windows with sills, the lightened palette and the lightened brick wainscot."),
    ("hotel", "6. Hotel", ["hotel-sjc", "hotel-sfo"], "HOTEL 11",
     "One window per room, mirrored in pairs, brick on the lower rows, a tall ground row with lobby glass; at night lit in warm clusters, some curtained."),
    ("school", "7. School / civic", ["school-oak", "school-vny"], "GENERIC 0",
     "GENERIC on one- and two-storey walls: the base band and parapet shrink before a row is dropped, so a short wall keeps its rows (the NVOC school showed none in the first mock)."),
    ("skybridge", "8. Skybridge", ["bridge-sfo", "bridge-sfo2"], "TERMINAL 5",
     "A glass band between two white beams, mullions every 1.5 m, coated glass with a Fresnel reflection; a raised part draws no base band or grime."),
    ("fire", "9. Fire station / ARFF", ["fire-vny", "fire-sfo"], "FIRE_STATION 10",
     "Bay doors in a red surround between piers, from the wall's foot through the base band, a header band above."),
    ("tank", "10. Storage tank", ["tank-oak", "tank-sjc"], "TANK 12",
     "Shell-course lines, a wind girder under the top over a shadow line, a darker rim, faint grime streaks up close."),
    ("rules", "Small rule additions", ["caravan-vny", "carport-sjc", "stair-smf"], "CARAVAN 14, CARPORT 13, GARAGE 1",
     "The static caravan, now its own class (the hash lives in the lookup, so a house hash state can no longer be forced): white lap siding, a trim stripe and dark skirting at fractions of the fitted row; the carport look; GARAGE decks on the stair tower."),
]

LABELS = {
    "canopy-oak": "KOAK solar roof", "canopy-sjc": "Costco Gasoline, KSJC", "wh-vny1": "KVNY industrial block",
    "wh-vny2": "KVNY warehouse", "retail-sjc": "Lexus of Stevens Creek, KSJC", "retail-sjc2": "KSJC retail",
    "util-sfo": "KSFO service building", "util-sfo2": "KSFO service building 2", "apt-sjc": "Orlo Apartments, KSJC",
    "apt-sfo": "Station 16, KSFO", "hotel-sjc": "KSJC airport hotel", "hotel-sfo": "SFO Airport Marriott",
    "school-oak": "KOAK school", "school-vny": "NVOC school, KVNY", "bridge-sfo": "KSFO skybridge",
    "bridge-sfo2": "KSFO skybridge 2", "fire-vny": "LAFD Fire Station 114, KVNY", "fire-sfo": "SFO Fire Station 1",
    "tank-oak": "KOAK storage tank", "tank-sjc": "KSJC storage tank", "caravan-vny": "KVNY static caravans",
    "carport-sjc": "KSJC carport", "stair-smf": "KSMF stair tower",
}

# (title, Today still stem, Refined still stem, note)
CLOSEUPS = [
    ("Hotel: SFO Airport Marriott at 100 m", "close-hotel-sfo-{h}-today", "close-hotel-sfo-{h}-refined",
     "Today draws OFFICE ribbons on it; Refined forces HOTEL 11."),
    ("Office: the Marriott forced OFFICE at 100 m", "close-hotel-sfo-{h}-today", "close-office-sfo-{h}-refined",
     "Today is OFFICE (the Marriott's class today); Refined forces OFFICE 4 on the same camera."),
    ("Fire station: LAFD 114 at 60 m", "fire-vny-{h}-today", "fire-vny-{h}-refined",
     "Today draws GARAGE by shape; Refined forces FIRE_STATION 10."),
]

# (fault, where to look)
FAULTS = [
    ("Short walls keep a row",
     'School / civic: the NVOC school (KVNY), blank in the first mock, keeps two framed rows; also the KOAK school, the KSMF stair tower and the retail ground rows. <a href="#school">Section 7</a>.'),
    ("Lighter walls and brick",
     'Apartments (Station 16 goes from dark red brick to light grey render), the schools\' tan walls, the retail split-face, and the lighter brick on the hotels\' lower rows. <a href="#apartments">Sections 5</a>, <a href="#school">7</a>, <a href="#retail">3</a>, <a href="#hotel">6</a>.'),
    ("No corner slivers",
     'The ends of each wall: the retail piers at the KSJC corners, the NVOC school\'s wall ends and the Station 16 bays end on whole windows. Today (eb317e6) already fits whole windows to each wall, so both lanes should be clean. <a href="#retail">Sections 3</a>, <a href="#school">7</a>, <a href="#apartments">5</a>.'),
    ("The night look",
     'Every 22:00 still: Station 16 and the NVOC school (clustered rooms, warm with a few cool-white), the retail storefronts lit per tenant, the KOAK school. The hotels\' night windows now show too. <a href="#apartments">Sections 5</a>, <a href="#school">7</a>, <a href="#retail">3</a>.'),
]

SINCE = [
    "Tall walls keep their full window grid: the hotels, both Marriott close-ups and the taller block of Orlo Apartments now draw their windows (the wall-lean fix).",
    "Every wall's first window is lit at its class's share, like the others, and the picks of which windows are lit and which lit windows group together are made independently.",
    "House walls blank a different set of bays.",
    "Walls with no fitted window grid take their brick and caravan trim heights from their own row height.",
]

WRONG = [
    "<b>Lighter walls at 22:00.</b> Some walls read lighter at night than at noon. Cesium's sun lights walls from below the horizon; today's facades show the same, so it is not part of this change and is booked as its own fix (TC3D-423).",
    "<b>LAFD Fire Station 114 (<code>fire-vny</code>) shows its apparatus doors on the street wall</b>, the south wall facing the apron to Arminta Street, with a new camera on that wall at 60 m; Today is reshot on the same camera.",
    "<b>The static caravans get a day fill</b> of their siding's own colour, so they read white in shade; their sunlit and shaded sides still differ.",
    "<b>SFO Fire Station 1 (<code>fire-sfo</code>) also gets doors on its back wall</b>, the long wall facing the airfield.",
]


def fig(stem: str, caption: str) -> str:
    return (f'<figure><img src="{stem}.jpg" alt="{html.escape(caption)}" loading="lazy">'
            f"<figcaption>{html.escape(caption)}</figcaption></figure>")


def section(sec_id, title, names, cls, line, shots) -> str:
    rows = [f'<section id="{sec_id}">', f"<h2>{html.escape(title)}</h2>", f'<p class="cap"><b>Refined, {html.escape(cls)}:</b> {html.escape(line)}</p>']
    for n in names:
        for hour in shots[n]["hours"]:
            label = f"{LABELS[n]}, {hour}:00"
            rows.append(f'<p class="bld">{html.escape(label)}</p><div class="two">'
                        + fig(f"{n}-{hour}-today", f"Today: {label}") + fig(f"{n}-{hour}-refined", f"Refined: {label}") + "</div>")
    rows.append("</section>")
    return "\n".join(rows)


def closeups() -> str:
    rows = ['<section id="close">', "<h2>Close-ups at about 100 m</h2>",
            '<p class="cap">Today against Refined, day and night, so frames, sills, recesses and the night mix can be judged.</p>']
    for title, today, ref, note in CLOSEUPS:
        figs = [fig(today.format(h=h), f"Today, {h}:00") for h in (12, 22)] + [fig(ref.format(h=h), f"Refined, {h}:00") for h in (12, 22)]
        rows += [f"<h3>{html.escape(title)}</h3>", f'<p class="cap">{html.escape(note)}</p>', '<div class="four">' + "".join(figs) + "</div>"]
    rows.append("</section>")
    return "\n".join(rows)


def ms(v) -> str:
    return "n/a" if v is None else f"{v['median']:.2f} / {v['p95']:.2f}"


def perf_table(rows) -> str:
    today = {(r["icao"], r["hour"], r.get("resolutionScale", 1)): r for r in rows if r["lane"] == "today"}
    out = ["<table>", "<tr><th>Build</th><th>Field</th><th>Hour</th><th>Scale</th><th>gpuCesiumMs p50 / p95</th><th>p50 over Today</th><th>cesiumDraw p50 / p95</th></tr>"]
    for r in rows:
        build = "Today (eb317e6)" if r["lane"] == "today" else ("Refined, u_fade = 1" if r["fade"] == 1 else "Refined")
        scale = r.get("resolutionScale", 1)
        base_row = today.get((r["icao"], r["hour"], scale))
        delta = "" if r["lane"] == "today" or base_row is None else f"{r['gpuCesiumMs']['median'] - base_row['gpuCesiumMs']['median']:+.2f}"
        out.append(f"<tr><td>{build}</td><td>{r['icao']}</td><td>{r['hour']}:00</td><td>{scale:g}</td><td>{ms(r['gpuCesiumMs'])}</td><td>{delta}</td><td>{ms(r['cesiumDraw'])}</td></tr>")
    out.append("</table>")
    return "\n".join(out)


TEMPLATE = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>TC3D-386: the refined facade looks</title>
<style>
  :root { --bg: #f6f6f3; --panel: #ffffff; --text: #1d1f22; --muted: #5d636b; --rule: #d9dbdf; --accent: #0b6bcb; --note-bg: #fff6dc; --note-rule: #e8c766; --warn-bg: #fde8e6; --warn-rule: #d9534f; }
  @media (prefers-color-scheme: dark) {
    :root { --bg: #131518; --panel: #1b1e22; --text: #e7e9ec; --muted: #9aa1aa; --rule: #30353b; --accent: #6cb4ff; --note-bg: #2b2616; --note-rule: #7a6420; --warn-bg: #2e1a19; --warn-rule: #a8433f; }
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--text); font: 15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 1700px; margin: 0 auto; padding: 24px 16px 64px; }
  h1 { font-size: 1.6rem; margin: 0 0 4px; }
  h2 { font-size: 1.25rem; margin: 0 0 6px; }
  h3 { font-size: 1rem; margin: 18px 0 2px; }
  p, li { max-width: 1150px; }
  .sub { color: var(--muted); margin: 0 0 16px; }
  .note { background: var(--note-bg); border-left: 4px solid var(--note-rule); border-radius: 4px; padding: 10px 14px; margin: 0 0 16px; max-width: 1200px; }
  .warn { background: var(--warn-bg); border-left: 4px solid var(--warn-rule); border-radius: 4px; padding: 10px 14px; margin: 0 0 16px; max-width: 1200px; }
  a { color: var(--accent); }
  .toc { display: flex; flex-wrap: wrap; gap: 6px 16px; margin: 0 0 24px; padding: 0; list-style: none; }
  .toc a { text-decoration: none; }
  section { background: var(--panel); border: 1px solid var(--rule); border-radius: 8px; padding: 16px; margin: 0 0 22px; }
  .cap { color: var(--muted); margin: 0 0 8px; font-size: 0.92rem; }
  .bld { font-size: 0.92rem; font-weight: 600; margin: 14px 0 6px; }
  .two, .four { display: grid; gap: 12px; align-items: start; }
  .two { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .four { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  figure { margin: 0; }
  figure img { display: block; width: 100%; height: auto; border-radius: 4px; border: 1px solid var(--rule); background: #000; }
  figcaption { font-size: 0.88rem; margin: 6px 0 0; }
  table { border-collapse: collapse; font-size: 0.9rem; }
  td, th { border: 1px solid var(--rule); padding: 4px 10px; text-align: left; }
  code { font-family: ui-monospace, "Cascadia Code", Consolas, monospace; font-size: 0.9em; }
  @media (max-width: 1100px) { .four { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @media (max-width: 640px) { .two, .four { grid-template-columns: minmax(0, 1fr); } }
</style>
</head>
<body>
<main>
<h1>TC3D-386: the refined facade looks</h1>
<p class="sub">The second mock. OSM Buildings facades in headless Edge against the Vite dev server (<code>vite:headless</code>), 1596&times;800 canvas, building quality high, weather and clouds off; day at 12:00, night at 22:00 local. <b>Today</b> is <code>feat/osm-facades</code> eb317e6 with each building as tagged. <b>Refined</b> is branch <code>tc3d-386r</code> (the part A build 3865d4a with fix rounds 1 to 4), with the shot's one building forced to the class named in each section, as in the first mock (<code>../tc3d-386-facade-detail/</code>).</p>

<div class="note">
<p><b>The question.</b> Do the refinements fix the four faults from the first mock? Where to look for each:</p>
<ul>
{{FAULTS}}
</ul>
</div>

<div class="note">
<p><b>Since the last build.</b> Refined stills are reshot from the tree after fix rounds 3 and 4; Today's stills are unchanged but for LAFD Fire Station 114's, reshot on its new camera, and the caravans' new 22:00 still.</p>
<ul>
{{SINCE}}
</ul>
</div>

<div class="warn">
<p><b>Looks for the owner</b> (raised by the last mock):</p>
<ul>
{{WRONG}}
</ul>
</div>

<ul class="toc">
<li><a href="#close">Close-ups</a></li>
{{TOC}}
<li><a href="#perf">Frame time</a></li>
</ul>

{{SECTIONS}}

<section id="perf">
<h2>Frame time at the tower view</h2>
<p class="cap"><code>__tc3d.perf().window</code> medians and p95 over 300 frames, in ms, at each field's default tower view after the tiles settled, with no building forced, at 1600&times;900 (device pixel ratio 1), at resolution scale 1 and again at resolution scale 2 (set live on <code>viewer.resolutionScale</code>, so scale 2 draws four times the pixels). <code>gpuCesiumMs</code> is the GPU timer's Cesium pass; <code>cesiumDraw</code> is the CPU side. One reading each, so a difference of a few tenths is noise. The bar is +1.5 ms p50 over Today. No tower mod was loaded (the dev mods folder was missing), so the cab model is absent from every row. <code>u_fade = 1</code> is set live with <code>tileset.customShader.setUniform</code>. Today's rows run from a detached worktree at eb317e6 against the same dev settings. Each Refined row's "p50 over Today" compares with Today at the same field, hour and scale.</p>
{{PERF}}
</section>

<p class="sub">Rebuild: <code>RECIPE.md</code> beside this page.</p>
</main>
</body>
</html>
"""


def main() -> None:
    src, out = Path(sys.argv[1]), Path(sys.argv[2])
    shots = {s["name"]: s for field in json.loads((src / "shots-refined.json").read_text(encoding="utf-8")).values() for s in field}
    perf = json.loads((src / "perf.json").read_text(encoding="utf-8"))
    toc = "\n".join(f'<li><a href="#{s[0]}">{html.escape(s[1])}</a></li>' for s in SECTIONS)
    body = closeups() + "\n\n" + "\n\n".join(section(*s, shots) for s in SECTIONS)
    faults = "\n".join(f"<li><b>{html.escape(f)}:</b> {where}</li>" for f, where in FAULTS)
    wrong = "\n".join(f"<li>{w}</li>" for w in WRONG)
    since = "\n".join(f"<li>{html.escape(s)}</li>" for s in SINCE)
    page = (TEMPLATE.replace("{{TOC}}", toc).replace("{{SECTIONS}}", body).replace("{{FAULTS}}", faults)
            .replace("{{WRONG}}", wrong).replace("{{SINCE}}", since).replace("{{PERF}}", perf_table(perf)))
    out.write_text(page, encoding="utf-8", newline="\n")
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
```
