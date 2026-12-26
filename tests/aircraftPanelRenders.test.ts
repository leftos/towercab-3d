import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { InterpolatedAircraftState } from '@/types/vatsim'

vi.hoisted(() => {
  const items = new Map<string, string>()
  const storage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value)
    },
    removeItem: (key: string) => {
      items.delete(key)
    },
  }
  // zustand's persist middleware looks its storage up at window.localStorage when the store is created
  globalThis.window = { localStorage: storage, location: { search: '' } } as unknown as Window & typeof globalThis
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })
})

const recording = vi.hoisted(() => ({
  selectors: [] as unknown[],
}))

vi.mock('@/stores/viewportStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/stores/viewportStore')>()
  const store = actual.useViewportStore
  type State = ReturnType<typeof store.getState>
  type Selector = (state: State) => unknown

  const hook = (selector?: Selector): unknown => {
    recording.selectors.push(selector)
    if (typeof selector !== 'function') return store.getState()
    return selector(store.getState())
  }
  const wrapped = Object.assign(hook, {
    getState: store.getState,
    setState: store.setState,
    subscribe: store.subscribe,
    getInitialState: store.getInitialState,
  })
  return { ...actual, useViewportStore: wrapped }
})

vi.mock('@/services/ModService', () => ({
  modService: { getTowerModel: () => undefined, get3dPosition: () => undefined, get2dPosition: () => undefined },
  getCameraPositionFromManifest: () => null,
}))

vi.mock('@/services/GeoidService', () => ({
  geoidService: { ellipsoidalToMsl: (_lat: number, _lon: number, msl: number) => msl },
}))

vi.mock('@/utils/tauriApi', () => ({
  isTauri: () => false,
  isInsetContext: () => false,
  pageStorage: () => window.localStorage,
}))

vi.mock('@/stores/globalSettingsStore', () => {
  const state = {
    display: { labelVisibilityDistance: 10, showGroundTraffic: true, showAirborneTraffic: true },
  }
  const hook = (selector: (snapshot: typeof state) => unknown) => selector(state)
  return {
    useGlobalSettingsStore: Object.assign(hook, {
      getState: () => ({ initialized: false, setViewports: async () => {} }),
      subscribe: () => () => {},
    }),
  }
})

vi.mock('@/stores/settingsStore', () => {
  const state = {
    ui: {
      showAircraftPanel: true,
      aircraftPanelWidth: 300,
      aircraftPanelHeight: 0,
      aircraftPanelDockSide: 'right',
      aircraftPanelEdgeDocked: false,
      aircraftPanelPosition: undefined,
    },
    weather: { showWeatherEffects: true, showClouds: true },
    aircraft: { pinFollowedAircraftToTop: true, maxAircraftDisplay: 100 },
    updateUISettings: () => {},
  }
  const hook = (selector: (snapshot: typeof state) => unknown) => selector(state)
  return { useSettingsStore: Object.assign(hook, { getState: () => state }) }
})

vi.mock('@/stores/airportStore', () => {
  const state = { currentAirport: null, towerHeight: 30, customTowerPosition: null }
  const hook = (selector: (snapshot: typeof state) => unknown) => selector(state)
  return { useAirportStore: Object.assign(hook, { getState: () => state }) }
})

vi.mock('@/stores/aircraftFilterStore', () => {
  const state = {
    searchQuery: '',
    filterAirportTraffic: false,
    filterWeatherVisibility: false,
    setSearchQuery: () => {},
    setFilterAirportTraffic: () => {},
    setFilterWeatherVisibility: () => {},
  }
  const hook = (selector: (snapshot: typeof state) => unknown) => selector(state)
  return { useAircraftFilterStore: Object.assign(hook, { getState: () => state }) }
})

vi.mock('@/stores/runwayStore', () => {
  const state = { getRunwaysWithCoordinates: () => [], isLoaded: false }
  const hook = (selector: (snapshot: typeof state) => unknown) => selector(state)
  return { useRunwayStore: Object.assign(hook, { getState: () => state }) }
})

vi.mock('@/stores/vnasStore', () => {
  const state = { status: { state: 'disconnected' } }
  const hook = (selector: (snapshot: typeof state) => unknown) => selector(state)
  return { useVnasStore: Object.assign(hook, { getState: () => state }) }
})

