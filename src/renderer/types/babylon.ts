/**
 * Babylon.js-specific type definitions
 *
 * These types define interfaces for Babylon.js rendering, including scene
 * management, weather visibility culling, and camera synchronization.
 */

import type * as BABYLON from '@babylonjs/core'
import type * as Cesium from 'cesium'

// ============================================================================
// Scene Initialization Types
// ============================================================================

/**
 * Options for initializing Babylon.js overlay.
 *
 * The Babylon overlay is a transparent canvas positioned above the Cesium viewer,
 * synchronized via camera transforms. It draws nothing now: Cesium draws the rain and snow.
 */
export interface BabylonOverlayOptions {
  /** Cesium viewer instance to synchronize with */
  cesiumViewer: Cesium.Viewer | null
  /** HTML canvas element for Babylon rendering (must be overlaid on Cesium) */
  canvas: HTMLCanvasElement | null
}

/**
 * Options for initializing a Babylon.js scene.
 *
 * Used by useBabylonScene hook to configure engine and scene parameters.
 */
export interface BabylonSceneOptions {
  /** HTML canvas element for rendering */
  canvas: HTMLCanvasElement
  /** Enable anti-aliasing (default: true, uses MSAA 4x) */
  antialias?: boolean
  /** Enable transparent background (default: true for overlay mode) */
  transparent?: boolean
}

// ============================================================================
// ENU Transform Types
// ============================================================================

/**
 * ENU (East-North-Up) coordinate system transform data.
 *
 * Defines the transformation from Cesium's ECEF (Earth-Centered Earth-Fixed)
 * coordinate system to Babylon's local ENU coordinate system centered at a
 * reference point (typically the tower location).
 *
 * @see docs/coordinate-systems.md for detailed explanation
 */
export interface EnuTransformData {
  /** Base position in Cesium Cartesian3 (ECEF coordinates) */
  baseCartesian: Cesium.Cartesian3
  /** Transformation matrix from ENU to ECEF */
  enuToFixed: Cesium.Matrix4
  /** Transformation matrix from ECEF to ENU */
  fixedToEnu: Cesium.Matrix4
  /** Base position in Babylon Vector3 (ENU coordinates, always origin) */
  basePoint: BABYLON.Vector3
  /** Up vector at base position in Babylon coordinates */
  basePointUp: BABYLON.Vector3
}

// ============================================================================
// Weather Visibility Types
// ============================================================================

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
  /** Horizontal distance from camera to aircraft in meters */
  horizontalDistanceMeters: number
}

// ============================================================================
// Hook Return Types
// ============================================================================

/**
 * Return type for useBabylonScene hook.
 *
 * Provides access to the initialized Babylon.js engine, scene, and camera.
 */
export interface UseBabylonSceneResult {
  /** Babylon engine instance (or null if not initialized) */
  engine: BABYLON.Engine | null
  /** Babylon scene instance (or null if not initialized) */
  scene: BABYLON.Scene | null
  /** Babylon camera instance (or null if not initialized) */
  camera: BABYLON.FreeCamera | null
  /** Whether the scene is ready for rendering */
  sceneReady: boolean
}

/**
 * Return type for useBabylonRootNode hook.
 *
 * Provides access to the ENU transform root node and coordinate conversion functions.
 */
export interface UseBabylonRootNodeResult {
  /** Root transform node at ENU origin (tower location) */
  rootNode: BABYLON.TransformNode | null
  /** Setup root node at a geographic position (height should be in ellipsoidal coordinates) */
  setupRootNode: (lat: number, lon: number, height: number) => void
  /** Get the ENU to ECEF transformation matrix */
  getEnuToFixed: () => Cesium.Matrix4 | null
  /** Get the ECEF to ENU transformation matrix */
  getFixedToEnu: () => Cesium.Matrix4 | null
}

/**
 * Return type for useBabylonCameraSync hook.
 *
 * Provides functions to synchronize Babylon camera with Cesium camera.
 */
export interface UseBabylonCameraSyncResult {
  /** Setup ENU transforms for a base position (tower location) */
  setupBasePosition: (lat: number, lon: number, height: number) => void
  /** Sync the Babylon camera with Cesium's camera */
  syncCamera: () => void
  /** Check if we're in top-down mode */
  isTopDownMode: () => boolean
  /** Get current 2D camera state (lat/lon/heading for aircraft positioning) */
  get2DState: () => { lat: number; lon: number; heading: number }
  /** Get the fixed-to-ENU transformation matrix */
  getFixedToEnuMatrix: () => Cesium.Matrix4 | null
  /** Get terrain offset for altitude correction */
  getTerrainOffset: () => number
  /** Set terrain offset (called after terrain sampling) */
  setTerrainOffset: (offset: number) => void
}
