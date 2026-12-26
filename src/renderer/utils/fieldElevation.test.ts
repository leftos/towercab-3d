import { afterEach, describe, expect, it, vi } from 'vitest'
import { airportPolygonService } from '@/services/AirportPolygonService'
import type { Runway } from '@/types/airport'
import { fieldElevationFt } from '@/utils/fieldElevation'

const WITHOUT_HEIGHTS: Runway = {
  ident: '09/27',
  lowEnd: { ident: '09', lat: 41.96, lon: -87.93, headingTrue: 90, elevationFt: null, displacedThresholdFt: 0 },
  highEnd: { ident: '27', lat: 41.96, lon: -87.89, headingTrue: 270, elevationFt: null, displacedThresholdFt: 0 },
  lengthFt: 11000,
  widthFt: 150,
  surface: 'CON',
  lighted: true,
  closed: false,
}

describe('fieldElevationFt', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each([
    [680, 680],
    [-210, -210],
    [0, null],
  ])('an airport stored with elevation %s has the field elevation %s', (elevation, expected) => {
    expect(fieldElevationFt({ elevation })).toBe(expected)
  })

  it('no airport has no field elevation', () => {
    expect(fieldElevationFt(null)).toBeNull()
  })

  it('an airport with elevation 0 and a runway without heights gets no polygon and one warning', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const field = fieldElevationFt({ elevation: 0 })
    const { polygons } = airportPolygonService.generateRunwayPolygons('KZZZ', [WITHOUT_HEIGHTS], field)
    expect(polygons).toEqual([])
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0][0])).toContain('09/27')
  })
})
