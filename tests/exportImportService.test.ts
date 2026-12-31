import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SETTINGS } from '@/components/UI/settings/registry'
import { REGISTRY_PAGES } from '@/components/UI/settings/registry/pages'
import type { ControlSpec, SettingDef, SettingValue, SharedStore } from '@/components/UI/settings/registry/types'
import { currentSettings, settingParts } from '@/components/UI/settings/settingAccess'
import { switchTrafficSource } from '@/components/UI/settings/trafficSource'
import { exportSelectiveData, IMPORT_OUTCOME, importData, NOT_LOADED } from '@/services/ExportImportService'
import { buildExportTree, buildImportTree, getAllLeafIds } from '@/services/SettingsTreeBuilder'
import { FLAT_KEY_PATHS } from '@/services/flatFileKeys'
import { leafId } from '@/services/settingsFileLeaves'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { migrateOldSettings, useSettingsStore } from '@/stores/settingsStore'
import { createMainViewport } from '@/stores/viewport/viewportHelpers'
import { useViewportStore } from '@/stores/viewportStore'
import type { AirportViewportConfig, DataSourceType } from '@/types'
import type { ExportData, SelectiveExportData } from '@/types/exportImport'
import { DEFAULT_GLOBAL_SETTINGS } from '@/types/settings'
import { withBuildingShadows } from '@/utils/buildingShadows'
import { withBuildings3D } from '@/utils/buildings3D'
import { globalSettingsApi } from '@/utils/tauriApi'
import oldFixture from './fixtures/settings-export-old-v3.json'

// Switching the source starts and stops the traffic downloads; here it only writes the setting
vi.mock('@/components/UI/settings/trafficSource', () => ({
  switchTrafficSource: vi.fn((store: SharedStore, dataSource: DataSourceType) =>
    store.updateRealTraffic({ dataSource }),
  ),
  connectRealTraffic: vi.fn(),
}))

vi.mock('@/services/AircraftModelService', () => ({ aircraftModelService: { clearCache: vi.fn() } }))

vi.mock('@/services/MSFSModelConversionService', () => ({
  MSFSModelConversionService: { indexSourceOnDemand: vi.fn() },
}))

vi.mock('@/stores/indexingStore', () => ({
  useIndexingStore: {
    getState: () => ({ startIndexing: vi.fn(), updateProgress: vi.fn(), finishIndexing: vi.fn(), cancel: vi.fn() }),
  },
}))

const OLD_FILE = oldFixture as unknown as SelectiveExportData
/** The message of an outcome, with what follows it */
const said = (outcome: keyof typeof IMPORT_OUTCOME, rest: string) =>
  expect.stringMatching(new RegExp(`^${IMPORT_OUTCOME[outcome]}\\b${rest}$`))
const DARKNESS = 'settings.scene.shadows'
const QUALITY = 'settings.scene.picture-quality'
const VIEWS = 'settings.views.metar-overlay-and-aircraft-panel'

const EXPORTED = SETTINGS.filter((def) => def.fileKeys !== 'machine')

/** Every value a file can hold that has no registry entry */
const UNREGISTERED = {
  device: [
    'ui.showMetarOverlay',
    'ui.aircraftPanelWidth',
    'ui.aircraftPanelHeight',
    'aircraft.pinFollowedAircraftToTop',
    'camera.binocularStrength',
    'ui.askToContributePositions',
    'ui.deviceOptimizationPromptDismissed',
    'ui.keyboardCheatsheetDismissed',
  ],
  shared: [
    'airports.defaultIcao',
    'airports.recentAirports',
    'airports.vatsimFavorites',
    'airports.realtrafficFavorites',
    'imagery.provider',
  ],
}

const at = (values: unknown, path: string): unknown =>
  path.split('.').reduce((held, name) => (held as Record<string, unknown> | undefined)?.[name], values)

const device = () => useSettingsStore.getState()
const shared = () => useGlobalSettingsStore.getState()

/** Every value a settings file can hold, under its key, as the stores have it now */
function exportableValues(): Record<string, unknown> {
  const values: Record<string, unknown> = {}
  for (const def of EXPORTED) {
    const store = def.scope === 'device' ? device() : shared()
    for (const key of def.fileKeys) values[`${def.scope}:${key}`] = at(store, key)
  }
  for (const key of UNREGISTERED.device) values[`device:${key}`] = at(device(), key)
  for (const key of UNREGISTERED.shared) values[`shared:${key}`] = at(shared(), key)
  return values
}

function resetStores(): void {
  useSettingsStore.getState().resetToDefaults()
  useGlobalSettingsStore.setState({ ...structuredClone(DEFAULT_GLOBAL_SETTINGS), initialized: true })
  useViewportStore.setState({ airportViewportConfigs: {} })
}

/** A valid value the control can set, other than the given one */
function otherValue(control: ControlSpec, value: SettingValue): SettingValue {
  switch (control.kind) {
    case 'toggle':
      return !value
    case 'text':
      return `${value}x`
    case 'slider':
      return value === control.max ? control.min : control.max
    case 'axes':
      return { invertX: true, invertY: false }
    case 'select':
    case 'segmented':
      return control.options.map((option) => option.value).filter((option) => option !== value)[0]
  }
}

async function changeSetting(def: SettingDef): Promise<void> {
  for (const part of settingParts(def)) await part.write(otherValue(part.control, part.read(currentSettings())))
}

