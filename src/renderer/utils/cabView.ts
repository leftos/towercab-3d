/**
 * Whether a camera is inside a tower cab, and which parts of the cab and of the tower's window glass
 * the scenery draws for it.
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

/** Which of a tower cab and the two window panes of its tower are drawn. */
export interface CabParts {
  cab: boolean
  darkGlass: boolean
  clearGlass: boolean
}

/**
 * The parts drawn in a frame.
 *
 * @param view - Whether the camera is inside the cab, and whether the cab is drawn from outside
 * @returns The cab inside it, and outside it when drawn from there, through the see-through glass
 *   instead of the dark one. The dark glass stays shown inside, where its back faces are not seen, so
 *   that it goes on casting its shadow.
 */
export function cabParts({ isInside, fromOutside }: { isInside: boolean; fromOutside: boolean }): CabParts {
  const isSeenThrough = !isInside && fromOutside
  return { cab: isInside || fromOutside, darkGlass: !isSeenThrough, clearGlass: isSeenThrough }
}
