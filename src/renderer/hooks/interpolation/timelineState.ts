/**
 * Owns the step from the timeline store's result for an aircraft to the state it is drawn in: the rate-limited heading,
 * the smoothed rates and the emulated attitude, with their memory per aircraft and the last frame's time.
 */

import {
  AOA_HIGH_SPEED_THRESHOLD_KNOTS,
  AOA_LOW_SPEED_THRESHOLD_KNOTS,
  AOA_OFFSET_HIGH_SPEED_DEGREES,
  AOA_OFFSET_LOW_SPEED_DEGREES,
  MAX_HEADING_RATE_DEG_PER_SEC_AIR,
  MAX_HEADING_RATE_DEG_PER_SEC_GROUND,
  MAX_PITCH_DEGREES,
  MAX_PITCH_RATE_DEG_PER_SEC,
  MAX_ROLL_DEGREES,
  MAX_ROLL_RATE_DEG_PER_SEC,
  PITCH_RATE_MULTIPLIER,
  ROLL_RATE_MULTIPLIER,
} from '@/constants'
import { updateContact } from '@/hooks/interpolation/groundContact'
import type { TimelineInterpolationResult } from '@/types/aircraft-timeline'
import type { InterpolatedAircraftState } from '@/types/vatsim'
import { angleDifference } from '@/utils/geoMath'

/** Consolidated timeline rate tracking state per aircraft */
interface TimelineRateState {
  prevAltitude: number | null
  prevGroundspeed: number | null
  smoothedVerticalRate: number
  smoothedTurnRate: number
  smoothedAcceleration: number
  prevPitch: number | null
  prevRoll: number | null
  smoothedHeading: number | null // Rate-limited heading; also drives turn-rate calc
}

/** Per aircraft, its rate state */
const sharedTimelineRateStateRef = { current: new Map<string, TimelineRateState>() }

/** Last frame's timestamp (ms) for rate calculations */
const sharedTimelineLastFrameTimeRef = { current: 0 }

// Rate smoothing factor (higher = more smoothing, less responsive)
const RATE_SMOOTHING = 0.15

/**
 * What the stages of one aircraft's conversion hand on to each other. One object, reused for every aircraft and frame;
 * each field is written before it is read.
 */
const motionPass = {
  inContact: null as boolean | null,
  /**
   * On the ground for heading rate, pitch and roll: ground contact when the source reports its height above ground,
   * otherwise the source's ground flag or a groundspeed under 40 kt
   */
  isOnGround: false,
  /** Time since the last frame (ms) */
  frameDelta: 0,
  smoothedHeading: 0,
  /** m/min */
  verticalRate: 0,
  /** deg/sec */
  turnRate: 0,
  /** knots/sec */
  acceleration: 0,
  pitch: 0,
  roll: 0,
}

/** An aircraft's rate state, created on first sight. */
function rateStateFor(callsign: string): TimelineRateState {
  let rateState = sharedTimelineRateStateRef.current.get(callsign)
  if (!rateState) {
    rateState = {
      prevAltitude: null,
      prevGroundspeed: null,
      smoothedVerticalRate: 0,
      smoothedTurnRate: 0,
      smoothedAcceleration: 0,
      prevPitch: null,
      prevRoll: null,
      smoothedHeading: null,
    }
    sharedTimelineRateStateRef.current.set(callsign, rateState)
  }
  return rateState
}

/** Whether a frame time (ms) is one rates are worked out and smoothed over. */
function isRateFrame(frameDelta: number): boolean {
  return frameDelta > 0 && frameDelta < 100
}

/**
 * The reported heading, turned towards no faster than the rate limit, and kept as the aircraft's smoothed heading. It
 * smooths out the noisy yaw of 1 Hz vNAS data and still turns as an aircraft does.
 */
