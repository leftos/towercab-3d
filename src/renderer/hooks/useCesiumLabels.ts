import * as Cesium from 'cesium'
import { useCallback, useEffect, useRef } from 'react'
import { DATABLOCK_LEADER_LINE_HEIGHT_MULTIPLIER, GROUNDSPEED_THRESHOLD_KNOTS } from '../constants/rendering'
import { geoidService } from '../services/GeoidService'
import { useDatablockPositionStore } from '../stores/datablockPositionStore'
import { useGlobalSettingsStore } from '../stores/globalSettingsStore'
import { useViewportStore } from '../stores/viewportStore'
import type { ViewMode } from '../types'
import type { InsetDisplaySettings } from '../types/settings'
import { DEFAULT_INSET_DISPLAY_SETTINGS } from '../types/settings'
import type { InterpolatedAircraftState } from '../types/vatsim'
import { createEmptyLabelDrawer, type EmptyLabelDrawer } from '../utils/emptyLabelDraw'
import { calculateDistanceNM } from '../utils/geoMath'
import { type LabelAircraftData, type LayoutConfig, layoutLabels, layoutLabelsSimple } from '../utils/labelLayout'
import { performanceMonitor } from '../utils/performanceMonitor'
import { wingspanForLabel } from './labelWingspan'
import type { DatablockLayer } from './useDatablockLayer'
import type { DatablockWeatherCheck } from './useDatablockWeather'
import type { TerrainData } from './useGroundAircraftTerrain'
import { filterAircraftForRendering } from './useRenderCulling'

export type DatablockMode = 'none' | 'full' | 'airline'

/**
 * Crucial flight phases that should always show datablocks in insets.
 * These are operationally important phases that controllers need to see.
 */
const CRUCIAL_FLIGHT_PHASES = new Set([
  'holding_short',
  'lined_up',
  'departure_roll',
  'landing_roll',
  'go_around',
  'short_final',
])

/**
 * Check if a ground aircraft is in a "crucial phase" based on heuristics.
 * This is used when flightPhase isn't available on the aircraft state.
 *
 * Crucial = operationally important: actively taxiing, accelerating/decelerating
 * on runway, or about to enter runway.
 */
function isGroundAircraftInCrucialPhase(aircraft: InterpolatedAircraftState): boolean {
  // If we have actual flight phase data, use it
  if (aircraft.flightPhase) {
    return CRUCIAL_FLIGHT_PHASES.has(aircraft.flightPhase)
  }

  // Heuristic fallback when flight phase isn't available:
  // 1. Moving faster than 5 kts = actively taxiing or on roll
  if (aircraft.interpolatedGroundspeed > 5) {
    return true
  }

  // 2. Significant acceleration = likely on runway (departure or landing roll)
  // |accel| > 0.5 kts/s is significant movement
  if (Math.abs(aircraft.acceleration) > 0.5) {
    return true
  }

  // Aircraft is stationary with no significant acceleration - not crucial
  // (This filters out parked aircraft at gates)
  return false
}

/** An aircraft that gets a label this frame: what the layout needs, and what to draw. */
interface VisibleLabel extends LabelAircraftData {
  text: string
  color: string
}

/** Places the labels and draws them as this frame's whole picture. */
function layOutAndDraw(
  layer: DatablockLayer,
  labels: VisibleLabel[],
  layoutConfig: LayoutConfig,
  autoAvoidOverlaps: boolean,
): void {
  const placements = autoAvoidOverlaps ? layoutLabels(labels, layoutConfig) : layoutLabelsSimple(labels, layoutConfig)
  const byCallsign = new Map(labels.map((label) => [label.callsign, label]))

  layer.draw(
    placements.map((placement) => {
      const { text, color, isFollowed } = byCallsign.get(placement.callsign)!
      return {
        callsign: placement.callsign,
        text,
        color,
        isFollowed,
        aircraftX: placement.aircraftX,
        aircraftY: placement.aircraftY,
        labelX: placement.labelX,
        labelY: placement.labelY,
        width: placement.labelWidth,
        height: placement.labelHeight,
      }
    }),
  )
}

