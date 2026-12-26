import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  attachPage,
  chooseBrowser,
  cleanup,
  errorText,
  forwardLines,
  isMainModule,
  launchBrowser,
  makeEvaluate,
  pollUntil,
  readHealth,
  runPrepareWith,
  runtimeState,
  scrub,
  sleep,
  startInOrder,
  whenSpawned,
  // @ts-expect-error Node runs this script directly and needs the explicit .ts extension
} from './browser.ts'
import type { Cdp } from './browser.ts'
// @ts-expect-error Node runs this script directly and needs the explicit .ts extension
import { buildStillsMetar, parseCli, selectViews, SETTINGS_SETTERS, validatePlan } from './plan.ts'
import type { CliOptions, StillsPlan, ViewPlan } from './plan.ts'

// @ts-expect-error Node runs this script directly and needs the explicit .ts extension
export { buildStillsMetar, parseCli, selectViews, validatePlan, wetnessToHold } from './plan.ts'
export type { StillsPlan, ViewPlan, WeatherPlan } from './plan.ts'
// @ts-expect-error Node runs this script directly and needs the explicit .ts extension
export { withoutIonToken } from '../childEnv.ts'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

const ANSI_PATTERN = /\u001b\[[0-?]*[ -/]*[@-~]/g

/** Port of the dev server's own ready line, colour codes included, or null for any other line. */
export function parseReadyPort(line: string): number | null {
  const plain = line.replace(ANSI_PATTERN, '')
  const match = /\bLocal:\s*https?:\/\/[^\s/]+:(\d+)\/?/.exec(plain)
  if (!match) return null
  const port = Number(match[1])
  return Number.isInteger(port) && port > 0 && port <= 65535 ? port : null
}

/** Files in the output folder a run replaces: the selected views' PNGs and report.json. */
export function staleOutputFiles(viewNames: readonly string[]): string[] {
  return [...viewNames.map((name) => `${name}.png`), 'report.json']
}

export function costRefusal(env: NodeJS.ProcessEnv): string | null {
  const builderVariable = ['GATE_BOX_JOB', 'GATE_BOX_EXE'].find((name) => env[name] !== undefined)
  if (builderVariable) {
    return `--cost refused: this is a gate builder run (${builderVariable} is set); measure frame times on this PC`
  }
  if (env.TC3D_ION_TOKEN !== undefined) {
    return '--cost refused: TC3D_ION_TOKEN is set, which marks a routed builder run; measure frame times on this PC'
  }
  return null
}

/** Runs once in the page after the app is up; exposes the view driving helpers on window.__stills. */
function pageBootstrap(win: any, setters: Record<string, string>): any {
  const app = win.__tc3d
  const scene = app.viewer.scene
  const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
  const loadModule = (path: string): Promise<any> => import(path)
  let helpersPromise: Promise<any> | null = null
  let groundModule: Promise<any> | null = null
  let airportModule: Promise<any> | null = null
  const rt: any = {
    win,
    doc: win.document,
    app,
    scene,
    weather: app.stores.weather,
    settings: app.stores.settings,
    viewport: app.stores.viewport,
    setters,
    pause,
    state: { weatherBaseline: null, cameraTarget: null, wetnessTarget: 0, view: null },
    settingsBackup: {},
    terrainReady: false,
    helpers: (): Promise<any> => (helpersPromise ??= loadModule('/utils/metarDerived.ts')),
    groundHelpers: (): Promise<any> => (groundModule ??= loadModule('/utils/groundWetness.ts')),
    airportStore: async (): Promise<any> =>
      (await (airportModule ??= loadModule('/stores/airportStore.ts'))).useAirportStore,
  }
  const currentSettings = rt.settings.getState()
  for (const group of Object.keys(setters)) {
    const value = currentSettings[group]
    if (value && typeof value === 'object') rt.settingsBackup[group] = pageClone(value)
  }
  const startWeather = rt.weather.getState()
  rt.state.weatherBaseline = {
    currentMetar: startWeather.currentMetar,
    fogDensity: startWeather.fogDensity,
    cloudLayers: startWeather.cloudLayers,
    precipitation: startWeather.precipitation,
    wind: startWeather.wind,
    useInterpolation: startWeather.useInterpolation,
    interpolatedWeather: startWeather.interpolatedWeather,
    nearbyMetars: startWeather.nearbyMetars,
    lastInterpolationPosition: startWeather.lastInterpolationPosition,
    lastInterpolationTime: startWeather.lastInterpolationTime,
  }
  const detectTerrain = (): void => {
    const provider = rt.app.viewer.terrainProvider
    if (provider && provider.constructor?.name !== 'EllipsoidTerrainProvider') rt.terrainReady = true
  }
  detectTerrain()
  scene.terrainProviderChanged?.addEventListener(detectTerrain)
  scene.globe?.terrainProviderChanged?.addEventListener(detectTerrain)
  return rt
}

function pageClone(value: any): any {
  return JSON.parse(JSON.stringify(value))
}

function pageSetHideUi(rt: any, hide: boolean): void {
  const existing = rt.doc.getElementById('tc3d-stills-hide-ui')
  if (!hide) {
    if (existing) existing.remove()
    return
  }
  if (existing) return
  const style = rt.doc.createElement('style')
  style.id = 'tc3d-stills-hide-ui'
  style.textContent = [
    'body *{visibility:hidden!important}',
    'canvas{visibility:visible!important}',
    '.main-content{top:0!important;left:0!important;right:0!important;bottom:0!important}',
    '.viewport-container{border:0!important}',
  ].join('\n')
  rt.doc.head.append(style)
}

function pageBuildWind(w: any): any {
  return { direction: w.direction, speed: w.speed, gustSpeed: w.gustSpeed, isVariable: false }
}

function pageBuildPrecip(p: any): any {
  if (!p) return { active: false, types: [], hasThunderstorm: false }
  const prefix = p.intensity === 'light' ? '-' : p.intensity === 'heavy' ? '+' : ''
  const code = prefix + (p.type === 'rain' ? 'RA' : 'SN')
  const type = { type: p.type, intensity: p.intensity, code }
  return { active: true, types: [type], hasThunderstorm: false }
}

async function pageBuildClouds(rt: any, list: any[]): Promise<any[]> {
  const { cloudCoverage } = await rt.helpers()
  return list
    .map((layer: any) => ({
      type: layer.type,
      coverage: cloudCoverage(layer.type),
      altitude: layer.altitudeFt * 0.3048,
      convective: layer.convective,
    }))
    .filter((layer: any) => layer.coverage > 0)
    .sort((a: any, b: any) => a.altitude - b.altitude)
}

function pageSameJson(a: any, b: any): boolean {
  if (a === b) return true
  if (typeof a === 'number' && typeof b === 'number') return Number.isNaN(a) && Number.isNaN(b)
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) if (!pageSameJson(a[i], b[i])) return false
    return true
  }
  const keysA = Object.keys(a).sort()
  const keysB = Object.keys(b).sort()
  if (keysA.length !== keysB.length) return false
  for (let i = 0; i < keysA.length; i++) {
    if (keysA[i] !== keysB[i]) return false
    if (!pageSameJson(a[keysA[i]], b[keysB[i]])) return false
  }
  return true
}