function limitedHeading(
  timeline: TimelineInterpolationResult,
  rateState: TimelineRateState,
  frameDelta: number,
  isOnGround: boolean,
): number {
  let smoothedHeading = timeline.heading

  if (isRateFrame(frameDelta)) {
    const targetHeading = timeline.heading
    const headingBase = rateState.smoothedHeading ?? targetHeading

    // Ground aircraft get a higher rate limit since they can pivot faster during taxi
    const maxHeadingRate = isOnGround ? MAX_HEADING_RATE_DEG_PER_SEC_GROUND : MAX_HEADING_RATE_DEG_PER_SEC_AIR

    const dtSeconds = frameDelta / 1000
    const maxHeadingChange = maxHeadingRate * dtSeconds

    // Calculate heading delta with wraparound handling (shortest path)
    let headingDelta = targetHeading - headingBase
    if (headingDelta > 180) headingDelta -= 360
    if (headingDelta < -180) headingDelta += 360

    // Apply rate limiting
    if (Math.abs(headingDelta) > maxHeadingChange) {
      smoothedHeading = headingBase + Math.sign(headingDelta) * maxHeadingChange
    } else {
      smoothedHeading = targetHeading
    }

    // Normalize to 0-360
    smoothedHeading = ((smoothedHeading % 360) + 360) % 360
  }
  rateState.smoothedHeading = smoothedHeading
  return smoothedHeading
}

/** The smoothed vertical rate (m/min): the source's own when it reports one, else from the change of altitude. */
function verticalRateOf(
  timeline: TimelineInterpolationResult,
  rateState: TimelineRateState,
  frameDelta: number,
): number {
  if (timeline.verticalRate !== null) {
    // Use actual ADS-B vertical rate (in fpm), convert to m/min
    const FEET_TO_METERS = 0.3048
    const adsVerticalRate = timeline.verticalRate * FEET_TO_METERS // fpm to m/min
    // Still apply smoothing to reduce sudden jumps when new observations arrive
    rateState.smoothedVerticalRate += (adsVerticalRate - rateState.smoothedVerticalRate) * 0.3
    return rateState.smoothedVerticalRate
  }
  if (rateState.prevAltitude === null) return 0
  // Fall back to calculating from altitude deltas (VATSIM, vNAS)
  const altitudeChange = timeline.altitude - rateState.prevAltitude // meters
  const rawVerticalRate = (altitudeChange / frameDelta) * 60000 // m/min
  // Smooth the rate to reduce jitter
  rateState.smoothedVerticalRate += (rawVerticalRate - rateState.smoothedVerticalRate) * RATE_SMOOTHING
  return rateState.smoothedVerticalRate
}

/**
 * The smoothed turn rate (deg/sec), from the rate-limited heading so the resulting bank angle stays in lock-step with
 * the visible yaw. The raw heading would jerk the roll on noisy 1 Hz vNAS samples even though the displayed heading is
 * smooth.
 */
function turnRateOf(
  rateState: TimelineRateState,
  prevHeading: number | null,
  smoothedHeading: number,
  frameDelta: number,
): number {
  if (prevHeading === null) return 0
  const headingChange = angleDifference(prevHeading, smoothedHeading)
  const rawTurnRate = (headingChange / frameDelta) * 1000 // deg/sec
  const clampedTurnRate = Math.max(-6, Math.min(6, rawTurnRate))
  rateState.smoothedTurnRate += (clampedTurnRate - rateState.smoothedTurnRate) * RATE_SMOOTHING
  return rateState.smoothedTurnRate
}

/**
 * The smoothed acceleration (knots/sec). Smoothing reduces noise from GPS jitter, especially important for vNAS where
 * groundspeed is calculated from position changes.
 */
function accelerationOf(
  timeline: TimelineInterpolationResult,
  rateState: TimelineRateState,
  frameDelta: number,
): number {
  if (rateState.prevGroundspeed === null) return 0
  const speedChange = timeline.groundspeed - rateState.prevGroundspeed
  const rawAcceleration = (speedChange / frameDelta) * 1000 // knots/sec
  // Clamp to realistic limits (jets rarely exceed 5 kts/s acceleration)
  const clampedAcceleration = Math.max(-10, Math.min(10, rawAcceleration))
  rateState.smoothedAcceleration += (clampedAcceleration - rateState.smoothedAcceleration) * RATE_SMOOTHING
  return rateState.smoothedAcceleration
}

/**
 * Work out this frame's rates into `motionPass`, after its heading, and keep what the next frame's are measured from. A
 * rate is 0 on a frame it cannot be measured on, and the smoothed one stands.
 */
function updateRates(
  timeline: TimelineInterpolationResult,
  rateState: TimelineRateState,
  frameDelta: number,
  prevHeading: number | null,
): void {
  const isMeasured = isRateFrame(frameDelta)
  motionPass.verticalRate = isMeasured ? verticalRateOf(timeline, rateState, frameDelta) : 0
  motionPass.turnRate = isMeasured ? turnRateOf(rateState, prevHeading, motionPass.smoothedHeading, frameDelta) : 0
  motionPass.acceleration = isMeasured ? accelerationOf(timeline, rateState, frameDelta) : 0

  // Store current values for next frame
  rateState.prevAltitude = timeline.altitude
  rateState.prevGroundspeed = timeline.groundspeed
}

