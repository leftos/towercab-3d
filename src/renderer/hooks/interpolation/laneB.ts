/**
 * Owns lane B, ground contact while an aircraft has no resting height of its own or a confirmed one of its type: its
 * memory per aircraft, with the provisional resting height, and the rule that decides from it.
 */

import {
  CONTACT_ENTER_HEIGHT_METERS,
  DROP_CONTACT_EXIT_HEIGHT_METERS,
  DROP_CONTACT_MAX_HEIGHT_METERS,
  DROP_CONTACT_REST_DROP_HEIGHT_METERS,
} from '@/constants'
import { type ContactFrame, contactOverRest, isSeek } from '@/hooks/interpolation/contactFrame'
import { sharedRestOffsetStateRef } from '@/hooks/interpolation/frameState'
import type { SettleRun } from '@/types/aircraft-timeline'
import { isSteadyRun } from '@/utils/aircraft/raisedRest'

/** What lane B remembers of an aircraft that has no resting height of its own or a confirmed one of its type */
interface LaneBState {
  /**
   * Descent memory: the lowest height (m) since the height last turned down while `descending`, else the highest since
   * it last turned up. A move of more than CONTACT_ENTER_HEIGHT_METERS past it turns the direction.
   */
  reference: number
  descending: boolean
  /** The provisional resting height (m) taken from the run contact was entered on, or null before an entry */
  provisionalRest: number | null
  /** Display time of the last frame, to see it go back or jump */
  lastTime: number
  /** The last frame's `displayAnchorOffsetMs`, to tell display time's own moves from a seek */
  lastAnchorOffset: number
}

/** Per aircraft with a height above ground and no resting height of its own, lane B's memory */
const sharedLaneBStateRef = { current: new Map<string, LaneBState>() }

/** Feed one frame's height to the descent memory. */
function feedDescentMemory(state: LaneBState, height: number): void {
  if (state.descending) {
    if (height > state.reference + CONTACT_ENTER_HEIGHT_METERS) {
      state.descending = false
      state.reference = height
    } else {
      state.reference = Math.min(state.reference, height)
    }
  } else if (height < state.reference - CONTACT_ENTER_HEIGHT_METERS) {
    state.descending = true
    state.reference = height
  } else {
    state.reference = Math.max(state.reference, height)
  }
}

/**
 * Whether lane B enters contact without a provisional resting height: at or below DROP_CONTACT_MAX_HEIGHT_METERS,
 * with the descent memory down, on a run whose highest and lowest samples are no more than CONTACT_ENTER_HEIGHT_METERS
 * apart.
 */
function settlesOnRun(state: LaneBState, height: number, run: SettleRun | undefined): run is SettleRun {
  return height <= DROP_CONTACT_MAX_HEIGHT_METERS && state.descending && run !== undefined && isSteadyRun(run)
}

/**
 * An aircraft's lane B memory at this frame, with the frame's height fed to its descent memory. On a seek (`isSeek`)
 * the memory restarts as at first sight, and so does what is taken off the drawn height, rather than easing out a
 * provisional resting height the seek dropped.
 */
function laneBStateAt(callsign: string, height: number, frame: ContactFrame): { state: LaneBState; restarts: boolean } {
  const time = frame.displayTime
  const anchorOffset = frame.displayAnchorOffsetMs
  const previous = sharedLaneBStateRef.current.get(callsign)
  const restarts = previous !== undefined && isSeek(previous, frame)
  if (restarts) sharedRestOffsetStateRef.current.delete(callsign)
  const state: LaneBState =
    previous === undefined || restarts
      ? { reference: height, descending: true, provisionalRest: null, lastTime: time, lastAnchorOffset: anchorOffset }
      : previous
  feedDescentMemory(state, height)
  state.lastTime = time
  state.lastAnchorOffset = anchorOffset
  sharedLaneBStateRef.current.set(callsign, state)
  return { state, restarts }
}

/**
 * Lane B contact without a provisional resting height: an aircraft already in contact (from a source without height,
 * or a resting height forgotten) takes its height as it; otherwise contact is entered on a settled run
 * (`settlesOnRun`), whose second-lowest sample becomes it.
 */
function laneBEntry(state: LaneBState, height: number, run: SettleRun | undefined, inContactBefore: boolean): boolean {
  if (inContactBefore) {
    state.provisionalRest = height
    return true
  }
  if (!settlesOnRun(state, height, run)) return false
  state.provisionalRest = run.secondLowest
  return true
}

/**
 * Lane B: contact while the aircraft has no resting height. Without a provisional resting height, `laneBEntry`
 * decides. With one, contact is the learned path's (`contactOverRest`), and in contact the provisional resting height
 * follows the run's second-lowest sample down. Above DROP_CONTACT_EXIT_HEIGHT_METERS the aircraft is out of contact,
 * and above DROP_CONTACT_REST_DROP_HEIGHT_METERS the provisional resting height is dropped; a seek (`laneBStateAt`)
 * drops it and restarts out of contact, as at first sight.
 */
export function laneBContact(callsign: string, height: number, frame: ContactFrame, wasInContact: boolean): boolean {
  const run = frame.settleRun
  const { state, restarts } = laneBStateAt(callsign, height, frame)
  const inContactBefore = wasInContact && !restarts
  if (height > DROP_CONTACT_REST_DROP_HEIGHT_METERS) state.provisionalRest = null
  if (height > DROP_CONTACT_EXIT_HEIGHT_METERS) return false
  if (state.provisionalRest === null) return laneBEntry(state, height, run, inContactBefore)
  if (inContactBefore && run !== undefined) {
    state.provisionalRest = Math.min(state.provisionalRest, run.secondLowest)
  }
  return contactOverRest(inContactBefore, height - state.provisionalRest)
}

/** An aircraft's provisional resting height (m), or null while lane B has none for it. */
export function provisionalRestFor(callsign: string): number | null {
  return sharedLaneBStateRef.current.get(callsign)?.provisionalRest ?? null
}

/** A copy of an aircraft's lane B memory, or undefined while it has none. */
export function laneBSnapshotOf(callsign: string): LaneBState | undefined {
  const state = sharedLaneBStateRef.current.get(callsign)
  return state === undefined ? undefined : { ...state }
}

/** Put back lane B memory copied before this frame, at this frame's time. */
export function restoreLaneB(callsign: string, snapshot: LaneBState | undefined, frame: ContactFrame): void {
  if (snapshot === undefined) return
  sharedLaneBStateRef.current.set(callsign, {
    ...snapshot,
    lastTime: frame.displayTime,
    lastAnchorOffset: frame.displayAnchorOffsetMs,
  })
}

/** Drop an aircraft's lane B memory. */
export function forgetLaneB(callsign: string): void {
  sharedLaneBStateRef.current.delete(callsign)
}

/** Drop every aircraft's lane B memory. */
export function clearLaneB(): void {
  sharedLaneBStateRef.current.clear()
}

/** Keep an aircraft's lane B memory as it is through this frame, but for its frame time. */
export function freezeLaneB(callsign: string, frame: ContactFrame): void {
  const laneB = sharedLaneBStateRef.current.get(callsign)
  if (laneB !== undefined) {
    laneB.lastTime = frame.displayTime
    laneB.lastAnchorOffset = frame.displayAnchorOffsetMs
  }
}
