/**
 * How far off its bracket of samples an aircraft is drawn, and how that gap in position, height and heading closes.
 */

import { RAISED_REST_MAX_HEIGHT_METERS, REPORT_EASE_MIN_MS } from '@/constants'
import { resumesLive } from '@/stores/timeline/displayDelay'
import { bracketHeight } from '@/stores/timeline/drawnHeight'
import {
  aboveGround,
  drawnInFrameBefore,
  openGapOf,
  type PriorFrameState,
  type ReconciliationState,
  type ReportFrame,
  takenOverPose,
} from '@/stores/timeline/drawState'
import { lerpBlended, lerpHeading } from '@/stores/timeline/motionMath'
import { heldBracketMs } from '@/stores/timeline/vnasStillness'
import type { AircraftObservation, AircraftTimeline, DynamicDelayState } from '@/types/aircraft-timeline'
import {
  closedGap,
  type DrawnPose,
  type HeightAndHeading,
  type HoldGap,
  hasHeightPart,
  heightClosingGap,
  openLaterGap,
  openPartGap,
  type PartTimes,
  timesLeft,
  turnLimitDegPerS,
  withHeightAboveGround,
  withHeightRedrawn,
} from '@/utils/aircraft/reportEase'
import { angleDifference } from '@/utils/geoMath'

/**
 * Whether the last frame drew an aircraft at a height that is not on its way to its target's: from one report alone, or with
 * a gap that has a height part, open or closed. A change of target then opens the height anew from there.
 */
export function hasOwnHeight(last: ReconciliationState): boolean {
  return last.report !== undefined || (last.holdGap !== undefined && hasHeightPart(last.holdGap))
}

/** The least time the parts of the last frame's gap take to close on another target, with a height part by `hasOwnHeight`. */
export function leastTimes(last: ReconciliationState, now: number): PartTimes {
  const left = last.holdGap ? timesLeft(last.holdGap, now) : { headingMs: 0, heightMs: null }
  return hasOwnHeight(last) ? { ...left, heightMs: left.heightMs ?? 0 } : left
}

/** Whether a gap opened on this frame belongs to a drop hold's release: the hold expires on it, or a gap that does is open. */
export function opensInRelease(last: ReconciliationState | undefined, frame: ReportFrame): boolean {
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
  /** Whether the aircraft was redrawn into the bracket (`frameBracket`), which leaves no gap to close */
  redrawn: boolean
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
export function laterGapLeast(later: AircraftObservation): PartTimes {
  const leastMs = heldBracketMs(later)
  return { headingMs: leastMs, heightMs: leastMs }
}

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
  const leastMs = held ? heldBracketMs(place.after) : place.after.observedAt - frame.displayTime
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
  return laterGapFromDrawn(place, laterGapLeast(place.after), held, frame, prior)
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

/** Whether an ADS-B bracket that ramps would turn the aircraft faster than `turnLimitDegPerS` on its way. */
function turnsTooFast({ before, after }: BracketPlace): boolean {
  if (after.source !== 'adsb') return false
  const turnDeg = Math.abs(angleDifference(before.heading, after.heading))
  return turnDeg > (turnLimitDegPerS(after.groundspeed) * heldBracketMs(after)) / 1000
}

/**
 * The gap to its later sample a bracket opens for an aircraft drawn off the bracket's own values, or on them where the
 * bracket itself turns too fast (`turnsTooFast`): then one in heading alone. Else undefined.
 */
function startedLaterGap(
  next: ReconciliationState,
  place: BracketPlace,
  frame: ReportFrame,
  prior: PriorFrameState,
): HoldGap | undefined {
  const drawn = drawnInFrameBefore(frame, prior)
  if (!drawn || !mayStartOffBracket(prior.reconciliation, next, place)) return undefined
  const least = laterGapLeast(place.after)
  if (!isOnBracket(drawn, place)) return laterGapFromDrawn(place, least, isHeldBracket(next, place), frame, prior)
  if (!turnsTooFast(place)) return undefined
  return laterGapFromDrawn(place, { ...least, heightMs: null }, isHeldBracket(next, place), frame, prior)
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

/** A new reconciliation with the gap it opens: none for an aircraft that was redrawn into its bracket. */
function startedReconciliation(
  next: ReconciliationState,
  place: BracketPlace,
  frame: ReportFrame,
  prior: PriorFrameState,
): ReconciliationState {
  if (place.redrawn) return { ...next, redrawn: true }
  const holdGap = openedBracketGap(next, place, frame, prior)
  return holdGap ? { ...next, holdGap, gapBefore: place.before } : next
}

/**
 * A bracket's reconciliation with the gap this frame closes: the kept one as it is while its bracket lasts, its gap closed
 * at once on a frame that does not follow a live one, or opened anew when its earlier sample is another
 * (`reopenedBracketGap`); a new one (`next` is not the last frame's) with `openedBracketGap`. A gap to the later sample
 * does not depend on the earlier one (`keptLaterGap`).
 */
export function withBracketGap(
  next: ReconciliationState,
  place: BracketPlace,
  frame: ReportFrame,
  prior: PriorFrameState,
): ReconciliationState {
  const gapBefore = place.before
  if (next !== prior.reconciliation) {
    return startedReconciliation(next, place, frame, prior)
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
export function keptWithGap(
  last: ReconciliationState,
  frame: ReportFrame,
  prior: PriorFrameState,
): ReconciliationState {
  const open = openGapOf(last, frame.now)
  return !open || drawnInFrameBefore(frame, prior) ? last : { ...last, holdGap: closedGap(open) }
}

/**
 * The height drawn between two samples: the bracket's own, or the later sample's for a gap that closes on it, plus what is
 * left of the gap when the reconciliation's gap has a height part, also once that has closed; else on the way from the
 * height the reconciliation started at.
 */
export function bracketAltitude(reconciliation: ReconciliationState, place: BracketPlace, now: number): number {
  const { holdGap, startAlt } = reconciliation
  if (holdGap && hasHeightPart(holdGap)) {
    const target = holdGap.toLater ? place.after.altitude : heightInBracket(place)
    return heightClosingGap(target, holdGap, now)
  }
  return lerpBlended(startAlt, place.after.altitude, place.reconT, place.altitudeBlend)
}

/**
 * The prior frame an interpolation between two drawn points starts from. The first live frame after a non-live one
 * (`resumesLive`) is a seek: no reconciliation and no rendered position, so it starts at the bracket's `before` at its
 * observed time, never where buffer replay drew the aircraft. So is every frame of an instant replay, whose list has its
 * later samples already: a scrub finds the aircraft where playing has it.
 */
export function bracketPriorFrame(
  timeline: AircraftTimeline,
  liveState: DynamicDelayState | null,
  prior: PriorFrameState,
): Pick<PriorFrameState, 'reconciliation' | 'lastRenderedPos'> {
  const isSeek = timeline.lagTrack !== undefined || resumesLive(liveState, prior.lastRenderedPos)
  if (isSeek) return { reconciliation: undefined, lastRenderedPos: undefined }
  return prior
}
