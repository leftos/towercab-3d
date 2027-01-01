import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * Drives `useInsetStoreSync` without a DOM: react's hooks are replaced by a minimal renderer
 * that keeps refs and effect deps by call order and runs the queued effects after each render.
 */
const hookState = vi.hoisted(() => {
  interface Slot {
    deps?: unknown[]
    cleanup?: (() => void) | undefined
    ref?: { current: unknown }
  }
  const slots: Slot[] = []
  let effects: Array<() => void> = []
  let index = 0
  const depsChanged = (a: unknown[] | undefined, b: unknown[] | undefined) =>
    !a || !b || a.length !== b.length || a.some((value, i) => !Object.is(value, b[i]))
  const slot = (): Slot => {
    if (!slots[index]) slots[index] = {}
    return slots[index++]
  }
  return {
    begin() {
      index = 0
      effects = []
    },
    runEffects() {
      const queued = effects.splice(0)
      for (const run of queued) run()
    },
    reset() {
      slots.length = 0
      index = 0
      effects = []
    },
    unmount() {
      for (const target of slots) {
        target.cleanup?.()
        target.cleanup = undefined
      }
    },
    useRef<T>(initial: T): { current: T } {
      const target = slot()
      if (!target.ref) target.ref = { current: initial }
      return target.ref as { current: T }
    },
    useEffect(fn: () => (() => void) | undefined, deps?: unknown[]) {
      const target = slot()
      if (!depsChanged(target.deps, deps)) return
      target.deps = deps
      effects.push(() => {
        target.cleanup?.()
        target.cleanup = fn() ?? undefined
      })
    },
  }
})

vi.mock('react', () => {
  const api = {
    useRef: <T>(initial: T) => hookState.useRef(initial),
    useEffect: (fn: () => (() => void) | undefined, deps?: unknown[]) => hookState.useEffect(fn, deps),
  }
  return { ...api, default: api }
})

import { useInsetStoreSync } from '@/hooks/useInsetStoreSync'
import { useAirportStore } from '@/stores/airportStore'
import { useWeatherStore } from '@/stores/weatherStore'
import type { PrecipitationState } from '@/types'
import type { View3dPosition } from '@/types/mod'
import type { SerializedAirport, SerializedWeather } from '@/types/shared-worker'
import { applyPositionOffsets, type GeoPosition, type PositionOffset } from '@/utils/cameraGeometry'
import { serializedWeather } from '@/utils/serializedWeather'
import { getTowerPosition, resolveCameraPoint } from '@/utils/towerHeight'

await import('@/stores/vnasStore')
const { settingsSharedWorkerService } = await import('@/services/SettingsSharedWorkerService')
const { useViewportStore } = await import('@/stores/viewportStore')

const WIND = { direction: 270, speed: 25, gustSpeed: null, isVariable: false }
const WEATHER = {
  fogDensity: 0.001,
  visibility: 6,
  skyObscured: false,
  obscuration: 'haze' as const,
  cloudLayers: [{ altitude: 1000, coverage: 0.6875, type: 'BKN', convective: 'CB' as const }],
  wind: WIND,
  precipitation: { active: false, types: [], hasThunderstorm: false, blowingSnow: null },
  groundState: null,
}

const SNOW = { stationIcao: 'KJFK', waterMm: 4.8, depthMm: 45.7, isLoose: true, wetness: 0, standingMm: 0 }

const DRY_PRECIPITATION: PrecipitationState = { active: false, types: [], hasThunderstorm: false, blowingSnow: null }

const LIGHT_RAIN: PrecipitationState = {
  active: true,
  types: [{ type: 'rain', intensity: 'light', code: '-RA' }],
  hasThunderstorm: false,
  blowingSnow: null,
}

const HEAVY_RAIN: PrecipitationState = {
  active: true,
  types: [{ type: 'rain', intensity: 'heavy', code: '+RA' }],
  hasThunderstorm: false,
  blowingSnow: null,
}

const SERIALIZED_AIRPORT = {
  icao: 'KSFO',
  name: 'San Francisco International',
  latitude: 37.6189,
  longitude: -122.375,
  elevation: 4,
  towerHeight: 67,
  tz: 'America/Los_Angeles',
  scenery: null,
}

afterEach(() => {
  hookState.unmount()
  hookState.reset()
  useAirportStore.setState({ currentAirport: null, customTowerPosition: null })
  useWeatherStore.setState({
    wind: { direction: 0, speed: 0, gustSpeed: null, isVariable: false },
    precipitation: DRY_PRECIPITATION,
    groundState: null,
  })
  vi.unstubAllGlobals()
})

