import { useCallback } from 'react'
import type { BabylonOverlayOptions } from '@/types'
import { useViewportStore } from '../stores/viewportStore'
import { useBabylonCameraSync } from './useBabylonCameraSync'
import { useBabylonPrecipitation } from './useBabylonPrecipitation'
import { useBabylonRootNode } from './useBabylonRootNode'
import { useBabylonScene } from './useBabylonScene'

/**
 * Orchestrator hook for Babylon.js overlay rendering synchronized with Cesium.
 *
 * ## Responsibilities
 * - Initialize and coordinate all Babylon.js subsystems (scene, precipitation, transforms)
 * - Provide unified API for CesiumViewer to manage the overlay
 * - Delegate to specialized hooks for specific functionality
 * - Maintain backward-compatible interface for existing code
 *
 * ## Architecture
 *
 * This hook is a **thin orchestrator** that composes specialized hooks:
 *
 * 1. **useBabylonScene**: Engine, scene, camera initialization
 * 2. **useBabylonPrecipitation**: Rain and snow from METAR data
 * 3. **useBabylonRootNode**: ENU coordinate system and transformation matrices
 * 4. **useBabylonCameraSync**: Camera synchronization with Cesium
 *
 * Each specialized hook manages its own resources and lifecycle, making the
 * codebase more modular, testable, and maintainable.
 *
 * ## Dependencies
 * - Requires: Initialized Cesium.Viewer (from useCesiumViewer)
 * - Requires: HTMLCanvasElement for Babylon rendering (overlaid on Cesium)
 *
 * ## Call Order
 * This hook must be initialized AFTER Cesium viewer is ready:
 * ```typescript
 * const viewer = useCesiumViewer(containerRef)
 * const babylonCanvas = useRef<HTMLCanvasElement>(null)
 * const babylon = useBabylonOverlay({
 *   cesiumViewer: viewer,
 *   canvas: babylonCanvas.current
 * })
 * ```
 *
 * ## Rendering Pipeline
 *
 * ### Initialization (happens in specialized hooks)
 * 1. **Scene**: Create Babylon engine with transparent clear color, MSAA 4x
 * 2. **Precipitation**: Create rain and snow effects
 * 3. **Root Node**: Setup ENU coordinate system at tower location
 * 4. **Camera Sync**: Prepare camera transform calculations
 *
 * ### Per-Frame Update (called by CesiumViewer)
 * 1. Call `syncCamera()` to update Babylon camera from Cesium camera
 * 2. Call `render()` to render the Babylon scene
 *
 * Precipitation effects (rain, snow) update automatically via React effects
 * when METAR data or settings change.
 *
 * ## Coordinate System
 *
 * Uses **ENU (East-North-Up)** local coordinates managed by useBabylonRootNode:
 * - Origin: Tower location
 * - X-axis: East
 * - Y-axis: Up
 * - Z-axis: North
 *
 * All aircraft positions must be converted from geographic (lat/lon/alt) to ENU
 * before rendering. See `docs/coordinate-systems.md` for details.
 *
 * ## Public API
 *
 * ### Scene Management
 * - `engine`: Babylon.Engine instance (or null if not ready)
 * - `scene`: Babylon.Scene instance (or null if not ready)
 * - `sceneReady`: Boolean indicating if scene is initialized
 *
 * ### Root Node Setup
 * - `setupRootNode(lat, lon, height)`: Setup ENU origin at tower location
 *
 * ### Rendering
 * - `render()`: Render one frame (syncs camera + renders scene)
 * - `syncCamera()`: Sync Babylon camera with Cesium (called internally by render())
 *
 * ## Memory Management
 *
 * All specialized hooks handle their own resource disposal:
 * - **useBabylonScene**: Disposes engine, scene, camera on unmount
 * - **useBabylonPrecipitation**: Disposes particle systems and their textures
 * - **useBabylonRootNode**: Disposes root node
 * - **useBabylonCameraSync**: No resources (stateless calculations)
 *
 * @param options - Configuration options
 * @param options.cesiumViewer - Initialized Cesium.Viewer instance
 * @param options.canvas - HTMLCanvasElement for Babylon rendering (must be overlaid on Cesium)
 * @returns Babylon.js overlay API
 *
 * @example
 * // Basic setup
 * const viewer = useCesiumViewer(containerRef)
 * const babylonCanvas = useRef<HTMLCanvasElement>(null)
 * const babylon = useBabylonOverlay({
 *   cesiumViewer: viewer,
 *   canvas: babylonCanvas.current
 * })
 *
 * // Setup ENU root node at airport
 * useEffect(() => {
 *   if (airport && babylon.sceneReady) {
 *     babylon.setupRootNode(airport.lat, airport.lon, airport.elevation)
 *   }
 * }, [airport, babylon.sceneReady])
 *
 * // Render loop (60 FPS)
 * useEffect(() => {
 *   if (!babylon.sceneReady) return
 *   const handle = setInterval(() => babylon.render(), 16)
 *   return () => clearInterval(handle)
 * }, [babylon.sceneReady])
 *
 * @see useBabylonScene - Scene initialization hook
 * @see useBabylonPrecipitation - Rain and snow hook
 * @see useBabylonRootNode - ENU coordinate system hook
 * @see useBabylonCameraSync - Camera synchronization hook
 * @see docs/coordinate-systems.md - Coordinate system explanation
 * @see docs/architecture.md - Architecture overview
 */
export function useBabylonOverlay({ cesiumViewer, canvas }: BabylonOverlayOptions) {
  // Get view mode for precipitation effects
  const viewMode = useViewportStore((state) => state.viewports.find((v) => v.id === 'main')?.cameraState.viewMode)
  const isTopDownView = viewMode === 'topdown'

  // 1. Initialize scene (engine, scene, camera, lighting)
  const { engine, scene, camera, sceneReady } = useBabylonScene({
    canvas: canvas!,
    antialias: true,
    transparent: true,
  })

  // 2. Initialize precipitation effects (rain, snow)
  useBabylonPrecipitation({
    scene,
    camera,
    isTopDownView,
  })

  // 3. Initialize ENU root node (coordinate system, transforms)
  const { setupRootNode, getFixedToEnu } = useBabylonRootNode({
    scene,
  })

  // 4. Initialize camera synchronization (the tower cab is a Cesium model, see useTowerModel)
  const { syncCamera: syncCameraInternal } = useBabylonCameraSync({
    cesiumViewer,
    camera,
    getFixedToEnu,
  })

  // Render one frame: sync camera + render scene
  const render = useCallback(() => {
    if (!engine || !scene) return
    syncCameraInternal()
    scene.render()
  }, [engine, scene, syncCameraInternal])

  // Public API - delegates to specialized hooks
  return {
    // Scene management
    engine,
    scene,
    sceneReady,

    // Root node setup (ENU coordinate system)
    setupRootNode,
    getFixedToEnu,

    // Rendering
    render,
    syncCamera: syncCameraInternal,
  }
}

export default useBabylonOverlay
