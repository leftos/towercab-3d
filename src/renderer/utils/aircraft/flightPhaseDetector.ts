/**
 * Flight Phase Detector
 *
 * Detects the operational phase of flight for tower controller prioritization.
 * Identifies 14 distinct phases from short final to stopped taxi.
 */

import { LEVEL_TOUCHDOWN_MAX_AGL_FT, ROLL_MIN_SPEED_KTS, STOPPED_SPEED_KTS, TOUCHDOWN_AGL_FT } from '@/constants'
import { isPushingBack } from '@/utils/aircraft/pushback'
import { fieldElevationFt } from '@/utils/fieldElevation'
import { geoidService } from '../../services/GeoidService'
import type { AircraftObservation } from '../../types/aircraft-timeline'
import type { Runway } from '../../types/airport'
import type { InterpolatedAircraftState } from '../../types/vatsim'
import { calculateBearing, haversineDistanceFt, haversineDistanceNm, headingDifference } from './geoMath'
import { cleanupStabilizationStates, clearStabilizationStates, phaseClock, stabilizePhase } from './phaseStabilization'
import type { FlightPhase, PhaseDetectionResult, RunwayProximity, SmartSortContext } from './types'

/** Meters to feet conversion factor */
const METERS_TO_FEET = 3.28084

// ============================================================================
// CONSTANTS
// ============================================================================

// Thresholds
const SHORT_FINAL_NM = 2
const LONG_FINAL_NM = 6
const PATTERN_ALTITUDE_FT = 2000 // Typical patterns are 1000-1500ft AGL, use 2000 for margin
const PATTERN_DISTANCE_NM = 5
// Ground altitude threshold: 100ft AGL accounts for GPS inaccuracy while avoiding
// false positives from low pattern work. Note: AGL is calculated from airport
// elevation, not actual terrain - may be inaccurate for sloped terrain.
const GROUND_ALTITUDE_AGL_FT = 100
const RUNWAY_ALIGNMENT_DEG = 25 // Generous for wind correction/crab angle
const HOLDING_SHORT_DISTANCE_FT = 500
const RUNWAY_WIDTH_BUFFER_FT = 150
// Descent rate threshold - typical approach is 500-700fpm, landing flare is 100-200fpm
// Use -200fpm to avoid false positives from level flight altitude corrections (±50fpm)
const DESCENDING_THRESHOLD_FPM = -200
const CLIMBING_THRESHOLD_FPM = 200
// Go-around detection: must be climbing aggressively near runway
const GO_AROUND_CLIMB_FPM = 500
const GO_AROUND_DISTANCE_NM = 3
const GO_AROUND_HISTORY_MS = 30000 // Look back 30 seconds for approach phase
// Finals require the aircraft at or below a 3 deg glidepath to the threshold plus 1000 ft, measured
// above the threshold's elevation: aligned and inbound alone labels an airliner cruising overhead
// as being on final.
const FINAL_APPROACH_GLIDEPATH_DEG = 3
const FINAL_APPROACH_ALTITUDE_MARGIN_FT = 1000
// Minimum runway length before warning (feet) - below this, data quality is suspect
const MIN_RUNWAY_LENGTH_FT = 500

// ============================================================================
// PHASE HISTORY TRACKING (for go-around detection)
// ============================================================================

interface PhaseHistoryEntry {
  phase: FlightPhase
  timestamp: number
}

// Track recent phase history per aircraft (for detecting approach → climb transitions)
const phaseHistory = new Map<string, PhaseHistoryEntry[]>()

/**
 * Record a phase observation for an aircraft at its phase clock (see `phaseClock`)
 */
export function recordPhase(callsign: string, phase: FlightPhase, now: number): void {
  const history = phaseHistory.get(callsign) || []

  // Add new entry
  history.push({ phase, timestamp: now })

  // Prune old entries (keep last 60 seconds)
  const cutoff = now - 60000
  const pruned = history.filter((entry) => entry.timestamp > cutoff)

  phaseHistory.set(callsign, pruned)
}

/** The newest phase recorded for an aircraft, or null when none is. Reads only, running no detection. */
export function lastRecordedPhase(callsign: string): FlightPhase | null {
  return phaseHistory.get(callsign)?.at(-1)?.phase ?? null
}

/**
 * Check if aircraft was recently on approach or landing roll, up to its displayed instant
 * (for go-around / balked landing detection)
 */
function wasRecentlyOnApproach(callsign: string, displayTime: number): boolean {
  const history = phaseHistory.get(callsign)
  if (!history) return false

  // The history is stamped on the phase clock, so it is read on that clock too
  const { now } = phaseClock(callsign, displayTime)
  const cutoff = now - GO_AROUND_HISTORY_MS
  return history.some(
    (entry) =>
      entry.timestamp > cutoff &&
      entry.timestamp <= now &&
      (entry.phase === 'short_final' || entry.phase === 'long_final' || entry.phase === 'landing_roll'),
  )
}

