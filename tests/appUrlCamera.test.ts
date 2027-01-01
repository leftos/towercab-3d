import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StateCreator } from 'zustand'

/** A browser page on the host's address before the app's modules load, which read it */
const page = vi.hoisted(() => {
  const stored = new Map<string, string>()
  const localStorage = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  }
  const location = { search: '', href: 'http://localhost/', origin: 'http://localhost' }
  const open = (url: string): void => {
    location.href = url
    location.search = new URL(url).search
  }
  const listeners = { addEventListener: () => {}, removeEventListener: () => {} }
  globalThis.window = { ...listeners, location, localStorage } as unknown as Window & typeof globalThis
  Object.assign(globalThis, {
    localStorage,
    history: { replaceState: (_state: unknown, _title: string, url: string) => open(url) },
    requestAnimationFrame: (frame: (time: number) => void) => {
      frame(0)
      return 1
    },
  })
  return { open, stored }
})

// App runs outside React, with its loading done: isLoading is its one state that starts as true
vi.mock('react', async (importOriginal) => {
  const { reactFake } = await import('@/hooks/hookRenderer.testing')
  return {
    ...(await importOriginal<typeof import('react')>()),
    ...reactFake,
    useCallback: (callback: unknown) => callback,
    useState: (initial: unknown) => reactFake.useState(initial === true ? false : initial),
  }
})
vi.mock('zustand', async () => {
  const { createStore } = await import('zustand/vanilla')
  const make = (init: StateCreator<unknown>) => {
    const store = createStore(init)
    return Object.assign((select: (state: unknown) => unknown = (state) => state) => select(store.getState()), store)
  }
  return { createStore, create: (init?: StateCreator<unknown>) => (init ? make(init) : make) }
})
vi.mock('@/hooks/useTabletDockBehavior', () => ({ useTabletDockBehavior: () => {} }))
vi.mock('@/hooks/useSceneryOfferGate', () => ({ useSceneryOfferGate: () => false }))
vi.mock('@/hooks/usePresenceWebSocket', () => ({ usePresenceWebSocket: () => {} }))
vi.mock('@/hooks/useVnasEvents', () => ({ useVnasEvents: () => {}, startVatsimFeed: () => {} }))
vi.mock('@/hooks/useAircraftInterpolation', () => ({ useAircraftInterpolation: () => {} }))
vi.mock('@/hooks/useRemoteObservations', () => ({
  useRemoteObservations: () => {},
  requestRemoteAirportChange: () => {},
}))
vi.mock('@/hooks/useRemoteVnasSubscription', () => ({ useRemoteVnasSubscription: () => {} }))
vi.mock('@/hooks/useAirportSyncListener', () => ({ useAirportSyncListener: () => {} }))
vi.mock('@/hooks/useVnasSubscription', () => ({ useVnasSubscription: () => {} }))
vi.mock('@/services/SettingsSharedWorkerService', () => ({ settingsSharedWorkerService: { initialize: () => {} } }))
vi.mock('@/services/RealTrafficService', () => ({ realTrafficService: { deauthenticate: async () => {} } }))
vi.mock('@/utils/fileLogger', () => ({ stopFileLogging: async () => {} }))
vi.mock('@/stores/globalSettingsStore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/stores/globalSettingsStore')>()),
  initializeGlobalSettings: () => new Promise<void>(() => {}), // the loading steps are not under test
}))

import App from '@/App'
import { hookState } from '@/hooks/hookRenderer.testing'
import { useAirportStore } from '@/stores/airportStore'
import { useViewportStore } from '@/stores/viewportStore'
import type { Airport } from '@/types/airport'
import { flushUrlCameraSave, loadUrlCameraState } from '@/utils/urlParams'

const KOAK: Airport = {
  icao: 'KOAK',
  iata: '',
  name: 'KOAK',
  city: '',
  state: '',
  country: 'US',
  elevation: 10,
  lat: 37.72,
  lon: -122.22,
  tz: '',
}
const KPDX: Airport = { ...KOAK, icao: 'KPDX', name: 'KPDX', lat: 45.59, lon: -122.6 }

function openPage(url: string): void {
  page.open(url)
  hookState.begin()
  App()
  hookState.runEffects()
}

/** Leaves the page; the views saved per airport stay, as the browser's storage keeps them */
function leavePage(): void {
  hookState.unmount()
  hookState.reset()
  useAirportStore.getState().deselectAirport()
}

