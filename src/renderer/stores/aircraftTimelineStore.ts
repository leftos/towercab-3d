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
  DISPLAY_TIME_MIN_RATE,
  DRAW_RANGE_MARGIN_NM,
  DROP_CONTACT_SETTLE_MIN_SAMPLES,
  DROP_CONTACT_SETTLE_SPAN_MS,
  DYNAMIC_DELAY_MAX_ELAPSED_MS,
  FEET_TO_METERS,
  GROUNDSPEED_THRESHOLD_KNOTS,
  MAX_EXTRAPOLATION_TIME,
  MAX_OBSERVATION_AGE_MS,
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
import {
  delayAfterFrame,
  delayOnSteppedClock,
  displayDelayFor,
  isDelaySettled,
  resumesLive,
  settledDelay,
  updateDynamicDelayState,
} from '@/stores/timeline/displayDelay'
import { drawnList, isLivePlayback, oncePerList, playedAnchors } from '@/stores/timeline/drawnSamples'
import {
  aboveGround,
  drawnInFrameBefore,
  followsLiveFrame,
  type HoldEase,
  isSamePlace,
  lastDrawnDisplayTime,
  openGapOf,
  type PriorFrameState,
  type ReconciliationState,
  type ReportDrawState,
  type ReportFrame,
  takenOverPose,
} from '@/stores/timeline/drawState'
import {
  calculateHeadingFromDelta,
  extrapolatePosition,
  isHeadingReliable,
  lerp,
  lerpBlended,
  lerpHeading,
  stepMeters,
  stepSpeedKts,
} from '@/stores/timeline/motionMath'
import {
  bufferDurationMs,
  drawnTimelines,
  forgetKeptRecording,
  keepPruned,
  keepRemoved,
  keptLimit,
  recordedTimelines,
} from '@/stores/timeline/recordedTimelines'
import {
  admitHeldUpdates,
  admitToTimeline,
  admitUpdates,
  carriedListedAt,
  forgetAircraftRest,
  insertByObservedAt,
  isStaleVatsimReport,
  logAdded,
  mergeObservationMetadata,
  recordObservationRest,
  survivesPrune,
  type TimelineMaps,
} from '@/stores/timeline/sampleAdmission'
import { applyDrops, findDrops, removeTimelines } from '@/stores/timeline/sourceDropRemoval'
import type { AircraftTimelineStore, GraveyardEntry } from '@/stores/timeline/storeState'
import {
  bracketStartsStopped,
  forgetStopDecisionsAfter,
  holdsUntilLastCadence,
  isAtRestingHeight,
  isLastBeforeGone,
  isNewestStill,
  isStoppedVnasSample,
  stillRunStartAt,
  vnasSampleOneStepBefore,
} from '@/stores/timeline/vnasStillness'
import { haversineDistanceFt } from '@/utils/aircraft/geoMath'
import type { SilenceAround } from '@/utils/aircraft/hoverContact'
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
import { isHoveringType, restingHeightFor, restingHeightSourceFor } from '@/utils/aircraft/restingHeight'
import { type EndSpeeds, speedAtSamplesEnd, travelPastSamplesEnd } from '@/utils/aircraft/samplesEnd'
import { TERRAIN_RESAMPLE_DISTANCE_METERS } from '@/utils/aircraft/terrainSampling'
import { knotsToMps } from '@/utils/coordinates'
import { isInsetContext } from '@/utils/tauriApi'
import type {
  AircraftMetadata,
  AircraftObservation,
  AircraftTimeline,
  DrawRange,
  DynamicDelayState,
  HeightPair,
  RaisedRestInput,
  RaisedRestRun,
  SettleRun,
  TimelineInterpolationResult,
} from '../types/aircraft-timeline'
import { calculateBearing } from '../utils/aircraft/geoMath'
import { angleDifference, calculateDistanceNM } from '../utils/geoMath'
import { notifyAircraftRemoved } from './aircraftRemovalListeners'
import { interruptLag, interruptLags, noteLag } from './displayLagLog'
import { displayLagAt } from './displayOffsets'
import { clearDropped, trimDropped } from './droppedSamples'
import {
  clearHeldUpdates,
  type HeldUpdate,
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
  newestVnasSampleIn,
  oldestOnTimeSample,
} from './observationSearch'
import { pruneObservations } from './pruneObservations'
import { byObservedAt, byPlayedTime, importedPlayback, stoodUntilEnd, stretchAt } from './recordedObservations'
import { useReplayStore } from './replayStore'
import { useSettingsStore } from './settingsStore'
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

/** Announce removed aircraft to insets and in-process listeners in one batch. */
function announceRemovals(callsigns: string[]): void {
  if (callsigns.length === 0) return
  removalBroadcastCallback?.(callsigns)
  notifyAircraftRemoved(callsigns)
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

/** Whether a live frame starts easing the release of a drop hold that has expired (`followsLiveFrame`). */
function expiredHoldEases(
  liveState: DynamicDelayState | null,
  now: number,
  lastRenderedPos: DrawnPosition | undefined,
): boolean {
  return liveState !== null && followsLiveFrame(liveState, now, lastRenderedPos) && liveState.dropHold !== undefined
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
    forgetKeptRecording()
    interruptLags()
    const removed = new Set<string>()
    // The updates were broadcast when they arrived
    for (const { updates, drops, removals } of takeHeldRounds()) {
      if (updates.length > 0) storeUpdates(updates, admitHeldUpdates)
      for (const callsign of [
        ...applyDrops(useAircraftTimelineStore, drops),
        ...removeTimelines(useAircraftTimelineStore, removals),
      ])
        removed.add(callsign)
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
    else announceRemovals(removeTimelines(useAircraftTimelineStore, [removal]))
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
    get().applySourceDrops(findDrops(useAircraftTimelineStore, source, callsigns))
  },

  applySourceDrops: (drops) => {
    const { playbackMode } = useReplayStore.getState()
    if (playbackMode === 'imported' || drops.length === 0) return
    dropBroadcastCallback?.(drops)
    if (playbackMode === 'replay') holdDrops(drops)
    else announceRemovals(applyDrops(useAircraftTimelineStore, drops))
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
    forgetKeptRecording()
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
    forgetKeptRecording()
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
