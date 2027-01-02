import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { importData } from '@/services/ExportImportService'
import { buildImportTree, getAllLeafIds } from '@/services/SettingsTreeBuilder'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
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

const tugs = () => useSettingsStore.getState().graphics.pushbackTugs
const persisted = () => JSON.parse(stored.get('settings-store') ?? '{}')

/** Loads a stored state of the given version with the given graphics group */
async function load(version: number, graphics: object): Promise<void> {
  const state = { ...structuredClone(DEFAULT_SETTINGS), graphics }
  stored.set('settings-store', JSON.stringify({ state, version }))
  await useSettingsStore.persist.rehydrate()
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(globalSettingsApi, 'write').mockResolvedValue(undefined)
  useSettingsStore.getState().resetToDefaults()
  useGlobalSettingsStore.setState({ ...structuredClone(DEFAULT_GLOBAL_SETTINGS), initialized: true })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the pushback tugs', () => {
  it('are on in a new install', () => {
    expect(DEFAULT_SETTINGS.graphics.pushbackTugs).toBe(true)
    expect(tugs()).toBe(true)
  })

  it('are added switched on to a stored version 55 state, which keeps its other graphics settings', async () => {
    const { pushbackTugs: _tugs, ...graphics } = structuredClone(DEFAULT_SETTINGS.graphics)
    const chosen = { ...graphics, shadowDarkness: 0.6, showMoon: false }
    useSettingsStore.getState().updateGraphicsSettings({ pushbackTugs: false })
    await load(55, chosen)
    expect(persisted().version).toBe(57)
    expect(persisted().state.graphics).toEqual({ ...chosen, pushbackTugs: true })
    expect(tugs()).toBe(true)
  })

  it('come back on for a stored version 56 state that has them off', async () => {
    const chosen = { ...structuredClone(DEFAULT_SETTINGS.graphics), pushbackTugs: false, showMoon: false }
    await load(56, chosen)
    expect(persisted().version).toBe(57)
    expect(persisted().state.graphics).toEqual({ ...chosen, pushbackTugs: true })
    expect(tugs()).toBe(true)
  })

  it('stay off for a stored version 57 state that has them off', async () => {
    await load(57, { ...structuredClone(DEFAULT_SETTINGS.graphics), pushbackTugs: false })
    expect(persisted().version).toBe(57)
    expect(tugs()).toBe(false)
  })

  it.each([false, true])('are read as %s from a settings file that names them', async (pushbackTugs) => {
    const file: SelectiveExportData = {
      version: 3,
      exportDate: '2024-01-02T03:04:05Z',
      appVersion: '0.0.1',
      airports: {},
      exportedPaths: ['graphics.pushbackTugs'],
      localSettings: { graphics: { pushbackTugs } },
    } as unknown as SelectiveExportData
    useSettingsStore.getState().updateGraphicsSettings({ pushbackTugs: !pushbackTugs })
    const ids = getAllLeafIds(buildImportTree(file))
    await importData(file, { selectedIds: new Set(ids), mergeMode: 'merge' })
    expect(tugs()).toBe(pushbackTugs)
  })
})
