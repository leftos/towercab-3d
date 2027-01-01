import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Drives the hook without a DOM: it is rendered once, its effects run at once and every frame is a call of `frame.draw`.
const frame = vi.hoisted(() => ({ draw: () => {} }))
const wanted = vi.hoisted(() => ({ modelUrl: './b738.glb', rotationOffset: 0, scale: { x: 1, y: 1, z: 1 } }))
/** The lowest point of every model, gear up or down, in model space. */
const ground = vi.hoisted(() => ({ minY: 0 }))
/** The callsigns render culling leaves out of a frame. */
const culled = vi.hoisted(() => new Set<string>())

/** Whether the hook runs in an inset, and what the main window has broadcast to it. */
const inset = vi.hoisted(() => ({
  isInset: false,
  broadcast: null as null | { modelUrl: string; scale: number[]; rotationOffset: number; isFsltl: boolean },
}))

vi.mock('react', () => ({
  useRef: <T>(initial: T) => ({ current: initial }),
  useCallback: <T>(callback: T) => callback,
  useEffect: (effect: () => unknown) => {
    effect()
  },
}))
vi.mock('@/services/AircraftDimensionsService', () => ({
  aircraftDimensionsService: { getDimensions: () => null },
}))
vi.mock('@/services/AircraftModelService', () => ({
  aircraftModelService: {
    getModelInfo: () => ({ ...wanted, isFsltl: false }),
  },
}))
vi.mock('@/services/MSFSModelConversionService', () => ({
  MSFSModelConversionService: { setCameraPosition: () => {} },
}))
vi.mock('@/services/SettingsSharedWorkerService', () => ({
  settingsSharedWorkerService: { broadcastModelInfo: () => {} },
}))
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: (selector: (state: { graphics: object }) => unknown) => selector({ graphics: {} }),
}))
vi.mock('@/utils/environmentMap', () => ({
  keepSkyAboveEllipsoid: () => {},
  neutralEnvironmentMapOptions: () => ({}),
}))
vi.mock('@/hooks/useRenderCulling', () => ({
  filterAircraftForRendering: ({ interpolatedAircraft }: { interpolatedAircraft: Map<string, unknown> }) => ({
    filteredAircraft: new Map([...interpolatedAircraft].filter(([callsign]) => !culled.has(callsign))),
  }),
}))
vi.mock('@/hooks/useInsetStoreSync', () => ({ isInsetContext: () => inset.isInset }))
vi.mock('@/hooks/useSharedWorkerConsumer', () => ({
  getModelInfoForCallsign: () => inset.broadcast,
  insetLog: () => {},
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
  getModelGroundData: () => ({ gearUpMinY: ground.minY, gearDownMinY: ground.minY }),
  parseGroundDataFromUrl: async () => null,
}))

import { useAircraftModels } from '@/hooks/useAircraftModels'
import type { ModelPoolRefs } from '@/hooks/useCesiumViewer'
import type { ViewMode } from '@/types'
import type { InterpolatedAircraftState } from '@/types/vatsim'
import { hdrFactor, type OutsideLight } from '@/utils/naturalLight'

const DAY: OutsideLight = { sunHeight: null, cloudCover: 0, nightFloor: 0.16 }
const DUSK: OutsideLight = { sunHeight: -6, cloudCover: 0, nightFloor: 0.16 }

/** The ground's share of its linear light at DUSK, and the display code of that share. */
const DUSK_SHARE = 0.263164
const DUSK_CODE = 1.055 * DUSK_SHARE ** (1 / 2.4) - 0.055
/** What an unlit model takes at DUSK with HDR: the factor the ground itself takes. */
const DUSK_UNLIT_SHARE = hdrFactor(DUSK_SHARE)

function fakeModel() {
  return {
    ready: true,
    show: false,
    modelMatrix: Cesium.Matrix4.clone(Cesium.Matrix4.IDENTITY),
    color: Cesium.Color.clone(Cesium.Color.WHITE),
    colorBlendAmount: 0,
    lightColor: undefined,
    imageBasedLighting: new Cesium.ImageBasedLighting(),
    update: () => {},
  }
}

