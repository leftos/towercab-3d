import { KNOTS_TO_MS, WEATHER_STAGE_INSET_FULL_AREA_RATIO, WEATHER_STAGE_INSET_STEP_DOWN_AREA_RATIO } from '@/constants'
import { BLOWING_SNOW, type BlowingSnowSpeeds } from '@/constants/weather'
import type { PrecipitationIntensity, PrecipitationState, PrecipitationType, WindState } from '@/types'
import { type RandomSource, seededRandom } from '@/utils/lightning'

/**
 * The arithmetic of the drawn rain and snow: how many drops and of what size, how their
 * number builds up and thins out, and how far the wind has carried them. The states are
 * stepped in place, once a frame, so a frame allocates nothing.
 */

/** The most drops drawn in a frame, rain and snow together */
export const MAX_DROPS = 300_000

/** Size and fall speed classes; each holds an equal share of the drops */
export const DROP_CLASSES = 8

/** Time the drops take to build up, seconds */
export const DROP_BUILD_UP_S = 4

/** Time the drops take to thin out, seconds */
export const DROP_THIN_OUT_S = 5

/** Longest time one frame counts for, seconds */
export const DROP_FRAME_MAX_S = 0.25

/** Rain rate of each METAR intensity, millimetres an hour */
export const RAIN_RATE_MM_H: Readonly<Record<PrecipitationIntensity, number>> = { light: 1, moderate: 4, heavy: 12 }

/** Drops drawn in heavy rain; lighter rain has fewer, by its rain rate */
export const HEAVY_RAIN_DROPS = 150_000

/** Flakes drawn in heavy snow; lighter snow has fewer, in the same ratio as rain */
export const HEAVY_SNOW_FLAKES = 200_000

/** Marshall-Palmer drop sizes: drops per cubic metre and millimetre of diameter, before the size falloff */
const DROP_SIZE_INTERCEPT = 8000
/** Marshall-Palmer falloff with diameter at 1 mm/h, per millimetre */
const DROP_SIZE_SLOPE = 4.1
/** Marshall-Palmer exponent of the rain rate in the falloff */
const DROP_SIZE_RATE_EXPONENT = -0.21
/** Smallest drop drawn, millimetres */
const DROP_DIAMETER_MIN_MM = 1
/** Largest drop drawn, millimetres; larger ones break up */
const DROP_DIAMETER_MAX_MM = 6

/** Fall speed of the slowest snow class, metres a second */
const SNOW_FALL_MIN_MS = 0.9
/** Fall speed each snow class adds, metres a second */
const SNOW_FALL_STEP_MS = 0.08

/** Shortest and longest time between gusts, seconds */
const GUST_INTERVAL_MIN_S = 2
const GUST_INTERVAL_MAX_S = 8
/** Shortest and longest gust, seconds */
const GUST_DURATION_MIN_S = 1
const GUST_DURATION_MAX_S = 3
/** Share of a gust it takes to rise, and again to fall */
const GUST_RAMP_FRACTION = 0.3
/** Width of the arc a variable wind swings in, degrees */
const VARIABLE_WIND_ARC_DEG = 60

const DEG_TO_RAD = Math.PI / 180

/** What one kind of drop is heading for */
export interface DropTarget {
  count: number
  /** Rain rate that sets the drop sizes, millimetres an hour; 0 with no drops */
  rateMmH: number
}

export interface DropTargets {
  rain: DropTarget
  snow: DropTarget
}

function dropSizeSlope(rateMmH: number): number {
  return DROP_SIZE_SLOPE * rateMmH ** DROP_SIZE_RATE_EXPONENT
}

/** Drops over the smallest drawn size in a cubic metre of rain */
function dropsPerCubicMetre(rateMmH: number): number {
  const slope = dropSizeSlope(rateMmH)
  return (DROP_SIZE_INTERCEPT / slope) * Math.exp(-slope * DROP_DIAMETER_MIN_MM)
}

function isSnow(type: PrecipitationType): boolean {
  return type === 'snow' || type === 'ice'
}

/**
 * The drops a weather report asks for. Rain, drizzle, hail and unknown precipitation
 * draw as rain; snow and ice pellets as snow. Of two types drawn alike the
 * heavier counts, in whatever order they are reported.
 *
 * @param precipitation - The weather store's precipitation
 * @param slider - The Precipitation Intensity setting, a multiplier of the count
 * @param share - The share of High's drops and flakes this quality draws, 0 to 1; applied
 *   after the cut to MAX_DROPS so every quality draws the same fraction of High's count
 * @returns Counts that together stay within `share` of MAX_DROPS, rain and snow cut by
 *   the same share and then scaled by `share`
 */