function reloadPage(): void {
  const url = window.location.href
  leavePage()
  openPage(url)
}

function pickFromMenu(icao: string): void {
  useAirportStore.getState().selectAirport(icao)
}

function turnTo(heading: number): void {
  useViewportStore.getState().setHeading(heading)
  flushUrlCameraSave()
}

function mainHeading(): number {
  return useViewportStore.getState().getActiveCameraState().heading
}

describe('the camera saved for the airport in the address', () => {
  beforeEach(() => {
    page.stored.clear()
    useAirportStore.getState().loadAirports({ KOAK, KPDX })
    vi.spyOn(useAirportStore.getState(), 'addToRecent').mockImplementation(() => {})
  })

  afterEach(() => {
    leavePage()
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__')
    useViewportStore.setState({ airportViewportConfigs: {} })
    vi.restoreAllMocks()
  })

  it.each([
    ['the page was opened with the link', 'http://localhost/?airport=KOAK', () => {}],
    [
      'the airport was picked from the menu',
      'http://localhost/',
      () => useAirportStore.getState().selectAirport('KOAK'),
    ],
  ])('is the one the user turned to when %s', (_case, url, pick) => {
    openPage(url)
    pick()

    useViewportStore.getState().setHeading(123)
    flushUrlCameraSave()

    expect(window.location.search).toBe('?airport=KOAK')
    expect(loadUrlCameraState('KOAK')?.heading).toBe(123)
  })

  it('restores the camera stored for a link', () => {
    const stored = { viewMode: '3d', heading: 234, pitch: -10, fov: 60, positionOffsetX: 0, positionOffsetY: 0 }
    page.stored.set('tc3d-url-cam:KOAK', JSON.stringify({ ...stored, positionOffsetZ: 0, topdownAltitude: 2000 }))

    openPage('http://localhost/?airport=KOAK')

    expect(mainHeading()).toBe(234)
  })

  it('shows the saved default view for a link without a stored camera', () => {
    pickFromMenu('KOAK')
    useViewportStore.getState().setHeading(200)
    useViewportStore.getState().saveCurrentAsDefault()
    useViewportStore.getState().setHeading(10)
    useAirportStore.getState().deselectAirport()

    openPage('http://localhost/?airport=KOAK')

    expect(mainHeading()).toBe(200)
  })

  it('shows the bookmark of a link and stores the camera for that address', () => {
    pickFromMenu('KOAK')
    useViewportStore.getState().setHeading(200)
    useViewportStore.getState().saveBookmark(3)
    useViewportStore.getState().setHeading(10)
    useAirportStore.getState().deselectAirport()

    openPage('http://localhost/?airport=KOAK&bookmark=3')
    expect(mainHeading()).toBe(200)
    turnTo(123)

    expect(loadUrlCameraState('KOAK', 3)?.heading).toBe(123)
  })

  it('keeps the turned view over a reload after a pick from the menu', () => {
    openPage('http://localhost/')
    pickFromMenu('KOAK')
    turnTo(123)

    reloadPage()

    expect(mainHeading()).toBe(123)
  })

  it('stores the view of an airport picked from the menu and left alone', () => {
    openPage('http://localhost/')
    pickFromMenu('KOAK')
    flushUrlCameraSave()

    expect(loadUrlCameraState('KOAK')?.heading).toBe(mainHeading())
  })

  it('keeps one camera for each address when the airport changes twice', () => {
    openPage('http://localhost/')
    pickFromMenu('KOAK')
    turnTo(123)
    pickFromMenu('KPDX')
    turnTo(90)

    expect(loadUrlCameraState('KOAK')?.heading).toBe(123)
    expect(loadUrlCameraState('KPDX')?.heading).toBe(90)
  })

  it('stores the camera after the address named an unknown airport', () => {
    openPage('http://localhost/?airport=ZZZZ')
    pickFromMenu('KOAK')
    turnTo(123)

    expect(loadUrlCameraState('KOAK')?.heading).toBe(123)
  })

  it('stores nothing under an address in the desktop app', () => {
    Object.assign(window, { __TAURI_INTERNALS__: {} })

    openPage('http://localhost/?airport=KOAK')
    pickFromMenu('KOAK')
    turnTo(123)

    expect([...page.stored.keys()].filter((key) => key.startsWith('tc3d-url-cam:'))).toEqual([])
  })
})
