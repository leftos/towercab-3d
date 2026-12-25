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
const BUNDLED = 'mods/tc3d-scenery/KSFO'
const TOWER = 'mods/towers/KSFO'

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

function tower(cameraHeight?: number): Manifest {
  return {
    name: 'Tower',
    modelFile: 'model.glb',
    airports: ['KSFO'],
    ...(cameraHeight === undefined ? {} : { cameraPosition: camera(cameraHeight) }),
  }
}

/** The id discovery gives the mod at `path`, which on the desktop is a host path under `C:\\`. */
function idOf(path: string): string {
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

describe('ModService.getScenery', () => {
  const both = { [USER]: scenery('user'), [BUNDLED]: scenery('bundled') }

  it('gives the user scenery whole over the bundled one, in either discovery order', async () => {
    const reversed = { [BUNDLED]: both[BUNDLED], [USER]: both[USER] }
    for (const mods of [both, reversed]) {
      const found = (await load(mods)).getScenery('ksfo')
      expect(found).toEqual({
        icao: 'KSFO',
        modId: USER.toLowerCase(),
        bundled: false,
        models: [
          {
            id: 'tower',
            isTower: true,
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
            isTower: false,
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
        replacedByTowerMod: [],
        removesKeys: [],
      })
    }
  })

  it('gives the bundled scenery when the user one is disabled, and lists both', async () => {
    const service = await load(both, [USER.toLowerCase()])
    expect(service.getScenery('KSFO')).toMatchObject({ modId: BUNDLED.toLowerCase(), bundled: true })
    expect(service.getModLoadingResult().scenery.map(({ id, bundled, enabled }) => ({ id, bundled, enabled }))).toEqual([
      { id: USER.toLowerCase(), bundled: false, enabled: false },
      { id: BUNDLED.toLowerCase(), bundled: true, enabled: true },
    ])
  })

  it('gives the bundled scenery when there is no user one', async () => {
    const service = await load({ [BUNDLED]: scenery('bundled') })
    expect(service.getScenery('KSFO')).toMatchObject({ modId: BUNDLED.toLowerCase(), bundled: true })
  })

  it('gives null when the only scenery is disabled', async () => {
    const service = await load({ [BUNDLED]: scenery('bundled') }, [BUNDLED.toLowerCase()])
    expect(service.getScenery('KSFO')).toBeNull()
  })

  it('leaves the tower model out while a tower mod is on', async () => {
    for (const path of [USER, BUNDLED]) {
      const found = (await load({ [path]: scenery('s'), [TOWER]: tower() })).getScenery('KSFO')
      expect(found?.modId).toBe(path.toLowerCase())
      expect(found?.models.map((model) => model.id)).toEqual(['terminal'])
      expect(found?.replacedByTowerMod).toEqual(['w123', 'r456'])
    }
  })

  it('gives the removed buildings of the scenery drawn, with a tower mod or without', async () => {
    const user = { ...scenery('user'), removes: ['way/11'] }
    const bundled = { ...scenery('bundled'), removes: ['way/22', 'relation/33'] }
    const mods = { [USER]: user, [BUNDLED]: bundled }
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
  const both = { [USER]: scenery('user', 20), [BUNDLED]: scenery('bundled') }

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
    expect(service.getInsetScenery('KSFO')).toMatchObject({ modId: BUNDLED.toLowerCase(), bundled: true })
    expect((await load(both, [USER.toLowerCase(), BUNDLED.toLowerCase()])).getInsetScenery('KSFO')).toBeNull()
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
    const service = await load({ [USER]: scenery('user', 20), [BUNDLED]: scenery('bundled', 40) })
    expect(service.getDefaultCamera('KSFO')).toEqual(camera(20))
  })

  it('takes the user tower position over the bundled scenery camera', async () => {
    towerPosition(30, true)
    expect((await load({ [BUNDLED]: scenery('bundled', 40) })).getDefaultCamera('KSFO')).toEqual(camera(30))
  })

  it('takes the bundled scenery camera over the bundled tower position, unless user scenery replaces it', async () => {
    towerPosition(50, false)
    const bundled = { [BUNDLED]: scenery('bundled', 40) }
    expect((await load(bundled)).getDefaultCamera('KSFO')).toEqual(camera(40))
    expect((await load({ ...bundled, [USER]: scenery('user') })).getDefaultCamera('KSFO')).toEqual(camera(50))
  })

  it('takes the tower-positions entry last, else gives null', async () => {
    expect((await load({})).getDefaultCamera('KSFO')).toBeNull()
    towerPosition(50, false)
    expect((await load({ [BUNDLED]: scenery('bundled') })).getDefaultCamera('KSFO')).toEqual(camera(50))
  })
})
