// Tower height estimation utilities

import type { View3dPosition } from '@/types/mod'
import {
  applyPositionOffsets,
  type GeoPosition,
  isUntouched,
  offsetBase,
  offsetsBetween,
  type PositionOffset,
} from '@/utils/cameraGeometry'
import { geoidService } from '../services/GeoidService'
import type { Airport } from '../types/airport'
import { classifyAirport, KNOWN_TOWER_HEIGHTS } from '../types/airport'

// Height estimates by airport type (in meters)
const HEIGHT_BY_TYPE = {
  major_international: 75,
  large_domestic: 50,
  regional: 30,
  small: 15,
  unknown: 35,
}

/**
 * Ground height under a tower cab, from the best source that has one.
 *
 * The terrain sample comes first, then the height of the globe tile already loaded there, then the
 * airport's field elevation; the first finite value wins. A sample can come back without a height
 * and the terrain provider can be missing at startup, so the field elevation keeps the cab near its
 * shaft instead of on the ellipsoid.
 *
 * @param sampled - Height from `sampleTerrainMostDetailed`, in meters above the ellipsoid
 * @param globeHeight - Height from `globe.getHeight`, in meters above the ellipsoid
 * @param fieldEllipsoidal - Airport field elevation converted to meters above the ellipsoid
 * @returns Ground height in meters above the ellipsoid
 */
export function resolveGroundHeight(
  sampled: number | undefined,
  globeHeight: number | undefined,
  fieldEllipsoidal: number,
): number {
  if (sampled !== undefined && Number.isFinite(sampled)) {
    return sampled
  }
  if (globeHeight !== undefined && Number.isFinite(globeHeight)) {
    return globeHeight
  }
  return fieldEllipsoidal
}

/**
 * Get tower height for an airport
 * Returns height in meters above airport elevation
 */
export function getTowerHeight(airport: Airport): number {
  // Check known heights first
  const knownHeight = KNOWN_TOWER_HEIGHTS[airport.icao.toUpperCase()]
  if (knownHeight !== undefined) {
    return knownHeight
  }

  // Classify and estimate
  const airportType = classifyAirport(airport)
  return HEIGHT_BY_TYPE[airportType]
}

/**
 * Get tower position (lat, lon, height in meters) for 3D view
 * @param airport - Airport data
 * @param customHeight - Optional height in meters above the field elevation, used instead of the estimated height
 * @param view3dPosition - Optional 3D view position; its height, above the field elevation, wins over customHeight
 * @returns Tower position in {latitude, longitude, height} where height is WGS84 ellipsoidal (meters)
 *
 * Note: The returned height is converted from MSL to ellipsoidal using the EGM96 geoid model.
 * This is required because Cesium's Cartesian3.fromDegrees() expects ellipsoidal height.
 * The geoid undulation can be significant (up to ~100m in some areas).
 */
export function getTowerPosition(
  airport: Airport,
  customHeight?: number,
  view3dPosition?: {
    lat: number
    lon: number
    height: number
  },
): { latitude: number; longitude: number; height: number } {
  // Use custom position if provided, otherwise use airport center
  const latitude = view3dPosition?.lat ?? airport.lat
  const longitude = view3dPosition?.lon ?? airport.lon

  // Determine AGL height: custom position's height, custom height param, or estimated
  let aglHeight: number
  if (view3dPosition?.height !== undefined) {
    aglHeight = view3dPosition.height
  } else if (customHeight !== undefined) {
    aglHeight = customHeight
  } else {
    aglHeight = getTowerHeight(airport)
  }

  // Convert airport elevation from feet to meters and add AGL height
  // This gives us MSL (Mean Sea Level) height
  const elevationMeters = airport.elevation * 0.3048
  const mslHeight = elevationMeters + aglHeight

  // Convert MSL to ellipsoidal height for Cesium
  // Cesium uses WGS84 ellipsoidal heights, not MSL
  const ellipsoidalHeight = geoidService.mslToEllipsoidal(latitude, longitude, mslHeight)

  return {
    latitude,
    longitude,
    height: ellipsoidalHeight,
  }
}

/**
 * The height over the field elevation at which `getTowerPosition` stands a camera a given height above the ground.
 *
 * @param camera - Where the camera stands, and its height above the ground in meters
 * @param airport - The airport whose field elevation the height counts from
 * @param ground - The ground's height in meters above the ellipsoid
 */
