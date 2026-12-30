/**
 * Applies direct and ambient light factors to Cesium models and tilesets.
 */

import * as Cesium from 'cesium'
import type { LightFactors } from '@/utils/naturalLight'

/**
 * Strength of the sun's white light by day on buildings, scenery and cabs: that of CesiumJS's own sun light. It is a
 * constant because the scene's light carries the ground's darkness, which would dim models twice.
 */
export const DAY_LIGHT = 2

/** Strength of the sun's white light by day on aircraft. */
export const AIRCRAFT_DAY_LIGHT = 1

/**
 * Scales a Cesium model's or tileset's direct and image-based lighting.
 *
 * The light colour is always assigned, even at full direct light: Cesium rebuilds every drawn tile's draw commands, and
 * may recompile the facade shader, each time `lightColor` flips between defined and undefined, which would happen at
 * every dawn and dusk while the rendered picture is identical.
 *
 * @param target - Model or tileset with `lightColor` and `imageBasedLighting`
 * @param light - Factors from `lightFactors` or `surfaceLight`
 * @param dayLight - The target's direct light by day: `DAY_LIGHT` or `AIRCRAFT_DAY_LIGHT`
 */
export function applySurfaceLight(
  target: Pick<Cesium.Model, 'lightColor' | 'imageBasedLighting'>,
  light: LightFactors,
  dayLight: number,
): void {
  const strength = dayLight * light.direct
  const [red, green, blue] = light.tint
  target.lightColor = new Cesium.Cartesian3(red * strength, green * strength, blue * strength)
  const lighting = target.imageBasedLighting
  const allowed = Math.min(1, light.ambient)
  lighting.imageBasedLightingFactor = new Cesium.Cartesian2(allowed, allowed)
  // CesiumJS's setter throws above 1, though its shader only multiplies by the factor it holds.
  lighting.imageBasedLightingFactor.x = light.ambient
  lighting.imageBasedLightingFactor.y = light.ambient
}
