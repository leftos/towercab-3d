import * as Cesium from 'cesium'
import { useCallback, useEffect, useRef } from 'react'
import { aircraftDimensionsService } from '@/services/AircraftDimensionsService'
import { reportOnScreen } from '@/services/onScreenModels'
import { runwayService } from '@/services/RunwayService'
import { useAircraftTimelineStore } from '@/stores/aircraftTimelineStore'
import { useAirportStore } from '@/stores/airportStore'
import type { Runway } from '@/types/airport'
import { createDrawnRecords, fillDrawnAircraft } from '@/utils/aircraft/drawnAircraft'
import {
  beginSlotLoad,
  choosePoolSlot,
  drawnPlacement,
  type ModelPlacement,
  type PoolBookkeeping,
  releasePoolSlot,
  restoreSlotAfterFailedLoad,
  skipUpdateWhileHidden,
  slotNeedsLoad,
} from '@/utils/aircraft/modelPool'
import { type TakeoffSource, takeoffSignalsFor } from '@/utils/aircraft/takeoffSignals'
import type { OutsideLight } from '@/utils/naturalLight'
import { aircraftLight, applyAircraftLight, sceneryNightGlow } from '@/utils/sceneryLight'
import {
  clearSurfaceState,
  surfaceFrameFor,
  updateSurfaceAnimation,
  wheelRadiusForWingspan,
} from '@/utils/surfaceAnimationController'
import { aircraftColorShare, isDrawnUnlit, type MixedColour, unlitColorShare, unlitColour } from '@/utils/surfaceLight'
import {
  FSLTL_MODEL_HEIGHT_OFFSET,
  getFsltlModelColorBlendAmount,
  getModelColorBlendAmount,
  getModelColorRgb,
} from '../constants/rendering'
import { aircraftModelService, type ModelInfo } from '../services/AircraftModelService'
import { MSFSModelConversionService } from '../services/MSFSModelConversionService'
import { settingsSharedWorkerService } from '../services/SettingsSharedWorkerService'
import { useSettingsStore } from '../stores/settingsStore'
import type { ViewMode } from '../types'
import type { InterpolatedAircraftState } from '../types/vatsim'
import { keepSkyAboveEllipsoid, neutralEnvironmentMapOptions } from '../utils/environmentMap'
import {
  applyGearAnimation,
  applySurfaceAnimation,
  clearGearState,
  gearHeightAboveGroundMeters,
  getCurrentGearProgress,
  initializeGearState,
  updateGearAnimation,
} from '../utils/gearAnimationController'
import { clearAnimationCache, getModelGroundData, parseGroundDataFromUrl } from '../utils/gltfAnimationParser'
import { aircraftModelHeading } from '../utils/modelOrientation'
import { performanceMonitor } from '../utils/performanceMonitor'
import type { ModelPoolRefs, SilhouetteRefs } from './useCesiumViewer'
import { isInsetContext } from './useInsetStoreSync'
import { filterAircraftForRendering } from './useRenderCulling'
import { getModelInfoForCallsign, insetLog } from './useSharedWorkerConsumer'

/**
 * Counts loads under way. A load of what failed before is told apart, since the app asks for it again on every frame and
 * the count would never come to rest; once such a load comes through, its file counts as any other again.
 */
export function createLoadCount() {
  const failed = new Set<string>()
  const retries = new Map<string, number>()
  let underWay = 0
  const addRetry = (key: string, change: 1 | -1): void => {
    const left = (retries.get(key) ?? 0) + change
    if (left === 0) retries.delete(key)
    else retries.set(key, left)
  }
  return {
    /** First loads under way */
    count: (): number => underWay,
    /** The keys of what failed and is loading again */
    retries: (): string[] => [...retries.keys()],
    /** Counts a load until it settles; `load` gives whether it loaded what `key` names */
    track: (key: string, load: Promise<boolean>): void => {
      const isRetry = failed.has(key)
      if (isRetry) addRetry(key, 1)
      else underWay++
      const end = (isLoaded: boolean): void => {
        if (isRetry) addRetry(key, -1)
        else underWay--
        if (isLoaded) failed.delete(key)
        else failed.add(key)
      }
      load.then(end, () => end(false))
    },
  }
}

/** The loads of aircraft models and of their ground data in this window, for `window.__tc3d`. */
export const aircraftModelLoads = createLoadCount()

let isPoolReady = false

