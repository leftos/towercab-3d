import * as Cesium from 'cesium'
import { useEffect, useMemo, useRef, useState } from 'react'
import { aerodromeService } from '@/services/AerodromeService'
import { buildingTypeService } from '@/services/BuildingTypeService'
import { fenceArea, startAirportBuildingTyping } from '@/utils/airportBuildingTyping'
import { attachBuildingLookup, createLookupTexture, installBuildingLookupStage } from '@/utils/buildingBaseLookup'
import {
  applyBuildingStyle,
  isShapeFallbackOn,
  setBuildingTypeLookup,
  setShapeFallbackArea,
} from '@/utils/buildingStyle'
import { createFacadeShader } from '@/utils/facadeShader'
import { useAgentHarness } from '../../hooks/useAgentHarness'
import { setInterpolationTerrainData, useAircraftInterpolation } from '../../hooks/useAircraftInterpolation'
import { useAircraftModels } from '../../hooks/useAircraftModels'
import { useAutoAirportSwitch } from '../../hooks/useAutoAirportSwitch'
import { useBabylonNightLighting } from '../../hooks/useBabylonNightLighting'
import { getMemoryCounters, useBabylonOverlay } from '../../hooks/useBabylonOverlay'
import { useBabylonSunDirection } from '../../hooks/useBabylonSunDirection'
import { useCesiumCamera } from '../../hooks/useCesiumCamera'
import { useCesiumLabels } from '../../hooks/useCesiumLabels'
import { useCesiumLighting } from '../../hooks/useCesiumLighting'
import { useCesiumNightDarkening } from '../../hooks/useCesiumNightDarkening'
import { useCesiumViewer } from '../../hooks/useCesiumViewer'
import { useCesiumWeather } from '../../hooks/useCesiumWeather'
import { useGroundAircraftTerrain } from '../../hooks/useGroundAircraftTerrain'
import { useImageryProvider } from '../../hooks/useImageryProvider'
import { insetLog } from '../../hooks/useSharedWorkerConsumer'
import { useSunElevation } from '../../hooks/useSunElevation'
import { useTerrainFlattening } from '../../hooks/useTerrainFlattening'
import { useTerrainQuality } from '../../hooks/useTerrainQuality'
import { useAircraftFilterStore } from '../../stores/aircraftFilterStore'
import { useAirportStore } from '../../stores/airportStore'
import { useDatablockPositionStore } from '../../stores/datablockPositionStore'
import { useGlobalSettingsStore } from '../../stores/globalSettingsStore'
import { useMeasureStore } from '../../stores/measureStore'
import { useRunwayStore } from '../../stores/runwayStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { useUIFeedbackStore } from '../../stores/uiFeedbackStore'
import { useVatsimStore } from '../../stores/vatsimStore'
import { useViewportStore } from '../../stores/viewportStore'
import { useWeatherStore } from '../../stores/weatherStore'
import { neutralEnvironmentMapOptions } from '../../utils/environmentMap'
import { GpuFrameTimer, getRendererInfo, NO_GPU_RESULTS } from '../../utils/gpuTimer'
import { performanceMonitor } from '../../utils/performanceMonitor'
import { getServiceWorkerCacheStats } from '../../utils/serviceWorkerRegistration'
import { getTowerPosition } from '../../utils/towerHeight'
import { hasViewingContext, isOrbitFollowing, isOrbitWithoutAirport } from '../../utils/viewingContext'
import DebugCoordinateOverlay from '../UI/DebugCoordinateOverlay'
import './CesiumViewer.css'

// Import Cesium CSS
import 'cesium/Build/Cesium/Widgets/widgets.css'

interface CesiumViewerProps {
  viewportId?: string
  /** Whether this is an inset viewport (uses reduced quality settings for performance) */
  isInset?: boolean
  /**
   * Whether this viewport is activated and should receive camera input.
   * When false, mouse and keyboard input is disabled.
   * Used by iframe insets to only accept input when activated by parent.
   * Defaults to true.
   */
  isActivated?: boolean
  onViewerReady?: (viewer: Cesium.Viewer | null) => void
}

/**
 * Main Cesium 3D viewer component
 *
 * Orchestrates Cesium initialization and coordinates with Babylon overlay.
 * Most rendering logic has been extracted to specialized hooks.
 *
 * Hook call order (CRITICAL):
 * 1. useCesiumViewer - core viewer initialization
 * 2. useTerrainQuality - terrain setup
 * 3. useCesiumLighting - lighting/shadows
 * 4. useCesiumWeather - weather effects
 * 5. useAircraftModels - aircraft model pool
 * 6. useCesiumLabels - datablock labels
 * 7. useBabylonOverlay - screen-space labels, leader lines, weather effects (requires viewer fully initialized)
 */