export function heightOverField(
  camera: { lat: number; lon: number; heightAboveGround: number },
  airport: Airport,
  ground: number,
): number {
  const field = geoidService.mslToEllipsoidal(camera.lat, camera.lon, feetToMeters(airport.elevation))
  return ground + camera.heightAboveGround - field
}

/**
 * The height above the ground of a camera a given height over the field elevation, the inverse of `heightOverField`.
 *
 * @param camera - Where the camera stands, and its height over the field in meters
 * @param airport - The airport whose field elevation the height counts from
 * @param ground - The ground's height in meters above the ellipsoid
 */
export function heightAboveGround(
  camera: { lat: number; lon: number; height: number },
  airport: Airport,
  ground: number,
): number {
  const field = geoidService.mslToEllipsoidal(camera.lat, camera.lon, feetToMeters(airport.elevation))
  return camera.height + field - ground
}

/** What a view's camera point is counted from */
export interface TowerView {
  airport: Airport
  towerHeight: number // meters above ground, used without a position
  position: View3dPosition | null // null stands at the airport's centre
}

/**
 * Where a view's camera stands.
 *
 * An untouched view stands at the tower position. Any other view counts its offsets from the
 * position's view origin, so that it keeps its place when the tower position is corrected.
 */
export function resolveCameraPoint(tower: TowerView, offset: PositionOffset): GeoPosition {
  const base = tower.position ? offsetBase(tower.position, offset) : undefined
  return applyPositionOffsets(getTowerPosition(tower.airport, tower.towerHeight, base), offset)
}

/** The offsets, counted from the view origin, at which a view stands at the tower position itself */
function eyeOffset({ airport, towerHeight, position }: TowerView): PositionOffset {
  if (!position?.viewOrigin) return { x: 0, y: 0, z: 0 }
  const origin = getTowerPosition(airport, towerHeight, position.viewOrigin)
  return offsetsBetween(origin, getTowerPosition(airport, towerHeight, position))
}

/**
 * The offsets of a view after a move in meters east, north and up. An untouched view starts from
 * the tower position, so nothing jumps.
 *
 * @param tower - What the offsets count from, or null when that is not a tower
 */
export function moveOffset(tower: TowerView | null, offset: PositionOffset, move: PositionOffset): PositionOffset {
  if (isUntouched(move)) return offset
  const start = tower && isUntouched(offset) ? eyeOffset(tower) : offset
  return { x: start.x + move.x, y: start.y + move.y, z: start.z + move.z }
}

/** `moveOffset` for a topdown view, whose centre ignores the height offset */
export function moveTopdownOffset(
  tower: TowerView | null,
  offset: PositionOffset,
  move: PositionOffset,
): PositionOffset {
  const centre = moveOffset(tower, { ...offset, z: 0 }, { ...move, z: 0 })
  return { x: centre.x, y: centre.y, z: offset.z + move.z }
}

/**
 * The tower height an inset gets. An inset stands over the airport's centre, where the height of the view
 * origin holds and that of the tower position, measured on the tower's own ground, may not.
 *
 * @param towerHeight - Height of the tower position in meters above ground
 * @param position - The tower position, or null without a custom one
 */
export function insetTowerHeight(towerHeight: number, position: View3dPosition | null): number {
  return position?.viewOrigin?.height ?? towerHeight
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
 * Format altitude for display
 * @param altitudeMeters - Altitude in METERS (internal storage)
 * @returns Formatted string in feet/flight level
 */
export function formatAltitude(altitudeMeters: number): string {
  const altitudeFeet = metersToFeet(altitudeMeters)
  if (altitudeFeet >= 18000) {
    // Flight level
    return `FL${Math.round(altitudeFeet / 100)}`
  }
  return `${Math.round(altitudeFeet).toLocaleString()} ft`
}

/**
 * Format groundspeed for display
 */
export function formatGroundspeed(groundspeedKnots: number): string {
  return `${Math.round(groundspeedKnots)} kts`
}

/**
 * Format heading for display
 */
export function formatHeading(heading: number): string {
  const normalized = Math.round(((heading % 360) + 360) % 360)
  return `${normalized.toString().padStart(3, '0')}°`
}
