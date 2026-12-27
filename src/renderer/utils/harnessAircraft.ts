import type { HarnessAircraft, InterpolatedAircraftState } from '@/types'
import type { FlightPhase } from '@/utils/aircraft/types'

type PhaseReader = (callsign: string) => FlightPhase | null

function toHarnessAircraft(state: InterpolatedAircraftState, phaseOf: PhaseReader): HarnessAircraft {
  return {
    callsign: state.callsign,
    type: state.aircraftType || null,
    latitude: state.interpolatedLatitude,
    longitude: state.interpolatedLongitude,
    altitudeM: state.interpolatedAltitude,
    reportedAltitudeM: state.reportedAltitude,
    heightAboveGroundM: state.heightAboveGround,
    inContact: state.inContact,
    groundspeedKts: state.interpolatedGroundspeed,
    headingDeg: state.interpolatedHeading,
    phase: phaseOf(state.callsign),
    displayTime: state.displayTime,
  }
}

/** Copies of every aircraft in the interpolated states, in callsign order */
export function listHarnessAircraft(
  states: ReadonlyMap<string, InterpolatedAircraftState>,
  phaseOf: PhaseReader,
): HarnessAircraft[] {
  return Array.from(states.values(), (state) => toHarnessAircraft(state, phaseOf)).sort((a, b) =>
    a.callsign.localeCompare(b.callsign),
  )
}

/** A copy of one aircraft from the interpolated states, or null when the callsign is not among them */
export function getHarnessAircraft(
  states: ReadonlyMap<string, InterpolatedAircraftState>,
  callsign: string,
  phaseOf: PhaseReader,
): HarnessAircraft | null {
  const state = states.get(callsign)
  return state ? toHarnessAircraft(state, phaseOf) : null
}
