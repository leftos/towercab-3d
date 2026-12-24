/**
 * useBuildingNightLight Hook
 *
 * Dims the OSM buildings tileset at night: cuts the sun's direct light once it is at or below the
 * horizon and dims image-based light only when night darkening dims the ground.
 */

import type * as Cesium from 'cesium'
import { useEffect } from 'react'
import { surfaceLight } from '@/utils/nightBrightness'
import { applySurfaceLight } from '@/utils/surfaceLight'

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
 * Applies the building surface light factors to the OSM buildings tileset whenever the tileset, the
 * sun elevation or a night lighting setting changes.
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
    applySurfaceLight(
      tileset,
      viewer.scene,
      surfaceLight(sunElevation, { lightingEnabled, nightDarkeningEnabled, nightDarkeningIntensity }),
    )
  }, [viewer, tileset, sunElevation, lightingEnabled, nightDarkeningEnabled, nightDarkeningIntensity])
}
