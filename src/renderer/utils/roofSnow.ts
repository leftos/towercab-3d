/**
 * Snow on hand-made scenery: the share of white on faces that look up, set on every scenery shader at once.
 * Scenery is drawn as models, which the ground's snow leaves out.
 */

import * as Cesium from 'cesium'

/** Shader uniform holding the share of white on level faces, 0 to 1 */
const ROOF_SNOW_UNIFORM = 'u_roofSnow'

const shaders = new Set<Cesium.CustomShader>()
let share = 0

/** The uniform a scenery shader needs for its snow */
export function roofSnowUniforms() {
  return { [ROOF_SNOW_UNIFORM]: { type: Cesium.UniformType.FLOAT, value: share } }
}

/** Lines of a scenery shader's main function that whiten what looks up; the model's own light falls on it */
export const ROOF_SNOW_LINES = `
  if (${ROOF_SNOW_UNIFORM} > 0.0) {
    vec3 upEC = czm_viewRotation * normalize(fsInput.attributes.positionWC);
    float lying = ${ROOF_SNOW_UNIFORM} * smoothstep(0.45, 0.75, dot(normalize(fsInput.attributes.normalEC), upEC));
    material.diffuse = mix(material.diffuse, vec3(0.84, 0.86, 0.88), lying);
    material.specular = mix(material.specular, vec3(0.02), lying);
    material.roughness = mix(material.roughness, 1.0, lying);
  }`

/** Keeps a shader in step with the snow until it is destroyed */
export function followRoofSnow(shader: Cesium.CustomShader): Cesium.CustomShader {
  shaders.add(shader)
  return shader
}

/** Sets the share of white on every scenery shader that is still alive */
export function setRoofSnow(next: number): void {
  if (next === share) return
  share = next
  for (const shader of shaders) {
    if (shader.isDestroyed()) shaders.delete(shader)
    else shader.setUniform(ROOF_SNOW_UNIFORM, share)
  }
}
