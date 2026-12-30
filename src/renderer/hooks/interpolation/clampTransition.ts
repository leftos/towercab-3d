/**
 * Owns the ease of the drawn height when an aircraft goes onto or off the terrain, and the corrected height it is drawn
 * at.
 */

import { DROP_CONTACT_EASE_MS, DROP_CONTACT_SEEK_MS, HEIGHT_TRANSITION_LERP_FACTOR } from '@/constants'
import type { HeightPass, TerrainCorrectionState } from '@/hooks/interpolation/frameState'
import { confirmedRestingHeight } from '@/hooks/interpolation/typeRest'
import type { InterpolatedAircraftState } from '@/types/vatsim'
import { raisedRestFor } from '@/utils/aircraft/restingHeight'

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
  const elapsed = Math.min(1, Math.max(0, (displayTime - transition.easeStartedAt) / DROP_CONTACT_EASE_MS))
  return elapsed * elapsed * (3 - 2 * elapsed)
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

/** Start a transition when the aircraft changes between clamped and unclamped. */
function startClampTransition(
  callsign: string,
  entry: InterpolatedAircraftState,
  terrainState: TerrainCorrectionState,
  pass: HeightPass,
): void {
  const { targetHeight, shouldClampToTerrain } = pass
  // Track shouldClampToTerrain changes (not just isOnGround) to handle landing transition
  if (terrainState.prevClampState !== shouldClampToTerrain) {
    if (!terrainState.transition || terrainState.transition.target !== targetHeight) {
      // The source is the height the previous frame drew, not the raw interpolated altitude, so a change between ground
      // and airborne states never jumps, mid-transition too
      const startedAt = easesContactChange(callsign, entry, shouldClampToTerrain) ? entry.displayTime : null
      terrainState.transition = {
        source: terrainState.prevCorrectedHeight,
        target: targetHeight,
        progress: 0,
        easeStartedAt: startedAt,
        firstStartedAt: startedAt,
      }
    }
  }
}

/**
 * Keep a timed ease's start at or before the display time. Display time back before the start starts the ease anew from
 * the last drawn height; more than DROP_CONTACT_SEEK_MS before the start it first had, in however many steps, is a
 * seek, which drops it.
 */
function rewindClampEase(terrainState: TerrainCorrectionState, displayTime: number): void {
  const { transition } = terrainState
  if (transition === null || transition.easeStartedAt === null || transition.firstStartedAt === null) return
  if (displayTime >= transition.easeStartedAt) return
  if (transition.firstStartedAt - displayTime > DROP_CONTACT_SEEK_MS) {
    terrainState.transition = null
    return
  }
  transition.source = terrainState.prevCorrectedHeight
  transition.easeStartedAt = displayTime
  transition.progress = 0
}

/** Move an ongoing transition on by this frame and give the corrected height: the target without one. */
function advanceClampTransition(
  entry: InterpolatedAircraftState,
  terrainState: TerrainCorrectionState,
  targetHeight: number,
): number {
  let correctedHeight = targetHeight

  rewindClampEase(terrainState, entry.displayTime)
  if (terrainState.transition && terrainState.transition.progress < 1.0) {
    terrainState.transition.progress = transitionProgress(terrainState.transition, entry.displayTime)
    correctedHeight =
      terrainState.transition.source +
      (terrainState.transition.target - terrainState.transition.source) * terrainState.transition.progress

    // Update target if it changed during transition
    if (terrainState.transition.target !== targetHeight) {
      terrainState.transition.target = targetHeight
    }

    // Clean up completed transitions
    if (terrainState.transition.progress >= 1.0) {
      terrainState.transition = null
    }
  }
  return correctedHeight
}

/** Ease across a change of clamping and write the corrected height to the entry. */
export function applyCorrectedHeight(
  callsign: string,
  entry: InterpolatedAircraftState,
  terrainState: TerrainCorrectionState,
  pass: HeightPass,
): void {
  startClampTransition(callsign, entry, terrainState, pass)
  const correctedHeight = advanceClampTransition(entry, terrainState, pass.targetHeight)

  terrainState.prevClampState = pass.shouldClampToTerrain

  // The shown altitude takes back the resting height wherever the reported height is drawn, so the text matches the
  // source
  entry.interpolatedAltitude = correctedHeight
  entry.reportedAltitude = correctedHeight + pass.restOffset * (1 - pass.groundBlendWeight)

  // Store corrected height for next frame (used as transition source when state changes)
  terrainState.prevCorrectedHeight = correctedHeight
}
