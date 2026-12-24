import { describe, expect, it } from 'vitest'
import type { DistancedMetar, PrecipitationState } from '@/types'
import { interpolateWeather } from '@/utils/weatherInterpolation'

function station(overrides: Partial<DistancedMetar> = {}): DistancedMetar {
  return {
    icao: 'KAAA',
    lat: 0,
    lon: 0,
    distanceNM: 10,
    visibility: 10,
    fogDensity: 0,
    cloudLayers: [],
    precipitation: { active: false, types: [], hasThunderstorm: false },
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
}

const THUNDERSTORM_RAIN: PrecipitationState = {
  active: true,
  types: [{ type: 'rain', intensity: 'heavy', code: '+TSRA' }],
  hasThunderstorm: true,
}

const THUNDERSTORM: PrecipitationState = {
  active: false,
  types: [],
  hasThunderstorm: true,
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
    })
  })
})

describe('interpolateWeather cloud cover', () => {
  const layer = (coverage: number, type: string) => ({ altitude: 600, coverage, type })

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
})
