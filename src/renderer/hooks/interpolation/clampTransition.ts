/**
 * Owns the ease of the drawn height when an aircraft goes onto or off the terrain, and the corrected height it is drawn
 * at.
 */

import {
  DROP_CONTACT_EASE_MS,
  DROP_CONTACT_SEEK_MS,
  HEIGHT_TRANSITION_LERP_FACTOR,
  LIFTOFF_EASE_MAX_GAP_METERS,
  LIFTOFF_EASE_MAX_MS,
  LIFTOFF_EASE_MIN_MS,
  LIFTOFF_EASE_MS_PER_METER,
} from '@/constants'
import type {
  ClampTransition,
  HeightPass,
  LiftoffTransition,
  TerrainCorrectionState,
} from '@/hooks/interpolation/frameState'
import { confirmedRestingHeight } from '@/hooks/interpolation/typeRest'
import type { InterpolatedAircraftState } from '@/types/vatsim'
import { raisedRestFor } from '@/utils/aircraft/restingHeight'

/** A smoothstep of `share`, held within 0 to 1. */
function smoothstep(share: number): number {
  const held = Math.min(1, Math.max(0, share))
  return held * held * (3 - 2 * held)
}

/**
 * The next progress of a height transition: a smoothstep over DROP_CONTACT_EASE_MS of display time from its start for
 * a change of contact without a resting height or into contact over a raised rest, else HEIGHT_TRANSITION_LERP_FACTOR
 * more than the last frame's (~15 frames, ~0.25 s at 60 fps). Exported for tests.
 */
export function transitionProgress(
  transition: { progress: number; easeStartedAt: number | null },
  displayTime: number,
): number {
  if (transition.easeStartedAt === null) return Math.min(1.0, transition.progress + HEIGHT_TRANSITION_LERP_FACTOR)
  return smoothstep((displayTime - transition.easeStartedAt) / DROP_CONTACT_EASE_MS)
}

/**
 * Whether a change of contact moves the aircraft by an unknown height, so it eases over DROP_CONTACT_EASE_MS of display
 * time rather than a few frames: into contact over a raised rest, or either way while the aircraft has neither that nor
 * a resting height of its own or a confirmed one of its type.
 */
function easesContactChange(callsign: string, entry: InterpolatedAircraftState, clamped: boolean): boolean {
  if (entry.heightAboveGround === null || entry.inContact !== clamped) return false
  if (raisedRestFor(callsign) !== null) return clamped
  return confirmedRestingHeight(callsign, entry.aircraftType) === null
}

/** The ease of a liftoff that started at frame time `startedAt` with `gap` (m) left, over a time in proportion to it. */
function liftoffEase(gap: number, startedAt: number): LiftoffTransition {
  const proportionalMs = Math.abs(gap) * LIFTOFF_EASE_MS_PER_METER
  const durationMs = Math.min(LIFTOFF_EASE_MAX_MS, Math.max(LIFTOFF_EASE_MIN_MS, proportionalMs))
  return { kind: 'liftoff', gap, durationMs, startedAt }
}

/** Start an ease from the last drawn height to `target`, on display time from `startedAt` or, when null, by the frame. */
function startClampEase(terrainState: TerrainCorrectionState, target: number, startedAt: number | null): void {
  const { transition, prevCorrectedHeight } = terrainState
  if (transition?.kind === 'clamp' && transition.target === target) return
  // The source is the height the previous frame drew, not the raw interpolated altitude, so a change between ground
  // and airborne states never jumps, mid-transition too
  terrainState.transition = {
    kind: 'clamp',
    source: prevCorrectedHeight,
    target,
    progress: 0,
    easeStartedAt: startedAt,
    firstStartedAt: startedAt,
  }
}

/**
 * Start a transition when the aircraft changes between clamped and unclamped: a liftoff's ease when it leaves the
 * ground by a known height of at most LIFTOFF_EASE_MAX_GAP_METERS, else one between two heights. A liftoff's ease
 * starts at the last frame, `stepMs` of frame time ago; with time gone back there is none.
 */
