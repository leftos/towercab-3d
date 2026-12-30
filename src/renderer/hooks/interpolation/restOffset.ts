/**
 * Owns what is taken off the height an aircraft is reported at to draw it: its resting height, learned, provisional or
 * raised, and for a hovering type the offset that sits it at its height over the drawn terrain; and the eases between them.
 */

import {
  DROP_CONTACT_EASE_MS,
  DROP_CONTACT_EXIT_HEIGHT_METERS,
  DROP_CONTACT_REST_DROP_HEIGHT_METERS,
  RESTING_HEIGHT_EASE_MS,
  TERRAIN_SMOOTHING_LERP_FACTOR,
} from '@/constants'
import { type HoverDrawing, type RestOffset, sharedRestOffsetStateRef } from '@/hooks/interpolation/frameState'
import { sharedHoverStateRef } from '@/hooks/interpolation/hoverState'
import { provisionalRestFor } from '@/hooks/interpolation/laneB'
import { confirmedRestingHeight } from '@/hooks/interpolation/typeRest'
import type { InterpolatedAircraftState } from '@/types/vatsim'
import { hoverHeightShare } from '@/utils/aircraft/hoverContact'
import { raisedRestShare } from '@/utils/aircraft/raisedRest'
import { isHoveringType, raisedRestFor } from '@/utils/aircraft/restingHeight'

/**
 * The share of a provisional resting height taken off the drawn height at a raw height above ground: all of it up to
 * DROP_CONTACT_EXIT_HEIGHT_METERS, none from DROP_CONTACT_REST_DROP_HEIGHT_METERS, linear between.
 */
function provisionalRestShare(height: number): number {
  const span = DROP_CONTACT_REST_DROP_HEIGHT_METERS - DROP_CONTACT_EXIT_HEIGHT_METERS
  return Math.min(1, Math.max(0, (DROP_CONTACT_REST_DROP_HEIGHT_METERS - height) / span))
}

/** The share an offset takes off at a raw height above ground (`RestOffset`). */
function restOffsetShare(offset: RestOffset, height: number): number {
  if (offset.raised !== undefined) return raisedRestShare(height, offset.raised)
  return offset.fades ? provisionalRestShare(height) : 1
}

/** What an offset takes off (m) at a share of it (`RestOffset`). */
function takenOff({ rest, raised }: RestOffset, share: number): number {
  return raised === undefined ? rest * share : rest + (raised - rest) * share
}

/** Whether two offsets take off something else at the same height. */
function isOtherRestOffset(a: RestOffset, b: RestOffset): boolean {
  return a.rest !== b.rest || a.fades !== b.fades || a.raised !== b.raised
}

/**
 * What is taken off an aircraft's drawn reported height this frame, before any ease: `share` of `rest`. When the source
 * reports a height above ground, all of its resting height: its own, else its type's once its own samples confirm it
 * (`confirmedRestingHeight`), else lane B's provisional resting height, its share fading with the raw height
 * (`provisionalRestShare`), else 0; without that height, 0. While the aircraft has a raised rest, the learned one (0
 * without) and `share` of what the raised one is over it (`raisedRestShare`). Exported for tests.
 */
export function restOffsetTarget(
  callsign: string,
  entry: Pick<InterpolatedAircraftState, 'heightAboveGround' | 'aircraftType'>,
): RestOffset {
  const height = entry.heightAboveGround
  if (height === null) return { rest: 0, fades: false, share: 1 }
  const learned = confirmedRestingHeight(callsign, entry.aircraftType)
  const raised = raisedRestFor(callsign)?.meters
  if (raised !== undefined) return { rest: learned ?? 0, fades: false, share: raisedRestShare(height, raised), raised }
  if (learned !== null) return { rest: learned, fades: false, share: 1 }
  return { rest: provisionalRestFor(callsign) ?? 0, fades: true, share: provisionalRestShare(height) }
}

/**
 * How far below its reported height an aircraft is drawn out of contact (m): `restOffsetTarget`'s offset, so the
 * provisional resting height's share fades from DROP_CONTACT_EXIT_HEIGHT_METERS to
 * DROP_CONTACT_REST_DROP_HEIGHT_METERS with no ease, as a raised one's excess does. A discrete change for an aircraft
 * already drawn (a resting height learned, a provisional or raised one taken or dropped, a switch to a source without
 * height) eases linearly over RESTING_HEIGHT_EASE_MS of frame time from what the old resting height takes off on that
 * frame (its share at that frame's raw height, the last frame's without one), so the drawn height never jumps, and a
 * change where both take off the same, as a provisional one dropped where its share is 0, moves nothing. Frame time
 * going back holds the ease where it is. A seek (`contactHoldAt`) or a playback mode change restarts the offset as at
 * first sight.
 */
