import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GlobalDisplaySettingsUpdate, GlobalSettings } from '../src/renderer/types'
import { DEFAULT_GLOBAL_SETTINGS } from '../src/renderer/types'

const api = vi.hoisted(() => ({
  desktop: true,
  read: vi.fn<() => Promise<GlobalSettings>>(),
  write: vi.fn<(settings: GlobalSettings) => Promise<void>>(),
  vmrFiles: vi.fn<(directory: string) => Promise<string[]>>(),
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
  listVmrFiles: api.vmrFiles,
}))

const INITIAL_AIRCRAFT = {
  leaderDistance: 2,
  defaultDatablockDirection: 7,
  datablockMode: 'full',
  labelVisibilityDistance: 30,
  showGroundTraffic: true,
  showAirborneTraffic: true,
  autoAvoidOverlaps: true,
}

const CHANGED_DISPLAY = {
  leaderDistance: 4,
  defaultDatablockDirection: 3,
  datablockMode: 'airline',
  labelVisibilityDistance: 55,
  showGroundTraffic: false,
  showAirborneTraffic: false,
  autoAvoidOverlaps: false,
} as const satisfies GlobalDisplaySettingsUpdate

const DISPLAY_ONLY_STORE = JSON.stringify({ state: { aircraft: INITIAL_AIRCRAFT } })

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

/** Gives the page its storage, and the window the stores look things up on. */
function useStorage(entries: Record<string, string>, failSetItem?: (key: string) => boolean): void {
  const storage = memoryStorage(entries, failSetItem)
  vi.stubGlobal('localStorage', storage)
  vi.stubGlobal('window', {
    localStorage: storage,
    location: { search: '' },
    innerWidth: 1920,
    dispatchEvent: vi.fn(),
  })
}

async function loadStore() {
  vi.resetModules()
  return import('../src/renderer/stores/globalSettingsStore')
}

/** One desktop start: the store module loads fresh over the page storage that stays. */
async function start() {
  const page = await loadStore()
  await page.initializeGlobalSettings()
  return page
}

/** A promise the test settles itself, so a scan can be observed while it is in flight. */
function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve: (value: T) => void = () => {}
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

/** The settings file the host reads and writes, starting from the defaults. */
let settingsFile: GlobalSettings
/** Whether the settings file rejects writes, as a full disk does. */
let rejectWrites = false

/** Let the settings file accept writes, unless `rejectWrites` says otherwise. */
function acceptWrites(): void {
  api.write.mockImplementation(async (settings) => {
    if (rejectWrites) {
      throw new Error('write rejected')
    }
    settingsFile = structuredClone(settings)
  })
}

