import * as Cesium from 'cesium'
import { describe, expect, it } from 'vitest'
import { SCENERY_NIGHT_REFLECTION } from '@/constants'
import { facadeNightAt, surfaceLight } from '@/utils/nightBrightness'
import { applySceneryLight, createSceneryShader, NIGHT_GLOW_UNIFORM, sceneryNightGlow } from '@/utils/sceneryLight'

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
