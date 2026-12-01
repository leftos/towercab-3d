# TC3D-433 mock: on-screen map credits

The page beside this file shows the main view at KSFO (the default tower view, 12:00, weather effects off, 1,600 × 900) in three lanes: today (no credits), a (Cesium's credit display in the bottom-left corner, restyled with the app's tokens) and b (the same display as a compact strip in the bottom-right), and for a and b the "Data attribution" lightbox opened.

The two looks are classes on Cesium's credit container (`.cesium-viewer-bottom`), `credits-a` and `credits-b`, defined in `prototype.patch`; the patch also gives the main viewer Cesium's own credit container instead of a detached div (insets keep theirs hidden). The driver adds the class between shots; with no class the container stays hidden, which is today's look.

No Google lane: the headless dev settings held no Google Maps key, so switching `imagery.provider` to `google` logged "Google Maps selected but no API key provided" and stayed on Cesium ion. The driver shoots the Google set itself when Google loads.

## Media

The five stills (full-page PNG, 1,600 × 900) total 5.4 MB, so only `index.html`, this recipe and `prototype.patch` are committed. The stills live in the untracked source folder `.tmp/mocks/tc3d-433-credits-src/shots/` of the `tc3d-433-mock` worktree, and in the review copy built from it.

## 1. Prototype and dev API

From the worktree root (`X:\dev\towercab-3d.wt\tc3d-433-mock\towercab-3d`):

```bash
WT=X:/dev/towercab-3d.wt/tc3d-433-mock/towercab-3d
git -C $WT apply $WT/docs/plans/canvases/tc3d-433-credits/prototype.patch
pwsh -NoProfile -File X:/dev/towercab-3d/tools/gate.ps1 run --cd $WT --log $WT/.tmp/tc.log --timeout 300 --slot heavy -- pnpm run typecheck
pnpm exec vite --mode headless --port 5176 --strictPort    # from $WT, in the background; stop it when done
curl http://localhost:5176/api/dev-health                  # needs ionToken: true
```

Follow `docs/DRIVING_CONVENTIONS.md` for the transcript rules (never read the ion token, the Google key or `/api/global-settings`). When done: stop Vite, then `git -C $WT apply -R $WT/docs/plans/canvases/tc3d-433-credits/prototype.patch` and check that `git -C $WT status --short -- src/` prints nothing.

## 2. Shoot

`cr-run.cjs` is a Node driver that stands in for the `playwright-headless` MCP server: it launches headless Edge (playwright-core 1.66, `channel: 'msedge'`, 1,600 × 900, `--disable-extensions`), runs `cr-init.js`, waits for the globe's tiles to settle, then for each lane sets the class, screenshots the full page, clicks "Data attribution" for a and b and screenshots the lightbox. It prints the credits it reads from the DOM and from `creditDisplay._currentFrameCredits` as JSON, then switches `imagery.provider` to `google` and shoots the `google-*` set when the hook logs "Switched to Google Maps".

Save both scripts in the source folder:

```bash
SRC=$WT/.tmp/mocks/tc3d-433-credits-src
PW=<a playwright-core folder, e.g. from the npx cache of @playwright/mcp>
pwsh -NoProfile -File X:/dev/towercab-3d/tools/gate.ps1 run --cd $WT --log $WT/.tmp/cr-shoot.log --timeout 1500 --slot light -- \
  node $SRC/cr-run.cjs "$PW" $SRC/shots 5176
```

It writes `shots/bing-{today,a,a-lightbox,b,b-lightbox}.png` (and `google-*` when Google loads).

## 3. Review copy

```bash
cp $WT/docs/plans/canvases/tc3d-433-credits/index.html $SRC/
uv run --no-project python C:/Users/lefto/.claude/tools/mock-embed/embed_media.py $SRC/index.html $WT/.tmp/mocks/tc3d-433-credits
```

## Scripts

### `cr-run.cjs`

