import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Drives useSceneryModels without a DOM: react's hooks are replaced by a minimal renderer that keeps
 * refs and effect deps by call order, runs effects after each render and cleans them up when their
 * deps change.
 */
const hookState = vi.hoisted(() => {
  type Slot = { deps?: unknown[]; cleanup?: (() => void) | undefined; ref?: { current: unknown } }
  const slots: Slot[] = []
  const pending: Array<() => void> = []
  let index = 0
  const depsChanged = (a: unknown[] | undefined, b: unknown[] | undefined) =>
    !a || !b || a.length !== b.length || a.some((value, i) => !Object.is(value, b[i]))
  return {
    slots,
    pending,
    begin() {
      index = 0
    },
    next(): Slot {
      if (!slots[index]) slots[index] = {}
      return slots[index++]
    },
    depsChanged,
    unmount() {
      for (const slot of slots) {
        slot.cleanup?.()
        slot.cleanup = undefined
      }
    },
    reset() {
      slots.length = 0
      pending.length = 0
      index = 0
    },
  }
})

vi.mock('react', () => {
  const api = {
    useRef: <T>(initial: T) => {
      const slot = hookState.next()
      if (!slot.ref) slot.ref = { current: initial }
      return slot.ref
    },
    useEffect: (fn: () => (() => void) | undefined, deps?: unknown[]) => {
      const slot = hookState.next()
      if (!hookState.depsChanged(slot.deps, deps)) return
      slot.deps = deps
      hookState.pending.push(() => {
        slot.cleanup?.()
        slot.cleanup = fn() ?? undefined
      })
    },
    useCallback: <T>(fn: T) => fn,
  }
  return { ...api, default: api }
})

// Field elevation becomes ellipsoidal height by a fixed 30 m undulation.
const GEOID_UNDULATION = 30
vi.mock('@/services/GeoidService', () => ({
  geoidService: { mslToEllipsoidal: (_lat: number, _lon: number, msl: number) => msl + GEOID_UNDULATION },
}))
vi.mock('@/utils/tauriApi', () => ({
  convertToAssetUrlSync: (url: string) => `asset:${url}`,
  isTauri: () => false,
  joinPath: (a: string, b: string) => `${a}/${b}`,
  modApi: {},
}))
vi.mock('@/stores/globalSettingsStore', () => ({
  useGlobalSettingsStore: { getState: () => ({ disabledMods: [] }) },
}))
vi.mock('@/services/CustomVMRService', () => ({ customVMRService: {} }))

const cesiumFakes = vi.hoisted(() => ({ fromGltfAsync: vi.fn(), sampleTerrainMostDetailed: vi.fn() }))
vi.mock('cesium', async (importOriginal) => {
  const actual = await importOriginal<typeof import('cesium')>()
  return {
    ...actual,
    Model: { fromGltfAsync: cesiumFakes.fromGltfAsync },
    sampleTerrainMostDetailed: cesiumFakes.sampleTerrainMostDetailed,
  }
})

import { type UseSceneryModelsOptions, useSceneryModels } from '@/hooks/useSceneryModels'
import { CAB_DAY_BOUNCE, SCENERY_DAY_BOUNCE, SCENERY_NIGHT_REFLECTION, SCENERY_NIGHT_SKY_SIDE, SCENERY_SKY_GREY } from '@/constants'
import { modService } from '@/services/ModService'
import { positionedCabKey, useTowerPositioningStore } from '@/stores/towerPositioningStore'
import type { LoadedScenery, LoadedSceneryModel } from '@/types/mod'
import { createBuildingStyle } from '@/utils/buildingStyle'
import { CAB_SHADOW_DARKNESS_UNIFORM, CAB_SHADOW_MARKER } from '@/utils/cabShadow'
import { facadeNightAt } from '@/utils/facadeNight'
import { towerModelMatrix } from '@/utils/modelOrientation'
import { groundTint, type OutsideLight } from '@/utils/naturalLight'
import { LAMP_ON_UNIFORM, NIGHT_GLOW_UNIFORM } from '@/utils/sceneryLight'

interface LoadOptions {
  url: string
  modelMatrix: Cesium.Matrix4
  shadows: Cesium.ShadowMode
  customShader: Cesium.CustomShader
  gltfCallback?: (gltf: object) => void
}

const clear = (sunHeight: number | null): OutsideLight => ({ sunHeight, cloudCover: 0, nightFloor: 0.16 })

const TERRAIN = 5
const CAB_BOUNDS = new Cesium.BoundingSphere(new Cesium.Cartesian3(1000, 0, 0), 5)
const INSIDE = CAB_BOUNDS.center
const OUTSIDE = new Cesium.Cartesian3(1040, 0, 0)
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

/** Coefficient 0 of the sky a model gets by day from its own: greyed, with the ground's light added. */
function daySide(own: Cesium.Cartesian3, bounce = SCENERY_DAY_BOUNCE): Cesium.Cartesian3 {
  const grey = 0.2126 * own.x + 0.7152 * own.y + 0.0722 * own.z
  const side = (channel: number) => channel + (grey - channel) * SCENERY_SKY_GREY + bounce
  return new Cesium.Cartesian3(side(own.x), side(own.y), side(own.z))
}

/** The glass nodes the tower's glTF holds. */
let towerNodes: string[]

/** CesiumJS's own environment map manager, holding the harmonics the test gives it. */
function skyManager(own: Cesium.Cartesian3[] | undefined) {
  const manager = new Cesium.DynamicEnvironmentMapManager()
  Object.defineProperty(manager, 'sphericalHarmonicCoefficients', { value: own, writable: true })
  return manager as unknown as { sphericalHarmonicCoefficients: Cesium.Cartesian3[] | undefined }
}

function fakeModel(options: LoadOptions) {
  const held = options.url === 'asset:tower.glb' ? towerNodes : []
  const nodes: Record<string, { show: boolean } | undefined> = Object.fromEntries(held.map((name) => [name, { show: true }]))
  return {
    ...options,
    lightColor: undefined as Cesium.Cartesian3 | undefined,
    imageBasedLighting: {
      imageBasedLightingFactor: new Cesium.Cartesian2(1, 1),
      sphericalHarmonicCoefficients: undefined as Cesium.Cartesian3[] | undefined,
    },
    environmentMapManager: skyManager(daySky()),
    show: true,
    ready: false,
    nodes,
    /** Cesium throws when a node is asked for before the model is ready. */
    getNode(name: string) {
      if (!this.ready) throw new Error('The model is not loaded')
      return nodes[name]
    },
    /** Cesium throws when this is read before the model is ready. */
    get boundingSphere(): Cesium.BoundingSphere {
      if (!this.ready) throw new Error('The model is not loaded')
      return CAB_BOUNDS
    },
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
  model.ready = true
  model.readyEvent.raiseEvent(model)
}

function fakeViewer() {
  return {
    terrainProvider: {},
    isDestroyed: () => false,
    camera: { positionWC: OUTSIDE },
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
    },
  }
}

function fakeTileset() {
  return { makeStyleDirty: vi.fn(), isDestroyed: vi.fn(() => false) }
}

function sceneryModel(id: string, replacesKeys: string[]): LoadedSceneryModel {
  return {
    id,
    modId: '',
    key: id,
    isTower: false,
    isCab: false,
    modelUrl: `${id}.glb`,
    lat: 37.6,
    lon: -122.3,
    height: 2,
    rotation: 40,
    scale: 1.5,
    replacesKeys,
  }
}

function sceneryAt(icao: string, models: LoadedSceneryModel[], removesKeys: string[] = []): LoadedScenery {
  const modId = `mods/scenery/${icao.toLowerCase()}`
  return {
    icao,
    modId,
    official: false,
    models: models.map((model) => ({ ...model, modId, key: `${modId}/${model.id}` })),
    cameraPosition: null,
    groundPlace: null,
    removesKeys,
  }
}

const KSFO = sceneryAt('KSFO', [sceneryModel('tower', ['w1']), sceneryModel('terminal', ['w2', 'r3'])], ['w90'])
const KOAK = sceneryAt('KOAK', [sceneryModel('hangar', ['w7'])])

let viewer: ReturnType<typeof fakeViewer>
let tileset: ReturnType<typeof fakeTileset>
let options: UseSceneryModelsOptions

function render(changes: Partial<UseSceneryModelsOptions> = {}) {
  options = { ...options, ...changes }
  hookState.begin()
  const getState = useSceneryModels(viewer as unknown as Cesium.Viewer, options)
  const effects = hookState.pending.splice(0)
  for (const run of effects) run()
  return getState
}

