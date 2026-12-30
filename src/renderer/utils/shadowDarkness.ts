/**
 * Conversion between the app's shadow darkness setting and Cesium's `ShadowMap.darkness`, and how sun shadows
 * soften as the sun sinks.
 *
 * The two run in opposite directions. The setting is how dark a shadow is drawn:
 * 0 makes shadows invisible and 1 makes them black. Cesium's value is the light left
 * in a shadowed pixel, its shader taking `max(visibility, darkness)`: 0 is black and
 * 1 is no shadow at all.
 */

import {
  displayFactor,
  FULL_SUN_SHARE,
  groundShareIn,
  hdrFactor,
  type OutsideLight,
  sunShare,
  undoDisplayFactor,
  undoHdrFactor,
} from '@/utils/naturalLight'

/**
 * Converts the app's shadow darkness setting to Cesium's `ShadowMap.darkness`.
 *
 * Args:
 *   shadowDarkness: The setting, 0 (invisible shadows) to 1 (black shadows). A value
 *     outside that range is clamped to it.
 *
 * Returns:
 *   Cesium's darkness, 1 (no shadow) to 0 (black).
 */
export function toCesiumShadowDarkness(shadowDarkness: number): number {
  return Math.min(1, Math.max(0, 1 - shadowDarkness))
}

/** What the darkness of a viewport's sun shadows follows from. */
export interface SunShadowInput {
  /** The real sun's elevation in degrees, or null until it is known. */
  sunElevationDeg: number | null
  /** The light outside, as the viewport takes it. */
  light: OutsideLight
  /** The setting, 0 (invisible shadows) to 1 (black shadows), as it is by day. */
  shadowDarkness: number
  /** Whether the viewport draws in high dynamic range, where Cesium darkens linear light and not display codes. */
  isHdr: boolean
}

/**
 * Cesium's darkness for sun shadows. A shadow takes away only the sun's own part of the light, so it takes less of the
 * ground's as that part falls with a sinking sun or coming clouds, and none with the sun down.
 *
 * Args:
 *   input: The sun, the light outside, the setting and the range drawn in.
 *
 * Returns:
 *   Cesium's darkness, 1 (no shadow) to 0 (black); the setting's own while the sun's elevation is not known.
 */
export function sunShadowDarkness({ sunElevationDeg, light, shadowDarkness, isHdr }: SunShadowInput): number {
  const byDay = toCesiumShadowDarkness(shadowDarkness)
  if (sunElevationDeg === null) return byDay
  const [factor, undo] = isHdr ? [hdrFactor, undoHdrFactor] : [displayFactor, undoDisplayFactor]
  const ground = groundShareIn(light)
  const loss = ((1 - undo(byDay)) * sunShare(sunElevationDeg, light.cloudCover)) / FULL_SUN_SHARE
  return factor(ground * (1 - loss)) / factor(ground)
}
