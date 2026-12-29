/**
 * The bounds of the scenery's tower cab that each viewer draws, and the middle of that cab, round which
 * rain and snow are kept out.
 */

import * as Cesium from 'cesium'
import { isInsideCab } from '@/utils/cabView'

/** How far beside the tower viewpoint the middle of a cab can lie, metres; a model whose middle is farther off holds more than the room */
const CAB_MIDDLE_REACH_M = 2.5

const boundsByViewer = new WeakMap<Cesium.Viewer, Cesium.BoundingSphere>()
const scratchOffset = new Cesium.Cartesian3()
const scratchAlong = new Cesium.Cartesian3()

/** Keeps a copy of the bounds of the cab a viewer's scenery holds, or with null forgets them. */
export function setCabBounds(viewer: Cesium.Viewer, bounds: Cesium.BoundingSphere | null): void {
  if (bounds) boundsByViewer.set(viewer, Cesium.BoundingSphere.clone(bounds, boundsByViewer.get(viewer)))
  else boundsByViewer.delete(viewer)
}

/** The bounds of the cab a viewer's scenery holds, or null without a ready one. */
export function cabBoundsOf(viewer: Cesium.Viewer): Cesium.BoundingSphere | null {
  return boundsByViewer.get(viewer) ?? null
}

/**
 * The middle of the cab round a tower viewpoint, at the viewpoint's own height.
 *
 * @param viewpoint - The tower viewpoint in the world
 * @param up - Unit vector upwards at the viewpoint
 * @param bounds - The cab's bounding sphere, or null without a cab
 * @param result - Receives the place
 * @returns `result`: the viewpoint moved level to under or over the sphere's middle, or the viewpoint itself
 *   without a cab, when it is not inside the cab, or when the middle is more than `CAB_MIDDLE_REACH_M` beside it,
 *   as that model holds more than the room
 */
export function cabMiddle(
  viewpoint: Cesium.Cartesian3,
  up: Cesium.Cartesian3,
  bounds: Cesium.BoundingSphere | null,
  result: Cesium.Cartesian3,
): Cesium.Cartesian3 {
  if (!bounds || !isInsideCab(viewpoint, bounds)) return Cesium.Cartesian3.clone(viewpoint, result)
  const offset = Cesium.Cartesian3.subtract(bounds.center, viewpoint, scratchOffset)
  const along = Cesium.Cartesian3.multiplyByScalar(up, Cesium.Cartesian3.dot(offset, up), scratchAlong)
  const level = Cesium.Cartesian3.subtract(offset, along, offset)
  if (Cesium.Cartesian3.magnitude(level) > CAB_MIDDLE_REACH_M) return Cesium.Cartesian3.clone(viewpoint, result)
  return Cesium.Cartesian3.add(viewpoint, level, result)
}
