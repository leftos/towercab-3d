import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AircraftModManifest } from '../src/renderer/types/mod'
import { modRepoNames } from '../src/renderer/utils/modsScreen'
import type { DiscoveredMod } from '../src/renderer/utils/tauriApi'

const modsApi = vi.hoisted(() => ({
  discoverAllMods: vi.fn<() => Promise<DiscoveredMod[]>>(),
  readModManifest: vi.fn<(path: string) => Promise<unknown>>(),
  readTowerPositions: vi.fn<() => Promise<Record<string, unknown>>>(),
  getCustomTowerPositionIcaos: vi.fn<() => Promise<string[]>>(),
}))

/** The saved global settings the mod loader reads its `disabledMods` from. */
const settings = vi.hoisted(() => ({
  disabledMods: [] as string[],
}))

vi.mock('@/utils/tauriApi', () => ({
  isTauri: () => false,
  joinPath: (a: string, b: string) => `${a}/${b}`,
  modApi: modsApi,
}))

vi.mock('@/stores/globalSettingsStore', () => ({
  useGlobalSettingsStore: {
    getState: () => ({ disabledMods: settings.disabledMods }),
  },
}))

vi.mock('@/services/CustomVMRService', () => ({
  customVMRService: {
    loadVMRFiles: async () => {},
    getStats: () => ({ vmrFiles: 0, defaultRules: 0, airlineRules: 0 }),
    getLoadedFiles: () => [],
  },
}))

const AIRCRAFT_MOD: DiscoveredMod = {
  id: 'mods/aircraft/b738',
  path: 'mods/aircraft/B738',
  modType: 'aircraft',
  isGitRepo: false,
  repoName: null,
}

const OTHER_AIRCRAFT_MOD: DiscoveredMod = { ...AIRCRAFT_MOD, id: 'mods/aircraft/b77w', path: 'mods/aircraft/B77W' }

const OLD_TOWER_MOD: DiscoveredMod = {
  ...AIRCRAFT_MOD,
  id: 'mods/towers/koak',
  path: 'mods/towers/KOAK',
  modType: 'tower',
}

const GUIDE_URL =
  'https://github.com/leftos/towercab-3d/blob/main/MODDING.md#turn-an-old-tower-mod-into-a-scenery-package'

const AIRCRAFT_MANIFEST: AircraftModManifest = {
  name: 'Test 737',
  modelFile: 'model.glb',
  aircraftTypes: ['B738'],
}

const OTHER_AIRCRAFT_MANIFEST: AircraftModManifest = { ...AIRCRAFT_MANIFEST, name: 'Test 777', aircraftTypes: ['B77W'] }

/** Fresh module, so the singleton's `loaded` latch and registry start empty. */
async function loadService() {
  vi.resetModules()
  const { modService } = await import('@/services/ModService')
  return modService
}

beforeEach(() => {
  settings.disabledMods = []
  modsApi.discoverAllMods.mockReset().mockResolvedValue([AIRCRAFT_MOD, OTHER_AIRCRAFT_MOD])
  modsApi.readModManifest
    .mockReset()
    .mockImplementation(async (path: string) =>
      path.toLowerCase().includes('b738') ? AIRCRAFT_MANIFEST : OTHER_AIRCRAFT_MANIFEST,
    )
  modsApi.readTowerPositions.mockReset().mockResolvedValue({})
  modsApi.getCustomTowerPositionIcaos.mockReset().mockResolvedValue([])
})

describe('ModService disabled mods', () => {
  it('loadMods with no argument skips the mods the settings disable', async () => {
    settings.disabledMods = ['mods/aircraft/b738']
    const modService = await loadService()

    await modService.loadMods()

    expect(modService.getAircraftModel('B738')).toBeUndefined()
    expect(modService.getAircraftModel('B77W')).toBeDefined()
  })

  it('a disabled mod is listed with enabled false', async () => {
    const modService = await loadService()

    await modService.loadMods(['mods/aircraft/b738'])

    const result = modService.getModLoadingResult()
    const aircraft = result.aircraft.find((mod) => mod.id === 'mods/aircraft/b738')
    expect(aircraft?.enabled).toBe(false)
    expect(modService.getAircraftModel('B738')).toBeUndefined()

    const other = result.aircraft.find((mod) => mod.id === 'mods/aircraft/b77w')
    expect(other?.enabled).toBe(true)
    expect(modService.getAircraftModel('B77W')).toBeDefined()
  })

  it('disabled ids match case-insensitively', async () => {
    settings.disabledMods = ['MODS/Aircraft/B738']
    const modService = await loadService()

    await modService.loadMods()

    expect(modService.getAircraftModel('B738')).toBeUndefined()
  })

  it('a disabled mod whose manifest cannot be read is listed under Errors', async () => {
    modsApi.readModManifest.mockImplementation(async (path: string) => {
      if (path.toLowerCase().includes('b738')) {
        throw new Error('manifest.json missing')
      }
      return OTHER_AIRCRAFT_MANIFEST
    })
    const modService = await loadService()

    await modService.loadMods(['mods/aircraft/b738'])

    expect(modService.getModLoadingResult().errors).toContainEqual({
      path: 'mods/aircraft/B738',
      error: 'Missing or invalid manifest.json',
      fix: 'Check that manifest.json is in this folder and is written as valid JSON.',
      guideUrl: null,
      type: 'aircraft',
      gitInfo: { isGitRepo: false, repoName: null },
    })
    expect(modService.getAircraftModel('B738')).toBeUndefined()
  })
})

