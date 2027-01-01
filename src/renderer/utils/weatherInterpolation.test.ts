import { describe, expect, it } from 'vitest'
import type { Convective, DistancedMetar, PrecipitationState } from '@/types'
import { interpolateWeather } from '@/utils/weatherInterpolation'

function station(overrides: Partial<DistancedMetar> = {}): DistancedMetar {
  return {
    icao: 'KAAA',
    lat: 0,
    lon: 0,
    distanceNM: 10,
    visibility: 10,
    fogDensity: 0,
    skyObscured: false,
    obscuration: null,
    cloudLayers: [],
    precipitation: { active: false, types: [], hasThunderstorm: false, blowingSnow: null },
    wind: { direction: 0, speed: 0, gustSpeed: null, isVariable: false },
    rawMetar: 'KAAA 121200Z 00000KT 10SM SKC',
    obsTime: 0,
    ...overrides,
  }
}

const LIGHT_RAIN: PrecipitationState = {
  active: true,
  types: [{ type: 'rain', intensity: 'light', code: '-RA' }],
  hasThunderstorm: false,
  blowingSnow: null,
}

const THUNDERSTORM_RAIN: PrecipitationState = {
  active: true,
  types: [{ type: 'rain', intensity: 'heavy', code: '+TSRA' }],
  hasThunderstorm: true,
  blowingSnow: null,
}

const THUNDERSTORM: PrecipitationState = {
  active: false,
  types: [],
  hasThunderstorm: true,
  blowingSnow: null,
}

describe('interpolateWeather precipitation', () => {
  it("takes the nearest station's precipitation when it has any", () => {
    const nearest = station({ icao: 'KNEAR', distanceNM: 5, precipitation: LIGHT_RAIN })
    const farther = station({ icao: 'KFAR', distanceNM: 20, precipitation: THUNDERSTORM_RAIN })

    expect(interpolateWeather([nearest, farther])?.precipitation).toEqual(LIGHT_RAIN)
  })

  it("takes a farther station's precipitation when the nearest has none", () => {
    const nearest = station({ icao: 'KNEAR', distanceNM: 5 })
    const farther = station({ icao: 'KFAR', distanceNM: 20, precipitation: LIGHT_RAIN })

    expect(interpolateWeather([nearest, farther])?.precipitation).toEqual(LIGHT_RAIN)
  })

  it('takes a thunderstorm without precipitation when no station has precipitation', () => {
    const nearest = station({ icao: 'KNEAR', distanceNM: 5 })
    const farther = station({ icao: 'KFAR', distanceNM: 20, precipitation: THUNDERSTORM })

    expect(interpolateWeather([nearest, farther])?.precipitation).toEqual(THUNDERSTORM)
  })

  it('reports no precipitation when no station has any', () => {
    const nearest = station({ icao: 'KNEAR', distanceNM: 5 })
    const farther = station({ icao: 'KFAR', distanceNM: 20 })

    expect(interpolateWeather([nearest, farther])?.precipitation).toEqual({
      active: false,
      types: [],
      hasThunderstorm: false,
      blowingSnow: null,
    })
  })
})

describe('interpolateWeather blowing snow', () => {
  it('takes blowing snow from the nearest station and what falls from a farther one', () => {
    const blowing: PrecipitationState = { active: false, types: [], hasThunderstorm: false, blowingSnow: 'blowing' }
    const snowing: PrecipitationState = {
      active: true,
      types: [{ type: 'snow', intensity: 'moderate', code: 'SN' }],
      hasThunderstorm: false,
      blowingSnow: 'drifting',
    }
    const nearest = station({ icao: 'KNEAR', distanceNM: 5, precipitation: blowing })
    const farther = station({ icao: 'KFAR', distanceNM: 20, precipitation: snowing })

    expect(interpolateWeather([farther, nearest])?.precipitation).toEqual({ ...snowing, blowingSnow: 'blowing' })
  })
})

describe('interpolateWeather skyObscured', () => {
  it('takes an obscured sky from the nearest station', () => {
    const nearest = station({ icao: 'KNEAR', distanceNM: 5, skyObscured: true })
    const farther = station({ icao: 'KFAR', distanceNM: 20, skyObscured: false })

    expect(interpolateWeather([farther, nearest])?.skyObscured).toBe(true)
  })

  it('takes a visible sky from the nearest station', () => {
    const nearest = station({ icao: 'KNEAR', distanceNM: 5, skyObscured: false })
    const farther = station({ icao: 'KFAR', distanceNM: 20, skyObscured: true })

    expect(interpolateWeather([farther, nearest])?.skyObscured).toBe(false)
  })
})