function startClampTransition(
  callsign: string,
  entry: InterpolatedAircraftState,
  terrainState: TerrainCorrectionState,
  pass: HeightPass,
  stepMs: number,
): void {
  const { targetHeight, shouldClampToTerrain } = pass
  // Track shouldClampToTerrain changes (not just isOnGround) to handle landing transition
  if (terrainState.prevClampState === shouldClampToTerrain) return
  const timed = easesContactChange(callsign, entry, shouldClampToTerrain)
  const gap = terrainState.prevCorrectedHeight - targetHeight
  if (!shouldClampToTerrain && !timed && Math.abs(gap) <= LIFTOFF_EASE_MAX_GAP_METERS) {
    terrainState.transition = stepMs < 0 ? null : liftoffEase(gap, entry.timestamp - stepMs)
    return
  }
  startClampEase(terrainState, targetHeight, timed ? entry.displayTime : null)
}

/**
 * Keep an ease on display time started at or before the display time. Display time back before the start starts the ease
 * anew from the last drawn height; more than DROP_CONTACT_SEEK_MS before the start it first had, in however many steps,
 * is a seek, which drops it.
 */
function rewindEase(terrainState: TerrainCorrectionState, displayTime: number): void {
  const { transition, prevCorrectedHeight } = terrainState
  if (transition?.kind !== 'clamp') return
  const { easeStartedAt, firstStartedAt } = transition
  if (easeStartedAt === null || firstStartedAt === null || displayTime >= easeStartedAt) return
  if (firstStartedAt - displayTime > DROP_CONTACT_SEEK_MS) {
    terrainState.transition = null
  } else {
    transition.source = prevCorrectedHeight
    transition.easeStartedAt = displayTime
    transition.progress = 0
  }
}

/**
 * The height of a liftoff's ease at frame time `now`: never under the sampled terrain, unless the target is. The ease
 * ends once its time is over or time is back before its start.
 */
function liftoffHeight(
  terrainState: TerrainCorrectionState,
  ease: LiftoffTransition,
  now: number,
  pass: HeightPass,
): number {
  const { targetHeight, terrainClampedHeight, sampledTerrainHeight } = pass
  const elapsed = (now - ease.startedAt) / ease.durationMs
  if (elapsed < 0 || elapsed >= 1) {
    terrainState.transition = null
    return targetHeight
  }
  const height = targetHeight + ease.gap * (1 - smoothstep(elapsed))
  // Without a sample the terrain height is the reference airport's, which may not be the runway's
  if (sampledTerrainHeight === undefined) return height
  return Math.max(height, Math.min(targetHeight, terrainClampedHeight))
}

/** The height of an ease between two heights, moved on by this frame; the ease ends once it reaches its target. */
function clampEaseHeight(
  terrainState: TerrainCorrectionState,
  ease: ClampTransition,
  displayTime: number,
  targetHeight: number,
): number {
  ease.progress = transitionProgress(ease, displayTime)
  const height = ease.source + (ease.target - ease.source) * ease.progress
  // Head for the target as it moves
  ease.target = targetHeight
  if (ease.progress >= 1.0) terrainState.transition = null
  return height
}

/** Move an ongoing transition on by this frame and give the corrected height: the target without one. */
function advanceTransition(
  terrainState: TerrainCorrectionState,
  entry: InterpolatedAircraftState,
  pass: HeightPass,
): number {
  rewindEase(terrainState, entry.displayTime)
  const { transition } = terrainState
  if (transition === null) return pass.targetHeight
  if (transition.kind === 'liftoff') return liftoffHeight(terrainState, transition, entry.timestamp, pass)
  return clampEaseHeight(terrainState, transition, entry.displayTime, pass.targetHeight)
}

/**
 * Ease across a change of clamping and write the corrected height to the entry. Frame time moving more than
 * DROP_CONTACT_SEEK_MS either way is a seek, which drops any ease, starts none and draws the target.
 */
export function applyCorrectedHeight(
  callsign: string,
  entry: InterpolatedAircraftState,
  terrainState: TerrainCorrectionState,
  pass: HeightPass,
): void {
  const now = entry.timestamp
  const stepMs = now - (terrainState.lastFrameAt ?? now)
  if (Math.abs(stepMs) > DROP_CONTACT_SEEK_MS) terrainState.transition = null
  else startClampTransition(callsign, entry, terrainState, pass, stepMs)
  const correctedHeight = advanceTransition(terrainState, entry, pass)

  terrainState.lastFrameAt = now
  terrainState.prevClampState = pass.shouldClampToTerrain

  // The shown altitude takes back the resting height wherever the reported height is drawn, so the text matches the
  // source
  entry.interpolatedAltitude = correctedHeight
  entry.reportedAltitude = correctedHeight + pass.restOffset * (1 - pass.groundBlendWeight)

  // Store corrected height for next frame (used as transition source when state changes)
  terrainState.prevCorrectedHeight = correctedHeight
}
