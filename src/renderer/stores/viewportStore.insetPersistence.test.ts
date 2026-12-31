import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const page = vi.hoisted(() => {
  const items = new Map<string, string>()
  const storage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, String(value))
    },
    removeItem: (key: string) => {
      items.delete(key)
    },
  }
  const location = { search: '' }
  // The stores look their storage up at window.localStorage when they are created
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage: storage, location, innerWidth: 1920 },
    configurable: true,
    writable: true,
  })
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })
  return { items, location }
})

const INSET_PAGE = '?viewportId=inset-1&parentOrigin=http%3A%2F%2Flocalhost'

function camera(heading: number) {
  return {
    viewMode: '3d',
    heading,
    pitch: 0,
    fov: 60,
    positionOffsetX: 0,
    positionOffsetY: 0,
    positionOffsetZ: 0,
    topdownAltitude: 5000,
    followingCallsign: null,
    followMode: 'tower',
    followZoom: 1,
    preFollowState: null,
    orbitDistance: 500,
    orbitHeading: 315,
    orbitPitch: 15,
    lookAtTarget: null,
    pendingLookAtPosition: null,
    cameraVersion: 0,
    savedMode3dState: null,
    savedMode2dState: null,
  }
}

function saveMainWindowViews() {
  const bookmark = {
    name: 'final 28R',
    viewMode: '3d',
    heading: 280,
    pitch: 0,
    fov: 30,
    positionOffsetX: 0,
    positionOffsetY: 0,
    positionOffsetZ: 0,
    topdownAltitude: 5000,
  }
  const main = { id: 'main', layout: { x: 0, y: 0, width: 1, height: 1, zIndex: 0 }, cameraState: camera(123) }
  const inset = {
    id: 'inset-1',
    layout: { x: 0, y: 0, width: 0.24, height: 0.3, zIndex: 1 },
    cameraState: camera(45),
  }
  const koak = {
    viewports: [main, inset],
    activeViewportId: 'main',
    bookmarks: { 5: bookmark },
    datablockPosition: 3,
  }
  const state = {
    currentAirportIcao: 'KOAK',
    globalOrbitSettings: { distance: 900, heading: 315, pitch: 15 },
    airportViewportConfigs: { KOAK: koak },
  }
  page.items.set('viewport-store', JSON.stringify({ state, version: 0 }))
}

function storedMainHeading(icao: string): number {
  const { state } = JSON.parse(page.items.get('viewport-store')!)
  return state.airportViewportConfigs[icao].viewports[0].cameraState.heading
}

const loadViewportStore = async () => (await import('@/stores/viewportStore')).useViewportStore
const loadSettingsStore = async () => (await import('@/stores/settingsStore')).useSettingsStore
const loadFilterStore = async () => (await import('@/stores/aircraftFilterStore')).useAircraftFilterStore
const loadGlobalSettingsStore = async () => (await import('@/stores/globalSettingsStore')).useGlobalSettingsStore

// The first import of the stores is slow on a busy machine, so it runs here, where no test or hook timeout applies
await Promise.all([loadViewportStore(), loadSettingsStore(), loadFilterStore(), loadGlobalSettingsStore()])

beforeEach(() => {
  vi.resetModules()
  page.items.clear()
  page.location.search = ''
  Reflect.deleteProperty(window, '__TAURI__')
})

