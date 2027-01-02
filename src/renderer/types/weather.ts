/**
 * Weather-related type definitions
 *
 * This file centralizes weather data types used by the METAR parsing service
 * and weather visualization system.
 *
 * @see weatherStore - Store for managing weather state
 * @see MetarService - Service for fetching and parsing METAR data
 * @see useCesiumWeatherStages - Hook that renders the cloud and fog stage
 */

import type * as Cesium from 'cesium'

/**
 * Convective cloud type suffix a METAR cloud group carries
 *
 * - CB: cumulonimbus, such as "FEW020CB"
 * - TCU: towering cumulus, such as "SCT045TCU"
 */
export type Convective = 'CB' | 'TCU'

/**
 * Cloud layer parsed from METAR data
 *
 * METAR cloud reporting format:
 * - FEW = Few clouds (1-2 oktas, 12.5-25% coverage)
 * - SCT = Scattered (3-4 oktas, 37.5-50% coverage)
 * - BKN = Broken (5-7 oktas, 62.5-87.5% coverage)
 * - OVC = Overcast (8 oktas, 100% coverage)
 *
 * An okta is 1/8th of the sky covered by clouds.
 *
 * @example
 * // METAR: "BKN015" = Broken clouds at 1,500 ft AGL
 * const brokenLayer: CloudLayer = {
 *   altitude: 457.2,    // 1,500 ft converted to meters
 *   coverage: 0.6875,   // BKN = 0.6875 (midpoint of 5-6 oktas)
 *   type: 'BKN',
 *   convective: null
 * }
 *
 * @example
 * // METAR: "OVC025" = Overcast at 2,500 ft AGL
 * const overcastLayer: CloudLayer = {
 *   altitude: 762,      // 2,500 ft converted to meters
 *   coverage: 1.0,      // OVC = 1.0 (100% coverage)
 *   type: 'OVC',
 *   convective: null
 * }
 */
export interface CloudLayer {
  /**
   * Altitude of cloud base in meters above ground level (AGL)
   *
   * METAR reports clouds in feet AGL, converted to meters by:
   * ```
   * meters = feet * 0.3048
   * ```
   *
   * Note: This is AGL (Above Ground Level), not MSL (Mean Sea Level).
   * To get MSL altitude: MSL = AGL + airport_elevation
   */
  altitude: number

  /**
   * Cloud coverage as a decimal (0-1)
   *
   * Mapping from METAR codes:
   * - FEW: 0.1875 (1-2 oktas)
   * - SCT: 0.4375 (3-4 oktas)
   * - BKN: 0.6875 (5-7 oktas)
   * - OVC: 1.00 (8 oktas)
   * - SKC/CLR/NSC/NCD: 0 (clear)
   *
   * Used to determine:
   * - Cloud plane opacity in 3D visualization
   * - Whether to cull aircraft labels below clouds
   * - Ceiling (lowest BKN or OVC layer)
   */
  coverage: number

  /**
   * Original METAR cloud cover type code
   *
   * Preserved for debugging and display purposes.
   * Common values: 'FEW', 'SCT', 'BKN', 'OVC', 'SKC', 'CLR', 'NSC', 'NCD'
   */
  type: string

  /**
   * Convective cloud type suffix the layer's METAR group carries, or null for none
   *
   * Read from the report's raw text, since the weather API's cloud layers carry no suffix.
   * Common values: 'CB' (cumulonimbus), 'TCU' (towering cumulus)
   */
  convective: Convective | null
}

/**
 * The fog the weather stage draws at this moment.
 *
 * Gives the density the stage draws now and the camera it is drawn from, so
 * label and list culling ask the same fog that is on screen.
 */
export interface DrawnFog {
  /** Fog density the stage draws now, per meter */
  densityPerMeter: number
  /** Camera position the fog is drawn from, earth-fixed, in meters */
  cameraPosition: Cesium.Cartesian3
  /** Height in which the fog thins to 1 / e, meters */
  heightScaleM: number
  /** Optical depth of the fog at the ground over 1 / densityPerMeter */
  extinction: number
  /** The camera's height over the ground the fog lies on, meters */
  cameraHeightM: number
}

/**
 * Weather state and fog that decide whether weather hides an aircraft.
 *
 * Read once per frame or filter pass by the caller and passed to
 * `isVisibleThroughWeather` alongside each aircraft's geometry.
 */
export interface WeatherVisibilityConditions {
  /** Master weather toggle; when false nothing is culled */
  showWeatherEffects: boolean
  /** Toggle that enables cloud-ceiling culling */
  showClouds: boolean
  /** Top-down view skips cloud-ceiling culling */
  isTopDownView: boolean
  /** The fog drawn now, or null when none is drawn */
  fog: DrawnFog | null
  /** Current METAR cloud layers */
  cloudLayers: readonly CloudLayer[]
}

/**
 * Parameters for weather-based visibility culling.
 *
 * Used to determine if aircraft labels should be visible based on METAR
 * weather conditions (fog, clouds).
 */
