import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sharedInterpolatedStates } from '@/hooks/interpolation/frameState'
import { WEATHER_STAGE_NAME } from '@/hooks/weather/createWeatherStage'
import { registerRainShare } from '@/hooks/weather/rainShare'
import { useAirportStore } from '@/stores/airportStore'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { useViewportStore } from '@/stores/viewportStore'
import { useWeatherStore } from '@/stores/weatherStore'
import type { Airport, PrecipitationState } from '@/types'
import type { InterpolatedAircraftState } from '@/types/vatsim'
import { browserName, readPerformanceFacts } from '@/utils/performanceFacts'
import { performanceMonitor } from '@/utils/performanceMonitor'
import { detailLines, reportText } from '@/utils/performanceReport'

const EDGE_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36 Edg/150.0.0.0'

const RAIN: PrecipitationState = {
  ...useWeatherStore.getInitialState().precipitation,
  active: true,
  types: [{ type: 'rain', intensity: 'moderate', code: 'RA' }],
}

/** A viewer whose weather stage draws the given number of cloud layers */
function fakeViewer(cloudLayers: number, surface: object | undefined = { _tileReplacementQueue: { count: 6180 } }) {
  const clouds = { name: 'clouds', uniforms: {}, _actualUniforms: { u_layerCount: () => cloudLayers } }
  const stage = { name: WEATHER_STAGE_NAME, enabled: true, length: 1, get: () => clouds }
  return {
    isDestroyed: () => false,
    camera: { positionCartographic: { height: 70 }, frustum: { fov: Math.PI / 3 } },
    shadows: true,
    scene: {
      drawingBufferWidth: 2048,
      drawingBufferHeight: 1112,
      globe: { tileCacheSize: 2000, getHeight: () => 6, _surface: surface },
      postProcessStages: { length: 1, get: () => stage },
    },
  } as unknown as Parameters<typeof performanceMonitor.setViewer>[0]
}

beforeEach(() => {
  vi.stubGlobal('APP_VERSION', '0.4.0-alpha')
  vi.stubGlobal('window', { devicePixelRatio: 1.25, __TAURI__: {} })
  vi.stubGlobal('navigator', { userAgent: EDGE_AGENT })
  vi.stubGlobal('performance', { now: () => 0 })
  useAirportStore.setState({ currentAirport: { icao: 'KSFO' } as Airport })
  useSettingsStore.setState(useSettingsStore.getInitialState(), true)
  useWeatherStore.setState({ precipitation: RAIN })
  performanceMonitor.reset()
})

afterEach(() => {
  performanceMonitor.setViewer(null)
  sharedInterpolatedStates.clear()
  useAirportStore.setState(useAirportStore.getInitialState(), true)
  useSettingsStore.setState(useSettingsStore.getInitialState(), true)
  useGlobalSettingsStore.setState(useGlobalSettingsStore.getInitialState(), true)
  useViewportStore.setState(useViewportStore.getInitialState(), true)
  useWeatherStore.setState(useWeatherStore.getInitialState(), true)
  vi.unstubAllGlobals()
})

describe('the browser', () => {
  const agent = (rest: string) => ({ userAgent: `Mozilla/5.0 AppleWebKit/605.1.15 (KHTML, like Gecko) ${rest}` })
  const brands = [
    { brand: 'Not A Brand', version: '99' },
    { brand: 'Chromium', version: '150' },
    { brand: 'Microsoft Edge', version: '150' },
  ]

  it.each([
    ['Edge 150', { userAgent: 'Chrome/1.0', userAgentData: { brands } }],
    ['Edge 150', { userAgent: EDGE_AGENT }],
    ['Chrome 149', agent('Chrome/149.0.0.0 Safari/537.36')],
    ['Firefox 151', { userAgent: 'Mozilla/5.0 (X11; rv:151.0) Gecko/20100101 Firefox/151.0' }],
    ['Safari 26', agent('Version/26.1 Mobile/15E148 Safari/604.1')],
    [null, { userAgent: 'curl' }],
  ])('is %s', (name, browser) => {
    expect(browserName(browser)).toBe(name)
  })
})