function drawnRestOffset(callsign: string, entry: InterpolatedAircraftState, now: number): number {
  const next = restOffsetTarget(callsign, entry)
  const state = sharedRestOffsetStateRef.current.get(callsign)
  if (!state) {
    sharedRestOffsetStateRef.current.set(callsign, {
      ...next,
      residual: 0,
      progress: 1,
      lastFrameTime: now,
      hover: null,
    })
    return takenOff(next, next.share)
  }
  state.progress = Math.min(1, state.progress + Math.max(0, now - state.lastFrameTime) / RESTING_HEIGHT_EASE_MS)
  state.lastFrameTime = now
  const taken = takenOff(next, next.share)
  if (isOtherRestOffset(next, state)) {
    const height = entry.heightAboveGround
    const oldTaken = takenOff(state, height === null ? state.share : restOffsetShare(state, height))
    state.residual = oldTaken + state.residual * (1 - state.progress) - taken
    state.progress = 0
    state.rest = next.rest
    state.fades = next.fades
    state.raised = next.raised
  }
  state.share = next.share
  state.hover = null
  return taken + state.residual * (1 - state.progress)
}

/**
 * What a hovering type's offset is worked out from this frame: the resting height its samples gave (0 before), the height
 * above ground drawn, and the sampled terrain, smoothed as the terrain clamp smooths it.
 */
function hoverDrawingAt(
  callsign: string,
  last: HoverDrawing | null,
  height: number,
  sampledTerrain: number | undefined,
): HoverDrawing {
  const state = sharedHoverStateRef.current.get(callsign)
  const rest = state?.contact?.rest ?? 0
  const pastSamples = state?.pastSamples ?? false
  if (sampledTerrain === undefined) return { rest, height, pastSamples, ground: null }
  // Past the samples the terrain moves by whole samples and is eased to (`isOtherHoverDrawing`), not smoothed
  const isSmoothed = last !== null && !last.pastSamples && !pastSamples
  const from = (isSmoothed ? last.ground : null) ?? sampledTerrain
  return { rest, height, pastSamples, ground: from + (sampledTerrain - from) * TERRAIN_SMOOTHING_LERP_FACTOR }
}

/** Past the samples, a drawn height that moves more than this in a frame (5 ft) is a step: an estimate */
const HOVER_HEIGHT_STEP_METERS = 5 * 0.3048

/**
 * Whether a hovering type's offset moves by a step: another resting height, a terrain sample come or gone, or display
 * time past the newest sample with a height on one frame and not on the other. Past it the terrain is the newest sample's
 * as it is (`terrainSampleFor`), so each one that differs is a step too, and so is a drawn height that moves more than
 * HOVER_HEIGHT_STEP_METERS, as when VATSIM's altitude is first read.
 */
function isOtherHoverDrawing(a: HoverDrawing | null, b: HoverDrawing): boolean {
  if (a === null || a.rest !== b.rest) return true
  return (
    a.pastSamples !== b.pastSamples ||
    (b.pastSamples && (a.ground !== b.ground || Math.abs(b.height - a.height) > HOVER_HEIGHT_STEP_METERS)) ||
    (a.ground === null) !== (b.ground === null)
  )
}

/**
 * How far below its reported altitude a hovering type is drawn out of contact (m), so that low down it sits at its
 * height above ground less its resting height over the drawn terrain, however far off the reported altitude is. That
 * fades to the reported altitude with the height (`hoverHeightShare`). Without a terrain sample the resting height is
 * taken off in its place. A step (`isOtherHoverDrawing`) eases over DROP_CONTACT_EASE_MS of frame time.
 */
function hoverRestOffset(
  callsign: string,
  entry: InterpolatedAircraftState,
  now: number,
  sampledTerrain: number | undefined,
): number {
  const state = sharedRestOffsetStateRef.current.get(callsign)
  const height = entry.heightAboveGround ?? 0
  const hover = hoverDrawingAt(callsign, state?.hover ?? null, height, sampledTerrain)
  const drawnHeight =
    hover.ground === null ? entry.interpolatedAltitude - hover.rest : hover.ground + height - hover.rest
  const rest = (entry.interpolatedAltitude - drawnHeight) * hoverHeightShare(height)
  const next = { rest, fades: false, share: 1, lastFrameTime: now, hover }
  if (!state) {
    sharedRestOffsetStateRef.current.set(callsign, { ...next, residual: 0, progress: 1 })
    return rest
  }
  let { residual } = state
  let progress = Math.min(1, state.progress + Math.max(0, now - state.lastFrameTime) / DROP_CONTACT_EASE_MS)
  if (isOtherHoverDrawing(state.hover, hover)) {
    residual = takenOff(state, state.share) + residual * (1 - progress) - rest
    progress = 0
  }
  sharedRestOffsetStateRef.current.set(callsign, { ...next, residual, progress })
  return rest + residual * (1 - progress)
}

/** What is taken off an aircraft's reported altitude out of contact (m): `hoverRestOffset` or `drawnRestOffset`. */
export function reportedOffset(
  callsign: string,
  entry: InterpolatedAircraftState,
  now: number,
  sampledTerrain: number | undefined,
): number {
  return entry.heightAboveGround !== null && isHoveringType(entry.aircraftType)
    ? hoverRestOffset(callsign, entry, now, sampledTerrain)
    : drawnRestOffset(callsign, entry, now)
}