beforeEach(() => {
  api.desktop = true
  api.read.mockReset()
  api.write.mockReset()
  api.vmrFiles.mockReset()
  api.vmrFiles.mockResolvedValue([])
  settingsFile = structuredClone(DEFAULT_GLOBAL_SETTINGS)
  rejectWrites = false
  api.read.mockImplementation(async () => structuredClone(settingsFile))
  acceptWrites()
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

describe('global settings migrations', () => {
  it('keeps changed display settings over two more starts', async () => {
    useStorage({ 'settings-store': DISPLAY_ONLY_STORE })
    const first = await start()
    await first.useGlobalSettingsStore.getState().updateDisplay(CHANGED_DISPLAY)

    const second = await start()
    expect(second.useGlobalSettingsStore.getState().display).toMatchObject(CHANGED_DISPLAY)

    const third = await start()
    expect(third.useGlobalSettingsStore.getState().display).toMatchObject(CHANGED_DISPLAY)
  })

  it('keeps changed display settings at the first start after an update', async () => {
    settingsFile.display = { ...settingsFile.display, ...CHANGED_DISPLAY }
    useStorage({ 'settings-store': DISPLAY_ONLY_STORE, 'viewport-store-global-migration-v2': 'done' })
    const page = await start()

    expect(page.useGlobalSettingsStore.getState().display).toMatchObject(CHANGED_DISPLAY)
    expect(api.write).not.toHaveBeenCalled()
  })

  it('does not bring back a VMR file taken off the list', async () => {
    api.vmrFiles.mockResolvedValue(['C:/cache/a.vmr', 'C:/cache/b.vmr'])
    settingsFile.msfsModels = { ...settingsFile.msfsModels, cacheDirectory: 'C:/cache' }
    const first = await start()
    expect(first.useGlobalSettingsStore.getState().msfsModels.vmrFiles).toEqual(['C:/cache/a.vmr', 'C:/cache/b.vmr'])

    await first.useGlobalSettingsStore.getState().updateMsfsModels({ vmrFiles: ['C:/cache/a.vmr'] })
    const second = await start()
    expect(second.useGlobalSettingsStore.getState().msfsModels.vmrFiles).toEqual(['C:/cache/a.vmr'])
  })

  it('keeps changed display settings after the Repair button', async () => {
    useStorage({ 'settings-store': DISPLAY_ONLY_STORE })
    const first = await start()
    await first.useGlobalSettingsStore.getState().updateDisplay(CHANGED_DISPLAY)
    await first.repairSettingsMigration()

    const second = await start()
    expect(second.useGlobalSettingsStore.getState().display).toMatchObject(CHANGED_DISPLAY)
  })

  it('still moves the display settings of an older version once', async () => {
    useStorage({ 'settings-store': JSON.stringify({ state: { aircraft: { leaderDistance: 3 } } }) })
    const page = await start()

    expect(page.useGlobalSettingsStore.getState().display.leaderDistance).toBe(3)
  })

  it('rounds a typed port to a whole number', async () => {
    const page = await start()
    await page.useGlobalSettingsStore.getState().updateServer({ port: 9000.6 })

    expect(api.write).toHaveBeenCalled()
    expect(api.write.mock.calls.at(-1)?.[0].server.port).toBe(9001)
  })

  it('retries a display migration whose save failed at the next start', async () => {
    useStorage({ 'settings-store': JSON.stringify({ state: { aircraft: { leaderDistance: 3 } } }) })
    rejectWrites = true
    await start()
    rejectWrites = false

    const second = await start()
    expect(second.useGlobalSettingsStore.getState().display.leaderDistance).toBe(3)

    const third = await start()
    expect(third.useGlobalSettingsStore.getState().display.leaderDistance).toBe(3)
  })

  it('retries a display migration whose save failed even when the viewport mark is set', async () => {
    useStorage({ 'settings-store': JSON.stringify({ state: { aircraft: { leaderDistance: 3 } } }) })
    rejectWrites = true
    await start()
    rejectWrites = false
    localStorage.setItem('viewport-store-global-migration-v2', 'done')

    const second = await start()
    expect(second.useGlobalSettingsStore.getState().display.leaderDistance).toBe(3)

    const third = await start()
    expect(third.useGlobalSettingsStore.getState().display.leaderDistance).toBe(3)
  })

  it('retries moving the model folder whose save failed even when the viewport mark is set', async () => {
    useStorage({ 'settings-store': JSON.stringify({ state: { fsltl: { outputPath: 'C:/local/models' } } }) })
    rejectWrites = true
    await start()
    rejectWrites = false
    localStorage.setItem('viewport-store-global-migration-v2', 'done')

    const second = await start()
    expect(second.useGlobalSettingsStore.getState().msfsModels.cacheDirectory).toBe('C:/local/models')

    const third = await start()
    expect(third.useGlobalSettingsStore.getState().msfsModels.cacheDirectory).toBe('C:/local/models')
  })

  it('repair makes a recovered FSLTL output folder usable', async () => {
    settingsFile.cesiumIonToken = 'FILE-ion'
    api.vmrFiles.mockResolvedValue(['C:/local/models/a.vmr', 'C:/local/models/b.vmr'])
    useStorage({ 'settings-store': JSON.stringify({ state: { fsltl: { outputPath: 'C:/local/models' } } }) })
    const page = await start()

    expect(page.useGlobalSettingsStore.getState().msfsModels).toMatchObject({
      cacheDirectory: 'C:/local/models',
      vmrFiles: ['C:/local/models/a.vmr', 'C:/local/models/b.vmr'],
    })
    expect(api.vmrFiles).toHaveBeenCalledWith('C:/local/models')
    expect(api.write).toHaveBeenCalledTimes(1)
    expect(api.write.mock.calls[0][0]).toMatchObject({
      fsltl: {
        sourcePath: null,
        outputPath: 'C:/local/models',
        textureScale: '1k',
        enableFsltlModels: true,
      },
      msfsModels: {
        cacheDirectory: 'C:/local/models',
        vmrFiles: ['C:/local/models/a.vmr', 'C:/local/models/b.vmr'],
      },
    })
  })

  it('recovers the paths and cache folder again at the next start when their write fails', async () => {
    settingsFile.cesiumIonToken = 'FILE-ion'
    api.vmrFiles.mockResolvedValue(['C:/local/models/a.vmr'])
    useStorage({ 'settings-store': JSON.stringify({ state: { fsltl: { outputPath: 'C:/local/models' } } }) })
    api.write.mockImplementation(async (settings) => {
      if (settings.msfsModels.cacheDirectory) {
        throw new Error('write rejected')
      }
      settingsFile = structuredClone(settings)
    })
    await start()

    acceptWrites()
    api.write.mockClear()
    const second = await start()

    const state = second.useGlobalSettingsStore.getState()
    expect(state.fsltl.outputPath).toBe('C:/local/models')
    expect(state.msfsModels).toMatchObject({
      cacheDirectory: 'C:/local/models',
      vmrFiles: ['C:/local/models/a.vmr'],
    })
    expect(api.write).toHaveBeenCalledTimes(1)
    expect(api.write.mock.calls[0][0]).toMatchObject({
      fsltl: { outputPath: 'C:/local/models' },
      msfsModels: { cacheDirectory: 'C:/local/models', vmrFiles: ['C:/local/models/a.vmr'] },
    })
  })

  it('lists the VMR files of a chosen cache folder in the same write', async () => {
    settingsFile.msfsModels = {
      ...settingsFile.msfsModels,
      vmrFiles: ['C:/new/existing.vmr', 'C:/old/old.vmr'],
    }
    api.vmrFiles.mockResolvedValue(['C:/new/existing.vmr', 'C:/new/added.vmr'])
    const page = await start()

    await page.useGlobalSettingsStore.getState().updateMsfsModels({ cacheDirectory: 'C:/new' })

    expect(api.write).toHaveBeenCalledTimes(1)
    expect(api.write.mock.calls[0][0].msfsModels).toMatchObject({
      cacheDirectory: 'C:/new',
      vmrFiles: ['C:/new/existing.vmr', 'C:/old/old.vmr', 'C:/new/added.vmr'],
    })
  })

  it('does not scan the same cache folder again after a file is taken off', async () => {
    api.vmrFiles.mockResolvedValue(['C:/new/a.vmr', 'C:/new/b.vmr'])
    const page = await start()

    await page.useGlobalSettingsStore.getState().updateMsfsModels({ cacheDirectory: 'C:/new' })
    await page.useGlobalSettingsStore.getState().updateMsfsModels({ vmrFiles: ['C:/new/a.vmr'] })
    api.vmrFiles.mockClear()
    api.write.mockClear()

    await page.useGlobalSettingsStore.getState().updateMsfsModels({ cacheDirectory: 'C:/new', enableAig: false })

    expect(api.vmrFiles).not.toHaveBeenCalled()
    expect(api.write).toHaveBeenCalledTimes(1)
    expect(api.write.mock.calls[0][0].msfsModels).toMatchObject({
      cacheDirectory: 'C:/new',
      vmrFiles: ['C:/new/a.vmr'],
    })
  })

  it('never scans a chosen cache folder in a remote browser', async () => {
    api.desktop = false
    api.vmrFiles.mockResolvedValue(['C:/new/a.vmr'])
    const page = await start()

    await page.useGlobalSettingsStore.getState().updateMsfsModels({ cacheDirectory: 'C:/new' })

    expect(api.vmrFiles).not.toHaveBeenCalled()
    expect(api.write).toHaveBeenCalledTimes(1)
    expect(api.write.mock.calls[0][0].msfsModels).toMatchObject({
      cacheDirectory: 'C:/new',
      vmrFiles: [],
    })
  })

  it('does not save a display migration that cannot record its mark', async () => {
    const failsMarks = (key: string) =>
      key === 'globalSettingsDisplayMigrationDone' || key === 'globalSettingsMsfsMigrationDone'
    useStorage({ 'settings-store': JSON.stringify({ state: { aircraft: { leaderDistance: 3 } } }) }, failsMarks)
    const first = await start()
    const second = await start()

    expect(api.write).not.toHaveBeenCalled()
    expect(first.useGlobalSettingsStore.getState().display.leaderDistance).toBe(2)
    expect(second.useGlobalSettingsStore.getState().display.leaderDistance).toBe(2)
  })

  it('does not save a model folder migration that cannot record its mark', async () => {
    const failsMarks = (key: string) =>
      key === 'globalSettingsDisplayMigrationDone' || key === 'globalSettingsMsfsMigrationDone'
    settingsFile.cesiumIonToken = 'FILE-ion'
    settingsFile.fsltl = { ...settingsFile.fsltl, outputPath: 'C:/local/models' }
    useStorage(
      { 'settings-store': JSON.stringify({ state: { fsltl: { outputPath: 'C:/local/models' } } }) },
      failsMarks,
    )
    const first = await start()
    const second = await start()

    expect(api.write).not.toHaveBeenCalled()
    expect(first.useGlobalSettingsStore.getState().msfsModels.cacheDirectory).toBeNull()
    expect(second.useGlobalSettingsStore.getState().msfsModels.cacheDirectory).toBeNull()
  })

  it('completes a failed display migration when updateDisplay saves', async () => {
    useStorage({ 'settings-store': JSON.stringify({ state: { aircraft: { leaderDistance: 3 } } }) })
    rejectWrites = true
    const first = await start()
    rejectWrites = false
    await first.useGlobalSettingsStore.getState().updateDisplay({ leaderDistance: 4 })
    api.write.mockClear()

    const second = await start()

    expect(second.useGlobalSettingsStore.getState().display.leaderDistance).toBe(4)
    expect(api.write).not.toHaveBeenCalled()
  })

  it('completes a failed model folder migration when updateMsfsModels saves', async () => {
    settingsFile.cesiumIonToken = 'FILE-ion'
    settingsFile.fsltl = { ...settingsFile.fsltl, outputPath: 'C:/local/models' }
    api.vmrFiles.mockResolvedValue(['C:/local/models/a.vmr', 'C:/local/models/b.vmr'])
    useStorage({ 'settings-store': JSON.stringify({ state: { fsltl: { outputPath: 'C:/local/models' } } }) })
    rejectWrites = true
    const first = await start()
    rejectWrites = false
    await first.useGlobalSettingsStore
      .getState()
      .updateMsfsModels({ vmrFiles: ['C:/local/models/a.vmr'] })
    api.write.mockClear()

    const second = await start()

    expect(second.useGlobalSettingsStore.getState().msfsModels.vmrFiles).toEqual(['C:/local/models/a.vmr'])
    expect(api.write).not.toHaveBeenCalled()
  })

  it('leaves the retry mark when a later save fails', async () => {
    useStorage({ 'settings-store': JSON.stringify({ state: { aircraft: { leaderDistance: 3 } } }) })
    rejectWrites = true
    const first = await start()
    await expect(first.useGlobalSettingsStore.getState().updateDisplay({ leaderDistance: 4 })).rejects.toThrow(
      'write rejected',
    )

    expect(localStorage.getItem('globalSettingsDisplayMigrationDone')).toBe('retry')
  })

  it('keeps a setting changed while a new cache folder is being scanned', async () => {
    const page = await start()
    const scan = deferred<string[]>()
    api.vmrFiles.mockImplementationOnce(() => scan.promise)

    const scanning = page.useGlobalSettingsStore.getState().updateMsfsModels({ cacheDirectory: 'C:/new' })
    await page.useGlobalSettingsStore.getState().updateMsfsModels({ enableAig: false })
    scan.resolve(['C:/new/a.vmr'])
    await scanning

    const state = page.useGlobalSettingsStore.getState().msfsModels
    expect(state).toMatchObject({ cacheDirectory: 'C:/new', enableAig: false, vmrFiles: ['C:/new/a.vmr'] })
    expect(api.write.mock.calls.at(-1)?.[0].msfsModels).toMatchObject({
      cacheDirectory: 'C:/new',
      enableAig: false,
      vmrFiles: ['C:/new/a.vmr'],
    })
  })

  it('keeps a VMR file taken off the list while a new cache folder is scanned', async () => {
    settingsFile.msfsModels = { ...settingsFile.msfsModels, vmrFiles: ['C:/old/a.vmr'] }
    const page = await start()
    const scan = deferred<string[]>()
    api.vmrFiles.mockImplementationOnce(() => scan.promise)

    const scanning = page.useGlobalSettingsStore.getState().updateMsfsModels({ cacheDirectory: 'C:/new' })
    await page.useGlobalSettingsStore.getState().updateMsfsModels({ vmrFiles: [] })
    scan.resolve(['C:/new/b.vmr'])
    await scanning

    expect(page.useGlobalSettingsStore.getState().msfsModels).toMatchObject({
      cacheDirectory: 'C:/new',
      vmrFiles: ['C:/new/b.vmr'],
    })
    expect(api.write.mock.calls.at(-1)?.[0].msfsModels).toMatchObject({
      cacheDirectory: 'C:/new',
      vmrFiles: ['C:/new/b.vmr'],
    })
  })

  it('completes a failed display migration when the model folder migration saves', async () => {
    settingsFile.fsltl = { ...settingsFile.fsltl, outputPath: 'C:/models' }
    useStorage({ 'settings-store': JSON.stringify({ state: { aircraft: { leaderDistance: 3 } } }) })
    api.write.mockRejectedValueOnce(new Error('write rejected'))
    await start()

    expect(localStorage.getItem('globalSettingsDisplayMigrationDone')).toBe('true')
    expect(localStorage.getItem('globalSettingsMsfsMigrationDone')).toBe('true')

    settingsFile.display = { ...settingsFile.display, leaderDistance: 4 }
    api.write.mockClear()
    const second = await start()

    expect(second.useGlobalSettingsStore.getState().display.leaderDistance).toBe(4)
    expect(api.write).not.toHaveBeenCalled()
  })

  it('lets a cleared cache folder win over one whose scan finishes later', async () => {
    settingsFile.msfsModels = { ...settingsFile.msfsModels, cacheDirectory: 'C:/old', vmrFiles: ['C:/old/a.vmr'] }
    const page = await start()
    const scan = deferred<string[]>()
    api.vmrFiles.mockImplementationOnce(() => scan.promise)

    const scanning = page.useGlobalSettingsStore.getState().updateMsfsModels({ cacheDirectory: 'C:/A' })
    await page.useGlobalSettingsStore.getState().updateMsfsModels({ cacheDirectory: null })
    scan.resolve(['C:/A/a.vmr'])
    await scanning

    expect(page.useGlobalSettingsStore.getState().msfsModels).toMatchObject({
      cacheDirectory: null,
      vmrFiles: ['C:/old/a.vmr'],
    })
    expect(api.write.mock.calls.at(-1)?.[0].msfsModels).toMatchObject({
      cacheDirectory: null,
      vmrFiles: ['C:/old/a.vmr'],
    })
  })

  it('lets the current cache folder chosen again win over a scan still running', async () => {
    api.vmrFiles.mockResolvedValue(['C:/X/keep.vmr'])
    const page = await start()
    await page.useGlobalSettingsStore.getState().updateMsfsModels({ cacheDirectory: 'C:/X' })
    const scan = deferred<string[]>()
    api.vmrFiles.mockImplementationOnce(() => scan.promise)

    const scanning = page.useGlobalSettingsStore.getState().updateMsfsModels({ cacheDirectory: 'C:/A' })
    await page.useGlobalSettingsStore.getState().updateMsfsModels({ cacheDirectory: 'C:/X' })
    scan.resolve(['C:/A/a.vmr'])
    await scanning

    expect(page.useGlobalSettingsStore.getState().msfsModels).toMatchObject({
      cacheDirectory: 'C:/X',
      vmrFiles: ['C:/X/keep.vmr'],
    })
    expect(api.write.mock.calls.at(-1)?.[0].msfsModels).toMatchObject({
      cacheDirectory: 'C:/X',
      vmrFiles: ['C:/X/keep.vmr'],
    })
  })

  it('keeps the folder whose scan finishes first when another folder is chosen meanwhile', async () => {
    const page = await start()
    const scanA = deferred<string[]>()
    api.vmrFiles.mockImplementationOnce(() => scanA.promise)
    api.vmrFiles.mockImplementationOnce(() => Promise.resolve(['C:/B/b.vmr']))

    const scanningA = page.useGlobalSettingsStore.getState().updateMsfsModels({ cacheDirectory: 'C:/A' })
    await page.useGlobalSettingsStore.getState().updateMsfsModels({ cacheDirectory: 'C:/B' })
    scanA.resolve(['C:/A/a.vmr'])
    await scanningA

    expect(page.useGlobalSettingsStore.getState().msfsModels).toMatchObject({
      cacheDirectory: 'C:/B',
      vmrFiles: ['C:/B/b.vmr'],
    })
    expect(api.write.mock.calls.at(-1)?.[0].msfsModels).toMatchObject({
      cacheDirectory: 'C:/B',
      vmrFiles: ['C:/B/b.vmr'],
    })
  })

  it('keeps other fields of a superseded folder choice', async () => {
    const page = await start()
    const scan = deferred<string[]>()
    api.vmrFiles.mockImplementationOnce(() => scan.promise)

    const scanning = page.useGlobalSettingsStore
      .getState()
      .updateMsfsModels({ cacheDirectory: 'C:/A', enableAig: false })
    await page.useGlobalSettingsStore.getState().updateMsfsModels({ cacheDirectory: null })
    scan.resolve(['C:/A/a.vmr'])
    await scanning

    expect(page.useGlobalSettingsStore.getState().msfsModels).toMatchObject({
      cacheDirectory: null,
      enableAig: false,
      vmrFiles: [],
    })
    expect(api.write.mock.calls.at(-1)?.[0].msfsModels).toMatchObject({
      cacheDirectory: null,
      enableAig: false,
      vmrFiles: [],
    })
  })

  it('recovers the FSLTL paths alone when a folder is chosen during the repair scan', async () => {
    const page = await start()
    localStorage.setItem('settings-store', JSON.stringify({ state: { fsltl: { outputPath: 'C:/recovered' } } }))
    const scan = deferred<string[]>()
    api.vmrFiles.mockImplementationOnce(() => scan.promise)
    api.vmrFiles.mockImplementationOnce(() => Promise.resolve(['C:/B/b.vmr']))

    const repairing = page.repairSettingsMigration()
    await page.useGlobalSettingsStore.getState().updateMsfsModels({ cacheDirectory: 'C:/B' })
    scan.resolve(['C:/recovered/a.vmr'])
    await repairing

    const state = page.useGlobalSettingsStore.getState()
    expect(state.fsltl.outputPath).toBe('C:/recovered')
    expect(state.msfsModels).toMatchObject({ cacheDirectory: 'C:/B', vmrFiles: ['C:/B/b.vmr'] })
    expect(api.write.mock.calls.at(-1)?.[0]).toMatchObject({
      fsltl: { outputPath: 'C:/recovered' },
      msfsModels: { cacheDirectory: 'C:/B', vmrFiles: ['C:/B/b.vmr'] },
    })
  })

  it('lets a folder chosen by the repair win over a scan still running', async () => {
    const page = await start()
    localStorage.setItem('settings-store', JSON.stringify({ state: { fsltl: { outputPath: 'C:/repair' } } }))
    const scan = deferred<string[]>()
    api.vmrFiles.mockImplementationOnce(() => scan.promise)
    api.vmrFiles.mockImplementationOnce(() => Promise.resolve(['C:/repair/r.vmr']))

    const scanning = page.useGlobalSettingsStore.getState().updateMsfsModels({ cacheDirectory: 'C:/A' })
    await page.repairSettingsMigration()
    scan.resolve(['C:/A/a.vmr'])
    await scanning

    const state = page.useGlobalSettingsStore.getState()
    expect(state.fsltl.outputPath).toBe('C:/repair')
    expect(state.msfsModels).toMatchObject({ cacheDirectory: 'C:/repair', vmrFiles: ['C:/repair/r.vmr'] })
    expect(api.write.mock.calls.at(-1)?.[0].msfsModels).toMatchObject({
      cacheDirectory: 'C:/repair',
      vmrFiles: ['C:/repair/r.vmr'],
    })
  })
})
