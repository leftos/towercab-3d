/**
 * Types for SharedWorker communication between main app and inset iframes
 *
 * These types are shared between:
 * - workers/shared-data.worker.ts (SharedWorker implementation)
 * - hooks/useSharedWorkerProvider.ts (main app provider)
 * - hooks/useSharedWorkerConsumer.ts (inset consumer)
 */

import type { StationGroundState } from '@/stores/weather/groundState'
import type { LoadedScenery } from './mod'
import type {
  AircraftSettings,
  CameraSettings,
  CesiumSettings,
  GlobalDisplaySettings,
  GraphicsSettings,
  ImageryAdjustments,
  ImageryProviderType,
  MemorySettings,
  UISettings,
  WeatherSettings,
} from './settings'
import type { AircraftState } from './vatsim'
import type { Convective, Obscuration, PrecipitationState, WindState } from './weather'

/**
 * Message types for SharedWorker communication
 */
export type SharedWorkerMessageType =
  | 'aircraft-update'
  | 'observations-update' // Raw observations for timeline-based interpolation
  | 'aircraft-removals' // Aircraft that have been removed
  | 'aircraft-cleared' // The main window cleared all its aircraft (no payload)
  | 'aircraft-history' // Earlier samples of aircraft being pushed back, for a new inset or after a browser connects (PushHistory)
  | 'source-drops' // A source's data ended for some aircraft, each with its VATSIM seed (SourceDrop[])
  | 'model-info-update' // Model assignments for callsigns
  | 'settings-update'
  | 'weather-update'
  | 'cesium-token'
  | 'imagery-update'
  | 'airport-update'
  | 'viewport-camera'
  | 'register-inset' // From an inset, and passed on to the main window
  | 'unregister-inset'
  | 'inset-log' // Log forwarding from inset to main
  | 'inset-scenery-error' // A scenery model error of an inset, for the main window to list (SceneryErrorReport)

/** A scenery model error, as the window it happened in hands it to the window that lists the mods */
export interface SceneryErrorReport {
  /** The scenery's mod id (`LoadedScenery.modId`) */
  modId: string
  kind: 'load' | 'flashing'
  /** The model's id in the manifest */
  modelId: string
  /** What went wrong, as the Errors page says it */
  error: string
  /** What the user can do about it; official scenery is listed with its own fix instead */
  fix: string
}

/**
 * Inbound message from main app or inset
 */
export interface SharedWorkerInboundMessage {
  type: SharedWorkerMessageType
  payload?: unknown
  viewportId?: string // For viewport-specific messages
  source?: 'main' | 'inset'
}

/**
 * Outbound message to connected ports
 */
export interface SharedWorkerOutboundMessage {
  type: SharedWorkerMessageType
  payload: unknown
  viewportId?: string
  timestamp: number
}

/**
 * Serializable aircraft state for SharedWorker transfer
 * Matches InterpolatedAircraftState but without non-serializable fields
 */
export interface SerializedAircraftState {
  callsign: string
  cid: number
  latitude: number
  longitude: number
  altitude: number
  groundspeed: number
  heading: number
  groundTrack: number | null
  transponder: string
  aircraftType: string
  departure: string
  arrival: string
  timestamp: number

  // Interpolated values
  interpolatedLatitude: number
  interpolatedLongitude: number
  interpolatedAltitude: number
  reportedAltitude: number
  interpolatedHeading: number
  interpolatedGroundspeed: number
  interpolatedPitch: number
  interpolatedRoll: number

  // Rates
  verticalRate: number
  turnRate: number
  acceleration: number
  track: number

  isInterpolated: boolean
}

/**
 * Serialized settings for SharedWorker transfer
 * Contains only the data portions of the settings store (no actions)
 */
export interface SerializedSettings {
  cesium: CesiumSettings
  graphics: GraphicsSettings
  camera: CameraSettings
  weather: WeatherSettings
  memory: MemorySettings
  aircraft: AircraftSettings
  ui: UISettings
  /** Global display settings (datablocks, labels, inset settings) */
  display: GlobalDisplaySettings
}

/**
 * Weather data sent to insets
 */
