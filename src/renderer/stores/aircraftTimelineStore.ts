/**
 * Aircraft Timeline Store
 *
 * Central store for per-aircraft observation timelines.
 * Provides unified interpolation across all data sources (VATSIM, vNAS, RealTraffic).
 *
 * ## Key Concepts
 *
 * 1. **Observation Timeline**: Each aircraft maintains a buffer of recent
 *    position observations (up to 5 minutes), each tagged with when it was
 *    observed and from which source. What pruning takes out is kept apart for
 *    the replay buffer's duration (`droppedSamples.ts`), which no live frame reads.
 *
 * 2. **Display Delay**: Each source has a different delay (`SOURCE_DISPLAY_DELAYS`).
 *    The delay for an aircraft is determined by its most recent source.
 *
 * 3. **Interpolation**: At render time, we calculate displayTime = now - delay,
 *    find observations bracketing that time, and interpolate between them.
 *
 * 4. **Extrapolation**: If displayTime is beyond our newest observation, we
 *    extrapolate using groundspeed and track.
 *
 * @see types/aircraft-timeline.ts - Type definitions
 * @see constants/aircraft-timeline.ts - Configuration constants
 */

import { create } from 'zustand'
import {
  AIRCRAFT_TIMEOUT,
  CADENCE_ANY_MOTION_MAX_MS,
  CLOCK_STEP_OFFSET_TOLERANCE_MS,
  CONTACT_EXIT_HEIGHT_METERS,
  CONTACT_HOLD_MAX_ARM_STEP_M,
  DISPLAY_TIME_MIN_RATE,
  DRAW_RANGE_MARGIN_NM,
  DROP_CONTACT_SEEK_MS,
  DROP_CONTACT_SETTLE_MIN_SAMPLES,
  DROP_CONTACT_SETTLE_SPAN_MS,
  DYNAMIC_DELAY_EXTRAPOLATION_BUMP_MS,
  DYNAMIC_DELAY_EXTRAPOLATION_DECAY_RATE,
  DYNAMIC_DELAY_INTERVAL_WINDOW,
  DYNAMIC_DELAY_JITTER_BUFFER_MS,
  DYNAMIC_DELAY_MAX_DECREASE_RATE,
  DYNAMIC_DELAY_MAX_ELAPSED_MS,
  DYNAMIC_DELAY_MAX_INCREASE_RATE,
  DYNAMIC_DELAY_MAX_MS,
  DYNAMIC_DELAY_MIN_MS,
  DYNAMIC_DELAY_MIN_OBSERVATIONS,
  DYNAMIC_DELAY_STOPPED_DECREASE_RATE,
  FEET_TO_METERS,
  GROUNDSPEED_THRESHOLD_KNOTS,
  LISTED_AIRCRAFT_TIMEOUT_MS,
  MAX_EXTRAPOLATION_TIME,
  MAX_OBSERVATION_AGE_MS,
  MIN_OBSERVATION_INTERVAL,
  PRUNE_INTERVAL,
  RAISED_REST_MAX_HEIGHT_METERS,
  RAISED_REST_SPAN_MS,
  REPEAT_DELIVERY_MAX_MS,
  REPORT_EASE_MIN_MS,
  SAMPLES_END_MAX_GAIN_KTS,
  SAMPLES_END_MAX_SPEED_KTS,
  SAMPLES_END_MIN_STEP_LEAD_KTS,
  SOURCE_DISPLAY_DELAYS,
  SPEED_GAP_MS,
  STOPPED_SPEED_KTS,
  VATSIM_MOVING_MIN_SPEED_KTS,
  VNAS_CADENCE_MS,
  VNAS_PREFERENCE_THRESHOLD_MS,
  VNAS_STOP_WINDOW_MS,
} from '@/constants'
import { KEPT_SAMPLES_MARGIN_MS } from '@/constants/replay'
import { getAircraftDataSource } from '@/hooks/useAircraftDataSource'
import { haversineDistanceFt } from '@/utils/aircraft/geoMath'
import { HOVER_MAX_REST_METERS, isLevelStep, type SilenceAround } from '@/utils/aircraft/hoverContact'
import {
  closedGap,
  type DrawnPose,
  type DrawnPosition,
  type HeightAndHeading,
  type HoldGap,
  hasHeightPart,
  headingClosingGap,
  heightAboveGroundClosingGap,
  heightClosingGap,
  isGapClosed,
  isPositionClosed,
  openLaterGap,
  openPartGap,
  openReportGap,
  type PartTimes,
  type PoseAboveGround,
  positionClosingGap,
  timesLeft,
  withHeightAboveGround,
  withHeightRedrawn,
} from '@/utils/aircraft/reportEase'
import {
  forgetCallsign,
  isHoveringType,
  isRestingTypeChange,
  namesType,
  recordRestingSample,
  restingHeightFor,
  restingHeightSourceFor,
} from '@/utils/aircraft/restingHeight'
import { type EndSpeeds, speedAtSamplesEnd, travelPastSamplesEnd } from '@/utils/aircraft/samplesEnd'
import { TERRAIN_RESAMPLE_DISTANCE_METERS } from '@/utils/aircraft/terrainSampling'
import { knotsToMps, mpsToKnots } from '@/utils/coordinates'
import { isInsetContext } from '@/utils/tauriApi'
import type {
  AircraftDataSource,
  AircraftMetadata,
  AircraftObservation,
  AircraftTimeline,
  DrawRange,
  DropHold,
  DynamicDelayState,
  HeightPair,
  RaisedRestInput,
  RaisedRestRun,
  SettleRun,
  TimelineInterpolationResult,
} from '../types/aircraft-timeline'
import { mergeAircraftMetadata } from '../types/aircraft-timeline'
import type { SerializedTimeline } from '../types/diagnostic'
import type { VatsimSnapshot } from '../types/replay'
import { calculateBearing } from '../utils/aircraft/geoMath'
import { angleDifference, calculateDistanceNM } from '../utils/geoMath'
import { notifyAircraftRemoved } from './aircraftRemovalListeners'
import { interruptLag, interruptLags, loggedLags, noteLag } from './displayLagLog'
import { displayLagAt, lagTrackOf, type MeasureDelay } from './displayOffsets'
import {
  appendDropped,
  asRecorded,
  clearDropped,
  droppedCallsigns,
  droppedOf,
  droppedRevision,
  hadSourceDropWithin,
  type KeptLimit,
  keepDropped,
  moveRecordOnSteppedClock,
  trimDropped,
} from './droppedSamples'
import {
  clearHeldUpdates,
  type HeldRemoval,
  type HeldUpdate,
  heldCallsigns,
  holdDrops,
  holdRemoval,
  holdUpdates,
  type SourceDrop,
  takeHeldRounds,
} from './heldUpdates'
import {
  findBracketingObservations,
  indexOfObservation,
  lastHeightSampleBy,
  lastObservedBy,
  newestOnTimeSamples,
  newestVnasSampleIn,
  oldestOnTimeSample,
  onTimeGoingBack,
} from './observationSearch'
import { type AdmissionRules, type AircraftState, takeOlderUpdates } from './olderUpdates'
import { pruneObservations } from './pruneObservations'
import {
  byObservedAt,
  byPlayedTime,
  importedPlayback,
  recordedObservations,
  stoodUntilEnd,
  stretchAt,
  withoutLateReports,
  withRunEnd,
} from './recordedObservations'
import { useReplayStore } from './replayStore'
import { useSettingsStore } from './settingsStore'
import { pilotToTimelineEntry, useVatsimStore, type VatsimTimelineEntry } from './vatsimStore'
import { useViewportStore } from './viewportStore'

// ============================================================================
// BROADCAST CALLBACK FOR INSET SYNCHRONIZATION
// ============================================================================
// The main app registers a callback to broadcast observations to insets.
// Insets don't register a callback, so they receive but don't re-broadcast.

type ObservationBroadcastCallback = (
  observations: Array<{
    callsign: string
    observation: AircraftObservation
    metadata: AircraftMetadata
  }>,
) => void

type RemovalBroadcastCallback = (callsigns: string[]) => void

type DropBroadcastCallback = (drops: SourceDrop[]) => void

let observationBroadcastCallback: ObservationBroadcastCallback | null = null
let removalBroadcastCallback: RemovalBroadcastCallback | null = null
let dropBroadcastCallback: DropBroadcastCallback | null = null

/**
 * Register callbacks for broadcasting observations/removals to insets.
 * Called by SettingsSharedWorkerService in main app context only.
 */
export function registerBroadcastCallbacks(
  onObservations: ObservationBroadcastCallback,
  onRemovals: RemovalBroadcastCallback,
): void {
  observationBroadcastCallback = onObservations
  removalBroadcastCallback = onRemovals
}

/**
 * Register the callback that sends source drops on to insets and remote browsers; null to send none. It is called with each batch of drops
 * once, when the batch comes (`applySourceDrops`), also during a buffer replay. Insets register none.
 */
export function registerDropBroadcastCallback(onDrops: DropBroadcastCallback | null): void {
  dropBroadcastCallback = onDrops
}

/**
 * Whether live updates stay out of the timelines for now, which they do outside live playback. In buffer replay they
 * are held and broadcast as they arrive; while an imported file's timelines are loaded they are dropped.
 */
function keptForLater(batch: HeldUpdate[]): boolean {
  const { playbackMode } = useReplayStore.getState()
  if (playbackMode === 'live') return false
  if (playbackMode === 'replay' && batch.length > 0) {
    // As long as they are kept once back in live, and never less than the live timelines keep, so that frames there draw
    // as if no replay had been open
    holdUpdates(batch, Math.max(bufferDurationMs() + KEPT_SAMPLES_MARGIN_MS, MAX_OBSERVATION_AGE_MS))
    observationBroadcastCallback?.(batch)
  }
  return true
}

function isLivePlayback(): boolean {
  return useReplayStore.getState().playbackMode === 'live'
}

/** A removed timeline kept for diagnostic export */
interface GraveyardEntry {
  timeline: AircraftTimeline
  dynamicDelay: DynamicDelayState | undefined
  removedAt: number
}

interface AircraftTimelineStore {
  // State
  timelines: Map<string, AircraftTimeline>

  // Recently removed timelines kept for diagnostic capture
  recentlyRemoved: Map<string, GraveyardEntry>

  // Per-aircraft last known good heading (for when current heading is unreliable)
  lastKnownHeadings: Map<string, number>

  // Per-aircraft last rendered position (for starting new reconciliations)
  lastRenderedPositions: Map<
    string,
    {
      latitude: number
      longitude: number
      altitude: number
    }
  >

  // Per-aircraft display delay, saved every frame. Kept apart from `timelines` so the per-frame save does not
  // replace the timelines map and wake its subscribers when no observation arrived.
  dynamicDelays: Map<string, DynamicDelayState>

  // Per-aircraft reconciliation state for smooth transitions.
  // Tracks what 'after' observation we're interpolating toward and where we started from.
  reconciliationStates: Map<string, ReconciliationState>

  // Prune timer
  pruneTimer: number | null

  // Actions - called by data sources
  addObservation: (callsign: string, observation: AircraftObservation, metadata: AircraftMetadata) => void

  addObservationBatch: (
    observations: Array<{
      callsign: string
      observation: AircraftObservation
      metadata: AircraftMetadata
    }>,
  ) => void

  /**
   * Apply the live updates, source drops and removals held during a buffer replay in the order they came, without broadcasting
   * the updates again, then prune the aircraft that are stale by now, so no frame draws one that left during the replay.
   * Removals are announced here, except of an aircraft that came back. For live playback.
   */
  releaseHeldUpdates: () => void

  /**
   * Remove an aircraft, and announce it. During a buffer replay the removal is held, and takes effect on the return to
   * live as if applied when it came; with an imported file open it is ignored.
   */
  removeAircraft: (callsign: string) => void

  /**
   * Drop every observation contributed by one data source, for the listed
   * callsigns or for all aircraft when none are listed. During a buffer replay the
   * drop is held, and takes effect on the return to live as if applied when it
   * came; with an imported file open it is ignored.
   * An aircraft the latest VATSIM pilot list reports keeps its timeline, seeded
   * with a fresh VATSIM observation. Otherwise a timeline left with no
   * observations is removed as removeAircraft removes it, and one that still
   * holds other sources keeps them and re-derives its newest-observation fields
   * from the newest survivor.
   */
  dropSourceObservations: (source: AircraftDataSource, callsigns?: string[]) => void

  /**
   * Take source drops whose aircraft and seeds are already found: here by `dropSourceObservations`, or by the main
   * window for an inset. They are sent on through the registered drop callback, then applied, with their removals
   * announced, or held during a buffer replay. With an imported file open, or no drops, nothing happens.
   */
  applySourceDrops: (drops: SourceDrop[]) => void

  pruneStaleAircraft: () => void
  startPruneTimer: () => void
  stopPruneTimer: () => void
  clear: () => void

  /** How many times timelines were loaded in place of what was there (`loadImportedTimelines`, `loadReplaySnapshots`) */
  loads: number

  // Getters - called by rendering
  getInterpolatedState: (callsign: string, now: number) => TimelineInterpolationResult | null
  /**
   * One frame's interpolated state of every aircraft that can be drawn in `range`; null works out every aircraft. An
   * aircraft beyond the range is left out before its position is worked out: its last rendered position and
   * reconciliation are dropped, and in live playback its display delay is settled at its target.
   */
  getInterpolatedStates: (now: number, range: DrawRange | null) => Map<string, TimelineInterpolationResult>
  getTimeline: (callsign: string) => AircraftTimeline | undefined
  /**
   * The timelines as a file saved now has them: every aircraft of the replay buffer's duration, also one no longer live,
   * with its recorded list, drawn whole: its live samples and those that left the timeline (pruned, dropped with their
   * source, or removed with the aircraft). An open file's are as they were loaded. The map is the same object while
   * neither the timelines nor the kept samples change, until the next prune. A buffer-replay frame draws from it; no
   * live frame reads it.
   */
  getRecordedTimelines: () => Map<string, AircraftTimeline>
  /**
   * The observations an aircraft is shown from now: in live playback its drawn list, a drop hold's point included;
   * in buffer replay its recorded list (`getRecordedTimelines`), and in imported playback its stored one.
   */
  getShownObservations: (callsign: string) => AircraftObservation[] | undefined

  /**
   * Get the data loading status for the overlay.
   * Returns whether we have aircraft in range and whether any are ready to render.
   */
  getDataLoadingStatus: () => {
    /** True if at least one aircraft is in range (has any observations) */
    hasAircraftInRange: boolean
    /** True if at least one aircraft has 2+ observations (ready to interpolate) */
    hasReadyAircraft: boolean
  }

  /**
   * Clear interpolation state (lastRenderedPositions and reconciliationStates).
   * Called when seeking/scrubbing to force aircraft to jump to the correct position
   * instead of smoothly transitioning from the old position.
   */
  clearInterpolationState: () => void

  // Replay support
  /**
   * Load serialized timelines into the store for imported replay playback.
   * Clears existing data and populates timelines from SerializedTimeline[].
   * Used for both v2 replay imports and diagnostic imports.
   */
  loadImportedTimelines: (serialized: SerializedTimeline[]) => void

  /**
   * Load legacy v1 replay snapshots into the timeline store.
   * Converts lossy VatsimSnapshot[] into observation timelines.
   * Used only for backward compatibility with v1 export files.
   */
  loadReplaySnapshots: (snapshots: VatsimSnapshot[]) => void

  /**
   * Get the time range of loaded replay data.
   * Returns null if no replay data is loaded.
   */
  getReplayTimeRange: () => { start: number; end: number } | null
}

/**
 * Interpolate between two values
 */
