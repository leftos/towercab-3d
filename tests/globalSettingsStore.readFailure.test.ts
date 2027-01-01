import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SettingsChanges } from '../src/renderer/stores/settingsChanges'
import type { GlobalSettings } from '../src/renderer/types'
import { DEFAULT_GLOBAL_SETTINGS } from '../src/renderer/types'

const api = vi.hoisted(() => ({
  desktop: true,
  read: vi.fn<() => Promise<GlobalSettings>>(),
  write: vi.fn<(settings: GlobalSettings, changes: SettingsChanges) => Promise<void>>(),
}))

vi.mock('@/utils/tauriApi', () => ({
  isTauri: () => api.desktop,
  isInsetContext: () => false,
  pageStorage: () => localStorage,
  globalSettingsApi: {
    getPath: async () => 'global-settings.json',
    read: api.read,
    write: api.write,
  },
}))

vi.mock('@/services/fsltlApi', () => ({
  listVmrFiles: async () => [],
}))

const UNAVAILABLE = { kind: 'unavailable', message: 'Failed to read global settings' }
const DAMAGED = { kind: 'damaged', message: 'Failed to parse global settings' }

const MIGRATION_KEYS = [
  'globalSettingsMigrationDone',
  'globalSettingsDisplayMigrationDone',
  'globalSettingsMsfsMigrationDone',
]
const VIEWPORT_MIGRATION_KEY = 'viewport-store-global-migration-v2'

/** Settings from an older version, kept in the page and never moved to the settings file. */
const LEGACY_SETTINGS = JSON.stringify({
  state: {
    cesium: { cesiumIonToken: 'LOCAL-ion' },
    fsltl: { sourcePath: 'C:/local/fsltl', outputPath: 'C:/local/models' },
    aircraft: { leaderDistance: 3 },
  },
})

/** The saved view of one airport, as an older version left it in the page. */
const LOCAL_VIEWS = JSON.stringify({
  state: {
    currentAirportIcao: null,
    globalOrbitSettings: { distance: 900, heading: 315, pitch: 15 },
    airportViewportConfigs: {
      KOAK: {
        viewports: [
          {
            id: 'main',
            layout: { x: 0, y: 0, width: 1, height: 1, zIndex: 0 },
            cameraState: { viewMode: '3d', heading: 123, pitch: 0, fov: 60, followMode: 'tower', cameraVersion: 0 },
          },
        ],
        activeViewportId: 'main',
        datablockPosition: 3,
      },
    },
  },
  version: 0,
})

/** A settings file the user has filled in. */
function savedSettings(): GlobalSettings {
  const settings = structuredClone(DEFAULT_GLOBAL_SETTINGS)
  settings.cesiumIonToken = 'FILE-ion'
  settings.airports = { ...settings.airports, defaultIcao: 'KSFO', recentAirports: ['KSFO'] }
  return settings
}

/** A settings file that also holds saved views for two airports. */
function savedViews(): GlobalSettings {
  const settings = savedSettings()
  const view = (heading: number): GlobalSettings['viewports']['airportConfigs'][string] => ({
    mainCamera: {
      viewMode: '3d',
      heading,
      pitch: 0,
      fov: 60,
      positionOffsetX: 0,
      positionOffsetY: 0,
      positionOffsetZ: 0,
      topdownAltitude: 10000,
      followMode: 'tower',
      followZoom: 1,
      orbitDistance: 500,
      orbitHeading: 0,
      orbitPitch: -30,
    },
  })
  settings.viewports = {
    ...settings.viewports,
    airportConfigs: { KSFO: view(90), KJFK: view(180) },
  }
  return settings
}

