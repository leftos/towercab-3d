import * as Cesium from 'cesium'
import { describe, expect, it, vi } from 'vitest'
import '@/hooks/useCesiumViewer'
import { clampToneMappingOffset } from '@/utils/cesiumToneMapping'

interface ShaderBuiltins {
  ShaderSource: { _czmBuiltinsAndUniforms: Record<string, string> }
}

/** One fog pixel read back from the globe shader at KRNO with the sun 0.42 degrees below the horizon. */
interface FogPixel {
  atmosphereBlue: number
  darken: number
}

const DUSK_FOG: FogPixel[] = [
  { atmosphereBlue: 8.93077469754644e-8, darken: 0.029999999329447746 },
  { atmosphereBlue: 7.139904312225553e-8, darken: 0.029999999329447746 },
  { atmosphereBlue: 9.288056901368691e-8, darken: 0.029999999329447746 },
  { atmosphereBlue: 1.3318135927420371e-7, darken: 0.029999999329447746 },
]

/**
 * The lowest channel after the toe of CesiumJS's neutral tone mapping, worked out as the graphics card does: the
 * product that makes the channel is rounded to 32 bits for the offset, but joined unrounded into the subtraction
 * (a fused multiply-add). Runs the statements of the shader text in use, so a change of that text changes the result.
 */
function toneMappedLowest({ atmosphereBlue, darken }: FogPixel): number {
  const glsl = (Cesium as unknown as ShaderBuiltins).ShaderSource._czmBuiltinsAndUniforms.czm_pbrNeutralTonemapping
  const start = glsl.indexOf('float x =')
  const end = glsl.indexOf('float peak =')
  if (start < 0 || end < start) throw new Error('czm_pbrNeutralTonemapping no longer has the toe this test runs')
  const toe = glsl
    .slice(start, end)
    .replace('min(color.r, min(color.g, color.b))', 'fround(color)')
    .replace(/float (\w+) = ([^;]+);/g, 'const $1 = fround($2);')
  const run = new Function('color', 'fround', 'czm_branchFreeTernary', 'max', 'vec3', toe + '\nreturn fround(color)')
  const pick = (test: boolean, yes: number, no: number): number => (test ? yes : no)
  return run(atmosphereBlue * darken, Math.fround, pick, Math.max, (value: number) => value) as number
}

describe('fog colour of the ground around sunset', () => {
  it.each(DUSK_FOG)('never tone maps blue $atmosphereBlue below zero, which the gamma step turns into NaN', (pixel) => {
    expect(toneMappedLowest(pixel)).toBeGreaterThanOrEqual(0)
  })

  it('keeps the neutral toe for ordinary fog colours', () => {
    expect(toneMappedLowest({ atmosphereBlue: 0.04, darken: 1 })).toBeCloseTo(6.25 * 0.04 * 0.04, 6)
    expect(toneMappedLowest({ atmosphereBlue: 0.5, darken: 1 })).toBeCloseTo(0.46, 6)
  })
})

describe('clamping a built-in whose offset line has moved', () => {
  it.each([
    ['lacks the line', 'color -= other;'],
    ['has it twice', 'color -= offset;\ncolor -= offset;'],
  ])('leaves a table that %s as it was and logs one error naming the function', (_case, body) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const table = { czm_pbrNeutralTonemapping: body }

    clampToneMappingOffset(table)

    expect(table).toEqual({ czm_pbrNeutralTonemapping: body })
    expect(error).toHaveBeenCalledTimes(1)
    expect(error.mock.calls[0].join(' ')).toContain('czm_pbrNeutralTonemapping')
    error.mockRestore()
  })
})