/** Whether the models that stand in for an aircraft's own were there at the last frame; none is drawn before. */
export const isAircraftModelPoolReady = (): boolean => isPoolReady

/** Tells the model service how a load ended. An inset tells nothing: its addresses are the main window's. */
function tellLoadEnded(address: string, isLoaded: boolean): void {
  if (isInsetContext()) return
  if (isLoaded) aircraftModelService.modelLoaded(address)
  else aircraftModelService.modelLoadFailed(address)
}

/** The runways of the airport in use, whose data is asked for once and read again when the airport changes. */
class AirportRunways {
  private hasAskedForData = false
  private airportIcao: string | null = null
  private runways: Runway[] | null = null

  /** The runways of an airport, none without one, or null until the data is there. */
  read(airportIcao: string | null): Runway[] | null {
    this.askForData()
    if (airportIcao !== this.airportIcao) this.runways = null
    this.airportIcao = airportIcao
    if (!this.runways && runwayService.isLoaded()) {
      this.runways = airportIcao ? runwayService.getRunwaysWithCoordinates(airportIcao) : []
    }
    return this.runways
  }

  /** Loads what an inset has not: the service does nothing where it is there */
  private askForData(): void {
    if (this.hasAskedForData) return
    this.hasAskedForData = true
    runwayService.loadRunways().catch(() => {
      // The service has logged why. Without runways a takeoff is told from 60 kt on.
    })
  }
}

const airportRunways = new AirportRunways()

/** Where the takeoff of a drawn aircraft is read from */
const takeoffSource: TakeoffSource = {
  reportsOf: (callsign) => useAircraftTimelineStore.getState().getShownObservations(callsign),
  runways: () => airportRunways.read(useAirportStore.getState().currentAirport?.icao ?? null),
}

/** Has the ground data and animations of an address read anew when its model lands after an earlier failure. */
function forgetFailure(address: string, failedUrls: Set<string>): void {
  if (failedUrls.delete(address)) clearAnimationCache(address)
}

/**
 * Writes the colour CesiumJS mixes into an aircraft, darkened to `share` of what it is by day. An unlit model takes all
 * of its darkness from this colour, since the light on it changes nothing.
 */
function paintModel(model: Cesium.Model, day: MixedColour & { share: number }, isUnlit: boolean): void {
  const { rgb, amount, share } = day
  const [red, green, blue] = rgb
  const lit: MixedColour = { rgb: [red * share, green * share, blue * share], amount }
  const mixed = isUnlit ? unlitColour(day) : lit
  model.color = new Cesium.Color(...mixed.rgb, 1.0)
  model.colorBlendAmount = mixed.amount
}

/**
 * Manages aircraft 3D model rendering using Cesium.Model pool
 *
 * ## Responsibilities
 * - Assign aircraft to model pool slots
 * - Dynamically load aircraft-specific models (B738, A320, etc.)
 * - Position and orient models based on interpolated aircraft state
 * - Apply non-uniform scaling per aircraft type
 * - Handle model visibility and cleanup
 *
 * ## Model Pool System
 * Uses a pool of pre-loaded Cesium.Model primitives to avoid per-aircraft load overhead:
 * - **Pool size**: 100 models (AIRCRAFT_POOL_SIZE)
 * - **Assignment**: Maps callsign → pool index
 * - **Dynamic loading**: Swaps models when aircraft type changes
 * - **Cleanup**: Hides and releases models when aircraft leave viewport
 *
 * ## Model Transformation
 * Each model has a transformation matrix combining:
 * 1. **Translation**: Geographic position (lat/lon/alt) with terrain offset
 * 2. **Rotation**: Heading/pitch/roll in Cesium's coordinate system
 * 3. **Scale**: Non-uniform per-axis scaling from model metadata
 *
 * ## Coordinate System Notes
 * - Models face their glTF +Z along the heading; built-in aircraft have the nose on -Z
 * - Heading adjustment: -90° + 180° to convert from compass (north=0)
 * - Pitch/roll: Negated due to Cesium's coordinate conventions
 *
 * ## Dependencies
 * - Requires: useCesiumViewer for viewer and model pool refs
 * - Requires: useAircraftInterpolation for smooth position data
 * - Reads: aircraftModelService for model URLs and dimensions
 * - Reads: performanceMonitor for diagnostic logging
 *
 * @param viewer - Initialized Cesium.Viewer instance
 * @param modelPoolRefs - Model pool state from useCesiumViewer
 * @param interpolatedAircraft - Map of smoothly interpolated aircraft positions
 * @param viewMode - Current view mode ('3d' or 'topdown')
 * @param followingCallsign - Callsign of followed aircraft (for diagnostic logging)
 * @param groundElevationMeters - Ground elevation in meters MSL (for gear AGL calculation)
 * @param silhouetteRefs - Silhouette stage refs for outline rendering (null for inset viewports)
 * @param outsideLight - The light outside (aircraft darken with the ground)
 * @returns A ref of the aircraft the last frame showed, by callsign
 *
 * @example
 * ```tsx
 * const { viewer, modelPoolRefs, silhouetteRefs } = useCesiumViewer(...)
 * const interpolatedAircraft = useAircraftInterpolation()
 *
 * useAircraftModels(
 *   viewer,
 *   modelPoolRefs,
 *   interpolatedAircraft,
 *   viewMode,
 *   followingCallsign,
 *   groundElevationMeters,
 *   silhouetteRefs,
 *   outsideLight
 * )
 * ```
 */