async function pageApplyWeather(rt: any, w: any, expected: any): Promise<void> {
  const { visibilityToFogDensity } = await rt.helpers()
  const store = rt.weather.getState()
  store.setDebugOverriding(true)
  store.setPrecipitation(pageBuildPrecip(w.precipitation))
  store.setWind(pageBuildWind(w.wind))
  store.setCloudLayers(await pageBuildClouds(rt, w.clouds))
  rt.weather.setState({
    useInterpolation: false,
    interpolatedWeather: null,
    nearbyMetars: [],
    lastInterpolationPosition: null,
    lastInterpolationTime: 0,
    currentMetar: expected,
    fogDensity: visibilityToFogDensity(w.visibilitySM),
  })
}

function pageClearWeather(rt: any): void {
  const base = rt.state.weatherBaseline
  if (base && base.currentMetar) {
    rt.weather.setState({
      currentMetar: base.currentMetar,
      fogDensity: base.fogDensity,
      cloudLayers: base.cloudLayers ?? [],
      precipitation: base.precipitation,
      wind: base.wind,
      useInterpolation: base.useInterpolation ?? false,
      interpolatedWeather: base.interpolatedWeather ?? null,
      nearbyMetars: base.nearbyMetars ?? [],
      lastInterpolationPosition: base.lastInterpolationPosition ?? null,
      lastInterpolationTime: base.lastInterpolationTime ?? 0,
      isDebugOverriding: false,
    })
    return
  }
  rt.weather.setState({
    currentMetar: null,
    fogDensity: 0,
    cloudLayers: [],
    precipitation: { active: false, types: [], hasThunderstorm: false },
    wind: { direction: 0, speed: 0, gustSpeed: null, isVariable: false },
    useInterpolation: false,
    interpolatedWeather: null,
    nearbyMetars: [],
    lastInterpolationPosition: null,
    lastInterpolationTime: 0,
    isDebugOverriding: false,
  })
}

function pageWeatherCleared(rt: any): boolean {
  const now = rt.weather.getState()
  if (now.isDebugOverriding) return false
  const base = rt.state.weatherBaseline
  if (base && base.currentMetar) {
    return (
      pageSameJson(now.currentMetar, base.currentMetar) &&
      Math.abs(now.fogDensity - base.fogDensity) <= 1e-12 &&
      pageSameJson(now.cloudLayers, base.cloudLayers ?? []) &&
      pageSameJson(now.precipitation, base.precipitation) &&
      pageSameJson(now.wind, base.wind) &&
      now.useInterpolation === (base.useInterpolation ?? false) &&
      pageSameJson(now.interpolatedWeather, base.interpolatedWeather ?? null) &&
      pageSameJson(now.nearbyMetars, base.nearbyMetars ?? []) &&
      pageSameJson(now.lastInterpolationPosition, base.lastInterpolationPosition ?? null) &&
      now.lastInterpolationTime === (base.lastInterpolationTime ?? 0)
    )
  }
  return (
    now.currentMetar === null &&
    now.fogDensity === 0 &&
    pageSameJson(now.cloudLayers, []) &&
    pageSameJson(now.precipitation, { active: false, types: [], hasThunderstorm: false }) &&
    pageSameJson(now.wind, { direction: 0, speed: 0, gustSpeed: null, isVariable: false }) &&
    now.useInterpolation === false &&
    now.interpolatedWeather === null &&
    pageSameJson(now.nearbyMetars, []) &&
    now.lastInterpolationPosition === null &&
    now.lastInterpolationTime === 0
  )
}