describe('the facts', () => {
  it('come from the viewer, the stores and the browser', () => {
    vi.stubGlobal('performance', { now: () => 0, memory: { usedJSHeapSize: 3, jsHeapSizeLimit: 4 } })
    performanceMonitor.setViewer(fakeViewer(2))
    expect(readPerformanceFacts()).toMatchObject({
      version: '0.4.0-alpha',
      app: 'desktop app',
      browser: 'Edge 150',
      views: 1,
      drawnSize: { width: 2048, height: 1112 },
      displayScalePercent: 125,
      airport: 'KSFO',
      cameraHeightM: 64,
      effects: { clouds: true, rain: true, snow: false },
      pageMemory: { usedBytes: 3, limitBytes: 4 },
      mapTiles: { held: 6180, limit: 20_000 },
    })
  })

  it('tell the weather that is drawn, not the weather reported', () => {
    performanceMonitor.setViewer(fakeViewer(0))
    expect(readPerformanceFacts().effects).toMatchObject({ clouds: false, rain: true })
    const { weather } = useSettingsStore.getState()
    useSettingsStore.setState({ weather: { ...weather, showPrecipitation: false } })
    expect(readPerformanceFacts().effects).toMatchObject({ rain: false, snow: false })
  })

  it('give the field of view that is drawn, not the one stored', () => {
    const viewer = fakeViewer(0)
    Object.assign(viewer!.camera.frustum, { fov: (15 * Math.PI) / 180 })
    performanceMonitor.setViewer(viewer)
    expect(useViewportStore.getState().viewports[0].cameraState.fov).toBe(60)
    expect(readPerformanceFacts().fovDeg).toBe(15)
    performanceMonitor.setViewer(null)
    expect(readPerformanceFacts().fovDeg).toBeNull()
  })

  it('tell the shadows that are drawn, not the setting', () => {
    const { graphics } = useSettingsStore.getState()
    useSettingsStore.setState({ graphics: { ...graphics, enableShadows: true } })
    const viewer = fakeViewer(0)
    Object.assign(viewer!, { shadows: false })
    performanceMonitor.setViewer(viewer)
    expect(readPerformanceFacts().effects.shadows).toBe(false)
    performanceMonitor.setViewer(null)
    expect(readPerformanceFacts().effects.shadows).toBeNull()
  })

  it('leave the rain share unread when no rain or snow is reported, since reading it moves where the rain ends', () => {
    const viewer = fakeViewer(1)
    const read = vi.fn(() => 1)
    const unregister = registerRainShare(viewer!, read)
    useWeatherStore.setState({ precipitation: useWeatherStore.getInitialState().precipitation })
    performanceMonitor.setViewer(viewer)
    expect(readPerformanceFacts().effects).toMatchObject({ rain: false, snow: false })
    expect(read).not.toHaveBeenCalled()
    unregister()
  })

  it('are left out without a viewer, an airport, a memory reading or the count of tiles', () => {
    useAirportStore.setState({ currentAirport: null })
    const missing = { airport: null, pageMemory: null, mapTiles: null }
    expect(readPerformanceFacts()).toMatchObject({ ...missing, drawnSize: null, cameraHeightM: null, models: null })
    expect(detailLines(readPerformanceFacts()).map(({ title }) => title)).toEqual(['Setup', 'Scene', 'Settings'])
    performanceMonitor.setViewer(fakeViewer(0, {}))
    expect(readPerformanceFacts().mapTiles).toBeNull()
  })

  it('hold no token, path, host or callsign', () => {
    const secrets = ['eyJtoken', 'C:\\Users\\someone', 'tower-pc.local', 'UAL123']
    const [token, path, host, callsign] = secrets
    const state = useGlobalSettingsStore.getState()
    useGlobalSettingsStore.setState({
      cesiumIonToken: token,
      msfsModels: { ...state.msfsModels, sourcePath: path, outputPath: path } as typeof state.msfsModels,
    })
    vi.stubGlobal('window', { devicePixelRatio: 1, location: { origin: `http://${host}:8765`, hostname: host } })
    sharedInterpolatedStates.set(callsign, { callsign } as InterpolatedAircraftState)
    const [main] = useViewportStore.getState().viewports
    useViewportStore.setState({
      viewports: [{ ...main, label: callsign, cameraState: { ...main.cameraState, followingCallsign: callsign } }],
    })
    performanceMonitor.setViewer(fakeViewer(1))

    const facts = readPerformanceFacts()
    expect(facts).toMatchObject({ app: 'remote browser', aircraft: 1 })
    const text = reportText({ facts, timings: performanceMonitor.getTimingSummary(), counts: null, at: new Date(0) })
    for (const secret of secrets) expect(text + JSON.stringify(detailLines(facts))).not.toContain(secret)
  })
})
