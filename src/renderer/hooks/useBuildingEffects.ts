/**
 * useBuildingEffects Hook
 *
 * Sets the building shader's fade uniform from the building detail setting: reduced fades distant
 * window detail by day, full keeps the whole window grid at any range.
 */

import type * as Cesium from 'cesium'
import { useEffect } from 'react'
import type { BuildingEffects } from '@/types'

/**
 * Applies the building detail setting to the OSM buildings tileset's facade shader.
 *
 * @param tileset - OSM buildings tileset, or null while it loads
 * @param effects - 'reduced' sets the fade on; 'full' turns it off
 */
export function useBuildingEffects(tileset: Cesium.Cesium3DTileset | null, effects: BuildingEffects): void {
  useEffect(() => {
    if (!tileset || tileset.isDestroyed()) return
    const shader = tileset.customShader
    if (!shader) return
    shader.setUniform('u_fade', effects === 'reduced' ? 1 : 0)
  }, [tileset, effects])
}
