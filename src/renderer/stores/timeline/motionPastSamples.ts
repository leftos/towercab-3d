/**
 * How an aircraft moves on past a sample when no later one is there to draw toward, and the silence around a sample.
 */

import {
  MAX_EXTRAPOLATION_TIME,
  REPEAT_DELIVERY_MAX_MS,
  SAMPLES_END_GRACE_MS,
  SAMPLES_END_MAX_GAIN_KTS,
  SAMPLES_END_MAX_SPEED_KTS,
  SAMPLES_END_MIN_STEP_LEAD_KTS,
  SAMPLES_END_RAMP_MS,
  SPEED_GAP_MS,
  STOPPED_SPEED_KTS,
  VNAS_STOP_WINDOW_MS,
} from '@/constants'
import { newestVnasSampleIn } from '@/stores/observationSearch'
import { adsbSlowDown } from '@/stores/timeline/adsbStillness'
import { stepMeters, stepSpeedKts } from '@/stores/timeline/motionMath'
import { isAtRestingHeight, isStoppedVnasSample, vnasSampleOneStepBefore } from '@/stores/timeline/vnasStillness'
import type { AircraftObservation } from '@/types/aircraft-timeline'
import type { SilenceAround } from '@/utils/aircraft/hoverContact'
import { restingHeightFor } from '@/utils/aircraft/restingHeight'
import { type EndSpeeds, type SlowDown, speedAtSamplesEnd, travelPastSamplesEnd } from '@/utils/aircraft/samplesEnd'
import { knotsToMps } from '@/utils/coordinates'

/** How an aircraft is drawn past the sample it is extrapolated from. */
export interface ForwardMotion {
  /** Speed (kt) and time (ms) whose product is the distance past the sample */
  speedKts: number
  travelMs: number
  /** Speed (kt) at this instant */
  drawnSpeedKts: number
  /** Whether it stands because its samples ended or it waits at its report, so it reports no track and no vertical rate */
  stands: boolean
  /** Whether it waits at its report for the next one (`waitsAtReport`) */
  waits: boolean
}

/** The speeds a vNAS aircraft's samples end with at `before`, its steps measured (`vnasSampleOneStepBefore`). */
function endSpeedsAt(observations: AircraftObservation[], before: AircraftObservation): EndSpeeds {
  const previous = vnasSampleOneStepBefore(observations, before)
  const beforePrevious = previous && vnasSampleOneStepBefore(observations, previous)
  return {
    chordKts: before.groundspeed,
    lastKts: previous && stepSpeedKts(previous, before),
    prevKts: previous && beforePrevious && stepSpeedKts(beforePrevious, previous),
  }
}

/**
 * The speed (kt) a vNAS aircraft had before its last VNAS_STOP_WINDOW_MS: the stored speed of the newest vNAS sample one
 * to two windows before `before`. It is 0 when vNAS was silent instead, since the aircraft then stood: no sample is in
 * that window but an older one exists, or the one there is the first after SPEED_GAP_MS or more, whose stored speed is a
 * seed. That silence is measured from a sample at least REPEAT_DELIVERY_MAX_MS older, since a copy of the first sample
 * after it carries the same seed. Null with no vNAS sample that old at all.
 */
function earlierSpeedKts(observations: AircraftObservation[], before: AircraftObservation): number | null {
  const windowEnd = before.observedAt - VNAS_STOP_WINDOW_MS
  const earlier = newestVnasSampleIn(observations, Number.NEGATIVE_INFINITY, windowEnd)
  if (!earlier) return null
  if (earlier.observedAt < windowEnd - VNAS_STOP_WINDOW_MS) return 0
  const preceding = newestVnasSampleIn(
    observations,
    Number.NEGATIVE_INFINITY,
    earlier.observedAt - REPEAT_DELIVERY_MAX_MS,
  )
  const followsSilence = preceding !== null && earlier.observedAt - preceding.observedAt >= SPEED_GAP_MS
  return followsSilence ? 0 : earlier.groundspeed
}

/**
 * Whether an aircraft is on a takeoff roll: it gained SAMPLES_END_MAX_GAIN_KTS or more on its earlier speed and is still
 * gaining, its last step faster than its stored speed by more than SAMPLES_END_MIN_STEP_LEAD_KTS.
 */
function isOnTakeoffRoll({ chordKts, lastKts }: EndSpeeds, earlierKts: number): boolean {
  if (lastKts === null || lastKts - chordKts <= SAMPLES_END_MIN_STEP_LEAD_KTS) return false
  return chordKts - earlierKts >= SAMPLES_END_MAX_GAIN_KTS
}

/**
 * The speed (kt) a taxiing vNAS aircraft carries into the silence after `before`, which is taken as it stopping. Null for
 * any other aircraft: not a vNAS sample at resting height (`rest`), at SAMPLES_END_MAX_SPEED_KTS or over, on a takeoff
 * roll, or with no earlier speed to tell a roll by.
 */
