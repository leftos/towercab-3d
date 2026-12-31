/**
 * How high the rain and snow go: up to the top of the clouds they fall from, thinning out through the upper part
 * of those. A METAR does not say which of its layers rains, so the rule here chooses. Pure of Cesium and the stores.
 */

import { CLOUD_CEILING_COVERAGE_THRESHOLD } from '@/constants/weather'
import { smoothstep } from '@/utils/geoMath'

/** Most of a cloud's height that the rain thins out over, meters */
const RAIN_FADE_MAX_M = 300

/** Most clear air between a cloud and one above it that rains through it, meters */
const RAIN_GAP_MAX_M = 2000

/** One cloud layer, as the rule sees it */
export interface RainLayer {
  /** Cloud base in meters above the ground */
  baseM: number
  thicknessM: number
  /** Sky fraction covered, 0..1 */
  coverage: number
  /** Whether the layer is a CB or TCU */
  isStorm: boolean
}

/** Where the rain ends */
export interface RainCeiling {
  /** Height above the ground from which there is none, meters */
  topM: number
  /** Height under `topM` over which it thins out, meters */
  fadeM: number
}

function topOf({ baseM, thicknessM }: RainLayer): number {
  return baseM + thicknessM
}

/** Whether rain can be told to fall from a layer: a ceiling, or a CB or TCU of any cover */
function isRainCloud({ coverage, isStorm }: RainLayer): boolean {
  return isStorm || coverage >= CLOUD_CEILING_COVERAGE_THRESHOLD
}

/**
 * Where the rain under these layers ends. From the lowest layer the top climbs through each layer whose base is at
 * most RAIN_GAP_MAX_M above the top reached so far. The first ceiling (CLOUD_CEILING_COVERAGE_THRESHOLD), CB or TCU it
 * reaches is where the rain clouds start, and from there only those count; without one it is the highest top reached.
 * The rain thins out over the upper half of the layer that sets the top, at most RAIN_FADE_MAX_M.
 *
 * @param layers - Every reported layer, lowest base first
 * @returns Null without a layer: the rain has no end then
 */
export function rainCeilingOf(layers: readonly RainLayer[]): RainCeiling | null {
  if (layers.length === 0) return null
  let highest = layers[0]
  for (const layer of layers) {
    if (layer.baseM > topOf(highest) + RAIN_GAP_MAX_M) break
    const isFirstRainCloud = isRainCloud(layer) && !isRainCloud(highest)
    const isHigher = topOf(layer) > topOf(highest) && isRainCloud(layer) === isRainCloud(highest)
    if (isFirstRainCloud || isHigher) highest = layer
  }
  return { topM: topOf(highest), fadeM: Math.min(highest.thicknessM / 2, RAIN_FADE_MAX_M) }
}

/**
 * Share of the rain there is at a height.
 *
 * @param heightM - Height above the ground, meters
 * @returns 1 up to `fadeM` under the ceiling, easing to 0 at it
 */
export function rainShareAt({ topM, fadeM }: RainCeiling, heightM: number): number {
  return 1 - smoothstep((heightM - (topM - fadeM)) / fadeM)
}
