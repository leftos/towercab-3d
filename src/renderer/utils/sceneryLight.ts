/**
 * Light on scenery models and the OSM buildings tileset: their day sky greyed with ground bounce,
 * their night light, dimmer reflections at night, and, on scenery models, the glTF emissive channel
 * as the lights that come on after dusk.
 * A tower cab is lit for the eye inside it: the same sky with more ground bounce, lifted by day, and dimmed at night
 * less than the imagery outside.
 */

import * as Cesium from 'cesium'
import {
  CAB_DAY_BOUNCE,
  SCENERY_DAY_BOUNCE,
  SCENERY_NIGHT_REFLECTION,
  SCENERY_NIGHT_SKY_ABOVE,
  SCENERY_NIGHT_SKY_SIDE,
  SCENERY_SKY_GREY,
} from '@/constants'
import { CAB_SHADOW_MARKER } from '@/utils/cabShadow'
import { lampLit } from '@/utils/lampFlash'
import { cabNightFactor, facadeNightAt, smoothstep, surfaceLight } from '@/utils/nightBrightness'
import { applySurfaceLight } from '@/utils/surfaceLight'

/** Shader uniform holding the share of the emissive light that shows, 0 to 1. */
export const NIGHT_GLOW_UNIFORM = 'u_nightGlow'

/** Shader uniform holding 1 while a flashing lamp is lit and 0 while it is dark. */
export const LAMP_ON_UNIFORM = 'u_lampOn'

/** How much brighter than a scenery model a cab's sky is in full day. */
const CAB_DAY_GAIN = 2.2

/**
 * How much more ambient light than the night factor leaves a cab keeps under the default darkening or a stronger one,
 * as a share of it.
 */
const CAB_NIGHT_GAIN = 0.75

/** The night factor from which down the whole gain holds: that of the default night darkening. */
const CAB_FULL_GAIN_FACTOR = 0.405

/** Sun elevation in degrees from which a cab has its full day gain. */
const CAB_FULL_DAY_SUN_ELEVATION = 10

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
  return emissiveShader(nightGlow, '')
}

/** The shader of `createSceneryShader`, with lines before its main function. */
function emissiveShader(nightGlow: number, header: string): Cesium.CustomShader {
  return new Cesium.CustomShader({
    uniforms: {
      [NIGHT_GLOW_UNIFORM]: { type: Cesium.UniformType.FLOAT, value: nightGlow },
      [LAMP_ON_UNIFORM]: { type: Cesium.UniformType.FLOAT, value: 1 },
    },
    fragmentShaderText: `${header}
void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
  if (any(lessThan(material.emissive, vec3(0.0)))) {
    material.emissive = abs(material.emissive) * ${LAMP_ON_UNIFORM};
  }
  material.emissive *= ${NIGHT_GLOW_UNIFORM};
}`,
  })
}

/** The line that marks a shader as a cab's for `cabShadow`. */
const CAB_HEADER = `#define ${CAB_SHADOW_MARKER}`

/** Creates the shader of a cab without a flashing light: it changes nothing, so the emissive light shows day and night. */
function createCabShader(): Cesium.CustomShader {
  return new Cesium.CustomShader({
    fragmentShaderText: `${CAB_HEADER}
void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {}`,
  })
}

/**
 * Owns the scenery shaders of one viewport: one shared steady shader for models without flashing
 * lights, and one shared shader per flashing rate. Cabs have a set of their own, marked for their shadows.
 */