```js
// TC3D-433 credits mock driver, standing in for the playwright-headless MCP server: launches headless Edge
// (1600x900, --disable-extensions), filters the per-frame GPU console line, opens KSFO on the headless dev
// server, runs cr-init.js (fixed 12:00, weather effects off, airport selected, tiles settled), then shoots the
// full page for each lane by switching the look class on Cesium's credit container (.cesium-viewer-bottom),
// opens the "Data attribution" lightbox for lanes a and b, and repeats with imagery.provider = google when
// the Google provider loads. Credit text is read from the DOM and printed as JSON.
// Usage: node cr-run.cjs <playwright-core dir> <out dir> [port]
const fs = require('node:fs');
const path = require('node:path');

async function main() {
  const [pwDir, outDir, port = '5176'] = process.argv.slice(2);
  const { chromium } = require(pwDir);
  fs.mkdirSync(outDir, { recursive: true });
  const init = eval(fs.readFileSync(path.join(__dirname, 'cr-init.js'), 'utf8'));
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--disable-extensions'] });
  const imageryLog = [];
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
      // Query strings are cut, since a failed ion or Google URL can carry a token or key.
      const text = m.text().replace(/\?\S*/g, '?…');
      if (text.includes('[useImageryProvider]')) imageryLog.push(text.slice(0, 200));
      if (text.startsWith('[cr]') || text.includes('[useImageryProvider]') || m.type() === 'error') {
        console.log(`page ${m.type()}: ${text.slice(0, 200)}`);
      }
    });
    page.on('pageerror', (e) => console.log(`pageerror: ${String(e.message).slice(0, 200)}`));
    const bounded = (name, ms, promise) => {
      console.log(`step ${name}`);
      return Promise.race([
        promise,
        new Promise((_, reject) => setTimeout(() => reject(new Error(`${name} hung past ${ms} ms`)), ms)),
      ]);
    };
    await bounded('goto', 120000, page.goto(`http://localhost:${port}/?airport=KSFO`, { waitUntil: 'domcontentloaded' }));
    console.log('init', JSON.stringify(await bounded('init', 300000, init(page))));

    const settle = () =>
      page.evaluate(async () => {
        const globe = window.__tc3d.viewer.scene.globe;
        let stable = 0;
        for (let i = 0; i < 180 && stable < 6; i++) {
          stable = globe.tilesLoaded ? stable + 1 : 0;
          await new Promise((r) => setTimeout(r, 500));
        }
        return stable >= 6;
      });
    const setLane = (lane) =>
      page.evaluate((lane) => {
        const bottom = document.querySelector('.cesium-viewer-container .cesium-viewer-bottom');
        bottom.classList.remove('credits-a', 'credits-b');
        if (lane !== 'today') bottom.classList.add(`credits-${lane}`);
        const box = bottom.querySelector('.cesium-widget-credits').getBoundingClientRect();
        return { visible: getComputedStyle(bottom).display !== 'none', box: { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height) } };
      }, lane);
    const readCredits = () =>
      page.evaluate(() => {
        const cd = window.__tc3d.viewer.creditDisplay;
        const root = document.querySelector('.cesium-viewer-container .cesium-viewer-bottom');
        const logos = [...root.querySelectorAll('.cesium-credit-logoContainer img')].map((img) => ({
          alt: img.alt, title: img.title, src: img.src.startsWith('data:') ? img.src.slice(0, 30) + '…' : img.src.replace(/\?.*$/, ''),
          link: img.closest('a') ? img.closest('a').href : null, w: img.width, h: img.height,
        }));
        const screenText = root.querySelector('.cesium-credit-textContainer').innerText.trim();
        const lightbox = [...document.querySelectorAll('.cesium-credit-lightbox > ul > li')].map((li) => ({
          text: li.innerText.trim(), imgs: [...li.querySelectorAll('img')].map((i) => i.alt || i.src.replace(/\?.*$/, '').slice(-60)),
        }));
        const frame = cd._currentFrameCredits;
        const html = (list) => (list?.values ?? []).map((e) => e.credit.html);
        const layer = window.__tc3d.viewer.imageryLayers.get(0);
        return {
          screenText, logos, lightbox,
          frameScreenHtml: html(frame?.screenCredits), frameLightboxHtml: html(frame?.lightboxCredits),
          expandLinkShown: getComputedStyle(root.querySelector('.cesium-credit-expand-link')).display,
          baseLayer: layer ? { provider: layer.imageryProvider?.constructor?.name, ready: layer.ready ?? null } : null,
        };
      });
    const shoot = async (set) => {
      for (const lane of ['today', 'a', 'b']) {
        const st = await setLane(lane);
        await page.waitForTimeout(1500);
        await page.screenshot({ path: path.join(outDir, `${set}-${lane}.png`) });
        console.log('shot', JSON.stringify({ set, lane, ...st }));
        if (lane !== 'today') {
          await page.click('.cesium-viewer-container .cesium-credit-expand-link');
          await page.waitForTimeout(1500);
          await page.screenshot({ path: path.join(outDir, `${set}-${lane}-lightbox.png`) });
          console.log('shot', JSON.stringify({ set, lane: `${lane}-lightbox` }));
          await page.evaluate(() => window.__tc3d.viewer.creditDisplay.hideLightbox());
          await page.waitForTimeout(500);
        }
      }
      console.log('credits', set, JSON.stringify(await readCredits()));
    };

    console.log('settled', await settle());
    await shoot('bing');

    // Google: switch the provider; the hook logs whether Google loaded or fell back (the key is never read).
    imageryLog.length = 0;
    await page.evaluate(async () => {
      const { useGlobalSettingsStore } = await import('/stores/globalSettingsStore.ts');
      await useGlobalSettingsStore.getState().updateImagery({ provider: 'google' });
    });
    for (let i = 0; i < 40 && imageryLog.length === 0; i++) await page.waitForTimeout(500);
    const googleLoaded = imageryLog.some((l) => l.includes('Switched to Google'));
    const provider = await page.evaluate(() => window.__tc3d.viewer.imageryLayers.get(0)?.imageryProvider?.constructor?.name ?? null);
    console.log('google', JSON.stringify({ googleLoaded, provider, imageryLog }));
    if (googleLoaded) {
      await page.waitForTimeout(3000);
      console.log('settled', await settle());
      await shoot('google');
    }
  } finally {
    await browser.close();
  }
}

