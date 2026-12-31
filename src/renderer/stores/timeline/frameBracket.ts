/**
 * The bracket a frame draws an aircraft in: how far along it is, and what earlier frames left for it. An ADS-B aircraft
 * heard again after a silence is judged here, near or far, on the first frame that has its new report.
 */
import { DROP_CONTACT_SEEK_MS } from '@/constants'
import { ADSB_HOLD_MIN_GAP_MS, ADSB_MOVING_KTS } from '@/constants/adsb'
import { indexOfObservation } from '@/stores/observationSearch'
import { displayTimeAtReceipt, isFarReturn, wasRedrawn } from '@/stores/timeline/adsbReturn'
import { isStoppedAdsb } from '@/stores/timeline/adsbStillness'
import { bracketPriorFrame } from '@/stores/timeline/bracketGaps'
import { isPlayedAdsbMix } from '@/stores/timeline/drawnSamples'
import {
  followsLiveFrame,
  isSamePlace,
  type PriorFrameState,
  type ReconciliationState,
} from '@/stores/timeline/drawState'
import { type BracketFraction, bracketFraction, rampFraction, straightFraction } from '@/stores/timeline/frameClock'
import { placeFromReport } from '@/stores/timeline/reportDrawing'
import { holdsUntilLastCadence } from '@/stores/timeline/vnasStillness'
import type { AircraftObservation, AircraftTimeline, DynamicDelayState } from '@/types/aircraft-timeline'

/** What a frame draws from. */
interface DrawnFrom {
  timeline: AircraftTimeline
  /** The drawn list */
  observations: AircraftObservation[]
  /** The delay state in live playback, else null */
  liveState: DynamicDelayState | null
  now: number
  displayTime: number
}

/** The samples around display time, or one with null. */
type Bracket = readonly [before: AircraftObservation | null, after: AircraftObservation | null]

/** What earlier frames left, without where the aircraft was drawn and the way it was on, as for a seek. */
function asSeek(prior: PriorFrameState): PriorFrameState {
  return { ...prior, reconciliation: undefined, lastRenderedPos: undefined }
}

/** Whether the last frame had the aircraft on its way to a sample, not drawn from one alone or parked. */
function wasOnItsWay(last: ReconciliationState | undefined): last is ReconciliationState {
  return last !== undefined && !last.report
}

/**
 * Whether the last frame had the aircraft on its way to this bracket's later sample without a ramp, as one that was
 * redrawn is.
 */
function isOnLineTo(after: AircraftObservation, last: ReconciliationState | undefined): boolean {
  return wasOnItsWay(last) && last.targetObservedAt === after.observedAt && !last.ramps
}

/** Whether the last frame had the aircraft in this bracket already, redrawn into it. */
function wasRedrawnInto(after: AircraftObservation, last: ReconciliationState | undefined): boolean {
  return last?.redrawn === true && last.targetObservedAt === after.observedAt
}

/**
 * Whether an ADS-B aircraft was silent before a report: over ADSB_HOLD_MIN_GAP_MS lie between it and the report before, or
 * between two of those received since the one the last frame drew the aircraft from. One heard all along is not judged.
 */
function wasSilentBefore(
  observations: AircraftObservation[],
  report: AircraftObservation,
  last: ReconciliationState | undefined,
): boolean {
  let index = indexOfObservation(observations, report)
  const drawnAt = Math.min(last?.targetObservedAt ?? Number.POSITIVE_INFINITY, observations[index - 1]?.observedAt)
  for (; index > 0 && observations[index].observedAt > drawnAt; index--) {
    if (observations[index].observedAt - observations[index - 1].observedAt > ADSB_HOLD_MIN_GAP_MS) return true
  }
  return false
}

/** The bracket a frame draws, and what earlier frames left for it. */
export interface FrameBracket extends BracketFraction {
  /** The fraction its heading is drawn at: `t`, or 1 for a redrawn aircraft, which has its new report's heading at once */
  headingT: number
  /** Whether the aircraft was redrawn into the bracket, on this frame or before */
  redrawn: boolean
  /** Whether it is redrawn into it on this frame */
  isRedrawnNow: boolean
  /** Nothing of where the aircraft was drawn when it is redrawn */
  prior: PriorFrameState
}

