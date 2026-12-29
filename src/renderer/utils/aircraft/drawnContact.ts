/** The ground contact of an aircraft as the picture draws it, read by the surfaces and the phase detector. */

import { DRAWN_ON_TERRAIN_BLEND_WEIGHT } from '@/constants/rendering'

/**
 * Whether a source without a height above ground is drawn fully on the terrain, from its ground blend weight.
 *
 * @param groundBlendWeight - Ground blend weight (0..1) of this frame
 * @returns Whether the weight is at or above DRAWN_ON_TERRAIN_BLEND_WEIGHT
 */
export function isDrawnOnTerrain(groundBlendWeight: number): boolean {
  return groundBlendWeight >= DRAWN_ON_TERRAIN_BLEND_WEIGHT
}
