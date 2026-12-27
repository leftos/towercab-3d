/**
 * How far and how fast a taxiing vNAS aircraft is drawn once its samples end.
 *
 * vNAS sends nothing for an aircraft that stands still, and sometimes no still sample first, so the silence after a
 * taxiing aircraft's last sample is more likely a stop than a dropout. The aircraft moves on for a grace period, slows
 * at a constant rate and stands. Everything here is a pure function of numbers.
 */

import {
  SAMPLES_END_GRACE_MS,
  SAMPLES_END_MAX_STEP_DROP_KTS,
  SAMPLES_END_RAMP_MS,
  STOPPED_SPEED_KTS,
} from '@/constants'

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
 *
 * Returns:
 *   travelMs: How long it would take at `speedKts` to cover the distance it is drawn past the last sample.
 *   drawnSpeedKts: Its speed at that instant; 0 once it stands, and throughout under STOPPED_SPEED_KTS.
 */
export function travelPastSamplesEnd(speedKts: number, elapsedMs: number): { travelMs: number; drawnSpeedKts: number } {
  if (speedKts < STOPPED_SPEED_KTS) return { travelMs: 0, drawnSpeedKts: 0 }
  if (elapsedMs <= SAMPLES_END_GRACE_MS) return { travelMs: elapsedMs, drawnSpeedKts: speedKts }
  const slowingMs = Math.min(elapsedMs - SAMPLES_END_GRACE_MS, SAMPLES_END_RAMP_MS)
  return {
    travelMs: SAMPLES_END_GRACE_MS + slowingMs - slowingMs ** 2 / (2 * SAMPLES_END_RAMP_MS),
    drawnSpeedKts: speedKts * (1 - slowingMs / SAMPLES_END_RAMP_MS),
  }
}
