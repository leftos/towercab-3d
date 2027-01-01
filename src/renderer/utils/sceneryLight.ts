/**
 * Light on scenery models, the OSM buildings tileset and aircraft: their day sky greyed with ground bounce,
 * their light darkening with the ground, dimmer reflections at night, and, on scenery models, the glTF
 * emissive channel as the lights that come on after dusk. An aircraft has a stronger sun and a brighter,
 * greyer day sky than a building.
 * A pushback tug has the scenery's glow with its lamps coloured by its vertices.
 * A tower cab is lit for the eye inside it: the same sky with more ground bounce, lifted, and darkening faster than the
 * ground outside.
 */

import * as Cesium from 'cesium'
import {
  AIRCRAFT_DAY_BOUNCE,
  AIRCRAFT_SKY_GAIN,
  AIRCRAFT_SKY_GREY,
  CAB_DAY_BOUNCE,
  SCENERY_DAY_BOUNCE,
  SCENERY_NIGHT_REFLECTION,
  SCENERY_NIGHT_SKY_ABOVE,
  SCENERY_NIGHT_SKY_SIDE,
  SCENERY_SKY_GREY,
  SCENERY_WINDOW_GLOW,
  SCENERY_WINDOW_MIN_GREEN,
} from '@/constants'
import { CAB_SHADOW_DARKNESS_UNIFORM, CAB_SHADOW_MARKER } from '@/utils/cabShadow'
import { facadeNightAt } from '@/utils/facadeNight'
import { lampLit } from '@/utils/lampFlash'
import {
  cabShare,
  groundShare,
  type LightFactors,
  type LinearRgb,
  lightFactors,
  type OutsideLight,
} from '@/utils/naturalLight'
import { SNOW_SLOPE, SNOW_WHITE } from '@/utils/snowLook'
import { AIRCRAFT_DAY_LIGHT, applySurfaceLight, DAY_LIGHT } from '@/utils/surfaceLight'

/** Shader uniform holding the share of the emissive light that shows, 0 to 1. */
export const NIGHT_GLOW_UNIFORM = 'u_nightGlow'

/** Shader uniform holding 1 while a flashing lamp is lit and 0 while it is dark. */
export const LAMP_ON_UNIFORM = 'u_lampOn'

/** Shader uniform holding the share of snow on a control tower's level faces, 0 to 1. */
export const TOWER_SNOW_UNIFORM = 'u_towerSnow'

/** How much brighter than a scenery model's a cab's sky is. */
const CAB_SKY_GAIN = 2.2

/**
 * The ambient light of an OSM building or a scenery model over its direct light, on a flat roof with the sun at 30
 * degrees. Measured on flat roofs at KSFO at noon, drawn with and without the direct light: 0.95 on the white roofs of
 * OSM buildings, 0.90 on a white roof of the scenery and 0.98 on another. Its tan roofs give 0.5 to 0.7 and so end up a
 * little darker than the ground at night. A cab's ratio is higher by its sky's gain.
 */
const ROOF_AMBIENT_RATIO = 0.92

/** An aircraft's ambient light over its direct light: a building's, with its own sky's gain and sun. */
const AIRCRAFT_AMBIENT_RATIO = (ROOF_AMBIENT_RATIO * AIRCRAFT_SKY_GAIN * DAY_LIGHT) / AIRCRAFT_DAY_LIGHT

/** What is done to a model's own day sky: the light from the ground, how grey it is and how bright. */
interface DaySky {
  /** Neutral light from the ground: full on undersides, half on walls, none on roofs. */
  bounce: number
  /** How far the sky is drained of its blue, 0 to 1. */
  grey: number
  /** Factor on the greyed sky with its bounce. */
  gain: number
}

const SCENERY_DAY_SKY: DaySky = { bounce: SCENERY_DAY_BOUNCE, grey: SCENERY_SKY_GREY, gain: 1 }

/** A cab's own gain, `CAB_SKY_GAIN`, is not here, since it lifts the night sky too. */
const CAB_DAY_SKY: DaySky = { bounce: CAB_DAY_BOUNCE, grey: SCENERY_SKY_GREY, gain: 1 }

const AIRCRAFT_DAY_SKY: DaySky = { bounce: AIRCRAFT_DAY_BOUNCE, grey: AIRCRAFT_SKY_GREY, gain: AIRCRAFT_SKY_GAIN }

/**
 * How far scenery lights are on: the facade shader's night curve, so they come on with the windows
 * of the OSM buildings around them.
 *
 * @param sunHeight - The sun's height in degrees, or null for the light of day
 * @returns 0 by day, 1 at full night
 */
