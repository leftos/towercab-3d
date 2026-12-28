import * as Cesium from 'cesium'
import { describe, expect, it } from 'vitest'
import { SCENERY_NIGHT_REFLECTION } from '@/constants'
import { cabNightFactor, facadeNightAt, surfaceLight } from '@/utils/nightBrightness'
import {
  applyCabLight,
  applyNightFactor,
  applySceneryLight,
  createSceneryShader,
  LAMP_ON_UNIFORM,
  NIGHT_GLOW_UNIFORM,
  SceneryShaders,
  sceneryNightGlow,
} from '@/utils/sceneryLight'

const DAY = 30
const NIGHT = -30
const DUSK = -2
const LIGHT = { lightingEnabled: true, nightDarkeningEnabled: true, nightDarkeningIntensity: 0.7 }

/** The sky CesiumJS lights models with at every hour, measured at KSFO: blue above, grey below. */
const daySky = () =>
  [
    [0.108, 0.1364, 0.1766],
    [0.0841, 0.1071, 0.1441],
    [-0.0008, -0.0007, -0.0007],
    [0.0009, 0.0009, 0.0009],
    [-0.0003, -0.0003, -0.0003],
    [0.0003, 0.0002, 0.0001],
    [-0.0126, -0.0101, -0.0103],
    [0.0014, 0.0011, 0.0008],
    [-0.03, -0.0258, -0.0258],
  ].map(([r, g, b]) => new Cesium.Cartesian3(r, g, b))

function lit(sunElevation: number | null, settings = LIGHT) {
  const model = {
    lightColor: new Cesium.Cartesian3(),
    environmentMapManager: { sphericalHarmonicCoefficients: daySky() },
    imageBasedLighting: { imageBasedLightingFactor: new Cesium.Cartesian2(1, 1) },
  }
  const scene = { light: { color: new Cesium.Color(1, 1, 1, 1), intensity: 2 } }
  applySceneryLight(model as unknown as Cesium.Model, scene as unknown as Cesium.Scene, sunElevation, settings)
  const { x, y } = model.imageBasedLighting.imageBasedLightingFactor
  return { direct: model.lightColor.x, diffuse: x, reflection: y }
}

describe('sceneryNightGlow', () => {
  it('follows the facade night curve, and is off while the sun is unknown', () => {
    expect(sceneryNightGlow(null)).toBe(0)
    expect(sceneryNightGlow(DAY)).toBe(0)
    expect(sceneryNightGlow(NIGHT)).toBe(1)
    expect(sceneryNightGlow(DUSK)).toBe(facadeNightAt(DUSK))
    expect(sceneryNightGlow(DUSK)).toBeGreaterThan(0)
    expect(sceneryNightGlow(DUSK)).toBeLessThan(1)
  })
})

describe('createSceneryShader', () => {
  it('scales the emissive light by the glow it is given', () => {
    const shader = createSceneryShader(0.25)
    expect(shader.uniforms[NIGHT_GLOW_UNIFORM].value).toBe(0.25)
    expect(shader.fragmentShaderText).toContain(`material.emissive *= ${NIGHT_GLOW_UNIFORM};`)
  })

  it("takes a marked material's light back to positive before the night glow", () => {
    const shader = createSceneryShader(0.5)
    const text = shader.fragmentShaderText
    const restore = `material.emissive = abs(material.emissive) * ${LAMP_ON_UNIFORM};`
    const glow = `material.emissive *= ${NIGHT_GLOW_UNIFORM};`
    expect(shader.uniforms[LAMP_ON_UNIFORM].value).toBe(1)
    expect(text).toContain('if (any(lessThan(material.emissive, vec3(0.0)))) {')
    expect(text).toContain(restore)
    expect(text).toContain(glow)
    expect(text.indexOf(restore)).toBeLessThan(text.indexOf(glow))
  })
})

