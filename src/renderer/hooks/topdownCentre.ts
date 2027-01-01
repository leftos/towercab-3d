/** Where a top-down view is centred */

import type { ResolvedView2dPosition } from '@/types/mod'
import type { InterpolatedAircraftState } from '@/types/vatsim'
import {
  applyPositionOffsets,
  type GeoPosition,
  type PositionOffset,
  topdownCentrePosition,
  topdownPoint,
} from '@/utils/cameraGeometry'

/**
 * The point under a top-down view's camera: the followed aircraft, else the airport's 2D centre, both moved by the
 * view's offsets, else the tower's offset position. Offsets from a 2D centre count from its view origin.
 *
 * @param aircraft - The followed aircraft, or undefined when none is followed or it is not drawn
 * @param custom2d - The airport's 2D centre, or null when it has none
 * @param offset - The view's position offsets in meters
 * @param towerPosition - The tower position with the offsets already applied
 * @returns The latitude and longitude in degrees
 */
export function topdownCentre(
  aircraft: InterpolatedAircraftState | undefined,
  custom2d: Pick<ResolvedView2dPosition, 'lat' | 'lon' | 'viewOrigin'> | null,
  offset: Pick<PositionOffset, 'x' | 'y'>,
  towerPosition: GeoPosition,
): Pick<GeoPosition, 'latitude' | 'longitude'> {
  if (aircraft) {
    const { interpolatedLatitude: latitude, interpolatedLongitude: longitude } = aircraft
    return applyPositionOffsets({ latitude, longitude, height: 0 }, { x: offset.x, y: offset.y, z: 0 })
  }
  const centre = topdownCentrePosition(custom2d)
  return centre ? topdownPoint(centre, offset) : towerPosition
}
