/**
 * Whether an ADS-B aircraft was stopped at its last report, how long it has been silent, and how one that was moving slows
 * down in its silence.
 *
 * ADS-B sends the positions of a standing aircraft too, only less often, so silence is mostly lost reception: an aircraft
 * counts as stopped by what it reported last, never because it was drawn to a stand.
 */
import {
  ADSB_GROUND_FLAG_LOOKBACK_MS,
  ADSB_MOVING_KTS,
  ADSB_ROLLOUT_GRACE_MS,
  ADSB_ROLLOUT_SLOWING_KTS_PER_S,
  ADSB_SPEED_LOOKBACK_MAX_MS,
  ADSB_SPEED_LOOKBACK_MIN_MS,
  ADSB_STOPPED_TIMEOUT_MS,
  ADSB_TAKEOFF_MIN_GAIN_KTS,
  ADSB_TAKEOFF_MIN_GAIN_KTS_PER_S,
  ADSB_TAXI_GRACE_MS,
  ADSB_TAXI_RAMP_MS,
} from '@/constants/adsb'
import { AIRCRAFT_TIMEOUT, SAMPLES_END_MAX_SPEED_KTS } from '@/constants/aircraft-timeline'
import { indexOfObservation } from '@/stores/observationSearch'
import { offsetAt } from '@/stores/timeline/sourceClock'
import type { AircraftObservation } from '@/types/aircraft-timeline'
import { isHoveringType } from '@/utils/aircraft/restingHeight'
import type { SlowDown } from '@/utils/aircraft/samplesEnd'

/** Whether a sample is an ADS-B one of an aircraft stopped on the ground, by that sample alone. */
export function isStoppedAdsb(sample: AircraftObservation): boolean {
  if (sample.source !== 'adsb' || sample.groundspeedIsSeed) return false
  return sample.onGround === true && sample.groundspeed < ADSB_MOVING_KTS
}

/**
 * How long an aircraft has been silent at `now` (ms), from the time of its newest ADS-B position on the source's clock;
 * from its receipt while that clock is not known.
 */
export function adsbSilenceMs(newest: AircraftObservation, now: number): number {
  const offsetMs = offsetAt(now)
  return offsetMs === null ? now - newest.receivedAt : now + offsetMs - newest.observedAt
}

/** Whether an aircraft whose newest sample is an ADS-B one is kept through its silence at `now`: a stopped one longer. */
export function outlastsAdsbSilence(newest: AircraftObservation, now: number): boolean {
  return adsbSilenceMs(newest, now) <= (isStoppedAdsb(newest) ? ADSB_STOPPED_TIMEOUT_MS : AIRCRAFT_TIMEOUT)
}

/** The newest ADS-B sample that stands before `sample` in the list and is older by `minMs` to `maxMs`, or null. */
function adsbSampleBefore(
  observations: AircraftObservation[],
  sample: AircraftObservation,
  minMs: number,
  maxMs: number,
): AircraftObservation | null {
  for (let i = indexOfObservation(observations, sample) - 1; i >= 0; i--) {
    const earlier = observations[i]
    const olderMs = sample.observedAt - earlier.observedAt
    if (olderMs > maxMs) return null
    if (earlier.source === 'adsb' && olderMs >= minMs) return earlier
  }
  return null
}

/** The earlier report that the speed of the last one is compared with, or null without one that has a speed. */
function earlierSpeedReport(
  observations: AircraftObservation[],
  last: AircraftObservation,
): AircraftObservation | null {
  const earlier = adsbSampleBefore(observations, last, ADSB_SPEED_LOOKBACK_MIN_MS, ADSB_SPEED_LOOKBACK_MAX_MS)
  return earlier?.groundspeedIsSeed ? null : earlier
}

/** Whether an aircraft at taxi speed gains speed as on a takeoff roll. */
function isOnTakeoffRoll(earlier: AircraftObservation, last: AircraftObservation): boolean {
  const gainKts = last.groundspeed - earlier.groundspeed
  const seconds = (last.observedAt - earlier.observedAt) / 1000
  return gainKts >= ADSB_TAKEOFF_MIN_GAIN_KTS && gainKts / seconds >= ADSB_TAKEOFF_MIN_GAIN_KTS_PER_S
}

/**
 * Whether an aircraft at taxi speed is on the ground: its last report says so, or the one before it did and its type does
 * not hover, since the ground flag of a taxiing aircraft can flicker.
 */
function isTaxiOnGround(
  observations: AircraftObservation[],
  last: AircraftObservation,
  aircraftType: string | null,
): boolean {
  if (last.onGround === true) return true
  if (isHoveringType(aircraftType)) return false
  return adsbSampleBefore(observations, last, 0, ADSB_GROUND_FLAG_LOOKBACK_MS)?.onGround === true
}

/**
 * How an ADS-B aircraft slows down past its last report, or null when it carries on as reported: in the air, on a takeoff
 * roll, and at SAMPLES_END_MAX_SPEED_KTS or more unless its speed fell since an earlier report. A light aircraft gains so
 * little there between two reports that only a falling speed tells a landing from a takeoff.
 */
export function adsbSlowDown(
  observations: AircraftObservation[],
  last: AircraftObservation,
  aircraftType: string | null,
): SlowDown | null {
  const speedKts = last.groundspeed
  const earlier = earlierSpeedReport(observations, last)
  if (speedKts >= SAMPLES_END_MAX_SPEED_KTS) {
    if (last.onGround !== true || !earlier || speedKts >= earlier.groundspeed) return null
    return { speedKts, graceMs: ADSB_ROLLOUT_GRACE_MS, rampMs: (speedKts / ADSB_ROLLOUT_SLOWING_KTS_PER_S) * 1000 }
  }
  if (earlier && isOnTakeoffRoll(earlier, last)) return null
  if (!isTaxiOnGround(observations, last, aircraftType)) return null
  return { speedKts, graceMs: ADSB_TAXI_GRACE_MS, rampMs: ADSB_TAXI_RAMP_MS }
}
