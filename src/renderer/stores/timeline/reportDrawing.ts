/**
 * Drawing an aircraft from one report alone, before its first or past its last, and when a reconciliation starts again.
 */

import { GROUNDSPEED_THRESHOLD_KNOTS, SAMPLES_END_MAX_SPEED_KTS } from '@/constants'
import { ADSB_HOLD_MIN_GAP_MS, ADSB_MOVING_KTS } from '@/constants/adsb'
import { indexOfObservation } from '@/stores/observationSearch'
import { opensInRelease } from '@/stores/timeline/bracketGaps'
import type { DrawnBracket } from '@/stores/timeline/drawnHeight'
import {
  drawnInFrameBefore,
  followsLiveFrame,
  isSamePlace,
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
  lerpHeading,
} from '@/stores/timeline/motionMath'
import { type ForwardMotion, motionPastSample, ratesPastSample } from '@/stores/timeline/motionPastSamples'
import { drawnMetadata } from '@/stores/timeline/sourceMetadata'
import type { AircraftObservation, DynamicDelayState } from '@/types/aircraft-timeline'
import {
  type DrawnPosition,
  type HoldGap,
  headingClosingGap,
  isPositionClosed,
  openReportGap,
  positionClosingGap,
  withHeightAboveGround,
} from '@/utils/aircraft/reportEase'
import { restingHeightFor } from '@/utils/aircraft/restingHeight'

/**
 * Whether a report is the first of a moving ADS-B aircraft after a silence. Its heading is that of its track then; the way
 * from the last place it was heard at says nothing of it.
 */
function isAdsbReturn(observations: AircraftObservation[], report: AircraftObservation): boolean {
  if (report.source !== 'adsb' || report.groundspeed < ADSB_MOVING_KTS) return false
  const previous = observations[indexOfObservation(observations, report) - 1]
  return previous !== undefined && report.observedAt - previous.observedAt > ADSB_HOLD_MIN_GAP_MS
}

/** The heading of the newest two observations with enough position change between them, or null without such a pair. */
function newestHeadingFromDelta(observations: AircraftObservation[]): number | null {
  for (let i = observations.length - 1; i > 0; i--) {
    const newer = observations[i]
    const older = observations[i - 1]
    const heading = calculateHeadingFromDelta(older.latitude, older.longitude, newer.latitude, newer.longitude)
    if (heading !== null) return heading
  }
  return null
}

/**
 * Derive a reliable heading from observations.
 *
 * Priority:
 * 1. If current observation has reliable heading, use it, or is the first after a silence (`isAdsbReturn`)
 * 2. Calculate from position delta between observations
 * 3. Fall back to lastKnownHeading
 * 4. Fall back to observation's heading (even if unreliable)
 */
export function deriveHeading(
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
  if (isHeadingReliable(primaryObs) || isAdsbReturn(observations, primaryObs)) {
    return { heading: primaryObs.heading, isReliable: true }
  }

  // Try to calculate heading from position delta
  const calculatedHeading = newestHeadingFromDelta(observations)
  if (calculatedHeading !== null) {
    return { heading: calculatedHeading, isReliable: true }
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
export function reconciliationRestarts(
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
export function restartReason(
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
export function arrivesAtBefore(
  last: ReconciliationState | undefined,
  before: AircraftObservation,
  liveState: DynamicDelayState | null,
): boolean {
  if (liveState || !last || last.report) return false
  return isSamePlace(last.targetSample, before)
}

/** Whether a live frame starts easing the release of a drop hold that has expired (`followsLiveFrame`). */
export function expiredHoldEases(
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

/** What of a frame tells where a report puts the aircraft. */
type PlacedFrame = Pick<ReportFrame, 'timeline' | 'observations' | 'liveState' | 'displayTime'>

/**
 * Whether a live aircraft slower than a taxi's top speed stands at its report until the next one: the report is the only
 * one drawn, or display time has not reached it yet. vNAS samples have their own rule (`taxiSpeedAtSamplesEnd`).
 */
function waitsAtReport(report: AircraftObservation, frame: PlacedFrame): boolean {
  if (frame.liveState === null || report.source === 'vnas') return false
  if (report.groundspeed >= SAMPLES_END_MAX_SPEED_KTS) return false
  return frame.observations.length === 1 || frame.displayTime < report.observedAt
}

/** How a frame moves an aircraft from its report: not at all while it waits there, else `motionPastSample`. */
function motionFromReport(report: AircraftObservation, frame: PlacedFrame): ForwardMotion {
  if (waitsAtReport(report, frame)) {
    return { speedKts: 0, travelMs: 0, drawnSpeedKts: report.groundspeed, stands: false, waits: true }
  }
  const { aircraftType } = drawnMetadata(frame.timeline, report.source)
  const rest = restingHeightFor(frame.timeline.callsign, aircraftType)
  const elapsedMs = frame.displayTime - report.observedAt
  return motionPastSample(frame.observations, report, rest, aircraftType, elapsedMs)
}

/** Where a report alone puts an aircraft at a frame's display time. */
export function placeFromReport(report: AircraftObservation, frame: PlacedFrame): DrawnPosition {
  const { speedKts, travelMs } = motionFromReport(report, frame)
  return extrapolatePosition(report, speedKts, travelMs)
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
export function reportState(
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
export function drawFromReport(
  report: AircraftObservation,
  frame: ReportFrame,
  prior: PriorFrameState,
): MovedReportDrawing {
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
export function drawBeforeFirstReport(
  report: AircraftObservation,
  frame: ReportFrame,
  prior: PriorFrameState,
): ReportDrawing {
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
 * The heading a frame draws: the later sample's while a gap closes on it, else the bracket's own, or `reportHeading`
 * without a bracket, plus what is left of the gap.
 */
export function drawnHeading(
  { before, after, t }: DrawnBracket,
  reportHeading: number,
  gap: HoldGap | undefined,
  now: number,
): number {
  if (!before || !after) return headingClosingGap(reportHeading, gap, now)
  const target = gap?.toLater ? after.heading : lerpHeading(before.heading, after.heading, t)
  return headingClosingGap(target, gap, now)
}