describe('SceneryShaders', () => {
  it('shares one steady shader and one per rate', () => {
    const shaders = new SceneryShaders(0.5)
    const steady = shaders.shaderFor(null)
    expect(shaders.shaderFor(null)).toBe(steady)
    const thirty = shaders.shaderFor(30)
    expect(shaders.shaderFor(30)).toBe(thirty)
    expect(shaders.shaderFor(20)).not.toBe(thirty)
    expect(thirty).not.toBe(steady)
    expect(thirty.uniforms[NIGHT_GLOW_UNIFORM].value).toBe(0.5)
    expect(steady.uniforms[NIGHT_GLOW_UNIFORM].value).toBe(0.5)
    shaders.destroy()
  })

  it('steps the lamps only on a change, and asks for a frame only while the glow is on', () => {
    const shaders = new SceneryShaders(1)
    const shader = shaders.shaderFor(30)
    const lamp = () => shader.uniforms[LAMP_ON_UNIFORM].value
    expect(shaders.stepLamps(0)).toBe(false)
    expect(lamp()).toBe(1)
    expect(shaders.stepLamps(1000)).toBe(true)
    expect(lamp()).toBe(0)
    expect(shaders.stepLamps(1200)).toBe(false)
    expect(shaders.stepLamps(2000)).toBe(true)
    expect(lamp()).toBe(1)
    shaders.setNightGlow(0)
    expect(shaders.stepLamps(3000)).toBe(false)
    expect(lamp()).toBe(0)
    shaders.setNightGlow(1)
    expect(shaders.stepLamps(3000)).toBe(false)
    expect(shaders.stepLamps(4000)).toBe(true)
    shaders.destroy()
  })

  it('gives a rate added at night the glow that holds', () => {
    const shaders = new SceneryShaders(0)
    const steady = shaders.shaderFor(null)
    shaders.setNightGlow(1)
    expect(steady.uniforms[NIGHT_GLOW_UNIFORM].value).toBe(1)
    const added = shaders.shaderFor(30)
    expect(added.uniforms[NIGHT_GLOW_UNIFORM].value).toBe(1)
    shaders.setNightGlow(0.25)
    expect(steady.uniforms[NIGHT_GLOW_UNIFORM].value).toBe(0.25)
    expect(added.uniforms[NIGHT_GLOW_UNIFORM].value).toBe(0.25)
    shaders.destroy()
  })
})

describe('applySceneryLight', () => {
  it('leaves full light by day and while the sun is unknown', () => {
    expect(lit(DAY)).toEqual({ direct: 2, diffuse: 1, reflection: 1 })
    expect(lit(null)).toEqual({ direct: 2, diffuse: 1, reflection: 1 })
  })

  it('cuts the reflection to its night share on top of the ambient factor', () => {
    const night = lit(NIGHT)
    expect(night.direct).toBe(0)
    const { ambient } = surfaceLight(NIGHT, LIGHT)
    expect(night.diffuse).toBeCloseTo(ambient, 9)
    expect(night.reflection).toBeCloseTo(ambient * SCENERY_NIGHT_REFLECTION, 9)
    const dusk = lit(DUSK)
    const share = 1 - (1 - SCENERY_NIGHT_REFLECTION) * facadeNightAt(DUSK)
    expect(dusk.reflection).toBeCloseTo(dusk.diffuse * share, 9)
  })
})

function modelUnder(sky: Cesium.Cartesian3[]) {
  return {
    lightColor: new Cesium.Cartesian3(),
    environmentMapManager: { sphericalHarmonicCoefficients: sky },
    imageBasedLighting: {
      imageBasedLightingFactor: new Cesium.Cartesian2(1, 1),
      sphericalHarmonicCoefficients: undefined as Cesium.Cartesian3[] | undefined,
    },
  }
}
const scene = { light: { color: new Cesium.Color(1, 1, 1, 1), intensity: 2 } } as unknown as Cesium.Scene
const light = (model: ReturnType<typeof modelUnder>, sun: number | null) =>
  applySceneryLight(model as unknown as Cesium.Model, scene, sun, LIGHT)
const tint = (c: Cesium.Cartesian3) => Math.max(c.x, c.y, c.z) - Math.min(c.x, c.y, c.z)

/**
 * What Cesium's ImageBasedLighting.update does with the harmonics on its next frame; true when it
 * sees a change that rebuilds the draw commands.
 */
function nextFrame(lighting: Cesium.ImageBasedLighting): boolean {
  const fields = lighting as unknown as {
    _previousSphericalHarmonicCoefficients: Cesium.Cartesian3[] | undefined
    _sphericalHarmonicCoefficients: Cesium.Cartesian3[] | undefined
  }
  const previous = fields._previousSphericalHarmonicCoefficients
  const current = fields._sphericalHarmonicCoefficients
  if (previous === current) return false
  fields._previousSphericalHarmonicCoefficients = current
  return (previous !== undefined) !== (current !== undefined)
}

/** Sky light a shaded wall of a scenery model gets by day, per unit of paint: the chosen strength. */
const SHADED_WALL_LIGHT = 0.175

/** What czm_sphericalHarmonics gives a surface facing (x, y up, z), as luminance. */
function skyLight(c: Cesium.Cartesian3[], [x, y, z]: [number, number, number]): number {
  const basis = [1, y, z, x, y * x, y * z, 3 * z * z - 1, z * x, x * x - y * y]
  return basis.reduce((sum, b, i) => sum + b * (0.2126 * c[i].x + 0.7152 * c[i].y + 0.0722 * c[i].z), 0)
}

