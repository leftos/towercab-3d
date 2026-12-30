/**
 * Searches of a timeline's observations, which stand by observed time, oldest first, with samples of one time in the
 * order received. A recorded list holds up to an hour of samples and is searched several times per aircraft per frame,
 * so none of these passes over the whole list.
 *
 * The module imports no store.
 */
import type { AircraftDataSource, AircraftObservation } from '@/types/aircraft-timeline'

/** How many samples of the list were observed before `time` (ms), or at it too when `inclusive`. */
function countBefore(observations: AircraftObservation[], time: number, inclusive: boolean): number {
  let low = 0
  let high = observations.length
  while (low < high) {
    const middle = (low + high) >>> 1
    const { observedAt } = observations[middle]
    if (observedAt < time || (inclusive && observedAt === time)) low = middle + 1
    else high = middle
  }
  return low
}

/** The last sample of the list observed at or before `time` (ms), or null when there is none. */
export function lastObservedBy(observations: AircraftObservation[], time: number): AircraftObservation | null {
  return observations[countBefore(observations, time, true) - 1] ?? null
}

/** The last sample with a height above ground observed at or before `time` (ms), or null when there is none. */
export function lastHeightSampleBy(observations: AircraftObservation[], time: number): AircraftObservation | null {
  for (let i = countBefore(observations, time, true) - 1; i >= 0; i--) {
    if (observations[i].heightAboveGround !== undefined) return observations[i]
  }
  return null
}

/** Where a sample stands in the list, or -1 when it is not in it. */
export function indexOfObservation(observations: AircraftObservation[], sample: AircraftObservation): number {
  const { observedAt } = sample
  for (let i = countBefore(observations, observedAt, false); observations[i]?.observedAt === observedAt; i++) {
    if (observations[i] === sample) return i
  }
  return -1
}

/**
 * Finds the two samples that bracket a time: the first two neighbours in the list with the time from one to the other,
 * both included.
 *
 * Args:
 *   observations: The list.
 *   displayTime: The time (ms).
 *
 * Returns:
 *   [before, after], or [null, first] before all samples, [last, null] after all, and [null, null] for an empty list.
 */
export function findBracketingObservations(
  observations: AircraftObservation[],
  displayTime: number,
): [AircraftObservation | null, AircraftObservation | null] {
  if (observations.length === 0) return [null, null]
  const first = observations[0]
  const last = observations[observations.length - 1]
  if (observations.length === 1) return displayTime >= first.observedAt ? [first, null] : [null, first]
  if (displayTime < first.observedAt) return [null, first]
  if (!(displayTime <= last.observedAt)) return [last, null]
  const afterIndex = Math.max(1, countBefore(observations, displayTime, false))
  return [observations[afterIndex - 1], observations[afterIndex]]
}

/**
 * The newest vNAS sample observed between `from` and `to` (inclusive, ms), wherever it sits in the list; of several
 * observed at one time, the one received first.
 */
export function newestVnasSampleIn(
  observations: AircraftObservation[],
  from: number,
  to: number,
): AircraftObservation | null {
  let newest: AircraftObservation | null = null
  for (let i = countBefore(observations, to, true) - 1; i >= 0 && observations[i].observedAt >= from; i--) {
    if (newest && observations[i].observedAt < newest.observedAt) break
    if (observations[i].source === 'vnas') newest = observations[i]
  }
  return newest
}

/**
 * Starts a pass over a list from its newest sample back, in which every sample is given in turn. A sample is late when
 * one of its own source observed later was received before it.
 *
 * Returns:
 *   Whether the next sample of the pass is on time.
 */
export function onTimeGoingBack(): (sample: AircraftObservation) => boolean {
  const leastReceivedAt: Partial<Record<AircraftDataSource, number>> = {}
  return ({ source, receivedAt }) => {
    if (receivedAt > (leastReceivedAt[source] ?? Number.POSITIVE_INFINITY)) return false
    leastReceivedAt[source] = receivedAt
    return true
  }
}

/**
 * The oldest sample of a list that is not late (`onTimeGoingBack`), the one display time is anchored to: a late one
 * was received long after it was observed, which would read as lag. The list holds at least one sample, and its newest
 * is always on time. Runs per aircraft per frame.
 */
export function oldestOnTimeSample(observations: AircraftObservation[]): AircraftObservation {
  let oldest = observations[observations.length - 1]
  const isOnTime = onTimeGoingBack()
  for (let i = observations.length - 1; i >= 0; i--) {
    if (isOnTime(observations[i])) oldest = observations[i]
  }
  return oldest
}

/** The newest `count` samples of a list that are not late (`onTimeGoingBack`), oldest first. */
export function newestOnTimeSamples(observations: AircraftObservation[], count: number): AircraftObservation[] {
  const onTime: AircraftObservation[] = []
  const isOnTime = onTimeGoingBack()
  for (let i = observations.length - 1; i >= 0 && onTime.length < count; i--) {
    if (isOnTime(observations[i])) onTime.push(observations[i])
  }
  return onTime.reverse()
}