describe('interpolateWeather obscuration', () => {
  it('takes the nearest station obscuration whatever the order', () => {
    const nearest = station({ icao: 'KNEAR', distanceNM: 5, obscuration: 'haze' })
    const farther = station({ icao: 'KFAR', distanceNM: 20, obscuration: 'smoke' })

    expect(interpolateWeather([farther, nearest])?.obscuration).toBe('haze')
    expect(interpolateWeather([nearest, farther])?.obscuration).toBe('haze')
  })

  it('takes no obscuration from the nearest station even when a farther one reports it', () => {
    const nearest = station({ icao: 'KNEAR', distanceNM: 5, obscuration: null })
    const farther = station({ icao: 'KFAR', distanceNM: 20, obscuration: 'fog' })

    expect(interpolateWeather([farther, nearest])?.obscuration).toBeNull()
    expect(interpolateWeather([nearest, farther])?.obscuration).toBeNull()
  })
})

describe('interpolateWeather wind', () => {
  const fixed = { direction: 270, speed: 10, gustSpeed: null, isVariable: false }
  const variable = { direction: 0, speed: 10, gustSpeed: null, isVariable: true }
  const calm = { direction: 0, speed: 0, gustSpeed: null, isVariable: false }
  const vrb6 = { direction: 0, speed: 6, gustSpeed: null, isVariable: true }

  it('calls a blended wind variable only when every station reports a variable wind', () => {
    const mixed = [
      station({ icao: 'KONE', wind: fixed }),
      station({ icao: 'KTWO', wind: variable }),
      station({ icao: 'KTHREE', wind: fixed }),
    ]
    expect(interpolateWeather(mixed)?.wind.isVariable).toBe(false)

    const allVariable = mixed.map((metar) => ({ ...metar, wind: variable }))
    expect(interpolateWeather(allVariable)?.wind.isVariable).toBe(true)
  })

  it('blends a variable wind with a calm station as variable at the weighted speed', () => {
    // Inverse-square weights 0.6 and 0.4 for distances 10 and 10 * sqrt(1.5).
    const blended = interpolateWeather([
      station({ icao: 'KONE', distanceNM: 10, wind: vrb6 }),
      station({ icao: 'KTWO', distanceNM: 10 * Math.sqrt(1.5), wind: calm }),
    ])?.wind
    expect(blended?.isVariable).toBe(true)
    expect(blended?.speed).toBe(4) // 6 kt * 0.6 = 3.6 kt before rounding
  })

  it('leaves a calm station out of the direction average', () => {
    const blended = interpolateWeather([
      station({ icao: 'KONE', distanceNM: 10, wind: fixed }),
      station({ icao: 'KTWO', distanceNM: 10, wind: calm }),
    ])?.wind
    expect(blended?.direction).toBe(270)
    expect(blended?.isVariable).toBe(false)
  })

  it('keeps a steady wind beside a variable one, not variable', () => {
    const blended = interpolateWeather([
      station({ icao: 'KONE', distanceNM: 10, wind: fixed }),
      station({ icao: 'KTWO', distanceNM: 10, wind: variable }),
    ])?.wind
    expect(blended?.direction).toBe(270)
    expect(blended?.isVariable).toBe(false)
  })

  it('reports calm, not variable, when every station is calm', () => {
    const blended = interpolateWeather([
      station({ icao: 'KONE', distanceNM: 10, wind: calm }),
      station({ icao: 'KTWO', distanceNM: 10, wind: calm }),
    ])?.wind
    expect(blended).toEqual({ direction: 0, speed: 0, gustSpeed: null, isVariable: false })
  })
})

