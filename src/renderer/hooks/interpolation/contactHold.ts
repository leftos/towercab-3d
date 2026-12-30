/**
 * Owns the contact hold, which keeps an aircraft in ground contact through a burst of high heights: its state per
 * aircraft, and when it starts, goes on and ends.
 */

import { CONTACT_EXIT_HEIGHT_METERS, CONTACT_HOLD_MS, DROP_CONTACT_EXIT_HEIGHT_METERS } from '@/constants'
import { type ContactFrame, isSeek, seekMs } from '@/hooks/interpolation/contactFrame'
import { sharedRestOffsetStateRef } from '@/hooks/interpolation/frameState'
import { freezeLaneB, provisionalRestFor } from '@/hooks/interpolation/laneB'
import { isSlowAndLow, leavesRaisedRest, mayHaveRaisedRest } from '@/utils/aircraft/raisedRest'
import { clearRaisedRest, isHoveringType, raisedRestFor } from '@/utils/aircraft/restingHeight'

/**
 * What the contact hold remembers of an aircraft: whether it was in contact at its last height, and the hold
 * itself (CONTACT_HOLD_MS).
 */
export interface ContactHoldState {
  /** Display time the held exit started (t_e), or null while not held */
  heldSince: number | null
  /** Whether the aircraft was in contact on its last frame with a height; a null height keeps it */
  inContactAtLastHeight: boolean
  /** False on the frame the state starts (first sight, or after a seek), on which no hold arms */
  armable: boolean
  /** Display time of the last frame, to see it go back or jump */
  lastTime: number
  /** The last frame's `displayAnchorOffsetMs`, to tell display time's own moves from a seek */
  lastAnchorOffset: number
}

/** Per aircraft whose type does not hover, its contact hold */
const sharedContactHoldStateRef = { current: new Map<string, ContactHoldState>() }

/** One frame's contact decision with a height. */
export interface ContactDecision {
  callsign: string
  height: number
  rest: number | null
  wasInContact: boolean
  frame: ContactFrame
}

/** An aircraft's contact hold; null for a type that hovers, which is never held. */
export function contactHoldFor(callsign: string, frame: ContactFrame): ContactHoldState | null {
  if (isHoveringType(frame.aircraftType)) {
    sharedContactHoldStateRef.current.delete(callsign)
    return null
  }
  return contactHoldAt(callsign, frame)
}

/**
 * An aircraft's contact hold at this frame. On a seek (`isSeek`) the hold restarts as at first sight, not armable on its
 * first frame. A seek back also clears the raised rest and what is taken off the drawn height; a jump forward (frames
 * missed in a hidden window, a replay skipped ahead) keeps both. A move of display time's own keeps the hold too. The hold
 * counts display time, so it follows display time where that jumps, slows or stands still.
 */
function contactHoldAt(callsign: string, frame: ContactFrame): ContactHoldState {
  const time = frame.displayTime
  const anchorOffset = frame.displayAnchorOffsetMs
  const previous = sharedContactHoldStateRef.current.get(callsign)
  if (previous !== undefined && !isSeek(previous, frame)) {
    previous.lastTime = time
    previous.lastAnchorOffset = anchorOffset
    return previous
  }
  if (previous !== undefined && seekMs(previous, frame) < 0) {
    clearRaisedRest(callsign)
    sharedRestOffsetStateRef.current.delete(callsign)
  }
  const state: ContactHoldState = {
    heldSince: null,
    inContactAtLastHeight: false,
    armable: false,
    lastTime: time,
    lastAnchorOffset: anchorOffset,
  }
  sharedContactHoldStateRef.current.set(callsign, state)
  return state
}

/** Whether the frame's height is one that contact would be left at, from contact. */
export function overExitHeight({ callsign, height, rest, frame }: ContactDecision): boolean {
  const raised = raisedRestFor(callsign)
  if (raised !== null) return leavesRaisedRest(height, raised.meters, frame.raisedRestInput?.endSpeedKts)
  if (rest !== null) return height - rest > CONTACT_EXIT_HEIGHT_METERS
  if (height > DROP_CONTACT_EXIT_HEIGHT_METERS) return true
  const provisionalRest = provisionalRestFor(callsign)
  return provisionalRest !== null && height - provisionalRest > CONTACT_EXIT_HEIGHT_METERS
}

/**
 * Whether a hold goes on past CONTACT_HOLD_MS: the aircraft's type may have a raised rest and it is too slow and low to
 * be flying (`isSlowAndLow`).
 */
function outlastsHold({ height, frame }: ContactDecision): boolean {
  return mayHaveRaisedRest(frame.aircraftType) && isSlowAndLow(height, frame.raisedRestInput?.endSpeedKts)
}

/**
 * Whether a running hold keeps the aircraft in contact this frame. It ends at CONTACT_HOLD_MS after the exit started
 * unless the aircraft is slow and low (`outlastsHold`), or once the height is back under the exit height. While it
 * holds, lane B's memory is frozen but for its frame time, so a burst neither drops nor sets a provisional resting
 * height.
 */
export function stillHeld(hold: ContactHoldState, decision: ContactDecision): boolean {
  const { callsign, frame } = decision
  if (hold.heldSince === null) return false
  if (frame.displayTime - hold.heldSince >= CONTACT_HOLD_MS && !outlastsHold(decision)) {
    hold.heldSince = null
    return false
  }
  if (!overExitHeight(decision)) {
    hold.heldSince = null
    return false
  }
  freezeLaneB(callsign, frame)
  return true
}

/**
 * After the contact rule decided: leaving contact on a bracket whose earlier sample is stopped, not on the hold's
 * first frame, starts a hold.
 *
 * @returns Whether a hold starts this frame
 */
export function startsHold(hold: ContactHoldState, decision: ContactDecision, inContact: boolean): boolean {
  const { frame } = decision
  if (inContact || !hold.armable || !decision.wasInContact || !frame.bracketStartStopped) return false
  hold.heldSince = frame.displayTime
  return true
}

/** Drop an aircraft's contact hold. */
export function forgetContactHold(callsign: string): void {
  sharedContactHoldStateRef.current.delete(callsign)
}

/** Drop every aircraft's contact hold. */
export function clearContactHolds(): void {
  sharedContactHoldStateRef.current.clear()
}