export function useAircraftModels(
  viewer: Cesium.Viewer | null,
  modelPoolRefs: ModelPoolRefs,
  interpolatedAircraft: Map<string, InterpolatedAircraftState>,
  viewMode: ViewMode,
  followingCallsign: string | null,
  groundElevationMeters: number,
  silhouetteRefs: SilhouetteRefs | null,
  outsideLight: OutsideLight,
) {
  const { modelPool, modelPoolAssignments, modelPoolUrls, modelPoolIsFsltl, modelPoolLoading, modelPoolReady } =
    modelPoolRefs

  // Get model brightness and tint color from settings - separate for built-in and FSLTL models
  const builtinModelBrightness = useSettingsStore((state) => state.graphics.builtinModelBrightness) ?? 1.7
  const fsltlModelBrightness = useSettingsStore((state) => state.graphics.fsltlModelBrightness) ?? 1.0
  const builtinModelTintColor = useSettingsStore((state) => state.graphics.builtinModelTintColor) ?? 'lightBlue'

  // Track previous positions for diagnostic logging
  const prevModelPositionsRef = useRef<Map<string, Cesium.Cartesian3>>(new Map())

  // Reverse lookup: callsign → pool index (O(1) lookup instead of O(poolSize) scan)
  const callsignToPoolIndexRef = useRef<Map<string, number>>(new Map())

  // Track available (unused) pool slots for O(1) allocation
  const availablePoolSlotsRef = useRef<Set<number>>(new Set())

  // Track animation counts per model URL (populated via gltfCallback during model loading)
  const modelAnimationCountsRef = useRef<Map<string, number>>(new Map())

  // The loaded models CesiumJS draws unlit. Held by model, since a slot shows its old one until the new one lands.
  const unlitModelsRef = useRef(new WeakSet<Cesium.Model>())
  // How each model was last drawn, or else loaded for. A stand-in keeps it, so this is held by model too.
  const placementsRef = useRef(new WeakMap<Cesium.Model, ModelPlacement>())

  // What the last frame showed, and the address each loaded model came from
  const drawnRecordsRef = useRef(createDrawnRecords())
  const drawnRef = useRef(drawnRecordsRef.current.shown)

  // URLs whose last load failed: the error is logged once, and what was read from there is read anew once one lands
  const failedModelUrlsRef = useRef<Set<string>>(new Set())

  // Whether this is an inset context (cached once to avoid repeated checks)
  const isInset = isInsetContext()

  // Update aircraft models
  const updateAircraftModels = useCallback(() => {
    drawnRef.current.clear()
    isPoolReady = modelPoolReady.current
    if (!viewer || !isPoolReady) return

    const slotBookkeeping: PoolBookkeeping = {
      assignments: modelPoolAssignments.current,
      callsignToSlot: callsignToPoolIndexRef.current,
      available: availablePoolSlotsRef.current,
      urls: modelPoolUrls.current,
      fsltl: modelPoolIsFsltl.current,
      loading: modelPoolLoading.current,
    }

    performanceMonitor.startTimer('aircraftUpdate')

    // Initialize available pool slots on first run (O(poolSize) once, not every frame)
    if (availablePoolSlotsRef.current.size === 0 && callsignToPoolIndexRef.current.size === 0) {
      for (const idx of modelPool.current.keys()) {
        if (modelPoolAssignments.current.get(idx) === null) {
          availablePoolSlotsRef.current.add(idx)
        }
      }
    }

    // ========================================================================
    // MODEL INFO RESOLUTION & BROADCAST (main app only, ALL aircraft)
    // ========================================================================
    // Resolve model info for ALL aircraft regardless of render culling.
    // This ensures insets can display proper models even for aircraft that
    // are culled from the main viewport but visible in an inset.
    if (!isInset) {
      const resolvedModels = new Map<string, ModelInfo>()
      for (const aircraft of interpolatedAircraft.values()) {
        // Resolve model via service (pass position for conversion queue prioritization)
        const resolvedModelInfo = aircraftModelService.getModelInfo(aircraft.aircraftType, aircraft.callsign, {
          lat: aircraft.interpolatedLatitude,
          lon: aircraft.interpolatedLongitude,
        })
        resolvedModels.set(aircraft.callsign, resolvedModelInfo)
      }

      // The service sends insets only what changed
      settingsSharedWorkerService.broadcastModelInfo(resolvedModels)
      reportOnScreen(resolvedModels.values())
    }

    // ========================================================================
    // RENDER CULLING & MODEL RENDERING
    // ========================================================================
    // Apply render culling: filter by distance, frustum, and screen-space size
    // This runs every frame to keep the closest aircraft visible as camera moves
    const { filteredAircraft } = filterAircraftForRendering({
      viewer,
      interpolatedAircraft,
      alwaysInclude: followingCallsign,
    })

    // Update camera position for model conversion queue prioritization
    // This ensures models for nearby aircraft are converted first
    if (viewer?.camera && !isInset) {
      const cartographic = viewer.camera.positionCartographic
      if (cartographic) {
        MSFSModelConversionService.setCameraPosition(
          Cesium.Math.toDegrees(cartographic.latitude),
          Cesium.Math.toDegrees(cartographic.longitude),
        )
      }
    }

    // Track which callsigns we've seen this frame (for cleanup)
    const seenCallsigns = new Set<string>()

    // View mode scale - keep at full size in both modes for visibility
    const viewModeScale = 1.0

    const light = aircraftLight(outsideLight)
    const glow = sceneryNightGlow(outsideLight.sunHeight)
    // CesiumJS mixes a model's colour in after lighting it, so the colour has to darken by itself.
    // The scene's own switch is read, which holds the setting where the graphics card can draw it, so a switch shows at once.
    const colorShare = aircraftColorShare(outsideLight, viewer.scene.highDynamicRange)
    const unlitShare = unlitColorShare(outsideLight, viewer.scene.highDynamicRange)

    // Update each aircraft model (using filtered list after culling)
    for (const aircraft of filteredAircraft.values()) {
      seenCallsigns.add(aircraft.callsign)

      // Get the correct model info for this aircraft type (and callsign for FSLTL livery matching)
      // For insets, use broadcast model info if available (populated from main app)
      // For main app, use aircraftModelService to resolve model (already resolved in broadcast pass above)
      let modelInfo: {
        modelUrl: string
        scale: { x: number; y: number; z: number }
        rotationOffset?: number
        isFsltl?: boolean | null
        /** The address the aircraft should have, where that is not the one to load: empty while none is known */
        wantedUrl?: string
      }

      if (isInset) {
        // Inset context: use model info from broadcast cache
        const broadcastModel = getModelInfoForCallsign(aircraft.callsign)
        if (broadcastModel?.modelUrl) {
          modelInfo = {
            modelUrl: broadcastModel.modelUrl,
            wantedUrl: broadcastModel.wantedUrl,
            scale: {
              x: broadcastModel.scale[0],
              y: broadcastModel.scale[1],
              z: broadcastModel.scale[2],
            },
            rotationOffset: broadcastModel.rotationOffset,
            isFsltl: broadcastModel.isFsltl,
          }
        } else {
          // Fallback to generic model if no broadcast info yet
          modelInfo = {
            modelUrl: './b738.glb',
            wantedUrl: '',
            scale: { x: 1, y: 1, z: 1 },
            rotationOffset: 0,
            isFsltl: false,
          }
        }
      } else {
        // Main app context: resolve model via service
        // Note: Model info broadcast to insets is handled in the separate pass above
        // which runs on ALL aircraft, not just those passing render culling
        modelInfo = aircraftModelService.getModelInfo(aircraft.aircraftType, aircraft.callsign, {
          lat: aircraft.interpolatedLatitude,
          lon: aircraft.interpolatedLongitude,
        })
      }

      // Model height: interpolatedAltitude is already terrain-corrected by interpolation system
      // (includes terrain sampling, ground/air transitions, and all offsets)
      // Compute dynamic ground offset based on model geometry and gear state
      const isFsltlModel = modelInfo.isFsltl === true
      const groundData = getModelGroundData(modelInfo.modelUrl)
      let heightOffset: number
      if (groundData) {
        // Interpolate between gear-up and gear-down min-Y based on current gear state
        const gearProgress = getCurrentGearProgress(aircraft.callsign)
        const minY = groundData.gearUpMinY + (groundData.gearDownMinY - groundData.gearUpMinY) * gearProgress
        // Negate minY to get offset: if model extends below origin (minY=-2), raise by +2m
        // Multiply by the vertical scale, z, since ground data is in model space
        // Note: For glTF 1.0 (FR24) models, gltfAnimationParser uses Z as vertical axis
        heightOffset = -minY * modelInfo.scale.z
      } else {
        // Fallback to static offset if ground data not yet computed
        // Use conservative offset until we can parse the actual model bounds
        heightOffset = isFsltlModel ? FSLTL_MODEL_HEIGHT_OFFSET + 4.0 : 3.0
        // Trigger async parsing of ground data for next frame
        const groundLoad = parseGroundDataFromUrl(modelInfo.modelUrl).then((data) => data !== null)
        // A model still being converted has no address yet, so there is no load of it to wait for.
        if (modelInfo.modelUrl) aircraftModelLoads.track(`ground ${modelInfo.modelUrl}`, groundLoad)
      }
      const modelHeight = aircraft.interpolatedAltitude + heightOffset

      // Find existing pool slot for this callsign, or get an unused one - O(1) lookup
      let poolIndex = callsignToPoolIndexRef.current.get(aircraft.callsign) ?? -1

      if (poolIndex === -1) {
        // Get an unused slot, preferring one that already holds the wanted model
        poolIndex = choosePoolSlot(slotBookkeeping.available, slotBookkeeping.urls, modelInfo.modelUrl) ?? -1
        if (poolIndex !== -1) {
          slotBookkeeping.available.delete(poolIndex)
          slotBookkeeping.callsignToSlot.set(aircraft.callsign, poolIndex)
          slotBookkeeping.assignments.set(poolIndex, aircraft.callsign)

          // Initialize gear state based on aircraft's current conditions
          // This ensures aircraft spawning in flight have gear up, while aircraft in ground contact have gear down
          const inContact = aircraft.inContact === true
          const altitudeAglMeters = gearHeightAboveGroundMeters(
            aircraft.interpolatedAltitude,
            groundElevationMeters,
            aircraft.interpolatedLatitude,
            aircraft.interpolatedLongitude,
          )
          const altitudeAglFeet = altitudeAglMeters * 3.28084
          const verticalRateFpm = aircraft.verticalRate * 3.28084
          initializeGearState(aircraft.callsign, altitudeAglFeet, verticalRateFpm, inContact)
        }
      }

      if (poolIndex !== -1) {
        const model = modelPool.current.get(poolIndex)
        if (model) {
          const currentModelUrl = modelPoolUrls.current.get(poolIndex)
          const wantedPlacement = { rotationOffset: modelInfo.rotationOffset ?? 0, scale: modelInfo.scale }

          // If model URL changed, load the new model asynchronously
          // Skip empty URLs (pending conversions) - keep using current model until conversion completes
          if (slotNeedsLoad(currentModelUrl, modelInfo.modelUrl, modelPoolLoading.current.has(poolIndex))) {
            // Track if this is an FSLTL or custom VMR model (for color blend logic)
            // These models have custom liveries and should use FSLTL brightness/no tint
            const isFsltlOrVmrModel = modelInfo.isFsltl === true
            const previousSlotModel = beginSlotLoad(poolIndex, modelInfo.modelUrl, isFsltlOrVmrModel, slotBookkeeping)

            // Calculate model color and blend amount based on brightness setting
            // FSLTL/VMR models use their own brightness slider to preserve livery colors
            // Built-in models use the configurable tint color for visibility
            const effectiveBrightness = isFsltlOrVmrModel ? fsltlModelBrightness : builtinModelBrightness
            const tintColor = isFsltlOrVmrModel ? 'white' : builtinModelTintColor
            const modelColorRgb = getModelColorRgb(effectiveBrightness, tintColor)
            const modelColor = new Cesium.Color(...modelColorRgb, 1.0)
            const blendAmount = isFsltlOrVmrModel
              ? getFsltlModelColorBlendAmount(effectiveBrightness)
              : getModelColorBlendAmount(effectiveBrightness, tintColor)

            // Load new model in background
            // Use gltfCallback to capture animation count for gear animation system
            const modelUrl = modelInfo.modelUrl
            let isUnlit = false
            const modelLoad = Cesium.Model.fromGltfAsync({
              url: modelUrl,
              show: false,
              modelMatrix: model.modelMatrix, // Copy current transform
              shadows: Cesium.ShadowMode.ENABLED,
              color: modelColor,
              colorBlendMode: Cesium.ColorBlendMode.MIX,
              colorBlendAmount: blendAmount,
              environmentMapOptions: neutralEnvironmentMapOptions(),
              gltfCallback: (gltf) => {
                // Capture animation count from parsed glTF
                const animCount = gltf.animations?.length ?? 0
                modelAnimationCountsRef.current.set(modelUrl, animCount)
                isUnlit = isDrawnUnlit(gltf)
              },
            })
              .then((newModel) => {
                if (viewer.isDestroyed()) return true

                // Remove old model from scene
                const oldModel = modelPool.current.get(poolIndex)
                if (oldModel) {
                  viewer.scene.primitives.remove(oldModel)
                }

                // Add new model to scene and update pool
                skipUpdateWhileHidden(newModel, poolIndex)
                keepSkyAboveEllipsoid(newModel)
                viewer.scene.primitives.add(newModel)
                modelPool.current.set(poolIndex, newModel)
                if (isUnlit) unlitModelsRef.current.add(newModel)
                placementsRef.current.set(newModel, wantedPlacement)
                drawnRecordsRef.current.urls.set(newModel, modelUrl)
                modelPoolLoading.current.delete(poolIndex)
                forgetFailure(modelUrl, failedModelUrlsRef.current)
                tellLoadEnded(modelUrl, true)
                return true
              })
              .catch((err) => {
                if (viewer.isDestroyed()) return false
                // Only log error once per URL to avoid console spam
                if (!failedModelUrlsRef.current.has(modelUrl)) {
                  failedModelUrlsRef.current.add(modelUrl)
                  console.warn(`[Models] Failed to load ${modelUrl}:`, err.message || err)
                }
                // Restore the slot's model so its URL differs from the wanted one and retries next frame
                restoreSlotAfterFailedLoad(poolIndex, previousSlotModel, modelUrl, slotBookkeeping)
                tellLoadEnded(modelUrl, false)
                return false
              })
            aircraftModelLoads.track(`model ${modelUrl}`, modelLoad)
          }

          // Build modelMatrix with position, rotation, and non-uniform scale
          const position = Cesium.Cartesian3.fromDegrees(
            aircraft.interpolatedLongitude,
            aircraft.interpolatedLatitude,
            modelHeight,
          )

          // Track position deltas for followed aircraft (diagnostic logging)
          if (aircraft.callsign === followingCallsign) {
            const prev = prevModelPositionsRef.current.get(aircraft.callsign)
            if (prev) {
              const delta = Cesium.Cartesian3.distance(prev, position)
              if (delta > 5.0) {
                // Log significant jumps > 5 meters
                const metrics = performanceMonitor.getMetrics()
                console.warn(
                  `[Cesium Model] Position jump for ${aircraft.callsign}: ${delta.toFixed(2)}m | ` +
                    `FPS: ${Math.round(metrics.fps)} | Frame interval: ${metrics.frameInterval.toFixed(2)}ms | ` +
                    `Operations: ${metrics.totalFrame.toFixed(2)}ms`,
                )
              }
            }
            prevModelPositionsRef.current.set(aircraft.callsign, Cesium.Cartesian3.clone(position))
          }

          const drawn = drawnPlacement({
            wanted: wantedPlacement,
            wantedUrl: modelInfo.modelUrl,
            slotUrl: modelPoolUrls.current.get(poolIndex),
            loading: modelPoolLoading.current.has(poolIndex),
            recorded: placementsRef.current.get(model),
          })
          placementsRef.current.set(model, drawn)

          // Heading through the shared model convention (utils/modelOrientation.ts), with the
          // aircraft's +180 flip and the model's own rotationOffset (e.g. FSLTL = 180°).
          // Pitch/Roll: Use values directly - positive pitch = nose up, positive roll = right bank
          const hpr = new Cesium.HeadingPitchRoll(
            aircraftModelHeading(aircraft.interpolatedHeading, drawn.rotationOffset),
            Cesium.Math.toRadians(aircraft.interpolatedPitch),
            Cesium.Math.toRadians(aircraft.interpolatedRoll),
          )

          // Create base transformation matrix (translation + rotation)
          const modelMatrix = Cesium.Transforms.headingPitchRollToFixedFrame(position, hpr)

          // Apply non-uniform scale (viewModeScale is uniform, the placement's scale is per-axis)
          const totalScaleX = viewModeScale * drawn.scale.x
          const totalScaleY = viewModeScale * drawn.scale.y
          const totalScaleZ = viewModeScale * drawn.scale.z
          const scaleMatrix = Cesium.Matrix4.fromScale(new Cesium.Cartesian3(totalScaleX, totalScaleY, totalScaleZ))
          Cesium.Matrix4.multiply(modelMatrix, scaleMatrix, modelMatrix)

          // Apply the transformation
          model.modelMatrix = modelMatrix

          // Apply color blend - full white in topdown, preserve textures in 3D
          // FSLTL/VMR models get no blend by default in 3D mode to show their liveries
          const isFsltlOrVmr = modelInfo.isFsltl === true
          // Always white in top-down view for visibility (both FSLTL and built-in)
          let dayColour: MixedColour = { rgb: [1, 1, 1], amount: 1.0 }
          if (viewMode !== 'topdown') {
            // In 3D mode: FSLTL/VMR models show liveries, built-in models get configurable tint
            const effectiveBrightness = isFsltlOrVmr ? fsltlModelBrightness : builtinModelBrightness
            const tintColor = isFsltlOrVmr ? 'white' : builtinModelTintColor
            dayColour = {
              rgb: getModelColorRgb(effectiveBrightness, tintColor),
              amount: isFsltlOrVmr
                ? getFsltlModelColorBlendAmount(effectiveBrightness)
                : getModelColorBlendAmount(effectiveBrightness, tintColor),
            }
          }
          const isUnlit = unlitModelsRef.current.has(model)
          paintModel(
            model,
            { ...dayColour, share: isUnlit && viewMode !== 'topdown' ? unlitShare : colorShare },
            isUnlit,
          )

          // Show the model
          model.show = true
          fillDrawnAircraft(drawnRecordsRef.current, aircraft, model, modelInfo, drawn)

          applyAircraftLight(model, light, glow)

          // Apply landing gear animation for FSLTL models
          // We check for isFsltl flag instead of hasAnimations flag because:
          // 1. Old converted models may not have hasAnimations set correctly
          // 2. The applyGearAnimation function handles models without animations gracefully
          const isFsltlForGear = modelInfo.isFsltl === true

          // Skip gear animation if model is still loading (the current model in pool is a placeholder)
          const isModelLoading = modelPoolLoading.current.has(poolIndex)

          if (isFsltlForGear && model.ready && !isModelLoading) {
            // Ground contact from the interpolation pass (null only before the aircraft's first drawn frame)
            const inContact = aircraft.inContact === true

            // AGL from the ellipsoidal aircraft altitude and the MSL ground, converted to one datum
            const altitudeAglMeters = gearHeightAboveGroundMeters(
              aircraft.interpolatedAltitude,
              groundElevationMeters,
              aircraft.interpolatedLatitude,
              aircraft.interpolatedLongitude,
            )
            const altitudeAglFeet = altitudeAglMeters * 3.28084

            // Convert vertical rate from meters/min to feet/min
            const verticalRateFpm = aircraft.verticalRate * 3.28084

            // Update gear animation state and get current progress
            // The time out of contact counts on the data-source time of the frame (replay-aware)
            const gearProgress = updateGearAnimation(
              aircraft.callsign,
              {
                altitudeFt: altitudeAglFeet,
                verticalRateFpm,
                inContact,
                dataTime: aircraft.timestamp,
              },
              Date.now(),
            )

            // Apply the animation progress to the model
            // Pass known animation count from gltfCallback for reliable animation access
            const knownAnimCount = modelAnimationCountsRef.current.get(modelInfo.modelUrl)
            applyGearAnimation(model, gearProgress, aircraft.callsign, modelInfo.modelUrl, knownAnimCount)

            // Spoilers, reversers and wheel spin run on the data-source time of the frame, so a paused replay holds them
            const wingspanM = aircraftDimensionsService.getDimensions(aircraft.aircraftType)?.wingspan ?? null
            const surfacePose = updateSurfaceAnimation(
              aircraft.callsign,
              surfaceFrameFor(aircraft, wheelRadiusForWingspan(wingspanM), takeoffSignalsFor(aircraft, takeoffSource)),
            )
            applySurfaceAnimation(model, surfacePose, modelInfo.modelUrl)
          }
        }
      }
    }

    // Hide unused pool models and clean up references to prevent memory leaks
    // Use reverse lookup to find stale assignments - O(seenCallsigns) instead of O(poolSize)
    for (const [callsign, idx] of callsignToPoolIndexRef.current.entries()) {
      if (!seenCallsigns.has(callsign)) {
        // Clean up gear, spoiler, reverser and wheel animation state for this aircraft
        clearGearState(callsign)
        clearSurfaceState(callsign)

        // Release this slot and hide the model; the slot keeps its URL and FSLTL flag
        releasePoolSlot(idx, callsign, slotBookkeeping)
        drawnRecordsRef.current.objects.delete(callsign)

        const model = modelPool.current.get(idx)
        if (model) {
          model.show = false
        }
      }
    }

    // Update silhouette selected array with only built-in (non-FSLTL) visible models
    // This enables edge detection outlines only for the white FR24 models
    // Use reverse lookup for O(active_aircraft) instead of O(poolSize)
    const edgeDetection = silhouetteRefs?.edgeDetection.current
    if (edgeDetection) {
      const builtinModels: Cesium.Model[] = []
      for (const [, idx] of callsignToPoolIndexRef.current.entries()) {
        const model = modelPool.current.get(idx)
        const isFsltl = modelPoolIsFsltl.current.get(idx) ?? false
        if (model?.show && !isFsltl) {
          builtinModels.push(model)
        }
      }
      edgeDetection.selected = builtinModels
    }

    performanceMonitor.endTimer('aircraftUpdate', drawnRef.current.size)
  }, [
    viewer,
    interpolatedAircraft,
    modelPool,
    modelPoolAssignments,
    modelPoolUrls,
    modelPoolIsFsltl,
    modelPoolLoading,
    modelPoolReady,
    viewMode,
    followingCallsign,
    builtinModelBrightness,
    fsltlModelBrightness,
    builtinModelTintColor,
    groundElevationMeters,
    silhouetteRefs,
    outsideLight,
    isInset,
  ])

  // Keep callback in a ref so the listener doesn't need to be re-attached when dependencies change
  // This prevents a brief frame with no listener during re-attachment, which could cause aircraft to "flash"
  const updateAircraftModelsRef = useRef(updateAircraftModels)
  updateAircraftModelsRef.current = updateAircraftModels

  // Set up render loop to update models every frame
  // Use preRender (not postRender) so aircraft positions are set BEFORE the frame renders,
  // matching the camera follow calculations which also happen in preRender
  useEffect(() => {
    // DEBUG: Log setup
    const logMsg = `[AircraftModels] Setup effect: viewer=${!!viewer}`
    if (isInsetContext()) {
      insetLog(logMsg)
    } else {
      console.log(logMsg)
    }

    if (!viewer || viewer.isDestroyed()) return

    // Use a wrapper that calls the ref, so the same listener stays attached
    // even when the underlying callback changes
    const onPreRender = () => {
      updateAircraftModelsRef.current()
    }

    const removeListener = viewer.scene.preRender.addEventListener(onPreRender)

    // DEBUG: Log that listener is attached
    const attachMsg = '[AircraftModels] preRender listener attached'
    if (isInsetContext()) {
      insetLog(attachMsg)
    } else {
      console.log(attachMsg)
    }

    return () => {
      removeListener()
    }
  }, [viewer]) // Only depends on viewer, not updateAircraftModels

  // Listen for MSFS settings changes (enable/disable FSLTL/AIG, priority changes, etc.)
  // This clears the model pool URLs so aircraft re-fetch models with new settings
  useEffect(() => {
    const handleMsfsSettingsChange = () => {
      // Clear all URL mappings to force model refresh on next frame
      for (const [idx] of modelPoolUrls.current.entries()) {
        modelPoolUrls.current.set(idx, '')
      }
      console.log('[AircraftModels] MSFS settings changed, cleared model pool URLs')
    }

    window.addEventListener('msfs-settings-changed', handleMsfsSettingsChange)
    return () => {
      window.removeEventListener('msfs-settings-changed', handleMsfsSettingsChange)
    }
  }, [modelPoolUrls])

  return drawnRef
}
