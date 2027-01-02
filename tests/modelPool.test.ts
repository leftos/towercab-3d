/**
 * The model pool's pure bookkeeping: skipping updates of hidden ready models, and choosing,
 * releasing, loading and failing over pool slots without ever misnaming the model a slot holds.
 */
import type * as Cesium from 'cesium'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { aircraftModelLoads, isAircraftModelPoolReady, useAircraftModels } from '@/hooks/useAircraftModels'
import type { ModelPoolRefs } from '@/hooks/useCesiumViewer'
import type { AircraftObservation } from '@/types/aircraft-timeline'
import type { Runway } from '@/types/airport'
import type { InterpolatedAircraftState } from '@/types/vatsim'
import {
  beginSlotLoad,
  choosePoolSlot,
  drawnPlacement,
  HIDDEN_MODEL_UPDATE_INTERVAL,
  type ModelPlacement,
  POOL_START_PLACEMENT,
  type PoolBookkeeping,
  releasePoolSlot,
  restoreSlotAfterFailedLoad,
  skipUpdateWhileHidden,
  slotNeedsLoad,
} from '@/utils/aircraft/modelPool'
import type { TakeoffSignals } from '@/utils/aircraft/takeoffSignals'

const hookState = vi.hoisted(() => ({
  destroyed: false,
  preRender: undefined as (() => void) | undefined,
  fromGltfAsync: vi.fn(),
  keepSkyAboveEllipsoid: vi.fn(),
  modelUrl: './a320.glb',
  isConverted: false,
  airportIcao: null as string | null,
  areRunwaysLoaded: false,
  loadRunways: vi.fn(async () => {}),
  updateSurfaceAnimation: vi.fn((_callsign: string, _frame: unknown) => ({})),
}))

// Drive useAircraftModels without a React renderer: hooks run once, effects at once.
vi.mock('react', () => ({
  useRef: <T>(initial: T) => ({ current: initial }),
  useCallback: <T>(fn: T) => fn,
  useEffect: (effect: () => (() => void) | undefined) => {
    effect()
  },
}))

vi.mock('cesium', () => {
  class FakeColor {}
  class FakeCartesian3 {
    constructor(..._values: unknown[]) {}
  }
  class FakeCartesian2 {
    constructor(
      public x: number,
      public y: number,
    ) {}
  }
  return {
    Cartesian2: FakeCartesian2,
    Color: Object.assign(FakeColor, { WHITE: new FakeColor() }),
    Cartesian3: Object.assign(FakeCartesian3, {
      fromDegrees: () => new FakeCartesian3(),
      clone: (value: unknown) => value,
      distance: () => 0,
    }),
    Model: { fromGltfAsync: hookState.fromGltfAsync },
    ShadowMode: { ENABLED: 1 },
    ColorBlendMode: { MIX: 0 },
    HeadingPitchRoll: class {},
    Transforms: { headingPitchRollToFixedFrame: () => ({}) },
    Matrix4: { fromScale: () => ({}), multiply: (_a: unknown, _b: unknown, out: unknown) => out },
    Math: { toDegrees: (radians: number) => radians, toRadians: (degrees: number) => degrees },
  }
})