/** Renders the hook once with a weather payload */
function syncWeather(weather: SerializedWeather): void {
  hookState.begin()
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer above, one render per call
  useInsetStoreSync({ settings: null, weather, cesiumToken: null, imagery: null, airport: null })
  hookState.runEffects()
}

describe('the blowing snow an inset gets', () => {
  it('is what the main window serialises, when nothing else of the precipitation differs', () => {
    const payload = serializedWeather({
      fogDensity: 0.001,
      currentMetar: null,
      cloudLayers: [],
      wind: WIND,
      precipitation: { ...DRY_PRECIPITATION, blowingSnow: 'blowing' },
      groundState: null,
      heldGroundState: null,
    })

    syncWeather(payload)

    expect(useWeatherStore.getState().precipitation.blowingSnow).toBe('blowing')
  })

  it('is null for a payload whose precipitation lacks the field', () => {
    const { blowingSnow: _blowingSnow, ...legacy } = DRY_PRECIPITATION

    syncWeather({ ...WEATHER, precipitation: legacy } as unknown as SerializedWeather)

    expect(useWeatherStore.getState().precipitation.blowingSnow).toBeNull()
  })
})

describe('the ground state an inset gets', () => {
  const groundState = () => useWeatherStore.getState().groundState

  it('is the one the payload carries, and null once a payload carries none', () => {
    syncWeather({ ...WEATHER, groundState: SNOW })
    expect(groundState()).toEqual(SNOW)

    syncWeather({ ...WEATHER, groundState: null })
    expect(groundState()).toBeNull()
  })

  it('is null for a payload without the field', () => {
    const { groundState: _groundState, ...legacy } = WEATHER
    useWeatherStore.setState({ groundState: SNOW })

    syncWeather(legacy as unknown as SerializedWeather)

    expect(groundState()).toBeNull()
  })

  it.each([
    ['stationIcao', 'KDEN'],
    ['waterMm', 5],
    ['depthMm', 50],
    ['isLoose', false],
    ['wetness', 0.5],
    ['standingMm', 1],
  ])('stays the same object while every field is equal, and is replaced by another %s', (field, value) => {
    syncWeather({ ...WEATHER, groundState: SNOW })
    const kept = groundState()
    syncWeather({ ...WEATHER, groundState: { ...SNOW } })
    expect(groundState()).toBe(kept)

    syncWeather({ ...WEATHER, groundState: { ...SNOW, [field]: value } })
    expect(groundState()).toEqual({ ...SNOW, [field]: value })
  })

  it('comes to an inset that opens after the main window sent it', async () => {
    const scope = { onconnect: null as ((event: { ports: unknown[] }) => void) | null }
    vi.stubGlobal('self', scope)
    vi.spyOn(console, 'log').mockImplementation(() => {})
    // The worker is no module to TypeScript, which refuses a plain import of it
    await vi.importActual('@/workers/shared-data.worker')
    const connect = () => {
      const received: { type: string; payload: unknown }[] = []
      const port = {
        start: () => {},
        postMessage: (message: { type: string; payload: unknown }) => received.push(structuredClone(message)),
        onmessage: null as ((event: { data: unknown }) => void) | null,
      }
      scope.onconnect?.({ ports: [port] })
      return { received, send: (data: unknown) => port.onmessage?.({ data }) }
    }
    const payload = serializedWeather({ ...useWeatherStore.getState(), groundState: SNOW, heldGroundState: null })
    connect().send({ type: 'weather-update', payload, source: 'main' })

    const inset = connect()
    inset.send({ type: 'register-inset', viewportId: 'inset-1', source: 'inset' })
    syncWeather(inset.received.find(({ type }) => type === 'weather-update')?.payload as SerializedWeather)

    expect(groundState()).toEqual(SNOW)
    vi.mocked(console.log).mockRestore()
  })
})

