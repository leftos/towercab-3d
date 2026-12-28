// Mod types for custom aircraft, tower and scenery models

// Supported 3D model formats
// - GLB/GLTF: Recommended, best performance
// - OBJ: Widely supported, good for SketchUp exports
// - DAE: Collada format, native SketchUp export format
// - STL: Simple geometry only (no textures/materials)
export const SUPPORTED_MODEL_FORMATS = ['.glb', '.gltf', '.obj', '.dae', '.stl'] as const
export type SupportedModelFormat = (typeof SUPPORTED_MODEL_FORMATS)[number]

export function isSupportedModelFormat(filename: string): boolean {
  const ext = filename.toLowerCase().slice(filename.lastIndexOf('.'))
  return SUPPORTED_MODEL_FORMATS.includes(ext as SupportedModelFormat)
}

export function getModelFormat(filename: string): SupportedModelFormat | null {
  const ext = filename.toLowerCase().slice(filename.lastIndexOf('.')) as SupportedModelFormat
  return SUPPORTED_MODEL_FORMATS.includes(ext) ? ext : null
}

export interface AircraftModManifest {
  name: string
  author: string
  version: string
  description?: string
  type?: 'aircraft' // explicit type declaration (optional, inferred from aircraftTypes if omitted)
  modelFile: string // relative path to model file (.glb, .gltf, .obj, .dae, .stl)
  aircraftTypes: string[] // ICAO type codes this model applies to, e.g., ["B738", "B737"]
  scale: number // scale factor for the model
  rotationOffset?: {
    x: number // pitch offset in degrees
    y: number // yaw offset in degrees
    z: number // roll offset in degrees
  }
}

/**
 * Model position configuration for tower mods
 */
export interface TowerModelPosition {
  lat: number // absolute latitude for 3D model position
  lon: number // absolute longitude for 3D model position
  height?: number // height offset in meters above terrain (default 0)
  rotation?: number // model rotation in degrees (0=north, 90=east)
}

/**
 * Camera position configuration for tower mods
 */
export interface TowerCameraPosition {
  lat: number // latitude of camera position
  lon: number // longitude of camera position
  height: number // height above ground level in meters
  heading?: number // default camera heading in degrees (0=north, 90=east)
  pitch?: number // camera pitch in degrees (0=horizon, negative=look down)
}

export interface TowerModManifest {
  name: string
  author: string
  version: string
  description?: string
  type?: 'tower' // explicit type declaration (optional, inferred from airports if omitted)
  modelFile: string // relative path to model file (.glb, .gltf, .obj, .dae, .stl)
  airports: string[] // ICAO codes this tower applies to, e.g., ["KJFK", "KLAX"]
  scale: number // scale factor for the model

  // New consolidated structures
  modelPosition?: TowerModelPosition // 3D model placement (lat, lon, height, rotation)
  cameraPosition?: TowerCameraPosition // camera/cab viewpoint (lat, lon, height, heading)

  // Deprecated: kept for backward compatibility - use modelPosition/cameraPosition instead
  /** @deprecated Use modelPosition.height instead */
  heightOffset?: number
  /** @deprecated Use modelPosition instead */
  position?: {
    lat: number
    lon: number
  }
  /** @deprecated Use cameraPosition instead */
  cabPosition?: {
    lat: number
    lon: number
    aglHeight: number
  }
  /** @deprecated Use cameraPosition.heading instead */
  cabHeading?: number
}

/**
 * A flashing obstruction light in a scenery model: the glTF material that glows as the lamp, and its
 * flash rate
 */
export interface SceneryFlashingLight {
  material: string
  flashesPerMinute: number
}

/**
 * One model of a scenery mod, as parsed: defaults filled in
 */
export interface SceneryModelEntry {
  id: string // unique within the mod
  role?: 'tower' | 'cab' // "tower" is the airport's control tower; "cab" the room inside it, seen from the controller's eye
  author?: string // who made this model, 1 to 60 characters
  modelFile: string // relative path to model file (.glb or .gltf)
  scale: number // scale factor for the model (default 1)
  position: Required<TowerModelPosition> // height and rotation default to 0
  replaces: string[] // OSM buildings the model stands in for, e.g., ["way/123", "relation/456"]
  flashingLight?: SceneryFlashingLight // material that flashes as an obstruction light, and its rate
}

