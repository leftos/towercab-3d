/**
 * Drawing an aircraft that is held or parked at a point: at a source drop's point, at a stop, or at its last sample.
 */

import { isStoppedAdsb } from '@/stores/timeline/adsbStillness'
import { hasOwnHeight, keptWithGap, laterGapLeast, leastTimes, opensInRelease } from '@/stores/timeline/bracketGaps'
import { resumesLive } from '@/stores/timeline/displayDelay'
import type { DrawnBracket } from '@/stores/timeline/drawnHeight'
import {
  aboveGround,
  drawnInFrameBefore,
  type HoldEase,
  openGapOf,
  type PriorFrameState,
  type ReconciliationState,
  type ReportFrame,
  takenOverPose,
} from '@/stores/timeline/drawState'
import { lerp, stepMeters } from '@/stores/timeline/motionMath'
import { reportState } from '@/stores/timeline/reportDrawing'
import { bracketStartsStopped } from '@/stores/timeline/vnasStillness'
import type { AircraftObservation } from '@/types/aircraft-timeline'
import {
  closedGap,
  type DrawnPose,
  type DrawnPosition,
  type HeightAndHeading,
  type HoldGap,
  hasHeightPart,
  heightClosingGap,
  isGapClosed,
  isPositionClosed,
  openLaterGap,
  openPartGap,
  type PoseAboveGround,
  withHeightAboveGround,
  withHeightRedrawn,
} from '@/utils/aircraft/reportEase'

/**
 * Where a frame draws an aircraft a drop holds while the bracket has the hold's point on one side only: eased from the
 * last live frame's drawn position until display time reaches the point (so the step at the drop is not a jump), then
 * at it; with no start (the first live frame after a non-live one), at the point. The reconciliation toward the point
 * carries on from the frame before when it has the same target. A height gap that was open as the hold started closes on
 * the point's height on its own, on host time, also after display time has reached the point.
 */
export function heldAtDropPosition(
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
export function movesFromStop(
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
export function parkedReconciliation(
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

/** How far (m) an aircraft must be drawn off its stopped report to move there */
const OFF_SAMPLE_MIN_M = 0.01

/**
 * Whether an ADS-B aircraft is parked at its last report: it was stopped there, and is not on its way from another place,
 * as when it is heard again near by with a position older than the moment drawn. That way is an ease to the report
 * (`drawFromReport`), and one that headed for the report already is there.
 */
export function isParkedAdsb(sample: AircraftObservation, frame: ReportFrame, prior: PriorFrameState): boolean {
  if (!isStoppedAdsb(sample)) return false
  const drawn = drawnInFrameBefore(frame, prior)
  if (!drawn) return true
  const last = prior.reconciliation
  if (last?.targetObservedAt !== sample.observedAt) return stepMeters(drawn, sample) <= OFF_SAMPLE_MIN_M
  return last.report?.held !== false || openGapOf(last, frame.now) === undefined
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
  return openLaterGap(from, target, { ...terms, least: laterGapLeast(sample) })
}

/** The height a parked aircraft is drawn at: its sample's, plus what is left of the gap (`parkedReconciliation`). */
export function parkedAltitude(sample: AircraftObservation, parked: ReconciliationState | null, now: number): number {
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
export function holdEaseFrom(point: AircraftObservation, frame: ReportFrame, prior: PriorFrameState): HoldEase {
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