async function pageWeatherMatches(rt: any, w: any, expected: any): Promise<boolean> {
  const { visibilityToFogDensity } = await rt.helpers()
  const now = rt.weather.getState()
  if (!now.isDebugOverriding) return false
  if (!pageSameJson(now.currentMetar, expected)) return false
  if (Math.abs(now.fogDensity - visibilityToFogDensity(w.visibilitySM)) > 1e-12) return false
  if (!pageSameJson(now.precipitation, pageBuildPrecip(w.precipitation))) return false
  if (!pageSameJson(now.wind, pageBuildWind(w.wind))) return false
  if (now.useInterpolation !== false || now.interpolatedWeather !== null) return false
  if (!pageSameJson(now.nearbyMetars, [])) return false
  if (now.lastInterpolationPosition !== null || now.lastInterpolationTime !== 0) return false
  return pageSameJson(now.cloudLayers, await pageBuildClouds(rt, w.clouds))
}

function pageFrames(rt: any, count: number): Promise<void> {
  return new Promise((resolve, reject) => {
    let seen = 0
    let timer: any = null
    let done = false
    let off: any = (): void => {}
    const finish = (error: any): void => {
      if (done) return
      done = true
      if (timer !== null) rt.win.clearTimeout(timer)
      off()
      if (error) reject(error)
      else resolve()
    }
    off = rt.scene.postRender.addEventListener(() => {
      seen += 1
      if (seen >= count) finish(null)
    })
    timer = rt.win.setTimeout(() => finish(new Error('no frame rendered within 10 s')), 10000)
  })
}

async function pageSettleWeather(rt: any, weather: any, expected: any, maxMs: number, easeMs: number): Promise<boolean> {
  const end = Date.now() + maxMs
  for (;;) {
    if (weather) {
      if (!(await pageWeatherMatches(rt, weather, expected))) await pageApplyWeather(rt, weather, expected)
    } else {
      pageClearWeather(rt)
    }
    await rt.pause(easeMs)
    await pageFrames(rt, 2)
    const stable = weather ? await pageWeatherMatches(rt, weather, expected) : pageWeatherCleared(rt)
    if (stable) return true
    if (Date.now() >= end) return false
  }
}

async function pageSetState(rt: any, view: any, expected: any): Promise<{ ok: boolean }> {
  const patch: any = {}
  for (const group of Object.keys(rt.settingsBackup)) patch[group] = pageClone(rt.settingsBackup[group])
  rt.settings.setState(patch)
  rt.state.view = view
  const store = await rt.airportStore()
  store.getState().selectAirport(view.airport)
  rt.settings.getState().updateCesiumSettings({ timeMode: 'fixed', fixedTimeHour: view.hour })
  for (const group of Object.keys(view.settings ?? {})) {
    rt.settings.getState()[rt.setters[group]](view.settings[group])
  }
  const camera = view.camera
  const override = camera && 'lat' in camera ? camera : null
  rt.viewport.getState().resetToAppDefault()
  rt.app.weatherStage.set({ camera: override, testAircraft: view.testAircraft ?? null })
  if (camera && !override) rt.app.camera.set({ heading: camera.heading, pitch: camera.pitch, fov: camera.fov })
  if (override) {
    rt.state.cameraTarget = { override: true, camera: override, heading: override.heading, pitch: override.pitch }
  } else if (camera) {
    rt.state.cameraTarget = { override: false, heading: camera.heading, pitch: camera.pitch, fov: camera.fov }
  } else {
    const current = rt.app.camera.get()
    rt.state.cameraTarget = { override: false, heading: current.heading, pitch: current.pitch, fov: current.fov }
  }
  if (view.weather) await pageApplyWeather(rt, view.weather, expected)
  else pageClearWeather(rt)
  await pageHoldGround(rt, view)
  pageSetHideUi(rt, view.hideUi !== false)
  return { ok: true }
}

async function pageHoldGround(rt: any, view: any): Promise<void> {
  const handle = rt.app.wetGround
  if (!handle) throw new Error('the agent harness has no wetGround handle')
  let held: number
  if (view.wetness !== undefined) {
    held = view.wetness
  } else {
    const { steadyWetness, groundRainRate } = await rt.groundHelpers()
    held = steadyWetness(groundRainRate(rt.weather.getState().precipitation))
  }
  handle.hold(held)
  rt.state.wetnessTarget = held
}

