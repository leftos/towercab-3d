/**
 * Interpolation between samples, extrapolation past one, and the heading, distance and speed a pair of samples gives.
 */
import { FEET_TO_METERS } from '@/constants'
import type { AircraftObservation } from '@/types/aircraft-timeline'
import { haversineDistanceFt } from '@/utils/aircraft/geoMath'
import { knotsToMps, mpsToKnots } from '@/utils/coordinates'

/**
 * Interpolate between two values
 */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/**
 * Smoothstep easing function - creates an S-curve for natural motion
 * Returns 0 at t=0, 1 at t=1, with zero velocity at both ends
 */
function smoothstep(t: number): number {
  t = Math.max(0, Math.min(1, t))
  return t * t * (3 - 2 * t)
}

/**
 * Blend between linear and smoothstep interpolation
 * @param blend 0 = pure linear, 1 = pure smoothstep
 */
export function lerpBlended(a: number, b: number, t: number, blend: number): number {
  const linearT = t
  const smoothT = smoothstep(t)
  const blendedT = linearT + (smoothT - linearT) * blend
  return a + (b - a) * blendedT
}

/**
 * Interpolate heading with wraparound (0-360)
 */
export function lerpHeading(a: number, b: number, t: number): number {
  // Normalize to 0-360
  a = ((a % 360) + 360) % 360
  b = ((b % 360) + 360) % 360

  // Find shortest path
  let diff = b - a
  if (diff > 180) diff -= 360
  if (diff < -180) diff += 360

  const result = a + diff * t
  return ((result % 360) + 360) % 360
}

/**
 * Calculate heading from position delta between two observations.
 * Returns heading in degrees (0-360) or null if positions are too close.
 */
export function calculateHeadingFromDelta(lat1: number, lon1: number, lat2: number, lon2: number): number | null {
  const latDelta = lat2 - lat1
  const lonDelta = lon2 - lon1

  // If positions are essentially the same, can't calculate heading
  const distance = Math.sqrt(latDelta * latDelta + lonDelta * lonDelta)
  if (distance < 0.00001) {
    // ~1 meter
    return null
  }

  // Calculate bearing from point 1 to point 2
  // Using simple flat-earth approximation (accurate for short distances)
  const lonDeltaCorrected = lonDelta * Math.cos((lat1 * Math.PI) / 180)
  let heading = (Math.atan2(lonDeltaCorrected, latDelta) * 180) / Math.PI

  // Normalize to 0-360
  if (heading < 0) heading += 360

  return heading
}

/**
 * Check if an observation's heading is reliable.
 *
 * For VATSIM/vNAS: Always reliable (from simulator, accurate even during pushback)
 * For RealTraffic: Only reliable when true_heading was available from ADS-B.
 *   If true_heading was null, heading was derived from track or is a fallback value.
 */
export function isHeadingReliable(obs: AircraftObservation): boolean {
  return obs.headingIsTrue
}

/**
 * Extrapolate position from an observation along its track at the given speed.
 *
 * On the ground the height stays the observation's, whatever vertical rate it reports. In the air it has no floor: 0 m
 * above the ellipsoid is not the ground, which can lie below it, and drawing keeps an aircraft out of the terrain.
 */
export function extrapolatePosition(
  obs: AircraftObservation,
  speedKts: number,
  extrapolationTimeMs: number,
): { latitude: number; longitude: number; altitude: number } {
  const seconds = extrapolationTimeMs / 1000
  const minutes = seconds / 60
  const track = obs.groundTrack ?? obs.heading
  const speedMps = knotsToMps(speedKts)
  const distance = speedMps * seconds

  // Simple flat-earth approximation (accurate for short extrapolations)
  const trackRad = (track * Math.PI) / 180
  const latOffset = (distance * Math.cos(trackRad)) / 111320
  const lonOffset = (distance * Math.sin(trackRad)) / (111320 * Math.cos((obs.latitude * Math.PI) / 180))

  // Extrapolate altitude in the air using vertical rate if available
  // verticalRate is in feet per minute (fpm), need to convert to meters
  const FEET_TO_METERS = 0.3048
  let altitude = obs.altitude
  if (obs.verticalRate !== null && obs.onGround !== true) {
    // Use actual ADS-B vertical rate
    const altitudeChangeMeters = obs.verticalRate * FEET_TO_METERS * minutes
    altitude = obs.altitude + altitudeChangeMeters
  }
  // If no verticalRate, keep altitude constant (no way to estimate without history)

  return {
    latitude: obs.latitude + latOffset,
    longitude: obs.longitude + lonOffset,
    altitude,
  }
}

type Place = Pick<AircraftObservation, 'latitude' | 'longitude'>

/** Horizontal distance (m) from `from` to `to`. */
export function stepMeters(from: Place, to: Place): number {
  return haversineDistanceFt(from.latitude, from.longitude, to.latitude, to.longitude) * FEET_TO_METERS
}

/** Speed in knots from `from` to `to` over the time between them. */
export function stepSpeedKts(from: AircraftObservation, to: AircraftObservation): number {
  return mpsToKnots(stepMeters(from, to) / ((to.observedAt - from.observedAt) / 1000))
}
