import * as Cesium from 'cesium'
import { describe, expect, it } from 'vitest'
import { groundShare, groundShareIn, groundTint, hdrFactor, type OutsideLight } from '@/utils/naturalLight'
import {
  aircraftLight,
  applyAircraftLight,
  applyCabLight,
  applySceneryLight,
  sceneryNightGlow,
} from '@/utils/sceneryLight'
import {
  aircraftColorShare,
  applySurfaceLight,
  DAY_LIGHT,
  isDrawnUnlit,
  unlitColorShare,
  unlitColour,
} from '@/utils/surfaceLight'

/** A model with the light CesiumJS gives it. */
const newModel = () => ({ lightColor: new Cesium.Cartesian3(), imageBasedLighting: new Cesium.ImageBasedLighting() })

describe('applySurfaceLight', () => {
  it('writes an ambient factor above 1, which CesiumJS refuses to take', () => {
    const model = newModel()
    const { imageBasedLighting } = model
    expect(() => {
      imageBasedLighting.imageBasedLightingFactor = new Cesium.Cartesian2(1.7, 1.7)
    }).toThrow()

    applySurfaceLight(model, { direct: 0.5, ambient: 1.7, tint: [1.2, 1, 0.8] }, DAY_LIGHT)

    expect(imageBasedLighting.imageBasedLightingFactor).toMatchObject({ x: 1.7, y: 1.7 })
    expect([model.lightColor.x, model.lightColor.y, model.lightColor.z]).toEqual([1.2, 1, 0.8])
  })

  it('goes back below 1 after it', () => {
    const model = newModel()
    applySurfaceLight(model, { direct: 0, ambient: 1.7, tint: [1, 1, 1] }, DAY_LIGHT)
    applySurfaceLight(model, { direct: 0, ambient: 0.4, tint: [1, 1, 1] }, DAY_LIGHT)
    expect(model.imageBasedLighting.imageBasedLightingFactor).toMatchObject({ x: 0.4, y: 0.4 })
  })
})

describe('aircraftColorShare', () => {
  const DUSK: OutsideLight = { sunHeight: -6, cloudCover: 0, nightFloor: 0.16 }

  it('is a share of linear light in HDR and its display code without', () => {
    expect(aircraftColorShare(DUSK, true)).toBeCloseTo(0.263164, 5)
    expect(aircraftColorShare(DUSK, false)).toBeCloseTo(0.549895, 5)
  })

  it.each([true, false])('is 1 in the light of day, linear %s', (isLinear) => {
    expect(aircraftColorShare({ sunHeight: null, cloudCover: 1, nightFloor: 0.16 }, isLinear)).toBeCloseTo(1, 12)
  })
})

describe('unlitColorShare', () => {
  const NIGHT: OutsideLight = { sunHeight: -18, cloudCover: 0, nightFloor: 0.16 }

  const DAYLIGHT: OutsideLight = { sunHeight: null, cloudCover: 1, nightFloor: 0.16 }

  it('is exactly 1 in the light of day with HDR', () => {
    expect(unlitColorShare(DAYLIGHT, true)).toBe(1)
  })

  it('is 1 in the light of day without HDR, to the last digit of the display code', () => {
    expect(unlitColorShare(DAYLIGHT, false)).toBeCloseTo(1, 12)
  })

  it('is what a lit model mixes in at night without HDR', () => {
    expect(unlitColorShare(NIGHT, false)).toBe(aircraftColorShare(NIGHT, false))
  })

  it('is the factor the ground takes at night with HDR', () => {
    expect(unlitColorShare(NIGHT, true)).toBe(hdrFactor(groundShareIn(NIGHT)))
  })
})

/** What the tone mapping takes off a pale surface, which every model's share makes up for. */
const withToneMapping = (share: number) => share + (1 - share) * (0.04 / 0.35)

/** The cab's share of its light of day by the sun's height, under a clear sky. */
const CAB_SHARES = { 10: 0.922021, 2: 0.585507, 0: 0.468782, '-6': 0.176317, '-18': 0.07 }

/**
 * The share of its light of day a model draws on a white surface lying flat.
 *
 * @param ambientRatio - Its ambient light over its direct light, with the sun at 30 degrees
 */
function drawnShare(
  model: ReturnType<typeof newModel>,
  sunHeight: number,
  dayLight: number,
  ambientRatio: number,
): number {
  const sun = Math.min(1, Math.max(0, Math.sin((sunHeight * Math.PI) / 180) / 0.5))
  const direct = model.lightColor.y / dayLight / groundTint(sunHeight)[1]
  return (direct * sun + model.imageBasedLighting.imageBasedLightingFactor.x * ambientRatio) / (1 + ambientRatio)
}

