/**
 * The rules of the raised rest: the height a slow named fixed-wing aircraft was seen standing or taxiing at, far over
 * its resting height.
 *
 * A simulator can report a parked aircraft tens of feet over its resting height (a scenery or terrain reload) for the
 * rest of its taxi. An aircraft that slow cannot be flying, so the height it stands at is taken as what it rests at
 * until it lifts off. The rules are pure; the raised rest is kept in `restingHeight` and applied in
 * `useAircraftInterpolation`. Heights are raw heights above ground in metres.
 */

import {
  CONTACT_ENTER_HEIGHT_METERS,
  CONTACT_EXIT_HEIGHT_METERS,
  DROP_CONTACT_MAX_HEIGHT_METERS,
  isRotorcraftType,
  RAISED_REST_FADE_END_METERS,
  RAISED_REST_FADE_START_METERS,
  RAISED_REST_MAX_HEIGHT_METERS,
  RAISED_REST_MAX_SPEED_KTS,
} from '@/constants'
import type { RaisedRestInput, RaisedRestRun, SettleRun } from '@/types/aircraft-timeline'
import { type RaisedRest, typeKey } from '@/utils/aircraft/restingHeight'

/** Generic designators of craft that hover or float (balloon, airship, ultralight helicopter, gyrocopter) */
const GENERIC_HOVERING_TYPES: ReadonlySet<string> = new Set(['BALL', 'SHIP', 'UHEL', 'GYRO'])

// The 3 ft span test compares with this tolerance (m), so a run that moves exactly 3 ft passes
const SETTLE_RANGE_TOLERANCE_METERS = 1e-6 * 0.3048

/** Whether a run's highest and lowest samples are no more than CONTACT_ENTER_HEIGHT_METERS apart. */
export function isSteadyRun(run: SettleRun): boolean {
  return run.highest - run.lowest <= CONTACT_ENTER_HEIGHT_METERS + SETTLE_RANGE_TOLERANCE_METERS
}

/**
 * Whether an aircraft of this type may have a raised rest: the type is named and is neither a rotorcraft's nor a
 * generic designator of craft that hover (`GENERIC_HOVERING_TYPES`), which stand still in the air.
 */
export function mayHaveRaisedRest(type: string | null | undefined): boolean {
  const key = typeKey(type)
  return key !== null && !isRotorcraftType(type) && !GENERIC_HOVERING_TYPES.has(key)
}

/**
 * Whether an aircraft is too slow to be flying and no higher than one was seen standing: under
 * RAISED_REST_MAX_SPEED_KTS, at or below RAISED_REST_MAX_HEIGHT_METERS. Never at an unknown speed.
 */
export function isSlowAndLow(height: number, speedKts: number | undefined): boolean {
  return speedKts !== undefined && speedKts < RAISED_REST_MAX_SPEED_KTS && height <= RAISED_REST_MAX_HEIGHT_METERS
}

/**
 * Whether a height is raised: over the contact exit height above `base`, the height the aircraft rests at so far, or
 * above DROP_CONTACT_MAX_HEIGHT_METERS while it has none.
 */
export function isRaisedHeight(height: number, base: number | null): boolean {
  return base === null ? height > DROP_CONTACT_MAX_HEIGHT_METERS : height - base > CONTACT_EXIT_HEIGHT_METERS
}

/** The raised rest a run shows: the second-lowest height of a slow, steady and low one, else null. */
export function raisedRestOfRun(run: RaisedRestRun | undefined): number | null {
  if (run === undefined || !isSteadyRun(run) || !isSlowAndLow(run.highest, run.maxSpeedKts)) return null
  return run.secondLowest
}

/**
 * Whether a raised rest ends: it has itself come down within the contact entry height of the aircraft's own resting
 * height (`learned`, null while it has none), or the height is over RAISED_REST_FADE_END_METERS above it. A height
 * back at the resting height for one sample does not end it. One is taken only over the exit height, so a height near
 * either limit does not end and take it in turn.
 */
export function endsRaisedRest(height: number, raised: number, learned: number | null): boolean {
  const backAtRest = learned !== null && raised - learned <= CONTACT_ENTER_HEIGHT_METERS
  return backAtRest || height - raised > RAISED_REST_FADE_END_METERS
}

/**
 * The raised rest in contact: it falls to the second-lowest of the last samples, never rises. Samples before the run
 * it was taken from do not lower it, since taking it can step the end sample back.
 */
export function loweredRaisedRest(raised: RaisedRest, input: RaisedRestInput | undefined): RaisedRest {
  const lower = input?.recentSecondLowest
  if (input === undefined || lower === undefined) return raised
  return lower < raised.meters && input.endAt >= raised.takenAt ? { ...raised, meters: lower } : raised
}

/**
 * Whether contact over a raised rest is entered: below the entry height above it, or up to the exit height while slow
 * and low, so a slow aircraft is never between entering contact and taking a higher raised rest.
 */
export function entersRaisedRest(height: number, raised: number, speedKts: number | undefined): boolean {
  const overRaised = height - raised
  if (overRaised < CONTACT_ENTER_HEIGHT_METERS) return true
  return overRaised <= CONTACT_EXIT_HEIGHT_METERS && isSlowAndLow(height, speedKts)
}

/** Whether contact over a raised rest is left: over the exit height above it, and not slow and low. */
export function leavesRaisedRest(height: number, raised: number, speedKts: number | undefined): boolean {
  return height - raised > CONTACT_EXIT_HEIGHT_METERS && !isSlowAndLow(height, speedKts)
}

/**
 * The share of a raised rest's excess over the aircraft's own resting height taken off the drawn height: all of it up
 * to RAISED_REST_FADE_START_METERS over the raised rest, none from RAISED_REST_FADE_END_METERS, linear between.
 */
export function raisedRestShare(height: number, raised: number): number {
  const span = RAISED_REST_FADE_END_METERS - RAISED_REST_FADE_START_METERS
  return Math.min(1, Math.max(0, (raised + RAISED_REST_FADE_END_METERS - height) / span))
}