/**
 * Whether an aircraft over the runway after an approach is still in the air. It has touched down once its source's
 * ground contact says so when the source reports a height above ground (vNAS), or once its ground flag is set when
 * the source carries one (RealTraffic).
 */
function isFloatingAfterApproach(aircraft: InterpolatedAircraftState, aglFt: number): boolean {
  let touchedDown: boolean
  if (aircraft.heightAboveGround != null) touchedDown = aircraft.inContact === true
  else if (aircraft.isOnGround != null) touchedDown = aircraft.isOnGround
  else touchedDown = hasTouchedDownByHeight(aircraft, aglFt)
  return !touchedDown && wasRecentlyOnApproach(aircraft.callsign, aircraft.displayTime)
}

/**
 * Touchdown for a source with neither a height above ground nor a ground flag (VATSIM): a height above the field
 * under TOUCHDOWN_AGL_FT, or running level (between DESCENDING_THRESHOLD_FPM and CLIMBING_THRESHOLD_FPM) under
 * LEVEL_TOUCHDOWN_MAX_AGL_FT, which catches an altitude reported above the field without reading a low approach
 * flown level over the runway as landed.
 */
function hasTouchedDownByHeight(aircraft: InterpolatedAircraftState, aglFt: number): boolean {
  const verticalRateFpm = aircraft.verticalRate * METERS_TO_FEET
  const isLevel = verticalRateFpm > DESCENDING_THRESHOLD_FPM && verticalRateFpm < CLIMBING_THRESHOLD_FPM
  return aglFt < TOUCHDOWN_AGL_FT || (isLevel && aglFt < LEVEL_TOUCHDOWN_MAX_AGL_FT)
}

/** Whether an aircraft still in the air over the runway after an approach climbs away (a go-around, read airborne) */
function isClimbingAfterApproach(aircraft: InterpolatedAircraftState, aglFt: number): boolean {
  return aircraft.verticalRate * METERS_TO_FEET > CLIMBING_THRESHOLD_FPM && isFloatingAfterApproach(aircraft, aglFt)
}

/** Short final, for an aircraft still in the air over the runway after an approach */
function shortFinalOverRunway(nearestRwy: RunwayProximity | null): RawPhaseDetectionResult {
  return {
    phase: 'short_final',
    runway: nearestRwy?.endIdent || null,
    runwayDistance: nearestRwy?.distanceNm || null,
    nearestRunway: nearestRwy,
  }
}

/**
 * Drop the phase history of aircraft no longer in the active set (call periodically)
 */
export function cleanupPhaseHistory(activeCallsigns: Set<string>): void {
  for (const callsign of phaseHistory.keys()) {
    if (!activeCallsigns.has(callsign)) {
      phaseHistory.delete(callsign)
    }
  }
}

/**
 * Clear all phase history (call when switching airports to prevent memory leaks)
 */
