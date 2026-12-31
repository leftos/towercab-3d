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

/** How much longer an aircraft with this newest ADS-B sample is kept in a silence so long (ms): a stopped one longer. */
export function adsbTimeLeftMs(newest: AircraftObservation, silenceMs: number): number {
  return (isStoppedAdsb(newest) ? ADSB_STOPPED_TIMEOUT_MS : AIRCRAFT_TIMEOUT) - silenceMs
}

/** Whether an aircraft is kept through the silence after its newest ADS-B sample at `now`. */
export function outlastsAdsbSilence(newest: AircraftObservation, now: number): boolean {
  return adsbTimeLeftMs(newest, adsbSilenceMs(newest, now)) >= 0
}

/** The newest ADS-B sample that stands before `sample` in the list, at most `maxMs` older, and `fits`, or null. */
function adsbSampleBefore(
  observations: AircraftObservation[],
  sample: AircraftObservation,
  maxMs: number,
  fits: (earlier: AircraftObservation) => boolean,
): AircraftObservation | null {
  for (let i = indexOfObservation(observations, sample) - 1; i >= 0; i--) {
    const earlier = observations[i]
    if (sample.observedAt - earlier.observedAt > maxMs) return null
    if (earlier.source === 'adsb' && fits(earlier)) return earlier
  }
  return null
}

/** The earlier report that the speed of the last one is compared with, or null without one that has a speed. */
function earlierSpeedReport(
  observations: AircraftObservation[],
  last: AircraftObservation,
): AircraftObservation | null {
  const isOldEnough = ({ observedAt }: AircraftObservation) =>
    last.observedAt - observedAt >= ADSB_SPEED_LOOKBACK_MIN_MS
  const earlier = adsbSampleBefore(observations, last, ADSB_SPEED_LOOKBACK_MAX_MS, isOldEnough)
  return earlier?.groundspeedIsSeed ? null : earlier
}

/** Whether an aircraft at taxi speed gains speed as on a takeoff roll. */
function isOnTakeoffRoll(earlier: AircraftObservation, last: AircraftObservation): boolean {
  const gainKts = last.groundspeed - earlier.groundspeed
  const seconds = (last.observedAt - earlier.observedAt) / 1000
  return gainKts >= ADSB_TAKEOFF_MIN_GAIN_KTS && gainKts / seconds >= ADSB_TAKEOFF_MIN_GAIN_KTS_PER_S
}

/**
 * Whether an aircraft at taxi speed is on the ground: its last report says so, or one up to
 * ADSB_GROUND_FLAG_LOOKBACK_MS older did and its type does not hover, since the ground flag of a taxiing aircraft can
 * flicker.
 */
function isTaxiOnGround(
  observations: AircraftObservation[],
  last: AircraftObservation,
  aircraftType: string | null,
): boolean {
  if (last.onGround === true) return true
  if (isHoveringType(aircraftType)) return false
  const wasOnGround = ({ onGround }: AircraftObservation) => onGround === true
  return adsbSampleBefore(observations, last, ADSB_GROUND_FLAG_LOOKBACK_MS, wasOnGround) !== null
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
