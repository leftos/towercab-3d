/**
 * Owns what is known of each aircraft of a hovering type and its ground contact, and whether a frame draws other
 * traffic than the last one.
 */

import { type ContactFrame, isSeek, type LastFrameTimes } from '@/hooks/interpolation/contactFrame'
import {
  sharedContactStateRef,
  sharedInterpolatedStates,
  sharedRestOffsetStateRef,
  sharedTerrainStateRef,
} from '@/hooks/interpolation/frameState'
import { forgetLaneB } from '@/hooks/interpolation/laneB'
import { forgetTypeRest } from '@/hooks/interpolation/typeRest'
import { useAircraftTimelineStore } from '@/stores/aircraftTimelineStore'
import { newestHeightSample } from '@/stores/timeline/drawnHeight'
import { silenceAround } from '@/stores/timeline/motionPastSamples'
import type { AircraftObservation } from '@/types/aircraft-timeline'
import {
  type HoverBounds,
  type HoverContact,
  type HoverMemory,
  hoverContactAt,
  hoverContactInSilence,
  hoverMemoryAt,
} from '@/utils/aircraft/hoverContact'
import { clearRaisedRest, isHoveringType, isRestingTypeChange } from '@/utils/aircraft/restingHeight'

/**
 * What is known of an aircraft of a hovering type. It is dropped when the aircraft is removed, when its type stops
 * hovering, and when other traffic is drawn (`noteOtherTraffic`); a null height, a seek and a change to another
 * hovering type keep it.
 */
interface HoverState extends LastFrameTimes {
  /** Which samples are its own, set on a change of type only (`trackHoverType`) */
  bounds: HoverBounds
  /** The samples read so far, a cache of what reading them again would give; null before the first */
  memory: HoverMemory | null
  /** What the memory and the silence since its newest sample said on the last frame with a height */
  contact: HoverContact | null
  /** Whether that frame's display time was at or past the newest sample with a height */
  pastSamples: boolean
}

/** Per aircraft of a hovering type, what is known of it */
export const sharedHoverStateRef = { current: new Map<string, HoverState>() }

/** Whether the playback mode changed or timelines were loaded before this frame, so the last one drew other traffic */
const sharedOtherTrafficRef = { current: false }

/** The timeline store's count of loads on the last frame */
const sharedLastLoadsRef = { current: 0 }

/** Note whether this frame draws other traffic than the last one; nothing known of hovering aircraft holds then. */
export function noteOtherTraffic(modeChanged: boolean): void {
  const { loads } = useAircraftTimelineStore.getState()
  sharedOtherTrafficRef.current = modeChanged || loads !== sharedLastLoadsRef.current
  sharedLastLoadsRef.current = loads
  if (sharedOtherTrafficRef.current) sharedHoverStateRef.current.clear()
}

/** Through a null height, keep a hovering type's memory at this frame's time, so the gap is no seek. */
export function keepHoverState(callsign: string, frame: ContactFrame): void {
  const state = sharedHoverStateRef.current.get(callsign)
  if (state === undefined) return
  state.lastTime = frame.displayTime
  state.lastAnchorOffset = frame.displayAnchorOffsetMs
}

/** Draw an aircraft of a hovering type as at first sight on this frame, with no ease from where it was drawn. */
function restartHoverDrawing(callsign: string): void {
  sharedTerrainStateRef.current.delete(callsign)
  sharedRestOffsetStateRef.current.delete(callsign)
}

/** Bounds that leave out no sample and take every resting height as the type's own */
const UNBOUNDED: HoverBounds = { samplesFrom: Number.NEGATIVE_INFINITY, typeFrom: Number.NEGATIVE_INFINITY }

/** The observations an aircraft is shown from, none while it has no timeline. */
function shownObservations(callsign: string): AircraftObservation[] {
  return useAircraftTimelineStore.getState().getShownObservations(callsign) ?? []
}

/** Observed time (ms) of the newest sample with a height, or -Infinity without one. */
function newestHeightAt(shown: AircraftObservation[]): number {
  return newestHeightSample(shown)?.observedAt ?? Number.NEGATIVE_INFINITY
}

/**
 * Keep the hover state to the aircraft's type, on every frame, with or without a height. One that does not hover has
 * none. On a change from another named type the newest sample with a height bounds what belongs to which: after one that
 * does not hover the aircraft starts afresh from that sample, the one it stands on when it is silent; after another
 * hovering one it goes on, and only its resting height may be replaced. Other traffic's last type tells nothing.
 */