main().then(
  () => {
    console.log('cr-run: done');
    process.exit(0);
  },
  (e) => {
    console.log(`cr-run: FAILED ${e && e.stack ? e.stack.slice(0, 600) : e}`);
    process.exit(1);
  },
);
```

### `cr-init.js`

```js
async (page) => {
  // TC3D-433 credits mock: waits for the agent hook (reloading once if the first load hangs), fixes the time
  // at 12:00, turns weather effects off, selects the airport from the URL (KSFO) and gives the switch 12 s.
  const ready = () => page.waitForFunction(() => window.__tc3d !== undefined, null, { timeout: 90000 });
  try {
    await ready();
  } catch {
    console.log('[cr] reload: no __tc3d after 90 s');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await ready();
  }
  const icao = await page.evaluate(() => new URL(location.href).searchParams.get('airport') || 'KSFO');
  const out = await page.evaluate(async (icao) => {
    const t = window.__tc3d;
    t.stores.settings.getState().updateCesiumSettings({ timeMode: 'fixed', fixedTimeHour: 12 });
    t.stores.settings.getState().updateWeatherSettings({ showClouds: false, showWeatherEffects: false, showPrecipitation: false });
    const { useAirportStore } = await import('/stores/airportStore.ts');
    for (let i = 0; i < 120 && useAirportStore.getState().airports.size === 0; i++) {
      await new Promise((r) => setTimeout(r, 500));
    }
    useAirportStore.getState().selectAirport(icao);
    return { ok: true, icao };
  }, icao);
  await page.waitForTimeout(12000);
  return out;
}
```
