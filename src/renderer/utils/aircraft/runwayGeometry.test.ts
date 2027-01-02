// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { Runway } from '@/types/airport'
import { haversineDistanceFt } from '@/utils/aircraft/geoMath'
import { isOnRunway, occupiedRunway, runwayBearing, runwayUnder } from '@/utils/aircraft/runwayGeometry'

const LAT = 37.62
const LON = -122.38
const M_PER_DEG_LAT = 111320
const M_PER_DEG_LON = M_PER_DEG_LAT * Math.cos((LAT * Math.PI) / 180)
const FT = 0.3048

/** A point this many metres east and north of the origin */
const at = (x: number, y: number) => ({ lat: LAT + y / M_PER_DEG_LAT, lon: LON + x / M_PER_DEG_LON })

interface Shape {
  idents?: [string, string]
  /** Metres north of the origin that the whole runway lies */
  northM?: number
  headingTrue?: number
  lengthFt?: number
  lowDisplacedFt?: number
}

/** A runway 3000 m long running east from the origin. */
function runway({
  idents = ['09', '27'],
  northM = 0,
  headingTrue = 90,
  lengthFt,
  lowDisplacedFt = 0,
}: Shape = {}): Runway {
  const end = (ident: string, x: number, heading: number, displacedThresholdFt: number) => ({
    ident,
    ...at(x, northM),
    headingTrue: heading,
    elevationFt: null,
    displacedThresholdFt,
  })
  return {
    ident: idents.join('/'),
    lowEnd: end(idents[0], 0, headingTrue, lowDisplacedFt),
    highEnd: end(idents[1], 3000, (headingTrue + 180) % 360, 0),
    lengthFt: lengthFt ?? 3000 / FT,
    widthFt: 150,
    surface: 'ASPH',
    lighted: true,
    closed: false,
  }
}

const occupiedEnd = (x: number, y: number, direction: number, runways: Runway[]) => {
  const { lat, lon } = at(x, y)
  return occupiedRunway(lat, lon, direction, runways)?.endIdent ?? null
}

const isOn = (x: number, y: number, of: Runway) => {
  const { lat, lon } = at(x, y)
  return isOnRunway(lat, lon, of)
}

