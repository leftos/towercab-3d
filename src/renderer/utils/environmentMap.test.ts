import * as Cesium from 'cesium'
import { describe, expect, it, vi } from 'vitest'
import { holdSkyAt, keepSkyAboveEllipsoid, neutralEnvironmentMapOptions } from './environmentMap'

/** A colour channel as a 0-255 byte, so comparisons read in the CSS colour's own units. */
function channelByte(value: number): number {
  return Math.round(value * 255)
}

describe('neutralEnvironmentMapOptions', () => {
  it('uses a neutral grey ground colour of #6E6E6E', () => {
    const { groundColor } = neutralEnvironmentMapOptions()

    expect(channelByte(groundColor.red)).toBe(channelByte(groundColor.green))
    expect(channelByte(groundColor.green)).toBe(channelByte(groundColor.blue))
    expect(Math.abs(channelByte(groundColor.red) - 0x6e)).toBeLessThanOrEqual(1)
    expect(groundColor.alpha).toBeCloseTo(1)
  })
})

const CESIUM_VERSION = (Cesium as unknown as { VERSION?: string }).VERSION ?? '(unknown version)'
const KSFO = Cesium.Cartesian3.fromDegrees(-122.375, 37.619, 4)
const KLAX = Cesium.Cartesian3.fromDegrees(-118.408, 33.942, 38)

interface FakeSkyTileset {
  environmentMapManager: object
  _initialClippingPlanesOriginMatrix?: Cesium.Matrix4
}

/** A tileset as far as holdSkyAt reads one, with CesiumJS's own environment map manager. */
function skyTileset(): FakeSkyTileset {
  return {
    environmentMapManager: new Cesium.DynamicEnvironmentMapManager(),
    _initialClippingPlanesOriginMatrix: Cesium.Matrix4.clone(Cesium.Matrix4.IDENTITY),
  }
}

function asTileset(fake: FakeSkyTileset): Cesium.Cesium3DTileset {
  return fake as unknown as Cesium.Cesium3DTileset
}

function managerOf(fake: FakeSkyTileset): Cesium.DynamicEnvironmentMapManager {
  return fake.environmentMapManager as Cesium.DynamicEnvironmentMapManager
}

function expectSkyAt(fake: FakeSkyTileset, place: Cesium.Cartesian3): void {
  expect(managerOf(fake).position).toEqual(place)
  expect(fake._initialClippingPlanesOriginMatrix).toEqual(Cesium.Transforms.eastNorthUpToFixedFrame(place))
}

describe('holdSkyAt', () => {
  it("generates the sky at the given place and turns normals to that place's east-north-up", () => {
    const tileset = skyTileset()

    holdSkyAt(asTileset(tileset), KSFO)

    expectSkyAt(tileset, KSFO)
  })

  it('ignores the position CesiumJS writes afterwards', () => {
    const tileset = skyTileset()
    holdSkyAt(asTileset(tileset), KSFO)

    managerOf(tileset).position = new Cesium.Cartesian3(10, 20, 30)

    expectSkyAt(tileset, KSFO)
  })

  it('moves the sky and the frame on a second call', () => {
    const tileset = skyTileset()
    holdSkyAt(asTileset(tileset), KSFO)

    holdSkyAt(asTileset(tileset), KLAX)

    expectSkyAt(tileset, KLAX)
  })

  it('leaves the manager of another tileset writable', () => {
    const held = skyTileset()
    const other = skyTileset()
    holdSkyAt(asTileset(held), KSFO)

    managerOf(other).position = KLAX

    expect(managerOf(other).position).toEqual(KLAX)
  })

  it("throws, naming the Cesium version, when the manager's prototype has no position accessor", () => {
    const tileset = { ...skyTileset(), environmentMapManager: {} }

    expect(() => holdSkyAt(asTileset(tileset), KSFO)).toThrow(CESIUM_VERSION)
  })

  it('throws, naming the Cesium version, and changes nothing when the tileset has no origin matrix', () => {
    const tileset = skyTileset()
    delete tileset._initialClippingPlanesOriginMatrix

    expect(() => holdSkyAt(asTileset(tileset), KSFO)).toThrow(CESIUM_VERSION)
    expect(managerOf(tileset).position).toBeUndefined()
  })
})

/** A model as far as keepSkyAboveEllipsoid reads one, with CesiumJS's own environment map manager. */
function skyModel(): { environmentMapManager: Cesium.DynamicEnvironmentMapManager } {
  return { environmentMapManager: new Cesium.DynamicEnvironmentMapManager() }
}

/** A place near KSFO, at a height in meters above the ellipsoid and so many degrees north of it. */
function nearKsfo(height: number, northDegrees = 0): Cesium.Cartesian3 {
  return Cesium.Cartesian3.fromDegrees(-122.375, 37.619 + northDegrees, height)
}

function expectPlace(manager: Cesium.DynamicEnvironmentMapManager, place: Cesium.Cartesian3): void {
  expect(Cesium.Cartesian3.distance(manager.position as Cesium.Cartesian3, place)).toBeLessThan(1e-6)
}

/** 300 m and 5 km to the north, in degrees of latitude. */
const NEAR_NORTH = 0.0027
const FAR_NORTH = 0.045

describe('keepSkyAboveEllipsoid', () => {
  it.each([
    [-29, 5],
    [4.9, 5],
    [5, 5],
    [11_000, 11_000],
  ])('holds a place written at %d m above the ellipsoid at %d m, straight above it', (written, held) => {
    const model = skyModel()
    keepSkyAboveEllipsoid(model)

    model.environmentMapManager.position = nearKsfo(written)

    expectPlace(model.environmentMapManager, nearKsfo(held))
  })

  it("keeps CesiumJS's rule that a short move leaves the map where it is", () => {
    const model = skyModel()
    keepSkyAboveEllipsoid(model)
    model.environmentMapManager.position = nearKsfo(-29)

    model.environmentMapManager.position = nearKsfo(-29, NEAR_NORTH)
    expectPlace(model.environmentMapManager, nearKsfo(5))

    model.environmentMapManager.position = nearKsfo(-29, FAR_NORTH)
    expectPlace(model.environmentMapManager, nearKsfo(5, FAR_NORTH))
  })

  it("passes on the Earth's centre, which has no height", () => {
    const model = skyModel()
    keepSkyAboveEllipsoid(model)

    model.environmentMapManager.position = Cesium.Cartesian3.ZERO

    expect(model.environmentMapManager.position).toEqual(Cesium.Cartesian3.ZERO)
  })

  it('leaves the manager of another model alone', () => {
    const lifted = skyModel()
    const other = skyModel()
    keepSkyAboveEllipsoid(lifted)

    other.environmentMapManager.position = nearKsfo(-29)

    expectPlace(other.environmentMapManager, nearKsfo(-29))
  })

  it('warns once, naming the Cesium version, and leaves a manager without the position accessor alone', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const model = { environmentMapManager: {} as Cesium.DynamicEnvironmentMapManager }

    keepSkyAboveEllipsoid(model)
    keepSkyAboveEllipsoid(model)

    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(CESIUM_VERSION))
    expect(Object.keys(model.environmentMapManager)).toEqual([])
    warn.mockRestore()
  })
})