function poolOf(model: ReturnType<typeof fakeModel>): ModelPoolRefs {
  return {
    modelPool: { current: new Map([[0, model as unknown as Cesium.Model]]) },
    modelPoolAssignments: { current: new Map([[0, null]]) },
    modelPoolUrls: { current: new Map([[0, './b738.glb']]) },
    modelPoolIsFsltl: { current: new Map() },
    modelPoolLoading: { current: new Set() },
    modelPoolReady: { current: true },
  }
}

const AIRCRAFT = {
  callsign: 'AAL1',
  aircraftType: 'B738',
  interpolatedLatitude: 37,
  interpolatedLongitude: -122,
  interpolatedAltitude: 10,
  interpolatedHeading: 0,
  interpolatedPitch: 0,
  interpolatedRoll: 0,
  verticalRate: 0,
  timestamp: 9000,
  displayTime: 4000,
  inContact: true,
} as unknown as InterpolatedAircraftState

/** Renders the hook once with one aircraft and draws the first frame. */
function useOneAircraft(viewMode: ViewMode, light: OutsideLight, highDynamicRange: boolean) {
  const preRender = {
    addEventListener: (listener: () => void) => {
      frame.draw = listener
      return () => {}
    },
  }
  const scene = { highDynamicRange, preRender, primitives: { add: () => {}, remove: () => {} } }
  const camera = { positionCartographic: new Cesium.Cartographic() }
  const viewer = { isDestroyed: () => false, scene, camera } as unknown as Cesium.Viewer
  const model = fakeModel()
  const aircraft = new Map([['AAL1', AIRCRAFT]])
  const drawn = useAircraftModels(viewer, poolOf(model), aircraft, viewMode, null, 0, null, light)
  frame.draw()
  return { model, scene, drawn, aircraft }
}

const channels = ({ color }: { color: Cesium.Color }) => [color.red, color.green, color.blue]

describe('the colour CesiumJS mixes into an aircraft', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} })
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it.each([
    ['a display code without HDR', false, DUSK_CODE],
    ['linear light with HDR', true, DUSK_SHARE],
  ])('darkens at dusk as %s', (_case, hdr, share) => {
    const white = channels(useOneAircraft('topdown', DUSK, hdr).model)
    for (const channel of white) expect(channel).toBeCloseTo(share, 5)

    const day = channels(useOneAircraft('3d', DAY, hdr).model)
    const dusk = channels(useOneAircraft('3d', DUSK, hdr).model)
    day.forEach((channel, i) => {
      expect(dusk[i] / channel).toBeCloseTo(share, 5)
    })
  })

  it.each([false, true])('is untouched in the light of day, HDR %s', (hdr) => {
    const white = channels(useOneAircraft('topdown', DAY, hdr).model)
    for (const channel of white) expect(channel).toBeCloseTo(1, 12)
  })

  it('changes over in the next frame when HDR is switched, with the sun where it was', () => {
    const { model, scene } = useOneAircraft('topdown', DUSK, false)
    expect(model.color.red).toBeCloseTo(DUSK_CODE, 5)
    scene.highDynamicRange = true
    frame.draw()
    expect(model.color.red).toBeCloseTo(DUSK_SHARE, 5)
    scene.highDynamicRange = false
    frame.draw()
    expect(model.color.red).toBeCloseTo(DUSK_CODE, 5)
  })
})

const WITH_NORMALS = { meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 } }] }] }
const WITHOUT_NORMALS = { meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }] }

/** Every load asked for, each landing only when the test says so. */
function holdLoads() {
  const loads: Array<(gltf: object) => Promise<ReturnType<typeof fakeModel>>> = []
  vi.spyOn(Cesium.Model, 'fromGltfAsync').mockImplementation((options) => {
    const load = Promise.withResolvers<Cesium.Model>()
    loads.push(async (gltf) => {
      const model = fakeModel()
      options.gltfCallback?.(gltf)
      load.resolve(model as unknown as Cesium.Model)
      await load.promise
      return model
    })
    return load.promise
  })
  return loads
}

/**
 * Draws one aircraft in 3D and lands a model for it, which the next frame paints.
 *
 * @param gltf - What the model's file holds
 */
async function useLandedModel(gltf: object, light: OutsideLight, viewMode: ViewMode = '3d') {
  const loads = holdLoads()
  wanted.modelUrl = './c172.glb'
  const { model: standIn } = useOneAircraft(viewMode, light, true)
  const model = await loads[0](gltf)
  frame.draw()
  return { model, standIn, loads }
}

