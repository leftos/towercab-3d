import type { Viewer } from 'cesium'
import { useEffect, useRef } from 'react'

/** Forced frames per flush; Cesium only evicts tiles while it renders */
const FLUSH_FRAMES = 10

/**
 * Hides the globe and forces renders with a one-tile cache, so Cesium drops the tiles it holds.
 *
 * @param viewer - Viewer to flush
 * @param onEvicted - Runs once the tiles are gone, with the globe still hidden
 * @param onDestroyed - Runs instead when the viewer is destroyed on the way
 */
function evictTiles(viewer: Viewer, onEvicted: () => void, onDestroyed: () => void): void {
  const { scene } = viewer
  scene.globe.show = false
  scene.globe.tileCacheSize = 1

  let renderCount = 0
  const forceEviction = () => {
    if (viewer.isDestroyed()) {
      onDestroyed()
      return
    }
    // Request then render the frame so the eviction pass runs even on a request-render viewer
    scene.requestRender()
    scene.render()
    renderCount++
    if (renderCount < FLUSH_FRAMES) {
      requestAnimationFrame(forceEviction)
    } else {
      onEvicted()
    }
  }
  requestAnimationFrame(forceEviction)
}

/**
 * Keeps a viewer's terrain detail and in-memory tile cache at the given values
 *
 * ## Error Change Strategy
 * When the error changes at runtime, we must evict old tiles before loading
 * new ones to prevent memory spikes. The eviction process:
 * 1. Hide globe to stop new tile requests
 * 2. Reduce cache to 1 tile to force eviction
 * 3. Force 10 render cycles (Cesium only evicts during renders)
 * 4. Set the newest wanted error and cache size, and show the globe
 *
 * This prevents the scenario where both old and new tiles compete for memory,
 * potentially causing 2-3x memory usage spikes. A change that arrives during the
 * process is not written at once: step 4 picks it up.
 *
 * @param viewer - Initialized Cesium.Viewer instance
 * @param screenSpaceError - Cesium's maximumScreenSpaceError for this viewport
 * @param tileCacheSize - Number of tiles this viewport caches in memory
 *
 * @example
 * ```tsx
 * const { terrainScreenSpaceError, tileCacheSize } = resolveViewportGraphics(settings, isInset)
 * useTerrainQuality(viewer, terrainScreenSpaceError, tileCacheSize)
 * ```
 */
export function useTerrainQuality(viewer: Viewer | null, screenSpaceError: number, tileCacheSize: number) {
  const wantedErrorRef = useRef(screenSpaceError)
  const wantedCacheSizeRef = useRef(tileCacheSize)
  const mountedViewerRef = useRef<Viewer | null>(null)
  // Keyed by viewer, so a flush cut short by a viewer's destruction cannot block its replacement
  const flushingViewersRef = useRef(new WeakSet<Viewer>())

  useEffect(() => {
    wantedErrorRef.current = screenSpaceError
    if (!viewer || viewer.isDestroyed()) return
    const flushing = flushingViewersRef.current
    if (flushing.has(viewer)) return

    const { scene } = viewer
    // A new viewer holds no tiles worth evicting
    if (mountedViewerRef.current !== viewer) {
      mountedViewerRef.current = viewer
      scene.globe.maximumScreenSpaceError = screenSpaceError
      return
    }
    if (scene.globe.maximumScreenSpaceError === screenSpaceError) return

    flushing.add(viewer)
    evictTiles(
      viewer,
      () => {
        flushing.delete(viewer)
        scene.globe.maximumScreenSpaceError = wantedErrorRef.current
        scene.globe.tileCacheSize = wantedCacheSizeRef.current
        scene.globe.show = true
        scene.requestRender()
      },
      () => flushing.delete(viewer),
    )
  }, [viewer, screenSpaceError])

  useEffect(() => {
    wantedCacheSizeRef.current = tileCacheSize
    if (!viewer || viewer.isDestroyed() || flushingViewersRef.current.has(viewer)) return
    viewer.scene.globe.tileCacheSize = tileCacheSize
  }, [viewer, tileCacheSize])
}
