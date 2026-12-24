import * as Cesium from 'cesium'
import type { SilhouetteRefs } from '@/hooks/useCesiumViewer'

type NextFrame = (callback: FrameRequestCallback) => number

/**
 * Attaches the aircraft silhouette post-process stage to a viewer after its shader cache is ready.
 *
 * @param viewer - Cesium viewer that owns the scene
 * @param refs - Refs shared with the aircraft models hook for the outline stage
 * @param nextFrame - Frame scheduler, requestAnimationFrame in the app
 * @returns Cleanup that cancels a pending creation and removes the stage when present
 */
export function attachSilhouetteStage(viewer: Cesium.Viewer, refs: SilhouetteRefs, nextFrame: NextFrame): () => void {
  let cancelled = false
  let frameCount = 0
  let silhouetteStage: Cesium.PostProcessStageComposite | null = null

  const createStage = () => {
    // Verify scene is still valid and context has shader cache
    const context = (viewer.scene as unknown as { context?: { _shaderCache?: unknown } }).context
    if (!context?._shaderCache) {
      console.warn('[useCesiumViewer] Shader cache not ready, skipping silhouette stage')
      return
    }

    try {
      const edgeDetection = Cesium.PostProcessStageLibrary.createEdgeDetectionStage()
      edgeDetection.uniforms.color = Cesium.Color.BLACK
      edgeDetection.uniforms.length = 0.5 // Outline width in pixels
      edgeDetection.selected = [] // Will be populated by useAircraftModels

      const stage = viewer.scene.postProcessStages.add(
        Cesium.PostProcessStageLibrary.createSilhouetteStage([edgeDetection]),
      ) as Cesium.PostProcessStageComposite
      silhouetteStage = stage
      stage.enabled = true

      refs.edgeDetection.current = edgeDetection
      refs.silhouetteStage.current = stage
      viewer.scene.requestRender()
    } catch (err) {
      console.warn('[useCesiumViewer] Failed to create silhouette stage:', err)
    }
  }

  const initSilhouetteStage = () => {
    if (cancelled || viewer.isDestroyed()) return
    // Wait for several frames to ensure WebGL context and shader cache are ready
    // (Cesium bug: "Cannot set properties of undefined (setting 'czm_edge_detection_combine')")
    frameCount++
    if (frameCount < 5) {
      nextFrame(initSilhouetteStage)
      return
    }
    createStage()
  }

  nextFrame(initSilhouetteStage)

  return () => {
    cancelled = true
    if (!viewer.isDestroyed()) {
      if (silhouetteStage) {
        viewer.scene.postProcessStages.remove(silhouetteStage)
        silhouetteStage = null
      }
      viewer.scene.requestRender()
    }
    refs.edgeDetection.current = null
    refs.silhouetteStage.current = null
  }
}
