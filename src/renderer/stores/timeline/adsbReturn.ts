/**
 * Whether an ADS-B aircraft heard again after a silence is so far from where it was drawn that it is redrawn there: moved
 * there in the time left, it would glide at a speed no aircraft has.
 *
 * The module imports no store.
 */
import { ADSB_HELD_BRACKET_MS, ADSB_REDRAW_BEHIND_M, ADSB_REDRAW_MIN_M } from '@/constants/adsb'
import { REPORT_EASE_MAX_CLIMB_MPS } from '@/constants/aircraft-timeline'
import { stepMeters } from '@/stores/timeline/motionMath'
import { delayAtReceipt } from '@/stores/timeline/sourceClock'
import type { AircraftObservation } from '@/types/aircraft-timeline'
import { calculateBearing } from '@/utils/aircraft/geoMath'
import { knotsToMps } from '@/utils/coordinates'

/** How an aircraft would move to a new report. */
export interface ReturnMove {
  /** The time until display time reaches the report (ms); 0 or less for a report older than the moment drawn */
  leftMs: number
  /** Whether it stands first and moves over ADSB_HELD_BRACKET_MS at most (`rampFraction`), else over all the time left */
  ramps: boolean
  /** Whether the aircraft was moving at its last report, and so was flown on from it */
  wasMoving: boolean
}

type Place = Pick<AircraftObservation, 'latitude' | 'longitude'>

/** How far a report lies ahead of where the aircraft is drawn, along the report's track (m); negative behind it. */
function aheadMeters(drawn: Place, report: AircraftObservation, distanceM: number): number {
  const bearing = calculateBearing(drawn.latitude, drawn.longitude, report.latitude, report.longitude)
  return distanceM * Math.cos(((bearing - (report.groundTrack ?? report.heading)) * Math.PI) / 180)
}

/**
 * Whether a new report is far from where the aircraft is drawn: what the way to it is longer than the report's speed, also
 * one measured between two positions, covers in the time of the move is over ADSB_REDRAW_MIN_M and over that same covered
 * distance, so the aircraft would need more than twice its speed. The speed covers only what lies ahead. One that was
 * moving also has a far report over ADSB_REDRAW_BEHIND_M behind it, to which it would go backwards. A move that ramps is
 * also far when it would climb or descend faster than REPORT_EASE_MAX_CLIMB_MPS; any other closes its height with an ease
 * of its own. Nothing is covered on the way to a report older than the moment drawn, and its height has the time of a held
 * bracket.
 */
export function isFarReturn(
  drawn: Place & Pick<AircraftObservation, 'altitude'>,
  report: AircraftObservation,
  { leftMs, ramps, wasMoving }: ReturnMove,
): boolean {
  const moveS = Math.max(0, ramps ? Math.min(leftMs, ADSB_HELD_BRACKET_MS) : leftMs) / 1000
  const distanceM = stepMeters(drawn, report)
  const aheadM = aheadMeters(drawn, report, distanceM)
  if (wasMoving && aheadM < -ADSB_REDRAW_BEHIND_M) return true
  const coveredM = Math.max(0, Math.min(aheadM, knotsToMps(report.groundspeed) * moveS))
  if (distanceM - coveredM > Math.max(ADSB_REDRAW_MIN_M, coveredM)) return true
  const climbS = leftMs > 0 ? moveS : ADSB_HELD_BRACKET_MS / 1000
  return ramps && Math.abs(report.altitude - drawn.altitude) > REPORT_EASE_MAX_CLIMB_MPS * climbS
}

/** Display time (ms) as an ADS-B sample was received: the delay its source had then behind the time of its answer. */
export function displayTimeAtReceipt(sample: AircraftObservation): number {
  return (sample.answeredAt ?? sample.receivedAt) - delayAtReceipt(sample)
}

/**
 * Whether live redrew an aircraft that stood at `before` as `after` was received (`isFarReturn`), read from the two
 * samples alone, as a replay has to. For a bracket held by `holdsUntilLastCadence`.
 */
export function wasRedrawn(before: AircraftObservation, after: AircraftObservation): boolean {
  if (before.source !== 'adsb' || after.source !== 'adsb') return false
  const leftMs = after.observedAt - displayTimeAtReceipt(after)
  return isFarReturn(before, after, { leftMs, ramps: true, wasMoving: false })
}