vi.mock('@/services/AircraftDimensionsService', () => ({
  aircraftDimensionsService: { getDimensions: () => null },
}))
vi.mock('@/services/AircraftModelService', () => ({
  aircraftModelService: {
    getModelInfo: () => ({ modelUrl: hookState.modelUrl, scale: { x: 1, y: 1, z: 1 }, rotationOffset: 0, isFsltl: hookState.isConverted }),
    modelLoaded: () => {},
    modelLoadFailed: () => {},
  },
}))
vi.mock('@/services/MSFSModelConversionService', () => ({
  MSFSModelConversionService: { setCameraPosition: () => {} },
}))
vi.mock('@/services/SettingsSharedWorkerService', () => ({
  settingsSharedWorkerService: { broadcastModelInfo: () => {} },
}))
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: (selector: (state: { graphics: Record<string, unknown> }) => unknown) => selector({ graphics: {} }),
}))
vi.mock('@/hooks/useRenderCulling', () => ({
  filterAircraftForRendering: ({ interpolatedAircraft }: { interpolatedAircraft: Map<string, unknown> }) => ({
    filteredAircraft: interpolatedAircraft,
  }),
}))
vi.mock('@/hooks/useInsetStoreSync', () => ({ isInsetContext: () => false }))
vi.mock('@/hooks/useSharedWorkerConsumer', () => ({
  getModelInfoForCallsign: () => null,
  insetLog: () => {},
}))
vi.mock('@/utils/surfaceAnimationController', () => ({
  clearSurfaceState: () => {},
  surfaceFrameFor: (_aircraft: unknown, _wheelRadiusM: number, signals: TakeoffSignals) => signals,
  updateSurfaceAnimation: hookState.updateSurfaceAnimation,
  wheelRadiusForWingspan: () => 1,
}))
vi.mock('@/services/RunwayService', () => ({
  runwayService: {
    loadRunways: hookState.loadRunways,
    isLoaded: () => hookState.areRunwaysLoaded,
    getRunwaysWithCoordinates: (icao: string) => RUNWAYS[icao] ?? [],
  },
}))
vi.mock('@/stores/airportStore', () => ({
  useAirportStore: {
    getState: () => ({ currentAirport: hookState.airportIcao === null ? null : { icao: hookState.airportIcao } }),
  },
}))
vi.mock('@/stores/aircraftTimelineStore', () => ({
  useAircraftTimelineStore: {
    getState: () => ({ getShownObservations: (callsign: string) => (callsign === 'AAL1' ? ROLL_REPORTS : undefined) }),
  },
}))
vi.mock('@/utils/gearAnimationController', () => ({
  applyGearAnimation: () => {},
  applySurfaceAnimation: () => {},
  clearGearState: () => {},
  gearHeightAboveGroundMeters: () => 0,
  getCurrentGearProgress: () => 0,
  initializeGearState: () => {},
  updateGearAnimation: () => 0,
}))
vi.mock('@/utils/gltfAnimationParser', () => ({
  getModelGroundData: () => null,
  parseGroundDataFromUrl: async () => null,
  clearAnimationCache: () => {},
}))
vi.mock('@/utils/modelOrientation', () => ({ aircraftModelHeading: (heading: number) => heading }))
vi.mock('@/utils/cabShadow', () => ({
  CAB_SHADOW_MARKER: 'TC3D_CAB_SUN_SHADOW',
  CAB_SHADOW_DARKNESS_UNIFORM: 'u_cabShadowDarkness',
}))
vi.mock('@/utils/environmentMap', () => ({
  keepSkyAboveEllipsoid: hookState.keepSkyAboveEllipsoid,
  neutralEnvironmentMapOptions: () => ({}),
}))
vi.mock('@/utils/performanceMonitor', () => ({
  performanceMonitor: {
    startTimer: () => {},
    endTimer: () => {},
    getMetrics: () => ({ fps: 60, frameInterval: 16, totalFrame: 1 }),
  },
}))

/** An east-west runway across the place the aircraft of these tests is at, or `lat` degrees north of it. */
const runwayAt = (lat: number): Runway => ({
  ident: '09/27',
  lowEnd: { ident: '09', lat, lon: -0.01, headingTrue: 90, elevationFt: 0, displacedThresholdFt: 0 },
  highEnd: { ident: '27', lat, lon: 0.01, headingTrue: 270, elevationFt: 0, displacedThresholdFt: 0 },
  lengthFt: 7300,
  widthFt: 150,
  surface: 'ASPH',
  lighted: true,
  closed: false,
})
const RUNWAYS: Record<string, Runway[]> = { HERE: [runwayAt(0)], AWAY: [runwayAt(0.02)] }

/** A takeoff roll gaining 3 kt/s */
const ROLL_REPORTS = [0, 1, 2, 3].map(
  (s) => ({ observedAt: s * 1000, groundspeed: 60 + 3 * s, source: 'vnas' }) as AircraftObservation,
)

