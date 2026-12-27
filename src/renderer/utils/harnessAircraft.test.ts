import { describe, expect, it } from 'vitest'
import type { InterpolatedAircraftState } from '@/types'
import { lastRecordedPhase, recordPhase } from '@/utils/aircraft/flightPhaseDetector'
import { getHarnessAircraft, listHarnessAircraft } from '@/utils/harnessAircraft'

/** A state whose raw values all differ from its interpolated ones */
function state(callsign: string, overrides: Partial<InterpolatedAircraftState> = {}): InterpolatedAircraftState {
  return {
    callsign,
    aircraftType: 'B738',
    latitude: 1,
    longitude: 2,
    altitude: 3,
    heading: 4,
    groundspeed: 5,
    interpolatedLatitude: 11,
    interpolatedLongitude: 12,
    interpolatedAltitude: 13,
    interpolatedHeading: 14,
    interpolatedGroundspeed: 15,
    reportedAltitude: 16,
    heightAboveGround: 17,
    inContact: true,
    displayTime: 18,
    ...overrides,
  } as InterpolatedAircraftState
}

function statesOf(...states: InterpolatedAircraftState[]): Map<string, InterpolatedAircraftState> {
  return new Map(states.map((s) => [s.callsign, s]))
}

const noPhase = () => null

describe('harness aircraft', () => {
  it('takes each field from its interpolated source', () => {
    const states = statesOf(state('AAL1'))

    expect(getHarnessAircraft(states, 'AAL1', () => 'holding_short')).toEqual({
      callsign: 'AAL1',
      type: 'B738',
      latitude: 11,
      longitude: 12,
      altitudeM: 13,
      reportedAltitudeM: 16,
      heightAboveGroundM: 17,
      inContact: true,
      groundspeedKts: 15,
      headingDeg: 14,
      phase: 'holding_short',
      displayTime: 18,
    })
  })

  it('gives null for an empty type', () => {
    const states = statesOf(state('AAL1', { aircraftType: '' }))

    expect(getHarnessAircraft(states, 'AAL1', noPhase)?.type).toBeNull()
  })

  it('keeps a null height above ground and contact', () => {
    const states = statesOf(state('AAL1', { heightAboveGround: null, inContact: null }))

    const aircraft = getHarnessAircraft(states, 'AAL1', noPhase)

    expect(aircraft?.heightAboveGroundM).toBeNull()
    expect(aircraft?.inContact).toBeNull()
  })

  it('lists in callsign order', () => {
    const states = statesOf(state('UAL2'), state('AAL1'), state('DAL3'))

    expect(listHarnessAircraft(states, noPhase).map((a) => a.callsign)).toEqual(['AAL1', 'DAL3', 'UAL2'])
  })

  it('gives null for an unknown callsign', () => {
    expect(getHarnessAircraft(statesOf(state('AAL1')), 'NOPE', noPhase)).toBeNull()
  })

  it("leaves the map's state unchanged when a returned object is changed", () => {
    const states = statesOf(state('AAL1'))
    const aircraft = getHarnessAircraft(states, 'AAL1', noPhase)

    if (aircraft) {
      aircraft.latitude = 99
      aircraft.callsign = 'CHANGED'
    }

    expect(states.get('AAL1')).toEqual(state('AAL1'))
  })
})

describe('lastRecordedPhase', () => {
  it('gives the newest of two recorded phases', () => {
    recordPhase('HRN1', 'short_final', 1000)
    recordPhase('HRN1', 'landing_roll', 2000)

    expect(lastRecordedPhase('HRN1')).toBe('landing_roll')
  })

  it('gives null for an unknown callsign', () => {
    expect(lastRecordedPhase('HRN_UNKNOWN')).toBeNull()
  })
})
