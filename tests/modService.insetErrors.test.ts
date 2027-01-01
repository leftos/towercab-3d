import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SceneryErrorReport } from '../src/renderer/types/shared-worker'
import type { DiscoveredMod } from '../src/renderer/utils/tauriApi'

const modsApi = vi.hoisted(() => ({
  discoverAllMods: vi.fn<() => Promise<DiscoveredMod[]>>(),
  readModManifest: vi.fn<(path: string) => Promise<unknown>>(),
  readTowerPositions: async () => ({}),
  getCustomTowerPositionIcaos: async () => [],
}))

vi.mock('@/utils/tauriApi', () => ({
  isTauri: () => false,
  joinPath: (a: string, b: string) => `${a}/${b}`,
  convertToAssetUrlSync: (path: string) => `asset:${path}`,
  modApi: modsApi,
}))
vi.mock('@/stores/globalSettingsStore', () => ({
  useGlobalSettingsStore: { getState: () => ({ disabledMods: [] }) },
}))
vi.mock('@/services/CustomVMRService', () => ({
  customVMRService: {
    loadVMRFiles: async () => {},
    getStats: () => ({ vmrFiles: 0, defaultRules: 0, airlineRules: 0 }),
    getLoadedFiles: () => [],
  },
}))

const USER = 'mods/scenery/KSFO'
const OFFICIAL = 'C:/store/scenery/files/KSFO/3'

const MANIFEST = {
  type: 'scenery',
  name: 'x',
  author: 'x',
  version: '1.0.0',
  airport: 'KSFO',
  models: [{ id: 'tower', modelFile: 'tower.glb', position: { lat: 37.6, lon: -122.3 }, replaces: ['way/123'] }],
}

/** A fresh service, as one window has it, that has loaded the scenery at `path`, or no mod when it is null. */
async function windowService(path: string | null, official = false) {
  const id = official ? 'mods/.official/ksfo' : USER.toLowerCase()
  const found: DiscoveredMod[] =
    path === null ? [] : [{ id, path, modType: 'scenery', isGitRepo: false, repoName: null, official }]
  modsApi.discoverAllMods.mockResolvedValue(found)
  modsApi.readModManifest.mockResolvedValue(MANIFEST)
  vi.resetModules()
  const { modService } = await import('@/services/ModService')
  await modService.loadMods([])
  return modService
}

/** An inset's service and the reports it has sent. */
async function insetService() {
  const inset = await windowService(null)
  const sent: SceneryErrorReport[] = []
  inset.forwardSceneryErrors((report) => sent.push(report))
  return { inset, sent }
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

describe('a scenery model error of an inset', () => {
  it('is sent, not listed, and the main window lists it once for each kind', async () => {
    const main = await windowService(USER)
    const { inset, sent } = await insetService()
    const id = USER.toLowerCase()

    inset.reportSceneryModelError(id, 'tower', new Error('no such file'))
    inset.reportSceneryFlashingLightMissing(id, 'tower', 'lamp')
    for (const report of [...sent, ...sent]) main.listSceneryError(report)

    expect(inset.getModLoadingResult().errors).toEqual([])
    expect(main.getModLoadingResult().errors).toEqual([
      {
        path: USER,
        error: 'Model "tower" failed to load: no such file',
        fix: 'Check the model file of "tower": it may be missing or damaged.',
        guideUrl: null,
        type: 'scenery',
      },
      {
        path: USER,
        error: 'Model "tower": no glowing material is named "lamp", so nothing flashes',
        fix: 'Name the glowing material "lamp" in the model file, or correct flashingLight.material in manifest.json.',
        guideUrl: null,
        type: 'scenery',
      },
    ])
  })

  it('of official scenery is listed with the official fix', async () => {
    const main = await windowService(OFFICIAL, true)
    const { inset, sent } = await insetService()

    inset.reportSceneryModelError('mods/.official/ksfo', 'tower', new Error('no such file'))
    for (const report of sent) main.listSceneryError(report)

    expect(main.getModLoadingResult().errors.map(({ path, fix }) => [path, fix])).toEqual([
      [OFFICIAL, 'Remove it and download it again.'],
    ])
  })
})
