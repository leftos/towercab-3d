/**
 * Owns the terrain the rendering layer samples under each aircraft, the ground elevation used without a sample, and the
 * height an aircraft clamped to the terrain is drawn at.
 */

import { GROUND_AIRCRAFT_TERRAIN_OFFSET, TERRAIN_SMOOTHING_LERP_FACTOR } from '@/constants'
import type { TerrainCorrectionState } from '@/hooks/interpolation/frameState'
import { sharedHoverStateRef } from '@/hooks/interpolation/hoverState'
import type { TerrainData } from '@/hooks/useGroundAircraftTerrain'
import { geoidService } from '@/services/GeoidService'
import type { InterpolatedAircraftState } from '@/types/vatsim'
import { TERRAIN_RESAMPLE_DISTANCE_METERS } from '@/utils/aircraft/terrainSampling'
import { nmToMeters } from '@/utils/coordinates'
import { calculateDistanceNM } from '@/utils/geoMath'

// Shared state for terrain correction (injected from rendering layer)
const sharedGroundAircraftTerrainRef = { current: new Map<string, TerrainData>() }
// Note: groundElevationMeters is in MSL for fallback when no terrain sample available
// It will be converted to ellipsoidal using the aircraft's position
export const sharedGroundElevationMetersRef = { current: 0 }

/**
 * Inject terrain correction data into the interpolation system
 *
 * This function allows the rendering layer to provide terrain data that will be
 * used for ground aircraft altitude and pitch correction during interpolation.
 *
 * @param groundAircraftTerrain - Map of terrain data (height and slope) sampled at 10Hz
 * @param groundElevationMetersMsl - Ground elevation at tower/reference position in MSL meters (fallback only)
 */
export function setInterpolationTerrainData(
  groundAircraftTerrain: Map<string, TerrainData>,
  groundElevationMetersMsl: number,
) {
  sharedGroundAircraftTerrainRef.current = groundAircraftTerrain
  sharedGroundElevationMetersRef.current = groundElevationMetersMsl
}

/** Whether an aircraft is drawn within the distance its terrain is not sampled again over of a place. */
function isNearTerrainOf(entry: InterpolatedAircraftState, place: { latitude: number; longitude: number }): boolean {
  const { interpolatedLatitude, interpolatedLongitude } = entry
  const movedNM = calculateDistanceNM(place.latitude, place.longitude, interpolatedLatitude, interpolatedLongitude)
  return nmToMeters(movedNM) <= TERRAIN_RESAMPLE_DISTANCE_METERS
}

/** The terrain sample a hovering type in the air takes among its samples: see `terrainSampleFor`. */
function pairedSampleFor(
  entry: InterpolatedAircraftState,
  sample: TerrainData,
  sourceGroundHeight: number,
): TerrainData | undefined {
  const { paired } = sample
  if (paired === null) return isNearTerrainOf(entry, sample) ? sample : undefined
  if (!entry.sourceGroundIsCurrent) return sample
  if (isNearTerrainOf(entry, paired)) return { ...sample, height: paired.height }
  return { ...sample, height: paired.height + sourceGroundHeight - paired.sourceGroundHeight }
}

/**
 * The terrain an aircraft is drawn over, or undefined without a sample. A hovering type out of contact is drawn at its
 * height over it, so it takes its newest paired sample, moved along to where the aircraft is now by what the ground under
 * it rose in the source's own world: a late sample then hides no hill. Near where that was taken it stands as it is: the
 * source's ground jitters by about half a foot (0.46 ft at the 90th percentile, measured on standing fixed-wing
 * aircraft). With no paired sample, one taken elsewhere may lie under a hill, so only one from here is used.
 *
 * Past the newest sample with a height the source's ground stands still while the aircraft is drawn moving on, so there
 * it takes its newest terrain sample, paired or not, as it is. With a paired one it does so too while it is drawn away
 * from where the source reads the ground (`sourceGroundIsCurrent`), as on its way back from a dropout.
 */
export function terrainSampleFor(entry: InterpolatedAircraftState): TerrainData | undefined {
  const sample = sharedGroundAircraftTerrainRef.current.get(entry.callsign)
  if (sample === undefined || entry.heightAboveGround === null || entry.inContact === true) return sample
  if (entry.sourceGroundHeight === null) return sample
  if (sharedHoverStateRef.current.get(entry.callsign)?.pastSamples) return sample
  return pairedSampleFor(entry, sample, entry.sourceGroundHeight)
}

/** The terrain-clamped height, smoothing the sampled terrain into the aircraft's state. */
export function terrainClampHeight(
  entry: InterpolatedAircraftState,
  terrainState: TerrainCorrectionState,
  sampledTerrainHeight: number | undefined,
): number {
  if (sampledTerrainHeight !== undefined) {
    if (terrainState.smoothedTerrainHeight === 0) {
      terrainState.smoothedTerrainHeight = sampledTerrainHeight
    }
    terrainState.smoothedTerrainHeight +=
      (sampledTerrainHeight - terrainState.smoothedTerrainHeight) * TERRAIN_SMOOTHING_LERP_FACTOR
    return terrainState.smoothedTerrainHeight + GROUND_AIRCRAFT_TERRAIN_OFFSET
  }
  // Fallback: use MSL ground elevation
  const groundEllipsoidHeight = geoidService.mslToEllipsoidal(
    entry.interpolatedLatitude,
    entry.interpolatedLongitude,
    sharedGroundElevationMetersRef.current,
  )
  return groundEllipsoidHeight + GROUND_AIRCRAFT_TERRAIN_OFFSET
}