function taxiSpeedAtSamplesEnd(
  observations: AircraftObservation[],
  before: AircraftObservation,
  rest: number | null,
  aircraftType: string | null,
): number | null {
  if (before.source !== 'vnas' || !isAtRestingHeight(before, rest, aircraftType)) return null
  const speeds = endSpeedsAt(observations, before)
  const speedKts = speedAtSamplesEnd(speeds)
  if (speedKts >= SAMPLES_END_MAX_SPEED_KTS) return null
  const earlierKts = earlierSpeedKts(observations, before)
  return earlierKts === null || isOnTakeoffRoll(speeds, earlierKts) ? null : speedKts
}

/**
 * What the vNAS sample at `index` says about the silence around it, for the contact of a type that hovers. The aircraft
 * stands after a stopped sample, and after one the taxi rule brings it to a stand from; vNAS sends each second while
 * anything moves, so it stood at most about a second later. It moved when it lies further from the sample before it than
 * the taxi rule expects it to roll out (`isBeyondRollOut`).
 */
export function silenceAround(
  observations: AircraftObservation[],
  index: number,
  callsign: string,
  aircraftType: string | null,
): SilenceAround {
  const sample = observations[index]
  const rest = restingHeightFor(callsign, aircraftType)
  const previous = newestVnasSampleIn(observations, Number.NEGATIVE_INFINITY, sample.observedAt - 1)
  const taxiKts = previous && taxiSpeedAtSamplesEnd(observations, previous, rest, aircraftType)
  return {
    stands:
      isStoppedVnasSample(observations, index, callsign, aircraftType) ||
      taxiSpeedAtSamplesEnd(observations, sample, rest, aircraftType) !== null,
    moved: previous !== null && isBeyondRollOut(previous, sample, taxiKts),
  }
}

/**
 * Whether a vNAS sample lies further from the one before it than the aircraft rolls out from there, at the speed the
 * taxi rule gives it (`taxiSpeedAtSamplesEnd`; null for no roll-out), plus STOPPED_SPEED_KTS over the time between them.
 */
function isBeyondRollOut(previous: AircraftObservation, sample: AircraftObservation, taxiKts: number | null): boolean {
  const elapsedMs = sample.observedAt - previous.observedAt
  const travelMs =
    taxiKts === null ? 0 : travelPastSamplesEnd(taxiKts, elapsedMs, SAMPLES_END_GRACE_MS, SAMPLES_END_RAMP_MS).travelMs
  const rollOutMeters = (knotsToMps(taxiKts ?? 0) * travelMs) / 1000
  return stepMeters(previous, sample) >= rollOutMeters + (knotsToMps(STOPPED_SPEED_KTS) * elapsedMs) / 1000
}

/** How an aircraft slows down past `before` by its source's rule, or null when it moves on at its stored speed. */
function slowDownPast(
  observations: AircraftObservation[],
  before: AircraftObservation,
  rest: number | null,
  aircraftType: string | null,
): SlowDown | null {
  if (before.source === 'adsb') return adsbSlowDown(observations, before, aircraftType)
  const speedKts = taxiSpeedAtSamplesEnd(observations, before, rest, aircraftType)
  return speedKts === null ? null : { speedKts, graceMs: SAMPLES_END_GRACE_MS, rampMs: SAMPLES_END_RAMP_MS }
}

/**
 * How an aircraft is drawn `elapsedMs` of display time past `before`, the sample it is extrapolated from. A taxiing vNAS
 * aircraft (`taxiSpeedAtSamplesEnd`) and an ADS-B one that taxis or rolls out (`adsbSlowDown`) slow and stand
 * (`travelPastSamplesEnd`); any other moves on at its stored speed for up to MAX_EXTRAPOLATION_TIME.
 */
export function motionPastSample(
  observations: AircraftObservation[],
  before: AircraftObservation,
  rest: number | null,
  aircraftType: string | null,
  elapsedMs: number,
): ForwardMotion {
  const slowDown = slowDownPast(observations, before, rest, aircraftType)
  if (slowDown === null) {
    const travelMs = Math.min(elapsedMs, MAX_EXTRAPOLATION_TIME)
    return { speedKts: before.groundspeed, travelMs, drawnSpeedKts: before.groundspeed, stands: false, waits: false }
  }
  const { speedKts, graceMs, rampMs } = slowDown
  const travel = travelPastSamplesEnd(speedKts, elapsedMs, graceMs, rampMs)
  return { speedKts, ...travel, stands: travel.drawnSpeedKts === 0, waits: false }
}

/** The speed, track and vertical rate an extrapolated aircraft reports: none of them once it stands. */
export function ratesPastSample(
  motion: ForwardMotion,
  groundTrack: number | null,
  verticalRate: number | null,
): { groundspeed: number; groundTrack: number | null; verticalRate: number | null } {
  if (motion.stands) return { groundspeed: 0, groundTrack: null, verticalRate: 0 }
  return { groundspeed: motion.drawnSpeedKts, groundTrack, verticalRate }
}