export function dropTargets(precipitation: PrecipitationState, slider: number, share: number): DropTargets {
  const rain: DropTarget = { count: 0, rateMmH: 0 }
  const snow: DropTarget = { count: 0, rateMmH: 0 }
  if (!precipitation.active) return { rain, snow }
  for (const { type, intensity } of precipitation.types) {
    const target = isSnow(type) ? snow : rain
    const heavyCount = isSnow(type) ? HEAVY_SNOW_FLAKES : HEAVY_RAIN_DROPS
    target.rateMmH = Math.max(target.rateMmH, RAIN_RATE_MM_H[intensity])
    const rateShare = dropsPerCubicMetre(target.rateMmH) / dropsPerCubicMetre(RAIN_RATE_MM_H.heavy)
    target.count = heavyCount * rateShare * slider
  }
  const cut = Math.min(1, MAX_DROPS / Math.max(rain.count + snow.count, 1))
  rain.count *= cut
  snow.count *= cut
  rain.count *= share
  snow.count *= share
  return { rain, snow }
}

/**
 * The share of the drops an inset viewport draws, by the same area steps as its cloud quality:
 * all of them from WEATHER_STAGE_INSET_FULL_AREA_RATIO of the main viewport's area, a half from
 * WEATHER_STAGE_INSET_STEP_DOWN_AREA_RATIO, and a quarter below that.
 *
 * @param areaShare - The inset's area as a fraction of the main viewport's; null until known
 * @returns 1, 0.5 or 0.25; 1 when the share is null or not positive
 */
export function insetDropShare(areaShare: number | null): number {
  if (areaShare === null || !(areaShare > 0) || areaShare >= WEATHER_STAGE_INSET_FULL_AREA_RATIO) return 1
  return areaShare >= WEATHER_STAGE_INSET_STEP_DOWN_AREA_RATIO ? 0.5 : 0.25
}

/**
 * Median diameter of a class of rain drops, millimetres.
 *
 * @param rateMmH - Rain rate, millimetres an hour, above 0
 * @param dropClass - Class from 0 (smallest) to DROP_CLASSES - 1
 */
export function rainDropDiameterMm(rateMmH: number, dropClass: number): number {
  const larger = 1 - (dropClass + 0.5) / DROP_CLASSES
  return Math.min(DROP_DIAMETER_MIN_MM - Math.log(larger) / dropSizeSlope(rateMmH), DROP_DIAMETER_MAX_MM)
}

/** Terminal speed of a rain drop, metres a second (Atlas, Srivastava and Sekhon 1973) */
export function rainFallSpeed(diameterMm: number): number {
  return 9.65 - 10.3 * Math.exp(-0.6 * diameterMm)
}

/** Fall speed of a class of snow flakes, metres a second */
export function snowFallSpeed(dropClass: number): number {
  return SNOW_FALL_MIN_MS + SNOW_FALL_STEP_MS * dropClass
}

/** Seconds a frame counts for: its own time, within 0 and DROP_FRAME_MAX_S */
export function dropFrameSeconds(elapsedMs: number): number {
  return Math.min(Math.max(elapsedMs / 1000, 0), DROP_FRAME_MAX_S)
}

/** How many drops of one kind are drawn, on their way to a target */
export interface DropRamp {
  /** Drops this frame, not rounded */
  count: number
  /** Rain rate that sets the drop sizes this frame, millimetres an hour */
  rateMmH: number
  startCount: number
  startRateMmH: number
  targetCount: number
  targetRateMmH: number
  elapsedS: number
  durationS: number
}

export function createDropRamp(): DropRamp {
  return {
    count: 0,
    rateMmH: 0,
    startCount: 0,
    startRateMmH: 0,
    targetCount: 0,
    targetRateMmH: 0,
    elapsedS: 0,
    durationS: 0,
  }
}

/**
 * Moves the drops towards their target: over DROP_BUILD_UP_S to more, over
 * DROP_THIN_OUT_S to fewer. A new target starts a new ramp from what is drawn now,
 * so neither the count nor the drop sizes jump.
 *
 * @param ramp - Stepped in place
 * @param target - What the weather asks for now; without drops the last sizes are kept
 * @param dtS - Seconds since the last step
 */