vi.mock('@/stores/weatherStore', () => {
  const state = { cloudLayers: [] }
  const hook = (selector: (snapshot: typeof state) => unknown) => selector(state)
  return { useWeatherStore: Object.assign(hook, { getState: () => state }) }
})

vi.mock('@/stores/vatsimStore', () => ({
  useVatsimStore: { getState: () => ({ allPilots: [], setReferencePosition: () => {} }) },
}))

vi.mock('@/hooks/useAircraftInterpolation', () => ({
  useAircraftInterpolation: () => new Map(),
}))

import AircraftPanel from '@/components/UI/AircraftPanel'
import { useAircraftFiltering } from '@/hooks/useAircraftFiltering'
import { createDefaultCameraState, createMainViewport } from '@/stores/viewport/viewportHelpers'
import { useViewportStore } from '@/stores/viewportStore'
import type { Viewport } from '@/types'

type ViewportState = ReturnType<typeof useViewportStore.getState>
type Selector = (state: ViewportState) => unknown

const EMPTY_AIRCRAFT = new Map<string, InterpolatedAircraftState>()
const INSET_ID = 'inset-1'

function buildState(): void {
  const main = createMainViewport()
  const mainViewport: Viewport = {
    ...main,
    cameraState: { ...main.cameraState, followingCallsign: 'MAIN1' },
  }
  const inset: Viewport = {
    ...createMainViewport(),
    id: INSET_ID,
    cameraState: {
      ...createDefaultCameraState(),
      followingCallsign: 'UAL1',
      followMode: 'orbit',
      viewMode: 'topdown',
      positionOffsetX: 10,
      positionOffsetY: 20,
      positionOffsetZ: 30,
    },
  }
  useViewportStore.setState({
    viewports: [mainViewport, inset],
    activeViewportId: mainViewport.id,
    currentAirportIcao: null,
    airportViewportConfigs: {},
  })
}

function cameraStateOf(id: string) {
  return useViewportStore.getState().viewports.find((viewport) => viewport.id === id)?.cameraState
}

function assertSelectors(): Selector[] {
  const selectors = recording.selectors
  expect(selectors.length).toBeGreaterThan(0)
  for (const selector of selectors) {
    expect(typeof selector).toBe('function')
    expect((selector as Selector).length).toBeGreaterThanOrEqual(1)
  }
  return selectors as Selector[]
}

function valuesOf(selectors: Selector[], state: ViewportState): unknown[] {
  return selectors.map((selector) => {
    const value = selector(state)
    expect(value).not.toBe(state)
    return value
  })
}

function snapshot(selectors: Selector[]): unknown[] {
  return valuesOf(selectors, useViewportStore.getState())
}

function expectUnchanged(selectors: Selector[], change: () => void): void {
  const before = snapshot(selectors)
  change()
  const after = snapshot(selectors)
  after.forEach((value, index) => {
    expect(Object.is(value, before[index]), `selector ${index} changed`).toBe(true)
  })
}

function expectChanged(selectors: Selector[], change: () => void): void {
  const before = snapshot(selectors)
  change()
  const after = snapshot(selectors)
  expect(after.some((value, index) => !Object.is(value, before[index]))).toBe(true)
}

function renderPanel(): Selector[] {
  recording.selectors.length = 0
  renderToStaticMarkup(createElement(AircraftPanel))
  return assertSelectors()
}

function FilterProbe({ viewportId }: { viewportId: string }) {
  useAircraftFiltering(EMPTY_AIRCRAFT, { viewportId })
  return null
}

function renderFilter(viewportId: string): Selector[] {
  recording.selectors.length = 0
  renderToStaticMarkup(createElement(FilterProbe, { viewportId }))
  return assertSelectors()
}

beforeEach(() => {
  recording.selectors.length = 0
  buildState()
})