interface FakeModel {
  ready: boolean
  show: boolean
  texturesReadyEvent?: { addEventListener(listener: () => void): void }
  update(frameState: unknown): void
}

function fakeModel(ready: boolean, show: boolean, texturesPending = false) {
  const calls: Array<{ self: unknown; frameState: unknown }> = []
  const textureListeners: Array<() => void> = []
  const model: FakeModel = {
    ready,
    show,
    ...(texturesPending
      ? {
          texturesReadyEvent: {
            addEventListener(listener: () => void) {
              textureListeners.push(listener)
            },
          },
        }
      : {}),
    update(frameState: unknown) {
      calls.push({ self: this, frameState })
    },
  }
  return { model, calls, readyTextures: () => textureListeners.forEach((listener) => listener()) }
}

const DAY = { sunHeight: null, cloudCover: 0, nightFloor: 0.16 }

function makeBookkeeping(): PoolBookkeeping {
  return {
    assignments: new Map(),
    callsignToSlot: new Map(),
    available: new Set(),
    urls: new Map(),
    fsltl: new Map(),
    loading: new Set(),
  }
}

describe('skipUpdateWhileHidden', () => {
  it('skips the update of a ready hidden model', () => {
    const { model, calls } = fakeModel(true, false)
    skipUpdateWhileHidden(model)

    model.update({ frame: 1 })

    expect(calls).toHaveLength(0)
  })

  it('updates a hidden model that is not ready yet', () => {
    const { model, calls } = fakeModel(false, false)
    skipUpdateWhileHidden(model)

    const frameState = { frame: 1 }
    model.update(frameState)

    expect(calls).toEqual([{ self: model, frameState }])
  })

  it('updates a shown ready model with the same this and argument', () => {
    const { model, calls } = fakeModel(true, true)
    skipUpdateWhileHidden(model)

    const frameState = { frame: 1 }
    model.update(frameState)

    expect(calls).toEqual([{ self: model, frameState }])
  })

  it('updates a model on the next call once it is shown again', () => {
    const { model, calls } = fakeModel(true, false)
    skipUpdateWhileHidden(model)

    model.update({ frame: 1 })
    model.show = true
    model.update({ frame: 2 })

    expect(calls).toHaveLength(1)
    expect(calls[0].frameState).toEqual({ frame: 2 })
  })

  it('updates a ready hidden model while its textures are still loading', () => {
    const { model, calls, readyTextures } = fakeModel(true, false, true)
    skipUpdateWhileHidden(model)

    model.update({ frame: 1 })
    expect(calls).toHaveLength(1)

    readyTextures()
    model.update({ frame: 2 })
    expect(calls).toHaveLength(1)
  })

  it('updates a hidden finished model once in every thirty calls', () => {
    const { model, calls } = fakeModel(true, false)
    skipUpdateWhileHidden(model)

    for (let call = 1; call <= HIDDEN_MODEL_UPDATE_INTERVAL; call++) model.update({ frame: call })

    expect(calls).toHaveLength(1)
  })

  it('spreads a pool of 100 hidden models over the thirty calls', () => {
    const models = Array.from({ length: 100 }, (_, slot) => {
      const fake = fakeModel(true, false)
      skipUpdateWhileHidden(fake.model, slot)
      return fake
    })

    const perCall: number[] = []
    let previousTotal = 0
    for (let call = 1; call <= HIDDEN_MODEL_UPDATE_INTERVAL; call++) {
      for (const { model } of models) model.update({ frame: call })
      const total = models.reduce((sum, { calls }) => sum + calls.length, 0)
      perCall.push(total - previousTotal)
      previousTotal = total
    }

    for (const updated of perCall) {
      expect(updated).toBeGreaterThanOrEqual(3)
      expect(updated).toBeLessThanOrEqual(4)
    }
  })

  it('updates a shown model on every call from the first one on', () => {
    const { model, calls } = fakeModel(true, true)
    skipUpdateWhileHidden(model)

    model.update({ frame: 1 })
    model.update({ frame: 2 })
    model.update({ frame: 3 })

    expect(calls).toHaveLength(3)
  })

  it('updates on the next call once a hidden model is shown again', () => {
    const { model, calls } = fakeModel(true, false)
    skipUpdateWhileHidden(model)

    model.update({ frame: 1 })
    model.update({ frame: 2 })
    expect(calls).toHaveLength(0)

    model.show = true
    model.update({ frame: 3 })
    expect(calls).toHaveLength(1)
  })
})

