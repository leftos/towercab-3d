import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hookRenderer } from './setup/hookRenderer'

vi.mock('react', async () => {
  const { hooks } = await import('./setup/hookRenderer')
  return { ...hooks, default: hooks }
})

// Field elevation becomes ellipsoidal height by a fixed 30 m undulation.
const GEOID_UNDULATION = 30
vi.mock('@/services/GeoidService', () => ({
  geoidService: { mslToEllipsoidal: (_lat: number, _lon: number, msl: number) => msl + GEOID_UNDULATION },
}))

const modsApi = vi.hoisted(() => ({
  discoverAllMods: vi.fn(),
  readModManifest: vi.fn(),
  readTowerPositions: vi.fn(),
  getCustomTowerPositionIcaos: vi.fn(),
}))
vi.mock('@/utils/tauriApi', () => ({
  convertToAssetUrlSync: (url: string) => `asset:${url}`,
  isTauri: () => false,
  joinPath: (a: string, b: string) => `${a}/${b}`,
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

const cesiumFakes = vi.hoisted(() => ({ fromGltfAsync: vi.fn(), sampleTerrainMostDetailed: vi.fn() }))
vi.mock('cesium', async (importOriginal) => {
  const actual = await importOriginal<typeof import('cesium')>()
  return {
    ...actual,
    Model: { fromGltfAsync: cesiumFakes.fromGltfAsync },
    sampleTerrainMostDetailed: cesiumFakes.sampleTerrainMostDetailed,
  }
})

interface LoadOptions {
  url: string
  modelMatrix: Cesium.Matrix4
  shadows: Cesium.ShadowMode
  customShader: Cesium.CustomShader
  gltfCallback?: (gltf: object) => void
}

const TERRAIN = 5

/** Cesium's draw lists of one frustum, which its type file leaves out. */
interface FrustumCommands {
  commands: Array<Array<{ owner: FakeModel }>>
  indices: number[]
}
const { FrustumCommands, Pass } = Cesium as unknown as {
  FrustumCommands: new () => FrustumCommands
  Pass: { OPAQUE: number }
}
const OPAQUE_PASS = Pass.OPAQUE
const loadSpy = cesiumFakes.fromGltfAsync

/** The sky CesiumJS lights models with at every hour, measured at KSFO: blue above, grey below. */
const daySky = () =>
  [
    [0.108, 0.1364, 0.1766],
    [0.0841, 0.1071, 0.1441],
    [-0.0008, -0.0007, -0.0007],
    [0.0009, 0.0009, 0.0009],
    [-0.0003, -0.0003, -0.0003],
    [0.0003, 0.0002, 0.0001],
    [-0.0126, -0.0101, -0.0103],
    [0.0014, 0.0011, 0.0008],
    [-0.03, -0.0258, -0.0258],
  ].map(([r, g, b]) => new Cesium.Cartesian3(r, g, b))

/** CesiumJS's own environment map manager, holding the harmonics the test gives it. */
function skyManager(own: Cesium.Cartesian3[] | undefined) {
  const manager = new Cesium.DynamicEnvironmentMapManager()
  Object.defineProperty(manager, 'sphericalHarmonicCoefficients', { value: own, writable: true })
  return manager as unknown as { sphericalHarmonicCoefficients: Cesium.Cartesian3[] | undefined }
}

function fakeModel(options: LoadOptions) {
  return {
    ...options,
    lightColor: undefined as Cesium.Cartesian3 | undefined,
    imageBasedLighting: {
      imageBasedLightingFactor: new Cesium.Cartesian2(1, 1),
      sphericalHarmonicCoefficients: undefined as Cesium.Cartesian3[] | undefined,
    },
    environmentMapManager: skyManager(daySky()),
    destroy: vi.fn(),
    isDestroyed: () => false,
    readyEvent: new Cesium.Event(),
    errorEvent: new Cesium.Event(),
  }
}
type FakeModel = ReturnType<typeof fakeModel>

/** Whether a model can draw right after it lands; false leaves its readyEvent to the test. */
let readyAtOnce: boolean

function becomeReady(model: FakeModel) {
  model.readyEvent.raiseEvent(model)
}

function fakeViewer() {
  return {
    terrainProvider: {},
    isDestroyed: () => false,
    scene: {
      primitives: {
        add: vi.fn((model: FakeModel) => {
          if (readyAtOnce) queueMicrotask(() => becomeReady(model))
        }),
        remove: vi.fn(),
      },
      globe: { getHeight: vi.fn(() => undefined), terrainProviderChanged: new Cesium.Event() },
      light: { color: new Cesium.Color(1, 1, 1, 1), intensity: 2 },
      preRender: new Cesium.Event(),
      postRender: new Cesium.Event(),
      postUpdate: new Cesium.Event(),
      requestRender: vi.fn(),
      _defaultView: { frustumCommandsList: [new FrustumCommands()] },
    },
  }
}

function fakeTileset() {
  return { makeStyleDirty: vi.fn(), isDestroyed: vi.fn(() => false) }
}

type Manifest = Record<string, unknown>

const KSFO = 'mods/scenery/KSFO'
const KOAK = 'mods/scenery/KOAK'
const KLGB = 'mods/scenery/KLGB'
const KJFK = 'mods/scenery/KJFK'

/** A place in one part of an OSM building whose outline covers several. */
const HEAD_HOUSE = { lat: 40.645819, lon: -73.777588 }

function sceneryManifest(
  airport: string,
  models: Array<{ id: string; role?: 'tower'; replaces?: string[]; replacesParts?: object[] }>,
  removes: string[] = [],
): Manifest {
  return {
    type: 'scenery',
    name: `${airport} scenery`,
    author: 'x',
    version: '1.0.0',
    airport,
    models: models.map(({ id, role, replaces, replacesParts }) => ({
      id,
      ...(role ? { role } : {}),
      modelFile: `${id}.glb`,
      position: { lat: 37.6, lon: -122.3 },
      ...(replaces ? { replaces } : {}),
      ...(replacesParts ? { replacesParts } : {}),
    })),
    removes,
  }
}

const MODS: Record<string, Manifest> = {
  [KSFO]: sceneryManifest(
    'KSFO',
    [
      { id: 'tower', role: 'tower', replaces: ['way/1'] },
      { id: 'terminal', replaces: ['way/2'] },
      { id: 'concourse', replaces: ['way/3'] },
    ],
    ['way/4'],
  ),
  [KOAK]: sceneryManifest(
    'KOAK',
    [
      { id: 'hangar', replaces: ['way/10'] },
      { id: 'ramp', replaces: ['way/11'] },
    ],
    ['way/12'],
  ),
  [KLGB]: sceneryManifest(
    'KLGB',
    [
      { id: 'tower', role: 'tower', replaces: ['way/20'] },
      { id: 'terminal', replaces: ['way/21'] },
    ],
    ['way/22'],
  ),
  [KJFK]: sceneryManifest('KJFK', [
    { id: 'headhouse', replacesParts: [{ id: 'relation/9077350', ...HEAD_HOUSE }] },
    { id: 'hangar', replaces: ['way/30'] },
  ]),
}

// The mods load is started here and held open until the first test releases the manifests, so that test can
// select its airport before the registry has them.
let releaseManifests!: () => void
const manifestsHeld = new Promise<void>((resolve) => {
  releaseManifests = resolve
})
modsApi.discoverAllMods.mockResolvedValue(
  Object.keys(MODS).map((path) => ({
    id: path,
    path,
    modType: 'scenery',
    isGitRepo: false,
    repoName: null,
  })),
)
modsApi.readModManifest.mockImplementation(async (path: string) => {
  await manifestsHeld
  return MODS[path]
})
modsApi.readTowerPositions.mockResolvedValue({})
modsApi.getCustomTowerPositionIcaos.mockResolvedValue([])

const { modService } = await import('@/services/ModService')
const { useAirportScenery } = await import('@/hooks/useAirportScenery')
const { useSceneryModels } = await import('@/hooks/useSceneryModels')
const { isInHiddenPart, resolveHiddenParts } = await import('@/utils/buildingPartHiding')

let viewer: ReturnType<typeof fakeViewer>
let tileset: ReturnType<typeof fakeTileset>
let airport: string | undefined

function render(changes: { icao?: string | undefined } = {}) {
  if ('icao' in changes) airport = changes.icao
  hookRenderer.begin()
  const scenery = useAirportScenery(airport)
  const getState = useSceneryModels(viewer as unknown as Cesium.Viewer, {
    scenery,
    buildings: 'all',
    fieldElevationFt: 13,
    buildingsTileset: tileset as unknown as Cesium.Cesium3DTileset,
    light: { sunHeight: 30, cloudCover: 0, nightFloor: 0.16 },
    castShadows: true,
    cabShadowDarkness: 0.5,
  })
  const effects = hookRenderer.pending.splice(0)
  for (const run of effects) run()
  return getState
}
hookRenderer.setRender(() => {
  render()
})

async function flush() {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

/** The models added to the scene so far, in order. */
function added(): FakeModel[] {
  return viewer.scene.primitives.add.mock.calls.map(([model]) => model as FakeModel)
}

/**
 * Draws one frame as Cesium's View does: it sets each pass's count back to 0 and writes the frame's commands over the
 * old ones, so commands past the count stay in the list. The end of the frame is raised as postRender.
 */
function drawFrame(models: FakeModel[]): void {
  const [frustum] = viewer.scene._defaultView.frustumCommandsList
  frustum.indices.fill(0)
  for (const model of models) frustum.commands[OPAQUE_PASS][frustum.indices[OPAQUE_PASS]++] = { owner: model }
  viewer.scene.postRender.raiseEvent(viewer.scene, new Cesium.JulianDate())
}

/** The models that Cesium's draw lists still refer to. */
function listedOwners(): FakeModel[] {
  const [frustum] = viewer.scene._defaultView.frustumCommandsList
  return frustum.commands[OPAQUE_PASS].map(({ owner }) => owner)
}

/** Makes the load of one model wait; every other model loads at once. */
function holdLoad(suffix: string) {
  let land!: () => void
  const held: { model: FakeModel | null } = { model: null }
  loadSpy.mockImplementation((load: LoadOptions) => {
    const model = fakeModel(load)
    if (!load.url.endsWith(suffix)) return Promise.resolve(model)
    held.model = model
    return new Promise<FakeModel>((resolve) => {
      land = () => resolve(model)
    })
  })
  return { held, land: () => land() }
}

/** Announces a registry change after the load, as a later feature adding mods while the app runs would. */
function announceRegistryChange(): void {
  ;(modService as unknown as { announceRegistryChange(): void }).announceRegistryChange()
}

// The load starts here and waits on the held manifests.
const loadPromise = modService.loadMods()

beforeEach(() => {
  readyAtOnce = true
  viewer = fakeViewer()
  tileset = fakeTileset()
  airport = undefined
  loadSpy.mockReset().mockImplementation(async (load: LoadOptions) => fakeModel(load))
  cesiumFakes.sampleTerrainMostDetailed.mockReset().mockResolvedValue([{ height: TERRAIN }])
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  hookRenderer.unmount()
  hookRenderer.reset()
  vi.restoreAllMocks()
})

/** A tile whose one feature of relation 9077350 is a triangle round the head house's place. */
function headHouseTile() {
  const tags: Record<string, unknown> = { elementType: 'relation', elementId: 9077350 }
  const content = {
    featuresLength: 1,
    getFeature: () => ({ getProperty: (name: string) => tags[name] }),
  } as unknown as Cesium.Cesium3DTileContent
  const primitive = {
    positions: new Float32Array([-10, -10, 8, 10, -10, 8, 0, 10, 8]),
    featureIds: [0, 0, 0],
    indices: [0, 1, 2],
    modelMatrix: Cesium.Transforms.eastNorthUpToFixedFrame(
      Cesium.Cartesian3.fromDegrees(HEAD_HOUSE.lon, HEAD_HOUSE.lat),
    ),
  }
  /** Whether the feature is hidden, once the tile was read for what is wanted now. */
  return () => {
    resolveHiddenParts(content, () => [primitive])
    return isInHiddenPart(content, 0)
  }
}

describe('scenery on demand', () => {
  it('draws the models of an airport selected before the mods loaded, hiding the buildings they remove', async () => {
    const getState = render({ icao: 'KOAK' })
    await flush()
    expect(loadSpy).not.toHaveBeenCalled()
    expect(getState().icao).toBeNull()

    releaseManifests()
    await loadPromise
    await flush()

    expect(loadSpy.mock.calls.map(([load]) => (load as LoadOptions).url)).toEqual([
      'asset:mods/scenery/KOAK/hangar.glb',
      'asset:mods/scenery/KOAK/ramp.glb',
    ])
    expect(added()).toHaveLength(2)
    expect(getState()).toMatchObject({ icao: 'KOAK', hiddenKeys: ['w10', 'w11', 'w12'] })
  })

  it('requests nothing with the airports’ mods loaded and no airport selected', async () => {
    expect(modService.getScenery('KLGB')).not.toBeNull()
    const getState = render({ icao: undefined })
    await flush()
    expect(loadSpy).not.toHaveBeenCalled()
    expect(getState().icao).toBeNull()
  })

  it('asks for exactly the selected airport’s models', async () => {
    render({ icao: 'KLGB' })
    await flush()
    expect(loadSpy.mock.calls.map(([load]) => (load as LoadOptions).url)).toEqual([
      'asset:mods/scenery/KLGB/tower.glb',
      'asset:mods/scenery/KLGB/terminal.glb',
    ])
  })

  it('removes the landed models of the first airport on a switch and destroys one that lands late', async () => {
    const held = holdLoad('KOAK/hangar.glb')
    render({ icao: 'KOAK' })
    await flush()
    const [ramp] = added()
    expect(added().map((model) => model.url)).toEqual(['asset:mods/scenery/KOAK/ramp.glb'])

    render({ icao: 'KSFO' })
    await flush()
    expect(viewer.scene.primitives.remove.mock.calls.map(([model]) => model)).toContain(ramp)
    expect(ramp.destroy).toHaveBeenCalledTimes(1)

    held.land()
    await flush()
    expect(held.held.model?.destroy).toHaveBeenCalledTimes(1)
    expect(added().map((model) => model.url)).not.toContain('asset:mods/scenery/KOAK/hangar.glb')
  })

  it('requests nothing on a switch to an airport without scenery and destroys the old models', async () => {
    render({ icao: 'KLGB' })
    await flush()
    const models = added()
    loadSpy.mockClear()

    const getState = render({ icao: 'KHWD' })
    await flush()

    expect(loadSpy).not.toHaveBeenCalled()
    expect(viewer.scene.primitives.remove.mock.calls.map(([model]) => model)).toEqual(models)
    for (const model of models) expect(model.destroy).toHaveBeenCalledTimes(1)
    expect(getState().icao).toBeNull()
  })

  it('keeps no draw command of the old airport’s models in Cesium’s lists after the switch', async () => {
    render({ icao: 'KLGB' })
    await flush()
    const models = added()
    drawFrame(models)
    expect(listedOwners()).toEqual(models)

    render({ icao: 'KHWD' })
    await flush()
    drawFrame([])

    expect(listedOwners()).toEqual([])
  })

  it('requests nothing again on a registry change that leaves the scenery the same', async () => {
    render({ icao: 'KOAK' })
    await flush()
    const models = added()
    const calls = loadSpy.mock.calls.length
    expect(calls).toBe(2)

    announceRegistryChange()
    await flush()

    expect(loadSpy).toHaveBeenCalledTimes(calls)
    expect(viewer.scene.primitives.remove).not.toHaveBeenCalled()
    for (const model of models) expect(model.destroy).not.toHaveBeenCalled()
  })

  it('hides a part of a building once its model can draw, restyling for the part alone, until the airport changes', async () => {
    const isHidden = headHouseTile()
    const held = holdLoad('KJFK/headhouse.glb')
    render({ icao: 'KJFK' })
    await flush()
    expect(isHidden()).toBe(false)
    expect(tileset.makeStyleDirty).toHaveBeenCalledTimes(1)

    held.land()
    await flush()
    expect(isHidden()).toBe(true)
    expect(tileset.makeStyleDirty).toHaveBeenCalledTimes(2)

    announceRegistryChange()
    await flush()
    expect(tileset.makeStyleDirty).toHaveBeenCalledTimes(2)

    render({ icao: 'KHWD' })
    await flush()
    expect(isHidden()).toBe(false)
    expect(tileset.makeStyleDirty).toHaveBeenCalledTimes(3)
  })

  it('gives an inset the parts a model replaces, and no list to a model without any', () => {
    for (const scenery of [modService.getScenery('KJFK'), modService.getInsetScenery('KJFK')]) {
      expect(scenery?.models[0].replacesParts).toEqual([{ key: 'r9077350', ...HEAD_HOUSE }])
      expect(Object.keys(scenery?.models[1] ?? {})).not.toContain('replacesParts')
    }
  })
})
