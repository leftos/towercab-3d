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
  /** How often it flashes and how long a flash is, seconds; absent for a steady lamp */
  flash?: { periodS: number; litS: number }
}

/** When a lamp is drawn, and whether the tower turns it down on a clear night: a stop bar takes the place of a hold bar */
export const LAMP_RULE = { plain: 0, stepped: 1, lowVisibility: 2, goodVisibility: 3 } as const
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
}

/** Numbers each lamp takes in the buffer */
export const LAMP_STRIDE = 18

/** A lamp that shines all round has its beam's edges beyond any cosine */
const ALL_ROUND_DEG = 180

const DEG = Math.PI / 180

/** Writes a lamp into a buffer of `LAMP_STRIDE` numbers a lamp */
export function packLamp(data: Float32Array, index: number, lamp: PlacedLamp): void {
  const { look, place, axis, shiftS, toleranceM, rule } = lamp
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
}

/** The least light an eye sees, as powers of ten of lux, by the sun's height in degrees */
const THRESHOLD_KNOTS: ReadonlyArray<readonly [number, number]> = [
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
  const last = THRESHOLD_KNOTS.length - 1
  if (sunDeg <= THRESHOLD_KNOTS[0][0]) return 10 ** THRESHOLD_KNOTS[0][1]
  for (let i = 1; i <= last; i++) {
    const [fromDeg, from] = THRESHOLD_KNOTS[i - 1]
    const [toDeg, to] = THRESHOLD_KNOTS[i]
    if (sunDeg < toDeg) return 10 ** (from + ((to - from) * (sunDeg - fromDeg)) / (toDeg - fromDeg))
  }
  return 10 ** THRESHOLD_KNOTS[last][1]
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

/** How an airport's lights are set */
export interface AirportLightSetting {
  isOn: boolean
  /** Share of their full light the runway and approach lights have */
  step: number
  hasStopBars: boolean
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
  }
}