export class SceneryShaders {
  private glow: number
  private steady: Cesium.CustomShader | null = null
  private cabSteady: Cesium.CustomShader | null = null
  private readonly timed = new Map<number, Cesium.CustomShader>()
  private readonly cabTimed = new Map<number, Cesium.CustomShader>()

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
    return this.timedShader(this.timed, flashesPerMinute, '')
  }

  /**
   * The shader a tower cab with this flashing rate draws with, created on first use with the current glow.
   *
   * @param flashesPerMinute - The cab's flashing rate, or null when it has no flashing light
   * @returns The cabs' shared shader for that rate, or their steady shader, which leaves the emissive light as it is
   */
  cabShaderFor(flashesPerMinute: number | null): Cesium.CustomShader {
    if (flashesPerMinute === null) {
      this.cabSteady ??= createCabShader()
      return this.cabSteady
    }
    return this.timedShader(this.cabTimed, flashesPerMinute, CAB_HEADER)
  }

  /**
   * Sets the night glow on every shader and keeps it for shaders created later.
   *
   * @param glow - The glow, from `sceneryNightGlow`
   */
  setNightGlow(glow: number): void {
    this.glow = glow
    for (const shader of this.glowing()) {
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
    for (const [rate, shader] of [...this.timed, ...this.cabTimed]) {
      const lit = lampLit(nowMs, rate) ? 1 : 0
      if (shader.uniforms[LAMP_ON_UNIFORM].value === lit) continue
      shader.setUniform(LAMP_ON_UNIFORM, lit)
      changed = true
    }
    return changed && this.glow > 0
  }

  /** Destroys every shader this owns. */
  destroy(): void {
    for (const shader of this.glowing()) shader.destroy()
    this.cabSteady?.destroy()
    this.steady = null
    this.cabSteady = null
    this.timed.clear()
    this.cabTimed.clear()
  }

  private timedShader(shaders: Map<number, Cesium.CustomShader>, rate: number, header: string): Cesium.CustomShader {
    let shader = shaders.get(rate)
    if (!shader) {
      shader = emissiveShader(this.glow, header)
      shaders.set(rate, shader)
    }
    return shader
  }

  /** The shaders that follow the night glow: all but the steady cab's. */
  private glowing(): Cesium.CustomShader[] {
    return [...(this.steady ? [this.steady] : []), ...this.timed.values(), ...this.cabTimed.values()]
  }
}

/** The parts of a Cesium model or tileset that scenery light touches. */
type SceneryLightModel = Pick<Cesium.Model, 'lightColor' | 'imageBasedLighting'> & {
  environmentMapManager?: unknown
}

/** Cesium's type file declares the harmonics always set, though unset selects the sky of the atmosphere. */
type SceneryLighting = {
  imageBasedLightingFactor: Cesium.Cartesian2
  sphericalHarmonicCoefficients?: Cesium.Cartesian3[]
}

/** A model's environment-map harmonics, which Cesium leaves out of its type file. */
type EnvironmentMapManager = {
  sphericalHarmonicCoefficients?: Cesium.Cartesian3[]
}

/**
 * Whether a model's environment-map harmonics are still Cesium's default, which they hold until its
 * map is built.
 *
 * @param model - Model whose environment map to read
 * @returns True while the first coefficient is absent or Cesium's default
 */
function stillOnDefaultHarmonics(model: { environmentMapManager?: unknown }): boolean {
  const manager = model.environmentMapManager as EnvironmentMapManager | undefined
  const first = manager?.sphericalHarmonicCoefficients?.[0]
  const fallback = Cesium.DynamicEnvironmentMapManager.DEFAULT_SPHERICAL_HARMONIC_COEFFICIENTS[0]
  return first === undefined || Cesium.Cartesian3.equalsEpsilon(first, fallback, Cesium.Math.EPSILON14)
}

/**
 * Rewrites a model's or tileset's light whenever CesiumJS builds its environment map: after it lands
 * and again when the sky box, the hour or the place changes. The light copies the map, so it is
 * written again each time.
 *
 * @param scene - Cesium scene whose rendered frames are watched
 * @param lit - Model or tileset whose environment map to watch
 * @param rewrite - Writes the light from the map that holds
 * @returns Stops the watching
 */
export function watchSkyMap(
  scene: Cesium.Scene,
  lit: SceneryLightModel,
  rewrite: () => void,
): Cesium.Event.RemoveCallback {
  const firstHarmonic = () =>
    (lit.environmentMapManager as EnvironmentMapManager | undefined)?.sphericalHarmonicCoefficients?.[0]
  let seen = firstHarmonic()
  return scene.postRender.addEventListener(() => {
    const current = firstHarmonic()
    if (current === seen) return
    seen = current
    rewrite()
  })
}

/** A harmonic coefficient channel, 0 where the model has none. */
function skyChannel(sky: Cesium.Cartesian3 | undefined, axis: 'x' | 'y' | 'z'): number {
  return sky ? sky[axis] : 0
}

