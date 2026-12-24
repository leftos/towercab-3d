/**
 * Light on scenery models: the buildings' day and night light, dimmer reflections at night, and the
 * glTF emissive channel as the lights that come on after dusk.
 */

import * as Cesium from 'cesium'
import { SCENERY_NIGHT_REFLECTION } from '@/constants'
import { facadeNightAt, surfaceLight } from '@/utils/nightBrightness'
import { applySurfaceLight } from '@/utils/surfaceLight'

/** Shader uniform holding the share of the emissive light that shows, 0 to 1. */
export const NIGHT_GLOW_UNIFORM = 'u_nightGlow'

/**
 * How far scenery lights are on: the facade shader's night curve, so they come on with the windows
 * of the OSM buildings around them.
 *
 * @param sunElevation - Sun elevation in degrees, or null before it is known
 * @returns 0 by day or while the sun is unknown, 1 at full night
 */
export function sceneryNightGlow(sunElevation: number | null): number {
  return sunElevation === null ? 0 : facadeNightAt(sunElevation)
}

/**
 * Creates the shader that scales a model's emissive light by `NIGHT_GLOW_UNIFORM`. Models can share
 * it, since Cesium leaves a model's shader alive when the model is destroyed; the caller destroys it.
 *
 * @param nightGlow - The glow to start with, from `sceneryNightGlow`
 * @returns A new shader
 */
export function createSceneryShader(nightGlow: number): Cesium.CustomShader {
  return new Cesium.CustomShader({
    uniforms: { [NIGHT_GLOW_UNIFORM]: { type: Cesium.UniformType.FLOAT, value: nightGlow } },
    fragmentShaderText: `
void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
  material.emissive *= ${NIGHT_GLOW_UNIFORM};
}`,
  })
}

/**
 * Lights a scenery model like the buildings around it, with its reflections cut further at night.
 *
 * @param model - Scenery model to light
 * @param scene - Cesium scene holding the light to scale
 * @param sunElevation - Sun elevation in degrees, or null before it is known
 * @param settings - Lighting and night darkening settings, as `surfaceLight` takes them
 */
export function applySceneryLight(
  model: Pick<Cesium.Model, 'lightColor' | 'imageBasedLighting'>,
  scene: Cesium.Scene,
  sunElevation: number | null,
  settings: Parameters<typeof surfaceLight>[1],
): void {
  applySurfaceLight(model, scene, surfaceLight(sunElevation, settings))
  // Cesium's factor holds the diffuse part in x and the reflected part in y.
  const { x, y } = model.imageBasedLighting.imageBasedLightingFactor
  const reflection = 1 - (1 - SCENERY_NIGHT_REFLECTION) * sceneryNightGlow(sunElevation)
  model.imageBasedLighting.imageBasedLightingFactor = new Cesium.Cartesian2(x, y * reflection)
}
