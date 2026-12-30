/**
 * Owns the two heights an aircraft can be drawn at, clamped to the terrain and as reported, and the weight that blends
 * between them near the ground.
 */

import {
  DEPARTURE_BLEND_END_AGL,
  DEPARTURE_BLEND_START_AGL,
  GROUND_AIRCRAFT_TERRAIN_OFFSET,
  LANDING_BLEND_DESCENT_RATE,
  LANDING_BLEND_END_AGL,
  LANDING_BLEND_START_AGL,
} from '@/constants'
import type { HeightPass, TerrainCorrectionState } from '@/hooks/interpolation/frameState'
import { terrainClampHeight } from '@/hooks/interpolation/terrainHeight'
import type { InterpolatedAircraftState } from '@/types/vatsim'
import { isHoveringType } from '@/utils/aircraft/restingHeight'

/**
 * Whether an aircraft is on the ground because it is under 5 kt: any but one of a hovering type whose height above
 * ground says it is out of contact.
 */
function isSlowOnGround(entry: InterpolatedAircraftState): boolean {
  if (entry.interpolatedGroundspeed >= 5) return false
  return entry.heightAboveGround === null || entry.inContact === true || !isHoveringType(entry.aircraftType)
}

/** The two heights the ground blend is between: terrain-clamped and reported. */
export function measureCandidateHeights(
  entry: InterpolatedAircraftState,
  terrainState: TerrainCorrectionState,
  pass: HeightPass,
): void {
  pass.terrainClampedHeight = terrainClampHeight(entry, terrainState, pass.sampledTerrainHeight)

  // Airborne aircraft are drawn at their reported (already ellipsoidal) altitude. Near the ground the
  // ground offset fades out over the first 30 m AGL so the hand-off from the terrain clamp is continuous.
  let flyingOffset = 0
  if (pass.sampledTerrainHeight !== undefined) {
    const transitionProgress = Math.min(1.0, Math.max(0, pass.altitudeAGL / 30))
    flyingOffset = GROUND_AIRCRAFT_TERRAIN_OFFSET * (1 - transitionProgress)
  }
  pass.reportedHeightWithOffset = pass.drawnReportedHeight + flyingOffset
}

/**
 * The blend weight of a low aircraft by height: at DEPARTURE_BLEND_START_AGL (5m) or below full ground (1), at
 * DEPARTURE_BLEND_END_AGL (35m) full airborne (0).
 */
function departureBlendWeight(altitudeAGL: number): number {
  const blendRange = DEPARTURE_BLEND_END_AGL - DEPARTURE_BLEND_START_AGL
  if (altitudeAGL <= DEPARTURE_BLEND_START_AGL) return 1.0
  return Math.min(1.0, Math.max(0, 1.0 - (altitudeAGL - DEPARTURE_BLEND_START_AGL) / blendRange))
}

/** The blend weight from a source that reports its height above ground. */
function reportedHeightBlendWeight(entry: InterpolatedAircraftState, pass: HeightPass): number {
  // On the sampled terrain in contact, at the reported height otherwise (kept above the terrain). Without a terrain
  // sample the reported height stands, since the reference airport's elevation may not be the field the aircraft is
  // on. The landing and departure blends are for sources without that height.
  const sampled = pass.sampledTerrainHeight !== undefined
  const terrainAboveReported = sampled && pass.terrainClampedHeight > pass.reportedHeightWithOffset
  return sampled && (entry.inContact || terrainAboveReported) ? 1.0 : 0
}

