// Headless Edge driver for the TC3D-501 Ultra comparison. Run from the worktree root; RECIPE.md has the commands.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'

const { chromium } = createRequire(path.resolve('.tmp/driver/package.json'))('playwright-core')

export const BASE = process.env.TC3D_BASE ?? 'http://localhost:5176/'
/** KSFO's tower eye above the ellipsoid, as the app places it. */
const TOWER_EYE_M = 46.36
export const FIXTURE = JSON.parse(fs.readFileSync(new URL('./aircraft.json', import.meta.url), 'utf8'))

const HIGH = {
  graphics: {
    msaaSamples: 4, enableFxaa: true, enableHdr: false, enableAmbientOcclusion: false, enableAircraftSilhouettes: false,
    enableShadows: true, shadowMapSize: 2048, shadowMaxDistance: 10000, shadowSoftness: true, aircraftShadowsOnly: true,
  },
  inset: { msaa: 'low', terrain: 'low', cache: 'minimal', preloadTiles: false, shadows: false, silhouettes: false },
  cesium: { show3DBuildings: true, terrainQuality: 3, buildingQuality: 'low', buildingEffects: 'full' },
  weather: { stageQuality: 'high' },
  memory: { inMemoryTileCacheSize: 2000 },
}
const over = (base, o) => Object.fromEntries(Object.entries(base).map(([k, v]) => [k, { ...v, ...o[k] }]))
const LEAN = over(HIGH, { graphics: { msaaSamples: 8, shadowMapSize: 4096 } })
const TABLE = over(LEAN, {
  inset: { msaa: 'medium', terrain: 'medium', cache: 'standard', preloadTiles: true, shadows: true },
  cesium: { terrainQuality: 4, buildingQuality: 'high' },
  memory: { inMemoryTileCacheSize: 4000 },
})
const MAX = over(TABLE, { graphics: { aircraftShadowsOnly: false }, cesium: { terrainQuality: 5 } })
export const LANES = { high: HIGH, lean: LEAN, table: TABLE, max: MAX }

export async function launch(width, height, extraArgs = []) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'tc3d501-'))
  const ctx = await chromium.launchPersistentContext(profile, {
    channel: 'msedge',
    headless: true,
    viewport: { width, height },
    args: ['--disable-extensions', '--enable-gpu', '--ignore-gpu-blocklist', ...extraArgs],
  })
  // Parked test aircraft in place of live traffic, so every lane draws the same ramp.
  await ctx.route('https://data.vatsim.net/**', (route) => {
    const stamp = new Date(Math.floor(Date.now() / 15000) * 15000).toISOString()
    return route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
      body: JSON.stringify(vatsimData(stamp)),
    })
  })
  const page = ctx.pages()[0] ?? (await ctx.newPage())
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 200)))
  return { ctx, page, profile }
}

export async function close({ ctx, profile }) {
  await ctx.close()
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}

function vatsimData(stamp) {
  const pilots = FIXTURE.map((a, i) => ({
    cid: 900000 + i, name: 'Test', callsign: a.callsign, server: 'TEST', pilot_rating: 0,
    latitude: a.lat, longitude: a.lon, altitude: 13, groundspeed: 0, transponder: '2000', heading: a.heading,
    qnh_i_hg: 29.92, qnh_mb: 1013, logon_time: stamp, last_updated: stamp,
    flight_plan: { flight_rules: 'I', aircraft: a.type, aircraft_faa: a.type, aircraft_short: a.type, departure: 'KSFO', arrival: 'KLAX' },
  }))
  return {
    general: { version: 3, reload: 1, update: stamp, update_timestamp: stamp, connected_clients: pilots.length, unique_users: pilots.length },
    pilots, controllers: [], atis: [], servers: [], prefiles: [], facilities: [], ratings: [], pilot_ratings: [],
  }
}

async function ready(page) {
  for (let attempt = 0; ; attempt++) {
    await page.goto(BASE)
    await page.bringToFront()
    try {
      await page.waitForFunction(() => window.__tc3d !== undefined, null, { timeout: 60000 })
      return
    } catch (e) {
      // The first load after Vite sat idle can hang (docs/DRIVING_CONVENTIONS.md): reload once.
      if (attempt >= 1) throw e
    }
  }
}

