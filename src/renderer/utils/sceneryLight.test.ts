import * as Cesium from 'cesium'
import { describe, expect, it } from 'vitest'
import {
  SCENERY_DAY_BOUNCE,
  SCENERY_NIGHT_REFLECTION,
  SCENERY_WINDOW_GLOW,
  SCENERY_WINDOW_MIN_GREEN,
} from '@/constants'
import { CAB_SHADOW_DARKNESS_UNIFORM, CAB_SHADOW_MARKER } from '@/utils/cabShadow'
import { facadeNightAt } from '@/utils/facadeNight'
import { groundTint, type OutsideLight } from '@/utils/naturalLight'
import {
  aircraftLight,
  applyAircraftLight,
  applyCabLight,
  applySceneryLight,
  createSceneryShader,
  createTugShader,
  LAMP_ON_UNIFORM,
  NIGHT_GLOW_UNIFORM,
  SceneryShaders,
  sceneryNightGlow,
  TOWER_SNOW_UNIFORM,
} from '@/utils/sceneryLight'
import { SNOW_WHITE } from '@/utils/snowLook'

const DAY = 30
const NIGHT = -30
const DUSK = -2

/** The light under a clear sky with the sun at a height. */
const clear = (sunHeight: number | null): OutsideLight => ({ sunHeight, cloudCover: 0, nightFloor: 0.16 })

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

