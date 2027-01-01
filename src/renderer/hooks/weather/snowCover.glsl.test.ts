import * as Cesium from 'cesium'
import { describe, expect, it } from 'vitest'
import { weatherCompositeFs } from '@/hooks/weather/compositeStage.glsl'
import { HAZE_LIGHT, HAZE_STAGE_FS } from '@/utils/hazeStage.glsl'
import { TERRAIN_ALPHA } from '@/utils/waterMark'

const FORMS = [
  { clouds: false, snow: false, blowingSnow: null },
  { clouds: false, snow: true, blowingSnow: null },
  { clouds: true, snow: false, blowingSnow: null },
  { clouds: true, snow: true, blowingSnow: null },
]
const SNOW_FS = weatherCompositeFs({ clouds: true, snow: true, blowingSnow: null })

/** Source of the GLSL function whose signature starts with `signature`, up to its closing brace. */
function glslFunction(source: string, signature: string): string {
  const start = source.indexOf(signature)
  expect(start, `missing ${signature}`).toBeGreaterThanOrEqual(0)
  return source.slice(start, source.indexOf('\n}\n', start) + 2)
}

/** A GLSL function of the alpha alone, run as JavaScript */
function ofAlpha<T>(signature: string): (alpha: number) => T {
  const text = glslFunction(SNOW_FS, signature)
  const body = text.slice(text.indexOf('{') + 1, text.lastIndexOf('}'))
  const clamp = (x: number, low: number, high: number) => Math.min(Math.max(x, low), high)
  const run = new Function('alpha', 'clamp', 'abs', 'TERRAIN_ALPHA', body)
  return (alpha) => run(alpha, clamp, Math.abs, TERRAIN_ALPHA)
}

const withoutComments = (source: string) => source.replace(/\/\/.*$/gm, '')

