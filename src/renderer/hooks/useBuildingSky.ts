/**
 * Building sky hooks
 *
 * Where the OSM buildings tileset's sky light comes from, and whether its buildings cast shadows.
 */

import * as Cesium from 'cesium'
import { useEffect } from 'react'
import type { Airport } from '@/types/airport'
import { holdSkyAt } from '@/utils/environmentMap'
import { feetToMeters } from '@/utils/towerHeight'

/** Without an airport the sky moves only once the camera is this far from where it was made. */
const CAMERA_SKY_STEP_METERS = 50_000

/** An airport's place: its coordinates and its elevation in feet. */
export type BuildingSkyPlace = Pick<Airport, 'lat' | 'lon' | 'elevation'>

function airportGround(airport: BuildingSkyPlace): Cesium.Cartesian3 {
  return Cesium.Cartesian3.fromDegrees(airport.lon, airport.lat, feetToMeters(airport.elevation || 0))
}

function groundBelowCamera(viewer: Cesium.Viewer): Cesium.Cartesian3 {
  const { longitude, latitude } = Cesium.Cartographic.fromCartesian(viewer.camera.positionWC)
  return Cesium.Cartesian3.fromRadians(longitude, latitude, 0)
}

/**
 * Holds the sky below the camera, moving it as the camera travels; returns the listener's removal. Every rendered
 * frame is checked, since `camera.moveEnd` never comes while the camera follows a flying aircraft.
 */
function followCamera(viewer: Cesium.Viewer, tileset: Cesium.Cesium3DTileset): () => void {
  const movedAt = Cesium.Cartesian3.clone(viewer.camera.positionWC)
  holdSkyAt(tileset, groundBelowCamera(viewer))
  return viewer.scene.postRender.addEventListener(() => {
    if (viewer.isDestroyed() || tileset.isDestroyed()) return
    if (Cesium.Cartesian3.distance(viewer.camera.positionWC, movedAt) <= CAMERA_SKY_STEP_METERS) return
    Cesium.Cartesian3.clone(viewer.camera.positionWC, movedAt)
    holdSkyAt(tileset, groundBelowCamera(viewer))
  })
}

/**
 * Holds the OSM buildings tileset's sky light at the airport's ground, so that it follows up and down
 * there; without an airport, at the ground below the camera.
 *
 * @param viewer - Cesium viewer (null during initialization)
 * @param tileset - OSM buildings tileset, or null while it loads
 * @param airport - Selected airport, or null without one
 */
export function useBuildingSky(
  viewer: Cesium.Viewer | null,
  tileset: Cesium.Cesium3DTileset | null,
  airport: BuildingSkyPlace | null,
): void {
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !tileset || tileset.isDestroyed()) return
    if (!airport) return followCamera(viewer, tileset)
    holdSkyAt(tileset, airportGround(airport))
  }, [viewer, tileset, airport])
}

/**
 * Buildings cast shadows on the ground and take none on their walls.
 *
 * @param tileset - OSM buildings tileset, or null while it loads
 * @param castShadows - Whether buildings cast shadows
 */
export function useBuildingShadowMode(tileset: Cesium.Cesium3DTileset | null, castShadows: boolean): void {
  useEffect(() => {
    if (!tileset) return
    tileset.shadows = castShadows ? Cesium.ShadowMode.CAST_ONLY : Cesium.ShadowMode.DISABLED
  }, [tileset, castShadows])
}
