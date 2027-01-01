/**
 * How long an aircraft is kept in silence, for everything that judges one: the prune, the lapses found on the return from a
 * replay, and whose turn it is under a callsign of two sources.
 *
 * The module imports no store.
 */
import { ADSB_STOPPED_TIMEOUT_MS } from '@/constants/adsb'
import { AIRCRAFT_TIMEOUT } from '@/constants/aircraft-timeline'
import type { AircraftObservation } from '@/types/aircraft-timeline'

/** What an aircraft gets beyond two rounds of its poller (ms): the time the answers and their waits may differ by */
const ROUNDS_MARGIN_MS = 5000

/**
 * How long an aircraft is kept after a report when nothing newer comes (ms).
 *
 * Each of several airports waits a whole round for its next turn, and one answer can fail, so a report with a round keeps
 * its aircraft for two and ROUNDS_MARGIN_MS, and for AIRCRAFT_TIMEOUT at least, as one without.
 *
 * @param newest The aircraft's newest report
 * @param isStopped Whether that is an ADS-B one of an aircraft stopped on the ground, which is kept longest
 */
export function silenceLimitMs({ roundMs }: AircraftObservation, isStopped: boolean): number {
  if (isStopped) return ADSB_STOPPED_TIMEOUT_MS
  return roundMs === undefined ? AIRCRAFT_TIMEOUT : Math.max(AIRCRAFT_TIMEOUT, 2 * roundMs + ROUNDS_MARGIN_MS)
}