function CesiumViewer({ viewportId = 'main', isInset = false, isActivated = true, onViewerReady }: CesiumViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null!)
  const babylonCanvasRef = useRef<HTMLCanvasElement>(null)
  const rootNodeSetupRef = useRef(false)

  // Track last reference position to prevent redundant setReferencePosition calls
  // which would otherwise cause infinite render loops
  const lastRefPositionRef = useRef<{ lat: number; lon: number } | null>(null)

  // Use state for viewer and canvas to trigger re-renders when they're ready
  const [babylonCanvas, setBabylonCanvas] = useState<HTMLCanvasElement | null>(null)
  const [buildingsTileset, setBuildingsTileset] = useState<Cesium.Cesium3DTileset | null>(null)
  const babylonCanvasCreatedRef = useRef(false)

  // Store state
  // Cesium token from global settings (shared across browsers)
  const cesiumIonToken = useGlobalSettingsStore((state) => state.cesiumIonToken)
  // Imagery provider settings (shared across browsers)
  const imagerySettings = useGlobalSettingsStore((state) => state.imagery)
  const currentAirport = useAirportStore((state) => state.currentAirport)
  const towerHeight = useAirportStore((state) => state.towerHeight)
  const customTowerPosition = useAirportStore((state) => state.customTowerPosition)
  const datablockMode = useGlobalSettingsStore((state) => state.display.datablockMode)
  const terrainQuality = useSettingsStore((state) => state.cesium.terrainQuality)
  const show3DBuildings = useSettingsStore((state) => state.cesium.show3DBuildings)
  const buildingQuality = useSettingsStore((state) => state.cesium.buildingQuality)
  const timeMode = useSettingsStore((state) => state.cesium.timeMode)
  const fixedTimeHour = useSettingsStore((state) => state.cesium.fixedTimeHour)
  const inMemoryTileCacheSize = useSettingsStore((state) => state.memory.inMemoryTileCacheSize)
  const showWeatherEffects = useSettingsStore((state) => state.weather.showWeatherEffects)
  const showCesiumFog = useSettingsStore((state) => state.weather.showCesiumFog)
  const enableWeatherInterpolation = useSettingsStore((state) => state.weather.enableWeatherInterpolation)
  const enableAutoAirportSwitch = useSettingsStore((state) => state.camera.enableAutoAirportSwitch)
  const enableTerrainFlattening = useSettingsStore((state) => state.cesium.enableTerrainFlattening)
  const terrainBlendDistance = useSettingsStore((state) => state.cesium.terrainBlendDistance)

  // Experimental graphics settings
  const msaaSamples = useSettingsStore((state) => state.graphics.msaaSamples)
  const enableFxaa = useSettingsStore((state) => state.graphics.enableFxaa)
  const enableHdr = useSettingsStore((state) => state.graphics.enableHdr)
  const enableLogDepth = useSettingsStore((state) => state.graphics.enableLogDepth)
  const enableGroundAtmosphere = useSettingsStore((state) => state.graphics.enableGroundAtmosphere)
  const showMoon = useSettingsStore((state) => state.graphics.showMoon)
  const enableLighting = useSettingsStore((state) => state.cesium.enableLighting)
  const enableShadows = useSettingsStore((state) => state.graphics.enableShadows)
  const shadowMapSize = useSettingsStore((state) => state.graphics.shadowMapSize)
  const shadowMaxDistance = useSettingsStore((state) => state.graphics.shadowMaxDistance)
  const shadowDarkness = useSettingsStore((state) => state.graphics.shadowDarkness)
  const shadowSoftness = useSettingsStore((state) => state.graphics.shadowSoftness)
  const shadowFadingEnabled = useSettingsStore((state) => state.graphics.shadowFadingEnabled)
  const shadowNormalOffset = useSettingsStore((state) => state.graphics.shadowNormalOffset)
  const aircraftShadowsOnly = useSettingsStore((state) => state.graphics.aircraftShadowsOnly)
  const enableAmbientOcclusion = useSettingsStore((state) => state.graphics.enableAmbientOcclusion)
  const enableAircraftSilhouettes = useSettingsStore((state) => state.graphics.enableAircraftSilhouettes)
  const insetGraphics = useSettingsStore((state) => state.graphics.insetGraphics)
  // New shadow bias settings - use defaults if not yet migrated in localStorage
  const shadowDepthBias = useSettingsStore((state) => state.graphics.shadowDepthBias) ?? 0.0004
  const shadowPolygonOffsetFactor = useSettingsStore((state) => state.graphics.shadowPolygonOffsetFactor) ?? 1.1
  const shadowPolygonOffsetUnits = useSettingsStore((state) => state.graphics.shadowPolygonOffsetUnits) ?? 4.0
  // NOTE: cameraNearPlane effect is disabled (see section 3b below)
  const _cameraNearPlane = useSettingsStore((state) => state.graphics.cameraNearPlane) ?? 0.1
  // Model rendering - separate brightness for built-in and FSLTL models
  const builtinModelBrightness = useSettingsStore((state) => state.graphics.builtinModelBrightness) ?? 1.7
  // Night darkening settings
  const enableNightDarkening = useSettingsStore((state) => state.graphics.enableNightDarkening) ?? true
  const nightDarkeningIntensity = useSettingsStore((state) => state.graphics.nightDarkeningIntensity) ?? 0.7
  // Performance settings
  const maxFramerate = useSettingsStore((state) => state.graphics.maxFramerate) ?? 60
  // Debug settings
  const enableDebugCoordinateOverlay =
    useSettingsStore((state) => state.advanced?.enableDebugCoordinateOverlay) ?? false

  // Weather store for fog effects, camera position updates, and cloud layers
  const fogDensity = useWeatherStore((state) => state.fogDensity)
  const updateCameraPosition = useWeatherStore((state) => state.updateCameraPosition)
  const cloudLayers = useWeatherStore((state) => state.cloudLayers)
  const setUseInterpolation = useWeatherStore((state) => state.setUseInterpolation)
  const startInterpolatedAutoRefresh = useWeatherStore((state) => state.startInterpolatedAutoRefresh)

  // Camera geo position state (for auto-airport switching and weather interpolation)
  const [cameraGeoPosition, setCameraGeoPosition] = useState<{ lat: number; lon: number } | null>(null)

  // Runway store for terrain flattening
  const getRunwaysWithCoordinates = useRunwayStore((state) => state.getRunwaysWithCoordinates)
  const runwaysLoaded = useRunwayStore((state) => state.isLoaded)

  // Measure store for measuring mode
  const isMeasuring = useMeasureStore((state) => state.isActive)
  const measurements = useMeasureStore((state) => state.measurements)
  const pendingPoint = useMeasureStore((state) => state.pendingPoint)
  const setPendingPoint = useMeasureStore((state) => state.setPendingPoint)
  const setPreviewPoint = useMeasureStore((state) => state.setPreviewPoint)
  const completeMeasurement = useMeasureStore((state) => state.completeMeasurement)
  const cancelPendingMeasurement = useMeasureStore((state) => state.cancelPendingMeasurement)
  const removeMeasurement = useMeasureStore((state) => state.removeMeasurement)

  // Viewport store for follow highlighting and view mode (read from this viewport)
  const viewports = useViewportStore((state) => state.viewports)
  const thisViewport = useMemo(() => viewports.find((v) => v.id === viewportId), [viewports, viewportId])
  const cameraState = thisViewport?.cameraState
  const followingCallsign = cameraState?.followingCallsign ?? null
  const followMode = cameraState?.followMode ?? 'tower'
  const viewMode = cameraState?.viewMode ?? '3d'

  // VATSIM store for setting reference position
  const setReferencePosition = useVatsimStore((state) => state.setReferencePosition)
  const totalPilotsFromApi = useVatsimStore((state) => state.totalPilotsFromApi)
  const pilotsFilteredByDistance = useVatsimStore((state) => state.pilotsFilteredByDistance)

  // Get interpolated aircraft states (all aircraft, unfiltered)
  const interpolatedAircraft = useAircraftInterpolation()

  // Get filter settings from stores (for inline filtering at 60Hz)
  const searchQuery = useAircraftFilterStore((state) => state.searchQuery)
  const filterAirportTraffic = useAircraftFilterStore((state) => state.filterAirportTraffic)
  const labelVisibilityDistance = useGlobalSettingsStore((state) => state.display.labelVisibilityDistance)
  const showGroundTraffic = useGlobalSettingsStore((state) => state.display.showGroundTraffic)
  const showAirborneTraffic = useGlobalSettingsStore((state) => state.display.showAirborneTraffic)

  // =========================================================================
  // Calculate reference position and ground elevation (used by hooks below)
  // =========================================================================
  let refLat: number | null = null
  let refLon: number | null = null
  let refAltitudeFeet: number | null = null
  let groundElevationMeters = 0
  let airportElevationFeet = 0
  let isOrbitModeWithoutAirport = false

  // Check if in orbit mode without airport (use followed aircraft as reference)
  if (
    isOrbitWithoutAirport(currentAirport, followMode, followingCallsign) &&
    interpolatedAircraft.has(followingCallsign!)
  ) {
    const followedAircraft = interpolatedAircraft.get(followingCallsign!)!
    refLat = followedAircraft.interpolatedLatitude
    refLon = followedAircraft.interpolatedLongitude
    groundElevationMeters = followedAircraft.interpolatedAltitude
    refAltitudeFeet = followedAircraft.interpolatedAltitude
    isOrbitModeWithoutAirport = true
  } else if (currentAirport) {
    // Normal mode: use tower position
    const towerPos = getTowerPosition(currentAirport, towerHeight, customTowerPosition ?? undefined)
    refLat = towerPos.latitude
    refLon = towerPos.longitude
    groundElevationMeters = currentAirport.elevation ? currentAirport.elevation * 0.3048 : 0
    airportElevationFeet = currentAirport.elevation || 0
    // Tower altitude = ground elevation + tower height (convert tower height from meters to feet)
    refAltitudeFeet = (currentAirport.elevation || 0) + towerHeight / 0.3048
  }

  // =========================================================================
  // 1. Core Cesium Viewer Initialization
  // =========================================================================
  const { viewer, modelPoolRefs, silhouetteRefs } = useCesiumViewer(containerRef, viewportId, {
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
    modelBrightness: builtinModelBrightness, // Initial pool uses built-in brightness
  })

  // =========================================================================
  // 1a. Imagery Provider Management
  // =========================================================================
  // Manages runtime switching between Cesium Ion (Bing Maps) and Google Maps imagery
  useImageryProvider(viewer, {
    provider: imagerySettings.provider,
    googleMapsApiKey: imagerySettings.googleMapsApiKey,
    cesiumIonToken,
    cesiumAdjustments: imagerySettings.cesiumAdjustments,
    googleAdjustments: imagerySettings.googleAdjustments,
  })

  // =========================================================================
  // 2. Terrain Quality Management
  // =========================================================================
  useTerrainQuality(viewer, terrainQuality, inMemoryTileCacheSize)

  // =========================================================================
  // 2a. Terrain Flattening (Runway Surface Correction)
  // =========================================================================
  // Get runways for the current airport (memoized to prevent re-renders)
  const currentRunways = useMemo(() => {
    if (!currentAirport?.icao || !runwaysLoaded) return []
    return getRunwaysWithCoordinates(currentAirport.icao)
  }, [currentAirport?.icao, runwaysLoaded, getRunwaysWithCoordinates])

  useTerrainFlattening({
    viewer,
    currentAirportIcao: currentAirport?.icao ?? null,
    runways: currentRunways,
    enabled: enableTerrainFlattening,
    blendDistance: terrainBlendDistance,
  })

  // =========================================================================
  // 3. Lighting and Shadow Configuration
  // =========================================================================
  // Sun elevation at camera position, from Cesium's clock: sun shadows are off below the horizon, and imagery darkens at night
  const sunElevation = useSunElevation(viewer)

  useCesiumLighting(viewer, {
    isInset,
    insetGraphics,
    viewMode,
    enableLighting,
    enableGroundAtmosphere,
    enableShadows,
    sunElevationDeg: sunElevation,
    shadowMapSize,
    shadowMaxDistance,
    shadowDarkness,
    shadowSoftness,
    shadowFadingEnabled,
    shadowNormalOffset,
    aircraftShadowsOnly,
    shadowDepthBias,
    shadowPolygonOffsetFactor,
    shadowPolygonOffsetUnits,
  })

  // =========================================================================
  // 3a. Night-Time Darkening (requires enableLighting)
  // =========================================================================
  // Darken satellite imagery based on sun position
  useCesiumNightDarkening(viewer, sunElevation, {
    enabled: enableNightDarkening && enableLighting, // Only works with lighting enabled
    intensity: nightDarkeningIntensity,
  })

  // =========================================================================
  // 3c. Hide Stars When OVC Cloud Layer Present
  // =========================================================================
  // Babylon.js clouds render on a transparent canvas overlay, so they can't
  // truly block Cesium's stars. Instead, we hide Cesium's skyBox when there's
  // an OVC (overcast) cloud layer that would obscure the sky. The moon is also
  // hidden when the user turns it off in settings.
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return

    // Check if any cloud layer is OVC (coverage >= 0.95)
    const hasOvcLayer = cloudLayers.some((layer) => layer.coverage >= 0.95)

    // Toggle Cesium's star rendering
    if (viewer.scene.skyBox) {
      viewer.scene.skyBox.show = !hasOvcLayer
    }
    // Also toggle sun/moon for consistency
    if (viewer.scene.sun) {
      viewer.scene.sun.show = !hasOvcLayer
    }
    if (viewer.scene.moon) {
      viewer.scene.moon.show = showMoon && !hasOvcLayer
    }
  }, [viewer, cloudLayers, showMoon])

  // =========================================================================
  // 3b. Camera Near Plane (for depth precision)
  // =========================================================================
  // NOTE: Disabled for now - Cesium's frustum needs special handling
  // The default near plane (0.1m) is already good for most cases
  // Setting it requires the frustum to be fully initialized with fov/aspectRatio/far
  // which doesn't happen reliably in all scenarios
  /*
  useEffect(() => {
    if (!viewer) return
    // Update camera near plane for better depth/shadow precision
    // Higher values improve precision but clip nearby objects
    // Defer until after first render when frustum is fully initialized
    const removeListener = viewer.scene.postRender.addEventListener(() => {
      removeListener() // Only run once
      try {
        const frustum = viewer.camera.frustum
        if (
          frustum instanceof Cesium.PerspectiveFrustum &&
          frustum.fov !== undefined &&
          frustum.aspectRatio !== undefined &&
          frustum.far !== undefined
        ) {
          frustum.near = cameraNearPlane
        }
      } catch (e) {
        // Frustum not fully initialized yet, ignore
        console.warn('[Camera Near Plane] Frustum not ready, skipping:', e)
      }
    })
    return () => {
      removeListener()
    }
  }, [viewer, cameraNearPlane])
  */

  // =========================================================================
  // 4. Weather Effects (Fog)
  // =========================================================================
  useCesiumWeather(viewer, showWeatherEffects, showCesiumFog, fogDensity)

  // =========================================================================
  // 5. Ground Aircraft Terrain Sampling (10x per second)
  // =========================================================================
  const groundAircraftTerrain = useGroundAircraftTerrain(viewer, interpolatedAircraft, groundElevationMeters)

  // Inject terrain data into interpolation system for terrain correction
  // groundElevationMeters is in MSL and will be converted to ellipsoidal in the interpolation system
  useEffect(() => {
    setInterpolationTerrainData(groundAircraftTerrain, groundElevationMeters)
  }, [groundAircraftTerrain, groundElevationMeters])

  // =========================================================================
  // 6. Aircraft Model Pool Rendering
  // =========================================================================
  // Note: Render culling (distance + max count filtering) happens inside
  // useAircraftModels on every frame, not here. This is because the animation
  // loop runs outside React's render cycle.
  useAircraftModels(
    viewer,
    modelPoolRefs,
    interpolatedAircraft,
    viewMode,
    followingCallsign,
    groundElevationMeters,
    silhouetteRefs,
    sunElevation,
  )

  // =========================================================================
  // 7. Datablock Label Rendering
  // =========================================================================
  // Tower cab models are loaded inside the Babylon overlay (see useBabylonTowerModel
  // composed into useBabylonOverlay below) so weather meshes can depth-test against
  // the cab geometry. The previous Cesium-side useTowerModel hook has been removed.
  // (Reference position calculated above before hook initialization)

  // =========================================================================
  // 8. Babylon.js Overlay Initialization (before labels - labels need babylonOverlay)
  // =========================================================================
  const babylonOverlay = useBabylonOverlay({
    cesiumViewer: viewer,
    canvas: babylonCanvas,
  })

  // Dev-only agent test harness (window.__tc3d) for MCP-driven tests
  useAgentHarness(viewer, { engine: babylonOverlay.engine ?? null, scene: babylonOverlay.scene ?? null })

  // Adjust Babylon.js lighting based on sun position
  useBabylonNightLighting(babylonOverlay?.scene ?? null, sunElevation, {
    enabled: enableNightDarkening && enableLighting,
  })

  // Sync Babylon directional light's direction to the actual sun position so the
  // tower cab lights and self-shadows realistically as the day progresses.
  useBabylonSunDirection({
    scene: babylonOverlay?.scene ?? null,
    cesiumViewer: viewer,
    getFixedToEnu: babylonOverlay.getFixedToEnu,
    enabled: enableLighting,
    timeMode,
    fixedTimeHour,
  })

  useCesiumLabels({
    viewer,
    babylonOverlay, // Now passes actual babylonOverlay (may be null initially, but will update)
    interpolatedAircraft, // Culling happens inside the hook on every frame
    datablockMode,
    viewMode,
    followingCallsign,
    currentAirportIcao: currentAirport?.icao?.toUpperCase() ?? null,
    airportElevationFeet,
    groundElevationMeters,
    towerHeight,
    refLat,
    refLon,
    refAltitudeFeet,
    labelVisibilityDistance,
    showGroundTraffic,
    showAirborneTraffic,
    searchQuery,
    filterAirportTraffic,
    isOrbitModeWithoutAirport,
    groundAircraftTerrain, // Pass terrain heights for correct label attachment
    isInset, // Use more restrictive datablock filtering for inset viewports
  })

  // =========================================================================
  // 9. Camera Controls
  // =========================================================================
  useCesiumCamera(viewer, viewportId, interpolatedAircraft, isActivated)

  // =========================================================================
  // 10. Auto-Airport Switching (only on main viewport)
  // =========================================================================
  useAutoAirportSwitch({
    cameraPosition: viewportId === 'main' ? cameraGeoPosition : null,
    enabled: viewportId === 'main' && enableAutoAirportSwitch,
  })

  // Enable weather interpolation when setting is on AND not at a specific airport
  // When at an airport, App.tsx handles weather via fetchWeather(icao) which uses
  // the airport's own METAR. Interpolation should only be used when flying between
  // airports or in "orbit without airport" mode.
  useEffect(() => {
    if (enableWeatherInterpolation && showWeatherEffects && !currentAirport) {
      // Not at an airport - use interpolated weather from nearby stations
      setUseInterpolation(true)
      startInterpolatedAutoRefresh()
    } else {
      // At an airport or interpolation disabled - use airport METAR directly
      // This prevents interpolated weather from overwriting airport-specific data
      setUseInterpolation(false)
    }
  }, [
    enableWeatherInterpolation,
    showWeatherEffects,
    currentAirport,
    setUseInterpolation,
    startInterpolatedAutoRefresh,
  ])

  // Notify parent when viewer is ready (for VR integration)
  useEffect(() => {
    if (onViewerReady) {
      onViewerReady(viewer)
    }
  }, [viewer, onViewerReady])

  // Create Babylon canvas after Cesium viewer is ready
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !containerRef.current || babylonCanvasCreatedRef.current) return

    // Create canvas element programmatically
    const canvas = document.createElement('canvas')
    canvas.className = 'babylon-overlay-canvas'
    canvas.style.position = 'absolute'
    canvas.style.top = '0'
    canvas.style.left = '0'
    canvas.style.width = '100%'
    canvas.style.height = '100%'
    canvas.style.pointerEvents = 'none'
    canvas.style.zIndex = '10'

    // Add canvas to the Cesium viewer's container
    containerRef.current.appendChild(canvas)
    babylonCanvasCreatedRef.current = true
    babylonCanvasRef.current = canvas
    setBabylonCanvas(canvas)

    return () => {
      if (canvas.parentNode) {
        canvas.parentNode.removeChild(canvas)
      }
      babylonCanvasCreatedRef.current = false
    }
  }, [viewer])

  // =========================================================================
  // Orchestration Logic (remains in component)
  // =========================================================================

  // Clear old IndexedDB tile cache on startup (we now use Service Worker caching)
  useEffect(() => {
    // Clear any residual data from the old IndexedDB cache
    if ('indexedDB' in window) {
      indexedDB.deleteDatabase('cesium-tile-cache')
    }
  }, [])

  // Update in-memory tile cache size when setting changes
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    viewer.scene.globe.tileCacheSize = inMemoryTileCacheSize
  }, [viewer, inMemoryTileCacheSize])

  // Handle terrain cache clear requests from settings
  const clearTerrainCacheRequested = useUIFeedbackStore((state) => state.clearTerrainCacheRequested)
  const acknowledgeClearTerrainCache = useUIFeedbackStore((state) => state.acknowledgeClearTerrainCache)
  const showFeedback = useUIFeedbackStore((state) => state.showFeedback)

  useEffect(() => {
    if (!clearTerrainCacheRequested || !viewer || viewer.isDestroyed()) return

    const clearCache = async () => {
      try {
        // Import dynamically to avoid circular dependencies
        const { clearAllTerrainCaches } = await import('../../utils/terrainCache')
        await clearAllTerrainCaches(viewer)
        showFeedback('Terrain cache cleared', 'success')
      } catch (error) {
        console.error('[CesiumViewer] Failed to clear terrain cache:', error)
        showFeedback('Failed to clear cache', 'error')
      } finally {
        acknowledgeClearTerrainCache()
      }
    }

    void clearCache()
  }, [clearTerrainCacheRequested, viewer, acknowledgeClearTerrainCache, showFeedback])

  // Apply target frame rate limit for main viewport (0 = unlimited)
  // Insets use their own RAF loop with separate frame rate control
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || isInset) return
    // Cesium's targetFrameRate: undefined means unlimited (uses requestAnimationFrame)
    // A number limits the frame rate to that value
    const effectiveFramerate = maxFramerate > 0 ? maxFramerate : undefined
    // biome-ignore lint/suspicious/noExplicitAny: Cesium internal API
    ;(viewer as any).targetFrameRate = effectiveFramerate
  }, [viewer, maxFramerate, isInset])

  // For inset viewports: Run our own RAF loop for vsync-aligned rendering
  // With requestRenderMode: true, Cesium doesn't run its own RAF loop.
  // We run a continuous RAF loop that renders at display refresh rate,
  // reading from sharedInterpolatedStates which is updated by broadcast reception.
  // This decouples data arrival timing from render timing for smooth animation.
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !isInset) return

    // Calculate effective frame rate for insets
    // 'match' uses main viewport's maxFramerate setting, otherwise use the explicit value
    // Default to 'match' if maxFramerate field is missing (old settings)
    const insetFramerateSetting = insetGraphics?.maxFramerate ?? 'match'
    const insetMaxFps = insetFramerateSetting === 'match' ? maxFramerate : insetFramerateSetting
    // 0 means unlimited (render every RAF frame)
    const minFrameInterval = insetMaxFps > 0 ? 1000 / insetMaxFps : 0

    let running = true
    let frameId: number
    let lastRenderTime = 0

    // FPS tracking for monitoring
    let renderCount = 0
    let lastFpsLogTime = performance.now()

    const renderLoop = (timestamp: number) => {
      if (!running || viewer.isDestroyed()) return

      // Frame rate limiting: skip render if not enough time has passed
      if (minFrameInterval > 0 && timestamp - lastRenderTime < minFrameInterval) {
        frameId = requestAnimationFrame(renderLoop)
        return
      }
      lastRenderTime = timestamp

      viewer.scene.render()
      renderCount++

      // Log FPS every 5 seconds
      const now = performance.now()
      if (now - lastFpsLogTime >= 5000) {
        const fps = (renderCount / (now - lastFpsLogTime)) * 1000
        insetLog(
          `[Inset FPS] ${fps.toFixed(1)} FPS (${renderCount} frames in ${((now - lastFpsLogTime) / 1000).toFixed(1)}s)`,
        )
        renderCount = 0
        lastFpsLogTime = now
      }

      frameId = requestAnimationFrame(renderLoop)
    }

    frameId = requestAnimationFrame(renderLoop)

    return () => {
      running = false
      cancelAnimationFrame(frameId)
    }
  }, [viewer, isInset, insetGraphics?.maxFramerate, maxFramerate])

  // Time of day control (real time vs fixed time)
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return

    if (timeMode === 'fixed' && currentAirport) {
      // Calculate the specified local time at the tower location
      const towerPos = getTowerPosition(currentAirport, towerHeight, customTowerPosition ?? undefined)
      const now = new Date()

      // Start with UTC midnight of today
      const targetTime = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0))

      // Add the fixed hour in UTC, then adjust for longitude to get local time
      // Longitude / 15 gives hours offset from UTC (east is positive)
      const longitudeOffsetHours = towerPos.longitude / 15
      const utcHour = fixedTimeHour - longitudeOffsetHours
      targetTime.setTime(targetTime.getTime() + utcHour * 60 * 60 * 1000)

      viewer.clock.currentTime = Cesium.JulianDate.fromDate(targetTime)
      viewer.clock.shouldAnimate = false
    } else {
      // Real time mode - use current time and animate
      viewer.clock.currentTime = Cesium.JulianDate.now()
      viewer.clock.shouldAnimate = true
    }
  }, [viewer, timeMode, fixedTimeHour, currentAirport, towerHeight, customTowerPosition])

  // Manage OSM 3D Buildings tileset
  // Skip loading buildings for inset viewports to reduce memory usage and prevent WebGL context issues
  // Unless inset buildings setting is enabled
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    // Skip buildings for insets unless buildings enabled
    const insetBuildingsEnabled = isInset && insetGraphics.buildings
    if (isInset && !insetBuildingsEnabled) return

    // The facade shader's floor lines read each building's base from a per-tile lookup texture,
    // bound by wrapping Cesium's private BatchTexturePipelineStage.process
    // (Source/Scene/Model/BatchTexturePipelineStage.js); this throws, naming the Cesium version,
    // when that function is gone.
    installBuildingLookupStage()

    let currentTileset: Cesium.Cesium3DTileset | null = null
    let detachLookup: (() => void) | null = null
    let isCancelled = false

    const loadBuildings = async () => {
      if (show3DBuildings) {
        try {
          // Cesium's declaration for createOsmBuildingsAsync lists only its own four options, but
          // its JSDoc says "Any options allowed by the Cesium3DTileset constructor may be
          // specified here", and the tileset it builds passes them on to its environment map
          // manager.
          const tileset = await Cesium.createOsmBuildingsAsync({
            environmentMapOptions: neutralEnvironmentMapOptions(),
          } as unknown as Parameters<typeof Cesium.createOsmBuildingsAsync>[0])
          if (isCancelled) return

          // Configure LOD based on buildingQuality setting
          // maximumScreenSpaceError: lower = more detail at distance, higher = less detail
          // cacheBytes: higher = more tiles cached in memory
          const qualitySettings = {
            low: { maxError: 24, cacheBytes: 0 }, // Aggressive LOD reduction, no caching
            medium: { maxError: 16, cacheBytes: 256 * 1024 * 1024 }, // Default Cesium behavior
            high: { maxError: 8, cacheBytes: 512 * 1024 * 1024 }, // Keep detail longer
          }
          const settings = qualitySettings[buildingQuality] || qualitySettings.low
          tileset.cacheBytes = settings.cacheBytes
          tileset.maximumScreenSpaceError = settings.maxError

          // Disable building shadows when aircraftShadowsOnly is enabled
          tileset.shadows = aircraftShadowsOnly ? Cesium.ShadowMode.DISABLED : Cesium.ShadowMode.ENABLED

          tileset.customShader = createFacadeShader()
          applyBuildingStyle(tileset)
          aerodromeService
            .load()
            .then(() => {
              if (!isCancelled && isShapeFallbackOn()) tileset.makeStyleDirty()
            })
            .catch((error: unknown) => {
              console.error(
                '[CesiumViewer] Aerodrome boundaries failed to load; buildings near the field keep their tag types',
                error,
              )
            })
          detachLookup = attachBuildingLookup(tileset, viewer.scene, createLookupTexture, isShapeFallbackOn, () =>
            performance.now(),
          )

          viewer.scene.primitives.add(tileset)
          currentTileset = tileset
          setBuildingsTileset(tileset)
        } catch (error) {
          console.error('Error loading OSM Buildings:', error)
        }
      }
    }

    loadBuildings()

    return () => {
      isCancelled = true
      detachLookup?.()
      if (currentTileset && viewer && !viewer.isDestroyed()) {
        viewer.scene.primitives.remove(currentTileset)
        setBuildingsTileset(null)
      }
    }
  }, [viewer, show3DBuildings, buildingQuality, isInset, insetGraphics, aircraftShadowsOnly])

  // Update building shadows when aircraftShadowsOnly changes
  useEffect(() => {
    if (!buildingsTileset) return
    buildingsTileset.shadows = aircraftShadowsOnly ? Cesium.ShadowMode.DISABLED : Cesium.ShadowMode.ENABLED
  }, [buildingsTileset, aircraftShadowsOnly])

  // The building style types untyped buildings by the selected airport's building-type lookup, then
  // by shape inside its aerodrome boundary. Both are set together once the lookup load settles, with
  // one restyle. Each window (the main one or an inset iframe) holds its own area and lookup and
  // restyles its own tileset; only the main window's viewer clears them.
  const currentIcao = currentAirport?.icao
  useEffect(
    () =>
      startAirportBuildingTyping(currentIcao, isInset, {
        load: (icao) => buildingTypeService.load(icao),
        area: (icao) => fenceArea(aerodromeService, icao),
        setArea: setShapeFallbackArea,
        setLookup: setBuildingTypeLookup,
        restyle: () => {
          if (buildingsTileset && !buildingsTileset.isDestroyed()) buildingsTileset.makeStyleDirty()
        },
      }),
    [currentIcao, buildingsTileset, isInset],
  )

  // Setup Babylon root node when airport changes OR when in orbit mode without airport
  // Also set reference position for VATSIM distance filtering
  // Note: We avoid including aircraftStates in dependencies to prevent infinite loops
  // (setReferencePosition -> refilterPilots -> updates aircraftStates -> re-triggers effect)
  useEffect(() => {
    if (!babylonOverlay.sceneReady) return

    // Helper to set reference position only if it changed (prevents infinite loops)
    const setRefPosIfChanged = (lat: number, lon: number) => {
      const last = lastRefPositionRef.current
      if (!last || Math.abs(last.lat - lat) > 0.0001 || Math.abs(last.lon - lon) > 0.0001) {
        lastRefPositionRef.current = { lat, lon }
        setReferencePosition(lat, lon)
      }
    }

    // If we have an airport, use tower position as root
    if (currentAirport) {
      const towerPos = getTowerPosition(currentAirport, towerHeight, customTowerPosition ?? undefined)
      babylonOverlay.setupRootNode(towerPos.latitude, towerPos.longitude, towerPos.height)
      rootNodeSetupRef.current = true

      // Set reference position for VATSIM filtering - only store aircraft near tower
      setRefPosIfChanged(towerPos.latitude, towerPos.longitude)
      return
    }

    // If in orbit mode following an aircraft without airport, use aircraft position as root
    if (isOrbitFollowing(followMode, followingCallsign) && followingCallsign) {
      const interpolated = interpolatedAircraft.get(followingCallsign)

      // Only set up root node if we have interpolated data (at least 2 observations)
      // If not ready yet, the "waiting for data updates" overlay will show
      if (interpolated) {
        babylonOverlay.setupRootNode(
          interpolated.interpolatedLatitude,
          interpolated.interpolatedLongitude,
          interpolated.interpolatedAltitude,
        )
        rootNodeSetupRef.current = true

        // Set reference position to followed aircraft for filtering
        setRefPosIfChanged(interpolated.interpolatedLatitude, interpolated.interpolatedLongitude)
      }
    }
  }, [
    currentAirport,
    towerHeight,
    babylonOverlay.sceneReady,
    babylonOverlay.setupRootNode,
    followMode,
    followingCallsign,
    interpolatedAircraft,
    setReferencePosition,
    customTowerPosition,
  ])

  // Sync Babylon overlay and update aircraft on each render frame
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return

    // GPU timer queries measure real GPU execution time, which the JS-side phase timers miss:
    // a GPU-bound frame submits its draw calls quickly (small "Draw" time) but the GPU spends
    // far longer executing them, and that cost otherwise hides inside "Idle/VSync". Main viewport
    // only — insets render on their own context and RAF loop.
    let cesiumGpuTimer: GpuFrameTimer | null = null
    let babylonGpuTimer: GpuFrameTimer | null = null
    let cesiumGpuResults: readonly number[] = NO_GPU_RESULTS
    let babylonGpuResults: readonly number[] = NO_GPU_RESULTS
    let rendererLogged = false

    const getCesiumGl = (): WebGL2RenderingContext | null => {
      const gl = (viewer.scene as unknown as { context?: { _gl?: unknown } }).context?._gl
      return gl instanceof WebGL2RenderingContext ? gl : null
    }
    const getBabylonGl = (): WebGL2RenderingContext | null => {
      const engine = babylonOverlay.engine
      const gl = engine ? (engine as unknown as { _gl?: unknown })._gl : null
      return gl instanceof WebGL2RenderingContext ? gl : null
    }

    // Track Cesium update phase (scene graph updates, culling, animations)
    const removePreUpdate = viewer.scene.preUpdate.addEventListener(() => {
      performanceMonitor.startFrame()
      performanceMonitor.markCesiumPreUpdate()
    })

    const removePostUpdate = viewer.scene.postUpdate.addEventListener(() => {
      performanceMonitor.markCesiumPostUpdate()
    })

    // Track Cesium render/draw phase (actual GPU drawing)
    const removePreRender = viewer.scene.preRender.addEventListener(() => {
      performanceMonitor.markCesiumPreRender()

      if (!isInset) {
        if (!cesiumGpuTimer) {
          const gl = getCesiumGl()
          if (gl) {
            cesiumGpuTimer = new GpuFrameTimer(gl)
            if (!rendererLogged) {
              const info = getRendererInfo(gl)
              performanceMonitor.setRendererInfo(info.renderer)
              // Non-reactive read: this value is for the diagnostic log only and must not
              // re-initialize the render listeners when the user changes the setting.
              const cappedFps = useSettingsStore.getState().graphics.maxFramerate
              console.log(
                `[GPU] Cesium renderer="${info.renderer}" vendor="${info.vendor}" webgl2=${info.isWebgl2} timerQuery=${cesiumGpuTimer.isSupported} maxFramerate=${cappedFps}`,
              )
              rendererLogged = true
            }
          }
        }
        // Read back completed results, then open this frame's query around the Cesium draw.
        cesiumGpuResults = cesiumGpuTimer?.poll() ?? NO_GPU_RESULTS
        cesiumGpuTimer?.begin()
      }
    })

    // Update aircraft and sync Babylon overlay AFTER render when camera position is finalized
    // This runs every frame (~60fps) to ensure smooth interpolated aircraft movement
    const removePostRender = viewer.scene.postRender.addEventListener(() => {
      // Record Cesium render time and scene statistics
      const primitiveCount = viewer.scene.primitives.length
      const globe = viewer.scene.globe
      // Access tile loading stats via internal surface (may not be available in all Cesium versions)
      const surface = (
        globe as unknown as { _surface?: { tileProvider?: { _tilesToRenderByTextureCount?: unknown[] } } }
      )._surface
      const tilesLoaded = surface?.tileProvider?._tilesToRenderByTextureCount?.length ?? 0
      const tilesLoading = (globe as unknown as { _tilesLoading?: number })._tilesLoading ?? 0
      performanceMonitor.markCesiumPostRender(primitiveCount, tilesLoaded, tilesLoading)

      // Close the Cesium GPU timer query opened in preRender.
      cesiumGpuTimer?.end()

      performanceMonitor.startTimer('babylonSync')
      babylonOverlay.syncCamera()
      performanceMonitor.endTimer('babylonSync')

      // Lazily create the Babylon GPU timer once the overlay engine/context exists.
      if (!isInset && !babylonGpuTimer) {
        const gl = getBabylonGl()
        if (gl) {
          babylonGpuTimer = new GpuFrameTimer(gl)
        }
      }
      performanceMonitor.startTimer('babylonRender')
      babylonGpuResults = babylonGpuTimer?.poll() ?? NO_GPU_RESULTS
      babylonGpuTimer?.begin()
      babylonOverlay.render()
      babylonGpuTimer?.end()
      performanceMonitor.endTimer('babylonRender')

      if (!isInset) {
        const cesiumMs = cesiumGpuTimer?.isSupported ? cesiumGpuTimer.gpuMs : -1
        const babylonMs = babylonGpuTimer?.isSupported ? babylonGpuTimer.gpuMs : -1
        performanceMonitor.setGpuTimings(cesiumMs, babylonMs, cesiumMs >= 0 || babylonMs >= 0)
        performanceMonitor.pushGpuSamples(cesiumGpuResults, babylonGpuResults)
      }

      // Update camera position for weather interpolation and auto-airport switching
      // Track position when:
      // 1. Weather interpolation is enabled (camera-based weather)
      // 2. Orbit mode without airport (legacy nearest METAR mode)
      // 3. Auto-airport switching is enabled
      const shouldTrackCamera =
        (showWeatherEffects && enableWeatherInterpolation) ||
        (showWeatherEffects && isOrbitWithoutAirport(currentAirport, followMode, followingCallsign)) ||
        enableAutoAirportSwitch

      if (shouldTrackCamera) {
        const cameraCartographic = viewer.camera.positionCartographic
        if (cameraCartographic) {
          const lat = Cesium.Math.toDegrees(cameraCartographic.latitude)
          const lon = Cesium.Math.toDegrees(cameraCartographic.longitude)

          // Only update state if position changed significantly (~100m threshold)
          // This prevents React re-renders every frame
          const POSITION_THRESHOLD_DEG = 0.001
          const positionChanged =
            !cameraGeoPosition ||
            Math.abs(lat - cameraGeoPosition.lat) > POSITION_THRESHOLD_DEG ||
            Math.abs(lon - cameraGeoPosition.lon) > POSITION_THRESHOLD_DEG

          if (positionChanged) {
            // Update local state for auto-airport switching
            setCameraGeoPosition({ lat, lon })
          }

          // Update weather store for interpolation/nearest METAR
          // (has its own internal throttling)
          // Only fetch weather when viewing a specific location (not globe from space)
          if (showWeatherEffects && hasViewingContext(currentAirport, followMode, followingCallsign)) {
            updateCameraPosition(lat, lon)
          }
        }
      }

      performanceMonitor.endFrame()
    })

    return () => {
      removePreUpdate()
      removePostUpdate()
      removePreRender()
      removePostRender()
      cesiumGpuTimer?.dispose()
      babylonGpuTimer?.dispose()
    }
  }, [
    viewer,
    babylonOverlay,
    showWeatherEffects,
    enableWeatherInterpolation,
    enableAutoAirportSwitch,
    followMode,
    followingCallsign,
    currentAirport,
    updateCameraPosition,
    cameraGeoPosition,
    isInset,
  ])

  // Memory diagnostic logging - logs counters every 5 seconds
  useEffect(() => {
    let swCacheStats = { count: 0, sizeBytes: 0 }

    const logMemoryCounters = async () => {
      const counters = getMemoryCounters()
      const babylonMeshes = babylonOverlay.getAircraftCallsigns().length
      const poolUsed = [...modelPoolRefs.modelPoolAssignments.current.values()].filter((v) => v !== null).length

      // Get Cesium tile cache size if viewer is available
      const cesiumTileCache = viewer?.scene?.globe?.tileCacheSize ?? 0

      // Get service worker cache stats (async but we use last known value to avoid blocking)
      getServiceWorkerCacheStats().then((stats) => {
        swCacheStats = stats
      })
      const cacheSizeMB = (swCacheStats.sizeBytes / (1024 * 1024)).toFixed(1)

      // Calculate memory estimate (rough)
      // StandardMaterial: ~2KB, Mesh: ~5KB, GUI Control: ~1KB
      const estimatedLeakMB =
        ((counters.materialsCreated - counters.materialsDisposed) * 2 +
          (counters.meshesCreated - counters.meshesDisposed) * 5 +
          (counters.guiControlsCreated - counters.guiControlsDisposed) * 1) /
        1024

      // Suppress verbose memory logging - only log when leak is significant
      if (estimatedLeakMB > 50) {
        console.warn(
          `[Memory] Potential leak detected: ${estimatedLeakMB.toFixed(2)}MB | ` +
            `Babylon - Mat: ${counters.materialsCreated - counters.materialsDisposed} Mesh: ${counters.meshesCreated - counters.meshesDisposed} GUI: ${counters.guiControlsCreated - counters.guiControlsDisposed} AC: ${babylonMeshes} | ` +
            `Cesium - Pool: ${poolUsed}/100 TileCache: ${cesiumTileCache} | ` +
            `VATSIM: ${pilotsFilteredByDistance}/${totalPilotsFromApi} | ` +
            `SW Cache: ${swCacheStats.count} tiles ${cacheSizeMB}MB`,
        )
      }

      // Periodic frame-timing summary captured to temp/console.log (only when FPS is degraded),
      // so a slowdown can be diagnosed from the log file without watching the on-screen monitor.
      const m = performanceMonitor.getMetrics()
      if (m.fps > 0 && m.fps < 50) {
        const presentWaitMs = Math.max(0, m.idleTime - m.blockedJsMs)
        const gpuTotalMs = Math.max(0, m.gpuCesiumMs) + Math.max(0, m.gpuBabylonMs)
        const gpuSummary = m.gpuSupported
          ? `gpu{total:${gpuTotalMs.toFixed(1)} cesium:${m.gpuCesiumMs.toFixed(1)} babylon:${m.gpuBabylonMs.toFixed(1)}}`
          : 'gpu{unsupported}'
        console.warn(
          `[Perf] fps=${m.fps.toFixed(1)} interval=${m.frameInterval.toFixed(1)}ms work=${m.totalFrame.toFixed(1)}ms ` +
            `idle=${m.idleTime.toFixed(1)}ms(blockedJS=${m.blockedJsMs.toFixed(1)} present=${presentWaitMs.toFixed(1)}) ` +
            `${gpuSummary} renderer="${m.gpuRenderer}"`,
        )
      }
    }

    const intervalId = setInterval(logMemoryCounters, 5000)
    return () => clearInterval(intervalId)
  }, [babylonOverlay, totalPilotsFromApi, pilotsFilteredByDistance, modelPoolRefs, viewer])

  // Measuring mode event handlers
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !isMeasuring) {
      // Clear preview when not measuring
      setPreviewPoint(null)
      return
    }

    const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas)

    // Helper to pick terrain position
    const pickTerrainPosition = (position: Cesium.Cartesian2) => {
      const cartesian = viewer.scene.pickPosition(position)
      if (!cartesian) return null

      const cartographic = Cesium.Cartographic.fromCartesian(cartesian)
      return {
        cartesian,
        cartographic: {
          latitude: Cesium.Math.toDegrees(cartographic.latitude),
          longitude: Cesium.Math.toDegrees(cartographic.longitude),
          height: cartographic.height,
        },
      }
    }

    // Helper to check if click is near a measurement endpoint
    const findNearbyMeasurementEndpoint = (screenPos: Cesium.Cartesian2): string | null => {
      const threshold = 15 // pixels
      for (const m of measurements) {
        // Check point1
        const p1Screen = Cesium.SceneTransforms.worldToWindowCoordinates(viewer.scene, m.point1.cartesian)
        if (p1Screen) {
          const dx = p1Screen.x - screenPos.x
          const dy = p1Screen.y - screenPos.y
          if (Math.sqrt(dx * dx + dy * dy) < threshold) {
            return m.id
          }
        }
        // Check point2
        const p2Screen = Cesium.SceneTransforms.worldToWindowCoordinates(viewer.scene, m.point2.cartesian)
        if (p2Screen) {
          const dx = p2Screen.x - screenPos.x
          const dy = p2Screen.y - screenPos.y
          if (Math.sqrt(dx * dx + dy * dy) < threshold) {
            return m.id
          }
        }
      }
      return null
    }

    // Left-click: Set pending point or complete measurement
    handler.setInputAction((click: { position: Cesium.Cartesian2 }) => {
      const point = pickTerrainPosition(click.position)
      if (!point) return

      if (!pendingPoint) {
        // First click - set pending point
        setPendingPoint(point)
      } else {
        // Second click - complete the measurement
        completeMeasurement(point)
      }
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK)

    // Mouse move: Update preview when we have a pending point
    handler.setInputAction((movement: { endPosition: Cesium.Cartesian2 }) => {
      if (!pendingPoint) {
        setPreviewPoint(null)
        return
      }

      const point = pickTerrainPosition(movement.endPosition)
      setPreviewPoint(point)
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE)

    // Right-click: Remove measurement if clicking near an endpoint
    handler.setInputAction((click: { position: Cesium.Cartesian2 }) => {
      const measurementId = findNearbyMeasurementEndpoint(click.position)
      if (measurementId) {
        removeMeasurement(measurementId)
      }
    }, Cesium.ScreenSpaceEventType.RIGHT_CLICK)

    // Escape key: Cancel pending measurement
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && pendingPoint) {
        cancelPendingMeasurement()
      }
    }
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      handler.destroy()
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [
    viewer,
    isMeasuring,
    measurements,
    pendingPoint,
    setPendingPoint,
    setPreviewPoint,
    completeMeasurement,
    cancelPendingMeasurement,
    removeMeasurement,
  ])

  // Datablock SLEW mode - click on aircraft to move its label position
  const pendingDirection = useDatablockPositionStore((state) => state.pendingDirection)

  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !pendingDirection) return

    const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas)

    // Helper to find aircraft near click position (checks both datablocks and aircraft models)
    const findAircraftAtPosition = (screenPos: Cesium.Cartesian2): string | null => {
      // First, check if clicking on a datablock label
      // Label bounds are stored in device pixels, so scale click coordinates for high-DPI displays
      const datablockStore = useDatablockPositionStore.getState()
      const dpr = window.devicePixelRatio || 1
      const labelCallsign = datablockStore.findLabelAtPosition(screenPos.x * dpr, screenPos.y * dpr)
      if (labelCallsign) {
        return labelCallsign
      }

      // Otherwise, check if clicking near an aircraft position
      const threshold = 30 // pixels

      for (const [callsign, aircraft] of interpolatedAircraft) {
        const position = Cesium.Cartesian3.fromDegrees(
          aircraft.interpolatedLongitude,
          aircraft.interpolatedLatitude,
          aircraft.interpolatedAltitude,
        )
        const windowPos = Cesium.SceneTransforms.worldToWindowCoordinates(viewer.scene, position)
        if (!windowPos) continue

        const dx = windowPos.x - screenPos.x
        const dy = windowPos.y - screenPos.y
        if (Math.sqrt(dx * dx + dy * dy) < threshold) {
          return callsign
        }
      }
      return null
    }

    handler.setInputAction((click: { position: Cesium.Cartesian2 }) => {
      const datablockStore = useDatablockPositionStore.getState()
      if (!datablockStore.pendingDirection) return

      const callsign = findAircraftAtPosition(click.position)
      if (callsign) {
        // Key 5 means "reset to default" - clear per-aircraft override
        if (datablockStore.pendingDirection === 5) {
          datablockStore.clearAircraftOverride(callsign)
          const appDefault = useGlobalSettingsStore.getState().display.defaultDatablockDirection
          useUIFeedbackStore
            .getState()
            .showFeedback(`${callsign} datablock reset to default (${appDefault})`, 'success')
        } else {
          datablockStore.setAircraftPosition(callsign, datablockStore.pendingDirection)
          useUIFeedbackStore
            .getState()
            .showFeedback(`${callsign} datablock → position ${datablockStore.pendingDirection}`, 'success')
        }
      }
      // Clear pending direction whether we found an aircraft or not
      datablockStore.setPendingDirection(null)
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK)

    return () => handler.destroy()
  }, [viewer, pendingDirection, interpolatedAircraft])

  return (
    <div className={`cesium-viewer-container ${isInset ? 'inset' : ''}`} ref={containerRef}>
      {!isInset && <DebugCoordinateOverlay viewer={viewer} enabled={enableDebugCoordinateOverlay} />}
    </div>
  )
}

export default CesiumViewer
