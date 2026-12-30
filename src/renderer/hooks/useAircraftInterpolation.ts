import { useEffect, useState } from 'react'
import {
  AOA_HIGH_SPEED_THRESHOLD_KNOTS,
  AOA_LOW_SPEED_THRESHOLD_KNOTS,
  AOA_OFFSET_HIGH_SPEED_DEGREES,
  AOA_OFFSET_LOW_SPEED_DEGREES,
  DEPARTURE_BLEND_END_AGL,
  DEPARTURE_BLEND_START_AGL,
  DROP_CONTACT_EASE_MS,
  DROP_CONTACT_EXIT_HEIGHT_METERS,
  DROP_CONTACT_REST_DROP_HEIGHT_METERS,
  DROP_CONTACT_SEEK_MS,
  FALLBACK_FLARE_PITCH_DEGREES,
  FLARE_START_ALTITUDE_METERS,
  GROUND_AIRCRAFT_TERRAIN_OFFSET,
  HEIGHT_TRANSITION_LERP_FACTOR,
  LANDING_BLEND_DESCENT_RATE,
  LANDING_BLEND_END_AGL,
  LANDING_BLEND_START_AGL,
  MAX_HEADING_RATE_DEG_PER_SEC_AIR,
  MAX_HEADING_RATE_DEG_PER_SEC_GROUND,
  MAX_PITCH_DEGREES,
  MAX_PITCH_RATE_DEG_PER_SEC,
  MAX_ROLL_DEGREES,
  MAX_ROLL_RATE_DEG_PER_SEC,
  NOSEWHEEL_LOWERING_LERP_FACTOR,
  PITCH_RATE_MULTIPLIER,
  RESTING_HEIGHT_EASE_MS,
  ROLL_RATE_MULTIPLIER,
  TERRAIN_SMOOTHING_LERP_FACTOR,
} from '@/constants'
import { clearContactHolds, forgetContactHold } from '@/hooks/interpolation/contactHold'
import {
  type HeightPass,
  type HoverDrawing,
  type RestOffset,
  sharedContactStateRef,
  sharedHeightPass,
  sharedInterpolatedStates,
  sharedRestOffsetStateRef,
  sharedTerrainStateRef,
  type TerrainCorrectionState,
} from '@/hooks/interpolation/frameState'
import { updateContact } from '@/hooks/interpolation/groundContact'
import { forgetHoverState, noteOtherTraffic, sharedHoverStateRef } from '@/hooks/interpolation/hoverState'
import { clearLaneB, forgetLaneB, provisionalRestFor } from '@/hooks/interpolation/laneB'
import { clearTypeRests, confirmedRestingHeight, forgetTypeRest } from '@/hooks/interpolation/typeRest'
import { useAircraftTimelineStore } from '@/stores/aircraftTimelineStore'
import { isLoneMovingReport } from '@/stores/recordedObservations'
import type { DrawRange, TimelineInterpolationResult } from '@/types/aircraft-timeline'
import { hoverHeightShare } from '@/utils/aircraft/hoverContact'
import { raisedRestShare } from '@/utils/aircraft/raisedRest'
import {
  clearRaisedRest,
  clearRaisedRests,
  heightOverRest,
  isHoveringType,
  raisedRestFor,
} from '@/utils/aircraft/restingHeight'
import { TERRAIN_RESAMPLE_DISTANCE_METERS } from '@/utils/aircraft/terrainSampling'
import { nmToMeters } from '@/utils/coordinates'
import { noteInterpolationWork } from '@/utils/interpolationWork'
import { geoidService } from '../services/GeoidService'
import { useSettingsStore } from '../stores/settingsStore'
import { useVatsimStore } from '../stores/vatsimStore'
import { useViewportStore } from '../stores/viewportStore'
import type { InterpolatedAircraftState } from '../types/vatsim'
import { angleDifference, calculateDistanceNM, calculateFlarePitch } from '../utils/geoMath'
import { performanceMonitor } from '../utils/performanceMonitor'
import { getAircraftDataSource } from './useAircraftDataSource'
import type { TerrainData } from './useGroundAircraftTerrain'

// SINGLETON: Shared animation loop
// This ensures only ONE interpolation loop runs, even if hook is called multiple times
let animationLoopRunning = false
let animationFrameId: number | null = null
let hookInstanceCount = 0

// Shared state for animation loop (accessed by singleton loop)
const sharedOrientationEnabledRef = { current: true }
const sharedOrientationIntensityRef = { current: 1.0 }
const sharedLastInterpolationTimeRef = { current: 0 }
const sharedLastAircraftCountRef = { current: 0 }

// Shared state for terrain correction (injected from rendering layer)
const sharedGroundAircraftTerrainRef = { current: new Map<string, TerrainData>() }
// Note: groundElevationMeters is in MSL for fallback when no terrain sample available
// It will be converted to ellipsoidal using the aircraft's position
const sharedGroundElevationMetersRef = { current: 0 }

// Shared state for distance filtering (only interpolate aircraft in range)
// Reference position comes from vatsimStore (set when airport is selected)
// Distance radius comes from settingsStore.memory.aircraftDataRadiusNM
const sharedReferencePositionRef = { current: null as { latitude: number; longitude: number } | null }
const sharedAircraftDataRadiusNMRef = { current: 250 } // Default, updated from settings

// ============================================================================
// CONSOLIDATED STATE OBJECTS
// ============================================================================
// Consolidate related Maps into single Maps with combined state objects
// This reduces memory overhead and simplifies cleanup

/** Consolidated nosewheel transition state per aircraft */
interface NosewheelState {
  transition: { sourcePitch: number; progress: number } | null
  wasInFlare: boolean
  lastFlarePitch: number | null
  groundCommitted: boolean // Prevents flare re-engagement after touchdown
}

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

// Consolidated state Maps
const sharedNosewheelStateRef = { current: new Map<string, NosewheelState>() }
const sharedTimelineRateStateRef = { current: new Map<string, TimelineRateState>() }
/**
 * The share of a provisional resting height taken off the drawn height at a raw height above ground: all of it up to
 * DROP_CONTACT_EXIT_HEIGHT_METERS, none from DROP_CONTACT_REST_DROP_HEIGHT_METERS, linear between.
 */
function provisionalRestShare(height: number): number {
  const span = DROP_CONTACT_REST_DROP_HEIGHT_METERS - DROP_CONTACT_EXIT_HEIGHT_METERS
  return Math.min(1, Math.max(0, (DROP_CONTACT_REST_DROP_HEIGHT_METERS - height) / span))
}

/**
 * The next progress of a height transition: a smoothstep over DROP_CONTACT_EASE_MS of display time from its start for
 * a change of contact without a resting height or into contact over a raised rest, else HEIGHT_TRANSITION_LERP_FACTOR
 * more than the last frame's (~15 frames, ~0.25 s at 60 fps). Exported for tests.
 */
export function transitionProgress(
  transition: { progress: number; easeStartedAt: number | null },
  displayTime: number,
): number {
  if (transition.easeStartedAt === null) return Math.min(1.0, transition.progress + HEIGHT_TRANSITION_LERP_FACTOR)
  const elapsed = Math.min(1, Math.max(0, (displayTime - transition.easeStartedAt) / DROP_CONTACT_EASE_MS))
  return elapsed * elapsed * (3 - 2 * elapsed)
}

/**
 * Whether a change of contact moves the aircraft by an unknown height, so it eases over DROP_CONTACT_EASE_MS of display
 * time rather than a few frames: into contact over a raised rest, or either way while the aircraft has neither that nor
 * a resting height of its own or a confirmed one of its type.
 */
function easesContactChange(callsign: string, entry: InterpolatedAircraftState, clamped: boolean): boolean {
  if (entry.heightAboveGround === null || entry.inContact !== clamped) return false
  if (raisedRestFor(callsign) !== null) return clamped
  return confirmedRestingHeight(callsign, entry.aircraftType) === null
}

/** The share an offset takes off at a raw height above ground (`RestOffset`). */
function restOffsetShare(offset: RestOffset, height: number): number {
  if (offset.raised !== undefined) return raisedRestShare(height, offset.raised)
  return offset.fades ? provisionalRestShare(height) : 1
}

/** What an offset takes off (m) at a share of it (`RestOffset`). */
function takenOff({ rest, raised }: RestOffset, share: number): number {
  return raised === undefined ? rest * share : rest + (raised - rest) * share
}

/** Whether two offsets take off something else at the same height. */
function isOtherRestOffset(a: RestOffset, b: RestOffset): boolean {
  return a.rest !== b.rest || a.fades !== b.fades || a.raised !== b.raised
}

