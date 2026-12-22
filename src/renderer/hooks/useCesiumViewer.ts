import * as Cesium from 'cesium'
import { useEffect, useRef, useState } from 'react'
import { setIonAccessToken } from '@/utils/devIonServer'
import { creditContainerFor, guardCreditLightbox, setMapCreditSource } from '@/utils/mapCredits'
import { toCesiumShadowDarkness } from '@/utils/shadowDarkness'
import { AIRCRAFT_POOL_SIZE, getModelColorBlendAmount, getModelColorRgb } from '../constants/rendering'
import type { InsetGraphicsSettings } from '../types/settings'
import { applyCesiumDebugPatch } from '../utils/cesiumDebugPatch'
import { neutralEnvironmentMapOptions } from '../utils/environmentMap'

export interface CesiumViewerSettings {
  /** Cesium Ion access token for terrain/imagery */
  cesiumIonToken: string
  /** Whether this is an inset viewport (uses reduced settings for performance) */
  isInset: boolean
  /** Inset graphics settings (fine-grained control over inset quality) */
  insetGraphics: InsetGraphicsSettings
  /** MSAA samples (2, 4, 8, etc.) */
  msaaSamples: number
  /** Enable sun-based lighting */
  enableLighting: boolean
  /** Enable logarithmic depth buffer */
  enableLogDepth: boolean
  /** Enable high dynamic range rendering */
  enableHdr: boolean
  /** Enable FXAA anti-aliasing */
  enableFxaa: boolean
  /** Enable ambient occlusion */
  enableAmbientOcclusion: boolean
  /** Enable silhouette outlines for built-in aircraft models */
  enableAircraftSilhouettes: boolean
  /** Enable ground atmosphere effects */
  enableGroundAtmosphere: boolean
  /** Enable shadows */
  enableShadows: boolean
  /** Shadow map size */
  shadowMapSize: number
  /** Shadow maximum distance */
  shadowMaxDistance: number
  /** Shadow darkness */
  shadowDarkness: number
  /** Shadow softness */
  shadowSoftness: boolean
  /** Shadow fading enabled */
  shadowFadingEnabled: boolean
  /** Shadow normal offset */
  shadowNormalOffset: boolean
  /** In-memory tile cache size */
  inMemoryTileCacheSize: number
  /** Model brightness multiplier (0.5-1.5) */
  modelBrightness: number
}

export interface ModelPoolRefs {
  /** Map of pool index to Cesium.Model primitive */
  modelPool: React.MutableRefObject<Map<number, Cesium.Model>>
  /** Map of pool index to callsign (null if unused) */
  modelPoolAssignments: React.MutableRefObject<Map<number, string | null>>
  /** Map of pool index to current model URL */
  modelPoolUrls: React.MutableRefObject<Map<number, string>>
  /** Set of pool indices currently loading a new model */
  modelPoolLoading: React.MutableRefObject<Set<number>>
  /** Flag indicating all pool models are loaded */
  modelPoolReady: React.MutableRefObject<boolean>
}

export interface SilhouetteRefs {
  /** Edge detection stage for aircraft silhouettes (update .selected array with models) */
  edgeDetection: React.MutableRefObject<Cesium.PostProcessStage | null>
  /** Silhouette composite stage (toggle .enabled to show/hide) */
  silhouetteStage: React.MutableRefObject<Cesium.PostProcessStageComposite | null>
}

/**
 * Creates and configures a Cesium.Viewer instance with aircraft model pool
 *
 * ## Responsibilities
 * - Create Cesium.Viewer with terrain and imagery providers
 * - Configure scene rendering quality (HDR, FXAA, AO, etc.)
 * - Initialize shadow maps with quality settings
 * - Create aircraft model pool (100 pre-loaded B738 models)
 * - Handle viewer cleanup and pool destruction
 *
 * ## Model Pool
 * Pre-creates 100 Cesium.Model primitives to avoid per-aircraft load overhead.
 * Models use:
 * - Default: B738 (Boeing 737-800) from Flightradar24/fr24-3d-models (GPL-2.0)
 * - MIX color blend mode for subtle tinting
 * - Non-uniform scaling support via Cesium.Model primitives
 * - Shadow casting enabled
 *
 * ## Performance Optimizations
 * Inset viewports use reduced settings:
 * - MSAA: 2x instead of user setting
 * - Shadows: Disabled
 * - Tile cache: 50 tiles instead of user setting
 * - Screen space error: 16 (lower quality)
 * - Tile preloading: Disabled
 *
 * ## Initialization Order
 * 1. Set Cesium Ion token
 * 2. Create viewer with UI disabled
 * 3. Configure scene (lighting, fog, depth test)
 * 4. Apply rendering quality settings
 * 5. Configure shadows (if enabled)
 * 6. Set tile cache size
 * 7. Initialize model pool asynchronously
 *
 * @param containerRef - React ref to the container div element
 * @param viewportId - Unique identifier for this viewport
 * @param settings - Viewer configuration settings
 *
 * @returns Object containing viewer instance and model pool refs
 *
 * @example
 * ```tsx
 * const containerRef = useRef<HTMLDivElement>(null)
 * const { viewer, modelPoolRefs } = useCesiumViewer(containerRef, 'main', {
 *   cesiumIonToken: 'your-token',
 *   isInset: false,
 *   msaaSamples: 4,
 *   enableLighting: true,
 *   // ... other settings
 * })
 * ```
 */
