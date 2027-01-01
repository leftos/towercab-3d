import { describe, expect, it } from 'vitest'
import { BLOWING_SNOW, type BlowingSnowKind } from '@/constants/weather'
import { cloudStageFs } from '@/hooks/weather/cloudStage.glsl'
import { weatherCompositeFs } from '@/hooks/weather/compositeStage.glsl'
import { LOW_SKY } from '@/hooks/weather/lowSky.glsl'

const KINDS: BlowingSnowKind[] = ['drifting', 'blowing']
const BESIDES = [
  { clouds: false, snow: false },
  { clouds: false, snow: true },
  { clouds: true, snow: false },
  { clouds: true, snow: true },
]
const mainOf = (source: string) => source.slice(source.indexOf('void main('))
const count = (source: string, text: string) => source.split(text).length - 1

describe.each(BESIDES)('the composite with clouds $clouds and lying snow $snow', (besides) => {
  it('has nothing of blowing snow while none is reported', () => {
    expect(weatherCompositeFs({ ...besides, blowingSnow: null })).not.toMatch(/u_blow|blowingSnow|BLOW_/)
  })

  it.each(KINDS)('draws %s snow once, over the ground and under the flash and the fog', (blowingSnow) => {
    const main = mainOf(weatherCompositeFs({ ...besides, blowingSnow }))
    expect(count(main, '= blowingSnow(')).toBe(1)
    const parts = ['wetGround(', ...(besides.snow ? ['snowOnScene('] : []), '= blowingSnow(', 'surfaceFlash(', 'fogT)']
    const places = parts.map((part) => main.indexOf(part))
    expect(places.every((place) => place >= 0)).toBe(true)
    expect(places).toEqual([...places].sort((a, b) => a - b))
  })

  it.each(KINDS)('declares what %s snow shares with lying snow once', (blowingSnow) => {
    const source = weatherCompositeFs({ ...besides, blowingSnow })
    for (const shared of [
      'uniform vec3 u_snowLight',
      'uniform sampler2D u_groundDepth',
      'bool modelAt(',
      'float pixelSize(',
    ]) {
      expect(count(source, shared), shared).toBe(1)
    }
    expect(source.includes('uniform vec4 u_snow;')).toBe(besides.snow)
  })

  it.each(KINDS)('ends the water mark in the alpha with %s snow', (blowingSnow) => {
    expect(mainOf(weatherCompositeFs({ ...besides, blowingSnow }))).toMatch(/out_FragColor = vec4\([^;]*, 1\.0\);/)
  })
})

