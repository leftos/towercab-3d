/**
 * Flight Phase Detector
 *
 * Detects the operational phase of flight for tower controller prioritization.
 * Identifies 14 distinct phases from short final to stopped taxi.
 */

import {
  CLIMBING_THRESHOLD_FPM,
  DESCENDING_THRESHOLD_FPM,
  GO_AROUND_CLIMB_FPM,
  GO_AROUND_DISTANCE_NM,
  GROUND_ALTITUDE_AGL_FT,
  HOLDING_SHORT_DISTANCE_FT,
  LEVEL_TOUCHDOWN_MAX_DESCENT_FPM,
  LONG_FINAL_NM,
  METERS_TO_FEET,
  MIN_RUNWAY_LENGTH_FT,
  PATTERN_ALTITUDE_FT,
  PATTERN_DISTANCE_NM,
  ROLL_MIN_SPEED_KTS,
  RUNWAY_ALIGNMENT_DEG,
  RUNWAY_WIDTH_BUFFER_FT,
  SHORT_FINAL_NM,
  STOPPED_SPEED_KTS,
  TOUCHDOWN_AGL_FT,
} from '@/constants/flightPhase'
import { isDrawnOnTerrain } from '@/utils/aircraft/drawnContact'
import { isPushingBack } from '@/utils/aircraft/pushback'
import { fieldElevationFt } from '@/utils/fieldElevation'
import { geoidService } from '../../services/GeoidService'
import type { AircraftObservation } from '../../types/aircraft-timeline'
import type { Runway } from '../../types/airport'
import type { InterpolatedAircraftState } from '../../types/vatsim'
import { calculateBearing, haversineDistanceFt, haversineDistanceNm, headingDifference } from './geoMath'
import {
  cleanupStabilizationStates,
  clearStabilizationStates,
  forgetStabilization,
  isRollPhase,
  phaseClock,
  reportedMotion,
  stabilizePhase,
} from './phaseStabilization'
import type { RunwaySurface } from './runwayStay'
import type { FlightPhase, PhaseDetectionResult, RunwayProximity, SmartSortContext } from './types'

// ============================================================================
// CONSTANTS
// ============================================================================

// How far back the go-around detection looks for an approach phase
const GO_AROUND_HISTORY_MS = 30000
// Finals require the aircraft at or below a 3 deg glidepath to the threshold plus 1000 ft, measured
// above the threshold's elevation: aligned and inbound alone labels an airliner cruising overhead
// as being on final.
const FINAL_APPROACH_GLIDEPATH_DEG = 3
const FINAL_APPROACH_ALTITUDE_MARGIN_FT = 1000
// Acceleration (knots per second) beyond which the raw detector reads a roll as accelerating or slowing
const ROLL_ACCEL_THRESHOLD = 0.5
// Ground speed under which an aircraft low over the field, off the runway, is on the ground
const GROUND_MAX_SPEED_KTS = 40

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
 * Whether an aircraft is on the ground: its source's ground contact says so when the source reports a height above
 * ground (vNAS), its ground flag when the source carries one (RealTraffic), else its contact as drawn (VATSIM).
 */
function isTouchedDown(
  aircraft: InterpolatedAircraftState,
  aglFt: number,
  shown: AircraftObservation[] | undefined,
): boolean {
  return reportedContact(aircraft) ?? hasTouchedDownAsDrawn(aircraft, aglFt, shown)
}

/** What the source itself says of ground contact, or null for one that says nothing (VATSIM) */
function reportedContact(aircraft: InterpolatedAircraftState): boolean | null {
  if (aircraft.heightAboveGround != null) return aircraft.inContact === true
  return aircraft.isOnGround ?? null
}

/** Whether an aircraft over the runway after an approach is still in the air */
function isFloatingAfterApproach(
  aircraft: InterpolatedAircraftState,
  aglFt: number,
  shown: AircraftObservation[] | undefined,
): boolean {
  return !isTouchedDown(aircraft, aglFt, shown) && wasRecentlyOnApproach(aircraft.callsign, aircraft.displayTime)
}

