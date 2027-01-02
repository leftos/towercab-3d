import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { importData } from '@/services/ExportImportService'
import { buildImportTree, getAllLeafIds } from '@/services/SettingsTreeBuilder'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { withoutNightDarkening } from '@/stores/nightSettingsMigration'
import { useSettingsStore } from '@/stores/settingsStore'
import type { SelectiveExportData } from '@/types/exportImport'
import { DEFAULT_GLOBAL_SETTINGS, DEFAULT_SETTINGS } from '@/types/settings'
import { globalSettingsApi } from '@/utils/tauriApi'

// The persist middleware attaches `persist` only when `window.localStorage` exists at store creation.
const stored = vi.hoisted(() => {
  const items = new Map<string, string>()
  const localStorage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
    removeItem: (key: string) => items.delete(key),
  }
  const window = { localStorage, dispatchEvent: () => true }
  Object.defineProperty(globalThis, 'window', { value: window, configurable: true, writable: true })
  return items
})

const OLD_KEYS = { enableNightDarkening: true, nightDarkeningIntensity: 1, aircraftNightVisibility: 3 }

/** Node's file reads: the web type check knows neither Node's types nor the files of `tests/` */
const fs = (await import(`node:${'fs'}`)) as { readFileSync(path: URL, encoding: 'utf8'): string }
const fixture = new URL('../../../tests/fixtures/settings-export-old-v3.json', import.meta.url)
const OLD_FILE = JSON.parse(fs.readFileSync(fixture, 'utf8')) as SelectiveExportData

const graphics = () => useSettingsStore.getState().graphics

/** The graphics settings as version 52 stored them, two of them changed from their defaults */
function oldGraphics() {
  const { nightBrightness: _added, ...rest } = structuredClone(DEFAULT_SETTINGS.graphics)
  return { ...rest, ...OLD_KEYS, shadowDarkness: 0.6, showMoon: false }
}

const NEW_GRAPHICS = { ...DEFAULT_SETTINGS.graphics, shadowDarkness: 0.6, showMoon: false, nightBrightness: 0.16 }

function expectNoOldKeys(value: object): void {
  for (const key of Object.keys(OLD_KEYS)) expect(value).not.toHaveProperty(key)
}

/** Loads the store from what an older version stored, and returns what it stores in turn */
async function loadStored(state: object, version: number) {
  stored.set('settings-store', JSON.stringify({ state, version }))
  await useSettingsStore.persist.rehydrate()
  return JSON.parse(stored.get('settings-store') ?? '{}')
}

beforeEach(() => {
  vi.spyOn(globalSettingsApi, 'write').mockResolvedValue(undefined)
  vi.stubGlobal('APP_VERSION', '9.8.7')
  useSettingsStore.getState().resetToDefaults()
  useGlobalSettingsStore.setState({ ...structuredClone(DEFAULT_GLOBAL_SETTINGS), initialized: true })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('withoutNightDarkening', () => {
  it('takes the three settings out and leaves the others', () => {
    expect(withoutNightDarkening({ ...OLD_KEYS, showMoon: false })).toEqual({ showMoon: false })
    expect(withoutNightDarkening({ showMoon: false })).toEqual({ showMoon: false })
  })

  it.each([undefined, null])('gives %s back as it is', (graphics) => {
    expect(withoutNightDarkening(graphics)).toBe(graphics)
  })
})

describe('a stored version 52 state', () => {
  it('loses the night darkening settings, starts at the default brightness and keeps the rest', async () => {
    useSettingsStore.getState().updateGraphicsSettings({ nightBrightness: 0.3 })
    const persisted = await loadStored({ ...structuredClone(DEFAULT_SETTINGS), graphics: oldGraphics() }, 52)
    expect(persisted.version).toBe(57)
    expect(persisted.state.graphics).toEqual(NEW_GRAPHICS)
    expect(graphics()).toEqual(NEW_GRAPHICS)
  })

  it('loads without them', async () => {
    const state = { ...structuredClone(DEFAULT_SETTINGS), graphics: withoutNightDarkening(oldGraphics()) }
    expect((await loadStored(state, 52)).version).toBe(57)
    expect(graphics()).toEqual(NEW_GRAPHICS)
  })

  it('loads without a graphics group', async () => {
    const { graphics: _graphics, ...state } = structuredClone(DEFAULT_SETTINGS)
    expect((await loadStored(state, 52)).version).toBe(57)
    expect(graphics()).toEqual(DEFAULT_SETTINGS.graphics)
  })
})

it('loses what the version 25 step sets again in an older state', async () => {
  await loadStored({ ...structuredClone(DEFAULT_SETTINGS), graphics: oldGraphics() }, 24)
  expectNoOldKeys(graphics())
  expect(graphics().nightBrightness).toBe(0.16)
})

describe('an old settings file', () => {
  it.each([
    ['grouped', { graphics: oldGraphics() }],
    ['flat', { cesiumIonToken: '', ...OLD_KEYS, shadowDarkness: 0.6 }],
  ])('of the %s kind imports without the night darkening settings', (_kind, contents) => {
    expect(useSettingsStore.getState().importSettings(JSON.stringify(contents))).toBe(true)
    expectNoOldKeys(graphics())
    expect(graphics().shadowDarkness).toBe(0.6)
    expect(graphics().nightBrightness).toBe(0.16)
  })

  it('of version 3 imports the same as one that never held them', async () => {
    const importAll = (file: SelectiveExportData) =>
      importData(file, { selectedIds: new Set(getAllLeafIds(buildImportTree(file))), mergeMode: 'merge' })
    const oldValues = OLD_FILE.localSettings?.graphics as Record<string, unknown>
    expect(Object.keys(oldValues)).toEqual(expect.arrayContaining(Object.keys(OLD_KEYS)))

    const result = await importAll(OLD_FILE)

    expect(result.success).toBe(true)
    expectNoOldKeys(graphics())
    expect(graphics().shadowDarkness).toBe(0.8)
    const without = { ...OLD_FILE.localSettings, graphics: withoutNightDarkening(oldValues) }
    expect(await importAll({ ...OLD_FILE, localSettings: without } as SelectiveExportData)).toEqual(result)
  })
})
