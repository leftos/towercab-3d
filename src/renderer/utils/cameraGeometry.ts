// Camera geometry utilities for orbit and tower mode calculations

import type { ResolvedView2dPosition, View3dPosition, ViewOrigin } from '@/types/mod'
import { FOV_MAX, FOV_MIN } from '../constants/camera'
import { calculateBearing } from './geoMath'

// Constants for coordinate conversion
const METERS_PER_DEGREE_LAT = 111111

/**
 * Convert meters to degrees latitude (constant everywhere)
 */
export function metersToDegreesLat(meters: number): number {
  return meters / METERS_PER_DEGREE_LAT
}

/**
 * Convert meters to degrees longitude (varies with latitude)
 * @param meters - Distance in meters
 * @param latitude - Latitude in degrees (for cosine correction)
 */
export function metersToDegreesLon(meters: number, latitude: number): number {
  return meters / (METERS_PER_DEGREE_LAT * Math.cos((latitude * Math.PI) / 180))
}

/**
 * Calculate horizontal distance in meters between two lat/lon points
 * Uses simple Euclidean approximation (accurate for short distances)
 */
export function calculateHorizontalDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const latDiff = (lat2 - lat1) * METERS_PER_DEGREE_LAT
  const lonDiff = (lon2 - lon1) * METERS_PER_DEGREE_LAT * Math.cos((lat1 * Math.PI) / 180)
  return Math.sqrt(latDiff * latDiff + lonDiff * lonDiff)
}

/**
 * Calculate pitch angle from observer to target based on altitude difference and distance
 */
export function calculatePitchToTarget(
  observerLat: number,
  observerLon: number,
  observerAlt: number,
  targetLat: number,
  targetLon: number,
  targetAlt: number,
): number {
  const horizontalDistance = calculateHorizontalDistance(observerLat, observerLon, targetLat, targetLon)
  const altitudeDiff = targetAlt - observerAlt
  return (Math.atan2(altitudeDiff, horizontalDistance) * 180) / Math.PI
}

export interface PositionOffset {
  x: number // East-West offset in meters (positive = east)
  y: number // North-South offset in meters (positive = north)
  z: number // Vertical offset in meters (positive = up)
}

export interface GeoPosition {
  latitude: number // Degrees
  longitude: number // Degrees
  height: number // Meters
}

/**
 * Apply position offsets to a base geographic position
 */
export function applyPositionOffsets(base: GeoPosition, offset: PositionOffset): GeoPosition {
  return {
    latitude: base.latitude + metersToDegreesLat(offset.y),
    longitude: base.longitude + metersToDegreesLon(offset.x, base.latitude),
    height: base.height + offset.z,
  }
}

/** The offsets that applyPositionOffsets needs to get from the base to the point */
export function offsetsBetween(base: GeoPosition, point: GeoPosition): PositionOffset {
  return {
    x: degreesLonToMeters(point.longitude - base.longitude, base.latitude),
    y: degreesLatToMeters(point.latitude - base.latitude),
    z: point.height - base.height,
  }
}

/** Whether a view stands where its tower puts it: no offset on any axis */
export function isUntouched(offset: PositionOffset): boolean {
  return offset.x === 0 && offset.y === 0 && offset.z === 0
}

/**
 * The point a view's offsets count from: the tower position itself for an untouched view, its view
 * origin (when it has one) for a moved or saved one.
 */
export function offsetBase(position: View3dPosition, offset: PositionOffset): ViewOrigin {
  return isUntouched(offset) ? position : (position.viewOrigin ?? position)
}

/**
 * A 2D position's centre in the form of a tower position, or null when it has none. A top-down view counts no
 * height from it, so its heights are 0.
 */
export function topdownCentrePosition(
  view2d: Pick<ResolvedView2dPosition, 'lat' | 'lon' | 'viewOrigin'> | null,
): View3dPosition | null {
  if (view2d?.lat === undefined || view2d.lon === undefined) return null
  const centre = { lat: view2d.lat, lon: view2d.lon, height: 0 }
  return view2d.viewOrigin ? { ...centre, viewOrigin: { ...view2d.viewOrigin, height: 0 } } : centre
}