export function trackHoverType(callsign: string, frame: ContactFrame): void {
  if (!isHoveringType(frame.aircraftType)) {
    sharedHoverStateRef.current.delete(callsign)
    return
  }
  const drawnType = sharedOtherTrafficRef.current ? null : sharedInterpolatedStates.get(callsign)?.aircraftType
  if (!isRestingTypeChange(drawnType, frame.aircraftType)) return
  const newestAt = newestHeightAt(shownObservations(callsign))
  if (isHoveringType(drawnType)) {
    const state = sharedHoverStateRef.current.get(callsign)
    if (state !== undefined) state.bounds = { ...state.bounds, typeFrom: newestAt }
    return
  }
  sharedHoverStateRef.current.set(callsign, {
    bounds: { samplesFrom: newestAt, typeFrom: newestAt },
    memory: null,
    contact: null,
    pastSamples: false,
    lastTime: frame.displayTime,
    lastAnchorOffset: frame.displayAnchorOffsetMs,
  })
}

/**
 * A hovering type's bounds at this frame. Setting the PC clock back drops the samples stamped after it, so a bound later
 * than every sample held moves back to the newest one. Until the clock is past it again no sample would count, or any
 * resting height could be replaced.
 */
function heldBounds({ samplesFrom, typeFrom }: HoverBounds, newestAt: number): HoverBounds {
  if (newestAt === Number.NEGATIVE_INFINITY) return { samplesFrom, typeFrom }
  return { samplesFrom: Math.min(samplesFrom, newestAt), typeFrom: Math.min(typeFrom, newestAt) }
}

/**
 * Whether a hovering type's memory still stands at this frame. One that has read past the display time does not, so
 * the samples up to it are read again, unless display time stepped back a little and the first sample read is no longer
 * held, since reading again would then forget the resting height.
 */
function hoverMemoryStands(state: HoverState, frame: ContactFrame, shown: AircraftObservation[]): boolean {
  if (state.memory === null) return false
  const { firstAt, lastAt } = state.memory
  if (frame.displayTime >= lastAt) return true
  if (isSeek(state, frame)) return false
  return !shown.some((o) => o.heightAboveGround !== undefined && o.observedAt <= firstAt)
}

/** A hovering type's state at this frame; its memory and contact are null while none of its samples carries a height. */
function hoverStateAt(callsign: string, frame: ContactFrame, previous: HoverState | undefined): HoverState {
  const { displayTime, displayAnchorOffsetMs: lastAnchorOffset, aircraftType } = frame
  const shown = shownObservations(callsign)
  const newestAt = newestHeightAt(shown)
  const bounds = heldBounds(previous?.bounds ?? UNBOUNDED, newestAt)
  const stands = previous !== undefined && hoverMemoryStands(previous, frame, shown)
  const silenceAt = (index: number) => silenceAround(shown, index, callsign, aircraftType)
  const memory = hoverMemoryAt(stands ? previous.memory : null, shown, displayTime, bounds, silenceAt)
  const contact = memory && hoverContactInSilence(memory.contact, displayTime, bounds.typeFrom)
  return { bounds, memory, contact, pastSamples: displayTime >= newestAt, lastTime: displayTime, lastAnchorOffset }
}

/**
 * Whether a hovering type is in contact at a drawn height. Before the first of its samples that sample's own answer
 * stands, since the height drawn there is still the one its last type reported.
 */
function isInHoverContact({ memory, contact }: HoverState, height: number, displayTime: number): boolean {
  if (memory === null || contact === null) return false
  return displayTime < memory.firstAt ? contact.inContact : hoverContactAt(contact, height)
}

/**
 * Contact of a type that hovers, from the samples it is shown from up to the display time (`hoverMemoryAt`) and the
 * silence since (`hoverContactInSilence`). A seek (`isSeek`) or other traffic draws it as at first sight. It
 * ends what the other types' rules remember of the aircraft.
 */
export function hoverContact(callsign: string, height: number, frame: ContactFrame): boolean {
  const previous = sharedHoverStateRef.current.get(callsign)
  const seeks = previous !== undefined && isSeek(previous, frame)
  if (seeks || sharedOtherTrafficRef.current) restartHoverDrawing(callsign)
  const state = hoverStateAt(callsign, frame, previous)
  sharedHoverStateRef.current.set(callsign, state)
  forgetLaneB(callsign)
  forgetTypeRest(callsign)
  clearRaisedRest(callsign)
  const inContact = isInHoverContact(state, height, frame.displayTime)
  sharedContactStateRef.current.set(callsign, inContact)
  return inContact
}

/** Drop what is known of an aircraft of a hovering type. */
export function forgetHoverState(callsign: string): void {
  sharedHoverStateRef.current.delete(callsign)
}