function pageDrawsWetGround(rt: any): boolean {
  const weather = rt.settings.getState().weather
  if (!weather.showWeatherEffects || !weather.showPrecipitation) return false
  if (weather.stageQuality === 'low') return false
  if (!rt.scene.logarithmicDepthBuffer) return false
  const cameraState = rt.viewport.getState().getActiveCameraState()
  if (cameraState && cameraState.viewMode === 'topdown') return false
  return true
}

function pageCheckWetness(rt: any): any {
  const handle = rt.app.wetGround
  if (!handle) throw new Error('the agent harness has no wetGround handle')
  const target = rt.state.wetnessTarget
  const ground = handle.state()
  if (ground.held === null || Math.abs(ground.held - target) > 1e-9) {
    return { ok: false, problem: `the wet ground hold is ${ground.held}, plan asks for ${target}` }
  }
  const expected = pageDrawsWetGround(rt) ? target : 0
  if (Math.abs(ground.drawn - expected) > 1e-9) {
    return { ok: false, problem: `the drawn wetness is ${ground.drawn}, expected ${expected}` }
  }
  return { ok: true }
}

async function pageWaitForCamera(rt: any, icao: string, target: any, timeoutMs: number): Promise<any> {
  const store = await rt.airportStore()
  const airport = store.getState().airports.get(icao)
  if (!airport) return { ok: false, error: 'airport ' + icao + ' is not in the airport list' }
  const lat = target ? target.lat : airport.lat
  const lon = target ? target.lon : airport.lon
  const end = Date.now() + timeoutMs
  while (Date.now() < end) {
    const current = store.getState().currentAirport
    const cam = rt.app.viewer.camera.positionCartographic
    const dLat = Math.abs((cam.latitude * 180) / Math.PI - lat)
    const dLon = Math.abs((cam.longitude * 180) / Math.PI - lon)
    if (current && current.icao.toUpperCase() === icao && dLat < 0.15 && dLon < 0.2) return { ok: true }
    await rt.pause(250)
  }
  return { ok: false, error: 'the camera did not reach ' + icao + ' within ' + Math.round(timeoutMs / 1000) + ' s' }
}

function pagePrimitiveLoaded(item: any): boolean {
  if (!item) return true
  if (typeof item.tilesLoaded === 'boolean' && typeof item.show === 'boolean') {
    return !item.show || item.tilesLoaded
  }
  if (typeof item.length === 'number' && typeof item.get === 'function') {
    for (let i = 0; i < item.length; i++) {
      if (!pagePrimitiveLoaded(item.get(i))) return false
    }
  }
  return true
}

function pageFindTileset(rt: any): any {
  const primitives = rt.scene.primitives
  for (let i = 0; i < primitives.length; i++) {
    const item = primitives.get(i)
    if (item && item.constructor?.name === 'Cesium3DTileset') return item
  }
  return null
}

function pageModelReadyNear(rt: any, target: any): boolean {
  const ellipsoid = rt.scene.globe.ellipsoid
  const expected = ellipsoid.cartographicToCartesian({
    longitude: (target.lon * Math.PI) / 180,
    latitude: (target.lat * Math.PI) / 180,
    height: target.heightM,
  })
  const primitives = rt.scene.primitives
  for (let i = 0; i < primitives.length; i++) {
    const item = primitives.get(i)
    if (!item || item.constructor?.name !== 'Model') continue
    if (item.show === false || item.ready !== true) continue
    const matrix = item.modelMatrix
    if (!matrix) continue
    const dx = matrix[12] - expected.x
    const dy = matrix[13] - expected.y
    const dz = matrix[14] - expected.z
    if (dx * dx + dy * dy + dz * dz < 1) return true
  }
  return false
}

function pageTilesLoaded(rt: any, view: any): boolean {
  if (!rt.terrainReady) return false
  if (!rt.scene.globe.tilesLoaded) return false
  if (!pagePrimitiveLoaded(rt.scene.primitives)) return false
  if (rt.settings.getState().cesium.show3DBuildings) {
    const tileset = pageFindTileset(rt)
    if (!tileset || tileset.show === false || tileset.root === undefined || tileset.tilesLoaded !== true) return false
  }
  if (view?.testAircraft && !pageModelReadyNear(rt, view.testAircraft)) return false
  return true
}

async function pageSettled(rt: any, view: any, maxMs: number, holdMs: number): Promise<boolean> {
  const end = Date.now() + maxMs
  let since = -1
  let rendered = 0
  const offRender = rt.scene.postRender.addEventListener(() => {
    rendered += 1
  })
  try {
    while (Date.now() < end) {
      if (rendered >= 2 && pageTilesLoaded(rt, view)) {
        if (since < 0) since = Date.now()
        if (Date.now() - since >= holdMs) return true
      } else {
        since = -1
      }
      await rt.pause(200)
    }
    return false
  } finally {
    offRender()
  }
}

