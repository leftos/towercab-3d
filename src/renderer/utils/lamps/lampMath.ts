/**
 * What the lamps of aircraft and airports are drawn by: the least light an eye sees, how a flash is timed, how far a lamp
 * shows through what stands before it, and how a lamp is packed for the graphics card.
 */

import { FOV_DEFAULT } from '@/constants'

/** A place or a direction in the earth's axes, metres */
export interface Vector {
  x: number
  y: number
  z: number
}

/** How often a lamp flashes and how long a flash is, seconds */
export interface Flash {
  periodS: number
  litS: number
}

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
  /** Absent for a steady lamp */
  flash?: Flash
}

/** Lamps that are turned up, down and out together */
export type LampGroup = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7
export const LAMP_GROUPS = 8

/** A lamp at its place */
export interface PlacedLamp {
  look: LampLook
  place: Vector
  /** Unit vector along its beam */
  axis: Vector
  /** Seconds its flashes are shifted by */
  shiftS: number
  /**
   * How far something may stand before it without hiding it, metres along the line of sight; below 0, how far the drawn
   * ground may be off in height
   */
  toleranceM: number
  group: LampGroup
  /** Share of its full size on the screen */
  width: number
  /**
   * Radius of the glow round a lamp of an aircraft close by, metres; 0 for a lamp on the ground. Beyond 1.5 m the lamp has
   * a wide, soft glow round a small middle, from afar too
   */
  haloM: number
}

/** Light that a lamp throws on whatever the picture shows near a place */
export interface ThrownLight {
  place: Vector
  radiusM: number
  /** What it adds to the picture at its middle, 0 to 1 */
  strength: number
  /** Screen colour, 0 to 1 */
  colour: readonly [number, number, number]
  group: LampGroup
  /** Absent for steady light */
  flash?: Flash
  shiftS: number
}

/** Least share of its light a beam gives where `side` is 0, so that it falls off evenly in powers of ten */
const LEAST_SHARE = 1e-6

/** GLSL's smoothstep */
function smoothstep(from: number, to: number, x: number): number {
  const t = Math.min(Math.max((x - from) / (to - from), 0), 1)
  return t * t * (3 - 2 * t)
}

/**
 * The share of its light a lamp gives to an eye beside its beam, as the shader works it out
 *
 * @param look - The lamp's look
 * @param offAxisDeg - Angle between its beam and the eye, degrees
 */
export function beamShare(look: LampLook, offAxisDeg: number): number {
  if (look.outerDeg >= ALL_ROUND_DEG) return 1
  const along = Math.cos(offAxisDeg * DEG)
  const outer = Math.cos(look.outerDeg * DEG)
  const inBeam = smoothstep(outer, Math.cos(look.innerDeg * DEG), look.bothWays ? Math.abs(along) : along)
  // Nothing leaks behind a beam that ends before its sides; a wider one keeps the light its angles promise.
  const front = look.bothWays || outer <= 0 ? 1 : smoothstep(-0.05, 0.1, along)
  return front * Math.max(look.side, LEAST_SHARE) ** (1 - inBeam)
}

/** Numbers each lamp takes in the buffer */
export const LAMP_STRIDE = 21

/** What the last number of a lamp tells the shader */
const KIND = { washedOut: 0, pure: 1, thrown: 2 } as const

/** A lamp that shines all round has its beam's edges beyond any cosine */
const ALL_ROUND_DEG = 180

const DEG = Math.PI / 180

function packPlace(data: Float32Array, at: number, place: Vector, origin: Vector): void {
  data[at] = place.x - origin.x
  data[at + 1] = place.y - origin.y
  data[at + 2] = place.z - origin.z
}

function packFlash(data: Float32Array, at: number, flash: Flash | undefined, shiftS: number): void {
  data[at + 14] = flash?.periodS ?? 0
  data[at + 15] = shiftS
  data[at + 16] = flash?.litS ?? 0
}

/**
 * Writes a lamp into a buffer of `LAMP_STRIDE` numbers a lamp
 *
 * @param data - The buffer
 * @param index - Which lamp of the buffer it is
 * @param lamp - The lamp
 * @param origin - The place the buffer's places are counted from, in the axes of the lamp's
 */
export function packLamp(data: Float32Array, index: number, lamp: PlacedLamp, origin: Vector): void {
  const { look, axis } = lamp
  const isAllRound = look.outerDeg >= ALL_ROUND_DEG
  const at = index * LAMP_STRIDE
  packPlace(data, at, lamp.place, origin)
  data[at + 3] = lamp.toleranceM
  data[at + 4] = look.colour[0]
  data[at + 5] = look.colour[1]
  data[at + 6] = look.colour[2]
  data[at + 7] = look.candela
  data[at + 8] = axis.x
  data[at + 9] = axis.y
  data[at + 10] = axis.z
  data[at + 11] = look.bothWays ? -look.side : look.side
  data[at + 12] = isAllRound ? -3 : Math.cos(look.outerDeg * DEG)
  data[at + 13] = isAllRound ? -2 : Math.cos(look.innerDeg * DEG)
  packFlash(data, at, look.flash, lamp.shiftS)
  data[at + 17] = lamp.group
  data[at + 18] = lamp.width
  data[at + 19] = lamp.haloM
  data[at + 20] = look.isPure ? KIND.pure : KIND.washedOut
}