describe('where an aircraft stands on a runway', () => {
  it('a runway with no heading in the data is found by its ends', () => {
    const askew = runway({ headingTrue: 102 })
    expect(isOn(2500, 0, askew)).toBe(true)
    expect(occupiedEnd(2500, 0, 90, [askew])).toBe('09')
    expect(occupiedEnd(2500, 0, 270, [askew])).toBe('27')
  })

  it('an aircraft on a displaced threshold is on the runway', () => {
    // The coordinate is the threshold: the length takes in the 1000 ft of pavement before it
    const displaced = runway({ lowDisplacedFt: 1000, lengthFt: 3000 / FT + 1000 })
    expect(occupiedEnd(-800 * FT, 0, 90, [displaced])).toBe('09')
    expect(occupiedEnd(-1300 * FT, 0, 90, [displaced])).toBeNull()
    expect(occupiedEnd(-300 * FT, 0, 90, [runway()])).toBeNull()
  })

  it('a displaced distance is not added past a coordinate that is already the end of the pavement', () => {
    const pavement = runway({ lowDisplacedFt: 1000 })
    expect(occupiedEnd(-800 * FT, 0, 90, [pavement])).toBeNull()
    expect(occupiedEnd(-150 * FT, 0, 90, [pavement])).toBe('09')
  })

  it('past the pavement only an aircraft aligned with the runway is on it, for 200 ft', () => {
    const of = runway()
    expect(isOn(-150 * FT, 0, of)).toBe(false)
    expect(occupiedEnd(-150 * FT, 0, 0, [of])).toBeNull()
    expect(occupiedEnd(-150 * FT, 0, 90, [of])).toBe('09')
    expect(occupiedEnd(-250 * FT, 0, 90, [of])).toBeNull()
    expect(isOn(20, 0, of)).toBe(true)
  })

  it.each([150, 1500])(
    'a length %i ft over the distance between the ends is pavement past each end, at any heading',
    (overFt) => {
      const of = runway({ lengthFt: 3000 / FT + overFt })
      for (const [x, outward] of [
        [0, -1],
        [3000, 1],
      ]) {
        const past = (ft: number) => x + outward * ft * FT
        expect(isOn(past(overFt - 50), 0, of)).toBe(true)
        expect(isOn(past(overFt + 50), 0, of)).toBe(false)
        expect(occupiedEnd(past(overFt + 150), 0, 90, [of])).toBe('09')
        expect(occupiedEnd(past(overFt + 250), 0, 90, [of])).toBeNull()
      }
    },
  )

  it('ends in one place draw no line: no surface, and the bearing is the heading in the data', () => {
    const point = runway()
    point.highEnd = { ...point.highEnd, ...at(0, 0) }
    expect(isOn(0, 0, point)).toBe(false)
    expect(occupiedEnd(0, 0, 90, [point])).toBeNull()
    expect(runwayBearing(point.lowEnd, point.highEnd)).toBe(90)
    expect(runwayBearing(point.highEnd, point.lowEnd)).toBe(270)
  })

  // Each coordinate is at or near the pavement's end, and the displaced distance lies inside the pavement
  it.each<[string, [number, number], [number, number], number, number]>([
    ['VIDP 11R/29L', [28.547171, 77.065491], [28.537729, 77.109528], 14534, 4790],
    ['KBFL 12L/30R', [35.4463005065918, -119.07099914550781], [35.42509841918945, -119.0459976196289], 10857, 3428],
    ['KJFK 13R/31L', [40.648399353027344, -73.81670379638672], [40.627899169921875, -73.77159881591797], 14511, 3263],
  ])(
    '%s counts 200 ft past its pavement at the displaced end, and no displaced distance',
    (ident, [lowLat, lowLon], [highLat, highLon], lengthFt, displacedFt) => {
      const base = runway({ idents: ['L', 'H'], lengthFt })
      const real: Runway = {
        ...base,
        ident,
        lowEnd: { ...base.lowEnd, lat: lowLat, lon: lowLon },
        highEnd: { ...base.highEnd, lat: highLat, lon: highLon, displacedThresholdFt: displacedFt },
      }
      const spanFt = haversineDistanceFt(lowLat, lowLon, highLat, highLon)
      /** The runway at a distance past the high coordinate, along its line */
      const pastHigh = (ft: number) => {
        const share = (spanFt + ft) / spanFt
        const [lat, lon] = [lowLat + (highLat - lowLat) * share, lowLon + (highLon - lowLon) * share]
        return occupiedRunway(lat, lon, runwayBearing(real.lowEnd, real.highEnd), [real])?.endIdent ?? null
      }
      const pavementFt = Math.max(0, lengthFt - spanFt)
      expect(pastHigh(pavementFt + 150)).toBe('L')
      expect(pastHigh(pavementFt + 250)).toBeNull()
    },
  )

  it('a runway with a value that is not a number is an error, not a runway nothing is on', () => {
    const broken = runway({ lengthFt: Number.NaN })
    expect(() => isOn(1500, 0, broken)).toThrow('09/27')
  })

  it('a match says nothing of alignment beyond being one', () => {
    const { lat, lon } = at(1500, 0)
    expect(Object.keys(occupiedRunway(lat, lon, 90, [runway()]) ?? {})).not.toContain('isAligned')
  })

  it('a length shorter than the distance between the ends cuts nothing off', () => {
    const short = runway({ lengthFt: 3000 / FT - 500 })
    expect(isOn(20, 0, short)).toBe(true)
    expect(isOn(2980, 0, short)).toBe(true)
  })

  it('of two overlapping parallels the nearer line wins', () => {
    const pair = [runway({ idents: ['09R', '27L'] }), runway({ idents: ['09L', '27R'], northM: 100 })]
    expect(occupiedEnd(1500, 40, 90, pair)).toBe('09R')
    expect(occupiedEnd(1500, 60, 90, pair)).toBe('09L')
    expect(occupiedEnd(1500, 60, 270, pair)).toBe('27R')
  })

  it('a runway without coordinates is never occupied', () => {
    const blind = runway()
    blind.highEnd = { ...blind.highEnd, lat: 0, lon: 0 }
    expect(isOn(1500, 0, blind)).toBe(false)
    expect(occupiedEnd(1500, 0, 90, [blind])).toBeNull()
  })

  it('no runways, null', () => {
    expect(occupiedEnd(1500, 0, 90, [])).toBeNull()
  })
})

describe('what of a runway is under an aircraft, with a margin of 40 ft', () => {
  // A length short of the distance between the ends adds no pavement past them
  const short = runway({ lengthFt: 3000 / FT - 500 })
  const under = (x: number, y: number, headingDeg: number, runways: Runway[] = [short]) => {
    const { lat, lon } = at(x, y)
    return runwayUnder(lat, lon, headingDeg, runways, 40)
  }

  it('along, either way', () => {
    expect(under(1500, 0, 90)).toBe('along')
    expect(under(1500, 0, 270)).toBe('along')
  })

  it('across', () => {
    expect(under(1500, 0, 0)).toBe('across')
  })

  it('beside by one foot more than the margin, nothing', () => {
    // Half of the 150 ft width, and the margin
    expect(under(1500, 114 * FT, 90)).toBe('along')
    expect(under(1500, 116 * FT, 90)).toBeNull()
    expect(under(1500, -116 * FT, 90)).toBeNull()
  })

  it('past an end by one foot more than the margin, nothing', () => {
    expect(under(3000 + 39 * FT, 0, 90)).toBe('along')
    expect(under(3000 + 41 * FT, 0, 90)).toBeNull()
    expect(under(-39 * FT, 0, 90)).toBe('along')
    expect(under(-41 * FT, 0, 90)).toBeNull()
  })

  it('of two crossing runways, along where it points along either', () => {
    const cross: Runway = {
      ...short,
      ident: '18/36',
      lowEnd: { ...short.lowEnd, ...at(1500, -1500) },
      highEnd: { ...short.highEnd, ...at(1500, 1500) },
    }
    for (const pair of [
      [short, cross],
      [cross, short],
    ]) {
      expect(under(1500, 0, 90, pair)).toBe('along')
      expect(under(1500, 0, 0, pair)).toBe('along')
      expect(under(1500, 0, 45, pair)).toBe('across')
    }
  })

  it('no runways, nothing', () => {
    expect(under(1500, 0, 90, [])).toBeNull()
  })
})
