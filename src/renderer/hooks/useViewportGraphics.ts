import type * as Cesium from 'cesium'
import { useEffect } from 'react'
import type { ViewportGraphics } from '@/utils/viewportGraphics'

/**
 * Applies the viewport's graphics flags to the Cesium scene and keeps them current as they change.
 *
 * @param viewer - The Cesium viewer, or null before it is created
 * @param graphics - Resolved graphics flags for this viewport
 */
export function useViewportGraphics(viewer: Cesium.Viewer | null, graphics: ViewportGraphics): void {
  const { msaaSamples, fxaa, hdr, ambientOcclusion, preloadTiles } = graphics

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    const { scene } = viewer
    scene.msaaSamples = msaaSamples
    scene.requestRender()
  }, [viewer, msaaSamples])

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    const { scene } = viewer
    scene.postProcessStages.fxaa.enabled = fxaa
    scene.requestRender()
  }, [viewer, fxaa])

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    const { scene } = viewer
    scene.postProcessStages.ambientOcclusion.enabled = ambientOcclusion
    scene.requestRender()
  }, [viewer, ambientOcclusion])

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    const { scene } = viewer
    if (scene.highDynamicRange !== hdr) {
      scene.highDynamicRange = hdr
      // Scene.js updateDerivedCommands rebuilds a command's derived variants when
      // frameState.shadowState.lastDirtyTime changes; unlike shadowMap.dirty this also runs
      // with shadows disabled, because updateShadowMaps returns before reading shadowMap.dirty.
      const sceneWithShadowState = scene as unknown as { frameState: { shadowState: { lastDirtyTime: number } } }
      sceneWithShadowState.frameState.shadowState.lastDirtyTime++
    }
    scene.requestRender()
  }, [viewer, hdr])

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    const { scene } = viewer
    scene.globe.preloadAncestors = preloadTiles
    scene.globe.preloadSiblings = preloadTiles
    scene.requestRender()
  }, [viewer, preloadTiles])
}