export function useCesiumViewer(
  containerRef: React.RefObject<HTMLDivElement>,
  viewportId: string,
  settings: CesiumViewerSettings,
): {
  viewer: Cesium.Viewer | null
  modelPoolRefs: ModelPoolRefs
  silhouetteRefs: SilhouetteRefs
} {
  const {
    cesiumIonToken,
    isInset,
    insetGraphics,
    msaaSamples,
    enableLighting,
    enableLogDepth,
    enableHdr,
    enableFxaa,
    enableAmbientOcclusion,
    enableAircraftSilhouettes,
    enableGroundAtmosphere,
    enableShadows,
    shadowMapSize,
    shadowMaxDistance,
    shadowDarkness,
    shadowSoftness,
    shadowFadingEnabled,
    shadowNormalOffset,
    inMemoryTileCacheSize,
    modelBrightness,
  } = settings

  const viewerRef = useRef<Cesium.Viewer | null>(null)
  const [viewer, setViewer] = useState<Cesium.Viewer | null>(null)

  // Model pool refs
  const modelPoolRef = useRef<Map<number, Cesium.Model>>(new Map())
  const modelPoolAssignmentsRef = useRef<Map<number, string | null>>(new Map())
  const modelPoolUrlsRef = useRef<Map<number, string>>(new Map())
  const modelPoolLoadingRef = useRef<Set<number>>(new Set())
  const modelPoolReadyRef = useRef<boolean>(false)

  // Silhouette refs for aircraft outline rendering
  const edgeDetectionRef = useRef<Cesium.PostProcessStage | null>(null)
  const silhouetteStageRef = useRef<Cesium.PostProcessStageComposite | null>(null)

  // Capture initial MSAA value - changing MSAA requires app restart
  // (WebGL context cannot change MSAA samples after creation)
  const initialMsaaSamplesRef = useRef(msaaSamples)

  // Initialize Cesium viewer.
  // MSAA is captured at first render - changes require app restart.
  // Graphics settings (shadows/lighting/fog/silhouettes/etc.) are applied at init AND have
  // dedicated runtime-update effects further down; including them in deps would destroy and
  // rebuild the entire WebGL context every time a slider moves, evicting terrain tiles and
  // the aircraft model pool.
  // biome-ignore lint/correctness/useExhaustiveDependencies: graphics settings are applied at init only and updated live by other effects below; cesiumIonToken/isInset/viewportId are the only triggers that should rebuild the viewer
  useEffect(() => {
    // Require a valid Cesium Ion token before creating the viewer
    // Without a token, terrain and imagery loading will fail
    if (!containerRef.current || !cesiumIonToken) return

    // If viewer already exists, destroy it before recreating
    // This handles token changes (e.g., user entering token after first launch)
    if (viewerRef.current) {
      if (!isInset) setMapCreditSource(null)
      viewerRef.current.destroy()
      viewerRef.current = null
      setViewer(null)
      modelPoolRef.current.clear()
      modelPoolAssignmentsRef.current.clear()
      modelPoolUrlsRef.current.clear()
      modelPoolLoadingRef.current.clear()
      modelPoolReadyRef.current = false
      edgeDetectionRef.current = null
      silhouetteStageRef.current = null
    }

    // Determine effective MSAA for insets based on insetGraphics settings
    // Use initial MSAA value - changes require app restart (WebGL limitation)
    // Insets use msaa preset ('low'=2, 'medium'=4, 'match'=main setting)
    const initialMsaa = initialMsaaSamplesRef.current
    let effectiveMsaa = initialMsaa
    if (isInset) {
      switch (insetGraphics.msaa) {
        case 'low':
          effectiveMsaa = 2
          break
        case 'medium':
          effectiveMsaa = 4
          break
        case 'match':
          effectiveMsaa = initialMsaa
          break
      }
    }

    // Set Ion access token
    setIonAccessToken(cesiumIonToken)

    // Create viewer with terrain but no base imagery layer
    // Imagery is managed by useImageryProvider hook for runtime switching
    // Insets use reduced quality for performance
    const newViewer = new Cesium.Viewer(containerRef.current, {
      terrain: Cesium.Terrain.fromWorldTerrain(),
      baseLayer: false, // No default imagery - managed by useImageryProvider
      animation: false,
      baseLayerPicker: false,
      fullscreenButton: false,
      geocoder: false,
      homeButton: false,
      infoBox: false,
      sceneModePicker: false,
      selectionIndicator: false,
      timeline: false,
      navigationHelpButton: false,
      navigationInstructionsInitiallyVisible: false,
      // The main viewer shows Cesium's own credit strip; insets hide theirs.
      creditContainer: creditContainerFor(isInset, document),
      msaaSamples: effectiveMsaa,
      // For insets: enable explicit render mode to bypass browser RAF throttling in iframes.
      // We control when renders happen via scene.render() calls triggered by broadcast data.
      requestRenderMode: isInset,
      // When using requestRenderMode, set max render rate (0 = unlimited when explicitly requested)
      maximumRenderTimeChange: isInset ? Infinity : undefined,
      // WebGL context options - desynchronized hints browser to skip VSync
      // powerPreference ensures discrete GPU is used
      contextOptions: {
        webgl: {
          desynchronized: true,
          powerPreference: 'high-performance',
        } as WebGLContextAttributes,
      },
    })

    // Configure scene - use settings from store
    newViewer.scene.globe.enableLighting = enableLighting
    newViewer.scene.fog.enabled = true
    newViewer.scene.globe.depthTestAgainstTerrain = true

    newViewer.scene.screenSpaceCameraController.enableRotate = false
    newViewer.scene.screenSpaceCameraController.enableTranslate = false
    newViewer.scene.screenSpaceCameraController.enableZoom = false
    newViewer.scene.screenSpaceCameraController.enableTilt = false
    newViewer.scene.screenSpaceCameraController.enableLook = false

    // Remove Cesium's default LEFT_CLICK and LEFT_DOUBLE_CLICK handlers from the viewer's
    // built-in screenSpaceEventHandler. These handlers perform entity picking which causes
    // brief scene state changes, leading to aircraft flickering as the culling system
    // produces different results during the pick operation.
    // Note: selectionIndicator: false and infoBox: false disable the visual feedback but
    // NOT the underlying click handlers that trigger entity picking.
    newViewer.screenSpaceEventHandler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_CLICK)
    newViewer.screenSpaceEventHandler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK)

    // Rendering quality improvements - from settings
    newViewer.scene.logarithmicDepthBuffer = enableLogDepth
    newViewer.scene.highDynamicRange = enableHdr
    newViewer.scene.postProcessStages.fxaa.enabled = enableFxaa
    newViewer.scene.postProcessStages.ambientOcclusion.enabled = enableAmbientOcclusion

    // Aircraft silhouette outlines - creates edge detection for built-in models
    // The selected array will be populated by useAircraftModels with built-in models only
    // Deferred with multiple render frames to avoid shader cache initialization race condition
    // (Cesium bug: "Cannot set properties of undefined (setting 'czm_edge_detection_combine')")
    // Enabled for main viewports or insets with silhouettes enabled
    const insetSilhouettesEnabled = isInset && insetGraphics.silhouettes
    if ((!isInset || insetSilhouettesEnabled) && enableAircraftSilhouettes) {
      let frameCount = 0
      const initSilhouetteStage = () => {
        // Wait for several frames to ensure WebGL context and shader cache are ready
        frameCount++
        if (frameCount < 5) {
          requestAnimationFrame(initSilhouetteStage)
          return
        }

        // Verify scene is still valid and context has shader cache
        const context = (newViewer.scene as unknown as { context?: { _shaderCache?: unknown } }).context
        if (!context?._shaderCache) {
          console.warn('[useCesiumViewer] Shader cache not ready, skipping silhouette stage')
          return
        }

        try {
          const edgeDetection = Cesium.PostProcessStageLibrary.createEdgeDetectionStage()
          edgeDetection.uniforms.color = Cesium.Color.BLACK
          edgeDetection.uniforms.length = 0.5 // Outline width in pixels
          edgeDetection.selected = [] // Will be populated by useAircraftModels

          const silhouetteStage = newViewer.scene.postProcessStages.add(
            Cesium.PostProcessStageLibrary.createSilhouetteStage([edgeDetection]),
          ) as Cesium.PostProcessStageComposite
          silhouetteStage.enabled = true

          edgeDetectionRef.current = edgeDetection
          silhouetteStageRef.current = silhouetteStage
        } catch (err) {
          console.warn('[useCesiumViewer] Failed to create silhouette stage:', err)
        }
      }

      // Start deferred initialization after viewer is set up
      requestAnimationFrame(initSilhouetteStage)
    }

    // Improve texture quality - helps reduce mipmap banding
    newViewer.scene.globe.showGroundAtmosphere = enableGroundAtmosphere
    newViewer.scene.globe.baseColor = Cesium.Color.fromCssColorString('#1a1a2e')

    // Shadows - from settings, but disabled for insets by default for performance
    // Uses cascaded shadow maps with configurable settings
    const insetShadowsEnabled = isInset && insetGraphics.shadows
    if (isInset && !insetShadowsEnabled) {
      newViewer.shadows = false
      newViewer.terrainShadows = Cesium.ShadowMode.DISABLED
    } else {
      newViewer.shadows = enableShadows
      if (enableShadows) {
        newViewer.shadowMap.softShadows = shadowSoftness
        newViewer.shadowMap.size = shadowMapSize
        // Note: numberOfCascades is not configurable in Cesium API (only 1 or 4 cascades supported internally)
        newViewer.shadowMap.maximumDistance = shadowMaxDistance
        newViewer.shadowMap.darkness = toCesiumShadowDarkness(shadowDarkness)
        newViewer.shadowMap.fadingEnabled = shadowFadingEnabled
        newViewer.shadowMap.normalOffset = shadowNormalOffset
        newViewer.terrainShadows = Cesium.ShadowMode.ENABLED
      } else {
        newViewer.terrainShadows = Cesium.ShadowMode.DISABLED
      }
    }

    // In-memory tile cache - based on inset settings
    // 'minimal': 50 tiles, 'standard': 200 tiles, 'match': use main viewport setting
    let effectiveTileCache = inMemoryTileCacheSize
    if (isInset) {
      switch (insetGraphics.cache) {
        case 'minimal':
          effectiveTileCache = 50
          break
        case 'standard':
          effectiveTileCache = 200
          break
        case 'match':
          effectiveTileCache = inMemoryTileCacheSize
          break
      }
    }
    newViewer.scene.globe.tileCacheSize = effectiveTileCache

    // Patch Cesium's tile eviction to be less aggressive (main viewport or insets with standard/match cache)
    // Cesium's TileReplacementQueue.trimTiles() evicts tiles every frame when
    // the count exceeds tileCacheSize. By overriding it to use 10x the limit,
    // we dramatically reduce eviction frequency and keep more tiles in memory.
    const useAggressiveCaching = !isInset || insetGraphics.cache !== 'minimal'
    if (useAggressiveCaching) {
      const surface = (
        newViewer.scene.globe as unknown as {
          _surface?: { _tileReplacementQueue?: { trimTiles: (max: number) => void } }
        }
      )._surface
      if (surface?._tileReplacementQueue) {
        const queue = surface._tileReplacementQueue
        const originalTrimTiles = queue.trimTiles.bind(queue)
        queue.trimTiles = (maximumTiles: number) => {
          // Use 10x the limit to dramatically reduce eviction
          originalTrimTiles(maximumTiles * 10)
        }
      }
    }

    // Tile quality - based on inset terrain setting
    // 'low': SSE 16 (lower quality), 'medium': SSE 12, 'match': default (typically 2)
    if (isInset) {
      switch (insetGraphics.terrain) {
        case 'low':
          newViewer.scene.globe.maximumScreenSpaceError = 16
          break
        case 'medium':
          newViewer.scene.globe.maximumScreenSpaceError = 12
          break
        case 'match':
          /* leave default */ break
      }
    }

    // Preload nearby tiles for smoother camera movement (based on inset settings)
    const enablePreloading = !isInset || insetGraphics.preloadTiles
    newViewer.scene.globe.preloadAncestors = enablePreloading
    newViewer.scene.globe.preloadSiblings = enablePreloading

    // Suppress verbose tile loading errors (transient, Cesium retries automatically)
    const imageryLayers = newViewer.imageryLayers
    if (imageryLayers.length > 0) {
      const baseLayer = imageryLayers.get(0)
      const removeListener = baseLayer.readyEvent.addEventListener((provider) => {
        removeListener()
        if (!newViewer.isDestroyed() && provider.errorEvent) {
          provider.errorEvent.addEventListener(() => {
            // Silently ignore - these are usually transient network issues
          })
        }
      })
    }

    viewerRef.current = newViewer
    setViewer(newViewer)
    if (!isInset) {
      setMapCreditSource(newViewer.creditDisplay)
      guardCreditLightbox(newViewer.creditDisplay)
    }

    // Apply debug patch to capture crash diagnostics (e.g., updateFrustums errors)
    applyCesiumDebugPatch(newViewer)

    // Create aircraft model pool using Cesium.Model primitives for non-uniform scaling
    // Models from Flightradar24/fr24-3d-models (GPL-2.0, originally from FlightGear)
    // Default to B738, will be updated dynamically based on aircraft type
    const defaultModelUrl = './b738.glb'

    // Calculate model color and blend amount based on brightness setting
    const modelColorRgb = getModelColorRgb(modelBrightness)
    const modelColor = new Cesium.Color(...modelColorRgb, 1.0)
    const blendAmount = getModelColorBlendAmount(modelBrightness)

    // Load models asynchronously into the pool
    let modelsLoaded = 0
    for (let i = 0; i < AIRCRAFT_POOL_SIZE; i++) {
      modelPoolAssignmentsRef.current.set(i, null)
      modelPoolUrlsRef.current.set(i, defaultModelUrl)

      Cesium.Model.fromGltfAsync({
        url: defaultModelUrl,
        show: false,
        modelMatrix: Cesium.Matrix4.IDENTITY,
        shadows: Cesium.ShadowMode.ENABLED,
        color: modelColor,
        colorBlendMode: Cesium.ColorBlendMode.MIX,
        colorBlendAmount: blendAmount,
        environmentMapOptions: neutralEnvironmentMapOptions(),
      })
        .then((model) => {
          if (newViewer.isDestroyed()) return
          newViewer.scene.primitives.add(model)
          modelPoolRef.current.set(i, model)
          modelsLoaded++
          if (modelsLoaded === AIRCRAFT_POOL_SIZE) {
            modelPoolReadyRef.current = true
          }
        })
        .catch((err) => {
          console.error(`Failed to load model for pool slot ${i}:`, err)
        })
    }

    // Cleanup on unmount or when MSAA changes
    // Capture refs at effect time for cleanup (intentionally clearing them)
    const modelPool = modelPoolRef.current
    const modelPoolAssignments = modelPoolAssignmentsRef.current
    const modelPoolUrls = modelPoolUrlsRef.current
    const modelPoolLoading = modelPoolLoadingRef.current

    return () => {
      if (!isInset) setMapCreditSource(null)
      newViewer.destroy()
      viewerRef.current = null
      setViewer(null)

      // Reset model pool state so it can be recreated
      modelPool.clear()
      modelPoolAssignments.clear()
      modelPoolUrls.clear()
      modelPoolLoading.clear()
      modelPoolReadyRef.current = false

      // Reset silhouette refs
      edgeDetectionRef.current = null
      silhouetteStageRef.current = null
    }
  }, [cesiumIonToken, isInset, viewportId])

  // Update model colors and blend amount when brightness setting changes
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return

    // Calculate new color and blend amount based on brightness
    const modelColorRgb = getModelColorRgb(modelBrightness)
    const newModelColor = new Cesium.Color(...modelColorRgb, 1.0)
    const newBlendAmount = getModelColorBlendAmount(modelBrightness)

    // Update all models in the pool with new color and blend amount
    modelPoolRef.current.forEach((model) => {
      model.color = newModelColor
      model.colorBlendAmount = newBlendAmount
    })
  }, [viewer, modelBrightness])

  // Update silhouette enabled state when setting changes
  useEffect(() => {
    if (silhouetteStageRef.current) {
      silhouetteStageRef.current.enabled = enableAircraftSilhouettes
    }
  }, [enableAircraftSilhouettes])

  return {
    viewer,
    modelPoolRefs: {
      modelPool: modelPoolRef,
      modelPoolAssignments: modelPoolAssignmentsRef,
      modelPoolUrls: modelPoolUrlsRef,
      modelPoolLoading: modelPoolLoadingRef,
      modelPoolReady: modelPoolReadyRef,
    },
    silhouetteRefs: {
      edgeDetection: edgeDetectionRef,
      silhouetteStage: silhouetteStageRef,
    },
  }
}