describe('pool slot bookkeeping', () => {
  it('gives a B738 the never-used b738.glb slot rather than the released a320.glb slot', () => {
    const bk = makeBookkeeping()
    bk.assignments.set(0, 'AAL1')
    bk.assignments.set(1, null)
    bk.assignments.set(2, null)
    bk.callsignToSlot.set('AAL1', 0)
    bk.urls.set(0, './a320.glb')
    bk.urls.set(1, './b738.glb')
    bk.urls.set(2, './a320.glb')
    bk.available.add(2)
    bk.available.add(1)
    releasePoolSlot(0, 'AAL1', bk)

    expect(choosePoolSlot(bk.available, bk.urls, './b738.glb')).toBe(1)
  })

  it('gives a B738 the only free slot, which keeps its a320.glb URL so the hook loads b738.glb', () => {
    const bk = makeBookkeeping()
    bk.assignments.set(0, 'AAL1')
    bk.callsignToSlot.set('AAL1', 0)
    bk.urls.set(0, './a320.glb')
    bk.fsltl.set(0, true)
    releasePoolSlot(0, 'AAL1', bk)

    expect(choosePoolSlot(bk.available, bk.urls, './b738.glb')).toBe(0)
    expect(bk.urls.get(0)).toBe('./a320.glb')
    expect(bk.fsltl.get(0)).toBe(true)
    expect(slotNeedsLoad(bk.urls.get(0), './b738.glb', bk.loading.has(0))).toBe(true)
  })

  it('returns a returning aircraft to its slot without loading again', () => {
    const bk = makeBookkeeping()
    bk.assignments.set(0, 'AAL1')
    bk.callsignToSlot.set('AAL1', 0)
    bk.urls.set(0, './a320.glb')
    bk.fsltl.set(0, true)
    releasePoolSlot(0, 'AAL1', bk)

    expect(choosePoolSlot(bk.available, bk.urls, './a320.glb')).toBe(0)
    expect(bk.urls.get(0)).toBe('./a320.glb')
    expect(bk.fsltl.get(0)).toBe(true)
    expect(slotNeedsLoad(bk.urls.get(0), './a320.glb', bk.loading.has(0))).toBe(false)
  })

  it('takes the first free slot in iteration order when two hold the wanted file', () => {
    const bk = makeBookkeeping()
    bk.urls.set(7, './b738.glb')
    bk.urls.set(2, './b738.glb')
    bk.available.add(7)
    bk.available.add(2)

    expect(choosePoolSlot(bk.available, bk.urls, './b738.glb')).toBe(7)
  })

  it('takes the first free slot when the wanted URL is empty', () => {
    const bk = makeBookkeeping()
    bk.urls.set(1, './b738.glb')
    bk.urls.set(0, '')
    bk.available.add(1)
    bk.available.add(0)

    expect(choosePoolSlot(bk.available, bk.urls, '')).toBe(1)
  })

  it('returns null when no slot is free', () => {
    const bk = makeBookkeeping()
    bk.urls.set(0, './b738.glb')

    expect(choosePoolSlot(bk.available, bk.urls, './b738.glb')).toBeNull()
  })

  it('takes the first free slot after an event emptied every URL', () => {
    const bk = makeBookkeeping()
    bk.urls.set(4, '')
    bk.urls.set(2, '')
    bk.available.add(4)
    bk.available.add(2)

    const slot = choosePoolSlot(bk.available, bk.urls, './b738.glb')

    expect(slot).toBe(4)
    expect(bk.urls.get(4)).toBe('')
    expect(slotNeedsLoad(bk.urls.get(slot), './b738.glb', bk.loading.has(slot))).toBe(true)
  })

  it('takes a slot released while its load is running when the same file is wanted', () => {
    const bk = makeBookkeeping()
    bk.assignments.set(0, 'AAL1')
    bk.callsignToSlot.set('AAL1', 0)
    bk.urls.set(0, './b738.glb')
    beginSlotLoad(0, './a320.glb', true, bk)
    releasePoolSlot(0, 'AAL1', bk)

    expect(choosePoolSlot(bk.available, bk.urls, './a320.glb')).toBe(0)
    expect(bk.urls.get(0)).toBe('./a320.glb')
    expect(bk.fsltl.get(0)).toBe(true)
    expect(bk.loading.has(0)).toBe(true)
    expect(slotNeedsLoad(bk.urls.get(0), './a320.glb', bk.loading.has(0))).toBe(false)
  })

  it('restores a failed load to the model and FSLTL entry the slot had before', () => {
    const bk = makeBookkeeping()
    bk.urls.set(0, './a320.glb')
    bk.fsltl.set(0, true)
    bk.urls.set(1, './a320.glb')

    const previousFsltl = beginSlotLoad(0, './b738.glb', false, bk)
    const previousPlain = beginSlotLoad(1, './b738.glb', true, bk)
    expect(bk.loading.has(0)).toBe(true)

    restoreSlotAfterFailedLoad(0, previousFsltl, './b738.glb', bk)
    restoreSlotAfterFailedLoad(1, previousPlain, './b738.glb', bk)

    expect(bk.urls.get(0)).toBe('./a320.glb')
    expect(bk.fsltl.get(0)).toBe(true)
    expect(bk.loading.has(0)).toBe(false)
    expect(bk.urls.get(1)).toBe('./a320.glb')
    expect(bk.fsltl.has(1)).toBe(false)
    expect(bk.loading.has(1)).toBe(false)
  })

  it('leaves an emptied slot URL empty when a load fails after an event', () => {
    const bk = makeBookkeeping()
    bk.assignments.set(0, 'AAL1')
    bk.callsignToSlot.set('AAL1', 0)
    bk.urls.set(0, './a320.glb')
    bk.fsltl.set(0, true)
    const previous = beginSlotLoad(0, './b738.glb', false, bk)

    // The pool-wide events empty every slot URL while the load runs
    for (const slot of bk.urls.keys()) bk.urls.set(slot, '')

    restoreSlotAfterFailedLoad(0, previous, './b738.glb', bk)

    expect(bk.urls.get(0)).toBe('')
    expect(bk.fsltl.get(0)).toBe(true)
    expect(bk.loading.has(0)).toBe(false)
  })
})