type Painted = { color: Cesium.Color; colorBlendAmount: number }

/**
 * @param day - The built-in model as drawn by day, taken before a load is held
 */
function expectLitPaint(day: Painted, model: Painted, share: number) {
  expect(model.colorBlendAmount).toBeCloseTo(day.colorBlendAmount, 12)
  channels(model).forEach((channel, i) => {
    expect(channel).toBeCloseTo(channels(day)[i] * share, 5)
  })
}

function expectUnlitPaint(day: Painted, model: Painted, share: number) {
  expect(model.colorBlendAmount).toBeCloseTo(1 - (1 - day.colorBlendAmount) * share, 5)
  channels(model).forEach((channel, i) => {
    expect(channel * model.colorBlendAmount).toBeCloseTo(channels(day)[i] * day.colorBlendAmount * share, 5)
  })
}

describe('a model CesiumJS draws unlit', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} })
    vi.spyOn(console, 'log').mockImplementation(() => {})
    wanted.modelUrl = './b738.glb'
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('is darkened through the colour mixed into it at night, and a model with normals is not', async () => {
    const day = useOneAircraft('3d', DAY, true).model
    const unlit = await useLandedModel(WITHOUT_NORMALS, DUSK)
    expectUnlitPaint(day, unlit.model, DUSK_UNLIT_SHARE)
    vi.restoreAllMocks()
    const lit = await useLandedModel(WITH_NORMALS, DUSK)
    expectLitPaint(day, lit.model, DUSK_SHARE)
  })

  it('takes a lit model’s share from the top down, not the ground’s factor', async () => {
    const { model } = await useLandedModel(WITHOUT_NORMALS, DUSK, 'topdown')

    expect(model.colorBlendAmount).toBe(1)
    for (const channel of channels(model)) expect(channel).toBeCloseTo(DUSK_SHARE, 5)
  })

  it.each([
    ['without', WITHOUT_NORMALS],
    ['with', WITH_NORMALS],
  ])('is painted as ever by day, %s normals', async (_case, gltf) => {
    const day = useOneAircraft('3d', DAY, true).model
    const landed = await useLandedModel(gltf, DAY)
    expectLitPaint(day, landed.model, 1)
  })

  it('goes by the lit rule from the frame a model with normals lands in its slot', async () => {
    const day = useOneAircraft('3d', DAY, true).model
    const { model: unlit, loads } = await useLandedModel(WITHOUT_NORMALS, DUSK)

    wanted.modelUrl = './a320.glb'
    frame.draw()
    expectUnlitPaint(day, unlit, DUSK_UNLIT_SHARE)

    const lit = await loads[1](WITH_NORMALS)
    frame.draw()
    expectLitPaint(day, lit, DUSK_SHARE)
  })
})

/** The compass bearing, in degrees, of a model-frame direction as the model's matrix draws it. */
function bearingOf(model: ReturnType<typeof fakeModel>, direction: Cesium.Cartesian3) {
  const position = Cesium.Matrix4.getTranslation(model.modelMatrix, new Cesium.Cartesian3())
  const toLocal = Cesium.Matrix4.inverseTransformation(
    Cesium.Transforms.eastNorthUpToFixedFrame(position),
    new Cesium.Matrix4(),
  )
  const fixed = Cesium.Matrix4.multiplyByPointAsVector(model.modelMatrix, direction, new Cesium.Cartesian3())
  const local = Cesium.Matrix4.multiplyByPointAsVector(toLocal, fixed, new Cesium.Cartesian3())
  return (Cesium.Math.toDegrees(Math.atan2(local.x, local.y)) + 360) % 360
}

/** Where the nose lies in the model frame, by the model's own rotation offset (utils/modelOrientation.ts). */
const NOSE_OF_BUILT_IN = new Cesium.Cartesian3(-1, 0, 0)
const NOSE_OF_CONVERTED = new Cesium.Cartesian3(1, 0, 0)

/** How far a bearing is from the aircraft's heading of north. */
const offNorth = (bearing: number) => Math.min(bearing, 360 - bearing)