interface UseCesiumLabelsParams {
  viewer: Cesium.Viewer | null
  layer: DatablockLayer | null
  isDatablockVisibleByWeather: DatablockWeatherCheck
  /** Whether an aircraft stands behind a building or terrain; asked in every frame of each aircraft but the followed one */
  isLabelHidden: (callsign: string) => boolean
  interpolatedAircraft: Map<string, InterpolatedAircraftState>
  datablockMode: DatablockMode
  viewMode: ViewMode
  followingCallsign: string | null
  currentAirportIcao: string | null
  airportElevationFeet: number
  groundElevationMeters: number
  towerHeight: number
  // Reference position for distance calculation
  refLat: number | null
  refLon: number | null
  refAltitudeFeet: number | null
  // Filter settings
  labelVisibilityDistance: number
  showGroundTraffic: boolean
  showAirborneTraffic: boolean
  searchQuery: string
  filterAirportTraffic: boolean
  isOrbitModeWithoutAirport: boolean
  // Ground aircraft terrain data (height and slope, sampled 10x per second)
  groundAircraftTerrain: Map<string, TerrainData>
  /** Whether this is an inset viewport (uses more restrictive datablock filtering) */
  isInset?: boolean
}

/**
 * Manages aircraft label rendering with filtering and overlap detection
 *
 * ## Responsibilities
 * - Generate datablock text (callsign, type, altitude, speed)
 * - Filter labels by distance, ground/airborne, search query, airport traffic
 * - Calculate label positions with overlap avoidance
 * - Apply weather-based visibility culling (clouds, fog)
 * - Hand each frame's labels to the datablock layer, which draws them and their leader lines
 *
 * ## Label Filtering System
 * Labels are filtered through multiple passes:
 * 1. **Followed aircraft**: Always shown, bypasses all filters
 * 2. **Distance filter**: Based on labelVisibilityDistance setting
 * 3. **Ground/airborne filter**: showGroundTraffic, showAirborneTraffic settings
 * 4. **Search filter**: Matches callsign, aircraft type, departure, arrival
 * 5. **Airport traffic filter**: Only show aircraft to/from current airport
 * 6. **Weather visibility**: Hide aircraft obscured by clouds or beyond visibility
 * 7. **Occlusion**: Hide aircraft behind buildings or terrain, before the layout, so that they take no room
 *
 * ## Label Positioning
 * Uses intelligent overlap detection:
 * - **Default position**: Top-left of aircraft model
 * - **Model overlap check**: Move label further if it overlaps aircraft
 * - **Label overlap check**: Try 5 alternative positions (top-right, bottom-left, etc.)
 * - **Leader lines**: Drawn from aircraft position to label corner
 *
 * ## Datablock Modes
 * - **none**: No labels shown
 * - **full**: Full callsign + type + altitude/speed
 * - **airline**: 3-letter airline code (AAL123 → AAL) + type + altitude/speed
 *
 * ## Weather Visibility Culling
 * Labels hidden when:
 * - Aircraft is behind cloud layer (camera below cloud, aircraft above)
 * - Aircraft is beyond the fog the weather stage draws now
 * - Always show followed aircraft regardless of weather
 *
 * ## Dependencies
 * - Requires: useDatablockLayer for label sizes and drawing
 * - Requires: useDatablockWeather for weather culling
 * - Requires: useLabelOcclusion for the aircraft behind buildings and terrain
 * - Requires: useAircraftInterpolation for aircraft positions
 * - Reads: weatherStore for visibility and cloud data
 * - Reads: settingsStore for label filter settings
 *
 * @example
 * ```tsx
 * const viewer = useCesiumViewer(...)
 * const layer = useDatablockLayer(viewer, false)
 * const isDatablockVisibleByWeather = useDatablockWeather()
 * const interpolatedAircraft = useAircraftInterpolation()
 * const isLabelHidden = useLabelOcclusion(viewer, interpolatedAircraft, false)
 *
 * useCesiumLabels({
 *   viewer,
 *   layer,
 *   isDatablockVisibleByWeather,
 *   isLabelHidden,
 *   interpolatedAircraft,
 *   datablockMode: 'full',
 *   viewMode: '3d',
 *   followingCallsign: null,
 *   currentAirportIcao: 'KBOS',
 *   airportElevationFeet: 20,
 *   groundElevationMeters: 6,
 *   towerHeight: 50,
 *   labelVisibilityDistance: 15,
 *   showGroundTraffic: true,
 *   showAirborneTraffic: true,
 *   searchQuery: '',
 *   filterAirportTraffic: false,
 *   isOrbitModeWithoutAirport: false
 * })
 * ```
 */