function deferred<T>() {
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((_resolve, rejectPromise) => {
    reject = rejectPromise
  })
  return { promise, reject }
}

function fakePoolRefs(): ModelPoolRefs {
  const imageBasedLighting = { imageBasedLightingFactor: { x: 1, y: 1 } }
  const look = { color: undefined, colorBlendAmount: 0, lightColor: undefined, imageBasedLighting }
  const model = { ready: true, show: false, modelMatrix: {}, ...look }
  return {
    modelPool: { current: new Map<number, Cesium.Model>([[0, model as unknown as Cesium.Model]]) },
    modelPoolAssignments: { current: new Map<number, string | null>([[0, null]]) },
    modelPoolUrls: { current: new Map<number, string>([[0, './b738.glb']]) },
    modelPoolIsFsltl: { current: new Map<number, boolean>() },
    modelPoolLoading: { current: new Set<number>() },
    modelPoolReady: { current: true },
  }
}

function fakeViewer(): Cesium.Viewer {
  return {
    isDestroyed: () => hookState.destroyed,
    scene: {
      preRender: {
        addEventListener: (listener: () => void) => {
          hookState.preRender = listener
          return () => {}
        },
      },
      primitives: { add: () => {}, remove: () => {} },
    },
    camera: { positionCartographic: { latitude: 0, longitude: 0 } },
  } as unknown as Cesium.Viewer
}

