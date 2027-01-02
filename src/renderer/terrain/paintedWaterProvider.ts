import * as Cesium from 'cesium'
import RBush, { type BBox } from 'rbush'
import { paintWater } from '@/terrain/waterPaint'
import type { WaterShape } from '@/utils/waterShapes'

/**
 * Coarsest tile level that lakes are painted into, about 1.2 km a texel: coarser tiles are drawn only farther off than the
 * shapes reach.
 */
export const COARSEST_PAINTED_LEVEL = 6

/** Paints lakes and rivers into the water masks of one terrain provider's tiles */
export interface WaterPainter {
  /** Sets the shapes that every tile arriving from now on is painted with; null for none */
  setShapes(shapes: readonly WaterShape[] | null): void
}

function degreesOf(rectangle: Cesium.Rectangle): BBox {
  return {
    minX: Cesium.Math.toDegrees(rectangle.west),
    minY: Cesium.Math.toDegrees(rectangle.south),
    maxX: Cesium.Math.toDegrees(rectangle.east),
    maxY: Cesium.Math.toDegrees(rectangle.north),
  }
}

/** Paints the shapes that meet a tile into its mask; a tile without a mask of its own borrows that of a tile above it */
function paintTile(terrainData: Cesium.TerrainData, tile: BBox, shapes: RBush<WaterShape>): void {
  const mask: unknown = terrainData.waterMask
  if (!(mask instanceof Uint8Array)) return
  const met = shapes.search(tile)
  if (met.length === 0) return
  const painted = paintWater(mask, tile, met)
  // CesiumJS gives the mask by a getter alone, so the tile gets a property of its own in front of it
  if (painted) Object.defineProperty(terrainData, 'waterMask', { value: painted })
}

function createWaterPainter(provider: Cesium.CesiumTerrainProvider): WaterPainter {
  let index: RBush<WaterShape> | null = null
  const requestTile = provider.requestTileGeometry.bind(provider)

  provider.requestTileGeometry = (x, y, level, request) => {
    const promise = requestTile(x, y, level, request)
    if (!promise || level < COARSEST_PAINTED_LEVEL) return promise
    return promise.then((terrainData) => {
      // Looked up now, not at the request: the shapes may have changed while the tile was in flight
      if (index) paintTile(terrainData, degreesOf(provider.tilingScheme.tileXYToRectangle(x, y, level)), index)
      return terrainData
    })
  }

  return {
    setShapes(shapes) {
      index = shapes && new RBush<WaterShape>().load(shapes)
    },
  }
}

const painters = new WeakMap<Cesium.CesiumTerrainProvider, WaterPainter>()

/**
 * The painter of a terrain provider's water, which wraps the provider the first time it is asked for
 *
 * Wrapping overrides `requestTileGeometry` in place and leaves the tiles alone until shapes are set. It works before and
 * after `getFlatteningTerrainProvider` alike, since levelled tiles are built with the mask of the tile they came from.
 */
export function getWaterPainter(provider: Cesium.CesiumTerrainProvider): WaterPainter {
  let painter = painters.get(provider)
  if (!painter) {
    painter = createWaterPainter(provider)
    painters.set(provider, painter)
  }
  return painter
}