export function stepDropRamp(ramp: DropRamp, target: DropTarget, dtS: number): void {
  const targetRate = target.count > 0 ? target.rateMmH : ramp.rateMmH
  const retimed = target.count !== ramp.targetCount || (target.count > 0 && targetRate !== ramp.targetRateMmH)
  if (retimed) {
    ramp.startCount = ramp.count
    ramp.startRateMmH = ramp.count > 0 ? ramp.rateMmH : targetRate
    ramp.targetCount = target.count
    ramp.targetRateMmH = targetRate
    ramp.elapsedS = 0
    ramp.durationS = target.count > ramp.count ? DROP_BUILD_UP_S : DROP_THIN_OUT_S
  }
  if (ramp.durationS === 0) return
  ramp.elapsedS = Math.min(ramp.elapsedS + dtS, ramp.durationS)
  const t = ramp.elapsedS / ramp.durationS
  ramp.count = ramp.startCount * (1 - t) + ramp.targetCount * t
  ramp.rateMmH = ramp.startRateMmH * (1 - t) + ramp.targetRateMmH * t
}

/** The wind that drops or blown snow drift in, and how far it has carried them */
export interface DropWind {
  /** Wind this frame, metres a second, towards east and north */
  eastMs: number
  northMs: number
  /** Drift summed over the frames, metres */
  offsetEastM: number
  offsetNorthM: number
  clockS: number
  gusting: boolean
  gustStartS: number
  gustDurationS: number
  nextGustS: number
  /** A variable wind's swing: from one bearing off the reported direction to the next, degrees */
  swingFromDeg: number
  swingToDeg: number
  swingStartS: number
  swingDurationS: number
}

export function createDropWind(): DropWind {
  return {
    eastMs: 0,
    northMs: 0,
    offsetEastM: 0,
    offsetNorthM: 0,
    clockS: 0,
    gusting: false,
    gustStartS: 0,
    gustDurationS: 0,
    nextGustS: 0,
    swingFromDeg: 0,
    swingToDeg: 0,
    swingStartS: 0,
    swingDurationS: 0,
  }
}

function between(min: number, max: number, random: RandomSource): number {
  return min + (max - min) * random()
}

/** How much of the gust blows now, 0 to 1: gusts come at random, each rising, holding and falling */
function stepGust(state: DropWind, random: RandomSource): number {
  if (!state.gusting) {
    if (state.clockS < state.nextGustS) return 0
    state.gusting = true
    state.gustStartS = state.clockS
    state.gustDurationS = between(GUST_DURATION_MIN_S, GUST_DURATION_MAX_S, random)
  }
  const progress = (state.clockS - state.gustStartS) / state.gustDurationS
  if (progress >= 1) {
    state.gusting = false
    state.nextGustS = state.clockS + between(GUST_INTERVAL_MIN_S, GUST_INTERVAL_MAX_S, random)
    return 0
  }
  return Math.min(progress / GUST_RAMP_FRACTION, 1, (1 - progress) / GUST_RAMP_FRACTION)
}

/**
 * Bearing of a variable wind off its reported direction, degrees. All drops share one
 * wind, so it swings between random bearings: a new one each frame would make them shake.
 */
function stepSwing(state: DropWind, random: RandomSource): number {
  if (state.clockS >= state.swingStartS + state.swingDurationS) {
    state.swingFromDeg = state.swingToDeg
    state.swingToDeg = (random() - 0.5) * VARIABLE_WIND_ARC_DEG
    state.swingStartS = state.clockS
    state.swingDurationS = between(GUST_INTERVAL_MIN_S, GUST_INTERVAL_MAX_S, random)
  }
  const t = (state.clockS - state.swingStartS) / state.swingDurationS
  return state.swingFromDeg + (state.swingToDeg - state.swingFromDeg) * t
}

/**
 * Blows drops or blown snow along for one frame. The offset is the sum of what each frame's wind
 * moved them, so a gust changes how fast they drift and never where they are.
 *
 * @param state - Stepped in place
 * @param wind - The weather store's wind
 * @param dtS - Seconds since the last step
 * @param random - Source of the gusts and of a variable wind's bearings
 */
export function stepDropWind(state: DropWind, wind: WindState, dtS: number, random: RandomSource): void {
  state.clockS += dtS
  let speedKt = wind.speed
  if (wind.gustSpeed !== null && wind.gustSpeed > wind.speed) {
    speedKt += (wind.gustSpeed - wind.speed) * stepGust(state, random)
  } else {
    state.gusting = false
  }
  const from = (wind.direction + (wind.isVariable ? stepSwing(state, random) : 0)) * DEG_TO_RAD
  state.eastMs = -Math.sin(from) * speedKt * KNOTS_TO_MS
  state.northMs = -Math.cos(from) * speedKt * KNOTS_TO_MS
  state.offsetEastM += state.eastMs * dtS
  state.offsetNorthM += state.northMs * dtS
}