export function clearPhaseHistory(): void {
  phaseHistory.clear()
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Check if aircraft heading is aligned with a specific runway heading (within tolerance)
 */
function isAlignedWithHeading(
  aircraftHeading: number,
  runwayHeading: number,
  tolerance: number = RUNWAY_ALIGNMENT_DEG,
): boolean {
  const diff = Math.abs(headingDifference(aircraftHeading, runwayHeading))
  return diff <= tolerance
}

/**
 * Check if aircraft is aligned with a runway (either direction).
 * A runway has two valid headings (reciprocals, 180° apart).
 * Aircraft taking off on 27 (heading 270) are aligned even if closer to 09 threshold.
 */
function isAlignedWithRunway(
  aircraftHeading: number,
  runway: Runway,
  tolerance: number = RUNWAY_ALIGNMENT_DEG,
): boolean {
  return (
    isAlignedWithHeading(aircraftHeading, runway.lowEnd.headingTrue, tolerance) ||
    isAlignedWithHeading(aircraftHeading, runway.highEnd.headingTrue, tolerance)
  )
}

/**
 * Check if aircraft is inbound to a runway threshold
 */
function isInboundToThreshold(
  aircraftLat: number,
  aircraftLon: number,
  aircraftHeading: number,
  thresholdLat: number,
  thresholdLon: number,
): boolean {
  const bearingToThreshold = calculateBearing(aircraftLat, aircraftLon, thresholdLat, thresholdLon)
  const diff = Math.abs(headingDifference(aircraftHeading, bearingToThreshold))
  return diff <= 30 // Within 30 degrees of heading toward threshold
}

/**
 * Check if aircraft is likely on a runway surface.
 *
 * This uses a simplified geometric approximation for performance:
 * 1. First checks if aircraft is within runway length of both thresholds
 *    (ensures aircraft is roughly "between" the two ends)
 * 2. Then calculates lateral distance from centerline using bearing math
 *
 * Note: This approximation may include areas slightly beyond thresholds
 * (overrun/stopway areas) which is acceptable for tower controller purposes
 * since aircraft in those areas are still operationally "on the runway".
 *
 * A more precise algorithm would use point-in-polygon with runway corners,
 * but the haversine + bearing approach is faster for real-time use.
 */
function isOnRunway(aircraftLat: number, aircraftLon: number, runway: Runway): boolean {
  // Skip runways with missing coordinate data (both ends must have valid coords)
  if ((runway.lowEnd.lat === 0 && runway.lowEnd.lon === 0) || (runway.highEnd.lat === 0 && runway.highEnd.lon === 0)) {
    return false
  }

  const distToLow = haversineDistanceFt(aircraftLat, aircraftLon, runway.lowEnd.lat, runway.lowEnd.lon)
  const distToHigh = haversineDistanceFt(aircraftLat, aircraftLon, runway.highEnd.lat, runway.highEnd.lon)

  // Check if aircraft is roughly between thresholds
  // Must be within runway length distance from both ends
  let runwayLengthFt = runway.lengthFt
  if (!runwayLengthFt || runwayLengthFt < MIN_RUNWAY_LENGTH_FT) {
    // Fallback: estimate length from threshold distance if data is missing/suspect
    const estimatedLength = haversineDistanceFt(
      runway.lowEnd.lat,
      runway.lowEnd.lon,
      runway.highEnd.lat,
      runway.highEnd.lon,
    )
    runwayLengthFt = estimatedLength > MIN_RUNWAY_LENGTH_FT ? estimatedLength : 10000
  }
  if (distToLow > runwayLengthFt || distToHigh > runwayLengthFt) {
    return false
  }

  // Calculate lateral (perpendicular) distance from runway centerline
  // by finding the angle between runway heading and bearing to aircraft
  const runwayHeading = runway.lowEnd.headingTrue
  const bearingFromLow = calculateBearing(runway.lowEnd.lat, runway.lowEnd.lon, aircraftLat, aircraftLon)
  const angleOff = Math.abs(headingDifference(runwayHeading, bearingFromLow))
  const lateralDistFt = distToLow * Math.sin((angleOff * Math.PI) / 180)

  // Allow runway half-width plus buffer for GPS inaccuracy
  // Use 75ft default (typical GA runway) instead of 150ft to avoid false positives
  const runwayHalfWidth = (runway.widthFt || 75) / 2 + RUNWAY_WIDTH_BUFFER_FT
  return lateralDistFt <= runwayHalfWidth
}

// ============================================================================
// RUNWAY PROXIMITY FUNCTIONS
// ============================================================================

/**
 * Calculate lateral offset (perpendicular distance) from a runway's extended centerline.
 * This is crucial for distinguishing between parallel runways (e.g., 07L vs 07R).
 *
 * @returns Lateral offset in feet (absolute value - always positive)
 */
function calculateLateralOffset(
  aircraftLat: number,
  aircraftLon: number,
  thresholdLat: number,
  thresholdLon: number,
  runwayHeading: number,
): number {
  // Calculate distance from threshold to aircraft
  const distFt = haversineDistanceFt(aircraftLat, aircraftLon, thresholdLat, thresholdLon)

  // Calculate bearing from threshold to aircraft
  const bearingToAircraft = calculateBearing(thresholdLat, thresholdLon, aircraftLat, aircraftLon)

  // Calculate angle off centerline (difference between bearing to aircraft and runway heading)
  // For inbound aircraft, they're behind the threshold, so we use the reciprocal
  const angleOff = headingDifference(runwayHeading, bearingToAircraft)

  // Lateral offset is the perpendicular distance from centerline
  // Use sine because we want the perpendicular component
  const lateralFt = Math.abs(distFt * Math.sin((angleOff * Math.PI) / 180))

  return lateralFt
}

/**
 * Find a runway the aircraft is aligned with (by heading or track for approaches).
 * For parallel runways, uses lateral offset to pick the correct one.
 * Returns the best-matching runway threshold based on alignment and lateral offset.
 *
 * @param useTrack - If true, uses aircraft track (direction of movement) instead of heading.
 *                   This is better for approach detection in crosswind conditions.
 */
function findAlignedRunway(
  aircraftLat: number,
  aircraftLon: number,
  aircraftHeadingOrTrack: number,
  runways: Runway[],
  _useTrack: boolean = false, // For documentation: true = using track, false = using heading
): RunwayProximity | null {
  if (runways.length === 0) return null

  let bestMatch: RunwayProximity | null = null

  for (const runway of runways) {
    // Skip runways with missing coordinate data (require both ends)
    if (
      (runway.lowEnd.lat === 0 && runway.lowEnd.lon === 0) ||
      (runway.highEnd.lat === 0 && runway.highEnd.lon === 0)
    ) {
      continue
    }

    // Check low end - aircraft aligned with this threshold's heading
    const isAlignedLow = isAlignedWithHeading(aircraftHeadingOrTrack, runway.lowEnd.headingTrue)
    if (isAlignedLow) {
      const distNm = haversineDistanceNm(aircraftLat, aircraftLon, runway.lowEnd.lat, runway.lowEnd.lon)
      const isInbound = isInboundToThreshold(
        aircraftLat,
        aircraftLon,
        aircraftHeadingOrTrack,
        runway.lowEnd.lat,
        runway.lowEnd.lon,
      )
      const lateralOffsetFt = calculateLateralOffset(
        aircraftLat,
        aircraftLon,
        runway.lowEnd.lat,
        runway.lowEnd.lon,
        runway.lowEnd.headingTrue,
      )
      // For parallel runways: prefer smaller lateral offset
      // At extreme distances (>10nm), add distance penalty to offset comparison
      // to account for extended centerline divergence
      const adjustedOffset = distNm > 10 ? lateralOffsetFt + (distNm - 10) * 100 : lateralOffsetFt
      const isBetterMatch =
        !bestMatch ||
        adjustedOffset <
          (bestMatch.distanceNm > 10
            ? bestMatch.lateralOffsetFt + (bestMatch.distanceNm - 10) * 100
            : bestMatch.lateralOffsetFt) ||
        (adjustedOffset === bestMatch.lateralOffsetFt && distNm < bestMatch.distanceNm)

      if (isBetterMatch) {
        bestMatch = {
          runway,
          endIdent: runway.lowEnd.ident,
          distanceNm: distNm,
          distanceFt: distNm * 6076.12,
          isAligned: true,
          isInbound,
          lateralOffsetFt,
        }
      }
    }

    // Check high end - aircraft aligned with this threshold's heading
    const isAlignedHigh = isAlignedWithHeading(aircraftHeadingOrTrack, runway.highEnd.headingTrue)
    if (isAlignedHigh) {
      const distNm = haversineDistanceNm(aircraftLat, aircraftLon, runway.highEnd.lat, runway.highEnd.lon)
      const isInbound = isInboundToThreshold(
        aircraftLat,
        aircraftLon,
        aircraftHeadingOrTrack,
        runway.highEnd.lat,
        runway.highEnd.lon,
      )
      const lateralOffsetFt = calculateLateralOffset(
        aircraftLat,
        aircraftLon,
        runway.highEnd.lat,
        runway.highEnd.lon,
        runway.highEnd.headingTrue,
      )
      // For parallel runways: prefer smaller lateral offset with distance adjustment
      const adjustedOffset = distNm > 10 ? lateralOffsetFt + (distNm - 10) * 100 : lateralOffsetFt
      const isBetterMatch =
        !bestMatch ||
        adjustedOffset <
          (bestMatch.distanceNm > 10
            ? bestMatch.lateralOffsetFt + (bestMatch.distanceNm - 10) * 100
            : bestMatch.lateralOffsetFt) ||
        (adjustedOffset === bestMatch.lateralOffsetFt && distNm < bestMatch.distanceNm)

      if (isBetterMatch) {
        bestMatch = {
          runway,
          endIdent: runway.highEnd.ident,
          distanceNm: distNm,
          distanceFt: distNm * 6076.12,
          isAligned: true,
          isInbound,
          lateralOffsetFt,
        }
      }
    }
  }

  return bestMatch
}

/**
 * Find the nearest runway threshold and compute proximity data.
 *
 * IMPORTANT: The `isAligned` field indicates whether the aircraft is aligned
 * with the RUNWAY (either direction), not just the nearest threshold. This is
 * crucial for detecting aircraft on takeoff/landing roll - an aircraft taking
 * off on runway 27 should be marked as aligned even if closer to the 09 threshold.
 */
function findNearestRunwayThreshold(
  aircraftLat: number,
  aircraftLon: number,
  aircraftHeading: number,
  runways: Runway[],
): RunwayProximity | null {
  if (runways.length === 0) return null

  let nearest: RunwayProximity | null = null

  for (const runway of runways) {
    // Skip runways with missing coordinate data (require both ends for accurate detection)
    if (
      (runway.lowEnd.lat === 0 && runway.lowEnd.lon === 0) ||
      (runway.highEnd.lat === 0 && runway.highEnd.lon === 0)
    ) {
      continue
    }

    // Check alignment with the RUNWAY (either direction), not just one threshold
    // This fixes the bug where aircraft taking off on 27 were marked as "taxi"
    // because they were closer to the 09 threshold
    const isAlignedWithRwy = isAlignedWithRunway(aircraftHeading, runway)

    // Check low end
    const distToLowNm = haversineDistanceNm(aircraftLat, aircraftLon, runway.lowEnd.lat, runway.lowEnd.lon)
    const isInboundLow = isInboundToThreshold(
      aircraftLat,
      aircraftLon,
      aircraftHeading,
      runway.lowEnd.lat,
      runway.lowEnd.lon,
    )
    const lateralOffsetLowFt = calculateLateralOffset(
      aircraftLat,
      aircraftLon,
      runway.lowEnd.lat,
      runway.lowEnd.lon,
      runway.lowEnd.headingTrue,
    )

    // Check high end
    const distToHighNm = haversineDistanceNm(aircraftLat, aircraftLon, runway.highEnd.lat, runway.highEnd.lon)
    const isInboundHigh = isInboundToThreshold(
      aircraftLat,
      aircraftLon,
      aircraftHeading,
      runway.highEnd.lat,
      runway.highEnd.lon,
    )
    const lateralOffsetHighFt = calculateLateralOffset(
      aircraftLat,
      aircraftLon,
      runway.highEnd.lat,
      runway.highEnd.lon,
      runway.highEnd.headingTrue,
    )

    // Pick the closer threshold
    if (distToLowNm <= distToHighNm) {
      if (!nearest || distToLowNm < nearest.distanceNm) {
        nearest = {
          runway,
          endIdent: runway.lowEnd.ident,
          distanceNm: distToLowNm,
          distanceFt: distToLowNm * 6076.12,
          isAligned: isAlignedWithRwy,
          isInbound: isInboundLow,
          lateralOffsetFt: lateralOffsetLowFt,
        }
      }
    } else {
      if (!nearest || distToHighNm < nearest.distanceNm) {
        nearest = {
          runway,
          endIdent: runway.highEnd.ident,
          distanceNm: distToHighNm,
          distanceFt: distToHighNm * 6076.12,
          isAligned: isAlignedWithRwy,
          isInbound: isInboundHigh,
          lateralOffsetFt: lateralOffsetHighFt,
        }
      }
    }
  }

  return nearest
}

// ============================================================================
// RAW DETECTION FUNCTION (internal)
// ============================================================================

/**
 * Extended result from raw detection, includes runway proximity for stabilization
 */
interface RawPhaseDetectionResult extends PhaseDetectionResult {
  nearestRunway: RunwayProximity | null
}

/**
 * Elevation of the threshold a runway proximity match names, in feet MSL, or null when unknown.
 * An end without a height takes the field elevation.
 */
function thresholdElevationFt(proximity: RunwayProximity, context: SmartSortContext): number | null {
  const end = proximity.runway.lowEnd.ident === proximity.endIdent ? proximity.runway.lowEnd : proximity.runway.highEnd
  if (end.elevationFt !== null) return end.elevationFt
  return fieldElevationFt({ elevation: context.airportElevationFt })
}

/**
 * Whether an aircraft at `altitudeFt` MSL is no higher than a 3 deg glidepath to a threshold
 * `distanceNm` away, plus 1000 ft. True when the threshold elevation is unknown: missing data
 * must not hide finals.
 */
function isBelowFinalApproachCeiling(
  altitudeFt: number,
  proximity: RunwayProximity,
  context: SmartSortContext,
): boolean {
  const thresholdFt = thresholdElevationFt(proximity, context)
  if (thresholdFt === null) return true
  const glidepathFt = Math.tan((FINAL_APPROACH_GLIDEPATH_DEG * Math.PI) / 180) * proximity.distanceNm * 6076.12
  return altitudeFt - thresholdFt <= glidepathFt + FINAL_APPROACH_ALTITUDE_MARGIN_FT
}

/**
 * Detect the flight phase of an aircraft (raw, without stabilization).
 * This is the internal detection logic - use detectFlightPhase for stable results.
 */
function detectRawFlightPhase(aircraft: InterpolatedAircraftState, context: SmartSortContext): RawPhaseDetectionResult {
  const lat = aircraft.interpolatedLatitude
  const lon = aircraft.interpolatedLongitude

  // Aircraft altitude is in meters ellipsoidal (WGS84), but airport elevation is in feet MSL.
  // Convert ellipsoidal to MSL before calculating AGL to avoid geoid offset errors.
  // At locations like KSFO (geoid height ≈ -32m), this can be a 100+ ft difference!
  const altitudeMslMeters = geoidService.ellipsoidalToMsl(lat, lon, aircraft.interpolatedAltitude)
  const altitudeFt = altitudeMslMeters * METERS_TO_FEET
  const aglFt = altitudeFt - context.airportElevationFt

  const speedKts = aircraft.interpolatedGroundspeed
  const heading = aircraft.interpolatedHeading
  const track = aircraft.track // Direction of movement
  const verticalRateFpm = aircraft.verticalRate * METERS_TO_FEET // m/min to ft/min

  const distFromAirportNm = haversineDistanceNm(lat, lon, context.airportLat, context.airportLon)

  // Find nearest runway
  const nearestRwy = findNearestRunwayThreshold(lat, lon, heading, context.runways)
  const runwayIdent = nearestRwy?.endIdent || null
  const runwayDistanceNm = nearestRwy?.distanceNm || null

  // Check flight plan to determine if arriving or departing
  // Normalize ICAO codes for comparison (uppercase, handle null)
  const arrivalIcao = aircraft.arrival?.toUpperCase() || ''
  const departureIcao = aircraft.departure?.toUpperCase() || ''
  const currentIcao = context.icao.toUpperCase()
  const isArrivingHere = arrivalIcao === currentIcao
  const isDepartingHere = departureIcao === currentIcao

  // Check if on a runway surface (checked BEFORE speed-based ground check)
  // Optimization: check nearest runway first before iterating all runways
  const onRunwaySurface =
    nearestRwy &&
    (isOnRunway(lat, lon, nearestRwy.runway) ||
      context.runways.some((r) => r !== nearestRwy.runway && isOnRunway(lat, lon, r)))

  // === RUNWAY SURFACE PHASES ===
  // Check this FIRST regardless of speed - aircraft on takeoff roll can exceed 80+ kts
  // before liftoff, but they're still on the runway and need proper phase detection
  if (onRunwaySurface && aglFt < GROUND_ALTITUDE_AGL_FT && !isClimbingAfterApproach(aircraft, aglFt)) {
    if (isFloatingAfterApproach(aircraft, aglFt)) return shortFinalOverRunway(nearestRwy)
    // Must be aligned with runway for departure/landing roll, otherwise crossing
    const isAlignedWithRwy = nearestRwy?.isAligned ?? false

    if (!isAlignedWithRwy) {
      // Crossing the runway (not aligned with runway heading)
      return { phase: 'active_taxi', runway: null, runwayDistance: null, nearestRunway: nearestRwy }
    }

    if (speedKts < ROLL_MIN_SPEED_KTS) {
      return { phase: 'lined_up', runway: runwayIdent, runwayDistance: runwayDistanceNm, nearestRunway: nearestRwy }
    }

    // Moving on runway - use acceleration to determine departure vs landing roll
    // Positive acceleration = accelerating = takeoff roll
    // Negative acceleration = decelerating = landing roll
    const accel = aircraft.acceleration // knots per second
    const ACCEL_THRESHOLD = 0.5 // Minimum acceleration to be considered significant

    if (accel > ACCEL_THRESHOLD) {
      // Accelerating on runway - check if this is a go-around (balked landing)
      // If aircraft was recently on approach, this is a rejected landing, not a departure
      if (wasRecentlyOnApproach(aircraft.callsign, aircraft.displayTime)) {
        return { phase: 'go_around', runway: runwayIdent, runwayDistance: runwayDistanceNm, nearestRunway: nearestRwy }
      }
      // Normal departure roll
      return {
        phase: 'departure_roll',
        runway: runwayIdent,
        runwayDistance: runwayDistanceNm,
        nearestRunway: nearestRwy,
      }
    } else if (accel < -ACCEL_THRESHOLD) {
      // Decelerating = landing roll
      return { phase: 'landing_roll', runway: runwayIdent, runwayDistance: runwayDistanceNm, nearestRunway: nearestRwy }
    } else {
      // Acceleration near zero - use speed + flight plan as fallback
      // High speed (>60 kts) on runway is almost certainly a roll, not stopped
      if (speedKts > 60) {
        // At high speed, use flight plan to determine direction
        if (isArrivingHere) {
          return {
            phase: 'landing_roll',
            runway: runwayIdent,
            runwayDistance: runwayDistanceNm,
            nearestRunway: nearestRwy,
          }
        } else {
          return {
            phase: 'departure_roll',
            runway: runwayIdent,
            runwayDistance: runwayDistanceNm,
            nearestRunway: nearestRwy,
          }
        }
      }
      // Lower speed with neutral acceleration - use flight plan
      if (isArrivingHere) {
        return {
          phase: 'landing_roll',
          runway: runwayIdent,
          runwayDistance: runwayDistanceNm,
          nearestRunway: nearestRwy,
        }
      } else if (isDepartingHere) {
        return {
          phase: 'departure_roll',
          runway: runwayIdent,
          runwayDistance: runwayDistanceNm,
          nearestRunway: nearestRwy,
        }
      } else {
        // No clear signal - default to departure (lined up for takeoff)
        return {
          phase: 'departure_roll',
          runway: runwayIdent,
          runwayDistance: runwayDistanceNm,
          nearestRunway: nearestRwy,
        }
      }
    }
  }

  // === OTHER GROUND PHASES (not on runway) ===
  // Use speed < 40 kts as ground indicator for non-runway operations
  // Aircraft rarely taxi faster than 30-40 kts; runway ops handled above
  const isOnGround = aglFt < GROUND_ALTITUDE_AGL_FT && speedKts < 40

  if (isOnGround) {
    // Near runway threshold but not on it
    if (nearestRwy && nearestRwy.distanceFt < HOLDING_SHORT_DISTANCE_FT && speedKts < STOPPED_SPEED_KTS) {
      return {
        phase: 'holding_short',
        runway: runwayIdent,
        runwayDistance: runwayDistanceNm,
        nearestRunway: nearestRwy,
      }
    }

    // Pushback: moving slowly with the track more than 90° from the heading
    if (isPushingBack(speedKts, heading, track)) {
      return { phase: 'pushback', runway: null, runwayDistance: null, nearestRunway: nearestRwy }
    }

    // If moving at all, it's taxi - stopped is the last resort
    if (speedKts > STOPPED_SPEED_KTS) {
      return { phase: 'active_taxi', runway: null, runwayDistance: null, nearestRunway: nearestRwy }
    }

    // Truly stationary - stopped is the fallback when nothing else matches
    return { phase: 'stopped_taxi', runway: null, runwayDistance: null, nearestRunway: nearestRwy }
  }

  // === AIRBORNE PHASES ===
  // Key insight: alignment with runway is the primary discriminator between
  // approach/departure and pattern work. Aircraft in the pattern fly crosswind,
  // downwind (opposite heading), and base (perpendicular) - NOT aligned with runway.

  const isDescending = verticalRateFpm < DESCENDING_THRESHOLD_FPM
  const isClimbing = verticalRateFpm > CLIMBING_THRESHOLD_FPM

  // For approach detection, use TRACK (direction of movement) instead of heading
  // This handles crosswind approaches where aircraft crab into the wind
  // The track shows actual ground path toward the runway
  const alignedRunwayByTrack = findAlignedRunway(lat, lon, track, context.runways, true)
  // For departure detection, use heading (aircraft points in departure direction)
  const alignedRunwayByHeading = findAlignedRunway(lat, lon, heading, context.runways, false)

  // Go-around detection: climbing aggressively near runway, low altitude.
  // Checked before the finals below, because a climbing aircraft over the runway is going around,
  // not on short final. KEY: must have been recently observed on approach (short_final or
  // long_final), which prevents false positives from normal departures.
  if (verticalRateFpm > GO_AROUND_CLIMB_FPM && aglFt < PATTERN_ALTITUDE_FT) {
    const goAroundRunway = alignedRunwayByTrack || nearestRwy
    if (goAroundRunway && goAroundRunway.distanceNm < GO_AROUND_DISTANCE_NM) {
      // Only flag as go-around if we recently saw this aircraft on approach
      if (wasRecentlyOnApproach(aircraft.callsign, aircraft.displayTime)) {
        return {
          phase: 'go_around',
          runway: goAroundRunway.endIdent,
          runwayDistance: goAroundRunway.distanceNm,
          nearestRunway: nearestRwy,
        }
      }
    }
  }

  // Check if aircraft is on approach to any runway: aligned by track, inbound, and no higher than
  // the glidepath to the threshold it is pointing at.
  const onGlidepath =
    alignedRunwayByTrack !== null && isBelowFinalApproachCeiling(altitudeFt, alignedRunwayByTrack, context)

  if (alignedRunwayByTrack?.isInbound && onGlidepath) {
    if (alignedRunwayByTrack.distanceNm < SHORT_FINAL_NM) {
      // Within 2nm and aligned = definitely short final
      return {
        phase: 'short_final',
        runway: alignedRunwayByTrack.endIdent,
        runwayDistance: alignedRunwayByTrack.distanceNm,
        nearestRunway: nearestRwy,
      }
    } else if (alignedRunwayByTrack.distanceNm < LONG_FINAL_NM) {
      // Within 6nm, aligned, inbound = on approach (accept any non-climbing)
      if (!isClimbing) {
        return {
          phase: 'long_final',
          runway: alignedRunwayByTrack.endIdent,
          runwayDistance: alignedRunwayByTrack.distanceNm,
          nearestRunway: nearestRwy,
        }
      }
    }
  }

  // Check if aircraft is departing (climbing + aligned with a runway heading away)
  if (isClimbing && distFromAirportNm < 10) {
    if (alignedRunwayByHeading && !alignedRunwayByHeading.isInbound) {
      // Climbing and aligned with runway heading = departing that runway
      return {
        phase: 'departing_climb',
        runway: alignedRunwayByHeading.endIdent,
        runwayDistance: alignedRunwayByHeading.distanceNm,
        nearestRunway: nearestRwy,
      }
    } else {
      // Climbing but not aligned (turned out) - don't show runway
      return { phase: 'departing_climb', runway: null, runwayDistance: null, nearestRunway: nearestRwy }
    }
  }

  // Check for base-to-final turn (close to runway, heading toward it, descending, no higher than
  // the glidepath). This should be treated as approach, not pattern.
  if (
    nearestRwy &&
    nearestRwy.distanceNm < 2 &&
    nearestRwy.isInbound &&
    isDescending &&
    isBelowFinalApproachCeiling(altitudeFt, nearestRwy, context)
  ) {
    // Close, heading toward runway, descending = on approach even if not perfectly aligned
    return {
      phase: 'long_final',
      runway: nearestRwy.endIdent,
      runwayDistance: nearestRwy.distanceNm,
      nearestRunway: nearestRwy,
    }
  }

  // Pattern work: within pattern airspace, low altitude, NOT on approach
  // Must be: not heading toward any runway AND not climbing
  // AND flight plan suggests local/pattern work:
  //   - Same departure and arrival airport (touch-and-go training)
  //   - No flight plan at all
  //   - Departure from here with no arrival filed
  //   - Neither departure nor arrival filed
  if (distFromAirportNm < PATTERN_DISTANCE_NM && aglFt < PATTERN_ALTITUDE_FT && !isClimbing) {
    // Check if flight plan suggests pattern work
    const isSameDepArr = departureIcao !== '' && departureIcao === arrivalIcao
    const hasNoFlightPlan = departureIcao === '' && arrivalIcao === ''
    const isDepartingHereNoArrival = isDepartingHere && arrivalIcao === ''
    const couldBePatternWork = isSameDepArr || hasNoFlightPlan || isDepartingHereNoArrival

    if (couldBePatternWork) {
      // Check if heading toward any runway threshold (even if not aligned)
      const isApproachingAnyRunway = context.runways.some((rwy) => {
        // Check both ends
        const inboundToLow = isInboundToThreshold(lat, lon, heading, rwy.lowEnd.lat, rwy.lowEnd.lon)
        const inboundToHigh = isInboundToThreshold(lat, lon, heading, rwy.highEnd.lat, rwy.highEnd.lon)
        return inboundToLow || inboundToHigh
      })

      if (!isApproachingAnyRunway) {
        // Not heading toward any runway = pattern work
        return { phase: 'pattern', runway: null, runwayDistance: null, nearestRunway: nearestRwy }
      }
    }
  }

  // Distant arrival (inbound to airport but not yet on approach)
  const bearingToAirport = calculateBearing(lat, lon, context.airportLat, context.airportLon)
  const isHeadingToAirport = Math.abs(headingDifference(heading, bearingToAirport)) < 45
  if (isHeadingToAirport && (isDescending || isArrivingHere)) {
    return { phase: 'distant_arrival', runway: null, runwayDistance: null, nearestRunway: nearestRwy }
  }

  return { phase: 'unknown', runway: null, runwayDistance: null, nearestRunway: nearestRwy }
}

// ============================================================================
// STABILIZED DETECTION FUNCTION (exported)
// ============================================================================

/**
 * Detect the flight phase of an aircraft with stabilization.
 *
 * This is the main entry point for phase detection. It wraps the raw detection
 * with a state machine that:
 * - Applies dwell times to prevent rapid oscillation
 * - Uses hysteresis on thresholds
 * - Computes acceleration from a window of observations (more stable)
 * - Uses multi-signal classification for roll phases
 * - Verifies go-around with trajectory analysis
 *
 * @param aircraft Current interpolated aircraft state
 * @param context Smart sort context (airport info, runways)
 * @param shown The aircraft's shown observations for trajectory analysis (`getShownObservations`; optional)
 * @returns Stabilized phase detection result
 */
export function detectFlightPhase(
  aircraft: InterpolatedAircraftState,
  context: SmartSortContext,
  shown?: AircraftObservation[],
): PhaseDetectionResult {
  // A replay scrubbed back drops the aircraft's phase state; its history goes with it, before detection reads it
  const { now, scrubbedBack } = phaseClock(aircraft.callsign, aircraft.displayTime)
  if (scrubbedBack) phaseHistory.delete(aircraft.callsign)

  // Get raw detection (instantaneous, may oscillate)
  const raw = detectRawFlightPhase(aircraft, context)

  // Apply stabilization (state machine, hysteresis, dwell times)
  const stabilizedPhase = stabilizePhase(aircraft.callsign, raw, aircraft, context, shown, raw.nearestRunway)

  // Record phase for go-around detection history
  recordPhase(aircraft.callsign, stabilizedPhase, now)

  return {
    phase: stabilizedPhase,
    runway: raw.runway,
    runwayDistance: raw.runwayDistance,
  }
}

/**
 * Re-export cleanup functions for use by consumers
 */
export { cleanupStabilizationStates, clearStabilizationStates }