describe('AircraftPanel viewport subscriptions', () => {
  it('records only selectors that return the same value after heading, pitch and FOV writes', () => {
    const selectors = renderPanel()

    expectUnchanged(selectors, () => {
      useViewportStore.getState().setHeading(123)
      expect(cameraStateOf('main')?.heading).toBe(123)
    })
    expectUnchanged(selectors, () => {
      useViewportStore.getState().setPitch(-25)
      expect(cameraStateOf('main')?.pitch).toBe(-25)
    })
    expectUnchanged(selectors, () => {
      useViewportStore.getState().setFov(75)
      expect(cameraStateOf('main')?.fov).toBe(75)
    })
  })

  it('re-renders after follow, a position move and a switch of the active viewport', () => {
    const selectors = renderPanel()

    expectChanged(selectors, () => {
      useViewportStore.getState().followAircraft('DAL123')
      expect(cameraStateOf('main')?.followingCallsign).toBe('DAL123')
    })
    buildState()
    expectChanged(selectors, () => {
      useViewportStore.getState().moveForward(10)
      expect(cameraStateOf('main')?.positionOffsetY).toBe(10)
    })
    buildState()
    expectChanged(selectors, () => {
      useViewportStore.getState().setActiveViewport(INSET_ID)
      expect(useViewportStore.getState().activeViewportId).toBe(INSET_ID)
    })
  })

  it('falls back to the camera defaults when the active viewport is missing', () => {
    useViewportStore.setState({ activeViewportId: 'missing' })
    const selectors = renderPanel()
    const values = valuesOf(selectors, useViewportStore.getState())

    expect(values).toContain(null)
    expect(values).toContain('tower')
    expect(values).toContain(false)
    expect(values.filter((value) => value === 0)).toHaveLength(3)
    expect(values).not.toContain(undefined)
  })
})

describe('useAircraftFiltering viewport subscriptions', () => {
  it('reads the given non-active viewport instead of the active one', () => {
    const selectors = renderFilter(INSET_ID)
    const values = valuesOf(selectors, useViewportStore.getState())

    expect(values).toEqual(expect.arrayContaining(['UAL1', 'orbit', true]))
    expect(values).toHaveLength(3)
    expect(values).not.toContain('MAIN1')
    expect(values).not.toContain('tower')
    expect(values).not.toContain(false)
  })

  it('ignores camera turns and switches of the active viewport it does not read', () => {
    const selectors = renderFilter(INSET_ID)

    expectUnchanged(selectors, () => {
      useViewportStore.getState().setHeading(123)
      expect(cameraStateOf('main')?.heading).toBe(123)
    })
    expectUnchanged(selectors, () => {
      useViewportStore.getState().setPitch(-25)
      expect(cameraStateOf('main')?.pitch).toBe(-25)
    })
    expectUnchanged(selectors, () => {
      useViewportStore.getState().setFov(75)
      expect(cameraStateOf('main')?.fov).toBe(75)
    })
    expectUnchanged(selectors, () => {
      useViewportStore.getState().setActiveViewport(INSET_ID)
      expect(useViewportStore.getState().activeViewportId).toBe(INSET_ID)
    })
    expectUnchanged(selectors, () => {
      useViewportStore.getState().setHeading(200)
      expect(cameraStateOf(INSET_ID)?.heading).toBe(200)
    })
    expectUnchanged(selectors, () => {
      useViewportStore.getState().setPitch(-20)
      expect(cameraStateOf(INSET_ID)?.pitch).toBe(-20)
    })
    expectUnchanged(selectors, () => {
      useViewportStore.getState().setFov(55)
      expect(cameraStateOf(INSET_ID)?.fov).toBe(55)
    })
  })

  it('re-renders when the viewport it reads starts following, changes follow mode or view mode', () => {
    const selectors = renderFilter(INSET_ID)
    useViewportStore.getState().setActiveViewport(INSET_ID)

    expectChanged(selectors, () => {
      useViewportStore.getState().followAircraft('DAL2')
      expect(cameraStateOf(INSET_ID)?.followingCallsign).toBe('DAL2')
    })
    expectChanged(selectors, () => {
      useViewportStore.getState().setFollowMode('tower')
      expect(cameraStateOf(INSET_ID)?.followMode).toBe('tower')
    })
    expectChanged(selectors, () => {
      useViewportStore.getState().setViewMode('topdown')
      expect(cameraStateOf(INSET_ID)?.viewMode).toBe('topdown')
    })
    expectChanged(selectors, () => {
      useViewportStore.getState().setViewMode('3d')
      expect(cameraStateOf(INSET_ID)?.viewMode).toBe('3d')
    })
  })

  it('falls back to the camera defaults when the viewport id is missing', () => {
    const selectors = renderFilter('missing')
    const values = valuesOf(selectors, useViewportStore.getState())

    expect(values).toHaveLength(3)
    expect(values).toEqual(expect.arrayContaining([null, 'tower', false]))
  })
})
