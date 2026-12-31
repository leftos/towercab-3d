/**
 * Whether a vNAS aircraft stands still or has stopped, and the intervals between samples that carry its cadence. What is
 * decided once per sample is cached here.
 */
import {
  CADENCE_ANY_MOTION_MAX_MS,
  CONTACT_EXIT_HEIGHT_METERS,
  CONTACT_HOLD_MAX_ARM_STEP_M,
  REPEAT_DELIVERY_MAX_MS,
  STOPPED_SPEED_KTS,
  VATSIM_MOVING_MIN_SPEED_KTS,
  VNAS_CADENCE_MS,
  VNAS_PREFERENCE_THRESHOLD_MS,
  VNAS_STOP_WINDOW_MS,
} from '@/constants'
import { ADSB_HELD_BRACKET_MS, ADSB_HOLD_MIN_GAP_MS } from '@/constants/adsb'
import { indexOfObservation, newestOnTimeSamples, newestVnasSampleIn } from '@/stores/observationSearch'
import { isStoppedAdsb } from '@/stores/timeline/adsbStillness'
import { stepMeters, stepSpeedKts } from '@/stores/timeline/motionMath'
import type { AircraftObservation, AircraftTimeline } from '@/types/aircraft-timeline'
import { HOVER_MAX_REST_METERS, isLevelStep } from '@/utils/aircraft/hoverContact'
import { isHoveringType, restingHeightFor } from '@/utils/aircraft/restingHeight'
import { knotsToMps } from '@/utils/coordinates'

/** The cadence-carrying intervals of a drawn list. */
export interface CadenceIntervals {
  /** Intervals in milliseconds (most recent last) */
  intervals: number[]
  /** At least one interval counted, and each was a still interval of a stopped aircraft (counted as VNAS_CADENCE_MS) */
  allStill: boolean
}

/**
 * The receive intervals between consecutive on-time observations (`onTimeGoingBack`) among the last `maxIntervals`
 * that carry the source's cadence (`carriesCadence`). A late sample's receive time says nothing of the cadence. While
 * the newest sample is stopped, an interval between two vNAS samples the aircraft stood still across, up to
 * VNAS_PREFERENCE_THRESHOLD_MS, counts as VNAS_CADENCE_MS.
 *
 * @param observations - Array of observations (oldest first), the list the aircraft is drawn from
 *                       (`filterObservationsForSource`)
 * @param maxIntervals - Number of consecutive on-time pairs, newest last, to look at
 * @param newestStopped - Whether the list's newest sample is a stopped vNAS sample (`isNewestStill`)
 * @param hovers - Whether the aircraft's type is one that hovers (`isHoveringType`)
 * @returns The intervals, and whether every one was a stopped aircraft's still interval
 */
export function calculateObservationIntervals(
  observations: AircraftObservation[],
  maxIntervals: number,
  newestStopped: boolean,
  hovers: boolean,
): CadenceIntervals {
  const intervals: number[] = []
  let stillCount = 0
  const onTime = newestOnTimeSamples(observations, maxIntervals + 1)

  for (let i = 0; i < onTime.length - 1; i++) {
    const previous = onTime[i]
    const next = onTime[i + 1]
    const interval = next.receivedAt - previous.receivedAt
    if (interval <= 0) continue
    const isStill = newestStopped && interval <= VNAS_PREFERENCE_THRESHOLD_MS
    if (isStill && isStillVnasInterval(previous, next, hovers)) {
      intervals.push(VNAS_CADENCE_MS)
      stillCount++
    } else if (carriesCadence(previous, next, interval)) {
      intervals.push(interval)
    }
  }

  return { intervals, allStill: stillCount > 0 && stillCount === intervals.length }
}

/**
 * Whether two consecutive observations are vNAS samples the aircraft stood still across: less far apart than
 * STOPPED_SPEED_KTS covers in the time between them or in VNAS_STOP_WINDOW_MS, whichever is shorter, and, for a type
 * that hovers, with its height still too, since one climbing straight up is moving. The distance is capped because a
 * slow taxi across a long gap would otherwise read as parked.
 */
function isStillVnasInterval(previous: AircraftObservation, next: AircraftObservation, hovers: boolean): boolean {
  if (previous.source !== 'vnas' || next.source !== 'vnas') return false
  const stillWithinMs = Math.min(next.observedAt - previous.observedAt, VNAS_STOP_WINDOW_MS)
  const stillWithinM = (knotsToMps(STOPPED_SPEED_KTS) * stillWithinMs) / 1000
  return stepMeters(previous, next) < stillWithinM && (!hovers || isHeightStill(previous, next))
}