/**
 * Touchdown for a source with neither a height above ground nor a ground flag (VATSIM). An aircraft drawn fully on the
 * terrain is touched down. One whose reports read too high is never drawn there, so one running level, low (the shared
 * contact) and slowing or slow counts too. One already shown rolling is let go later than it was taken, at a drawn
 * TOUCHDOWN_AGL_FT in a climb, so the label does not flicker.
 */
function hasTouchedDownAsDrawn(
  aircraft: InterpolatedAircraftState,
  aglFt: number,
  shown: AircraftObservation[] | undefined,
): boolean {
  if (isDrawnOnTerrain(aircraft.groundBlendWeight)) return true
  const lastPhase = lastRecordedPhase(aircraft.callsign)
  const isShownRolling = lastPhase !== null && isRollPhase(lastPhase)
  if (isShownRolling && aglFt < TOUCHDOWN_AGL_FT) return true
  const verticalRateFpm = aircraft.verticalRate * METERS_TO_FEET
  if (aircraft.inContact !== true || verticalRateFpm > CLIMBING_THRESHOLD_FPM) return false
  return isShownRolling || isRunningLevel(aircraft, shown)
}

/**
 * Whether a low aircraft runs level while slowing or slow, which a low pass at speed does not. Level and slowing are
 * read from the reports the drawn position lies between, because a frame's own rates are not measured on slow frames
 * and fast replay. Without such reports, only a slow aircraft counts, level by the frame's rate.
 */
function isRunningLevel(aircraft: InterpolatedAircraftState, shown: AircraftObservation[] | undefined): boolean {
  const motion = reportedMotion(shown, aircraft.displayTime)
  const isSlow = aircraft.interpolatedGroundspeed < GROUND_MAX_SPEED_KTS
  if (!motion) return isSlow && isShallowOrClimbing(aircraft.verticalRate * METERS_TO_FEET)
  const isSlowingOrSlow = motion.accelerationKtsPerS < -ROLL_ACCEL_THRESHOLD || isSlow
  return isShallowOrClimbing(motion.climbFpm) && isSlowingOrSlow
}

/** Whether a vertical rate (ft/min) is no steeper a descent than a level run allows */
function isShallowOrClimbing(verticalRateFpm: number): boolean {
  return verticalRateFpm > -LEVEL_TOUCHDOWN_MAX_DESCENT_FPM
}

/** Whether an aircraft still in the air over the runway after an approach climbs away (a go-around, read airborne) */
function isClimbingAfterApproach(
  aircraft: InterpolatedAircraftState,
  aglFt: number,
  shown: AircraftObservation[] | undefined,
): boolean {
  const isClimbing = aircraft.verticalRate * METERS_TO_FEET > CLIMBING_THRESHOLD_FPM
  return isClimbing && isFloatingAfterApproach(aircraft, aglFt, shown)
}

