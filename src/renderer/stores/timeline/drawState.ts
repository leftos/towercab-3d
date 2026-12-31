/**
 * What earlier frames left for an aircraft, and what the current frame reads from it.
 */
import { DROP_CONTACT_SEEK_MS } from '@/constants'
import { clockSnapped, clockTakenOver, resumesLive } from '@/stores/timeline/displayDelay'
import { isPlayedAdsbMix } from '@/stores/timeline/drawnSamples'
import type {
  AircraftDataSource,
  AircraftObservation,
  AircraftTimeline,
  DynamicDelayState,
} from '@/types/aircraft-timeline'
import {
  type DrawnPose,
  type DrawnPosition,
  type HoldGap,
  isGapClosed,
  type PoseAboveGround,
} from '@/utils/aircraft/reportEase'

/**
 * Where a held aircraft's ease toward the hold's point starts, the reconciliation it may carry on, and the height gap a new
 * one closes (`holdEaseFrom`).
 */
export interface HoldEase {
  start: DrawnPosition | undefined
  reconciliation: ReconciliationState | undefined
  heightGap: HoldGap | undefined
}

// Reconciliation state for smooth transitions after extrapolation
export type ReconciliationState = {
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
  redrawn?: true // It was redrawn into its bracket and stays on the straight line to the target (`frameBracket`)
  report?: ReportDrawState // Set when the aircraft was drawn from the target report alone, not on its way to it
}

/** How the last frame drew an aircraft from one report alone. */
export type ReportDrawState = {
  waits: boolean // It waits at the report for the next one (`waitsAtReport`, or parked there)
  held: boolean // It is held at its first report until display time reaches it, not flown up to it, or parked at its last
}

/** Whether two positions are at exactly the same place and height. */
export function isSamePlace(a: DrawnPosition, b: DrawnPosition): boolean {
  return a.latitude === b.latitude && a.longitude === b.longitude && a.altitude === b.altitude
}

/**
 * Whether a live frame follows the one before, so the aircraft may be eased from where that one drew it: it comes within
 * DROP_CONTACT_SEEK_MS of it, either way, and is not the first after a non-live one (`resumesLive`). After a longer gap,
 * such as a paused frame loop or a host clock set back, or back from buffer replay, the aircraft snaps to its report as
 * on a seek.
 */
export function followsLiveFrame(
  liveState: DynamicDelayState | null,
  now: number,
  lastRenderedPos: DrawnPosition | undefined,
): boolean {
  if (liveState === null || Math.abs(now - liveState.lastUpdateTime) > DROP_CONTACT_SEEK_MS) return false
  return !resumesLive(liveState, lastRenderedPos)
}

/** What a frame that draws an aircraft from one report alone works from. */
export interface ReportFrame {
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

/** Where and with what heading the last live frame drew the aircraft, when this one follows it; else undefined. */
export function drawnInFrameBefore(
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
export function lastDrawnDisplayTime(frame: ReportFrame, prior: PriorFrameState): number {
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
export function aboveGround(drawn: DrawnPose, frame: ReportFrame, sample: AircraftObservation): PoseAboveGround {
  return { ...drawn, heightAboveGround: frame.liveState?.lastDrawnHeightM ?? sample.heightAboveGround }
}

/** The gap the last frame left, while any of it is still open. */
export function openGapOf(last: ReconciliationState | undefined, now: number): HoldGap | undefined {
  const gap = last?.holdGap
  return gap && !isGapClosed(gap, now) ? gap : undefined
}

/**
 * The pose the last live frame drew, with its height above ground where the gap it was closing had a part for that: a gap
 * that takes over from it closes that height with its own (`withHeightAboveGround`).
 */
export function takenOverPose(
  drawn: DrawnPose,
  frame: ReportFrame,
  last: ReconciliationState | undefined,
): PoseAboveGround {
  if (openGapOf(last, frame.now)?.heightAboveGround === undefined) return drawn
  return { ...drawn, heightAboveGround: frame.liveState?.lastDrawnHeightM }
}

/** What earlier frames left for one aircraft, read by the next interpolation. */
export interface PriorFrameState {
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
 * Whether what is known of an aircraft can be another's: the last live frame drew it from ADS-B and this one, whose newest
 * sample is of `source`, from another source, or the other way round (`clockTakenOver`). Outside live playback, where only
 * the last frame's way tells the source it drew from, a list of both counts as taken over unless that is the same.
 */
function isTakenOver(
  { reconciliation }: PriorFrameState,
  liveState: DynamicDelayState | null,
  timeline: AircraftTimeline,
  source: AircraftDataSource,
  now: number,
): boolean {
  if (liveState) return clockTakenOver(liveState, source, now)
  if (!isPlayedAdsbMix(timeline.observations)) return false
  const last = reconciliation?.targetSample.source
  return last === undefined || (last === 'adsb') !== (source === 'adsb')
}

/**
 * What earlier frames left, for a frame whose newest sample is of `source`: without where the aircraft was drawn and the
 * way it was on when the source's clock snapped (`clockSnapped`), and without its heading too when ADS-B took over from
 * another source or gave way to one (`isTakenOver`). Display time or the aircraft then jumps, so the frame is a seek for
 * every rule that asks `resumesLive`, as after a replay step or the return to live.
 */
export function priorOnClock(
  prior: PriorFrameState,
  liveState: DynamicDelayState | null,
  timeline: AircraftTimeline,
  source: AircraftDataSource,
  now: number,
): PriorFrameState {
  const isOther = isTakenOver(prior, liveState, timeline, source, now)
  if (!isOther && !clockSnapped(liveState, source, now)) return prior
  const lastKnownHeading = isOther ? null : prior.lastKnownHeading
  return { ...prior, lastKnownHeading, reconciliation: undefined, lastRenderedPos: undefined }
}