function fakeAircraft(): InterpolatedAircraftState {
  return {
    callsign: 'AAL1',
    aircraftType: 'B738',
    interpolatedLatitude: 0,
    interpolatedLongitude: 0,
    interpolatedAltitude: 1000,
    interpolatedHeading: 0,
    interpolatedPitch: 0,
    interpolatedRoll: 0,
    verticalRate: 0,
    timestamp: 0,
    inContact: false,
  } as unknown as InterpolatedAircraftState
}

describe('useAircraftModels failed load', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    hookState.fromGltfAsync.mockReset()
    hookState.keepSkyAboveEllipsoid.mockReset()
    hookState.destroyed = false
    hookState.preRender = undefined
    hookState.modelUrl = './a320.glb'
  })

  it('counts no load for an aircraft whose model is still being converted and has no address yet', () => {
    hookState.modelUrl = ''
    vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} })
    useAircraftModels(fakeViewer(), fakePoolRefs(), new Map([['AAL1', fakeAircraft()]]), '3d', null, 0, null, DAY)
    hookState.preRender?.()
    expect(aircraftModelLoads.count()).toBe(0)
  })

  it('tells whether the pool is there, asks for no model before, and tells of a load asked for again', async () => {
    hookState.fromGltfAsync.mockRejectedValue(new Error('load failed'))
    vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} })
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const refs = fakePoolRefs()
    refs.modelPoolReady.current = false
    const viewer = fakeViewer()
    const add = vi.spyOn(viewer.scene.primitives, 'add')
    useAircraftModels(viewer, refs, new Map([['AAL1', fakeAircraft()]]), '3d', null, 0, null, DAY)
    hookState.preRender?.()
    expect([isAircraftModelPoolReady(), aircraftModelLoads.count()]).toEqual([false, 0])

    refs.modelPoolReady.current = true
    hookState.preRender?.()
    expect(isAircraftModelPoolReady()).toBe(true)
    await new Promise((resolve) => setTimeout(resolve, 0))
    hookState.preRender?.()
    expect(aircraftModelLoads.count()).toBe(0)
    expect(aircraftModelLoads.retries().sort()).toEqual(['ground ./a320.glb', 'model ./a320.glb'])

    // The next load comes through, so that the files count as any other again.
    const loaded = { update: () => {}, ready: true, show: false }
    hookState.fromGltfAsync.mockResolvedValue(loaded)
    await new Promise((resolve) => setTimeout(resolve, 0))
    hookState.preRender?.()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(aircraftModelLoads.retries()).toEqual([])
    // The sky light is set up on the new model before the scene draws it.
    expect(hookState.keepSkyAboveEllipsoid).toHaveBeenCalledExactlyOnceWith(loaded)
    expect(add).toHaveBeenCalledExactlyOnceWith(loaded)
    expect(hookState.keepSkyAboveEllipsoid.mock.invocationCallOrder[0]).toBeLessThan(add.mock.invocationCallOrder[0])
  })

  it('leaves the bookkeeping as it is when a load fails after its viewer was destroyed', async () => {
    const load = deferred<Cesium.Model>()
    hookState.fromGltfAsync.mockReturnValue(load.promise)
    vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} })
    const refs = fakePoolRefs()

    useAircraftModels(fakeViewer(), refs, new Map([['AAL1', fakeAircraft()]]), '3d', null, 0, null, DAY)
    hookState.preRender?.()

    expect(refs.modelPoolUrls.current.get(0)).toBe('./a320.glb')
    expect(refs.modelPoolIsFsltl.current.get(0)).toBe(false)
    expect(refs.modelPoolLoading.current.has(0)).toBe(true)
    await new Promise((resolve) => setTimeout(resolve, 0))
    // The ground data has come to its end, the model has not.
    expect(aircraftModelLoads.count()).toBe(1)

    hookState.destroyed = true
    load.reject(new Error('load failed'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(aircraftModelLoads.count()).toBe(0)

    expect(refs.modelPoolUrls.current.get(0)).toBe('./a320.glb')
    expect(refs.modelPoolIsFsltl.current.get(0)).toBe(false)
    expect(refs.modelPoolLoading.current.has(0)).toBe(true)
  })
})

