import { beforeEach, describe, expect, it, vi } from 'vitest'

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

vi.mock('@/services/ModService', () => ({
  modService: { getTowerModel: () => undefined, get3dPosition: () => undefined, get2dPosition: () => undefined },
  getCameraPositionFromManifest: () => null,
}))
vi.mock('@/stores/globalSettingsStore', () => ({
  useGlobalSettingsStore: {
    getState: () => ({ initialized: false, setViewports: async () => {} }),
    subscribe: () => () => {},
  },
}))
vi.mock('@/stores/airportStore', () => ({
  useAirportStore: { getState: () => ({ currentAirport: null }) },
}))
vi.mock('@/stores/vatsimStore', () => ({
  useVatsimStore: { getState: () => ({ allPilots: [], setReferencePosition: () => {} }) },
}))
vi.mock('@/utils/tauriApi', () => ({
  isTauri: () => false,
  isInsetContext: () => false,
  pageStorage: () => window.localStorage,
}))

import { createMainViewport } from '@/stores/viewport/viewportHelpers'
import { useViewportStore } from '@/stores/viewportStore'

beforeEach(() => {
  const main = createMainViewport()
  useViewportStore.setState({
    viewports: [main],
    activeViewportId: main.id,
    currentAirportIcao: null,
    airportViewportConfigs: {},
  })
})

describe('getActiveCameraState', () => {
  it('returns the same default object while no viewport is active', () => {
    useViewportStore.setState({ activeViewportId: 'gone' })
    const state = useViewportStore.getState()

    const first = state.getActiveCameraState()
    const second = state.getActiveCameraState()

    expect(first).toBe(second)
    expect(Object.isFrozen(first)).toBe(true)
  })
})

describe('setCurrentAirport', () => {
  it('loads a saved config whose active viewport is missing with the main view active', () => {
    const main = createMainViewport()
    useViewportStore.setState({
      viewports: [main],
      activeViewportId: main.id,
      airportViewportConfigs: {
        KSFO: { viewports: [main], activeViewportId: 'inset-1' },
      },
    })

    useViewportStore.getState().setCurrentAirport('KSFO')

    const state = useViewportStore.getState()
    expect(state.activeViewportId).toBe('main')
    expect(state.viewports.map((v) => v.id)).toEqual(['main'])
  })
})
