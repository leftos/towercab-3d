import * as Cesium from 'cesium'
import { useEffect } from 'react'
import { COARSEST_PAINTED_LEVEL, getWaterPainter, type WaterPainter } from '@/terrain/paintedWaterProvider'
import { hasFineTileIn, reloadGlobeTiles } from '@/utils/terrainCache'
import type { WaterShape } from '@/utils/waterShapes'

function boundsOf(shapes: readonly WaterShape[]): Cesium.Rectangle {
  return Cesium.Rectangle.fromDegrees(
    Math.min(...shapes.map(({ minX }) => minX)),
    Math.min(...shapes.map(({ minY }) => minY)),
    Math.max(...shapes.map(({ maxX }) => maxX)),
    Math.max(...shapes.map(({ maxY }) => maxY)),
  )
}

/** CesiumJS reads a tile's water mask once, so tiles that came with other shapes, or none, have to come again */
function reloadTilesIn(viewer: Cesium.Viewer, bounds: Cesium.Rectangle): void {
  if (hasFineTileIn(viewer, bounds, COARSEST_PAINTED_LEVEL)) void reloadGlobeTiles(viewer)
}

/**
 * Makes the globe of a viewer treat lakes and rivers as water, so that no snow lies on them or blows over them
 *
 * The shapes are painted into the water masks of the terrain's tiles as they arrive, on whichever terrain provider the
 * viewer has. When the shapes change or go, tiles are loaded again only if one they were or would be painted into is held.
 *
 * @param viewer - Initialized Cesium.Viewer instance, or null
 * @param shapes - Lakes and rivers of the current airport, the same array while they stay the same; null for none
 */
export function useWaterShapes(viewer: Cesium.Viewer | null, shapes: readonly WaterShape[] | null): void {
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !shapes?.length) return

    const bounds = boundsOf(shapes)
    let painter: WaterPainter | null = null
    const follow = (provider: Cesium.TerrainProvider | undefined): void => {
      const next = provider instanceof Cesium.CesiumTerrainProvider ? getWaterPainter(provider) : null
      // An announced ground change keeps the provider, whose tiles are painted already
      if (next === painter) return
      painter?.setShapes(null)
      painter = next
      if (!painter) return
      painter.setShapes(shapes)
      reloadTilesIn(viewer, bounds)
    }

    follow(viewer.terrainProvider)
    const stopFollowing = viewer.scene.globe.terrainProviderChanged.addEventListener(follow)
    return () => {
      stopFollowing()
      painter?.setShapes(null)
      if (painter && !viewer.isDestroyed()) reloadTilesIn(viewer, bounds)
    }
  }, [viewer, shapes])
}