/** Stores the lane's settings, reloads so the viewer is created with them, then selects KSFO and parks the aircraft. */
export async function openLane(page, lane, { hour, uncapped = false }) {
  await ready(page)
  await page.evaluate(
    ({ lane, hour, uncapped }) => {
      const s = window.__tc3d.stores.settings.getState()
      s.updateGraphicsSettings({
        ...lane.graphics,
        maxFramerate: uncapped ? 0 : 60,
        insetGraphics: { ...s.graphics.insetGraphics, ...lane.inset },
      })
      s.updateCesiumSettings({ ...lane.cesium, timeMode: 'fixed', fixedTimeHour: hour })
      s.updateWeatherSettings({ ...lane.weather, showWeatherEffects: false })
      s.updateMemorySettings(lane.memory)
      s.updateAircraftSettings({ datablockMode: 'none' })
      s.updateUISettings({ deviceOptimizationPromptDismissed: true, keyboardCheatsheetDismissed: true, touchOnboardingCompleted: true, showAircraftPanel: false })
    },
    { lane, hour, uncapped },
  )
  await ready(page)
  await page.addStyleTag({ content: HIDE })
  await page.evaluate(async () => {
    const { useAirportStore } = await import('/stores/airportStore.ts')
    const { useVatsimStore } = await import('/stores/vatsimStore.ts')
    const deadline = Date.now() + 60000
    while (useAirportStore.getState().airports.size === 0) {
      if (Date.now() > deadline) throw new Error('airports did not load')
      await new Promise((r) => setTimeout(r, 200))
    }
    await useAirportStore.getState().selectAirport('KSFO')
    useVatsimStore.getState().startPolling()
  })
}

const HIDE = process.env.TC3D_SHOW_UI
  ? ''
  : '.datablock-canvas,.command-idle-hint,.magnification-indicator,.vnas-panel-toggle,.weather-debug-toggle,.active-indicator{display:none !important}'

/** pose: { heading, pitch, fov } from the tower, plus { lat, lon, heightM } to place the camera elsewhere. */
export async function pose(page, p) {
  await page.evaluate((p) => {
    const t = window.__tc3d
    t.camera.set({ heading: p.heading, pitch: p.pitch, fov: p.fov })
    t.weatherStage.set({ camera: p.lat === undefined ? null : { lat: p.lat, lon: p.lon, heightM: p.heightM, heading: p.heading, pitch: p.pitch } })
  }, p)
}

/** The 3D view's area of the page: without the app's top and bottom bars (a running clock is in the top one). */
export function viewRect(page) {
  const { width, height } = page.viewportSize()
  return { x: 4, y: 52, width: width - 8, height: height - 104 }
}

/** Waits until terrain and building tiles report loaded and successive screenshots are the same picture. Throws when it never settles. */
export async function settle(page, timeoutMs = 240000) {
  const t0 = Date.now()
  let last = ''
  let same = 0
  while (Date.now() - t0 < timeoutMs) {
    const loaded = await page.evaluate(async () => {
      const t = window.__tc3d
      const frames = (n) => new Promise((r) => { let c = 0; const off = t.viewer.scene.postRender.addEventListener(() => { if (++c >= n) { off(); r() } }) })
      await frames(20)
      const b = tilesets(t.viewer)
      return t.viewer.scene.globe.tilesLoaded && b.length > 0 && b.every((x) => x.tilesLoaded)
      function tilesets(v) {
        const out = []
        for (let i = 0; i < v.scene.primitives.length; i++) { const p = v.scene.primitives.get(i); if (p?.root && 'maximumScreenSpaceError' in p) out.push(p) }
        return out
      }
    })
    const shot = createHash('sha1').update(await page.screenshot({ type: 'png', clip: viewRect(page) })).digest('hex')
    same = loaded && shot === last ? same + 1 : 0
    last = shot
    if (same >= 3) return Date.now() - t0
  }
  throw new Error('did not settle in ' + timeoutMs + ' ms; ' + JSON.stringify(await queues(page)))
}

async function queues(page) {
  return page.evaluate(() => {
    const s = window.__tc3d.viewer.scene.globe._surface
    return { high: s._tileLoadQueueHigh.length, medium: s._tileLoadQueueMedium.length, low: s._tileLoadQueueLow.length, held: s._tileReplacementQueue.count, drawn: s._tilesToRender.length }
  })
}

