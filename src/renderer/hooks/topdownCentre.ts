/** Where a top-down view is centred */

import type { InterpolatedAircraftState } from '@/types/vatsim'
import { applyPositionOffsets, type GeoPosition, type PositionOffset } from '@/utils/cameraGeometry'

/**
 * The point under a top-down view's camera: the followed aircraft, else the airport's 2D centre, both moved by the
 * view's offsets, else the tower's offset position
 *
 * @param aircraft - The followed aircraft, or undefined when none is followed or it is not drawn
 * @param custom2d - The airport's 2D centre, or null when it has none
 * @param offset - The view's position offsets in meters
 * @param towerPosition - The tower position with the offsets already applied
 * @returns The latitude and longitude in degrees
 */
export function topdownCentre(
  aircraft: InterpolatedAircraftState | undefined,
  custom2d: { lat?: number; lon?: number } | null,
  offset: Pick<PositionOffset, 'x' | 'y'>,
  towerPosition: GeoPosition,
): Pick<GeoPosition, 'latitude' | 'longitude'> {
  const move = { x: offset.x, y: offset.y, z: 0 }
  if (aircraft) {
    const { interpolatedLatitude: latitude, interpolatedLongitude: longitude } = aircraft
    return applyPositionOffsets({ latitude, longitude, height: 0 }, move)
  }
  if (custom2d?.lat !== undefined && custom2d.lon !== undefined) {
    return applyPositionOffsets({ latitude: custom2d.lat, longitude: custom2d.lon, height: 0 }, move)
  }
  return towerPosition
}