/**
 * Manifest of a scenery mod (one airport, many models), as parsed: defaults filled in
 */
export interface SceneryModManifest {
  type: 'scenery'
  name: string
  author: string
  version: string
  description?: string
  airport: string // ICAO code, uppercase
  models: SceneryModelEntry[]
  removes: string[] // OSM buildings that no longer exist and no model replaces, e.g., ["way/123"]
  cameraPosition?: View3dPosition & { heading: number } // default 3D camera (heading defaults to 0)
}

/**
 * A scenery model ready to draw
 */
export interface LoadedSceneryModel {
  id: string
  modId: string // the package it came from
  key: string // `${modId}/${id}`, unique across packages
  isTower: boolean
  isCab: boolean // the room inside the control tower
  modelUrl: string
  lat: number
  lon: number
  height: number // height offset in meters above terrain
  rotation: number // model rotation in degrees (0=north, 90=east)
  scale: number
  replacesKeys: string[] // the OSM buildings it stands in for, as `elementKey()` names them, e.g., ["w123", "r456"]
  flashingLight?: SceneryFlashingLight // material that flashes as an obstruction light, and its rate
}

/**
 * The scenery registered for an airport
 */
export interface LoadedScenery {
  icao: string
  modId: string
  official: boolean // official scenery from the host's store, not the user's own mod
  models: LoadedSceneryModel[]
  cameraPosition: View3dPosition | null
  groundPlace: { lat: number; lon: number } | null // the place the camera's height counts from
  removesKeys: string[] // OSM buildings that no longer exist, in the form of `replacesKeys`
  replacedByTowerMod: string[] // `replacesKeys` of the tower model a tower mod stands in for
}

/**
 * 3D view position settings for tower-positions
 *
 * Uses double-precision lat/lon for sub-meter accuracy.
 * JSON double-precision floats have ~15 significant digits, providing
 * sub-millimeter precision at any latitude.
 */
export interface View3dPosition {
  lat: number // latitude of camera position (double precision)
  lon: number // longitude of camera position (double precision)
  height: number // height above the field elevation in meters
  heightAboveGround?: number // scenery only: meters above the ground drawn under its tower model; replaces height once that ground is known
  heading?: number // default camera heading in degrees (0=north, 90=east), defaults to 0
  viewOrigin?: ViewOrigin // where non-zero offsets count from; absent when that is the position itself
}

/**
 * The point that the position offsets of a moved or saved view count from
 */
export interface ViewOrigin {
  lat: number
  lon: number
  height: number // height above ground level in meters
}

/**
 * Raw 3D view position as read from JSON files (supports both old and new field names)
 */
export interface RawView3dPosition {
  lat: number
  lon: number
  height?: number // new field name
  aglHeight?: number // deprecated, for backward compatibility
  heading?: number
  viewOrigin?: { lat?: number; lon?: number; aglHeight?: number }
}

/**
 * 2D topdown view position settings for tower-positions (raw JSON format)
 *
 * Uses absolute lat/lon for position center.
 * Either `altitude` or `vNasRange` should be provided:
 * - `altitude`: Direct altitude in meters (for manual definitions)
 * - `vNasRange`: Raw vNAS defaultZoomRange value (converted to altitude at runtime)
 */
export interface View2dPosition {
  lat?: number // latitude of view center (double precision)
  lon?: number // longitude of view center (double precision)
  altitude?: number // altitude above ground in meters (controls zoom level, 500-50000m)
  vNasRange?: number // raw vNAS defaultZoomRange value (converted to altitude at runtime)
  heading?: number // view rotation in degrees (0=north-up), defaults to 0
}

/**
 * Resolved 2D view position with guaranteed altitude
 *
 * This is the processed version returned by ModService.get2dPosition()
 * where altitude is always computed (from vNasRange or direct value).
 */
export interface ResolvedView2dPosition {
  lat?: number // latitude of view center (double precision)
  lon?: number // longitude of view center (double precision)
  altitude: number // altitude above ground in meters (always computed)
  vNasRange?: number // raw vNAS value if sourced from vNAS data
  heading?: number // view rotation in degrees (0=north-up), defaults to 0
}

