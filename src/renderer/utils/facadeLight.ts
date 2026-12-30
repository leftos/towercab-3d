/**
 * The light outside as the facade shader of the OSM buildings reads it: the emissive light it adds by day is
 * reached by no light factor of CesiumJS, and it makes its night from the sun itself.
 */

import * as Cesium from 'cesium'
import { groundShareIn, type OutsideLight } from '@/utils/naturalLight'

/**
 * The facade shader's light uniforms, new for each shader since `setUniform` writes into them: `u_dayShare`
 * (default 1), the ground's share of its light of day, which scales the windows' reflection of the sky and the
 * day fills; and `u_nightOn` (default 0), 1 while the scene has a night at all, which the windows need to light and
 * the reflected sky needs to take the low sun's warm tint.
 *
 * @returns The uniforms, to spread into the shader's own
 */
export function facadeLightUniforms() {
  return {
    u_dayShare: { type: Cesium.UniformType.FLOAT, value: 1 },
    u_nightOn: { type: Cesium.UniformType.FLOAT, value: 0 },
  }
}

/**
 * Writes the light outside on a facade shader.
 *
 * @param shader - A shader made by `createFacadeShader`
 * @param light - The light outside
 */
export function applyFacadeLight(shader: Cesium.CustomShader, light: OutsideLight): void {
  shader.setUniform('u_dayShare', groundShareIn(light))
  shader.setUniform('u_nightOn', light.sunHeight === null ? 0 : 1)
}
