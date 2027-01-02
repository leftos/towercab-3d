/** What an aircraft's reports and the airport's runways tell of a takeoff in one frame. */

import { STOPPED_SPEED_KTS, TAKEOFF_AIRPORT_RANGE_NM, TAKEOFF_RUNWAY_MARGIN_FT } from '@/constants/flightPhase'
import type { AircraftObservation } from '@/types/aircraft-timeline'
import type { Runway } from '@/types/airport'
import type { InterpolatedAircraftState } from '@/types/vatsim'
import { haversineDistanceNm } from '@/utils/aircraft/geoMath'
import { occupiedRunway } from '@/utils/aircraft/runwayGeometry'
import { type RunwayAnswer, type SpeedTrend, speedTrend } from '@/utils/aircraft/takeoffMotion'

export interface TakeoffSignals {
  /** The change of speed around the drawn moment, or null without a measurement */
  trend: SpeedTrend | null
  /** Whether the aircraft is on a runway and along it */
  onRunway: RunwayAnswer
}

/** Where the signals are read from, asked only for an aircraft in contact */
export interface TakeoffSource {
  /** The aircraft's shown reports, oldest first; undefined when it has none */
  reportsOf: (callsign: string) => AircraftObservation[] | undefined
  /** The airport's runways: null until they are loaded, none without an airport */
  runways: () => Runway[] | null
}

/** The fields of an interpolated aircraft the signals are read for */
export type TakeoffAircraft = Pick<
  InterpolatedAircraftState,
  | 'callsign'
  | 'inContact'
  | 'interpolatedLatitude'
  | 'interpolatedLongitude'
  | 'interpolatedHeading'
  | 'interpolatedGroundspeed'
  | 'track'
  | 'displayTime'
>

/** Whether a position is near enough to some runway end to be at their airport. */
function isAtAirport(lat: number, lon: number, runways: Runway[]): boolean {
  return runways.some(({ lowEnd, highEnd }) =>
    [lowEnd, highEnd].some((end) => haversineDistanceNm(lat, lon, end.lat, end.lon) <= TAKEOFF_AIRPORT_RANGE_NM),
  )
}

/**
 * Whether an aircraft is on a runway's width and moves along it. A slow one's track is noise, so its heading counts.
 * For one on none of them and away from their airport, the answer is not known.
 */
function runwayAnswer(aircraft: TakeoffAircraft, runways: Runway[] | null): RunwayAnswer {
  if (!runways?.length) return 'unknown'
  const isStanding = aircraft.interpolatedGroundspeed < STOPPED_SPEED_KTS
  const directionDeg = isStanding ? aircraft.interpolatedHeading : aircraft.track
  const { interpolatedLatitude, interpolatedLongitude } = aircraft
  const on = occupiedRunway(interpolatedLatitude, interpolatedLongitude, directionDeg, runways)
  if (on && on.lateralOffsetFt <= on.runway.widthFt / 2 + TAKEOFF_RUNWAY_MARGIN_FT) return 'yes'
  return isAtAirport(interpolatedLatitude, interpolatedLongitude, runways) ? 'no' : 'unknown'
}

/**
 * The signals of a takeoff for one aircraft in one frame.
 *
 * @param aircraft The interpolated aircraft
 * @param source Its reports and the airport's runways
 * @returns The signals, which tell nothing out of contact
 */
export function takeoffSignalsFor(aircraft: TakeoffAircraft, source: TakeoffSource): TakeoffSignals {
  if (aircraft.inContact !== true) return { trend: null, onRunway: 'unknown' }
  const reports = source.reportsOf(aircraft.callsign) ?? []
  return { trend: speedTrend(reports, aircraft.displayTime), onRunway: runwayAnswer(aircraft, source.runways()) }
}