/** The point under a top-down view: its base, moved by its offsets east and north */
export function topdownPoint(
  base: View3dPosition,
  { x, y }: Pick<PositionOffset, 'x' | 'y'>,
): Pick<GeoPosition, 'latitude' | 'longitude'> {
  const move = { x, y, z: 0 }
  const { lat, lon } = offsetBase(base, move)
  return applyPositionOffsets({ latitude: lat, longitude: lon, height: 0 }, move)
}

export interface OrbitCameraResult {
  cameraLat: number
  cameraLon: number
  cameraHeight: number
  heading: number // Heading to look at aircraft
  pitch: number // Pitch to look at aircraft
}

/**
 * Calculate camera position and orientation for orbit mode
 * Camera orbits around the aircraft at a given distance, heading, and pitch
 *
 * @param aircraftLat - Aircraft latitude in degrees
 * @param aircraftLon - Aircraft longitude in degrees
 * @param aircraftAltMeters - Aircraft altitude in meters
 * @param aircraftHeading - Aircraft heading in degrees
 * @param orbitHeading - Relative orbit heading (0 = behind aircraft, 90 = left side)
 * @param orbitPitch - Orbit pitch angle in degrees (positive = above aircraft)
 * @param orbitDistance - Distance from aircraft in meters
 * @param minCameraHeight - Minimum camera height above ground (default 10m)
 */
export function calculateOrbitCameraPosition(
  aircraftLat: number,
  aircraftLon: number,
  aircraftAltMeters: number,
  aircraftHeading: number,
  orbitHeading: number,
  orbitPitch: number,
  orbitDistance: number,
  minCameraHeight: number = 10,
): OrbitCameraResult {
  // Calculate absolute orbit angle (behind aircraft + relative offset)
  const absoluteOrbitAngle = aircraftHeading + 180 + orbitHeading
  const orbitAngleRad = (absoluteOrbitAngle * Math.PI) / 180
  const orbitPitchRad = (orbitPitch * Math.PI) / 180

  // Calculate camera position using spherical coordinates relative to aircraft
  const horizontalDistance = orbitDistance * Math.cos(orbitPitchRad)
  const verticalOffset = orbitDistance * Math.sin(orbitPitchRad)

  // Camera position: aircraft position + spherical offset
  const cameraLat = aircraftLat + horizontalDistance * Math.cos(orbitAngleRad) * metersToDegreesLat(1)
  const cameraLon = aircraftLon + horizontalDistance * Math.sin(orbitAngleRad) * metersToDegreesLon(1, aircraftLat)
  let cameraHeight = aircraftAltMeters + verticalOffset

  // Ensure camera doesn't go below minimum height
  cameraHeight = Math.max(minCameraHeight, cameraHeight)

  // Calculate heading to look at aircraft from camera position
  const heading = calculateBearing(cameraLat, cameraLon, aircraftLat, aircraftLon)

  // Calculate pitch to look at aircraft
  const pitch = calculatePitchToTarget(cameraLat, cameraLon, cameraHeight, aircraftLat, aircraftLon, aircraftAltMeters)

  return {
    cameraLat,
    cameraLon,
    cameraHeight,
    heading,
    pitch,
  }
}

export interface TowerLookAtResult {
  heading: number // Bearing to aircraft in degrees
  pitch: number // Pitch angle to aircraft in degrees
}

/**
 * Calculate heading and pitch from tower position to aircraft
 * Used in tower follow mode where camera stays at tower position
 *
 * @param towerLat - Tower latitude in degrees
 * @param towerLon - Tower longitude in degrees
 * @param towerAltMeters - Tower altitude in meters
 * @param aircraftLat - Aircraft latitude in degrees
 * @param aircraftLon - Aircraft longitude in degrees
 * @param aircraftAltMeters - Aircraft altitude in meters
 */
export function calculateTowerLookAt(
  towerLat: number,
  towerLon: number,
  towerAltMeters: number,
  aircraftLat: number,
  aircraftLon: number,
  aircraftAltMeters: number,
): TowerLookAtResult {
  const heading = calculateBearing(towerLat, towerLon, aircraftLat, aircraftLon)
  const pitch = calculatePitchToTarget(towerLat, towerLon, towerAltMeters, aircraftLat, aircraftLon, aircraftAltMeters)

  return { heading, pitch }
}