export function sceneryNightGlow(sunHeight: number | null): number {
  return sunHeight === null ? 0 : facadeNightAt(sunHeight)
}

/**
 * Creates the shader that scales a model's emissive light by `NIGHT_GLOW_UNIFORM`, switches a marked
 * material's light with `LAMP_ON_UNIFORM` and brings the windows down by `SCENERY_WINDOW_GLOW`. Models can
 * share it, since Cesium leaves a model's shader alive when the model is destroyed; the caller destroys it.
 *
 * @param nightGlow - The glow to start with, from `sceneryNightGlow`
 * @returns A new shader
 */
export function createSceneryShader(nightGlow: number): Cesium.CustomShader {
  return emissiveShader(nightGlow, PLAIN_LINES, SCENERY_WINDOW_GLOW, {})
}

/**
 * A lamp's colour is its vertex colour. A flashing material, whose light is negative, keeps its own: the beacon's vertex
 * colour only shades it.
 */
const TUG_LINES: AddedLines = {
  header: '',
  first: `
  if (!any(lessThan(material.emissive, vec3(0.0)))) {
    material.emissive *= fsInput.attributes.color_0.rgb;
  }`,
  last: '',
}

/**
 * Creates the shader of a pushback tug: `createSceneryShader`'s, with the emissive light coloured by the vertex colour,
 * so that one material gives white head lamps and red tail lamps. Every tug of a window can share it; the caller
 * destroys it.
 *
 * @param nightGlow - The glow to start with, from `sceneryNightGlow`
 * @returns A new shader
 */
export function createTugShader(nightGlow: number): Cesium.CustomShader {
  return emissiveShader(nightGlow, TUG_LINES, SCENERY_WINDOW_GLOW, {})
}

/** Lines a shader adds to `emissiveShader`: before its main function, and first and last in it. */
interface AddedLines {
  header: string
  first: string
  last: string
}

const PLAIN_LINES: AddedLines = { header: '', first: '', last: '' }

/** Tells a lamp or a lit window by its material, before the night takes its share of the light. */
const GLOWS_LINE = `
  bool glows = any(notEqual(material.emissive, vec3(0.0)));`

/**
 * Snow on a control tower, which the weather stage's snow leaves clean: it whitens what looks up, in the model's own
 * light, so that its shadows fall on the snow. A face whose material glows, a lamp or a window, stays clean by day too.
 * CesiumJS turns the material's normal alone on the back of a double-sided face, and lays the normal map in it, which would
 * speckle the snow's edge; so the smooth normal is turned with it.
 */
const TOWER_SNOW_LINES: AddedLines = {
  header: '',
  first: GLOWS_LINE,
  last: `
  if (!glows) {
    vec3 up = czm_viewRotation * normalize(fsInput.attributes.positionWC);
    vec3 smoothNormal = normalize(fsInput.attributes.normalEC);
    if (dot(material.normalEC, smoothNormal) < 0.0) {
      smoothNormal = -smoothNormal;
    }
    float lying = ${TOWER_SNOW_UNIFORM} * smoothstep(${SNOW_SLOPE.join(', ')}, dot(smoothNormal, up));
    material.diffuse = mix(material.diffuse, vec3(${SNOW_WHITE.join(', ')}), lying);
    material.specular = mix(material.specular, vec3(0.0), lying);
    material.roughness = mix(material.roughness, 1.0, lying);
  }`,
}

/**
 * The strongest channel of a material's emissive light over which scenery's surface is a lamp to the snow: obstruction
 * lights, flood lenses and lamps glow above it, while roofs, skylights, canopies and a lit parking deck that face up
 * glow below it.
 */
const SNOW_LAMP_GLOW = 0.65

/** Tells a lamp by how strongly it glows. A lamp that is switched by its mark carries negative light up to here. */
const LAMP_LINE = `
  vec3 light = abs(material.emissive);
  bool lamp = max(light.r, max(light.g, light.b)) > ${SNOW_LAMP_GLOW};`

/**
 * Scenery that the weather stage's snow lies on tells it in the alpha how far it is open to the snow (`waterMark.ts`). An
 * opaque material is shut to it where it is a lamp, by day too, and open elsewhere, faint glow or not. A cut-out one is
 * open in full wherever it is drawn, glowing or not: what its cutoff cuts away is still cut away. A see-through one, which
 * CesiumJS draws by a shader it derives under `CESIUM_REDIRECTED_COLOR_OUTPUT` (`drawsSeeThroughApart`), keeps its
 * alpha, as it would vanish by another.
 */