const drawnSky = (model: ReturnType<typeof modelUnder>) =>
  model.imageBasedLighting.sphericalHarmonicCoefficients ?? model.environmentMapManager.sphericalHarmonicCoefficients

describe('applySceneryLight day sky', () => {
  it('lights all four sides of a model by day as strongly as chosen', () => {
    const model = modelUnder(daySky())
    light(model, DAY)
    const sides: [number, number, number][] = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 0, 1],
      [0, 0, -1],
    ]
    for (const d of sides) {
      expect(Math.abs(skyLight(drawnSky(model), d) - SHADED_WALL_LIGHT)).toBeLessThan(0.01)
    }
  })

  it('adds light from below and none from above', () => {
    const model = modelUnder(daySky())
    light(model, DAY)
    const gain = (d: [number, number, number]) => skyLight(drawnSky(model), d) - skyLight(daySky(), d)
    expect(gain([0, 1, 0])).toBeCloseTo(0, 9)
    expect(gain([1, 0, 0])).toBeGreaterThan(0)
    expect(gain([0, -1, 0])).toBeCloseTo(2 * gain([1, 0, 0]), 9)
  })

  it('halves the blue of the sky by day', () => {
    const model = modelUnder(daySky())
    light(model, DAY)
    expect(tint(drawnSky(model)[0])).toBeCloseTo(tint(daySky()[0]) / 2, 9)
  })
})

describe('applySceneryLight night sky', () => {
  it('lights an unlit wall with neutral light at full night', () => {
    const model = modelUnder(daySky())
    light(model, NIGHT)
    const sky = model.imageBasedLighting.sphericalHarmonicCoefficients
    expect(sky).toHaveLength(9)
    for (const c of sky ?? []) expect(tint(c)).toBeLessThan(1e-9)
    expect(sky?.[0].x).toBeCloseTo(0.158, 9)
    expect(sky?.[1].x).toBeCloseTo(0.042, 9)
    for (const c of (sky ?? []).slice(2)) expect(Cesium.Cartesian3.magnitude(c)).toBeLessThan(1e-9)
  })

  it("leaves CesiumJS's own sky by day on a model still on its default harmonics", () => {
    for (const sun of [DAY, null]) {
      const model = modelUnder(Cesium.DynamicEnvironmentMapManager.DEFAULT_SPHERICAL_HARMONIC_COEFFICIENTS.slice())
      light(model, sun)
      expect(model.imageBasedLighting.sphericalHarmonicCoefficients).toBeUndefined()
    }
  })

  it('eases at dusk and edits the array in place, since Cesium keeps the first one it is given', () => {
    const model = modelUnder(daySky())
    light(model, DUSK)
    const first = model.imageBasedLighting.sphericalHarmonicCoefficients
    const dusk = tint(first?.[0] ?? new Cesium.Cartesian3())
    expect(dusk).toBeGreaterThan(0)
    expect(dusk).toBeLessThan(tint(daySky()[0]))
    light(model, NIGHT)
    expect(model.imageBasedLighting.sphericalHarmonicCoefficients).toBe(first)
    expect(tint((first as Cesium.Cartesian3[])[0])).toBeLessThan(1e-9)
  })

  it('sets neutral coefficients again when night follows a day', () => {
    const model = modelUnder(daySky())
    light(model, NIGHT)
    const first = model.imageBasedLighting.sphericalHarmonicCoefficients
    light(model, DAY)
    expect(model.imageBasedLighting.sphericalHarmonicCoefficients).toBe(first)
    expect(tint((first as Cesium.Cartesian3[])[0])).toBeCloseTo(tint(daySky()[0]) / 2, 9)
    light(model, NIGHT)
    const sky = model.imageBasedLighting.sphericalHarmonicCoefficients
    expect(sky).toHaveLength(9)
    for (const c of sky ?? []) expect(tint(c)).toBeLessThan(1e-9)
    expect(sky?.[0].x).toBeGreaterThan(0)
  })

  it("uses the night set alone for a model still on CesiumJS's default harmonics at dusk", () => {
    const model = modelUnder(Cesium.DynamicEnvironmentMapManager.DEFAULT_SPHERICAL_HARMONIC_COEFFICIENTS.slice())
    light(model, DUSK)
    const sky = model.imageBasedLighting.sphericalHarmonicCoefficients
    expect(sky).toHaveLength(9)
    for (const c of sky ?? []) expect(tint(c)).toBeLessThan(1e-9)
    expect(sky?.[0].x).toBeCloseTo(0.158, 9)
    expect(sky?.[1].x).toBeCloseTo(0.042, 9)
  })

  it('leaves a model without an environment map manager alone', () => {
    const model = {
      lightColor: new Cesium.Cartesian3(),
      imageBasedLighting: {
        imageBasedLightingFactor: new Cesium.Cartesian2(1, 1),
        sphericalHarmonicCoefficients: undefined as Cesium.Cartesian3[] | undefined,
      },
    }
    expect(() => applySceneryLight(model as unknown as Cesium.Model, scene, NIGHT, LIGHT)).not.toThrow()
    expect(model.imageBasedLighting.sphericalHarmonicCoefficients).toBeUndefined()
  })

  it('keeps a day change pending when a second day update arrives before the next frame', () => {
    const lighting = new Cesium.ImageBasedLighting()
    const model = {
      lightColor: new Cesium.Cartesian3(),
      environmentMapManager: {
        sphericalHarmonicCoefficients:
          Cesium.DynamicEnvironmentMapManager.DEFAULT_SPHERICAL_HARMONIC_COEFFICIENTS.slice(),
      },
      imageBasedLighting: lighting,
    }
    const apply = (sun: number) => applySceneryLight(model as unknown as Cesium.Model, scene, sun, LIGHT)
    apply(NIGHT)
    expect(nextFrame(lighting)).toBe(true)
    apply(DAY)
    apply(DAY)
    expect(nextFrame(lighting)).toBe(true)
  })
})

