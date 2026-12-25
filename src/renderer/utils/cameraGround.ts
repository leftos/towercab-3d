/**
 * Camera ground reads that hold the last fine height while fine tiles reload
 *
 * Tiles come back seconds after the ground reloads, and a camera resting on the ground must not
 * sink or jump meanwhile, so the last fine height read is held for a position near where it was
 * read.
 */

import * as Cesium from 'cesium'
import { haversineDistanceNm } from './aircraft/geoMath'

/** How far from where a fine height was read the camera still uses it, in metres. */
export const CAMERA_GROUND_HOLD_METERS = 500

/** Reads the ground height at a position from a fine rendered tile, or undefined when none covers it. */
export type FineGroundReader = (viewer: Cesium.Viewer, position: Cesium.Cartographic) => number | undefined

/** Ground tells for a camera, holding the last fine height read while fine tiles reload. */
export interface CameraGround {
  /**
   * The fine height at the position when there is one, remembering it; else the remembered height
   * when the position is within CAMERA_GROUND_HOLD_METERS of where it was read; else undefined.
   */
  heightAt(viewer: Cesium.Viewer, position: Cesium.Cartographic): number | undefined
  /** Whether a fine height is there now at the position. */
  isSettled(viewer: Cesium.Viewer, position: Cesium.Cartographic): boolean
  /** Drops the remembered height and position. */
  forget(): void
}

interface RememberedHeight {
  viewer: Cesium.Viewer
  longitude: number
  latitude: number
  height: number
}

/**
 * Create the ground reader for one camera
 *
 * @param readFine - Reads the fine ground height at a position, such as fineGroundHeight
 */
export function createCameraGround(readFine: FineGroundReader): CameraGround {
  let remembered: RememberedHeight | null = null

  function heightAt(viewer: Cesium.Viewer, position: Cesium.Cartographic): number | undefined {
    if (remembered && remembered.viewer !== viewer) remembered = null
    const fine = readFine(viewer, position)
    if (fine !== undefined) {
      remembered = {
        viewer,
        longitude: position.longitude,
        latitude: position.latitude,
        height: fine,
      }
      return fine
    }

    const held = remembered
    if (!held) return undefined
    const distanceMeters =
      haversineDistanceNm(
        Cesium.Math.toDegrees(held.latitude),
        Cesium.Math.toDegrees(held.longitude),
        Cesium.Math.toDegrees(position.latitude),
        Cesium.Math.toDegrees(position.longitude),
      ) * 1852
    return distanceMeters <= CAMERA_GROUND_HOLD_METERS ? held.height : undefined
  }

  function isSettled(viewer: Cesium.Viewer, position: Cesium.Cartographic): boolean {
    return readFine(viewer, position) !== undefined
  }

  function forget(): void {
    remembered = null
  }

  return { heightAt, isSettled, forget }
}
