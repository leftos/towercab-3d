/**
 * What a live timeline keeps of an aircraft's samples.
 *
 * The module imports no store.
 */
import { MAX_OBSERVATION_AGE_MS, MAX_OBSERVATIONS_PER_AIRCRAFT } from '@/constants/aircraft-timeline'
import { delayAt } from '@/stores/timeline/sourceClock'
import type { AircraftObservation } from '@/types/aircraft-timeline'
import { byObservedAt } from './recordedObservations'

/** The two samples of a list received last, in the list's order by observed time. */
function lastTwoReceived(observations: AircraftObservation[]): AircraftObservation[] {
  const byReceivedAt = [...observations].sort((a, b) => a.receivedAt - b.receivedAt)
  return byReceivedAt.slice(-2).sort(byObservedAt)
}

/** A list split into the samples that stay and the others, each oldest first. */
export interface PruneResult {
  pruned: AircraftObservation[]
  removed: AircraftObservation[]
}

function splitBy(observations: AircraftObservation[], staying: AircraftObservation[]): PruneResult {
  const stays = new Set(staying)
  return { pruned: staying, removed: observations.filter((obs) => !stays.has(obs)) }
}

/**
 * Whether an ADS-B sample past the age limit may still be drawn from: display time, the source's delay behind the
 * feed, may not have reached the first of the `recent` samples yet. A stopped aircraft is held about as long as the limit,
 * so heard again it would otherwise lose the place it moves from.
 */
function isDrawnFrom(old: AircraftObservation, recent: AircraftObservation[], now: number): boolean {
  const newest = recent.at(-1)
  if (old.source !== 'adsb' || newest?.source !== 'adsb') return false
  return newest.observedAt - recent[0].observedAt < delayAt(now)
}

/**
 * Prune observations by age and count.
 *
 * Removes observations older than MAX_OBSERVATION_AGE_MS, while also
 * enforcing MAX_OBSERVATIONS_PER_AIRCRAFT as a hard cap. When the age limit leaves
 * fewer than two, the two received last stay, so a source that goes on sending one
 * older time still replaces the aircraft's last newer sample. An ADS-B sample stays while it may still be drawn from
 * (`isDrawnFrom`).
 *
 * @param observations - Array of observations (oldest first)
 * @param now - Current time in ms (for age calculation)
 * @returns Pruned array and what was taken out of it, oldest first
 */
export function pruneObservations(observations: AircraftObservation[], now: number): PruneResult {
  const cutoffTime = now - MAX_OBSERVATION_AGE_MS
  const recent: AircraftObservation[] = []
  const removed: AircraftObservation[] = []
  for (const obs of observations) {
    if (obs.observedAt >= cutoffTime) recent.push(obs)
    else removed.push(obs)
  }

  const last = removed.at(-1)
  if (last && isDrawnFrom(last, recent, now)) {
    removed.pop()
    recent.unshift(last)
  }

  // Always keep at least 2 observations for interpolation (if we have them)
  if (recent.length < 2 && removed.length > 0) return splitBy(observations, lastTwoReceived(observations))
  // Apply hard cap as safety limit
  if (recent.length > MAX_OBSERVATIONS_PER_AIRCRAFT) {
    return splitBy(observations, recent.slice(-MAX_OBSERVATIONS_PER_AIRCRAFT))
  }
  return { pruned: recent, removed }
}