const COVERED_LINES: AddedLines = {
  header: '',
  first: LAMP_LINE,
  last: `
#ifndef CESIUM_REDIRECTED_COLOR_OUTPUT
#ifdef ALPHA_MODE_MASK
  if (material.alpha >= u_alphaCutoff) {
    material.alpha = 1.0;
  }
#else
  material.alpha = lamp ? 0.0 : 1.0;
#endif
#endif`,
}

/** Creates the shader of scenery under the weather stage's snow: `createSceneryShader`'s, with `COVERED_LINES`. */
function createCoveredShader(nightGlow: number): Cesium.CustomShader {
  return emissiveShader(nightGlow, COVERED_LINES, SCENERY_WINDOW_GLOW, {})
}

/** Creates the shader of a control tower with snow on it: `createSceneryShader`'s, with `TOWER_SNOW_LINES`. */
function createSnowyTowerShader(nightGlow: number, share: number): Cesium.CustomShader {
  const uniforms = { [TOWER_SNOW_UNIFORM]: { type: Cesium.UniformType.FLOAT, value: share } }
  return emissiveShader(nightGlow, TOWER_SNOW_LINES, SCENERY_WINDOW_GLOW, uniforms)
}

/**
 * The branch of the shader that scales the steady light that is not red by a share, so that red obstruction
 * lamps keep their strength; no lines for a shader that keeps every light as it is.
 */
function windowBranch(windowGlow: number | null): string {
  if (windowGlow === null) return ''
  return ` else if (material.emissive.g > ${SCENERY_WINDOW_MIN_GREEN} * material.emissive.r) {
    material.emissive *= ${windowGlow};
  }`
}

/**
 * The shader of `createSceneryShader`, with added lines, a share for its windows and uniforms beside its own.
 */
function emissiveShader(
  nightGlow: number,
  { header, first, last }: AddedLines,
  windowGlow: number | null,
  uniforms: Record<string, Cesium.UniformSpecifier>,
): Cesium.CustomShader {
  return new Cesium.CustomShader({
    uniforms: {
      ...uniforms,
      [NIGHT_GLOW_UNIFORM]: { type: Cesium.UniformType.FLOAT, value: nightGlow },
      [LAMP_ON_UNIFORM]: { type: Cesium.UniformType.FLOAT, value: 1 },
    },
    fragmentShaderText: `${header}
void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {${first}
  if (any(lessThan(material.emissive, vec3(0.0)))) {
    material.emissive = abs(material.emissive) * ${LAMP_ON_UNIFORM};
  }${windowBranch(windowGlow)}
  material.emissive *= ${NIGHT_GLOW_UNIFORM};${last}
}`,
  })
}

/** The line that marks a shader as a cab's for `cabShadow`. */
const CAB_HEADER = `#define ${CAB_SHADOW_MARKER}`

/** The uniform every cab's shader holds: Cesium's darkness for the shadows inside it. */
function cabShadowUniforms(darkness: number): Record<string, Cesium.UniformSpecifier> {
  return { [CAB_SHADOW_DARKNESS_UNIFORM]: { type: Cesium.UniformType.FLOAT, value: darkness } }
}

/** Creates the shader of a cab without a flashing light: it changes nothing, so the emissive light shows day and night. */
function createCabShader(cabShadow: number): Cesium.CustomShader {
  return new Cesium.CustomShader({
    uniforms: cabShadowUniforms(cabShadow),
    fragmentShaderText: `${CAB_HEADER}
void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {}`,
  })
}

/** Creates the shader of a cab with a flashing light: the cab's windows keep their strength. */
function createFlashingCabShader(nightGlow: number, cabShadow: number): Cesium.CustomShader {
  return emissiveShader(nightGlow, { ...PLAIN_LINES, header: CAB_HEADER }, null, cabShadowUniforms(cabShadow))
}

/**
 * Owns the scenery shaders of one viewport: one shared steady shader for models without flashing
 * lights, and one shared shader per flashing rate. Cabs have a set of their own, marked for their shadows, and so have
 * control towers and other covered scenery while snow lies.
 */
export class SceneryShaders {
  private glow: number
  private cabShadow: number
  private steady: Cesium.CustomShader | null = null
  private cabSteady: Cesium.CustomShader | null = null
  private readonly timed = new Map<number, Cesium.CustomShader>()
  private readonly cabTimed = new Map<number, Cesium.CustomShader>()
  /** The shaders of towers with snow on them by flashing rate, null for a steady one */
  private readonly snowyTowers = new Map<number | null, Cesium.CustomShader>()
  /** Those of the scenery that the weather stage lays its snow on */
  private readonly covered = new Map<number | null, Cesium.CustomShader>()
  private lyingSnow = 0