/**
 * The angle of attack of an airborne aircraft (degrees), less the faster it flies. Real aircraft fly with positive body
 * pitch even when descending: body pitch = flight path angle + angle of attack. On approach at -700 fpm with an angle of
 * attack of about 5 degrees, body pitch is about 1 degree nose-up.
 */
function angleOfAttackOffset(groundspeed: number): number {
  const speedFraction = Math.min(
    1,
    Math.max(
      0,
      (groundspeed - AOA_LOW_SPEED_THRESHOLD_KNOTS) / (AOA_HIGH_SPEED_THRESHOLD_KNOTS - AOA_LOW_SPEED_THRESHOLD_KNOTS),
    ),
  )
  return AOA_OFFSET_LOW_SPEED_DEGREES + (AOA_OFFSET_HIGH_SPEED_DEGREES - AOA_OFFSET_LOW_SPEED_DEGREES) * speedFraction
}

/** The pitch to head for: the flight path angle from the vertical rate, and in the air the angle of attack. */
function targetPitchOf(groundspeed: number, orientationIntensity: number): number {
  // ~1000 fpm climb = ~5 degrees pitch (standard approximation)
  // verticalRate is in m/min, convert to fpm for calculation
  const fpm = motionPass.verticalRate * 3.28084
  let targetPitch = (fpm / 1000) * PITCH_RATE_MULTIPLIER * orientationIntensity
  if (!motionPass.isOnGround) targetPitch += angleOfAttackOffset(groundspeed) * orientationIntensity
  return Math.max(-MAX_PITCH_DEGREES, Math.min(MAX_PITCH_DEGREES, targetPitch))
}

/** The roll to head for: none on the ground, else the source's own bank angle, else one from the turn rate. */
function targetRollOf(reportedRoll: number | null, orientationIntensity: number): number {
  // Ground aircraft: no roll, only yaw steering
  if (motionPass.isOnGround) return 0
  // The intensity applies to the ADS-B bank angle too, for consistency with the calculated roll
  // Standard rate turn (3 deg/sec) = ~15-20 degrees bank
  const targetRoll =
    reportedRoll !== null
      ? reportedRoll * orientationIntensity
      : motionPass.turnRate * ROLL_RATE_MULTIPLIER * orientationIntensity
  return Math.max(-MAX_ROLL_DEGREES, Math.min(MAX_ROLL_DEGREES, targetRoll))
}

/** The step from an angle towards another, no further than `maxChange`. Not for a heading, which wraps at 360. */
function limitStep(prev: number, target: number, maxChange: number): number {
  const delta = target - prev
  return Math.abs(delta) > maxChange ? prev + Math.sign(delta) * maxChange : target
}

/**
 * Work out this frame's pitch and roll into `motionPass`, after its rates, and keep them for the next frame. With the
 * emulation off and no broadcast attitude both are 0, and what was kept stands.
 */
function updateAttitude(
  timeline: TimelineInterpolationResult,
  rateState: TimelineRateState,
  orientationEnabled: boolean,
  orientationIntensity: number,
): void {
  motionPass.pitch = 0
  motionPass.roll = 0

  // For broadcast source (insets), use pre-interpolated pitch/roll from main app
  // This avoids redundant calculations and ensures visual consistency between viewports
  if (timeline.source === 'broadcast' && timeline.pitch !== null && timeline.roll !== null) {
    motionPass.pitch = timeline.pitch
    motionPass.roll = timeline.roll
  } else if (orientationEnabled) {
    const targetPitch = targetPitchOf(timeline.groundspeed, orientationIntensity)
    const targetRoll = targetRollOf(timeline.roll, orientationIntensity)

    // Apply rate limiting to prevent jerky motion from noisy data
    const dtSeconds = motionPass.frameDelta / 1000
    motionPass.pitch = limitStep(
      rateState.prevPitch ?? targetPitch,
      targetPitch,
      MAX_PITCH_RATE_DEG_PER_SEC * dtSeconds,
    )
    motionPass.roll = limitStep(rateState.prevRoll ?? targetRoll, targetRoll, MAX_ROLL_RATE_DEG_PER_SEC * dtSeconds)
  } else {
    return
  }

  // Store for next frame (after a broadcast attitude too, in case source changes)
  rateState.prevPitch = motionPass.pitch
  rateState.prevRoll = motionPass.roll
}