/** Every value a file can hold, set to another than its default, with either imagery provider's colors */
async function changeEverySetting(): Promise<void> {
  for (const def of EXPORTED) await changeSetting(def)
  useGlobalSettingsStore.setState({ imagery: { ...shared().imagery, provider: 'google' } })
  for (const def of EXPORTED.filter((entry) => entry.id.startsWith('connections.imagery.'))) await changeSetting(def)
  useGlobalSettingsStore.setState({
    airports: {
      defaultIcao: 'KOAK',
      recentAirports: ['KOAK', 'KSFO'],
      vatsimFavorites: ['KBOS'],
      realtrafficFavorites: ['EDDF'],
    },
  })
  useSettingsStore.setState(({ ui, aircraft, camera }) => ({
    camera: { ...camera, binocularStrength: 12 },
    aircraft: { ...aircraft, pinFollowedAircraftToTop: false },
    ui: {
      ...ui,
      showMetarOverlay: true,
      aircraftPanelWidth: 333,
      aircraftPanelHeight: 444,
      askToContributePositions: false,
      deviceOptimizationPromptDismissed: true,
      keyboardCheatsheetDismissed: true,
    },
  }))
}

const exportAll = () => exportSelectiveData(new Set(getAllLeafIds(buildExportTree())))
/** What a file holds once it was saved and read back */
const saved = <T>(data: T): T => JSON.parse(JSON.stringify(data)) as T
const leavesOf = (data: ExportData | SelectiveExportData) => new Set(getAllLeafIds(buildImportTree(data)))
const importAll = (data: ExportData | SelectiveExportData) =>
  importData(data, { selectedIds: leavesOf(data), mergeMode: 'merge' })
const importOnly = (data: ExportData | SelectiveExportData, ...ids: string[]) =>
  importData(data, { selectedIds: new Set(ids), mergeMode: 'merge' })

/** A version 3 file with only the given groups */
function fileWith(
  localSettings: Record<string, unknown>,
  globalSettings: Record<string, unknown> = {},
): SelectiveExportData {
  return {
    version: 3,
    exportDate: '2026-01-02T03:04:05Z',
    appVersion: '0.0.1',
    airports: {},
    exportedPaths: [],
    localSettings,
    globalSettings,
  }
}

/** A file of the versions before the selective one, whose settings are the whole device store */
function olderFile(version: number, globalSettings: Record<string, unknown>): ExportData {
  return { version, exportDate: '2024-01-02T03:04:05Z', appVersion: '0.0.1', airports: {}, globalSettings }
}