  constructor(nightGlow: number, cabShadow: number) {
    this.glow = nightGlow
    this.cabShadow = cabShadow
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
    return this.timedShader(this.timed, flashesPerMinute, createSceneryShader)
  }

  /**
   * The shader a tower cab with this flashing rate draws with, created on first use with the current glow.
   *
   * @param flashesPerMinute - The cab's flashing rate, or null when it has no flashing light
   * @returns The cabs' shared shader for that rate, or their steady shader, which leaves the emissive light as it is
   */
  cabShaderFor(flashesPerMinute: number | null): Cesium.CustomShader {
    if (flashesPerMinute === null) {
      this.cabSteady ??= createCabShader(this.cabShadow)
      return this.cabSteady
    }
    return this.timedShader(this.cabTimed, flashesPerMinute, (glow) => createFlashingCabShader(glow, this.cabShadow))
  }

  /**
   * The shader a control tower with this flashing rate draws with: that of other models, or with snow on it one that
   * whitens what looks up. A tower drawn when snow comes or goes needs its shader set again.
   *
   * @param flashesPerMinute - The tower's flashing rate, or null when it has no flashing light
   */
  towerShaderFor(flashesPerMinute: number | null): Cesium.CustomShader {
    if (this.lyingSnow <= 0) return this.shaderFor(flashesPerMinute)
    return this.timedShader(this.snowyTowers, flashesPerMinute, (glow) => createSnowyTowerShader(glow, this.lyingSnow))
  }

  /**
   * The shader a model that the weather stage's snow lies on draws with: that of other models, or while snow lies one that
   * keeps the snow off its lamps. A model drawn when snow comes or goes needs its shader set again.
   *
   * @param flashesPerMinute - The model's flashing rate, or null when it has no flashing light
   */
  coveredShaderFor(flashesPerMinute: number | null): Cesium.CustomShader {
    if (this.lyingSnow <= 0) return this.shaderFor(flashesPerMinute)
    return this.timedShader(this.covered, flashesPerMinute, createCoveredShader)
  }

  /**
   * Sets the snow on every tower shader and keeps it for shaders created later; those of covered scenery follow it.
   *
   * @param share - Share of snow on level faces, 0 for none
   */
  setTowerSnow(share: number): void {
    this.lyingSnow = share
    for (const shader of this.snowyTowers.values()) shader.setUniform(TOWER_SNOW_UNIFORM, share)
  }

