/**
 * Turns RealTraffic aircraft into observations of the unified timeline.
 */

import { SOURCE_DISPLAY_DELAYS } from '@/constants/aircraft-timeline'
import type { TrafficResult } from '@/services/RealTrafficService'
import { useAircraftTimelineStore } from '@/stores/aircraftTimelineStore'
import type { AircraftMetadata, AircraftObservation } from '@/types/aircraft-timeline'

export type TrafficAircraft = NonNullable<TrafficResult['aircraft']>[number]

/** False for an invalid callsign (empty or the string "null") and for a ground operations vehicle ("OPS") */
export function isTrafficCallsign(state: TrafficAircraft): boolean {
  const { callsign } = state
  return !!callsign && callsign !== 'null' && callsign.trim() !== '' && !callsign.toUpperCase().startsWith('OPS')
}

/** What the positions of one answer have in common */
interface AnswerTimes {
  /** When the answer arrived (ms) */
  receivedAt: number
  /** How long a round of the poller takes (ms), once that is known */
  roundMs: number | undefined
}

/** One aircraft's position as the timeline takes it; `observedAtSeconds` is when ADS-B saw it */
function toObservation(
  state: TrafficAircraft,
  observedAtSeconds: number,
  { receivedAt, roundMs }: AnswerTimes,
): AircraftObservation {
  return {
    latitude: state.latitude,
    longitude: state.longitude,
    altitude: state.altitude,
    heading: state.heading,
    groundspeed: state.groundspeed,
    groundTrack: state.groundTrack ?? null,
    // Only trust heading when true_heading was available from ADS-B
    // If trueHeading is null, heading was derived from track or is a fallback
    headingIsTrue: state.trueHeading != null,
    // Extended ADS-B data
    onGround: state.onGround != null ? state.onGround === 1 : null,
    pitch: null, // Not provided by RealTraffic ADS-B
    roll: state.roll ?? null,
    verticalRate: state.baroRate ?? null, // Actual ADS-B vertical rate in fpm
    observedAt: observedAtSeconds * 1000,
    receivedAt,
    roundMs,
    source: 'realtraffic',
    displayDelay: SOURCE_DISPLAY_DELAYS.realtraffic,
  }
}

function toMetadata(state: TrafficAircraft): AircraftMetadata {
  return {
    cid: state.cid,
    aircraftType: state.aircraftType,
    transponder: state.transponder,
    departure: state.departure,
    arrival: state.arrival,
    isParked: state.isParked,
  }
}

/**
 * Feeds the aircraft into the unified timeline store, leaving out those with no time of observation.
 *
 * @param aircraft The aircraft of an answer
 * @param receivedAt When it arrived (ms)
 * @param roundMs How long a round of the poller takes (ms), or undefined while that is not known
 */
export function addToTimeline(aircraft: TrafficAircraft[], receivedAt: number, roundMs: number | undefined): void {
  const batch: Array<{ callsign: string; observation: AircraftObservation; metadata: AircraftMetadata }> = []
  for (const state of aircraft) {
    if (state.apiTimestamp && state.apiTimestamp > 0) {
      const observation = toObservation(state, state.apiTimestamp, { receivedAt, roundMs })
      batch.push({ callsign: state.callsign, observation, metadata: toMetadata(state) })
    }
  }
  if (batch.length > 0) {
    useAircraftTimelineStore.getState().addObservationBatch(batch)
  }
}
