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
import type { Viewport } from '@/types'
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

const headingsOf = (viewports: Viewport[]) => viewports.map(({ cameraState }) => cameraState.heading)

function screenHeadings(): number[] {
  return headingsOf(useViewportStore.getState().viewports)
}

function storedHeadings(icao: string): number[] {
  return headingsOf(useViewportStore.getState().airportViewportConfigs[icao]?.viewports ?? [])
}

/** The keys of the cameras stored for addresses */
function storedCameras(): string[] {
  return [...page.stored.keys()].filter((key) => key.startsWith('tc3d-url-cam:'))
}

/** Saves a KOAK bookmark and leaves the device's own view looking to 10 */
function saveBookmarkAt(slot: number, heading: number): void {
  pickFromMenu('KOAK')
  useViewportStore.getState().setHeading(heading)
  useViewportStore.getState().saveBookmark(slot)
  useViewportStore.getState().setHeading(10)
  useAirportStore.getState().deselectAirport()
}

const WAYS_IN: [string, () => void][] = [
  ['by link', () => openPage('http://localhost/?airport=KOAK')],
  [
    'from the menu',
    () => {
      openPage('http://localhost/')
      pickFromMenu('KOAK')
    },
  ],
]

describe('the view of the airport in the address', () => {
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

  it('is shown at once when the page opens with it, and not when it is picked', () => {
    openPage('http://localhost/?airport=KOAK')
    expect(useAirportStore.getState()).toMatchObject({ currentAirport: KOAK, placeAtOnce: true })

    pickFromMenu('KPDX')
    expect(useAirportStore.getState()).toMatchObject({ currentAirport: KPDX, placeAtOnce: false })
  })

  it.each(WAYS_IN)('is not stored under the address but as the view of the device: %s', (_way, open) => {
    open()

    turnTo(123)

    expect(window.location.search).toBe('?airport=KOAK')
    expect(storedHeadings('KOAK')).toEqual([123])
    expect(storedCameras()).toEqual([])
  })

  it.each(WAYS_IN)('is the view of the device, insets included: %s', (_way, open) => {
    pickFromMenu('KOAK')
    turnTo(234)
    useViewportStore.getState().addViewport()
    turnTo(45)
    useAirportStore.getState().deselectAirport()

    open()
    expect(screenHeadings()).toEqual([234, 45])

    reloadPage()
    expect(screenHeadings()).toEqual([234, 45])
  })

  it.each(WAYS_IN)('is the saved default view on a device without a view: %s', (_way, open) => {
    const default3d = { heading: 200, pitch: -5, fov: 50, positionOffsetX: 0, positionOffsetY: 0, positionOffsetZ: 0 }
    useViewportStore.setState({
      airportViewportConfigs: { KOAK: { viewports: [], activeViewportId: 'main', default3d } },
    })

    open()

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

  it.each(WAYS_IN)("is the bookmark's that was kept on leaving the airport: %s", (_way, open) => {
    saveBookmarkAt(3, 200)
    openPage('http://localhost/?airport=KOAK&bookmark=3')
    leavePage()

    open()

    expect(mainHeading()).toBe(200)
  })

  it.each<[string, () => void, number[]]>([
    ['the airport was left', () => useAirportStore.getState().deselectAirport(), []],
    ['another airport was picked', () => pickFromMenu('KPDX'), []],
    ['another bookmark was loaded', () => useViewportStore.getState().loadBookmark(5), [5]],
  ])('is stored under its own address when %s right after a move', (_case, leave, others) => {
    saveBookmarkAt(3, 200)
    saveBookmarkAt(5, 300)
    openPage('http://localhost/?airport=KOAK&bookmark=3')
    useViewportStore.getState().setHeading(123)

    leave()
    flushUrlCameraSave()

    expect(loadUrlCameraState('KOAK', 3)?.heading).toBe(123)
    expect(storedCameras()).toEqual([3, ...others].map((slot) => `tc3d-url-cam:KOAK:${slot}`))
    for (const slot of others) expect(loadUrlCameraState('KOAK', slot)?.heading).toBe(300)
  })

  it('keeps the bookmark in the address over two reloads', () => {
    saveBookmarkAt(3, 200)
    openPage('http://localhost/?airport=KOAK&bookmark=3')
    turnTo(123)

    for (const _reload of [1, 2]) {
      reloadPage()
      expect(window.location.search).toBe('?airport=KOAK&bookmark=3')
      expect(mainHeading()).toBe(123)
    }
  })

  it('keeps the turned view over a reload after a pick from the menu', () => {
    openPage('http://localhost/')
    pickFromMenu('KOAK')
    turnTo(123)

    reloadPage()

    expect(mainHeading()).toBe(123)
  })

  it.each(WAYS_IN)('is not stored for an airport opened and left alone: %s', (_way, open) => {
    open()
    flushUrlCameraSave()
    useAirportStore.getState().deselectAirport()

    expect(storedHeadings('KOAK')).toEqual([])
    expect(storedCameras()).toEqual([])
  })

  it('is kept for each airport when the airport changes twice', () => {
    openPage('http://localhost/')
    pickFromMenu('KOAK')
    turnTo(123)
    pickFromMenu('KPDX')
    turnTo(90)

    expect([storedHeadings('KOAK'), storedHeadings('KPDX')]).toEqual([[123], [90]])
    expect(storedCameras()).toEqual([])
  })

  it('is stored after the address named an unknown airport', () => {
    openPage('http://localhost/?airport=ZZZZ')
    pickFromMenu('KOAK')
    turnTo(123)

    expect(storedHeadings('KOAK')).toEqual([123])
  })

  it('stores nothing under an address in the desktop app', () => {
    Object.assign(window, { __TAURI_INTERNALS__: {} })

    openPage('http://localhost/?airport=KOAK')
    pickFromMenu('KOAK')
    turnTo(123)

    expect([...page.stored.keys()].filter((key) => key.startsWith('tc3d-url-cam:'))).toEqual([])
  })
})
