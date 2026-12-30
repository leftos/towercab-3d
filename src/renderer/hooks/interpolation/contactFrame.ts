/**
 * Owns what the contact rules read of a frame, the test of whether display time moved by a seek, and contact by the
 * height over a resting height.
 */

import { CONTACT_ENTER_HEIGHT_METERS, CONTACT_EXIT_HEIGHT_METERS, DROP_CONTACT_SEEK_MS } from '@/constants'
import type { TimelineInterpolationResult } from '@/types/aircraft-timeline'

/**
 * What `updateContact` reads of a frame: the timeline's fields of the same names. A frame without `lastTwoHeights`
 * never confirms a type's resting height; one without `raisedRestInput` never takes a raised rest and never extends a
 * hold.
 */
export type ContactFrame = Pick<
  TimelineInterpolationResult,
  'heightAboveGround' | 'aircraftType' | 'displayTime' | 'settleRun' | 'bracketStartStopped' | 'displayAnchorOffsetMs'
> &
  Partial<Pick<TimelineInterpolationResult, 'lastTwoHeights' | 'raisedRestInput'>>

/** The last frame's display time and `displayAnchorOffsetMs` */
export interface LastFrameTimes {
  lastTime: number
  lastAnchorOffset: number
}

/** How far display time moved from the last frame (ms), beyond what its offset moved (`displayAnchorOffsetMs`). */
export function seekMs(last: LastFrameTimes, frame: ContactFrame): number {
  return frame.displayTime - last.lastTime - (frame.displayAnchorOffsetMs - last.lastAnchorOffset)
}

/**
 * Whether display time moved more than DROP_CONTACT_SEEK_MS either way from the last frame (`seekMs`). A move of its
 * own (a new anchor, a snap of the delay) is not a seek.
 */
export function isSeek(last: LastFrameTimes, frame: ContactFrame): boolean {
  return Math.abs(seekMs(last, frame)) > DROP_CONTACT_SEEK_MS
}

/**
 * Contact by the height over a resting height, learned or provisional: in contact, left above
 * CONTACT_EXIT_HEIGHT_METERS over it; out of contact, entered below CONTACT_ENTER_HEIGHT_METERS over it.
 */
export function contactOverRest(wasInContact: boolean, overRest: number): boolean {
  return wasInContact ? overRest <= CONTACT_EXIT_HEIGHT_METERS : overRest < CONTACT_ENTER_HEIGHT_METERS
}
