// @vitest-environment node
/** Which aircraft the terrain is sampled for. */
import { describe, expect, it } from 'vitest'
import { isTerrainSampled } from '@/utils/aircraft/terrainSampling'

const FT = 0.3048

describe('isTerrainSampled', () => {
  it.each<[string, string, number, number | null, number, boolean]>([
    ['a slow aircraft anywhere', 'B738', 39, null, 2000, true],
    ['a fast one low over the airport', 'B738', 140, null, 299, true],
    ['a fast one 300 m over it', 'B738', 140, 90 * FT, 300, false],
    ['a helicopter under 300 ft over high ground', 'R22', 80, 299 * FT, 700, true],
    ['a helicopter at 300 ft over it', 'R22', 80, 300 * FT, 700, false],
    ['a helicopter without a height above ground', 'R22', 80, null, 700, false],
  ])('%s', (_what, aircraftType, interpolatedGroundspeed, heightAboveGround, heightOverAirport, expected) => {
    expect(isTerrainSampled({ aircraftType, interpolatedGroundspeed, heightAboveGround }, heightOverAirport)).toBe(
      expected,
    )
  })
})
