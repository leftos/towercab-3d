import { afterEach, describe, expect, it, vi } from 'vitest'
import { metarService } from '@/services/MetarService'
import { cloudCoverage, toCloudLayers, visibilityToFogDensity } from '@/utils/metarDerived'

describe('cloudCoverage', () => {
  it.each([
    ['FEW', 0.1875],
    ['SCT', 0.4375],
    ['BKN', 0.6875],
    ['OVC', 1],
    ['SKC', 0],
    ['CLR', 0],
    ['NSC', 0],
    ['NCD', 0],
    ['OVX', 0],
    ['VV', 0],
    ['bkn', 0.6875],
  ] as const)('maps %s to %s', (cover, expected) => {
    expect(cloudCoverage(cover)).toBe(expected)
  })
})

describe('toCloudLayers', () => {
  it('drops every cover code with zero coverage', () => {
    const clouds = ['SKC', 'CLR', 'NSC', 'NCD', 'OVX', 'VV', 'FEW'].map((cover) => ({ cover, base: 1000 }))

    expect(toCloudLayers(clouds)).toEqual([{ altitude: 1000 * 0.3048, coverage: 0.1875, type: 'FEW' }])
  })

  it('converts feet to meters, upper-cases the type and keeps the order with no cap', () => {
    const clouds = [
      { cover: 'bkn', base: 3000 },
      { cover: 'SCT', base: 1000 },
      { cover: 'OVC', base: 5000 },
      { cover: 'FEW', base: 2000 },
      { cover: 'BKN', base: 4000 },
      { cover: 'SCT', base: 6000 },
    ]

    const layers = toCloudLayers(clouds)

    expect(layers.map((l) => l.type)).toEqual(['BKN', 'SCT', 'OVC', 'FEW', 'BKN', 'SCT'])
    expect(layers.map((l) => l.altitude)).toEqual([
      3000 * 0.3048,
      1000 * 0.3048,
      5000 * 0.3048,
      2000 * 0.3048,
      4000 * 0.3048,
      6000 * 0.3048,
    ])
    expect(layers.map((l) => l.coverage)).toEqual([0.6875, 0.4375, 1, 0.1875, 0.6875, 0.4375])
  })
})

describe('visibilityToFogDensity', () => {
  it('is 0 for 10 SM and above', () => {
    expect(visibilityToFogDensity(10)).toBe(0)
    expect(visibilityToFogDensity(12)).toBe(0)
  })

  it('is 0.015 for 0.25 SM and below', () => {
    expect(visibilityToFogDensity(0.25)).toBe(0.015)
    expect(visibilityToFogDensity(0.1)).toBe(0.015)
  })

  it.each([1, 3])('follows the log curve at %s SM', (visibSM) => {
    const expected = 0.015 * (1 - (Math.log10(visibSM) - Math.log10(0.25)) / (Math.log10(10) - Math.log10(0.25)))
    expect(visibilityToFogDensity(visibSM)).toBeCloseTo(expected, 12)
  })
})

describe('MetarService cloud cover', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('reports a BKN station layer at coverage 0.6875', async () => {
    vi.stubGlobal('window', {})
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(
          JSON.stringify([
            {
              icaoId: 'KBKN',
              lat: 40,
              lon: -75,
              visib: 10,
              clouds: [{ cover: 'BKN', base: 3000 }],
              rawOb: 'KBKN 121200Z 27010KT 10SM BKN030',
            },
          ]),
        ),
    )

    const [station] = await metarService.fetchNearestMetars(40, -75)

    expect(station.cloudLayers[0]?.coverage).toBe(0.6875)
  })
})

describe('MetarService obscuration', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function stubMetar(stations: object[]): void {
    vi.stubGlobal('window', {})
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(stations)))
  }

  const station = (icaoId: string, rawOb: string) => ({
    icaoId,
    lat: 40,
    lon: -75,
    visib: 1,
    clouds: [],
    fltCat: 'IFR',
    rawOb,
  })

  it('reads obscuration in fetchMetar', async () => {
    stubMetar([station('KFOG', 'KFOG 121200Z 27010KT 1SM FG VV002 10/10 A2990')])

    const metar = await metarService.fetchMetar('KFOG')

    expect(metar?.obscuration).toBe('fog')
  })

  it('reads obscuration in fetchNearestMetar', async () => {
    stubMetar([station('KHAZ', 'KHAZ 121200Z 27010KT 2SM HZ OVC010 10/05 A2990')])

    const metar = await metarService.fetchNearestMetar(41, -76)

    expect(metar?.obscuration).toBe('haze')
  })

  it('reads obscuration into the DistancedMetar from fetchNearestMetars', async () => {
    stubMetar([station('KSMK', 'KSMK 121200Z 27010KT 1SM FU OVC010 10/05 A2990')])

    const [result] = await metarService.fetchNearestMetars(40, -75)

    expect(result?.obscuration).toBe('smoke')
  })
})
