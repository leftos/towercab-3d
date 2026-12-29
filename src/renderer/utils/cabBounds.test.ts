import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The hook is driven without a DOM: react's hooks are replaced by a minimal renderer that keeps refs
 * and effect deps by call order.
 */
const hookState = vi.hoisted(() => {
  type Slot = { deps?: unknown[]; cleanup?: (() => void) | undefined; ref?: { current: unknown } }
  const slots: Slot[] = []
  const pending: Array<() => void> = []
  let index = 0
  return {
    pending,
    begin() {
      index = 0
    },
    next(): Slot {
      if (!slots[index]) slots[index] = {}
      return slots[index++]
    },
    unmount() {
      for (const slot of slots) slot.cleanup?.()
      slots.length = 0
      pending.length = 0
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
      const isSame =
        deps && slot.deps?.length === deps.length && deps.every((value, i) => Object.is(value, slot.deps?.[i]))
      if (isSame) return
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

vi.mock('@/services/GeoidService', () => ({
  geoidService: { mslToEllipsoidal: (_lat: number, _lon: number, msl: number) => msl },
}))
vi.mock('@/utils/tauriApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/tauriApi')>()),
  convertToAssetUrlSync: (url: string) => `asset:${url}`,
}))
vi.mock('@/stores/globalSettingsStore', () => ({
  useGlobalSettingsStore: { getState: () => ({ disabledMods: [], airports: { recentAirports: [] } }) },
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

import { DropAxes, placeCab } from '@/hooks/useCesiumPrecipitation'
import { type UseSceneryModelsOptions, useSceneryModels } from '@/hooks/useSceneryModels'
import { useAirportStore } from '@/stores/airportStore'
import type { LoadedScenery } from '@/types/mod'
import { cabBoundsOf, cabMiddle, setCabBounds } from '@/utils/cabBounds'
import { getTowerPosition } from '@/utils/towerHeight'

const UP = new Cesium.Cartesian3(0, 0, 1)
const VIEWPOINT = new Cesium.Cartesian3(100, 200, 300)

/** A cab's sphere with its middle at an offset from the viewpoint, metres */
function sphere(east: number, north: number, up: number, radius: number): Cesium.BoundingSphere {
  const center = Cesium.Cartesian3.add(VIEWPOINT, new Cesium.Cartesian3(east, north, up), new Cesium.Cartesian3())
  return new Cesium.BoundingSphere(center, radius)
}

const fakeKey = () => ({}) as Cesium.Viewer

describe('cabMiddle', () => {
  const middle = (bounds: Cesium.BoundingSphere | null) => cabMiddle(VIEWPOINT, UP, bounds, new Cesium.Cartesian3())

  it('is the viewpoint without a cab', () => {
    expect(middle(null)).toEqual(VIEWPOINT)
  })

  it('is level with the viewpoint, under or over the middle of the cab', () => {
    expect(middle(sphere(2.2, 0, -0.9, 6.4))).toEqual(new Cesium.Cartesian3(102.2, 200, 300))
  })

  it.each([2.2, 2.49])('follows a middle %d m beside the viewpoint', (east) => {
    expect(middle(sphere(east, 0, 0, 6.4)).x).toBeCloseTo(VIEWPOINT.x + east, 6)
  })

  it('is the viewpoint for a middle 2.6 m beside it, farther off than a cab reaches', () => {
    expect(middle(sphere(2.6, 0, 0, 6.4))).toEqual(VIEWPOINT)
  })

  it('is the viewpoint for a cab straight above it', () => {
    expect(middle(sphere(0, 0, 3, 8))).toEqual(VIEWPOINT)
  })

  it('is the viewpoint when the viewpoint is away from the cab', () => {
    expect(middle(sphere(40, 0, 0, 6.4))).toEqual(VIEWPOINT)
  })
})

describe('the cab bounds of a viewer', () => {
  it('keeps the two viewers apart, and null clears one', () => {
    const main = fakeKey()
    const inset = fakeKey()
    setCabBounds(main, sphere(0, 0, 0, 5))
    setCabBounds(inset, sphere(1, 0, 0, 6))
    expect(cabBoundsOf(main)?.radius).toBe(5)
    expect(cabBoundsOf(inset)?.radius).toBe(6)
    setCabBounds(main, null)
    expect(cabBoundsOf(main)).toBeNull()
    expect(cabBoundsOf(inset)?.radius).toBe(6)
  })

  it('holds a copy of the sphere', () => {
    const viewer = fakeKey()
    const bounds = sphere(0, 0, 0, 5)
    setCabBounds(viewer, bounds)
    bounds.radius = 9
    bounds.center.x += 1
    expect(cabBoundsOf(viewer)?.radius).toBe(5)
    expect(cabBoundsOf(viewer)?.center).toEqual(VIEWPOINT)
  })
})

describe('placeCab at a tower', () => {
  const airport = { icao: 'KSFO', lat: 37.6213, lon: -122.379, elevation: 13 }

  beforeEach(() => {
    useAirportStore.setState({ currentAirport: airport as never, towerHeight: 60, customTowerPosition: null })
  })

  afterEach(() => {
    useAirportStore.setState({ currentAirport: null })
  })

  /** A viewer whose camera and cab are placed in metres east and up of the tower viewpoint */
  function towerViewer() {
    const { longitude, latitude, height } = getTowerPosition(airport as never, 60)
    const viewpoint = Cesium.Cartesian3.fromDegrees(longitude, latitude, height)
    const enuToFixed = Cesium.Transforms.eastNorthUpToFixedFrame(viewpoint)
    const inWorld = (east: number, up: number) =>
      Cesium.Matrix4.multiplyByPoint(enuToFixed, new Cesium.Cartesian3(east, 0, up), new Cesium.Cartesian3())
    const camera = { positionWC: viewpoint }
    const viewer = { camera } as unknown as Cesium.Viewer
    const axes = new DropAxes()
    return {
      setCab(east: number, up: number, radius: number) {
        setCabBounds(viewer, new Cesium.BoundingSphere(inWorld(east, up), radius))
      },
      removeCab() {
        setCabBounds(viewer, null)
      },
      frame(east: number) {
        camera.positionWC = inWorld(east, 0)
        const cameraEnu = new Cesium.Cartesian3()
        const cab = new Cesium.Cartesian4()
        placeCab(axes, viewer, cameraEnu, cab)
        return { cameraEnu, cab }
      },
    }
  }

  it.each([
    [-8.5, 1],
    [5.5, 0],
    [4, 1],
  ])('keeps the 7 m cylinder round the middle of the cab: camera %d m east, inside %d', (east, inside) => {
    const tower = towerViewer()
    tower.setCab(-2.2, 0, 8)
    const { cameraEnu, cab } = tower.frame(east)
    expect(cab).toMatchObject({ x: 7, y: 6, z: 5, w: inside })
    expect(cameraEnu.x).toBeCloseTo(east + 2.2, 6)
  })

  it('stays at the viewpoint in a model that holds much more than the room', () => {
    const tower = towerViewer()
    tower.setCab(-12, 0, 20)
    const { cameraEnu, cab } = tower.frame(0)
    expect(cab.w).toBe(1)
    expect(Cesium.Cartesian3.equalsEpsilon(cameraEnu, Cesium.Cartesian3.ZERO, 0, 1e-6)).toBe(true)
  })

  it('changes nothing for a cab whose middle is under the viewpoint', () => {
    const bare = towerViewer().frame(6.5)
    const tower = towerViewer()
    tower.setCab(0, -1, 8.1)
    const { cameraEnu, cab } = tower.frame(6.5)
    expect(cab).toEqual(bare.cab)
    expect(Cesium.Cartesian3.equalsEpsilon(cameraEnu, bare.cameraEnu, 0, 1e-6)).toBe(true)
  })

  it('writes the axes when the cab gets ready and when it goes, and not in between', () => {
    const tower = towerViewer()
    tower.frame(0)
    const writes = vi.spyOn(Cesium.Transforms, 'eastNorthUpToFixedFrame')
    const written = () => {
      const { length } = writes.mock.calls
      writes.mockClear()
      return length
    }
    const frameWrites = () => {
      tower.frame(0)
      return written()
    }
    tower.setCab(-2.2, 0, 8)
    expect([frameWrites(), frameWrites()]).toEqual([1, 0])
    tower.removeCab()
    expect([frameWrites(), frameWrites()]).toEqual([1, 0])
    writes.mockRestore()
  })
})

const CAB_BOUNDS = new Cesium.BoundingSphere(new Cesium.Cartesian3(1000, 0, 0), 5)

function fakeModel() {
  return {
    show: true,
    ready: false,
    imageBasedLighting: { imageBasedLightingFactor: new Cesium.Cartesian2(1, 1) },
    environmentMapManager: { sphericalHarmonicCoefficients: undefined },
    /** Cesium throws when this is read before the model is ready. */
    get boundingSphere(): Cesium.BoundingSphere {
      if (!this.ready) throw new Error('The model is not loaded')
      return CAB_BOUNDS
    },
    getNode: () => undefined,
    destroy: vi.fn(),
    isDestroyed: () => false,
    readyEvent: new Cesium.Event(),
    errorEvent: new Cesium.Event(),
  }
}

function fakeViewer() {
  return {
    terrainProvider: {},
    isDestroyed: () => false,
    camera: { positionWC: new Cesium.Cartesian3(1040, 0, 0) },
    scene: {
      primitives: { add: vi.fn(), remove: vi.fn() },
      globe: { getHeight: vi.fn(() => undefined), terrainProviderChanged: new Cesium.Event() },
      light: { color: new Cesium.Color(1, 1, 1, 1), intensity: 2 },
      preRender: new Cesium.Event(),
      postRender: new Cesium.Event(),
      postUpdate: new Cesium.Event(),
      requestRender: vi.fn(),
    },
  }
}

const CAB_SCENERY: LoadedScenery = {
  icao: 'KSFO',
  modId: 'mods/scenery/ksfo',
  official: false,
  models: [
    {
      id: 'cab',
      modId: 'mods/scenery/ksfo',
      key: 'mods/scenery/ksfo/cab',
      isTower: false,
      isCab: true,
      modelUrl: 'cab.glb',
      lat: 37.6,
      lon: -122.3,
      height: 2,
      rotation: 40,
      scale: 1,
      replacesKeys: [],
    },
  ],
  cameraPosition: null,
  groundPlace: null,
  removesKeys: [],
}

/** Renders the hook, then runs the effects whose deps changed */
function render(viewer: Cesium.Viewer, scenery: LoadedScenery | null) {
  const options: UseSceneryModelsOptions = {
    scenery,
    buildings: 'all',
    fieldElevationFt: 13,
    buildingsTileset: null,
    sunElevation: 30,
    lightingEnabled: true,
    nightDarkeningEnabled: false,
    nightDarkeningIntensity: 0.7,
    castShadows: true,
    cabFromOutside: false,
    positionedCab: null,
  }
  hookState.begin()
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer above, one render per call
  useSceneryModels(viewer, options)
  for (const run of hookState.pending.splice(0)) run()
}

describe('the cab bounds the scenery sets', () => {
  const viewer = fakeViewer()
  const key = viewer as unknown as Cesium.Viewer

  afterEach(() => {
    hookState.unmount()
  })

  it('holds the ready cab’s sphere from a frame on, and none once the scenery goes', async () => {
    const model = fakeModel()
    cesiumFakes.fromGltfAsync.mockResolvedValue(model)
    cesiumFakes.sampleTerrainMostDetailed.mockResolvedValue([{ height: 5 }])
    render(key, CAB_SCENERY)
    for (let i = 0; i < 10; i++) await Promise.resolve()

    viewer.scene.preRender.raiseEvent()
    expect(cabBoundsOf(key)).toBeNull()

    model.ready = true
    model.readyEvent.raiseEvent(model)
    viewer.scene.preRender.raiseEvent()
    expect(cabBoundsOf(key)).toEqual(CAB_BOUNDS)

    render(key, null)
    expect(cabBoundsOf(key)).toBeNull()
  })
})