beforeEach(() => {
  // The stores warn that this Node run has nothing to save to
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(globalSettingsApi, 'write').mockResolvedValue(undefined)
  vi.stubGlobal('window', { dispatchEvent: vi.fn() })
  vi.stubGlobal('APP_VERSION', '9.8.7')
  resetStores()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('exportSelectiveData', () => {
  it('writes version 3 with the app version and the ticked leaves', () => {
    const data = exportSelectiveData(new Set([DARKNESS]))
    expect(data).toMatchObject({ version: 3, appVersion: '9.8.7', exportedPaths: [DARKNESS], airports: {} })
    expect(Object.keys(data.localSettings ?? {})).toEqual(['graphics'])
    expect(data.globalSettings).toBeUndefined()
    expect(at(data.localSettings, 'graphics.shadowDarkness')).toBe(0.5)
    expect(at(data.localSettings, 'graphics.insetGraphics.shadows')).toBe(device().graphics.insetGraphics.shadows)
    expect(at(data.localSettings, 'graphics.msaaSamples')).toBeUndefined()
  })

  it('writes no key, no token and no setting of one machine', async () => {
    const { cesium, realtraffic, vnas } = device()
    useSettingsStore.setState({
      cesium: { ...cesium, cesiumIonToken: 'secret-1' },
      realtraffic: { ...realtraffic, licenseKey: 'secret-2' },
      vnas: { ...vnas, yaatLocalUrl: 'http://secret-3' },
    })
    useGlobalSettingsStore.setState({
      cesiumIonToken: 'secret-4',
      imagery: { ...shared().imagery, googleMapsApiKey: 'secret-5' },
      realtraffic: { ...shared().realtraffic, licenseKey: 'secret-6' },
    })
    const text = JSON.stringify(exportAll())
    for (const name of [
      'secret-',
      'cesiumIonToken',
      'googleMapsApiKey',
      'licenseKey',
      'authToken',
      'allowNonLocalClients',
      'yaatLocalUrl',
      'renderingBackend',
    ]) {
      expect(text).not.toContain(name)
    }
  })

  it('writes the chosen imagery provider and nothing of the stored Google key', () => {
    useGlobalSettingsStore.setState({
      imagery: { ...shared().imagery, provider: 'google', googleMapsApiKey: 'made-up-google-key' },
    })
    const data = exportAll()
    expect(at(data.globalSettings, 'imagery.provider')).toBe('google')
    expect(JSON.stringify(data)).not.toContain('made-up-google-key')
  })

  it('no longer writes the device copies that nothing reads', () => {
    const { localSettings, globalSettings } = exportAll()
    for (const key of ['ui.theme', 'weather.cloudOpacity', 'memory.diskCacheSizeGB', 'aircraft.datablockMode', 'fsltl']) {
      expect(at(localSettings, key)).toBeUndefined()
    }
    expect(Object.keys(globalSettings ?? {}).sort()).toEqual([
      'airports',
      'display',
      'imagery',
      'msfsModels',
      'realtraffic',
    ])
  })
})

/** What stands at each path of a file's settings, named by its kind */
function kindsByPath(value: unknown, path = ''): Map<string, string> {
  const kinds = new Map<string, string>()
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return kinds.set(path, Array.isArray(value) ? 'array' : typeof value)
  }
  if (path) kinds.set(path, 'object')
  for (const [name, held] of Object.entries(value)) {
    for (const [inner, kind] of kindsByPath(held, path ? `${path}.${name}` : name)) kinds.set(inner, kind)
  }
  return kinds
}

describe('a new file in an older app', () => {
  it.each(['localSettings', 'globalSettings'] as const)('has the shape the older code read in %s', (half) => {
    const written = kindsByPath(saved(exportAll())[half])
    const read = kindsByPath(OLD_FILE[half])
    const both = [...read.keys()].filter((path) => written.has(path))
    expect(both.length).toBeGreaterThan(0)
    expect(both.map((path) => [path, written.get(path)])).toEqual(both.map((path) => [path, read.get(path)]))
    for (const [path, kind] of written) if (!path.includes('.')) expect(kind).toBe('object')
  })
})

describe('importing what was exported', () => {
  it('gives every setting its exported value back', async () => {
    const defaults = exportableValues()
    await changeEverySetting()
    const changed = exportableValues()
    for (const def of EXPORTED) {
      const keys = def.fileKeys as readonly string[]
      expect(keys.some((key) => !Object.is(changed[`${def.scope}:${key}`], defaults[`${def.scope}:${key}`]))).toBe(true)
    }
    const data = saved(exportAll())
    resetStores()
    expect(exportableValues()).toEqual(defaults)
    // The file asks for RealTraffic, which is taken only where a key is stored
    useGlobalSettingsStore.setState({ realtraffic: { ...shared().realtraffic, licenseKey: 'made-up' } })
    // And Google Maps, which is taken likewise
    useGlobalSettingsStore.setState({ imagery: { ...shared().imagery, googleMapsApiKey: 'made-up' } })

    const result = await importAll(data)

    expect(result).toMatchObject({ success: true, complete: true, message: said('some', ' settings') })
    expect(exportableValues()).toEqual(changed)
  })

  it('names the quality level the imported values match', async () => {
    useSettingsStore.getState().applyQualityLevel('low')
    const data = saved(exportAll())
    resetStores()
    await importAll(data)
    expect(device().chosenQualityLevel).toBe('low')
  })

  it("keeps this device's answers to the scenery prompts, which are in no file it writes", async () => {
    const others = { sceneryBannerDismissed: ['KOAK'], sceneryAnnounced: ['KOAK'] }
    useSettingsStore.getState().updateUISettings(others)
    const data = saved(exportAll())
    const ui = at(data.localSettings, 'ui') as object
    expect(ui).not.toHaveProperty('sceneryBannerDismissed')
    expect(ui).not.toHaveProperty('sceneryAnnounced')
    const answered = { sceneryBannerDismissed: ['KSFO'], sceneryAnnounced: ['KSFO', 'KMRY'] }
    useSettingsStore.getState().updateUISettings(answered)

    const result = await importAll({ ...data, localSettings: { ...data.localSettings, ui: { ...ui, ...others } } })

    expect(result.success).toBe(true)
    expect(device().ui).toMatchObject(answered)
  })
})

describe('importing a part of a file', () => {
  it('changes the one setting the file holds and nothing else in its group', async () => {
    useSettingsStore.getState().updateGraphicsSettings({ shadowMapSize: 8192, enableHdr: true, shadowSoftness: false })
    const before = exportableValues()
    await importAll(fileWith({ graphics: { shadowDarkness: 0.9 } }))
    expect(exportableValues()).toEqual({ ...before, 'device:graphics.shadowDarkness': 0.9 })
  })

  it('imports only the ticked one of two sections', async () => {
    const data = fileWith({ graphics: { shadowDarkness: 0.9, enableHdr: true }, ui: { aircraftPanelWidth: 400 } })
    expect([...leavesOf(data)].sort()).toEqual([QUALITY, DARKNESS, VIEWS].sort())
    await importOnly(data, QUALITY)
    expect(device().graphics.enableHdr).toBe(true)
    expect(device().graphics.shadowDarkness).toBe(0.5)
    expect(device().ui.aircraftPanelWidth).toBe(280)
  })

  it('leaves the main or the inset half of a pair the file lacks', async () => {
    const { graphics } = device()
    useSettingsStore.setState({
      graphics: {
        ...graphics,
        msaaSamples: 8,
        maxFramerate: 30,
        insetGraphics: { ...graphics.insetGraphics, msaa: 'medium', maxFramerate: 144 },
      },
    })
    await importAll(fileWith({ graphics: { msaaSamples: 2, insetGraphics: { maxFramerate: 60 } } }))
    expect(device().graphics.msaaSamples).toBe(2)
    expect(device().graphics.insetGraphics.msaa).toBe('medium')
    expect(device().graphics.maxFramerate).toBe(30)
    expect(device().graphics.insetGraphics.maxFramerate).toBe(60)
  })

  it('leaves the inset switch when the file turns only the main one off', async () => {
    const { graphics } = device()
    useSettingsStore.setState({
      graphics: { ...graphics, enableShadows: true, insetGraphics: { ...graphics.insetGraphics, shadows: true } },
    })
    await importAll(fileWith({ graphics: { enableShadows: false } }))
    expect(device().graphics.enableShadows).toBe(false)
    expect(device().graphics.insetGraphics.shadows).toBe(true)
  })

  it('leaves one axis when the file holds the other', async () => {
    useSettingsStore.getState().updateCameraSettings({ mouseInvert: { invertX: false, invertY: true } })
    await importAll(fileWith({ camera: { mouseInvert: { invertX: true } } }))
    expect(device().camera.mouseInvert).toEqual({ invertX: true, invertY: true })
  })

  it("takes one imagery provider's colors and the chosen provider, and leaves the other's colors", async () => {
    useGlobalSettingsStore.setState({ imagery: { ...shared().imagery, googleMapsApiKey: 'made-up' } })
    await importAll(fileWith({}, { imagery: { provider: 'google', googleAdjustments: { saturation: 1.5 } } }))
    expect(shared().imagery).toEqual({
      ...DEFAULT_GLOBAL_SETTINGS.imagery,
      googleMapsApiKey: 'made-up',
      provider: 'google',
      googleAdjustments: { ...DEFAULT_GLOBAL_SETTINGS.imagery.googleAdjustments, saturation: 1.5 },
    })
  })
})

describe('older files', () => {
  it('imports what a version 3 file from before the registry holds, without its dead copies', async () => {
    const before = exportableValues()
    const result = await importAll(OLD_FILE)
    expect(result).toMatchObject({ success: true, complete: true, message: said('some', ' settings\\b.*\\b1 airport') })
    const after = exportableValues()
    const local = OLD_FILE.localSettings
    const graphics = withBuildingShadows(local?.graphics)
    const heldLocal = { ...local, cesium: withBuildings3D(local?.cesium), graphics }
    for (const [key, value] of Object.entries(before)) {
      const [scope, path] = key.split(':')
      const held = at(scope === 'device' ? heldLocal : OLD_FILE.globalSettings, path)
      expect([key, after[key]]).toEqual([key, held === undefined ? value : held])
    }
    expect(device().ui.theme).toBe('dark')
    expect(device().fsltl.outputPath).toBeNull()
    expect(shared().fsltl).toEqual(DEFAULT_GLOBAL_SETTINGS.fsltl)
    expect(shared().display).toEqual(DEFAULT_GLOBAL_SETTINGS.display)
    expect(useViewportStore.getState().airportViewportConfigs.KOAK).toEqual(OLD_FILE.airports.KOAK)
  })

  it('imports what a version 2 file holds, whose settings are the whole device store', async () => {
    const file = olderFile(2, {
      cesium: { cesiumIonToken: 'OLD-token', terrainQuality: 5 },
      graphics: { shadowDarkness: 0.7, insetGraphics: { cache: 'minimal' } },
      realtraffic: { dataSource: 'realtraffic', licenseKey: 'OLD-key', radiusNm: 42 },
      vnas: { yaatLocalUrl: 'http://example.test' },
      aircraft: { datablockMode: 'none' },
      chosenQualityLevel: 'low',
      customQuality: null,
    })
    const before = exportableValues()
    expect(await importAll(file)).toMatchObject({ success: true })
    expect(exportableValues()).toEqual({
      ...before,
      'device:cesium.terrainQuality': 5,
      'device:graphics.shadowDarkness': 0.7,
      'device:graphics.insetGraphics.cache': 'minimal',
    })
    expect(device().cesium.cesiumIonToken).toBe('')
    expect(device().realtraffic.licenseKey).toBe('')
    expect(device().vnas.yaatLocalUrl).toBe('http://localhost:5130')
  })

  it('imports what a flat first-format file holds, and gives nothing it lacks a default', async () => {
    useSettingsStore.getState().updateGraphicsSettings({ shadowMapSize: 8192 })
    const file = olderFile(1, {
      cesiumIonToken: 'OLD-token',
      terrainQuality: 5,
      modelBrightness: 2.2,
      shadowDarkness: 0.3,
      showMetarOverlay: true,
    })
    useSettingsStore.getState().updateGraphicsSettings({ shadowDarkness: 0.6 })
    const before = exportableValues()
    expect(await importAll(file)).toMatchObject({ success: true })
    expect(exportableValues()).toEqual({
      ...before,
      'device:cesium.terrainQuality': 5,
      'device:graphics.builtinModelBrightness': 2.2,
      'device:graphics.shadowDarkness': 0.3,
      'device:ui.showMetarOverlay': true,
    })
    expect(device().cesium.cesiumIonToken).toBe('')
  })
})

describe('3D buildings in a file', () => {
  const BUILDINGS = 'settings.scene.buildings'
  /** The old file with the old switch as given */
  const oldFile = (show3DBuildings: boolean) =>
    ({
      ...OLD_FILE,
      localSettings: { ...OLD_FILE.localSettings, cesium: { ...OLD_FILE.localSettings?.cesium, show3DBuildings } },
    }) as unknown as SelectiveExportData
  const only = (show3DBuildings: boolean) => olderFile(2, { cesium: { show3DBuildings } })

  it.each([
    ['version 3', false, 'off', oldFile],
    ['version 3', true, 'all', oldFile],
    ['version 2', false, 'off', only],
    ['version 2', true, 'all', only],
  ] as const)('of %s with the old switch %s is listed and imports %s', async (_version, old, expected, fileOf) => {
    const file = fileOf(old)
    useSettingsStore.getState().updateCesiumSettings({ buildings3D: 'cab' })
    expect(leavesOf(file)).toContain(BUILDINGS)
    await importOnly(file, BUILDINGS)
    expect(device().cesium.buildings3D).toBe(expected)
    expect(device().cesium).not.toHaveProperty('show3DBuildings')
  })

  it('shows its row for a file that holds nothing but the old switch', () => {
    const sections = buildImportTree(only(true)).flatMap((root) => root.children ?? [])
    const leaves = sections.flatMap((category) => category.children ?? [])
    expect(leaves.map(({ id, settingCount }) => [id, settingCount])).toEqual([[BUILDINGS, 1]])
    const row = SETTINGS.find((def) => def.fileKeys.includes('cesium.buildings3D'))
    expect(row?.id).toBe('scene.buildings.show')
  })

  it('leaves out an old switch that is null, and says so', async () => {
    useSettingsStore.getState().updateCesiumSettings({ buildings3D: 'cab' })
    const result = await importAll(fileWith({ cesium: { show3DBuildings: null } }))
    expect(result.message).toBe('Nothing was imported: 1 setting was left out because its value was not valid.')
    expect(device().cesium.buildings3D).toBe('cab')
  })

  it('brings Tower cab only back from a file this version wrote', async () => {
    useSettingsStore.getState().updateCesiumSettings({ buildings3D: 'cab' })
    const file = saved(exportAll())
    resetStores()
    expect(device().cesium.buildings3D).toBe('all')
    await importAll(file)
    expect(device().cesium.buildings3D).toBe('cab')
  })
})

describe('settings nothing reads any more', () => {
  it('are ignored without a complaint and not counted, whatever their value', async () => {
    const camera = { defaultFov: 500, cameraSpeed: 9 }
    expect([...leavesOf(fileWith({ camera }))]).toEqual([])
    const result = await importAll(fileWith({ camera, graphics: { shadowDarkness: 0.9 } }))
    expect(result).toMatchObject({ success: true, complete: true, message: said('some', ' settings') })
    expect(device().camera).toMatchObject({ defaultFov: 60, cameraSpeed: 5 })
  })
})

describe('values a file may not set', () => {
  const hostile = fileWith(
    { cesium: { cesiumIonToken: 'OLD-token' }, vnas: { yaatLocalUrl: 'http://example.test' } },
    {
      cesiumIonToken: 'OLD-token',
      renderingBackend: 'vulkan',
      imagery: { googleMapsApiKey: 'OLD-key' },
      realtraffic: { licenseKey: 'OLD-key' },
      disabledMods: ['a'],
      server: { port: 9000, enabled: true, minimizeToTray: false, allowNonLocalClients: true, authToken: 'OLD-token' },
    },
  )

  it('imports nothing from the server block, no address, no backend and no key, whatever is ticked', async () => {
    const localBefore = JSON.stringify(device())
    const sharedBefore = JSON.stringify(shared())
    expect([...leavesOf(hostile)]).toEqual([])
    const section = REGISTRY_PAGES.connections.find(({ items }) =>
      items.some((item) => item.id === 'connections.server.control'),
    )
    if (!section) throw new Error('no section holds the remote server')
    const ids = [...getAllLeafIds(buildExportTree()), 'global.server', leafId('connections', section.title)]
    const result = await importOnly(hostile, ...ids)
    expect(result).toMatchObject({ success: false, message: 'Nothing was imported.' })
    expect(JSON.stringify(device())).toBe(localBefore)
    expect(JSON.stringify(shared())).toBe(sharedBefore)
    expect(globalSettingsApi.write).not.toHaveBeenCalled()
  })

  it('leaves out and counts values that are out of range, unknown or of a wrong type', async () => {
    const before = exportableValues()
    const result = await importAll(
      fileWith(
        {
          graphics: {
            shadowDarkness: 1.5,
            shadowMapSize: 3000,
            enableHdr: 'yes',
            enableShadows: 'yes',
            enableFxaa: false,
            insetGraphics: { maxFramerate: null },
          },
          camera: { orbitCameraLag: null },
          ui: { aircraftPanelWidth: 5000, aircraftPanelHeight: 444 },
        },
        { display: { labelVisibilityDistance: 20.5, leaderDistance: 4 }, airports: { recentAirports: ['KOAK', 7] } },
      ),
    )
    expect(result.message).toBe(
      'Imported, but 9 settings were left out because their value was not valid.',
    )
    expect(exportableValues()).toEqual({
      ...before,
      'device:graphics.enableFxaa': false,
      'device:ui.aircraftPanelHeight': 444,
      'shared:display.leaderDistance': 4,
    })
  })

  it('says so when the only value was not valid', async () => {
    expect(await importAll(fileWith({ graphics: { shadowDarkness: 9 } }))).toMatchObject({
      success: false,
      message: 'Nothing was imported: 1 setting was left out because its value was not valid.',
    })
  })

  it('leaves out an unknown imagery provider and keeps the one in use', async () => {
    useGlobalSettingsStore.setState({ imagery: { ...shared().imagery, provider: 'google' } })
    expect(await importAll(fileWith({}, { imagery: { provider: 'bing' } }))).toMatchObject({
      success: false,
      message: 'Nothing was imported: 1 setting was left out because its value was not valid.',
    })
    expect(shared().imagery.provider).toBe('google')
  })

  it('leaves Google Maps out where no Google key is stored, and takes the rest', async () => {
    const result = await importAll(
      fileWith({}, { imagery: { provider: 'google', googleAdjustments: { saturation: 1.5 } } }),
    )
    expect(result).toMatchObject({
      success: true,
      complete: false,
      message: 'Imported, but 1 setting was left out because its value was not valid.',
    })
    expect(shared().imagery.provider).toBe('cesium')
    expect(shared().imagery.googleAdjustments.saturation).toBe(1.5)
  })

  it('takes an unlimited model cache', async () => {
    expect(await importAll(fileWith({}, { msfsModels: { cacheLimitMB: null } }))).toMatchObject({ success: true })
    expect(shared().msfsModels.cacheLimitMB).toBeNull()
  })

  it('ignores groups that are no objects', async () => {
    const broken = fileWith({ graphics: 'x', camera: null, weather: [1] }, { display: 3 })
    expect([...leavesOf(broken)]).toEqual([])
  })
})

describe('saving shared settings', () => {
  const file = fileWith({ graphics: { shadowDarkness: 0.9 } }, { display: { leaderDistance: 4 } })

  it('waits for the save', async () => {
    let finish = () => {}
    vi.mocked(globalSettingsApi.write).mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve
      }),
    )
    let ended = false
    const importing = importAll(file).then(() => {
      ended = true
    })
    await vi.waitFor(() => expect(globalSettingsApi.write).toHaveBeenCalled())
    expect(ended).toBe(false)
    finish()
    await importing
    expect(ended).toBe(true)
  })

  it('goes on after a failed save, puts that value back and still imports the airports', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(globalSettingsApi.write).mockImplementation(async (settings) => {
      if (settings.display.showGroundTraffic === false) throw new Error('C:/Users/someone/global-settings.json')
    })
    const several = {
      ...fileWith(
        { graphics: { shadowDarkness: 0.9 } },
        { display: { showGroundTraffic: false, leaderDistance: 4 }, realtraffic: { radiusNm: 42 } },
      ),
      airports: { KOAK: OLD_FILE.airports.KOAK },
    }
    const result = await importAll(several)
    expect(result).toMatchObject({
      success: true,
      complete: false,
      message: said('some', '\\D*\\b1 setting\\b\\D*'),
      importedAirports: ['KOAK'],
    })
    expect(shared().display.showGroundTraffic).toBe(true)
    expect(shared().display.leaderDistance).toBe(4)
    expect(shared().realtraffic.radiusNm).toBe(42)
    expect(device().graphics.shadowDarkness).toBe(0.9)
  })

  it('switches the traffic back when its source could not be saved', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(switchTrafficSource).mockClear()
    useGlobalSettingsStore.setState({ realtraffic: { ...shared().realtraffic, licenseKey: 'made-up' } })
    vi.mocked(globalSettingsApi.write).mockRejectedValue(new Error('disk full'))
    const result = await importAll(fileWith({}, { realtraffic: { dataSource: 'realtraffic' } }))
    expect(result).toMatchObject({
      success: false,
      message: said('nothing', '\\D*\\b1 setting\\b\\D*'),
    })
    expect(vi.mocked(switchTrafficSource).mock.calls.map(([, source]) => source)).toEqual(['realtraffic', 'vatsim'])
    expect(shared().realtraffic.dataSource).toBe('vatsim')
  })

  it('names failed saves and refused values in one sentence', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(globalSettingsApi.write).mockRejectedValue(new Error('disk full'))
    const result = await importAll(
      fileWith(
        { graphics: { shadowDarkness: 9, enableHdr: true } },
        { display: { leaderDistance: 4, showGroundTraffic: false } },
      ),
    )
    const message = said('some', '\\D*\\b2 settings\\b\\D*\\b1 setting\\b\\D*')
    expect(result).toMatchObject({ success: true, complete: false, message })
  })

  it('writes nothing at all while the shared settings are not loaded', async () => {
    useGlobalSettingsStore.setState({ initialized: false })
    const before = exportableValues()
    const result = await importAll({ ...file, airports: { KOAK: OLD_FILE.airports.KOAK } })
    expect(result).toEqual({
      success: false,
      complete: false,
      message: NOT_LOADED,
      importedAirports: [],
    })
    expect(exportableValues()).toEqual(before)
    expect(useViewportStore.getState().airportViewportConfigs).toEqual({})
    expect(globalSettingsApi.write).not.toHaveBeenCalled()
  })
})