/** The state an aircraft is drawn in, from its timeline result and `motionPass`. */
function buildState(timeline: TimelineInterpolationResult, now: number, isReplay: boolean): InterpolatedAircraftState {
  // Calculate track from groundTrack or default to heading
  const track = timeline.groundTrack ?? timeline.heading

  // Build the InterpolatedAircraftState
  return {
    // Base AircraftState fields
    callsign: timeline.callsign,
    cid: timeline.cid,
    latitude: timeline.latitude,
    longitude: timeline.longitude,
    altitude: timeline.altitude,
    groundspeed: timeline.groundspeed,
    heading: timeline.heading,
    groundTrack: timeline.groundTrack,
    transponder: timeline.transponder,
    aircraftType: timeline.aircraftType,
    departure: timeline.departure,
    arrival: timeline.arrival,
    timestamp: now,

    // Interpolated values (same as raw for timeline-based, except heading is rate-limited)
    interpolatedLatitude: timeline.latitude,
    interpolatedLongitude: timeline.longitude,
    interpolatedAltitude: timeline.altitude,
    reportedAltitude: timeline.altitude,
    interpolatedHeading: motionPass.smoothedHeading,
    interpolatedGroundspeed: timeline.groundspeed,

    // Orientation
    interpolatedPitch: motionPass.pitch,
    interpolatedRoll: motionPass.roll,

    // Rates
    verticalRate: motionPass.verticalRate,
    turnRate: motionPass.turnRate,
    acceleration: motionPass.acceleration,
    track,

    // Source ground flag (vNAS 50/80 ft flag for labels, ADS-B ground bit); contact comes from the height
    isOnGround: timeline.onGround,
    reportedAirborne: timeline.reportedAirborne,
    heightAboveGround: timeline.heightAboveGround,
    sourceGroundHeight: timeline.sourceGroundHeight,
    sourceGroundIsCurrent: timeline.sourceGroundIsCurrent,
    inContact: motionPass.inContact,
    // Written by the terrain pass each frame
    groundBlendWeight: 0,
    groundBlendDescending: false,
    isReplay,

    isInterpolated: true,

    // Display delay
    displayDelay: timeline.displayDelay,
    displayTime: timeline.displayTime,
  }
}

/**
 * Convert a TimelineInterpolationResult to InterpolatedAircraftState
 * Calculates rates and orientation from frame-to-frame changes
 */
export function timelineToInterpolatedState(
  timeline: TimelineInterpolationResult,
  now: number,
  orientationEnabled: boolean,
  orientationIntensity: number,
  isReplay: boolean,
): InterpolatedAircraftState {
  const { callsign } = timeline
  const rateState = rateStateFor(callsign)

  const lastFrameTime = sharedTimelineLastFrameTimeRef.current
  const inContact = updateContact(callsign, timeline)
  const isOnGround = inContact ?? (timeline.onGround === true || timeline.groundspeed < 40)
  const frameDelta = lastFrameTime > 0 ? now - lastFrameTime : 16.67 // ~60fps default
  motionPass.inContact = inContact
  motionPass.isOnGround = isOnGround
  motionPass.frameDelta = frameDelta

  // The heading comes first so the turn rate can use the smoothed one, and the last one is read before it is replaced
  const prevHeading = rateState.smoothedHeading
  motionPass.smoothedHeading = limitedHeading(timeline, rateState, frameDelta, isOnGround)
  updateRates(timeline, rateState, frameDelta, prevHeading)
  updateAttitude(timeline, rateState, orientationEnabled, orientationIntensity)
  return buildState(timeline, now, isReplay)
}

/** Set the frame time the next frame's rates are measured from (ms). */
export function setTimelineFrameTime(now: number): void {
  sharedTimelineLastFrameTimeRef.current = now
}

/** Drop an aircraft's rate state. */
export function forgetTimelineRates(callsign: string): void {
  sharedTimelineRateStateRef.current.delete(callsign)
}

/** Drop every aircraft's rate state. */
export function clearTimelineRates(): void {
  sharedTimelineRateStateRef.current.clear()
}