function pageCameraProblem(rt: any, target: any): string | null {
  const cam = rt.app.viewer.camera
  const normalize = (deg: number): number => ((deg % 360) + 360) % 360
  const heading = normalize((cam.heading * 180) / Math.PI)
  const pitch = (cam.pitch * 180) / Math.PI
  const wantHeading = normalize(target.heading)
  const headingGap = Math.min(Math.abs(heading - wantHeading), 360 - Math.abs(heading - wantHeading))
  const tolerance = 0.01
  if (headingGap > tolerance) {
    return `heading is ${heading.toFixed(3)} deg, plan says ${wantHeading.toFixed(3)} deg`
  }
  if (Math.abs(pitch - target.pitch) > tolerance) {
    return `pitch is ${pitch.toFixed(3)} deg, plan says ${target.pitch.toFixed(3)} deg`
  }
  if (target.fov !== undefined) {
    const fov = typeof cam.frustum?.fov === 'number' ? (cam.frustum.fov * 180) / Math.PI : null
    if (fov === null || Math.abs(fov - target.fov) > tolerance) {
      return `field of view is ${fov === null ? 'unavailable' : `${fov.toFixed(3)} deg`}, plan says ${target.fov.toFixed(3)} deg`
    }
  }
  return null
}

function pageCheckCamera(rt: any): any {
  const problem = pageCameraProblem(rt, rt.state.cameraTarget)
  if (!problem) return { ok: true }
  return { ok: false, problem }
}

function pageApplyCamera(rt: any): any {
  const target = rt.state.cameraTarget
  if (target.override) rt.app.weatherStage.set({ camera: target.camera })
  else rt.app.camera.set({ heading: target.heading, pitch: target.pitch, fov: target.fov })
  return { ok: true }
}

function pageCanvasProblem(rt: any, view: any): string | null {
  if (view.hideUi === false) return null
  const canvas = rt.scene.canvas
  const rect = canvas.getBoundingClientRect()
  const pageW = rt.win.innerWidth
  const pageH = rt.win.innerHeight
  const gap = Math.max(
    Math.abs(rect.left),
    Math.abs(rect.top),
    Math.abs(rect.right - pageW),
    Math.abs(rect.bottom - pageH),
  )
  if (gap > 0.5) {
    const size = `${rect.width.toFixed(1)}x${rect.height.toFixed(1)}`
    const at = `(${rect.left.toFixed(1)}, ${rect.top.toFixed(1)})`
    return `the canvas is ${size} at ${at} but the page is ${pageW}x${pageH}`
  }
  const ratio = rt.win.devicePixelRatio || 1
  const expectedW = Math.round(canvas.clientWidth * ratio)
  const expectedH = Math.round(canvas.clientHeight * ratio)
  if (Math.abs(canvas.width - expectedW) > 1 || Math.abs(canvas.height - expectedH) > 1) {
    return `the canvas drawing buffer is ${canvas.width}x${canvas.height} but its box is ${canvas.clientWidth}x${canvas.clientHeight} at ${ratio}x`
  }
  return null
}

async function pageMeasureCost(rt: any): Promise<{ median: number; p95: number } | null> {
  await rt.pause(5000)
  await new Promise((resolve) => {
    let count = 0
    const off = rt.scene.postRender.addEventListener(() => {
      count += 1
      if (count >= 600) {
        off()
        resolve(null)
      }
    })
  })
  const stat = rt.app.perf().window.gpuCesiumMs
  if (!stat) return null
  return { median: Math.round(stat.median * 100) / 100, p95: Math.round(stat.p95 * 100) / 100 }
}

function pageDrainLog(rt: any): any {
  const log = rt.win.__stillsLog ?? { errors: [], warnings: [], thrown: [] }
  const out = {
    errors: [...log.errors],
    warnings: [...log.warnings],
    thrown: [...log.thrown],
    threw: Boolean(rt.win.__stillsThrew),
  }
  log.errors.length = 0
  log.warnings.length = 0
  log.thrown.length = 0
  return out
}

function pageDriver(setters: Record<string, string>): void {
  const win = globalThis as any
  const rt = pageBootstrap(win, setters)
  win.__stills = {
    setState: (view: any, expected: any) => pageSetState(rt, view, expected),
    waitForCamera: (icao: string, target: any, timeoutMs: number) => pageWaitForCamera(rt, icao, target, timeoutMs),
    settled: (view: any, maxMs: number, holdMs: number) => pageSettled(rt, view, maxMs, holdMs),
    settleWeather: (weather: any, expected: any, maxMs: number, easeMs: number) =>
      pageSettleWeather(rt, weather, expected, maxMs, easeMs),
    checkCamera: () => pageCheckCamera(rt),
    applyCamera: () => pageApplyCamera(rt),
    checkWetness: () => pageCheckWetness(rt),
    canvasProblem: (view: any) => pageCanvasProblem(rt, view),
    measureCost: () => pageMeasureCost(rt),
    drainLog: () => pageDrainLog(rt),
    setHideUi: (hide: boolean) => pageSetHideUi(rt, hide),
  }
}