describe('where an aircraft model is drawn', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} })
    vi.spyOn(console, 'log').mockImplementation(() => {})
    Object.assign(wanted, { modelUrl: './b738.glb', rotationOffset: 0, scale: { x: 1, y: 1, z: 1 } })
    ground.minY = 0
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('points a stand-in nose first while the match converts and loads, and the match once it lands', async () => {
    const loads = holdLoads()
    Object.assign(wanted, { modelUrl: '', rotationOffset: 180 })
    const { model: standIn } = useOneAircraft('3d', DAY, true)
    expect(offNorth(bearingOf(standIn, NOSE_OF_BUILT_IN))).toBeCloseTo(0, 5)

    wanted.modelUrl = './livery.glb'
    frame.draw()
    expect(offNorth(bearingOf(standIn, NOSE_OF_BUILT_IN))).toBeCloseTo(0, 5)

    const livery = await loads[0](WITH_NORMALS)
    frame.draw()
    expect(offNorth(bearingOf(livery, NOSE_OF_CONVERTED))).toBeCloseTo(0, 5)
  })

  it('raises a model by its lowest point times the vertical scale, z', () => {
    ground.minY = -2
    wanted.scale = { x: 2, y: 3, z: 5 }
    const { model } = useOneAircraft('3d', DAY, true)
    const position = Cesium.Matrix4.getTranslation(model.modelMatrix, new Cesium.Cartesian3())
    expect(Cesium.Cartographic.fromCartesian(position).height).toBeCloseTo(AIRCRAFT.interpolatedAltitude + 10, 3)
  })

  /** Draws a frame for an aircraft wanting a model at one uniform scale, and tells the scale the model is drawn at. */
  function drawAt(model: ReturnType<typeof fakeModel>, modelUrl: string, scale: number) {
    Object.assign(wanted, { modelUrl, scale: { x: scale, y: scale, z: scale } })
    frame.draw()
    return Cesium.Cartesian3.magnitude(
      Cesium.Matrix4.multiplyByPointAsVector(model.modelMatrix, Cesium.Cartesian3.UNIT_X, new Cesium.Cartesian3()),
    )
  }

  it('keeps the scale the first model of the pool was drawn at once it stands in', () => {
    wanted.scale = { x: 1.3, y: 1.3, z: 1.3 }
    const { model } = useOneAircraft('3d', DAY, true)

    expect(drawAt(model, './b738.glb', 1.3)).toBeCloseTo(1.3, 5)
    expect(drawAt(model, '', 1)).toBeCloseTo(1.3, 5)
  })

  it('stands a model in at the scale it was last drawn at, not the one it was loaded for', async () => {
    const loads = holdLoads()
    Object.assign(wanted, { modelUrl: './c172.glb', scale: { x: 1.3, y: 1.3, z: 1.3 } })
    useOneAircraft('3d', DAY, true)
    const landed = await loads[0](WITH_NORMALS)

    expect(drawAt(landed, './c172.glb', 1.3)).toBeCloseTo(1.3, 5)
    expect(drawAt(landed, './c172.glb', 1)).toBeCloseTo(1, 5)
    expect(drawAt(landed, '', 1.7)).toBeCloseTo(1, 5)
  })
})