/** Writes thrown light into a buffer as `packLamp` writes a lamp. Put it before the lamps that are to lie over it. */
export function packThrownLight(data: Float32Array, index: number, light: ThrownLight, origin: Vector): void {
  const at = index * LAMP_STRIDE
  data.fill(0, at, at + LAMP_STRIDE)
  packPlace(data, at, light.place, origin)
  data[at + 4] = light.colour[0]
  data[at + 5] = light.colour[1]
  data[at + 6] = light.colour[2]
  data[at + 7] = light.strength
  packFlash(data, at, light.flash, light.shiftS)
  data[at + 17] = light.group
  data[at + 18] = 1
  data[at + 19] = light.radiusM
  data[at + 20] = KIND.thrown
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
 * The share of its full size a landing light is drawn in: a far one must not hang over the field like a moon. Taxi lights
 * take it too, so that a taxiing aircraft never outshines an arriving one.
 *
 * @param distanceM - Distance to the eye, metres
 * @param sunDeg - Sun height, degrees
 */
export function landingWidth(distanceM: number, sunDeg: number): number {
  const loss = 1 - between(LANDING_WIDTH_KNOTS, Math.log10(Math.max(distanceM, 1) / M_PER_NM))
  return 1 - loss * between(DARK_KNOTS, sunDeg)
}

/** What the lamps gain at the default field of view: their look was settled in a window of this shape */
const DEFAULT_VIEW_GAIN = (16 / 9) ** 2

/**
 * How many times their light lamps have in a view: glasses that enlarge the picture also gather more light
 *
 * @param fovDeg - Field of view across the longer side of the window, degrees
 */
export function viewGain(fovDeg: number): number {
  const enlarged = Math.tan((FOV_DEFAULT / 2) * DEG) / Math.tan((fovDeg / 2) * DEG)
  return Math.max(DEFAULT_VIEW_GAIN * enlarged ** 2, 1)
}

/** How far a light may lie under the skin of its model, and up to which distance no more is let through, metres */
const SKIN_M = 0.5
const NEAR_M = 300
const FAR_M = 1000

/**
 * How much of its own aircraft may stand before a lamp without hiding it, metres. From afar the whole aircraft is a few
 * pixels wide, so its nose would hide the lights of its wings in some frames and not in others.
 *
 * @param distanceM - Distance to the eye, metres
 * @param bodyM - Depth of the aircraft's own body before the lamp, metres
 */
export function ownBodyToleranceM(distanceM: number, bodyM: number): number {
  const knots: Knots = [
    [NEAR_M, SKIN_M],
    [FAR_M, bodyM],
  ]
  return between(knots, distanceM)
}

/** Seconds after which the clock the lamps flash by starts anew: a whole number of every period used, and short enough for a float */
export const FLASH_CLOCK_S = 3600

/** The longest time between two frames that a flash is held for, seconds */
const MAX_FRAME_STEP_S = 0.1

/** A lamp's shift from 0 to its period, always the same for one name */
export function flashShiftS(name: string, periodS: number): number {
  let hash = 2166136261
  for (let i = 0; i < name.length; i++) hash = Math.imul(hash ^ name.charCodeAt(i), 16777619)
  return ((hash >>> 0) / 2 ** 32) * periodS
}

/**
 * Seconds the data's clock went on since the last drawn frame; 0 when it stands or jumps back
 *
 * @param nowMs - The clock now
 * @param lastMs - The clock in the last drawn frame, null before the first
 */
export function frameStepS(nowMs: number, lastMs: number | null): number {
  return lastMs === null ? 0 : Math.min(Math.max((nowMs - lastMs) / 1000, 0), MAX_FRAME_STEP_S)
}

/**
 * Whether a flashing lamp is lit, as the shader works it out: for its time, and in at least one drawn frame
 *
 * @param timeMs - The data's clock
 * @param flash - The lamp's flash
 * @param shiftS - Seconds its flashes are shifted by
 * @param stepS - Seconds since the last drawn frame, from `frameStepS`
 */
export function isFlashLit(timeMs: number, flash: Flash, shiftS: number, stepS: number): boolean {
  return (((timeMs / 1000) % FLASH_CLOCK_S) + shiftS) % flash.periodS <= flash.litS + stepS
}