const PAGE_FUNCTIONS = [
  pageBootstrap,
  pageClone,
  pageSetHideUi,
  pageBuildWind,
  pageBuildPrecip,
  pageBuildClouds,
  pageSameJson,
  pageApplyWeather,
  pageClearWeather,
  pageWeatherCleared,
  pageWeatherMatches,
  pageFrames,
  pageSettleWeather,
  pageHoldGround,
  pageDrawsWetGround,
  pageCheckWetness,
  pageSetState,
  pageWaitForCamera,
  pagePrimitiveLoaded,
  pageFindTileset,
  pageModelReadyNear,
  pageTilesLoaded,
  pageSettled,
  pageCameraProblem,
  pageCheckCamera,
  pageApplyCamera,
  pageCanvasProblem,
  pageMeasureCost,
  pageDrainLog,
  pageDriver,
]

function pageScript(): string {
  const functions = PAGE_FUNCTIONS.map((fn) => fn.toString()).join('\n')
  return `(() => {\n${functions}\npageDriver(${JSON.stringify(SETTINGS_SETTERS)})\n})()`
}

interface BrowserSession {
  browser: string
  send: Cdp['send']
  call: (name: string, args?: unknown[], timeoutMs?: number) => Promise<unknown>
  runPrepare: (text: string) => Promise<void>
  screenshot: () => Promise<string>
  close: () => Promise<void>
}

interface ConsoleDrain {
  errors: string[]
  warnings: string[]
  thrown: string[]
  threw: boolean
}

