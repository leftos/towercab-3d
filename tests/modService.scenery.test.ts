import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DiscoveredMod } from '../src/renderer/utils/tauriApi'

const modsApi = vi.hoisted(() => ({
  discoverAllMods: vi.fn<() => Promise<DiscoveredMod[]>>(),
  readModManifest: vi.fn<(path: string) => Promise<unknown>>(),
  readTowerPositions: vi.fn<() => Promise<Record<string, unknown>>>(),
  getCustomTowerPositionIcaos: vi.fn<() => Promise<string[]>>(),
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

type Manifest = Record<string, unknown>

const USER = 'mods/scenery/KSFO'
const OFFICIAL = 'C:/store/scenery/files/KSFO/3'
const OFFICIAL_ID = 'mods/.official/ksfo'
const TOWER = 'mods/towers/KSFO'
const CAB = 'mods/cabs/KSFO'
const CAB_ID = CAB.toLowerCase()

function camera(height: number) {
  return { lat: 37.6, lon: -122.3, height, heading: 90 }
}

function scenery(name: string, cameraHeight?: number): Manifest {
  return {
    type: 'scenery',
    name,
    author: 'x',
    version: '1.0.0',
    airport: 'KSFO',
    models: [
      {
        id: 'tower',
        role: 'tower',
        modelFile: 'tower.glb',
        position: { lat: 37.6, lon: -122.3 },
        replaces: ['way/123', 'relation/456'],
      },
      { id: 'terminal', modelFile: 'terminal.glb', position: { lat: 37.61, lon: -122.31 }, replaces: ['way/789'] },
    ],
    ...(cameraHeight === undefined ? {} : { cameraPosition: camera(cameraHeight) }),
  }
}

const CAB_MODEL = { id: 'cab', role: 'cab', modelFile: 'cab.glb', position: { lat: 37.6, lon: -122.3 }, replaces: [] }

/** A scenery mod that holds only a cab, with a camera when a height is given. */
function cabOnly(cameraHeight?: number, extra: Manifest = {}): Manifest {
  return {
    ...scenery('cab'),
    models: [CAB_MODEL],
    ...(cameraHeight === undefined ? {} : { cameraPosition: { ...camera(cameraHeight), heightAboveGround: 5 } }),
    ...extra,
  }
}

/** A full scenery mod with its own cab beside the tower and the terminal. */
function withCab(name: string, cameraHeight?: number): Manifest {
  const full = scenery(name, cameraHeight)
  return { ...full, models: [...(full.models as unknown[]), CAB_MODEL] }
}

function tower(cameraHeight?: number): Manifest {
  return {
    name: 'Tower',
    modelFile: 'model.glb',
    airports: ['KSFO'],
    ...(cameraHeight === undefined ? {} : { cameraPosition: camera(cameraHeight) }),
  }
}

/** The airport of the official scenery at `path`, a release's folder in the store; null for any other mod. */
function officialCode(path: string): string | null {
  return /^C:\/store\/scenery\/files\/(\w+)\/\d+$/.exec(path)?.[1] ?? null
}

/** The id discovery gives the mod at `path`, which on the desktop is a host path under `C:\\`. */
function idOf(path: string): string {
  const code = officialCode(path)
  if (code !== null) return `mods/.official/${code.toLowerCase()}`
  return path.replace('C:\\', '').replaceAll('\\', '/').toLowerCase()
}

/** Points the mocked mod API at `mods` (manifest by path), in the order given. */
function serve(mods: Record<string, Manifest>): void {
  modsApi.discoverAllMods.mockReset().mockResolvedValue(
    Object.keys(mods).map((path) => ({
      id: idOf(path),
      path,
      modType: path === TOWER ? 'tower' : 'scenery',
      isGitRepo: false,
      repoName: null,
      official: officialCode(path) !== null,
    })),
  )
  modsApi.readModManifest.mockReset().mockImplementation(async (path) => mods[path])
}

/** A fresh module instance, so the singleton's registry and load start empty. */
async function freshService() {
  vi.resetModules()
  const { modService } = await import('@/services/ModService')
  return modService
}

/** A fresh service that has loaded `mods` (manifest by path), in the order given. */
async function load(mods: Record<string, Manifest>, disabled: string[] = []) {
  serve(mods)
  const modService = await freshService()
  await modService.loadMods(disabled)
  return modService
}

/** What the Errors page says to do about a scenery model that did not load. */
function modelFix(modelId: string): string {
  return `Check the model file of "${modelId}": it may be missing or damaged.`
}

/** The tower-positions entry for KSFO, and whether it is the user's own. */
function towerPosition(height: number, isOverride: boolean): void {
  modsApi.readTowerPositions.mockResolvedValue({ KSFO: { view3d: camera(height) } })
  modsApi.getCustomTowerPositionIcaos.mockResolvedValue(isOverride ? ['KSFO'] : [])
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  modsApi.readTowerPositions.mockReset().mockResolvedValue({})
  modsApi.getCustomTowerPositionIcaos.mockReset().mockResolvedValue([])
})

describe('ModService.hasUserScenery', () => {
  it("answers for the user's own scenery only, in any letter case", async () => {
    const withUser = await load({ [USER]: scenery('user'), [OFFICIAL]: scenery('official') })
    expect(withUser.hasUserScenery('ksfo')).toBe(true)
    expect(withUser.hasUserScenery('KMRY')).toBe(false)

    const officialOnly = await load({ [OFFICIAL]: scenery('official') })
    expect(officialOnly.hasUserScenery('KSFO')).toBe(false)
  })
})

describe('ModService.getScenery', () => {
  const both = { [USER]: scenery('user'), [OFFICIAL]: scenery('official') }

  it('gives the user scenery whole over the official one, in either discovery order', async () => {
    const reversed = { [OFFICIAL]: both[OFFICIAL], [USER]: both[USER] }
    for (const mods of [both, reversed]) {
      const found = (await load(mods)).getScenery('ksfo')
      expect(found).toEqual({
        icao: 'KSFO',
        modId: USER.toLowerCase(),
        official: false,
        models: [
          {
            id: 'tower',
            modId: USER.toLowerCase(),
            key: `${USER.toLowerCase()}/tower`,
            isTower: true,
            isCab: false,
            modelUrl: `${USER}/tower.glb`,
            lat: 37.6,
            lon: -122.3,
            height: 0,
            rotation: 0,
            scale: 1,
            replacesKeys: ['w123', 'r456'],
          },
          {
            id: 'terminal',
            modId: USER.toLowerCase(),
            key: `${USER.toLowerCase()}/terminal`,
            isTower: false,
            isCab: false,
            modelUrl: `${USER}/terminal.glb`,
            lat: 37.61,
            lon: -122.31,
            height: 0,
            rotation: 0,
            scale: 1,
            replacesKeys: ['w789'],
          },
        ],
        cameraPosition: null,
        groundPlace: { lat: 37.6, lon: -122.3 },
        replacedByTowerMod: [],
        removesKeys: [],
      })
    }
  })

  it('gives the official scenery when the user one is disabled, and lists both', async () => {
    const service = await load(both, [USER.toLowerCase()])
    expect(service.getScenery('KSFO')).toMatchObject({ modId: OFFICIAL_ID, official: true })
    expect(service.getModLoadingResult().scenery.map(({ id, official, enabled }) => ({ id, official, enabled }))).toEqual([
      { id: USER.toLowerCase(), official: false, enabled: false },
      { id: OFFICIAL_ID, official: true, enabled: true },
    ])
  })

  it('gives the official scenery when there is no user one', async () => {
    const service = await load({ [OFFICIAL]: scenery('official') })
    expect(service.getScenery('KSFO')).toMatchObject({ modId: OFFICIAL_ID, official: true })
  })

  it('gives null when the only scenery is disabled', async () => {
    const service = await load({ [USER]: scenery('user') }, [USER.toLowerCase()])
    expect(service.getScenery('KSFO')).toBeNull()
  })

  it('leaves the tower model out while a tower mod is on', async () => {
    for (const path of [USER, OFFICIAL]) {
      const found = (await load({ [path]: scenery('s'), [TOWER]: tower() })).getScenery('KSFO')
      expect(found?.modId).toBe(idOf(path))
      expect(found?.models.map((model) => model.id)).toEqual(['terminal'])
      expect(found?.replacedByTowerMod).toEqual(['w123', 'r456'])
    }
  })

  it('gives the removed buildings of the scenery drawn, with a tower mod or without', async () => {
    const user = { ...scenery('user'), removes: ['way/11'] }
    const official = { ...scenery('official'), removes: ['way/22', 'relation/33'] }
    const mods = { [USER]: user, [OFFICIAL]: official }
    const userOff = [USER.toLowerCase()]
    expect((await load(mods)).getScenery('KSFO')?.removesKeys).toEqual(['w11'])
    expect((await load(mods, userOff)).getScenery('KSFO')?.removesKeys).toEqual(['w22', 'r33'])
    const withTower = { ...mods, [TOWER]: tower() }
    expect((await load(withTower)).getScenery('KSFO')?.removesKeys).toEqual(['w11'])
    expect((await load(withTower, userOff)).getScenery('KSFO')?.removesKeys).toEqual(['w22', 'r33'])
  })

  it('keeps the tower model while the tower mod is disabled', async () => {
    const found = (await load({ ...both, [TOWER]: tower() }, [TOWER.toLowerCase()])).getScenery('KSFO')
    expect(found?.models.map((model) => model.id)).toEqual(['tower', 'terminal'])
    expect(found?.replacedByTowerMod).toEqual([])
  })

  it.each([
    ['mods/a/KSFO', 'mods/b/KSFO'],
    ['C:\\mods\\pack\\KSFO', 'C:\\mods\\pack2\\KSFO'],
  ])('gives the later of two user mods by id, with an error naming both: %s, %s', async (first, last) => {
    for (const paths of [
      [first, last],
      [last, first],
    ]) {
      const service = await load(Object.fromEntries(paths.map((path) => [path, scenery(path)])))
      expect(service.getScenery('KSFO')?.modId).toBe(idOf(last))
      expect(service.getModLoadingResult().errors).toEqual([
        {
          path: first,
          error: `Two scenery mods for KSFO: ${first} and ${last}. Using ${last}`,
          fix: 'Keep one: delete the folder of the other, or switch it off in Your mods.',
          type: 'scenery',
        },
      ])
    }
  })

  it('lists a mod with a bad entry under Errors and does not register it', async () => {
    const service = await load({ [USER]: { ...scenery('user'), name: 1, airport: 'K' } })
    expect(service.getScenery('KSFO')).toBeNull()
    expect(service.getModLoadingResult().scenery).toEqual([])
    expect(service.getModLoadingResult().errors).toEqual([
      {
        path: USER,
        error: 'name: 1 is not text; airport: "K" is not 3 or 4 letters or digits',
        fix: 'Correct these entries in manifest.json.',
        type: 'scenery',
      },
    ])
  })

  it('gives the same object for the same registered scenery, with a tower mod registered', async () => {
    const service = await load({ [USER]: scenery('user'), [TOWER]: tower() })
    expect(service.getScenery('ksfo')).toBe(service.getScenery('KSFO'))
  })
})

describe('ModService and official scenery', () => {
  it('disabledMods does not hide official scenery', async () => {
    const service = await load({ [OFFICIAL]: scenery('official') }, [OFFICIAL_ID])
    expect(service.getScenery('KSFO')).toMatchObject({ modId: OFFICIAL_ID, official: true })
    expect(service.getModLoadingResult().scenery).toMatchObject([{ id: OFFICIAL_ID, official: true, enabled: true }])
  })

  it("a folder named tc3d-scenery is the user's own", async () => {
    towerPosition(30, true)
    const service = await load({ 'mods/tc3d-scenery/KSFO': scenery('user', 20), [OFFICIAL]: scenery('official', 40) })
    expect(service.getScenery('KSFO')).toMatchObject({ modId: 'mods/tc3d-scenery/ksfo', official: false })
    expect(service.getDefaultCamera('KSFO')).toEqual(camera(20))
  })

  it("official scenery's fix is to download it again", async () => {
    const service = await load({ [OFFICIAL]: scenery('official') })
    service.reportSceneryModelError(OFFICIAL_ID, 'tower', new Error('no such file'))
    service.reportSceneryFlashingLightMissing(OFFICIAL_ID, 'tower', 'lamp')
    const unreadable = await load({ [OFFICIAL]: { ...scenery('official'), name: 1 } })
    const errors = [...service.getModLoadingResult().errors, ...unreadable.getModLoadingResult().errors]
    expect(errors.map(({ path, fix }) => [path, fix])).toEqual(
      Array.from({ length: 3 }, () => [OFFICIAL, 'Remove it and download it again.']),
    )
  })
})

describe('ModService.reloadOfficialScenery', () => {
  const release = (code: string, number: number) => `C:/store/scenery/files/${code}/${number}`
  const at = (code: string, name = code) => ({ ...scenery(name), airport: code })

  /** Lets everything that waits on nothing but resolved promises run. */
  async function settle(): Promise<void> {
    for (let i = 0; i < 50; i++) await Promise.resolve()
  }

  const good = at('KSFO')
  const bad = { ...at('KSFO'), name: 1 }

  it.each<[string, Manifest | null, Manifest | null, string]>([
    ['nothing before or after', null, null, 'none'],
    ['a first install', null, good, 'installed'],
    ['an update', good, good, 'changed'],
    ['a removal', good, null, 'removed'],
    ['a refused update', good, bad, 'removed'],
    ['a refused first install', null, bad, 'none'],
  ])('reports %s', async (_name, before, after, change) => {
    const service = await load(before ? { [OFFICIAL]: before } : {})
    serve(after ? { [release('KSFO', 4)]: after } : {})

    expect(await service.reloadOfficialScenery('KSFO')).toBe(change)
  })

  it("a change at KLAX keeps KSFO's object", async () => {
    const before = { [USER]: scenery('user'), [release('KLAX', 1)]: at('KLAX'), [OFFICIAL]: at('KSFO') }
    const service = await load(before, [USER.toLowerCase()])
    const kept = service.getScenery('KSFO')
    const result = service.getModLoadingResult()
    const rows = result.scenery.filter(({ icao }) => icao === 'KSFO')
    serve({ [USER]: scenery('user'), [release('KLAX', 2)]: at('KLAX'), [OFFICIAL]: at('KSFO') })

    expect(await service.reloadOfficialScenery('klax')).toBe('changed')

    expect(kept).not.toBeNull()
    expect(service.getScenery('KSFO')).toBe(kept)
    expect(service.getScenery('KLAX')?.models[0].modelUrl).toBe(`${release('KLAX', 2)}/tower.glb`)
    const reloaded = service.getModLoadingResult()
    expect(reloaded).not.toBe(result)
    expect(reloaded.scenery.filter(({ icao }) => icao === 'KSFO')).toEqual(rows)
    expect(reloaded.scenery.filter(({ icao }) => icao === 'KLAX').map(({ path }) => path)).toEqual([release('KLAX', 2)])
  })

  it('an update clears the old errors and reports new ones again', async () => {
    const service = await load({ [OFFICIAL]: at('KSFO'), [release('KLAX', 1)]: at('KLAX') })
    const fail = () => service.reportSceneryModelError(OFFICIAL_ID, 'tower', new Error('no such file'))
    const errorPaths = () => service.getModLoadingResult().errors.map(({ path }) => path)
    fail()
    service.reportSceneryModelError('mods/.official/klax', 'tower', new Error('no such file'))
    serve({ [release('KSFO', 4)]: at('KSFO') })

    await service.reloadOfficialScenery('KSFO')
    expect(errorPaths()).toEqual([release('KLAX', 1)])

    fail()
    expect(errorPaths()).toEqual([release('KLAX', 1), release('KSFO', 4)])
  })

  it('an updated or new airport stands in the order of a restart: the mods, then official scenery by airport', async () => {
    const service = await load({ [USER]: scenery('user'), [release('KDEN', 1)]: at('KDEN'), [OFFICIAL]: at('KSFO') })
    serve({
      [USER]: scenery('user'),
      [release('KDEN', 2)]: at('KDEN'),
      [release('KLAX', 1)]: at('KLAX'),
      [OFFICIAL]: at('KSFO'),
    })

    await service.reloadOfficialScenery('KDEN')
    await service.reloadOfficialScenery('KLAX')

    const rows = service.getModLoadingResult().scenery.map(({ icao, official }) => [icao, official])
    expect(rows).toEqual([
      ['KSFO', false],
      ['KDEN', true],
      ['KLAX', true],
      ['KSFO', true],
    ])
  })

  it('an update from a bad manifest clears its error, and one to a bad manifest lists it', async () => {
    const bad = { ...at('KSFO'), name: 1 }
    const service = await load({ [OFFICIAL]: bad })
    expect(service.getModLoadingResult().errors).toMatchObject([{ path: OFFICIAL, airport: 'KSFO' }])

    serve({ [release('KSFO', 4)]: at('KSFO') })
    await service.reloadOfficialScenery('KSFO')
    expect(service.getModLoadingResult().errors).toEqual([])

    serve({ [release('KSFO', 5)]: bad })
    await service.reloadOfficialScenery('KSFO')
    expect(service.getModLoadingResult().errors).toMatchObject([{ path: release('KSFO', 5), airport: 'KSFO' }])
    expect(service.getScenery('KSFO')).toBeNull()
  })

  it('an update gives the inset a new model address', async () => {
    const service = await load({ [OFFICIAL]: at('KSFO') })
    const urls = () => service.getInsetScenery('KSFO')?.models.map(({ modelUrl }) => modelUrl)
    const files = ['tower.glb', 'terminal.glb']
    expect(urls()).toEqual(files.map((name) => `asset:${OFFICIAL}/${name}`))
    serve({ [release('KSFO', 4)]: at('KSFO') })

    await service.reloadOfficialScenery('KSFO')

    expect(urls()).toEqual(files.map((name) => `asset:${release('KSFO', 4)}/${name}`))
  })

  it('a removal drops the airport', async () => {
    const service = await load({ [OFFICIAL]: at('KSFO'), [USER]: scenery('user') }, [USER.toLowerCase()])
    service.reportSceneryModelError(OFFICIAL_ID, 'tower', new Error('no such file'))
    serve({ [USER]: scenery('user') })

    expect(await service.reloadOfficialScenery('KSFO')).toBe('removed')

    expect(service.getScenery('KSFO')).toBeNull()
    expect(service.getInsetScenery('KSFO')).toBeNull()
    expect(service.getModLoadingResult().scenery.map(({ id }) => id)).toEqual([USER.toLowerCase()])
    expect(service.getModLoadingResult().errors).toEqual([])
    const version = service.getRegistryVersion()
    expect(await service.reloadOfficialScenery('KSFO')).toBe('none')
    expect(service.getRegistryVersion()).toBe(version)
  })

  it('a failed read keeps what was there', async () => {
    const service = await load({ [OFFICIAL]: at('KSFO') })
    const [kept, result, version] = [
      service.getScenery('KSFO'),
      service.getModLoadingResult(),
      service.getRegistryVersion(),
    ]
    modsApi.discoverAllMods.mockRejectedValueOnce(new Error('no answer'))
    await expect(service.reloadOfficialScenery('KSFO')).rejects.toThrow('no answer')
    serve({ [release('KSFO', 4)]: at('KSFO') })
    modsApi.readModManifest.mockRejectedValueOnce(new Error('no manifest'))
    await expect(service.reloadOfficialScenery('KSFO')).rejects.toThrow('no manifest')

    expect(service.getScenery('KSFO')).toBe(kept)
    expect(service.getModLoadingResult()).toBe(result)
    expect(result.errors).toEqual([])
    expect(service.getRegistryVersion()).toBe(version)
    expect(await service.reloadOfficialScenery('KSFO')).toBe('changed')
  })

  it('a change during the first load is applied after it', async () => {
    let finishLoad!: (manifest: unknown) => void
    serve({ [OFFICIAL]: at('KSFO') })
    modsApi.readModManifest.mockReturnValueOnce(
      new Promise((resolve) => {
        finishLoad = resolve
      }),
    )
    const service = await freshService()
    const loading = service.loadMods()
    await settle()
    const reload = service.reloadOfficialScenery('KSFO')
    await settle()
    expect(modsApi.discoverAllMods).toHaveBeenCalledTimes(1)

    modsApi.discoverAllMods.mockResolvedValue([])
    finishLoad(at('KSFO'))
    await loading
    expect(await reload).toBe('removed')
    expect(service.getScenery('KSFO')).toBeNull()
  })

  it('a change before the first load leaves the load to start with its own ids', async () => {
    serve({ [USER]: scenery('user') })
    const service = await freshService()
    expect(await service.reloadOfficialScenery('KSFO')).toBe('none')
    await service.loadMods([USER.toLowerCase()])
    expect(service.getScenery('KSFO')).toBeNull()
  })

  it('two changes in a row end in the last state', async () => {
    const service = await load({ [OFFICIAL]: at('KSFO') })
    const mod = (number: number): DiscoveredMod => ({
      id: OFFICIAL_ID,
      path: release('KSFO', number),
      modType: 'scenery',
      isGitRepo: false,
      repoName: null,
      official: true,
    })
    let finishFirst!: () => void
    modsApi.discoverAllMods.mockResolvedValueOnce([mod(4)]).mockResolvedValueOnce([mod(5)])
    modsApi.readModManifest.mockImplementation((path) =>
      path === release('KSFO', 5)
        ? Promise.resolve(at('KSFO'))
        : new Promise((resolve) => {
            finishFirst = () => resolve(at('KSFO'))
          }),
    )
    const first = service.reloadOfficialScenery('KSFO')
    await settle()
    const second = service.reloadOfficialScenery('KSFO')
    finishFirst()

    expect(await Promise.all([first, second])).toEqual(['changed', 'changed'])
    expect(service.getModLoadingResult().scenery.map(({ path }) => path)).toEqual([release('KSFO', 5)])
    expect(service.getScenery('KSFO')?.models[0].modelUrl).toBe(`${release('KSFO', 5)}/tower.glb`)
  })

  it('a read under way folds every ask made during it into one more read', async () => {
    const service = await load({ [OFFICIAL]: at('KSFO') })
    const mod = (number: number): DiscoveredMod => ({
      id: OFFICIAL_ID,
      path: release('KSFO', number),
      modType: 'scenery',
      isGitRepo: false,
      repoName: null,
      official: true,
    })
    let finishFirst!: (mods: DiscoveredMod[]) => void
    modsApi.discoverAllMods.mockReset().mockReturnValueOnce(
      new Promise((resolve) => {
        finishFirst = resolve
      }),
    )
    modsApi.readModManifest.mockImplementation(async () => at('KSFO'))
    const first = service.reloadOfficialScenery('KSFO')
    await settle()
    expect(modsApi.discoverAllMods).toHaveBeenCalledTimes(1)

    modsApi.discoverAllMods.mockResolvedValueOnce([mod(4)])
    const waiting = [
      service.reloadOfficialScenery('KSFO'),
      service.reloadOfficialScenery('KSFO'),
      service.reloadOfficialScenery('KSFO'),
    ]
    await settle()
    expect(modsApi.discoverAllMods).toHaveBeenCalledTimes(1)

    finishFirst([mod(3)])
    expect(await Promise.all(waiting)).toEqual(['changed', 'changed', 'changed'])
    expect(await first).toBe('changed')
    expect(modsApi.discoverAllMods).toHaveBeenCalledTimes(2)
    expect(service.getScenery('KSFO')?.models[0].modelUrl).toBe(`${release('KSFO', 4)}/tower.glb`)
  })

  it('the registry is announced once', async () => {
    const service = await load({ [OFFICIAL]: at('KSFO') })
    serve({ [release('KSFO', 4)]: at('KSFO') })
    const seen: Array<string | undefined> = []
    service.subscribe(() => seen.push(service.getScenery('KSFO')?.models[0].modelUrl))

    await service.reloadOfficialScenery('KSFO')

    expect(seen).toEqual([`${release('KSFO', 4)}/tower.glb`])
  })
})

describe('ModService.staleOfficialScenery', () => {
  const release = (code: string, number: number) => `C:/store/scenery/files/${code}/${number}`
  const at = (code: string, name = code) => ({ ...scenery(name), airport: code })

  it('gives [] without a request before the load starts', async () => {
    const service = await freshService()
    expect(await service.staleOfficialScenery()).toEqual([])
    expect(modsApi.discoverAllMods).not.toHaveBeenCalled()
  })

  it('names an update, a removal and a new airport', async () => {
    const service = await load({ [release('KSFO', 3)]: at('KSFO'), [release('KLAX', 1)]: at('KLAX') })
    serve({ [release('KSFO', 4)]: at('KSFO'), [release('KDEN', 1)]: at('KDEN') })
    const kept = service.getScenery('KSFO')
    const version = service.getRegistryVersion()

    expect(await service.staleOfficialScenery()).toEqual(['KSFO', 'KLAX', 'KDEN'])
    expect(service.getScenery('KSFO')).toBe(kept)
    expect(service.getRegistryVersion()).toBe(version)
  })

  it('gives [] when every path matches, keeping the object and the version', async () => {
    const service = await load({ [OFFICIAL]: at('KSFO') })
    const kept = service.getScenery('KSFO')
    const version = service.getRegistryVersion()
    const listener = vi.fn()
    service.subscribe(listener)

    expect(await service.staleOfficialScenery()).toEqual([])
    expect(service.getScenery('KSFO')).toBe(kept)
    expect(service.getRegistryVersion()).toBe(version)
    expect(listener).not.toHaveBeenCalled()
  })

  it('knows an airport listed with a bad manifest by its path', async () => {
    const bad = { ...at('KSFO'), name: 1 }
    const service = await load({ [release('KSFO', 4)]: bad })
    expect(await service.staleOfficialScenery()).toEqual([])

    serve({ [release('KSFO', 5)]: at('KSFO') })
    expect(await service.staleOfficialScenery()).toEqual(['KSFO'])
  })
})

describe('ModService.loadMods', () => {
  it('gives a second caller the load already running, so it sees the mods once they load', async () => {
    let release!: (manifest: unknown) => void
    const held = new Promise<unknown>((resolve) => {
      release = resolve
    })
    serve({ [USER]: scenery('user') })
    modsApi.readModManifest.mockReturnValue(held)
    const modService = await freshService()

    const first = modService.loadMods()
    const second = modService.loadMods()
    release(scenery('user'))
    await second

    expect(modService.getScenery('KSFO')).not.toBeNull()
    expect(modsApi.discoverAllMods).toHaveBeenCalledTimes(1)
    await first
  })

  it('calls a listener once when the load ends, with the registry answering, and bumps the version', async () => {
    serve({ [USER]: scenery('user') })
    const modService = await freshService()
    const version = modService.getRegistryVersion()
    const seen: Array<{ loaded: boolean; scenery: boolean }> = []
    const unsubscribe = modService.subscribe(() => {
      seen.push({ loaded: modService.isLoaded(), scenery: modService.getScenery('KSFO') !== null })
    })

    await modService.loadMods()
    unsubscribe()

    expect(seen).toEqual([{ loaded: true, scenery: true }])
    expect(modService.getRegistryVersion()).toBe(version + 1)
  })

  it('stops calling a listener once unsubscribed', async () => {
    serve({ [USER]: scenery('user') })
    const modService = await freshService()
    const unsubscribed = vi.fn()
    const stop = modService.subscribe(unsubscribed)
    const kept = vi.fn()
    modService.subscribe(kept)
    stop()

    await modService.loadMods()

    expect(kept).toHaveBeenCalledTimes(1)
    expect(unsubscribed).not.toHaveBeenCalled()
  })

  it('keeps a throwing listener from stopping the others', async () => {
    const failed = vi.spyOn(console, 'error').mockImplementation(() => {})
    serve({ [USER]: scenery('user') })
    const modService = await freshService()
    modService.subscribe(() => {
      throw new Error('listener broke')
    })
    const listener = vi.fn()
    modService.subscribe(listener)

    await modService.loadMods()

    expect(listener).toHaveBeenCalledTimes(1)
    expect(failed).toHaveBeenCalledWith('[ModService] Registry listener failed:', expect.any(Error))
    failed.mockRestore()
  })

  it('announces once a load whose discovery rejects', async () => {
    serve({})
    modsApi.discoverAllMods.mockRejectedValue(new Error('no mods directory'))
    const modService = await freshService()
    const version = modService.getRegistryVersion()
    const listener = vi.fn()
    modService.subscribe(listener)

    await modService.loadMods()

    expect(listener).toHaveBeenCalledTimes(1)
    expect(modService.isLoaded()).toBe(true)
    expect(modService.getRegistryVersion()).toBe(version + 1)
  })
})

describe('ModService.getInsetScenery', () => {
  const both = { [USER]: scenery('user', 20), [OFFICIAL]: scenery('official') }

  it('gives the scenery with its model URLs converted, the user one first', async () => {
    const service = await load(both)
    const registered = service.getScenery('KSFO')
    expect(service.getInsetScenery('ksfo')).toEqual({
      ...registered,
      models: registered?.models.map((model) => ({ ...model, modelUrl: `asset:${model.modelUrl}` })),
    })
  })

  it('keeps the tower model while a tower mod is on', async () => {
    const found = (await load({ ...both, [TOWER]: tower() })).getInsetScenery('KSFO')
    expect(found?.models.map(({ id, modelUrl }) => ({ id, modelUrl }))).toEqual([
      { id: 'tower', modelUrl: `asset:${USER}/tower.glb` },
      { id: 'terminal', modelUrl: `asset:${USER}/terminal.glb` },
    ])
    expect(found?.replacedByTowerMod).toEqual([])
  })

  it('leaves out a disabled mod, and gives null without any other', async () => {
    const service = await load(both, [USER.toLowerCase()])
    expect(service.getInsetScenery('KSFO')).toMatchObject({ modId: OFFICIAL_ID, official: true })
    expect((await load({ [USER]: both[USER] }, [USER.toLowerCase()])).getInsetScenery('KSFO')).toBeNull()
    expect(service.getInsetScenery('KOAK')).toBeNull()
  })

  it('gives new objects, so a change to them never reaches the registered scenery', async () => {
    const service = await load(both)
    const before = structuredClone(service.getScenery('KSFO'))
    const found = service.getInsetScenery('KSFO')
    if (!found?.cameraPosition) throw new Error('no scenery with a camera')
    found.models[0].replacesKeys.push('w0')
    found.models.pop()
    found.removesKeys.push('w0')
    found.cameraPosition.height = 0
    expect(service.getScenery('KSFO')).toEqual(before)
  })
})

describe('ModService.reportSceneryModelError', () => {
  it('lists a model that failed to load once, however often it fails, apart from other models', async () => {
    const service = await load({ [USER]: scenery('user') })
    const id = USER.toLowerCase()
    service.reportSceneryModelError(id, 'tower', new Error('no such file'))
    service.reportSceneryModelError(id, 'tower', new Error('no such file, again'))
    service.reportSceneryModelError(id, 'terminal', 'broken')
    expect(service.getModLoadingResult().errors).toEqual([
      { path: USER, error: 'Model "tower" failed to load: no such file', fix: modelFix('tower'), type: 'scenery' },
      { path: USER, error: 'Model "terminal" failed to load: broken', fix: modelFix('terminal'), type: 'scenery' },
    ])
  })
})

describe('ModService flashing lights', () => {
  it('carries a flashing light to the main view and to insets', async () => {
    const flashingLight = { material: 'obstruction_light', flashesPerMinute: 30 }
    const models = [
      { id: 'tower', modelFile: 'tower.glb', position: { lat: 37.6, lon: -122.3 } },
      { id: 'terminal', modelFile: 'terminal.glb', position: { lat: 37.61, lon: -122.31 }, flashingLight },
    ]
    const service = await load({ [USER]: { ...scenery('user'), models } })
    const main = service.getScenery('KSFO')
    expect(main?.models.map((model) => model.flashingLight)).toEqual([undefined, flashingLight])
    expect(main && 'flashingLight' in main.models[0]).toBe(false)
    const inset = service.getInsetScenery('KSFO')
    expect(inset?.models.map((model) => model.flashingLight)).toEqual([undefined, flashingLight])
  })

  it('lists a missing flashing material once, apart from a load error of the same model', async () => {
    const service = await load({ [USER]: scenery('user') })
    const id = USER.toLowerCase()
    service.reportSceneryModelError(id, 'tower', new Error('no such file'))
    service.reportSceneryFlashingLightMissing(id, 'tower', 'lamp')
    service.reportSceneryFlashingLightMissing(id, 'tower', 'lamp')
    service.reportSceneryFlashingLightMissing(id, 'tower', 'other')
    service.reportSceneryModelError(id, 'tower', new Error('again'))
    expect(service.getModLoadingResult().errors).toEqual([
      { path: USER, error: 'Model "tower" failed to load: no such file', fix: modelFix('tower'), type: 'scenery' },
      {
        path: USER,
        error: 'Model "tower": no glowing material is named "lamp", so nothing flashes',
        fix: 'Name the glowing material "lamp" in the model file, or correct flashingLight.material in manifest.json.',
        type: 'scenery',
      },
    ])
  })
})

describe('ModService.getDefaultCamera', () => {
  it('takes an enabled tower mod camera first', async () => {
    towerPosition(30, true)
    const service = await load({ [USER]: scenery('user', 20), [TOWER]: tower(10) })
    expect(service.getDefaultCamera('ksfo')).toEqual(camera(10))
  })

  it('takes the tower-positions entry for a tower mod without a camera, skipping scenery', async () => {
    const mods = { [USER]: scenery('user', 20), [TOWER]: tower() }
    expect((await load(mods)).getDefaultCamera('KSFO')).toBeNull()
    towerPosition(50, false)
    expect((await load(mods)).getDefaultCamera('KSFO')).toEqual(camera(50))
  })

  it('takes the user scenery camera over the user tower position', async () => {
    towerPosition(30, true)
    const service = await load({ [USER]: scenery('user', 20), [OFFICIAL]: scenery('official', 40) })
    expect(service.getDefaultCamera('KSFO')).toEqual(camera(20))
  })

  it('takes the user tower position over the official scenery camera', async () => {
    towerPosition(30, true)
    expect((await load({ [OFFICIAL]: scenery('official', 40) })).getDefaultCamera('KSFO')).toEqual(camera(30))
  })

  it('takes the official scenery camera over the bundled tower position, unless user scenery replaces it', async () => {
    towerPosition(50, false)
    const official = { [OFFICIAL]: scenery('official', 40) }
    expect((await load(official)).getDefaultCamera('KSFO')).toEqual(camera(40))
    expect((await load({ ...official, [USER]: scenery('user') })).getDefaultCamera('KSFO')).toEqual(camera(50))
  })

  it('takes the tower-positions entry last, else gives null', async () => {
    expect((await load({})).getDefaultCamera('KSFO')).toBeNull()
    towerPosition(50, false)
    expect((await load({ [OFFICIAL]: scenery('official') })).getDefaultCamera('KSFO')).toEqual(camera(50))
  })
})

describe('ModService and a package that holds only a cab', () => {
  const userCamera = camera(20)
  const cabCamera = { ...camera(60), heightAboveGround: 5 }
  type Service = Awaited<ReturnType<typeof load>>

  function ids(found: { models: { id: string }[] } | null | undefined): string[] | undefined {
    return found?.models.map((model) => model.id)
  }

  /** Runs the check with the mods discovered in the order given, then reversed. */
  async function inEitherOrder(mods: Record<string, Manifest>, check: (service: Service) => void): Promise<void> {
    for (const entries of [Object.entries(mods), Object.entries(mods).reverse()]) {
      check(await load(Object.fromEntries(entries)))
    }
  }

  it('takes the place of the cab of official scenery, joining the removed buildings', async () => {
    const official = { ...withCab('official'), removes: ['way/1', 'way/2'] }
    const service = await load({ [OFFICIAL]: official, [CAB]: cabOnly(undefined, { removes: ['way/2', 'way/3'] }) })
    const found = service.getScenery('KSFO')
    expect(found).toMatchObject({ icao: 'KSFO', modId: OFFICIAL_ID, official: true, replacedByTowerMod: [] })
    expect(found?.models.map(({ id, modId, key, isCab }) => [id, modId, key, isCab])).toEqual([
      ['tower', OFFICIAL_ID, `${OFFICIAL_ID}/tower`, false],
      ['terminal', OFFICIAL_ID, `${OFFICIAL_ID}/terminal`, false],
      ['cab', CAB_ID, `${CAB_ID}/cab`, true],
    ])
    expect(found?.removesKeys).toEqual(['w1', 'w2', 'w3'])
  })

  it('is added to official scenery that has no cab', async () => {
    const service = await load({ [OFFICIAL]: scenery('official'), [CAB]: cabOnly() })
    expect(ids(service.getScenery('KSFO'))).toEqual(['tower', 'terminal', 'cab'])
  })

  it("leaves a user's full scenery without a cab alone over official scenery with one", async () => {
    const service = await load({ [USER]: scenery('user'), [OFFICIAL]: withCab('official') })
    expect(service.getScenery('KSFO')?.modId).toBe(USER.toLowerCase())
    expect(ids(service.getScenery('KSFO'))).toEqual(['tower', 'terminal'])
  })

  it("is added to a user's full scenery that has no cab, in either discovery order", async () => {
    await inEitherOrder({ [USER]: scenery('user'), [CAB]: cabOnly() }, (service) => {
      expect(service.getScenery('KSFO')?.modId).toBe(USER.toLowerCase())
      expect(ids(service.getScenery('KSFO'))).toEqual(['tower', 'terminal', 'cab'])
      expect(service.getModLoadingResult().errors).toEqual([])
    })
  })

  it("is not used beside a user's scenery with its own cab, which is listed once, in either order", async () => {
    await inEitherOrder({ [USER]: withCab('user', 20), [CAB]: cabOnly(60) }, (service) => {
      expect(service.getScenery('KSFO')?.models.map((model) => model.key)).toEqual(
        ['tower', 'terminal', 'cab'].map((id) => `${USER.toLowerCase()}/${id}`),
      )
      expect(service.getDefaultCamera('KSFO')).toEqual(userCamera)
      expect(service.getModLoadingResult().errors).toEqual([
        {
          path: CAB,
          error: `The scenery mod ${USER} already has a tower cab for KSFO, so this one is not used.`,
          fix: 'Switch one of the two off in Your mods.',
          type: 'scenery',
        },
      ])
    })
  })

  it('alone is the scenery drawn, gives insets no model and is no user scenery', async () => {
    const service = await load({ [CAB]: cabOnly() })
    const found = service.getScenery('KSFO')
    expect(found).toMatchObject({ modId: CAB_ID, official: false })
    expect(ids(found)).toEqual(['cab'])
    expect(service.getScenery('ksfo')).toBe(found)
    expect(service.hasUserScenery('KSFO')).toBe(false)
    expect(service.getInsetScenery('KSFO')).toMatchObject({ models: [], removesKeys: [] })
  })

  it('of two, gives the later by id and lists the clash', async () => {
    const [first, last] = ['mods/cabs/a', 'mods/cabs/b']
    await inEitherOrder({ [first]: cabOnly(), [last]: cabOnly() }, (service) => {
      expect(service.getScenery('KSFO')?.modId).toBe(last)
      expect(service.getModLoadingResult().errors).toEqual([
        {
          path: first,
          error: `Two scenery mods for KSFO: ${first} and ${last}. Using ${last}`,
          fix: 'Keep one: delete the folder of the other, or switch it off in Your mods.',
          type: 'scenery',
        },
      ])
    })
  })

  it('switched off leaves the other scenery as it is, with no error', async () => {
    const official = await load({ [OFFICIAL]: scenery('official'), [CAB]: cabOnly() }, [CAB_ID])
    expect(ids(official.getScenery('KSFO'))).toEqual(['tower', 'terminal'])
    const user = await load({ [USER]: withCab('user'), [CAB]: cabOnly() }, [CAB_ID])
    expect(user.getScenery('KSFO')?.modId).toBe(USER.toLowerCase())
    expect(user.getModLoadingResult().errors).toEqual([])
  })

  it('gives the same combined object until the official scenery is read again', async () => {
    const service = await load({ [OFFICIAL]: scenery('official'), [CAB]: cabOnly() })
    const first = service.getScenery('KSFO')
    expect(first).not.toBeNull()
    expect(service.getScenery('ksfo')).toBe(first)
    const update = 'C:/store/scenery/files/KSFO/4'
    serve({ [update]: { ...scenery('official'), removes: ['way/5'] }, [CAB]: cabOnly() })

    await service.reloadOfficialScenery('KSFO')

    const next = service.getScenery('KSFO')
    expect(next).not.toBe(first)
    expect(next?.removesKeys).toEqual(['w5'])
    expect(ids(next)).toEqual(['tower', 'terminal', 'cab'])
    expect(next?.models[2].modId).toBe(CAB_ID)
  })

  it('never reaches an inset, nor does the cab of the scenery itself', async () => {
    const cases = [
      { [OFFICIAL]: withCab('official') },
      { [USER]: withCab('user') },
      { [OFFICIAL]: scenery('official'), [CAB]: cabOnly() },
    ]
    for (const mods of cases) {
      expect(ids((await load(mods)).getInsetScenery('KSFO'))).toEqual(['tower', 'terminal'])
    }
  })

  it('gives its camera first, and leaves the order as it was when it has none', async () => {
    towerPosition(30, true)
    const user = { [USER]: scenery('user', 20) }
    const official = { [OFFICIAL]: scenery('official', 40) }
    for (const base of [user, official]) {
      expect((await load({ ...base, [CAB]: cabOnly(60) })).getDefaultCamera('KSFO')).toEqual(cabCamera)
    }
    expect((await load({ ...official, [CAB]: cabOnly() })).getDefaultCamera('KSFO')).toEqual(camera(30))
    expect((await load({ ...user, [CAB]: cabOnly() })).getDefaultCamera('KSFO')).toEqual(userCamera)
    towerPosition(50, false)
    expect((await load({ ...official, [CAB]: cabOnly() })).getDefaultCamera('KSFO')).toEqual(camera(40))
    expect((await load({ [CAB]: cabOnly() })).getDefaultCamera('KSFO')).toEqual(camera(50))
  })

  it('is left out with the tower model while a tower mod is on', async () => {
    const service = await load({ [OFFICIAL]: scenery('official'), [CAB]: cabOnly(), [TOWER]: tower() })
    const found = service.getScenery('KSFO')
    expect(ids(found)).toEqual(['terminal'])
    expect(found?.replacedByTowerMod).toEqual(['w123', 'r456'])
  })

  /** Official scenery with no tower, whose cab replaces a building. */
  const officialCab = {
    ...scenery('official'),
    models: [(scenery('official').models as unknown[])[1], { ...CAB_MODEL, replaces: ['way/123'] }],
  }

  it("keeps the buildings of a cab hidden where another package's cab takes its place", async () => {
    const service = await load({ [OFFICIAL]: officialCab, [CAB]: cabOnly() })
    expect(service.getScenery('KSFO')?.removesKeys).toEqual(['w123'])
  })

  it('keeps the buildings of a cab hidden in an inset and under a tower mod', async () => {
    const inset = (await load({ [OFFICIAL]: officialCab })).getInsetScenery('KSFO')
    expect(ids(inset)).toEqual(['terminal'])
    expect(inset?.removesKeys).toEqual(['w123'])
    const underTower = (await load({ [OFFICIAL]: officialCab, [TOWER]: tower() })).getScenery('KSFO')
    expect(ids(underTower)).toEqual(['terminal'])
    expect(underTower?.removesKeys).toEqual(['w123'])
  })

  it('alone hides in an inset the buildings it removes and replaces', async () => {
    const cab = cabOnly(undefined, { removes: ['way/5'], models: [{ ...CAB_MODEL, replaces: ['way/6'] }] })
    const service = await load({ [CAB]: cab })
    const inset = service.getInsetScenery('KSFO')
    expect(inset?.models).toEqual([])
    expect(inset?.removesKeys).toEqual(['w5', 'w6'])
    const found = service.getScenery('KSFO')
    expect(service.getScenery('KSFO')).toBe(found)
    expect(ids(found)).toEqual(['cab'])
    expect(found?.removesKeys).toEqual(['w5'])
  })

  it('counts the ground from under the package whose camera is used', async () => {
    const towerPlace = { lat: 37.6, lon: -122.3 }
    const cabPlace = { lat: 37.62, lon: -122.32 }
    const cab = (height?: number) => cabOnly(height, { models: [{ ...CAB_MODEL, position: cabPlace }] })
    const official = { [OFFICIAL]: scenery('official', 40) }
    const groundOf = async (mods: Record<string, Manifest>) => (await load(mods)).getScenery('KSFO')?.groundPlace

    expect(await groundOf({ ...official, [CAB]: cab(60) })).toEqual(cabPlace)
    expect(await groundOf({ ...official, [CAB]: cab() })).toEqual(towerPlace)
    expect(await groundOf({ [CAB]: cab() })).toEqual(cabPlace)
    expect(await groundOf({ ...official, [CAB]: cab(60), [TOWER]: tower() })).toBeNull()
  })

  it("keeps the base camera's ground place where the cab it counted from is taken out", async () => {
    const base = { ...officialCab, cameraPosition: { ...camera(40), heightAboveGround: 5 } }
    const other = cabOnly(undefined, { models: [{ ...CAB_MODEL, position: { lat: 37.62, lon: -122.32 } }] })
    const service = await load({ [OFFICIAL]: base, [CAB]: other })
    expect(service.getScenery('KSFO')?.groundPlace).toEqual({ lat: 37.6, lon: -122.3 })
  })

  it('has no ground place where the camera package has neither tower nor cab', async () => {
    const terminalOnly = { ...scenery('official', 40), models: [(scenery('official').models as unknown[])[1]] }
    const service = await load({ [OFFICIAL]: terminalOnly, [CAB]: cabOnly() })
    expect(service.getScenery('KSFO')?.groundPlace).toBeNull()
  })
})

describe('ModService.reloadUserScenery', () => {
  const MOVED = { ...CAB_MODEL, position: { lat: 37.65, lon: -122.3, height: 12 } }
  const KLAX = 'mods/scenery/KLAX'
  const klax: Manifest = { ...scenery('klax'), airport: 'KLAX' }

  function movedCab(service: Awaited<ReturnType<typeof load>>) {
    return service.getScenery('KSFO')?.models.find((model) => model.isCab)
  }

  it('shows the moved cab and camera of a cab-only package, over official scenery', async () => {
    const service = await load({ [OFFICIAL]: scenery('official', 40), [CAB]: cabOnly(60) })
    expect(movedCab(service)?.lat).toBe(37.6)
    serve({ [OFFICIAL]: scenery('official', 40), [CAB]: cabOnly(70, { models: [MOVED] }) })

    await service.reloadUserScenery(CAB_ID)

    expect(movedCab(service)).toMatchObject({ lat: 37.65, height: 12 })
    expect(service.getDefaultCamera('KSFO')).toEqual({ ...camera(70), heightAboveGround: 5 })
  })

  it('shows the moved cab and camera of a full package with its own cab', async () => {
    const service = await load({ [OFFICIAL]: scenery('official', 40), [USER]: withCab('user', 20) })
    const full = withCab('user', 25)
    serve({ [USER]: { ...full, models: [...(scenery('user').models as unknown[]), MOVED] } })

    await service.reloadUserScenery(USER.toLowerCase())

    expect(movedCab(service)).toMatchObject({ lat: 37.65, height: 12 })
    expect(service.getDefaultCamera('KSFO')).toEqual(camera(25))
  })

  it('replaces the row in its place and announces one change, leaving other airports alone', async () => {
    const service = await load({ [CAB]: cabOnly(), [KLAX]: klax })
    const result = service.getModLoadingResult()
    const version = service.getRegistryVersion()
    const other = service.getScenery('KLAX')
    serve({ [CAB]: cabOnly(70, { models: [MOVED] }), [KLAX]: klax })

    await service.reloadUserScenery(CAB_ID)

    const next = service.getModLoadingResult()
    expect(next).not.toBe(result)
    expect(next.scenery.map((row) => row.id)).toEqual(result.scenery.map((row) => row.id))
    expect(next.scenery[0].manifest.cameraPosition?.height).toBe(70)
    expect(service.getRegistryVersion()).toBe(version + 1)
    expect(other).not.toBeNull()
    expect(service.getScenery('KLAX')).toBe(other)
  })

  it('refuses a manifest with a bad entry and keeps the registered package', async () => {
    const service = await load({ [CAB]: cabOnly() })
    const before = service.getScenery('KSFO')
    serve({ [CAB]: cabOnly(undefined, { models: [{ ...CAB_MODEL, position: { lat: 999, lon: 0 } }] }) })

    await expect(service.reloadUserScenery(CAB_ID)).rejects.toThrow('models[0].position.lat')

    expect(before).not.toBeNull()
    expect(service.getScenery('KSFO')).toBe(before)
  })

  it.each([OFFICIAL_ID, 'mods/scenery/nobody'])('refuses %s, which is no package of the user', async (id) => {
    const service = await load({ [OFFICIAL]: scenery('official') })

    await expect(service.reloadUserScenery(id)).rejects.toThrow(`No scenery mod of the user's own is named ${id}`)
  })

  it('leaves a package that lost its airport to another unused', async () => {
    const [first, last] = ['mods/cabs/a', 'mods/cabs/b']
    const service = await load({ [first]: cabOnly(), [last]: cabOnly() })
    serve({ [first]: cabOnly(undefined, { models: [MOVED] }), [last]: cabOnly() })

    await service.reloadUserScenery(first)

    expect(movedCab(service)).toMatchObject({ modId: last, lat: 37.6 })
  })
})

describe('ModService.usedCab', () => {
  type Service = Awaited<ReturnType<typeof load>>

  function usedCab(service: Service, id: string) {
    const row = service.getModLoadingResult().scenery.find((mod) => mod.id === id)
    if (!row) throw new Error(`${id} is not listed`)
    return service.usedCab(row)
  }

  it("gives the cab of the user's package that the airport draws", async () => {
    const service = await load({ [OFFICIAL]: withCab('official'), [CAB]: cabOnly() })
    expect(usedCab(service, CAB_ID)).toMatchObject({ key: `${CAB_ID}/cab`, isCab: true })
    expect(usedCab(service, CAB_ID)).toBe(service.getScenery('KSFO')?.models.find((model) => model.isCab))
  })

  it('gives none for official scenery, whose cab is drawn', async () => {
    const service = await load({ [OFFICIAL]: withCab('official') })
    expect(service.getScenery('KSFO')?.models.some((model) => model.isCab)).toBe(true)
    expect(usedCab(service, OFFICIAL_ID)).toBeNull()
  })

  it('gives none for a package that is switched off', async () => {
    expect(usedCab(await load({ [CAB]: cabOnly() }, [CAB_ID]), CAB_ID)).toBeNull()
  })

  it("gives none where another package's cab is drawn", async () => {
    const service = await load({ [USER]: withCab('user'), [CAB]: cabOnly() })
    expect(usedCab(service, CAB_ID)).toBeNull()
    expect(usedCab(service, USER.toLowerCase())).not.toBeNull()
  })

  it('gives none while a tower mod is on', async () => {
    expect(usedCab(await load({ [TOWER]: tower(), [CAB]: cabOnly() }), CAB_ID)).toBeNull()
  })
})