/** The bracket of an aircraft that was not redrawn into it. */
function plainBracket(fraction: BracketFraction, prior: PriorFrameState): FrameBracket {
  return { ...fraction, headingT: fraction.t, redrawn: false, isRedrawnNow: false, prior }
}

/**
 * The bracket of a redrawn aircraft: on the straight line between the two samples, as after a seek, up to the later one.
 * `last` is what the last frame left.
 */
function redrawnBracket(
  { displayTime }: DrawnFrom,
  before: AircraftObservation,
  after: AircraftObservation,
  last: ReconciliationState | undefined,
  prior: PriorFrameState,
): FrameBracket {
  const isRedrawnNow = !wasRedrawnInto(after, last)
  return { ...straightFraction(before, after, displayTime), headingT: 1, redrawn: true, isRedrawnNow, prior }
}

/**
 * Whether a live frame redraws the aircraft at its new report. It is judged on the first bracket after a silence, when the
 * last frame drew it from one sample alone or parked, or on a frame too long after the last to follow it
 * (`followsLiveFrame`), from where it was drawn (`isFarReturn`). A seek has no such place, and draws what live drew.
 */
function isRedrawnLive(
  { liveState, now, displayTime }: DrawnFrom,
  before: AircraftObservation,
  after: AircraftObservation,
  { reconciliation: last, lastRenderedPos }: Pick<PriorFrameState, 'reconciliation' | 'lastRenderedPos'>,
  ramps: boolean,
): boolean {
  if (!lastRenderedPos) return ramps && wasRedrawn(before, after)
  if (wasOnItsWay(last) && followsLiveFrame(liveState, now, lastRenderedPos)) return false
  const wasMoving = !ramps && before.groundspeed >= ADSB_MOVING_KTS
  return isFarReturn(lastRenderedPos, after, { leftMs: after.observedAt - displayTime, ramps, wasMoving })
}

/**
 * The display time an aircraft's last drawn place is compared with a report's at: the last live frame's, which on a slow
 * frame lies some way back, but not before the report. This frame's when it does not follow that one.
 */
function lastDrawnAt({ liveState, now, displayTime }: DrawnFrom, report: AircraftObservation): number {
  const sinceMs = liveState ? now - liveState.lastUpdateTime : 0
  return sinceMs > 0 && sinceMs <= DROP_CONTACT_SEEK_MS
    ? Math.max(report.observedAt, displayTime - sinceMs)
    : displayTime
}

/** How the aircraft was last drawn going: whether it stood, and so ramps away, and whether it moved. */
function goingOf(last: PriorFrameState['reconciliation']): { ramps: boolean; wasMoving: boolean } {
  return {
    ramps: last === undefined || isStoppedAdsb(last.targetSample),
    wasMoving: last !== undefined && last.targetSample.groundspeed >= ADSB_MOVING_KTS,
  }
}

/**
 * Whether a live frame redraws the aircraft at a new report that is already behind display time, so there is no bracket: it
 * is judged as `isRedrawnLive` does, from where it was drawn to where the report has it by now. One the last frame drew
 * from the report, or had on its way to a sample, is not judged, nor is one that was not silent (`wasSilentBefore`). An
 * aircraft that left no way was parked.
 */
function isRedrawnPast(
  frame: DrawnFrom,
  report: AircraftObservation,
  { reconciliation: last, lastRenderedPos }: Pick<PriorFrameState, 'reconciliation' | 'lastRenderedPos'>,
): boolean {
  if (!lastRenderedPos || last?.targetObservedAt === report.observedAt || isSamePlace(lastRenderedPos, report))
    return false
  if (!wasSilentBefore(frame.observations, report, last)) return false
  if (wasOnItsWay(last) && followsLiveFrame(frame.liveState, frame.now, lastRenderedPos)) return false
  const place = { ...report, ...placeFromReport(report, { ...frame, displayTime: lastDrawnAt(frame, report) }) }
  return isFarReturn(lastRenderedPos, place, { leftMs: report.observedAt - frame.displayTime, ...goingOf(last) })
}