describe('importing the traffic source', () => {
  const LEFT = 'The traffic source was left as it is, since RealTraffic needs a license key.'
  const storeTraffic = (dataSource: DataSourceType, licenseKey: string) =>
    useGlobalSettingsStore.setState({ realtraffic: { ...shared().realtraffic, dataSource, licenseKey } })
  const fromFile = (dataSource: DataSourceType, more: Record<string, unknown> = {}) =>
    fileWith(more, { realtraffic: { dataSource, radiusNm: 42 } })

  beforeEach(() => {
    vi.mocked(switchTrafficSource).mockClear()
  })

  it('leaves RealTraffic out without a key, and takes the rest of the section', async () => {
    const result = await importAll(fromFile('realtraffic'))
    expect(result).toMatchObject({
      success: true,
      complete: false,
      message: said('some', ` settings\\. ${LEFT}`),
    })
    expect(switchTrafficSource).not.toHaveBeenCalled()
    expect(shared().realtraffic).toMatchObject({ dataSource: 'vatsim', radiusNm: 42 })
  })

  it('keeps the message to two sentences when a value was refused too', async () => {
    const result = await importAll(fromFile('realtraffic', { graphics: { shadowDarkness: 9 } }))
    expect(result.message).toBe(
      `Imported, but 1 setting was left out because its value was not valid. ${LEFT}`,
    )
  })

  it('switches to RealTraffic with a key', async () => {
    storeTraffic('vatsim', 'made-up')
    expect(await importAll(fromFile('realtraffic'))).toMatchObject({
      complete: true,
      message: said('some', ' settings'),
    })
    expect(switchTrafficSource).toHaveBeenCalledWith(expect.anything(), 'realtraffic')
    expect(shared().realtraffic.dataSource).toBe('realtraffic')
  })

  it('switches from RealTraffic to VATSIM', async () => {
    storeTraffic('realtraffic', '')
    expect(await importAll(fromFile('vatsim'))).toMatchObject({ complete: true })
    expect(switchTrafficSource).toHaveBeenCalledWith(expect.anything(), 'vatsim')
    expect(shared().realtraffic.dataSource).toBe('vatsim')
  })
})

