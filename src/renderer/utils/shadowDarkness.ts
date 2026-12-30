/**
 * Conversion between the app's shadow darkness setting and Cesium's `ShadowMap.darkness`, and the fade of sun
 * shadows near the horizon.
 *
 * The two run in opposite directions. The setting is how dark a shadow is drawn:
 * 0 makes shadows invisible and 1 makes them black. Cesium's value is the light left
 * in a shadowed pixel, its shader taking `max(visibility, darkness)`: 0 is black and
 * 1 is no shadow at all.
 */

import { SUN_ELEVATION_DAY, SUN_SHADOW_FADE_DEG } from '@/constants'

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

/**
 * How much of the shadow darkness setting the sun's shadows have, so that they fade out before sunset and in after
 * sunrise instead of ending at once.
 *
 * Args:
 *   sunElevationDeg: Sun elevation above the horizon in degrees, or null until it is known.
 *
 * Returns:
 *   1 (whole) from `SUN_SHADOW_FADE_DEG` up and while the elevation is not known, falling evenly to 0 at the horizon.
 */
export function sunShadowStrength(sunElevationDeg: number | null): number {
  if (sunElevationDeg === null) return 1
  return Math.min(1, Math.max(0, (sunElevationDeg - SUN_ELEVATION_DAY) / SUN_SHADOW_FADE_DEG))
}
