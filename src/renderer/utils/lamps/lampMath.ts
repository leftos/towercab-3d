/**
 * What the lamps of aircraft and airports are drawn by: the least light an eye sees, how a flash is timed, and how a
 * lamp is packed for the graphics card.
 */

/** How bright a lamp is, where it shines and when it is lit */
export interface LampLook {
  /** Screen colour, 0 to 1 */
  colour: readonly [number, number, number]
  /** Light along its axis, candela */
  candela: number
  /** Angles off its axis up to which it gives all its light and from which it gives only its side share, degrees */
  innerDeg: number
  outerDeg: number
  /** Share of its light beside its beam */
  side: number
  /** Whether it shines the same way behind it */
  bothWays?: boolean
  /** Whether its middle keeps its colour, and is not washed out to white */
  isPure?: boolean
  /** Whether it is helped along by day in poor visibility, where a screen would lose it */
  isHelpedByDay?: boolean
  /** How often it flashes and how long a flash is, seconds; absent for a steady lamp */
  flash?: { periodS: number; litS: number }
}

/** When a lamp is drawn, and whether the tower turns it down on a clear night: a stop bar takes the place of a hold bar */
export const LAMP_RULE = {
  plain: 0,
  stepped: 1,
  lowVisibility: 2,
  goodVisibility: 3,
  steppedGoodVisibility: 4,
} as const
export type LampRule = (typeof LAMP_RULE)[keyof typeof LAMP_RULE]

/** A lamp at its place, in the axes of its layer */
export interface PlacedLamp {
  look: LampLook
  place: ArrayLike<number>
  /** Unit vector along its beam */
  axis: ArrayLike<number>
  /** Seconds its flashes are shifted by */
  shiftS: number
  /**
   * How far something may stand before it without hiding it, metres along the line of sight; below 0, how far the drawn
   * ground may be off in height
   */
  toleranceM: number
  rule: LampRule
  /** Share of its full size on the screen */
  width: number
  /** Radius of the glow round a lamp of an aircraft close by, metres; 0 for a lamp on the ground */
  haloM: number
  /** Whether it is light thrown on what stands within `haloM`, `width` strong, and no lamp */
  isWash?: boolean
}

/** Numbers each lamp takes in the buffer */
export const LAMP_STRIDE = 22

/** A lamp that shines all round has its beam's edges beyond any cosine */
const ALL_ROUND_DEG = 180

const DEG = Math.PI / 180

/** Writes a lamp into a buffer of `LAMP_STRIDE` numbers a lamp */
export function packLamp(data: Float32Array, index: number, lamp: PlacedLamp): void {
  const { look, place, axis, shiftS, toleranceM, rule, width, haloM } = lamp
  const isAllRound = look.outerDeg >= ALL_ROUND_DEG
  const o = index * LAMP_STRIDE
  data[o] = place[0]
  data[o + 1] = place[1]
  data[o + 2] = place[2]
  data[o + 3] = toleranceM
  data[o + 4] = look.colour[0]
  data[o + 5] = look.colour[1]
  data[o + 6] = look.colour[2]
  data[o + 7] = look.candela
  data[o + 8] = axis[0]
  data[o + 9] = axis[1]
  data[o + 10] = axis[2]
  data[o + 11] = look.bothWays ? -look.side : look.side
  data[o + 12] = isAllRound ? -3 : Math.cos(look.outerDeg * DEG)
  data[o + 13] = isAllRound ? -2 : Math.cos(look.innerDeg * DEG)
  data[o + 14] = look.flash?.periodS ?? 0
  data[o + 15] = shiftS
  data[o + 16] = look.flash?.litS ?? 0
  data[o + 17] = rule
  data[o + 18] = width
  data[o + 19] = haloM
  data[o + 20] = lamp.isWash ? 2 : look.isPure ? 1 : 0
  data[o + 21] = look.isHelpedByDay ? 1 : 0
}

type Knots = ReadonlyArray<readonly [at: number, value: number]>

