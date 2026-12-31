/**
 * How far and how fast an aircraft that slows down is drawn once its samples end.
 *
 * The aircraft moves on for a grace period, slows at a constant rate and stands. How long each takes is the source's: vNAS
 * sends nothing for an aircraft that stands still, and sometimes no still sample first, so the silence after a taxiing
 * aircraft's last sample is more likely a stop than a dropout. Everything here is a pure function of numbers.
 */

import { SAMPLES_END_MAX_STEP_DROP_KTS, STOPPED_SPEED_KTS } from '@/constants'

/** How an aircraft slows to a stand past its last sample. */
export interface SlowDown {
  /** The speed it carries past the sample (kt) */
  speedKts: number
  /** How long it moves on at that speed (ms) */
  graceMs: number
  /** How long it then takes to stand (ms) */
  rampMs: number
}

/** The measured speeds (kt) an aircraft's samples end with; a step is null when it has no earlier sample. */
export interface EndSpeeds {
  /** The last sample's stored groundspeed, measured over several samples */
  chordKts: number
  /** Over the last step */
  lastKts: number | null
  /** Over the step before the last one */
  prevKts: number | null
}

/**
 * The speed (kt) an aircraft carries past its last sample: the slower of its stored speed and its last step.
 *
 * The stored speed is taken alone when a step is missing, or when the last step is slower than the one before by more
 * than SAMPLES_END_MAX_STEP_DROP_KTS, since a repeated position delivered late then reads as a stop.
 */
export function speedAtSamplesEnd({ chordKts, lastKts, prevKts }: EndSpeeds): number {
  if (lastKts === null || prevKts === null) return chordKts
  if (prevKts - lastKts > SAMPLES_END_MAX_STEP_DROP_KTS) return chordKts
  return Math.min(chordKts, lastKts)
}

/**
 * How an aircraft that ends its samples at a speed is drawn some time later.
 *
 * Args:
 *   speedKts: The speed it carries past its last sample (`speedAtSamplesEnd`).
 *   elapsedMs: Display time since the last sample.
 *   graceMs: How long it moves on at that speed.
 *   rampMs: How long it then takes to stand.
 *
 * Returns:
 *   travelMs: How long it would take at `speedKts` to cover the distance it is drawn past the last sample.
 *   drawnSpeedKts: Its speed at that instant; 0 once it stands, and throughout under STOPPED_SPEED_KTS.
 */
export function travelPastSamplesEnd(
  speedKts: number,
  elapsedMs: number,
  graceMs: number,
  rampMs: number,
): { travelMs: number; drawnSpeedKts: number } {
  if (speedKts < STOPPED_SPEED_KTS) return { travelMs: 0, drawnSpeedKts: 0 }
  if (elapsedMs <= graceMs) return { travelMs: elapsedMs, drawnSpeedKts: speedKts }
  const slowingMs = Math.min(elapsedMs - graceMs, rampMs)
  return {
    travelMs: graceMs + slowingMs - slowingMs ** 2 / (2 * rampMs),
    drawnSpeedKts: speedKts * (1 - slowingMs / rampMs),
  }
}