/** The blend weight when neither a source ground flag nor the terrain decides it. */
function unflaggedBlendWeight(entry: InterpolatedAircraftState, pass: HeightPass): number {
  // Get vertical rate for landing detection (m/min, negative = descending)
  const verticalRate = entry.verticalRate ?? 0
  const { altitudeAGL } = pass

  if (verticalRate < LANDING_BLEND_DESCENT_RATE && altitudeAGL < LANDING_BLEND_START_AGL) {
    // LANDING: Aircraft is descending and low - blend toward terrain
    // Only applies for sources without authoritative ground state (VATSIM HTTP polling)
    // At LANDING_BLEND_START_AGL (50m): start blending (weight = 0)
    // At LANDING_BLEND_END_AGL (10m): full ground (weight = 1)
    const blendRange = LANDING_BLEND_START_AGL - LANDING_BLEND_END_AGL
    pass.groundBlendDescending = true
    return Math.min(1.0, Math.max(0, (LANDING_BLEND_START_AGL - altitudeAGL) / blendRange))
  }
  // GROUND/DEPARTURE: Low altitude aircraft - clamp to terrain or blend toward reported
  // This catches:
  // - Taxiing aircraft (AGL ≈ 0 or slightly negative due to GPS error)
  // - Departing aircraft (AGL 0-35m)
  if (altitudeAGL < DEPARTURE_BLEND_END_AGL) return departureBlendWeight(altitudeAGL)
  // Fully airborne - use reported altitude
  return 0
}

/** The blend weight from a source without a height above ground. */
function heightlessBlendWeight(entry: InterpolatedAircraftState, pass: HeightPass): number {
  const sampled = pass.sampledTerrainHeight !== undefined
  // Source ground flag (RealTraffic's ADS-B ground bit) confirms aircraft is on ground - trust it over computed AGL
  // This is more reliable than altitude-based detection when MSL/ellipsoidal conversion has errors
  if (entry.isOnGround === true && sampled) return 1.0
  // Terrain higher than reported = prevent going underground
  if (sampled && pass.terrainClampedHeight > pass.reportedHeightWithOffset) return 1.0
  if (entry.isOnGround === false) {
    // Source ground flag confirms aircraft is airborne AND well above ground
    // Skip progressive blending - trust reported altitude fully
    if (pass.altitudeAGL >= DEPARTURE_BLEND_END_AGL) return 0
    // Source says airborne but aircraft is still very close to ground
    // Use progressive departure blend instead of snapping to reported altitude,
    // which prevents visible oscillation when the ground flag toggles rapidly
    return departureBlendWeight(pass.altitudeAGL)
  }
  return unflaggedBlendWeight(entry, pass)
}

/**
 * The ground blend weight (0 = fully airborne/reported, 1 = fully on terrain). Instead of binary ground/air clamping,
 * the height blends progressively between terrain and reported, which eliminates the visual "pop" when crossing
 * altitude thresholds.
 */
function groundBlendWeightFor(entry: InterpolatedAircraftState, pass: HeightPass): number {
  // Very low speed = on the ground, full terrain clamping
  if (isSlowOnGround(entry)) return 1.0
  if (entry.heightAboveGround !== null) return reportedHeightBlendWeight(entry, pass)
  return heightlessBlendWeight(entry, pass)
}

/** Blend between the terrain and reported heights into the height the aircraft heads for. */
export function applyGroundBlend(
  entry: InterpolatedAircraftState,
  terrainState: TerrainCorrectionState,
  pass: HeightPass,
): void {
  pass.groundBlendDescending = false
  const groundBlendWeight = groundBlendWeightFor(entry, pass)
  pass.groundBlendWeight = groundBlendWeight
  pass.targetHeight =
    pass.terrainClampedHeight * groundBlendWeight + pass.reportedHeightWithOffset * (1 - groundBlendWeight)

  // For state transition tracking, consider "clamped" if blend weight > 0.5
  pass.shouldClampToTerrain = groundBlendWeight > 0.5

  // A source without a height above ground takes its contact from the drawn result, so the gear has one input
  if (entry.heightAboveGround === null) {
    entry.inContact = pass.shouldClampToTerrain
  }
  entry.groundBlendWeight = groundBlendWeight
  entry.groundBlendDescending = pass.groundBlendDescending

  // Reset smoothed terrain height for aircraft that are truly airborne
  if (groundBlendWeight === 0 && pass.sampledTerrainHeight !== undefined && pass.altitudeAGL > 50) {
    terrainState.smoothedTerrainHeight = 0
  } else if (groundBlendWeight === 0 && pass.sampledTerrainHeight === undefined) {
    terrainState.smoothedTerrainHeight = 0
  }
}
