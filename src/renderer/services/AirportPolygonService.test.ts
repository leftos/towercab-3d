import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { airportPolygonService } from '@/services/AirportPolygonService'
import { geoidService } from '@/services/GeoidService'
import type { Runway } from '@/types/airport'
import type { FlatteningPolygon } from '@/types/terrain'

const FEET_TO_METERS = 0.3048
const BLEND_METERS = 50

/** An east-west runway at KORD's position, `north` degrees north of its first one. */
function runway(ident: string, lowFt: number | null, highFt: number | null, north = 0): Runway {
  const [low, high] = ident.split('/')
  const lat = 41.96 + north
  return {
    ident,
    lowEnd: { ident: low, lat, lon: -87.93, headingTrue: 90, elevationFt: lowFt, displacedThresholdFt: 0 },
    highEnd: { ident: high, lat, lon: -87.89, headingTrue: 270, elevationFt: highFt, displacedThresholdFt: 0 },
    lengthFt: 11000,
    widthFt: 150,
    surface: 'CON',
    lighted: true,
    closed: false,
  }
}

function polygonsOf(runways: Runway[], fieldElevationFt: number | null): FlatteningPolygon[] {
  return airportPolygonService.generateRunwayPolygons('KORD', runways, fieldElevationFt, BLEND_METERS).polygons
}

/** An ellipsoidal height at the airport as feet above mean sea level. */
function mslFeet(ellipsoidalMeters: number | undefined): number {
  if (ellipsoidalMeters === undefined) throw new Error('the polygon has no height')
  return geoidService.ellipsoidalToMsl(41.96, -87.91, ellipsoidalMeters) / FEET_TO_METERS
}

/** The low-end, high-end and average height of a runway's polygon, in feet above mean sea level. */
function runwayHeights(polygons: FlatteningPolygon[], ident: string): number[] {
  const polygon = polygons.find((p) => p.id === `runway-${ident}`)
  if (!polygon) throw new Error(`no polygon for ${ident}`)
  return [polygon.startElevation, polygon.endElevation, polygon.elevation].map(mslFeet)
}

function expectHeights(actual: number[], expected: number[]): void {
  expect(actual).toHaveLength(expected.length)
  // The geoid differs by a few centimetres between the runway's ends
  actual.forEach((height, i) => {
    expect(Math.abs(height - expected[i])).toBeLessThan(1)
  })
}

describe('AirportPolygonService runway heights', () => {
  let warn: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('an unknown end takes the height of the other end', () => {
    const polygons = polygonsOf([runway('09/27', null, 650), runway('10/28', 640, null, 0.01)], 900)
    expectHeights(runwayHeights(polygons, '09/27'), [650, 650, 650])
    expectHeights(runwayHeights(polygons, '10/28'), [640, 640, 640])
  })

  it('two unknown ends take the field elevation', () => {
    const polygons = polygonsOf([runway('09/27', null, null)], 680)
    expectHeights(runwayHeights(polygons, '09/27'), [680, 680, 680])
    expect(warn).not.toHaveBeenCalled()
  })

  it('a runway with no known height gets no polygon and one warning naming it', () => {
    const polygons = polygonsOf([runway('09/27', null, null), runway('10/28', 640, 640, 0.01)], null)
    expect(polygons.map((p) => p.id)).not.toContain('runway-09/27')
    expect(polygons.map((p) => p.id)).toContain('runway-10/28')
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0][0])).toContain('09/27')
  })

  it('an end at sea level counts in the average height', () => {
    const polygons = polygonsOf([runway('09/27', 0, 30), runway('10/28', 0, 30, 0.01)], 900)
    expectHeights([mslFeet(polygons.find((p) => p.source === 'fill')?.elevation)], [15])
    expectHeights(runwayHeights(polygons, '09/27'), [0, 30, 15])
  })

  it('an unknown end does not count in the average height', () => {
    const polygons = polygonsOf([runway('09/27', 30, 30), runway('10/28', null, 60, 0.01)], 900)
    expectHeights([mslFeet(polygons.find((p) => p.source === 'fill')?.elevation)], [40])
  })

  it('an airport without any known end takes the field elevation as its average height', () => {
    const polygons = polygonsOf([runway('09/27', null, null), runway('10/28', null, null, 0.01)], 680)
    expectHeights([mslFeet(polygons.find((p) => p.source === 'fill')?.elevation)], [680])
  })

  it('one runway without heights pulls no surface away from the field elevation', () => {
    const fieldMeters = 207
    const runways = [
      runway('09C/27C', null, null),
      runway('09L/27R', 668, 664, 0.01),
      runway('10C/28C', 669, 650, 0.02),
      runway('10R/28L', 680, 658, 0.03),
    ]
    const polygons = polygonsOf(runways, fieldMeters / FEET_TO_METERS)
    expect(polygons.filter((p) => p.source === 'runway')).toHaveLength(4)
    for (const polygon of polygons) {
      for (const height of [polygon.elevation, polygon.startElevation, polygon.endElevation]) {
        if (height === undefined) continue
        const offFieldMeters = Math.abs(mslFeet(height) * FEET_TO_METERS - fieldMeters)
        expect(offFieldMeters, polygon.id).toBeLessThan(15)
      }
    }
  })
})

describe('AirportPolygonService runway from the positions table', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('an E/W runway without coordinates and heading is flattened as wide as its width and buffer say', async () => {
    const header =
      'airport_ident,width_ft,le_ident,le_latitude_deg,le_longitude_deg,he_ident,he_latitude_deg,he_longitude_deg'
    const positions = { KORD: { E: [41.96, -87.93], W: [41.96, -87.89] } }
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input) => {
        if (String(input) === './runway-positions.json') return new Response(JSON.stringify({ airports: positions }))
        if (String(input) === './runway-elevations.json') return new Response('{"airports":{}}')
        return new Response(`${header}\nKORD,150,E,,,W,,\n`)
      }),
    )
    const { runwayService } = await import('@/services/RunwayService')
    await runwayService.loadRunways()

    const [polygon] = polygonsOf(runwayService.getRunwaysForAirport('KORD'), 650)
    // Every corner of an east-west runway's ground lies half of 150 ft and 75 m of buffer north or south of its line
    const offsets = polygon.vertices.map(([, lat]) => Math.abs(lat - 41.96) * 111_195)
    const halfWidthMeters = (150 * FEET_TO_METERS) / 2 + 75
    expect(Math.min(...offsets)).toBeGreaterThan(halfWidthMeters - 1)
    expect(Math.max(...offsets)).toBeLessThan(halfWidthMeters + 1)
  })
})
