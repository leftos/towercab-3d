import type { PrecipitationState } from '@/types'
import { cameraJumped } from '@/utils/lightning'
import { dropTargets } from '@/utils/precipitationDrops'

/**
 * How wet the ground is, 0 (dry) to 1 (soaked): the wetness a rain rate keeps up, and the pace at
 * which the ground gets there. Only rain wets it; snow and ice pellets do not.
 */

/** Time heavy rain takes to soak dry ground, seconds */
export const WETTING_S = 60

/** Time soaked ground takes to dry, seconds */
export const DRYING_S = 600

/** Rain rate at which the ground is at 1 - 1/e of soaked, millimetres an hour */
const WETNESS_RATE_SCALE_MM_H = 1.1

/**
 * The wetness that goes on at a steady rain rate.
 *
 * @param rainRateMmH - Rain rate in millimetres an hour
 * @returns 0 without rain, rising towards 1
 */
export function steadyWetness(rainRateMmH: number): number {
  return rainRateMmH > 0 ? 1 - Math.exp(-rainRateMmH / WETNESS_RATE_SCALE_MM_H) : 0
}

/**
 * The rain rate that wets the ground: the one the drops are drawn at, whatever share of them is drawn.
 *
 * @param precipitation - The weather store's precipitation
 * @returns Millimetres an hour; 0 for snow, ice pellets and no precipitation
 */
export function groundRainRate(precipitation: PrecipitationState): number {
  return dropTargets(precipitation, 1, 1).rain.rateMmH
}

/**
 * Moves the wetness towards what the rain keeps up, by the time since the last frame and never past it.
 *
 * @param wetness - Wetness after the last frame
 * @param rainRateMmH - Rain rate in millimetres an hour
 * @param dtS - Seconds since the last frame, however long; a negative time counts as 0
 */
export function stepGroundWetness(wetness: number, rainRateMmH: number, dtS: number): number {
  const target = steadyWetness(rainRateMmH)
  const seconds = Math.max(dtS, 0)
  if (wetness < target) return Math.min(wetness + seconds / WETTING_S, target)
  return Math.max(wetness - seconds / DRYING_S, target)
}

/** The weather store and the viewer's place, as `nextGroundWetness` reads them */
export interface WetnessWeather {
  airportIcao: string | null
  /** Null while the store knows no camera position */
  cameraPosition: { lat: number; lon: number } | null
  /** The store's `lastFetchTime`: moves with every weather written, 0 once the store is cleared */
  fetchTimeMs: number
  /** Whether the store holds any weather */
  hasWeather: boolean
  rainRateMmH: number
}

/** What one frame gives the ramp of the rain drawn */
export interface RainStep {
  /** Rate the ramp goes by, millimetres an hour; null to hold it where it is */
  mmH: number | null
  /** Whether the rate applies at once, as the first weather of a place does */
  atOnce: boolean
}

/** The wetness of the ground where the viewer is */
export interface GroundWetness {
  /** 0 (dry) to 1 (soaked) */
  wetness: number
  airportIcao: string | null
  /** The last camera position known */
  cameraPosition: { lat: number; lon: number } | null
  /** Whether the ground follows the store's weather; until then the next weather written applies at once */
  settled: boolean
  /** The last `lastFetchTime` that belonged to the ground's state: the one to differ from while not settled */
  fetchTimeMs: number
  rain: RainStep
}

/** The rain of a frame that waits for the next weather: none at a new airport at once, drying with a cleared store */
function waitingRain(switched: boolean, dries: boolean): RainStep {
  if (switched) return { mmH: 0, atOnce: true }
  return { mmH: dries ? 0 : null, atOnce: false }
}

/** Whether the store was emptied and holds no weather */
function isCleared({ fetchTimeMs, hasWeather }: WetnessWeather): boolean {
  return fetchTimeMs === 0 && !hasWeather
}

/** Whether the camera jumped without an airport selected; with one, the ground is the airport's */
function jumpedAway(previous: GroundWetness, { airportIcao, cameraPosition }: WetnessWeather): boolean {
  if (airportIcao !== null || !previous.cameraPosition || !cameraPosition) return false
  return cameraJumped(previous.cameraPosition, cameraPosition)
}

/**
 * The ground after one more frame. The first weather of a place applies at once,
 * since how long it has rained there is not known; every later change is a ramp.
 * Another airport's ground is dry until its weather comes. A camera jump without
 * an airport holds the ground as it is until the next weather, and a cleared store
 * dries it meanwhile.
 *
 * @param previous - The ground after the last frame, or null before the first
 * @param weather - The store and the viewer's place now
 * @param dtS - Seconds since the last frame
 */
export function nextGroundWetness(previous: GroundWetness | null, weather: WetnessWeather, dtS: number): GroundWetness {
  const { airportIcao, fetchTimeMs, hasWeather, rainRateMmH } = weather
  const cameraPosition = weather.cameraPosition ?? previous?.cameraPosition ?? null
  const settledAt = (wetness: number, atOnce: boolean) => {
    const rain = { mmH: rainRateMmH, atOnce }
    return { airportIcao, cameraPosition, settled: true, fetchTimeMs, wetness, rain }
  }
  if (!previous) {
    const first = settledAt(hasWeather ? steadyWetness(rainRateMmH) : 0, true)
    return hasWeather ? first : { ...first, settled: false, rain: { mmH: 0, atOnce: true } }
  }

  const switched = airportIcao !== null && airportIcao !== previous.airportIcao
  const jumped = jumpedAway(previous, weather)
  const cleared = isCleared(weather)
  if (previous.settled && !switched && !jumped && !cleared) {
    return settledAt(stepGroundWetness(previous.wetness, rainRateMmH, dtS), false)
  }
  if (fetchTimeMs > 0 && fetchTimeMs !== previous.fetchTimeMs) return settledAt(steadyWetness(rainRateMmH), true)
  const dries = cleared && !jumped
  const waiting = { ...previous, airportIcao, cameraPosition, settled: false, rain: waitingRain(switched, dries) }
  if (switched) return { ...waiting, wetness: 0 }
  return dries ? { ...waiting, wetness: stepGroundWetness(previous.wetness, 0, dtS) } : waiting
}