/** The value at a place on a line of straight pieces, level beyond its ends */
function between(knots: Knots, at: number): number {
  if (at <= knots[0][0]) return knots[0][1]
  for (let i = 1; i < knots.length; i++) {
    const [fromAt, from] = knots[i - 1]
    const [toAt, to] = knots[i]
    if (at < toAt) return from + ((to - from) * (at - fromAt)) / (toAt - fromAt)
  }
  return knots[knots.length - 1][1]
}

/** The least light an eye sees, as powers of ten of lux, by the sun's height in degrees */
const THRESHOLD_KNOTS: Knots = [
  [-12, -5.8],
  [-6, -5.2],
  [0, -4],
  [8, -3.5],
]

/**
 * The least light of a lamp an eye sees against the sky and ground of a sun height, lux
 *
 * @param sunDeg - Sun height, degrees
 */
export function eyeThresholdLux(sunDeg: number): number {
  return 10 ** between(THRESHOLD_KNOTS, sunDeg)
}

const M_PER_NM = 1852
/** Share of its full size a landing light has at night, by the power of ten of its distance in nautical miles */
const LANDING_WIDTH_KNOTS: Knots = [
  [0, 1],
  [Math.log10(3), 0.7],
  [1, 0.5],
]
/** How much of that loss of size is left, by the sun's height in degrees */
const DARK_KNOTS: Knots = [
  [-12, 1],
  [-4, 0.4],
  [3, 0],
]

/**
 * The share of its full size a landing light is drawn in: a far one must not hang over the field like a moon
 *
 * @param distanceM - Distance to the eye, metres
 * @param sunDeg - Sun height, degrees
 */
export function landingWidth(distanceM: number, sunDeg: number): number {
  const loss = 1 - between(LANDING_WIDTH_KNOTS, Math.log10(Math.max(distanceM, 1) / M_PER_NM))
  return 1 - loss * between(DARK_KNOTS, sunDeg)
}

/** Seconds after which the clock the lamps flash by starts anew: a whole number of every period used, and short enough for a float */
export const FLASH_CLOCK_S = 3600

/** A lamp's shift from 0 to its period, always the same for one name */
export function flashShiftS(name: string, periodS: number): number {
  let hash = 2166136261
  for (let i = 0; i < name.length; i++) hash = Math.imul(hash ^ name.charCodeAt(i), 16777619)
  return ((hash >>> 0) / 2 ** 32) * periodS
}

/** Whether a flashing lamp is lit at a time of the data's clock, as the shader works it out */
export function isFlashLit(timeMs: number, flash: { periodS: number; litS: number }, shiftS: number): boolean {
  return (((timeMs / 1000) % FLASH_CLOCK_S) + shiftS) % flash.periodS <= flash.litS
}

/** Sun height below which the airport's lights are on in any weather, degrees, and the visibility below which they are by day */
const LIGHTS_ON_SUN_DEG = 3
const LIGHTS_ON_VISIBILITY_SM = 3
/** Visibility up to which stop bars are lit, statute miles */
const STOP_BAR_VISIBILITY_SM = 0.5
/** Share of their full light the runway and approach lights have on a clear night */
const CLEAR_NIGHT_STEP = 0.1
/** How many times their light the lamps that are helped along have by day in poor visibility */
const DAY_GAIN = 3

/** How an airport's lights are set */
export interface AirportLightSetting {
  isOn: boolean
  /** Share of their full light the runway and approach lights have */
  step: number
  hasStopBars: boolean
  /** How many times their light runway edge lights and the lamps of aircraft have */
  dayGain: number
}

/**
 * How the tower sets the airport's lights for a sun height and a visibility
 *
 * @param sunDeg - Sun height, degrees
 * @param visibilitySM - Visibility, statute miles
 */
export function airportLightSetting(sunDeg: number, visibilitySM: number): AirportLightSetting {
  const isPoor = visibilitySM < LIGHTS_ON_VISIBILITY_SM
  return {
    isOn: isPoor || sunDeg < LIGHTS_ON_SUN_DEG,
    step: isPoor || sunDeg > 0 ? 1 : CLEAR_NIGHT_STEP,
    hasStopBars: visibilitySM <= STOP_BAR_VISIBILITY_SM,
    dayGain: isPoor && sunDeg > 0 ? DAY_GAIN : 1,
  }
}
