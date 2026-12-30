import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SETTINGS } from '@/components/UI/settings/registry'
import { exportSelectiveData, importData } from '@/services/ExportImportService'
import { buildExportTree, buildImportTree, getAllLeafIds } from '@/services/SettingsTreeBuilder'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { useSettingsStore } from '@/stores/settingsStore'
import type { ExportData, SelectiveExportData } from '@/types/exportImport'
import { DEFAULT_GLOBAL_SETTINGS } from '@/types/settings'
import { globalSettingsApi } from '@/utils/tauriApi'
import oldFixture from './fixtures/settings-export-old-v3.json'

type SettingsFile = ExportData | SelectiveExportData

const OLD_FILE = oldFixture as unknown as SelectiveExportData
const SHADOWS = 'settings.scene.shadows'

const graphics = () => useSettingsStore.getState().graphics
const leavesOf = (data: SettingsFile) => getAllLeafIds(buildImportTree(data))
const importIds = (data: SettingsFile, ids: string[]) =>
  importData(data, { selectedIds: new Set(ids), mergeMode: 'merge' })

/** The old version 3 file with the old switch as given */
const oldFile = (aircraftShadowsOnly: unknown) =>
  ({
    ...OLD_FILE,
    localSettings: {
      ...OLD_FILE.localSettings,
      graphics: { ...OLD_FILE.localSettings?.graphics, aircraftShadowsOnly },
    },
  }) as unknown as SelectiveExportData

/** A version 3 file that holds nothing but the old switch */
const onlyInVersion3 = (aircraftShadowsOnly: unknown) =>
  ({ ...OLD_FILE, airports: {}, globalSettings: {}, localSettings: { graphics: { aircraftShadowsOnly } } }) as unknown as SettingsFile

/** A version 2 file that holds nothing but the given settings */
const version2File = (globalSettings: Record<string, unknown>): SettingsFile => ({
  version: 2,
  exportDate: '2024-01-02T03:04:05Z',
  appVersion: '0.0.1',
  airports: {},
  globalSettings,
})
const grouped = (aircraftShadowsOnly: unknown) => version2File({ graphics: { aircraftShadowsOnly } })
const flat = (aircraftShadowsOnly: unknown) => version2File({ cesiumIonToken: '', aircraftShadowsOnly })

beforeEach(() => {
  // The stores warn that this Node run has nothing to save to
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(globalSettingsApi, 'write').mockResolvedValue(undefined)
  vi.stubGlobal('window', { dispatchEvent: vi.fn() })
  vi.stubGlobal('APP_VERSION', '9.8.7')
  useSettingsStore.getState().resetToDefaults()
  useGlobalSettingsStore.setState({ ...structuredClone(DEFAULT_GLOBAL_SETTINGS), initialized: true })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('building shadows in a file', () => {
  it.each([
    ['version 3', true, false, oldFile],
    ['version 3', false, true, oldFile],
    ['grouped version 2', true, false, grouped],
    ['grouped version 2', false, true, grouped],
    ['flat version 2', true, false, flat],
    ['flat version 2', false, true, flat],
  ] as const)('of %s with the old switch %s is listed and imports %s', async (_version, old, expected, fileOf) => {
    const file = fileOf(old)
    useSettingsStore.getState().updateGraphicsSettings({ buildingShadows: !expected })
    expect(leavesOf(file)).toContain(SHADOWS)
    await importIds(file, [SHADOWS])
    expect(graphics().buildingShadows).toBe(expected)
    expect(graphics()).not.toHaveProperty('aircraftShadowsOnly')
  })

  it.each([
    ['version 3', onlyInVersion3],
    ['version 2', grouped],
  ] as const)('shows its row alone for a %s file that holds nothing but the old switch', (_version, fileOf) => {
    const sections = buildImportTree(fileOf(true)).flatMap((root) => root.children ?? [])
    const leaves = sections.flatMap((category) => category.children ?? [])
    expect(leaves.map(({ id, settingCount }) => [id, settingCount])).toEqual([[SHADOWS, 1]])
    const row = SETTINGS.find((def) => def.fileKeys.includes('graphics.buildingShadows'))
    expect(row?.id).toBe('scene.shadows.buildings')
  })

  it.each([
    ['version 3', onlyInVersion3],
    ['grouped version 2', grouped],
  ] as const)('leaves out an old switch that is null in a %s file, and says so', async (_version, fileOf) => {
    useSettingsStore.getState().updateGraphicsSettings({ buildingShadows: false })
    const file = fileOf(null)
    const result = await importIds(file, leavesOf(file))
    expect(result.message).toBe('Nothing was imported: 1 setting was left out because its value was not valid.')
    expect(graphics().buildingShadows).toBe(false)
  })

  it.each([true, false])('brings %s back from a file this version wrote', async (buildingShadows) => {
    useSettingsStore.getState().updateGraphicsSettings({ buildingShadows })
    const written = exportSelectiveData(new Set(getAllLeafIds(buildExportTree())))
    const file = JSON.parse(JSON.stringify(written)) as SelectiveExportData
    expect(file.localSettings?.graphics).not.toHaveProperty('aircraftShadowsOnly')
    useSettingsStore.getState().updateGraphicsSettings({ buildingShadows: !buildingShadows })
    await importIds(file, leavesOf(file))
    expect(graphics().buildingShadows).toBe(buildingShadows)
  })
})
