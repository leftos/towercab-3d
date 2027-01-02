// @vitest-environment node
/** What is read of an aircraft's reports and the airport's runways for its takeoff. */
import { describe, expect, it, vi } from 'vitest'
import type { AircraftObservation } from '@/types/aircraft-timeline'
import type { Runway } from '@/types/airport'
import { type TakeoffAircraft, type TakeoffSource, takeoffSignalsFor } from '@/utils/aircraft/takeoffSignals'

const LAT = 37.72
const FT_PER_DEG_LAT = 364_813

/** An east-west runway, 2 miles long and 150 ft wide unless given. */
const runway = (widthFt = 150): Runway => ({
  ident: '09/27',
  lowEnd: { ident: '09', lat: LAT, lon: -122.24, headingTrue: 90, elevationFt: 10, displacedThresholdFt: 0 },
  highEnd: { ident: '27', lat: LAT, lon: -122.204, headingTrue: 270, elevationFt: 10, displacedThresholdFt: 0 },
  lengthFt: 10_500,
  widthFt,
  surface: 'ASPH',
  lighted: true,
  closed: false,
})

const REPORTS = [0, 1, 2, 3].map(
  (s) => ({ observedAt: s * 1000, groundspeed: 60 + 3 * s, source: 'vnas' }) as AircraftObservation,
)

/** An aircraft half-way down the runway, this far from its line, rolling east. */
const aircraft = (offFt: number, more: Partial<TakeoffAircraft> = {}): TakeoffAircraft => ({
  callsign: 'TEST1',
  inContact: true,
  interpolatedLatitude: LAT + offFt / FT_PER_DEG_LAT,
  interpolatedLongitude: -122.222,
  interpolatedHeading: 90,
  interpolatedGroundspeed: 60,
  track: 90,
  displayTime: 1500,
  ...more,
})

const source = (runways: Runway[] | null): TakeoffSource => ({
  reportsOf: (callsign) => (callsign === 'TEST1' ? REPORTS : undefined),
  runways: () => runways,
})

describe('takeoffSignalsFor', () => {
  it.each([
    ['on the line', aircraft(0), 'yes'],
    ['145 ft from the line', aircraft(145), 'yes'],
    ['155 ft from the line', aircraft(155), 'no'],
    ['crossing it', aircraft(0, { track: 0, interpolatedHeading: 0 }), 'no'],
    ['standing along it with a wandering track', aircraft(0, { track: 0, interpolatedGroundspeed: 1.9 }), 'yes'],
    ['standing across it', aircraft(0, { interpolatedHeading: 0, interpolatedGroundspeed: 1.9 }), 'no'],
  ])('answers for an aircraft %s', (_label, drawn, answer) => {
    expect(takeoffSignalsFor(drawn, source([runway()])).onRunway).toBe(answer)
  })

  it("leaves out a small field's parallel taxiway, 150 ft from the line", () => {
    expect(takeoffSignalsFor(aircraft(150), source([runway(75)])).onRunway).toBe('no')
  })

  it.each([
    ['the runways are not loaded', null],
    ['there is no airport, or none of its runways is known', []],
  ])('does not know while %s', (_label, runways) => {
    expect(takeoffSignalsFor(aircraft(0), source(runways)).onRunway).toBe('unknown')
  })

  it.each([
    [2, 'no'],
    [3, 'unknown'],
  ])('answers for an aircraft on no runway, %i NM from the nearest end', (nm, answer) => {
    const north = { interpolatedLongitude: -122.204, interpolatedLatitude: LAT + (nm * 6076.12) / FT_PER_DEG_LAT }
    expect(takeoffSignalsFor(aircraft(0, north), source([runway()])).onRunway).toBe(answer)
  })

  it('measures the change of speed at the drawn moment', () => {
    expect(takeoffSignalsFor(aircraft(0), source([])).trend).toEqual({
      ktsPerS: 3,
      isSparse: false,
      fromKts: 60,
      toKts: 69,
    })
    expect(takeoffSignalsFor(aircraft(0, { callsign: 'NONE' }), source([])).trend).toBeNull()
  })

  it.each([false, null])('asks for nothing with a contact of %s', (inContact) => {
    const asked = { reportsOf: vi.fn(), runways: vi.fn() }
    expect(takeoffSignalsFor(aircraft(0, { inContact }), asked)).toEqual({ trend: null, onRunway: 'unknown' })
    expect(asked.reportsOf).not.toHaveBeenCalled()
    expect(asked.runways).not.toHaveBeenCalled()
  })
})
