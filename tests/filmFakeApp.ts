import { vi } from 'vitest'
import { pathPosition } from '../scripts/dev/film/filmPath'
import { SETTINGS_SETTERS } from '../scripts/dev/stills/plan'
import { NO_STORM_REPORT, nextStormReport, nextStormState, steppedReport, stormInput } from '../src/renderer/utils/lightning'

type Fields = Record<string, any>

/** A store as the app's: getState, setState with a patch or a function, and nothing that waits. */
function createStore(make: (set: (patch: any) => void, get: () => Fields) => Fields) {
  let state: Fields = {}
  const set = (patch: any): void => {
    state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) }
  }
  state = make(set, () => state)
  return { getState: () => state, setState: set }
}

function createEvent() {
  const listeners = new Set<() => void>()
  return {
    addEventListener: (listener: () => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    raise: () => {
      for (const listener of [...listeners]) listener()
    },
    count: () => listeners.size,
  }
}

class Cartesian3 {
  constructor(
    readonly x = 0,
    readonly y = 0,
    readonly z = 0,
  ) {}
}

const NM = 1852
const GLOBE_HEIGHT = 20_000_000

/** The places of the fake airports: KSJC lies about 27 NM from KSFO */
const PLACES: Record<string, { lat: number; lon: number }> = {
  KSFO: { lat: 37.6, lon: -122.4 },
  KSJC: { lat: 37.36, lon: -121.93 },
  KOAK: { lat: 37.9, lon: -122.9 },
  /** 7 NM before KSJC on the way from KSFO, and a little beside it */
  KNUQ: { lat: 37.458, lon: -122.0254 },
}

const towerOf = (icao: string): Cartesian3 => {
  const { x, y, z } = pathPosition({ ...PLACES[icao], heightM: 60 })
  return new Cartesian3(x, y, z)
}

const between = (a: Cartesian3, b: Cartesian3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

/** Latitude, longitude in radians and height of an earth-fixed position, by Bowring's formula. */
function cartographic({ x, y, z }: Cartesian3): { latitude: number; longitude: number; height: number } {
  const [a, b] = [6378137, 6356752.314245]
  const across = Math.hypot(x, y)
  const angle = Math.atan2(z * a, across * b)
  const up = z + ((a * a - b * b) / b) * Math.sin(angle) ** 3
  const latitude = Math.atan2(up, across - ((a * a - b * b) / a) * Math.cos(angle) ** 3)
  const height = Math.hypot(across, z) - Math.hypot(a * Math.cos(latitude), b * Math.sin(latitude))
  return { latitude, longitude: Math.atan2(y, x), height }
}

class JulianDate {
  constructor(readonly ms: number) {}
  static fromDate = (date: Date) => new JulianDate(date.getTime())
  static toDate = (time: JulianDate) => new Date(time.ms)
  static now = () => new JulianDate(Date.now())
}

function createViewer() {
  const camera = {
    position: new Cartesian3(),
    positionWC: new Cartesian3(19_000_000, 0, 0),
    get positionCartographic() {
      return cartographic(camera.positionWC)
    },
    heading: 0,
    pitch: 0,
    frustum: { fov: 1 },
    setView: ({ destination, orientation }: Fields) => {
      camera.positionWC = destination
      camera.heading = orientation.heading
      camera.pitch = orientation.pitch
    },
  }
  const scene = {
    preRender: createEvent(),
    postRender: createEvent(),
    terrainProviderChanged: createEvent(),
    globe: { tilesLoaded: true, terrainProviderChanged: createEvent() },
    logarithmicDepthBuffer: true,
  }
  const clock = { currentTime: new JulianDate(0), shouldAnimate: true }
  return { camera, scene, clock, terrainProvider: {} }
}

const cameraState = (over: Fields = {}): Fields => ({
  viewMode: '3d',
  heading: 200,
  pitch: -7,
  fov: 50,
  followingCallsign: null,
  cameraVersion: 0,
  ...over,
})

export const viewOf = (over: Fields = {}): Fields => ({ id: 'main', cameraState: cameraState(over) })

const noWeather = {
  currentMetar: { icaoId: 'KSJC', visib: 7 },
  fogDensity: 0.1,
  cloudLayers: [],
  precipitation: { active: false, types: [], hasThunderstorm: false },
  wind: { direction: 90, speed: 7, gustSpeed: null, isVariable: false },
  groundState: null,
  heldGroundState: null,
  useInterpolation: false,
  useNearestMetar: false,
  interpolatedWeather: null,
  nearbyMetars: [],
  lastInterpolationPosition: null,
  lastInterpolationTime: 0,
  isDebugOverriding: false,
  isLoading: false,
  refreshIntervalId: null,
}

/** What the reports of an airport's station say lies on the ground */
const snowAt = (stationIcao: string): Fields => ({ stationIcao, waterMm: 3, depthMm: 30, isLoose: true, wetness: 0, standingMm: 0 })

/** The weather store: its refresh is a flag, and `report` is the write of one that came round. */
function createWeather() {
  const refresh = (mode: string) => ({ refreshIntervalId: mode })
  const store = createStore((set) => ({
    ...noWeather,
    setDebugOverriding: (isDebugOverriding: boolean) => set({ isDebugOverriding }),
    setPrecipitation: (precipitation: unknown) => set({ precipitation }),
    setWind: (wind: unknown) => set({ wind }),
    setCloudLayers: (cloudLayers: unknown) => set({ cloudLayers }),
    holdGroundState: (heldGroundState: unknown) => set({ heldGroundState }),
    stopAutoRefresh: () => set({ refreshIntervalId: null }),
    startAutoRefresh: (icao: string) => set({ ...refresh(icao), useNearestMetar: false }),
    startNearestAutoRefresh: () => set({ ...refresh('nearest'), useNearestMetar: true }),
    startInterpolatedAutoRefresh: () => set({ ...refresh('interpolated'), useInterpolation: true }),
  }))
  const report = (): void => {
    if (store.getState().refreshIntervalId !== null) store.setState({ currentMetar: { icaoId: 'LIVE', visib: 3 }, fogDensity: 0.2 })
  }
  return { ...store, report }
}

function createSettings() {
  const groups: Fields = {
    cesium: { timeMode: 'real', fixedTimeHour: 12, cesiumIonToken: 'ion-secret', buildings3D: 'all' },
    realtraffic: { licenseKey: 'licence-secret', radiusNm: 100 },
    camera: { enableAutoAirportSwitch: false, cameraSpeed: 5 },
    weather: { showWeatherEffects: true, showLightning: true, showPrecipitation: true, stageQuality: 'high', enableWeatherInterpolation: true },
  }
  return createStore((set, get) => {
    const state: Fields = {}
    for (const [group, setter] of Object.entries(SETTINGS_SETTERS)) {
      state[group] = groups[group] ?? { group }
      state[setter] = (patch: Fields) => set({ [group]: { ...get()[group], ...patch } })
    }
    return state
  })
}

function createViewport() {
  const store = createStore((set, get) => {
    const patchActive = (patch: Fields): void =>
      set({
        viewports: get().viewports.map((view: Fields) =>
          view.id === get().activeViewportId ? { ...view, cameraState: { ...view.cameraState, ...patch } } : view,
        ),
      })
    return {
      viewports: [viewOf()],
      activeViewportId: 'main',
      cameraAtSelection: null,
      mainFlight: null,
      airportViewportConfigs: {},
      currentAirportIcao: null,
      globalOrbitSettings: { distance: 500 },
      setActiveViewport: (activeViewportId: string) => set({ activeViewportId }),
      setViewMode: (viewMode: string) => patchActive({ viewMode }),
      resetToAppDefault: () => patchActive({ heading: 0, pitch: -4, fov: 60 }),
      refreshCamera: () => {
        const again = (view: Fields) => viewOf({ ...view.cameraState, cameraVersion: view.cameraState.cameraVersion + 1 })
        set({ viewports: get().viewports.map((view: Fields) => ({ ...again(view), id: view.id })) })
      },
      getActiveCameraState: () => get().viewports.find((view: Fields) => view.id === get().activeViewportId).cameraState,
      patchActive,
    }
  })
  const partialize = ({ airportViewportConfigs, currentAirportIcao, globalOrbitSettings }: Fields): Fields => ({
    airportViewportConfigs,
    currentAirportIcao,
    globalOrbitSettings,
  })
  let refreshed = (): void => {}
  const { refreshCamera } = store.getState()
  store.setState({
    refreshCamera: () => {
      refreshCamera()
      refreshed()
    },
  })
  const onRefresh = (listener: () => void): void => {
    refreshed = listener
  }
  // The app places its camera again when the views written are others, too.
  const setState = (patch: Fields): void => {
    const before = JSON.stringify(store.getState().viewports)
    store.setState(patch)
    if (JSON.stringify(store.getState().viewports) !== before) refreshed()
  }
  return { getState: store.getState, setState, onRefresh, persist: { getOptions: () => ({ partialize }) } }
}

/** What the fake page is told to do wrong. */
interface Faults {
  /** Whether a flight to an airport ends */
  lands: boolean
  /** Whether frames are drawn */
  draws: boolean
}

/** The page's parts that a flight, the airports and a snapshot share. */
interface FakePage {
  modules: Fields
  settings: Fields
  elements: Map<string, Fields>
  faults: Faults
  /** What stands at window.__tc3d, made anew by each load */
  app: Fields
  /** While it is set the app takes no notice of a refresh of its camera, and another airport ends the flight */
  isFlying: boolean
  /** Cuts the flight under way short */
  cancelFlight: () => void
}

/** Stands the camera at the tower of the airport, as the app does when a view changes; not while it flies. */
function placeCamera({ app, modules, isFlying }: FakePage): void {
  const icao = modules.airports.getState().currentAirport?.icao
  if (isFlying || !icao) return
  app.viewer.camera.positionWC = towerOf(icao)
  app.viewer.camera.frustum.fov = (app.stores.viewport.getState().getActiveCameraState().fov * Math.PI) / 180
}

/** Switches to the nearest airport as useAutoAirportSwitch does: over 2 NM from it, and 5 NM nearer than the current. */
function switchAirport({ app, modules, settings }: FakePage): void {
  const { currentAirport, selectAirport } = modules.airports.getState()
  if (!settings.getState().camera.enableAutoAirportSwitch || !currentAirport) return
  if (app.stores.viewport.getState().mainFlight !== null) return
  const away = (icao: string): number => between(app.viewer.camera.positionWC, towerOf(icao)) / NM
  const nearest = Object.keys(PLACES).reduce((best, icao) => (away(icao) < away(best) ? icao : best))
  if (nearest === currentAirport.icao || away(nearest) < 2) return
  if (away(currentAirport.icao) - away(nearest) > 5) selectAirport(nearest)
}

/** The app's lightning, on its own rules for whose report counts; stepped once a frame. */
function createLightning(page: FakePage) {
  let report = NO_STORM_REPORT
  let storm = { active: false, pendingSinceMs: null as number | null }
  const step = (): void => {
    const { precipitation, isDebugOverriding: overridden, currentMetar } = page.app.stores.weather.getState()
    const { latitude, longitude } = page.app.viewer.camera.positionCartographic
    const now = {
      airportIcao: page.modules.airports.getState().currentAirport?.icao ?? null,
      cameraPosition: { lat: (latitude * 180) / Math.PI, lon: (longitude * 180) / Math.PI },
      stationIcao: currentMetar?.icaoId ?? null,
      hasThunderstorm: precipitation.hasThunderstorm,
      write: { precipitation, fetchTimeMs: 0, overridden },
    }
    report = nextStormReport(report, now, performance.now())
    storm = nextStormState(storm, stormInput(report, performance.now()))
    report = steppedReport(report, performance.now())
  }
  const state = () => {
    const { showWeatherEffects, showLightning } = page.settings.getState().weather
    return { stormActive: storm.active, nextInMs: storm.active && showWeatherEffects && showLightning ? 5000 : null }
  }
  return { step, state }
}

/** A flight of the camera: it writes the heading into the active view until it lands. */
function fly(page: FakePage, ms: number, target: Cartesian3, isMain: boolean): void {
  const { app, faults } = page
  const { viewport } = app.stores
  const { camera } = app.viewer
  const { heading } = viewport.getState().getActiveCameraState()
  const from = camera.positionWC
  const start = Date.now()
  page.cancelFlight()
  page.isFlying = true
  if (isMain) viewport.setState({ mainFlight: { kind: 'airport' } })
  const timer = setInterval(() => {
    const left = 1 - Math.min(1, (Date.now() - start) / ms)
    if (left === 0 && !faults.lands) return
    viewport.getState().patchActive({ heading: heading + 40 * left })
    const on = (a: number, b: number): number => b + (a - b) * left
    camera.positionWC = new Cartesian3(on(from.x, target.x), on(from.y, target.y), on(from.z, target.z))
    if (left > 0) return
    clearInterval(timer)
    page.isFlying = false
    camera.frustum.fov = (viewport.getState().getActiveCameraState().fov * Math.PI) / 180
    if (isMain) viewport.setState({ mainFlight: null })
  }, 100)
  page.cancelFlight = () => {
    clearInterval(timer)
    page.isFlying = false
    if (isMain) viewport.setState({ mainFlight: null })
    page.cancelFlight = () => {}
  }
}

/** The airports store; what the app does on a new airport (report, refresh, flight) follows a little later. */
function createAirports(page: FakePage) {
  const { modules } = page
  const { viewport, weather } = page.app.stores
  const selectAirport = (set: (patch: Fields) => void, get: () => Fields, icao: string): void => {
    const before = get().currentAirport
    set({ currentAirport: get().airports.get(icao), isAirportSelectorOpen: false })
    const recent = modules.global.getState().airports.recentAirports.filter((name: string) => name !== icao)
    modules.global.setState({ airports: { recentAirports: [icao, ...recent] } })
    const saved = viewport.getState().airportViewportConfigs[icao] ?? { viewports: [viewOf()], activeViewportId: 'main' }
    viewport.setState({ currentAirportIcao: icao, viewports: saved.viewports, activeViewportId: saved.activeViewportId })
    if (before?.icao === icao) return
    setTimeout(() => {
      weather.setState({ isLoading: true })
      weather.getState().startAutoRefresh(icao)
      page.cancelFlight()
      fly(page, 5000, towerOf(icao), true)
    }, 20)
    setTimeout(() => {
      const report = { currentMetar: { icaoId: 'LIVE', visib: 3 }, fogDensity: 0.2 }
      weather.setState({ isLoading: false, ...report, groundState: snowAt(icao) })
    }, 700)
  }
  return createStore((set, get) => ({
    airports: new Map(Object.keys(PLACES).map((icao) => [icao, { icao, ...PLACES[icao] }])),
    currentAirport: null,
    isAirportSelectorOpen: false,
    towerHeight: 35,
    customTowerPosition: null,
    selectAirport: (icao: string) => selectAirport(set, get, icao),
    deselectAirport: () => {
      set({ currentAirport: null, isAirportSelectorOpen: true })
      viewport.setState({ currentAirportIcao: null })
      setTimeout(() => {
        weather.getState().stopAutoRefresh()
        const { x, y, z } = page.app.viewer.camera.positionWC
        const out = 1 + GLOBE_HEIGHT / Math.hypot(x, y, z)
        fly(page, 3000, new Cartesian3(x * out, y * out, z * out), false)
      }, 20)
    },
  }))
}

/** Loads the page: only the settings and the global settings outlive it. */
function loadPage(page: FakePage): void {
  page.isFlying = false
  const { modules, settings } = page
  const wet = { held: null as number | null }
  const stage = createStore(() => ({ cameraOverride: null, testAircraft: null }))
  const viewport = createViewport()
  modules.global ??= createStore((set, get) => ({
    airports: { recentAirports: ['KOAK'] },
    updateAirports: async (patch: Fields) => set({ airports: { ...get().airports, ...patch } }),
  }))
  modules.stage = stage
  page.app = {
    viewer: createViewer(),
    stores: { viewport, weather: createWeather(), settings, weatherStage: stage, globalSettings: modules.global },
    helpers: {
      visibilityToFogDensity: (miles: number) => 1 / miles,
      cloudCoverage: () => 0.5,
      steadyWetness: (rate: number) => rate,
      groundRainRate: () => 0,
      getTowerPosition: () => ({ longitude: -122.4 }),
      globeViewHeight: GLOBE_HEIGHT,
      EllipsoidTerrainProvider: class {},
    },
    camera: { get: () => viewport.getState().getActiveCameraState(), set: () => {} },
    aircraft: { modelLoads: () => 0, modelPoolReady: () => true, modelRetries: () => [] },
    weatherStage: {
      set: ({ camera, testAircraft }: Fields) => {
        if (camera !== undefined) stage.setState({ cameraOverride: camera })
        if (testAircraft !== undefined) stage.setState({ testAircraft })
      },
    },
    wetGround: {
      hold: (held: number | null) => {
        wet.held = held
      },
      state: () => ({ held: wet.held, drawn: wet.held ?? 0 }),
    },
  }
  const { weather } = page.app.stores
  page.app.groundSnow = {
    hold: (state: unknown) => weather.getState().holdGroundState(state),
    state: () => weather.getState().heldGroundState ?? weather.getState().groundState,
  }
  modules.airports = createAirports(page)
  page.app.stores.airport = modules.airports
  page.app.lightning = createLightning(page)
  viewport.onRefresh(() => setTimeout(() => placeCamera(page), 20))
  vi.stubGlobal('__tc3d', page.app)
}

/** Everything of the app a film run must give back. */
function snapshotOf({ app, modules, settings, elements }: FakePage): Fields {
  const { viewport, weather } = app.stores
  const views = viewport.getState()
  const { x, y, z } = app.viewer.camera.positionWC
  const { isLoading: _isLoading, ...report } = weather.getState()
  const groups = Object.keys(SETTINGS_SETTERS).map((group) => [group, settings.getState()[group]])
  return structuredClone({
    settings: Object.fromEntries(groups),
    weather: Object.fromEntries(Object.entries(report).filter(([, value]) => typeof value !== 'function')),
    saved: viewport.persist.getOptions().partialize(views),
    live: [views.viewports, views.activeViewportId, views.mainFlight],
    hold: modules.stage.getState(),
    wetness: app.wetGround.state().held,
    airport: modules.airports.getState().currentAirport?.icao ?? null,
    selector: modules.airports.getState().isAirportSelectorOpen,
    recent: modules.global.getState().airports.recentAirports,
    animates: app.viewer.clock.shouldAnimate,
    fov: app.viewer.camera.frustum.fov.toFixed(6),
    place: [Math.round(x), Math.round(y), Math.round(z)],
    left: [...elements.keys(), ...['__film', '__stills'].filter((name) => name in globalThis)],
    listeners: app.viewer.scene.preRender.count(),
  })
}

/** Puts a document on the global object that keeps the elements added to it. */
function stubDocument(elements: Map<string, Fields>): void {
  const append = (made: Fields): void => {
    elements.set(made.id, made)
  }
  const createElement = (): Fields => {
    const made: Fields = { id: '', style: {}, remove: () => elements.delete(made.id) }
    return made
  }
  const getElementById = (id: string): Fields | null => elements.get(id) ?? null
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('document', { getElementById, createElement, head: { append }, documentElement: { append } })
}

/** The app page the film script runs in, drawing frames on the test's fake timers. */
export function createFakeApp(modules: Fields) {
  const faults: Faults = { lands: true, draws: true }
  const page: FakePage = { modules, settings: createSettings(), elements: new Map(), faults, app: {}, isFlying: false, cancelFlight: () => {} }
  stubDocument(page.elements)
  loadPage(page)
  setInterval(() => {
    if (!faults.draws) return
    page.app.viewer.scene.preRender.raise()
    page.app.viewer.scene.postRender.raise()
    page.app.lightning.step()
  }, 20)
  setInterval(() => switchAirport(page), 500)
  return {
    faults,
    elements: page.elements,
    settings: page.settings,
    get app() {
      return page.app
    },
    airports: () => modules.airports.getState(),
    place: () => placeCamera(page),
    /** Loads the page anew: the saved views are read back, with no airport picked. */
    reload: () => {
      const { viewport } = page.app.stores
      const saved = viewport.persist.getOptions().partialize(viewport.getState())
      Reflect.deleteProperty(globalThis, '__film')
      Reflect.deleteProperty(globalThis, '__stills')
      page.elements.clear()
      loadPage(page)
      page.app.stores.viewport.setState({ ...saved, currentAirportIcao: null })
    },
    snapshot: () => snapshotOf(page),
  }
}

export type FakeApp = ReturnType<typeof createFakeApp>

/** Runs the fake clock until a promise has settled, and gives its result or throws its error. */
export async function finish<T>(work: Promise<T>, maxMs = 400000): Promise<T> {
  let isDone = false
  const watched = work.finally(() => {
    isDone = true
  })
  watched.catch(() => {})
  for (let passed = 0; !isDone; passed += 100) {
    if (passed > maxMs) throw new Error('hung: the work did not end on the fake clock')
    await vi.advanceTimersByTimeAsync(100)
  }
  return watched
}
