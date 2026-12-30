/**
 * Owns the ground contact decision of a frame: it puts the hovering types' rule, the contact hold, the raised rest,
 * the resting height and lane B in order.
 */

import { type ContactFrame, contactOverRest } from '@/hooks/interpolation/contactFrame'
import {
  type ContactDecision,
  type ContactHoldState,
  contactHoldFor,
  overExitHeight,
  startsHold,
  stillHeld,
} from '@/hooks/interpolation/contactHold'
import { sharedContactStateRef, sharedInterpolatedStates } from '@/hooks/interpolation/frameState'
import { hoverContact, keepHoverState, trackHoverType } from '@/hooks/interpolation/hoverState'
import {
  forgetLaneB,
  laneBContact,
  laneBSnapshotOf,
  provisionalRestFor,
  restoreLaneB,
} from '@/hooks/interpolation/laneB'
import { contactRestFor, dropTypeRestConfirmation, forgetTypeRest } from '@/hooks/interpolation/typeRest'
import {
  endsRaisedRest,
  entersRaisedRest,
  isRaisedHeight,
  loweredRaisedRest,
  mayHaveRaisedRest,
  raisedRestOfRun,
} from '@/utils/aircraft/raisedRest'
import { clearRaisedRest, isHoveringType, raisedRestFor, setRaisedRest } from '@/utils/aircraft/restingHeight'

/**
 * In contact, let the raised rest follow the samples down (`loweredRaisedRest`); then end it when it is over
 * (`endsRaisedRest`), or when the aircraft's type may no longer have one.
 */
function updateRaisedRest({ callsign, height, rest, wasInContact, frame }: ContactDecision): void {
  const previous = raisedRestFor(callsign)
  if (previous === null) return
  const raised = wasInContact ? loweredRaisedRest(previous, frame.raisedRestInput) : previous
  if (!mayHaveRaisedRest(frame.aircraftType) || endsRaisedRest(height, raised.meters, rest)) clearRaisedRest(callsign)
  else setRaisedRest(callsign, raised)
}

/**
 * Take a raised rest when the height is raised (`isRaisedHeight`) over what the aircraft rests at so far, its raised
 * rest, else its resting height, else lane B's provisional one, and the run shows it standing or taxiing there
 * (`raisedRestOfRun`). It ends lane B's memory.
 *
 * @returns Whether one was taken, which puts the aircraft in contact
 */
function takesRaisedRest({ callsign, height, rest, frame }: ContactDecision): boolean {
  const input = frame.raisedRestInput
  if (input === undefined || !mayHaveRaisedRest(frame.aircraftType)) return false
  const base = raisedRestFor(callsign)?.meters ?? rest ?? provisionalRestFor(callsign)
  const meters = raisedRestOfRun(input.run)
  if (meters === null || !isRaisedHeight(height, base)) return false
  setRaisedRest(callsign, { meters, takenAt: input.endAt })
  forgetLaneB(callsign)
  return true
}

/** The frame's contact: a raised rest taken this frame, which ends a running hold, else `heldOrRuledContact`. */
function decidedContact(hold: ContactHoldState | null, decision: ContactDecision): boolean {
  updateRaisedRest(decision)
  if (!takesRaisedRest(decision)) return heldOrRuledContact(hold, decision)
  if (hold !== null) hold.heldSince = null
  return true
}

/** The contact rule's decision: over the raised rest while there is one, else over the resting height, else lane B's. */
function ruledContact(decision: ContactDecision): boolean {
  const { callsign, height, rest, wasInContact, frame } = decision
  const raised = raisedRestFor(callsign)
  if (raised !== null) {
    return wasInContact
      ? !overExitHeight(decision)
      : entersRaisedRest(height, raised.meters, frame.raisedRestInput?.endSpeedKts)
  }
  return rest === null
    ? laneBContact(callsign, height, frame, wasInContact)
    : contactOverRest(wasInContact, height - rest)
}

/**
 * The frame's contact: a running hold's (`stillHeld`), else the contact rule's, which an exit that starts a hold
 * (`startsHold`) overrides, lane B keeping its memory from before the frame.
 */
function heldOrRuledContact(hold: ContactHoldState | null, decision: ContactDecision): boolean {
  const { callsign, frame } = decision
  // A hold that ends this frame does not start again on the same exit
  const wasHeld = hold !== null && hold.heldSince !== null
  if (hold !== null && stillHeld(hold, decision)) return true
  const laneBBefore = laneBSnapshotOf(callsign)
  const inContact = ruledContact(decision)
  if (hold === null || wasHeld || !startsHold(hold, decision, inContact)) return inContact
  // The exit frame's height is the burst's: lane B keeps its memory from before it
  restoreLaneB(callsign, laneBBefore, frame)
  return true
}

/**
 * Whether an aircraft with no contact state from its height starts in contact. After a null height, it does when it
 * was in contact at its last height and the bracket's earlier sample is stopped (it stood still through the gap).
 * Otherwise it starts from the contact it was last drawn with (a source without height takes it from the terrain
 * clamp), so a switch to a source with height on the ground keeps it in contact.
 */
function startsInContact(callsign: string, hold: ContactHoldState | null, frame: ContactFrame): boolean {
  if (hold?.inContactAtLastHeight && frame.bracketStartStopped) return true
  return sharedInterpolatedStates.get(callsign)?.inContact === true
}

/**
 * Ground contact for this frame from the height above ground at the displayed instant, with hysteresis.
 * Once the aircraft has a resting height (its own, else its type's once its own samples confirm it, `contactRestFor`),
 * contact is entered below the entry height over it and left above the exit height over it; until then lane B decides
 * (`laneBContact`). A slow named fixed-wing aircraft steady far over what it rests at takes that height as its raised
 * rest, which decides in place of both until it ends (`decidedContact`). An aircraft with no earlier contact state
 * from its height starts as `startsInContact` says.
 *
 * An aircraft that leaves contact on a bracket whose earlier sample is stopped is held in contact until its height has
 * stayed over the exit height for CONTACT_HOLD_MS (`stillHeld`). A null height
 * ends contact and the hold but keeps whether the aircraft was in contact and the raised rest; a seek, a playback mode
 * change and removal clear the hold, and all but a seek forward the raised rest.
 *
 * A type that hovers takes none of these: its samples decide (`hoverContact`).
 *
 * @param frame - The timeline's height above ground, type, display time, settle run and bracket fields
 * @returns Whether the aircraft is in contact, or null when the source reports no height
 */
export function updateContact(callsign: string, frame: ContactFrame): boolean | null {
  const hold = contactHoldFor(callsign, frame)
  const height = frame.heightAboveGround
  trackHoverType(callsign, frame)
  if (height === null) {
    sharedContactStateRef.current.delete(callsign)
    forgetLaneB(callsign)
    forgetTypeRest(callsign)
    if (hold !== null) hold.heldSince = null
    keepHoverState(callsign, frame)
    return null
  }
  if (isHoveringType(frame.aircraftType)) return hoverContact(callsign, height, frame)
  const rest = contactRestFor(callsign, frame)
  const wasInContact = sharedContactStateRef.current.get(callsign) ?? startsInContact(callsign, hold, frame)
  const inContact = decidedContact(hold, { callsign, height, rest, wasInContact, frame })
  dropTypeRestConfirmation(callsign, height, inContact)
  sharedContactStateRef.current.set(callsign, inContact)
  if (hold !== null) {
    hold.inContactAtLastHeight = inContact
    hold.armable = true
  }
  return inContact
}