/**
 * Custom tower position from mods/tower-positions/{ICAO}.json
 * Supports separate 3D and 2D view defaults, both optional
 * If only 3D is provided, 2D uses the 3D position with default topdown altitude
 *
 * Note: view2d uses ResolvedView2dPosition because altitude is always
 * computed at load time (either from direct value or vNasRange conversion).
 */
export interface CustomTowerPosition {
  view3d?: View3dPosition // 3D view camera position
  view2d?: ResolvedView2dPosition // 2D topdown view settings (altitude always resolved)
}

/**
 * Legacy tower position format (single view, backward compatible)
 * Used for reading old tower-positions.json files
 * @deprecated Use CustomTowerPosition with view3d/view2d instead
 */
export interface LegacyTowerPosition {
  lat: number
  lon: number
  height?: number // new field name
  aglHeight?: number // deprecated, for backward compatibility
  heading?: number
}

/**
 * Map of ICAO codes to custom tower positions
 * Values can be either new format (CustomTowerPosition) or legacy format (LegacyTowerPosition)
 */
export type CustomTowerPositions = Record<string, CustomTowerPosition | LegacyTowerPosition>

/**
 * Check if a tower position is in legacy format (has lat/lon at top level, not in view3d)
 */
export function isLegacyTowerPosition(pos: CustomTowerPosition | LegacyTowerPosition): pos is LegacyTowerPosition {
  return 'lat' in pos && 'lon' in pos && ('height' in pos || 'aglHeight' in pos)
}

/**
 * Convert legacy tower position to new format (as 3D view only)
 */
export function convertLegacyToNewFormat(legacy: LegacyTowerPosition): CustomTowerPosition {
  // Support both 'height' (new) and 'aglHeight' (deprecated) field names
  const height = legacy.height ?? legacy.aglHeight ?? 0
  return {
    view3d: {
      lat: legacy.lat,
      lon: legacy.lon,
      height: height,
      heading: legacy.heading,
    },
  }
}

export interface LoadedMod<T extends AircraftModManifest | TowerModManifest> {
  manifest: T
  modelUrl: string // URL to the loaded model
  basePath: string // base path of the mod folder
}

export interface ModRegistry {
  aircraft: Map<string, LoadedMod<AircraftModManifest>> // keyed by aircraft type code
  towers: Map<string, LoadedMod<TowerModManifest>> // keyed by airport ICAO
}

// =============================================================================
// VMR (Visual Model Rules) Types
// =============================================================================

/**
 * A rule parsed from a custom VMR file in the mods folder
 *
 * VMR files use XML format compatible with MSFS:
 * ```xml
 * <ModelMatchRule TypeCode="B738" ModelName="MyB738_Base" />
 * <ModelMatchRule CallsignPrefix="AAL" TypeCode="B738" ModelName="MyB738_American" />
 * ```
 */
export interface CustomVMRRule {
  /** ICAO type code (e.g., "B738", "A320") */
  typeCode: string
  /** Model folder name(s) relative to mods/aircraft/, alternatives separated by "//" in VMR */
  modelNames: string[]
  /** Callsign prefix for airline-specific rules (e.g., "AAL"), undefined for default rules */
  callsignPrefix?: string
}

/**
 * A matched model from custom VMR rules
 */
export interface CustomVMRMatch {
  /** Path to the model file (Tauri asset URL) */
  modelPath: string
  /** Original VMR model name (folder name) */
  modelName: string
  /** Aircraft type from VMR rule */
  aircraftType: string
  /** Airline code if airline-specific, null for base livery */
  airlineCode: string | null
  /** Scale factor (from manifest if present, else 1.0) */
  scale: number
  /** Rotation offset in degrees (from manifest if present) */
  rotationOffset?: { x: number; y: number; z: number }
}

// Default mod manifest templates
export const DEFAULT_AIRCRAFT_MOD: Partial<AircraftModManifest> = {
  scale: 1.0,
  rotationOffset: { x: 0, y: 0, z: 0 },
}

export const DEFAULT_TOWER_MOD: Partial<TowerModManifest> = {
  scale: 1.0,
}
