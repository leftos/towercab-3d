import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { importData } from '@/services/ExportImportService'
import { buildImportTree, getAllLeafIds } from '@/services/SettingsTreeBuilder'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { useSettingsStore } from '@/stores/settingsStore'
import type { ExportData, SelectiveExportData } from '@/types/exportImport'
import { DEFAULT_GLOBAL_SETTINGS } from '@/types/settings'
import { globalSettingsApi } from '@/utils/tauriApi'
import oldFixture from './fixtures/settings-export-old-v3.json'

const OLD_FILE = oldFixture as unknown as SelectiveExportData

const GROUPED = {
  ...OLD_FILE,
  localSettings: { ...oldFixture.localSettings, weather: { ...oldFixture.localSettings.weather, showBabylonFog: false } },
} as unknown as SelectiveExportData

const FLAT = {
  version: 2,
  exportDate: '2026-01-02T03:04:05.000Z',
  appVersion: '0.0.15',
  globalSettings: { cesiumIonToken: '', showBabylonFog: false },
  airports: {},
} as unknown as ExportData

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

describe('a settings file that names the fog setting by its old key', () => {
  it.each([
    ['grouped version 3', GROUPED],
    ['flat', FLAT],
  ])('of the %s kind turns the visible fog off', async (_kind, file) => {
    const selectedIds = new Set(getAllLeafIds(buildImportTree(file)))

    const result = await importData(file, { selectedIds, mergeMode: 'merge' })

    expect(result.success).toBe(true)
    expect(useSettingsStore.getState().weather.showFog).toBe(false)
    expect(useSettingsStore.getState().weather).not.toHaveProperty('showBabylonFog')
  })
})