function lerp(a: number, b: number, t: number): number {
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
function lerpBlended(a: number, b: number, t: number, blend: number): number {
  const linearT = t
  const smoothT = smoothstep(t)
  const blendedT = linearT + (smoothT - linearT) * blend
  return a + (b - a) * blendedT
}

/**
 * Interpolate heading with wraparound (0-360)
 */
function lerpHeading(a: number, b: number, t: number): number {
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
function calculateHeadingFromDelta(lat1: number, lon1: number, lat2: number, lon2: number): number | null {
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
function isHeadingReliable(obs: AircraftObservation): boolean {
  return obs.headingIsTrue
}

/**
 * Extrapolate position from an observation along its track at the given speed
 */
function extrapolatePosition(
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

  // Extrapolate altitude using vertical rate if available
  // verticalRate is in feet per minute (fpm), need to convert to meters
  const FEET_TO_METERS = 0.3048
  let altitude = obs.altitude
  if (obs.verticalRate !== null) {
    // Use actual ADS-B vertical rate
    const altitudeChangeMeters = obs.verticalRate * FEET_TO_METERS * minutes
    altitude = Math.max(0, obs.altitude + altitudeChangeMeters)
  }
  // If no verticalRate, keep altitude constant (no way to estimate without history)

  return {
    latitude: obs.latitude + latOffset,
    longitude: obs.longitude + lonOffset,
    altitude,
  }
}

// ============================================================================
// DYNAMIC DISPLAY DELAY
// ============================================================================

/** The cadence-carrying intervals of a drawn list. */
interface CadenceIntervals {
  /** Intervals in milliseconds (most recent last) */
  intervals: number[]
  /** At least one interval counted, and each was a still interval of a stopped aircraft (counted as VNAS_CADENCE_MS) */
  allStill: boolean
}

/**
 * The receive intervals between consecutive on-time observations (`onTimeGoingBack`) among the last `maxIntervals`
 * that carry the source's cadence (`carriesCadence`). A late sample's receive time says nothing of the cadence. While
 * the newest sample is stopped, an interval between two vNAS samples the aircraft stood still across, up to
 * VNAS_PREFERENCE_THRESHOLD_MS, counts as VNAS_CADENCE_MS.
 *
 * @param observations - Array of observations (oldest first), the list the aircraft is drawn from
 *                       (`filterObservationsForSource`)
 * @param maxIntervals - Number of consecutive on-time pairs, newest last, to look at
 * @param newestStopped - Whether the list's newest sample is a stopped vNAS sample (`isNewestStill`)
 * @param hovers - Whether the aircraft's type is one that hovers (`isHoveringType`)
 * @returns The intervals, and whether every one was a stopped aircraft's still interval
 */
function calculateObservationIntervals(
  observations: AircraftObservation[],
  maxIntervals: number,
  newestStopped: boolean,
  hovers: boolean,
): CadenceIntervals {
  const intervals: number[] = []
  let stillCount = 0
  const onTime = newestOnTimeSamples(observations, maxIntervals + 1)

  for (let i = 0; i < onTime.length - 1; i++) {
    const previous = onTime[i]
    const next = onTime[i + 1]
    const interval = next.receivedAt - previous.receivedAt
    if (interval <= 0) continue
    const isStill = newestStopped && interval <= VNAS_PREFERENCE_THRESHOLD_MS
    if (isStill && isStillVnasInterval(previous, next, hovers)) {
      intervals.push(VNAS_CADENCE_MS)
      stillCount++
    } else if (carriesCadence(previous, next, interval)) {
      intervals.push(interval)
    }
  }

  return { intervals, allStill: stillCount > 0 && stillCount === intervals.length }
}

/**
 * Whether two consecutive observations are vNAS samples the aircraft stood still across: less far apart than
 * STOPPED_SPEED_KTS covers in the time between them or in VNAS_STOP_WINDOW_MS, whichever is shorter, and, for a type
 * that hovers, with its height still too, since one climbing straight up is moving. The distance is capped because a
 * slow taxi across a long gap would otherwise read as parked.
 */
function isStillVnasInterval(previous: AircraftObservation, next: AircraftObservation, hovers: boolean): boolean {
  if (previous.source !== 'vnas' || next.source !== 'vnas') return false
  const stillWithinMs = Math.min(next.observedAt - previous.observedAt, VNAS_STOP_WINDOW_MS)
  const stillWithinM = (knotsToMps(STOPPED_SPEED_KTS) * stillWithinMs) / 1000
  return stepMeters(previous, next) < stillWithinM && (!hovers || isHeightStill(previous, next))
}

/** Whether the height above ground held from one sample to the next (`isLevelStep`), or one of them carries none. */
function isHeightStill(previous: AircraftObservation, next: AircraftObservation): boolean {
  if (previous.heightAboveGround === undefined || next.heightAboveGround === undefined) return true
  return isLevelStep(previous.heightAboveGround, next.heightAboveGround)
}

/**
 * Whether the newest observation is a stopped vNAS sample for the display delay: `isNewestStopped`, and for a type that
 * hovers its height did not move over the last step either.
 */
function isNewestStill(observations: AircraftObservation[], callsign: string, aircraftType: string | null): boolean {
  if (!isNewestStopped(observations, callsign, aircraftType)) return false
  if (!isHoveringType(aircraftType)) return true
  const newest = observations[observations.length - 1]
  const previous = vnasSampleOneStepBefore(observations, newest)
  return previous === null || isHeightStill(previous, newest)
}

/**
 * Whether the newest observation of a list is a stopped vNAS sample for the prune rules, and for the display delay's
 * (`isNewestStill`): it is one
 * (`isStoppedVnasSample`), or it is on the ground and its trailing still run spans at least VNAS_STOP_WINDOW_MS. The
 * stop test looks back only VNAS_STOP_WINDOW_MS, so it misses a parked aircraft whose samples come further apart; the
 * run crosses still gaps of any length. Exported for tests.
 */
export function isNewestStopped(
  observations: AircraftObservation[],
  callsign: string,
  aircraftType: string | null,
): boolean {
  const newest = observations[observations.length - 1]
  if (newest?.source !== 'vnas') return false
  if (isStoppedVnasSample(observations, observations.length - 1, callsign, aircraftType)) return true
  const onGround = isAtRestingHeight(newest, restingHeightFor(callsign, aircraftType), aircraftType)
  return onGround && stillRunSpanMs(observations, newest, isHoveringType(aircraftType)) >= VNAS_STOP_WINDOW_MS
}

/**
 * How long a list's trailing still run (`stillRunStartAt`) spans up to its newest sample (ms). A run back to the oldest
 * sample is measured from the list's first vNAS sample, so a lone sample spans 0.
 */
function stillRunSpanMs(observations: AircraftObservation[], newest: AircraftObservation, hovers: boolean): number {
  const firstVnas = observations.find((obs) => obs.source === 'vnas') ?? newest
  return newest.observedAt - Math.max(stillRunStartAt(observations, hovers), firstVnas.observedAt)
}

/**
 * Whether a sample's height over the aircraft's resting height (`rest`; the raw height while it has none) is at or
 * below the contact exit height. Never for a sample without a height. A type that hovers has no resting height, and vNAS
 * is silent for it while nothing changes, on the ground or in a still hover: a raw height of HOVER_MAX_REST_METERS or
 * less.
 */
function isAtRestingHeight(sample: AircraftObservation, rest: number | null, aircraftType: string | null): boolean {
  const height = sample.heightAboveGround
  if (isHoveringType(aircraftType)) return height !== undefined && height <= HOVER_MAX_REST_METERS
  return height !== undefined && height - (rest ?? 0) <= CONTACT_EXIT_HEIGHT_METERS
}

/**
 * Per sample, its still run's start (`stillRunStartAt`), the observed time of the sample before it in the list that
 * start was found in, and whether it was found for a type that hovers. A value holds no observation: each sample
 * keeping the one before it alive would keep every pruned sample of a parked run. Exported for tests.
 */
export const stillRunStartCache = new WeakMap<
  AircraftObservation,
  { previousObservedAt: number | null; hovers: boolean; startAt: number }
>()

/**
 * Where a list's trailing still run starts, the place the aircraft came to rest: the observed time of the run's first
 * sample, going back from the newest sample over still vNAS steps (`isStillVnasInterval`). Display time before it
 * still shows the aircraft moving, so the stopped delay rules wait for display time to reach it. A run back to the
 * list's oldest sample starts at -Infinity, since before that sample the aircraft is drawn held there, at rest. Found
 * once per sample, the sample before it in the list, and whether the type hovers. Exported for tests.
 */
export function stillRunStartAt(observations: AircraftObservation[], hovers: boolean): number {
  const walked: number[] = []
  let startAt = Number.NEGATIVE_INFINITY
  for (let i = observations.length - 1; i >= 0; i--) {
    const previous = i > 0 ? observations[i - 1] : null
    const cached = stillRunStartCache.get(observations[i])
    if (cached?.hovers === hovers && cached.previousObservedAt === (previous?.observedAt ?? null)) {
      startAt = cached.startAt
      break
    }
    walked.push(i)
    if (previous !== null && !isStillVnasInterval(previous, observations[i], hovers)) {
      startAt = observations[i].observedAt
      break
    }
  }
  for (const i of walked) {
    stillRunStartCache.set(observations[i], {
      previousObservedAt: i > 0 ? observations[i - 1].observedAt : null,
      hovers,
      startAt,
    })
  }
  return startAt
}

/**
 * Whether the interval between two consecutive observations is the source's cadence: both are from the same source,
 * it is at most VNAS_PREFERENCE_THRESHOLD_MS, and it is at most CADENCE_ANY_MOTION_MAX_MS or the aircraft moved
 * across it. Moved is measured from the two positions, never from a groundspeed field: VATSIM_MOVING_MIN_SPEED_KTS for two VATSIM
 * reports, STOPPED_SPEED_KTS for any other source. A still aircraft's silence, a change of source and a dropout past
 * the source fallback are not cadence.
 */
function carriesCadence(previous: AircraftObservation, next: AircraftObservation, interval: number): boolean {
  if (previous.source !== next.source || interval > VNAS_PREFERENCE_THRESHOLD_MS) return false
  if (interval <= CADENCE_ANY_MOTION_MAX_MS) return true
  const movingKts = next.source === 'vatsim' ? VATSIM_MOVING_MIN_SPEED_KTS : STOPPED_SPEED_KTS
  return stepSpeedKts(previous, next) >= movingKts
}

/**
 * Whether each sample marks a stop, decided once per sample: only the samples before it decide it. A decision made
 * with one resting height (or none) is made again once the aircraft's resting height is another, or its type becomes or
 * stops being one that hovers.
 */
const stoppedSampleCache = new WeakMap<
  AircraftObservation,
  { stopped: boolean; rest: number | null; hovers: boolean }
>()

/**
 * Whether the sample at `index` is a vNAS sample of an aircraft standing on the ground, so the silence after it is
 * parking. On the ground takes a height over the aircraft's resting height (`restingHeightFor`) at or below the
 * contact exit height (the raw height while it has none): vNAS's ground flag is the 50/80 ft label flag, so a sample
 * without a height is never held. Exported for tests.
 */
export function isStoppedVnasSample(
  observations: AircraftObservation[],
  index: number,
  callsign: string,
  aircraftType: string | null,
): boolean {
  const sample = observations[index]
  const rest = restingHeightFor(callsign, aircraftType)
  const hovers = isHoveringType(aircraftType)
  const cached = stoppedSampleCache.get(sample)
  if (cached !== undefined && cached.rest === rest && cached.hovers === hovers) return cached.stopped
  const stopped =
    sample.source === 'vnas' && isAtRestingHeight(sample, rest, aircraftType) && hasStopped(observations, sample)
  stoppedSampleCache.set(sample, { stopped, rest, hovers })
  return stopped
}

/**
 * Whether a vNAS sample shows the aircraft stopped: its last step is under STOPPED_SPEED_KTS, and so is the step
 * before it or its speed over the stop window.
 *
 * Two slow steps catch a stop that vNAS goes quiet right after; the window catches a creep whose single steps vNAS
 * repeats. The last step keeps a roll whose window still lags from reading as stopped. A step is measured only between
 * samples at least REPEAT_DELIVERY_MAX_MS apart, so copies of one sample delivered together never count as still steps.
 * The samples before it are picked by observed time, so one that arrives late counts at the time it was observed.
 *
 * Every speed is measured, never taken from the reported groundspeed: a sample with no vNAS sample in the
 * VNAS_STOP_WINDOW_MS before it is not stopped. The window sample is older than the previous one, so the two slow
 * measurements always cover two different spans.
 */
function hasStopped(observations: AircraftObservation[], sample: AircraftObservation): boolean {
  const previous = vnasSampleOneStepBefore(observations, sample)
  if (!previous || stepSpeedKts(previous, sample) >= STOPPED_SPEED_KTS) return false
  const beforePrevious = vnasSampleOneStepBefore(observations, previous)
  if (beforePrevious && stepSpeedKts(beforePrevious, previous) < STOPPED_SPEED_KTS) return true
  const windowStart = newestVnasSampleIn(
    observations,
    sample.observedAt - 2 * VNAS_STOP_WINDOW_MS,
    Math.min(sample.observedAt - VNAS_STOP_WINDOW_MS, previous.observedAt - 1),
  )
  return windowStart !== null && stepSpeedKts(windowStart, sample) < STOPPED_SPEED_KTS
}

/**
 * Forget what was decided for the stored samples observed after a sample that arrives late, so each is decided again
 * with it: where their still run starts, and after a vNAS sample whether they show a stop.
 */
function forgetStopDecisionsAfter(observations: AircraftObservation[], late: AircraftObservation): void {
  for (let i = observations.length - 1; i >= 0 && observations[i].observedAt > late.observedAt; i--) {
    stillRunStartCache.delete(observations[i])
    if (late.source !== 'vnas') continue
    stoppedSampleCache.delete(observations[i])
    stillSampleCache.delete(observations[i])
  }
}

/** `isStillVnasSample` per vNAS sample, decided once: only the samples before it decide it */
const stillSampleCache = new WeakMap<AircraftObservation, boolean>()

/**
 * Whether a vNAS sample shows the aircraft stopped: `hasStopped` holds for it, or its step from the previous vNAS
 * sample, however long before it, is under STOPPED_SPEED_KTS and that sample is itself stopped. That sample must still
 * be stored, so the limits are MAX_OBSERVATION_AGE_MS and MAX_OBSERVATIONS_PER_AIRCRAFT. The chain carries a stop
 * across a vNAS silence to the samples after it; a takeoff's single repeated position does not chain, since the sample
 * before it is moving.
 */
function isStillVnasSample(observations: AircraftObservation[], sample: AircraftObservation): boolean {
  const cached = stillSampleCache.get(sample)
  if (cached !== undefined) return cached
  const previous = newestVnasSampleIn(observations, Number.NEGATIVE_INFINITY, sample.observedAt - 1)
  const still =
    hasStopped(observations, sample) ||
    (previous !== null &&
      stepSpeedKts(previous, sample) < STOPPED_SPEED_KTS &&
      isStillVnasSample(observations, previous))
  stillSampleCache.set(sample, still)
  return still
}

/**
 * Whether the bracket's earlier sample shows the aircraft stopped (`isStillVnasSample`) and the bracket's horizontal
 * step is under CONTACT_HOLD_MAX_ARM_STEP_M. False with no bracket (extrapolating or held) and for a sample from another
 * source.
 */
function bracketStartsStopped(
  observations: AircraftObservation[],
  before: AircraftObservation | null,
  after: AircraftObservation | null,
): boolean {
  if (!before || !after || before.source !== 'vnas') return false
  if (stepMeters(before, after) >= CONTACT_HOLD_MAX_ARM_STEP_M) return false
  return isStillVnasSample(observations, before)
}

/**
 * Whether a parked aircraft's bracket is held at its earlier sample until the last vNAS cadence before its later one.
 *
 * The earlier sample is a stopped vNAS sample (`isStoppedVnasSample`) and the later one a vNAS sample more than
 * VNAS_CADENCE_MS after it. An aircraft drawn elsewhere through the silence (VATSIM showed it moving) is held where it
 * was drawn: the position starts from the drawn spot (`rampStartDisplayTime`).
 *
 * Args:
 *   timeline: The aircraft's timeline (callsign and type, for its resting height).
 *   observations: The drawn list the bracket was picked from.
 *   before: The bracket's earlier sample.
 *   after: The bracket's later sample.
 *
 * Returns:
 *   True when the bracket is held, then moved over its last cadence.
 */
function holdsUntilLastCadence(
  timeline: AircraftTimeline,
  observations: AircraftObservation[],
  before: AircraftObservation,
  after: AircraftObservation,
): boolean {
  if (before.source !== 'vnas' || after.source !== 'vnas') return false
  if (after.observedAt - before.observedAt <= VNAS_CADENCE_MS) return false
  const index = indexOfObservation(observations, before)
  return index >= 0 && isStoppedVnasSample(observations, index, timeline.callsign, timeline.metadata.aircraftType)
}

/** Whether a recorded sample is the last one of a run the aircraft was removed with (`sourceEnd`). None in live is. */
function isLastBeforeGone(sample: AircraftObservation): boolean {
  return sample.sourceEnd?.gone === true
}

/**
 * The fraction of a bracket drawn at a display time, read by every field lerped across the bracket.
 *
 * A bracket whose earlier sample is the last before the aircraft was gone (`isLastBeforeGone`) is held at that sample
 * right up to the later one, whatever their sources: the aircraft came back there, it did not move there.
 * A bracket held until its last cadence (`holdsUntilLastCadence`) ramps linearly from 0 to 1 over the last
 * VNAS_CADENCE_MS before its later sample; any other bracket's fraction is the share of the whole bracket elapsed.
 * Both are pure functions of display time, so a display time that steps back draws what it drew going forward.
 *
 * Args:
 *   timeline: The aircraft's timeline.
 *   observations: The drawn list the bracket was picked from.
 *   before: The bracket's earlier sample, or null without a bracket.
 *   after: The bracket's later sample, or null without a bracket.
 *   displayTime: The displayed instant (ms).
 *
 * Returns:
 *   t: The fraction (1 without a bracket or for an empty one).
 *   ramps: Whether the bracket is held until its last cadence, or up to its later sample.
 *   held: Whether it is still held at the earlier sample (ramps and t is 0).
 */
function bracketFraction(
  timeline: AircraftTimeline,
  observations: AircraftObservation[],
  before: AircraftObservation | null,
  after: AircraftObservation | null,
  displayTime: number,
): { t: number; ramps: boolean; held: boolean } {
  if (!before || !after) return { t: 1, ramps: false, held: false }
  if (isLastBeforeGone(before)) {
    const held = displayTime < after.observedAt
    return { t: held ? 0 : 1, ramps: true, held }
  }
  if (!holdsUntilLastCadence(timeline, observations, before, after)) {
    const interval = after.observedAt - before.observedAt
    return { t: interval > 0 ? (displayTime - before.observedAt) / interval : 1, ramps: false, held: false }
  }
  const rampFrom = after.observedAt - VNAS_CADENCE_MS
  const t = Math.min(1, Math.max(0, (displayTime - rampFrom) / VNAS_CADENCE_MS))
  return { t, ramps: true, held: t === 0 }
}

/**
 * The ground track drawn across a bracket: lerped at the bracket fraction `t` when both samples carry one, else the
 * carried one, else (VATSIM carries none) the bearing from the earlier sample to the later one when they lie far
 * enough apart for a reliable bearing. While the bracket is held at its earlier sample, none, as the PARKED hold
 * reports: the bearing never points the nose at a sample not yet moved toward.
 */
function bracketGroundTrack(
  before: AircraftObservation,
  after: AircraftObservation,
  t: number,
  held: boolean,
): number | null {
  if (held) return null
  if (before.groundTrack !== null && after.groundTrack !== null)
    return lerpHeading(before.groundTrack, after.groundTrack, t)
  const carried = after.groundTrack ?? before.groundTrack
  const interval = after.observedAt - before.observedAt
  if (carried !== null || interval <= 0) return carried
  const distanceMeters =
    haversineDistanceFt(before.latitude, before.longitude, after.latitude, after.longitude) * FEET_TO_METERS
  // At least 3 m (over typical GPS noise of 2-5 m) or 0.5 m/s on average over the interval: VATSIM's 15 s intervals
  // meet 3 m at pushback speeds; vNAS's 1 s intervals need at least a slow taxi
  const minDistanceForInterval = Math.max(3.0, 0.5 * (interval / 1000))
  return distanceMeters > minDistanceForInterval
    ? calculateBearing(before.latitude, before.longitude, after.latitude, after.longitude)
    : null
}

/**
 * When a reconciliation toward a bracket's later sample starts moving: at `displayTime`, or for a bracket held until
 * its last cadence (`ramps`), no earlier than VNAS_CADENCE_MS before the later sample, so the aircraft stays where it
 * was drawn until then.
 */
function rampStartDisplayTime(displayTime: number, after: AircraftObservation, ramps: boolean): number {
  return ramps ? Math.max(displayTime, after.observedAt - VNAS_CADENCE_MS) : displayTime
}

/**
 * The share of a reconciliation drawn at `displayTime`, from its start time to the later sample's, capped at 1. A held
 * bracket's (`ramps`) is also floored at 0, so a display time stepped back before its start draws the start spot.
 */
function reconciliationFraction(
  startDisplayTime: number,
  after: AircraftObservation,
  displayTime: number,
  ramps: boolean,
): number {
  const duration = after.observedAt - startDisplayTime
  if (duration <= 0) return 1
  const fraction = Math.min(1, (displayTime - startDisplayTime) / duration)
  return ramps ? Math.max(0, fraction) : fraction
}

/**
 * Groundspeed and vertical rate drawn across a bracket at fraction `t`. While held at the earlier sample, both 0, as
 * the PARKED hold reports. The vertical rate prefers the samples' own (lerped when both carry one); without them it is
 * the altitude change over `spanMs`: the bracket's interval, or one cadence for a bracket held until its last, however
 * late its sample was received.
 */
function bracketRates(
  before: AircraftObservation,
  after: AircraftObservation,
  t: number,
  held: boolean,
  spanMs: number,
): { groundspeed: number; verticalRate: number | null } {
  if (held) return { groundspeed: 0, verticalRate: 0 }
  const groundspeed = lerp(before.groundspeed, after.groundspeed, t)
  if (before.verticalRate !== null && after.verticalRate !== null) {
    return { groundspeed, verticalRate: lerp(before.verticalRate, after.verticalRate, t) }
  }
  const reported = after.verticalRate ?? before.verticalRate
  if (reported !== null || spanMs <= 0) return { groundspeed, verticalRate: reported }
  // Metres per minute, in fpm as ADS-B reports it
  return { groundspeed, verticalRate: (after.altitude - before.altitude) / (spanMs / 60000) / 0.3048 }
}

/**
 * The newest vNAS sample at least REPEAT_DELIVERY_MAX_MS older than `sample`, so never a copy delivered with it, and
 * within VNAS_STOP_WINDOW_MS of it.
 */
function vnasSampleOneStepBefore(
  observations: AircraftObservation[],
  sample: AircraftObservation,
): AircraftObservation | null {
  const to = sample.observedAt - REPEAT_DELIVERY_MAX_MS
  return newestVnasSampleIn(observations, sample.observedAt - VNAS_STOP_WINDOW_MS, to)
}

/** How an aircraft is drawn past the sample it is extrapolated from. */
interface ForwardMotion {
  /** Speed (kt) and time (ms) whose product is the distance past the sample */
  speedKts: number
  travelMs: number
  /** Speed (kt) at this instant */
  drawnSpeedKts: number
  /** Whether it stands because its samples ended or it waits at its report, so it reports no track and no vertical rate */
  stands: boolean
  /** Whether it waits at its report for the next one (`waitsAtReport`) */
  waits: boolean
}

/** The speeds a vNAS aircraft's samples end with at `before`, its steps measured (`vnasSampleOneStepBefore`). */
function endSpeedsAt(observations: AircraftObservation[], before: AircraftObservation): EndSpeeds {
  const previous = vnasSampleOneStepBefore(observations, before)
  const beforePrevious = previous && vnasSampleOneStepBefore(observations, previous)
  return {
    chordKts: before.groundspeed,
    lastKts: previous && stepSpeedKts(previous, before),
    prevKts: previous && beforePrevious && stepSpeedKts(beforePrevious, previous),
  }
}

/**
 * The speed (kt) a vNAS aircraft had before its last VNAS_STOP_WINDOW_MS: the stored speed of the newest vNAS sample one
 * to two windows before `before`. It is 0 when vNAS was silent instead, since the aircraft then stood: no sample is in
 * that window but an older one exists, or the one there is the first after SPEED_GAP_MS or more, whose stored speed is a
 * seed. That silence is measured from a sample at least REPEAT_DELIVERY_MAX_MS older, since a copy of the first sample
 * after it carries the same seed. Null with no vNAS sample that old at all.
 */
function earlierSpeedKts(observations: AircraftObservation[], before: AircraftObservation): number | null {
  const windowEnd = before.observedAt - VNAS_STOP_WINDOW_MS
  const earlier = newestVnasSampleIn(observations, Number.NEGATIVE_INFINITY, windowEnd)
  if (!earlier) return null
  if (earlier.observedAt < windowEnd - VNAS_STOP_WINDOW_MS) return 0
  const preceding = newestVnasSampleIn(
    observations,
    Number.NEGATIVE_INFINITY,
    earlier.observedAt - REPEAT_DELIVERY_MAX_MS,
  )
  const followsSilence = preceding !== null && earlier.observedAt - preceding.observedAt >= SPEED_GAP_MS
  return followsSilence ? 0 : earlier.groundspeed
}

/**
 * Whether an aircraft is on a takeoff roll: it gained SAMPLES_END_MAX_GAIN_KTS or more on its earlier speed and is still
 * gaining, its last step faster than its stored speed by more than SAMPLES_END_MIN_STEP_LEAD_KTS.
 */
function isOnTakeoffRoll({ chordKts, lastKts }: EndSpeeds, earlierKts: number): boolean {
  if (lastKts === null || lastKts - chordKts <= SAMPLES_END_MIN_STEP_LEAD_KTS) return false
  return chordKts - earlierKts >= SAMPLES_END_MAX_GAIN_KTS
}

/**
 * The speed (kt) a taxiing vNAS aircraft carries into the silence after `before`, which is taken as it stopping. Null for
 * any other aircraft: not a vNAS sample at resting height (`rest`), at SAMPLES_END_MAX_SPEED_KTS or over, on a takeoff
 * roll, or with no earlier speed to tell a roll by.
 */
function taxiSpeedAtSamplesEnd(
  observations: AircraftObservation[],
  before: AircraftObservation,
  rest: number | null,
  aircraftType: string | null,
): number | null {
  if (before.source !== 'vnas' || !isAtRestingHeight(before, rest, aircraftType)) return null
  const speeds = endSpeedsAt(observations, before)
  const speedKts = speedAtSamplesEnd(speeds)
  if (speedKts >= SAMPLES_END_MAX_SPEED_KTS) return null
  const earlierKts = earlierSpeedKts(observations, before)
  return earlierKts === null || isOnTakeoffRoll(speeds, earlierKts) ? null : speedKts
}

/**
 * What the vNAS sample at `index` says about the silence around it, for the contact of a type that hovers. The aircraft
 * stands after a stopped sample, and after one the taxi rule brings it to a stand from; vNAS sends each second while
 * anything moves, so it stood at most about a second later. It moved when it lies further from the sample before it than
 * the taxi rule expects it to roll out (`isBeyondRollOut`).
 */
export function silenceAround(
  observations: AircraftObservation[],
  index: number,
  callsign: string,
  aircraftType: string | null,
): SilenceAround {
  const sample = observations[index]
  const rest = restingHeightFor(callsign, aircraftType)
  const previous = newestVnasSampleIn(observations, Number.NEGATIVE_INFINITY, sample.observedAt - 1)
  const taxiKts = previous && taxiSpeedAtSamplesEnd(observations, previous, rest, aircraftType)
  return {
    stands:
      isStoppedVnasSample(observations, index, callsign, aircraftType) ||
      taxiSpeedAtSamplesEnd(observations, sample, rest, aircraftType) !== null,
    moved: previous !== null && isBeyondRollOut(previous, sample, taxiKts),
  }
}

/**
 * Whether a vNAS sample lies further from the one before it than the aircraft rolls out from there, at the speed the
 * taxi rule gives it (`taxiSpeedAtSamplesEnd`; null for no roll-out), plus STOPPED_SPEED_KTS over the time between them.
 */
function isBeyondRollOut(previous: AircraftObservation, sample: AircraftObservation, taxiKts: number | null): boolean {
  const elapsedMs = sample.observedAt - previous.observedAt
  const rollOutMeters =
    taxiKts === null ? 0 : (knotsToMps(taxiKts) * travelPastSamplesEnd(taxiKts, elapsedMs).travelMs) / 1000
  return stepMeters(previous, sample) >= rollOutMeters + (knotsToMps(STOPPED_SPEED_KTS) * elapsedMs) / 1000
}

/**
 * How an aircraft is drawn `elapsedMs` of display time past `before`, the sample it is extrapolated from. A taxiing vNAS
 * aircraft (`taxiSpeedAtSamplesEnd`) slows and stands (`travelPastSamplesEnd`); any other moves on at its stored speed
 * for up to MAX_EXTRAPOLATION_TIME.
 */
function motionPastSample(
  observations: AircraftObservation[],
  before: AircraftObservation,
  rest: number | null,
  aircraftType: string | null,
  elapsedMs: number,
): ForwardMotion {
  const taxiKts = taxiSpeedAtSamplesEnd(observations, before, rest, aircraftType)
  if (taxiKts === null) {
    const travelMs = Math.min(elapsedMs, MAX_EXTRAPOLATION_TIME)
    return { speedKts: before.groundspeed, travelMs, drawnSpeedKts: before.groundspeed, stands: false, waits: false }
  }
  const travel = travelPastSamplesEnd(taxiKts, elapsedMs)
  return { speedKts: taxiKts, ...travel, stands: travel.drawnSpeedKts === 0, waits: false }
}

/** The speed, track and vertical rate an extrapolated aircraft reports: none of them once it stands. */
function ratesPastSample(
  motion: ForwardMotion,
  groundTrack: number | null,
  verticalRate: number | null,
): { groundspeed: number; groundTrack: number | null; verticalRate: number | null } {
  if (motion.stands) return { groundspeed: 0, groundTrack: null, verticalRate: 0 }
  return { groundspeed: motion.drawnSpeedKts, groundTrack, verticalRate }
}

/**
 * Offer a stored observation to its aircraft's resting height and to that of the type it is filed under. One whose
 * groundspeed is a seed teaches neither, since it can read as standing while the aircraft flies low.
 */
function recordObservationRest(callsign: string, observation: AircraftObservation, type: string | null): void {
  if (observation.groundspeedIsSeed) return
  recordRestingSample(callsign, type, observation.heightAboveGround, observation.groundspeed, observation.source)
}

/**
 * The last real type each source named for an aircraft, by source, and the newest real type any non-vNAS source
 * (VATSIM, RealTraffic) named.
 */
interface ReportedTypes {
  bySource: Partial<Record<AircraftDataSource, string>>
  newestNonVnas: string | null
}

/**
 * What each source last named, per callsign, for as long as its timeline lives (`forgetAircraftRest`); never
 * serialized.
 */
const reportedTypesByCallsign = new Map<string, ReportedTypes>()

/** Forget an aircraft's own resting height and the types its sources named, as when its timeline is removed. */
function forgetAircraftRest(callsign: string): void {
  forgetCallsign(callsign)
  reportedTypesByCallsign.delete(callsign)
}

/**
 * Remember the type a source names for an aircraft, and forget the aircraft's own resting height when the source names
 * a different type than it last did (`isRestingTypeChange`): vNAS (a simulator swap) always; another source (a refile)
 * only for an aircraft vNAS has never named, since vNAS reports the aircraft actually flown. Each source is compared
 * with its own last type only, so a source naming its first type is no change, and a missing or placeholder type never
 * replaces the one remembered.
 */
function rememberReportedType(callsign: string, source: AircraftDataSource, type: string | null): ReportedTypes {
  const reported = reportedTypesByCallsign.get(callsign) ?? { bySource: {}, newestNonVnas: null }
  if (!namesType(type)) return reported
  const fromVnas = source === 'vnas'
  const comparesHere = fromVnas || reported.bySource.vnas === undefined
  if (comparesHere && isRestingTypeChange(reported.bySource[source], type)) forgetCallsign(callsign)
  const next: ReportedTypes = {
    bySource: { ...reported.bySource, [source]: type },
    newestNonVnas: fromVnas ? reported.newestNonVnas : type,
  }
  reportedTypesByCallsign.set(callsign, next)
  return next
}

/**
 * Merge an observation's metadata into its timeline's (`mergeAircraftMetadata`) and set the type the aircraft is drawn
 * as, which also keys its resting height and files its vNAS samples: the last type vNAS named once vNAS has named one,
 * else the newest type a non-vNAS source named, else the merged one.
 */
function mergeObservationMetadata(
  callsign: string,
  existing: AircraftMetadata | undefined,
  observation: AircraftObservation,
  metadata: AircraftMetadata,
): AircraftMetadata {
  const merged = mergeAircraftMetadata(existing, metadata)
  const reported = rememberReportedType(callsign, observation.source, metadata.aircraftType)
  return { ...merged, aircraftType: reported.bySource.vnas ?? reported.newestNonVnas ?? merged.aircraftType }
}

/** Horizontal distance (m) from `from` to `to`. */
function stepMeters(from: AircraftObservation, to: AircraftObservation): number {
  return haversineDistanceFt(from.latitude, from.longitude, to.latitude, to.longitude) * FEET_TO_METERS
}

/** Speed in knots from `from` to `to` over the time between them. */
function stepSpeedKts(from: AircraftObservation, to: AircraftObservation): number {
  return mpsToKnots(stepMeters(from, to) / ((to.observedAt - from.observedAt) / 1000))
}

/**
 * The newest stored observation from the given source, or null when there is none.
 * The minimum-spacing check compares against this so a sample from one source never
 * causes a sample from another source to be dropped.
 */
function lastObservationOfSource(
  observations: AircraftObservation[],
  source: AircraftObservation['source'],
): AircraftObservation | null {
  for (let i = observations.length - 1; i >= 0; i--) {
    if (observations[i].source === source) return observations[i]
  }
  return null
}

/** The stored vNAS sample received last, when it is late (`onTimeGoingBack`), else null. */
function lateVnasSampleReceivedLast(stored: AircraftObservation[]): AircraftObservation | null {
  let last: AircraftObservation | null = null
  let isLate = false
  const isOnTimeNext = onTimeGoingBack()
  for (let i = stored.length - 1; i >= 0; i--) {
    if (stored[i].source !== 'vnas') continue
    const isOnTime = isOnTimeNext(stored[i])
    if (last !== null && stored[i].receivedAt <= last.receivedAt) continue
    last = stored[i]
    isLate = !isOnTime
  }
  return isLate ? last : null
}

/**
 * The first vNAS sample observed after the host's clock was set back, when a new sample shows that it was, else null.
 * It was when the new sample and the vNAS sample received before it are both late, stand in time order, and have the
 * same `observedAt - receivedAt` within CLOCK_STEP_OFFSET_TOLERANCE_MS.
 */
function hostClockStepStart(
  stored: AircraftObservation[],
  observation: AircraftObservation,
  newestOfSource: AircraftObservation,
): AircraftObservation | null {
  if (observation.source !== 'vnas' || observation.observedAt >= newestOfSource.observedAt) return null
  const previous = lateVnasSampleReceivedLast(stored)
  if (!previous || previous.observedAt >= observation.observedAt) return null
  const previousOffsetMs = previous.observedAt - previous.receivedAt
  const offsetMs = observation.observedAt - observation.receivedAt
  return Math.abs(offsetMs - previousOffsetMs) <= CLOCK_STEP_OFFSET_TOLERANCE_MS ? previous : null
}

/** The stored samples a new one takes its place among, and by how much the host's clock stepped (ms; 0 for no step). */
interface Admission {
  stored: AircraftObservation[]
  clockStepMs: number
}

/**
 * The stored samples with those observed before the host's clock was set back moved onto the clock `stepStart` was the
 * first to be observed on. The step is how much its `observedAt - receivedAt` differs from that of `newestBefore`, the
 * newest sample observed before it. The moved vNAS samples are copies, so all that was decided for them is decided
 * again, as it is for `stepStart`; other sources' samples keep their times.
 */
function onSteppedClock(
  stored: AircraftObservation[],
  stepStart: AircraftObservation,
  newestBefore: AircraftObservation,
): Admission {
  const clockStepMs = stepStart.observedAt - stepStart.receivedAt - (newestBefore.observedAt - newestBefore.receivedAt)
  const moved = stored.map((obs) =>
    obs.source !== 'vnas' || obs === stepStart ? obs : { ...obs, observedAt: obs.observedAt + clockStepMs },
  )
  stillRunStartCache.delete(stepStart)
  stoppedSampleCache.delete(stepStart)
  stillSampleCache.delete(stepStart)
  return { stored: moved.sort(byObservedAt), clockStepMs }
}

/** The delay state with the display time it carries moved by a step of the host's clock (`onSteppedClock`). */
function delayOnSteppedClock(state: DynamicDelayState | undefined, clockStepMs: number): DynamicDelayState | undefined {
  if (!state || clockStepMs === 0) return state
  const { lastAnchorOffsetMs, lastDisplayTime } = state
  return {
    ...state,
    lastAnchorOffsetMs: lastAnchorOffsetMs === undefined ? undefined : lastAnchorOffsetMs + clockStepMs,
    lastDisplayTime: lastDisplayTime === undefined ? undefined : lastDisplayTime + clockStepMs,
  }
}

/** Whether a sample was received within MIN_OBSERVATION_INTERVAL after the newest one of its source, `lastObs`. */
function comesTooSoon(lastObs: AircraftObservation, observation: AircraftObservation): boolean {
  const sinceLast = observation.receivedAt - lastObs.receivedAt
  return sinceLast >= 0 && sinceLast < MIN_OBSERVATION_INTERVAL
}

/**
 * The stored samples a new one takes its place among (`insertByObservedAt`), or null when it arrives within
 * MIN_OBSERVATION_INTERVAL after the newest sample of its source and is skipped.
 *
 * `receivedAt` is a PC-clock time, so it steps back when the clock is set back (a time sync, a manual change). The new
 * sample's source then loses its stored samples observed at or after it, which keeps its samples in time order.
 *
 * vNAS's `observedAt` is the host's clock, which can step back alone: the page's clock follows up to a minute later,
 * and a remote browser's never does. The second new sample shows that step (`hostClockStepStart`), and the vNAS samples
 * observed before it shift by it, as the display time does (`delayOnSteppedClock`), so the aircraft is drawn on without
 * a stand or a jump: left where they are, they would stay the newest until the clock passes them again. A lone late
 * sample takes its place by observed time.
 */
function admitObservation(stored: AircraftObservation[], observation: AircraftObservation): Admission | null {
  const lastObs = lastObservationOfSource(stored, observation.source)
  if (!lastObs) return { stored, clockStepMs: 0 }
  if (comesTooSoon(lastObs, observation)) return null
  if (observation.receivedAt >= lastObs.receivedAt) {
    const stepStart = hostClockStepStart(stored, observation, lastObs)
    return stepStart ? onSteppedClock(stored, stepStart, lastObs) : { stored, clockStepMs: 0 }
  }
  const kept = stored.filter((o) => o.source !== observation.source || o.observedAt < observation.observedAt)
  return { stored: kept, clockStepMs: 0 }
}

/**
 * `admitObservation` for an aircraft's live timeline: a step of the host's clock also moves what is recorded of it.
 */
function admitToTimeline(existing: AircraftTimeline, observation: AircraftObservation): Admission | null {
  const admitted = admitObservation(existing.observations, observation)
  if (admitted?.clockStepMs) moveRecordOnSteppedClock(existing.callsign, existing.observations, admitted.clockStepMs)
  return admitted
}

/**
 * The stored samples with a new one in its place by observed time: after the last one observed at or before it, so
 * samples of one observed time keep the order they were received in.
 */
function insertByObservedAt(stored: AircraftObservation[], observation: AircraftObservation): AircraftObservation[] {
  let end = stored.length
  while (end > 0 && stored[end - 1].observedAt > observation.observedAt) end--
  return [...stored.slice(0, end), observation, ...stored.slice(end)]
}

/**
 * Filter observations to prefer vNAS when recent.
 * This is the same logic used in interpolateTimeline for consistency.
 *
 * Requires at least two vNAS samples before excluding VATSIM. With a single
 * vNAS observation we have no movement to interpolate against — `findBracketingObservations`
 * would return [obs, null] and extrapolate from a stationary point, freezing the
 * aircraft until the second vNAS observation arrives. Mixing in VATSIM until then
 * gives us a valid bracketing pair and continuous motion.
 *
 * A mixed list leaves out every other source's late report (`withoutLateReports`), so display time never moves back on
 * one. A report received before vNAS started for the aircraft is drawn.
 */
function filterObservationsForSource(observations: AircraftObservation[], now: number): AircraftObservation[] {
  const vnasOnly = vnasSamplesOf(observations)
  if (vnasOnly.length === 0) return observations
  return isVnasPreferred(vnasOnly, now) ? vnasOnly : withoutLateReports(observations)
}

function vnasSamplesOf(observations: AircraftObservation[]): AircraftObservation[] {
  return observations.filter((o) => o.source === 'vnas')
}

/** Whether vNAS samples are enough, and recent enough at `now`, to draw from them alone. */
function isVnasPreferred(vnasOnly: AircraftObservation[], now: number): boolean {
  return vnasOnly.length >= 2 && now - vnasOnly[vnasOnly.length - 1].receivedAt < VNAS_PREFERENCE_THRESHOLD_MS
}

type PerList<T> = WeakMap<AircraftObservation[], T>
const playedVnasSamples: PerList<AircraftObservation[]> = new WeakMap()
const playedWithoutLate: PerList<AircraftObservation[]> = new WeakMap()
const playedAnchors: PerList<AircraftObservation> = new WeakMap()

/** What `make` gives for a list that no longer changes, worked out once for it. */
function oncePerList<T>(cache: PerList<T>, list: AircraftObservation[], make: (list: AircraftObservation[]) => T): T {
  const known = cache.get(list)
  if (known !== undefined) return known
  const made = make(list)
  cache.set(list, made)
  return made
}

/** `filterObservationsForSource` for a list played outside live, long but unchanged from frame to frame. */
function filterPlayedList(observations: AircraftObservation[], now: number): AircraftObservation[] {
  const vnasOnly = oncePerList(playedVnasSamples, observations, vnasSamplesOf)
  if (vnasOnly.length === 0) return observations
  return isVnasPreferred(vnasOnly, now) ? vnasOnly : oncePerList(playedWithoutLate, observations, withoutLateReports)
}

/**
 * Whether a VATSIM report is not newer (by observedAt) than the newest stored observation, so storing it would put
 * stale data into the middle of the timeline.
 */
function isStaleVatsimReport(stored: AircraftObservation[], observation: AircraftObservation): boolean {
  if (observation.source !== 'vatsim') return false
  const newest = stored[stored.length - 1]
  return newest !== undefined && observation.observedAt <= newest.observedAt
}

/** Whether a sample would be refused: a stale VATSIM report, or one within MIN_OBSERVATION_INTERVAL of its source's newest. */
function isRefused(stored: AircraftObservation[], observation: AircraftObservation): boolean {
  if (isStaleVatsimReport(stored, observation)) return true
  const lastObs = lastObservationOfSource(stored, observation.source)
  return lastObs !== null && comesTooSoon(lastObs, observation)
}

/** When a stale VATSIM report last named the aircraft, carried to its next timeline; null for a new aircraft. */
function carriedListedAt(existing: AircraftTimeline | undefined): number | null {
  return existing?.lastListedAt ?? null
}

/**
 * Whether the prune keeps a timeline: it received data within AIRCRAFT_TIMEOUT, or VATSIM listed it within
 * AIRCRAFT_TIMEOUT (`lastListedAt`) and either its newest stored observation is stopped (`isNewestStopped`) or it
 * received data within LISTED_AIRCRAFT_TIMEOUT_MS. So a parked aircraft stays while it is listed, and a moving one
 * long enough for VATSIM's next newer report.
 */
function survivesPrune(timeline: AircraftTimeline, now: number): boolean {
  const { callsign, observations, metadata, lastReceivedAt, lastListedAt } = timeline
  if (now - lastReceivedAt <= AIRCRAFT_TIMEOUT) return true
  if (lastListedAt === null || now - lastListedAt > AIRCRAFT_TIMEOUT) return false
  return (
    now - lastReceivedAt <= LISTED_AIRCRAFT_TIMEOUT_MS || isNewestStopped(observations, callsign, metadata.aircraftType)
  )
}

/** The newest observation that carries a height above ground, or null when none does. */
export function newestHeightSample(observations: AircraftObservation[]): AircraftObservation | null {
  for (let i = observations.length - 1; i >= 0; i--) {
    if (observations[i].heightAboveGround !== undefined) return observations[i]
  }
  return null
}

/** The samples a frame is drawn from, and the fraction drawn between them */
interface DrawnBracket {
  /** The bracket's earlier sample, or the sample held or extrapolated from; null before the first drawn sample */
  before: AircraftObservation | null
  /** The bracket's later sample, or null without a bracket; before the first drawn sample, the sample read */
  after: AircraftObservation | null
  /** The bracket fraction drawn (`bracketFraction`), read only with a bracket */
  t: number
}

/**
 * A report this far (m) from a silent hovering type's last sample shows that the aircraft left it: an estimate, beyond a
 * hover's drift and the rounding of VATSIM's positions
 */
const SILENT_HOVER_MAX_DRIFT_METERS = 50

/**
 * A report whose altitude is over this far (25 ft) from a silent hovering type's last sample's shows that it climbed or
 * descended since. Over the largest step in the reported altitude of a parked aircraft in a recorded session (18.4 ft)
 */
const SILENT_HOVER_CLIMB_MIN_METERS = 25 * FEET_TO_METERS

/**
 * The farthest (m) from its bracket's own position an aircraft is drawn over the ground the source reads there: an
 * estimate, over the frame a new bracket starts behind (2 m at 80 kt and 20 fps)
 */
const SOURCE_GROUND_MAX_OFFSET_METERS = 10

/** Whether a report shows an aircraft moving, or elsewhere than a silent hovering type's last sample. */
function hasLeftHover(sample: AircraftObservation, report: AircraftObservation): boolean {
  if (report.groundspeed >= VATSIM_MOVING_MIN_SPEED_KTS) return true
  return stepMeters(sample, report) >= SILENT_HOVER_MAX_DRIFT_METERS
}

/**
 * The height above ground (m) of a silent hovering type at a sample or report drawn: its last sample's, and what the
 * altitude moved since when that is over SILENT_HOVER_CLIMB_MIN_METERS.
 */
function silentHeightAt(sample: AircraftObservation, height: number, drawn: AircraftObservation): number {
  const climbed = drawn.altitude - sample.altitude
  return Math.abs(climbed) > SILENT_HOVER_CLIMB_MIN_METERS ? height + climbed : height
}

/**
 * The height a hovering type is drawn at through the silence after its newest sample with one: that sample's, moved by
 * what the reports drawn show it climbed or descended (`silentHeightAt`); null once a report since, up to the newest one
 * drawn, shows that it left (`hasLeftHover`).
 */
function silentHoverHeight(
  observations: AircraftObservation[],
  sample: AircraftObservation,
  { before, after, t }: DrawnBracket & { before: AircraftObservation },
): number | null {
  const height = sample.heightAboveGround
  if (height === undefined) return null
  const newestDrawn = after ?? before
  for (let i = indexOfObservation(observations, sample) + 1; i < observations.length; i++) {
    if (observations[i].observedAt > newestDrawn.observedAt) break
    if (hasLeftHover(sample, observations[i])) return null
  }
  const from = silentHeightAt(sample, height, before)
  return after === null ? from : lerp(from, silentHeightAt(sample, height, after), t)
}

/**
 * Height above ground at the displayed instant.
 *
 * Lerped between two bracketing samples that both carry it; while extrapolating or held, the nearest sample's.
 * Null when a bracketing sample lacks it, and once the newest sample carrying it was received
 * `VNAS_PREFERENCE_THRESHOLD_MS` or more ago, so an aircraft fallen back to VATSIM is treated as a source
 * without height. A bracket held at the last sample before the aircraft was gone keeps that sample's
 * (`lastingBracketHeight`). A type that hovers keeps a height in both cases once display time has reached the newest sample with
 * one, until a report shows that it left (`silentHoverHeight`).
 *
 * Args:
 *   observations: The drawn list.
 *   bracket: The samples the frame is drawn from.
 *   now: The frame's time (ms).
 *   hovers: Whether the aircraft's type is one that hovers (`isHoveringType`).
 */
function heightAboveGroundAt(
  observations: AircraftObservation[],
  bracket: DrawnBracket,
  now: number,
  hovers: boolean,
): number | null {
  const newest = newestHeightSample(observations)
  if (!newest) return null
  const height = lastingBracketHeight(bracket, newest, now)
  if (height !== null || !hovers || !hasEarlierSample(bracket)) return height
  const lastHeard = lastHeardHeightSample(observations, bracket)
  if (!lastHeard || bracket.before.observedAt < lastHeard.observedAt) return height
  return silentHoverHeight(observations, lastHeard, bracket)
}

/**
 * The newest sample with a height above ground a live frame has when it draws a bracket. A list played outside live goes
 * on after the frame's own time, so there it is the newest one up to the bracket's earlier sample.
 */
function lastHeardHeightSample(
  observations: AircraftObservation[],
  { before }: DrawnBracket,
): AircraftObservation | null {
  if (isLivePlayback() || !before) return newestHeightSample(observations)
  return lastHeightSampleBy(observations, before.observedAt)
}

/** Whether a frame is drawn from a sample at or before display time, not only on the way to its first one. */
function hasEarlierSample(bracket: DrawnBracket): bracket is DrawnBracket & { before: AircraftObservation } {
  return bracket.before !== null
}

/**
 * A bracket's height above ground (`bracketHeight`), null once the `newest` sample with one was received
 * VNAS_PREFERENCE_THRESHOLD_MS or more ago. A bracket held at the last sample before the aircraft was gone keeps that
 * sample's for as long as it is held, whatever the later sample carries.
 */
function lastingBracketHeight(bracket: DrawnBracket, newest: AircraftObservation, now: number): number | null {
  const { before, after, t } = bracket
  if (before && after && t === 0 && isLastBeforeGone(before)) return before.heightAboveGround ?? null
  return now - newest.receivedAt < VNAS_PREFERENCE_THRESHOLD_MS ? bracketHeight(bracket) : null
}

/** The height above ground a bracket is drawn at, or its one sample's; null when a sample of it carries none. */
function bracketHeight({ before, after, t }: DrawnBracket): number | null {
  if (before && after) {
    if (before.heightAboveGround === undefined || after.heightAboveGround === undefined) return null
    return lerp(before.heightAboveGround, after.heightAboveGround, t)
  }
  return (before ?? after)?.heightAboveGround ?? null
}

/**
 * Whether `sourceGroundHeightAt` reads the ground where the aircraft is drawn: near the place the bracket gives, between
 * two samples that carry a height, or held at its first sample. Past the newest sample, on the way to the first one, or
 * while the aircraft is still drawn on its way back from a dropout, it is another place's.
 */
function isSourceGroundCurrent(
  { before, after, t }: DrawnBracket,
  drawn: { latitude: number; longitude: number },
): boolean {
  if (after?.heightAboveGround === undefined) return false
  if (before !== null && before.heightAboveGround === undefined) return false
  const from = before ?? after
  const latitude = lerp(from.latitude, after.latitude, t)
  const longitude = lerp(from.longitude, after.longitude, t)
  const meters = haversineDistanceFt(drawn.latitude, drawn.longitude, latitude, longitude) * FEET_TO_METERS
  return meters <= (before === null ? TERRAIN_RESAMPLE_DISTANCE_METERS : SOURCE_GROUND_MAX_OFFSET_METERS)
}

/** The ground's height in the source's own world at a sample (m, ellipsoidal), or null when it carries no height. */
function sampleSourceGround(sample: AircraftObservation | null): number | null {
  return sample?.heightAboveGround === undefined ? null : sample.altitude - sample.heightAboveGround
}

/**
 * The ground's height in the source's own world at the displayed instant (m, ellipsoidal): between two samples that
 * carry a height, else at the one of them that does, else at the newest such sample held; null without one.
 */
function sourceGroundHeightAt(observations: AircraftObservation[], bracket: DrawnBracket): number | null {
  const { before, after, t } = bracket
  const from = sampleSourceGround(before)
  const to = sampleSourceGround(after)
  if (from !== null && to !== null) return lerp(from, to, t)
  return from ?? to ?? sampleSourceGround(lastHeardHeightSample(observations, bracket))
}

/**
 * The run of height samples contact is entered on while an aircraft has no resting height: going back from `end` over
 * the drawn list, the shortest run of at least DROP_CONTACT_SETTLE_MIN_SAMPLES samples spanning at least
 * DROP_CONTACT_SETTLE_SPAN_MS. Exported for tests.
 *
 * @param observations - The drawn list, oldest first
 * @param end - The bracket's `after` sample while interpolating, else its `before` sample; null for no run
 * @returns The run's lowest, second-lowest and highest heights, or undefined when the samples back to the list's start
 *   do not span the run or a sample in the run carries no height
 */
export function settleRunEndingAt(
  observations: AircraftObservation[],
  end: AircraftObservation | null,
): SettleRun | undefined {
  if (end === null) return undefined
  const endIndex = indexOfObservation(observations, end)
  if (endIndex < 0) return undefined
  const run = emptySettleRun()
  for (let i = endIndex; i >= 0; i--) {
    const height = observations[i].heightAboveGround
    if (height === undefined) return undefined
    addToSettleRun(run, height)
    const spans = end.observedAt - observations[i].observedAt >= DROP_CONTACT_SETTLE_SPAN_MS
    if (spans && endIndex - i + 1 >= DROP_CONTACT_SETTLE_MIN_SAMPLES) return run
  }
  return undefined
}

/**
 * The heights of `end` and of the sample before it in the drawn list, on which a resting height learned only from
 * the aircraft's type is confirmed.
 *
 * @param observations - The drawn list, oldest first
 * @param end - The bracket's `after` sample while interpolating, else its `before` sample; null for no pair
 * @returns The pair, or undefined when `end` is not in the list or is its first sample, or either carries no height
 */
function lastTwoHeightsEndingAt(
  observations: AircraftObservation[],
  end: AircraftObservation | null,
): HeightPair | undefined {
  if (end === null) return undefined
  const endIndex = indexOfObservation(observations, end)
  if (endIndex < 1) return undefined
  const newest = end.heightAboveGround
  const previous = observations[endIndex - 1].heightAboveGround
  if (newest === undefined || previous === undefined) return undefined
  return { newest, previous }
}

/** A run of samples before any is added to it (`addToSettleRun`). */
function emptySettleRun(): SettleRun {
  return {
    lowest: Number.POSITIVE_INFINITY,
    secondLowest: Number.POSITIVE_INFINITY,
    highest: Number.NEGATIVE_INFINITY,
  }
}

/**
 * The run of samples a raised rest is taken from: going back over the drawn list from the sample at `endIndex`, the
 * shortest run spanning at least RAISED_REST_SPAN_MS.
 *
 * @returns The run, or undefined when the samples do not span it or one in it carries no height
 */
function raisedRestRunEndingAt(observations: AircraftObservation[], endIndex: number): RaisedRestRun | undefined {
  const end = observations[endIndex]
  const run = emptySettleRun()
  let maxSpeedKts = 0
  for (let i = endIndex; i >= 0; i--) {
    const sample = observations[i]
    if (sample.heightAboveGround === undefined) return undefined
    addToSettleRun(run, sample.heightAboveGround)
    if (end.observedAt - sample.observedAt >= RAISED_REST_SPAN_MS) {
      return { ...run, maxSpeedKts: Math.max(maxSpeedKts, stepSpeedKts(sample, end)) }
    }
    maxSpeedKts = Math.max(maxSpeedKts, sample.groundspeed)
  }
  return undefined
}

/** The second-lowest height of the 3 samples ending at `endIndex`; undefined with fewer or one without a height. */
function recentSecondLowestAt(observations: AircraftObservation[], endIndex: number): number | undefined {
  if (endIndex < 2) return undefined
  const run = emptySettleRun()
  for (let i = endIndex - 2; i <= endIndex; i++) {
    const height = observations[i].heightAboveGround
    if (height === undefined) return undefined
    addToSettleRun(run, height)
  }
  return run.secondLowest
}

/**
 * What contact over a raised rest reads of the drawn list.
 *
 * @param observations - The drawn list, oldest first
 * @param end - The bracket's `after` sample while interpolating, else its `before` sample; null for no input
 * @returns The input, or undefined when `end` is not in the list
 */
function raisedRestInputEndingAt(
  observations: AircraftObservation[],
  end: AircraftObservation | null,
): RaisedRestInput | undefined {
  const endIndex = end === null ? -1 : indexOfObservation(observations, end)
  if (end === null || endIndex < 0) return undefined
  return {
    endSpeedKts: end.groundspeed,
    endAt: end.observedAt,
    run: raisedRestRunEndingAt(observations, endIndex),
    recentSecondLowest: recentSecondLowestAt(observations, endIndex),
  }
}

/** Take one more sample's height into a run's lowest, second-lowest and highest heights. */
function addToSettleRun(run: SettleRun, height: number): void {
  if (height < run.lowest) {
    run.secondLowest = run.lowest
    run.lowest = height
  } else if (height < run.secondLowest) {
    run.secondLowest = height
  }
  run.highest = Math.max(run.highest, height)
}

/**
 * The interpolated state's ground flag, taken from the observation that supplies it.
 *
 * vNAS's flag is the 50/80 ft label hysteresis, not a ground contact, so without a height above ground at the
 * displayed instant (a replay recorded before the field, or a bracket that mixes in a sample without it) it is
 * null and the aircraft takes the blends of a source without ground state. The observation keeps its flag for labels.
 */
function drawingGroundFlag(flagSource: AircraftObservation, heightAboveGround: number | null): boolean | null {
  if (flagSource.source === 'vnas' && heightAboveGround === null) return null
  return flagSource.onGround
}

/**
 * Whether the flag source reports the aircraft airborne after the sample before it in the drawn list did not report it
 * on ground: two consecutive airborne samples, whatever the poll interval, so one wrong sample between on-ground ones
 * never counts. False for a vNAS flag source, whose flag is for labels only.
 */
function reportedAirborneOf(observations: AircraftObservation[], flagSource: AircraftObservation): boolean {
  if (flagSource.source === 'vnas' || flagSource.onGround !== false) return false
  const index = indexOfObservation(observations, flagSource)
  return index < 1 || observations[index - 1].onGround !== true
}

/**
 * Calculate the target display delay from observation intervals.
 * Uses the maximum recent interval plus a jitter buffer to ensure
 * we always have enough time for interpolation.
 *
 * Until there are enough observations to measure, the source's display delay is the target. When no interval in the
 * window carries cadence (a still aircraft, a change of source), the current target stays; a new aircraft takes the
 * source's delay.
 *
 * While the newest sample is stopped, a measured target is at least the vNAS cadence's (VNAS_CADENCE_MS plus the
 * jitter buffer).
 *
 * @param observations - Observations the intervals were measured from (the drawn list)
 * @param intervals - Recent observation intervals in ms that carry cadence
 * @param currentTarget - The aircraft's target delay so far, or null for a new aircraft
 * @param newestStopped - Whether the drawn list's newest sample is a stopped vNAS sample
 * @returns Target delay in milliseconds
 */
function calculateTargetDelay(
  observations: AircraftObservation[],
  intervals: number[],
  currentTarget: number | null,
  newestStopped: boolean,
): number {
  const tooFew = observations.length < DYNAMIC_DELAY_MIN_OBSERVATIONS
  if (!tooFew && intervals.length === 0 && currentTarget !== null) return currentTarget
  if (tooFew || intervals.length === 0) {
    const newest = observations[observations.length - 1]
    const sourceDelay = newest.displayDelay ?? SOURCE_DISPLAY_DELAYS[newest.source]
    return Math.max(DYNAMIC_DELAY_MIN_MS, Math.min(DYNAMIC_DELAY_MAX_MS, sourceDelay))
  }

  // Use max interval to handle worst-case timing
  const maxInterval = Math.max(...intervals, newestStopped ? VNAS_CADENCE_MS : 0)

  // Add jitter buffer and clamp to bounds
  const targetDelay = maxInterval + DYNAMIC_DELAY_JITTER_BUFFER_MS

  return Math.max(DYNAMIC_DELAY_MIN_MS, Math.min(DYNAMIC_DELAY_MAX_MS, targetDelay))
}

/** The target delay a drawn list gives (`calculateTargetDelay`), and the intervals it was measured from. */
function measuredDelay(
  drawn: AircraftObservation[],
  currentTarget: number | null,
  { callsign, aircraftType }: { callsign: string; aircraftType: string | null },
): CadenceIntervals & { targetDelayMs: number } {
  const newestStopped = isNewestStill(drawn, callsign, aircraftType)
  const hovers = isHoveringType(aircraftType)
  const cadence = calculateObservationIntervals(drawn, DYNAMIC_DELAY_INTERVAL_WINDOW, newestStopped, hovers)
  return { ...cadence, targetDelayMs: calculateTargetDelay(drawn, cadence.intervals, currentTarget, newestStopped) }
}

/**
 * Update dynamic delay state based on new observations.
 * Called when adding observations to update the interval history
 * and recalculate the target delay.
 *
 * A stopped aircraft whose every counted interval is a still one takes its target at once when the delay is above it,
 * since nothing in its window moved: an aircraft first seen parked at VATSIM's delay drops to the vNAS one as soon as
 * its vNAS samples show the stop. It waits until display time (estimated from the last live frame's anchor
 * offset) reaches the first sample of the still run (`stillRunStartAt`), so a taxi still being drawn is not cut short.
 * A drop hold and the last anchor offset carry over.
 *
 * @param existingState - Current dynamic delay state (or undefined for new aircraft)
 * @param observations - Current observation array (after adding new observation)
 * @param now - Current timestamp
 * @param aircraft - The aircraft's callsign and type, which decide whether its newest sample is stopped
 * @returns Updated dynamic delay state
 */
function updateDynamicDelayState(
  existingState: DynamicDelayState | undefined,
  observations: AircraftObservation[],
  now: number,
  aircraft: { callsign: string; aircraftType: string | null },
): DynamicDelayState {
  // Filter observations to prefer vNAS when active (same logic as interpolation)
  const filteredObs = filterObservationsForSource(observations, now)
  const hovers = isHoveringType(aircraft.aircraftType)
  const { intervals, allStill, targetDelayMs } = measuredDelay(
    filteredObs,
    existingState?.targetDelayMs ?? null,
    aircraft,
  )

  if (!existingState) {
    // New aircraft - start at the target (the source's display delay until intervals can be measured),
    // so the delay never has to ramp up from a short bootstrap value at the rate limit
    return {
      currentDelayMs: targetDelayMs,
      targetDelayMs,
      lastUpdateTime: now,
      intervalHistory: intervals,
      extrapolationBumpMs: 0,
    }
  }

  // Return updated state (currentDelayMs and extrapolationBumpMs will be smoothed at interpolation time)
  const anchor = oldestOnTimeSample(filteredObs)
  const anchorOffsetMs = existingState.lastAnchorOffsetMs ?? anchor.observedAt - anchor.receivedAt
  const displayTime = now + anchorOffsetMs - existingState.currentDelayMs
  const snaps = allStill && displayTime >= stillRunStartAt(filteredObs, hovers)
  return {
    currentDelayMs: snaps ? Math.min(existingState.currentDelayMs, targetDelayMs) : existingState.currentDelayMs,
    targetDelayMs,
    lastUpdateTime: existingState.lastUpdateTime,
    intervalHistory: intervals,
    extrapolationBumpMs: existingState.extrapolationBumpMs,
    dropHold: existingState.dropHold,
    lastAnchorOffsetMs: existingState.lastAnchorOffsetMs,
    lastDisplayTime: existingState.lastDisplayTime,
    lastDrawnPosition: existingState.lastDrawnPosition,
    lastDrawnHeightM: existingState.lastDrawnHeightM,
  }
}

/**
 * A timeline with one source's observations removed, or null when nothing is left.
 *
 * Args:
 *   timeline: The timeline to strip.
 *   source: The data source whose observations go.
 *   vatsimEntry: The aircraft's entry from the latest VATSIM pilot list, when VATSIM lists it.
 *     It becomes the newest observation (replacing any stored point at or after its
 *     observedAt), so the aircraft carries on from VATSIM's latest position with that
 *     batch's receive time instead of timing out on older points.
 *     Every observation of the dropped source goes; a hold at its newest sample lives in the delay state
 *     (`dropHoldPoint`), never in the timeline.
 *
 * Returns:
 *   The stripped timeline with lastSource and lastReceivedAt re-derived from its newest
 *   observation, or null when no observation remains.
 */
function withoutSource(
  timeline: AircraftTimeline,
  source: AircraftDataSource,
  vatsimEntry: HeldUpdate | null,
): AircraftTimeline | null {
  let observations = timeline.observations.filter((observation) => observation.source !== source)
  let metadata = timeline.metadata
  if (vatsimEntry) {
    const seed = vatsimEntry.observation
    observations = [...observations.filter((observation) => observation.observedAt < seed.observedAt), seed]
    // The seed is a VATSIM report like any other: an aircraft vNAS named keeps vNAS's type
    metadata = mergeObservationMetadata(timeline.callsign, metadata, seed, vatsimEntry.metadata)
  }
  if (observations.length === 0) return null

  const newest = observations[observations.length - 1]
  return {
    ...timeline,
    observations,
    metadata,
    lastSource: newest.source,
    lastReceivedAt: newest.receivedAt,
  }
}

/** The replay buffer's duration (ms). */
function bufferDurationMs(): number {
  return useSettingsStore.getState().memory.maxReplayDurationMinutes * 60_000
}

/**
 * The limit of what is kept of the samples that left the timelines: in live playback the replay buffer's duration and
 * KEPT_SAMPLES_MARGIN_MS, and in an inset, which opens no replay, the live timelines' own age limit. Never one outside
 * live playback (null).
 */
function keptLimit(now: number): KeptLimit | null {
  if (!isLivePlayback()) return null
  const maxAgeMs = isInsetContext() ? MAX_OBSERVATION_AGE_MS : bufferDurationMs() + KEPT_SAMPLES_MARGIN_MS
  return { at: now, maxAgeMs }
}

/** Keeps what the live limits took out of an aircraft's timeline (`pruneObservations`), except in an inset. */
function keepPruned(
  callsign: string,
  removed: AircraftObservation[],
  latest: Pick<AircraftTimeline, 'metadata' | 'lastSource' | 'lastReceivedAt'>,
): void {
  if (removed.length > 0 && !isInsetContext()) appendDropped(callsign, removed, latest)
}

/**
 * Keeps the samples of one source that a drop is about to strip from a timeline, for the files saved later and for an
 * instant replay.
 */
function keepDroppedRun(timeline: AircraftTimeline, source: AircraftDataSource, now: number): void {
  const { callsign, observations, metadata, lastSource, lastReceivedAt } = timeline
  const isSourceNewest = observations[observations.length - 1]?.source === source
  const stood = isSourceNewest && isNewestStopped(observations, callsign, metadata.aircraftType)
  const run = asRecorded(observations.filter((obs) => obs.source === source))
  const limit = keptLimit(now)
  const kept = droppedOf(callsign, limit)?.observations ?? []
  const all = [...kept, ...withRunEnd(run, { stood, gone: false }, now)]
  const sourceDroppedAt = run[run.length - 1].receivedAt
  keepDropped(callsign, { observations: all, metadata, lastSource, lastReceivedAt, sourceDroppedAt }, limit)
}

/**
 * Keeps the recorded list of an aircraft about to be removed, for the files saved later and for an instant replay, its
 * last sample marked as the end the aircraft is gone after. In an inset only for one a source drop took samples from,
 * before or with this removal (`isDropped`). Called before the aircraft's resting height is forgotten, which tells
 * whether it stood.
 *
 * @returns The timeline to keep for diagnostic capture: the recorded one when a source drop took samples from the
 *   aircraft within MAX_OBSERVATION_AGE_MS, else the aircraft's own
 */
function keepRemoved(timeline: AircraftTimeline, now: number, isDropped: boolean): AircraftTimeline {
  const { callsign, metadata, lastSource, lastReceivedAt } = timeline
  interruptLag(callsign)
  const limit = keptLimit(now)
  const kept = droppedOf(callsign, limit)
  if (isInsetContext() && !kept && !isDropped) return timeline
  const hadDrop = isDropped || hadSourceDropWithin(callsign, now, MAX_OBSERVATION_AGE_MS)
  const recorded = recordedObservations(kept?.observations ?? [], asRecorded(timeline.observations))
  const stood = isNewestStopped(recorded, callsign, metadata.aircraftType)
  const observations = withRunEnd(recorded, { stood, gone: true }, now)
  const sourceDroppedAt = hadDrop ? lastReceivedAt : null
  keepDropped(callsign, { observations, metadata, lastSource, lastReceivedAt, sourceDroppedAt }, limit)
  return hadDrop ? { ...timeline, observations, drawnWhole: true } : timeline
}

/**
 * The timelines as recorded (`getRecordedTimelines`), each with the lag live drew it with (`lagTrackOf`). A recorded list
 * holds copies of the samples: what is decided once per sample (`stoppedSampleCache`, `stillSampleCache`) depends
 * on the samples before it, which are others in the live list.
 */
function buildRecordedTimelines(timelines: Map<string, AircraftTimeline>): Map<string, AircraftTimeline> {
  const recorded = new Map<string, AircraftTimeline>()
  const record = (timeline: AircraftTimeline, kept: AircraftObservation[]) => {
    const observations = recordedObservations(kept, asRecorded(timeline.observations)).map((obs) => ({ ...obs }))
    const aircraft = { callsign: timeline.callsign, aircraftType: timeline.metadata.aircraftType }
    const measure: MeasureDelay = (samples, target) => measuredDelay(samples, target, aircraft).targetDelayMs
    const lagTrack = lagTrackOf(observations, loggedLags(timeline.callsign), measure)
    recorded.set(timeline.callsign, { ...timeline, observations, drawnWhole: true, lagTrack })
  }
  for (const [callsign, timeline] of timelines) {
    record(timeline, droppedOf(callsign, null)?.observations ?? [])
  }
  for (const callsign of droppedCallsigns()) {
    const kept = droppedOf(callsign, null)
    if (!kept || timelines.has(callsign)) continue
    const { metadata, lastSource, lastReceivedAt } = kept
    const gone = { callsign, observations: [], metadata, lastSource, lastReceivedAt, lastListedAt: null }
    record(gone, kept.observations)
  }
  return recorded
}

/** The recorded timelines last built, and what they were built from; null while none are kept. */
let keptRecording: {
  timelines: Map<string, AircraftTimeline>
  revision: number
  recorded: Map<string, AircraftTimeline>
} | null = null

/** The recorded timelines, built again only once the timelines map or what is kept beside it is another. */
function recordedTimelines(timelines: Map<string, AircraftTimeline>): Map<string, AircraftTimeline> {
  const revision = droppedRevision()
  if (keptRecording?.timelines !== timelines || keptRecording.revision !== revision) {
    keptRecording = { timelines, revision, recorded: buildRecordedTimelines(timelines) }
  }
  return keptRecording.recorded
}

/** The timelines a frame draws from: in buffer replay the recorded ones, else those given. */
function drawnTimelines(timelines: Map<string, AircraftTimeline>): Map<string, AircraftTimeline> {
  return useReplayStore.getState().playbackMode === 'replay' ? recordedTimelines(timelines) : timelines
}

/** Where and when the last live frame drew an aircraft, from its delay state. */
interface LastDrawnFrame {
  displayTime: number | undefined
  position: PriorFrameState['lastRenderedPos']
  heightAboveGround: number | undefined
}

/**
 * The point a source drop holds an aircraft at (`DropHold`), when its VATSIM pilot record (the seed) is older by
 * observed time than that point: the dropped source's newest sample, and for an aircraft the last frame drew past it,
 * that sample at the last live frame's display time and drawn position, so the hold freezes display time where it is
 * and neither moves back. Making the hold and releasing it use one threshold: the aircraft stays where it was last drawn until a VATSIM
 * report is newer. Null without a pilot record, where the drop strips the source and holds nothing, and when the
 * record is at least as new as the point.
 */
function dropHoldPoint(
  timeline: AircraftTimeline,
  source: AircraftDataSource,
  vatsimEntry: HeldUpdate | null,
  lastFrame: LastDrawnFrame,
): AircraftObservation | null {
  if (!vatsimEntry) return null
  const newestDropped = lastObservationOfSource(timeline.observations, source)
  if (!newestDropped) return null
  const point = drawnHoldPoint(newestDropped, lastFrame)
  return vatsimEntry.observation.observedAt < point.observedAt ? point : null
}

/**
 * The instant a drop holds an aircraft at: the dropped source's newest sample, or for an aircraft the last frame drew
 * past it, that sample at the frame's display time and position, and at the height above ground it drew, if any.
 */
function drawnHoldPoint(newestDropped: AircraftObservation, lastFrame: LastDrawnFrame): AircraftObservation {
  const { displayTime, position } = lastFrame
  if (displayTime === undefined || !position || displayTime <= newestDropped.observedAt) return newestDropped
  const { latitude, longitude, altitude } = position
  const heightAboveGround = lastFrame.heightAboveGround ?? newestDropped.heightAboveGround
  return { ...newestDropped, latitude, longitude, altitude, heightAboveGround, observedAt: displayTime }
}

/**
 * Build a lookup from callsign to that aircraft's entry in the latest VATSIM pilot list,
 * timed as that batch was (its update timestamp, and the time this client received it).
 *
 * Finds nothing when the dropped source is VATSIM itself, or when the pilot list is not
 * current: VATSIM is not polling (a non-Live vNAS environment, the RealTraffic data
 * source) or its last successful fetch is older than AIRCRAFT_TIMEOUT (fetch backoff).
 * A stale list would keep aircraft alive that VATSIM no longer reports.
 */
function vatsimEntryLookup(droppedSource: AircraftDataSource): (callsign: string) => VatsimTimelineEntry | undefined {
  const { allPilots, lastVatsimTimestamp, isPolling, lastUpdate } = useVatsimStore.getState()
  if (droppedSource === 'vatsim' || !isPolling || !lastUpdate) return () => undefined

  const batchReceivedAt = lastUpdate.getTime()
  if (Date.now() - batchReceivedAt > AIRCRAFT_TIMEOUT) return () => undefined

  const pilots = new Map(allPilots.map((pilot) => [pilot.callsign, pilot]))
  return (callsign) => {
    const pilot = pilots.get(callsign)
    return pilot ? pilotToTimelineEntry(pilot, lastVatsimTimestamp || batchReceivedAt, batchReceivedAt) : undefined
  }
}

/**
 * The drops of a source that come now: of each listed aircraft, or of all when none are listed, that has samples of the
 * source in its timeline or held for it, with its entry in the latest VATSIM pilot list as the seed.
 */
function findDrops(source: AircraftDataSource, callsigns: string[] | undefined): SourceDrop[] {
  const { timelines } = useAircraftTimelineStore.getState()
  const findVatsimEntry = vatsimEntryLookup(source)
  const at = Date.now()
  const held = new Set(heldCallsigns(source))
  const hasSource = (callsign: string) =>
    held.has(callsign) || timelines.get(callsign)?.observations.some((observation) => observation.source === source)
  return [...new Set(callsigns ?? [...timelines.keys(), ...held])]
    .filter(hasSource)
    .map((callsign) => ({ callsign, source, seed: findVatsimEntry(callsign) ?? null, at }))
}

/** The delay state of an aircraft a drop stripped to `stripped`, with the drop's hold if it makes one. */
function delayAfterDrop(
  timeline: AircraftTimeline,
  stripped: AircraftTimeline,
  drop: SourceDrop,
  lastDelay: DynamicDelayState | undefined,
): DynamicDelayState {
  const newest = stripped.observations[stripped.observations.length - 1]
  const delay = updateDynamicDelayState(lastDelay, stripped.observations, newest.receivedAt, {
    callsign: drop.callsign,
    aircraftType: stripped.metadata.aircraftType,
  })
  const holdPoint = dropHoldPoint(timeline, drop.source, drop.seed, {
    displayTime: lastDelay?.lastDisplayTime,
    position: lastDelay?.lastDrawnPosition,
    heightAboveGround: lastDelay?.lastDrawnHeightM,
  })
  return { ...delay, dropHold: holdPoint ? { point: holdPoint, since: drop.at } : undefined }
}

/**
 * Strips the dropped sources from the timelines as of each drop's own time, for live playback: an aircraft with a seed
 * or another source left keeps its timeline, and any other is removed. Everything it needs is in the drops.
 *
 * @returns The callsigns removed, which the caller announces
 */
function applyDrops(drops: SourceDrop[]): string[] {
  const state = useAircraftTimelineStore.getState()
  const { dynamicDelays } = state
  const timelines = new Map(state.timelines)
  const recentlyRemoved = new Map(state.recentlyRemoved)
  const lastKnownHeadings = new Map(state.lastKnownHeadings)
  const lastRenderedPositions = new Map(state.lastRenderedPositions)
  const updatedDelays = new Map(dynamicDelays)
  const reconciliationStates = new Map(state.reconciliationStates)
  const removedCallsigns: string[] = []
  let changed = false

  for (const drop of drops) {
    const { callsign, source, seed, at } = drop
    const timeline = timelines.get(callsign)
    if (!timeline?.observations.some((observation) => observation.source === source)) continue
    changed = true

    const stripped = withoutSource(timeline, source, seed)
    if (stripped) {
      keepDroppedRun(timeline, source, at)
      timelines.set(callsign, stripped)
      updatedDelays.set(callsign, delayAfterDrop(timeline, stripped, drop, dynamicDelays.get(callsign)))
      continue
    }

    const recorded = keepRemoved(timeline, at, true)
    forgetAircraftRest(callsign)
    timelines.delete(callsign)
    recentlyRemoved.set(callsign, { timeline: recorded, dynamicDelay: dynamicDelays.get(callsign), removedAt: at })
    lastKnownHeadings.delete(callsign)
    lastRenderedPositions.delete(callsign)
    updatedDelays.delete(callsign)
    reconciliationStates.delete(callsign)
    removedCallsigns.push(callsign)
  }

  // A hub disconnect for an aircraft with no vNAS observations changes nothing;
  // skip the store update so subscribers do not see fresh map identities.
  if (changed) {
    useAircraftTimelineStore.setState({
      timelines,
      recentlyRemoved,
      lastKnownHeadings,
      lastRenderedPositions,
      dynamicDelays: updatedDelays,
      reconciliationStates,
    })
  }
  return removedCallsigns
}

/**
 * Takes aircraft out of the timelines, each as of its own time, for live playback, and keeps what was recorded of them.
 *
 * @returns The callsigns that had a timeline, which the caller announces
 */
function removeTimelines(removals: HeldRemoval[]): string[] {
  const state = useAircraftTimelineStore.getState()
  const listed = removals.filter(({ callsign }) => state.timelines.has(callsign))
  if (listed.length === 0) return []
  const timelines = new Map(state.timelines)
  const recentlyRemoved = new Map(state.recentlyRemoved)
  const lastKnownHeadings = new Map(state.lastKnownHeadings)
  const lastRenderedPositions = new Map(state.lastRenderedPositions)
  const dynamicDelays = new Map(state.dynamicDelays)
  const reconciliationStates = new Map(state.reconciliationStates)
  for (const { callsign, at } of listed) {
    const timeline = timelines.get(callsign)
    if (!timeline) continue
    const recorded = keepRemoved(timeline, at, false)
    forgetAircraftRest(callsign)
    timelines.delete(callsign)
    recentlyRemoved.set(callsign, { timeline: recorded, dynamicDelay: dynamicDelays.get(callsign), removedAt: at })
    lastKnownHeadings.delete(callsign)
    lastRenderedPositions.delete(callsign)
    dynamicDelays.delete(callsign)
    reconciliationStates.delete(callsign)
  }
  useAircraftTimelineStore.setState({
    timelines,
    recentlyRemoved,
    lastKnownHeadings,
    lastRenderedPositions,
    dynamicDelays,
    reconciliationStates,
  })
  return listed.map(({ callsign }) => callsign)
}

/** Announce removed aircraft to insets and in-process listeners in one batch. */
function announceRemovals(callsigns: string[]): void {
  if (callsigns.length === 0) return
  removalBroadcastCallback?.(callsigns)
  notifyAircraftRemoved(callsigns)
}

/**
 * Apply smooth delay transition.
 * Both increases and decreases are rate-limited to prevent visible position jumps:
 * - Decreases at DYNAMIC_DELAY_MAX_DECREASE_RATE (avoid running out of buffer too fast)
 * - Increases at DYNAMIC_DELAY_MAX_INCREASE_RATE (avoid displayTime regressing on
 *   source flips like vNAS→VATSIM where target jumps from ~1.2s to ~15s)
 * Extrapolation bump is included and decays over time.
 * The elapsed time is clamped to [0, DYNAMIC_DELAY_MAX_ELAPSED_MS], so a backward scrub never runs the
 * limit in reverse and a long gap between frames (a return to live, a hidden tab) never snaps the delay.
 *
 * While the newest drawn sample is stopped, decreases run at DYNAMIC_DELAY_STOPPED_DECREASE_RATE instead.
 *
 * @param state - Current dynamic delay state
 * @param now - Current timestamp
 * @param isExtrapolating - Whether we're currently extrapolating
 * @param newestStopped - Whether the drawn list's newest sample is a stopped vNAS sample and display time has reached
 *                        the first sample of its still run
 * @returns Updated current delay and new state
 */
export function applyDelayTransition(
  state: DynamicDelayState,
  now: number,
  isExtrapolating: boolean,
  newestStopped: boolean,
): { delayMs: number; updatedState: DynamicDelayState } {
  const { currentDelayMs, targetDelayMs, lastUpdateTime, extrapolationBumpMs } = state
  const elapsed = Math.max(0, Math.min(DYNAMIC_DELAY_MAX_ELAPSED_MS, now - lastUpdateTime))

  // Calculate new extrapolation bump
  let newExtrapolationBump = extrapolationBumpMs

  if (isExtrapolating) {
    // Extrapolation detected - ensure we have at least the minimum bump.
    // Only set the bump if it's less than the target bump value (don't accumulate).
    // This prevents runaway delay increases while still reacting to extrapolation.
    newExtrapolationBump = Math.min(
      Math.max(newExtrapolationBump, DYNAMIC_DELAY_EXTRAPOLATION_BUMP_MS),
      DYNAMIC_DELAY_MAX_MS - targetDelayMs, // Don't exceed max
    )
  } else if (newExtrapolationBump > 0) {
    // Decay the bump when not extrapolating
    const decay = (elapsed / 1000) * DYNAMIC_DELAY_EXTRAPOLATION_DECAY_RATE
    newExtrapolationBump = Math.max(0, newExtrapolationBump - decay)
  }

  // Effective target includes the extrapolation bump
  const effectiveTarget = Math.min(DYNAMIC_DELAY_MAX_MS, targetDelayMs + newExtrapolationBump)

  let newDelay: number

  if (effectiveTarget >= currentDelayMs) {
    // Increasing delay - rate limit to prevent visible displayTime regression.
    // Aircraft will move slightly slower than wall-clock during the increase but won't jump.
    const maxIncrease = (elapsed / 1000) * DYNAMIC_DELAY_MAX_INCREASE_RATE
    newDelay = Math.min(effectiveTarget, currentDelayMs + maxIncrease)
  } else {
    // Decreasing delay - rate limit to avoid running out of buffer.
    const rate = newestStopped ? DYNAMIC_DELAY_STOPPED_DECREASE_RATE : DYNAMIC_DELAY_MAX_DECREASE_RATE
    const maxDecrease = (elapsed / 1000) * rate
    newDelay = Math.max(effectiveTarget, currentDelayMs - maxDecrease)
  }

  return {
    delayMs: newDelay,
    updatedState: {
      ...state,
      currentDelayMs: newDelay,
      lastUpdateTime: now,
      extrapolationBumpMs: newExtrapolationBump,
    },
  }
}

/**
 * The drop hold a live frame draws with: the state's, until VNAS_PREFERENCE_THRESHOLD_MS has passed since the drop.
 * Null outside live playback.
 */
function activeDropHold(liveState: DynamicDelayState | null, now: number): DropHold | null {
  const hold = liveState?.dropHold
  if (!hold || now - hold.since >= VNAS_PREFERENCE_THRESHOLD_MS) return null
  return hold
}

/**
 * The list a frame draws an aircraft from: the stored observations `filterObservationsForSource` picks, or all of a
 * recorded timeline's that is `drawnWhole` (in an instant replay, of its stretch by `now`), and in front of those
 * observed after it, a live drop hold's point.
 */
function drawnList(
  timeline: AircraftTimeline,
  now: number,
  liveState: DynamicDelayState | null,
): { stored: AircraftObservation[]; hold: DropHold | null; observations: AircraftObservation[] } {
  const filter = isLivePlayback() ? filterObservationsForSource : filterPlayedList
  const whole = timeline.lagTrack ? stretchAt(timeline.observations, now).samples : timeline.observations
  const stored = timeline.drawnWhole ? whole : filter(whole, now)
  const hold = activeDropHold(liveState, now)
  const observations = hold ? [hold.point, ...stored.filter((o) => o.observedAt > hold.point.observedAt)] : stored
  return { stored, hold, observations }
}

/**
 * The anchor offset a live frame draws with. An offset at or over the last frame's (`lastAnchorOffsetMs`) is taken at
 * once; a lower one, which would move display time back, is reached by lowering the last one by at most
 * (1 - DISPLAY_TIME_MIN_RATE) of the elapsed time, so display time keeps moving forward at DISPLAY_TIME_MIN_RATE or
 * faster. The elapsed time is clamped as the delay's is (DYNAMIC_DELAY_MAX_ELAPSED_MS).
 */
function carriedAnchorOffset(liveState: DynamicDelayState, rawOffsetMs: number, now: number): number {
  const last = liveState.lastAnchorOffsetMs
  if (last === undefined || rawOffsetMs >= last) return rawOffsetMs
  const elapsed = Math.max(0, Math.min(DYNAMIC_DELAY_MAX_ELAPSED_MS, now - liveState.lastUpdateTime))
  return Math.max(rawOffsetMs, last - (1 - DISPLAY_TIME_MIN_RATE) * elapsed)
}

/** A sample display time hangs on: its observed time plus the time since its receipt, less the display delay */
type DisplayAnchor = Pick<AircraftObservation, 'observedAt' | 'receivedAt'>

/**
 * What a frame's display time hangs on, and its display delay: in an instant replay now itself and the whole lag of its
 * track (`displayLagAt`), else the anchor sample and the given delay.
 */
function frameTiming(
  timeline: AircraftTimeline,
  now: number,
  other: { anchor: DisplayAnchor; delayMs: number },
): { anchor: DisplayAnchor; delayMs: number } {
  if (!timeline.lagTrack) return other
  return { anchor: { observedAt: now, receivedAt: now }, delayMs: displayLagAt(timeline.lagTrack, now) }
}

/** The oldest on-time sample of a stored drawn list (`oldestOnTimeSample`), of a played one worked out once. */
function anchorSampleOf(stored: AircraftObservation[]): AircraftObservation {
  return isLivePlayback() ? oldestOnTimeSample(stored) : oncePerList(playedAnchors, stored, oldestOnTimeSample)
}

/**
 * The displayed instant of a frame.
 *
 * Display time hangs on the frame's anchor (`frameTiming`), never on a drop hold's point: the anchor's observed time plus
 * the time since its receipt, less the delay. In live playback (`liveState` set) a backward change of the anchor's offset
 * is carried (`carriedAnchorOffset`), and display time stops at `holdUntil`, a drop hold's point while nothing newer is
 * drawn, so the lag behind now grows 1:1 while the aircraft is held.
 */
function frameDisplayTime(
  anchor: DisplayAnchor,
  now: number,
  delayMs: number,
  liveState: DynamicDelayState | null,
  holdUntil: number | null,
): number {
  const rawOffsetMs = anchor.observedAt - anchor.receivedAt
  const rawDisplayTime = anchor.observedAt + (now - anchor.receivedAt) - delayMs
  const offsetMs = liveState ? carriedAnchorOffset(liveState, rawOffsetMs, now) : rawOffsetMs
  return Math.min(rawDisplayTime + (offsetMs - rawOffsetMs), holdUntil ?? Number.POSITIVE_INFINITY)
}

/**
 * Where a held aircraft's ease toward the hold's point starts, the reconciliation it may carry on, and the height gap a new
 * one closes (`holdEaseFrom`).
 */
interface HoldEase {
  start: DrawnPosition | undefined
  reconciliation: ReconciliationState | undefined
  heightGap: HoldGap | undefined
}

/**
 * Where a frame draws an aircraft a drop holds while the bracket has the hold's point on one side only: eased from the
 * last live frame's drawn position until display time reaches the point (so the step at the drop is not a jump), then
 * at it; with no start (the first live frame after a non-live one), at the point. The reconciliation toward the point
 * carries on from the frame before when it has the same target. A height gap that was open as the hold started closes on
 * the point's height on its own, on host time, also after display time has reached the point.
 */
function heldAtDropPosition(
  point: AircraftObservation,
  frame: ReportFrame,
  ease: HoldEase,
): { position: DrawnPosition; reconciliation: ReconciliationState } {
  const { now, displayTime, anchorObservedAt } = frame
  const { reconciliation } = ease
  const start = ease.start ?? point
  const toPoint: ReconciliationState =
    reconciliation?.targetObservedAt === point.observedAt
      ? reconciliation
      : {
          targetObservedAt: point.observedAt,
          targetSample: point,
          startLat: start.latitude,
          startLon: start.longitude,
          startAlt: start.altitude,
          startDisplayTime: displayTime,
          anchorObservedAt,
          ramps: false,
          holdGap: ease.heightGap,
          toHoldPoint: true,
        }
  const gap = toPoint.holdGap
  const duration = point.observedAt - toPoint.startDisplayTime
  const t = duration > 0 ? Math.max(0, Math.min(1, (displayTime - toPoint.startDisplayTime) / duration)) : 1
  return {
    position: {
      latitude: lerp(toPoint.startLat, point.latitude, t),
      longitude: lerp(toPoint.startLon, point.longitude, t),
      altitude:
        gap && hasHeightPart(gap)
          ? heightClosingGap(point.altitude, gap, now)
          : lerp(toPoint.startAlt, point.altitude, t),
    },
    reconciliation: toPoint,
  }
}

/**
 * Derive a reliable heading from observations.
 *
 * Priority:
 * 1. If current observation has reliable heading, use it
 * 2. Calculate from position delta between observations
 * 3. Fall back to lastKnownHeading
 * 4. Fall back to observation's heading (even if unreliable)
 */
function deriveHeading(
  observations: AircraftObservation[],
  before: AircraftObservation | null,
  after: AircraftObservation | null,
  lastKnownHeading: number | null,
): { heading: number; isReliable: boolean } {
  // Get the most relevant observation for heading
  const primaryObs = after ?? before
  if (!primaryObs) {
    return { heading: lastKnownHeading ?? 0, isReliable: false }
  }

  // If the observation's heading is reliable, use it
  if (isHeadingReliable(primaryObs)) {
    return { heading: primaryObs.heading, isReliable: true }
  }

  // Try to calculate heading from position delta
  // Look for two observations with enough position change
  for (let i = observations.length - 1; i > 0; i--) {
    const newer = observations[i]
    const older = observations[i - 1]

    const calculatedHeading = calculateHeadingFromDelta(
      older.latitude,
      older.longitude,
      newer.latitude,
      newer.longitude,
    )

    if (calculatedHeading !== null) {
      return { heading: calculatedHeading, isReliable: true }
    }
  }

  // Fall back to last known heading if we have one
  if (lastKnownHeading !== null) {
    return { heading: lastKnownHeading, isReliable: false }
  }

  // Last resort: use the observation's heading even if unreliable
  return { heading: primaryObs.heading, isReliable: false }
}

// Reconciliation state for smooth transitions after extrapolation
type ReconciliationState = {
  targetObservedAt: number // The 'after' observation we're heading toward
  targetSample: AircraftObservation // That observation: another one can have the same observed time
  startLat: number // Where we were when we started
  startLon: number
  startAlt: number
  startDisplayTime: number // displayTime the aircraft leaves the start position at (`rampStartDisplayTime`)
  anchorObservedAt: number // Anchor (oldest obs) when this reconciliation was created
  // How far off its report the aircraft is still drawn, while that closes (`reportReconciliation`); on the way to the
  // target, how far its heading, and its height where the gap has that part, are off the bracket's, or off the target's
  // own (`openedBracketGap`, `HoldGap.toLater`); on the way to a drop hold's point, how far its height is off the
  // point's, with the height above ground of a gap it took over (`heldHeightGap`)
  holdGap?: HoldGap
  gapBefore?: AircraftObservation // The earlier sample of the bracket whose own height and heading `holdGap` is off
  ramps: boolean // Started on a bracket held until its last cadence (`bracketFraction`)
  toHoldPoint?: true // It heads for a drop hold's point (`holdEaseFrom`), not for a bracket's later sample
  report?: ReportDrawState // Set when the aircraft was drawn from the target report alone, not on its way to it
}

/** How the last frame drew an aircraft from one report alone. */
type ReportDrawState = {
  waits: boolean // It waits at the report for the next one (`waitsAtReport`, or parked there)
  held: boolean // It is held at its first report until display time reaches it, not flown up to it, or parked at its last
}

/**
 * Whether a frame starts a new reconciliation toward its bracket's later sample: none is kept, or the kept one heads
 * for another sample, was started with another anchor, or on a bracket whose hold until its last cadence (`ramps`)
 * differs from this frame's, since its start time and floor were chosen for that hold.
 */
function reconciliationRestarts(
  reconciliation: ReconciliationState | undefined,
  targetObservedAt: number,
  anchorObservedAt: number,
  ramps: boolean,
): boolean {
  return restartReason(reconciliation, targetObservedAt, anchorObservedAt, ramps) !== null
}

/**
 * Why a frame starts a new reconciliation (`reconciliationRestarts`), for the debug log, or null when the kept one
 * carries on: NEW_TARGET (none kept, another sample, or one kept by a frame that drew the aircraft from that sample alone,
 * whose start is long past when display time steps back before it), ANCHOR_SHIFT or RAMPS_CHANGED.
 */
function restartReason(
  reconciliation: ReconciliationState | undefined,
  targetObservedAt: number,
  anchorObservedAt: number,
  ramps: boolean,
): 'NEW_TARGET' | 'ANCHOR_SHIFT' | 'RAMPS_CHANGED' | null {
  if (!reconciliation || reconciliation.report) return 'NEW_TARGET'
  if (reconciliation.targetObservedAt !== targetObservedAt) return 'NEW_TARGET'
  if (reconciliation.anchorObservedAt !== anchorObservedAt) return 'ANCHOR_SHIFT'
  return reconciliation.ramps !== ramps ? 'RAMPS_CHANGED' : null
}

/** Whether two positions are at exactly the same place and height. */
function isSamePlace(a: DrawnPosition, b: DrawnPosition): boolean {
  return a.latitude === b.latitude && a.longitude === b.longitude && a.altitude === b.altitude
}

/**
 * Whether the last frame of a replay drew the aircraft on its way to this bracket's earlier sample: it is there at that
 * sample's time. A live aircraft may still be off that way, so it starts from where it was drawn (`lastDrawnDisplayTime`).
 */
function arrivesAtBefore(
  last: ReconciliationState | undefined,
  before: AircraftObservation,
  liveState: DynamicDelayState | null,
): boolean {
  if (liveState || !last || last.report) return false
  return isSamePlace(last.targetSample, before)
}

/**
 * Whether a live frame follows the one before, so the aircraft may be eased from where that one drew it: it comes within
 * DROP_CONTACT_SEEK_MS of it, either way, and is not the first after a non-live one (`resumesLive`). After a longer gap,
 * such as a paused frame loop or a host clock set back, or back from buffer replay, the aircraft snaps to its report as
 * on a seek.
 */
function followsLiveFrame(
  liveState: DynamicDelayState | null,
  now: number,
  lastRenderedPos: DrawnPosition | undefined,
): boolean {
  if (liveState === null || Math.abs(now - liveState.lastUpdateTime) > DROP_CONTACT_SEEK_MS) return false
  return !resumesLive(liveState, lastRenderedPos)
}

/** Whether a live frame starts easing the release of a drop hold that has expired (`followsLiveFrame`). */
function expiredHoldEases(
  liveState: DynamicDelayState | null,
  now: number,
  lastRenderedPos: DrawnPosition | undefined,
): boolean {
  return liveState !== null && followsLiveFrame(liveState, now, lastRenderedPos) && liveState.dropHold !== undefined
}

/** What a frame that draws an aircraft from one report alone works from. */
interface ReportFrame {
  timeline: AircraftTimeline
  /** The drawn list */
  observations: AircraftObservation[]
  /** The delay state in live playback, else null */
  liveState: DynamicDelayState | null
  now: number
  displayTime: number
  anchorObservedAt: number
  /** Whether a drop hold expires on this frame and its release eases (`expiredHoldEases`) */
  holdExpired: boolean
  /** The heading (degrees) the report gives */
  heading: number
}

/** How a frame draws an aircraft from one report alone. */
interface ReportDrawing {
  position: DrawnPosition
  rates: { groundspeed: number; groundTrack: number | null; verticalRate: number | null }
  reconciliation: ReconciliationState
}

/** A drawing moved on from its report, with how it moves. */
interface MovedReportDrawing extends ReportDrawing {
  motion: ForwardMotion
}

/**
 * Whether a live aircraft slower than a taxi's top speed stands at its report until the next one: the report is the only
 * one drawn, or display time has not reached it yet. vNAS samples have their own rule (`taxiSpeedAtSamplesEnd`).
 */
function waitsAtReport(report: AircraftObservation, frame: ReportFrame): boolean {
  if (frame.liveState === null || report.source === 'vnas') return false
  if (report.groundspeed >= SAMPLES_END_MAX_SPEED_KTS) return false
  return frame.observations.length === 1 || frame.displayTime < report.observedAt
}

/** How a frame moves an aircraft from its report: not at all while it waits there, else `motionPastSample`. */
function motionFromReport(report: AircraftObservation, frame: ReportFrame): ForwardMotion {
  if (waitsAtReport(report, frame)) {
    return { speedKts: 0, travelMs: 0, drawnSpeedKts: report.groundspeed, stands: false, waits: true }
  }
  const { callsign, metadata } = frame.timeline
  const rest = restingHeightFor(callsign, metadata.aircraftType)
  const elapsedMs = frame.displayTime - report.observedAt
  return motionPastSample(frame.observations, report, rest, metadata.aircraftType, elapsedMs)
}

/** Where and with what heading the last live frame drew the aircraft, when this one follows it; else undefined. */
function drawnInFrameBefore(
  frame: Pick<ReportFrame, 'liveState' | 'now'>,
  prior: PriorFrameState,
): DrawnPose | undefined {
  const follows = followsLiveFrame(frame.liveState, frame.now, prior.lastRenderedPos)
  return follows ? frame.liveState?.lastDrawnPosition : undefined
}

/**
 * Longest time (ms) from the last live frame for a new way to start at that frame's display time: long enough for insets
 * that take turns, short enough that a way begun on the wrong side of a sample is off by no more than the lag it removes.
 */
const LAST_DRAWN_TIME_MAX_GAP_MS = 250

/**
 * The display time the last live frame's drawn position is for: that frame's, at most this frame's own time back, so a
 * display time that jumps ahead shows as no jump, and not before the time of a target sample the aircraft stood at. This
 * frame's in replay, for an aircraft parked at its sample (it keeps no reconciliation), when no live frame came just
 * before, or when the last one is over LAST_DRAWN_TIME_MAX_GAP_MS old.
 */
function lastDrawnDisplayTime(frame: ReportFrame, prior: PriorFrameState): number {
  const { liveState, now, displayTime } = frame
  const target = prior.reconciliation?.targetSample
  const drawn = drawnInFrameBefore(frame, prior)
  if (!target || !drawn || liveState?.lastDisplayTime === undefined) return displayTime
  const sinceLastMs = now - liveState.lastUpdateTime
  if (sinceLastMs > LAST_DRAWN_TIME_MAX_GAP_MS) return displayTime
  const drawnAt = displayTime - Math.max(0, Math.min(displayTime - liveState.lastDisplayTime, sinceLastMs))
  return isSamePlace(target, drawn) ? Math.min(displayTime, Math.max(drawnAt, target.observedAt)) : drawnAt
}

/**
 * The pose the last live frame drew with its height above ground, or, when that frame had none, the height above ground of
 * `sample`: the one the aircraft stands at.
 */
function aboveGround(drawn: DrawnPose, frame: ReportFrame, sample: AircraftObservation): PoseAboveGround {
  return { ...drawn, heightAboveGround: frame.liveState?.lastDrawnHeightM ?? sample.heightAboveGround }
}

/**
 * Whether the last frame drew the aircraft from this report, or headed for it, and it waits there now as it did then. An
 * aircraft that reaches the report it headed for starts no new gap: a heading gap open on that way goes on closing.
 */
function isSameReport(
  last: ReconciliationState | undefined,
  report: AircraftObservation,
  motion: ForwardMotion,
): boolean {
  return last?.targetObservedAt === report.observedAt && (last.report?.waits ?? false) === motion.waits
}

/** The gap the last frame left, while any of it is still open. */
function openGapOf(last: ReconciliationState | undefined, now: number): HoldGap | undefined {
  const gap = last?.holdGap
  return gap && !isGapClosed(gap, now) ? gap : undefined
}

/**
 * The pose the last live frame drew, with its height above ground where the gap it was closing had a part for that: a gap
 * that takes over from it closes that height with its own (`withHeightAboveGround`).
 */
function takenOverPose(drawn: DrawnPose, frame: ReportFrame, last: ReconciliationState | undefined): PoseAboveGround {
  if (openGapOf(last, frame.now)?.heightAboveGround === undefined) return drawn
  return { ...drawn, heightAboveGround: frame.liveState?.lastDrawnHeightM }
}

/**
 * The gap a frame starts closing: none on a frame that does not follow a live one, on the report the last frame drew from
 * or headed for, or when the gap is too long to close; a drop hold's expiry, and any gap opened while its release is still
 * open, always closes (`openReportGap`).
 */
function newReportGap(
  report: AircraftObservation,
  target: DrawnPosition,
  motion: ForwardMotion,
  frame: ReportFrame,
  prior: PriorFrameState,
): HoldGap | undefined {
  const drawn = drawnInFrameBefore(frame, prior)
  if (!drawn || (isSameReport(prior.reconciliation, report, motion) && !frame.holdExpired)) return undefined
  const release = opensInRelease(prior.reconciliation, frame)
  const reportMotion = { trackDeg: report.groundTrack ?? report.heading, speedKts: report.groundspeed }
  const reportPose = { ...target, heading: frame.heading, heightAboveGround: report.heightAboveGround }
  const gap = openReportGap(drawn, reportPose, reportMotion, frame.now, release)
  if (!gap) return undefined
  return withHeightAboveGround(gap, takenOverPose(drawn, frame, prior.reconciliation), reportPose, gap.durationMs)
}

/** The gap the last frame was closing toward this report, while any of it is left and the frame follows that one. */
function runningReportGap(
  report: AircraftObservation,
  motion: ForwardMotion,
  frame: ReportFrame,
  prior: PriorFrameState,
): HoldGap | undefined {
  const { reconciliation } = prior
  if (!isSameReport(reconciliation, report, motion) || !drawnInFrameBefore(frame, prior)) return undefined
  return openGapOf(reconciliation, frame.now)
}

/**
 * What a frame that draws an aircraft from one report alone leaves for the next: which report, how, and the gap from where
 * it was drawn when that report, or a drop hold's expiry, took over. The last frame's is kept as it is when nothing of it
 * changes. `target` is where the report puts the aircraft.
 */
function reportReconciliation(
  report: AircraftObservation,
  target: DrawnPosition,
  motion: ForwardMotion,
  frame: ReportFrame,
  prior: PriorFrameState,
): ReconciliationState {
  const holdGap = newReportGap(report, target, motion, frame, prior) ?? runningReportGap(report, motion, frame, prior)
  const drawState = { waits: motion.waits, held: false }
  return keptOrNew(prior.reconciliation, reportState(report, target, frame, drawState, holdGap))
}

/** The state of an aircraft drawn from one report alone, which `target` is where the report puts. */
function reportState(
  report: AircraftObservation,
  target: DrawnPosition,
  frame: ReportFrame,
  drawState: ReportDrawState,
  holdGap: HoldGap | undefined,
): ReconciliationState {
  return {
    targetObservedAt: report.observedAt,
    targetSample: report,
    startLat: target.latitude,
    startLon: target.longitude,
    startAlt: target.altitude,
    startDisplayTime: frame.displayTime,
    anchorObservedAt: frame.anchorObservedAt,
    ramps: false,
    holdGap,
    report: drawState,
  }
}

/** The last frame's state when it draws from the same report in the same way, so a steady frame changes no store map. */
function keptOrNew(last: ReconciliationState | undefined, next: ReconciliationState): ReconciliationState {
  if (!last?.report || last.targetObservedAt !== next.targetObservedAt || last.holdGap !== next.holdGap) return next
  return last.report.waits === next.report?.waits && last.report.held === next.report.held ? last : next
}

/**
 * Draws an aircraft from one report alone: moved on from it (`motionFromReport`), plus what is left of the gap to where
 * the aircraft was drawn when the report took over. One that waits at the report reports no speed once the gap has closed.
 */
function drawFromReport(report: AircraftObservation, frame: ReportFrame, prior: PriorFrameState): MovedReportDrawing {
  const motion = motionFromReport(report, frame)
  const target = extrapolatePosition(report, motion.speedKts, motion.travelMs)
  const reconciliation = reportReconciliation(report, target, motion, frame, prior)
  const gap = reconciliation.holdGap
  const arrived = !gap || isPositionClosed(gap, frame.now)
  const drawnMotion = { ...motion, stands: motion.stands || (motion.waits && arrived) }
  return {
    position: gap ? positionClosingGap(target, gap, frame.now) : target,
    rates: ratesPastSample(drawnMotion, report.groundTrack, report.verticalRate),
    reconciliation,
    motion: drawnMotion,
  }
}

/**
 * Whether an aircraft is flown up to its first report before display time reaches it: the last frame already drew it from
 * that report without holding it there, or drew it elsewhere and a drop left it that one report.
 */
function leadsToReport(report: AircraftObservation, frame: ReportFrame, prior: PriorFrameState): boolean {
  if (!drawnInFrameBefore(frame, prior)) return false
  const last = prior.reconciliation
  if (last?.report && last.targetObservedAt === report.observedAt) return !last.report.held
  return frame.observations.length === 1 && report.source !== 'vnas'
}

/**
 * Draws an aircraft whose display time is before its first report: held at it (a new aircraft, or a seek), or flown up to
 * it (`leadsToReport`). Held on the ground it stands still, so it reports what is drawn: no speed, no track. An airborne
 * first report keeps its speed and track so the aircraft stays at its altitude.
 */
function drawBeforeFirstReport(report: AircraftObservation, frame: ReportFrame, prior: PriorFrameState): ReportDrawing {
  if (leadsToReport(report, frame, prior)) return drawFromReport(report, frame, prior)
  const { latitude, longitude, altitude, groundspeed, groundTrack, verticalRate } = report
  const onGround = report.onGround === true || groundspeed < GROUNDSPEED_THRESHOLD_KNOTS
  const position = { latitude, longitude, altitude }
  const drawState = { waits: waitsAtReport(report, frame), held: true }
  return {
    position,
    rates: { groundspeed: onGround ? 0 : groundspeed, groundTrack: onGround ? null : groundTrack, verticalRate },
    reconciliation: keptOrNew(prior.reconciliation, reportState(report, position, frame, drawState, undefined)),
  }
}

/**
 * Whether the last frame drew an aircraft at a height that is not on its way to its target's: from one report alone, or with
 * a gap that has a height part, open or closed. A change of target then opens the height anew from there.
 */
function hasOwnHeight(last: ReconciliationState): boolean {
  return last.report !== undefined || (last.holdGap !== undefined && hasHeightPart(last.holdGap))
}

/** The least time the parts of the last frame's gap take to close on another target, with a height part by `hasOwnHeight`. */
function leastTimes(last: ReconciliationState, now: number): PartTimes {
  const left = last.holdGap ? timesLeft(last.holdGap, now) : { headingMs: 0, heightMs: null }
  return hasOwnHeight(last) ? { ...left, heightMs: left.heightMs ?? 0 } : left
}

/** Whether a gap opened on this frame belongs to a drop hold's release: the hold expires on it, or a gap that does is open. */
function opensInRelease(last: ReconciliationState | undefined, frame: ReportFrame): boolean {
  return frame.holdExpired || openGapOf(last, frame.now)?.release === true
}

/** Where a frame between two samples has the aircraft on its way from one to the other. */
interface BracketPlace {
  before: AircraftObservation
  after: AircraftObservation
  /** The fraction of the bracket drawn (`bracketFraction`) */
  t: number
  /** The fraction of the way from where the reconciliation started (`reconciliationFraction`) */
  reconT: number
  /** How much of the height's way is eased (`lerpBlended`) */
  altitudeBlend: number
}

/** The height the bracket itself gives at its place between the samples. */
function heightInBracket({ before, after, t, altitudeBlend }: BracketPlace): number {
  return lerpBlended(before.altitude, after.altitude, t, altitudeBlend)
}

/** The height and heading the bracket itself gives at its place between the samples. */
function ownInBracket(place: BracketPlace): HeightAndHeading {
  return {
    altitude: heightInBracket(place),
    heading: lerpHeading(place.before.heading, place.after.heading, place.t),
  }
}

/**
 * The gap the last frame leaves a new bracket to carry on with the time it has left: one still open, but not one of an
 * aircraft extrapolated from its report, which opens anew unless it closes on a later sample (`HoldGap.toLater`). A
 * parked aircraft's is carried on.
 */
function carriedGap(last: ReconciliationState | undefined, now: number): HoldGap | undefined {
  const open = openGapOf(last, now)
  return open?.toLater || !last?.report || last.report.held ? open : undefined
}

/** The least time each part of a new gap to a later sample takes: as long as the ramp of a bracket that is on time. */
const LATER_GAP_LEAST: PartTimes = { headingMs: VNAS_CADENCE_MS, heightMs: VNAS_CADENCE_MS }

/** How far (degrees, m) the drawn heading or height must be off the bracket's own to be eased to its later sample. */
const OFF_BRACKET_MIN = 0.01

/** Whether a reconciliation's bracket is still held at its earlier sample (`bracketFraction`). */
function isHeldBracket(reconciliation: ReconciliationState, place: BracketPlace): boolean {
  return reconciliation.ramps && place.t === 0
}

/**
 * The gap to a bracket's later sample from where the last frame drew the aircraft, waiting while the bracket is `held`.
 * Undefined on a frame that does not follow a live one, or for a sample too far away (`openLaterGap`).
 */
function laterGapFromDrawn(
  place: BracketPlace,
  least: PartTimes,
  held: boolean,
  frame: ReportFrame,
  prior: PriorFrameState,
): HoldGap | undefined {
  const drawn = drawnInFrameBefore(frame, prior)
  if (!drawn) return undefined
  const release = opensInRelease(prior.reconciliation, frame)
  const terms = { startedAt: frame.now, speedKts: place.after.groundspeed, least, release }
  const gap = openLaterGap(aboveGround(drawn, frame, place.before), place.after, terms)
  return gap && held ? { ...gap, toLater: 'waiting' } : gap
}

/**
 * A gap to a later sample on the next frame of its bracket: restarted on each frame that holds the bracket, so what was
 * drawn stays until the ramp starts, and closing from then on, also when display time steps back below the ramp. None on
 * a frame that does not follow a live one: a seek draws the bracket's own values, not the later sample's.
 */
function keptLaterGap(gap: HoldGap, held: boolean, frame: ReportFrame, prior: PriorFrameState): HoldGap | undefined {
  if (!drawnInFrameBefore(frame, prior)) return undefined
  if (gap.toLater !== 'waiting') return gap
  return { ...gap, startedAt: frame.now, toLater: held ? 'waiting' : 'closing' }
}

/**
 * The least time each part of an open gap takes to close on another later sample: until display time reaches that sample,
 * so what is left of the gap goes with the way on to it, or over a new gap's least time while the bracket is `held`. The
 * heading always closes, on the new sample's; a height that had closed has no part.
 */
function onwardTimes(gap: HoldGap, place: BracketPlace, held: boolean, frame: ReportFrame): PartTimes {
  const leastMs = held ? LATER_GAP_LEAST.headingMs : place.after.observedAt - frame.displayTime
  return { headingMs: leastMs, heightMs: timesLeft(gap, frame.now).heightMs === null ? null : leastMs }
}

/**
 * An open gap to a later sample carried on by a reconciliation that restarts: onto another later sample
 * (`onwardTimes`), or, when only the hold of its bracket has changed, over a new gap's least time. One of an aircraft
 * drawn at the sample already goes on closing when display time steps back into the bracket.
 */
function carriedLaterGap(
  gap: HoldGap,
  next: ReconciliationState,
  place: BracketPlace,
  frame: ReportFrame,
  prior: PriorFrameState,
): HoldGap | undefined {
  const last = prior.reconciliation
  const held = isHeldBracket(next, place)
  if (last?.targetObservedAt !== next.targetObservedAt)
    return laterGapFromDrawn(place, onwardTimes(gap, place, held, frame), held, frame, prior)
  if (last.report) return laterGapFromDrawn(place, timesLeft(gap, frame.now), false, frame, prior)
  return laterGapFromDrawn(place, LATER_GAP_LEAST, held, frame, prior)
}

/**
 * Whether a bracket's restart may find the aircraft drawn off the bracket's own values: its hold until the last cadence
 * began or ended, or it has one and the aircraft was not drawn on its way to its earlier sample. One that was is on time,
 * also when the first frame past that sample lands inside the ramp.
 */
function mayStartOffBracket(
  last: ReconciliationState | undefined,
  next: ReconciliationState,
  place: BracketPlace,
): boolean {
  if (!last) return next.ramps
  if (last.targetObservedAt === next.targetObservedAt) return !last.report && last.ramps !== next.ramps
  const onItsWay = !last.report && last.targetObservedAt === place.before.observedAt
  return next.ramps && !onItsWay
}

/** The gap to its later sample a bracket opens for an aircraft drawn off the bracket's own values, or undefined. */
function startedLaterGap(
  next: ReconciliationState,
  place: BracketPlace,
  frame: ReportFrame,
  prior: PriorFrameState,
): HoldGap | undefined {
  const drawn = drawnInFrameBefore(frame, prior)
  if (!drawn || !mayStartOffBracket(prior.reconciliation, next, place)) return undefined
  if (isOnBracket(drawn, place)) return undefined
  return laterGapFromDrawn(place, LATER_GAP_LEAST, isHeldBracket(next, place), frame, prior)
}

/** Whether the drawn heading and height are the bracket's own, within OFF_BRACKET_MIN. */
function isOnBracket(drawn: DrawnPose, place: BracketPlace): boolean {
  const own = ownInBracket(place)
  const offDeg = Math.abs(angleDifference(own.heading, drawn.heading))
  return Math.max(offDeg, Math.abs(drawn.altitude - own.altitude)) <= OFF_BRACKET_MIN
}

/**
 * The gap to its later sample a bracket that ramps, or whose hold until its last cadence began or ended, opens for an
 * aircraft a report drew, or was closing on, as after a silence through which VATSIM reported it in place
 * (`startedLaterGap`). Undefined for a sample over RAISED_REST_MAX_HEIGHT_METERS
 * off in height or too far away, and for a drop hold's release: those close as in a bracket that does not ramp.
 */
function rampGapToLater(
  next: ReconciliationState,
  place: BracketPlace,
  frame: ReportFrame,
  prior: PriorFrameState,
): HoldGap | undefined {
  if (openGapOf(prior.reconciliation, frame.now)?.release) return undefined
  const drawn = drawnInFrameBefore(frame, prior)
  if (!drawn || Math.abs(drawn.altitude - place.after.altitude) > RAISED_REST_MAX_HEIGHT_METERS) return undefined
  return startedLaterGap(next, place, frame, prior)
}

/**
 * The gap a bracket opens after a frame that drew the aircraft from one report alone, or with a gap `carried` on: to its
 * later sample where `rampGapToLater` gives one, else to its own values.
 */
function reportOrCarriedGap(
  carried: HoldGap | undefined,
  next: ReconciliationState,
  place: BracketPlace,
  frame: ReportFrame,
  prior: PriorFrameState,
): HoldGap | undefined {
  const later = rampGapToLater(next, place, frame, prior)
  if (later) return later
  const least = carried
    ? timesLeft(carried, frame.now)
    : { headingMs: REPORT_EASE_MIN_MS, heightMs: place.after.observedAt - frame.displayTime }
  return bracketGap(place, least, frame, prior)
}

/**
 * The gap a bracket opens when its reconciliation starts. After a frame that drew the aircraft from one report alone, the
 * heading closes over REPORT_EASE_MIN_MS and the height by the later sample, or longer by their limits; a gap open in the
 * bracket before is carried on; either closes on the later sample where `rampGapToLater` gives one. A live
 * seek, or a height gap too high to close (`withHeightRedrawn`), draws the bracket's own height at once. A gap to a later
 * sample stays as it is while the bracket and its hold do, closed or not, as when only the anchor moved, and is carried on
 * otherwise. Else none, or one to the later sample (`startedLaterGap`).
 */
function openedBracketGap(
  next: ReconciliationState,
  place: BracketPlace,
  frame: ReportFrame,
  prior: PriorFrameState,
): HoldGap | undefined {
  const last = prior.reconciliation
  if (!frame.liveState) return undefined
  if (last?.holdGap?.toLater && isSameBracket(last, next))
    return keptLaterGap(last.holdGap, isHeldBracket(next, place), frame, prior)
  const carried = carriedGap(last, frame.now)
  if (carried?.toLater) return carriedLaterGap(carried, next, place, frame, prior)
  if (!carried && !last?.report) return startedLaterGap(next, place, frame, prior)
  return reportOrCarriedGap(carried, next, place, frame, prior)
}

/** Whether two reconciliations head for the same later sample with the same hold until its last cadence. */
function isSameBracket(last: ReconciliationState, next: ReconciliationState): boolean {
  return last.targetObservedAt === next.targetObservedAt && last.ramps === next.ramps
}

/**
 * The gap from what a bracket itself gives to where the last frame drew the aircraft: closed on a live seek, and with no
 * height left where that is too high to close (`withHeightRedrawn`). Its height above ground, where the gap it takes over
 * had a part for that, is off the bracket's own too.
 */
function bracketGap(place: BracketPlace, least: PartTimes, frame: ReportFrame, prior: PriorFrameState): HoldGap {
  const own = ownInBracket(place)
  const release = opensInRelease(prior.reconciliation, frame)
  const drawn = drawnInFrameBefore(frame, prior)
  const speedKts = place.after.groundspeed
  const gap = openPartGap(drawn ?? own, own, { startedAt: frame.now, speedKts, least, release })
  if (!drawn) return closedGap(gap)
  const ownAboveGround = { heightAboveGround: bracketHeight(place) ?? undefined }
  const from = takenOverPose(drawn, frame, prior.reconciliation)
  return withHeightAboveGround(withHeightRedrawn(gap), from, ownAboveGround, least.heightMs)
}

/**
 * A bracket's reconciliation with the gap this frame closes: the kept one as it is while its bracket lasts, its gap closed
 * at once on a frame that does not follow a live one, or opened anew when its earlier sample is another
 * (`reopenedBracketGap`); a new one (`next` is not the last frame's) with `openedBracketGap`. A gap to the later sample
 * does not depend on the earlier one (`keptLaterGap`).
 */
function withBracketGap(
  next: ReconciliationState,
  place: BracketPlace,
  frame: ReportFrame,
  prior: PriorFrameState,
): ReconciliationState {
  const gapBefore = place.before
  if (next !== prior.reconciliation) {
    const holdGap = openedBracketGap(next, place, frame, prior)
    return holdGap ? { ...next, holdGap, gapBefore } : next
  }
  const { holdGap } = next
  if (holdGap?.toLater) {
    const kept = keptLaterGap(holdGap, isHeldBracket(next, place), frame, prior)
    return kept === holdGap ? next : { ...next, holdGap: kept }
  }
  if (!holdGap || !hasHeightPart(holdGap) || next.gapBefore === gapBefore) return keptWithGap(next, frame, prior)
  return { ...next, holdGap: reopenedBracketGap(holdGap, place, frame, prior), gapBefore }
}

/**
 * The gap of a kept reconciliation whose bracket has another earlier sample than the one its height part was opened on, as
 * when a drop hold expires: the bracket's own height has moved to another line. The height opens anew from the drawn one,
 * open or closed before, over the time it had left or until the later sample, whichever is longer; the heading has the
 * time it had left.
 */
function reopenedBracketGap(gap: HoldGap, place: BracketPlace, frame: ReportFrame, prior: PriorFrameState): HoldGap {
  const { headingMs, heightMs } = timesLeft(gap, frame.now)
  const untilAfterMs = place.after.observedAt - frame.displayTime
  return bracketGap(place, { headingMs, heightMs: Math.max(heightMs ?? 0, untilAfterMs) }, frame, prior)
}

/** The last frame's reconciliation as it is, its gap closed at once on a frame that does not follow a live one. */
function keptWithGap(last: ReconciliationState, frame: ReportFrame, prior: PriorFrameState): ReconciliationState {
  const open = openGapOf(last, frame.now)
  return !open || drawnInFrameBefore(frame, prior) ? last : { ...last, holdGap: closedGap(open) }
}

/**
 * The height drawn between two samples: the bracket's own, or the later sample's for a gap that closes on it, plus what is
 * left of the gap when the reconciliation's gap has a height part, also once that has closed; else on the way from the
 * height the reconciliation started at.
 */
function bracketAltitude(reconciliation: ReconciliationState, place: BracketPlace, now: number): number {
  const { holdGap, startAlt } = reconciliation
  if (holdGap && hasHeightPart(holdGap)) {
    const target = holdGap.toLater ? place.after.altitude : heightInBracket(place)
    return heightClosingGap(target, holdGap, now)
  }
  return lerpBlended(startAlt, place.after.altitude, place.reconT, place.altitudeBlend)
}

/**
 * The heading a frame draws: the later sample's while a gap closes on it, else the bracket's own, or `reportHeading`
 * without a bracket, plus what is left of the gap.
 */
function drawnHeading(
  { before, after, t }: DrawnBracket,
  reportHeading: number,
  gap: HoldGap | undefined,
  now: number,
): number {
  if (!before || !after) return headingClosingGap(reportHeading, gap, now)
  const target = gap?.toLater ? after.heading : lerpHeading(before.heading, after.heading, t)
  return headingClosingGap(target, gap, now)
}

/** Whether a gap closes on what a bracket itself gives at its place, not on a sample's own values. */
function closesOnBracket({ before, after }: DrawnBracket, gap: HoldGap): boolean {
  return before !== null && after !== null && !gap.toLater
}

/**
 * The height above ground a frame draws: what its samples give (`heightAboveGroundAt`), or, with a gap that has a part for
 * it, what the gap closes on plus what is left of that. A gap `toLater` closes on the later sample's; one to a parked
 * sample, a report or a drop hold's point on that sample's; any other gap of a bracket on the bracket's own at its place.
 * Null where the samples give none.
 */
function drawnHeightAboveGround(
  observations: AircraftObservation[],
  bracket: DrawnBracket,
  now: number,
  hovers: boolean,
  gap: HoldGap | undefined,
): number | null {
  const reportedM = heightAboveGroundAt(observations, bracket, now, hovers)
  const laterM = (bracket.after ?? bracket.before)?.heightAboveGround
  if (reportedM === null || laterM === undefined || !gap) return reportedM
  const targetM = closesOnBracket(bracket, gap) ? reportedM : laterM
  return heightAboveGroundClosingGap(targetM, gap, now) ?? reportedM
}

/**
 * Whether a gap's height leaves a stop: a gap to a later sample, which starts from a stopped one only, or one with a part
 * for the height above ground, which only that gap and those that took over from it have.
 */
function leavesStop(gap: HoldGap | undefined): gap is HoldGap {
  return gap !== undefined && (gap.toLater !== undefined || gap.heightAboveGround !== undefined)
}

/**
 * Whether a height that leaves a stop (`leavesStop`), still closing at the last live frame, may have closed on this one,
 * which follows it (`drawnInFrameBefore`): the height the gap ends on is first drawn on this frame.
 */
function heightClosingLastFrame(frame: ReportFrame, prior: PriorFrameState): boolean {
  const last = prior.reconciliation?.holdGap
  if (!leavesStop(last) || !frame.liveState || !drawnInFrameBefore(frame, prior)) return false
  return !isPositionClosed(last, frame.liveState.lastUpdateTime)
}

/**
 * Whether the aircraft moves on from a stop: its bracket starts at a stopped sample (`bracketStartsStopped`), or its height
 * still closes in a gap that leaves a stop (`leavesStop`): on a later sample, also once the bracket has ended, or on what
 * took over from that, as a drop hold's point. The frame on which that height closes counts as still closing
 * (`heightClosingLastFrame`).
 */
function movesFromStop(
  observations: AircraftObservation[],
  { before, after }: DrawnBracket,
  gap: HoldGap | undefined,
  frame: ReportFrame,
  prior: PriorFrameState,
): boolean {
  if (leavesStop(gap) && !isPositionClosed(gap, frame.now)) return true
  return heightClosingLastFrame(frame, prior) || bracketStartsStopped(observations, before, after)
}

/**
 * What a frame that parks an aircraft at its stopped sample leaves for the next: the gap in heading and height to the
 * sample's, each part closing with the time it had left, or longer by its limit, a height too high to close at once
 * (`withHeightRedrawn`). After a frame that drew the aircraft from one report alone it opens anew, also with no gap open,
 * as after one that drew it on its way to another sample (`gapToParkedSample`). Null when nothing is left of it. The
 * aircraft waits at the sample, held there.
 */
function parkedReconciliation(
  sample: AircraftObservation,
  frame: ReportFrame,
  prior: PriorFrameState,
): ReconciliationState | null {
  const last = prior.reconciliation
  const drawn = drawnInFrameBefore(frame, prior)
  if (!last || !drawn) return null
  if (isParkedAt(sample, last)) return openGapOf(last, frame.now) ? last : null
  const gap = gapToParkedSample(sample, drawn, last, frame)
  if (!gap || isGapClosed(gap, frame.now)) return null
  return reportState(sample, sample, frame, { waits: true, held: true }, gap)
}

/**
 * The gap an aircraft that parks closes on its stopped sample from where it was `drawn`: the last frame's with the time it
 * has left, one from a height of its own (`hasOwnHeight`), or, when it was on its way to another sample, as VATSIM draws
 * it between two reports, one as to a bracket's later sample. Undefined when it was on its way to this one.
 */
function gapToParkedSample(
  sample: AircraftObservation,
  drawn: DrawnPose,
  last: ReconciliationState,
  frame: ReportFrame,
): HoldGap | undefined {
  const { now, heading } = frame
  const { latitude, longitude, altitude, heightAboveGround } = sample
  const target: PoseAboveGround = { latitude, longitude, altitude, heading, heightAboveGround }
  const from = aboveGround(drawn, frame, sample)
  const open = openGapOf(last, now)
  const terms = { startedAt: now, speedKts: 0, release: opensInRelease(last, frame) }
  if (open?.toLater) return openLaterGap(from, target, { ...terms, least: leastTimes(last, now) })
  if (open || hasOwnHeight(last)) {
    const least = leastTimes(last, now)
    const gap = withHeightRedrawn(openPartGap(drawn, target, { ...terms, least }))
    return withHeightAboveGround(gap, takenOverPose(drawn, frame, last), target, least.heightMs)
  }
  if (last.targetObservedAt === sample.observedAt) return undefined
  return openLaterGap(from, target, { ...terms, least: LATER_GAP_LEAST })
}

/** The height a parked aircraft is drawn at: its sample's, plus what is left of the gap (`parkedReconciliation`). */
function parkedAltitude(sample: AircraftObservation, parked: ReconciliationState | null, now: number): number {
  return parked?.holdGap ? heightClosingGap(sample.altitude, parked.holdGap, now) : sample.altitude
}

/** Whether the last frame parked the aircraft at this sample (`parkedReconciliation`). */
function isParkedAt(sample: AircraftObservation, last: ReconciliationState): boolean {
  return last.targetObservedAt === sample.observedAt && last.report?.waits === true && last.report.held
}

/** What a frame drew, which a live frame writes into the delay state. */
interface DrawnFrame {
  now: number
  isExtrapolating: boolean
  newestStopped: boolean
  /** The drop hold the frame leaves: null once released or expired */
  hold: DropHold | null
  displayTime: number
  position: DrawnPose
  heightAboveGround: number | null
}

/**
 * The delay state a frame leaves. A live frame moves the delay (`applyDelayTransition`) and writes its drop hold,
 * anchor offset, display time, drawn position and height above ground. A non-live frame (buffer replay) leaves the whole state untouched,
 * so replay draws with the delay frozen at its live value and live resumes on its own clock and delay; a hold still
 * expires on the host clock.
 */
function delayAfterFrame(
  state: DynamicDelayState,
  liveState: DynamicDelayState | null,
  frame: DrawnFrame,
): DynamicDelayState {
  if (!liveState) return state
  const { updatedState } = applyDelayTransition(state, frame.now, frame.isExtrapolating, frame.newestStopped)
  return {
    ...updatedState,
    dropHold: frame.hold ?? undefined,
    lastAnchorOffsetMs: frame.displayTime - frame.now + updatedState.currentDelayMs,
    lastDisplayTime: frame.displayTime,
    lastDrawnPosition: frame.position,
    lastDrawnHeightM: frame.heightAboveGround ?? undefined,
  }
}

/**
 * Whether a live frame is the first after a non-live one: a buffer-replay frame drew the aircraft elsewhere, or a replay
 * step or the return to live cleared where it was drawn, so the last rendered position is no longer the last live
 * frame's. That is a seek for every aircraft: it is drawn at its reports at once, or at a drop hold's point, and an
 * expired hold's release snaps.
 */
function resumesLive(liveState: DynamicDelayState | null, lastRenderedPos: DrawnPosition | undefined): boolean {
  const drawn = liveState?.lastDrawnPosition
  if (!drawn) return false
  if (!lastRenderedPos) return true
  return (
    lastRenderedPos.latitude !== drawn.latitude ||
    lastRenderedPos.longitude !== drawn.longitude ||
    lastRenderedPos.altitude !== drawn.altitude
  )
}

/**
 * The height gap a hold that starts closes on its point's height: how far off it the last frame drew the aircraft, by the
 * point's display time, or longer by the limit; closed at once on a frame that does not follow a live one, or where it is
 * too high to close (`withHeightRedrawn`). Undefined when the aircraft was drawn on its way to a target's height, which it
 * then goes on to the point's (`hasOwnHeight`).
 */
function heldHeightGap(
  last: ReconciliationState,
  point: AircraftObservation,
  frame: ReportFrame,
  prior: PriorFrameState,
): HoldGap | undefined {
  const { now, heading } = frame
  if (!hasOwnHeight(last)) return undefined
  const target: HeightAndHeading = { altitude: point.altitude, heading }
  const drawn = drawnInFrameBefore(frame, prior)
  const least = { headingMs: 0, heightMs: point.observedAt - frame.displayTime }
  const terms = { startedAt: now, speedKts: point.groundspeed, least, release: opensInRelease(last, frame) }
  const gap = openPartGap({ altitude: drawn?.altitude ?? point.altitude, heading }, target, terms)
  if (!drawn) return closedGap(gap)
  return withHeightAboveGround(withHeightRedrawn(gap), takenOverPose(drawn, frame, last), point, least.heightMs)
}

/**
 * Where a held aircraft's ease toward the hold's point starts, and the reconciliation it may carry on: the last live
 * frame's drawn position and reconciliation, or, on the first live frame after a non-live one, neither, so the aircraft is
 * drawn at the point. The hold's own reconciliation carries on with its height gap. One of a frame that drew the aircraft
 * from one report alone, or whose gap has a height part, does not, since the aircraft was not drawn on the way from its
 * start height; its height closes anew on the point's (`heldHeightGap`). A heading gap still open on the way there is
 * dropped: a held aircraft has the point's heading.
 */
function holdEaseFrom(point: AircraftObservation, frame: ReportFrame, prior: PriorFrameState): HoldEase {
  const none = { reconciliation: undefined, heightGap: undefined }
  if (resumesLive(frame.liveState, prior.lastRenderedPos)) return { start: undefined, ...none }
  const start = frame.liveState?.lastDrawnPosition
  const last = prior.reconciliation
  if (!last) return { start, ...none }
  if (last.toHoldPoint && last.targetObservedAt === point.observedAt)
    return { start, reconciliation: keptWithGap(last, frame, prior), heightGap: undefined }
  if (hasOwnHeight(last))
    return { start, reconciliation: undefined, heightGap: heldHeightGap(last, point, frame, prior) }
  return { start, reconciliation: { ...last, holdGap: undefined, toHoldPoint: true }, heightGap: undefined }
}

/**
 * The prior frame an interpolation between two drawn points starts from. The first live frame after a non-live one
 * (`resumesLive`) is a seek: no reconciliation and no rendered position, so it starts at the bracket's `before` at its
 * observed time, never where buffer replay drew the aircraft. So is every frame of an instant replay, whose list has its
 * later samples already: a scrub finds the aircraft where playing has it.
 */
function bracketPriorFrame(
  timeline: AircraftTimeline,
  liveState: DynamicDelayState | null,
  prior: PriorFrameState,
): Pick<PriorFrameState, 'reconciliation' | 'lastRenderedPos'> {
  const isSeek = timeline.lagTrack !== undefined || resumesLive(liveState, prior.lastRenderedPos)
  if (isSeek) return { reconciliation: undefined, lastRenderedPos: undefined }
  return prior
}

/**
 * The display delay an aircraft is drawn with: its dynamic delay, or, for replay and imported timelines that have none,
 * the delay recorded with its newest drawn observation (0 for replay).
 */
function displayDelayFor(
  newest: AircraftObservation,
  lastSource: AircraftDataSource,
  dynamicDelay: DynamicDelayState | undefined,
): number {
  if (dynamicDelay) return dynamicDelay.currentDelayMs
  return newest.displayDelay ?? SOURCE_DISPLAY_DELAYS[lastSource]
}

/** The list a frame outside live playback draws an aircraft from, and the frame's display time; null without a sample. */
function replayFrameOf(
  timeline: AircraftTimeline,
  now: number,
  dynamicDelay: DynamicDelayState | undefined,
): { stored: AircraftObservation[]; displayTime: number } | null {
  const { stored } = drawnList(timeline, now, null)
  if (stored.length === 0) return null
  const { anchor, delayMs } = frameTiming(timeline, now, {
    anchor: anchorSampleOf(stored),
    delayMs: displayDelayFor(stored[stored.length - 1], timeline.lastSource, dynamicDelay),
  })
  return { stored, displayTime: frameDisplayTime(anchor, now, delayMs, null, null) }
}

/**
 * Whether a frame outside live playback comes at a time live did not draw the aircraft: before its first sample was
 * received, in an instant replay before live could draw its stretch (`Stretch`), or with a display time past the end of a
 * run it was removed with (`sourceEnd`), as long as that run's last sample is the last one at or before display time.
 */
function isAbsentFromRecording(
  timeline: AircraftTimeline,
  now: number,
  dynamicDelay: DynamicDelayState | undefined,
): boolean {
  if (isLivePlayback()) return false
  const { lagTrack, observations } = timeline
  if (now < (lagTrack ? stretchAt(observations, now).drawnFrom : observations[0]?.receivedAt)) return true
  if (!timeline.drawnWhole) return false
  const frame = replayFrameOf(timeline, now, dynamicDelay)
  if (!frame) return false
  const end = lastObservedBy(frame.stored, frame.displayTime)?.sourceEnd
  return end?.gone === true && frame.displayTime > end.at
}

/**
 * Where a frame outside live playback has the aircraft at display time: between the samples around it at the
 * fraction drawing uses (`bracketFraction`, which holds a parked vNAS aircraft), or at the nearest one before the first
 * or past the last. The newest sample can be hours from the displayed instant there.
 */
function replayPositionAt(
  timeline: AircraftTimeline,
  now: number,
  dynamicDelay: DynamicDelayState | undefined,
): { latitude: number; longitude: number } | null {
  const frame = replayFrameOf(timeline, now, dynamicDelay)
  if (!frame) return null
  const { stored, displayTime } = frame
  const [before, after] = findBracketingObservations(stored, displayTime)
  if (!before || !after) return before ?? after
  const { t } = bracketFraction(timeline, stored, before, after, displayTime)
  return {
    latitude: lerp(before.latitude, after.latitude, t),
    longitude: lerp(before.longitude, after.longitude, t),
  }
}

/**
 * Whether an aircraft is too far away to be drawn in the range, from a position that costs no interpolation: in live
 * playback its newest stored observation, else where it is at display time.
 */
function isBeyondDrawRange(
  timeline: AircraftTimeline,
  now: number,
  range: DrawRange,
  dynamicDelay: DynamicDelayState | undefined,
): boolean {
  if (range.keepCallsigns.has(timeline.callsign)) return false
  const position = isLivePlayback()
    ? timeline.observations[timeline.observations.length - 1]
    : replayPositionAt(timeline, now, dynamicDelay)
  if (!position) return false
  const distanceNM = calculateDistanceNM(range.latitude, range.longitude, position.latitude, position.longitude)
  return distanceNM > range.radiusNM + DRAW_RANGE_MARGIN_NM
}

/** Whether a delay state is already as `settledDelay` leaves it. */
function isDelaySettled(state: DynamicDelayState): boolean {
  return (
    state.currentDelayMs === state.targetDelayMs &&
    state.extrapolationBumpMs === 0 &&
    state.dropHold === undefined &&
    state.lastAnchorOffsetMs === undefined &&
    state.lastDisplayTime === undefined &&
    state.lastDrawnPosition === undefined
  )
}

/** The delay state of an aircraft no live frame draws: at its target, with nothing left of where it was last drawn. */
function settledDelay(state: DynamicDelayState): DynamicDelayState {
  return {
    ...state,
    currentDelayMs: state.targetDelayMs,
    extrapolationBumpMs: 0,
    dropHold: undefined,
    lastAnchorOffsetMs: undefined,
    lastDisplayTime: undefined,
    lastDrawnPosition: undefined,
    lastDrawnHeightM: undefined,
  }
}

/** The per-aircraft maps one frame updates, and which of them it changed */
interface FrameUpdate {
  positions: AircraftTimelineStore['lastRenderedPositions']
  reconciliations: AircraftTimelineStore['reconciliationStates']
  delays: AircraftTimelineStore['dynamicDelays']
  positionsChanged: boolean
  reconciliationsChanged: boolean
  delaysChanged: boolean
}

/**
 * Leave a skipped aircraft so that it comes back at its true place: without a rendered position or a reconciliation to
 * glide from and, in live playback, with its delay settled. The delay entry itself stays, since only a report creates
 * it, and a replay frame leaves it untouched. Nothing is marked changed for an aircraft that already is so.
 */
function skipAircraft(callsign: string, update: FrameUpdate): void {
  if (update.positions.delete(callsign)) update.positionsChanged = true
  if (update.reconciliations.delete(callsign)) update.reconciliationsChanged = true
  if (useReplayStore.getState().playbackMode !== 'live') return
  const delay = update.delays.get(callsign)
  if (!delay || isDelaySettled(delay)) return
  interruptLag(callsign)
  update.delays.set(callsign, settledDelay(delay))
  update.delaysChanged = true
}

/** What earlier frames left for one aircraft, read by the next interpolation. */
interface PriorFrameState {
  /** Previously known reliable heading (for stationary aircraft) */
  lastKnownHeading: number | null
  /** Current reconciliation state (for smooth transitions) */
  reconciliation: ReconciliationState | undefined
  /** The position we rendered last frame (for starting new reconciliations) */
  lastRenderedPos: { latitude: number; longitude: number; altitude: number } | undefined
  /** The display delay state; absent for replay and imported timelines */
  dynamicDelay: DynamicDelayState | undefined
}

/**
 * Compute interpolated/extrapolated state for an aircraft
 *
 * @param timeline - The aircraft's observation timeline
 * @param now - Current time in milliseconds
 * @param prior - What earlier frames left for this aircraft
 * @returns Interpolation result, updated heading, reconciliation and display delay state
 */
function interpolateTimeline(
  timeline: AircraftTimeline,
  now: number,
  prior: PriorFrameState,
): {
  result: TimelineInterpolationResult
  newLastKnownHeading: number
  newReconciliation: ReconciliationState | null
  newDynamicDelay: DynamicDelayState | null
} | null {
  const { observations: allObservations, metadata, lastSource, callsign } = timeline
  const { lastKnownHeading, lastRenderedPos, dynamicDelay } = prior

  if (allObservations.length === 0) {
    return null
  }

  // Filter observations to prefer vNAS when recent.
  // vNAS stops sending updates for idle/parked aircraft to save bandwidth, but we keep
  // VATSIM observations in the timeline as a fallback. When vNAS data is fresh (within
  // VNAS_PREFERENCE_THRESHOLD_MS), we use only vNAS observations for interpolation.
  // This provides smooth 1Hz interpolation when vNAS is active, and seamless fallback
  // to VATSIM's 15s updates when vNAS goes quiet.
  // A drop hold and a carried anchor are live only: replay, imported playback and buffer-replay seeks draw without
  const liveState = dynamicDelay && useReplayStore.getState().playbackMode === 'live' ? dynamicDelay : null
  const { stored, hold, observations } = drawnList(timeline, now, liveState)
  const holdExpired = hold === null && expiredHoldEases(liveState, now, lastRenderedPos)

  const newestObs = observations[observations.length - 1]
  const oldestObs = anchorSampleOf(stored)

  // Display delay always comes from the dynamic-delay state, which adapts to per-aircraft
  // observation cadence and rate-limits both increases and decreases for smooth transitions.
  // Imported timelines have no dynamicDelay state — fall back to the observation's recorded displayDelay (0 for
  // replay). An instant replay has the lag of its track.
  const { anchor, delayMs: displayDelay } = frameTiming(timeline, now, {
    anchor: oldestObs,
    delayMs: displayDelayFor(newestObs, lastSource, dynamicDelay),
  })

  // Calculate displayTime on the clock of the drawn source, which stamps observedAt: VATSIM's own for its reports, this
  // PC's for vNAS. Anchoring to a report's observed and received times takes out the skew between that clock and this PC's.
  //
  // CRITICAL: We anchor to the OLDEST on-time observation, not the newest. This ensures displayTime
  // progresses continuously with local time, regardless of when new observations arrive.
  //
  // If we anchored to newestObs, displayTime would jump whenever a new observation arrives:
  // - Before obs3: displayTime = obs2.observedAt - delay + 15000ms (waited 15s for update)
  // - After obs3: displayTime = obs3.observedAt - delay + 0ms (just received)
  // This causes a ~15s forward jump in displayTime, making aircraft visually snap.
  //
  // By anchoring to oldestObs, displayTime advances smoothly with local time:
  //   displayTime = oldestObs.observedAt + (now - oldestObs.receivedAt) - displayDelay
  //
  // As observations are pruned (MAX_OBSERVATIONS_PER_AIRCRAFT), the anchor stays fresh. A live aircraft's display
  // time is carried over a backward change of the anchor, and held at a drop's point while nothing newer is drawn
  // (`frameDisplayTime`). Display time reaching the first report drawn after a hold's point releases the hold.
  const holdUntil = hold && observations.length === 1 ? hold.point.observedAt : null
  const displayTime = frameDisplayTime(anchor, now, displayDelay, liveState, holdUntil)
  const releasesHold = hold !== null && observations.length > 1 && displayTime >= observations[1].observedAt

  // Find bracketing observations
  const [before, after] = findBracketingObservations(observations, displayTime)
  const { t, ramps, held } = bracketFraction(timeline, observations, before, after, displayTime)

  // DEBUG: Log interpolation state for ONE moving aircraft
  // Tracks position frame-to-frame to detect snaps
  // Only enabled when advanced.enableInterpolationDebugLogs is true in settings
  const debugLogsEnabled = useSettingsStore.getState().advanced?.enableInterpolationDebugLogs
  if (debugLogsEnabled) {
    const debugState = globalThis as Record<string, unknown>

    // Setup visibility change listener (once)
    if (!debugState.__visibilityListenerAdded && typeof document !== 'undefined') {
      debugState.__visibilityListenerAdded = true
      debugState.__lastVisibilityState = document.visibilityState
      document.addEventListener('visibilitychange', () => {
        const prevState = debugState.__lastVisibilityState
        const newState = document.visibilityState
        const ts = new Date().toISOString().slice(11, 23) // HH:MM:SS.mmm
        console.log(`[Interp] ${ts} 👁️ VISIBILITY: ${prevState} → ${newState}`)
        debugState.__lastVisibilityState = newState
        if (newState === 'visible') {
          debugState.__justBecameVisible = Date.now()
        }
      })
    }

    // Track the followed aircraft from viewport store
    // When user follows a new aircraft, switch debug logging to that aircraft
    const followedCallsign = useViewportStore.getState().getMainViewport()?.cameraState?.followingCallsign
    const currentTime = Date.now()

    // Check if current aircraft is the one we're tracking - update last seen time
    if (callsign === debugState.__interpDebugCallsign) {
      debugState.__interpDebugLastSeen = currentTime
    }

    // Auto-clear stale debug target when not following anyone
    // If we haven't seen the tracked aircraft in 5 seconds, clear it so we can pick a new one
    const STALE_THRESHOLD_MS = 5000
    const PICK_COOLDOWN_MS = 3000
    const lastSeen = debugState.__interpDebugLastSeen as number | undefined
    const lastPickAttempt = debugState.__interpDebugLastPickAttempt as number | undefined
    const isStale = debugState.__interpDebugCallsign && lastSeen && currentTime - lastSeen > STALE_THRESHOLD_MS

    if (isStale && !followedCallsign) {
      // Tracked aircraft disconnected and we're not following anyone - clear it
      const ts = new Date().toISOString().slice(11, 23)
      console.log(
        `[Interp] ${ts} DEBUG Aircraft ${debugState.__interpDebugCallsign} disconnected, will auto-pick new target`,
      )
      debugState.__interpDebugCallsign = null
      debugState.__interpDebugLastSeen = null
    }

    if (followedCallsign && followedCallsign !== debugState.__interpDebugCallsign) {
      // User started following a new aircraft - switch to tracking it
      debugState.__interpDebugCallsign = followedCallsign
      debugState.__interpDebugCounter = 0
      debugState.__interpLastLat = null
      debugState.__interpLastLon = null
      debugState.__interpLastObsCount = 0
      debugState.__interpLastOldestObsAt = null
      debugState.__interpLastNow = null
      debugState.__interpDebugLastSeen = currentTime
      debugState.__interpDebugLastPickAttempt = currentTime
      const ts = new Date().toISOString().slice(11, 23)
      console.log(`[Interp] ${ts} DEBUG Now tracking (followed): ${followedCallsign}`)
    } else if (!debugState.__interpDebugCallsign && newestObs.groundspeed > 50) {
      // Fallback: auto-pick first aircraft with positive airspeed if not following anyone
      // But only if we haven't tried recently (cooldown to avoid spam)
      const canPick = !lastPickAttempt || currentTime - lastPickAttempt > PICK_COOLDOWN_MS
      if (canPick) {
        debugState.__interpDebugCallsign = callsign
        debugState.__interpDebugCounter = 0
        debugState.__interpLastLat = null
        debugState.__interpLastLon = null
        debugState.__interpLastObsCount = 0
        debugState.__interpLastOldestObsAt = null
        debugState.__interpLastNow = null
        debugState.__interpDebugLastSeen = currentTime
        debugState.__interpDebugLastPickAttempt = currentTime
        const ts = new Date().toISOString().slice(11, 23)
        console.log(`[Interp] ${ts} DEBUG Now tracking: ${callsign} (gs=${newestObs.groundspeed.toFixed(0)}kts)`)
      }
    }

    if (callsign === debugState.__interpDebugCallsign) {
      debugState.__interpDebugCounter = ((debugState.__interpDebugCounter as number) || 0) + 1
      const counter = debugState.__interpDebugCounter as number
      const ts = new Date().toISOString().slice(11, 23) // HH:MM:SS.mmm

      // Calculate interpolation details
      const mode = before && after ? 'INTERP' : before ? 'EXTRAP_FWD' : after ? 'EXTRAP_BWD' : 'NONE'
      const interval = before && after ? after.observedAt - before.observedAt : 0

      // Detect oldestObs change (anchor point shift)
      const prevOldestObsAt = debugState.__interpLastOldestObsAt as number | null
      const oldestObsChanged = prevOldestObsAt !== null && prevOldestObsAt !== oldestObs.observedAt

      // Detect now jump (time skip from background)
      const prevNow = debugState.__interpLastNow as number | null
      const nowDelta = prevNow !== null ? now - prevNow : 0
      const nowJumped = nowDelta > 100 // More than 100ms between frames = suspicious

      // Log every 60 frames (~1 second) OR when observation count changes OR anchor changes OR now jumps
      const obsCountChanged = observations.length !== debugState.__interpLastObsCount
      const shouldLog = counter % 60 === 1 || obsCountChanged || oldestObsChanged || nowJumped

      if (shouldLog) {
        const dtFromNewest = displayTime - newestObs.observedAt
        const visibility = typeof document !== 'undefined' ? document.visibilityState : 'unknown'
        const justVisible = debugState.__justBecameVisible && now - (debugState.__justBecameVisible as number) < 1000

        // Build info tags
        const tags: string[] = []
        if (obsCountChanged) tags.push('NEW_OBS')
        if (oldestObsChanged) tags.push(`ANCHOR_SHIFT(${prevOldestObsAt}→${oldestObs.observedAt})`)
        if (nowJumped) tags.push(`NOW_JUMP(+${nowDelta}ms)`)
        if (justVisible) tags.push('JUST_VISIBLE')
        if (visibility === 'hidden') tags.push('HIDDEN')

        const tagStr = tags.length > 0 ? ` [${tags.join(', ')}]` : ''

        console.log(
          `[Interp] ${ts} ${callsign} ${mode} t=${t.toFixed(3)} obs=${observations.length} ` +
            `interval=${(interval / 1000).toFixed(1)}s dtNewest=${Math.round(dtFromNewest)}ms ` +
            `now=${now}${tagStr}`,
        )

        // Log observation timestamps when new data arrives or anchor changes
        if ((obsCountChanged || oldestObsChanged) && observations.length >= 2) {
          const obsInfo = observations
            .slice(0, 2)
            .concat(observations.slice(-2))
            .map((o, i) => `${i < 2 ? 'oldest' : 'newest'}[${i % 2}]: ${o.observedAt}`)
          console.log(`[Interp] ${ts}   Observations: ${obsInfo.join(', ')}`)
          console.log(
            `[Interp] ${ts}   displayTime=${displayTime} anchor=(obsAt=${oldestObs.observedAt}, rcvAt=${oldestObs.receivedAt})`,
          )
        }

        debugState.__interpLastObsCount = observations.length
      }

      // Update tracking state
      debugState.__interpLastOldestObsAt = oldestObs.observedAt
      debugState.__interpLastNow = now
    }
  }

  let latitude: number
  let longitude: number
  let altitude: number
  let groundspeed: number
  let groundTrack: number | null
  let groundFlagSource: AircraftObservation
  let pitch: number | null
  let roll: number | null
  let verticalRate: number | null
  let isExtrapolating = false
  let newReconciliation: ReconciliationState | null = null

  // Derive heading using our smart logic
  const { heading, isReliable } = deriveHeading(observations, before, after, lastKnownHeading)
  const anchorObservedAt = oldestObs.observedAt
  const reportFrame = { timeline, observations, liveState, now, displayTime, anchorObservedAt, holdExpired, heading }

  if (before && after) {
    // INTERPOLATION: displayTime is between two observations; back from buffer replay, from the bracket
    const { reconciliation, lastRenderedPos } = bracketPriorFrame(timeline, liveState, prior)
    const interval = after.observedAt - before.observedAt

    // Restart the reconciliation on a new 'after' target, a shifted anchor (startDisplayTime was taken against the old
    // one, and displayTime has jumped), or a change of `ramps` (its start time and floor were chosen for that hold)
    const restarts = reconciliationRestarts(reconciliation, after.observedAt, oldestObs.observedAt, ramps)

    if (restarts) {
      if (lastRenderedPos && !isLastBeforeGone(before) && !arrivesAtBefore(reconciliation, before, liveState)) {
        // We know exactly where the aircraft was, and when - use that as start point
        newReconciliation = {
          targetObservedAt: after.observedAt,
          targetSample: after,
          startLat: lastRenderedPos.latitude,
          startLon: lastRenderedPos.longitude,
          startAlt: lastRenderedPos.altitude,
          startDisplayTime: rampStartDisplayTime(lastDrawnDisplayTime(reportFrame, prior), after, ramps),
          anchorObservedAt: oldestObs.observedAt,
          ramps,
        }
        // Debug: log when starting new reconciliation
        const debugState = globalThis as Record<string, unknown>
        if (callsign === debugState.__interpDebugCallsign) {
          const ts = new Date().toISOString().slice(11, 23)
          const reason = restartReason(reconciliation, after.observedAt, oldestObs.observedAt, ramps)
          console.log(
            `[Interp] ${ts} ${callsign} ${reason} - using lastRenderedPos ` +
              `(${lastRenderedPos.latitude.toFixed(4)}, ${lastRenderedPos.longitude.toFixed(4)}) ` +
              `targetObs=${after.observedAt}`,
          )
        }
      } else {
        // First time seeing this aircraft, held at the sample it was gone after, or arriving at 'before' - start there
        newReconciliation = {
          targetObservedAt: after.observedAt,
          targetSample: after,
          startLat: before.latitude,
          startLon: before.longitude,
          startAlt: before.altitude,
          startDisplayTime: rampStartDisplayTime(before.observedAt, after, ramps),
          anchorObservedAt: oldestObs.observedAt,
          ramps,
        }
        // Debug
        const debugState = globalThis as Record<string, unknown>
        if (callsign === debugState.__interpDebugCallsign) {
          const ts = new Date().toISOString().slice(11, 23)
          console.log(
            `[Interp] ${ts} ${callsign} NEW TARGET - using before ` +
              `(${before.latitude.toFixed(4)}, ${before.longitude.toFixed(4)}) targetObs=${after.observedAt}`,
          )
        }
      }
    } else {
      // Continue with existing reconciliation
      newReconciliation = reconciliation!
    }

    // Interpolate from start position to 'after' over the remaining time
    const reconT = held ? 0 : reconciliationFraction(newReconciliation.startDisplayTime, after, displayTime, ramps)

    latitude = lerp(newReconciliation.startLat, after.latitude, reconT)
    longitude = lerp(newReconciliation.startLon, after.longitude, reconT)

    // Phase-aware altitude interpolation: use easing only at phase transitions
    // to match pitch rate-limiting behavior. During steady climbs/descents, use linear.
    //
    // Calculate vertical rates for adjacent segments to detect phase changes:
    // - If rate changes significantly (level→climb, climb→level), use smoothstep
    // - If rate is consistent (steady climb), use linear
    let altitudeBlend = 0 // 0 = linear, 1 = full smoothstep
    if (observations.length >= 2 && interval > 0) {
      // Current segment vertical rate (m/min)
      const currentRate = (after.altitude - before.altitude) / (interval / 60000)

      // Check segment BEFORE current (if exists)
      const beforeIdx = indexOfObservation(observations, before)
      let prevRate = currentRate // Default to same rate if no previous segment
      if (beforeIdx > 0) {
        const prevObs = observations[beforeIdx - 1]
        const prevInterval = before.observedAt - prevObs.observedAt
        if (prevInterval > 0) {
          prevRate = (before.altitude - prevObs.altitude) / (prevInterval / 60000)
        }
      }

      // Check segment AFTER current (if exists)
      const afterIdx = indexOfObservation(observations, after)
      let nextRate = currentRate // Default to same rate if no next segment
      if (afterIdx < observations.length - 1) {
        const nextObs = observations[afterIdx + 1]
        const nextInterval = nextObs.observedAt - after.observedAt
        if (nextInterval > 0) {
          nextRate = (nextObs.altitude - after.altitude) / (nextInterval / 60000)
        }
      }

      // Calculate how much the rate is changing at segment boundaries
      // Large changes = phase transition, apply more easing
      // Small changes = steady state, stay linear
      const RATE_CHANGE_THRESHOLD = 100 // m/min - significant change threshold
      const prevRateChange = Math.abs(currentRate - prevRate)
      const nextRateChange = Math.abs(currentRate - nextRate)

      // Apply easing proportional to rate change, capped at 0.7 (not full smoothstep)
      // Use the larger of the two boundary changes
      const maxRateChange = Math.max(prevRateChange, nextRateChange)
      altitudeBlend = Math.min(0.7, maxRateChange / (RATE_CHANGE_THRESHOLD * 3))
    }

    // A heading, or a height after extrapolation, drawn off the bracket's closes on it
    const place = { before, after, t, reconT, altitudeBlend }
    newReconciliation = withBracketGap(newReconciliation, place, reportFrame, prior)
    altitude = bracketAltitude(newReconciliation, place, now)
    groundTrack = bracketGroundTrack(before, after, t, held)

    // Interpolate ADS-B data if available on both observations
    groundFlagSource = held ? before : after // The later observation's ground state once the bracket moves
    pitch =
      before.pitch !== null && after.pitch !== null ? lerp(before.pitch, after.pitch, t) : (after.pitch ?? before.pitch)
    roll = before.roll !== null && after.roll !== null ? lerp(before.roll, after.roll, t) : (after.roll ?? before.roll)

    // Speed and vertical rate use the bracket fraction; the rate of a bracket held until its last cadence spans that
    const rateSpanMs = ramps ? VNAS_CADENCE_MS : interval
    ;({ groundspeed, verticalRate } = bracketRates(before, after, t, held, rateSpanMs))
  } else if (hold && (before ?? after) === hold.point) {
    // HELD AT A DROP: the hold's point with nothing on its other side, drawn as the aircraft last moved there: its
    // speed, track and attitude. Holding is not extrapolation, so it does not bump the display delay.
    const dropHeld = heldAtDropPosition(hold.point, reportFrame, holdEaseFrom(hold.point, reportFrame, prior))
    newReconciliation = dropHeld.reconciliation
    latitude = dropHeld.position.latitude
    longitude = dropHeld.position.longitude
    altitude = dropHeld.position.altitude
    groundspeed = hold.point.groundspeed
    groundTrack = hold.point.groundTrack
    groundFlagSource = hold.point
    pitch = hold.point.pitch
    roll = hold.point.roll
    verticalRate = hold.point.verticalRate
  } else if (
    before &&
    before === observations[observations.length - 1] &&
    (stoodUntilEnd(before) ||
      isStoppedVnasSample(observations, observations.length - 1, callsign, metadata.aircraftType))
  ) {
    // PARKED: vNAS goes silent for an aircraft that stands still, so the silence after a stopped sample (only the
    // newest observation) is held at that sample, not extrapolated. A recording marks it (`stoodUntilEnd`), as it can
    // lack the samples that showed the stop. Report what is drawn: no speed, no track, and no bump of the display delay.
    latitude = before.latitude
    longitude = before.longitude
    newReconciliation = parkedReconciliation(before, reportFrame, prior)
    altitude = parkedAltitude(before, newReconciliation, now)
    groundspeed = 0
    groundTrack = null
    groundFlagSource = before
    pitch = before.pitch
    roll = before.roll
    verticalRate = 0
  } else if (before) {
    // EXTRAPOLATION FORWARD: displayTime is after all observations
    // A change of the report it is extrapolated from, or a drop hold's expiry, is eased from where it was drawn
    const drawn = drawFromReport(before, reportFrame, prior)
    ;({ latitude, longitude, altitude } = drawn.position)
    groundTrack = before.groundTrack

    // FALLBACK: Calculate groundTrack from position change if not provided (e.g., VATSIM)
    // Use the last two observations to determine direction of travel
    if (groundTrack === null && observations.length >= 2) {
      const prev = observations[observations.length - 2]
      const obsInterval = before.observedAt - prev.observedAt

      if (obsInterval > 0) {
        const distanceMeters =
          haversineDistanceFt(prev.latitude, prev.longitude, before.latitude, before.longitude) * FEET_TO_METERS

        // Same threshold logic as interpolation case
        const intervalSeconds = obsInterval / 1000
        const minDistanceForInterval = Math.max(3.0, 0.5 * intervalSeconds)

        if (distanceMeters > minDistanceForInterval) {
          groundTrack = calculateBearing(prev.latitude, prev.longitude, before.latitude, before.longitude)
        }
      }
    }

    // Pass through ADS-B data from last observation
    groundFlagSource = before
    pitch = before.pitch
    roll = before.roll

    // Kept for the next frame that extrapolates; a bracket starts fresh from lastRenderedPos (tracked by caller)
    newReconciliation = drawn.reconciliation

    // Vertical rate: prefer ADS-B data, otherwise estimate from recent observations
    if (before.verticalRate !== null) {
      verticalRate = before.verticalRate
    } else if (observations.length >= 2) {
      // Calculate from the last two observations
      const prev = observations[observations.length - 2]
      const interval = before.observedAt - prev.observedAt
      if (interval > 0) {
        const altitudeDeltaMeters = before.altitude - prev.altitude
        const intervalMinutes = interval / 60000
        const verticalRateMetersPerMin = altitudeDeltaMeters / intervalMinutes
        verticalRate = verticalRateMetersPerMin / 0.3048 // Convert to fpm
      } else {
        verticalRate = null
      }
    } else {
      verticalRate = null
    }
    ;({ groundspeed, groundTrack, verticalRate } = ratesPastSample(drawn.motion, groundTrack, verticalRate))
    isExtrapolating = true
  } else if (after) {
    // HELD: displayTime is before all observations (a new aircraft, until display time reaches its first report, or
    // one a drop left a single report). Holding is not extrapolation, so it does not bump the display delay.
    const drawn = drawBeforeFirstReport(after, reportFrame, prior)
    ;({ latitude, longitude, altitude } = drawn.position)
    ;({ groundspeed, groundTrack, verticalRate } = drawn.rates)
    newReconciliation = drawn.reconciliation
    // Pass through ADS-B data
    groundFlagSource = after
    pitch = after.pitch
    roll = after.roll
  } else {
    // No observations (shouldn't happen if we checked length > 0)
    return null
  }

  // Interpolate heading between observations for smooth animation
  // We always interpolate when we have two observations, even if headings are "unreliable"
  // (e.g., RealTraffic derived from track). This prevents jarring yaw snaps on ground.
  // The "unreliable" flag is for choosing which heading to trust, not for skipping interpolation.
  // What is left of a heading gap (to a new report, or to the bracket) is drawn on top
  const holdGap = newReconciliation?.holdGap
  const finalHeading = drawnHeading({ before, after, t }, heading, holdGap, now)

  // Update lastKnownHeading if this heading is reliable
  const newLastKnownHeading = isReliable ? finalHeading : (lastKnownHeading ?? finalHeading)

  // Calculate observation age (how old is the most recent observation)
  const mostRecent = observations[observations.length - 1]
  const observationAge = now - mostRecent.receivedAt

  // Debug: Log position delta from last frame (only for tracked aircraft)
  const debugState = globalThis as Record<string, unknown>
  if (callsign === debugState.__interpDebugCallsign && lastRenderedPos) {
    const latDelta = (latitude - lastRenderedPos.latitude) * 111320
    const lonDelta = (longitude - lastRenderedPos.longitude) * 111320 * Math.cos((latitude * Math.PI) / 180)
    const distance = Math.sqrt(latDelta * latDelta + lonDelta * lonDelta)
    if (distance > 50) {
      const ts = new Date().toISOString().slice(11, 23)
      const justVisible = debugState.__justBecameVisible && now - (debugState.__justBecameVisible as number) < 2000
      const visibility = typeof document !== 'undefined' ? document.visibilityState : 'unknown'
      console.log(
        `[Interp] ${ts} ${callsign} ⚠️ SNAP! delta=${distance.toFixed(1)}m ` +
          `from=(${lastRenderedPos.latitude.toFixed(5)}, ${lastRenderedPos.longitude.toFixed(5)}) ` +
          `to=(${latitude.toFixed(5)}, ${longitude.toFixed(5)}) ` +
          `visibility=${visibility}${justVisible ? ' JUST_VISIBLE' : ''}`,
      )
    }
  }

  const hovers = isHoveringType(metadata.aircraftType)
  const heightAboveGround = drawnHeightAboveGround(observations, { before, after, t }, now, hovers, holdGap)

  // Update dynamic delay state if enabled.
  // This applies smooth transitions and handles extrapolation bumps.
  // The updated state is returned so the caller can persist it for next frame.
  let newDynamicDelay: DynamicDelayState | null = null
  if (dynamicDelay) {
    // The stopped rate waits until display time reaches where the aircraft came to rest
    const newestStopped =
      isNewestStill(observations, callsign, metadata.aircraftType) &&
      displayTime >= stillRunStartAt(observations, hovers)
    newDynamicDelay = delayAfterFrame(dynamicDelay, liveState, {
      now,
      isExtrapolating,
      newestStopped,
      hold: releasesHold ? null : hold,
      displayTime,
      position: { latitude, longitude, altitude, heading: finalHeading },
      heightAboveGround,
    })
  }

  // The run and the last two heights read samples up to the bracket's `after`, never beyond; while extrapolating or
  // held, up to `before`. Only an aircraft without a resting height of its own reads them: lane B reads the run, and
  // the pair confirms a resting height learned only from its type
  const laneB = heightAboveGround !== null && restingHeightSourceFor(callsign, metadata.aircraftType)?.source !== 'own'
  const runEnd = before && after && !held ? after : before
  const settleRun = laneB ? settleRunEndingAt(observations, runEnd) : undefined
  const lastTwoHeights = laneB ? lastTwoHeightsEndingAt(observations, runEnd) : undefined
  const raisedRestInput = heightAboveGround !== null ? raisedRestInputEndingAt(observations, runEnd) : undefined

  return {
    result: {
      callsign,
      latitude,
      longitude,
      altitude,
      heading: finalHeading,
      groundspeed,
      groundTrack,
      reportedGroundspeed: newestObs.groundspeed,
      // Extended ADS-B data
      onGround: drawingGroundFlag(groundFlagSource, heightAboveGround),
      reportedAirborne: heightAboveGround === null && reportedAirborneOf(observations, groundFlagSource),
      heightAboveGround,
      sourceGroundHeight: hovers ? sourceGroundHeightAt(observations, { before, after, t }) : null,
      sourceGroundIsCurrent: hovers && isSourceGroundCurrent({ before, after, t }, { latitude, longitude }),
      settleRun,
      lastTwoHeights,
      raisedRestInput,
      bracketStartStopped: movesFromStop(observations, { before, after, t }, holdGap, reportFrame, prior),
      displayAnchorOffsetMs: displayTime - now,
      heldAtDrop: hold !== null,
      pitch,
      roll,
      verticalRate,
      // Metadata
      cid: metadata.cid,
      aircraftType: metadata.aircraftType,
      transponder: metadata.transponder,
      departure: metadata.departure,
      arrival: metadata.arrival,
      source: lastSource,
      displayDelay,
      isExtrapolating,
      observationAge,
      observationCount: observations.length,
      displayTime,
    },
    newLastKnownHeading,
    newReconciliation,
    newDynamicDelay,
  }
}

/** Logs a sample added to the aircraft `__interpDebugCallsign` names, in a development build. */
function logAdded(
  { callsign, observation }: HeldUpdate,
  existing: AircraftTimeline | undefined,
  after: { observations: AircraftObservation[]; pruned: boolean; dynamicDelay: DynamicDelayState },
): void {
  if (!import.meta.env.DEV) return
  if (callsign !== (globalThis as Record<string, unknown>).__interpDebugCallsign) return
  const { observations, pruned, dynamicDelay } = after
  const ts = new Date().toISOString().slice(11, 23)
  const oldestBefore = existing?.observations[0]?.observedAt ?? null
  const oldestAfter = observations[0]?.observedAt ?? null
  const anchorShift =
    oldestBefore !== null && oldestBefore !== oldestAfter ? ` ANCHOR_SHIFT(${oldestBefore}→${oldestAfter})` : ''
  const intervalInfo =
    dynamicDelay.intervalHistory.length > 0
      ? ` intervals=[${dynamicDelay.intervalHistory.map((i) => i.toFixed(0)).join(',')}]ms target=${dynamicDelay.targetDelayMs.toFixed(0)}ms`
      : ''
  console.log(
    `[Interp] ${ts} ${callsign} +OBS obsAt=${observation.observedAt} rcvAt=${observation.receivedAt} ` +
      `total=${observations.length}${pruned ? ' PRUNED' : ''}${anchorShift}${intervalInfo}`,
  )
}

/** What an aircraft has after one more update, which its timeline may refuse. */
function admitUpdate(state: AircraftState, update: HeldUpdate): AircraftState {
  const { timeline: existing, dynamicDelay: lastDelay } = state
  const { callsign, observation, metadata } = update
  // Merge metadata to preserve VATSIM flight plan data when vNAS provides positions
  const mergedMetadata = mergeObservationMetadata(callsign, existing?.metadata, observation, metadata)

  // Always add VATSIM observations to keep the timeline alive, even when vNAS
  // is active. This ensures we have fallback data when vNAS goes quiet for
  // idle/parked aircraft. The interpolation logic will prefer vNAS observations
  // when they're recent (within VNAS_PREFERENCE_THRESHOLD_MS).
  //
  // However, don't insert VATSIM observations that are older than our newest
  // observation - that would insert stale data into the middle of the timeline.
  if (existing && isStaleVatsimReport(existing.observations, observation)) {
    // Older than what we have: skip the position, keep the metadata. lastReceivedAt stays, since no data was
    // accepted, so the prune still sees how old the position is; lastListedAt records that VATSIM names the
    // aircraft, which keeps a stopped one while it is listed and a moving one up to LISTED_AIRCRAFT_TIMEOUT_MS
    // (`survivesPrune`). The first newer report refreshes lastReceivedAt.
    return { ...state, timeline: { ...existing, metadata: mergedMetadata, lastListedAt: observation.receivedAt } }
  }

  const latest = {
    metadata: mergedMetadata,
    lastSource: observation.source,
    lastReceivedAt: observation.receivedAt,
  }
  let observations = [observation]
  let pruned = false
  let clockStepMs = 0
  if (existing) {
    // Check if this observation is too close to the last one from the same source
    const admitted = admitToTimeline(existing, observation)
    // Too close, skip but update metadata. Preserve existing lastSource —
    // the dropped observation's position wasn't kept, so the source of the
    // actual newest stored observation is unchanged.
    if (!admitted) return { ...state, timeline: { ...existing, ...latest, lastSource: existing.lastSource } }

    clockStepMs = admitted.clockStepMs
    forgetStopDecisionsAfter(admitted.stored, observation)
    // Prune old observations by age (and hard cap)
    const pruneResult = pruneObservations(insertByObservedAt(admitted.stored, observation), observation.receivedAt)
    observations = pruneResult.pruned
    pruned = pruneResult.removed.length > 0
    keepPruned(callsign, pruneResult.removed, latest)
  }
  recordObservationRest(callsign, observation, mergedMetadata.aircraftType)

  const dynamicDelay = updateDynamicDelayState(
    delayOnSteppedClock(lastDelay, clockStepMs),
    observations,
    observation.receivedAt,
    { callsign, aircraftType: mergedMetadata.aircraftType },
  )
  logAdded(update, existing, { observations, pruned, dynamicDelay })
  return { timeline: { callsign, observations, ...latest, lastListedAt: carriedListedAt(existing) }, dynamicDelay }
}

/** The timelines and delay states that updates are written to. */
type TimelineMaps = Pick<AircraftTimelineStore, 'timelines' | 'dynamicDelays'>

/** Admits updates one by one. */
function admitUpdates(batch: HeldUpdate[], { timelines, dynamicDelays }: TimelineMaps): void {
  for (const update of batch) {
    const { callsign } = update
    const state = { timeline: timelines.get(callsign), dynamicDelay: dynamicDelays.get(callsign) }
    const { timeline, dynamicDelay } = admitUpdate(state, update)
    if (timeline) timelines.set(callsign, timeline)
    if (dynamicDelay) dynamicDelays.set(callsign, dynamicDelay)
  }
}

/** Whether a vNAS sample shows the aircraft moving from the one before it, so that no rule can take it as stopped. */
function movesOn(previous: AircraftObservation, sample: AircraftObservation): boolean {
  const isOneStep = sample.observedAt - previous.observedAt >= REPEAT_DELIVERY_MAX_MS
  return isOneStep && stepSpeedKts(previous, sample) >= STOPPED_SPEED_KTS
}

const ADMISSION_RULES: AdmissionRules = {
  admit: admitUpdate,
  isRefused,
  lastOfSource: lastObservationOfSource,
  mergeMetadata: mergeObservationMetadata,
  recordRest: recordObservationRest,
  movesOn,
  delayAfter: updateDynamicDelayState,
  keepPruned,
}

/**
 * Admits what was held of each aircraft, which stands together in the batch: what live's limits would take out by the end
 * goes past the timeline (`takeOlderUpdates`). One aircraft after the other, since each can teach its type's resting height.
 */
function admitHeldUpdates(batch: HeldUpdate[], maps: TimelineMaps): void {
  const { timelines, dynamicDelays } = maps
  for (let start = 0, end = 0; start < batch.length; start = end) {
    const { callsign } = batch[start]
    while (end < batch.length && batch[end].callsign === callsign) end++
    const state = { timeline: timelines.get(callsign), dynamicDelay: dynamicDelays.get(callsign) }
    const { timeline, dynamicDelay, newer } = takeOlderUpdates(state, batch.slice(start, end), ADMISSION_RULES)
    if (timeline) timelines.set(callsign, timeline)
    if (dynamicDelay) dynamicDelays.set(callsign, dynamicDelay)
    admitUpdates(newer, maps)
  }
}

/** Adds updates to the timelines as `admit` does, in one change of the store. */
function storeUpdates(batch: HeldUpdate[], admit: (batch: HeldUpdate[], maps: TimelineMaps) => void): void {
  const { timelines, dynamicDelays, recentlyRemoved } = useAircraftTimelineStore.getState()
  const updated = { timelines: new Map(timelines), dynamicDelays: new Map(dynamicDelays) }
  admit(batch, updated)

  // Remove reappeared aircraft from graveyard
  let updatedGraveyard: Map<string, GraveyardEntry> | null = null
  for (const { callsign } of batch) {
    if (!recentlyRemoved.has(callsign)) continue
    updatedGraveyard ??= new Map(recentlyRemoved)
    updatedGraveyard.delete(callsign)
  }
  useAircraftTimelineStore.setState(updatedGraveyard ? { ...updated, recentlyRemoved: updatedGraveyard } : updated)
}

export const useAircraftTimelineStore = create<AircraftTimelineStore>((set, get) => ({
  timelines: new Map(),
  recentlyRemoved: new Map(),
  lastKnownHeadings: new Map(),
  lastRenderedPositions: new Map(),
  dynamicDelays: new Map(),
  reconciliationStates: new Map(),
  pruneTimer: null,
  loads: 0,

  /**
   * Add a single observation for an aircraft
   */
  addObservation: (callsign, observation, metadata) => {
    if (keptForLater([{ callsign, observation, metadata }])) return

    const { timelines } = get()
    const existing = timelines.get(callsign)

    // Merge metadata to preserve VATSIM flight plan data when vNAS provides positions
    const mergedMetadata = mergeObservationMetadata(callsign, existing?.metadata, observation, metadata)

    let observations: AircraftObservation[]
    let pruned = false
    let clockStepMs = 0

    if (existing) {
      // A VATSIM report not newer than the newest stored observation: keep the metadata only (the batch path also
      // records it in lastListedAt)
      if (isStaleVatsimReport(existing.observations, observation)) {
        const updated = new Map(timelines)
        updated.set(callsign, { ...existing, metadata: mergedMetadata })
        set({ timelines: updated })
        return
      }

      // Check if this observation is too close to the last one from the same source
      const admitted = admitToTimeline(existing, observation)
      if (!admitted) {
        // Too close, skip this observation but update metadata.
        // Preserve existing lastSource — the dropped observation didn't actually
        // contribute a position, so its source shouldn't be propagated. Matches
        // the batch path's behavior at the equivalent skip site.
        const updated = new Map(timelines)
        updated.set(callsign, { ...existing, metadata: mergedMetadata, lastReceivedAt: observation.receivedAt })
        set({ timelines: updated })
        return
      }

      // Add to existing timeline
      clockStepMs = admitted.clockStepMs
      forgetStopDecisionsAfter(admitted.stored, observation)
      observations = insertByObservedAt(admitted.stored, observation)

      // Prune old observations by age (and hard cap)
      const pruneResult = pruneObservations(observations, observation.receivedAt)
      observations = pruneResult.pruned
      pruned = pruneResult.removed.length > 0
      keepPruned(callsign, pruneResult.removed, {
        metadata: mergedMetadata,
        lastSource: observation.source,
        lastReceivedAt: observation.receivedAt,
      })
    } else {
      // New aircraft
      observations = [observation]
    }
    recordObservationRest(callsign, observation, mergedMetadata.aircraftType)

    // Update dynamic delay state
    const { dynamicDelays } = get()
    const dynamicDelay = updateDynamicDelayState(
      delayOnSteppedClock(dynamicDelays.get(callsign), clockStepMs),
      observations,
      observation.receivedAt,
      {
        callsign,
        aircraftType: mergedMetadata.aircraftType,
      },
    )

    logAdded({ callsign, observation, metadata }, existing, { observations, pruned, dynamicDelay })

    const updated = new Map(timelines)
    updated.set(callsign, {
      callsign,
      observations,
      metadata: mergedMetadata,
      lastSource: observation.source,
      lastReceivedAt: observation.receivedAt,
      lastListedAt: carriedListedAt(existing),
    })
    const updatedDelays = new Map(dynamicDelays)
    updatedDelays.set(callsign, dynamicDelay)

    // Remove from graveyard if aircraft reappeared
    const { recentlyRemoved } = get()
    if (recentlyRemoved.has(callsign)) {
      const updatedGraveyard = new Map(recentlyRemoved)
      updatedGraveyard.delete(callsign)
      set({ timelines: updated, dynamicDelays: updatedDelays, recentlyRemoved: updatedGraveyard })
    } else {
      set({ timelines: updated, dynamicDelays: updatedDelays })
    }

    // Broadcast observation to insets and remote browsers
    if (observationBroadcastCallback) {
      // Relay the type the source named, as the batch path relays its batch: receivers remember it as that source's
      observationBroadcastCallback([
        { callsign, observation, metadata: { ...mergedMetadata, aircraftType: metadata.aircraftType } },
      ])
    }
  },

  /**
   * Add a batch of observations (more efficient for snapshots)
   */
  addObservationBatch: (batch) => {
    if (keptForLater(batch)) return
    storeUpdates(batch, admitUpdates)

    // Broadcast observations to insets (if callback registered by main app)
    if (observationBroadcastCallback && batch.length > 0) {
      observationBroadcastCallback(batch)
    }
  },

  releaseHeldUpdates: () => {
    keptRecording = null
    interruptLags()
    const removed = new Set<string>()
    // The updates were broadcast when they arrived
    for (const { updates, drops, removals } of takeHeldRounds()) {
      if (updates.length > 0) storeUpdates(updates, admitHeldUpdates)
      for (const callsign of [...applyDrops(drops), ...removeTimelines(removals)]) removed.add(callsign)
    }
    // One that came back is not announced: other screens would remove it, and vnasStore would forget its speeds
    const { timelines } = get()
    announceRemovals([...removed].filter((callsign) => !timelines.has(callsign)))
    get().pruneStaleAircraft()
  },

  removeAircraft: (callsign) => {
    const { playbackMode } = useReplayStore.getState()
    if (playbackMode === 'imported') return
    const removal = { callsign, at: Date.now() }
    if (playbackMode === 'replay') holdRemoval(removal)
    else announceRemovals(removeTimelines([removal]))
  },

  /**
   * Drop every observation contributed by one source.
   *
   * Whether VATSIM also reports an aircraft is decided from the latest VATSIM pilot
   * list, not from the stored observations: during a long vNAS stream the VATSIM
   * points are skipped or pruned. An aircraft VATSIM lists keeps its timeline,
   * stripped of the source and seeded with an observation from the latest VATSIM
   * batch, provided VATSIM is polling and that batch is younger than AIRCRAFT_TIMEOUT.
   * Otherwise a timeline left with no observations is removed exactly as
   * removeAircraft removes it, and one that still holds other sources keeps them,
   * with lastSource/lastReceivedAt and its dynamicDelays entry re-derived from the newest survivor.
   * What is stripped is kept with the aircraft's pruned samples, for the files saved later and for an instant replay
   * (`getRecordedTimelines`).
   * Removals are announced to insets and listeners in one batch. During a buffer replay the timelines stay as they are:
   * the drop, with who it takes and their VATSIM entries found now, is held for `releaseHeldUpdates`. An imported
   * file's timelines keep their recorded sources, and the drop is ignored.
   */
  dropSourceObservations: (source, callsigns) => {
    get().applySourceDrops(findDrops(source, callsigns))
  },

  applySourceDrops: (drops) => {
    const { playbackMode } = useReplayStore.getState()
    if (playbackMode === 'imported' || drops.length === 0) return
    dropBroadcastCallback?.(drops)
    if (playbackMode === 'replay') holdDrops(drops)
    else announceRemovals(applyDrops(drops))
  },

  /**
   * Remove aircraft that haven't received updates recently (`survivesPrune`)
   */
  pruneStaleAircraft: () => {
    // Skip pruning in replay/imported modes — all data is historical
    const playbackMode = useReplayStore.getState().playbackMode
    if (playbackMode !== 'live') return

    const {
      timelines,
      recentlyRemoved,
      lastKnownHeadings,
      lastRenderedPositions,
      dynamicDelays,
      reconciliationStates,
    } = get()
    const now = Date.now()
    const limit = keptLimit(now)
    if (limit) trimDropped(limit)
    // A recording built for a file is not held on to: it is a copy of every sample
    keptRecording = null
    const removedCallsigns: string[] = []

    const updatedTimelines = new Map(timelines)
    const updatedGraveyard = new Map(recentlyRemoved)
    const updatedHeadings = new Map(lastKnownHeadings)
    const updatedPositions = new Map(lastRenderedPositions)
    const updatedDelays = new Map(dynamicDelays)
    const updatedReconciliations = new Map(reconciliationStates)

    // Move timed-out aircraft to graveyard
    for (const [callsign, timeline] of timelines) {
      if (!survivesPrune(timeline, now)) {
        const recorded = keepRemoved(timeline, now, false)
        forgetAircraftRest(callsign)
        updatedTimelines.delete(callsign)
        updatedGraveyard.set(callsign, {
          timeline: recorded,
          dynamicDelay: dynamicDelays.get(callsign),
          removedAt: now,
        })
        updatedHeadings.delete(callsign)
        updatedPositions.delete(callsign)
        updatedDelays.delete(callsign)
        updatedReconciliations.delete(callsign)
        removedCallsigns.push(callsign)
      }
    }

    // Purge graveyard entries older than MAX_OBSERVATION_AGE_MS
    for (const [callsign, entry] of recentlyRemoved) {
      if (now - entry.removedAt > MAX_OBSERVATION_AGE_MS) {
        updatedGraveyard.delete(callsign)
      }
    }

    const graveyardChanged = updatedGraveyard.size !== recentlyRemoved.size

    if (removedCallsigns.length > 0 || graveyardChanged) {
      set({
        timelines: updatedTimelines,
        recentlyRemoved: updatedGraveyard,
        lastKnownHeadings: updatedHeadings,
        lastRenderedPositions: updatedPositions,
        dynamicDelays: updatedDelays,
        reconciliationStates: updatedReconciliations,
      })

      // Broadcast removals to insets (if callback registered by main app)
      if (removedCallsigns.length > 0 && removalBroadcastCallback) {
        removalBroadcastCallback(removedCallsigns)
      }

      // Notify in-process subscribers (e.g., vnasStore) so they can clean up
      // their per-aircraft state.
      notifyAircraftRemoved(removedCallsigns)
    }
  },

  /**
   * Start the periodic prune timer
   */
  startPruneTimer: () => {
    const { pruneTimer } = get()
    if (pruneTimer) return

    const timer = setInterval(() => {
      get().pruneStaleAircraft()
    }, PRUNE_INTERVAL)

    set({ pruneTimer: timer })
  },

  /**
   * Stop the periodic prune timer
   */
  stopPruneTimer: () => {
    const { pruneTimer } = get()
    if (pruneTimer) {
      clearInterval(pruneTimer)
      set({ pruneTimer: null })
    }
  },

  /**
   * Clear all timelines
   */
  clear: () => {
    clearHeldUpdates()
    clearDropped()
    keptRecording = null
    for (const callsign of get().timelines.keys()) forgetAircraftRest(callsign)
    set({
      timelines: new Map(),
      recentlyRemoved: new Map(),
      lastKnownHeadings: new Map(),
      lastRenderedPositions: new Map(),
      dynamicDelays: new Map(),
      reconciliationStates: new Map(),
    })
  },

  clearInterpolationState: () => {
    set({
      lastRenderedPositions: new Map(),
      reconciliationStates: new Map(),
    })
  },

  /**
   * Get interpolated state for a single aircraft
   *
   * NOTE: This is a pure getter - it does NOT update lastKnownHeadings.
   * Use getInterpolatedStates() for the main rendering loop, which
   * batches heading updates efficiently.
   */
  getInterpolatedState: (callsign, now) => {
    const { timelines, lastKnownHeadings, reconciliationStates, lastRenderedPositions, dynamicDelays } = get()
    const timeline = drawnTimelines(timelines).get(callsign)
    if (!timeline || isAbsentFromRecording(timeline, now, dynamicDelays.get(callsign))) return null

    const result = interpolateTimeline(timeline, now, {
      lastKnownHeading: lastKnownHeadings.get(callsign) ?? null,
      reconciliation: reconciliationStates.get(callsign),
      lastRenderedPos: lastRenderedPositions.get(callsign),
      dynamicDelay: dynamicDelays.get(callsign),
    })

    // Return result without mutating store state
    // Heading/reconciliation/dynamicDelay updates are only applied by getInterpolatedStates() batch operation
    return result?.result ?? null
  },

  /**
   * Get interpolated states for the aircraft that can be drawn in the range, or for all of them when it is null.
   *
   * An aircraft beyond the range (`isBeyondDrawRange`), or gone from a recording (`isAbsentFromRecording`), costs only
   * the test. Its timeline, last known heading and learned resting height stay; what a later frame would glide from
   * does not (`skipAircraft`).
   */
  getInterpolatedStates: (now, range) => {
    const { timelines, lastKnownHeadings, lastRenderedPositions, dynamicDelays, reconciliationStates } = get()
    const results = new Map<string, TimelineInterpolationResult>()
    const updatedHeadings = new Map(lastKnownHeadings)
    const update: FrameUpdate = {
      positions: new Map(lastRenderedPositions),
      reconciliations: new Map(reconciliationStates),
      delays: new Map(dynamicDelays),
      positionsChanged: false,
      reconciliationsChanged: false,
      delaysChanged: false,
    }
    let headingsChanged = false
    const isRecordingLag = isLivePlayback() && !isInsetContext()

    for (const [callsign, timeline] of drawnTimelines(timelines)) {
      const dynamicDelay = dynamicDelays.get(callsign)
      const isAbsent = isAbsentFromRecording(timeline, now, dynamicDelay)
      if (isAbsent || (range && isBeyondDrawRange(timeline, now, range, dynamicDelay))) {
        skipAircraft(callsign, update)
        continue
      }
      const lastKnownHeading = lastKnownHeadings.get(callsign) ?? null
      const reconciliation = reconciliationStates.get(callsign)
      const interpolation = interpolateTimeline(timeline, now, {
        lastKnownHeading,
        reconciliation,
        lastRenderedPos: lastRenderedPositions.get(callsign),
        dynamicDelay,
      })

      if (interpolation) {
        results.set(callsign, interpolation.result)

        // Track heading updates
        if (interpolation.newLastKnownHeading !== lastKnownHeading) {
          updatedHeadings.set(callsign, interpolation.newLastKnownHeading)
          headingsChanged = true
        }

        // Update last rendered position for next frame
        const { latitude, longitude, altitude } = interpolation.result
        const prevPos = lastRenderedPositions.get(callsign)
        if (
          !prevPos ||
          prevPos.latitude !== latitude ||
          prevPos.longitude !== longitude ||
          prevPos.altitude !== altitude
        ) {
          update.positions.set(callsign, { latitude, longitude, altitude })
          update.positionsChanged = true
        }

        // Update reconciliation state
        if (interpolation.newReconciliation !== reconciliation) {
          if (interpolation.newReconciliation) {
            update.reconciliations.set(callsign, interpolation.newReconciliation)
          } else {
            update.reconciliations.delete(callsign)
          }
          update.reconciliationsChanged = true
        }

        // Save the dynamic delay state every frame, even when the delay itself is steady:
        // applyDelayTransition rate-limits by the time since lastUpdateTime, so a stale
        // lastUpdateTime would let the first change after a steady period jump in one frame.
        if (interpolation.newDynamicDelay) {
          update.delays.set(callsign, interpolation.newDynamicDelay)
          update.delaysChanged = true
          if (isRecordingLag) noteLag(callsign, now, now - interpolation.result.displayTime)
        }
      }
    }

    // Batch update state if anything changed
    if (headingsChanged || update.positionsChanged || update.reconciliationsChanged || update.delaysChanged) {
      set({
        lastKnownHeadings: headingsChanged ? updatedHeadings : lastKnownHeadings,
        lastRenderedPositions: update.positionsChanged ? update.positions : lastRenderedPositions,
        reconciliationStates: update.reconciliationsChanged ? update.reconciliations : reconciliationStates,
        dynamicDelays: update.delaysChanged ? update.delays : dynamicDelays,
      })
    }

    return results
  },

  /**
   * Get the raw timeline for an aircraft (for debugging)
   */
  getTimeline: (callsign) => {
    return get().timelines.get(callsign)
  },

  getRecordedTimelines: () => {
    const { timelines } = get()
    // An open file's timelines are its recording
    if (useReplayStore.getState().playbackMode === 'imported') return timelines
    const limit = keptLimit(Date.now())
    if (limit) trimDropped(limit)
    return recordedTimelines(timelines)
  },

  getShownObservations: (callsign) => {
    const timeline = drawnTimelines(get().timelines).get(callsign)
    if (!timeline) return undefined
    const { timestamp, playbackMode } = getAircraftDataSource()
    if (playbackMode !== 'live') return stretchAt(timeline.observations, timestamp).samples
    return drawnList(timeline, Date.now(), get().dynamicDelays.get(callsign) ?? null).observations
  },

  /**
   * Get the data loading status for the overlay.
   * Returns whether we have aircraft in range and whether any are ready to render.
   */
  getDataLoadingStatus: () => {
    const { timelines } = get()
    let hasAircraftInRange = false
    let hasReadyAircraft = false

    for (const timeline of timelines.values()) {
      if (timeline.observations.length >= 1) {
        hasAircraftInRange = true
      }
      if (timeline.observations.length >= 2) {
        hasReadyAircraft = true
        break // Found a ready aircraft, no need to continue
      }
    }

    return { hasAircraftInRange, hasReadyAircraft }
  },

  /**
   * Load all replay snapshots into the timeline store.
   * Converts each snapshot into observations for all aircraft.
   */
  loadReplaySnapshots: (snapshots) => {
    // Clear existing data
    get().clear()
    set({ loads: get().loads + 1 })

    if (snapshots.length === 0) return

    // Build timelines from all snapshots
    const timelines = new Map<string, AircraftTimeline>()

    for (const snapshot of snapshots) {
      const snapshotTime = snapshot.timestamp

      for (const state of snapshot.aircraftStates) {
        const callsign = state.callsign

        // Create observation from serialized state
        // Use extended fields if available (newer exports include these)
        const observation: AircraftObservation = {
          latitude: state.latitude,
          longitude: state.longitude,
          altitude: state.altitude,
          heading: state.heading,
          groundspeed: state.groundspeed,
          groundTrack: state.groundTrack ?? null,
          headingIsTrue: false, // Assume not true heading for VATSIM data
          onGround: state.onGround === 1 ? true : state.onGround === 0 ? false : null,
          pitch: null, // Not available in replay data
          roll: state.roll ?? null,
          verticalRate: state.baroRate ?? null,
          source: 'replay',
          observedAt: snapshotTime,
          receivedAt: snapshotTime,
          displayDelay: SOURCE_DISPLAY_DELAYS.replay, // No delay for replay - we're scrubbing through historical data
        }

        const metadata: AircraftMetadata = {
          cid: state.cid,
          aircraftType: state.aircraftType,
          transponder: state.transponder,
          departure: state.departure,
          arrival: state.arrival,
        }

        const existing = timelines.get(callsign)
        if (existing) {
          // Add to existing timeline
          existing.observations.push(observation)
          existing.metadata = metadata
          existing.lastSource = 'replay'
          existing.lastReceivedAt = snapshotTime
        } else {
          // Create new timeline
          timelines.set(callsign, {
            callsign,
            observations: [observation],
            metadata,
            lastSource: 'replay',
            lastReceivedAt: snapshotTime,
            lastListedAt: null,
          })
        }
      }
    }

    // Order by observed time, as every reader takes a timeline
    for (const timeline of timelines.values()) timeline.observations.sort(byObservedAt)

    set({ timelines, lastKnownHeadings: new Map() })
  },

  loadImportedTimelines: (serialized) => {
    get().clear()
    set({ loads: get().loads + 1 })

    if (serialized.length === 0) return

    const timelines = new Map<string, AircraftTimeline>()

    for (const entry of serialized) {
      // Normalize observations for imported playback:
      // - Set receivedAt = observedAt so the interpolation anchor math works
      //   (interpolateTimeline computes: displayTime = oldest.observedAt + (now - oldest.receivedAt) - delay)
      //   With receivedAt = observedAt and delay = 0, displayTime = now, which is what we want.
      // - Set displayDelay = 0 (no delay for scrubbing historical data)
      // - Order by observed time (`byPlayedTime`): older builds recorded a late sample where it arrived
      const normalizedObs = byPlayedTime(entry.observations).map((obs) => ({
        ...obs,
        receivedAt: obs.observedAt,
        displayDelay: 0,
      }))
      for (const obs of normalizedObs) recordObservationRest(entry.callsign, obs, entry.metadata.aircraftType)

      timelines.set(entry.callsign, {
        callsign: entry.callsign,
        ...importedPlayback(normalizedObs),
        metadata: { ...entry.metadata },
        lastSource: entry.lastSource,
        lastReceivedAt: entry.lastReceivedAt,
        lastListedAt: null,
      })
    }

    set({ timelines, lastKnownHeadings: new Map() })
  },

  /**
   * Get the time range of loaded replay data.
   */
  getReplayTimeRange: () => {
    const { timelines } = get()
    if (timelines.size === 0) return null

    let minTime = Infinity
    let maxTime = -Infinity

    for (const timeline of timelines.values()) {
      for (const obs of timeline.observations) {
        if (obs.observedAt < minTime) minTime = obs.observedAt
        if (obs.observedAt > maxTime) maxTime = obs.observedAt
      }
    }

    if (minTime === Infinity || maxTime === -Infinity) return null

    return { start: minTime, end: maxTime }
  },
}))