export interface SerializedWeather {
  fogDensity: number
  /** Visibility in statute miles (for weather-based datablock culling) */
  visibility: number
  /** Whether the METAR reports an obscured sky (a vertical visibility group) */
  skyObscured: boolean
  /** Kind of obscuration the METAR reports, or null for none */
  obscuration: Obscuration | null
  cloudLayers: Array<{
    altitude: number
    coverage: number
    type: string
    /** Convective suffix the layer carries, or null for none */
    convective: Convective | null
  }>
  /** Wind the inset's clouds drift with */
  wind: WindState
  /** Rain, snow and storm the inset draws */
  precipitation: PrecipitationState
  /** Snow and water on the ground, held or worked out; null when nothing is known of it */
  groundState: StationGroundState | null
}

/**
 * Imagery settings sent to insets
 * Allows insets to use the same imagery provider as the main app
 */
export interface SerializedImagery {
  /** Selected imagery provider ('cesium' or 'google') */
  provider: ImageryProviderType
  /** Google Maps API key (required when provider is 'google') */
  googleMapsApiKey: string
  /** Color adjustments for Cesium Ion imagery */
  cesiumAdjustments: ImageryAdjustments
  /** Color adjustments for Google Maps imagery */
  googleAdjustments: ImageryAdjustments
}

/**
 * Camera state update from inset to main
 */
export interface CameraStateUpdate {
  heading?: number
  pitch?: number
  fov?: number
  positionOffsetX?: number
  positionOffsetY?: number
  positionOffsetZ?: number
  followingCallsign?: string | null
  followMode?: 'tower' | 'orbit'
  orbitDistance?: number
  orbitHeading?: number
  orbitPitch?: number
}

/**
 * Aircraft update payload
 */
export interface AircraftUpdatePayload {
  aircraft: SerializedAircraftState[]
  timestamp: number
}

/**
 * Settings update payload
 */
export interface SettingsUpdatePayload {
  settings: SerializedSettings
}

/**
 * Weather update payload
 */
export interface WeatherUpdatePayload {
  weather: SerializedWeather
}

/**
 * Cesium token payload
 */
export interface CesiumTokenPayload {
  token: string
}

/**
 * Serialized airport data for insets
 */
export interface SerializedAirport {
  icao: string
  name: string
  latitude: number
  longitude: number
  elevation: number // meters
  towerHeight: number // meters above ground
  tz: string // IANA time zone for the airport's local hour
  scenery: LoadedScenery | null // with model URLs the inset can load as they are
}

/**
 * Airport update payload
 */
export interface AirportUpdatePayload {
  airport: SerializedAirport | null
}

/**
 * Serialized model info for a callsign
 * Contains the resolved model URL and rendering parameters
 */
export interface SerializedModelInfo {
  callsign: string
  /** URL/path to the GLB model file (null if pending conversion) */
  modelUrl: string | null
  /** The address the aircraft should have, where that is not the one to load: empty while none is known */
  wantedUrl?: string
  /** Non-uniform scale [x, y, z] */
  scale: [number, number, number]
  /** Rotation offset in degrees (180 for FSLTL models) */
  rotationOffset: number
  /** Whether this is an FSLTL/VMR model (affects brightness/livery handling) */
  isFsltl: boolean
}

/**
 * Model info update payload
 * Sent when model assignments change for aircraft
 */
export interface ModelInfoUpdatePayload {
  models: SerializedModelInfo[]
  timestamp: number
}

/**
 * Convert AircraftState to SerializedAircraftState
 * Used when we only have basic aircraft state (not interpolated)
 */
export function serializeBasicAircraftState(state: AircraftState): SerializedAircraftState {
  return {
    callsign: state.callsign,
    cid: state.cid,
    latitude: state.latitude,
    longitude: state.longitude,
    altitude: state.altitude,
    groundspeed: state.groundspeed,
    heading: state.heading,
    groundTrack: null,
    transponder: state.transponder,
    aircraftType: state.aircraftType ?? '',
    departure: state.departure ?? '',
    arrival: state.arrival ?? '',
    timestamp: state.timestamp,

    // Use base values as interpolated values
    interpolatedLatitude: state.latitude,
    interpolatedLongitude: state.longitude,
    interpolatedAltitude: state.altitude,
    reportedAltitude: state.altitude,
    interpolatedHeading: state.heading,
    interpolatedGroundspeed: state.groundspeed,
    interpolatedPitch: 0,
    interpolatedRoll: 0,

    // Default rates
    verticalRate: 0,
    turnRate: 0,
    acceleration: 0,
    track: state.heading,

    isInterpolated: false,
  }
}
