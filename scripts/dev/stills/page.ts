/**
 * Functions that run in the app's page. Each is sent there as its own text, so it may use nothing of
 * this module but other functions of PAGE_FUNCTIONS.
 */

import { SETTINGS_SETTERS } from './plan.ts'

/** Runs once in the page after the app is up; exposes the view driving helpers on window.__stills. */
export function pageBootstrap(win: any, setters: Record<string, string>): any {
  const app = win.__tc3d
  const scene = app.viewer.scene
  const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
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
    state: { weatherBaseline: null, cameraTarget: null, wetnessTarget: 0, foundGround: null, view: null },
    settingsBackup: {},
    terrainReady: false,
    helpers: app.helpers,
    airports: app.stores.airport,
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
    if (provider && !(provider instanceof rt.helpers.EllipsoidTerrainProvider)) rt.terrainReady = true
  }
  detectTerrain()
  const watched = [scene.terrainProviderChanged, scene.globe?.terrainProviderChanged].filter(Boolean)
  const removals = watched.map((event: any) => event.addEventListener(detectTerrain))
  rt.unwatchTerrain = (): void => {
    for (const remove of removals) remove()
  }
  return rt
}

export function pageClone(value: any): any {
  return JSON.parse(JSON.stringify(value))
}

export function pageSetHideUi(rt: any, hide: boolean): void {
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

export function pageBuildWind(w: any): any {
  return { direction: w.direction, speed: w.speed, gustSpeed: w.gustSpeed, isVariable: false }
}

export function pageBuildPrecip(w: any): any {
  const p = w.precipitation
  const hasThunderstorm = w.thunderstorm === true
  const blowingSnow = w.blowingSnow ?? null
  if (!p) return { active: false, types: [], hasThunderstorm, blowingSnow }
  const prefix = p.intensity === 'light' ? '-' : p.intensity === 'heavy' ? '+' : ''
  const code = prefix + (p.type === 'rain' ? 'RA' : 'SN')
  const type = { type: p.type, intensity: p.intensity, code }
  return { active: true, types: [type], hasThunderstorm, blowingSnow }
}

export async function pageBuildClouds(rt: any, list: any[]): Promise<any[]> {
  const { cloudCoverage } = rt.helpers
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

export function pageSameJson(a: any, b: any): boolean {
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

export async function pageApplyWeather(rt: any, w: any, expected: any): Promise<void> {
  const { visibilityToFogDensity } = rt.helpers
  const store = rt.weather.getState()
  store.setDebugOverriding(true)
  store.setPrecipitation(pageBuildPrecip(w))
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

export function pageClearWeather(rt: any): void {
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
    precipitation: { active: false, types: [], hasThunderstorm: false, blowingSnow: null },
    wind: { direction: 0, speed: 0, gustSpeed: null, isVariable: false },
    useInterpolation: false,
    interpolatedWeather: null,
    nearbyMetars: [],
    lastInterpolationPosition: null,
    lastInterpolationTime: 0,
    isDebugOverriding: false,
  })
}

export function pageWeatherCleared(rt: any): boolean {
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
    pageSameJson(now.precipitation, { active: false, types: [], hasThunderstorm: false, blowingSnow: null }) &&
    pageSameJson(now.wind, { direction: 0, speed: 0, gustSpeed: null, isVariable: false }) &&
    now.useInterpolation === false &&
    now.interpolatedWeather === null &&
    pageSameJson(now.nearbyMetars, []) &&
    now.lastInterpolationPosition === null &&
    now.lastInterpolationTime === 0
  )
}

export async function pageWeatherMatches(rt: any, w: any, expected: any): Promise<boolean> {
  const { visibilityToFogDensity } = rt.helpers
  const now = rt.weather.getState()
  if (!now.isDebugOverriding) return false
  if (!pageSameJson(now.currentMetar, expected)) return false
  if (Math.abs(now.fogDensity - visibilityToFogDensity(w.visibilitySM)) > 1e-12) return false
  if (!pageSameJson(now.precipitation, pageBuildPrecip(w))) return false
  if (!pageSameJson(now.wind, pageBuildWind(w.wind))) return false
  if (now.useInterpolation !== false || now.interpolatedWeather !== null) return false
  if (!pageSameJson(now.nearbyMetars, [])) return false
  if (now.lastInterpolationPosition !== null || now.lastInterpolationTime !== 0) return false
  return pageSameJson(now.cloudLayers, await pageBuildClouds(rt, w.clouds))
}

export function pageFrames(rt: any, count: number): Promise<void> {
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

export async function pageSettleWeather(rt: any, weather: any, expected: any, maxMs: number, easeMs: number): Promise<boolean> {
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

export async function pageSetState(rt: any, view: any, expected: any): Promise<{ ok: boolean }> {
  const patch: any = {}
  for (const group of Object.keys(rt.settingsBackup)) patch[group] = pageClone(rt.settingsBackup[group])
  rt.settings.setState(patch)
  rt.state.view = view
  const store = rt.airports
  store.getState().selectAirport(view.airport)
  const views = rt.viewport.getState()
  views.setActiveViewport(views.viewports[0].id)
  views.setViewMode('3d')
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
  pageHoldSnow(rt, view)
  pageSetHideUi(rt, view.hideUi !== false)
  return { ok: true }
}

export async function pageHoldGround(rt: any, view: any): Promise<void> {
  const handle = rt.app.wetGround
  if (!handle) throw new Error('the agent harness has no wetGround handle')
  let held: number
  if (view.wetness !== undefined) {
    held = view.wetness
  } else {
    const { steadyWetness, groundRainRate } = rt.helpers
    held = steadyWetness(groundRainRate(rt.weather.getState().precipitation))
  }
  handle.hold(held, view.ground?.standingMm)
  rt.state.wetnessTarget = held
}

/**
 * Holds the snow and water of the view's `ground` block, so that the app's live reports never show; without one the
 * state a film found at its start, else bare, dry ground.
 */
export function pageHoldSnow(rt: any, view: any): void {
  const handle = rt.app.groundSnow
  if (!handle) throw new Error('the agent harness has no groundSnow handle')
  const bare = { waterMm: 0, depthMm: 0, isLoose: false, wetness: 0, standingMm: 0 }
  const found = view.ground ? null : rt.state.foundGround
  handle.hold(found ?? { stationIcao: view.airport, ...(view.ground ?? bare) })
}

export function pageDrawsWetGround(rt: any): boolean {
  const weather = rt.settings.getState().weather
  if (!weather.showWeatherEffects || !weather.showPrecipitation) return false
  if (weather.stageQuality === 'low') return false
  if (!rt.scene.logarithmicDepthBuffer) return false
  const cameraState = rt.viewport.getState().getActiveCameraState()
  if (cameraState && cameraState.viewMode === 'topdown') return false
  return true
}

export function pageCheckWetness(rt: any): any {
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

export async function pageWaitForCamera(rt: any, icao: string, target: any, timeoutMs: number): Promise<any> {
  const store = rt.airports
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

export function pagePrimitiveLoaded(item: any): boolean {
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

export function pageFindTileset(rt: any): any {
  const primitives = rt.scene.primitives
  for (let i = 0; i < primitives.length; i++) {
    const item = primitives.get(i)
    if (item instanceof rt.helpers.Cesium3DTileset) return item
  }
  return null
}

export function pageModelReadyNear(rt: any, target: any): boolean {
  const ellipsoid = rt.scene.globe.ellipsoid
  const expected = ellipsoid.cartographicToCartesian({
    longitude: (target.lon * Math.PI) / 180,
    latitude: (target.lat * Math.PI) / 180,
    height: target.heightM,
  })
  const primitives = rt.scene.primitives
  for (let i = 0; i < primitives.length; i++) {
    const item = primitives.get(i)
    if (!(item instanceof rt.helpers.Model)) continue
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

export function pageTilesLoaded(rt: any, view: any): boolean {
  if (!rt.terrainReady) return false
  if (!rt.scene.globe.tilesLoaded) return false
  if (!pagePrimitiveLoaded(rt.scene.primitives)) return false
  if (rt.settings.getState().cesium.buildings3D === 'all') {
    const tileset = pageFindTileset(rt)
    if (!tileset || tileset.show === false || tileset.root === undefined || tileset.tilesLoaded !== true) return false
  }
  if (view?.testAircraft && !pageModelReadyNear(rt, view.testAircraft)) return false
  return true
}

export async function pageSettled(rt: any, view: any, maxMs: number, holdMs: number): Promise<boolean> {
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

export function pageCameraProblem(rt: any, target: any): string | null {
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

export function pageCheckCamera(rt: any): any {
  const problem = pageCameraProblem(rt, rt.state.cameraTarget)
  if (!problem) return { ok: true }
  return { ok: false, problem }
}

export function pageApplyCamera(rt: any): any {
  const target = rt.state.cameraTarget
  if (target.override) rt.app.weatherStage.set({ camera: target.camera })
  else rt.app.camera.set({ heading: target.heading, pitch: target.pitch, fov: target.fov })
  return { ok: true }
}

export function pageCanvasProblem(rt: any, view: any): string | null {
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

export async function pageMeasureCost(rt: any): Promise<{ median: number; p95: number } | null> {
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

export function pageDrainLog(rt: any): any {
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

/** Puts the view helpers on window.__stills; returns the runtime they share. */
export function pageDriver(setters: Record<string, string>): any {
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
  return rt
}

/** Every function pageDriver needs, in the order they are sent to the page. */
export const PAGE_FUNCTIONS = [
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
  pageHoldSnow,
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

/** The script that installs window.__stills in a page where the app is up. */
export function pageScript(): string {
  const functions = PAGE_FUNCTIONS.map((fn) => fn.toString()).join('\n')
  return `(() => {\n${functions}\npageDriver(${JSON.stringify(SETTINGS_SETTERS)})\n})()`
}
