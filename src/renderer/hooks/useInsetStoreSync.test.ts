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
}

const SERIALIZED_AIRPORT = {
  icao: 'KSFO',
  name: 'San Francisco International',
  latitude: 37.6189,
  longitude: -122.375,
  elevation: 4,
  towerHeight: 67,
  tz: 'America/Los_Angeles',
}

afterEach(() => {
  hookState.unmount()
  hookState.reset()
  useAirportStore.setState({ currentAirport: null })
  useWeatherStore.setState({ wind: { direction: 0, speed: 0, gustSpeed: null, isVariable: false } })
  vi.unstubAllGlobals()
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