async function flush() {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

/** The models added to the scene so far, in order. */
function added(): FakeModel[] {
  return viewer.scene.primitives.add.mock.calls.map(([model]) => model as FakeModel)
}

/** The scenery's models in the scene, in the package's order, whatever order they landed in. */
function landed({ models }: LoadedScenery): FakeModel[] {
  return models.map(({ modelUrl }) => {
    const model = added().find(({ url }) => url === `asset:${modelUrl}`)
    if (!model) throw new Error(`${modelUrl} is not in the scene`)
    return model
  })
}

/** Makes the load of one model wait; every other model loads at once. */
function holdLoad(id: string) {
  let land!: () => void
  let fail!: (error: Error) => void
  const held: { model: FakeModel | null } = { model: null }
  loadSpy.mockImplementation((load: LoadOptions) => {
    const model = fakeModel(load)
    if (load.url !== `asset:${id}.glb`) return Promise.resolve(model)
    held.model = model
    return new Promise((resolve, reject) => {
      land = () => resolve(model)
      fail = reject
    })
  })
  return { held, land: () => land(), fail: (error: Error) => fail(error) }
}

/** Makes one model load while its environment map still holds CesiumJS's default harmonics. */
function loadOnDefaultHarmonics(id: string) {
  loadSpy.mockImplementation(async (load: LoadOptions) => {
    const model = fakeModel(load)
    if (load.url !== `asset:${id}.glb`) return model
    model.environmentMapManager.sphericalHarmonicCoefficients =
      Cesium.DynamicEnvironmentMapManager.DEFAULT_SPHERICAL_HARMONIC_COEFFICIENTS.slice()
    return model
  })
}

/** The errors the Mods and Scenery screen lists for a scenery mod. */
function errorsOf(scenery: LoadedScenery): string[] {
  return modService
    .getModLoadingResult()
    .errors.filter(({ path }) => path === scenery.modId)
    .map(({ error }) => error)
}

beforeEach(() => {
  hookState.reset()
  readyAtOnce = true
  towerNodes = []
  viewer = fakeViewer()
  tileset = fakeTileset()
  options = {
    scenery: KSFO,
    buildings: 'all',
    fieldElevationFt: 13,
    buildingsTileset: tileset as unknown as Cesium.Cesium3DTileset,
    light: clear(30),
    castShadows: true,
    cabShadowDarkness: 0.5,
    cabFromOutside: false,
    positionedCab: null,
  }
  loadSpy.mockReset().mockImplementation(async (load: LoadOptions) => fakeModel(load))
  cesiumFakes.sampleTerrainMostDetailed.mockReset().mockResolvedValue([{ height: TERRAIN }])
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  hookState.unmount()
  vi.restoreAllMocks()
})

describe('useSceneryModels', () => {
  it('draws each model once, on the ground, with its own matrix', async () => {
    const getState = render()
    await flush()
    render()
    await flush()
    expect(loadSpy.mock.calls.map(([load]) => load.url)).toEqual(['asset:tower.glb', 'asset:terminal.glb'])
    expect(added()).toHaveLength(2)
    const expected = towerModelMatrix(-122.3, 37.6, TERRAIN + 2, 40, 1.5)
    for (const model of added()) expect(Cesium.Matrix4.equals(model.modelMatrix, expected)).toBe(true)
    expect(getState()).toEqual({
      icao: 'KSFO',
      models: ['tower', 'terminal'].map((id) => ({
        id,
        loaded: true,
        failed: false,
        shown: true,
        modelMatrix: Cesium.Matrix4.toArray(expected),
      })),
      hiddenKeys: ['r3', 'w1', 'w2', 'w90'],
      nightGlow: 0,
    })
  })

  it('hides removed buildings at once and replaced ones only when their model has loaded', async () => {
    const load = holdLoad('terminal')
    const getState = render()
    expect(getState().hiddenKeys).toEqual(['w90'])
    await flush()
    expect(getState().hiddenKeys).toEqual(['w1', 'w90'])
    const feature = (id: number) => {
      const tags: Record<string, unknown> = { elementType: 'way', elementId: id }
      return { getProperty: (name: string) => tags[name] } as unknown as Cesium.Cesium3DTileFeature
    }
    const { show } = createBuildingStyle()
    expect([1, 2].map((id) => show.evaluate(feature(id)))).toEqual([false, true])

    load.land()
    await flush()
    expect(getState().hiddenKeys).toEqual(['r3', 'w1', 'w2', 'w90'])
    expect([1, 2].map((id) => show.evaluate(feature(id)))).toEqual([false, false])
  })

  it('destroys a model that lands after the airport changed, and never hides its buildings', async () => {
    const load = holdLoad('terminal')
    const getState = render()
    await flush()
    const [towerModel] = added()
    render({ scenery: KOAK })
    await flush()
    load.land()
    await flush()
    expect(load.held.model?.destroy).toHaveBeenCalledTimes(1)
    expect(added().map((model) => model.url)).toEqual(['asset:tower.glb', 'asset:hangar.glb'])
    expect(towerModel.destroy).toHaveBeenCalledTimes(1)
    expect(getState().icao).toBe('KOAK')
    expect(getState().hiddenKeys).toEqual(['w7'])
  })

  it('leaves the buildings of a failed model and lists the error once over two selections', async () => {
    loadSpy.mockImplementation(async (load: LoadOptions) => {
      if (load.url === 'asset:terminal.glb') throw new Error('bad glTF')
      return fakeModel(load)
    })
    const getState = render()
    await flush()
    expect(getState().hiddenKeys).toEqual(['w1', 'w90'])
    expect(getState().models[1]).toEqual({ id: 'terminal', loaded: false, failed: true, shown: false, modelMatrix: null })

    render({ scenery: KOAK })
    await flush()
    render({ scenery: KSFO })
    await flush()
    expect(console.error).toHaveBeenCalledTimes(2)
    expect(console.error).toHaveBeenCalledWith(expect.stringMatching(/terminal.*KSFO/), expect.any(Error))
    const errors = modService.getModLoadingResult().errors.filter((error) => error.path === KSFO.modId)
    expect(errors).toEqual([
      {
        path: KSFO.modId,
        error: 'Model "terminal" failed to load: bad glTF',
        fix: 'Check the model file of "terminal": it may be missing or damaged.',
        guideUrl: null,
        type: 'scenery',
      },
    ])
  })

  it('lists a failing cab under the package it came from', async () => {
    loadSpy.mockImplementation(async (load: LoadOptions) => {
      if (load.url !== 'asset:room.glb') return fakeModel(load)
      load.gltfCallback?.({ materials: [] })
      throw new Error('bad glTF')
    })
    const combined = sceneryAt('KCAB', [sceneryModel('tower', ['w1'])])
    const modId = 'mods/cabs/kcab'
    const flashingLight = { material: 'lamp', flashesPerMinute: 30 }
    const cab = { ...sceneryModel('room', []), modId, key: `${modId}/room`, isCab: true, flashingLight }
    render({ scenery: { ...combined, models: [...combined.models, cab] } })
    await flush()

    const errors = modService.getModLoadingResult().errors.filter(({ error }) => error.startsWith('Model "room"'))
    expect(errors.map(({ path, error }) => [path, error])).toEqual([
      [modId, 'Model "room": no glowing material is named "lamp", so nothing flashes'],
      [modId, 'Model "room" failed to load: bad glTF'],
    ])
  })

  it('a load failing after removal lists no error', async () => {
    const load = holdLoad('tower')
    const removed = sceneryAt('KRMV', [sceneryModel('tower', ['w1'])])
    const getState = render({ scenery: removed })
    await flush()
    render({ scenery: null })
    load.fail(new Error('file gone'))
    await flush()
    expect(errorsOf(removed)).toEqual([])
    expect(getState().hiddenKeys).toEqual([])
  })

  it('a load failing after an update lists no error, whether the file or its lamp is what fails', async () => {
    const load = holdLoad('tower')
    const flashingLight = { material: 'obstruction_light', flashesPerMinute: 30 }
    const old = sceneryAt('KUPD', [{ ...sceneryModel('tower', ['w1']), flashingLight }])
    render({ scenery: old })
    await flush()
    render({ scenery: sceneryAt('KUPD', [sceneryModel('terminal', ['w2'])]) })
    await flush()
    load.held.model?.gltfCallback?.({ materials: [{ name: 'glass', emissiveFactor: [1, 1, 1] }] })
    load.fail(new Error('file gone'))
    await flush()
    expect(errorsOf(old)).toEqual([])
  })

  it('keeps a failure that arrives after the airport changed out of the new scenery', async () => {
    const load = holdLoad('terminal')
    const getState = render()
    await flush()
    render({ scenery: KOAK })
    await flush()
    load.fail(new Error('late'))
    await flush()
    expect(console.error).toHaveBeenCalledTimes(1)
    expect(getState().hiddenKeys).toEqual(['w7'])
  })

  it('hides a replaced building only once its landed model can draw, but lights the model at landing', async () => {
    readyAtOnce = false
    const getState = render({ light: clear(-30) })
    await flush()
    const [model] = added()
    expect(model.lightColor?.x).toBe(0)
    expect(getState().hiddenKeys).toEqual(['w90'])
    expect(getState().models[0]).toEqual({ id: 'tower', loaded: false, failed: false, shown: true, modelMatrix: null })
    render({ light: clear(30) })
    expect(model.lightColor?.x).toBe(2)

    becomeReady(model)
    expect(getState().hiddenKeys).toEqual(['w1', 'w90'])
    expect(getState().models[0]).toMatchObject({ id: 'tower', loaded: true, failed: false })
  })

  it('leaves the building of a landed model that fails before it can draw, and lists the error once', async () => {
    readyAtOnce = false
    const scenery = sceneryAt('KBUF', [sceneryModel('tower', ['w1'])])
    const getState = render({ scenery })
    await flush()
    const [model] = added()
    model.errorEvent.raiseEvent(new Error('bad buffer'))
    model.errorEvent.raiseEvent(new Error('bad buffer'))
    expect(getState().hiddenKeys).toEqual([])
    expect(getState().models).toEqual([{ id: 'tower', loaded: false, failed: true, shown: true, modelMatrix: null }])
    expect(console.error).toHaveBeenCalledWith(expect.stringMatching(/tower.*KBUF/), expect.any(Error))
    expect(errorsOf(scenery)).toEqual(['Model "tower" failed to load: bad buffer'])
  })

  it.each([
    ['before', 'KTXA'],
    ['after', 'KTXB'],
  ])('draws a model whose texture fails %s it is ready, and lists the error once', async (order, icao) => {
    readyAtOnce = false
    const scenery = sceneryAt(icao, [sceneryModel('tower', ['w1'])])
    const getState = render({ scenery })
    await flush()
    const [model] = added()
    if (order === 'after') becomeReady(model)
    model.errorEvent.raiseEvent(new Error('bad texture'))
    if (order === 'before') becomeReady(model)
    expect(getState().hiddenKeys).toEqual(['w1'])
    expect(getState().models[0]).toMatchObject({ loaded: true, failed: false })
    expect(errorsOf(scenery)).toEqual(['Model "tower" failed to load: bad texture'])
  })

  it('ignores a landed model that becomes ready or fails after the airport changed', async () => {
    readyAtOnce = false
    const scenery = sceneryAt('KOLD', [sceneryModel('tower', ['w1'])])
    const getState = render({ scenery })
    await flush()
    const [model] = added()
    render({ scenery: KOAK })
    await flush()
    becomeReady(model)
    model.errorEvent.raiseEvent(new Error('late'))
    expect(getState().hiddenKeys).toEqual([])
    expect(getState().models).toEqual([{ id: 'hangar', loaded: false, failed: false, shown: true, modelMatrix: null }])
    expect(errorsOf(scenery)).toEqual([])
  })

  it('stops listening to its models when they are removed', async () => {
    render()
    await flush()
    const listeners = () => added().flatMap((model) => [model.readyEvent, model.errorEvent]).map((e) => e.numberOfListeners)
    expect(listeners()).toEqual([1, 1, 1, 1])
    render({ buildings: 'off' })
    expect(listeners()).toEqual([0, 0, 0, 0])
  })

  it('removes the models and brings the buildings back when 3D buildings are turned off', async () => {
    const getState = render()
    await flush()
    const models = added()
    tileset.makeStyleDirty.mockClear()
    render({ buildings: 'off' })
    expect(viewer.scene.primitives.remove.mock.calls.map(([model]) => model)).toEqual(models)
    for (const model of models) expect(model.destroy).toHaveBeenCalledTimes(1)
    expect(getState()).toEqual({ icao: null, models: [], hiddenKeys: [], nightGlow: 0 })
    expect(tileset.makeStyleDirty).toHaveBeenCalledTimes(1)
  })

  it('follows the sun with the glow and the light, without a reload', async () => {
    const getState = render()
    await flush()
    const [model, other] = added()
    expect(model.customShader).toBe(other.customShader)
    const glow = () => model.customShader.uniforms[NIGHT_GLOW_UNIFORM].value
    expect(glow()).toBe(0)
    expect(model.lightColor?.x).toBe(2)

    render({ light: clear(-2) })
    expect(glow()).toBe(facadeNightAt(-2))
    render({ light: clear(-30) })
    expect(glow()).toBe(1)
    expect(getState().nightGlow).toBe(1)
    const ambient = 0.562515
    for (const lit of [model, other]) {
      expect(lit.lightColor?.x).toBe(0)
      expect(lit.imageBasedLighting.imageBasedLightingFactor.x).toBeCloseTo(ambient, 5)
      expect(lit.imageBasedLighting.imageBasedLightingFactor.y).toBeCloseTo(ambient * SCENERY_NIGHT_REFLECTION, 5)
    }
    render({ light: clear(null) })
    expect(glow()).toBe(0)
    expect(loadSpy).toHaveBeenCalledTimes(2)
  })

  it('gives a model the light and shadows that hold when it lands', async () => {
    const load = holdLoad('terminal')
    render()
    await flush()
    render({ light: clear(-30), castShadows: false })
    load.land()
    await flush()
    expect(load.held.model?.lightColor?.x).toBe(0)
    expect(load.held.model?.shadows).toBe(Cesium.ShadowMode.DISABLED)
  })

  it('follows the shadow setting without a reload', async () => {
    render()
    await flush()
    const shadows = () => added().map((model) => model.shadows)
    expect(shadows()).toEqual([Cesium.ShadowMode.CAST_ONLY, Cesium.ShadowMode.CAST_ONLY])
    render({ castShadows: false })
    expect(shadows()).toEqual([Cesium.ShadowMode.DISABLED, Cesium.ShadowMode.DISABLED])
    render({ castShadows: true })
    expect(shadows()).toEqual([Cesium.ShadowMode.CAST_ONLY, Cesium.ShadowMode.CAST_ONLY])
    expect(loadSpy).toHaveBeenCalledTimes(2)
  })

  it('restyles the buildings only when what is hidden changed', async () => {
    const scenery = sceneryAt('KLAX', [sceneryModel('a', ['w5']), sceneryModel('b', ['w5'])])
    render({ scenery })
    expect(tileset.makeStyleDirty).not.toHaveBeenCalled()
    await flush()
    expect(added()).toHaveLength(2)
    expect(tileset.makeStyleDirty).toHaveBeenCalledTimes(1)
    render({ light: clear(-30), castShadows: false })
    expect(tileset.makeStyleDirty).toHaveBeenCalledTimes(1)
  })

  it('asks for a frame when its models can draw and when they are removed, with no building to hide', async () => {
    readyAtOnce = false
    const { requestRender } = viewer.scene
    render({ scenery: sceneryAt('KNEW', [sceneryModel('tower', [])]) })
    await flush()
    requestRender.mockClear()
    becomeReady(added()[0])
    expect(requestRender).toHaveBeenCalledTimes(1)
    // Removal asks twice: once by the hook, and once by the removed model so that a frame drops its draw commands.
    render({ buildings: 'off' })
    expect(requestRender).toHaveBeenCalledTimes(3)
  })

  it.each([
    ['light', { light: clear(-30) }],
    ['shadow', { castShadows: false }],
  ])('asks for a frame when the %s on its models changes', async (_, change) => {
    const { requestRender } = viewer.scene
    render()
    await flush()
    requestRender.mockClear()
    render(change)
    expect(requestRender).toHaveBeenCalled()
  })

  it('asks for a frame when it hides buildings without drawing a model', () => {
    render({ scenery: sceneryAt('KGAP', [], ['w90']) })
    expect(tileset.makeStyleDirty).toHaveBeenCalledTimes(1)
    expect(viewer.scene.requestRender).toHaveBeenCalledTimes(1)
  })

  it('asks a destroyed viewer for nothing', async () => {
    render()
    await flush()
    viewer.scene.requestRender.mockClear()
    viewer.isDestroyed = () => true
    render({ light: clear(-30), castShadows: false, buildings: 'off' })
    expect(tileset.makeStyleDirty).toHaveBeenCalled()
    expect(viewer.scene.requestRender).not.toHaveBeenCalled()
  })

  it('never restyles a missing or destroyed tileset', async () => {
    const getState = render({ buildingsTileset: null })
    await flush()
    expect(getState().hiddenKeys).toContain('w1')
    tileset.isDestroyed.mockReturnValue(true)
    render({ buildingsTileset: tileset as unknown as Cesium.Cesium3DTileset })
    render({ scenery: null })
    expect(getState().hiddenKeys).toEqual([])
    expect(tileset.makeStyleDirty).not.toHaveBeenCalled()
  })

  it('turns the lamps on and off with the clock at night', async () => {
    const flashingLight = { material: 'obstruction_light', flashesPerMinute: 30 }
    const scenery = sceneryAt('KFLS', [{ ...sceneryModel('tower', ['w1']), flashingLight }])
    const now = vi.spyOn(Date, 'now').mockReturnValue(0)
    render({ scenery, light: clear(-30) })
    await flush()
    const [model] = added()
    const missing = { materials: [{ name: 'glass', emissiveFactor: [1, 1, 1] }] }
    model.gltfCallback?.(missing)
    expect(errorsOf(scenery)).toEqual([
      'Model "tower": no glowing material is named "obstruction_light", so nothing flashes',
    ])
    const marked = { materials: [{ name: 'obstruction_light', emissiveFactor: [1, 0.05, 0.02] }] }
    model.gltfCallback?.(marked)
    expect(marked.materials[0].emissiveFactor).toEqual([-1, -0.05, -0.02])

    const lamp = () => model.customShader.uniforms[LAMP_ON_UNIFORM].value
    const { requestRender, postUpdate } = viewer.scene
    requestRender.mockClear()
    expect(lamp()).toBe(1)
    postUpdate.raiseEvent()
    expect(requestRender).not.toHaveBeenCalled()
    now.mockReturnValue(1000)
    postUpdate.raiseEvent()
    expect(lamp()).toBe(0)
    expect(requestRender).toHaveBeenCalledTimes(1)
    now.mockReturnValue(1500)
    postUpdate.raiseEvent()
    expect(requestRender).toHaveBeenCalledTimes(1)
    now.mockReturnValue(2000)
    postUpdate.raiseEvent()
    expect(lamp()).toBe(1)
    expect(requestRender).toHaveBeenCalledTimes(2)
  })

  it('listens for no frame without a flashing light', async () => {
    render({ light: clear(-30) })
    await flush()
    expect(added()).toHaveLength(2)
    expect(viewer.scene.postUpdate.numberOfListeners).toBe(0)
  })

  it('stops listening when the scenery goes', async () => {
    const flashingLight = { material: 'obstruction_light', flashesPerMinute: 30 }
    const scenery = sceneryAt('KLSX', [{ ...sceneryModel('tower', ['w1']), flashingLight }])
    render({ scenery, light: clear(-30) })
    await flush()
    expect(viewer.scene.postUpdate.numberOfListeners).toBe(1)
    render({ buildings: 'off' })
    expect(viewer.scene.postUpdate.numberOfListeners).toBe(0)
    render({ buildings: 'all' })
    await flush()
    expect(viewer.scene.postUpdate.numberOfListeners).toBe(1)
    render({ scenery: null })
    expect(viewer.scene.postUpdate.numberOfListeners).toBe(0)
  })

  it('destroys the shared shader after the models on unmount', async () => {
    const getState = render()
    await flush()
    const models = added()
    const shader = models[0].customShader
    const destroyShader = vi.spyOn(shader, 'destroy')
    hookState.unmount()
    expect(destroyShader).toHaveBeenCalledTimes(1)
    for (const model of models) {
      expect(model.destroy.mock.invocationCallOrder[0]).toBeLessThan(destroyShader.mock.invocationCallOrder[0])
    }
    expect(getState().hiddenKeys).toEqual([])
  })

  it('reapplies the light for the current sun once a new model’s own harmonics arrive', async () => {
    const sun = 2.5
    const glow = facadeNightAt(sun)
    expect(glow).toBeGreaterThan(0)
    expect(glow).toBeLessThan(1)
    loadOnDefaultHarmonics('tower')
    render({ scenery: sceneryAt('KFIX', [sceneryModel('tower', ['w1'])]), light: clear(sun) })
    await flush()
    const [model] = added()
    expect(model.imageBasedLighting.sphericalHarmonicCoefficients?.[0].x).toBeCloseTo(SCENERY_NIGHT_SKY_SIDE * groundTint(sun)[0], 9)
    expect(viewer.scene.postRender.numberOfListeners).toBe(1)

    model.environmentMapManager.sphericalHarmonicCoefficients = daySky()
    viewer.scene.postRender.raiseEvent()

    const day = daySide(daySky()[0])
    const first = model.imageBasedLighting.sphericalHarmonicCoefficients?.[0]
    expect(first?.x).toBeCloseTo(day.x + (SCENERY_NIGHT_SKY_SIDE * groundTint(sun)[0] - day.x) * glow, 9)
    expect(first?.y).toBeCloseTo(day.y + (SCENERY_NIGHT_SKY_SIDE * groundTint(sun)[1] - day.y) * glow, 9)
    expect(first?.z).toBeCloseTo(day.z + (SCENERY_NIGHT_SKY_SIDE * groundTint(sun)[2] - day.z) * glow, 9)
    expect(Math.abs((first?.x ?? 0) - SCENERY_NIGHT_SKY_SIDE)).toBeGreaterThan(0.01)
    expect(viewer.scene.postRender.numberOfListeners).toBe(1)
  })

  it('applies the light for the sun that holds when a pending model’s harmonics arrive', async () => {
    loadOnDefaultHarmonics('tower')
    render({ scenery: sceneryAt('KFIV', [sceneryModel('tower', ['w1'])]), light: clear(2.5) })
    await flush()
    const [model] = added()
    expect(viewer.scene.postRender.numberOfListeners).toBe(1)
    render({ light: clear(1) })
    expect(viewer.scene.postRender.numberOfListeners).toBe(1)
    model.environmentMapManager.sphericalHarmonicCoefficients = daySky()
    viewer.scene.postRender.raiseEvent()
    const day = daySide(daySky()[0])
    const glow = facadeNightAt(1)
    const first = model.imageBasedLighting.sphericalHarmonicCoefficients?.[0]
    expect(first?.x).toBeCloseTo(day.x + (SCENERY_NIGHT_SKY_SIDE * groundTint(1)[0] - day.x) * glow, 9)
    expect(viewer.scene.postRender.numberOfListeners).toBe(1)
  })

  it('lights a new model by day once its own harmonics arrive', async () => {
    loadOnDefaultHarmonics('tower')
    render({ scenery: sceneryAt('KFIU', [sceneryModel('tower', ['w1'])]), light: clear(30) })
    await flush()
    const [model] = added()
    expect(model.imageBasedLighting.sphericalHarmonicCoefficients).toEqual(
      Cesium.DynamicEnvironmentMapManager.DEFAULT_SPHERICAL_HARMONIC_COEFFICIENTS,
    )
    expect(viewer.scene.postRender.numberOfListeners).toBe(1)
    model.environmentMapManager.sphericalHarmonicCoefficients = daySky()
    viewer.scene.postRender.raiseEvent()
    const day = daySide(daySky()[0])
    const first = model.imageBasedLighting.sphericalHarmonicCoefficients?.[0]
    expect(first?.x).toBeCloseTo(day.x, 9)
    expect(first?.y).toBeCloseTo(day.y, 9)
    expect(first?.z).toBeCloseTo(day.z, 9)
    expect(viewer.scene.postRender.numberOfListeners).toBe(1)
  })

  it('follows every new environment map while the sun stands still', async () => {
    loadOnDefaultHarmonics('tower')
    render({ scenery: sceneryAt('KFSW', [sceneryModel('tower', ['w1'])]), light: clear(30) })
    await flush()
    const [model] = added()
    const { requestRender } = viewer.scene
    const coefficient0 = () => model.imageBasedLighting.sphericalHarmonicCoefficients?.[0]
    expect(viewer.scene.postRender.numberOfListeners).toBe(1)

    model.environmentMapManager.sphericalHarmonicCoefficients = daySky()
    viewer.scene.postRender.raiseEvent()
    const first = daySide(daySky()[0])
    expect(coefficient0()?.x).toBeCloseTo(first.x, 9)
    expect(coefficient0()?.y).toBeCloseTo(first.y, 9)
    expect(coefficient0()?.z).toBeCloseTo(first.z, 9)
    expect(viewer.scene.postRender.numberOfListeners).toBe(1)

    const rebuilt = daySky().map((c) => new Cesium.Cartesian3(c.x * 1.5, c.y * 1.5, c.z * 1.5))
    const sky = model.environmentMapManager.sphericalHarmonicCoefficients
    for (let i = 0; i < rebuilt.length; i++) sky[i] = rebuilt[i]
    viewer.scene.postRender.raiseEvent()
    const second = daySide(rebuilt[0])
    expect(coefficient0()?.x).toBeCloseTo(second.x, 9)
    expect(coefficient0()?.y).toBeCloseTo(second.y, 9)
    expect(coefficient0()?.z).toBeCloseTo(second.z, 9)
    expect(viewer.scene.postRender.numberOfListeners).toBe(1)

    requestRender.mockClear()
    viewer.scene.postRender.raiseEvent()
    expect(requestRender).not.toHaveBeenCalled()
    expect(viewer.scene.postRender.numberOfListeners).toBe(1)
  })

  it('follows every new environment map at night while the sun stands still', async () => {
    const sun = 2.5
    const glow = facadeNightAt(sun)
    loadOnDefaultHarmonics('tower')
    render({ scenery: sceneryAt('KFSN', [sceneryModel('tower', ['w1'])]), light: clear(sun) })
    await flush()
    const [model] = added()
    model.environmentMapManager.sphericalHarmonicCoefficients = daySky()
    viewer.scene.postRender.raiseEvent()

    const rebuilt = daySky().map((c) => new Cesium.Cartesian3(c.x * 1.5, c.y * 1.5, c.z * 1.5))
    const sky = model.environmentMapManager.sphericalHarmonicCoefficients
    for (let i = 0; i < rebuilt.length; i++) sky[i] = rebuilt[i]
    viewer.scene.postRender.raiseEvent()

    const day = daySide(rebuilt[0])
    const first = model.imageBasedLighting.sphericalHarmonicCoefficients?.[0]
    expect(first?.x).toBeCloseTo(day.x + (SCENERY_NIGHT_SKY_SIDE * groundTint(sun)[0] - day.x) * glow, 9)
    expect(first?.y).toBeCloseTo(day.y + (SCENERY_NIGHT_SKY_SIDE * groundTint(sun)[1] - day.y) * glow, 9)
    expect(first?.z).toBeCloseTo(day.z + (SCENERY_NIGHT_SKY_SIDE * groundTint(sun)[2] - day.z) * glow, 9)
    expect(viewer.scene.postRender.numberOfListeners).toBe(1)
  })

  it('stops watching a new model’s harmonics when it is removed, the airport changes or the hook unmounts', async () => {
    loadOnDefaultHarmonics('tower')
    const base = sceneryAt('KFIW', [sceneryModel('tower', ['w1'])])
    render({ scenery: base, light: clear(2.5) })
    await flush()
    expect(viewer.scene.postRender.numberOfListeners).toBe(1)
    // A removed model listens until the next frame, so each removal is followed by one.
    const drawFrame = () => viewer.scene.postRender.raiseEvent(viewer.scene, new Cesium.JulianDate())
    render({ buildings: 'off' })
    drawFrame()
    expect(viewer.scene.postRender.numberOfListeners).toBe(0)
    render({ buildings: 'all' })
    await flush()
    expect(viewer.scene.postRender.numberOfListeners).toBe(1)
    render({ scenery: KOAK })
    await flush()
    drawFrame()
    expect(viewer.scene.postRender.numberOfListeners).toBe(1)
    render({ scenery: base })
    await flush()
    drawFrame()
    expect(viewer.scene.postRender.numberOfListeners).toBe(1)
    hookState.unmount()
    drawFrame()
    expect(viewer.scene.postRender.numberOfListeners).toBe(0)
  })

  const cabModel = { ...sceneryModel('cab', ['w3']), isCab: true }
  const WITH_CAB = sceneryAt('KCAB', [sceneryModel('tower', ['w1']), sceneryModel('terminal', ['w2']), cabModel])

  /** Draws one frame with the camera at a place. */
  function frameFrom(position: Cesium.Cartesian3) {
    viewer.camera.positionWC = position
    viewer.scene.preRender.raiseEvent()
  }

  it('shows a landed cab only in the frames with the camera inside it', async () => {
    render({ scenery: WITH_CAB })
    await flush()
    const cab = landed(WITH_CAB)[2]
    expect(cab.show).toBe(false)
    frameFrom(OUTSIDE)
    expect(cab.show).toBe(false)
    frameFrom(INSIDE)
    expect(cab.show).toBe(true)
    frameFrom(OUTSIDE)
    expect(cab.show).toBe(false)
  })

  it('shows the cab in the very frame an earlier listener moves the camera into it', async () => {
    viewer.scene.preRender.addEventListener(() => {
      viewer.camera.positionWC = INSIDE
    })
    render({ scenery: WITH_CAB })
    await flush()
    const cab = landed(WITH_CAB)[2]
    expect(cab.show).toBe(false)
    viewer.scene.preRender.raiseEvent()
    expect(cab.show).toBe(true)
  })

  it('never asks a cab that is not ready for its bounds', async () => {
    readyAtOnce = false
    render({ scenery: WITH_CAB })
    await flush()
    const cab = landed(WITH_CAB)[2]
    expect(() => frameFrom(INSIDE)).not.toThrow()
    expect(cab.show).toBe(false)
    becomeReady(cab)
    frameFrom(INSIDE)
    expect(cab.show).toBe(true)
  })

  it('never hides the other models, and watches no frame without a cab', async () => {
    render({ scenery: WITH_CAB })
    await flush()
    frameFrom(OUTSIDE)
    expect(landed(WITH_CAB).map((model) => model.show)).toEqual([true, true, false])
    render({ scenery: KSFO })
    await flush()
    expect(viewer.scene.preRender.numberOfListeners).toBe(0)
  })

  it('stops watching the camera when the scenery changes, 3D buildings go off or it unmounts', async () => {
    const listeners = () => viewer.scene.preRender.numberOfListeners
    render({ scenery: WITH_CAB })
    await flush()
    expect(listeners()).toBe(1)
    render({ scenery: KOAK })
    expect(listeners()).toBe(0)
    render({ scenery: WITH_CAB })
    render({ buildings: 'off' })
    expect(listeners()).toBe(0)
    render({ buildings: 'all' })
    expect(listeners()).toBe(1)
    hookState.unmount()
    expect(listeners()).toBe(0)
  })

  it('keeps the buildings a hidden cab replaces hidden', async () => {
    const getState = render({ scenery: WITH_CAB })
    await flush()
    frameFrom(OUTSIDE)
    expect(landed(WITH_CAB)[2].show).toBe(false)
    expect(getState().hiddenKeys).toContain('w3')
  })

  it('draws the cab with the glTF’s own emissive, unless it has a flashing light', async () => {
    render({ scenery: WITH_CAB })
    await flush()
    const [tower, , cab] = landed(WITH_CAB)
    expect(cab.customShader.fragmentShaderText).toContain(CAB_SHADOW_MARKER)
    expect(cab.customShader.fragmentShaderText).not.toContain('emissive')
    expect(tower.customShader.uniforms[NIGHT_GLOW_UNIFORM]).toBeDefined()
    const flashingLight = { material: 'obstruction_light', flashesPerMinute: 30 }
    render({ scenery: sceneryAt('KCFL', [{ ...cabModel, flashingLight }]) })
    await flush()
    const flashing = added()[3].customShader
    expect(flashing.uniforms[LAMP_ON_UNIFORM]).toBeDefined()
    expect(flashing.fragmentShaderText).toContain(CAB_SHADOW_MARKER)
  })

  it('lets a cab outside the camera receive shadows and cast none with the shadow setting off', async () => {
    render({ scenery: WITH_CAB, castShadows: false })
    await flush()
    const shadows = () => landed(WITH_CAB).map((model) => model.shadows)
    const { ENABLED, DISABLED, CAST_ONLY, RECEIVE_ONLY } = Cesium.ShadowMode
    const loadedCab = loadSpy.mock.calls.map(([load]) => load).find(({ url }) => url === 'asset:cab.glb')
    expect(loadedCab?.shadows).toBe(RECEIVE_ONLY)
    expect(shadows()).toEqual([DISABLED, DISABLED, RECEIVE_ONLY])
    render({ castShadows: true })
    expect(shadows()).toEqual([CAST_ONLY, CAST_ONLY, ENABLED])
    render({ castShadows: false })
    expect(shadows()).toEqual([DISABLED, DISABLED, RECEIVE_ONLY])
  })

  it('casts from the cab only while the camera is inside it, unless all shadows are on', async () => {
    render({ scenery: WITH_CAB, castShadows: false, cabFromOutside: true })
    await flush()
    const cab = landed(WITH_CAB)[2]
    const { ENABLED, RECEIVE_ONLY } = Cesium.ShadowMode
    frameFrom(INSIDE)
    expect(cab.shadows).toBe(ENABLED)
    frameFrom(OUTSIDE)
    expect(cab.shadows).toBe(RECEIVE_ONLY)
    render({ castShadows: true })
    frameFrom(OUTSIDE)
    expect(cab.shadows).toBe(ENABLED)
  })

  it('keeps the cab casting when the shadow setting changes with the camera inside it', async () => {
    render({ scenery: WITH_CAB, castShadows: true })
    await flush()
    const cab = landed(WITH_CAB)[2]
    frameFrom(INSIDE)
    render({ castShadows: false })
    expect(cab.shadows).toBe(Cesium.ShadowMode.ENABLED)
  })

  it('writes the cab’s shadow mode only in the frames that change it', async () => {
    render({ scenery: WITH_CAB, castShadows: false })
    await flush()
    const cab = landed(WITH_CAB)[2]
    const written: Cesium.ShadowMode[] = []
    let held = cab.shadows
    Object.defineProperty(cab, 'shadows', {
      get: () => held,
      set: (mode: Cesium.ShadowMode) => {
        held = mode
        written.push(mode)
      },
    })
    for (const place of [OUTSIDE, INSIDE, INSIDE, OUTSIDE, OUTSIDE]) frameFrom(place)
    expect(written).toEqual([Cesium.ShadowMode.ENABLED, Cesium.ShadowMode.RECEIVE_ONLY])
  })

  /** CesiumJS's own shadow receive shader for a model drawn with this custom shader, from its real lighting stage. */
  function receiveShader(model: FakeModel): string {
    const engine = Cesium as unknown as {
      ShaderSource: new (options: { sources: string[] }) => { sources: string[] }
      ShadowMapShader: { createShadowReceiveFragmentShader: (...args: unknown[]) => { sources: string[] } }
      _shadersLightingStageFS: string
    }
    const custom = model.customShader
    const uniforms = Object.keys(custom.uniforms).map((name) => `uniform float ${name};`)
    const main = 'in vec3 v_normalEC;\nin vec3 v_positionEC;\nvoid main() { out_FragColor = vec4(1.0); }'
    const parts = [...uniforms, custom.fragmentShaderText ?? '', engine._shadersLightingStageFS, main]
    const source = new engine.ShaderSource({ sources: [parts.join('\n')] })
    const bias = { normalShading: true, normalShadingSmooth: 0.3, normalOffset: true }
    const shadowMap = { _numberOfCascades: 4, _usesDepthTexture: true, _polygonOffsetSupported: true, _primitiveBias: bias }
    const made = engine.ShadowMapShader.createShadowReceiveFragmentShader(source, shadowMap, true, false, false)
    return made.sources.join('\n')
  }

  it('takes only the sun from the cab in shadow, and darkens other models whole as CesiumJS does', async () => {
    render({ scenery: WITH_CAB })
    await flush()
    const [tower, , cab] = landed(WITH_CAB)
    const whole = /out_FragColor\.rgb \*= visibility;/
    expect(receiveShader(tower)).toMatch(whole)
    const shader = receiveShader(cab)
    expect(shader).not.toMatch(whole)
    expect(shader).toMatch(/lightColorHdr \*= \w+; vec3 directColor = lightColorHdr \* directLighting;/)
    const fromShadowMap = /shadowParameters\.darkness = shadowMap_normalOffsetScaleDistanceMaxDistanceAndDarkness\.w;/
    expect(receiveShader(tower)).toMatch(fromShadowMap)
    expect(shader).toContain(`shadowParameters.darkness = ${CAB_SHADOW_DARKNESS_UNIFORM};`)
    expect(shader).not.toMatch(fromShadowMap)
  })

  it('gives a drawn cab the new shadow darkness, and asks for a frame', async () => {
    render({ scenery: WITH_CAB })
    await flush()
    const [, , cab] = landed(WITH_CAB)
    const darkness = () => cab.customShader.uniforms[CAB_SHADOW_DARKNESS_UNIFORM]?.value
    expect(darkness()).toBe(0.5)
    viewer.scene.requestRender.mockClear()
    render({ cabShadowDarkness: 0.3 })
    expect(darkness()).toBe(0.3)
    expect(viewer.scene.requestRender).toHaveBeenCalled()
  })

  it('gives new harmonics of the cab its light and the tower’s the scenery light', async () => {
    const scenery = sceneryAt('KCHA', [sceneryModel('tower', ['w1']), cabModel])
    render({ scenery, light: clear(30) })
    await flush()
    const [tower, cab] = landed(scenery)
    for (const model of [tower, cab]) model.environmentMapManager.sphericalHarmonicCoefficients = daySky()
    viewer.scene.postRender.raiseEvent()
    const day = daySide(daySky()[0])
    expect(tower.imageBasedLighting.sphericalHarmonicCoefficients?.[0].x).toBeCloseTo(day.x, 9)
    expect(cab.imageBasedLighting.sphericalHarmonicCoefficients?.[0].x).toBeCloseTo(daySide(daySky()[0], CAB_DAY_BOUNCE).x * 2.2, 9)
  })

  it('tells the dev harness which models are shown', async () => {
    const load = holdLoad('terminal')
    const getState = render({ scenery: WITH_CAB })
    await flush()
    const shown = () => getState().models.map((model) => model.shown)
    expect(shown()).toEqual([true, false, false])
    load.land()
    await flush()
    frameFrom(INSIDE)
    expect(shown()).toEqual([true, true, true])
  })
})

describe('useSceneryModels by what 3D Buildings is set to', () => {
  const towerModel = { ...sceneryModel('tower', ['w1']), isTower: true }
  const cabModel = { ...sceneryModel('cab', ['w3']), isCab: true }
  const terminal = sceneryModel('terminal', ['w2'])
  const hangar = sceneryModel('hangar', ['w4'])
  const FULL = sceneryAt('KALL', [towerModel, terminal, cabModel, hangar])

  const loadedUrls = () => loadSpy.mock.calls.map(([load]) => load.url).sort()
  const disposed = () => landed(FULL).map((model) => model.destroy.mock.calls.length)

  it('loads the tower and the cab alone under Tower cab only', async () => {
    const getState = render({ scenery: FULL, buildings: 'cab' })
    await flush()
    expect(loadedUrls()).toEqual(['asset:cab.glb', 'asset:tower.glb'])
    expect(getState().models.map(({ id }) => id)).toEqual(['tower', 'cab'])
    expect(getState().hiddenKeys).toEqual(['w1', 'w3'])
  })

  it('draws the tower from every view and the cab only from inside under Tower cab only', async () => {
    const getState = render({ scenery: FULL, buildings: 'cab' })
    await flush()
    const shown = () => getState().models.map((model) => model.shown)
    viewer.scene.preRender.raiseEvent()
    expect(shown()).toEqual([true, false])
    viewer.camera.positionWC = INSIDE
    viewer.scene.preRender.raiseEvent()
    expect(shown()).toEqual([true, true])
  })

  it('loads nothing when 3D buildings are off', async () => {
    const getState = render({ scenery: FULL, buildings: 'off' })
    await flush()
    expect(loadSpy).not.toHaveBeenCalled()
    expect(getState()).toMatchObject({ icao: null, models: [], hiddenKeys: [] })
  })

  it('from All to Tower cab only, removes the other models alone and shows what they replaced', async () => {
    const getState = render({ scenery: FULL })
    await flush()
    expect(getState().models.map(({ id }) => id)).toEqual(['tower', 'terminal', 'cab', 'hangar'])
    expect(getState().hiddenKeys).toEqual(['w1', 'w2', 'w3', 'w4'])
    render({ buildings: 'cab' })
    await flush()
    expect(disposed()).toEqual([0, 1, 0, 1])
    expect(loadSpy).toHaveBeenCalledTimes(4)
    expect(getState().models.map(({ id }) => id)).toEqual(['tower', 'cab'])
    expect(getState().hiddenKeys).toEqual(['w1', 'w3'])
  })

  it('from Tower cab only to All, loads the other models alone', async () => {
    const getState = render({ scenery: FULL, buildings: 'cab' })
    await flush()
    loadSpy.mockClear()
    render({ buildings: 'all' })
    await flush()
    expect(loadedUrls()).toEqual(['asset:hangar.glb', 'asset:terminal.glb'])
    expect(disposed()).toEqual([0, 0, 0, 0])
    expect(getState().hiddenKeys).toEqual(['w1', 'w2', 'w3', 'w4'])
  })

  it('from Tower cab only to Off, removes the tower and the cab', async () => {
    const getState = render({ scenery: FULL, buildings: 'cab' })
    await flush()
    const models = added()
    expect(models).toHaveLength(2)
    render({ buildings: 'off' })
    expect(models.map((model) => model.destroy.mock.calls.length)).toEqual([1, 1])
    expect(getState()).toMatchObject({ icao: null, models: [], hiddenKeys: [] })
  })

  it('removes all four models when the scenery changes under All', async () => {
    const getState = render({ scenery: FULL })
    await flush()
    render({ scenery: KOAK })
    await flush()
    expect(disposed()).toEqual([1, 1, 1, 1])
    expect(getState().models.map(({ id }) => id)).toEqual(['hangar'])
    expect(getState().hiddenKeys).toEqual(['w7'])
  })

  it('lists no error for a building whose file or lamp fails after All became Tower cab only', async () => {
    const load = holdLoad('terminal')
    const flashingLight = { material: 'obstruction_light', flashesPerMinute: 30 }
    const scenery = sceneryAt('KLAT', [towerModel, { ...terminal, flashingLight }])
    const getState = render({ scenery })
    await flush()
    render({ buildings: 'cab' })
    load.held.model?.gltfCallback?.({ materials: [] })
    load.fail(new Error('late'))
    await flush()
    expect(console.error).toHaveBeenCalledTimes(1)
    expect(errorsOf(scenery)).toEqual([])
    expect(getState().hiddenKeys).toEqual(['w1'])
  })

  it('loads nothing under Tower cab only from a scenery without a tower and a cab', async () => {
    render({ scenery: sceneryAt('KNOT', [terminal, hangar]), buildings: 'cab' })
    await flush()
    expect(loadSpy).not.toHaveBeenCalled()
  })

  it.each([
    ['a building', false, 0],
    ['the tower', true, 1],
  ] as const)('under Tower cab only, with a flashing light on %s, listens for the flash: %s', async (_on, onTower, count) => {
    const flashingLight = { material: 'obstruction_light', flashesPerMinute: 30 }
    const models = onTower ? [{ ...towerModel, flashingLight }, terminal] : [towerModel, { ...terminal, flashingLight }]
    render({ scenery: sceneryAt('KFLT', models), buildings: 'cab', light: clear(-30) })
    await flush()
    expect(viewer.scene.postUpdate.numberOfListeners).toBe(count)
  })
})

describe('useSceneryModels and the glass of the tower', () => {
  const tower = { ...sceneryModel('tower', ['w1']), isTower: true }
  const cab = { ...sceneryModel('cab', ['w3']), isCab: true }
  const GLASS = sceneryAt('KGLS', [tower, cab])
  const TOWER_ALONE = sceneryAt('KTWR', [tower])

  const OUTSIDE_OFF = { cab: false, dark: true, clear: false }
  const OUTSIDE_ON = { cab: true, dark: false, clear: true }
  const FROM_INSIDE = { cab: true, dark: false, clear: false }

  beforeEach(() => {
    towerNodes = ['cab_glass', 'cab_glass_clear']
  })

  /** Draws one frame with the camera at a place. */
  function frameFrom(position: Cesium.Cartesian3) {
    viewer.camera.positionWC = position
    viewer.scene.preRender.raiseEvent()
  }

  /** Whether each of the two glass nodes of the scenery's tower is shown. */
  function glass(scenery: LoadedScenery) {
    const { nodes } = landed({ ...scenery, models: scenery.models.slice(0, 1) })[0]
    return { dark: nodes.cab_glass?.show, clear: nodes.cab_glass_clear?.show }
  }

  /** The cab and the glass of the scenery with both, after a frame from a place. */
  function partsFrom(position: Cesium.Cartesian3) {
    frameFrom(position)
    return { cab: landed(GLASS)[1].show, ...glass(GLASS) }
  }

  it('shows the cab and the glass by where the camera is and by the setting, from the next frame', async () => {
    render({ scenery: GLASS })
    await flush()
    expect(partsFrom(OUTSIDE)).toEqual(OUTSIDE_OFF)
    expect(partsFrom(INSIDE)).toEqual(FROM_INSIDE)
    render({ cabFromOutside: true })
    expect(partsFrom(OUTSIDE)).toEqual(OUTSIDE_ON)
    expect(partsFrom(INSIDE)).toEqual(FROM_INSIDE)
    expect(partsFrom(OUTSIDE)).toEqual(OUTSIDE_ON)
    render({ cabFromOutside: false })
    expect(partsFrom(OUTSIDE)).toEqual(OUTSIDE_OFF)
    render({ cabFromOutside: true })
    expect(partsFrom(OUTSIDE)).toEqual(OUTSIDE_ON)
    expect(loadSpy).toHaveBeenCalledTimes(2)
    expect(landed(GLASS).map((model) => model.destroy.mock.calls.length)).toEqual([0, 0])
  })

  it.each(['loading', 'failed'])('keeps the dark glass while the cab is %s', async (state) => {
    const load = holdLoad('cab')
    render({ scenery: GLASS, cabFromOutside: true })
    await flush()
    if (state === 'failed') load.fail(new Error('no cab'))
    await flush()
    for (const position of [OUTSIDE, INSIDE]) {
      frameFrom(position)
      expect(glass(GLASS)).toEqual({ dark: true, clear: false })
    }
  })

  it.each([true, false])('keeps the dark glass of a tower without a cab, with the setting at %s', async (cabFromOutside) => {
    render({ scenery: TOWER_ALONE, cabFromOutside })
    await flush()
    frameFrom(OUTSIDE)
    expect(glass(TOWER_ALONE)).toEqual({ dark: true, clear: false })
  })

  it.each([
    { towers: 'one, ready', cabOutside: true, glassShown: { dark: false, clear: true } },
    { towers: 'one, still loading', cabOutside: false, glassShown: { dark: true, clear: true } },
    { towers: 'one, failed', cabOutside: false, glassShown: null },
    { towers: 'none', cabOutside: true, glassShown: null },
  ])('draws the cab from outside only while its tower can be seen: $towers', async ({ towers, cabOutside, glassShown }) => {
    const scenery = towers === 'none' ? sceneryAt('KCBO', [cab]) : GLASS
    const load = holdLoad(towers === 'one, ready' || towers === 'none' ? 'no such model' : 'tower')
    render({ scenery, cabFromOutside: true })
    await flush()
    if (towers === 'one, failed') load.fail(new Error('no tower'))
    await flush()
    const cabView = added().find(({ url }) => url === 'asset:cab.glb')
    frameFrom(OUTSIDE)
    expect(cabView?.show).toBe(cabOutside)
    // A tower that has not landed holds its nodes as its glTF has them, both shown.
    const nodes = towers === 'one, still loading' ? load.held.model?.nodes : added().find(({ url }) => url === 'asset:tower.glb')?.nodes
    expect(nodes ? { dark: nodes.cab_glass?.show, clear: nodes.cab_glass_clear?.show } : null).toEqual(glassShown)
    frameFrom(INSIDE)
    expect(cabView?.show).toBe(true)
  })

  it('brings the cab and the clear glass together on the first frame after the tower is ready', async () => {
    readyAtOnce = false
    render({ scenery: GLASS, cabFromOutside: true })
    await flush()
    const [towerModel, cabView] = landed(GLASS)
    becomeReady(cabView)
    expect(partsFrom(OUTSIDE)).toEqual({ cab: false, dark: true, clear: true })
    becomeReady(towerModel)
    expect(partsFrom(OUTSIDE)).toEqual(OUTSIDE_ON)
  })

  it('shows the cab of a tower without the glass nodes from outside', async () => {
    towerNodes = []
    render({ scenery: GLASS, cabFromOutside: true })
    await flush()
    expect(() => frameFrom(OUTSIDE)).not.toThrow()
    expect(landed(GLASS)[1].show).toBe(true)
  })

  const { CAST_ONLY, DISABLED } = Cesium.ShadowMode
  const towerShadows = () => landed(GLASS)[0].shadows

  it.each([
    ['with the dark node', true, 'inside', true, CAST_ONLY],
    ['with the dark node', true, 'outside', true, CAST_ONLY],
    ['with the dark node', false, 'inside', true, DISABLED],
    ['with the dark node', false, 'outside', true, DISABLED],
    ['without it', true, 'inside', false, DISABLED],
    ['without it', true, 'outside', false, CAST_ONLY],
    ['without it', false, 'inside', false, DISABLED],
    ['without it', false, 'outside', false, DISABLED],
  ] as const)('sets the shadows of a tower %s, the setting at %s and the camera %s', async (_node, castShadows, place, hasNode, mode) => {
    if (!hasNode) towerNodes = []
    render({ scenery: GLASS, castShadows })
    await flush()
    frameFrom(place === 'inside' ? INSIDE : OUTSIDE)
    expect(towerShadows()).toBe(mode)
  })

  it('keeps a tower without the dark node from casting when the setting changes with the camera in the cab', async () => {
    towerNodes = []
    render({ scenery: GLASS, castShadows: false })
    await flush()
    frameFrom(INSIDE)
    render({ castShadows: true })
    expect(towerShadows()).toBe(DISABLED)
    frameFrom(INSIDE)
    expect(towerShadows()).toBe(DISABLED)
    frameFrom(OUTSIDE)
    expect(towerShadows()).toBe(CAST_ONLY)
  })

  it('keeps a tower without the dark node from casting when it lands with the camera in the cab', async () => {
    towerNodes = []
    const load = holdLoad('tower')
    render({ scenery: GLASS })
    await flush()
    frameFrom(INSIDE)
    load.land()
    await flush()
    frameFrom(INSIDE)
    expect(towerShadows()).toBe(DISABLED)
  })

  it('writes the shadow mode of a tower without the dark node only in the frames that change it', async () => {
    towerNodes = []
    render({ scenery: GLASS })
    await flush()
    const [towerModel] = landed(GLASS)
    const written: Cesium.ShadowMode[] = []
    let held = towerModel.shadows
    Object.defineProperty(towerModel, 'shadows', {
      get: () => held,
      set: (mode: Cesium.ShadowMode) => {
        held = mode
        written.push(mode)
      },
    })
    for (const place of [OUTSIDE, INSIDE, INSIDE, OUTSIDE, OUTSIDE]) frameFrom(place)
    expect(written).toEqual([DISABLED, CAST_ONLY])
  })

  it('asks a tower for its nodes only once it is ready, and sets the glass on the first frame after', async () => {
    readyAtOnce = false
    render({ scenery: GLASS, cabFromOutside: true })
    await flush()
    const [towerModel, cabView] = landed(GLASS)
    const getNode = vi.spyOn(towerModel, 'getNode')
    becomeReady(cabView)
    frameFrom(OUTSIDE)
    expect(getNode).not.toHaveBeenCalled()
    becomeReady(towerModel)
    expect(partsFrom(OUTSIDE)).toEqual(OUTSIDE_ON)
  })

  it('keeps the cab and the glass as they are from All to Tower cab only and back', async () => {
    const scenery = sceneryAt('KGLT', [tower, cab, sceneryModel('terminal', ['w2'])])
    render({ scenery, cabFromOutside: true })
    await flush()
    const parts = () => {
      frameFrom(OUTSIDE)
      return { cab: landed(scenery)[1].show, ...glass(scenery) }
    }
    expect(parts()).toEqual(OUTSIDE_ON)
    render({ buildings: 'cab' })
    await flush()
    expect(parts()).toEqual(OUTSIDE_ON)
    render({ buildings: 'all' })
    await flush()
    expect(viewer.scene.preRender.numberOfListeners).toBe(1)
    frameFrom(OUTSIDE)
    expect(glass(scenery)).toEqual({ dark: false, clear: true })
  })
})

describe('useSceneryModels and the positioning wizard', () => {
  const tower = { ...sceneryModel('tower', ['w1']), isTower: true }
  const cab = { ...sceneryModel('cab', ['w3']), isCab: true }
  const PLACED = sceneryAt('KPOS', [tower, sceneryModel('terminal', ['w2']), cab])
  const OTHER_PACKAGE = 'mods/scenery/other'
  const OWN_PLACE = towerModelMatrix(-122.3, 37.6, TERRAIN + 2, 40, 1.5)
  const NEW_GROUND = 9
  /** Meters north that move the cab by a thousandth of a degree */
  const NORTH = 111.32
  const wizard = () => useTowerPositioningStore.getState()

  beforeEach(() => {
    towerNodes = ['cab_glass', 'cab_glass_clear']
  })
  afterEach(() => {
    useTowerPositioningStore.setState(useTowerPositioningStore.getInitialState(), true)
  })

  /** Opens the wizard on the cab of a package and renders, as the viewer does then. */
  function open(modId = PLACED.modId) {
    const { lat, lon, height, rotation } = cab
    wizard().startPositioning({
      icao: 'KPOS',
      modId,
      cabId: 'cab',
      manifestPath: `${modId}/manifest.json`,
      hasTower: true,
      modelPosition: { lat, lon, height, rotation },
      cameraPosition: null,
    })
    return render({ positionedCab: positionedCabKey(wizard()) })
  }

  function close() {
    wizard().stopPositioning()
    return render({ positionedCab: positionedCabKey(wizard()) })
  }

  /** Draws the scenery and opens the wizard once its models have landed. */
  async function openOnLanded(modId = PLACED.modId) {
    render({ scenery: PLACED })
    await flush()
    open(modId)
    return landed(PLACED)
  }

  function expectMatrix(model: FakeModel, expected: Cesium.Matrix4) {
    expect(Cesium.Matrix4.equalsEpsilon(model.modelMatrix, expected, 1e-5)).toBe(true)
  }

  const samples = () => cesiumFakes.sampleTerrainMostDetailed.mock.calls
  /** The latitude in degrees of the last place the ground was asked for at. */
  const sampledLat = () => Cesium.Math.toDegrees(samples().at(-1)?.[1][0].latitude)

  /** The cab and the glass of the tower after a frame from outside. */
  function partsFromOutside() {
    viewer.camera.positionWC = OUTSIDE
    viewer.scene.preRender.raiseEvent()
    const [towerModel, , cabModel] = landed(PLACED)
    const { cab_glass, cab_glass_clear } = towerModel.nodes
    return { cab: cabModel.show, dark: cab_glass?.show, clear: cab_glass_clear?.show }
  }

  it('moves the cab alone, on the ground it stands on', async () => {
    const [towerModel, terminal, cabModel] = await openOnLanded()
    const asked = samples().length

    wizard().adjustModelOffset('north', NORTH)

    expectMatrix(cabModel, towerModelMatrix(-122.3, 37.601, TERRAIN + 2, 40, 1.5))
    for (const model of [towerModel, terminal]) expectMatrix(model, OWN_PLACE)
    expect(samples()).toHaveLength(asked)
  })

  it('turns and lifts the cab', async () => {
    const [, , cabModel] = await openOnLanded()

    wizard().adjustModelRotation(30)
    expectMatrix(cabModel, towerModelMatrix(-122.3, 37.6, TERRAIN + 2, 70, 1.5))
    wizard().adjustModelOffset('up', 3)
    expectMatrix(cabModel, towerModelMatrix(-122.3, 37.6, TERRAIN + 5, 70, 1.5))
  })

  it('puts the cab back when the wizard is left, on ground asked for at its own place', async () => {
    const [, , cabModel] = await openOnLanded()
    wizard().adjustModelOffset('north', NORTH)
    const asked = samples().length
    cesiumFakes.sampleTerrainMostDetailed.mockResolvedValue([{ height: NEW_GROUND }])

    wizard().stopPositioning()

    expectMatrix(cabModel, OWN_PLACE)
    expect(samples()).toHaveLength(asked + 1)
    expect(sampledLat()).toBeCloseTo(37.6, 9)
    await flush()
    expectMatrix(cabModel, towerModelMatrix(-122.3, 37.6, NEW_GROUND + 2, 40, 1.5))
  })

  it('settles the cab on the ground of its new place before the camera step', async () => {
    const [, , cabModel] = await openOnLanded()
    wizard().adjustModelOffset('north', NORTH)
    const asked = samples().length
    cesiumFakes.sampleTerrainMostDetailed.mockResolvedValue([{ height: NEW_GROUND }])

    wizard().proceedToStep2()
    await flush()

    expect(samples()).toHaveLength(asked + 1)
    expect(sampledLat()).toBeCloseTo(37.601, 9)
    expect(wizard().cabGround).toBe(NEW_GROUND)
    expectMatrix(cabModel, towerModelMatrix(-122.3, 37.601, NEW_GROUND + 2, 40, 1.5))
  })

  it('asks for no ground when one is reported', async () => {
    const [, , cabModel] = await openOnLanded()
    wizard().proceedToStep2()
    await flush()
    const asked = samples().length
    const matrix = cabModel.modelMatrix

    wizard().setCabGround(NEW_GROUND)
    await flush()

    expect(samples()).toHaveLength(asked)
    expect(cabModel.modelMatrix).toBe(matrix)
  })

  it('shows the cab from outside through the clear glass while it is open, whatever the setting', async () => {
    await openOnLanded()
    expect(options.cabFromOutside).toBe(false)
    expect(partsFromOutside()).toEqual({ cab: true, dark: false, clear: true })
    close()
    expect(partsFromOutside()).toEqual({ cab: false, dark: true, clear: false })
  })

  it('shows the cab from outside while its tower cannot be seen', async () => {
    const load = holdLoad('tower')
    render({ scenery: PLACED })
    open()
    await flush()
    load.fail(new Error('no tower'))
    await flush()
    viewer.scene.preRender.raiseEvent()
    expect(added().find(({ url }) => url === 'asset:cab.glb')?.show).toBe(true)
  })

  it('loads the cab alone with 3D buildings off, and removes it when it closes', async () => {
    render({ scenery: PLACED, buildings: 'off' })
    expect(loadSpy).not.toHaveBeenCalled()

    const getState = open()
    await flush()
    expect(loadSpy.mock.calls.map(([load]) => load.url)).toEqual(['asset:cab.glb'])
    expect(getState().hiddenKeys).toEqual(['w3'])
    viewer.scene.preRender.raiseEvent()
    const [cabModel] = added()
    expect(cabModel.show).toBe(true)

    close()
    expect(cabModel.destroy).toHaveBeenCalledTimes(1)
    expect(getState()).toMatchObject({ icao: null, models: [], hiddenKeys: [] })
  })

  it.each(['cab', 'all'] as const)('loads and removes nothing with 3D buildings at %s', async (buildings) => {
    render({ scenery: PLACED, buildings })
    await flush()
    const loads = loadSpy.mock.calls.length
    open()
    await flush()
    close()
    await flush()
    expect(loadSpy).toHaveBeenCalledTimes(loads)
    for (const model of added()) expect(model.destroy).not.toHaveBeenCalled()
  })

  it("changes nothing here while it is on another package's cab", async () => {
    const [, , cabModel] = await openOnLanded(OTHER_PACKAGE)
    const asked = samples().length

    wizard().adjustModelOffset('north', NORTH)
    wizard().proceedToStep2()
    await flush()

    expectMatrix(cabModel, OWN_PLACE)
    expect(samples()).toHaveLength(asked)
    expect(wizard().cabGround).toBeNull()
    expect(partsFromOutside().cab).toBe(false)
    loadSpy.mockClear()
    render({ buildings: 'off' })
    await flush()
    expect(loadSpy).not.toHaveBeenCalled()
  })

  it("lands a cab at the wizard's place", async () => {
    const load = holdLoad('cab')
    render({ scenery: PLACED })
    open()
    await flush()
    wizard().adjustModelOffset('north', NORTH)

    load.land()
    await flush()

    expectMatrix(landed(PLACED)[2], towerModelMatrix(-122.3, 37.601, TERRAIN + 2, 40, 1.5))
    expect(wizard().cabGround).toBe(TERRAIN)
  })

  /** The matrix of the cab at its own place, or a thousandth of a degree north of it, on a ground. */
  const homeOn = (ground: number) => towerModelMatrix(-122.3, 37.6, ground + 2, 40, 1.5)
  const northOn = (ground: number) => towerModelMatrix(-122.3, 37.601, ground + 2, 40, 1.5)

  /** Holds the next sample until it is answered with a height, or refused. */
  function holdSample() {
    let answer!: (height: number) => void
    let refuse!: () => void
    const promise = new Promise((resolve, reject) => {
      answer = (height) => resolve([{ height }])
      refuse = () => reject(new Error('no tile'))
    })
    cesiumFakes.sampleTerrainMostDetailed.mockReturnValueOnce(promise)
    return { promise, answer: (height: number) => answer(height), refuse: () => refuse() }
  }

  /** Opens the wizard before the first sample answers, so that it hears of the ground. */
  async function openBeforeLanding() {
    render({ scenery: PLACED })
    open()
    await flush()
    return landed(PLACED)[2]
  }

  it.each(['no real terrain', 'a first sample that fails', 'a first sample without a height'])(
    'knows no ground under a cab that stands on a stand-in: %s',
    async (kind) => {
      vi.spyOn(console, 'warn').mockImplementation(() => {})
      if (kind === 'no real terrain') viewer.terrainProvider = new Cesium.EllipsoidTerrainProvider()
      if (kind === 'a first sample that fails') cesiumFakes.sampleTerrainMostDetailed.mockRejectedValue(new Error('no tile'))
      if (kind === 'a first sample without a height') {
        cesiumFakes.sampleTerrainMostDetailed.mockResolvedValue([{ height: undefined }])
      }

      const cabModel = await openBeforeLanding()
      wizard().proceedToStep2()
      await flush()

      expectMatrix(cabModel, homeOn(13 * 0.3048 + GEOID_UNDULATION))
      expect(wizard().cabGround).toBeNull()
    },
  )

  it.each([
    ['answers', NEW_GROUND],
    ['is refused', null],
  ])('waits for the ground at the camera step until the new sample %s', async (how, ground) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    await openBeforeLanding()
    expect(wizard().cabGround).toBe(TERRAIN)
    wizard().adjustModelOffset('north', NORTH)
    const sample = holdSample()

    wizard().proceedToStep2()
    expect(wizard().cabGround).toBe('pending')
    if (how === 'answers') sample.answer(NEW_GROUND)
    else sample.refuse()
    await flush()

    expect(wizard().cabGround).toBe(ground)
  })

  it('waits again when the camera step is entered again from another place', async () => {
    await openOnLanded()
    cesiumFakes.sampleTerrainMostDetailed.mockResolvedValueOnce([{ height: NEW_GROUND }])
    wizard().proceedToStep2()
    await flush()
    expect(wizard().cabGround).toBe(NEW_GROUND)
    wizard().goBackToStep1()
    wizard().adjustModelOffset('north', NORTH)
    const sample = holdSample()

    wizard().proceedToStep2()

    expect(wizard().cabGround).toBe('pending')
    sample.answer(14)
    await flush()
    expect(wizard().cabGround).toBe(14)
  })

  it('still waits when the cab lands in the camera step before its sample answers', async () => {
    const load = holdLoad('cab')
    render({ scenery: PLACED })
    open()
    await flush()
    wizard().adjustModelOffset('north', NORTH)
    const sample = holdSample()
    wizard().proceedToStep2()

    load.land()
    await flush()
    expect(wizard().cabGround).toBe('pending')
    sample.answer(NEW_GROUND)
    await flush()
    expect(wizard().cabGround).toBe(NEW_GROUND)
  })

  it.each([
    ['answers', 14],
    ['is refused', null],
  ])('waits for the ground of terrain that arrives in the camera step until its sample %s', async (how, ground) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    await openOnLanded()
    wizard().proceedToStep2()
    await flush()
    expect(wizard().cabGround).toBe(TERRAIN)
    const sample = holdSample()
    // The other models ask at the same terrain change
    cesiumFakes.sampleTerrainMostDetailed.mockReturnValue(sample.promise)

    viewer.scene.globe.terrainProviderChanged.raiseEvent()
    expect(wizard().cabGround).toBe('pending')
    if (how === 'answers') sample.answer(14)
    else sample.refuse()
    await flush()

    expect(wizard().cabGround).toBe(ground)
  })

  it('ignores the older of two samples when it answers last', async () => {
    await openOnLanded()
    const older = holdSample()
    wizard().proceedToStep2()
    wizard().goBackToStep1()
    const newer = holdSample()
    wizard().proceedToStep2()
    newer.answer(14)
    await flush()

    older.answer(NEW_GROUND)
    await flush()

    expect(wizard().cabGround).toBe(14)
  })

  it('puts a cab that loaded without real terrain back on the stand-in ground it had', async () => {
    viewer.terrainProvider = new Cesium.EllipsoidTerrainProvider()
    const [, , cabModel] = await openOnLanded()
    wizard().adjustModelOffset('north', NORTH)
    cesiumFakes.sampleTerrainMostDetailed.mockResolvedValue([{ height: NEW_GROUND }])
    viewer.terrainProvider = {}
    viewer.scene.globe.terrainProviderChanged.raiseEvent()
    await flush()
    expectMatrix(cabModel, northOn(NEW_GROUND))

    wizard().stopPositioning()

    expectMatrix(cabModel, homeOn(13 * 0.3048 + GEOID_UNDULATION))
  })

  it('keeps the ground of its own place when a sample there is refused after one elsewhere', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const [, , cabModel] = await openOnLanded()
    wizard().adjustModelOffset('north', NORTH)
    cesiumFakes.sampleTerrainMostDetailed.mockResolvedValueOnce([{ height: NEW_GROUND }])
    wizard().proceedToStep2()
    await flush()
    wizard().goBackToStep1()
    wizard().resetModelOffset()
    const sample = holdSample()
    wizard().proceedToStep2()
    sample.refuse()
    await flush()

    wizard().stopPositioning()

    expectMatrix(cabModel, homeOn(TERRAIN))
  })

  it.each([
    ['answers', 6],
    ['is refused', TERRAIN],
  ])('puts the cab back on the ground it had at once, and then the new sample %s', async (how, ground) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const [, , cabModel] = await openOnLanded()
    wizard().adjustModelOffset('north', NORTH)
    cesiumFakes.sampleTerrainMostDetailed.mockResolvedValueOnce([{ height: TERRAIN + 8 }])
    wizard().proceedToStep2()
    await flush()
    expectMatrix(cabModel, northOn(TERRAIN + 8))
    const sample = holdSample()

    wizard().stopPositioning()

    expectMatrix(cabModel, homeOn(TERRAIN))
    if (how === 'answers') sample.answer(ground)
    else sample.refuse()
    await flush()
    expectMatrix(cabModel, homeOn(ground))
  })

  it('leaves the ground as it is when it is cancelled before the camera step', async () => {
    const [, , cabModel] = await openOnLanded()
    wizard().adjustModelOffset('north', NORTH)
    const sample = holdSample()
    wizard().stopPositioning()
    expectMatrix(cabModel, homeOn(TERRAIN))
    sample.answer(TERRAIN)
    await flush()
    expectMatrix(cabModel, homeOn(TERRAIN))
  })

  it('moves a cab that never stood at its own place to its ground only by the new sample', async () => {
    open()
    wizard().adjustModelOffset('north', NORTH)
    cesiumFakes.sampleTerrainMostDetailed.mockResolvedValue([{ height: NEW_GROUND }])
    render({ scenery: PLACED })
    await flush()
    const cabModel = landed(PLACED)[2]
    expectMatrix(cabModel, northOn(NEW_GROUND))
    const sample = holdSample()

    wizard().stopPositioning()

    expectMatrix(cabModel, homeOn(NEW_GROUND))
    sample.answer(TERRAIN)
    await flush()
    expectMatrix(cabModel, homeOn(TERRAIN))
  })
})