export function useCesiumLabels(params: UseCesiumLabelsParams) {
  const {
    viewer,
    layer,
    isDatablockVisibleByWeather,
    isLabelHidden,
    interpolatedAircraft,
    datablockMode,
    viewMode,
    followingCallsign,
    currentAirportIcao,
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
    groundAircraftTerrain: _groundAircraftTerrain,
    isInset = false,
  } = params

  const emptyLabelDrawerRef = useRef<EmptyLabelDrawer | null>(null)
  if (!emptyLabelDrawerRef.current) emptyLabelDrawerRef.current = createEmptyLabelDrawer()
  const { arm: armLabelDraw, clearIfMissingReference: clearLabelsIfMissingReference } = emptyLabelDrawerRef.current

  // Draws this frame's labels and gives back how many there are
  const updateLabels = useCallback((): number => {
    if (!viewer || !layer || !refLat || !refLon || !refAltitudeFeet) {
      clearLabelsIfMissingReference(layer)
      return 0
    }
    armLabelDraw()

    // Apply render culling for labels: closest aircraft within the camera radius and frustum, up to max limit
    // This runs every frame to keep the closest aircraft visible as camera moves
    const { labelAircraft, filteredAircraft } = filterAircraftForRendering({
      viewer,
      interpolatedAircraft,
      alwaysInclude: followingCallsign,
    })

    const query = searchQuery.toLowerCase()
    const airportIcao = currentAirportIcao

    // First pass: Build aircraft data with filtering
    const aircraftData: Array<{
      callsign: string
      labelText: string
      labelColor: string
      cesiumPosition: Cesium.Cartesian3 | null
      wingspanMeters: number
      heightAboveEllipsoid: number
      latitude: number
      longitude: number
      altitudeMetersAGL: number
      distanceMeters: number
      isFollowed: boolean
      isAirborne: boolean
      showDatablock: boolean
    }> = []

    // Iterate over label aircraft (closest to camera, up to max limit, whatever their screen size)
    for (const aircraft of labelAircraft.values()) {
      // Calculate distance from reference position
      const distance = calculateDistanceNM(
        refLat,
        refLon,
        aircraft.interpolatedLatitude,
        aircraft.interpolatedLongitude,
        refAltitudeFeet,
        aircraft.interpolatedAltitude,
      )

      const isFollowed = aircraft.callsign === followingCallsign
      const altitudeMeters = aircraft.interpolatedAltitude // Altitude is in METERS
      // Aircraft is on ground if groundspeed < threshold (40 knots)
      const isAirborne = aircraft.interpolatedGroundspeed >= GROUNDSPEED_THRESHOLD_KNOTS

      // Determine if this aircraft should have a datablock shown
      let showDatablock = false

      if (isFollowed) {
        // Always show followed aircraft datablock
        showDatablock = true
      } else {
        // Apply datablock filters
        showDatablock = true

        // Distance filter
        if (distance > labelVisibilityDistance) {
          showDatablock = false
        }

        // Ground/airborne filter (skip in orbit mode without airport)
        if (showDatablock && !isOrbitModeWithoutAirport) {
          // Use groundspeed-based check (already defined on line 178)
          if (isAirborne && !showAirborneTraffic) {
            showDatablock = false
          }
          if (!isAirborne && !showGroundTraffic) {
            showDatablock = false
          }
        }

        // Ground label mode filter (gate clutter reduction)
        // Only applies to ground aircraft, not airborne
        if (showDatablock && !isAirborne) {
          const displaySettings = useGlobalSettingsStore.getState().display
          const mainGroundLabelMode = displaySettings.groundLabelMode ?? 'all'
          const groundLabelMinSpeed = displaySettings.groundLabelMinSpeed ?? 2

          // For insets, use inset-specific ground label mode (with 'match' fallback to main)
          const insetSettings: InsetDisplaySettings = displaySettings.inset ?? DEFAULT_INSET_DISPLAY_SETTINGS
          const insetGroundLabelMode = insetSettings.groundLabelMode ?? 'crucialPhases'

          // Determine effective ground label mode
          let effectiveGroundLabelMode: string
          if (isInset) {
            effectiveGroundLabelMode = insetGroundLabelMode === 'match' ? mainGroundLabelMode : insetGroundLabelMode
          } else {
            effectiveGroundLabelMode = mainGroundLabelMode
          }

          switch (effectiveGroundLabelMode) {
            case 'none':
              // Hide all ground labels
              showDatablock = false
              break
            case 'crucialPhases':
              // Only show aircraft in crucial flight phases (inset-specific)
              if (!isGroundAircraftInCrucialPhase(aircraft)) {
                showDatablock = false
              }
              break
            case 'activeOnly':
              // Only show actively taxiing aircraft (> 5 kts)
              if (aircraft.interpolatedGroundspeed < 5) {
                showDatablock = false
              }
              break
            case 'moving':
              // Only show aircraft above minimum speed
              if (aircraft.interpolatedGroundspeed < groundLabelMinSpeed) {
                showDatablock = false
              }
              break
            // 'all' - show all ground labels (default behavior)
          }
        }

        // Search filter (from panel)
        if (showDatablock && query) {
          if (
            !aircraft.callsign.toLowerCase().includes(query) &&
            !aircraft.aircraftType?.toLowerCase().includes(query) &&
            !aircraft.departure?.toLowerCase().includes(query) &&
            !aircraft.arrival?.toLowerCase().includes(query)
          ) {
            showDatablock = false
          }
        }

        // Airport traffic filter (from panel)
        if (showDatablock && filterAirportTraffic && airportIcao) {
          if (aircraft.departure?.toUpperCase() !== airportIcao && aircraft.arrival?.toUpperCase() !== airportIcao) {
            showDatablock = false
          }
        }
      }

      // Format datablock text based on datablockMode setting
      // For insets, determine effective datablock mode from inset settings
      let labelText = ''
      if (datablockMode !== 'none' && showDatablock) {
        const displaySettings = useGlobalSettingsStore.getState().display
        const insetSettings: InsetDisplaySettings = displaySettings.inset ?? DEFAULT_INSET_DISPLAY_SETTINGS
        const insetDatablockMode = insetSettings.datablockMode ?? 'callsign'

        // Determine effective datablock mode
        // - For insets: use inset setting (with 'match' fallback to main viewport setting)
        // - For main viewport: use the main datablockMode
        let effectiveDatablockMode: 'full' | 'airline' | 'callsign'
        if (isInset) {
          if (insetDatablockMode === 'match') {
            // 'match' maps to main viewport mode (but 'airline' maps to 'airline', not 'callsign')
            effectiveDatablockMode = datablockMode === 'airline' ? 'airline' : 'full'
          } else {
            effectiveDatablockMode = insetDatablockMode
          }
        } else {
          // Main viewport: map DatablockMode to effective mode
          effectiveDatablockMode = datablockMode === 'airline' ? 'airline' : 'full'
        }

        // 'callsign' mode: show only the callsign (single line, no type/altitude/speed)
        if (effectiveDatablockMode === 'callsign') {
          labelText = aircraft.callsign
        } else {
          // 'full' or 'airline' mode: show callsign + type + altitude/speed
          const type = aircraft.aircraftType || '????'
          const speedTens = Math.round(aircraft.interpolatedGroundspeed / 10)
            .toString()
            .padStart(2, '0')
          // Convert ellipsoidal altitude to MSL (pilots report MSL), then to feet for FL display
          const altitudeMsl = geoidService.ellipsoidalToMsl(
            aircraft.interpolatedLatitude,
            aircraft.interpolatedLongitude,
            aircraft.reportedAltitude,
          )
          const altitudeFeet = Math.max(0, altitudeMsl / 0.3048)
          const dataLine = isAirborne
            ? `${Math.round(altitudeFeet / 100)
                .toString()
                .padStart(3, '0')} ${speedTens}`
            : speedTens

          // Format callsign based on mode
          let displayCallsign = aircraft.callsign
          if (effectiveDatablockMode === 'airline') {
            // Check if callsign matches airline pattern: exactly 3 letters followed by 1-4 digits
            const airlinePattern = /^([A-Z]{3})\d{1,4}$/
            const match = aircraft.callsign.match(airlinePattern)
            if (match) {
              // Show only the airline ICAO code (first 3 letters)
              displayCallsign = match[1]
            } else {
              // GA aircraft: hide tail number (can't read it from the tower)
              // Show only type + data line
              displayCallsign = ''
            }
          }

          labelText = displayCallsign ? `${displayCallsign}\n${type} ${dataLine}` : `${type} ${dataLine}`
        }
      }

      // Get color
      let labelColor: string
      if (isFollowed) {
        labelColor = '#00ffff' // Cyan for followed
      } else if (!aircraft.isInterpolated) {
        labelColor = '#ffff00' // Yellow for not interpolated (new/stale)
      } else if (isAirborne) {
        labelColor = '#00ff00' // Green for airborne
      } else {
        labelColor = '#ff8000' // Orange for ground
      }

      // Calculate positions using interpolated altitude (already terrain-corrected)
      // This ensures labels point to the same position where models are rendered
      const heightAboveEllipsoid = aircraft.interpolatedAltitude

      const cesiumPosition = Cesium.Cartesian3.fromDegrees(
        aircraft.interpolatedLongitude,
        aircraft.interpolatedLatitude,
        heightAboveEllipsoid,
      )

      // Labels are positioned in screen-space relative to the model position
      // No separate labelPosition - all offsets applied in screen coordinates
      // This ensures labels are always positioned relative to where the model actually renders
      const wingspanMeters = wingspanForLabel(aircraft.aircraftType, filteredAircraft.has(aircraft.callsign))

      // Calculate AGL in meters (both altitudeMeters and groundElevationMeters are in meters)
      const altitudeMetersAGL = altitudeMeters - groundElevationMeters
      const distanceMeters = distance * 1852 // NM to meters

      aircraftData.push({
        callsign: aircraft.callsign,
        labelText,
        labelColor,
        cesiumPosition,
        wingspanMeters,
        heightAboveEllipsoid,
        latitude: aircraft.interpolatedLatitude,
        longitude: aircraft.interpolatedLongitude,
        altitudeMetersAGL,
        distanceMeters,
        isFollowed,
        isAirborne,
        showDatablock,
      })
    }

    // Get camera altitude for weather visibility checks
    const cameraCartographic = viewer.camera.positionCartographic
    const cameraAltitudeAGL = cameraCartographic ? cameraCartographic.height - groundElevationMeters : towerHeight

    // Second pass: Project aircraft to screen and prepare for layout algorithm
    const modelRadius = viewMode === 'topdown' ? 15 : 15
    // Leader distance setting: 10px per unit distance
    // On mobile (< 1200px width), scale down leader lines to appear proportional
    const leaderDistance = useGlobalSettingsStore.getState().display.leaderDistance ?? 2
    const screenWidth = viewer.canvas.clientWidth
    const screenHeight = viewer.canvas.clientHeight
    const mobileScale = screenWidth < 1200 ? 0.6 : 1.0 // 60% on mobile for proportional appearance
    const labelGap = Math.round(leaderDistance * 10 * mobileScale)

    const autoAvoidOverlaps = useGlobalSettingsStore.getState().display.autoAvoidOverlaps ?? true
    const datablockPositionStore = useDatablockPositionStore.getState()
    const viewportStore = useViewportStore.getState()
    const globalPos = viewportStore.getDatablockPosition()

    // Build data for layout algorithm
    const visibleLabels: VisibleLabel[] = []

    for (const data of aircraftData) {
      if (!data.showDatablock || !data.labelText) continue
      if (!data.cesiumPosition) continue

      // Check weather visibility - hide datablocks obscured by clouds or the fog the weather stage draws now
      if (
        !data.isFollowed &&
        !isDatablockVisibleByWeather(cameraAltitudeAGL, data.altitudeMetersAGL, data.cesiumPosition)
      ) {
        continue // Skip this aircraft - datablock hidden by weather
      }
      if (!data.isFollowed && isLabelHidden(data.callsign)) continue

      // Project aircraft position to screen (base/center of aircraft)
      const aircraftWindowPos = Cesium.SceneTransforms.worldToWindowCoordinates(viewer.scene, data.cesiumPosition)
      if (!aircraftWindowPos) continue

      // For insets: Apply visibility margin check
      // Skip aircraft that are too close to the edge of the viewport
      if (isInset && !data.isFollowed) {
        const displaySettings = useGlobalSettingsStore.getState().display
        const insetSettings: InsetDisplaySettings = displaySettings.inset ?? DEFAULT_INSET_DISPLAY_SETTINGS
        const visibilityMargin = insetSettings.visibilityMargin ?? 0.15

        // Calculate margin in pixels
        const marginX = screenWidth * visibilityMargin
        const marginY = screenHeight * visibilityMargin

        // Check if aircraft is within the margin zone (too close to edge)
        const isInMargin =
          aircraftWindowPos.x < marginX ||
          aircraftWindowPos.x > screenWidth - marginX ||
          aircraftWindowPos.y < marginY ||
          aircraftWindowPos.y > screenHeight - marginY

        if (isInMargin) {
          continue // Skip this aircraft - too close to viewport edge in inset
        }
      }

      // Project a point slightly above the aircraft for leader line attachment
      // Scale height based on wingspan so small aircraft get shorter leader lines
      const leaderAttachHeightMeters = data.wingspanMeters * DATABLOCK_LEADER_LINE_HEIGHT_MULTIPLIER
      const aircraftTopPosition = Cesium.Cartesian3.fromDegrees(
        data.longitude,
        data.latitude,
        data.heightAboveEllipsoid + leaderAttachHeightMeters,
      )
      const aircraftTopWindowPos = Cesium.SceneTransforms.worldToWindowCoordinates(viewer.scene, aircraftTopPosition)
      if (!aircraftTopWindowPos) continue

      // Get custom position (per-aircraft override → global default)
      const perAircraftPos = datablockPositionStore.getAircraftPosition(data.callsign)
      const preferredPosition = perAircraftPos ?? globalPos

      // Calculate leader line Y attachment point based on position row
      const positionRow = Math.floor((preferredPosition - 1) / 3)
      let aircraftScreenY: number
      if (positionRow === 2) {
        // Top row - use top of aircraft bounding box
        aircraftScreenY = aircraftTopWindowPos.y
      } else if (positionRow === 1) {
        // Middle row - use center
        aircraftScreenY = (aircraftTopWindowPos.y + aircraftWindowPos.y) / 2
      } else {
        // Bottom row - use base
        aircraftScreenY = aircraftWindowPos.y
      }

      const size = layer.measure(data.labelText)
      visibleLabels.push({
        callsign: data.callsign,
        text: data.labelText,
        color: data.labelColor,
        labelWidth: size.width,
        labelHeight: size.height,
        aircraftScreenX: aircraftWindowPos.x,
        aircraftScreenY,
        modelRadius,
        preferredPosition,
        hasCustomPosition: perAircraftPos !== undefined,
        isFollowed: data.isFollowed,
        isAirborne: data.isAirborne,
        distanceMeters: data.distanceMeters,
      })
    }

    // Layout configuration
    const layoutConfig: LayoutConfig = {
      labelGap,
      labelMargin: 3, // Small margin between labels
      screenWidth,
      screenHeight,
    }

    layOutAndDraw(layer, visibleLabels, layoutConfig, autoAvoidOverlaps)
    return visibleLabels.length
  }, [
    viewer,
    layer,
    isDatablockVisibleByWeather,
    isLabelHidden,
    interpolatedAircraft,
    datablockMode,
    viewMode,
    followingCallsign,
    currentAirportIcao,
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
    isInset,
    armLabelDraw,
    clearLabelsIfMissingReference,
  ])

  // Keep callback in a ref so the listener doesn't need to be re-attached when dependencies change
  // This prevents a brief frame with no listener during re-attachment, which could cause labels to "flash"
  const updateLabelsRef = useRef(updateLabels)
  updateLabelsRef.current = updateLabels

  // Set up render loop to update labels every frame
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return

    // Use a wrapper that calls the ref, so the same listener stays attached
    // even when the underlying callback changes
    const onPostRender = () => {
      performanceMonitor.startTimer('labels')
      let labelCount: number | undefined
      try {
        labelCount = updateLabelsRef.current()
      } finally {
        performanceMonitor.endTimer('labels', labelCount)
      }
    }

    const removeListener = viewer.scene.postRender.addEventListener(onPostRender)

    return () => {
      removeListener()
    }
  }, [viewer]) // Only depends on viewer, not updateLabels
}