describe('an inset page', () => {
  beforeEach(() => {
    page.location.search = INSET_PAGE
  })

  it('leaves the saved views as the main window stored them when its camera moves', async () => {
    saveMainWindowViews()
    const store = await loadViewportStore()
    const saved = page.items.get('viewport-store')
    store.setState({ activeViewportId: 'inset-1' })
    store.getState().adjustHeading(10)
    expect(page.items.get('viewport-store')).toBe(saved)
  })

  it('still reads the label position the main window saved', async () => {
    saveMainWindowViews()
    const store = await loadViewportStore()
    expect(store.getState().getDatablockPosition()).toBe(3)
  })

  it('keeps the airport the main window stored', async () => {
    saveMainWindowViews()
    const store = await loadViewportStore()
    expect(store.getState().currentAirportIcao).toBe('KOAK')
  })

  it('leaves the saved settings as the main window stored them when it takes over synced ones', async () => {
    const main = await loadSettingsStore()
    page.location.search = ''
    main.getState().updateVnasSettings({ yaatLocalUrl: 'http://localhost:5130' })
    vi.resetModules()
    page.location.search = INSET_PAGE
    const inset = await loadSettingsStore()
    page.items.set('settings-store', page.items.get('settings-store')!.replace('localhost:5130', 'localhost:5999'))
    const saved = page.items.get('settings-store')
    inset.getState().updateCameraSettings({ cameraSpeed: 7 })
    expect(page.items.get('settings-store')).toBe(saved)
    expect(inset.getState().camera.cameraSpeed).toBe(7)
  })

  it('stores no aircraft filter', async () => {
    const store = await loadFilterStore()
    store.getState().setSearchQuery('UAL')
    expect(store.getState().searchQuery).toBe('UAL')
    expect(page.items.has('aircraft-filter-store')).toBe(false)
  })

  it('leaves the first default settings to the main window', async () => {
    await loadSettingsStore()
    expect(page.items.has('settings-store')).toBe(false)
  })
})

describe('the move of the saved views to the global settings in the desktop app', () => {
  const MIGRATION_KEY = 'viewport-store-global-migration-v2'

  beforeEach(() => {
    Reflect.set(window, '__TAURI__', {})
  })

  async function loadWithGlobalSettingsReady() {
    saveMainWindowViews()
    const saved = page.items.get('viewport-store')
    const setViewports = vi.fn(async (_viewports: unknown) => {})
    const globalSettings = await loadGlobalSettingsStore()
    globalSettings.setState({ initialized: true, setViewports })
    await loadViewportStore()
    await Promise.resolve()
    return { saved, setViewports }
  }

  it('runs on the main page', async () => {
    const { setViewports } = await loadWithGlobalSettingsReady()
    expect(setViewports).toHaveBeenCalledTimes(1)
    expect(setViewports.mock.calls[0][0]).toMatchObject({ airportConfigs: { KOAK: { datablockPosition: 3 } } })
    expect(page.items.get(MIGRATION_KEY)).toBe('done')
  })

  it('does not run in an inset', async () => {
    page.location.search = INSET_PAGE
    const { saved, setViewports } = await loadWithGlobalSettingsReady()
    expect(page.items.get('viewport-store')).toBe(saved)
    expect(page.items.has(MIGRATION_KEY)).toBe(false)
    expect(setViewports).not.toHaveBeenCalled()
  })
})