describe('interpolateWeather cloud cover', () => {
  const layer = (coverage: number, type: string, convective: Convective | null = null) => ({
    altitude: 600,
    coverage,
    type,
    convective,
  })

  it('types one BKN station at coverage 0.6875 as BKN', () => {
    const metars = [station({ cloudLayers: [layer(0.6875, 'BKN')] })]

    expect(interpolateWeather(metars)?.cloudLayers).toEqual([layer(0.6875, 'BKN')])
  })

  it('types one SCT station at coverage 0.4375 as SCT', () => {
    const metars = [station({ cloudLayers: [layer(0.4375, 'SCT')] })]

    expect(interpolateWeather(metars)?.cloudLayers).toEqual([layer(0.4375, 'SCT')])
  })

  it('types an interpolated average of 0.625 as BKN', () => {
    const metars = [
      station({ icao: 'KONE', cloudLayers: [layer(0.75, 'BKN')] }),
      station({ icao: 'KTWO', cloudLayers: [layer(0.5, 'SCT')] }),
    ]

    const merged = interpolateWeather(metars)?.cloudLayers[0]

    expect(merged?.coverage).toBeCloseTo(0.625, 12)
    expect(merged?.type).toBe('BKN')
  })

  it('types an interpolated average below 0.625 as SCT', () => {
    const metars = [
      station({ icao: 'KONE', cloudLayers: [layer(0.75, 'BKN')] }),
      station({ icao: 'KTWO', cloudLayers: [layer(0.49, 'SCT')] }),
    ]

    const merged = interpolateWeather(metars)?.cloudLayers[0]

    expect(merged?.coverage).toBeCloseTo(0.62, 12)
    expect(merged?.type).toBe('SCT')
  })

  /** The band's suffix from stations with these weights and suffixes, all but their layers alike */
  function mergedSuffix(...stations: [weight: number, convective: Convective | null][]): Convective | null | undefined {
    const metars = stations.map(([weight, convective], at) =>
      station({ icao: `K${at}`, distanceNM: 10 / Math.sqrt(weight), cloudLayers: [layer(0.4375, 'SCT', convective)] }),
    )
    return interpolateWeather(metars, { minWeight: 0 })?.cloudLayers[0]?.convective
  }

  it.each([
    [
      [
        [0.9, null],
        [0.1, 'CB'],
      ],
      null,
    ],
    [
      [
        [0.51, null],
        [0.49, 'CB'],
      ],
      null,
    ],
    [
      [
        [0.5, null],
        [0.5, 'CB'],
      ],
      'CB',
    ],
    [
      [
        [0.5, null],
        [0.25, 'CB'],
        [0.25, 'CB'],
      ],
      'CB',
    ],
    [
      [
        [0.4, null],
        [0.3, 'CB'],
        [0.3, 'TCU'],
      ],
      'TCU',
    ],
    [
      [
        [0.51, null],
        [0.49, 'TCU'],
      ],
      null,
    ],
    [
      [
        [0.5, 'CB'],
        [0.5, 'TCU'],
      ],
      'CB',
    ],
    [[[1, 'TCU']], 'TCU'],
    [[[1, 'CB']], 'CB'],
  ] as [[number, Convective | null][], Convective | null][])(
    'merges the suffixes %j of one band into %s',
    (stations, suffix) => {
      expect(mergedSuffix(...stations)).toBe(suffix)
    },
  )

  it('keeps the suffix of a station alone that reports more layers in the band', () => {
    const cloudLayers = [layer(0.1875, 'FEW', 'CB'), layer(0.4375, 'SCT'), layer(0.6875, 'BKN')]
    expect(interpolateWeather([station({ cloudLayers })])?.cloudLayers[0]?.convective).toBe('CB')
  })

  type Reported = [coverage: number, type: string, convective: Convective | null]
  const FEW_CB: Reported = [0.1875, 'FEW', 'CB']
  const BKN: Reported = [0.6875, 'BKN', null]
  const MERGED_FEW_CB: Reported = [0.1875, 'FEW', 'CB']

  it.each<[string, [weight: number, layers: Reported[]][], Reported[]]>([
    ['one station with FEW CB and BKN', [[1, [FEW_CB, BKN]]], [MERGED_FEW_CB, BKN]],
    ['one station with FEW CB', [[1, [FEW_CB]]], [MERGED_FEW_CB]],
    [
      'half FEW CB, half BKN',
      [
        [0.5, [FEW_CB]],
        [0.5, [BKN]],
      ],
      [MERGED_FEW_CB, BKN],
    ],
    [
      '0.4 FEW CB, 0.6 BKN',
      [
        [0.4, [FEW_CB]],
        [0.6, [BKN]],
      ],
      [[0.4875, 'SCT', null]],
    ],
    [
      'FEW CB, FEW TCU and SCT',
      [
        [0.3, [FEW_CB]],
        [0.3, [[0.1875, 'FEW', 'TCU']]],
        [0.4, [[0.4375, 'SCT', null]]],
      ],
      [
        [0.1875, 'FEW', 'TCU'],
        [0.4375, 'SCT', null],
      ],
    ],
    [
      'half FEW CB and BKN, half BKN',
      [
        [0.5, [FEW_CB, BKN]],
        [0.5, [BKN]],
      ],
      [MERGED_FEW_CB, BKN],
    ],
    [
      '0.3 FEW CB and BKN, 0.7 BKN',
      [
        [0.3, [FEW_CB, BKN]],
        [0.7, [BKN]],
      ],
      [BKN],
    ],
    [
      '0.6 SCT CB, 0.4 FEW CB',
      [
        [0.6, [[0.4375, 'SCT', 'CB']]],
        [0.4, [FEW_CB]],
      ],
      [[0.3375, 'FEW', 'CB']],
    ],
  ])('keeps the storms of one band apart from its other layers: %s', (_case, stations, expected) => {
    const metars = stations.map(([weight, layers], at) =>
      station({
        icao: `K${at}`,
        distanceNM: 10 / Math.sqrt(weight),
        cloudLayers: layers.map((reported) => layer(...reported)),
      }),
    )
    const merged = interpolateWeather(metars, { minWeight: 0 })?.cloudLayers ?? []

    expect(merged.map(({ type, convective }) => [type, convective])).toEqual(
      expected.map(([, type, convective]) => [type, convective]),
    )
    merged.forEach(({ coverage }, at) => {
      expect(coverage).toBeCloseTo(expected[at][0], 9)
    })
  })

  it('leaves the suffix of another band alone', () => {
    const metars = [
      station({ icao: 'KONE', distanceNM: 10, cloudLayers: [layer(0.6875, 'BKN')] }),
      station({ icao: 'KTWO', distanceNM: 20, cloudLayers: [{ ...layer(0.4375, 'SCT', 'CB'), altitude: 1500 }] }),
    ]
    expect(interpolateWeather(metars)?.cloudLayers.map(({ convective }) => convective)).toEqual([null, 'CB'])
  })
})
