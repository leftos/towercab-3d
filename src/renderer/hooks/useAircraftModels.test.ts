import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Drives the hook without a DOM: it is rendered once, its effects run at once and every frame is a call of `frame.draw`.
const frame = vi.hoisted(() => ({ draw: () => {} }))
const wanted = vi.hoisted(() => ({ modelUrl: './b738.glb' }))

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
    getModelInfo: () => ({ modelUrl: wanted.modelUrl, scale: { x: 1, y: 1, z: 1 }, rotationOffset: 0, isFsltl: false }),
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
    filteredAircraft: interpolatedAircraft,
  }),
}))
vi.mock('@/hooks/useInsetStoreSync', () => ({ isInsetContext: () => false }))
vi.mock('@/hooks/useSharedWorkerConsumer', () => ({ getModelInfoForCallsign: () => null, insetLog: () => {} }))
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
  getModelGroundData: () => ({ gearUpMinY: 0, gearDownMinY: 0 }),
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
  timestamp: 0,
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
  useAircraftModels(viewer, poolOf(model), new Map([['AAL1', AIRCRAFT]]), viewMode, null, 0, null, light)
  frame.draw()
  return { model, scene }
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