/**
 * What is taken off an aircraft's drawn reported height this frame, before any ease: `share` of `rest`. When the source
 * reports a height above ground, all of its resting height: its own, else its type's once its own samples confirm it
 * (`confirmedRestingHeight`), else lane B's provisional resting height, its share fading with the raw height
 * (`provisionalRestShare`), else 0; without that height, 0. While the aircraft has a raised rest, the learned one (0
 * without) and `share` of what the raised one is over it (`raisedRestShare`). Exported for tests.
 */
export function restOffsetTarget(
  callsign: string,
  entry: Pick<InterpolatedAircraftState, 'heightAboveGround' | 'aircraftType'>,
): RestOffset {
  const height = entry.heightAboveGround
  if (height === null) return { rest: 0, fades: false, share: 1 }
  const learned = confirmedRestingHeight(callsign, entry.aircraftType)
  const raised = raisedRestFor(callsign)?.meters
  if (raised !== undefined) return { rest: learned ?? 0, fades: false, share: raisedRestShare(height, raised), raised }
  if (learned !== null) return { rest: learned, fades: false, share: 1 }
  return { rest: provisionalRestFor(callsign) ?? 0, fades: true, share: provisionalRestShare(height) }
}

/**
 * How far below its reported height an aircraft is drawn out of contact (m): `restOffsetTarget`'s offset, so the
 * provisional resting height's share fades from DROP_CONTACT_EXIT_HEIGHT_METERS to
 * DROP_CONTACT_REST_DROP_HEIGHT_METERS with no ease, as a raised one's excess does. A discrete change for an aircraft
 * already drawn (a resting height learned, a provisional or raised one taken or dropped, a switch to a source without
 * height) eases linearly over RESTING_HEIGHT_EASE_MS of frame time from what the old resting height takes off on that
 * frame (its share at that frame's raw height, the last frame's without one), so the drawn height never jumps, and a
 * change where both take off the same, as a provisional one dropped where its share is 0, moves nothing. Frame time
 * going back holds the ease where it is. A seek (`contactHoldAt`) or a playback mode change restarts the offset as at
 * first sight.
 */
function drawnRestOffset(callsign: string, entry: InterpolatedAircraftState, now: number): number {
  const next = restOffsetTarget(callsign, entry)
  const state = sharedRestOffsetStateRef.current.get(callsign)
  if (!state) {
    sharedRestOffsetStateRef.current.set(callsign, {
      ...next,
      residual: 0,
      progress: 1,
      lastFrameTime: now,
      hover: null,
    })
    return takenOff(next, next.share)
  }
  state.progress = Math.min(1, state.progress + Math.max(0, now - state.lastFrameTime) / RESTING_HEIGHT_EASE_MS)
  state.lastFrameTime = now
  const taken = takenOff(next, next.share)
  if (isOtherRestOffset(next, state)) {
    const height = entry.heightAboveGround
    const oldTaken = takenOff(state, height === null ? state.share : restOffsetShare(state, height))
    state.residual = oldTaken + state.residual * (1 - state.progress) - taken
    state.progress = 0
    state.rest = next.rest
    state.fades = next.fades
    state.raised = next.raised
  }
  state.share = next.share
  state.hover = null
  return taken + state.residual * (1 - state.progress)
}

/**
 * What a hovering type's offset is worked out from this frame: the resting height its samples gave (0 before), the height
 * above ground drawn, and the sampled terrain, smoothed as the terrain clamp smooths it.
 */
function hoverDrawingAt(
  callsign: string,
  last: HoverDrawing | null,
  height: number,
  sampledTerrain: number | undefined,
): HoverDrawing {
  const state = sharedHoverStateRef.current.get(callsign)
  const rest = state?.contact?.rest ?? 0
  const pastSamples = state?.pastSamples ?? false
  if (sampledTerrain === undefined) return { rest, height, pastSamples, ground: null }
  // Past the samples the terrain moves by whole samples and is eased to (`isOtherHoverDrawing`), not smoothed
  const isSmoothed = last !== null && !last.pastSamples && !pastSamples
  const from = (isSmoothed ? last.ground : null) ?? sampledTerrain
  return { rest, height, pastSamples, ground: from + (sampledTerrain - from) * TERRAIN_SMOOTHING_LERP_FACTOR }
}

/** Past the samples, a drawn height that moves more than this in a frame (5 ft) is a step: an estimate */
const HOVER_HEIGHT_STEP_METERS = 5 * 0.3048

/**
 * Whether a hovering type's offset moves by a step: another resting height, a terrain sample come or gone, or display
 * time past the newest sample with a height on one frame and not on the other. Past it the terrain is the newest sample's
 * as it is (`terrainSampleFor`), so each one that differs is a step too, and so is a drawn height that moves more than
 * HOVER_HEIGHT_STEP_METERS, as when VATSIM's altitude is first read.
 */
function isOtherHoverDrawing(a: HoverDrawing | null, b: HoverDrawing): boolean {
  if (a === null || a.rest !== b.rest) return true
  return (
    a.pastSamples !== b.pastSamples ||
    (b.pastSamples && (a.ground !== b.ground || Math.abs(b.height - a.height) > HOVER_HEIGHT_STEP_METERS)) ||
    (a.ground === null) !== (b.ground === null)
  )
}

/**
 * How far below its reported altitude a hovering type is drawn out of contact (m), so that low down it sits at its
 * height above ground less its resting height over the drawn terrain, however far off the reported altitude is. That
 * fades to the reported altitude with the height (`hoverHeightShare`). Without a terrain sample the resting height is
 * taken off in its place. A step (`isOtherHoverDrawing`) eases over DROP_CONTACT_EASE_MS of frame time.
 */
function hoverRestOffset(
  callsign: string,
  entry: InterpolatedAircraftState,
  now: number,
  sampledTerrain: number | undefined,
): number {
  const state = sharedRestOffsetStateRef.current.get(callsign)
  const height = entry.heightAboveGround ?? 0
  const hover = hoverDrawingAt(callsign, state?.hover ?? null, height, sampledTerrain)
  const drawnHeight =
    hover.ground === null ? entry.interpolatedAltitude - hover.rest : hover.ground + height - hover.rest
  const rest = (entry.interpolatedAltitude - drawnHeight) * hoverHeightShare(height)
  const next = { rest, fades: false, share: 1, lastFrameTime: now, hover }
  if (!state) {
    sharedRestOffsetStateRef.current.set(callsign, { ...next, residual: 0, progress: 1 })
    return rest
  }
  let { residual } = state
  let progress = Math.min(1, state.progress + Math.max(0, now - state.lastFrameTime) / DROP_CONTACT_EASE_MS)
  if (isOtherHoverDrawing(state.hover, hover)) {
    residual = takenOff(state, state.share) + residual * (1 - progress) - rest
    progress = 0
  }
  sharedRestOffsetStateRef.current.set(callsign, { ...next, residual, progress })
  return rest + residual * (1 - progress)
}

/** What is taken off an aircraft's reported altitude out of contact (m): `hoverRestOffset` or `drawnRestOffset`. */
function reportedOffset(
  callsign: string,
  entry: InterpolatedAircraftState,
  now: number,
  sampledTerrain: number | undefined,
): number {
  return entry.heightAboveGround !== null && isHoveringType(entry.aircraftType)
    ? hoverRestOffset(callsign, entry, now, sampledTerrain)
    : drawnRestOffset(callsign, entry, now)
}

/** Whether an aircraft is drawn within the distance its terrain is not sampled again over of a place. */
function isNearTerrainOf(entry: InterpolatedAircraftState, place: { latitude: number; longitude: number }): boolean {
  const { interpolatedLatitude, interpolatedLongitude } = entry
  const movedNM = calculateDistanceNM(place.latitude, place.longitude, interpolatedLatitude, interpolatedLongitude)
  return nmToMeters(movedNM) <= TERRAIN_RESAMPLE_DISTANCE_METERS
}

/** The terrain sample a hovering type in the air takes among its samples: see `terrainSampleFor`. */
function pairedSampleFor(
  entry: InterpolatedAircraftState,
  sample: TerrainData,
  sourceGroundHeight: number,
): TerrainData | undefined {
  const { paired } = sample
  if (paired === null) return isNearTerrainOf(entry, sample) ? sample : undefined
  if (!entry.sourceGroundIsCurrent) return sample
  if (isNearTerrainOf(entry, paired)) return { ...sample, height: paired.height }
  return { ...sample, height: paired.height + sourceGroundHeight - paired.sourceGroundHeight }
}