describe('ModService and an old tower mod', () => {
  /** Loads a mods folder with these old tower mods beside an aircraft mod. */
  async function errorsWith(towers: DiscoveredMod[], disabled: string[] = []) {
    modsApi.discoverAllMods.mockResolvedValue([...towers, AIRCRAFT_MOD])
    const modService = await loadService()
    await modService.loadMods(disabled)
    return modService.getModLoadingResult().errors.map(({ path, type, guideUrl }) => ({ path, type, guideUrl }))
  }

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each([
    ['on', []],
    ['off', [OLD_TOWER_MOD.id]],
  ])('lists it once under Errors with the guide while it is switched %s, reading no manifest of it', async (_, disabled) => {
    expect(await errorsWith([OLD_TOWER_MOD], disabled)).toEqual([
      { path: OLD_TOWER_MOD.path, type: 'tower', guideUrl: GUIDE_URL },
    ])
    expect(modsApi.readModManifest.mock.calls).toEqual([[AIRCRAFT_MOD.path]])
  })

  it('lists each of two', async () => {
    const second = { ...OLD_TOWER_MOD, id: 'mods/towers/kjfk', path: 'mods/towers/KJFK' }
    expect(await errorsWith([OLD_TOWER_MOD, second])).toEqual(
      [OLD_TOWER_MOD, second].map(({ path }) => ({ path, type: 'tower', guideUrl: GUIDE_URL })),
    )
  })
})

describe('the repositories of Your mods, with mods none of which loaded', () => {
  const inRepo = { isGitRepo: true, repoName: 'repo' }
  const oldTower: DiscoveredMod = { ...OLD_TOWER_MOD, ...inRepo }
  const pkg: DiscoveredMod = { ...AIRCRAFT_MOD, id: 'mods/repo/ksfo', path: 'mods/repo/KSFO', modType: 'scenery', ...inRepo }
  const official: DiscoveredMod = { ...pkg, id: 'mods/.official/ksfo', path: 'mods/.official/KSFO', isGitRepo: false, repoName: null, official: true }
  const cabPackage = {
    type: 'scenery',
    name: 'cab',
    author: 'x',
    version: '1.0.0',
    airport: 'KSFO',
    models: [{ id: 'cab', role: 'cab', modelFile: 'cab.glb', position: { lat: 37.6, lon: -122.3 }, replaces: [] }],
  }

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  /** Loads these mods, each read as `manifest`, and names the repositories they come from. */
  async function reposOf(mods: DiscoveredMod[], manifest: unknown) {
    modsApi.discoverAllMods.mockResolvedValue(mods)
    modsApi.readModManifest.mockResolvedValue(manifest)
    const modService = await loadService()
    await modService.loadMods([])
    const result = modService.getModLoadingResult()
    return { repos: modRepoNames(result), listed: result.scenery.length, errors: result.errors.length }
  }

  it('counts a repository that holds only an old tower mod', async () => {
    expect(await reposOf([oldTower], null)).toEqual({ repos: ['repo'], listed: 0, errors: 1 })
  })

  it('counts a repository with an old tower mod and a scenery package once', async () => {
    expect(await reposOf([oldTower, pkg], cabPackage)).toEqual({ repos: ['repo'], listed: 1, errors: 1 })
  })

  it('adds nothing for an old tower mod outside git', async () => {
    expect(await reposOf([OLD_TOWER_MOD], null)).toEqual({ repos: [], listed: 0, errors: 1 })
  })

  it.each([
    ['aircraft', { name: 'no model' }],
    ['scenery', { type: 'scenery' }],
  ] as const)('counts a repository whose %s manifest is refused', async (modType, manifest) => {
    expect(await reposOf([{ ...pkg, modType }], manifest)).toEqual({ repos: ['repo'], listed: 0, errors: 1 })
  })

  it('counts a repository whose manifest cannot be read', async () => {
    modsApi.discoverAllMods.mockResolvedValue([pkg])
    modsApi.readModManifest.mockRejectedValue(new Error('manifest.json missing'))
    const modService = await loadService()
    await modService.loadMods([])
    expect(modRepoNames(modService.getModLoadingResult())).toEqual(['repo'])
  })

  it('adds nothing for an error of official scenery', async () => {
    expect(await reposOf([official], { type: 'scenery' })).toEqual({ repos: [], listed: 0, errors: 1 })
  })
})

describe('ModService load failure', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  async function loadFailure(): Promise<string | null> {
    const modService = await loadService()
    await modService.loadMods()
    return modService.getModLoadingResult().loadFailure
  }

  it('keeps what failed when the mods cannot be listed', async () => {
    modsApi.discoverAllMods.mockRejectedValue(new Error('no answer'))
    expect(await loadFailure()).toBe('The mods folder could not be read: no answer')
  })

  it('keeps what failed when the load stops before the mods', async () => {
    modsApi.getCustomTowerPositionIcaos.mockRejectedValue('access denied')
    expect(await loadFailure()).toBe('The mods could not be loaded: access denied')
  })

  it('has none after a load that worked', async () => {
    expect(await loadFailure()).toBeNull()
  })
})