describe('useInsetStoreSync', () => {
  it("carries the airport's time zone to an inset", () => {
    hookState.begin()
    useInsetStoreSync({ settings: null, weather: null, cesiumToken: null, imagery: null, airport: SERIALIZED_AIRPORT })
    hookState.runEffects()

    expect(useAirportStore.getState().currentAirport?.tz).toBe('America/Los_Angeles')
  })

  it('puts the wind the main window sends into the inset weather store', () => {
    hookState.begin()
    useInsetStoreSync({ settings: null, weather: WEATHER, cesiumToken: null, imagery: null, airport: null })
    hookState.runEffects()

    expect(useWeatherStore.getState().wind).toEqual(WIND)
  })

  it("puts the METAR's obscuration into the inset's minimal METAR", () => {
    hookState.begin()
    useInsetStoreSync({ settings: null, weather: WEATHER, cesiumToken: null, imagery: null, airport: null })
    hookState.runEffects()

    expect(useWeatherStore.getState().currentMetar?.obscuration).toBe('haze')
  })

  it('puts the cloud layers and their convective suffixes into the inset weather store', () => {
    hookState.begin()
    useInsetStoreSync({ settings: null, weather: WEATHER, cesiumToken: null, imagery: null, airport: null })
    hookState.runEffects()

    expect(useWeatherStore.getState().cloudLayers).toEqual([
      { altitude: 1000, coverage: 0.6875, type: 'BKN', convective: 'CB' },
    ])
  })

  it('puts the heavy rain a payload carries into the inset weather store', () => {
    hookState.begin()
    useInsetStoreSync({
      settings: null,
      weather: { ...WEATHER, precipitation: HEAVY_RAIN },
      cesiumToken: null,
      imagery: null,
      airport: null,
    })
    hookState.runEffects()

    const precipitation = useWeatherStore.getState().precipitation
    expect(precipitation.active).toBe(true)
    expect(precipitation.types.map((t) => t.type)).toEqual(['rain'])
    expect(precipitation.types[0].intensity).toBe('heavy')
  })

  it("keeps the store's precipitation object when a payload carries an equal value", () => {
    hookState.begin()
    useInsetStoreSync({
      settings: null,
      weather: { ...WEATHER, precipitation: HEAVY_RAIN },
      cesiumToken: null,
      imagery: null,
      airport: null,
    })
    hookState.runEffects()
    const kept = useWeatherStore.getState().precipitation

    hookState.begin()
    useInsetStoreSync({
      settings: null,
      weather: { ...WEATHER, precipitation: { ...HEAVY_RAIN, types: [{ ...HEAVY_RAIN.types[0] }] } },
      cesiumToken: null,
      imagery: null,
      airport: null,
    })
    hookState.runEffects()

    expect(useWeatherStore.getState().precipitation).toBe(kept)
  })

  it('clears the inset precipitation when a payload carries no rain', () => {
    hookState.begin()
    useInsetStoreSync({
      settings: null,
      weather: { ...WEATHER, precipitation: HEAVY_RAIN },
      cesiumToken: null,
      imagery: null,
      airport: null,
    })
    hookState.runEffects()
    expect(useWeatherStore.getState().precipitation.active).toBe(true)

    hookState.begin()
    useInsetStoreSync({
      settings: null,
      weather: { ...WEATHER, precipitation: DRY_PRECIPITATION },
      cesiumToken: null,
      imagery: null,
      airport: null,
    })
    hookState.runEffects()

    const precipitation = useWeatherStore.getState().precipitation
    expect(precipitation.active).toBe(false)
    expect(precipitation.types).toEqual([])
  })

  it('replaces light rain with heavy rain when a payload strengthens it', () => {
    hookState.begin()
    useInsetStoreSync({
      settings: null,
      weather: { ...WEATHER, precipitation: LIGHT_RAIN },
      cesiumToken: null,
      imagery: null,
      airport: null,
    })
    hookState.runEffects()
    expect(useWeatherStore.getState().precipitation.types[0].intensity).toBe('light')

    hookState.begin()
    useInsetStoreSync({
      settings: null,
      weather: { ...WEATHER, precipitation: HEAVY_RAIN },
      cesiumToken: null,
      imagery: null,
      airport: null,
    })
    hookState.runEffects()

    const precipitation = useWeatherStore.getState().precipitation
    expect(precipitation).toBe(HEAVY_RAIN)
    expect(precipitation.types[0].intensity).toBe('heavy')
  })

  it('treats a payload without precipitation as dry when the worker replays weather cached by an older build', () => {
    const legacy: Partial<typeof WEATHER> = { ...WEATHER }
    delete legacy.precipitation
    const payload = legacy as unknown as SerializedWeather
    useWeatherStore.setState({ precipitation: HEAVY_RAIN })

    hookState.begin()
    useInsetStoreSync({ settings: null, weather: payload, cesiumToken: null, imagery: null, airport: null })
    expect(() => hookState.runEffects()).not.toThrow()

    expect(useWeatherStore.getState().currentMetar?.visib).toBe(WEATHER.visibility)
    expect(useWeatherStore.getState().precipitation).toEqual(DRY_PRECIPITATION)
  })

  it('sends the wind, obscuration and convective cloud layers with the weather message to insets', () => {
    const posted: Array<{
      type: string
      payload?: { wind?: unknown; obscuration?: unknown; cloudLayers?: unknown }
    }> = []
    vi.stubGlobal(
      'SharedWorker',
      class {
        port = {
          start: () => {},
          postMessage: (message: {
            type: string
            payload?: { wind?: unknown; obscuration?: unknown; cloudLayers?: unknown }
          }) => posted.push(message),
        }
        onerror: unknown = null
      },
    )
    const main = useViewportStore.getState().viewports[0]
    useViewportStore.setState({ viewports: [main, { ...main, id: 'inset-1' }] })
    settingsSharedWorkerService.initialize()
    useWeatherStore.setState({
      wind: WIND,
      fogDensity: 0.002,
      cloudLayers: [{ altitude: 3000, coverage: 0.6875, type: 'BKN', convective: 'TCU' }],
      currentMetar: {
        icaoId: 'KSFO',
        visib: 6,
        skyObscured: false,
        obscuration: 'smoke',
        clouds: [],
        fltCat: 'MVFR',
        obsTime: 0,
        rawOb: '',
        precipitation: [],
        hasThunderstorm: false,
        blowingSnow: null,
        wind: WIND,
      },
    })
    const weatherMessage = posted.findLast((message) => message.type === 'weather-update')
    expect(weatherMessage?.payload?.wind).toEqual(WIND)
    expect(weatherMessage?.payload?.obscuration).toBe('smoke')
    expect(weatherMessage?.payload?.cloudLayers).toEqual([
      { altitude: 3000, coverage: 0.6875, type: 'BKN', convective: 'TCU' },
    ])
    useViewportStore.setState({ viewports: [main] })
    useWeatherStore.setState({ cloudLayers: [] })
  })
})

