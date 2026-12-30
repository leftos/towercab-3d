/**
 * useBuildingNightLight Hook
 *
 * Lights the OSM buildings tileset as scenery models are lit (`utils/sceneryLight.ts`): cuts the
 * sun's direct light once it is at or below the horizon, dims image-based light only when night
 * darkening dims the ground, cuts reflections at night, and writes the tileset's own sky greyed by
 * day and as a grey night sky at night.
 */

import type * as Cesium from 'cesium'
import { useEffect } from 'react'
import { applySceneryLight, watchSkyMap } from '@/utils/sceneryLight'

export interface BuildingNightLightOptions {
  /** Sun elevation in degrees at the camera, or null before it is known */
  sunElevation: number | null
  /** Whether Cesium sun lighting is on */
  lightingEnabled: boolean
  /** Whether night darkening applies (the setting is on) */
  nightDarkeningEnabled: boolean
  /** Night darkening intensity setting (0.0-1.0) */
  nightDarkeningIntensity: number
}

/**
 * Lights the OSM buildings tileset whenever the tileset, the sun elevation or a night lighting
 * setting changes, and again whenever CesiumJS rebuilds its environment map.
 *
 * @param viewer - Cesium viewer (null during initialization)
 * @param tileset - OSM buildings tileset, or null while it loads
 * @param options - Sun elevation and night lighting settings
 */
export function useBuildingNightLight(
  viewer: Cesium.Viewer | null,
  tileset: Cesium.Cesium3DTileset | null,
  options: BuildingNightLightOptions,
): void {
  const { sunElevation, lightingEnabled, nightDarkeningEnabled, nightDarkeningIntensity } = options

  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !tileset || tileset.isDestroyed()) return
    const settings = { lightingEnabled, nightDarkeningEnabled, nightDarkeningIntensity }
    const light = () => {
      if (viewer.isDestroyed() || tileset.isDestroyed()) return
      applySceneryLight(tileset, viewer.scene, sunElevation, settings)
      viewer.scene.requestRender()
    }
    light()
    return watchSkyMap(viewer.scene, tileset, light)
  }, [viewer, tileset, sunElevation, lightingEnabled, nightDarkeningEnabled, nightDarkeningIntensity])
}