/** The share of its ambient light a model reflects at a sun elevation. */
const reflectionShare = (sun: number | null) => 1 - (1 - SCENERY_NIGHT_REFLECTION) * sceneryNightGlow(sun)

describe('applyCabLight', () => {
  const cab = (sun: number | null, times = 1, settings = LIGHT) => {
    const model = modelUnder(daySky())
    for (let i = 0; i < times; i++) applyCabLight(model as unknown as Cesium.Model, scene, sun, settings)
    return model
  }

  it.each([
    [-10, 1],
    [0, 1],
    [5, 1.6],
    [10, 2.2],
    [45, 2.2],
    [null, 2.2],
  ])('at a sun of %s degrees lifts the sky by %s and dims like a tower cab, never on top of itself', (sun, gain) => {
    const plain = modelUnder(daySky())
    light(plain, sun)
    const own = drawnSky(plain)[0]
    const factor = cabNightFactor(sun, LIGHT.nightDarkeningIntensity, true)
    for (const model of [cab(sun), cab(sun, 2)]) {
      const first = drawnSky(model)[0]
      expect(first.x).toBeCloseTo(own.x * gain, 9)
      expect(first.y).toBeCloseTo(own.y * gain, 9)
      expect(first.z).toBeCloseTo(own.z * gain, 9)
      const sunlit = factor * surfaceLight(sun, LIGHT).direct
      expect(model.lightColor?.x).toBe(sunlit >= 1 ? undefined : 2 * sunlit)
      const { x, y } = model.imageBasedLighting.imageBasedLightingFactor
      expect(x).toBe(factor)
      expect(y).toBeCloseTo(factor * reflectionShare(sun), 9)
    }
  })

  it.each([true, false])('takes no sun below the horizon, with night darkening %s', (nightDarkeningEnabled) => {
    for (const sun of [-4, -60]) {
      expect(cab(sun, 1, { ...LIGHT, nightDarkeningEnabled }).lightColor?.x).toBe(0)
    }
    expect(cab(DAY, 1, { ...LIGHT, nightDarkeningEnabled }).lightColor).toBeUndefined()
  })

  it.each([-10, 0, 45])('cuts the reflection like a scenery model’s at a sun of %s degrees', (sun) => {
    const { x, y } = cab(sun).imageBasedLighting.imageBasedLightingFactor
    expect(y).toBeCloseTo(x * reflectionShare(sun), 9)
  })

  it('leaves the light of a tower mod’s cab to the night factor alone', () => {
    const model = modelUnder(daySky())
    applyNightFactor(model as unknown as Cesium.Model, scene, 0.5)
    expect(model.lightColor?.x).toBe(1)
    const { x, y } = model.imageBasedLighting.imageBasedLightingFactor
    expect([x, y]).toEqual([0.5, 0.5])
  })

  it('keeps the scene light with lighting off', () => {
    const model = cab(-10, 1, { ...LIGHT, lightingEnabled: false })
    expect(model.lightColor).toBeUndefined()
    expect(model.imageBasedLighting.imageBasedLightingFactor.x).toBe(1)
  })
})
