/**
 * Applies direct and ambient light factors to Cesium models and tilesets.
 */

import * as Cesium from 'cesium'
import {
  displayCode,
  groundShare,
  groundShareIn,
  type LightFactors,
  lightFactors,
  type OutsideLight,
} from '@/utils/naturalLight'

/**
 * Strength of the sun's white light by day on buildings, scenery and cabs: that of CesiumJS's own sun light. It is a
 * constant because the scene's light carries the ground's darkness, which would dim models twice.
 */
export const DAY_LIGHT = 2

/** Strength of the sun's white light by day on aircraft. */
export const AIRCRAFT_DAY_LIGHT = 1

/** An aircraft's ambient light over its direct light, on a flat white surface with the sun at 30 degrees. */
const AIRCRAFT_AMBIENT_RATIO = 1.73

/**
 * Factors on an aircraft's light of day, which darken it with the ground.
 *
 * @param light - The light outside
 * @returns The factors for `applySurfaceLight`, all 1 in the light of day
 */
export function aircraftLight(light: OutsideLight): LightFactors {
  return lightFactors(light, groundShare, AIRCRAFT_AMBIENT_RATIO)
}

/**
 * The factor on the colour CesiumJS mixes into an aircraft after lighting it, which darkens it to the ground's share.
 *
 * @param light - The light outside
 * @param isLinear - Whether the scene is drawn in high dynamic range: the colour is linear light there, a display code
 *   otherwise
 * @returns The factor, 1 in the light of day
 */
export function aircraftColorShare(light: OutsideLight, isLinear: boolean): number {
  const share = groundShareIn(light)
  return isLinear ? share : displayCode(share)
}

/**
 * Scales a Cesium model's or tileset's direct and image-based lighting.
 *
 * The light colour is always assigned, even at full direct light: Cesium rebuilds every drawn tile's draw commands, and
 * may recompile the facade shader, each time `lightColor` flips between defined and undefined, which would happen at
 * every dawn and dusk while the rendered picture is identical.
 *
 * A model without a light colour takes the scene's light, which `useNaturalLight` dims for the ground by a factor on
 * display codes, not on linear light: every model that is shown needs its light from here.
 *
 * @param target - Model or tileset with `lightColor` and `imageBasedLighting`
 * @param light - Factors from `lightFactors`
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