export interface WeatherVisibilityParams {
  /** Camera altitude above ground in meters (AGL) */
  cameraAltitudeMeters: number
  /** Aircraft altitude above ground in meters (AGL) */
  aircraftAltitudeMeters: number
  /** Aircraft position, earth-fixed, in meters */
  aircraftPosition: Cesium.Cartesian3
}

/**
 * Flight category based on METAR conditions
 *
 * FAA/ICAO flight categories based on ceiling and visibility:
 * - VFR (Visual Flight Rules): Ceiling ≥ 3000 ft AND visibility ≥ 5 SM
 * - MVFR (Marginal VFR): Ceiling 1000-3000 ft OR visibility 3-5 SM
 * - IFR (Instrument Flight Rules): Ceiling 500-1000 ft OR visibility 1-3 SM
 * - LIFR (Low IFR): Ceiling < 500 ft OR visibility < 1 SM
 */
export type FlightCategory = 'VFR' | 'MVFR' | 'IFR' | 'LIFR'

/**
 * Visibility-based fog density
 *
 * Computed from METAR visibility and used for Cesium fog rendering.
 *
 * Reference visibility values:
 * - ≥10 SM: No fog (density = 0)
 * - 3-10 SM: Light fog (MVFR)
 * - 1-3 SM: Moderate fog (IFR)
 * - 0.25-1 SM: Dense fog (LIFR)
 * - <0.25 SM: Very dense fog (density = 0.015)
 *
 * Density calculation uses logarithmic scale for natural perception:
 * ```
 * density = maxDensity * (1 - normalized_log_visibility)
 * ```
 *
 * @see weatherStore - Stores computed fog density
 * @see useCesiumWeather - Tunes Cesium's scene fog from the density
 */
export type FogDensity = number

/**
 * Ceiling information derived from METAR cloud layers
 *
 * Ceiling is defined as the lowest BKN (broken) or OVC (overcast) layer.
 * FEW and SCT layers do not constitute a ceiling.
 */
export interface Ceiling {
  /** Altitude of ceiling in meters AGL, or null if no ceiling exists */
  altitude: number | null
  /** Cloud type that forms the ceiling ('BKN' or 'OVC'), or null */
  type: string | null
}

// ============================================================================
// PRECIPITATION TYPES
// ============================================================================

/**
 * Type of precipitation from METAR weather codes
 *
 * METAR codes mapped to precipitation types:
 * - RA → rain
 * - SN, SG, IC → snow
 * - DZ → drizzle (light rain)
 * - GR, GS → hail
 * - PL → ice (ice pellets)
 * - UP → unknown precipitation
 */
export type PrecipitationType = 'rain' | 'snow' | 'drizzle' | 'hail' | 'ice' | 'unknown'

/**
 * Intensity of precipitation from METAR modifier
 *
 * METAR uses prefixes to indicate intensity:
 * - `-` prefix = light (e.g., -RA = light rain)
 * - no prefix = moderate (e.g., RA = moderate rain)
 * - `+` prefix = heavy (e.g., +RA = heavy rain)
 */
export type PrecipitationIntensity = 'light' | 'moderate' | 'heavy'

/**
 * Single precipitation type parsed from METAR
 *
 * @example
 * // METAR: "+RASN" = heavy rain and snow
 * const rain: Precipitation = { type: 'rain', intensity: 'heavy', code: '+RA' }
 * const snow: Precipitation = { type: 'snow', intensity: 'heavy', code: '+SN' }
 */
export interface Precipitation {
  /** Type of precipitation */
  type: PrecipitationType
  /** Intensity from METAR modifier */
  intensity: PrecipitationIntensity
  /** Original METAR code (e.g., '+RA', '-SN', 'DZ') */
  code: string
}

/**
 * Complete precipitation state for weather effects rendering
 *
 * @example
 * // Thunderstorm with heavy rain
 * const state: PrecipitationState = {
 *   active: true,
 *   types: [{ type: 'rain', intensity: 'heavy', code: '+RA' }],
 *   hasThunderstorm: true,
 *   blowingSnow: null
 * }
 */
export interface PrecipitationState {
  /** Whether any precipitation is occurring */
  active: boolean
  /** Array of precipitation types (can have multiple, e.g., rain+snow) */
  types: Precipitation[]
  /** Whether thunderstorm (TS) code is present - triggers lightning */
  hasThunderstorm: boolean
  /** Snow the wind has lifted: drifting (DRSN) or blowing (BLSN), or null for none; it does not make `active` true */
  blowingSnow: 'drifting' | 'blowing' | null
}

// ============================================================================
// WIND TYPES
// ============================================================================

/**
 * Wind state parsed from METAR
 *
 * METAR wind format: DDDSSKT or DDDSSGSSGKT
 * - DDD = direction in degrees (or VRB for variable)
 * - SS = speed in knots
 * - G = gust indicator
 * - SSG = gust speed in knots
 *
 * @example
 * // METAR: "28009G15KT" = 280° at 9kt gusting 15kt
 * const wind: WindState = {
 *   direction: 280,
 *   speed: 9,
 *   gustSpeed: 15,
 *   isVariable: false
 * }
 *
 * @example
 * // METAR: "VRB05KT" = variable at 5kt
 * const wind: WindState = {
 *   direction: 0,
 *   speed: 5,
 *   gustSpeed: null,
 *   isVariable: true
 * }
 */
