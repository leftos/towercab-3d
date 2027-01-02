import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MANIFEST_PROBLEMS } from '../src/renderer/utils/manifestProblems'
import { modErrorEntries, modsMenuItems } from '../src/renderer/utils/modsScreen'
import type { DiscoveredMod, ManifestProblem } from '../src/renderer/utils/tauriApi'

const modsApi = vi.hoisted(() => ({
  discoverAllMods: vi.fn<() => Promise<DiscoveredMod[]>>(),
  readModManifest: vi.fn<(path: string) => Promise<unknown>>(),
  readTowerPositions: vi.fn(async () => ({})),
  getCustomTowerPositionIcaos: vi.fn(async () => []),
}))
const settings = vi.hoisted(() => ({ disabledMods: [] as string[] }))

vi.mock('@/utils/tauriApi', () => ({
  isTauri: () => false,
  joinPath: (a: string, b: string) => `${a}/${b}`,
  modApi: modsApi,
}))
vi.mock('@/stores/globalSettingsStore', () => ({ useGlobalSettingsStore: { getState: () => settings } }))
vi.mock('@/services/CustomVMRService', () => ({
  customVMRService: {
    loadVMRFiles: async () => {},
    getStats: () => ({ vmrFiles: 0, defaultRules: 0, airlineRules: 0 }),
    getLoadedFiles: () => [],
  },
}))

const PROBLEMS = Object.keys(MANIFEST_PROBLEMS) as ManifestProblem[]

function brokenMod(problem: ManifestProblem): DiscoveredMod {
  const path = `mods/scenery/${problem}`
  return { id: path.toLowerCase(), path, modType: 'unknown', problem, isGitRepo: true, repoName: 'repo', official: false }
}

/** ModService as a new start of the app has it */
async function freshModule() {
  vi.resetModules()
  return import('@/services/ModService')
}

/** What a new start of the app lists */
async function load() {
  const { modService } = await freshModule()
  await modService.loadMods()
  return modService.getModLoadingResult()
}

beforeEach(() => {
  settings.disabledMods = []
  modsApi.discoverAllMods.mockReset().mockResolvedValue(PROBLEMS.map(brokenMod))
  modsApi.readModManifest.mockReset()
})

describe('mods whose manifest gives no mod', () => {
  it('are each listed with the text of their problem, and their manifest is not asked for', async () => {
    const { errors } = await load()
    expect(errors).toEqual(
      PROBLEMS.map((problem) => ({
        path: `mods/scenery/${problem}`,
        ...MANIFEST_PROBLEMS[problem],
        guideUrl: null,
        type: 'unknown',
        gitInfo: { isGitRepo: true, repoName: 'repo' },
      })),
    )
    expect(modsApi.readModManifest).not.toHaveBeenCalled()
  })

  it('are listed when they are switched off too', async () => {
    settings.disabledMods = PROBLEMS.map((problem) => brokenMod(problem).id)
    expect((await load()).errors).toHaveLength(PROBLEMS.length)
  })

  it('count on the menu, and go by their folder with no kind', async () => {
    const result = await load()
    expect(modsMenuItems(result, null).find(({ id }) => id === 'errors')?.count).toBe(PROBLEMS.length)
    expect(modErrorEntries(result, true).map(({ name, kind }) => [name, kind])).toEqual(
      PROBLEMS.map((problem) => [problem, null]),
    )
  })
})

describe('an aircraft mod', () => {
  const AIRCRAFT: DiscoveredMod = {
    id: 'mods/aircraft/b738',
    path: 'mods/aircraft/B738',
    modType: 'aircraft',
    problem: null,
    isGitRepo: false,
    repoName: null,
    official: false,
  }
  beforeEach(() => modsApi.discoverAllMods.mockResolvedValue([AIRCRAFT]))

  it.each([[undefined], ['B738'], [[]], [[5]]])('with %j for its aircraft types is listed with that problem', async (aircraftTypes) => {
    modsApi.readModManifest.mockResolvedValue({ type: 'aircraft', modelFile: 'model.glb', aircraftTypes })
    const { AIRCRAFT_TYPES_FIX, AIRCRAFT_TYPES_PROBLEM, modService } = await freshModule()
    await modService.loadMods()
    const { aircraft, errors } = modService.getModLoadingResult()
    expect(AIRCRAFT_TYPES_PROBLEM).toBeDefined()
    expect(errors.map(({ error, fix }) => [error, fix])).toEqual([[AIRCRAFT_TYPES_PROBLEM, AIRCRAFT_TYPES_FIX]])
    expect(aircraft).toEqual([])
  })

  it('with a list of aircraft types loads', async () => {
    modsApi.readModManifest.mockResolvedValue({ type: 'aircraft', modelFile: 'model.glb', aircraftTypes: ['B738'] })
    const { aircraft, errors } = await load()
    expect(errors).toEqual([])
    expect(aircraft.map(({ aircraftTypes }) => aircraftTypes)).toEqual([['B738']])
  })
})
