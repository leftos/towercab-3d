/**
 * Terrain Cache Utilities
 *
 * Functions for reloading the globe's terrain tiles, for telling the scene that its ground changed,
 * and for clearing the terrain tiles cached on disk. Used when terrain flattening changes the ground
 * and by the "clear terrain cache" button.
 */

import * as Cesium from 'cesium'

/** Maximum time to wait for terrain to load (ms) */
const MAX_TERRAIN_WAIT_MS = 2000
/** Check interval when waiting for terrain (ms) */
const TERRAIN_CHECK_INTERVAL_MS = 100
/**
 * Coarsest tile level whose ground is trusted: coarser tiles span more than an airport, so their few
 * vertices there neither draw levelled ground nor report a height close to it while the tiles reload.
 */
export const FINE_TILE_LEVEL = 11

/** A loaded terrain tile, with the mesh it renders and the vertex data of its own terrain. */
interface LoadedTile {
  level: number
  rectangle: Cesium.Rectangle
  data?: { renderedMesh?: unknown; vertexArray?: unknown }
}

/** The parts of the globe's private quadtree that Cesium offers no public way to reach. */
interface GlobeSurface {
  invalidateAllTiles: () => void
  forEachLoadedTile: (visit: (tile: LoadedTile) => void) => void
}

function surfaceOf(globe: Cesium.Globe): GlobeSurface {
  return (globe as unknown as { _surface: GlobeSurface })._surface
}

/**
 * Tell everything that stands on the ground that the ground changed under it
 *
 * Raises the globe's terrainProviderChanged with the provider it already has, so listeners sample
 * the ground again as they do for a new provider.
 *
 * @param viewer - Cesium.Viewer instance
 */
export function announceGroundChange(viewer: Cesium.Viewer): void {
  if (viewer.isDestroyed()) return

  const globe = viewer.scene.globe
  globe.terrainProviderChanged.raiseEvent(globe.terrainProvider)
}

/**
 * Whether the globe holds a tile of a level or finer that meets the bounds
 *
 * @param viewer - Cesium.Viewer instance
 * @param bounds - Area to look in
 * @param coarsestLevel - Coarsest tile level that counts
 */
export function hasFineTileIn(viewer: Cesium.Viewer, bounds: Cesium.Rectangle, coarsestLevel: number): boolean {
  let found = false
  surfaceOf(viewer.scene.globe).forEachLoadedTile((tile) => {
    found ||= tile.level >= coarsestLevel && Cesium.Rectangle.intersection(tile.rectangle, bounds) !== undefined
  })
  return found
}

/**
 * The ground height at a position, only from the deepest rendered tile that covers it when that
 * tile has its own terrain loaded
 *
 * globe.getHeight answers from the deepest rendered tile over the point. Coarse tiles answer
 * hundreds of metres off while the ground reloads, and a fill mesh is rendered from neighbouring
 * tiles before the tile's own terrain arrives, so a height is returned only when the deepest
 * rendered tile is at FINE_TILE_LEVEL or finer and has a vertexArray of its own.
 *
 * @param viewer - Cesium.Viewer instance
 * @param position - Position to read the ground height at
 * @returns Ground height in metres, or undefined when the deepest rendered tile is coarse or a fill
 */
export function fineGroundHeight(viewer: Cesium.Viewer, position: Cesium.Cartographic): number | undefined {
  let deepest: LoadedTile | undefined
  surfaceOf(viewer.scene.globe).forEachLoadedTile((tile) => {
    if (tile.data?.renderedMesh === undefined || !Cesium.Rectangle.contains(tile.rectangle, position)) return
    if (deepest === undefined || tile.level > deepest.level) deepest = tile
  })
  const tile: LoadedTile | undefined = deepest
  if (tile === undefined || tile.level < FINE_TILE_LEVEL || tile.data?.vertexArray === undefined) return undefined
  return viewer.scene.globe.getHeight(position)
}

/**
 * Make the globe drop all its terrain tiles and request them again
 *
 * The tiles are dropped when the next frame is drawn, so the globe still reports them as loaded
 * until then.
 *
 * @param viewer - Cesium.Viewer instance
 * @returns Promise that resolves when the new tiles are loaded, after 2 s at the latest, or when the
 * viewer is destroyed
 */
export function reloadGlobeTiles(viewer: Cesium.Viewer): Promise<void> {
  return new Promise((resolve) => {
    if (viewer.isDestroyed()) {
      resolve()
      return
    }

    const { scene } = viewer
    const { globe } = scene
    surfaceOf(globe).invalidateAllTiles()

    let frameDrawn = false
    const removeFrameListener = scene.postRender.addEventListener(() => {
      frameDrawn = true
    })
    const finish = (): void => {
      removeFrameListener()
      clearInterval(checkTimer)
      clearTimeout(waitTimer)
      resolve()
    }
    const checkTimer = setInterval(() => {
      if (viewer.isDestroyed() || (frameDrawn && globe.tilesLoaded)) finish()
    }, TERRAIN_CHECK_INTERVAL_MS)
    const waitTimer = setTimeout(finish, MAX_TERRAIN_WAIT_MS)

    scene.requestRender()
  })
}

/**
 * Clear the service worker terrain cache (disk cache)
 *
 * This clears cached terrain tiles from the browser's Cache Storage.
 * Call this along with reloadGlobeTiles for a complete cache reset.
 *
 * @returns Promise that resolves when cache is cleared, or rejects if not available
 */
export async function clearDiskTerrainCache(): Promise<void> {
  if (!('caches' in window)) {
    console.warn('[TerrainCache] Cache API not available')
    return
  }

  const cacheNames = await caches.keys()

  // Find terrain-related caches (typically named with 'cesium' or 'terrain')
  const terrainCaches = cacheNames.filter(
    (name) =>
      name.toLowerCase().includes('cesium') ||
      name.toLowerCase().includes('terrain') ||
      name.toLowerCase().includes('tile'),
  )

  for (const cacheName of terrainCaches) {
    await caches.delete(cacheName)
    console.log(`[TerrainCache] Cleared cache: ${cacheName}`)
  }

  // Also try to clear the main runtime cache if it has terrain tiles
  const runtimeCache = await caches.open('runtime-cache')
  const requests = await runtimeCache.keys()

  let deleted = 0
  for (const request of requests) {
    if (
      request.url.includes('terrain') ||
      request.url.includes('quantized-mesh') ||
      request.url.includes('cesiumjs.org') ||
      request.url.includes('cesium.com')
    ) {
      await runtimeCache.delete(request)
      deleted++
    }
  }

  if (deleted > 0) {
    console.log(`[TerrainCache] Cleared ${deleted} terrain entries from runtime-cache`)
  }
}

/**
 * Clear all terrain caches (memory + disk)
 *
 * @param viewer - Cesium.Viewer instance
 * @returns Promise that resolves when all caches are cleared
 */
export async function clearAllTerrainCaches(viewer: Cesium.Viewer): Promise<void> {
  console.log('[TerrainCache] Clearing all terrain caches...')

  await Promise.all([reloadGlobeTiles(viewer), clearDiskTerrainCache()])

  console.log('[TerrainCache] All terrain caches cleared')
}