/** Ground bounce on coefficient i by day: full on undersides, half on walls, none on roofs. */
function groundBounce(i: number, bounce: number): number {
  if (i === 0) return bounce
  if (i === 1) return -bounce
  return 0
}

/** The grey night sky's value on coefficient i: side light on walls, the rest above on roofs, else 0. */
function nightSky(i: number): number {
  if (i === 0) return SCENERY_NIGHT_SKY_SIDE
  if (i === 1) return SCENERY_NIGHT_SKY_ABOVE - SCENERY_NIGHT_SKY_SIDE
  return 0
}

/**
 * Blends the model's own day sky, greyed and lifted by ground bounce, into the grey night sky as the
 * glow rises.
 */
function writeSky(
  target: Cesium.Cartesian3[],
  own: Cesium.Cartesian3[] | undefined,
  weight: number,
  dayBounce: number,
): void {
  for (let i = 0; i < target.length; i++) {
    const sky = own?.[i]
    const x = skyChannel(sky, 'x')
    const y = skyChannel(sky, 'y')
    const z = skyChannel(sky, 'z')
    const luminance = 0.2126 * x + 0.7152 * y + 0.0722 * z
    const bounce = groundBounce(i, dayBounce)
    const night = nightSky(i)
    const dayX = x + (luminance - x) * SCENERY_SKY_GREY + bounce
    const dayY = y + (luminance - y) * SCENERY_SKY_GREY + bounce
    const dayZ = z + (luminance - z) * SCENERY_SKY_GREY + bounce
    target[i].x = dayX + (night - dayX) * weight
    target[i].y = dayY + (night - dayY) * weight
    target[i].z = dayZ + (night - dayZ) * weight
  }
}

/**
 * Applies the sky on a scenery model or tileset: its own day sky by day, greyed and lifted by ground
 * bounce, and the grey night sky as the glow rises. By day, a target whose map is not built gets a
 * plain copy of Cesium's default harmonics, which is what Cesium draws without an array of its own.
 *
 * Each target keeps one coefficient array, set on the first call and edited in place from then on: a
 * tile's draw commands hold the array they were built with, and only tiles updated in the frame where
 * it appears or goes are rebuilt. It is never set back to undefined.
 *
 * @param dayBounce - Neutral light from the ground by day
 * @returns Whether it wrote the model's coefficients afresh
 */
function applySky(model: SceneryLightModel, glow: number, dayBounce: number): boolean {
  const lighting = model.imageBasedLighting as unknown as SceneryLighting
  const manager = model.environmentMapManager as EnvironmentMapManager | undefined
  if (!manager) return false
  const own =
    manager.sphericalHarmonicCoefficients ?? Cesium.DynamicEnvironmentMapManager.DEFAULT_SPHERICAL_HARMONIC_COEFFICIENTS
  const isUnbuilt = stillOnDefaultHarmonics(model)
  // Cesium's setter shifts the current array into the field its frame compares against, so assigning
  // it a second time before that frame would hide the change it has already taken.
  if (!lighting.sphericalHarmonicCoefficients) {
    lighting.sphericalHarmonicCoefficients = Array.from({ length: 9 }, () => new Cesium.Cartesian3())
  }
  const target = lighting.sphericalHarmonicCoefficients
  if (isUnbuilt && glow <= 0) {
    for (let i = 0; i < target.length; i++) Cesium.Cartesian3.clone(own[i], target[i])
    return false
  }
  writeSky(target, own, isUnbuilt ? 1 : glow, dayBounce)
  return true
}

/** The share of its ambient light a model reflects at a night glow, cut as the glow rises. */
function reflectionShare(glow: number): number {
  return 1 - (1 - SCENERY_NIGHT_REFLECTION) * glow
}

/**
 * Lights a scenery model or the OSM buildings tileset: the night factors, reflections cut further at
 * night, and its own sky greyed and lifted by day.
 *
 * @param model - Scenery model or tileset to light
 * @param scene - Cesium scene holding the light to scale
 * @param sunElevation - Sun elevation in degrees, or null before it is known
 * @param settings - Lighting and night darkening settings, as `surfaceLight` takes them
 */