/** Whether the height above ground held from one sample to the next (`isLevelStep`), or one of them carries none. */
function isHeightStill(previous: AircraftObservation, next: AircraftObservation): boolean {
  if (previous.heightAboveGround === undefined || next.heightAboveGround === undefined) return true
  return isLevelStep(previous.heightAboveGround, next.heightAboveGround)
}

/**
 * Whether the newest observation is a stopped vNAS sample for the display delay: `isNewestStopped`, and for a type that
 * hovers its height did not move over the last step either.
 */
export function isNewestStill(
  observations: AircraftObservation[],
  callsign: string,
  aircraftType: string | null,
): boolean {
  if (!isNewestStopped(observations, callsign, aircraftType)) return false
  if (!isHoveringType(aircraftType)) return true
  const newest = observations[observations.length - 1]
  const previous = vnasSampleOneStepBefore(observations, newest)
  return previous === null || isHeightStill(previous, newest)
}

/**
 * Whether the newest observation of a list is a stopped vNAS sample for the prune rules, and for the display delay's
 * (`isNewestStill`): it is one
 * (`isStoppedVnasSample`), or it is on the ground and its trailing still run spans at least VNAS_STOP_WINDOW_MS. The
 * stop test looks back only VNAS_STOP_WINDOW_MS, so it misses a parked aircraft whose samples come further apart; the
 * run crosses still gaps of any length. Exported for tests.
 */
export function isNewestStopped(
  observations: AircraftObservation[],
  callsign: string,
  aircraftType: string | null,
): boolean {
  const newest = observations[observations.length - 1]
  if (newest?.source !== 'vnas') return false
  if (isStoppedVnasSample(observations, observations.length - 1, callsign, aircraftType)) return true
  const onGround = isAtRestingHeight(newest, restingHeightFor(callsign, aircraftType), aircraftType)
  return onGround && stillRunSpanMs(observations, newest, isHoveringType(aircraftType)) >= VNAS_STOP_WINDOW_MS
}

/**
 * How long a list's trailing still run (`stillRunStartAt`) spans up to its newest sample (ms). A run back to the oldest
 * sample is measured from the list's first vNAS sample, so a lone sample spans 0.
 */
function stillRunSpanMs(observations: AircraftObservation[], newest: AircraftObservation, hovers: boolean): number {
  const firstVnas = observations.find((obs) => obs.source === 'vnas') ?? newest
  return newest.observedAt - Math.max(stillRunStartAt(observations, hovers), firstVnas.observedAt)
}

/**
 * Whether a sample's height over the aircraft's resting height (`rest`; the raw height while it has none) is at or
 * below the contact exit height. Never for a sample without a height. A type that hovers has no resting height, and vNAS
 * is silent for it while nothing changes, on the ground or in a still hover: a raw height of HOVER_MAX_REST_METERS or
 * less.
 */
export function isAtRestingHeight(
  sample: AircraftObservation,
  rest: number | null,
  aircraftType: string | null,
): boolean {
  const height = sample.heightAboveGround
  if (isHoveringType(aircraftType)) return height !== undefined && height <= HOVER_MAX_REST_METERS
  return height !== undefined && height - (rest ?? 0) <= CONTACT_EXIT_HEIGHT_METERS
}

/**
 * Per sample, its still run's start (`stillRunStartAt`), the observed time of the sample before it in the list that
 * start was found in, and whether it was found for a type that hovers. A value holds no observation: each sample
 * keeping the one before it alive would keep every pruned sample of a parked run. Exported for tests.
 */
export const stillRunStartCache = new WeakMap<
  AircraftObservation,
  { previousObservedAt: number | null; hovers: boolean; startAt: number }
>()

/**
 * Where a list's trailing still run starts, the place the aircraft came to rest: the observed time of the run's first
 * sample, going back from the newest sample over still vNAS steps (`isStillVnasInterval`). Display time before it
 * still shows the aircraft moving, so the stopped delay rules wait for display time to reach it. A run back to the
 * list's oldest sample starts at -Infinity, since before that sample the aircraft is drawn held there, at rest. Found
 * once per sample, the sample before it in the list, and whether the type hovers. Exported for tests.
 */
export function stillRunStartAt(observations: AircraftObservation[], hovers: boolean): number {
  const walked: number[] = []
  let startAt = Number.NEGATIVE_INFINITY
  for (let i = observations.length - 1; i >= 0; i--) {
    const previous = i > 0 ? observations[i - 1] : null
    const cached = stillRunStartCache.get(observations[i])
    if (cached?.hovers === hovers && cached.previousObservedAt === (previous?.observedAt ?? null)) {
      startAt = cached.startAt
      break
    }
    walked.push(i)
    if (previous !== null && !isStillVnasInterval(previous, observations[i], hovers)) {
      startAt = observations[i].observedAt
      break
    }
  }
  for (const i of walked) {
    stillRunStartCache.set(observations[i], {
      previousObservedAt: i > 0 ? observations[i - 1].observedAt : null,
      hovers,
      startAt,
    })
  }
  return startAt
}