  /**
   * Sets the darkness of the shadows inside a cab on every cab shader and keeps it for shaders created later.
   *
   * @param darkness - Cesium's darkness, from `cabShadowDarkness`
   */
  setCabShadow(darkness: number): void {
    this.cabShadow = darkness
    for (const shader of [...(this.cabSteady ? [this.cabSteady] : []), ...this.cabTimed.values()]) {
      shader.setUniform(CAB_SHADOW_DARKNESS_UNIFORM, darkness)
    }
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
    for (const [rate, shader] of [...this.timed, ...this.cabTimed, ...this.snowyTowers, ...this.covered]) {
      if (rate === null) continue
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
    this.snowyTowers.clear()
    this.covered.clear()
  }

  private timedShader<Rate extends number | null>(
    shaders: Map<Rate, Cesium.CustomShader>,
    rate: Rate,
    create: (nightGlow: number) => Cesium.CustomShader,
  ): Cesium.CustomShader {
    let shader = shaders.get(rate)
    if (!shader) {
      shader = create(this.glow)
      shaders.set(rate, shader)
    }
    return shader
  }

  /** The shaders that follow the night glow: all but the steady cab's. */
  private glowing(): Cesium.CustomShader[] {
    const steady = this.steady ? [this.steady] : []
    const timed = [this.timed, this.cabTimed, this.snowyTowers, this.covered]
    return [...steady, ...timed.flatMap((shaders) => [...shaders.values()])]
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
 * Blends the model's own day sky, greyed, lifted by ground bounce and brightened, into the grey night sky as the
 * glow rises. The night sky takes the tint of the light on the ground; the day sky has a colour of its own.
 */
function writeSky(
  target: Cesium.Cartesian3[],
  own: Cesium.Cartesian3[] | undefined,
  weight: number,
  { bounce: dayBounce, grey, gain }: DaySky,
  [red, green, blue]: LinearRgb,
): void {
  for (let i = 0; i < target.length; i++) {
    const sky = own?.[i]
    const x = skyChannel(sky, 'x')
    const y = skyChannel(sky, 'y')
    const z = skyChannel(sky, 'z')
    const luminance = 0.2126 * x + 0.7152 * y + 0.0722 * z
    const bounce = groundBounce(i, dayBounce)
    const night = nightSky(i)
    const dayX = (x + (luminance - x) * grey + bounce) * gain
    const dayY = (y + (luminance - y) * grey + bounce) * gain
    const dayZ = (z + (luminance - z) * grey + bounce) * gain
    target[i].x = dayX + (night * red - dayX) * weight
    target[i].y = dayY + (night * green - dayY) * weight
    target[i].z = dayZ + (night * blue - dayZ) * weight
  }
}

/**
 * Applies the sky on a model or tileset: its own day sky by day, greyed, lifted by ground
 * bounce and brightened, and the grey night sky as the glow rises. By day, a target whose map is not built gets a
 * copy of Cesium's default harmonics, which is what Cesium draws without an array of its own.
 *
 * Each target keeps one coefficient array, set on the first call and edited in place from then on: a
 * tile's draw commands hold the array they were built with, and only tiles updated in the frame where
 * it appears or goes are rebuilt. It is never set back to undefined.
 *
 * @param daySky - What is done to the model's own day sky
 * @param tint - Colour of the light on the ground, of luminance 1
 * @returns Whether it wrote the model's coefficients afresh
 */
function applySky(model: SceneryLightModel, glow: number, daySky: DaySky, tint: LinearRgb): boolean {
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
  writeSky(target, own, isUnbuilt ? 1 : glow, daySky, tint)
  return true
}

/** The share of its ambient light a model reflects at a night glow, cut as the glow rises. */
function reflectionShare(glow: number): number {
  return 1 - (1 - SCENERY_NIGHT_REFLECTION) * glow
}

/**
 * Lights a scenery model or the OSM buildings tileset with the ground around it: its own sky greyed and lifted by day,
 * and its reflections cut further at night.
 *
 * @param model - Scenery model or tileset to light
 * @param light - The light outside
 */
export function applySceneryLight(model: SceneryLightModel, light: OutsideLight): void {
  const factors = lightFactors(light, groundShare, ROOF_AMBIENT_RATIO)
  applySurfaceLight(model, factors, DAY_LIGHT)
  const glow = sceneryNightGlow(light.sunHeight)
  // Cesium's factor holds the diffuse part in x and the reflected part in y.
  model.imageBasedLighting.imageBasedLightingFactor.y *= reflectionShare(glow)
  applySky(model, glow, SCENERY_DAY_SKY, factors.tint)
}

/**
 * Factors on an aircraft's light of day, which darken it with the ground.
 *
 * @param light - The light outside
 * @returns The factors for `applyAircraftLight`, all 1 in the light of day
 */
export function aircraftLight(light: OutsideLight): LightFactors {
  return lightFactors(light, groundShare, AIRCRAFT_AMBIENT_RATIO)
}

/**
 * Lights an aircraft: a stronger sun than a building's by day, a brighter and greyer day sky, and a building's night.
 *
 * @param model - Aircraft model to light
 * @param factors - From `aircraftLight`
 * @param glow - From `sceneryNightGlow`, for the same sun height
 */
export function applyAircraftLight(model: SceneryLightModel, factors: LightFactors, glow: number): void {
  applySurfaceLight(model, factors, AIRCRAFT_DAY_LIGHT)
  model.imageBasedLighting.imageBasedLightingFactor.y *= reflectionShare(glow)
  applySky(model, glow, AIRCRAFT_DAY_SKY, factors.tint)
}

/**
 * Lights a scenery mod's tower cab: the sky of a scenery model with more ground bounce, lifted, and light that
 * darkens faster than the ground's as the sun goes down. Its direct light goes out at sunset, so the sun cannot light it
 * through its floor, and its reflections are cut at night as a scenery model's are.
 *
 * @param model - Cab model to light
 * @param light - The light outside
 */
export function applyCabLight(model: SceneryLightModel, light: OutsideLight): void {
  const factors = lightFactors(light, cabShare, ROOF_AMBIENT_RATIO * CAB_SKY_GAIN)
  const glow = sceneryNightGlow(light.sunHeight)
  // The sky is written afresh before the gain, so the gain never lands on an already lifted sky.
  if (applySky(model, glow, CAB_DAY_SKY, factors.tint)) {
    const lighting = model.imageBasedLighting as unknown as SceneryLighting
    for (const coefficient of lighting.sphericalHarmonicCoefficients ?? []) {
      Cesium.Cartesian3.multiplyByScalar(coefficient, CAB_SKY_GAIN, coefficient)
    }
  }
  applySurfaceLight(model, factors, DAY_LIGHT)
  model.imageBasedLighting.imageBasedLightingFactor.y *= reflectionShare(glow)
}