/** Changes the fixed time of day live; the clock effect follows it. */
export async function setHour(page, hour) {
  await page.evaluate((h) => window.__tc3d.stores.settings.getState().updateCesiumSettings({ timeMode: 'fixed', fixedTimeHour: h }), hour)
}

/** Camera latitude, longitude (degrees) and height above the ellipsoid (m), from a page or an inset's frame. */
export async function cameraAt(target) {
  return target.evaluate(() => {
    const c = window.__tc3d.viewer.camera.positionCartographic
    return [(c.latitude * 180) / Math.PI, (c.longitude * 180) / Math.PI, c.height].map((v) => +v.toFixed(6))
  })
}

/**
 * Settles at a pose with the camera where it belongs. While terrain loads the app can lift the camera some 290 m and
 * leave it there until the pose changes, so the pose is changed and set back once tiles are in. Returns the first settle time.
 */
export async function settleAt(page, p, timeoutMs) {
  await pose(page, p)
  const ms = await settle(page, timeoutMs)
  await pose(page, { ...p, heading: p.heading + 0.5 })
  await page.evaluate(() => new Promise((r) => { let c = 0; const off = window.__tc3d.viewer.scene.postRender.addEventListener(() => { if (++c >= 5) { off(); r() } }) }))
  await pose(page, p)
  await settle(page, timeoutMs)
  const height = (await cameraAt(page))[2]
  const expected = p.heightM ?? TOWER_EYE_M
  if (Math.abs(height - expected) > 1) throw new Error('camera is at ' + height + ' m, not ' + expected)
  return ms
}

/** What the scene really uses, read from Cesium and the settings store. */
export async function readback(page) {
  return page.evaluate(() => {
    const t = window.__tc3d
    const sc = t.viewer.scene
    const g = t.stores.settings.getState().graphics
    const mem = t.stores.settings.getState().memory
    const gl = sc.context._gl
    const dbg = gl.getExtension('WEBGL_debug_renderer_info')
    let b = null
    for (let i = 0; i < sc.primitives.length; i++) { const p = sc.primitives.get(i); if (p?.root && 'maximumScreenSpaceError' in p) b = p }
    const fb = sc._view?.sceneFramebuffer?._colorFramebuffer
    return {
      canvas: [sc.canvas.width, sc.canvas.height],
      gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null,
      maxSamples: gl.getParameter(gl.MAX_SAMPLES),
      msaaSamples: sc.msaaSamples,
      framebufferSamples: fb?._numSamples ?? null,
      fxaa: sc.postProcessStages.fxaa.enabled,
      hdr: sc.highDynamicRange,
      ao: sc.postProcessStages.ambientOcclusion.enabled,
      shadows: t.viewer.shadows,
      shadowMapSize: sc.shadowMap.size,
      shadowDistance: sc.shadowMap.maximumDistance,
      softShadows: sc.shadowMap.softShadows,
      terrainShadows: ['DISABLED', 'ENABLED', 'CAST_ONLY', 'RECEIVE_ONLY'][t.viewer.terrainShadows],
      terrainError: sc.globe.maximumScreenSpaceError,
      tileCache: sc.globe.tileCacheSize,
      buildings: b && {
        maxError: b.maximumScreenSpaceError, cacheMB: b.cacheBytes / 1048576, memoryMB: +(b.totalMemoryUsageInBytes / 1048576).toFixed(1),
        shadows: ['DISABLED', 'ENABLED', 'CAST_ONLY', 'RECEIVE_ONLY'][b.shadows], tilesLoaded: b.tilesLoaded,
      },
      globeTilesDrawn: sc.globe._surface._tilesToRender.length,
      globeTilesHeld: sc.globe._surface._tileReplacementQueue.count,
      insetStored: g.insetGraphics,
      storedTileCache: mem.inMemoryTileCacheSize,
      targetFrameRate: t.viewer.targetFrameRate ?? null,
      clock: t.viewer.clock.currentTime.toString(),
      camera: t.camera.get(),
      cameraHeightM: +t.viewer.camera.positionCartographic.height.toFixed(3),
    }
  })
}
