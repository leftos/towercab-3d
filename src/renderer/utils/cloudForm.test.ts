import { describe, expect, it } from 'vitest'
import type { CloudLayer, Convective } from '@/types'
import { cloudFill, cloudFormOf, cloudFormUniforms } from '@/utils/cloudForm'

const FT = 0.3048

function layer(type: string, feet: number, convective: Convective | null = null): CloudLayer {
  return { altitude: feet * FT, coverage: 0.5, type, convective }
}

describe('cloudFormOf', () => {
  it.each([
    ['FEW', 0, null, 'cumulus', 500],
    ['FEW', 3000, null, 'cumulus', 500],
    ['FEW', 6400, null, 'cumulus', 500],
    ['FEW', 6500, null, 'stratocumulus', 250],
    ['FEW', 25000, null, 'stratocumulus', 250],
    ['SCT', 3000, null, 'cumulus', 700],
    ['SCT', 6400, null, 'cumulus', 700],
    ['SCT', 6500, null, 'stratocumulus', 350],
    ['BKN', 0, null, 'stratus', 300],
    ['BKN', 1900, null, 'stratus', 300],
    ['BKN', 2000, null, 'stratocumulus', 450],
    ['BKN', 25000, null, 'stratocumulus', 450],
    ['OVC', 1900, null, 'stratus', 400],
    ['OVC', 2000, null, 'stratocumulus', 600],
    ['OVC', 6500, null, 'stratocumulus', 600],
    ['XYZ', 1000, null, 'stratocumulus', 400],
    ['FEW', 1500, 'TCU', 'toweringCumulus', 3000],
    ['OVC', 1500, 'TCU', 'toweringCumulus', 3000],
    ['SCT', 12000, 'TCU', 'toweringCumulus', 3000],
    ['FEW', 1500, 'CB', 'cumulonimbus', 8000],
    ['BKN', 1500, 'CB', 'cumulonimbus', 8000],
    ['OVC', 9000, 'CB', 'cumulonimbus', 8000],
  ] as const)('draws %s at %i ft with %s as %s, %i m thick', (type, feet, convective, form, thicknessM) => {
    expect(cloudFormOf(layer(type, feet, convective), [])).toEqual({ form, thicknessM, capped: false })
  })

  it.each(['CB', 'TCU'] as const)('keeps the top of a %s below the next layer', (convective) => {
    const { thicknessM, capped } = cloudFormOf(layer('FEW', 2000, convective), [2000 * FT, 5000 * FT, 9000 * FT])
    expect(capped).toBe(true)
    expect(thicknessM).toBeCloseTo(0.95 * 3000 * FT, 6)
  })

  it('leaves a cumulonimbus its full height under a layer above its top', () => {
    expect(cloudFormOf(layer('FEW', 2000, 'CB'), [30000 * FT])).toMatchObject({ thicknessM: 8000, capped: false })
  })

  it('takes a layer within 30 m of the base for one at the same height', () => {
    const cb = layer('FEW', 2000, 'CB')
    expect(cloudFormOf(cb, [cb.altitude + 29, cb.altitude - 500]).capped).toBe(false)
    expect(cloudFormOf(cb, [2100 * FT]).thicknessM).toBeCloseTo(0.95 * 100 * FT, 6)
  })

  it('flattens cumulus under a close layer, but not below 250 m, and leaves the sheets alone', () => {
    expect(cloudFormOf(layer('SCT', 3000), [4500 * FT]).thicknessM).toBeCloseTo(0.95 * 1500 * FT, 6)
    expect(cloudFormOf(layer('SCT', 3000), [3200 * FT]).thicknessM).toBe(250)
    expect(cloudFormOf(layer('BKN', 3000), [3200 * FT])).toEqual({
      form: 'stratocumulus',
      thicknessM: 450,
      capped: false,
    })
  })
})

describe('cloudFill', () => {
  it('grows with the coverage from nothing to past a full sky', () => {
    const fills = [0, 0.1, 0.1875, 0.3, 0.4375, 0.6, 0.6875, 0.9, 1].map((coverage) => cloudFill(coverage, 0.8))
    expect(fills[0]).toBe(0)
    expect(fills).toEqual([...fills].sort((a, b) => a - b))
    expect(new Set(fills).size).toBe(fills.length)
    expect(fills.at(-1)).toBeGreaterThan(1)
  })
})

describe('cloudFormUniforms', () => {
  const uniforms = (coverage: number, slab: Parameters<typeof cloudFormUniforms>[0]['form']) =>
    cloudFormUniforms({ base: 900, thickness: 500, coverage, form: slab, capped: false })

  it('gives a sheet no cells and a cumulus some', () => {
    expect(uniforms(1, 'stratus').cellM).toBe(0)
    expect(uniforms(0.6875, 'stratocumulus').cellM).toBe(0)
    expect(uniforms(0.1875, 'cumulus').cellM).toBeGreaterThan(0)
  })

  it('lets a cumulonimbus spread into an anvil and vary in height only where no layer cuts it off', () => {
    const cb = { base: 900, thickness: 8000, coverage: 0.1875, form: 'cumulonimbus' as const, capped: false }
    const open = cloudFormUniforms(cb)
    const cut = cloudFormUniforms({ ...cb, thickness: 1500, capped: true })
    expect(open.anvil).toBeGreaterThan(0)
    expect(open.uneven).toBeGreaterThan(0)
    expect(cut).toMatchObject({ anvil: 0, uneven: 0 })
    // Without the narrow waist and the rounded top it would cover more of the sky than reported.
    expect(cut.fill).toBeLessThan(open.fill)
  })
})
