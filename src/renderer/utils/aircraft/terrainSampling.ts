/** Which aircraft the terrain under is sampled for (`useGroundAircraftTerrain`), and how often. */

import { GROUNDSPEED_THRESHOLD_KNOTS, LOW_ALTITUDE_AGL_THRESHOLD_M } from '@/constants/rendering'
import type { InterpolatedAircraftState } from '@/types/vatsim'
import { HOVER_FADE_END_METERS } from '@/utils/aircraft/hoverContact'
import { isHoveringType } from '@/utils/aircraft/restingHeight'

/** How often the terrain under the aircraft is sampled (ms) */
export const TERRAIN_SAMPLE_INTERVAL_MS = 333

/** An aircraft's terrain is sampled again once it has moved this far (m) */
export const TERRAIN_RESAMPLE_DISTANCE_METERS = 2

/**
 * The terrain and the ground in the source's own world at one place and instant (m, ellipsoidal), so the terrain
 * elsewhere follows from how the source's ground differs there
 */
export interface PairedTerrain {
  height: number
  sourceGroundHeight: number
  /** Where both are (degrees) */
  latitude: number
  longitude: number
}

/** What a terrain sample is paired with: the source's ground where the aircraft is drawn, or null while it is unknown. */
export function pairableSourceGround(
  aircraft: Pick<InterpolatedAircraftState, 'sourceGroundHeight' | 'sourceGroundIsCurrent'>,
): number | null {
  return aircraft.sourceGroundIsCurrent ? aircraft.sourceGroundHeight : null
}

/**
 * The newest terrain sample with a source ground to compare it with, once another sample is in: an unpaired one never
 * replaces it.
 *
 * @param last - The newest paired sample before
 * @param sample - The new sample, with `pairableSourceGround` as it was asked for
 */
export function pairedTerrainAfter(
  last: PairedTerrain | null | undefined,
  {
    height,
    latitude,
    longitude,
    sourceGroundHeight,
  }: Omit<PairedTerrain, 'sourceGroundHeight'> & Pick<InterpolatedAircraftState, 'sourceGroundHeight'>,
): PairedTerrain | null {
  if (sourceGroundHeight === null) return last ?? null
  return { height, latitude, longitude, sourceGroundHeight }
}

/**
 * Whether the terrain under an aircraft is sampled: under 40 kt, low over the airport, or, for a type that hovers, while
 * its height above ground decides its drawn height, however high the ground there is over the airport.
 *
 * @param aircraft - The aircraft as last drawn
 * @param heightOverAirport - Its drawn height over the airport's elevation (m)
 */
export function isTerrainSampled(
  aircraft: Pick<InterpolatedAircraftState, 'interpolatedGroundspeed' | 'aircraftType' | 'heightAboveGround'>,
  heightOverAirport: number,
): boolean {
  const { interpolatedGroundspeed, aircraftType, heightAboveGround } = aircraft
  if (interpolatedGroundspeed < GROUNDSPEED_THRESHOLD_KNOTS || heightOverAirport < LOW_ALTITUDE_AGL_THRESHOLD_M)
    return true
  return heightAboveGround !== null && heightAboveGround < HOVER_FADE_END_METERS && isHoveringType(aircraftType)
}
