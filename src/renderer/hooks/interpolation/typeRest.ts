/**
 * Owns which aircraft's own samples confirmed a resting height learned only from their type, and the resting height
 * that contact and the drawn height take from it.
 */

import {
  DROP_CONTACT_REST_DROP_HEIGHT_METERS,
  TYPE_REST_CONFIRM_MAX_OFFSET_METERS,
  TYPE_REST_CONFIRM_MAX_STEP_METERS,
} from '@/constants'
import { type ContactFrame, isSeek, type LastFrameTimes } from '@/hooks/interpolation/contactFrame'
import { forgetLaneB } from '@/hooks/interpolation/laneB'
import type { HeightPair } from '@/types/aircraft-timeline'
import { restingHeightSourceFor, typeKey } from '@/utils/aircraft/restingHeight'

/** A type's resting height an aircraft's own samples confirmed (`typeRestConfirmed`) */
interface TypeRestConfirmation extends LastFrameTimes {
  /** The type's table key (`typeKey`) when confirmed */
  typeKey: string | null
  /** The type's resting height when confirmed (m) */
  meters: number
}

/** Per aircraft whose resting height is only its type's and whose own samples confirmed it, the confirmation */
const sharedTypeRestConfirmedRef = { current: new Map<string, TypeRestConfirmation>() }

/**
 * Whether two consecutive height samples sit within TYPE_REST_CONFIRM_MAX_OFFSET_METERS of a type's resting height
 * and no more than TYPE_REST_CONFIRM_MAX_STEP_METERS apart.
 */
function settlesOnTypeRest(pair: HeightPair | undefined, typeRest: number): boolean {
  return (
    pair !== undefined &&
    Math.abs(pair.newest - typeRest) <= TYPE_REST_CONFIRM_MAX_OFFSET_METERS &&
    Math.abs(pair.previous - typeRest) <= TYPE_REST_CONFIRM_MAX_OFFSET_METERS &&
    Math.abs(pair.newest - pair.previous) <= TYPE_REST_CONFIRM_MAX_STEP_METERS
  )
}

/**
 * Whether a confirmation still stands for the aircraft's type and that type's resting height now: the type is the one
 * confirmed, and its resting height is within TYPE_REST_CONFIRM_MAX_OFFSET_METERS of the one confirmed.
 */
function confirmationHolds(
  confirmation: TypeRestConfirmation,
  aircraftType: string | null | undefined,
  typeRest: number,
): boolean {
  return (
    confirmation.typeKey === typeKey(aircraftType) &&
    Math.abs(typeRest - confirmation.meters) <= TYPE_REST_CONFIRM_MAX_OFFSET_METERS
  )
}

/**
 * Whether the aircraft's own samples have confirmed a resting height learned only from its type: on the frame whose
 * last two heights settle on it (`settlesOnTypeRest`), and from then on while the confirmation holds
 * (`confirmationHolds`: the same type, its resting height not moved over 1 ft) until a null height, a seek
 * (`isSeek`: display time moving more than DROP_CONTACT_SEEK_MS from the last frame beyond what its offset moved), a
 * playback mode change, removal, or a climb out of contact above DROP_CONTACT_REST_DROP_HEIGHT_METERS
 * (`dropTypeRestConfirmation`). A confirmation that no longer holds is dropped; the aircraft's own samples can confirm
 * the type's resting height again.
 */
function typeRestConfirmed(callsign: string, typeRest: number, frame: ContactFrame): boolean {
  const confirmed = sharedTypeRestConfirmedRef.current
  const confirmation = confirmed.get(callsign)
  if (
    confirmation !== undefined &&
    confirmationHolds(confirmation, frame.aircraftType, typeRest) &&
    !isSeek(confirmation, frame)
  ) {
    confirmation.lastTime = frame.displayTime
    confirmation.lastAnchorOffset = frame.displayAnchorOffsetMs
    return true
  }
  if (!settlesOnTypeRest(frame.lastTwoHeights, typeRest)) {
    confirmed.delete(callsign)
    return false
  }
  confirmed.set(callsign, {
    typeKey: typeKey(frame.aircraftType),
    meters: typeRest,
    lastTime: frame.displayTime,
    lastAnchorOffset: frame.displayAnchorOffsetMs,
  })
  return true
}

/**
 * The resting height contact is decided over while the aircraft has no raised rest: the aircraft's own, else its
 * type's once its own samples confirm it (`typeRestConfirmed`), either of which ends lane B's memory; null while lane
 * B decides.
 */
export function contactRestFor(callsign: string, frame: ContactFrame): number | null {
  const known = restingHeightSourceFor(callsign, frame.aircraftType)
  if (known === null) {
    sharedTypeRestConfirmedRef.current.delete(callsign)
    return null
  }
  if (known.source === 'type') {
    if (!typeRestConfirmed(callsign, known.meters, frame)) return null
    forgetLaneB(callsign)
    return known.meters
  }
  sharedTypeRestConfirmedRef.current.delete(callsign)
  forgetLaneB(callsign)
  return known.meters
}

/**
 * Drop an aircraft's confirmed type resting height once it is out of contact and over
 * DROP_CONTACT_REST_DROP_HEIGHT_METERS, so climbing away ends it; in contact, as through a contact hold at a burst
 * of high heights, it stays.
 */
export function dropTypeRestConfirmation(callsign: string, height: number, inContact: boolean): void {
  if (!inContact && height > DROP_CONTACT_REST_DROP_HEIGHT_METERS) {
    sharedTypeRestConfirmedRef.current.delete(callsign)
  }
}

/**
 * The resting height an aircraft is drawn by (m): its own, else its type's once its own samples confirmed it
 * (`typeRestConfirmed`, as of the last frame `updateContact` decided) while the confirmation holds
 * (`confirmationHolds`); null otherwise.
 */
export function confirmedRestingHeight(callsign: string, aircraftType: string | null): number | null {
  const known = restingHeightSourceFor(callsign, aircraftType)
  if (known === null) return null
  if (known.source === 'own') return known.meters
  const confirmation = sharedTypeRestConfirmedRef.current.get(callsign)
  return confirmation !== undefined && confirmationHolds(confirmation, aircraftType, known.meters) ? known.meters : null
}

/** Drop an aircraft's confirmation of its type's resting height. */
export function forgetTypeRest(callsign: string): void {
  sharedTypeRestConfirmedRef.current.delete(callsign)
}

/** Drop every aircraft's confirmation of its type's resting height. */
export function clearTypeRests(): void {
  sharedTypeRestConfirmedRef.current.clear()
}
