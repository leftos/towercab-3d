/**
 * What a live timeline keeps of an aircraft's samples.
 *
 * The module imports no store.
 */
import { MAX_OBSERVATION_AGE_MS, MAX_OBSERVATIONS_PER_AIRCRAFT } from '@/constants/aircraft-timeline'
import type { AircraftObservation } from '@/types/aircraft-timeline'
import { byObservedAt } from './recordedObservations'

/** The two samples of a list received last, in the list's order by observed time. */
function lastTwoReceived(observations: AircraftObservation[]): AircraftObservation[] {
  const byReceivedAt = [...observations].sort((a, b) => a.receivedAt - b.receivedAt)
  return byReceivedAt.slice(-2).sort(byObservedAt)
}

/** A list split into the samples that stay and the others, oldest first. */
function splitBy(
  observations: AircraftObservation[],
  staying: AircraftObservation[],
): { pruned: AircraftObservation[]; removed: AircraftObservation[] } {
  const stays = new Set(staying)
  return { pruned: staying, removed: observations.filter((obs) => !stays.has(obs)) }
}

/**
 * Prune observations by age and count.
 *
 * Removes observations older than MAX_OBSERVATION_AGE_MS, while also
 * enforcing MAX_OBSERVATIONS_PER_AIRCRAFT as a hard cap. When the age limit leaves
 * fewer than two, the two received last stay, so a source that goes on sending one
 * older time still replaces the aircraft's last newer sample.
 *
 * @param observations - Array of observations (oldest first)
 * @param now - Current time in ms (for age calculation)
 * @returns Pruned array and what was taken out of it, oldest first
 */
export function pruneObservations(
  observations: AircraftObservation[],
  now: number,
): { pruned: AircraftObservation[]; removed: AircraftObservation[] } {
  const cutoffTime = now - MAX_OBSERVATION_AGE_MS
  const recent: AircraftObservation[] = []
  const removed: AircraftObservation[] = []
  for (const obs of observations) {
    if (obs.observedAt >= cutoffTime) recent.push(obs)
    else removed.push(obs)
  }

  // Always keep at least 2 observations for interpolation (if we have them)
  if (recent.length < 2 && removed.length > 0) return splitBy(observations, lastTwoReceived(observations))
  // Apply hard cap as safety limit
  if (recent.length > MAX_OBSERVATIONS_PER_AIRCRAFT) {
    return splitBy(observations, recent.slice(-MAX_OBSERVATIONS_PER_AIRCRAFT))
  }
  return { pruned: recent, removed }
}
