import * as Cesium from 'cesium'
import { describe, expect, it } from 'vitest'
import { holdSkyAt, neutralEnvironmentMapOptions } from './environmentMap'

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