describe('the tower an inset gets from the main window', () => {
  const EYE = { lat: 45.803738, lon: -108.539728, height: 7.9 }
  const ORIGIN = { lat: 45.803755555555554, lon: -108.5397611111111, height: 40.2 }
  const AIRPORT = {
    icao: 'KBIL',
    iata: '',
    name: 'KBIL',
    city: '',
    state: '',
    country: '',
    lat: 45.8077,
    lon: -108.5429,
    elevation: 3581,
    tz: '',
  }

  /** The service's private serializer, so the test needs no SharedWorker */
  const mainWindow = settingsSharedWorkerService as unknown as { serializeAirport(): SerializedAirport | null }

  /** Sends the main window's airport through the message and gives the inset's camera point back */
  function insetPoint(customTowerPosition: View3dPosition, offset: PositionOffset): GeoPosition {
    useAirportStore.setState({ currentAirport: AIRPORT, towerHeight: customTowerPosition.height, customTowerPosition })
    const airport = mainWindow.serializeAirport()
    useAirportStore.setState({ currentAirport: null, towerHeight: 35, customTowerPosition: null })

    hookState.begin()
    // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer above, one render per call
    useInsetStoreSync({ settings: null, weather: null, cesiumToken: null, imagery: null, airport })
    hookState.runEffects()

    const { currentAirport, towerHeight, customTowerPosition: position } = useAirportStore.getState()
    if (!currentAirport) throw new Error('the inset got no airport')
    return resolveCameraPoint({ airport: currentAirport, towerHeight, position }, offset)
  }

  it("puts an untouched inset over the centre of the airport at the view origin's height", () => {
    const point = insetPoint({ ...EYE, viewOrigin: ORIGIN }, { x: 0, y: 0, z: 0 })

    expect(point).toEqual(getTowerPosition(AIRPORT, ORIGIN.height))
  })

  it("keeps an inset above ground where the measured eye is below the airport's height, as at KSCH", () => {
    const ksch = { ...EYE, height: -4.4, viewOrigin: { ...ORIGIN, height: 18.9 } }

    expect(insetPoint(ksch, { x: 0, y: 0, z: 0 })).toEqual(getTowerPosition(AIRPORT, 18.9))
  })

  it('puts a saved inset where it was saved', () => {
    const saved = { x: 12, y: -7, z: -3 }
    const point = insetPoint({ ...EYE, viewOrigin: ORIGIN }, saved)

    expect(point).toEqual(applyPositionOffsets(getTowerPosition(AIRPORT, ORIGIN.height), saved))
  })

  it('gives an inset no tower point at an airport without a view origin', () => {
    const saved = { x: 12, y: -7, z: -3 }

    expect(insetPoint(EYE, saved)).toEqual(applyPositionOffsets(getTowerPosition(AIRPORT, EYE.height), saved))
    expect(useAirportStore.getState().customTowerPosition).toBeNull()
  })
})
