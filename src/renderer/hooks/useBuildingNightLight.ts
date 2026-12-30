/**
 * useBuildingNightLight Hook
 *
 * Dims the OSM buildings tileset with the ground as the sun goes down, and takes the sun's direct light away by sunset.
 */

import type * as Cesium from 'cesium'
import { useEffect } from 'react'
import { surfaceLight } from '@/utils/nightBrightness'
import { applySurfaceLight, DAY_LIGHT } from '@/utils/surfaceLight'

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
      surfaceLight(sunElevation, { lightingEnabled, nightDarkeningEnabled, nightDarkeningIntensity }),
      DAY_LIGHT,
    )
  }, [viewer, tileset, sunElevation, lightingEnabled, nightDarkeningEnabled, nightDarkeningIntensity])
}
