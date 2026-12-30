import * as Cesium from 'cesium'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useBuildingSky } from '@/hooks/useBuildingSky'

// Run the hook's effect at once and keep its cleanup: the repo has no React renderer for tests.
const cleanups = vi.hoisted(() => [] as Array<() => void>)
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useEffect: (effect: () => unknown) => {
    const cleanup = effect()
    if (typeof cleanup === 'function') cleanups.push(cleanup as () => void)
  },
}))

const KSFO = { lat: 37.619, lon: -122.375, elevation: 13 }
const KLAX = { lat: 33.942, lon: -118.408, elevation: 125 }

function groundAt(airport: { lat: number; lon: number; elevation: number }): Cesium.Cartesian3 {
  return Cesium.Cartesian3.fromDegrees(airport.lon, airport.lat, airport.elevation * 0.3048)
}

interface FakeViewer {
  viewer: Cesium.Viewer
  /** The camera's move-end event, which CesiumJS raises only once the camera stands still */
  moveEnd: Cesium.Event
  postRender: Cesium.Event
  /** Puts the camera 500 m above a place and renders a frame, the camera still moving */
  flyTo: (lat: number, lon: number) => void
  destroy: () => void
}

function fakeViewer(lat = 40, lon = -100): FakeViewer {
  const moveEnd = new Cesium.Event()
  const postRender = new Cesium.Event()
  const camera = { moveEnd, positionWC: Cesium.Cartesian3.fromDegrees(lon, lat, 500) }
  let destroyed = false
  return {
    viewer: { camera, scene: { postRender }, isDestroyed: () => destroyed } as unknown as Cesium.Viewer,
    moveEnd,
    postRender,
    flyTo: (toLat, toLon) => {
      // CesiumJS updates the one positionWC object in place
      Cesium.Cartesian3.fromDegrees(toLon, toLat, 500, Cesium.Ellipsoid.WGS84, camera.positionWC)
      postRender.raiseEvent()
    },
    destroy: () => {
      destroyed = true
    },
  }
}

interface FakeTileset {
  tileset: Cesium.Cesium3DTileset
  position: () => Cesium.Cartesian3 | undefined
  frame: () => Cesium.Matrix4
  destroy: () => void
}

function fakeTileset(): FakeTileset {
  const manager = new Cesium.DynamicEnvironmentMapManager()
  let destroyed = false
  const tileset = {
    environmentMapManager: manager,
    _initialClippingPlanesOriginMatrix: Cesium.Matrix4.clone(Cesium.Matrix4.IDENTITY),
    isDestroyed: () => destroyed,
  }
  return {
    tileset: tileset as unknown as Cesium.Cesium3DTileset,
    position: () => manager.position,
    frame: () => tileset._initialClippingPlanesOriginMatrix,
    destroy: () => {
      destroyed = true
    },
  }
}

function expectSkyAt(fake: FakeTileset, place: Cesium.Cartesian3): void {
  const position = fake.position()
  expect(position && Cesium.Cartesian3.distance(position, place)).toBeLessThan(0.001)
  const frame = Cesium.Transforms.eastNorthUpToFixedFrame(place)
  expect(Cesium.Matrix4.equalsEpsilon(fake.frame(), frame, Cesium.Math.EPSILON9)).toBe(true)
}

/** The ground 500 m below the fake camera at a place. */
function below(lat: number, lon: number): Cesium.Cartesian3 {
  return Cesium.Cartesian3.fromDegrees(lon, lat, 0)
}

beforeEach(() => {
  cleanups.length = 0
})

describe('useBuildingSky', () => {
  it("holds the sky at the chosen airport's ground, its elevation read as feet", () => {
    const sky = fakeTileset()

    useBuildingSky(fakeViewer().viewer, sky.tileset, KSFO)

    expectSkyAt(sky, groundAt(KSFO))
  })

  it('moves the sky and the frame when the airport changes', () => {
    const { viewer } = fakeViewer()
    const sky = fakeTileset()
    useBuildingSky(viewer, sky.tileset, KSFO)

    useBuildingSky(viewer, sky.tileset, KLAX)

    expectSkyAt(sky, groundAt(KLAX))
  })

  it("takes the camera's place when the airport is cleared", () => {
    const { viewer } = fakeViewer(40, -100)
    const sky = fakeTileset()
    useBuildingSky(viewer, sky.tileset, KSFO)

    useBuildingSky(viewer, sky.tileset, null)

    expectSkyAt(sky, below(40, -100))
  })

  it('without an airport stays put when the camera moves 10 km and moves when it is 60 km away', () => {
    const fake = fakeViewer(40, -100)
    const sky = fakeTileset()
    useBuildingSky(fake.viewer, sky.tileset, null)

    fake.flyTo(40.09, -100)
    expectSkyAt(sky, below(40, -100))

    fake.flyTo(40.54, -100)
    expectSkyAt(sky, below(40.54, -100))
  })

  it('follows a camera that passes 50 km over rendered frames without ever stopping', () => {
    const fake = fakeViewer(40, -100)
    const sky = fakeTileset()
    useBuildingSky(fake.viewer, sky.tileset, null)

    // About 5.6 km a frame: the tenth passes 50 km.
    for (let frame = 1; frame <= 9; frame++) fake.flyTo(40 + frame * 0.05, -100)
    expectSkyAt(sky, below(40, -100))

    fake.flyTo(40.5, -100)

    expectSkyAt(sky, below(40.5, -100))
    expect(fake.moveEnd.numberOfListeners).toBe(0)
  })

  it('stops following the camera when cleaned up', () => {
    const fake = fakeViewer(40, -100)
    const sky = fakeTileset()
    useBuildingSky(fake.viewer, sky.tileset, null)
    expect(fake.postRender.numberOfListeners).toBe(1)

    for (const cleanup of cleanups) cleanup()
    fake.flyTo(45, -100)

    expect(fake.postRender.numberOfListeners).toBe(0)
    expectSkyAt(sky, below(40, -100))
  })

  it('holds the sky of a tileset that loads after the airport', () => {
    const { viewer } = fakeViewer()
    useBuildingSky(viewer, null, KSFO)
    const sky = fakeTileset()

    useBuildingSky(viewer, sky.tileset, KSFO)

    expectSkyAt(sky, groundAt(KSFO))
  })

  it('holds the sky of a tileset that replaces another', () => {
    const { viewer } = fakeViewer()
    useBuildingSky(viewer, fakeTileset().tileset, KSFO)
    const replacement = fakeTileset()

    useBuildingSky(viewer, replacement.tileset, KSFO)

    expectSkyAt(replacement, groundAt(KSFO))
  })

  it('does nothing with a destroyed tileset or viewer', () => {
    const gone = fakeViewer()
    gone.destroy()
    const sky = fakeTileset()
    useBuildingSky(gone.viewer, sky.tileset, KSFO)
    expect(sky.position()).toBeUndefined()

    const dead = fakeTileset()
    dead.destroy()
    useBuildingSky(fakeViewer().viewer, dead.tileset, KSFO)
    expect(dead.position()).toBeUndefined()
  })

  it.each(['tileset', 'viewer'] as const)('ignores a camera move after the %s is destroyed', (destroyed) => {
    const fake = fakeViewer(40, -100)
    const sky = fakeTileset()
    useBuildingSky(fake.viewer, sky.tileset, null)

    if (destroyed === 'tileset') sky.destroy()
    else fake.destroy()

    expect(() => fake.flyTo(45, -100)).not.toThrow()
    expectSkyAt(sky, below(40, -100))
  })
})