export interface WindState {
  /** Wind direction in degrees (0-360, meteorological: direction wind is FROM) */
  direction: number
  /** Wind speed in knots */
  speed: number
  /** Gust speed in knots, or null if no gusts reported */
  gustSpeed: number | null
  /** Whether wind is variable direction (VRB in METAR) */
  isVariable: boolean
}

// ============================================================================
// WEATHER INTERPOLATION TYPES
// ============================================================================

/** Kind of obscuration a METAR reports */
export type Obscuration = 'fog' | 'mist' | 'haze' | 'smoke'

/**
 * METAR data with distance from a reference point (camera position)
 *
 * Used for inverse-distance weighted interpolation when blending
 * weather from multiple nearby METAR stations.
 *
 * @example
 * const nearbyMetar: DistancedMetar = {
 *   icao: 'KBOS',
 *   lat: 42.3656,
 *   lon: -71.0096,
 *   distanceNM: 12.5,
 *   visibility: 6,
 *   skyObscured: false,
 *   obscuration: null,
 *   fogDensity: 0.002,
 *   cloudLayers: [{ altitude: 914, coverage: 0.6875, type: 'BKN', convective: null }],
 *   precipitation: { active: false, types: [], hasThunderstorm: false, blowingSnow: null },
 *   wind: { direction: 270, speed: 15, gustSpeed: null, isVariable: false },
 *   rawMetar: 'KBOS 221854Z 27015KT 6SM BKN030 ...',
 *   obsTime: 1703266440000
 * }
 */
export interface DistancedMetar {
  /** ICAO code of the METAR station */
  icao: string
  /** Station latitude */
  lat: number
  /** Station longitude */
  lon: number
  /** Distance from reference point (camera position) in nautical miles */
  distanceNM: number
  /** Visibility in statute miles */
  visibility: number
  /** Whether the report has a vertical visibility group (VV) */
  skyObscured: boolean
  /** Kind of obscuration the report gives, or null for none */
  obscuration: Obscuration | null
  /** Computed fog density (0 to ~0.015) */
  fogDensity: number
  /** Parsed cloud layers */
  cloudLayers: CloudLayer[]
  /** Precipitation state */
  precipitation: PrecipitationState
  /** Wind state */
  wind: WindState
  /** Raw METAR string */
  rawMetar: string
  /** Observation timestamp (epoch ms) */
  obsTime: number
}

/**
 * Source station info for interpolated weather
 *
 * Tracks which METAR stations contributed to the interpolation
 * and their relative weights.
 */
export interface InterpolationSource {
  /** ICAO code of the source station */
  icao: string
  /** Distance from camera position in nautical miles */
  distanceNM: number
  /** Interpolation weight (0-1, all weights sum to 1) */
  weight: number
}

/**
 * Interpolated weather result from multiple METAR stations
 *
 * All numeric values are distance-weighted averages from the
 * nearest METAR stations to the camera position.
 *
 * Uses inverse distance weighting (IDW): weight = 1/d^2
 * where d is distance in nautical miles.
 *
 * @example
 * // Blended weather from 3 stations
 * const weather: InterpolatedWeather = {
 *   visibility: 7.2,           // Weighted average
 *   skyObscured: false,        // From the nearest station
 *   obscuration: null,         // From the nearest station
 *   fogDensity: 0.0015,        // Weighted average
 *   cloudLayers: [...],        // Merged and weighted
 *   precipitation: {...},      // From nearest station with active precip
 *   wind: { direction: 265, speed: 12, ... },  // Vector-averaged direction
 *   sourceStations: [
 *     { icao: 'KBOS', distanceNM: 5.2, weight: 0.55 },
 *     { icao: 'KBED', distanceNM: 12.1, weight: 0.30 },
 *     { icao: 'KOWD', distanceNM: 18.3, weight: 0.15 }
 *   ],
 *   calculatedAt: 1703266500000
 * }
 */
export interface InterpolatedWeather {
  /** Blended visibility in statute miles */
  visibility: number
  /** Whether the nearest station reports an obscured sky */
  skyObscured: boolean
  /** Obscuration the nearest station reports, or null for none */
  obscuration: Obscuration | null
  /** Blended fog density (0 to ~0.015) */
  fogDensity: number
  /** Blended cloud layers (altitudes and coverages averaged) */
  cloudLayers: CloudLayer[]
  /** Precipitation state (from nearest station with active precipitation; blowingSnow from the nearest station) */
  precipitation: PrecipitationState
  /** Blended wind (vector-averaged direction, scalar-averaged speed) */
  wind: WindState
  /** Source stations used for interpolation with their weights */
  sourceStations: InterpolationSource[]
  /** Timestamp when interpolation was calculated (epoch ms) */
  calculatedAt: number
}
