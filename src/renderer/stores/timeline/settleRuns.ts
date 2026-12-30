/**
 * The runs of samples that settle an aircraft's height: on its wheels after a landing, or at rest above its type's resting
 * height.
 */

import { DROP_CONTACT_SETTLE_MIN_SAMPLES, DROP_CONTACT_SETTLE_SPAN_MS, RAISED_REST_SPAN_MS } from '@/constants'
import { indexOfObservation } from '@/stores/observationSearch'
import { stepSpeedKts } from '@/stores/timeline/motionMath'
import type {
  AircraftObservation,
  HeightPair,
  RaisedRestInput,
  RaisedRestRun,
  SettleRun,
} from '@/types/aircraft-timeline'

/**
 * The run of height samples contact is entered on while an aircraft has no resting height: going back from `end` over
 * the drawn list, the shortest run of at least DROP_CONTACT_SETTLE_MIN_SAMPLES samples spanning at least
 * DROP_CONTACT_SETTLE_SPAN_MS. Exported for tests.
 *
 * @param observations - The drawn list, oldest first
 * @param end - The bracket's `after` sample while interpolating, else its `before` sample; null for no run
 * @returns The run's lowest, second-lowest and highest heights, or undefined when the samples back to the list's start
 *   do not span the run or a sample in the run carries no height
 */
export function settleRunEndingAt(
  observations: AircraftObservation[],
  end: AircraftObservation | null,
): SettleRun | undefined {
  if (end === null) return undefined
  const endIndex = indexOfObservation(observations, end)
  if (endIndex < 0) return undefined
  const run = emptySettleRun()
  for (let i = endIndex; i >= 0; i--) {
    const height = observations[i].heightAboveGround
    if (height === undefined) return undefined
    addToSettleRun(run, height)
    const spans = end.observedAt - observations[i].observedAt >= DROP_CONTACT_SETTLE_SPAN_MS
    if (spans && endIndex - i + 1 >= DROP_CONTACT_SETTLE_MIN_SAMPLES) return run
  }
  return undefined
}

/**
 * The heights of `end` and of the sample before it in the drawn list, on which a resting height learned only from
 * the aircraft's type is confirmed.
 *
 * @param observations - The drawn list, oldest first
 * @param end - The bracket's `after` sample while interpolating, else its `before` sample; null for no pair
 * @returns The pair, or undefined when `end` is not in the list or is its first sample, or either carries no height
 */
export function lastTwoHeightsEndingAt(
  observations: AircraftObservation[],
  end: AircraftObservation | null,
): HeightPair | undefined {
  if (end === null) return undefined
  const endIndex = indexOfObservation(observations, end)
  if (endIndex < 1) return undefined
  const newest = end.heightAboveGround
  const previous = observations[endIndex - 1].heightAboveGround
  if (newest === undefined || previous === undefined) return undefined
  return { newest, previous }
}

/** A run of samples before any is added to it (`addToSettleRun`). */
function emptySettleRun(): SettleRun {
  return {
    lowest: Number.POSITIVE_INFINITY,
    secondLowest: Number.POSITIVE_INFINITY,
    highest: Number.NEGATIVE_INFINITY,
  }
}

/**
 * The run of samples a raised rest is taken from: going back over the drawn list from the sample at `endIndex`, the
 * shortest run spanning at least RAISED_REST_SPAN_MS.
 *
 * @returns The run, or undefined when the samples do not span it or one in it carries no height
 */
function raisedRestRunEndingAt(observations: AircraftObservation[], endIndex: number): RaisedRestRun | undefined {
  const end = observations[endIndex]
  const run = emptySettleRun()
  let maxSpeedKts = 0
  for (let i = endIndex; i >= 0; i--) {
    const sample = observations[i]
    if (sample.heightAboveGround === undefined) return undefined
    addToSettleRun(run, sample.heightAboveGround)
    if (end.observedAt - sample.observedAt >= RAISED_REST_SPAN_MS) {
      return { ...run, maxSpeedKts: Math.max(maxSpeedKts, stepSpeedKts(sample, end)) }
    }
    maxSpeedKts = Math.max(maxSpeedKts, sample.groundspeed)
  }
  return undefined
}

/** The second-lowest height of the 3 samples ending at `endIndex`; undefined with fewer or one without a height. */
function recentSecondLowestAt(observations: AircraftObservation[], endIndex: number): number | undefined {
  if (endIndex < 2) return undefined
  const run = emptySettleRun()
  for (let i = endIndex - 2; i <= endIndex; i++) {
    const height = observations[i].heightAboveGround
    if (height === undefined) return undefined
    addToSettleRun(run, height)
  }
  return run.secondLowest
}

/**
 * What contact over a raised rest reads of the drawn list.
 *
 * @param observations - The drawn list, oldest first
 * @param end - The bracket's `after` sample while interpolating, else its `before` sample; null for no input
 * @returns The input, or undefined when `end` is not in the list
 */
export function raisedRestInputEndingAt(
  observations: AircraftObservation[],
  end: AircraftObservation | null,
): RaisedRestInput | undefined {
  const endIndex = end === null ? -1 : indexOfObservation(observations, end)
  if (end === null || endIndex < 0) return undefined
  return {
    endSpeedKts: end.groundspeed,
    endAt: end.observedAt,
    run: raisedRestRunEndingAt(observations, endIndex),
    recentSecondLowest: recentSecondLowestAt(observations, endIndex),
  }
}

/** Take one more sample's height into a run's lowest, second-lowest and highest heights. */
function addToSettleRun(run: SettleRun, height: number): void {
  if (height < run.lowest) {
    run.secondLowest = run.lowest
    run.lowest = height
  } else if (height < run.secondLowest) {
    run.secondLowest = height
  }
  run.highest = Math.max(run.highest, height)
}
