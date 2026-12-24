/**
 * Light on scenery models: the buildings' day and night light, dimmer reflections at night, and the
 * glTF emissive channel as the lights that come on after dusk.
 */

import * as Cesium from 'cesium'
import { SCENERY_NIGHT_REFLECTION } from '@/constants'
import { lampLit } from '@/utils/lampFlash'
import { facadeNightAt, surfaceLight } from '@/utils/nightBrightness'
import { applySurfaceLight } from '@/utils/surfaceLight'

/** Shader uniform holding the share of the emissive light that shows, 0 to 1. */
export const NIGHT_GLOW_UNIFORM = 'u_nightGlow'

/** Shader uniform holding 1 while a flashing lamp is lit and 0 while it is dark. */
export const LAMP_ON_UNIFORM = 'u_lampOn'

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
 * Creates the shader that scales a model's emissive light by `NIGHT_GLOW_UNIFORM` and switches a
 * marked material's light with `LAMP_ON_UNIFORM`. Models can share it, since Cesium leaves a model's
 * shader alive when the model is destroyed; the caller destroys it.
 *
 * @param nightGlow - The glow to start with, from `sceneryNightGlow`
 * @returns A new shader
 */
export function createSceneryShader(nightGlow: number): Cesium.CustomShader {
  return new Cesium.CustomShader({
    uniforms: {
      [NIGHT_GLOW_UNIFORM]: { type: Cesium.UniformType.FLOAT, value: nightGlow },
      [LAMP_ON_UNIFORM]: { type: Cesium.UniformType.FLOAT, value: 1 },
    },
    fragmentShaderText: `
void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
  if (any(lessThan(material.emissive, vec3(0.0)))) {
    material.emissive = abs(material.emissive) * ${LAMP_ON_UNIFORM};
  }
  material.emissive *= ${NIGHT_GLOW_UNIFORM};
}`,
  })
}

/**
 * Owns the scenery shaders of one viewport: one shared steady shader for models without flashing
 * lights, and one shared shader per flashing rate.
 */
export class SceneryShaders {
  private glow: number
  private steady: Cesium.CustomShader | null = null
  private readonly timed = new Map<number, Cesium.CustomShader>()

  constructor(nightGlow: number) {
    this.glow = nightGlow
  }

  /**
   * The shader a model with this flashing rate draws with, created on first use with the current glow.
   *
   * @param flashesPerMinute - The model's flashing rate, or null when it has no flashing light
   * @returns The shared shader for that rate, or the shared steady shader
   */
  shaderFor(flashesPerMinute: number | null): Cesium.CustomShader {
    if (flashesPerMinute === null) {
      this.steady ??= createSceneryShader(this.glow)
      return this.steady
    }
    let shader = this.timed.get(flashesPerMinute)
    if (!shader) {
      shader = createSceneryShader(this.glow)
      this.timed.set(flashesPerMinute, shader)
    }
    return shader
  }

  /**
   * Sets the night glow on every shader and keeps it for shaders created later.
   *
   * @param glow - The glow, from `sceneryNightGlow`
   */
  setNightGlow(glow: number): void {
    this.glow = glow
    for (const shader of this.all()) {
      shader.setUniform(NIGHT_GLOW_UNIFORM, glow)
    }
  }

  /**
   * Turns each flashing rate's lamp on or off for the given time.
   *
   * @param nowMs - Wall-clock time in milliseconds since the epoch
   * @returns True only when a lamp changed while the night glow is above 0, so a new frame is needed
   */
  stepLamps(nowMs: number): boolean {
    let changed = false
    for (const [rate, shader] of this.timed) {
      const lit = lampLit(nowMs, rate) ? 1 : 0
      if (shader.uniforms[LAMP_ON_UNIFORM].value === lit) continue
      shader.setUniform(LAMP_ON_UNIFORM, lit)
      changed = true
    }
    return changed && this.glow > 0
  }

  /** Destroys every shader this owns. */
  destroy(): void {
    for (const shader of this.all()) shader.destroy()
    this.steady = null
    this.timed.clear()
  }

  private all(): Cesium.CustomShader[] {
    return [...(this.steady ? [this.steady] : []), ...this.timed.values()]
  }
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
