/**
 * useBuildingNightLight Hook
 *
 * Lights the OSM buildings tileset as scenery models are lit (`utils/sceneryLight.ts`): it darkens with
 * the ground, loses the sun's direct light by sunset and its reflections at night, and has its own sky,
 * greyed by day and a grey night sky at night. Its facade shader is told the light outside too.
 */

import type * as Cesium from 'cesium'
import { useEffect } from 'react'
import { applyFacadeLight } from '@/utils/facadeLight'
import type { OutsideLight } from '@/utils/naturalLight'
import { applySceneryLight, watchSkyMap } from '@/utils/sceneryLight'

/**
 * Lights the OSM buildings tileset whenever the tileset or the light outside changes, and again whenever
 * CesiumJS rebuilds its environment map.
 *
 * @param viewer - Cesium viewer (null during initialization)
 * @param tileset - OSM buildings tileset, or null while it loads
 * @param light - The light outside
 */
export function useBuildingNightLight(
  viewer: Cesium.Viewer | null,
  tileset: Cesium.Cesium3DTileset | null,
  light: OutsideLight,
): void {
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !tileset || tileset.isDestroyed()) return
    const applyLight = () => {
      if (viewer.isDestroyed() || tileset.isDestroyed()) return
      applySceneryLight(tileset, light)
      if (tileset.customShader) applyFacadeLight(tileset.customShader, light)
      viewer.scene.requestRender()
    }
    applyLight()
    return watchSkyMap(viewer.scene, tileset, applyLight)
  }, [viewer, tileset, light])
}