describe('the forms of the composite', () => {
  it.each(FORMS)('has the text of its parts alone with clouds $clouds and snow $snow', (form) => {
    const source = weatherCompositeFs(form)
    expect(/cloudTexture|upsampledCloud|depthAware|cloud\.a/i.test(source)).toBe(form.clouds)
    expect(/snow|u_haze|water mark/i.test(source)).toBe(form.snow)
  })

  it.each(FORMS)('draws the ground, the flash, its glow and the fog with clouds $clouds and snow $snow', (form) => {
    const main = glslFunction(weatherCompositeFs(form), 'void main(')
    for (const part of ['wetGround(', 'splashLight(', 'surfaceFlash(', 'skyGlowAt(', 'mix(fogColor(rd)'])
      expect(main).toContain(part)
  })

  it.each(FORMS)('names the level of every texture read with clouds $clouds and snow $snow', (form) => {
    // Direct3D's compiler moves a read that needs derivatives, and all it hangs on, out of the branch it stands in.
    expect(withoutComments(weatherCompositeFs(form)).match(/\btexture\(.*/g) ?? []).toEqual([])
  })
})

describe('the alpha of the scene', () => {
  const openShare = ofAlpha<number>('float openShare(')
  const isTerrain = ofAlpha<boolean>('bool isTerrain(')
  const stored = (alpha: number) => Math.round(alpha * 255) / 255

  it('has open land and open scenery in full and water not at all', () => {
    expect(SNOW_FS).toContain(`const float TERRAIN_ALPHA = ${TERRAIN_ALPHA};`)
    for (const open of [TERRAIN_ALPHA, stored(TERRAIN_ALPHA), 1]) expect(openShare(open)).toBeCloseTo(1, 9)
    expect(openShare(TERRAIN_ALPHA / 2)).toBeCloseTo(0.5, 9)
    expect(openShare(0)).toBe(0)
  })

  it('tells terrain from what stands on it, also once it is stored in 8 bits', () => {
    expect(stored(TERRAIN_ALPHA)).toBe(253 / 255)
    for (const terrain of [TERRAIN_ALPHA, stored(TERRAIN_ALPHA)]) expect(isTerrain(terrain)).toBe(true)
    for (const other of [1, stored(1)]) expect(isTerrain(other)).toBe(false)
  })

  it.each([
    ['a lamp and water', 0],
    ['land behind glass', 0.9 * TERRAIN_ALPHA],
    ['a roof behind glass', 0.9],
    ['the middle between land and a roof', 254 / 255],
  ])('does not count %s as terrain', (_, alpha) => {
    expect(isTerrain(alpha)).toBe(false)
  })

  it.each([null, 'drifting', 'blowing'] as const)(
    'is read by both snows through its functions alone with %s',
    (blowingSnow) => {
      const source = weatherCompositeFs({ clouds: false, snow: true, blowingSnow })
      const reads = source.match(/\w*\(?\b(?:bare|c|ground)\.a\b\)?/g) ?? []
      expect(reads.length).toBeGreaterThan(0)
      for (const read of reads) expect(read).toMatch(/^(openShare|isTerrain)\(\w+\.a\)$/)
    },
  )
})

describe('snow cover shader', () => {
  const main = glslFunction(SNOW_FS, 'void main(')

  it('lies over the wet ground, under the flash and the fog', () => {
    const order = ['wetGround(', 'snowOnScene(', 'surfaceFlash(', 'mix(fogColor(rd)', '(1.0 - cloud.a)'].map((part) =>
      main.indexOf(part),
    )
    expect(order.every((index) => index >= 0)).toBe(true)
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it('runs not on the sky, nor within 6 m', () => {
    expect(main).toMatch(
      /if \(u_snow\.x > 0\.0 && dist > 6\.0 && dist < SKY_DISTANCE\) \{\s*scene\.rgb = snowOnScene\(scene, uv, dist, rd\);\s*\}/,
    )
    expect(SNOW_FS.match(/snowOnScene\(/g)).toHaveLength(2)
  })

  it('leaves what stands in front of the ground as it is, and a cabin window in it', () => {
    const onScene = glslFunction(SNOW_FS, 'vec3 snowOnScene(')
    expect(onScene).toContain('return isModel ? c.rgb : snowGround(c, uv, dist, rd);')
    expect(onScene).toMatch(/if \(!isModel && insideModel\(uv, dist\)\) \{\s*return c\.rgb;/)
    expect(glslFunction(SNOW_FS, 'bool modelAt(')).toContain(
      'return groundRawDepth(uv) - textureLod(depthTexture, uv, 0.0).r > SNOW_DEPTH_SLACK;',
    )
  })

  it('asks a model’s edge for its direction and its colours only where its corners tell of one', () => {
    const onScene = glslFunction(SNOW_FS, 'vec3 snowOnScene(')
    const [test, edge] = [onScene.indexOf('if (besideEdge(uv, isModel)) {'), onScene.indexOf('acrossEdge(')]
    expect(test).toBeGreaterThanOrEqual(0)
    expect(edge).toBeGreaterThan(test)
    expect(onScene.indexOf('snowBesideModel(')).toBeGreaterThan(edge)
  })

  it('leaves the grain out from 300 m on, before any noise', () => {
    const grain = glslFunction(SNOW_FS, 'float snowGrain(')
    expect(SNOW_FS).toContain('const vec2 SNOW_GRAIN_FADE = vec2(150.0, 300.0);')
    expect(grain).toMatch(/if \(dist >= SNOW_GRAIN_FADE\.y\) \{\s*return 0\.0;/)
    expect(grain.indexOf('return 0.0;')).toBeLessThan(grain.indexOf('groundNoise('))
  })

  it('looks past a seam near by, where a steep pixel lies out of line with its neighbours, and never at a wall', () => {
    expect(glslFunction(SNOW_FS, 'float groundLevel(')).toContain(
      'dist < SNOW_SEAM_REACH && level < u_snowSlope.y && !(through.x && through.y)',
    )
  })

  it('returns early on water, on what stands upright and in the cab, before any noise', () => {
    const ground = glslFunction(SNOW_FS, 'vec3 snowGround(')
    const early = ground.search(/if \(land \* level <= 0\.0 \|\| insideCab\(p\)\) \{\s*return bare\.rgb;/)
    expect(early).toBeGreaterThanOrEqual(0)
    expect(early).toBeLessThan(ground.indexOf('openCover('))
  })

  it('lies by the open share in the alpha, evenly, never by a colour, and lets the mark out no further', () => {
    const ground = glslFunction(SNOW_FS, 'vec3 snowGround(')
    expect(ground).toContain('float land = openShare(bare.a);')
    expect(ground.match(/land/g)).toHaveLength(3)
    expect(withoutComments(SNOW_FS)).not.toMatch(/water/i)
    expect(main).toMatch(/out_FragColor = vec4\([^;]*, 1\.0\);/)
  })

  it("fades out in CesiumJS's own fog by the formula of its shader", () => {
    const fog = (Cesium as unknown as { _shadersfog: string })._shadersfog.replace(/\s+/g, ' ')
    const open = glslFunction(SNOW_FS, 'float openInCesiumFog(').replace(/\s+/g, ' ')
    expect(fog).toContain(
      'exp(-((fogModifierConstant * scalar + fogModifierConstant) * (scalar * (1.0 + fogModifierConstant))))',
    )
    expect(open).toContain('if (u_cesiumFogOn < 0.5) { return 1.0; }')
    expect(open).toContain('float s = dist * czm_fogDensity;')
    expect(open).toContain('float m = czm_fogVisualDensityScalar;')
    expect(open).toContain('return exp(-((m * s + m) * (s * (1.0 + m))));')
    expect(glslFunction(SNOW_FS, 'vec3 snowGround(')).toContain('* level * land * openInCesiumFog(dist);')
  })

  it("draws far snow into the haze with the haze stage's own lines", () => {
    expect(SNOW_FS).toContain(HAZE_LIGHT)
    expect(HAZE_STAGE_FS).toContain(HAZE_LIGHT)
    const ground = glslFunction(SNOW_FS, 'vec3 snowGround(')
    expect(ground).toContain('hazeTransmittance(u_hazeCameraHeight, rd.z, dist)')
    expect(ground).toContain('hazeColor(rd.xy)')
    expect(ground.match(/u_hazeOn > 0\.5/g)).toHaveLength(2)
  })
})
