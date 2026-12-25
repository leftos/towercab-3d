import type { PrecipitationState } from '@/types'
import { dropTargets } from '@/utils/precipitationDrops'

/**
 * How wet the ground is, 0 (dry) to 1 (soaked): the wetness a rain rate keeps up, and the pace at
 * which the ground gets there. Only rain wets it; snow and ice pellets do not.
 */

/** Time heavy rain takes to soak dry ground, seconds */
export const WETTING_S = 60

/** Time soaked ground takes to dry, seconds */
export const DRYING_S = 600

/** Longest time one frame counts for, seconds */
const WETNESS_FRAME_MAX_S = 1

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
 * Moves the wetness towards what the rain keeps up, by one frame and never past it.
 *
 * @param wetness - Wetness after the last frame
 * @param rainRateMmH - Rain rate in millimetres an hour
 * @param dtS - Seconds since the last frame; counts for one second at most
 */
export function stepGroundWetness(wetness: number, rainRateMmH: number, dtS: number): number {
  const target = steadyWetness(rainRateMmH)
  const seconds = Math.min(Math.max(dtS, 0), WETNESS_FRAME_MAX_S)
  if (wetness < target) return Math.min(wetness + seconds / WETTING_S, target)
  return Math.max(wetness - seconds / DRYING_S, target)
}

/** The weather store and the viewer's place, as `nextGroundWetness` reads them */
export interface WetnessWeather {
  airportIcao: string | null
  /** The store's `lastFetchTime`: moves with every weather written, 0 once the store is cleared */
  fetchTimeMs: number
  /** Whether the store holds any weather */
  hasWeather: boolean
  rainRateMmH: number
}

/** The wetness of the ground at one airport */
export interface GroundWetness {
  /** 0 (dry) to 1 (soaked) */
  wetness: number
  airportIcao: string | null
  /** Whether weather for this airport has come; until then the ground is dry */
  settled: boolean
  /** The last `lastFetchTime` that belonged to the ground's state: the one to differ from while not settled */
  fetchTimeMs: number
}

/**
 * The ground after one more frame. The first weather of an airport applies at once,
 * since how long it has rained there is not known; every later change is a ramp.
 *
 * @param previous - The ground after the last frame, or null before the first
 * @param weather - The store and the viewer's place now
 * @param dtS - Seconds since the last frame
 */
export function nextGroundWetness(previous: GroundWetness | null, weather: WetnessWeather, dtS: number): GroundWetness {
  const { airportIcao, fetchTimeMs, rainRateMmH } = weather
  if (previous?.settled && previous.airportIcao === airportIcao) {
    return { ...previous, fetchTimeMs, wetness: stepGroundWetness(previous.wetness, rainRateMmH, dtS) }
  }
  const settled = previous ? fetchTimeMs > 0 && fetchTimeMs !== previous.fetchTimeMs : weather.hasWeather
  return {
    airportIcao,
    settled,
    fetchTimeMs: settled || !previous ? fetchTimeMs : previous.fetchTimeMs,
    wetness: settled ? steadyWetness(rainRateMmH) : 0,
  }
}
