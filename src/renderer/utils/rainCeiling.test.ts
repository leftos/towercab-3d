import { describe, expect, it } from 'vitest'
import type { CloudLayer } from '@/types'
import { isStormForm } from '@/utils/cloudForm'
import { type RainLayer, rainCeilingOf, rainShareAt } from '@/utils/rainCeiling'
import { buildCloudLayerUniforms } from '@/utils/weatherStage'

const COVERAGE = { FEW: 0.1875, SCT: 0.4375, BKN: 0.6875, OVC: 1 } as const

/** A METAR's layers as the stage draws them, from groups such as BKN030 or SCT025CB */
function drawn(metar: string): RainLayer[] {
  const layers = metar.split(' ').map((group): CloudLayer => {
    const type = group.slice(0, 3) as keyof typeof COVERAGE
    const convective = (group.slice(6) || null) as CloudLayer['convective']
    return { type, altitude: Number(group.slice(3, 6)) * 30.48, coverage: COVERAGE[type], convective }
  })
  return buildCloudLayerUniforms(layers, []).map(({ base, thickness, coverage, form }) => ({
    baseM: base,
    thicknessM: thickness,
    coverage,
    isStorm: isStormForm(form),
  }))
}

const layer = (baseM: number, thicknessM: number, change: Partial<RainLayer> = {}): RainLayer => ({
  baseM,
  thicknessM,
  coverage: COVERAGE.OVC,
  isStorm: false,
  ...change,
})

describe('rainCeilingOf', () => {
  it('ends the rain at the top of the overcast that the lowest ceiling reaches into', () => {
    expect(rainCeilingOf(drawn('FEW008 BKN030 OVC035'))?.topM).toBeCloseTo(1667, 0)
  })

  it('leaves out a high ceiling apart from the lowest', () => {
    const lowest = rainCeilingOf(drawn('BKN030'))
    expect(lowest?.topM).toBeCloseTo(1364, 0)
    expect(rainCeilingOf(drawn('BKN030 BKN250'))).toEqual(lowest)
  })

  it('goes on through a ceiling up to 2,000 m above the top reached so far, and through the next from there', () => {
    expect(rainCeilingOf([layer(1000, 500), layer(3500, 400), layer(5900, 300)])?.topM).toBe(6200)
    expect(rainCeilingOf([layer(1000, 500), layer(3501, 400)])?.topM).toBe(1500)
  })

  it.each([
    ['BKN008 OVC025', 1],
    ['BKN030 OVC035', 1],
    ['BKN015 OVC060', 1],
    ['BKN030 BKN250', 0],
    ['BKN030 OVC250', 0],
    ['SCT025TCU BKN250', 0],
    ['BKN030 SCT040CB', 1],
    ['SCT025TCU BKN100', 1],
    ['SCT030 BKN250', 0],
    ['FEW010 SCT020 OVC060', 2],
    ['SCT010 OVC100', 0],
    ['FEW010 SCT020 FEW030 SCT040 OVC060', 4],
    ['BKN030 SCT070', 0],
    ['SCT030 FEW250', 0],
  ])('ends the rain of %s at the top of layer %i', (metar, at) => {
    const layers = drawn(metar)
    expect(rainCeilingOf(layers)?.topM).toBe(layers[at].baseM + layers[at].thicknessM)
  })

  it('keeps the top of a thick deck over a thin one inside it', () => {
    expect(rainCeilingOf([layer(1000, 900), layer(1200, 200)])).toEqual({ topM: 1900, fadeM: 300 })
  })

  it.each(['SCT025CB', 'FEW025TCU', 'SCT025CB BKN030'])('goes up to the top of the storm in %s', (metar) => {
    const layers = drawn(metar)
    const storm = layers[0]
    expect(storm.isStorm).toBe(true)
    expect(rainCeilingOf(layers)?.topM).toBe(storm.baseM + storm.thicknessM)
  })

  it('goes up to the ceiling where that is higher than the storm', () => {
    expect(rainCeilingOf([layer(500, 800, { coverage: COVERAGE.FEW, isStorm: true }), layer(1000, 600)])?.topM).toBe(
      1600,
    )
  })

  it('ends at the highest top with neither a ceiling nor a storm', () => {
    const few = { coverage: COVERAGE.FEW }
    expect(rainCeilingOf([layer(600, 200, few), layer(1200, 400, few)])).toEqual({ topM: 1600, fadeM: 200 })
  })

  it('has no end without a layer', () => {
    expect(rainCeilingOf([])).toBeNull()
  })
})

describe('rainShareAt', () => {
  it.each([
    [0, 1],
    [1300, 1],
    [1450, 0.5],
    [1600, 0],
    [9000, 0],
  ])('at %i m under a ceiling of 1,600 m that fades over 300 m is %f', (heightM, share) => {
    expect(rainShareAt({ topM: 1600, fadeM: 300 }, heightM)).toBeCloseTo(share, 9)
  })
})