async function startServer(repoRoot: string): Promise<{ origin: string; port: number }> {
  const viteBin = join(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js')
  if (!existsSync(viteBin)) throw new Error(`Vite not found at ${viteBin}; run pnpm install first`)
  const child = spawn(process.execPath, [viteBin, '--mode', 'headless', '--port', '0'], {
    cwd: repoRoot,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    env: process.env,
  })
  runtimeState.children.push(child)
  const started = whenSpawned(child, 'the dev server')
  let readyPort: number | null = null
  forwardLines(
    child.stdout,
    (line) => process.stdout.write(`${scrub(line)}\n`),
    (line) => {
      if (readyPort !== null) return
      const port = parseReadyPort(line)
      if (port !== null) readyPort = port
    },
  )
  forwardLines(
    child.stderr,
    (line) => process.stderr.write(`${scrub(line)}\n`),
    () => {},
  )
  let spawned = false
  const deadline = Date.now() + 180000
  while (Date.now() < deadline) {
    if (!spawned) {
      await started
      spawned = true
    }
    if (child.exitCode !== null) {
      throw new Error(`the dev server exited with code ${child.exitCode} before printing its ready line`)
    }
    if (readyPort !== null) {
      const origin = `http://localhost:${readyPort}`
      const health = await readHealth(`${origin}/api/dev-health`)
      if (health) {
        if (health.ionToken !== true) {
          throw new Error('the dev server has no Cesium ion token loaded (dev-health ionToken is false); refusing to run')
        }
        return { origin, port: readyPort }
      }
    }
    await sleep(250)
  }
  throw new Error('the dev server did not print its ready line and answer /api/dev-health within 180 s')
}

async function openBrowser(size: [number, number], origin: string): Promise<BrowserSession> {
  const { browser, launched } = await startInOrder(chooseBrowser(process.env), (path) => launchBrowser(path, size))
  console.log(`stills: browser ${browser}`)
  const attached = await attachPage(launched, size)
  const evaluate = makeEvaluate(attached.page.send)
  const call = (name: string, args: unknown[] = [], timeoutMs = 60000): Promise<unknown> =>
    evaluate(`window.__stills.${name}(${args.map((arg) => JSON.stringify(arg)).join(', ')})`, timeoutMs)
  await attached.page.send('Page.navigate', { url: `${origin}/` })
  const appProbe = 'Boolean(window.__tc3d && window.__tc3d.viewer)'
  const appeared = await pollUntil(60000, async () => Boolean(await evaluate(appProbe)))
  if (!appeared) {
    await attached.page.send('Page.reload', {})
    const reloaded = await pollUntil(60000, async () => Boolean(await evaluate(appProbe)))
    if (!reloaded) throw new Error('window.__tc3d did not appear within 60 s, also after one reload')
  }
  const airportsProbe = "import('/stores/airportStore.ts').then((m) => m.useAirportStore.getState().airports.size > 0)"
  const airportsReady = await pollUntil(120000, async () => Boolean(await evaluate(airportsProbe)))
  if (!airportsReady) throw new Error('the airport list did not load within 120 s')
  const screenGoneProbe =
    'Boolean(document.querySelector(".main-content")) && !document.querySelector(".loading-screen")'
  const screenGone = await pollUntil(60000, async () => Boolean(await evaluate(screenGoneProbe)))
  if (!screenGone) throw new Error("the app's loading screen did not go away within 60 s")
  await evaluate(pageScript(), 30000)
  const screenshot = async (): Promise<string> => {
    const shot = await attached.page.send<{ data: string }>(
      'Page.captureScreenshot',
      { format: 'png', fromSurface: true },
      60000,
    )
    return shot.data
  }
  return {
    browser,
    send: attached.page.send,
    call,
    runPrepare: (text: string) => runPrepareWith(attached.page.send, text),
    screenshot,
    close: attached.close,
  }
}

async function drainLogSafe(call: BrowserSession['call']): Promise<ConsoleDrain> {
  const empty = { errors: [], warnings: [], thrown: [], threw: false }
  try {
    const log = (await call('drainLog', [], 30000)) as Partial<ConsoleDrain> | undefined
    return {
      errors: Array.isArray(log?.errors) ? log.errors.map(String) : [],
      warnings: Array.isArray(log?.warnings) ? log.warnings.map(String) : [],
      thrown: Array.isArray(log?.thrown) ? log.thrown.map(String) : [],
      threw: Boolean(log?.threw),
    }
  } catch {
    return { ...empty, errors: ['stills: could not read the page log'] }
  }
}

interface CostStat {
  median: number
  p95: number
}

interface ViewReport {
  name: string
  settled: boolean
  ms: number
  errors: string[]
  warnings: string[]
  cost?: CostStat | null
  failed?: boolean
  error?: string
}

interface RunReport {
  plan: string
  size: [number, number]
  browser: string
  pageErrors: string[]
  views: ViewReport[]
}

interface RunContext {
  call: BrowserSession['call']
  runPrepare: (text: string) => Promise<void>
  screenshot: () => Promise<string>
  outDir: string
  cost: boolean
}

interface Prepared {
  options: CliOptions
  plan: StillsPlan
  views: ViewPlan[]
  outDir: string
  planName: string
}

async function arriveAtView(view: ViewPlan, call: RunContext['call']): Promise<void> {
  const target = view.camera && 'lat' in view.camera ? { lat: view.camera.lat, lon: view.camera.lon } : null
  const arrival = (await call('waitForCamera', [view.airport, target, 60000], 90000)) as {
    ok: boolean
    error?: string
  }
  if (!arrival.ok) throw new Error(arrival.error ?? 'the airport did not become current')
}

const FOG_EASE_MS = 6000
const WEATHER_SETTLE_MS = 120000

type StillsMetar = ReturnType<typeof buildStillsMetar>

export interface CameraCheckResult {
  ok: boolean
  problem?: string
}

export interface CameraOutcome {
  retries: 0 | 1
  settles: 1 | 2
  failure: string | null
}

/** Retries and full settles a camera check calls for, and the failure when it is still wrong. */
export function cameraOutcome(first: CameraCheckResult, afterReset?: CameraCheckResult): CameraOutcome {
  if (first.ok) return { retries: 0, settles: 1, failure: null }
  if (afterReset === undefined) return { retries: 1, settles: 2, failure: null }
  if (afterReset.ok) return { retries: 1, settles: 2, failure: null }
  return {
    retries: 1,
    settles: 2,
    failure: afterReset.problem ?? 'the camera does not match the plan after setting it again',
  }
}

async function settleView(view: ViewPlan, expected: StillsMetar | null, ctx: RunContext): Promise<boolean> {
  let settled = (await ctx.call('settled', [view, 60000, 1000], 90000)) as boolean
  if (view.waitMs) await sleep(view.waitMs)
  const weatherSettled = (await ctx.call(
    'settleWeather',
    [view.weather ?? null, expected, WEATHER_SETTLE_MS, FOG_EASE_MS],
    WEATHER_SETTLE_MS + 60000,
  )) as boolean
  if (!weatherSettled) {
    console.error(`stills: ${view.name} weather did not settle within ${WEATHER_SETTLE_MS / 1000} s`)
    settled = false
  }
  return settled
}

async function applyView(view: ViewPlan, ctx: RunContext): Promise<{ settled: boolean }> {
  const expected = view.weather ? buildStillsMetar(view.weather) : null
  const setup = (await ctx.call('setState', [view, expected], 60000)) as { ok?: boolean } | undefined
  if (setup && setup.ok === false) throw new Error('could not set the view state')
  await arriveAtView(view, ctx.call)
  if (view.prepare) await ctx.runPrepare(view.prepare)
  let settled = await settleView(view, expected, ctx)
  const checkCamera = async (): Promise<CameraCheckResult> =>
    (await ctx.call('checkCamera', [], 60000)) as CameraCheckResult
  const first = await checkCamera()
  if (cameraOutcome(first).retries > 0) {
    await ctx.call('applyCamera', [], 30000)
    settled = await settleView(view, expected, ctx)
    const second = await checkCamera()
    const outcome = cameraOutcome(first, second)
    if (outcome.failure) throw new Error(outcome.failure)
  }
  const wetness = (await ctx.call('checkWetness', [], 30000)) as { ok: boolean; problem?: string }
  if (!wetness.ok) throw new Error(wetness.problem ?? 'the ground wetness does not match the plan')
  const canvasProblem = (await ctx.call('canvasProblem', [view], 30000)) as string | null
  if (canvasProblem) throw new Error(canvasProblem)
  const png = await ctx.screenshot()
  writeFileSync(join(ctx.outDir, `${view.name}.png`), Buffer.from(png, 'base64'))
  return { settled }
}

async function runView(
  view: ViewPlan,
  ctx: RunContext,
): Promise<{ report: ViewReport; failed: boolean; threw: boolean }> {
  const started = Date.now()
  let settled = false
  let failure: string | null = null
  let cost: CostStat | null | undefined
  let ms = 0
  try {
    const result = await applyView(view, ctx)
    settled = result.settled
    ms = Date.now() - started
    if (ctx.cost) cost = (await ctx.call('measureCost', [], 240000)) as CostStat | null
  } catch (error) {
    failure = scrub(errorText(error))
    ms = Date.now() - started
  }
  const log = await drainLogSafe(ctx.call)
  const report: ViewReport = {
    name: view.name,
    settled,
    ms,
    errors: [...log.errors, ...log.thrown].map(scrub),
    warnings: log.warnings.map(scrub),
  }
  if (ctx.cost) report.cost = cost ?? null
  if (failure) {
    report.failed = true
    report.error = failure
  }
  return { report, failed: failure !== null, threw: log.threw || log.thrown.length > 0 }
}

function printErrors(lines: string[]): void {
  for (const line of lines) console.error(`stills: ${line}`)
}

function prepare(argv: string[]): Prepared | null {
  const cli = parseCli(argv)
  if ('errors' in cli) {
    printErrors(cli.errors)
    return null
  }
  const { options } = cli
  if (options.cost) {
    const refusal = costRefusal(process.env)
    if (refusal) {
      console.error(`stills: ${refusal}`)
      return null
    }
  }
  const planPath = resolve(process.cwd(), options.planPath)
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(planPath, 'utf8'))
  } catch (error) {
    console.error(`stills: cannot read plan ${planPath}: ${errorText(error)}`)
    return null
  }
  const validated = validatePlan(raw)
  if ('errors' in validated) {
    printErrors(validated.errors)
    return null
  }
  const selected = selectViews(validated.plan, options.only)
  if ('errors' in selected) {
    printErrors(selected.errors)
    return null
  }
  const planName = basename(planPath, extname(planPath))
  const outDir = options.out ? resolve(process.cwd(), options.out) : join(REPO_ROOT, '.tmp', 'routed', 'stills', planName)
  return { options, plan: validated.plan, views: selected.views, outDir, planName }
}