/**
 * The terrain an aircraft is drawn over, or undefined without a sample. A hovering type out of contact is drawn at its
 * height over it, so it takes its newest paired sample, moved along to where the aircraft is now by what the ground under
 * it rose in the source's own world: a late sample then hides no hill. Near where that was taken it stands as it is: the
 * source's ground jitters by about half a foot (0.46 ft at the 90th percentile, measured on standing fixed-wing
 * aircraft). With no paired sample, one taken elsewhere may lie under a hill, so only one from here is used.
 *
 * Past the newest sample with a height the source's ground stands still while the aircraft is drawn moving on, so there
 * it takes its newest terrain sample, paired or not, as it is. With a paired one it does so too while it is drawn away
 * from where the source reads the ground (`sourceGroundIsCurrent`), as on its way back from a dropout.
 */
function terrainSampleFor(entry: InterpolatedAircraftState): TerrainData | undefined {
  const sample = sharedGroundAircraftTerrainRef.current.get(entry.callsign)
  if (sample === undefined || entry.heightAboveGround === null || entry.inContact === true) return sample
  if (entry.sourceGroundHeight === null) return sample
  if (sharedHoverStateRef.current.get(entry.callsign)?.pastSamples) return sample
  return pairedSampleFor(entry, sample, entry.sourceGroundHeight)
}

/** Whether an aircraft is first drawn on the terrain with no ease onto it: a hovering type in contact. */
function startsClamped(entry: InterpolatedAircraftState): boolean {
  return entry.inContact === true && isHoveringType(entry.aircraftType)
}

/**
 * Whether an aircraft is on the ground because it is under 5 kt: any but one of a hovering type whose height above
 * ground says it is out of contact.
 */
function isSlowOnGround(entry: InterpolatedAircraftState): boolean {
  if (entry.interpolatedGroundspeed >= 5) return false
  return entry.heightAboveGround === null || entry.inContact === true || !isHoveringType(entry.aircraftType)
}

/**
 * Height above ground for the flare from a source that reports one: over the height the aircraft rests at (its raised
 * rest, else its own resting height, else its type's; never below 0) once there is one, the raw height until then.
 */
function flareHeightAboveGround(callsign: string, aircraftType: string | null, heightAboveGround: number): number {
  // The flare takes the type's resting height before the aircraft's own samples confirm it (owner ruling, TC3D-397)
  const overRest = heightOverRest(callsign, aircraftType, heightAboveGround)
  return overRest === null ? heightAboveGround : Math.max(0, overRest)
}

// ============================================================================
// TIMELINE FRAME TIMING
// ============================================================================
/** Last frame's timestamp (ms) for rate calculations */
const sharedTimelineLastFrameTimeRef = { current: 0 }

/** Track playback mode to detect mode changes */
const sharedLastPlaybackModeRef = { current: 'live' as string }

/** The live timelines as the last frame found them, when it was a buffer replay's; null after any other frame */
const sharedReplayTimelinesRef: { current: { has(callsign: string): boolean } | null } = { current: null }

// Store subscribers for triggering re-renders
const subscribers = new Set<() => void>()

// Rate smoothing factor (higher = more smoothing, less responsive)
const RATE_SMOOTHING = 0.15

/**
 * Convert a TimelineInterpolationResult to InterpolatedAircraftState
 * Calculates rates and orientation from frame-to-frame changes
 */
