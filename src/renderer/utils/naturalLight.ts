/**
 * How much light there is outside, from the sun's height alone, and each layer's share of its light of day.
 *
 * Every layer of the scene reads its brightness here, so they darken together: `useNaturalLight` for the ground,
 * `surfaceLight` for buildings, `applySceneryLight` and `applyCabLight` for scenery, `useAircraftModels` for aircraft.
 * Heights are in degrees above the horizon, shares are of linear light, 1 being full day.
 */

export type LinearRgb = readonly [number, number, number]

type Curve = readonly (readonly [height: number, value: number])[]

/** A cubic in height / 90 for the decimal logarithm of the light in lux, valid from `from` degrees up. */
interface LightRow {
  from: number
  terms: readonly [number, number, number, number]
}

/** Sunlight on flat ground under a clear sky: Explanatory Supplement to the Astronomical Almanac (1992), Table 9.34.1. */
const LIGHT_ROWS: readonly LightRow[] = [
  { from: 20, terms: [3.74, 3.97, -4.07, 1.47] },
  { from: 5, terms: [3.05, 13.28, -45.98, 64.33] },
  { from: -0.8, terms: [2.88, 22.26, -207.64, 1034.3] },
  { from: -5, terms: [2.88, 21.81, -258.11, -858.36] },
  { from: -12, terms: [2.7, 12.17, -431.69, -1899.83] },
  { from: -18, terms: [13.84, 262.72, 1447.42, 2797.93] },
]

/** The sun's height below which its light no longer changes. */
const NIGHT_HEIGHT = -18

/** Light of the stars and the airglow in lux, there at every hour. */
const NIGHT_SKY_LUX = 0.001

/** Light in lux from which the ground looks fully lit. */
const FULL_DAY_LUX = 15000

/** The share that stays when there is no light at all. */
const SHARE_FLOOR = 0.16

/** The sun's part of the light on flat ground. */
const SUN_SHARE: Curve = [
  [0, 0],
  [2, 0.1],
  [5, 0.4],
  [10, 0.6],
  [30, 0.75],
]

/** The sun's part of the light on flat ground at `FULL_SUN_HEIGHT` and above. */
const FULL_SUN_SHARE = 0.75

/** The sun's height at and above which models keep their light of day. */
const FULL_SUN_HEIGHT = 30

/** Shift of a neutral grey at L* 60 along a* (green to red) by the sun's height. */
const TINT_A: Curve = [
  [-18, 0],
  [-12, 1],
  [-9, 2],
  [-3, 2],
  [0, 0],
  [2, 1],
  [10, 1],
  [20, 0],
]

/** Shift of a neutral grey at L* 60 along b* (blue to yellow) by the sun's height. */
const TINT_B: Curve = [
  [-18, -4],
  [-12, -7],
  [-9, -10],
  [-6, -10],
  [-3, -7],
  [0, -4],
  [2, 2],
  [5, 5],
  [10, 3],
  [20, 0],
]

/** The sun's height from which the light has no tint. */
const NO_TINT_HEIGHT = 20

/** The cab's share follows this power of the ground's. */
const CAB_POWER = 1.3

/** The cab's share at full night, and the sun's height from which it starts to leave the power towards it. */
const CAB_NIGHT_SHARE = 0.07
const CAB_NIGHT_START = -6

/**
 * Light the neutral tone mapping of CesiumJS takes off every model pixel (0.04), as a part of a pale sunlit surface's
 * light (0.35). Without it a surface drawn at a share of its light would look darker than that share.
 */
const TONE_MAPPING_LOSS = 0.04 / 0.35

const WHITE: LinearRgb = [1, 1, 1]

function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t
}

/** The value of a curve at a height: linear between its points, flat outside them. */
function valueAt(curve: Curve, height: number): number {
  if (height <= curve[0][0]) return curve[0][1]
  for (let i = 1; i < curve.length; i++) {
    const [end, value] = curve[i]
    if (height <= end) {
      const [start, before] = curve[i - 1]
      return lerp(before, value, (height - start) / (end - start))
    }
  }
  return curve[curve.length - 1][1]
}

/**
 * Light on flat ground outside under a clear sky.
 *
 * @param height - The sun's height in degrees
 * @returns Illuminance in lux, the night sky's included
 */
export function lightOutside(height: number): number {
  const held = Math.max(NIGHT_HEIGHT, height)
  const row = LIGHT_ROWS.find(({ from }) => held >= from) ?? LIGHT_ROWS[LIGHT_ROWS.length - 1]
  const [c0, c1, c2, c3] = row.terms
  const x = held / 90
  return 10 ** (c0 + x * (c1 + x * (c2 + x * c3))) + NIGHT_SKY_LUX
}