function memoryStorage(entries: Record<string, string>, failSetItem: (key: string) => boolean = () => false): Storage {
  const items = new Map(Object.entries(entries))
  return {
    get length() {
      return items.size
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => {
      items.delete(key)
    },
    setItem: (key, value) => {
      if (failSetItem(key)) {
        throw new Error('QuotaExceededError')
      }
      items.set(key, value)
    },
  }
}

function useStorage(entries: Record<string, string>, failSetItem?: (key: string) => boolean): void {
  vi.stubGlobal('localStorage', memoryStorage(entries, failSetItem))
}

async function loadStore() {
  vi.resetModules()
  return import('../src/renderer/stores/globalSettingsStore')
}

/** Lets every promise that can settle now settle. */
async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

/** A read the test settles itself, so the load path can be observed while it is in flight. */
function pendingRead(): {
  promise: Promise<GlobalSettings>
  resolve: (settings: GlobalSettings) => void
  reject: (reason: unknown) => void
} {
  let resolve: (settings: GlobalSettings) => void = () => {}
  let reject: (reason: unknown) => void = () => {}
  const promise = new Promise<GlobalSettings>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

/** The parts of a page the viewport store looks up when it is created. */
function usePage(): void {
  vi.stubGlobal('window', { localStorage, location: { search: '' }, innerWidth: 1920 })
}

// The first import of the stores is slow on a busy machine, so it runs here, where no test or hook timeout applies
useStorage({})
usePage()
await import('../src/renderer/stores/viewportStore')

beforeEach(() => {
  api.desktop = true
  api.read.mockReset()
  api.write.mockReset()
  api.write.mockResolvedValue(undefined)
  useStorage({})
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('a settings read that fails', () => {
  it.each([true, false])('saves nothing until a read succeeds (desktop: %s)', async (desktop) => {
    api.desktop = desktop
    api.read.mockRejectedValueOnce(new Error('no answer'))
    const { useGlobalSettingsStore } = await loadStore()
    const store = useGlobalSettingsStore.getState()

    await store.initialize()
    await store.updateAirports({ recentAirports: ['KOAK'] })

    expect(api.write).not.toHaveBeenCalled()
    expect(useGlobalSettingsStore.getState()).toMatchObject({
      initialized: false,
      loading: false,
      loadFailure: 'unavailable',
      error: 'no answer',
    })

    api.read.mockResolvedValue(savedSettings())
    await store.initialize()
    await store.updateAirports({ recentAirports: ['KOAK'] })

    expect(useGlobalSettingsStore.getState()).toMatchObject({ initialized: true, loadFailure: null, error: null })
    expect(api.write).toHaveBeenCalledTimes(1)
    const written = api.write.mock.calls[0][0]
    expect(written.cesiumIonToken).toBe('FILE-ion')
    expect(written.airports).toMatchObject({ defaultIcao: 'KSFO', recentAirports: ['KOAK'] })
  })

  it('keeps the cause the host names', async () => {
    api.read.mockRejectedValue(DAMAGED)
    const { useGlobalSettingsStore } = await loadStore()

    await useGlobalSettingsStore.getState().initialize()

    expect(useGlobalSettingsStore.getState()).toMatchObject({ loadFailure: 'damaged', error: DAMAGED.message })
  })

  it('leaves the settings of an older version alone, and migrates them once after a good read', async () => {
    useStorage({ 'settings-store': LEGACY_SETTINGS })
    api.read.mockRejectedValueOnce(UNAVAILABLE)
    const { useGlobalSettingsStore } = await loadStore()

    await useGlobalSettingsStore.getState().initialize()

    expect(api.write).not.toHaveBeenCalled()
    expect(MIGRATION_KEYS.map((key) => localStorage.getItem(key))).toEqual([null, null, null])
    expect(localStorage.getItem('settings-store')).toBe(LEGACY_SETTINGS)

    api.read.mockResolvedValue(structuredClone(DEFAULT_GLOBAL_SETTINGS))
    await useGlobalSettingsStore.getState().initialize()
    await useGlobalSettingsStore.getState().initialize()

    // One write each for the token and paths, the display settings, and the model folder
    expect(api.write).toHaveBeenCalledTimes(3)
    expect(api.write.mock.calls[2][0]).toMatchObject({
      cesiumIonToken: 'LOCAL-ion',
      display: { leaderDistance: 3 },
      msfsModels: { cacheDirectory: 'C:/local/models' },
    })
    expect(MIGRATION_KEYS.map((key) => localStorage.getItem(key))).toEqual(['true', 'true', 'true'])
  })

  it('leaves the saved local views alone, and migrates them once after a good read', async () => {
    useStorage({ 'viewport-store': LOCAL_VIEWS })
    usePage()
    api.read.mockRejectedValueOnce(UNAVAILABLE)
    const { useGlobalSettingsStore } = await loadStore()
    const { useViewportStore } = await import('../src/renderer/stores/viewportStore')
    expect(Object.keys(useViewportStore.getState().airportViewportConfigs)).toEqual(['KOAK'])

    await useGlobalSettingsStore.getState().initialize()
    await settle()

    expect(api.write).not.toHaveBeenCalled()
    expect(localStorage.getItem('viewport-store')).toBe(LOCAL_VIEWS)
    expect(localStorage.getItem(VIEWPORT_MIGRATION_KEY)).toBeNull()

    api.read.mockResolvedValue(savedSettings())
    await useGlobalSettingsStore.getState().initialize()
    await settle()

    expect(localStorage.getItem(VIEWPORT_MIGRATION_KEY)).toBe('done')
    expect(api.write).toHaveBeenCalledTimes(1)
    const written = api.write.mock.calls[0][0]
    expect(written.cesiumIonToken).toBe('FILE-ion')
    expect(Object.keys(written.viewports.airportConfigs)).toEqual(['KOAK'])
    const pageEntry = JSON.parse(localStorage.getItem('viewport-store') ?? '')
    expect(pageEntry.state.airportViewportConfigs.KOAK.viewports[0].cameraState.heading).toBe(123)
  })

  it('holds the start-up until a retry succeeds', async () => {
    api.read.mockRejectedValueOnce(UNAVAILABLE)
    const { initializeGlobalSettings, useGlobalSettingsStore } = await loadStore()
    let started = false
    const start = initializeGlobalSettings().then(() => {
      started = true
    })
    await settle()
    expect(started).toBe(false)

    api.read.mockResolvedValue(savedSettings())
    await useGlobalSettingsStore.getState().initialize()
    await start

    expect(started).toBe(true)
  })

  it('recovers nothing, says so and keeps the migration keys while the settings are unread', async () => {
    const keys = Object.fromEntries(MIGRATION_KEYS.map((key) => [key, 'true']))
    useStorage({ ...keys, 'settings-store': LEGACY_SETTINGS })
    const { repairSettingsMigration } = await loadStore()

    const result = await repairSettingsMigration()

    expect(result).toEqual({ recovered: [], errors: [expect.stringMatching(/./)] })
    expect(api.write).not.toHaveBeenCalled()
    expect(MIGRATION_KEYS.map((key) => localStorage.getItem(key))).toEqual(['true', 'true', 'true'])
  })
})

describe('a settings read that succeeds', () => {
  it('keeps the read and the migrated values when saving the migration fails', async () => {
    useStorage({ 'settings-store': LEGACY_SETTINGS })
    const file = savedSettings()
    file.cesiumIonToken = ''
    api.read.mockResolvedValue(file)
    api.write.mockRejectedValue(new Error('disk full'))
    const { useGlobalSettingsStore } = await loadStore()

    await useGlobalSettingsStore.getState().initialize()

    expect(useGlobalSettingsStore.getState()).toMatchObject({
      initialized: true,
      loadFailure: null,
      cesiumIonToken: 'LOCAL-ion',
      airports: { defaultIcao: 'KSFO' },
      display: { leaderDistance: 3 },
    })
  })

  it('is shared by two calls at once', async () => {
    api.read.mockResolvedValue(savedSettings())
    const { initializeGlobalSettings } = await loadStore()

    await Promise.all([initializeGlobalSettings(), initializeGlobalSettings()])

    expect(api.read).toHaveBeenCalledTimes(1)
  })
})

describe('starting over with defaults', () => {
  async function loadDamagedStore() {
    api.read.mockRejectedValueOnce(DAMAGED)
    const { useGlobalSettingsStore } = await loadStore()
    await useGlobalSettingsStore.getState().initialize()
    return useGlobalSettingsStore
  }

  it('writes the defaults once over a file that is still damaged', async () => {
    const store = await loadDamagedStore()
    api.read.mockRejectedValueOnce(DAMAGED)
    api.read.mockResolvedValue(structuredClone(DEFAULT_GLOBAL_SETTINGS))

    await store.getState().startOverWithDefaults()

    expect(api.write).toHaveBeenCalledTimes(1)
    expect(api.write).toHaveBeenCalledWith(DEFAULT_GLOBAL_SETTINGS, {})
    expect(store.getState()).toMatchObject({ initialized: true, loading: false, loadFailure: null, error: null })
  })

  it('uses a file repaired in the meantime and writes nothing', async () => {
    const store = await loadDamagedStore()
    api.read.mockResolvedValue(savedSettings())

    await store.getState().startOverWithDefaults()

    expect(api.write).not.toHaveBeenCalled()
    expect(store.getState()).toMatchObject({ initialized: true, loadFailure: null, cesiumIonToken: 'FILE-ion' })
  })

  it('writes nothing when the file can no longer be opened', async () => {
    const store = await loadDamagedStore()
    api.read.mockRejectedValue(UNAVAILABLE)

    await store.getState().startOverWithDefaults()

    expect(api.write).not.toHaveBeenCalled()
    expect(store.getState()).toMatchObject({ initialized: false, loading: false, loadFailure: 'unavailable' })
  })

  it('keeps the failure when the defaults cannot be written', async () => {
    const store = await loadDamagedStore()
    api.read.mockRejectedValue(DAMAGED)
    api.write.mockRejectedValue('disk full')

    await store.getState().startOverWithDefaults()

    expect(store.getState()).toMatchObject({
      initialized: false,
      loading: false,
      loadFailure: 'damaged',
      startOverFailed: true,
      error: 'disk full',
    })
  })

  it('writes nothing from a remote browser', async () => {
    api.desktop = false
    const store = await loadDamagedStore()
    api.read.mockRejectedValue(DAMAGED)

    await store.getState().startOverWithDefaults()

    expect(api.write).not.toHaveBeenCalled()
    expect(store.getState()).toMatchObject({ initialized: false, loadFailure: 'damaged' })
  })
})

/** Page storage that refuses to write every key the migration steps record */
const refusesMigrations = (key: string): boolean => key.startsWith('globalSettings')

describe('an error after a good read', () => {
  it('starts when the page storage refuses the migration keys', async () => {
    useStorage({}, refusesMigrations)
    api.read.mockResolvedValue(savedSettings())
    const { initializeGlobalSettings, useGlobalSettingsStore } = await loadStore()

    await initializeGlobalSettings()

    expect(useGlobalSettingsStore.getState()).toMatchObject({
      initialized: true,
      loading: false,
      loadFailure: null,
      cesiumIonToken: 'FILE-ion',
    })
  })

  it('starts when a retry succeeds after the page storage refuses the migration keys', async () => {
    useStorage({}, refusesMigrations)
    api.read.mockRejectedValueOnce(UNAVAILABLE)
    const { initializeGlobalSettings, useGlobalSettingsStore } = await loadStore()
    const start = initializeGlobalSettings()
    await settle()

    api.read.mockResolvedValue(savedSettings())
    await useGlobalSettingsStore.getState().initialize()
    await start

    expect(useGlobalSettingsStore.getState()).toMatchObject({
      initialized: true,
      loading: false,
      loadFailure: null,
      cesiumIonToken: 'FILE-ion',
    })
  })

  it('starts over when the page storage refuses the migration keys', async () => {
    useStorage({}, refusesMigrations)
    api.read.mockRejectedValueOnce(DAMAGED)
    const { initializeGlobalSettings, useGlobalSettingsStore } = await loadStore()
    const start = initializeGlobalSettings()
    await settle()

    api.read.mockRejectedValueOnce(DAMAGED)
    api.read.mockResolvedValue(structuredClone(DEFAULT_GLOBAL_SETTINGS))
    await useGlobalSettingsStore.getState().startOverWithDefaults()
    await start

    expect(useGlobalSettingsStore.getState()).toMatchObject({ initialized: true, loading: false, loadFailure: null })
    expect(api.write).toHaveBeenCalledTimes(1)
  })

  it('starts when a listener throws once the read has succeeded', async () => {
    api.read.mockRejectedValueOnce(UNAVAILABLE)
    const { initializeGlobalSettings, useGlobalSettingsStore } = await loadStore()
    useGlobalSettingsStore.subscribe((state) => {
      if (state.initialized) throw new Error('listener failed')
    })
    const start = initializeGlobalSettings()
    await settle()

    api.read.mockResolvedValue(savedSettings())
    await useGlobalSettingsStore.getState().initialize()
    await start

    expect(useGlobalSettingsStore.getState()).toMatchObject({ initialized: true, loading: false })
  })

  it('reports the failed read when a listener throws, and a retry still initializes', async () => {
    api.read.mockRejectedValueOnce(UNAVAILABLE)
    const { useGlobalSettingsStore } = await loadStore()
    useGlobalSettingsStore.subscribe(() => {
      throw new Error('listener failed')
    })

    await useGlobalSettingsStore.getState().initialize()

    expect(useGlobalSettingsStore.getState()).toMatchObject({
      initialized: false,
      loading: false,
      loadFailure: 'unavailable',
    })

    api.read.mockResolvedValue(savedSettings())
    await useGlobalSettingsStore.getState().initialize()

    expect(useGlobalSettingsStore.getState()).toMatchObject({ initialized: true, loading: false, loadFailure: null })
  })

  it('keeps the steps around a migration step that throws', async () => {
    useStorage({ 'settings-store': LEGACY_SETTINGS }, (key) => key === 'globalSettingsMigrationDone')
    const file = savedSettings()
    file.cesiumIonToken = ''
    api.read.mockResolvedValue(file)
    const { useGlobalSettingsStore } = await loadStore()

    await useGlobalSettingsStore.getState().initialize()

    expect(useGlobalSettingsStore.getState()).toMatchObject({
      initialized: true,
      cesiumIonToken: '',
      airports: { defaultIcao: 'KSFO', recentAirports: ['KSFO'] },
      display: { leaderDistance: 3 },
    })
  })
})

describe('the load path rules', () => {
  it('shares one read chain when a retry starts during a start over', async () => {
    api.read.mockRejectedValueOnce(DAMAGED)
    const { useGlobalSettingsStore } = await loadStore()
    const store = useGlobalSettingsStore.getState()
    await store.initialize()
    const read = pendingRead()
    api.read.mockResolvedValue(structuredClone(DEFAULT_GLOBAL_SETTINGS))
    api.read.mockImplementationOnce(() => read.promise)

    const startOver = store.startOverWithDefaults()
    const retry = store.initialize()
    await settle()
    read.reject(DAMAGED)
    await Promise.all([startOver, retry])

    expect(api.read).toHaveBeenCalledTimes(3)
    expect(api.write).toHaveBeenCalledTimes(1)
    expect(useGlobalSettingsStore.getState()).toMatchObject({ initialized: true, loading: false, loadFailure: null })
  })

  it('shares one read chain when a start over starts during a retry', async () => {
    api.read.mockRejectedValueOnce(DAMAGED)
    const { useGlobalSettingsStore } = await loadStore()
    const store = useGlobalSettingsStore.getState()
    await store.initialize()
    const read = pendingRead()
    api.read.mockResolvedValue(savedSettings())
    api.read.mockImplementationOnce(() => read.promise)

    const retry = store.initialize()
    const startOver = store.startOverWithDefaults()
    await settle()
    read.reject(DAMAGED)
    await Promise.all([retry, startOver])

    expect(api.read).toHaveBeenCalledTimes(2)
    expect(api.write).not.toHaveBeenCalled()
    expect(useGlobalSettingsStore.getState()).toMatchObject({
      initialized: false,
      loading: false,
      loadFailure: 'damaged',
    })
  })

  it('shows loading while a retry runs, and not after', async () => {
    api.read.mockRejectedValueOnce(UNAVAILABLE)
    const { useGlobalSettingsStore } = await loadStore()
    const store = useGlobalSettingsStore.getState()
    await store.initialize()
    const read = pendingRead()
    api.read.mockImplementationOnce(() => read.promise)

    const retry = store.initialize()
    await settle()
    expect(useGlobalSettingsStore.getState().loading).toBe(true)
    read.resolve(savedSettings())
    await retry
    expect(useGlobalSettingsStore.getState()).toMatchObject({ loading: false, initialized: true })
  })

  it('shows loading while a start over runs, and not after', async () => {
    api.read.mockRejectedValueOnce(DAMAGED)
    const { useGlobalSettingsStore } = await loadStore()
    const store = useGlobalSettingsStore.getState()
    await store.initialize()
    const read = pendingRead()
    api.read.mockResolvedValue(structuredClone(DEFAULT_GLOBAL_SETTINGS))
    api.read.mockImplementationOnce(() => read.promise)

    const startOver = store.startOverWithDefaults()
    await settle()
    expect(useGlobalSettingsStore.getState().loading).toBe(true)
    read.reject(DAMAGED)
    await startOver
    expect(useGlobalSettingsStore.getState()).toMatchObject({ loading: false, initialized: true })
  })

  it('keeps the load failure while a retry runs', async () => {
    api.read.mockRejectedValueOnce(UNAVAILABLE)
    const { useGlobalSettingsStore } = await loadStore()
    const store = useGlobalSettingsStore.getState()
    await store.initialize()
    const read = pendingRead()
    api.read.mockImplementationOnce(() => read.promise)

    const retry = store.initialize()
    await settle()
    expect(useGlobalSettingsStore.getState()).toMatchObject({ loading: true, loadFailure: 'unavailable' })
    read.resolve(savedSettings())
    await retry
    expect(useGlobalSettingsStore.getState()).toMatchObject({ initialized: true, loadFailure: null })
  })

  it('clears startOverFailed as soon as the next try starts', async () => {
    api.read.mockRejectedValueOnce(DAMAGED)
    const { useGlobalSettingsStore } = await loadStore()
    const store = useGlobalSettingsStore.getState()
    await store.initialize()
    api.read.mockRejectedValueOnce(DAMAGED)
    api.write.mockRejectedValue('disk full')
    await store.startOverWithDefaults()
    expect(useGlobalSettingsStore.getState()).toMatchObject({ startOverFailed: true, loading: false })

    const read = pendingRead()
    api.read.mockImplementationOnce(() => read.promise)
    const retry = store.initialize()
    await settle()
    expect(useGlobalSettingsStore.getState()).toMatchObject({ startOverFailed: false, loading: true })
    read.resolve(savedSettings())
    await retry
    expect(useGlobalSettingsStore.getState()).toMatchObject({ initialized: true })
  })
})

describe('saved views when the page storage refuses to record the migration', () => {
  const refusesViewportMigration = (key: string): boolean => key === VIEWPORT_MIGRATION_KEY

  it("takes the file's views once and keeps them on the device when the store syncs", async () => {
    useStorage({}, refusesViewportMigration)
    usePage()
    api.read.mockResolvedValue(savedViews())
    const { useGlobalSettingsStore } = await loadStore()
    const { useViewportStore } = await import('../src/renderer/stores/viewportStore')
    const { flushPendingGlobalSync } = await import('../src/renderer/stores/viewport/globalSettingsSync')

    await useGlobalSettingsStore.getState().initialize()
    await settle()

    expect(Object.keys(useViewportStore.getState().airportViewportConfigs)).toEqual(['KSFO', 'KJFK'])

    useViewportStore.getState().setCurrentAirport('KSFO')
    useViewportStore.getState().setOrbitPitch(-25)
    flushPendingGlobalSync()
    await settle()

    expect(api.write).toHaveBeenCalled()
    expect(api.write.mock.calls.at(-1)?.[0].viewports.airportConfigs).toEqual({})
    const pageEntry = JSON.parse(localStorage.getItem('viewport-store') ?? '')
    const heading = (icao: string) => pageEntry.state.airportViewportConfigs[icao].viewports[0].cameraState.heading
    expect([heading('KSFO'), heading('KJFK')]).toEqual([90, 180])
  })

  it('leaves the old page views in place and loads the file views when the key is refused', async () => {
    useStorage({ 'viewport-store': LOCAL_VIEWS }, refusesViewportMigration)
    usePage()
    api.read.mockResolvedValue(savedViews())
    const { useGlobalSettingsStore } = await loadStore()
    const { useViewportStore } = await import('../src/renderer/stores/viewportStore')

    await useGlobalSettingsStore.getState().initialize()
    await settle()

    expect(api.write).not.toHaveBeenCalled()
    expect(Object.keys(useViewportStore.getState().airportViewportConfigs)).toEqual(['KOAK', 'KSFO', 'KJFK'])
    const pageEntry = JSON.parse(localStorage.getItem('viewport-store') ?? '')
    expect(pageEntry.state.airportViewportConfigs.KOAK.viewports[0].cameraState.heading).toBe(123)
  })
})

describe('a page served without the host API', () => {
  /** Reads through the real `globalSettingsApi` in a plain browser, with `answer` as the server. */
  async function loadFrom(answer: () => Promise<Response>, devBuild: boolean) {
    api.desktop = false
    vi.stubEnv('DEV', devBuild)
    vi.stubGlobal('window', { location: { search: '' } })
    vi.stubGlobal('fetch', vi.fn(answer))
    const real = await vi.importActual<typeof import('../src/renderer/utils/tauriApi')>('@/utils/tauriApi')
    api.read.mockImplementation(real.globalSettingsApi.read)
    const { useGlobalSettingsStore } = await loadStore()
    await useGlobalSettingsStore.getState().initialize()
    return useGlobalSettingsStore.getState()
  }

  const html = (status: number) => async () =>
    new Response('<!doctype html>', { status, headers: { 'content-type': 'text/html; charset=utf-8' } })
  const notFound = async () => new Response('', { status: 404 })
  const unreachable = async () => {
    throw new TypeError('fetch failed')
  }

  it.each([
    ['the page itself', html(200)],
    ['a 404', notFound],
  ])('starts with the defaults in a dev build that gets %s', async (_name, answer) => {
    const state = await loadFrom(answer, true)

    expect(state).toMatchObject({ initialized: true, loadFailure: null })
    expect(state.getSettings()).toEqual(DEFAULT_GLOBAL_SETTINGS)
  })

  it.each([
    ['a 500 in a dev build', html(500), true],
    ['a network error in a dev build', unreachable, true],
    ['the page itself outside a dev build', html(200), false],
    ['a 404 outside a dev build', notFound, false],
  ])('is a failure for %s', async (_name, answer, devBuild) => {
    const state = await loadFrom(answer, devBuild)

    expect(state).toMatchObject({ initialized: false, loadFailure: 'unavailable' })
  })
})
