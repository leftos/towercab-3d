/**
 * Owns the pitch and roll a landing and the ground give an aircraft: the flare, the nosewheel lowering after it with its
 * state per aircraft, the terrain's slope, and wings level on the ground.
 */

import { FALLBACK_FLARE_PITCH_DEGREES, FLARE_START_ALTITUDE_METERS, NOSEWHEEL_LOWERING_LERP_FACTOR } from '@/constants'
import type { HeightPass } from '@/hooks/interpolation/frameState'
import type { InterpolatedAircraftState } from '@/types/vatsim'
import { heightOverRest } from '@/utils/aircraft/restingHeight'
import { calculateFlarePitch } from '@/utils/geoMath'

/** Consolidated nosewheel transition state per aircraft */
interface NosewheelState {
  transition: { sourcePitch: number; progress: number } | null
  wasInFlare: boolean
  lastFlarePitch: number | null
  groundCommitted: boolean // Prevents flare re-engagement after touchdown
}

/** Per aircraft, its nosewheel transition state */
const sharedNosewheelStateRef = { current: new Map<string, NosewheelState>() }

/**
 * Height above ground for the flare from a source that reports one: over the height the aircraft rests at (its raised
 * rest, else its own resting height, else its type's; never below 0) once there is one, the raw height until then.
 */
function flareHeightAboveGround(callsign: string, aircraftType: string | null, heightAboveGround: number): number {
  // The flare takes the type's resting height before the aircraft's own samples confirm it (owner ruling, TC3D-397)
  const overRest = heightOverRest(callsign, aircraftType, heightAboveGround)
  return overRest === null ? heightAboveGround : Math.max(0, overRest)
}

/** An aircraft's nosewheel transition state, created on first sight. */
function nosewheelStateFor(callsign: string): NosewheelState {
  let nosewheelState = sharedNosewheelStateRef.current.get(callsign)
  if (!nosewheelState) {
    nosewheelState = {
      transition: null,
      wasInFlare: false,
      lastFlarePitch: null,
      groundCommitted: false,
    }
    sharedNosewheelStateRef.current.set(callsign, nosewheelState)
  }
  return nosewheelState
}

/** Release the ground commitment when clearly airborne again (handles go-around / touch-and-go). */
function releaseGroundCommitment(
  nosewheelState: NosewheelState,
  shouldClampToTerrain: boolean,
  altitudeAGLFlare: number,
): void {
  // Both conditions required to prevent false clears from a single noisy datum
  if (nosewheelState.groundCommitted) {
    if (!shouldClampToTerrain && altitudeAGLFlare > FLARE_START_ALTITUDE_METERS) {
      nosewheelState.groundCommitted = false
      nosewheelState.wasInFlare = false
      nosewheelState.lastFlarePitch = null
      nosewheelState.transition = null
    }
  }
}

/** Start the nosewheel lowering on leaving the flare. */
function startNosewheelLowering(nosewheelState: NosewheelState, basePitch: number): void {
  const lastFlarePitch = nosewheelState.lastFlarePitch ?? basePitch + FALLBACK_FLARE_PITCH_DEGREES
  nosewheelState.transition = {
    sourcePitch: lastFlarePitch,
    progress: 0,
  }
  nosewheelState.lastFlarePitch = null
  // Lock: prevent flare re-engagement until clearly airborne again
  nosewheelState.groundCommitted = true
}

/** Pitch the nose up for the flare and notice when the aircraft leaves it. */
function applyFlare(
  entry: InterpolatedAircraftState,
  nosewheelState: NosewheelState,
  altitudeAGLFlare: number,
  orientationIntensity: number,
): void {
  const isDescending = entry.verticalRate < -50 // m/min
  const inFlareZone = altitudeAGLFlare > 0 && altitudeAGLFlare < 15 // meters
  const isInFlare = isDescending && inFlareZone

  const basePitch = entry.interpolatedPitch

  entry.interpolatedPitch = calculateFlarePitch(
    entry.interpolatedPitch,
    altitudeAGLFlare,
    entry.verticalRate, // Already in m/min
    entry.interpolatedGroundspeed,
    orientationIntensity,
  )

  // If currently in flare, store the actual flare pitch for nosewheel transition
  if (isInFlare) {
    nosewheelState.lastFlarePitch = entry.interpolatedPitch
  }

  if (nosewheelState.wasInFlare && !isInFlare && !nosewheelState.transition) {
    startNosewheelLowering(nosewheelState, basePitch)
  }

  nosewheelState.wasInFlare = isInFlare
}