describe('the two kinds', () => {
  const [drifting, blowing] = KINDS.map((blowingSnow) =>
    weatherCompositeFs({ clouds: false, snow: false, blowingSnow }),
  )

  it('gives a body over the ground and a low sky tone to blowing snow alone', () => {
    for (const part of ['blowThrough(', 'blowFog(']) {
      expect(blowing).toContain(part)
      expect(drifting).not.toContain(part)
    }
  })

  it('gives each its own thickness over the ground', () => {
    expect(drifting).toContain(`const float BLOW_GROUND = ${BLOWING_SNOW.drifting.ground};`)
    expect(blowing).toContain(`const float BLOW_GROUND = ${BLOWING_SNOW.blowing.ground};`)
  })

  it('goes up to a height of its own on terrain and on what stands on it', () => {
    const { terrain, built } = BLOWING_SNOW.groundBandM
    expect(terrain[0]).toBeGreaterThan(built[1])
    for (const source of [drifting, blowing]) {
      expect(source).toContain(`const vec2 BLOW_TERRAIN_BAND = vec2(${terrain[0]}.0, ${terrain[1]}.0);`)
      expect(source).toContain(`const vec2 BLOW_BUILT_BAND = vec2(${built[0]}.0, ${built[1]}.0);`)
      expect(source).toContain('vec2 band = isTerrain(c.a) ? BLOW_TERRAIN_BAND : BLOW_BUILT_BAND;')
      expect(source).toContain('if (!isModel && height < band.y) {')
      expect(source).toContain('float low = 1.0 - smoothstep(band.x, band.y, height);')
    }
  })

  it('ends drifting snow alone far off', () => {
    expect(drifting).toContain('smoothstep(3000.0, 6000.0, dist)')
    expect(blowing).not.toContain('smoothstep(3000.0, 6000.0, dist)')
  })

  it('names the level or the gradients of every texture read', () => {
    for (const source of [drifting, blowing]) expect(source.match(/\btexture\(/g)).toBeNull()
  })
})

describe('the low sky', () => {
  const composite = (blowingSnow: BlowingSnowKind | null) =>
    weatherCompositeFs({ clouds: true, snow: false, blowingSnow })

  it('has one tone in the scene and the clouds under blowing snow, declared once in each pass', () => {
    for (const source of [composite('blowing'), cloudStageFs('blowing')]) {
      expect(source).toContain(LOW_SKY)
      expect(count(source, 'vec3 blowFog(')).toBe(1)
      expect(count(source, 'uniform vec3 u_snowLight;')).toBe(1)
      expect(source.indexOf('uniform vec3 u_snowLight;')).toBeLessThan(source.indexOf(LOW_SKY))
      expect(mainOf(source)).toContain('blowFog(fogColor(rd), rd)')
    }
  })

  it.each([null, 'drifting'] as const)('leaves the cloud pass as it is with %s snow', (blowingSnow) => {
    expect(cloudStageFs(blowingSnow)).not.toMatch(/blow|u_snowLight/i)
    expect(cloudStageFs(blowingSnow)).toBe(cloudStageFs(null))
    expect(composite(blowingSnow)).not.toContain('blowFog(')
  })
})

/** GLSL's functions as the body of blowing snow uses them */
const GLSL = {
  abs: Math.abs,
  min: Math.min,
  max: Math.max,
  clamp: (x: number, low: number, high: number) => Math.min(Math.max(x, low), high),
  smoothstep: (from: number, to: number, x: number) => {
    const share = Math.min(Math.max((x - from) / (to - from), 0), 1)
    return share * share * (3 - 2 * share)
  },
}
const [FULL_TO, TOP] = BLOWING_SNOW.bodyM
const DEPTH = (FULL_TO + TOP) / 2

/** The shader's own way through the body, run as JavaScript */
function bodyWay(eye: number, height: number, rise: number, dist: number): number {
  const source = weatherCompositeFs({ clouds: false, snow: false, blowingSnow: 'blowing' })
  const functions = source
    .slice(source.indexOf('float blowDensity('), source.indexOf('// How far the ray meets the body'))
    .replace(
      /^float (\w+)\((.*)\) \{/gm,
      (_, name, parameters) => `function ${name}(${parameters.replaceAll('float ', '')}) {`,
    )
    .replace(/\bfloat (?=\w)/g, 'let ')
  const reach = { ...GLSL, BLOW_BODY_HEIGHT: { x: FULL_TO, y: TOP }, BLOW_BODY_DEPTH: DEPTH, eye, height, rise, dist }
  const run = new Function(...Object.keys(reach), `${functions}\nreturn blowWay(eye, height, rise, dist)`)
  return run(...Object.values(reach))
}

/** The body's density summed in small steps along the ray */
function summedWay(eye: number, rise: number, dist: number): number {
  const steps = 20000
  let sum = 0
  for (let i = 0; i < steps; i++) {
    const height = eye + (rise * dist * (i + 0.5)) / steps
    sum += Math.min(Math.max((TOP - height) / (TOP - FULL_TO), 0), 1)
  }
  return (sum * dist) / steps / DEPTH
}

describe('the body of blowing snow', () => {
  const rays = [1, 3, 5, 7.5].flatMap((eye) =>
    [-0.2, -0.01, -0.0001, 0, 0.0001, 0.004, 0.01, 0.3].flatMap((rise) =>
      [20, 300, 2000].map((dist) => ({ eye, rise, dist })),
    ),
  )

  it.each(rays.filter(({ eye, rise, dist }) => eye + rise * dist >= 0))(
    'is as thick as the snow along a ray from $eye m that rises by $rise over $dist m',
    ({ eye, rise, dist }) => {
      const summed = summedWay(eye, rise, dist)
      expect(Math.abs(bodyWay(eye, eye + rise * dist, rise, dist) - summed)).toBeLessThan(0.01 * summed + 1e-6)
    },
  )

  it('has no step between level rays and those that climb or fall a little', () => {
    for (const eye of [2, 6]) {
      const level = bodyWay(eye, eye, 0, 300)
      for (const rise of [-0.0002, 0.0002]) expect(bodyWay(eye, eye + rise * 300, rise, 300)).toBeCloseTo(level, 0)
    }
  })

  it('is from a tower as thick as the way through it at the angle, and no thicker than at 1.1 degrees', () => {
    for (const eye of [15, 63]) {
      for (const [height, share] of [
        [0, 1],
        [FULL_TO, (TOP - FULL_TO) / 2 / DEPTH],
        [TOP, 0],
      ]) {
        for (const rise of [-0.5, -0.05, -0.02, -0.01]) {
          const dist = (height - eye) / rise
          expect(bodyWay(eye, height, rise, dist)).toBeCloseTo(share / Math.max(-rise, 0.02), 9)
        }
      }
      expect(bodyWay(eye, eye, 0, 300)).toBe(0)
      expect(bodyWay(eye, eye + 30, 0.1, 300)).toBe(0)
    }
  })
})