/**
 * Whether the interval between two consecutive observations is the source's cadence: both are from the same source,
 * it is at most VNAS_PREFERENCE_THRESHOLD_MS, and it is at most CADENCE_ANY_MOTION_MAX_MS or the aircraft moved
 * across it. Moved is measured from the two positions, never from a groundspeed field: VATSIM_MOVING_MIN_SPEED_KTS for two VATSIM
 * reports, STOPPED_SPEED_KTS for any other source. A still aircraft's silence, a change of source and a dropout past
 * the source fallback are not cadence.
 */
function carriesCadence(previous: AircraftObservation, next: AircraftObservation, interval: number): boolean {
  if (previous.source !== next.source || interval > VNAS_PREFERENCE_THRESHOLD_MS) return false
  if (interval <= CADENCE_ANY_MOTION_MAX_MS) return true
  const movingKts = next.source === 'vatsim' ? VATSIM_MOVING_MIN_SPEED_KTS : STOPPED_SPEED_KTS
  return stepSpeedKts(previous, next) >= movingKts
}

/**
 * Whether each sample marks a stop, decided once per sample: only the samples before it decide it. A decision made
 * with one resting height (or none) is made again once the aircraft's resting height is another, or its type becomes or
 * stops being one that hovers.
 */
export const stoppedSampleCache = new WeakMap<
  AircraftObservation,
  { stopped: boolean; rest: number | null; hovers: boolean }
>()

/**
 * Whether the sample at `index` is a vNAS sample of an aircraft standing on the ground, so the silence after it is
 * parking. On the ground takes a height over the aircraft's resting height (`restingHeightFor`) at or below the
 * contact exit height (the raw height while it has none): vNAS's ground flag is the 50/80 ft label flag, so a sample
 * without a height is never held. Exported for tests.
 */
export function isStoppedVnasSample(
  observations: AircraftObservation[],
  index: number,
  callsign: string,
  aircraftType: string | null,
): boolean {
  const sample = observations[index]
  const rest = restingHeightFor(callsign, aircraftType)
  const hovers = isHoveringType(aircraftType)
  const cached = stoppedSampleCache.get(sample)
  if (cached !== undefined && cached.rest === rest && cached.hovers === hovers) return cached.stopped
  const stopped =
    sample.source === 'vnas' && isAtRestingHeight(sample, rest, aircraftType) && hasStopped(observations, sample)
  stoppedSampleCache.set(sample, { stopped, rest, hovers })
  return stopped
}

/**
 * Whether a vNAS sample shows the aircraft stopped: its last step is under STOPPED_SPEED_KTS, and so is the step
 * before it or its speed over the stop window.
 *
 * Two slow steps catch a stop that vNAS goes quiet right after; the window catches a creep whose single steps vNAS
 * repeats. The last step keeps a roll whose window still lags from reading as stopped. A step is measured only between
 * samples at least REPEAT_DELIVERY_MAX_MS apart, so copies of one sample delivered together never count as still steps.
 * The samples before it are picked by observed time, so one that arrives late counts at the time it was observed.
 *
 * Every speed is measured, never taken from the reported groundspeed: a sample with no vNAS sample in the
 * VNAS_STOP_WINDOW_MS before it is not stopped. The window sample is older than the previous one, so the two slow
 * measurements always cover two different spans.
 */
function hasStopped(observations: AircraftObservation[], sample: AircraftObservation): boolean {
  const previous = vnasSampleOneStepBefore(observations, sample)
  if (!previous || stepSpeedKts(previous, sample) >= STOPPED_SPEED_KTS) return false
  const beforePrevious = vnasSampleOneStepBefore(observations, previous)
  if (beforePrevious && stepSpeedKts(beforePrevious, previous) < STOPPED_SPEED_KTS) return true
  const windowStart = newestVnasSampleIn(
    observations,
    sample.observedAt - 2 * VNAS_STOP_WINDOW_MS,
    Math.min(sample.observedAt - VNAS_STOP_WINDOW_MS, previous.observedAt - 1),
  )
  return windowStart !== null && stepSpeedKts(windowStart, sample) < STOPPED_SPEED_KTS
}

/**
 * Forget what was decided for the stored samples observed after a sample that arrives late, so each is decided again
 * with it: where their still run starts, and after a vNAS sample whether they show a stop.
 */
export function forgetStopDecisionsAfter(observations: AircraftObservation[], late: AircraftObservation): void {
  for (let i = observations.length - 1; i >= 0 && observations[i].observedAt > late.observedAt; i--) {
    stillRunStartCache.delete(observations[i])
    if (late.source !== 'vnas') continue
    stoppedSampleCache.delete(observations[i])
    stillSampleCache.delete(observations[i])
  }
}

