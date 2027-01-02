import { describe, expect, it } from 'vitest'
import { weatherCompositeFs } from '@/hooks/weather/compositeStage.glsl'
import { PAVEMENT_SNOW } from '@/hooks/weather/pavementSnow.glsl'

const SNOW_FS = weatherCompositeFs({ clouds: true, snow: true, blowingSnow: 'drifting' })

/** Source of the GLSL function whose signature starts with `signature`, up to its closing brace. */
function glslFunction(signature: string): string {
  const start = SNOW_FS.indexOf(signature)
  expect(start, `missing ${signature}`).toBeGreaterThanOrEqual(0)
  return SNOW_FS.slice(start, SNOW_FS.indexOf('\n}\n', start) + 2)
}

/** Where each text starts in a source, in the order given */
const placesOf = (source: string, texts: string[]) => texts.map((text) => source.indexOf(text))

function expectInOrder(source: string, texts: string[]): void {
  const places = placesOf(source, texts)
  expect(places.every((place) => place >= 0)).toBe(true)
  expect(places).toEqual([...places].sort((a, b) => a - b))
}

describe('cleared pavement in the snow shader', () => {
  const cleared = glslFunction('float clearedShare(')

  it.each([
    { clouds: false, snow: false, blowingSnow: null },
    { clouds: true, snow: false, blowingSnow: 'blowing' },
  ] as const)('is not in a form without lying snow: %o', (form) => {
    expect(weatherCompositeFs(form)).not.toMatch(/u_pavement|PAVEMENT_|clearedShare/)
  })

  it('is there once, in lying snow alone', () => {
    expect(SNOW_FS.split(PAVEMENT_SNOW)).toHaveLength(2)
    expect(SNOW_FS.match(/clearedShare\(/g)).toHaveLength(2)
  })

  it('takes its share off the cover after every early return, and before the snow is mixed in', () => {
    const ground = glslFunction('vec3 snowGround(')
    expectInOrder(ground, ['return bare.rgb;', 'openCover(', 'cover *= 1.0 - clearedShare(', 'return mix(bare.rgb'])
    expect(ground.match(/return/g)).toHaveLength(2)
  })

  it('reads the mask only where there is one, and within it', () => {
    expectInOrder(cleared, ['if (u_pavementBox.w < 0.5)', 'u_toPavement', 'any(lessThan(uv', 'textureLod('])
  })

  it('works out noise only on pavement', () => {
    expectInOrder(cleared, ['if (here.r <= -PAVEMENT_REACH)', 'if (share <= 0.0)', 'groundNoise('])
  })

  it('softens an edge by what the pixel spans on the ground, along the view and across it', () => {
    const blur = glslFunction('float edgeBlur(')
    expect(blur).toContain('footprintOf(dist, rd)')
    expect(blur).toContain('pixelSize(dist)')
  })

  it('brings the cover back over the last 11 m of an apron, and nowhere on a taxiway', () => {
    expect(SNOW_FS).toContain('const float APRON_RIM = 11.0;')
    expect(cleared).toContain('smoothstep(-blur, APRON_RIM + blur, frayed)')
    expect(cleared).toContain('mix(1.0, middle, here.g)')
  })

  it('takes a pixel at the foot of a wall for terrain, but no roof that stands over it', () => {
    const foot = glslFunction('bool atTerrain(')
    expect(foot).toContain('isTerrain(textureLod(colorTexture, beside, 0.0).a)')
    expect(foot).toContain('p.z < scenePoint(beside, groundDistance(beside)).z + 0.5')
  })

  it('clears open terrain alone, so that a roof over pavement keeps its snow', () => {
    expect(glslFunction('vec3 snowGround(')).toMatch(
      /if \(isTerrain\(bare\.a\) \|\| atTerrain\(uv, p\)\) \{\s*cover \*= 1\.0 - clearedShare\([^;]*;\s*\}/,
    )
  })
})