/** Short final, for an aircraft still in the air over the runway after an approach */
function shortFinalOverRunway(nearestRwy: RunwayProximity | null): DetectedPhase {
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

/** Forget one aircraft's phases, as when its callsign goes over to another aircraft. */
export function forgetPhases(callsign: string): void {
  phaseHistory.delete(callsign)
  forgetStabilization(callsign)
}

/** The airport the kept phases were detected at, null when none is */
let phaseAirport: string | null = null

/** Drop every kept phase and the airport they were detected at (call when the airport is deselected). */
export function resetPhases(): void {
  phaseAirport = null
  phaseHistory.clear()
  clearStabilizationStates()
}

/** Drop every kept phase when an airport is not the one they were detected at: its runways gave them their meaning. */
export function dropPhasesOfOtherAirport(icao: string): void {
  if (phaseAirport === icao) return
  resetPhases()
  phaseAirport = icao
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
export function isOnRunway(aircraftLat: number, aircraftLon: number, runway: Runway): boolean {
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
 */
function findAlignedRunway(
  aircraftLat: number,
  aircraftLon: number,
  aircraftHeadingOrTrack: number,
  runways: Runway[],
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

/** A raw phase with the runway it was judged against */
interface DetectedPhase extends PhaseDetectionResult {
  nearestRunway: RunwayProximity | null
}

/** What raw detection hands the stabilization; `runwaySurface` is null for an aircraft not on a runway */
interface RawPhaseDetectionResult extends DetectedPhase {
  runwaySurface: RunwaySurface | null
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

/** An aircraft's proximity to the nearest runway and what its flight plan says, read once per detection */
interface RawDetectionInputs {
  aircraft: InterpolatedAircraftState
  context: SmartSortContext
  lat: number
  lon: number
  altitudeFt: number
  aglFt: number
  speedKts: number
  heading: number
  /** Direction of movement */
  track: number
  verticalRateFpm: number
  distFromAirportNm: number
  nearestRwy: RunwayProximity | null
  departureIcao: string
  arrivalIcao: string
  isArrivingHere: boolean
  isDepartingHere: boolean
  /** The aircraft's shown observations (`getShownObservations`), or undefined when the caller has none */
  shown: AircraftObservation[] | undefined
}

/** What only an airborne aircraft is judged by */
interface AirborneInputs {
  isDescending: boolean
  isClimbing: boolean
  alignedByTrack: RunwayProximity | null
  alignedByHeading: RunwayProximity | null
}

/** The flight plan's ICAO codes, uppercased, and whether either end is this airport */
function readFlightPlan(aircraft: InterpolatedAircraftState, context: SmartSortContext) {
  const arrivalIcao = aircraft.arrival?.toUpperCase() || ''
  const departureIcao = aircraft.departure?.toUpperCase() || ''
  const currentIcao = context.icao.toUpperCase()
  return {
    arrivalIcao,
    departureIcao,
    isArrivingHere: arrivalIcao === currentIcao,
    isDepartingHere: departureIcao === currentIcao,
  }
}

function readDetectionInputs(
  aircraft: InterpolatedAircraftState,
  context: SmartSortContext,
  shown: AircraftObservation[] | undefined,
): RawDetectionInputs {
  const lat = aircraft.interpolatedLatitude
  const lon = aircraft.interpolatedLongitude

  // Aircraft altitude is in meters ellipsoidal (WGS84), but airport elevation is in feet MSL.
  // Convert ellipsoidal to MSL before calculating AGL to avoid geoid offset errors.
  // At locations like KSFO (geoid height ≈ -32m), this can be a 100+ ft difference!
  const altitudeMslMeters = geoidService.ellipsoidalToMsl(lat, lon, aircraft.interpolatedAltitude)
  const altitudeFt = altitudeMslMeters * METERS_TO_FEET

  return {
    aircraft,
    context,
    shown,
    lat,
    lon,
    altitudeFt,
    aglFt: altitudeFt - context.airportElevationFt,
    speedKts: aircraft.interpolatedGroundspeed,
    heading: aircraft.interpolatedHeading,
    track: aircraft.track,
    verticalRateFpm: aircraft.verticalRate * METERS_TO_FEET, // m/min to ft/min
    distFromAirportNm: haversineDistanceNm(lat, lon, context.airportLat, context.airportLon),
    nearestRwy: findNearestRunwayThreshold(lat, lon, aircraft.interpolatedHeading, context.runways),
    ...readFlightPlan(aircraft, context),
  }
}

/** A result naming the nearest runway and the distance to it */
function atNearestRunway(inputs: RawDetectionInputs, phase: FlightPhase): DetectedPhase {
  return {
    phase,
    runway: inputs.nearestRwy?.endIdent || null,
    runwayDistance: inputs.nearestRwy?.distanceNm || null,
    nearestRunway: inputs.nearestRwy,
  }
}

/** A result naming no runway */
function withoutRunway(inputs: RawDetectionInputs, phase: FlightPhase): DetectedPhase {
  return { phase, runway: null, runwayDistance: null, nearestRunway: inputs.nearestRwy }
}

/** A result naming the runway end the aircraft is judged against, which may not be the nearest one */
function atRunwayEnd(inputs: RawDetectionInputs, phase: FlightPhase, end: RunwayProximity): DetectedPhase {
  return { phase, runway: end.endIdent, runwayDistance: end.distanceNm, nearestRunway: inputs.nearestRwy }
}

/** Whether the aircraft is over a runway surface, checking the nearest runway before the others */
function isOverRunwaySurface({ lat, lon, nearestRwy, context }: RawDetectionInputs): boolean {
  if (!nearestRwy) return false
  return (
    isOnRunway(lat, lon, nearestRwy.runway) ||
    context.runways.some((r) => r !== nearestRwy.runway && isOnRunway(lat, lon, r))
  )
}

/** Whether the runway surface phases apply: over a runway, low, and not climbing away from an approach */
function isRunwaySurfaceFrame(inputs: RawDetectionInputs): boolean {
  return (
    isOverRunwaySurface(inputs) &&
    inputs.aglFt < GROUND_ALTITUDE_AGL_FT &&
    !isClimbingAfterApproach(inputs.aircraft, inputs.aglFt, inputs.shown)
  )
}

/**
 * The roll an aligned aircraft moving on the runway is in. Acceleration decides; near zero, an aircraft arriving here
 * is landing and any other is departing.
 */
function detectRollPhase({ aircraft, isArrivingHere }: RawDetectionInputs): FlightPhase {
  const accel = aircraft.acceleration // knots per second
  if (accel > ROLL_ACCEL_THRESHOLD) return 'departure_roll'
  if (accel < -ROLL_ACCEL_THRESHOLD) return 'landing_roll'
  return isArrivingHere ? 'landing_roll' : 'departure_roll'
}

function detectRunwaySurfacePhase(inputs: RawDetectionInputs): DetectedPhase {
  // Must be aligned with runway for departure/landing roll, otherwise crossing
  if (!(inputs.nearestRwy?.isAligned ?? false)) return withoutRunway(inputs, 'active_taxi')
  if (inputs.speedKts < ROLL_MIN_SPEED_KTS) return atNearestRunway(inputs, 'lined_up')
  return atNearestRunway(inputs, detectRollPhase(inputs))
}

/** Stopped near a runway threshold but not on the runway */
function isHoldingShort({ nearestRwy, speedKts }: RawDetectionInputs): boolean {
  return nearestRwy !== null && nearestRwy.distanceFt < HOLDING_SHORT_DISTANCE_FT && speedKts < STOPPED_SPEED_KTS
}

/** The phase of an aircraft on the ground off the runway */
function detectGroundPhase(inputs: RawDetectionInputs): DetectedPhase {
  if (isHoldingShort(inputs)) return atNearestRunway(inputs, 'holding_short')
  // Pushback: moving slowly with the track more than 90° from the heading
  if (isPushingBack(inputs.speedKts, inputs.heading, inputs.track)) return withoutRunway(inputs, 'pushback')
  // If moving at all, it's taxi - stopped is the fallback when nothing else matches
  return withoutRunway(inputs, inputs.speedKts > STOPPED_SPEED_KTS ? 'active_taxi' : 'stopped_taxi')
}

function readAirborneInputs({
  lat,
  lon,
  heading,
  track,
  verticalRateFpm,
  context,
}: RawDetectionInputs): AirborneInputs {
  return {
    isDescending: verticalRateFpm < DESCENDING_THRESHOLD_FPM,
    isClimbing: verticalRateFpm > CLIMBING_THRESHOLD_FPM,
    // Approaches align by TRACK: a crosswind approach crabs, and the track shows the ground path toward the runway
    alignedByTrack: findAlignedRunway(lat, lon, track, context.runways),
    // Departures align by heading: the aircraft points in the departure direction
    alignedByHeading: findAlignedRunway(lat, lon, heading, context.runways),
  }
}

/**
 * Climbing aggressively near a runway, low, after an approach (short_final or long_final), which keeps a normal
 * departure from reading as a go-around.
 */
function detectGoAround(inputs: RawDetectionInputs, air: AirborneInputs): DetectedPhase | null {
  if (reportedContact(inputs.aircraft)) return null
  if (!(inputs.verticalRateFpm > GO_AROUND_CLIMB_FPM && inputs.aglFt < PATTERN_ALTITUDE_FT)) return null
  const end = air.alignedByTrack || inputs.nearestRwy
  const { callsign, displayTime } = inputs.aircraft
  if (end && end.distanceNm < GO_AROUND_DISTANCE_NM && wasRecentlyOnApproach(callsign, displayTime)) {
    return atRunwayEnd(inputs, 'go_around', end)
  }
  return null
}

/** On approach: aligned by track, inbound, and no higher than the glidepath to the threshold it points at */
function detectFinal(inputs: RawDetectionInputs, air: AirborneInputs): DetectedPhase | null {
  const end = air.alignedByTrack
  if (!end?.isInbound || !isBelowFinalApproachCeiling(inputs.altitudeFt, end, inputs.context)) return null
  if (end.distanceNm < SHORT_FINAL_NM) return atRunwayEnd(inputs, 'short_final', end)
  // Between short and long final distance, accept any non-climbing aircraft
  if (end.distanceNm < LONG_FINAL_NM && !air.isClimbing) return atRunwayEnd(inputs, 'long_final', end)
  return null
}

/** Climbing near the airport: names the runway only while still aligned with it, heading away */
function detectDepartingClimb(inputs: RawDetectionInputs, air: AirborneInputs): DetectedPhase | null {
  if (!(air.isClimbing && inputs.distFromAirportNm < 10)) return null
  // A height alone does not hold a climbing aircraft down here: off the runway the ground may lie below the field
  if (reportedContact(inputs.aircraft)) return null
  const end = air.alignedByHeading
  if (end && !end.isInbound) return atRunwayEnd(inputs, 'departing_climb', end)
  return withoutRunway(inputs, 'departing_climb')
}

/** A base-to-final turn: close, heading toward the runway and descending is approach even if not yet aligned */
function detectBaseToFinal(inputs: RawDetectionInputs, air: AirborneInputs): DetectedPhase | null {
  const end = inputs.nearestRwy
  if (!end || !air.isDescending) return null
  if (!(end.distanceNm < 2 && end.isInbound)) return null
  if (!isBelowFinalApproachCeiling(inputs.altitudeFt, end, inputs.context)) return null
  return atRunwayEnd(inputs, 'long_final', end)
}

/**
 * Whether the flight plan suggests local or pattern work: the same departure and arrival airport (touch-and-go
 * training), no flight plan, or a departure from here with no arrival filed.
 */
function couldBePatternWork({ departureIcao, arrivalIcao, isDepartingHere }: RawDetectionInputs): boolean {
  const isSameDepArr = departureIcao !== '' && departureIcao === arrivalIcao
  const hasNoFlightPlan = departureIcao === '' && arrivalIcao === ''
  const isDepartingHereNoArrival = isDepartingHere && arrivalIcao === ''
  return isSameDepArr || hasNoFlightPlan || isDepartingHereNoArrival
}

/** Whether the aircraft heads toward either end of any runway, aligned or not */
function isHeadingTowardAnyRunway({ lat, lon, heading, context }: RawDetectionInputs): boolean {
  return context.runways.some(
    (rwy) =>
      isInboundToThreshold(lat, lon, heading, rwy.lowEnd.lat, rwy.lowEnd.lon) ||
      isInboundToThreshold(lat, lon, heading, rwy.highEnd.lat, rwy.highEnd.lon),
  )
}

/** Pattern work: near the airport, low, not climbing, and not heading toward any runway */
function detectPattern(inputs: RawDetectionInputs, air: AirborneInputs): DetectedPhase | null {
  const inPatternAirspace = inputs.distFromAirportNm < PATTERN_DISTANCE_NM && inputs.aglFt < PATTERN_ALTITUDE_FT
  if (!inPatternAirspace || air.isClimbing) return null
  if (!couldBePatternWork(inputs) || isHeadingTowardAnyRunway(inputs)) return null
  return withoutRunway(inputs, 'pattern')
}

/** Inbound to the airport but not yet on approach */
function detectDistantArrival(inputs: RawDetectionInputs, air: AirborneInputs): DetectedPhase | null {
  const { lat, lon, heading, context } = inputs
  const bearingToAirport = calculateBearing(lat, lon, context.airportLat, context.airportLon)
  const isHeadingToAirport = Math.abs(headingDifference(heading, bearingToAirport)) < 45
  if (isHeadingToAirport && (air.isDescending || inputs.isArrivingHere)) return withoutRunway(inputs, 'distant_arrival')
  return null
}

/**
 * The phase of an airborne aircraft. Alignment with a runway separates approach and departure from pattern work: an
 * aircraft in the pattern flies crosswind, downwind and base, none of them aligned. The go-around test comes before
 * the finals, because a climbing aircraft over the runway is going around, not on short final.
 */
function detectAirbornePhase(inputs: RawDetectionInputs): DetectedPhase {
  const air = readAirborneInputs(inputs)
  return (
    detectGoAround(inputs, air) ??
    detectFinal(inputs, air) ??
    detectDepartingClimb(inputs, air) ??
    detectBaseToFinal(inputs, air) ??
    detectPattern(inputs, air) ??
    detectDistantArrival(inputs, air) ??
    withoutRunway(inputs, 'unknown')
  )
}

/**
 * Detect the flight phase of an aircraft (raw, without stabilization).
 * This is the internal detection logic - use detectFlightPhase for stable results.
 */
function detectRawFlightPhase(
  aircraft: InterpolatedAircraftState,
  context: SmartSortContext,
  shown: AircraftObservation[] | undefined,
): RawPhaseDetectionResult {
  const inputs = readDetectionInputs(aircraft, context, shown)
  // Runway surface phases come FIRST regardless of speed - a takeoff roll can exceed 80+ kts before liftoff
  if (isRunwaySurfaceFrame(inputs)) {
    if (isFloatingAfterApproach(aircraft, inputs.aglFt, shown)) {
      return { ...shortFinalOverRunway(inputs.nearestRwy), runwaySurface: null }
    }
    const aligned = inputs.nearestRwy?.isAligned ?? false
    const runwaySurface = { aligned, onGround: isTouchedDown(aircraft, inputs.aglFt, shown) }
    return { ...detectRunwaySurfacePhase(inputs), runwaySurface }
  }
  // Off the runway, a speed under 40 kts is the ground indicator: aircraft rarely taxi faster
  const isOnGround = inputs.aglFt < GROUND_ALTITUDE_AGL_FT && inputs.speedKts < GROUND_MAX_SPEED_KTS
  return { ...(isOnGround ? detectGroundPhase(inputs) : detectAirbornePhase(inputs)), runwaySurface: null }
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
 * - Labels the runway from the aircraft's stay there, or from multi-signal classification for a VATSIM feed
 * - Requires a sustained approach before a go-around
 *
 * @param aircraft Current interpolated aircraft state
 * @param context Smart sort context (airport info, runways)
 * @param shown The aircraft's shown observations its speed is measured over (`getShownObservations`; optional)
 * @returns Stabilized phase detection result
 */
export function detectFlightPhase(
  aircraft: InterpolatedAircraftState,
  context: SmartSortContext,
  shown?: AircraftObservation[],
): PhaseDetectionResult {
  // A replay sought back or on drops the aircraft's phase state; its history goes with it, before detection reads it
  const { now, isRestarted } = phaseClock(aircraft.callsign, aircraft.displayTime)
  if (isRestarted) phaseHistory.delete(aircraft.callsign)

  // Get raw detection (instantaneous, may oscillate)
  const raw = detectRawFlightPhase(aircraft, context, shown)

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
export { cleanupStabilizationStates }