function timelineToInterpolatedState(
  timeline: TimelineInterpolationResult,
  now: number,
  orientationEnabled: boolean,
  orientationIntensity: number,
  isReplay: boolean,
): InterpolatedAircraftState {
  const callsign = timeline.callsign

  // Get or create consolidated rate state for this aircraft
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

  const lastFrameTime = sharedTimelineLastFrameTimeRef.current
  const inContact = updateContact(callsign, timeline)
  // On the ground for heading rate, pitch and roll: ground contact when the source reports its height above
  // ground, otherwise the source's ground flag or a groundspeed under 40 kt
  const isOnGround = inContact ?? (timeline.onGround === true || timeline.groundspeed < 40)

  // Calculate frame delta (ms)
  const frameDelta = lastFrameTime > 0 ? now - lastFrameTime : 16.67 // ~60fps default

  // ============================================================================
  // HEADING RATE LIMITING (computed first so turn-rate can use the smoothed value)
  // ============================================================================
  // Apply rate limiting to heading to smooth out noisy yaw from 1Hz vNAS data.
  // This prevents jerky heading changes while preserving realistic turn behavior.
  // Ground aircraft get higher rate limit since they can pivot faster during taxi.

  const prevSmoothedHeading = rateState.smoothedHeading
  let smoothedHeading = timeline.heading

  if (frameDelta > 0 && frameDelta < 100) {
    const targetHeading = timeline.heading
    const headingBase = prevSmoothedHeading ?? targetHeading

    // Determine rate limit based on ground/air state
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

  // Calculate rates from frame-to-frame changes
  let verticalRate = 0 // m/min
  let turnRate = 0 // deg/sec
  let acceleration = 0 // knots/sec

  if (frameDelta > 0 && frameDelta < 100) {
    // Only calculate if reasonable frame time
    // Vertical rate: prefer actual ADS-B baro_rate when available
    if (timeline.verticalRate !== null) {
      // Use actual ADS-B vertical rate (in fpm), convert to m/min
      const FEET_TO_METERS = 0.3048
      const adsVerticalRate = timeline.verticalRate * FEET_TO_METERS // fpm to m/min
      // Still apply smoothing to reduce sudden jumps when new observations arrive
      verticalRate = rateState.smoothedVerticalRate + (adsVerticalRate - rateState.smoothedVerticalRate) * 0.3
      rateState.smoothedVerticalRate = verticalRate
    } else if (rateState.prevAltitude !== null) {
      // Fall back to calculating from altitude deltas (VATSIM, vNAS)
      const altitudeChange = timeline.altitude - rateState.prevAltitude // meters
      const rawVerticalRate = (altitudeChange / frameDelta) * 60000 // m/min
      // Smooth the rate to reduce jitter
      verticalRate =
        rateState.smoothedVerticalRate + (rawVerticalRate - rateState.smoothedVerticalRate) * RATE_SMOOTHING
      rateState.smoothedVerticalRate = verticalRate
    }

    // Turn rate: derive from the rate-limited heading we just computed so the
    // resulting bank angle stays in lock-step with the visible yaw. Using the
    // raw timeline.heading here would jerk the roll on noisy 1Hz vNAS samples
    // even though the displayed heading is smooth.
    if (prevSmoothedHeading !== null) {
      const headingChange = angleDifference(prevSmoothedHeading, smoothedHeading)
      const rawTurnRate = (headingChange / frameDelta) * 1000 // deg/sec
      const clampedTurnRate = Math.max(-6, Math.min(6, rawTurnRate))
      turnRate = rateState.smoothedTurnRate + (clampedTurnRate - rateState.smoothedTurnRate) * RATE_SMOOTHING
      rateState.smoothedTurnRate = turnRate
    }

    // Acceleration: groundspeed change per second
    // Apply smoothing to reduce noise from GPS jitter, especially important for
    // vNAS where groundspeed is calculated from position changes
    if (rateState.prevGroundspeed !== null) {
      const speedChange = timeline.groundspeed - rateState.prevGroundspeed
      const rawAcceleration = (speedChange / frameDelta) * 1000 // knots/sec
      // Clamp to realistic limits (jets rarely exceed 5 kts/s acceleration)
      const clampedAcceleration = Math.max(-10, Math.min(10, rawAcceleration))
      acceleration =
        rateState.smoothedAcceleration + (clampedAcceleration - rateState.smoothedAcceleration) * RATE_SMOOTHING
      rateState.smoothedAcceleration = acceleration
    }
  }

  // Store current values for next frame
  rateState.prevAltitude = timeline.altitude
  rateState.prevGroundspeed = timeline.groundspeed

  // Calculate pitch and roll from rates (orientation emulation)
  let pitch = 0
  let roll = 0

  // For broadcast source (insets), use pre-interpolated pitch/roll from main app
  // This avoids redundant calculations and ensures visual consistency between viewports
  if (timeline.source === 'broadcast' && timeline.pitch !== null && timeline.roll !== null) {
    pitch = timeline.pitch
    roll = timeline.roll
    // Store for next frame (in case source changes)
    rateState.prevPitch = pitch
    rateState.prevRoll = roll
  } else if (orientationEnabled) {
    // Pitch from vertical rate (flight path angle)
    // ~1000 fpm climb = ~5 degrees pitch (standard approximation)
    // verticalRate is in m/min, convert to fpm for calculation
    const fpm = verticalRate * 3.28084
    let targetPitch = (fpm / 1000) * PITCH_RATE_MULTIPLIER * orientationIntensity

    // Add angle-of-attack offset for airborne aircraft
    // Real aircraft fly with positive body pitch even when descending:
    // body pitch = flight path angle + angle of attack
    // On approach at -700 fpm with AoA ~5°, body pitch is ~+1° nose-up (realistic)
    if (!isOnGround) {
      const speedFraction = Math.min(
        1,
        Math.max(
          0,
          (timeline.groundspeed - AOA_LOW_SPEED_THRESHOLD_KNOTS) /
            (AOA_HIGH_SPEED_THRESHOLD_KNOTS - AOA_LOW_SPEED_THRESHOLD_KNOTS),
        ),
      )
      const aoaOffset =
        AOA_OFFSET_LOW_SPEED_DEGREES + (AOA_OFFSET_HIGH_SPEED_DEGREES - AOA_OFFSET_LOW_SPEED_DEGREES) * speedFraction
      targetPitch += aoaOffset * orientationIntensity
    }

    targetPitch = Math.max(-MAX_PITCH_DEGREES, Math.min(MAX_PITCH_DEGREES, targetPitch))
    let targetRoll: number
    if (isOnGround) {
      // Ground aircraft: no roll, only yaw steering
      targetRoll = 0
    } else if (timeline.roll !== null) {
      // Use actual ADS-B bank angle (apply intensity for consistency with calculated roll)
      targetRoll = timeline.roll * orientationIntensity
      targetRoll = Math.max(-MAX_ROLL_DEGREES, Math.min(MAX_ROLL_DEGREES, targetRoll))
    } else {
      // Calculate from turn rate
      // Standard rate turn (3 deg/sec) = ~15-20 degrees bank
      targetRoll = turnRate * ROLL_RATE_MULTIPLIER * orientationIntensity
      targetRoll = Math.max(-MAX_ROLL_DEGREES, Math.min(MAX_ROLL_DEGREES, targetRoll))
    }

    // Apply rate limiting to prevent jerky motion from noisy data
    const prevPitch = rateState.prevPitch ?? targetPitch
    const prevRoll = rateState.prevRoll ?? targetRoll
    const dtSeconds = frameDelta / 1000

    // Limit pitch rate of change
    const maxPitchChange = MAX_PITCH_RATE_DEG_PER_SEC * dtSeconds
    const pitchDelta = targetPitch - prevPitch
    if (Math.abs(pitchDelta) > maxPitchChange) {
      pitch = prevPitch + Math.sign(pitchDelta) * maxPitchChange
    } else {
      pitch = targetPitch
    }

    // Limit roll rate of change
    const maxRollChange = MAX_ROLL_RATE_DEG_PER_SEC * dtSeconds
    const rollDelta = targetRoll - prevRoll
    if (Math.abs(rollDelta) > maxRollChange) {
      roll = prevRoll + Math.sign(rollDelta) * maxRollChange
    } else {
      roll = targetRoll
    }

    // Store for next frame
    rateState.prevPitch = pitch
    rateState.prevRoll = roll
  }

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
    interpolatedHeading: smoothedHeading,
    interpolatedGroundspeed: timeline.groundspeed,

    // Orientation
    interpolatedPitch: pitch,
    interpolatedRoll: roll,

    // Rates
    verticalRate,
    turnRate,
    acceleration,
    track,

    // Source ground flag (vNAS 50/80 ft flag for labels, ADS-B ground bit); contact comes from the height
    isOnGround: timeline.onGround,
    reportedAirborne: timeline.reportedAirborne,
    heightAboveGround: timeline.heightAboveGround,
    sourceGroundHeight: timeline.sourceGroundHeight,
    sourceGroundIsCurrent: timeline.sourceGroundIsCurrent,
    inContact,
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

// Singleton animation loop function
function updateInterpolation() {
  const start = performance.now()
  try {
    runInterpolationFrame()
  } catch (error) {
    // Don't let a single bad frame kill the singleton loop for the whole app.
    // Without this, any throw inside the body permanently stops aircraft updates.
    console.error('[Interpolation] Frame failed, continuing loop:', error)
  } finally {
    noteInterpolationWork(performance.now() - start)
    animationFrameId = requestAnimationFrame(updateInterpolation)
  }
}

/**
 * The range this window draws aircraft in: the data radius around the reference position, and at any distance every
 * aircraft a viewport follows (the main window's viewports include the insets'). Null while no reference is set.
 */
function currentDrawRange(): DrawRange | null {
  const reference = sharedReferencePositionRef.current
  if (!reference) return null
  const keepCallsigns = new Set<string>()
  for (const { cameraState } of useViewportStore.getState().viewports) {
    if (cameraState.followingCallsign) keepCallsigns.add(cameraState.followingCallsign)
  }
  const { latitude, longitude } = reference
  return { latitude, longitude, radiusNM: sharedAircraftDataRadiusNMRef.current, keepCallsigns }
}

/** Whether an aircraft's drawn position is beyond the exact radius and no viewport follows it. */
function isOutsideDrawRadius(state: TimelineInterpolationResult, range: DrawRange): boolean {
  if (range.keepCallsigns.has(state.callsign)) return false
  return calculateDistanceNM(range.latitude, range.longitude, state.latitude, state.longitude) > range.radiusNM
}

/**
 * On the first frame after a buffer replay, take out the aircraft that had no live timeline during it: the replay drew
 * them from what is kept of a source drop, so one that is back with the updates held meanwhile starts as new.
 */
function removeReplayOnlyEntries(currentMode: ReturnType<typeof getAircraftDataSource>['playbackMode']): void {
  const replayTimelines = sharedReplayTimelinesRef.current
  sharedReplayTimelinesRef.current = currentMode === 'replay' ? useAircraftTimelineStore.getState().timelines : null
  if (replayTimelines && currentMode !== 'replay') removeStaleEntries(replayTimelines)
}

/** Entering or leaving a playback mode: restart what the last mode's frames built up. */
function handlePlaybackModeChange(currentMode: ReturnType<typeof getAircraftDataSource>['playbackMode']): void {
  const previousMode = sharedLastPlaybackModeRef.current

  noteOtherTraffic(currentMode !== previousMode)
  removeReplayOnlyEntries(currentMode)

  if (currentMode !== previousMode) {
    sharedLastPlaybackModeRef.current = currentMode
    const timelineStore = useAircraftTimelineStore.getState()
    // Entering or leaving replay is a seek: contact and what is taken off the drawn height restart as at first sight,
    // not from the last live frame's
    for (const state of sharedInterpolatedStates.values()) state.inContact = null
    // A running ease belongs to the last mode's display time
    for (const state of sharedTerrainStateRef.current.values()) state.transition = null
    sharedContactStateRef.current.clear()
    clearLaneB()
    clearTypeRests()
    sharedRestOffsetStateRef.current.clear()
    clearContactHolds()
    clearRaisedRests()

    if (currentMode === 'imported') {
      // Entering imported replay mode - timelines are already loaded by
      // replayStore.importReplay() which calls loadImportedTimelines() or loadReplaySnapshots()
      sharedTimelineRateStateRef.current.clear()
    } else if (currentMode === 'replay') {
      // Entering buffer replay mode - scrub through existing timeline
      // The timeline already has live observations, no need to load anything
      // Just clear rate tracking for fresh orientation
      sharedTimelineRateStateRef.current.clear()
    } else if (currentMode === 'live' && previousMode === 'imported') {
      // Returning to live mode from imported replay - clear the data
      // Live observations will start populating the timeline again
      timelineStore.clear()
    }
    // Note: Returning to live from buffer replay doesn't need to clear -
    // the timeline still has valid live observations
  }
}

/** Whether the frame draws an aircraft the timeline store worked out. */
function isDrawnThisFrame(callsign: string, timeline: TimelineInterpolationResult, range: DrawRange | null): boolean {
  // Skip aircraft with fewer than 2 observations - we need at least 2 data points
  // to interpolate smoothly. Aircraft will "spawn in" once they have enough data.
  // Exception: Allow stopped aircraft (groundspeed < STOPPED_SPEED_KTS) with only
  // 1 observation. vNAS doesn't send updates for stationary aircraft, so they would
  // otherwise never appear. Since they're not moving, interpolation isn't needed -
  // their VATSIM position is valid as-is. The reported speed decides, not the held groundspeed of 0, so an
  // aircraft first seen moving is not drawn held and then hidden when display time passes its first report. An
  // aircraft a vNAS drop holds is drawn at the hold's point, the only sample in its drawn list until a newer arrives.
  // One the previous frame drew stays drawn with the single report a vNAS drop leaves it: the store eases it there.
  const isLone = isLoneMovingReport(timeline.observationCount, timeline.reportedGroundspeed)
  if (isLone && !timeline.heldAtDrop && !sharedInterpolatedStates.has(callsign)) return false

  // Still require at least 1 observation
  if (timeline.observationCount < 1) return false

  // Skip aircraft drawn outside the user-configured range: the store works out a margin beyond it
  return !(range && isOutsideDrawRadius(timeline, range))
}

/** Update an entry field by field, to avoid object allocation. */
function updateStateInPlace(existing: InterpolatedAircraftState, interpolated: InterpolatedAircraftState): void {
  existing.callsign = interpolated.callsign
  existing.cid = interpolated.cid
  existing.transponder = interpolated.transponder
  existing.interpolatedLatitude = interpolated.interpolatedLatitude
  existing.interpolatedLongitude = interpolated.interpolatedLongitude
  existing.interpolatedAltitude = interpolated.interpolatedAltitude
  existing.reportedAltitude = interpolated.reportedAltitude
  existing.interpolatedGroundspeed = interpolated.interpolatedGroundspeed
  existing.interpolatedHeading = interpolated.interpolatedHeading
  existing.interpolatedPitch = interpolated.interpolatedPitch
  existing.interpolatedRoll = interpolated.interpolatedRoll
  existing.aircraftType = interpolated.aircraftType
  existing.departure = interpolated.departure
  existing.arrival = interpolated.arrival
  existing.isInterpolated = interpolated.isInterpolated
  existing.verticalRate = interpolated.verticalRate
  existing.turnRate = interpolated.turnRate
  existing.acceleration = interpolated.acceleration
  existing.track = interpolated.track
  existing.timestamp = interpolated.timestamp
  existing.displayDelay = interpolated.displayDelay
  existing.displayTime = interpolated.displayTime
  existing.isOnGround = interpolated.isOnGround
  existing.reportedAirborne = interpolated.reportedAirborne
  existing.heightAboveGround = interpolated.heightAboveGround
  existing.sourceGroundHeight = interpolated.sourceGroundHeight
  existing.sourceGroundIsCurrent = interpolated.sourceGroundIsCurrent
  existing.inContact = interpolated.inContact
  existing.groundBlendWeight = interpolated.groundBlendWeight
  existing.groundBlendDescending = interpolated.groundBlendDescending
  existing.isReplay = interpolated.isReplay
}

/**
 * Write the timeline store's states at the source's time into the shared map, adding each drawn callsign to
 * `activeCallsigns`.
 */
function collectTimelineStates(
  source: ReturnType<typeof getAircraftDataSource>,
  now: number,
  activeCallsigns: Set<string>,
  orientationEnabled: boolean,
  orientationIntensity: number,
): void {
  // The timeline store handles interpolation uniformly for all sources:
  // - Main app: Uses VATSIM/vNAS/RealTraffic with source-specific display delays
  // - Insets: Uses broadcast observations (fed from useBroadcastAircraft)
  // - Buffer replay: Scrubs through existing timeline with virtual "now" time
  // - Imported replay: Uses loaded snapshots with zero display delay
  // With no reference position (no airport selected yet) nothing is drawn, so nothing is worked out
  const range = currentDrawRange()
  const timelineStates: Map<string, TimelineInterpolationResult> = range
    ? useAircraftTimelineStore.getState().getInterpolatedStates(now, range)
    : new Map()

  for (const [callsign, timeline] of timelineStates) {
    if (!isDrawnThisFrame(callsign, timeline, range)) continue

    activeCallsigns.add(callsign)

    // Convert timeline result to InterpolatedAircraftState
    // The replay flag comes from the same data-source read as `now`, so the frame's data time and flag agree
    const isReplay = source.playbackMode !== 'live'
    const interpolated = timelineToInterpolatedState(timeline, now, orientationEnabled, orientationIntensity, isReplay)

    // Reuse existing entry or create new one
    const existing = sharedInterpolatedStates.get(callsign)
    if (existing) {
      updateStateInPlace(existing, interpolated)
    } else {
      sharedInterpolatedStates.set(callsign, interpolated)
    }
  }
}

/** An aircraft's terrain correction state, created on first sight. */
function terrainStateFor(callsign: string, entry: InterpolatedAircraftState): TerrainCorrectionState {
  let terrainState = sharedTerrainStateRef.current.get(callsign)
  if (!terrainState) {
    terrainState = {
      smoothedTerrainHeight: 0,
      prevClampState: startsClamped(entry),
      transition: null,
      prevCorrectedHeight: entry.interpolatedAltitude,
    }
    sharedTerrainStateRef.current.set(callsign, terrainState)
  }
  return terrainState
}

/** The terrain sample, what is taken off the reported height, and the height above ground. */
function measureAboveGround(callsign: string, entry: InterpolatedAircraftState, now: number, pass: HeightPass): void {
  // Aircraft altitude is already in ellipsoidal coordinates (converted in vatsimStore/RealTrafficService)
  pass.reportedEllipsoidHeight = entry.interpolatedAltitude
  const groundElevationMetersMsl = sharedGroundElevationMetersRef.current

  const terrainDataForAircraft = terrainSampleFor(entry)
  const sampledTerrainHeight = terrainDataForAircraft?.height
  pass.sampledTerrainHeight = sampledTerrainHeight
  pass.terrainSlopeDegrees = terrainDataForAircraft?.slopeDegrees ?? 0

  // A source with a height above ground reports a reference point its resting height above the wheels:
  // out of contact the aircraft is drawn that much lower, so its wheels sit at their true height
  // (a hovering type at its height over the sampled terrain)
  pass.restOffset = reportedOffset(callsign, entry, now, sampledTerrainHeight)
  pass.drawnReportedHeight = pass.reportedEllipsoidHeight - pass.restOffset

  // Use terrain sample if available, otherwise convert MSL ground elevation to ellipsoidal
  pass.altitudeAGL =
    sampledTerrainHeight !== undefined
      ? pass.drawnReportedHeight - sampledTerrainHeight
      : pass.drawnReportedHeight -
        geoidService.mslToEllipsoidal(entry.interpolatedLatitude, entry.interpolatedLongitude, groundElevationMetersMsl)
}

/** The terrain-clamped height, smoothing the sampled terrain into the aircraft's state. */
function terrainClampHeight(
  entry: InterpolatedAircraftState,
  terrainState: TerrainCorrectionState,
  sampledTerrainHeight: number | undefined,
): number {
  if (sampledTerrainHeight !== undefined) {
    if (terrainState.smoothedTerrainHeight === 0) {
      terrainState.smoothedTerrainHeight = sampledTerrainHeight
    }
    terrainState.smoothedTerrainHeight +=
      (sampledTerrainHeight - terrainState.smoothedTerrainHeight) * TERRAIN_SMOOTHING_LERP_FACTOR
    return terrainState.smoothedTerrainHeight + GROUND_AIRCRAFT_TERRAIN_OFFSET
  }
  // Fallback: use MSL ground elevation
  const groundEllipsoidHeight = geoidService.mslToEllipsoidal(
    entry.interpolatedLatitude,
    entry.interpolatedLongitude,
    sharedGroundElevationMetersRef.current,
  )
  return groundEllipsoidHeight + GROUND_AIRCRAFT_TERRAIN_OFFSET
}

/** The two heights the ground blend is between: terrain-clamped and reported. */
function measureCandidateHeights(
  entry: InterpolatedAircraftState,
  terrainState: TerrainCorrectionState,
  pass: HeightPass,
): void {
  pass.terrainClampedHeight = terrainClampHeight(entry, terrainState, pass.sampledTerrainHeight)

  // Airborne aircraft are drawn at their reported (already ellipsoidal) altitude. Near the ground the
  // ground offset fades out over the first 30 m AGL so the hand-off from the terrain clamp is continuous.
  let flyingOffset = 0
  if (pass.sampledTerrainHeight !== undefined) {
    const transitionProgress = Math.min(1.0, Math.max(0, pass.altitudeAGL / 30))
    flyingOffset = GROUND_AIRCRAFT_TERRAIN_OFFSET * (1 - transitionProgress)
  }
  pass.reportedHeightWithOffset = pass.drawnReportedHeight + flyingOffset
}

/**
 * The blend weight of a low aircraft by height: at DEPARTURE_BLEND_START_AGL (5m) or below full ground (1), at
 * DEPARTURE_BLEND_END_AGL (35m) full airborne (0).
 */
function departureBlendWeight(altitudeAGL: number): number {
  const blendRange = DEPARTURE_BLEND_END_AGL - DEPARTURE_BLEND_START_AGL
  if (altitudeAGL <= DEPARTURE_BLEND_START_AGL) return 1.0
  return Math.min(1.0, Math.max(0, 1.0 - (altitudeAGL - DEPARTURE_BLEND_START_AGL) / blendRange))
}

/** The blend weight from a source that reports its height above ground. */
function reportedHeightBlendWeight(entry: InterpolatedAircraftState, pass: HeightPass): number {
  // On the sampled terrain in contact, at the reported height otherwise (kept above the terrain). Without a terrain
  // sample the reported height stands, since the reference airport's elevation may not be the field the aircraft is
  // on. The landing and departure blends are for sources without that height.
  const sampled = pass.sampledTerrainHeight !== undefined
  const terrainAboveReported = sampled && pass.terrainClampedHeight > pass.reportedHeightWithOffset
  return sampled && (entry.inContact || terrainAboveReported) ? 1.0 : 0
}

/** The blend weight when neither a source ground flag nor the terrain decides it. */
function unflaggedBlendWeight(entry: InterpolatedAircraftState, pass: HeightPass): number {
  // Get vertical rate for landing detection (m/min, negative = descending)
  const verticalRate = entry.verticalRate ?? 0
  const { altitudeAGL } = pass

  if (verticalRate < LANDING_BLEND_DESCENT_RATE && altitudeAGL < LANDING_BLEND_START_AGL) {
    // LANDING: Aircraft is descending and low - blend toward terrain
    // Only applies for sources without authoritative ground state (VATSIM HTTP polling)
    // At LANDING_BLEND_START_AGL (50m): start blending (weight = 0)
    // At LANDING_BLEND_END_AGL (10m): full ground (weight = 1)
    const blendRange = LANDING_BLEND_START_AGL - LANDING_BLEND_END_AGL
    pass.groundBlendDescending = true
    return Math.min(1.0, Math.max(0, (LANDING_BLEND_START_AGL - altitudeAGL) / blendRange))
  }
  // GROUND/DEPARTURE: Low altitude aircraft - clamp to terrain or blend toward reported
  // This catches:
  // - Taxiing aircraft (AGL ≈ 0 or slightly negative due to GPS error)
  // - Departing aircraft (AGL 0-35m)
  if (altitudeAGL < DEPARTURE_BLEND_END_AGL) return departureBlendWeight(altitudeAGL)
  // Fully airborne - use reported altitude
  return 0
}

/** The blend weight from a source without a height above ground. */
function heightlessBlendWeight(entry: InterpolatedAircraftState, pass: HeightPass): number {
  const sampled = pass.sampledTerrainHeight !== undefined
  // Source ground flag (RealTraffic's ADS-B ground bit) confirms aircraft is on ground - trust it over computed AGL
  // This is more reliable than altitude-based detection when MSL/ellipsoidal conversion has errors
  if (entry.isOnGround === true && sampled) return 1.0
  // Terrain higher than reported = prevent going underground
  if (sampled && pass.terrainClampedHeight > pass.reportedHeightWithOffset) return 1.0
  if (entry.isOnGround === false) {
    // Source ground flag confirms aircraft is airborne AND well above ground
    // Skip progressive blending - trust reported altitude fully
    if (pass.altitudeAGL >= DEPARTURE_BLEND_END_AGL) return 0
    // Source says airborne but aircraft is still very close to ground
    // Use progressive departure blend instead of snapping to reported altitude,
    // which prevents visible oscillation when the ground flag toggles rapidly
    return departureBlendWeight(pass.altitudeAGL)
  }
  return unflaggedBlendWeight(entry, pass)
}

/**
 * The ground blend weight (0 = fully airborne/reported, 1 = fully on terrain). Instead of binary ground/air clamping,
 * the height blends progressively between terrain and reported, which eliminates the visual "pop" when crossing
 * altitude thresholds.
 */
function groundBlendWeightFor(entry: InterpolatedAircraftState, pass: HeightPass): number {
  // Very low speed = on the ground, full terrain clamping
  if (isSlowOnGround(entry)) return 1.0
  if (entry.heightAboveGround !== null) return reportedHeightBlendWeight(entry, pass)
  return heightlessBlendWeight(entry, pass)
}

/** Blend between the terrain and reported heights into the height the aircraft heads for. */
function applyGroundBlend(
  entry: InterpolatedAircraftState,
  terrainState: TerrainCorrectionState,
  pass: HeightPass,
): void {
  pass.groundBlendDescending = false
  const groundBlendWeight = groundBlendWeightFor(entry, pass)
  pass.groundBlendWeight = groundBlendWeight
  pass.targetHeight =
    pass.terrainClampedHeight * groundBlendWeight + pass.reportedHeightWithOffset * (1 - groundBlendWeight)

  // For state transition tracking, consider "clamped" if blend weight > 0.5
  pass.shouldClampToTerrain = groundBlendWeight > 0.5

  // A source without a height above ground takes its contact from the drawn result, so the gear has one input
  if (entry.heightAboveGround === null) {
    entry.inContact = pass.shouldClampToTerrain
  }
  entry.groundBlendWeight = groundBlendWeight
  entry.groundBlendDescending = pass.groundBlendDescending

  // Reset smoothed terrain height for aircraft that are truly airborne
  if (groundBlendWeight === 0 && pass.sampledTerrainHeight !== undefined && pass.altitudeAGL > 50) {
    terrainState.smoothedTerrainHeight = 0
  } else if (groundBlendWeight === 0 && pass.sampledTerrainHeight === undefined) {
    terrainState.smoothedTerrainHeight = 0
  }
}

/** Start a transition when the aircraft changes between clamped and unclamped. */
function startClampTransition(
  callsign: string,
  entry: InterpolatedAircraftState,
  terrainState: TerrainCorrectionState,
  pass: HeightPass,
): void {
  const { targetHeight, shouldClampToTerrain } = pass
  // Track shouldClampToTerrain changes (not just isOnGround) to handle landing transition
  if (terrainState.prevClampState !== shouldClampToTerrain) {
    if (!terrainState.transition || terrainState.transition.target !== targetHeight) {
      // The source is the height the previous frame drew, not the raw interpolated altitude, so a change between ground
      // and airborne states never jumps, mid-transition too
      const startedAt = easesContactChange(callsign, entry, shouldClampToTerrain) ? entry.displayTime : null
      terrainState.transition = {
        source: terrainState.prevCorrectedHeight,
        target: targetHeight,
        progress: 0,
        easeStartedAt: startedAt,
        firstStartedAt: startedAt,
      }
    }
  }
}

/**
 * Keep a timed ease's start at or before the display time. Display time back before the start starts the ease anew from
 * the last drawn height; more than DROP_CONTACT_SEEK_MS before the start it first had, in however many steps, is a
 * seek, which drops it.
 */
function rewindClampEase(terrainState: TerrainCorrectionState, displayTime: number): void {
  const { transition } = terrainState
  if (transition === null || transition.easeStartedAt === null || transition.firstStartedAt === null) return
  if (displayTime >= transition.easeStartedAt) return
  if (transition.firstStartedAt - displayTime > DROP_CONTACT_SEEK_MS) {
    terrainState.transition = null
    return
  }
  transition.source = terrainState.prevCorrectedHeight
  transition.easeStartedAt = displayTime
  transition.progress = 0
}

/** Move an ongoing transition on by this frame and give the corrected height: the target without one. */
function advanceClampTransition(
  entry: InterpolatedAircraftState,
  terrainState: TerrainCorrectionState,
  targetHeight: number,
): number {
  let correctedHeight = targetHeight

  rewindClampEase(terrainState, entry.displayTime)
  if (terrainState.transition && terrainState.transition.progress < 1.0) {
    terrainState.transition.progress = transitionProgress(terrainState.transition, entry.displayTime)
    correctedHeight =
      terrainState.transition.source +
      (terrainState.transition.target - terrainState.transition.source) * terrainState.transition.progress

    // Update target if it changed during transition
    if (terrainState.transition.target !== targetHeight) {
      terrainState.transition.target = targetHeight
    }

    // Clean up completed transitions
    if (terrainState.transition.progress >= 1.0) {
      terrainState.transition = null
    }
  }
  return correctedHeight
}

/** Ease across a change of clamping and write the corrected height to the entry. */
function applyCorrectedHeight(
  callsign: string,
  entry: InterpolatedAircraftState,
  terrainState: TerrainCorrectionState,
  pass: HeightPass,
): void {
  startClampTransition(callsign, entry, terrainState, pass)
  const correctedHeight = advanceClampTransition(entry, terrainState, pass.targetHeight)

  terrainState.prevClampState = pass.shouldClampToTerrain

  // The shown altitude takes back the resting height wherever the reported height is drawn, so the text matches the
  // source
  entry.interpolatedAltitude = correctedHeight
  entry.reportedAltitude = correctedHeight + pass.restOffset * (1 - pass.groundBlendWeight)

  // Store corrected height for next frame (used as transition source when state changes)
  terrainState.prevCorrectedHeight = correctedHeight
}

/** An aircraft's nosewheel transition state, created on first sight. */
function nosewheelStateFor(callsign: string): NosewheelState {
  let nosewheelState = sharedNosewheelStateRef.current.get(callsign)
  if (!nosewheelState) {
    nosewheelState = {
      transition: null,
      wasInFlare: false,
      lastFlarePitch: null,
      groundCommitted: false,
    }
    sharedNosewheelStateRef.current.set(callsign, nosewheelState)
  }
  return nosewheelState
}

/** Release the ground commitment when clearly airborne again (handles go-around / touch-and-go). */
function releaseGroundCommitment(
  nosewheelState: NosewheelState,
  shouldClampToTerrain: boolean,
  altitudeAGLFlare: number,
): void {
  // Both conditions required to prevent false clears from a single noisy datum
  if (nosewheelState.groundCommitted) {
    if (!shouldClampToTerrain && altitudeAGLFlare > FLARE_START_ALTITUDE_METERS) {
      nosewheelState.groundCommitted = false
      nosewheelState.wasInFlare = false
      nosewheelState.lastFlarePitch = null
      nosewheelState.transition = null
    }
  }
}

/** Start the nosewheel lowering on leaving the flare. */
function startNosewheelLowering(nosewheelState: NosewheelState, basePitch: number): void {
  const lastFlarePitch = nosewheelState.lastFlarePitch ?? basePitch + FALLBACK_FLARE_PITCH_DEGREES
  nosewheelState.transition = {
    sourcePitch: lastFlarePitch,
    progress: 0,
  }
  nosewheelState.lastFlarePitch = null
  // Lock: prevent flare re-engagement until clearly airborne again
  nosewheelState.groundCommitted = true
}

/** Pitch the nose up for the flare and notice when the aircraft leaves it. */
function applyFlare(
  entry: InterpolatedAircraftState,
  nosewheelState: NosewheelState,
  altitudeAGLFlare: number,
  orientationIntensity: number,
): void {
  const isDescending = entry.verticalRate < -50 // m/min
  const inFlareZone = altitudeAGLFlare > 0 && altitudeAGLFlare < 15 // meters
  const isInFlare = isDescending && inFlareZone

  const basePitch = entry.interpolatedPitch

  entry.interpolatedPitch = calculateFlarePitch(
    entry.interpolatedPitch,
    altitudeAGLFlare,
    entry.verticalRate, // Already in m/min
    entry.interpolatedGroundspeed,
    orientationIntensity,
  )

  // If currently in flare, store the actual flare pitch for nosewheel transition
  if (isInFlare) {
    nosewheelState.lastFlarePitch = entry.interpolatedPitch
  }

  if (nosewheelState.wasInFlare && !isInFlare && !nosewheelState.transition) {
    startNosewheelLowering(nosewheelState, basePitch)
  }

  nosewheelState.wasInFlare = isInFlare
}

/** Move a nosewheel lowering on by one frame. */
function lowerNosewheel(entry: InterpolatedAircraftState, nosewheelState: NosewheelState): void {
  if (nosewheelState.transition && nosewheelState.transition.progress < 1.0) {
    // Gradually lower nose over ~1 second at 60fps (~60 frames)
    nosewheelState.transition.progress = Math.min(
      1.0,
      nosewheelState.transition.progress + NOSEWHEEL_LOWERING_LERP_FACTOR,
    )

    // smoothstep: x^2 * (3 - 2x) for smooth acceleration/deceleration
    const easedProgress =
      nosewheelState.transition.progress *
      nosewheelState.transition.progress *
      (3 - 2 * nosewheelState.transition.progress)

    // Blend from flare pitch to level (0 degrees)
    entry.interpolatedPitch = nosewheelState.transition.sourcePitch * (1 - easedProgress)

    // Clean up completed transitions
    if (nosewheelState.transition.progress >= 1.0) {
      nosewheelState.transition = null
    }
  }
}

/** Landing flare pitch and the nosewheel lowering after it. */
function applyFlareAndNosewheel(
  callsign: string,
  entry: InterpolatedAircraftState,
  sampledTerrainHeight: number,
  pass: HeightPass,
  orientationIntensity: number,
): void {
  const nosewheelState = nosewheelStateFor(callsign)

  // Height above ground for the flare: the source's own over the aircraft's resting height (raw until one is
  // learned) when it reports one, else the reported altitude
  // (not corrected) above the terrain sample, both in ellipsoid coords
  const altitudeAGLFlare =
    entry.heightAboveGround !== null
      ? flareHeightAboveGround(callsign, entry.aircraftType, entry.heightAboveGround)
      : pass.reportedEllipsoidHeight - sampledTerrainHeight

  releaseGroundCommitment(nosewheelState, pass.shouldClampToTerrain, altitudeAGLFlare)

  // Only run flare detection when NOT committed to ground
  // Once committed (after first touchdown), flare logic is locked out to prevent
  // nose oscillation from noisy AGL data flickering the isInFlare flag
  if (!nosewheelState.groundCommitted) {
    applyFlare(entry, nosewheelState, altitudeAGLFlare, orientationIntensity)
  }

  // Nosewheel transition runs even when groundCommitted
  lowerNosewheel(entry, nosewheelState)

  // While ground-committed and no active transition, suppress AoA-induced pitch
  // Aircraft may still be >40 kts (isOnGround=false) during rollout, but it's on the ground
  // Terrain slope is added afterwards
  if (nosewheelState.groundCommitted && !nosewheelState.transition) {
    entry.interpolatedPitch = 0
  }
}

/** Pitch a clamped aircraft with the terrain's slope and hold its wings level. */
function applySlopeAndRoll(entry: InterpolatedAircraftState, pass: HeightPass): void {
  // So ground aircraft "glide" on sloped runways instead of appearing to climb tiny steps. The groundspeed minimum
  // avoids jitter when stationary.
  if (pass.shouldClampToTerrain && pass.terrainSlopeDegrees !== 0 && entry.interpolatedGroundspeed > 2) {
    // The terrain slope should ADD to the current pitch (which may include flare/nosewheel effects)
    // Negative slope (downhill) should pitch nose down, positive (uphill) pitches nose up
    entry.interpolatedPitch += pass.terrainSlopeDegrees
  }

  // Aircraft clamped to terrain should never show roll, regardless of speed.
  // Ground aircraft steer with rudder (yaw only), they don't bank/roll.
  // This handles cases where groundspeed > 40 kts but aircraft is still on ground
  // (e.g., high-speed taxi, takeoff roll, landing rollout).
  if (pass.shouldClampToTerrain) {
    entry.interpolatedRoll = 0
  }
}

/**
 * Terrain correction and flare pitch for one aircraft, whatever its source, so that every rendering (models, labels,
 * etc.) has the same height.
 */
function correctHeightAndAttitude(
  callsign: string,
  entry: InterpolatedAircraftState,
  now: number,
  orientationEnabled: boolean,
  orientationIntensity: number,
): void {
  const pass = sharedHeightPass
  const terrainState = terrainStateFor(callsign, entry)
  measureAboveGround(callsign, entry, now, pass)
  measureCandidateHeights(entry, terrainState, pass)
  applyGroundBlend(entry, terrainState, pass)
  applyCorrectedHeight(callsign, entry, terrainState, pass)
  // The flare reads the reported height from before the terrain correction
  if (orientationEnabled && pass.sampledTerrainHeight !== undefined) {
    applyFlareAndNosewheel(callsign, entry, pass.sampledTerrainHeight, pass, orientationIntensity)
  }
  applySlopeAndRoll(entry, pass)
}

/** Remove the aircraft no longer in the data, with all their per-aircraft state. */
function removeStaleEntries(activeCallsigns: { has(callsign: string): boolean }): void {
  for (const callsign of sharedInterpolatedStates.keys()) {
    if (!activeCallsigns.has(callsign)) {
      sharedInterpolatedStates.delete(callsign)
      sharedTerrainStateRef.current.delete(callsign)
      sharedNosewheelStateRef.current.delete(callsign)
      sharedTimelineRateStateRef.current.delete(callsign)
      sharedContactStateRef.current.delete(callsign)
      forgetLaneB(callsign)
      forgetTypeRest(callsign)
      sharedRestOffsetStateRef.current.delete(callsign)
      forgetContactHold(callsign)
      forgetHoverState(callsign)
      clearRaisedRest(callsign)
    }
  }
}

/** Trigger React re-render for subscribers when aircraft count changes. */
function notifyCountChange(): void {
  const currentCount = sharedInterpolatedStates.size
  if (currentCount !== sharedLastAircraftCountRef.current) {
    sharedLastAircraftCountRef.current = currentCount
    for (const callback of subscribers) {
      callback()
    }
  }
}

function runInterpolationFrame() {
  performanceMonitor.startTimer('interpolation')

  // Get timing and mode info from unified source (handles live vs replay mode)
  const source = getAircraftDataSource()

  // Use source timestamp as "now" - for live mode this is Date.now(),
  // for replay mode this is calculated based on segment progress
  const now = source.timestamp

  // Track frame timing for diagnostics
  sharedLastInterpolationTimeRef.current = now

  // Track which callsigns are still active
  const activeCallsigns = new Set<string>()

  const orientationEnabled = sharedOrientationEnabledRef.current
  const orientationIntensity = sharedOrientationIntensityRef.current

  handlePlaybackModeChange(source.playbackMode)
  collectTimelineStates(source, now, activeCallsigns, orientationEnabled, orientationIntensity)

  // Update frame timestamp for rate calculations
  sharedTimelineLastFrameTimeRef.current = now

  for (const callsign of activeCallsigns) {
    const entry = sharedInterpolatedStates.get(callsign)
    if (!entry) continue // Safety check
    correctHeightAndAttitude(callsign, entry, now, orientationEnabled, orientationIntensity)
  }

  removeStaleEntries(activeCallsigns)
  notifyCountChange()

  performanceMonitor.endTimer('interpolation')
}

/**
 * Inject terrain correction data into the interpolation system
 *
 * This function allows the rendering layer to provide terrain data that will be
 * used for ground aircraft altitude and pitch correction during interpolation.
 *
 * @param groundAircraftTerrain - Map of terrain data (height and slope) sampled at 10Hz
 * @param groundElevationMetersMsl - Ground elevation at tower/reference position in MSL meters (fallback only)
 */
export function setInterpolationTerrainData(
  groundAircraftTerrain: Map<string, TerrainData>,
  groundElevationMetersMsl: number,
) {
  sharedGroundAircraftTerrainRef.current = groundAircraftTerrain
  sharedGroundElevationMetersRef.current = groundElevationMetersMsl
}

/**
 * Hook that provides smoothly interpolated aircraft positions
 * Updates at 60fps for smooth rendering
 *
 * SINGLETON PATTERN: Multiple calls to this hook share the same interpolation loop
 * and the same Map instance to prevent duplicate calculations and memory waste.
 */
/**
 * Provides smooth 60 Hz aircraft position and orientation interpolation using a
 * singleton animation loop.
 *
 * ## Responsibilities
 * - Interpolate aircraft positions between 15-second VATSIM API updates
 * - Calculate smooth heading changes during turns
 * - Estimate pitch/roll from climb/descent and turn rates
 * - Extrapolate positions when data is stale
 * - Maintain singleton animation loop (only ONE loop for entire app)
 *
 * ## Singleton Pattern
 * **CRITICAL:** This hook uses a singleton pattern. Multiple components can call this
 * hook, but only ONE animation loop runs for the entire application. All instances
 * share the same interpolated states map.
 *
 * Benefits:
 * - Single source of truth for interpolated positions
 * - Prevents duplicate calculations (60 Hz * N components = waste)
 * - Consistent aircraft state across all viewports
 * - Automatic cleanup when last instance unmounts
 *
 * ## Dependencies
 * - Reads: vatsimStore OR replayStore (via getAircraftDataSource abstraction)
 * - Reads: settingsStore (for orientation emulation settings)
 * - Writes: Shared interpolatedStates Map (singleton)
 *
 * ## Interpolation Algorithm
 *
 * ### Position Interpolation
 * Uses linear interpolation (lerp) between previous and current position:
 * ```
 * t = (now - lastUpdate) / (currentUpdate - lastUpdate)
 * interpolatedPos = lerp(previousPos, currentPos, clamp(t, 0, 1.2))
 * ```
 * Note: Allows 20% extrapolation (t > 1.0) for stale data.
 *
 * ### Heading Interpolation
 * Uses spherical interpolation to avoid wrap-around issues:
 * - Handles 350° → 10° transition smoothly
 * - Calculates turn rate from heading delta
 *
 * ### Pitch/Roll Estimation
 * Derives orientation from motion:
 * - Pitch: Based on vertical rate (climb/descent)
 * - Roll: Based on turn rate (banking in turns)
 * - Intensity configurable via settings (25% to 150%)
 *
 * ## Performance
 * - Runs at 60 Hz (requestAnimationFrame)
 * - Processes all aircraft each frame (~100-500 aircraft typical)
 * - Performance monitored via performanceMonitor.startTimer('interpolation')
 * - Frame timing logged for followed aircraft
 *
 * ## Data Flow
 * ```
 * LIVE MODE:                          REPLAY MODE:
 * VATSIM API (15s updates)            replayStore snapshots
 *   ↓                                    ↓
 * vatsimStore                         getActiveSnapshots()
 *   ↓                                    ↓
 *   └──────────────┬────────────────────┘
 *                  ↓
 *        getAircraftDataSource() (unified abstraction)
 *                  ↓
 *        useAircraftInterpolation (60 Hz singleton loop)
 *                  ↓
 *        sharedInterpolatedStates Map
 *                  ↓
 *        ├─ CesiumViewer (labels, culling)
 *        └─ useBabylonOverlay (3D models, shadows)
 * ```
 *
 * ## Memory Management
 * - Automatically removes stale aircraft (no longer in VATSIM data)
 * - Cleans up animation loop when last component unmounts
 * - Reuses Map entries to minimize allocations
 *
 * @returns Shared Map of interpolated aircraft states (callsign → InterpolatedAircraftState)
 *
 * @example
 * // Basic usage (call once per component that needs interpolated data)
 * const interpolatedAircraft = useAircraftInterpolation()
 *
 * // Access interpolated state for specific aircraft
 * const aircraft = interpolatedAircraft.get('AAL123')
 * if (aircraft) {
 *   console.log(aircraft.latitude, aircraft.longitude, aircraft.altitude)
 *   console.log(aircraft.heading, aircraft.pitch, aircraft.roll)
 * }
 *
 * @example
 * // Multiple components can call this hook - only ONE loop runs
 * function ComponentA() {
 *   const aircraft = useAircraftInterpolation() // Instance 1
 *   // ...
 * }
 *
 * function ComponentB() {
 *   const aircraft = useAircraftInterpolation() // Instance 2 (same data!)
 *   // ...
 * }
 *
 * @example
 * // Iterate over all interpolated aircraft
 * const interpolatedAircraft = useAircraftInterpolation()
 * for (const [callsign, aircraft] of interpolatedAircraft) {
 *   // Process each aircraft at 60 Hz
 * }
 *
 * @see interpolateAircraftState - core interpolation math
 * @see vatsimStore - source data for interpolation
 * @see docs/architecture.md - data flow diagram
 */
export function useAircraftInterpolation(): Map<string, InterpolatedAircraftState> {
  // Version counter to trigger re-renders when data changes
  const [, setVersion] = useState(0)

  // Subscribe to store changes and manage singleton lifecycle
  useEffect(() => {
    hookInstanceCount++

    // Subscribe to settings for orientation emulation and distance filtering
    const unsubscribeSettings = useSettingsStore.subscribe((state) => {
      sharedOrientationEnabledRef.current = state.aircraft.orientationEmulation
      sharedOrientationIntensityRef.current = state.aircraft.orientationIntensity
      sharedAircraftDataRadiusNMRef.current = state.memory.aircraftDataRadiusNM
    })

    // Subscribe to vatsimStore for reference position (airport location)
    // This gates interpolation to only run after an airport is selected
    const unsubscribeVatsim = useVatsimStore.subscribe((state) => {
      sharedReferencePositionRef.current = state.referencePosition
    })

    // Initialize settings refs
    const settingsState = useSettingsStore.getState()
    sharedOrientationEnabledRef.current = settingsState.aircraft.orientationEmulation
    sharedOrientationIntensityRef.current = settingsState.aircraft.orientationIntensity
    sharedAircraftDataRadiusNMRef.current = settingsState.memory.aircraftDataRadiusNM

    // Initialize reference position from vatsimStore
    sharedReferencePositionRef.current = useVatsimStore.getState().referencePosition

    // Subscribe this component to updates (for React re-renders when aircraft count changes)
    const updateCallback = () => setVersion((v) => v + 1)
    subscribers.add(updateCallback)

    return () => {
      hookInstanceCount--
      unsubscribeSettings()
      unsubscribeVatsim()
      subscribers.delete(updateCallback)

      // Stop animation loop when last component unmounts
      if (hookInstanceCount === 0 && animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId)
        animationFrameId = null
        animationLoopRunning = false
      }
    }
  }, [])

  // Start singleton animation loop (only once, regardless of hook calls)
  // Both main app and insets now run the animation loop - insets use the timeline
  // store populated by useBroadcastAircraft for smooth interpolation.
  useEffect(() => {
    if (!animationLoopRunning) {
      animationLoopRunning = true
      animationFrameId = requestAnimationFrame(updateInterpolation)
    }
  }, [])

  return sharedInterpolatedStates
}

export default useAircraftInterpolation