/** A pattern of blown snow, which lies along one wind and is carried by every later one */
export interface SnowPattern {
  /** Level direction the pattern lies along, its parts east and north */
  axis: readonly [number, number]
  /** How far the gust patches and the groups have gone along the axis and across it, within their tiles, meters */
  gustsM: [number, number]
  groupsM: [number, number]
}

/** The blown snow of one viewer: the pattern the wind carries, and the one that it fades out of after a turn */
export interface SnowDrift {
  wind: DropWind
  random: RandomSource
  /** Bearing the wind came from when the pattern was laid, degrees; null before the first step */
  fromDeg: number | null
  pattern: SnowPattern
  before: SnowPattern
  /** How far the pattern has come in for the one before it, 0 to 1 */
  turned: number
}

function snowPatternFrom(fromDeg: number): SnowPattern {
  const from = fromDeg * DEG_TO_RAD
  return { axis: [-Math.sin(from), -Math.cos(from)], gustsM: [0, 0], groupsM: [0, 0] }
}

/**
 * Blown snow that has not moved yet
 *
 * @param seed - Picks the gusts and the swings of a variable wind, the same ones for the same seed
 */
export function createSnowDrift(seed: number): SnowDrift {
  const pattern = snowPatternFrom(0)
  return { wind: createDropWind(), random: seededRandom(seed), fromDeg: null, pattern, before: pattern, turned: 1 }
}

/** Degrees between two bearings, 0 to 180 */
function bearingsApart(a: number, b: number): number {
  return Math.abs(((((a - b + 180) % 360) + 360) % 360) - 180)
}

/**
 * Lays a pattern along a wind that has turned away from the present one. Turning the pattern itself would sweep its far
 * parts over the field, so the new one fades in over it.
 */
function turnSnowPattern(drift: SnowDrift, wind: WindState, dtS: number): void {
  if (drift.fromDeg === null) {
    drift.fromDeg = wind.direction
    drift.pattern = snowPatternFrom(wind.direction)
    return
  }
  drift.turned = Math.min(drift.turned + dtS / BLOWING_SNOW.turnS, 1)
  if (drift.turned < 1 || wind.speed <= 0) return
  if (bearingsApart(wind.direction, drift.fromDeg) <= BLOWING_SNOW.turnDeg) return
  drift.before = drift.pattern
  drift.pattern = snowPatternFrom(wind.direction)
  drift.fromDeg = wind.direction
  drift.turned = 0
}

/** Moves an offset on, and back by whole tiles, which does not show and keeps the shader's floats exact */
function carry(goneM: [number, number], tileM: readonly [number, number], alongM: number, acrossM: number): void {
  const wrapped = (value: number, size: number) => ((value % size) + size) % size
  goneM[0] = wrapped(goneM[0] + alongM, tileM[0])
  goneM[1] = wrapped(goneM[1] + acrossM, tileM[1])
}

function carryPattern(
  { axis, gustsM, groupsM }: SnowPattern,
  { eastMs, northMs }: DropWind,
  speeds: BlowingSnowSpeeds,
  dtS: number,
) {
  const alongM = (eastMs * axis[0] + northMs * axis[1]) * dtS
  const acrossM = (northMs * axis[0] - eastMs * axis[1]) * dtS
  carry(gustsM, BLOWING_SNOW.gustTileM, alongM * speeds.gusts, acrossM * speeds.gusts)
  carry(groupsM, BLOWING_SNOW.groupTileM, alongM * speeds.groups, acrossM * speeds.groups)
}

/**
 * Blows the snow over the ground along for one frame, in the wind the drops have: its gusts, and the swing of a variable
 * one. A change of wind changes how fast and which way the patterns go from here on, never where they are.
 *
 * @param drift - Stepped in place
 * @param wind - The weather store's wind
 * @param speeds - Shares of the wind that the two pictures go with
 * @param dtS - Seconds since the last step
 */
export function stepSnowDrift(drift: SnowDrift, wind: WindState, speeds: BlowingSnowSpeeds, dtS: number): void {
  stepDropWind(drift.wind, wind, dtS, drift.random)
  turnSnowPattern(drift, wind, dtS)
  carryPattern(drift.pattern, drift.wind, speeds, dtS)
  if (drift.turned < 1) carryPattern(drift.before, drift.wind, speeds, dtS)
}