describe('importing airports', () => {
  const main = createMainViewport()
  const layout = (heading: number) => [{ ...main, cameraState: { ...main.cameraState, heading } }]
  const view = { heading: 5, pitch: -10, fov: 60, positionOffsetX: 0, positionOffsetY: 0, positionOffsetZ: 0 }
  const bookmark = (name: string) => ({ ...view, name, viewMode: '3d' as const, topdownAltitude: 2000 })
  const present: AirportViewportConfig = {
    viewports: layout(10),
    activeViewportId: 'main',
    bookmarks: { 1: bookmark('mine 1'), 2: bookmark('mine 2') },
    datablockPosition: 9,
  }
  const held = {
    viewports: layout(20),
    activeViewportId: 'main',
    bookmarks: { 2: bookmark('theirs 2') },
    datablockPosition: 1 as const,
  }
  const withAirports = (airports: Record<string, unknown>) =>
    ({ ...fileWith({}), airports }) as unknown as SelectiveExportData
  const file = withAirports({ KOAK: held, KSFO: held })
  const configs = () => useViewportStore.getState().airportViewportConfigs

  beforeEach(() => {
    useViewportStore.setState({ airportViewportConfigs: { KOAK: present } })
  })

  it('changes only the bookmarks when only they are ticked', async () => {
    const result = await importOnly(file, 'airports.KOAK.bookmarks')
    expect(result).toMatchObject({ success: true, importedAirports: ['KOAK'] })
    expect(configs()).toEqual({
      KOAK: { ...present, bookmarks: { 1: bookmark('mine 1'), 2: bookmark('theirs 2') } },
    })
  })

  it('overwrites the ticked parts alone in replace mode', async () => {
    await importData(file, { selectedIds: new Set(['airports.KOAK.bookmarks']), mergeMode: 'replace' })
    expect(configs()).toEqual({ KOAK: { ...present, bookmarks: held.bookmarks } })
  })

  it('imports every ticked airport, new ones too', async () => {
    const result = await importAll(file)
    expect(result.importedAirports).toEqual(['KOAK', 'KSFO'])
    expect(result).toMatchObject({ message: said('some', ' 2 airports') })
    expect(configs().KSFO).toEqual(held)
    expect(configs().KOAK).toMatchObject({ viewports: held.viewports, datablockPosition: 1 })
  })

  it('gives a new airport an empty layout when only its bookmarks are ticked', async () => {
    await importOnly(file, 'airports.KSFO.bookmarks')
    expect(configs().KSFO).toEqual({ viewports: [], activeViewportId: 'main', bookmarks: held.bookmarks })
  })

  it('reads the airports of version 2 and version 1 files', async () => {
    const older: ExportData = {
      ...olderFile(2, {}),
      airports: {
        KBOS: { viewports: held },
        KJFK: { camera: { bookmarks: held.bookmarks, defaultTopdown: view } },
      },
    }
    expect([...leavesOf(older)]).toEqual([
      'airports.KBOS.viewports',
      'airports.KBOS.bookmarks',
      'airports.KBOS.datablockPosition',
      'airports.KJFK.default2d',
      'airports.KJFK.bookmarks',
    ])
    await importAll(older)
    expect(configs().KBOS).toEqual(held)
    expect(configs().KJFK).toEqual({
      viewports: [],
      activeViewportId: 'main',
      default2d: view,
      bookmarks: held.bookmarks,
    })
  })

  const [good] = held.viewports
  const inset = { ...good, id: 'inset-1' }
  const changed = (state: Record<string, unknown>) => [{ ...good, cameraState: { ...good.cameraState, ...state } }]

  it.each<[string, Record<string, unknown>]>([
    ['a viewport that is null', { viewports: [null] }],
    ['a viewport without a layout and a camera', { viewports: [{ id: 'main' }] }],
    ['two main viewports', { viewports: [good, good] }],
    ['a main viewport after an inset', { viewports: [inset, good] }],
    ['a stacking order the host cannot store', {
      viewports: [good, { ...inset, layout: { ...inset.layout, zIndex: 3_000_000_000 } }],
    }],
    ['an inset of width 0', { viewports: [good, { ...inset, layout: { ...inset.layout, width: 0 } }] }],
    ['a default view with a field of view of 0', { default3d: { ...view, fov: 0 } }],
    ['a bookmark with a field of view of 500', { bookmarks: { 1: { ...bookmark('x'), fov: 500 } } }],
    ['a camera with a pitch of 91', { viewports: changed({ pitch: 91 }) }],
    ['two insets with one id', { viewports: [good, inset, inset] }],
    ['an inset with an empty id', { viewports: [good, { ...inset, id: '' }] }],
    ['a viewport list that is text', { viewports: 'x' }],
    ['a layout with a stacking order that is no whole number', {
      viewports: [{ ...good, layout: { ...good.layout, zIndex: 0.5 } }],
    }],
    ['a camera with NaN', { viewports: changed({ heading: Number.NaN }) }],
    ['a camera with text for a number', { viewports: changed({ orbitPitch: '15' }) }],
    ['a camera with an unknown view mode', { viewports: changed({ viewMode: '4d' }) }],
    ['a camera with a broken remembered view', { viewports: changed({ savedMode3dState: { heading: 'x' } }) }],
    ['a broken saved default layout', {
      viewports: held.viewports,
      defaultConfig: { viewports: [null], activeViewportId: 'main' },
    }],
    ['a default view with text for a number', { default3d: { ...view, fov: '60' } }],
    ['a default view that lacks a number', { default2d: { heading: 1 } }],
    ['a default view with NaN', { default2d: { ...view, topdownAltitude: Number.NaN } }],
    ['a bookmark that is null', { bookmarks: { 1: null } }],
    ['a bookmark with text for a number', { bookmarks: { 1: { ...bookmark('x'), pitch: '1' } } }],
    ['a bookmark in a slot that does not exist', { bookmarks: { 100: bookmark('x') } }],
    ['a datablock position that is text', { datablockPosition: 'x' }],
    ['datablock position 5', { datablockPosition: 5 }],
  ])('refuses %s, and takes a good airport beside it', async (_name, bad) => {
    const result = await importAll(withAirports({ KBAD: bad, KSFO: held }))
    expect(result).toMatchObject({
      success: true,
      complete: false,
      message: 'Imported, but 1 setting was left out because its value was not valid.',
      importedAirports: ['KSFO'],
    })
    expect(configs()).toEqual({ KOAK: present, KSFO: held })
  })

  it('imports an older layout whose main view has an id of its own', async () => {
    const oldMain = { ...good, id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479' }
    const oldInset = { ...inset, id: '0b6f2b1e-3f0d-4a53-9a0e-5b6d1c0a7e11' }
    const viewports = [oldMain, oldInset]
    const older = {
      ...olderFile(2, {}),
      airports: {
        KBOS: {
          viewports: {
            viewports,
            activeViewportId: oldMain.id,
            defaultConfig: { viewports, activeViewportId: oldInset.id },
          },
        },
      },
    } as unknown as ExportData
    expect(await importAll(older)).toMatchObject({ complete: true, importedAirports: ['KBOS'] })
    expect(configs().KBOS).toEqual({
      viewports: [good, oldInset],
      activeViewportId: 'main',
      defaultConfig: { viewports: [good, oldInset], activeViewportId: oldInset.id },
    })
  })

  it('fills in the top-down altitude an older bookmark lacks', async () => {
    const { topdownAltitude, ...older } = bookmark('older')
    expect(await importAll(withAirports({ KSFO: { bookmarks: { 4: older } } }))).toMatchObject({ complete: true })
    expect(configs().KSFO.bookmarks).toEqual({ 4: { ...older, topdownAltitude } })
  })

  it('leaves one bad bookmark out alone', async () => {
    const result = await importAll(withAirports({ KSFO: { bookmarks: { 1: null, 2: bookmark('theirs 2') } } }))
    expect(result.message).toBe('Imported, but 1 setting was left out because its value was not valid.')
    expect(configs().KSFO.bookmarks).toEqual(held.bookmarks)
  })

  it('does not count a bad part that is not ticked', async () => {
    const result = await importOnly(
      withAirports({ KSFO: { ...held, datablockPosition: 5 } }),
      'airports.KSFO.bookmarks',
    )
    expect(result).toMatchObject({ complete: true, message: said('some', ' 1 airport') })
  })
})

describe('the flat first format', () => {
  const importFlat = (settings: Record<string, unknown>) =>
    importAll(olderFile(1, { cesiumIonToken: 'OLD-token', ...settings }))

  /** Old settings that hold a value of their own under every name the migration asks for */
  function everyOldKey(missing: readonly string[] = [], path = ''): object {
    const groups = ['advanced', 'fsltl', 'realtraffic', 'weather']
    return new Proxy(
      {},
      {
        get: (_target, name) => {
          const key = `${path}${String(name)}`
          if (missing.includes(key)) return undefined
          return path === '' && groups.includes(key) ? everyOldKey(missing, `${key}.`) : `old:${key}`
        },
      },
    )
  }

  /** The migrated paths whose value names an old key, with that key */
  function filledFrom(value: unknown, path = ''): [string, string][] {
    if (typeof value === 'string' && value.startsWith('old:')) return [[value.slice(4), path]]
    if (typeof value !== 'object' || value === null) return []
    return Object.entries(value).flatMap(([name, inner]) => filledFrom(inner, path ? `${path}.${name}` : name))
  }

  it('has a map of every path the migration can fill from a file', () => {
    // A renamed or moved key is read only where the newer one is missing
    const migrated = [[], ['builtinModelBrightness', 'showLightning']].flatMap((missing) =>
      filledFrom(migrateOldSettings(everyOldKey(missing))),
    )
    const mapped = Object.entries(FLAT_KEY_PATHS).flatMap(([key, paths]) => paths.map((path) => [key, path]))
    const direct = mapped.filter(([key]) => key !== 'highQualityInsets')
    expect(direct.map(String).sort()).toEqual([...new Set(migrated.map(String))].sort())
    const { insetGraphics } = migrateOldSettings({ highQualityInsets: true }).graphics
    expect([...FLAT_KEY_PATHS.highQualityInsets].sort()).toEqual(
      Object.keys(insetGraphics)
        .map((name) => `graphics.insetGraphics.${name}`)
        .sort(),
    )
  })

  it('does not take the main framerate for the inset one', async () => {
    const { graphics } = device()
    useSettingsStore.setState({
      graphics: { ...graphics, insetGraphics: { ...graphics.insetGraphics, maxFramerate: 30 } },
    })
    await importFlat({ maxFramerate: 120 })
    expect(device().graphics.maxFramerate).toBe(120)
    expect(device().graphics.insetGraphics.maxFramerate).toBe(30)
  })

  it('takes a renamed brightness that equals the default', async () => {
    useSettingsStore.getState().updateGraphicsSettings({ builtinModelBrightness: 2.5 })
    await importFlat({ modelBrightness: 1.7 })
    expect(device().graphics.builtinModelBrightness).toBe(1.7)
  })

  it('sets the inset values that high quality insets stood for', async () => {
    const { graphics } = device()
    useSettingsStore.setState({
      graphics: { ...graphics, insetGraphics: { ...graphics.insetGraphics, terrain: 'low', cache: 'minimal' } },
    })
    await importFlat({ highQualityInsets: true })
    expect(device().graphics.insetGraphics).toMatchObject({
      buildings: true,
      shadows: true,
      silhouettes: true,
      msaa: 'match',
      terrain: 'match',
      cache: 'match',
      preloadTiles: true,
      maxFramerate: 'match',
    })
  })

  it('leaves a setting that is null in the file, and counts it', async () => {
    useSettingsStore.getState().updateGraphicsSettings({ shadowDarkness: 0.6 })
    const result = await importFlat({ shadowDarkness: null, terrainQuality: 5 })
    expect(result.message).toBe('Imported, but 1 setting was left out because its value was not valid.')
    expect(device().graphics.shadowDarkness).toBe(0.6)
    expect(device().cesium.terrainQuality).toBe(5)
  })
})
