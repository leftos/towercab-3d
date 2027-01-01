import { FILM_PUDDLES, POOL_TOP_SHARE, WET_GROUND_LOOK } from '@/constants/weather'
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

/** Standing water whose pools cover what the puddles of a film do, millimetres */
const FILM_LIKE_MM = 0.5

/** Standing water from which the pools grow no further, millimetres */
const FULL_POOLS_MM = 12

/** How far the pools have grown, 0 up to FILM_LIKE_MM and 1 from FULL_POOLS_MM on, evenly in the logarithm of the water */
function poolGrowth(mm: number): number {
  const grown = Math.log(mm / FILM_LIKE_MM) / Math.log(FULL_POOLS_MM / FILM_LIKE_MM)
  return Math.min(Math.max(grown, 0), 1)
}

/**
 * The share of the ground that pools of standing water cover.
 *
 * @param mm - Standing water, millimetres
 * @returns 0 without water, the share of a film's puddles at FILM_LIKE_MM, POOL_TOP_SHARE from FULL_POOLS_MM on
 */
export function poolShare(mm: number): number {
  if (mm <= FILM_LIKE_MM) return (FILM_PUDDLES.share * Math.max(mm, 0)) / FILM_LIKE_MM
  return FILM_PUDDLES.share + (POOL_TOP_SHARE - FILM_PUDDLES.share) * poolGrowth(mm)
}

/**
 * How strongly a puddle shines over standing water: the shine of `WET_GROUND_LOOK`'s puddles up to FILM_LIKE_MM,
 * rising to 1 at FULL_POOLS_MM and no further.
 *
 * @param mm - Standing water, millimetres
 */
export function poolShine(mm: number): number {
  return WET_GROUND_LOOK.puddles + (1 - WET_GROUND_LOOK.puddles) * poolGrowth(mm)
}

/**
 * Where pools start in the puddle noise, by the share of the ground they cover: measured over a field of the
 * noise, with the soft edge of a film's puddles. The share rises along the rows.
 */
const POOL_EDGES: readonly (readonly [share: number, noiseFrom: number])[] = [
  [0, 0.9],
  [0.0043, 0.8],
  [0.03, 0.71],
  [0.104, 0.62],
  [FILM_PUDDLES.share, FILM_PUDDLES.noiseFrom],
  [0.35, 0.47],
  [0.477, 0.41],
  [0.542, 0.38],
  [0.667, 0.32],
]

/**
 * The noise at which a pool starts, so that pools cover a share of the ground: lower for a larger share, so
 * the same pools grow and run together.
 *
 * @param share - Share of the ground under pools, 0 to POOL_TOP_SHARE
 */
export function poolNoiseFrom(share: number): number {
  const next = POOL_EDGES.findIndex(([edgeShare]) => edgeShare >= share)
  if (next === 0) return POOL_EDGES[0][1]
  const [[fromShare, from], [toShare, to]] = POOL_EDGES.slice(next < 0 ? -2 : next - 1)
  const along = Math.min((share - fromShare) / (toShare - fromShare), 1)
  return along === 1 ? to : from + (to - from) * along
}

/** Standing water on its way to what the reports give, millimetres */
export interface StandingWater {
  /** Water drawn this frame */
  mm: number
  targetMm: number
  /** Pace of the rise, millimetres a second */
  paceMmS: number
}

/**
 * The standing water after one more frame: the first value of a place at once, every rise over WETTING_S, and a
 * fall at once.
 *
 * @param previous - The water after the last frame, or null without any known
 * @param targetMm - Water the reports give now, or null when none does
 * @param dtS - Seconds since the last frame, however long; a negative time counts as 0
 */
export function nextStandingWater(
  previous: StandingWater | null,
  targetMm: number | null,
  dtS: number,
): StandingWater | null {
  if (targetMm === null) return null
  if (!previous || targetMm <= previous.mm) return { mm: targetMm, targetMm, paceMmS: 0 }
  const paceMmS = targetMm === previous.targetMm ? previous.paceMmS : (targetMm - previous.mm) / WETTING_S
  return { mm: Math.min(previous.mm + paceMmS * Math.max(dtS, 0), targetMm), targetMm, paceMmS }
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