/**
 * The ground's share of its light of day: the fourth root of the light outside, as the eye adapts, over a floor.
 *
 * @param height - The sun's height in degrees
 * @returns Share of linear light, from the night floor to 1
 */
export function groundShare(height: number): number {
  return SHARE_FLOOR + (1 - SHARE_FLOOR) * Math.min(1, (lightOutside(height) / FULL_DAY_LUX) ** 0.25)
}

/**
 * The sRGB display code of a linear light, which is also the factor that scales a display code by that light.
 *
 * @param linear - Linear light, 0 to 1
 * @returns Display code, 0 to 1
 */
export function displayCode(linear: number): number {
  return linear <= 0.0031308 ? linear * 12.92 : 1.055 * linear ** (1 / 2.4) - 0.055
}

/**
 * The share of its light of day inside a tower cab, which darkens faster than the ground.
 *
 * @param height - The sun's height in degrees
 * @returns Share of linear light, from the cab's night level to 1
 */
export function cabShare(height: number): number {
  const night = Math.min(1, Math.max(0, (CAB_NIGHT_START - height) / (CAB_NIGHT_START - NIGHT_HEIGHT)))
  return lerp(groundShare(height) ** CAB_POWER, CAB_NIGHT_SHARE, night)
}

/**
 * The sun's own part of the light on flat ground; the sky gives the rest.
 *
 * @param height - The sun's height in degrees
 * @returns 0 with the sun down, 0.75 with it high
 */
export function sunShare(height: number): number {
  return valueAt(SUN_SHARE, height)
}

/** The inverse of CIE Lab's lightness function. */
function labInverse(f: number): number {
  return f > 6 / 29 ? f ** 3 : (f - 4 / 29) * 3 * (6 / 29) ** 2
}

/**
 * The colour of the light on the ground, without its strength.
 *
 * @param height - The sun's height in degrees
 * @returns Linear RGB multiplier whose luminance is 1
 */
export function groundTint(height: number): LinearRgb {
  if (height >= NO_TINT_HEIGHT) return WHITE
  const grey = (60 + 16) / 116
  const luminance = labInverse(grey)
  const x = (0.9505 * labInverse(grey + valueAt(TINT_A, height) / 500)) / luminance
  const z = (1.089 * labInverse(grey - valueAt(TINT_B, height) / 200)) / luminance
  const red = 3.2406 * x - 1.5372 - 0.4986 * z
  const green = -0.9689 * x + 1.8758 + 0.0415 * z
  const blue = 0.0557 * x - 0.204 + 1.057 * z
  const total = 0.2126 * red + 0.7152 * green + 0.0722 * blue
  return [red / total, green / total, blue / total]
}

/** Factors on a model's light of day. */
export interface LightFactors {
  /** On the sun's direct light. */
  direct: number
  /** On the light from the sky and the ground around, above 1 where the sky replaces what the sun loses. */
  ambient: number
  /** Colour of the direct light, of luminance 1. */
  tint: LinearRgb
}

/** The part of its full direct light a flat surface gets from the sun's angle, 1 from `FULL_SUN_HEIGHT` up. */
function flatSun(height: number): number {
  const sine = (degrees: number) => Math.sin((degrees * Math.PI) / 180)
  return Math.min(1, Math.max(0, sine(height) / sine(FULL_SUN_HEIGHT)))
}

/**
 * Factors that draw a pale surface lying flat at a share of its light of day. The direct light fades with the sun's own
 * part, and the ambient light makes up the rest.
 *
 * @param height - The sun's height in degrees, or null for the light of day
 * @param shareAt - The layer's share by the sun's height: `groundShare` or `cabShare`
 * @param ambientRatio - The layer's ambient light over its direct light, on a flat surface with the sun at 30 degrees
 * @returns The factors, all 1 by day
 */
export function lightFactors(
  height: number | null,
  shareAt: (height: number) => number,
  ambientRatio: number,
): LightFactors {
  if (height === null) return { direct: 1, ambient: 1, tint: WHITE }
  const share = lerp(shareAt(height), 1, TONE_MAPPING_LOSS)
  const direct = (share * sunShare(height)) / FULL_SUN_SHARE
  const ambient = share + (share - direct * flatSun(height)) / ambientRatio
  return { direct, ambient, tint: groundTint(height) }
}