/** What a live ADS-B frame past its newest report draws from: that report alone, redrawn at it or not. */
function livePastReport(frame: DrawnFrom, report: AircraftObservation, prior: PriorFrameState): FrameBracket {
  const alone: BracketFraction = { t: 1, ramps: false, held: false }
  if (!isRedrawnPast(frame, report, bracketPriorFrame(frame.timeline, frame.liveState, prior)))
    return plainBracket(alone, prior)
  return { ...plainBracket(alone, asSeek(prior)), isRedrawnNow: true }
}

/** The bracket of a live ADS-B frame. */
function liveAdsbBracket(
  frame: DrawnFrom,
  before: AircraftObservation,
  after: AircraftObservation,
  prior: PriorFrameState,
): FrameBracket {
  const { timeline, observations, liveState, displayTime } = frame
  const left = bracketPriorFrame(timeline, liveState, prior)
  const { reconciliation: last } = left
  const ramps = !isOnLineTo(after, last) && holdsUntilLastCadence(timeline, observations, before, after)
  if (isRedrawnLive(frame, before, after, left, ramps)) return redrawnBracket(frame, before, after, last, asSeek(prior))
  if (wasRedrawnInto(after, last)) return redrawnBracket(frame, before, after, last, prior)
  return plainBracket(ramps ? rampFraction(after, displayTime) : straightFraction(before, after, displayTime), prior)
}

/** Whether a frame outside live playback has an aircraft that live redrew into its bracket, past the redraw. */
function isPastRedraw(
  { timeline, observations }: DrawnFrom,
  before: AircraftObservation,
  after: AircraftObservation,
  { ramps }: BracketFraction,
): boolean {
  return !ramps && wasRedrawn(before, after) && holdsUntilLastCadence(timeline, observations, before, after)
}

/**
 * Whether a frame outside live playback is the first at a report live redrew the aircraft at when it was already behind
 * display time (`isRedrawnPast`): the last frame held it at the sample before, up to the report itself.
 */
function isRedrawnAtReport(
  { observations }: DrawnFrom,
  report: AircraftObservation,
  last: ReconciliationState | undefined,
): boolean {
  if (last?.targetObservedAt !== report.observedAt || !last.ramps) return false
  const previous = observations[indexOfObservation(observations, report) - 1]
  return previous !== undefined && displayTimeAtReceipt(report) >= report.observedAt && wasRedrawn(previous, report)
}

/**
 * The bracket of a frame outside live playback that starts from its samples (`isPlayedFromSamples`), `fraction` being what
 * they give.
 */
function playedBracket(
  frame: DrawnFrom,
  [before, after]: Bracket,
  fraction: BracketFraction,
  prior: PriorFrameState,
): FrameBracket {
  const { reconciliation: last } = prior
  if (before && after && isPastRedraw(frame, before, after, fraction))
    return redrawnBracket(frame, before, after, last, asSeek(prior))
  const isRedrawnNow = before !== null && isRedrawnAtReport(frame, before, last)
  return { ...plainBracket(fraction, asSeek(prior)), isRedrawnNow }
}

/** The bracket a frame draws: a live ADS-B one as it is judged, any other by its samples alone (`bracketFraction`). */
export function frameBracket(frame: DrawnFrom, [before, after]: Bracket, prior: PriorFrameState): FrameBracket {
  const { timeline, observations, liveState, displayTime } = frame
  if (liveState && before?.source === 'adsb')
    return after ? liveAdsbBracket(frame, before, after, prior) : livePastReport(frame, before, prior)
  const fraction = bracketFraction(timeline, observations, before, after, displayTime)
  if (liveState || !isPlayedFromSamples(timeline, before)) return plainBracket(fraction, prior)
  return playedBracket(frame, [before, after], fraction, prior)
}

/**
 * Whether a frame outside live playback starts from the bracket itself, not from where the last one drew the aircraft:
 * that can have been before a redraw.
 */
function isPlayedFromSamples(timeline: AircraftTimeline, before: AircraftObservation | null): boolean {
  return before?.source === 'adsb' || isPlayedAdsbMix(timeline.observations)
}
