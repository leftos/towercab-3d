import * as Cesium from 'cesium'
import { describe, expect, it } from 'vitest'
import { SCENERY_NIGHT_REFLECTION } from '@/constants'
import { facadeNightAt, surfaceLight } from '@/utils/nightBrightness'
import {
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

function lit(sunElevation: number | null, settings = LIGHT) {
  const model = {
    lightColor: new Cesium.Cartesian3(),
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