describe('the layers at one sun height', () => {
  it.each([
    [10, 0],
    [2, 0],
    [0, 0],
    [0, 1],
    [-6, 0],
    [-6, 0.6875],
    [-18, 1],
  ])('draw buildings and scenery at the ground’s share at %s degrees under a cover of %s', (sunHeight, cloudCover) => {
    const outside: OutsideLight = { sunHeight, cloudCover, nightFloor: 0.16 }
    const share = withToneMapping(groundShare(sunHeight, cloudCover, 0.16))
    // The buildings’ tileset and the scenery models go through the same call.
    const building = newModel()
    applySceneryLight(building, outside)
    expect(drawnShare(building, sunHeight, DAY_LIGHT, 0.92)).toBeCloseTo(share, 9)
  })

  it.each(Object.entries(CAB_SHARES))('draw the cab at its own share at %s degrees', (sunHeight, share) => {
    const cab = newModel()
    applyCabLight(cab, { sunHeight: Number(sunHeight), cloudCover: 0, nightFloor: 0.16 })
    expect(drawnShare(cab, Number(sunHeight), DAY_LIGHT, 0.92 * 2.2)).toBeCloseTo(withToneMapping(share), 5)
  })
})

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

const luminanceOf = (c: Cesium.Cartesian3) => 0.2126 * c.x + 0.7152 * c.y + 0.0722 * c.z

/** The light on the flat top of an aircraft: the sun's on the slant, and the sky's on a surface facing up. */
function flatTopLight(sunHeight: number, cloudCover: number): number {
  const model = { ...newModel(), environmentMapManager: { sphericalHarmonicCoefficients: daySky() } }
  const outside: OutsideLight = { sunHeight, cloudCover, nightFloor: 0.16 }
  applyAircraftLight(model as unknown as Cesium.Model, aircraftLight(outside), sceneryNightGlow(sunHeight))
  // lightColor carries the day strength, and the ground's tint has a luminance of 1.
  const sun = luminanceOf(model.lightColor) * Math.sin((sunHeight * Math.PI) / 180)
  const sky = model.imageBasedLighting.sphericalHarmonicCoefficients ?? []
  const basis = [1, 1, 0, 0, 0, 0, -1, 0, -1]
  const onTop = basis.reduce((sum, b, i) => sum + b * luminanceOf(sky[i]), 0)
  return sun + model.imageBasedLighting.imageBasedLightingFactor.x * onTop
}

describe('the light on an aircraft’s flat top', () => {
  it.each([0, 1])('never rises as the sun sinks, under a cover of %s', (cloudCover) => {
    const lights = Array.from({ length: 49 }, (_, i) => flatTopLight(30 - i, cloudCover))
    const rises = lights.flatMap((value, i) => (i > 0 && value > lights[i - 1] ? [[30 - i, lights[i - 1], value]] : []))
    expect(rises).toEqual([])
  })
})

type Rgb = readonly [number, number, number]

/** What CesiumJS's MIX draws of one channel of a texture under a colour of `mixed` at `amount`. */
const mix = (texture: number, mixed: number, amount: number) => texture * (1 - amount) + mixed * amount

describe('unlitColour', () => {
  const WHITE: Rgb = [1, 1, 1]

  it.each([
    { rgb: WHITE, amount: 0, share: 1, mixed: 0, mixedAmount: 0 },
    { rgb: WHITE, amount: 0, share: 0.4, mixed: 0, mixedAmount: 0.6 },
    { rgb: WHITE, amount: 0.5, share: 0.4, mixed: 0.25, mixedAmount: 0.8 },
    { rgb: WHITE, amount: 1, share: 0.4, mixed: 0.4, mixedAmount: 1 },
  ])('draws share $share of the day result at amount $amount', ({ rgb, amount, share, mixed, mixedAmount }) => {
    const result = unlitColour({ rgb, amount, share })

    expect(result.amount).toBeCloseTo(mixedAmount, 12)
    for (const channel of result.rgb) expect(channel).toBeCloseTo(mixed, 12)
    result.rgb.forEach((channel, i) => {
      expect(mix(0.8, channel, result.amount)).toBeCloseTo(share * mix(0.8, rgb[i], amount), 12)
    })
  })
})

describe('isDrawnUnlit', () => {
  const lit = { attributes: { POSITION: 0, NORMAL: 1 } }
  const unlit = { attributes: { POSITION: 0 } }

  it('is true when no primitive of any mesh has normals', () => {
    expect(isDrawnUnlit({ meshes: [{ primitives: [unlit, unlit] }, { primitives: [unlit] }] })).toBe(true)
  })

  it('is false when one primitive of two has normals', () => {
    expect(isDrawnUnlit({ meshes: [{ primitives: [unlit] }, { primitives: [lit] }] })).toBe(false)
  })

  it('is false without meshes', () => {
    expect(isDrawnUnlit({})).toBe(false)
    expect(isDrawnUnlit({ meshes: [] })).toBe(false)
  })

  it('reads the meshes of glTF 1.0, an object keyed by name', () => {
    expect(isDrawnUnlit({ meshes: { body: { primitives: [unlit] } } })).toBe(true)
    expect(isDrawnUnlit({ meshes: { body: { primitives: [unlit] }, wing: { primitives: [lit] } } })).toBe(false)
  })
})