describe('the takeoff signals of a converted aircraft', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    hookState.modelUrl = './a320.glb'
    hookState.isConverted = false
  })

  it('reach the surfaces with the runways of the airport, once they are loaded and known', () => {
    vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} })
    hookState.modelUrl = './b738.glb'
    hookState.isConverted = true
    const rolling = { inContact: true, track: 90, interpolatedGroundspeed: 65, displayTime: 1500 }
    const aircraft = { ...fakeAircraft(), ...rolling }
    useAircraftModels(fakeViewer(), fakePoolRefs(), new Map([['AAL1', aircraft]]), '3d', null, 0, null, DAY)
    const drawnWith = (airportIcao: string | null) => {
      hookState.airportIcao = airportIcao
      hookState.preRender?.()
      return hookState.updateSurfaceAnimation.mock.lastCall
    }
    const trend = { ktsPerS: 3, isSparse: false, fromKts: 60, toKts: 69 }

    expect(drawnWith('HERE')).toEqual(['AAL1', { trend, onRunway: 'unknown' }])
    hookState.areRunwaysLoaded = true
    expect(drawnWith('HERE')).toEqual(['AAL1', { trend, onRunway: 'yes' }])
    expect(drawnWith('AWAY')).toEqual(['AAL1', { trend, onRunway: 'no' }])
    expect(drawnWith('NONE')).toEqual(['AAL1', { trend, onRunway: 'unknown' }])
    expect(drawnWith('HERE')).toEqual(['AAL1', { trend, onRunway: 'yes' }])
    expect(drawnWith(null)).toEqual(['AAL1', { trend, onRunway: 'unknown' }])
    expect(hookState.loadRunways).toHaveBeenCalledOnce()
  })
})

describe('drawnPlacement', () => {
  const MATCH: ModelPlacement = { rotationOffset: 180, scale: { x: 1.3, y: 1.7, z: 1.5 } }
  const LIVERY: ModelPlacement = { rotationOffset: 180, scale: { x: 0.9, y: 0.8, z: 0.85 } }

  it("draws the first model at the pool's placement while the match is being converted", () => {
    const drawn = drawnPlacement({ wanted: MATCH, wantedUrl: '', slotUrl: './b738.glb', loading: false, recorded: undefined })
    expect(drawn).toEqual(POOL_START_PLACEMENT)
  })

  it("draws the first model at the pool's placement while the match loads", () => {
    const drawn = drawnPlacement({ wanted: MATCH, wantedUrl: './a.glb', slotUrl: './a.glb', loading: true, recorded: undefined })
    expect(drawn).toEqual(POOL_START_PLACEMENT)
  })

  it("draws the first model at the pool's placement after the match failed to load", () => {
    const drawn = drawnPlacement({ wanted: MATCH, wantedUrl: './a.glb', slotUrl: './b738.glb', loading: false, recorded: undefined })
    expect(drawn).toEqual(POOL_START_PLACEMENT)
  })

  it('draws a livery left from another aircraft as it was loaded while the match is being converted', () => {
    const drawn = drawnPlacement({ wanted: MATCH, wantedUrl: '', slotUrl: './old.glb', loading: false, recorded: LIVERY })
    expect(drawn).toEqual(LIVERY)
  })

  it('draws a livery left from another aircraft as it was loaded while a built-in model loads', () => {
    const wanted = POOL_START_PLACEMENT
    const drawn = drawnPlacement({ wanted, wantedUrl: './a320.glb', slotUrl: './a320.glb', loading: true, recorded: LIVERY })
    expect(drawn).toEqual(LIVERY)
  })

  it("takes the wanted placement once the slot holds that model, whatever another aircraft's load recorded", () => {
    const drawn = drawnPlacement({ wanted: MATCH, wantedUrl: './a.glb', slotUrl: './a.glb', loading: false, recorded: LIVERY })
    expect(drawn).toEqual(MATCH)
  })
})