function printViewLine(report: ViewReport, cost: boolean): void {
  const status = report.failed ? 'failed' : report.settled ? 'settled' : 'not settled'
  let line = `stills: ${report.name} ${status} in ${report.ms} ms (${report.errors.length} errors, ${report.warnings.length} warnings)`
  if (cost) line += report.cost ? ` cost median ${report.cost.median} ms p95 ${report.cost.p95} ms` : ' cost unavailable'
  console.log(line)
  if (report.failed && report.error) console.error(`stills: ${report.name} failed: ${report.error}`)
}

export function runExitCode(
  reports: readonly Pick<ViewReport, 'settled' | 'failed'>[],
  anyThrew: boolean,
): number {
  if (anyThrew) return 1
  return reports.some((report) => report.failed === true || !report.settled) ? 1 : 0
}

function clearStaleOutputs(outDir: string, views: readonly ViewPlan[]): void {
  for (const file of staleOutputFiles(views.map((view) => view.name))) {
    const path = join(outDir, file)
    if (!existsSync(path) || !statSync(path).isFile()) continue
    rmSync(path, { force: true })
  }
}

async function execute(prepared: Prepared): Promise<number> {
  const { plan, views, outDir, planName, options } = prepared
  mkdirSync(outDir, { recursive: true })
  clearStaleOutputs(outDir, views)
  console.log(`stills: plan ${planName}, ${plan.size[0]}x${plan.size[1]}, ${views.length} view(s)`)
  const server = await startServer(REPO_ROOT)
  const session = await openBrowser(plan.size, server.origin)
  const preLog = await drainLogSafe(session.call)
  let anyThrew = preLog.threw || preLog.thrown.length > 0
  const pageErrors = preLog.thrown.map(scrub)
  const ctx: RunContext = {
    call: session.call,
    runPrepare: session.runPrepare,
    screenshot: session.screenshot,
    outDir,
    cost: options.cost,
  }
  const reports: ViewReport[] = []
  for (const view of views) {
    const result = await runView(view, ctx)
    reports.push(result.report)
    anyThrew = anyThrew || result.threw
    printViewLine(result.report, options.cost)
  }
  if (anyThrew) console.log('stills: the page threw during the run')
  const report: RunReport = {
    plan: planName,
    size: plan.size,
    browser: session.browser,
    pageErrors,
    views: reports,
  }
  writeFileSync(join(outDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`)
  console.log(`stills: wrote ${outDir} (${reports.length} views, report.json)`)
  await session.close()
  return runExitCode(reports, anyThrew)
}

async function entry(): Promise<void> {
  let code = 0
  try {
    const prepared = prepare(process.argv.slice(2))
    code = prepared ? await execute(prepared) : 1
  } catch (error) {
    console.error(`stills: stopped: ${scrub(errorText(error))}`)
    code = 1
  } finally {
    cleanup()
  }
  await new Promise<void>((resolve) => process.stdout.write('', () => resolve()))
  process.exit(code)
}

if (isMainModule(import.meta.url)) {
  process.once('SIGINT', () => {
    cleanup()
    process.exit(130)
  })
  process.once('SIGTERM', () => {
    cleanup()
    process.exit(143)
  })
  void entry()
}