/**
 * Calculate FOV for follow mode based on base FOV and zoom level
 * Higher zoom = narrower FOV (more zoomed in)
 *
 * @param baseFov - Base FOV in degrees (typically 60)
 * @param followZoom - Zoom multiplier (1 = normal, 2 = 2x zoom)
 * @param minFov - Minimum FOV (default 10)
 * @param maxFov - Maximum FOV (default 120)
 */
export function calculateFollowFov(
  baseFov: number,
  followZoom: number,
  minFov: number = FOV_MIN,
  maxFov: number = FOV_MAX,
): number {
  return Math.max(minFov, Math.min(maxFov, baseFov / followZoom))
}

/**
 * Quadratic ease-in-out function for smooth animations
 * @param t - Progress from 0 to 1
 */
export function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
}

/**
 * Convert feet to meters
 */
export function feetToMeters(feet: number): number {
  return feet * 0.3048
}

/**
 * Convert meters to feet
 */
export function metersToFeet(meters: number): number {
  return meters / 0.3048
}

/**
 * Convert degrees latitude to meters
 */
export function degreesLatToMeters(degrees: number): number {
  return degrees * METERS_PER_DEGREE_LAT
}

/**
 * Convert degrees longitude to meters (varies with latitude)
 * @param degrees - Longitude difference in degrees
 * @param latitude - Latitude in degrees (for cosine correction)
 */
export function degreesLonToMeters(degrees: number, latitude: number): number {
  return degrees * METERS_PER_DEGREE_LAT * Math.cos((latitude * Math.PI) / 180)
}

/**
 * Result from calculating shareable 3D tower position
 * Uses absolute lat/lon with double-precision for sub-meter accuracy.
 */
export interface Shareable3dPosition {
  /** Absolute latitude (double precision) */
  lat: number
  /** Absolute longitude (double precision) */
  lon: number
  /** Height above ground level in meters */
  height: number
  /** Camera heading in degrees */
  heading: number
}

/**
 * Result from calculating shareable 2D topdown position
 * Uses absolute lat/lon with double-precision for sub-meter accuracy.
 */
export interface Shareable2dPosition {
  /** Absolute latitude (double precision) */
  lat: number
  /** Absolute longitude (double precision) */
  lon: number
  /** Altitude above ground in meters (controls zoom level) */
  altitude: number
  /** View rotation heading in degrees (0 = north-up) */
  heading: number
}

/**
 * Calculate the shareable 3D tower position for saving to tower-positions/{ICAO}.json
 *
 * Computes absolute lat/lon by applying WASD offsets to the base position.
 * Uses double-precision for sub-meter accuracy.
 *
 * @param base - The tower position the view is counted from, with its view origin if it has one
 * @param offset - Position offsets of the view in meters
 * @param heading - Camera heading in degrees
 */
export function calculateShareable3dPosition(
  base: View3dPosition,
  offset: PositionOffset,
  heading: number,
): Shareable3dPosition {
  const { lat, lon, height } = offsetBase(base, offset)
  const point = applyPositionOffsets({ latitude: lat, longitude: lon, height }, offset)
  return {
    lat: point.latitude,
    lon: point.longitude,
    height: point.height,
    heading: ((heading % 360) + 360) % 360, // Normalize to 0-360
  }
}

/**
 * Calculate the shareable 2D topdown position for saving to tower-positions/{ICAO}.json
 *
 * Computes absolute lat/lon by applying WASD offsets to the base position.
 *
 * @param base - The centre of the view's own, else the tower position that centres it, with its view origin if it has one
 * @param offset - Position offsets of the view in meters; the height offset is ignored
 * @param topdownAltitude - Current topdown altitude in meters
 * @param heading - View rotation heading in degrees
 */
export function calculateShareable2dPosition(
  base: View3dPosition,
  offset: PositionOffset,
  topdownAltitude: number,
  heading: number,
): Shareable2dPosition {
  const point = topdownPoint(base, offset)
  return {
    lat: point.latitude,
    lon: point.longitude,
    altitude: topdownAltitude,
    heading: ((heading % 360) + 360) % 360, // Normalize to 0-360
  }
}

// Legacy alias for backward compatibility
/** @deprecated Use calculateShareable3dPosition instead */
export const calculateShareableTowerPosition = calculateShareable3dPosition
/** @deprecated Use Shareable3dPosition instead */
export type ShareableTowerPosition = Shareable3dPosition