/** Move a nosewheel lowering on by one frame. */
function lowerNosewheel(entry: InterpolatedAircraftState, nosewheelState: NosewheelState): void {
  if (nosewheelState.transition && nosewheelState.transition.progress < 1.0) {
    // Gradually lower nose over ~1 second at 60fps (~60 frames)
    nosewheelState.transition.progress = Math.min(
      1.0,
      nosewheelState.transition.progress + NOSEWHEEL_LOWERING_LERP_FACTOR,
    )

    // smoothstep: x^2 * (3 - 2x) for smooth acceleration/deceleration
    const easedProgress =
      nosewheelState.transition.progress *
      nosewheelState.transition.progress *
      (3 - 2 * nosewheelState.transition.progress)

    // Blend from flare pitch to level (0 degrees)
    entry.interpolatedPitch = nosewheelState.transition.sourcePitch * (1 - easedProgress)

    // Clean up completed transitions
    if (nosewheelState.transition.progress >= 1.0) {
      nosewheelState.transition = null
    }
  }
}

/** Landing flare pitch and the nosewheel lowering after it. */
export function applyFlareAndNosewheel(
  callsign: string,
  entry: InterpolatedAircraftState,
  sampledTerrainHeight: number,
  pass: HeightPass,
  orientationIntensity: number,
): void {
  const nosewheelState = nosewheelStateFor(callsign)

  // Height above ground for the flare: the source's own over the aircraft's resting height (raw until one is
  // learned) when it reports one, else the reported altitude
  // (not corrected) above the terrain sample, both in ellipsoid coords
  const altitudeAGLFlare =
    entry.heightAboveGround !== null
      ? flareHeightAboveGround(callsign, entry.aircraftType, entry.heightAboveGround)
      : pass.reportedEllipsoidHeight - sampledTerrainHeight

  releaseGroundCommitment(nosewheelState, pass.shouldClampToTerrain, altitudeAGLFlare)

  // Only run flare detection when NOT committed to ground
  // Once committed (after first touchdown), flare logic is locked out to prevent
  // nose oscillation from noisy AGL data flickering the isInFlare flag
  if (!nosewheelState.groundCommitted) {
    applyFlare(entry, nosewheelState, altitudeAGLFlare, orientationIntensity)
  }

  // Nosewheel transition runs even when groundCommitted
  lowerNosewheel(entry, nosewheelState)

  // While ground-committed and no active transition, suppress AoA-induced pitch
  // Aircraft may still be >40 kts (isOnGround=false) during rollout, but it's on the ground
  // Terrain slope is added afterwards
  if (nosewheelState.groundCommitted && !nosewheelState.transition) {
    entry.interpolatedPitch = 0
  }
}

/** Pitch a clamped aircraft with the terrain's slope and hold its wings level. */
export function applySlopeAndRoll(entry: InterpolatedAircraftState, pass: HeightPass): void {
  // So ground aircraft "glide" on sloped runways instead of appearing to climb tiny steps. The groundspeed minimum
  // avoids jitter when stationary.
  if (pass.shouldClampToTerrain && pass.terrainSlopeDegrees !== 0 && entry.interpolatedGroundspeed > 2) {
    // The terrain slope should ADD to the current pitch (which may include flare/nosewheel effects)
    // Negative slope (downhill) should pitch nose down, positive (uphill) pitches nose up
    entry.interpolatedPitch += pass.terrainSlopeDegrees
  }

  // Aircraft clamped to terrain should never show roll, regardless of speed.
  // Ground aircraft steer with rudder (yaw only), they don't bank/roll.
  // This handles cases where groundspeed > 40 kts but aircraft is still on ground
  // (e.g., high-speed taxi, takeoff roll, landing rollout).
  if (pass.shouldClampToTerrain) {
    entry.interpolatedRoll = 0
  }
}

/** Drop an aircraft's nosewheel transition state. */
export function forgetNosewheel(callsign: string): void {
  sharedNosewheelStateRef.current.delete(callsign)
}