describe('the main page', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('stores a camera move and a settings change', async () => {
    saveMainWindowViews()
    const store = await loadViewportStore()
    const savedViews = page.items.get('viewport-store')
    store.getState().adjustHeading(10)
    expect(page.items.get('viewport-store')).not.toBe(savedViews)
    const settings = await loadSettingsStore()
    settings.getState().updateCameraSettings({ cameraSpeed: 7 })
    expect(JSON.parse(page.items.get('settings-store')!).state.camera.cameraSpeed).toBe(7)
  })

  it('stores the first default settings outside the desktop app', async () => {
    await loadSettingsStore()
    expect(page.items.has('settings-store')).toBe(true)
  })

  it('saves a camera move to the picked airport', async () => {
    saveMainWindowViews()
    const store = await loadViewportStore()
    store.getState().setCurrentAirport('KOAK')
    store.getState().adjustHeading(10)
    expect(storedMainHeading('KOAK')).toBe(133)
  })

  it('stores an aircraft filter', async () => {
    const store = await loadFilterStore()
    store.getState().setSearchQuery('UAL')
    expect(JSON.parse(page.items.get('aircraft-filter-store')!).state.searchQuery).toBe('UAL')
  })

  it('starts with no airport picked', async () => {
    saveMainWindowViews()
    const store = await loadViewportStore()
    expect(store.getState().currentAirportIcao).toBeNull()
    expect(store.getState().airportViewportConfigs.KOAK.datablockPosition).toBe(3)
  })

  it('keeps the last airport view and insets when another airport is picked first', async () => {
    saveMainWindowViews()
    const store = await loadViewportStore()
    store.getState().setCurrentAirport('KSFO')
    expect(store.getState().airportViewportConfigs.KOAK.viewports.map((v) => [v.id, v.cameraState.heading])).toEqual([
      ['main', 123],
      ['inset-1', 45],
    ])
  })

  it('closes the insets when the airport is left, and opens them again with it', async () => {
    saveMainWindowViews()
    const store = await loadViewportStore()
    store.getState().setCurrentAirport('KOAK')
    store.setState({ activeViewportId: 'inset-1' })
    const ids = (viewports: { id: string }[]) => viewports.map(({ id }) => id)
    expect(ids(store.getState().viewports)).toEqual(['main', 'inset-1'])

    store.getState().setCurrentAirport(null)

    expect(ids(store.getState().viewports)).toEqual(['main'])
    expect(store.getState().activeViewportId).toBe('main')
    expect(ids(store.getState().airportViewportConfigs.KOAK.viewports)).toEqual(['main', 'inset-1'])

    store.getState().setCurrentAirport('KOAK')

    expect(ids(store.getState().viewports)).toEqual(['main', 'inset-1'])
  })

  it.each([
    ['before', true],
    ['after', false],
  ])('loads the global settings once when they are ready %s the views', async (_when, readyFirst) => {
    saveMainWindowViews()
    const logged = vi.spyOn(console, 'log').mockImplementation(() => {})
    const globalSettings = await loadGlobalSettingsStore()
    if (readyFirst) globalSettings.setState({ initialized: true })
    const store = await loadViewportStore()
    globalSettings.setState({ initialized: true })
    await Promise.resolve()
    globalSettings.setState({ initialized: true })
    expect(store.persist.hasHydrated()).toBe(true)
    expect(logged.mock.calls.filter(([text]) => text === '[ViewportStore] Loaded from global settings')).toHaveLength(1)
  })

  it('logs unreadable saved views once and still loads the global settings once', async () => {
    page.items.set('viewport-store', '{not json')
    const logged = vi.spyOn(console, 'log').mockImplementation(() => {})
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const globalSettings = await loadGlobalSettingsStore()
    await loadViewportStore()
    globalSettings.setState({ initialized: true })
    globalSettings.setState({ initialized: true })
    expect(errors.mock.calls).toEqual([['[ViewportStore] Failed to read the saved views:', expect.any(SyntaxError)]])
    expect(logged.mock.calls.filter(([text]) => text === '[ViewportStore] Loaded from global settings')).toHaveLength(1)
  })
})

describe('a view saved on the main page', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  async function loadSyncedAirport() {
    saveMainWindowViews()
    const store = await loadViewportStore()
    const globalSettings = await loadGlobalSettingsStore()
    const setViewports = vi.fn(async (_viewports: unknown) => {})
    globalSettings.setState({ initialized: true, setViewports })
    store.getState().setCurrentAirport('KOAK')
    store.getState().adjustHeading(10)
    await vi.advanceTimersByTimeAsync(5000)
    setViewports.mockClear()
    return { store, setViewports }
  }

  it('sends a bookmark saved with nothing else changed to the global settings', async () => {
    const { store, setViewports } = await loadSyncedAirport()
    store.getState().saveBookmark(6, 'second')
    await vi.advanceTimersByTimeAsync(2000)
    expect(setViewports).toHaveBeenCalledTimes(1)
    expect(setViewports.mock.calls[0][0]).toMatchObject({
      airportConfigs: { KOAK: { bookmarks: { 6: { name: 'second' } } } },
    })
  })

  it('sends a default view saved with nothing else changed to the global settings', async () => {
    const { store, setViewports } = await loadSyncedAirport()
    store.getState().saveCurrentAsDefault()
    await vi.advanceTimersByTimeAsync(2000)
    expect(setViewports).toHaveBeenCalledTimes(1)
    expect(setViewports.mock.calls[0][0]).toMatchObject({
      airportConfigs: { KOAK: { default3d: { heading: 133 } } },
    })
  })

  it('keeps the default view when the camera moves after it was saved', async () => {
    saveMainWindowViews()
    const store = await loadViewportStore()
    store.getState().setCurrentAirport('KOAK')
    store.getState().saveCurrentAsDefault()
    store.getState().adjustHeading(10)
    expect(storedMainHeading('KOAK')).toBe(133)
    expect(store.getState().airportViewportConfigs.KOAK.default3d?.heading).toBe(123)
  })
})
