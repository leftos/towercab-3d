/**
 * Whether a camera is inside a tower cab, which is when the scenery draws it.
 */

import * as Cesium from 'cesium'

/** How far in meters outside a cab's bounding sphere the camera still counts as inside. */
export const CAB_VIEW_MARGIN_M = 0.5

/**
 * Whether the camera is inside a cab.
 *
 * @param camera - Camera position in world coordinates
 * @param bounds - The loaded cab model's bounding sphere
 * @returns True inside the sphere or at most `CAB_VIEW_MARGIN_M` outside it
 */
export function isInsideCab(camera: Cesium.Cartesian3, bounds: Cesium.BoundingSphere): boolean {
  return Cesium.Cartesian3.distance(camera, bounds.center) <= bounds.radius + CAB_VIEW_MARGIN_M
}