/** `isStillVnasSample` per vNAS sample, decided once: only the samples before it decide it */
export const stillSampleCache = new WeakMap<AircraftObservation, boolean>()

/**
 * Whether a vNAS sample shows the aircraft stopped: `hasStopped` holds for it, or its step from the previous vNAS
 * sample, however long before it, is under STOPPED_SPEED_KTS and that sample is itself stopped. That sample must still
 * be stored, so the limits are MAX_OBSERVATION_AGE_MS and MAX_OBSERVATIONS_PER_AIRCRAFT. The chain carries a stop
 * across a vNAS silence to the samples after it; a takeoff's single repeated position does not chain, since the sample
 * before it is moving.
 */
function isStillVnasSample(observations: AircraftObservation[], sample: AircraftObservation): boolean {
  const cached = stillSampleCache.get(sample)
  if (cached !== undefined) return cached
  const previous = newestVnasSampleIn(observations, Number.NEGATIVE_INFINITY, sample.observedAt - 1)
  const still =
    hasStopped(observations, sample) ||
    (previous !== null &&
      stepSpeedKts(previous, sample) < STOPPED_SPEED_KTS &&
      isStillVnasSample(observations, previous))
  stillSampleCache.set(sample, still)
  return still
}

/**
 * Whether the bracket's earlier sample shows the aircraft stopped (`isStillVnasSample`) and the bracket's horizontal
 * step is under CONTACT_HOLD_MAX_ARM_STEP_M. False with no bracket (extrapolating or held) and for a sample from another
 * source.
 */
export function bracketStartsStopped(
  observations: AircraftObservation[],
  before: AircraftObservation | null,
  after: AircraftObservation | null,
): boolean {
  if (!before || !after || before.source !== 'vnas') return false
  if (stepMeters(before, after) >= CONTACT_HOLD_MAX_ARM_STEP_M) return false
  return isStillVnasSample(observations, before)
}

/**
 * How long before its later sample (`after`) a bracket held by `holdsUntilLastCadence` starts to move (ms): one cadence
 * for vNAS, ADSB_HELD_BRACKET_MS for ADS-B.
 */
export function heldBracketMs(after: AircraftObservation): number {
  return after.source === 'adsb' ? ADSB_HELD_BRACKET_MS : VNAS_CADENCE_MS
}

/**
 * Whether a parked aircraft's bracket is held at its earlier sample until `heldBracketMs` before its later one.
 *
 * The earlier sample is a stopped vNAS sample (`isStoppedVnasSample`) and the later one a vNAS sample more than
 * VNAS_CADENCE_MS after it, or a stopped ADS-B sample (`isStoppedAdsb`) and an ADS-B one more than ADSB_HOLD_MIN_GAP_MS
 * after it. An aircraft drawn elsewhere through the silence (VATSIM showed it moving) is held where it
 * was drawn: the position starts from the drawn spot (`rampStartDisplayTime`).
 *
 * Args:
 *   timeline: The aircraft's timeline (callsign and type, for its resting height).
 *   observations: The drawn list the bracket was picked from.
 *   before: The bracket's earlier sample.
 *   after: The bracket's later sample.
 *
 * Returns:
 *   True when the bracket is held, then moved over its last cadence.
 */
export function holdsUntilLastCadence(
  timeline: AircraftTimeline,
  observations: AircraftObservation[],
  before: AircraftObservation,
  after: AircraftObservation,
): boolean {
  const intervalMs = after.observedAt - before.observedAt
  if (isStoppedAdsb(before)) return after.source === 'adsb' && intervalMs > ADSB_HOLD_MIN_GAP_MS
  if (before.source !== 'vnas' || after.source !== 'vnas') return false
  if (intervalMs <= VNAS_CADENCE_MS) return false
  const index = indexOfObservation(observations, before)
  return index >= 0 && isStoppedVnasSample(observations, index, timeline.callsign, timeline.metadata.aircraftType)
}

/** Whether a recorded sample is the last one of a run the aircraft was removed with (`sourceEnd`). None in live is. */
export function isLastBeforeGone(sample: AircraftObservation): boolean {
  return sample.sourceEnd?.gone === true
}

/**
 * The newest vNAS sample at least REPEAT_DELIVERY_MAX_MS older than `sample`, so never a copy delivered with it, and
 * within VNAS_STOP_WINDOW_MS of it.
 */
export function vnasSampleOneStepBefore(
  observations: AircraftObservation[],
  sample: AircraftObservation,
): AircraftObservation | null {
  const to = sample.observedAt - REPEAT_DELIVERY_MAX_MS
  return newestVnasSampleIn(observations, sample.observedAt - VNAS_STOP_WINDOW_MS, to)
}