export function applySceneryLight(
  model: SceneryLightModel,
  scene: Cesium.Scene,
  sunElevation: number | null,
  settings: Parameters<typeof surfaceLight>[1],
): void {
  applySurfaceLight(model, scene, surfaceLight(sunElevation, settings))
  // Cesium's factor holds the diffuse part in x and the reflected part in y.
  const { x, y } = model.imageBasedLighting.imageBasedLightingFactor
  const glow = sceneryNightGlow(sunElevation)
  model.imageBasedLighting.imageBasedLightingFactor = new Cesium.Cartesian2(x, y * reflectionShare(glow))
  applySky(model, glow, SCENERY_DAY_BOUNCE)
}

/**
 * Lights a model at a fraction of the scene's light, as a tower cab darkens with the scene. At full
 * light the model uses the scene light itself, so with night darkening off it is exactly as bright
 * as everything else.
 *
 * @param model - Model to light
 * @param scene - Cesium scene holding the light to scale
 * @param factor - Light factor from `cabNightFactor`
 */
export function applyNightFactor(model: SceneryLightModel, scene: Cesium.Scene, factor: number): void {
  if (factor >= 1) {
    // Cesium's declarations omit that undefined restores the scene light.
    model.lightColor = undefined as unknown as Cesium.Cartesian3
  } else {
    const { color, intensity } = scene.light
    model.lightColor = new Cesium.Cartesian3(
      color.red * intensity * factor,
      color.green * intensity * factor,
      color.blue * intensity * factor,
    )
  }
  model.imageBasedLighting.imageBasedLightingFactor = new Cesium.Cartesian2(factor, factor)
}

/** How much a cab's sky is lifted: none with the sun down, `CAB_DAY_GAIN` by day or while the sun is unknown. */
function cabDayGain(sunElevation: number | null): number {
  if (sunElevation === null) return CAB_DAY_GAIN
  return 1 + (CAB_DAY_GAIN - 1) * smoothstep(0, CAB_FULL_DAY_SUN_ELEVATION, sunElevation)
}

/**
 * The share of its ambient light a cab keeps at a night factor: more than the factor the darker it is, falling steadily
 * with it, and never above 1, on which CesiumJS throws.
 */
function cabAmbient(factor: number): number {
  const share = Math.min(1, (1 - factor) / (1 - CAB_FULL_GAIN_FACTOR))
  return factor * (1 + CAB_NIGHT_GAIN * share * share)
}

/**
 * Lights a scenery package's tower cab: the sky of a scenery model with more ground bounce, lifted by
 * day, and light following the night darkening setting, its ambient part lifted by `CAB_NIGHT_GAIN`,
 * never above full light. Its direct light also goes out at sunset, so the sun cannot light it through
 * its floor, and its reflections are cut at night as a scenery model's are.
 *
 * @param model - Cab model to light
 * @param scene - Cesium scene holding the light to scale
 * @param sunElevation - Sun elevation in degrees, or null before it is known
 * @param settings - Lighting and night darkening settings, as `surfaceLight` takes them
 */
export function applyCabLight(
  model: SceneryLightModel,
  scene: Cesium.Scene,
  sunElevation: number | null,
  settings: Parameters<typeof surfaceLight>[1],
): void {
  const glow = sceneryNightGlow(sunElevation)
  // The sky is written afresh before the gain, so the gain never lands on an already lifted sky.
  if (applySky(model, glow, CAB_DAY_BOUNCE)) {
    const gain = cabDayGain(sunElevation)
    const lighting = model.imageBasedLighting as unknown as SceneryLighting
    for (const coefficient of lighting.sphericalHarmonicCoefficients ?? []) {
      Cesium.Cartesian3.multiplyByScalar(coefficient, gain, coefficient)
    }
  }
  const { nightDarkeningEnabled, lightingEnabled, nightDarkeningIntensity } = settings
  const factor = cabNightFactor(sunElevation, nightDarkeningIntensity, nightDarkeningEnabled && lightingEnabled)
  applyNightFactor(model, scene, factor * surfaceLight(sunElevation, settings).direct)
  // That set both parts of the image-based light from the sunlit share; the sky's takes the night factor and its gain.
  const ambient = cabAmbient(factor)
  model.imageBasedLighting.imageBasedLightingFactor = new Cesium.Cartesian2(ambient, ambient * reflectionShare(glow))
}