function lit(outside: OutsideLight) {
  const model = {
    lightColor: new Cesium.Cartesian3(),
    environmentMapManager: { sphericalHarmonicCoefficients: daySky() },
    imageBasedLighting: { imageBasedLightingFactor: new Cesium.Cartesian2(1, 1) },
  }
  applySceneryLight(model as unknown as Cesium.Model, outside)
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

describe('createTugShader', () => {
  const vertexColour = `
  if (!any(lessThan(material.emissive, vec3(0.0)))) {
    material.emissive *= fsInput.attributes.color_0.rgb;
  }`

  it("colours the light by the vertex colour before it tells red from white, and leaves a flashing lamp's alone", () => {
    const shader = createTugShader(0.25)
    const text = shader.fragmentShaderText
    expect(shader.uniforms[NIGHT_GLOW_UNIFORM].value).toBe(0.25)
    expect(text).toContain(vertexColour)
    expect(text.indexOf(vertexColour)).toBeLessThan(text.indexOf('material.emissive = abs(material.emissive)'))
    expect(text.indexOf(vertexColour)).toBeLessThan(text.indexOf('material.emissive.g'))
  })

  it("adds nothing else to the scenery's shader, which keeps its own text", () => {
    const scenery = createSceneryShader(0.25).fragmentShaderText
    expect(scenery).not.toContain('color_0')
    expect(createTugShader(0.25).fragmentShaderText.replace(vertexColour, '')).toBe(scenery)
  })
})

describe('SceneryShaders', () => {
  it('shares one steady shader and one per rate', () => {
    const shaders = new SceneryShaders(0.5, 0.4)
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
    const shaders = new SceneryShaders(1, 0.4)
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
    const shaders = new SceneryShaders(0, 0.4)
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

describe('the windows of a scenery model', () => {
  const windows = [
    `  } else if (material.emissive.g > ${SCENERY_WINDOW_MIN_GREEN} * material.emissive.r) {`,
    `    material.emissive *= ${SCENERY_WINDOW_GLOW};`,
    '  }',
  ].join('\n')

  it.each([null, 30])('come down on a model of rate %s, where its light is not red', (rate) => {
    const shaders = new SceneryShaders(0.5, 0.4)
    expect(shaders.shaderFor(rate).fragmentShaderText).toContain(windows)
    shaders.destroy()
  })

  it.each([
    ['a red obstruction lamp', [1, 0.05, 0.02], false],
    ['the red end of the Theme Building’s uplight', [0.347, 0.087, 0.144], true],
    ['the violet end of that uplight', [0.144, 0.038, 0.376], true],
    ['a warm lamp lens', [0.5, 0.35, 0.2], true],
  ])('tell %s by its share of green', (_name, [red, green], scaled) => {
    expect(green > SCENERY_WINDOW_MIN_GREEN * red).toBe(scaled)
  })

  it('keep their strength in a tower cab', () => {
    const shaders = new SceneryShaders(0.5, 0.4)
    expect(shaders.cabShaderFor(30).fragmentShaderText).not.toContain('material.emissive.g')
    shaders.destroy()
  })
})

describe('the shaders of a tower cab', () => {
  it('marks the cab’s shaders alone, and never shares them with another model of the same rate', () => {
    const shaders = new SceneryShaders(0.5, 0.4)
    for (const rate of [null, 30]) {
      const cab = shaders.cabShaderFor(rate)
      expect(shaders.cabShaderFor(rate)).toBe(cab)
      expect(cab.fragmentShaderText).toContain(CAB_SHADOW_MARKER)
      expect(shaders.shaderFor(rate).fragmentShaderText).not.toContain(CAB_SHADOW_MARKER)
    }
    shaders.destroy()
  })

  it('sets the shadow darkness on every cab shader, made before or after, and on no other', () => {
    const shaders = new SceneryShaders(0.5, 0.4)
    const darkness = (shader: Cesium.CustomShader) => shader.uniforms[CAB_SHADOW_DARKNESS_UNIFORM]?.value
    const before = [shaders.cabShaderFor(null), shaders.cabShaderFor(30)]
    const scenery = [shaders.shaderFor(null), shaders.shaderFor(30)]
    expect(before.map(darkness)).toEqual([0.4, 0.4])
    shaders.setCabShadow(0.7)
    expect(before.map(darkness)).toEqual([0.7, 0.7])
    expect(darkness(shaders.cabShaderFor(20))).toBe(0.7)
    expect(scenery.map(darkness)).toEqual([undefined, undefined])
    shaders.destroy()
  })

  it('leaves the light of a steady cab as it is, and flashes and fades that of a flashing one', () => {
    const shaders = new SceneryShaders(0, 0.4)
    const steady = shaders.cabShaderFor(null)
    const flashing = shaders.cabShaderFor(30)
    shaders.setNightGlow(1)
    expect(steady.uniforms).toEqual({
      [CAB_SHADOW_DARKNESS_UNIFORM]: { type: Cesium.UniformType.FLOAT, value: 0.4 },
    })
    expect(steady.fragmentShaderText).not.toContain('emissive')
    expect(flashing.uniforms[NIGHT_GLOW_UNIFORM].value).toBe(1)
    expect(shaders.stepLamps(1000)).toBe(true)
    expect(flashing.uniforms[LAMP_ON_UNIFORM].value).toBe(0)
    shaders.destroy()
    expect([steady, flashing].map((shader) => shader.isDestroyed())).toEqual([true, true])
  })
})

describe('the shaders of a control tower', () => {
  it.each([null, 30])('are those of other scenery without snow, at rate %s', (rate) => {
    const shaders = new SceneryShaders(0.5, 0.4)
    expect(shaders.towerShaderFor(rate)).toBe(shaders.shaderFor(rate))
    shaders.setTowerSnow(0.9)
    expect(shaders.towerShaderFor(rate)).not.toBe(shaders.shaderFor(rate))
    expect(shaders.shaderFor(rate).fragmentShaderText).not.toMatch(/snow/i)
    expect(shaders.cabShaderFor(rate).fragmentShaderText).not.toMatch(/snow/i)
    shaders.setTowerSnow(0)
    expect(shaders.towerShaderFor(rate)).toBe(shaders.shaderFor(rate))
    shaders.destroy()
  })

  it('whiten what looks up by the share of snow, in the white of the ground', () => {
    const shaders = new SceneryShaders(0.5, 0.4)
    shaders.setTowerSnow(0.9)
    const shader = shaders.towerShaderFor(null)
    const text = shader.fragmentShaderText
    expect(shader.uniforms[TOWER_SNOW_UNIFORM].value).toBe(0.9)
    expect(text).toContain(`${TOWER_SNOW_UNIFORM} * smoothstep(0.45, 0.75, dot(`)
    const [, white] = text.match(/mix\(material\.diffuse, vec3\(([^)]*)\), lying\)/) ?? []
    const shown = white.split(', ').map(Number)
    for (const [index, channel] of shown.entries()) expect(channel).toBeCloseTo(SNOW_WHITE[index], 6)
    expect(text).toContain('material.roughness = mix(material.roughness, 1.0, lying);')
    expect(text).toContain('material.specular = mix(material.specular, vec3(0.0), lying);')
    shaders.setTowerSnow(0.3)
    expect(shaders.towerShaderFor(null)).toBe(shader)
    expect(shader.uniforms[TOWER_SNOW_UNIFORM].value).toBe(0.3)
    shaders.destroy()
  })

  it('turn the smooth normal with the side that is seen, and read no normal map', () => {
    const shaders = new SceneryShaders(0.5, 0.4)
    shaders.setTowerSnow(0.9)
    const text = shaders.towerShaderFor(null).fragmentShaderText
    const turned = text.search(
      /if \(dot\(material\.normalEC, smoothNormal\) < 0\.0\) \{\s*smoothNormal = -smoothNormal;/,
    )
    expect(text).toContain('vec3 smoothNormal = normalize(fsInput.attributes.normalEC);')
    expect(turned).toBeGreaterThanOrEqual(0)
    expect(text.indexOf('dot(smoothNormal, up)')).toBeGreaterThan(turned)
    expect(text.match(/material\.normalEC/g)).toHaveLength(1)
    shaders.destroy()
  })

  it('leave a glowing face as it is, told by its material before the night takes its share', () => {
    const shaders = new SceneryShaders(0, 0.4)
    shaders.setTowerSnow(0.9)
    const text = shaders.towerShaderFor(30).fragmentShaderText
    const told = text.indexOf('bool glows = any(notEqual(material.emissive, vec3(0.0)));')
    expect(told).toBeGreaterThanOrEqual(0)
    expect(told).toBeLessThan(text.indexOf(`material.emissive *= ${NIGHT_GLOW_UNIFORM};`))
    expect(text.indexOf('if (!glows) {')).toBeGreaterThan(told)
    expect(text.indexOf('material.diffuse =')).toBeGreaterThan(text.indexOf('if (!glows) {'))
    shaders.destroy()
  })

  it('follow the night and the lamps like the others, and go with them', () => {
    const shaders = new SceneryShaders(0, 0.4)
    shaders.setTowerSnow(0.9)
    const [steady, flashing] = [shaders.towerShaderFor(null), shaders.towerShaderFor(30)]
    shaders.setNightGlow(1)
    expect([steady, flashing].map((shader) => shader.uniforms[NIGHT_GLOW_UNIFORM].value)).toEqual([1, 1])
    expect(shaders.stepLamps(1000)).toBe(true)
    expect(flashing.uniforms[LAMP_ON_UNIFORM].value).toBe(0)
    shaders.destroy()
    expect([steady, flashing].map((shader) => shader.isDestroyed())).toEqual([true, true])
  })
})

describe('the shaders of scenery that the snow lies on', () => {
  it.each([null, 30])('are those of other scenery until snow lies, and again after it, at rate %s', (rate) => {
    const shaders = new SceneryShaders(0.5, 0.4)
    const plain = shaders.shaderFor(rate)
    expect(shaders.coveredShaderFor(rate)).toBe(plain)
    shaders.setTowerSnow(0.9)
    const covered = shaders.coveredShaderFor(rate)
    expect(covered).not.toBe(plain)
    expect(covered).not.toBe(shaders.towerShaderFor(rate))
    expect(shaders.coveredShaderFor(rate)).toBe(covered)
    expect(shaders.shaderFor(rate)).toBe(plain)
    expect(plain.fragmentShaderText).not.toContain('material.alpha')
    shaders.setTowerSnow(0)
    expect(shaders.coveredShaderFor(rate)).toBe(plain)
    shaders.destroy()
  })

  it('close lamps alone to the snow, by their strongest channel, before the night takes its share', () => {
    const shaders = new SceneryShaders(0, 0.4)
    shaders.setTowerSnow(0.9)
    const text = shaders.coveredShaderFor(30).fragmentShaderText
    // A lamp that is switched by its mark carries negative light until the shader takes it out.
    const told = text.search(
      /vec3 light = abs\(material\.emissive\);\s*bool lamp = max\(light\.r, max\(light\.g, light\.b\)\) > 0\.65;/,
    )
    expect(told).toBeGreaterThanOrEqual(0)
    expect(told).toBeLessThan(text.indexOf(`material.emissive *= ${NIGHT_GLOW_UNIFORM};`))
    expect(text).not.toContain('notEqual(material.emissive')
    shaders.destroy()
  })

  it('open a cut-out material in full where it is drawn, and leave a see-through one alone', () => {
    const shaders = new SceneryShaders(0, 0.4)
    shaders.setTowerSnow(0.9)
    const text = shaders.coveredShaderFor(30).fragmentShaderText
    const written = [
      /#ifndef CESIUM_REDIRECTED_COLOR_OUTPUT/,
      /#ifdef ALPHA_MODE_MASK/,
      /if \(material\.alpha >= u_alphaCutoff\) \{/,
      /material\.alpha = 1\.0;/,
      /\}/,
      /#else/,
      /material\.alpha = lamp \? 0\.0 : 1\.0;/,
      /#endif/,
      /#endif/,
    ]
    expect(text).toMatch(new RegExp(written.map((line) => line.source).join('\\s*')))
    expect(text.match(/material\.alpha =/g)).toHaveLength(2)
    shaders.destroy()
  })

  it('follow the night and the lamps like the others, and go with them', () => {
    const shaders = new SceneryShaders(0, 0.4)
    shaders.setTowerSnow(0.9)
    const [steady, flashing] = [shaders.coveredShaderFor(null), shaders.coveredShaderFor(30)]
    shaders.setNightGlow(1)
    expect([steady, flashing].map((shader) => shader.uniforms[NIGHT_GLOW_UNIFORM].value)).toEqual([1, 1])
    expect(shaders.stepLamps(1000)).toBe(true)
    expect(flashing.uniforms[LAMP_ON_UNIFORM].value).toBe(0)
    shaders.destroy()
    expect([steady, flashing].map((shader) => shader.isDestroyed())).toEqual([true, true])
  })
})

describe('applySceneryLight', () => {
  it('leaves full light by day and while the sun is unknown', () => {
    expect(lit(clear(DAY))).toEqual({ direct: 2, diffuse: 1, reflection: 1 })
    expect(lit({ sunHeight: null, cloudCover: 1, nightFloor: 0.16 })).toEqual({ direct: 2, diffuse: 1, reflection: 1 })
  })

  it.each([
    [10, 0, 0.757102, 1.689245],
    [2, 0, 0.093475, 1.455993],
    [0, 0, 0, 1.270576],
    [0, 1, 0, 1.079195],
    [-6, 0, 0, 0.724954],
    [NIGHT, 0, 0, 0.562515],
    [NIGHT, 1, 0, 0.555171],
  ])(
    'at a sun of %s degrees and a cover of %s keeps %s of the sun and %s of the sky',
    (sunHeight, cloudCover, direct, ambient) => {
      const { diffuse, ...model } = lit({ sunHeight, cloudCover, nightFloor: 0.16 })
      expect(diffuse).toBeCloseTo(ambient, 5)
      // The red of the light's tint is taken out again, since the table is of its strength.
      expect(model.direct).toBeCloseTo(2 * direct * groundTint(sunHeight)[0], 5)
    },
  )

  it('cuts the reflection to its night share on top of the ambient factor', () => {
    const night = lit(clear(NIGHT))
    expect(night.reflection).toBeCloseTo(0.0562515, 6)
    const dusk = lit(clear(DUSK))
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
const light = (model: ReturnType<typeof modelUnder>, sun: number | null) =>
  applySceneryLight(model as unknown as Cesium.Model, clear(sun))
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

/** A sky with the colour of the ground's light at a sun height taken out of it. */
const untinted = (sky: Cesium.Cartesian3[] | undefined, sunHeight: number) => {
  const [red, green, blue] = groundTint(sunHeight)
  return (sky ?? []).map((c) => new Cesium.Cartesian3(c.x / red, c.y / green, c.z / blue))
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

describe('applySceneryLight exact values', () => {
  it('writes a scenery model’s day sky to the last digit', () => {
    const model = modelUnder(daySky())
    light(model, DAY)
    const sky = drawnSky(model)
    expect([sky[0].x, sky[0].y, sky[0].z]).toEqual([0.1806323, 0.1948323, 0.21493230000000002])
    expect([sky[1].x, sky[1].y, sky[1].z]).toEqual([0.0344908, 0.0459908, 0.06449080000000001])
  })
})

describe('applySceneryLight night sky', () => {
  it('lights an unlit wall with neutral light at full night', () => {
    const model = modelUnder(daySky())
    light(model, NIGHT)
    const sky = untinted(model.imageBasedLighting.sphericalHarmonicCoefficients, NIGHT)
    expect(sky).toHaveLength(9)
    for (const c of sky) expect(tint(c)).toBeLessThan(1e-9)
    expect(sky[0].x).toBeCloseTo(0.2176, 9)
    expect(sky[1].x).toBeCloseTo(0.0579, 9)
    for (const c of sky.slice(2)) expect(Cesium.Cartesian3.magnitude(c)).toBeLessThan(1e-9)
  })

  it("writes CesiumJS's default harmonics by day on a model still on them", () => {
    const defaults = Cesium.DynamicEnvironmentMapManager.DEFAULT_SPHERICAL_HARMONIC_COEFFICIENTS
    for (const sun of [DAY, null]) {
      const model = modelUnder(defaults.slice())
      light(model, sun)
      expect(model.imageBasedLighting.sphericalHarmonicCoefficients).toEqual(defaults)
      expect(model.imageBasedLighting.sphericalHarmonicCoefficients?.[0]).not.toBe(defaults[0])
    }
  })

  it('writes the default harmonics by day for a map manager with no coefficients', () => {
    const model = modelUnder(undefined as unknown as Cesium.Cartesian3[])
    light(model, DAY)
    expect(model.imageBasedLighting.sphericalHarmonicCoefficients).toEqual(
      Cesium.DynamicEnvironmentMapManager.DEFAULT_SPHERICAL_HARMONIC_COEFFICIENTS,
    )
  })

  it('keeps one array from before the map is built through night, day and an airport change', () => {
    const model = modelUnder(Cesium.DynamicEnvironmentMapManager.DEFAULT_SPHERICAL_HARMONIC_COEFFICIENTS.slice())
    light(model, DAY)
    const array = model.imageBasedLighting.sphericalHarmonicCoefficients
    expect(array).toHaveLength(9)
    const steps: [Cesium.Cartesian3[], number][] = [
      [daySky(), DAY],
      [daySky(), NIGHT],
      [daySky(), DAY],
      [daySky().map((c) => Cesium.Cartesian3.multiplyByScalar(c, 2, c)), DAY],
      [Cesium.DynamicEnvironmentMapManager.DEFAULT_SPHERICAL_HARMONIC_COEFFICIENTS.slice(), DAY],
    ]
    for (const [own, sun] of steps) {
      model.environmentMapManager.sphericalHarmonicCoefficients = own
      light(model, sun)
      expect(model.imageBasedLighting.sphericalHarmonicCoefficients).toBe(array)
    }
  })

  it('eases at dusk and edits the array in place, since Cesium keeps the first one it is given', () => {
    const model = modelUnder(daySky())
    light(model, DUSK)
    const first = model.imageBasedLighting.sphericalHarmonicCoefficients
    const day = modelUnder(daySky())
    light(day, DAY)
    const [own] = drawnSky(day)
    const glow = sceneryNightGlow(DUSK)
    const [red, , blue] = groundTint(DUSK)
    expect(first?.[0].x).toBeCloseTo(own.x + (0.2176 * red - own.x) * glow, 9)
    expect(first?.[0].z).toBeCloseTo(own.z + (0.2176 * blue - own.z) * glow, 9)
    light(model, NIGHT)
    expect(model.imageBasedLighting.sphericalHarmonicCoefficients).toBe(first)
    expect(tint(untinted(first, NIGHT)[0])).toBeLessThan(1e-9)
  })

  it('sets neutral coefficients again when night follows a day', () => {
    const model = modelUnder(daySky())
    light(model, NIGHT)
    const first = model.imageBasedLighting.sphericalHarmonicCoefficients
    light(model, DAY)
    expect(model.imageBasedLighting.sphericalHarmonicCoefficients).toBe(first)
    expect(tint((first as Cesium.Cartesian3[])[0])).toBeCloseTo(tint(daySky()[0]) / 2, 9)
    light(model, NIGHT)
    const sky = untinted(model.imageBasedLighting.sphericalHarmonicCoefficients, NIGHT)
    expect(sky).toHaveLength(9)
    for (const c of sky) expect(tint(c)).toBeLessThan(1e-9)
    expect(sky[0].x).toBeGreaterThan(0)
  })

  it("uses the night set alone for a model still on CesiumJS's default harmonics at dusk", () => {
    const model = modelUnder(Cesium.DynamicEnvironmentMapManager.DEFAULT_SPHERICAL_HARMONIC_COEFFICIENTS.slice())
    light(model, DUSK)
    const sky = untinted(model.imageBasedLighting.sphericalHarmonicCoefficients, DUSK)
    expect(sky).toHaveLength(9)
    for (const c of sky) expect(tint(c)).toBeLessThan(1e-9)
    expect(sky[0].x).toBeCloseTo(0.2176, 9)
    expect(sky[1].x).toBeCloseTo(0.0579, 9)
  })

  it('leaves a model without an environment map manager alone', () => {
    const model = {
      lightColor: new Cesium.Cartesian3(),
      imageBasedLighting: {
        imageBasedLightingFactor: new Cesium.Cartesian2(1, 1),
        sphericalHarmonicCoefficients: undefined as Cesium.Cartesian3[] | undefined,
      },
    }
    expect(() => applySceneryLight(model as unknown as Cesium.Model, clear(NIGHT))).not.toThrow()
    expect(model.imageBasedLighting.sphericalHarmonicCoefficients).toBeUndefined()
  })

  it('keeps the first write pending when a second day update arrives before the next frame', () => {
    const lighting = new Cesium.ImageBasedLighting()
    const model = {
      lightColor: new Cesium.Cartesian3(),
      environmentMapManager: {
        sphericalHarmonicCoefficients:
          Cesium.DynamicEnvironmentMapManager.DEFAULT_SPHERICAL_HARMONIC_COEFFICIENTS.slice(),
      },
      imageBasedLighting: lighting,
    }
    const apply = (sun: number) => applySceneryLight(model as unknown as Cesium.Model, clear(sun))
    apply(DAY)
    apply(DAY)
    expect(nextFrame(lighting)).toBe(true)
    apply(NIGHT)
    expect(nextFrame(lighting)).toBe(false)
  })
})

/** The share of its ambient light a model reflects at a sun elevation. */
const reflectionShare = (sun: number | null) => 1 - (1 - SCENERY_NIGHT_REFLECTION) * sceneryNightGlow(sun)

describe('applyCabLight', () => {
  const cab = (outside: OutsideLight, times = 1) => {
    const model = modelUnder(daySky())
    for (let i = 0; i < times; i++) applyCabLight(model as unknown as Cesium.Model, outside)
    return model
  }

  it.each([-10, 0, 5, 10, 45, null])('at a sun of %s degrees lifts the sky, never on top of itself', (sun) => {
    const plain = modelUnder(daySky())
    light(plain, sun)
    const own = drawnSky(plain)[0]
    const extra = (0.17 - SCENERY_DAY_BOUNCE) * (1 - sceneryNightGlow(sun))
    for (const model of [cab(clear(sun)), cab(clear(sun), 2)]) {
      const first = drawnSky(model)[0]
      expect(first.x).toBeCloseTo((own.x + extra) * 2.2, 9)
      expect(first.y).toBeCloseTo((own.y + extra) * 2.2, 9)
      expect(first.z).toBeCloseTo((own.z + extra) * 2.2, 9)
    }
  })

  it.each([
    [45, 1, 1],
    [10, 0.744746, 1.263089],
    [2, 0.084384, 0.942654],
    [0, 0, 0.7911],
    [-6, 0, 0.404075],
    [-30, 0, 0.263383],
  ])('at a sun of %s degrees keeps %s of the sun and %s of the sky', (sun, direct, ambient) => {
    const model = cab(clear(sun))
    expect(model.lightColor.x).toBeCloseTo(2 * direct * groundTint(sun)[0], 5)
    const { x, y } = model.imageBasedLighting.imageBasedLightingFactor
    expect(x).toBeCloseTo(ambient, 5)
    expect(y).toBeCloseTo(x * reflectionShare(sun), 9)
  })

  it('takes a real CesiumJS light at any sun and cover', () => {
    for (const cloudCover of [0, 0.6875, 1]) {
      for (let sunHeight = -20; sunHeight <= 40; sunHeight += 0.5) {
        const model = { ...modelUnder(daySky()), imageBasedLighting: new Cesium.ImageBasedLighting() }
        expect(() =>
          applyCabLight(model as unknown as Cesium.Model, { sunHeight, cloudCover, nightFloor: 0.16 }),
        ).not.toThrow()
      }
    }
  })

  it('gives the cab by day a stronger ground bounce than a scenery model, before the gain', () => {
    const plain = modelUnder(daySky())
    light(plain, 45)
    const extra = 0.17 - SCENERY_DAY_BOUNCE
    const [side, above] = drawnSky(cab(clear(45)))
    expect(side.x).toBeCloseTo((drawnSky(plain)[0].x + extra) * 2.2, 9)
    expect(above.x).toBeCloseTo((drawnSky(plain)[1].x - extra) * 2.2, 9)
  })

  it('takes no sun below the horizon', () => {
    for (const sun of [-4, -60]) expect(cab(clear(sun)).lightColor.x).toBe(0)
  })

  it('keeps the light of day without a sun height, whatever the clouds', () => {
    const model = cab({ sunHeight: null, cloudCover: 1, nightFloor: 0.16 })
    expect(model.lightColor.x).toBe(2)
    expect(model.imageBasedLighting.imageBasedLightingFactor).toMatchObject({ x: 1, y: 1 })
  })
})

describe('the tint of the night sky’s light', () => {
  const cabUnder = (sunHeight: number | null, sky = daySky()) => {
    const model = modelUnder(sky)
    applyCabLight(model as unknown as Cesium.Model, clear(sunHeight))
    return model.imageBasedLighting.sphericalHarmonicCoefficients
  }
  const sceneryUnder = (sunHeight: number | null, sky = daySky()) => {
    const model = modelUnder(sky)
    light(model, sunHeight)
    return model.imageBasedLighting.sphericalHarmonicCoefficients
  }

  it.each([
    ['a scenery model', sceneryUnder, 1],
    ['a cab', cabUnder, 2.2],
  ])('gives %s the ground’s colour at night', (_name, skyUnder, gain) => {
    // Before its map is built a model has the grey night sky alone, so the colour is that of the tint.
    const defaults = Cesium.DynamicEnvironmentMapManager.DEFAULT_SPHERICAL_HARMONIC_COEFFICIENTS.slice()
    const [side, above] = untinted(skyUnder(-6, defaults), -6)
    for (const axis of ['x', 'y', 'z'] as const) {
      expect(side[axis]).toBeCloseTo(0.2176 * gain, 9)
      expect(above[axis]).toBeCloseTo(0.0579 * gain, 9)
    }
  })

  it.each([
    ['a scenery model', sceneryUnder],
    ['a cab', cabUnder],
  ])('leaves %s as it is from 20 degrees up and in the light of day', (_name, skyUnder) => {
    expect(skyUnder(20)).toEqual(skyUnder(60))
    expect(skyUnder(null)).toEqual(skyUnder(60))
  })

  it('is not there while the lamps are off, before the map is built or after', () => {
    const defaults = Cesium.DynamicEnvironmentMapManager.DEFAULT_SPHERICAL_HARMONIC_COEFFICIENTS
    expect(sceneryNightGlow(5)).toBe(0)
    expect(sceneryUnder(5, defaults.slice())).toEqual(defaults)
    expect(sceneryUnder(5)).toEqual(sceneryUnder(60))
    expect(cabUnder(5)).toEqual(cabUnder(60))
  })
})

/** Lights an aircraft in a clear light with the sun at a height. */
const lightAircraft = (model: ReturnType<typeof modelUnder>, sun: number | null) =>
  applyAircraftLight(model as unknown as Cesium.Model, aircraftLight(clear(sun)), sceneryNightGlow(sun))

/** An aircraft's day sky under CesiumJS's sky: greyed by 0.7, lifted by the ground bounce of 0.1, then 1.3 times. */
const aircraftDaySky = (own: Cesium.Cartesian3[]) =>
  own.map((c, i) => {
    const luminance = 0.2126 * c.x + 0.7152 * c.y + 0.0722 * c.z
    const bounce = [0.1, -0.1][i] ?? 0
    const channel = (value: number) => (value + (luminance - value) * 0.7 + bounce) * 1.3
    return new Cesium.Cartesian3(channel(c.x), channel(c.y), channel(c.z))
  })

const expectSky = (drawn: Cesium.Cartesian3[] | undefined, expected: Cesium.Cartesian3[]) => {
  expect(drawn).toHaveLength(9)
  expected.forEach((c, i) => {
    expect(drawn?.[i].x).toBeCloseTo(c.x, 12)
    expect(drawn?.[i].y).toBeCloseTo(c.y, 12)
    expect(drawn?.[i].z).toBeCloseTo(c.z, 12)
  })
}

describe('applyAircraftLight', () => {
  it('writes the aircraft’s day sky and a white sun by day', () => {
    const model = modelUnder(daySky())
    lightAircraft(model, null)
    expect([model.lightColor.x, model.lightColor.y, model.lightColor.z]).toEqual([2.5, 2.5, 2.5])
    expect(model.imageBasedLighting.imageBasedLightingFactor).toMatchObject({ x: 1, y: 1 })
    expectSky(model.imageBasedLighting.sphericalHarmonicCoefficients, aircraftDaySky(daySky()))
  })

  it('takes the scenery’s sky and nearly its ambient light at night', () => {
    const aircraft = modelUnder(daySky())
    lightAircraft(aircraft, -18)
    const scenery = modelUnder(daySky())
    light(scenery, -18)
    expectSky(aircraft.imageBasedLighting.sphericalHarmonicCoefficients, drawnSky(scenery))
    const ambient = aircraft.imageBasedLighting.imageBasedLightingFactor.x
    const sceneryAmbient = scenery.imageBasedLighting.imageBasedLightingFactor.x
    expect(Math.abs(ambient / sceneryAmbient - 1)).toBeLessThan(0.03)
  })

  it('takes CesiumJS’s default harmonics by day while its map is not built', () => {
    const defaults = Cesium.DynamicEnvironmentMapManager.DEFAULT_SPHERICAL_HARMONIC_COEFFICIENTS
    const model = modelUnder(defaults.slice())
    lightAircraft(model, null)
    expect(model.imageBasedLighting.sphericalHarmonicCoefficients).toEqual(defaults)
  })

  it('follows a map that changed between two calls', () => {
    const model = modelUnder(daySky())
    lightAircraft(model, null)
    const changed = daySky().map((c) => Cesium.Cartesian3.multiplyByScalar(c, 2, c))
    model.environmentMapManager.sphericalHarmonicCoefficients = changed
    lightAircraft(model, null)
    expectSky(model.imageBasedLighting.sphericalHarmonicCoefficients, aircraftDaySky(changed))
  })
})
