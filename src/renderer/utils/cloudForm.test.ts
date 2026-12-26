import { describe, expect, it } from 'vitest'
import { CLOUD_STORM, type CloudForm, LIGHTNING_CLOUD_HEIGHT_FRACTION } from '@/constants/weather'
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
    expect(cloudFormOf(layer(type, feet, convective), [], null)).toEqual({ form, thicknessM, capped: false })
  })

  const CB_BASE_M = 762
  const gapFor = (roomM: number) => roomM / 0.95
  it.each([
    ['CB', 'nothing', [], 8000, false],
    ['CB', 'a layer 152 m above', [914], 8000, false],
    ['CB', 'one 152 m and one 4,000 m above', [914, 4762], 3800, true],
    ['CB', 'one 4,000 m and one 152 m above, given highest first', [4762, 914], 3800, true],
    ['CB', 'room for just under 2,000 m', [CB_BASE_M + gapFor(1999.9)], 8000, false],
    ['CB', 'room for 2,000 m', [CB_BASE_M + gapFor(2000)], 2000, true],
    ['CB', 'room for over 8,000 m', [CB_BASE_M + gapFor(8000.1)], 8000, false],
    ['CB', 'a layer 20 m above', [782], 8000, false],
    ['TCU', 'room for just under 1,000 m', [CB_BASE_M + gapFor(999.9)], 3000, false],
    ['TCU', 'room for 1,000 m', [CB_BASE_M + gapFor(1000)], 1000, true],
    ['TCU', 'room for over 3,000 m', [CB_BASE_M + gapFor(3000.1)], 3000, false],
    [null, 'a layer 100 m above', [862], 250, true],
  ] as const)('gives %s with %s its thickness', (convective, _above, basesM, thicknessM, capped) => {
    const type = convective ? 'FEW' : 'SCT'
    const drawn = cloudFormOf({ altitude: CB_BASE_M, coverage: 0.1875, type, convective }, [CB_BASE_M, ...basesM], null)
    expect(drawn.thicknessM).toBeCloseTo(thicknessM, 6)
    expect(drawn.capped).toBe(capped)
  })

  it('flattens cumulus under a close layer, but not below 250 m, and leaves the sheets alone', () => {
    expect(cloudFormOf(layer('SCT', 3000), [4500 * FT], null).thicknessM).toBeCloseTo(0.95 * 1500 * FT, 6)
    expect(cloudFormOf(layer('SCT', 3000), [3200 * FT], null).thicknessM).toBe(250)
    expect(cloudFormOf(layer('BKN', 3000), [3200 * FT], null)).toEqual({
      form: 'stratocumulus',
      thicknessM: 450,
      capped: false,
    })
  })
})

describe('cloudFormOf with the form a layer was last drawn as', () => {
  /** The forms of one layer staged with each value in turn, and its thickness */
  function drawnInTurn(layers: CloudLayer[]): { form: CloudForm; thicknessM: number }[] {
    let held: CloudForm | null = null
    return layers.map((next) => {
      const { form, thicknessM } = cloudFormOf(next, [], held)
      held = form
      return { form, thicknessM }
    })
  }
  const covered = (coverage: number): CloudLayer => ({
    altitude: 3000 * FT,
    coverage,
    type: coverage >= 0.625 ? 'BKN' : 'SCT',
    convective: null,
  })
  const CUMULUS = { form: 'cumulus', thicknessM: 700 }
  const SHEET = { form: 'stratocumulus', thicknessM: 450 }

  it('changes with the cover only 0.04 past the limit, up and back down', () => {
    expect(drawnInTurn([0.62, 0.63, 0.66, 0.67].map(covered))).toEqual([CUMULUS, CUMULUS, CUMULUS, SHEET])
    expect(drawnInTurn([0.67, 0.66, 0.63, 0.62, 0.59, 0.58].map(covered))).toEqual([
      ...[SHEET, SHEET, SHEET, SHEET, SHEET],
      CUMULUS,
    ])
  })

  it.each([
    ['BKN', 2000, { form: 'stratus', thicknessM: 300 }, SHEET],
    ['SCT', 6500, CUMULUS, { form: 'stratocumulus', thicknessM: 350 }],
  ] as const)('changes %s with the height only 150 ft past %i ft, up and back down', (type, limitFt, low, high) => {
    const at = (feet: number) => layer(type, limitFt + feet)
    expect(drawnInTurn([-10, 10, 140, 160].map(at))).toEqual([low, low, low, high])
    expect(drawnInTurn([160, 10, -10, -140, -160].map(at))).toEqual([high, high, high, high, low])
  })

  it('takes a jump past the limit, and a CB or TCU that comes or goes, at once', () => {
    expect(cloudFormOf(covered(0.6875), [], 'cumulus').form).toBe('stratocumulus')
    expect(cloudFormOf(layer('SCT', 3000, 'CB'), [], 'cumulus').form).toBe('cumulonimbus')
    expect(cloudFormOf(covered(0.63), [], 'cumulonimbus').form).toBe('stratocumulus')
  })

  it('draws a layer without a held form by its report alone', () => {
    expect(cloudFormOf(covered(0.63), [], null).form).toBe('stratocumulus')
    expect(cloudFormOf(covered(0.62), [], null).form).toBe('cumulus')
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
    // Without the anvil a storm of one strength is smaller, but its body as wide as the anvil was.
    expect(cut.fill).toBeLessThan(open.fill)
  })

  it.each([
    ['FEW', 0.1875],
    ['SCT', 0.4375],
    ['BKN', 0.6875],
  ])(
    'gives every storm of a %s layer, the lowest too, an anvil over a body of less than half its area',
    (_type, coverage) => {
      const { anvil, uneven } = cloudFormUniforms({
        base: 900,
        thickness: 8000,
        coverage,
        form: 'cumulonimbus',
        capped: false,
      })
      const { anvilMiddle, anvilUp, anvilDown, taper } = CLOUD_STORM
      // Heights as shares of the storm's own, which is what the lowest storm is lower by.
      expect(uneven).toBeLessThan(1)
      expect(anvilMiddle + anvilUp).toBeLessThanOrEqual(1)
      expect(anvilUp + anvilDown).toBeLessThan(0.2)
      const bodyArea = (height: number) => (1 - anvil) / (1 + taper * height)
      expect(bodyArea(0)).toBeLessThan(0.5)
      expect(bodyArea(anvilMiddle - anvilDown)).toBeLessThan(0.25)
    },
  )

  it('keeps a flash under the top of the lowest storm it may start in', () => {
    const { uneven, fullStrength, flashStrength } = CLOUD_STORM
    const grown = flashStrength / fullStrength
    const top = 1 - uneven * (1 - grown * grown * (3 - 2 * grown))
    expect(top).toBeGreaterThan(LIGHTNING_CLOUD_HEIGHT_FRACTION * 1.2)
  })

  it('closes a full sky of cumulonimbus down to its base', () => {
    const full = cloudFormUniforms({ base: 900, thickness: 8000, coverage: 1, form: 'cumulonimbus', capped: false })
    expect(full).toMatchObject({ anvil: 0, uneven: 0 })
    expect(full.fill).toBeGreaterThan(2)
  })
})