describe('what the hook says it drew', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} })
    vi.spyOn(console, 'log').mockImplementation(() => {})
    Object.assign(wanted, { modelUrl: './b738.glb', rotationOffset: 0, scale: { x: 1, y: 1, z: 1 } })
    culled.clear()
  })

  afterEach(() => {
    Object.assign(wanted, { modelUrl: './b738.glb', rotationOffset: 0 })
    culled.clear()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('is the pool model under ./b738.glb, with the values of the aircraft', () => {
    const { drawn, aircraft } = useOneAircraft('3d', DAY, true)
    aircraft.set('AAL1', { ...AIRCRAFT, interpolatedHeading: 33, timestamp: 12000, displayTime: 5000 })
    frame.draw()
    expect(drawn.current.get('AAL1')).toEqual({
      url: './b738.glb',
      placement: { rotationOffset: 0, scale: { x: 1, y: 1, z: 1 } },
      latitude: 37,
      longitude: -122,
      heading: 33,
      altitudeM: 10,
      displayTime: 5000,
      isStandIn: false,
    })
  })

  it('keeps the old model, as a stand-in, until the load of the new one has landed', async () => {
    const loads = holdLoads()
    wanted.modelUrl = './c172.glb'
    wanted.rotationOffset = 180
    const { drawn } = useOneAircraft('3d', DAY, true)
    const shown = () => drawn.current.get('AAL1')
    expect(shown()).toMatchObject({ url: './b738.glb', placement: { rotationOffset: 0 }, isStandIn: true })

    await loads[0](WITH_NORMALS)
    frame.draw()
    expect(shown()).toMatchObject({ url: './c172.glb', placement: { rotationOffset: 180 }, isStandIn: false })

    Object.assign(wanted, { modelUrl: './a320.glb', rotationOffset: 90 })
    frame.draw()
    expect(shown()).toMatchObject({ url: './c172.glb', placement: { rotationOffset: 180 }, isStandIn: true })

    await loads[1](WITH_NORMALS)
    frame.draw()
    expect(shown()).toMatchObject({ url: './a320.glb', placement: { rotationOffset: 90 }, isStandIn: false })
  })

  it('keeps the old model after a failed load', async () => {
    const load = Promise.reject(new Error('no such file'))
    vi.spyOn(Cesium.Model, 'fromGltfAsync').mockReturnValue(load)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    wanted.modelUrl = './missing.glb'
    const { drawn } = useOneAircraft('3d', DAY, true)
    await load.catch(() => {})
    frame.draw()
    expect(drawn.current.get('AAL1')).toMatchObject({ url: './b738.glb', isStandIn: true })
  })

  it('is a stand-in while the wanted model has no address yet', () => {
    wanted.modelUrl = ''
    const { drawn } = useOneAircraft('3d', DAY, true)
    expect(drawn.current.get('AAL1')).toMatchObject({ url: './b738.glb', isStandIn: true })
  })

  it('uses the same object again in the next frame', () => {
    const { drawn } = useOneAircraft('3d', DAY, true)
    const first = drawn.current.get('AAL1')
    frame.draw()
    expect(drawn.current.get('AAL1')).toBe(first)
  })

  it('leaves out an aircraft that is culled or gone', () => {
    const { drawn, aircraft } = useOneAircraft('3d', DAY, true)
    culled.add('AAL1')
    frame.draw()
    expect([...drawn.current.keys()]).toEqual([])

    culled.clear()
    frame.draw()
    expect([...drawn.current.keys()]).toEqual(['AAL1'])

    aircraft.delete('AAL1')
    frame.draw()
    expect([...drawn.current.keys()]).toEqual([])
  })

  it('leaves out an aircraft with no slot', () => {
    const { drawn, aircraft } = useOneAircraft('3d', DAY, true)
    aircraft.set('AAL2', { ...AIRCRAFT, callsign: 'AAL2' })
    frame.draw()
    expect([...drawn.current.keys()]).toEqual(['AAL1'])
  })
})

describe('what an inset says it drew', () => {
  const broadcast = (modelUrl: string) => ({ modelUrl, scale: [1, 1, 1], rotationOffset: 0, isFsltl: false })

  beforeEach(() => {
    vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} })
    vi.spyOn(console, 'log').mockImplementation(() => {})
    Object.assign(inset, { isInset: true, broadcast: null })
  })

  afterEach(() => {
    Object.assign(inset, { isInset: false, broadcast: null })
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it.each([
    ['nothing broadcast', null],
    ['an empty address broadcast', broadcast('')],
  ])('is a stand-in with %s, until the address is known and its load has landed', async (_case, unknown) => {
    const loads = holdLoads()
    inset.broadcast = unknown
    const { drawn } = useOneAircraft('3d', DAY, true)
    const shown = () => drawn.current.get('AAL1')
    expect(shown()).toMatchObject({ url: './b738.glb', isStandIn: true })

    inset.broadcast = broadcast('./c172.glb')
    frame.draw()
    expect(shown()).toMatchObject({ url: './b738.glb', isStandIn: true })

    await loads[0](WITH_NORMALS)
    frame.draw()
    expect(shown()).toMatchObject({ url: './c172.glb', isStandIn: false })
  })

  it('is no stand-in once the address broadcast is ./b738.glb itself', () => {
    const { drawn } = useOneAircraft('3d', DAY, true)
    expect(drawn.current.get('AAL1')).toMatchObject({ url: './b738.glb', isStandIn: true })

    inset.broadcast = broadcast('./b738.glb')
    frame.draw()
    expect(drawn.current.get('AAL1')).toMatchObject({ url: './b738.glb', isStandIn: false })
  })
})
