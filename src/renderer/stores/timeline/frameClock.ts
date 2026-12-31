/**
 * The display time of a frame, how far along its bracket that is, and which aircraft a replay frame or the draw range
 * leaves out.
 */

import { DISPLAY_TIME_MIN_RATE, DRAW_RANGE_MARGIN_NM, DYNAMIC_DELAY_MAX_ELAPSED_MS, FEET_TO_METERS } from '@/constants'
import { displayLagAt } from '@/stores/displayOffsets'
import { findBracketingObservations, lastObservedBy, oldestOnTimeSample } from '@/stores/observationSearch'
import { displayTimeAtReceipt, wasRedrawn } from '@/stores/timeline/adsbReturn'
import { displayDelayFor, fixedDelayOf } from '@/stores/timeline/displayDelay'
import {
  drawnList,
  isLivePlayback,
  oncePerList,
  playedAnchors,
  playedFrom,
  playedStretch,
  playedTurns,
  samplesOfOneAircraft,
} from '@/stores/timeline/drawnSamples'
import { lerp, lerpHeading } from '@/stores/timeline/motionMath'
import { offsetAt } from '@/stores/timeline/sourceClock'
import { isLastTurn, type PlayedTurns } from '@/stores/timeline/sourceTurn'
import { heldBracketMs, holdsUntilLastCadence, isLastBeforeGone } from '@/stores/timeline/vnasStillness'
import type { AircraftObservation, AircraftTimeline, DrawRange, DynamicDelayState } from '@/types/aircraft-timeline'
import { calculateBearing, haversineDistanceFt } from '@/utils/aircraft/geoMath'
import { calculateDistanceNM } from '@/utils/geoMath'

/** A bracket's fraction `t`, and how the bracket is held, as `bracketFraction` gives them. */
export interface BracketFraction {
  t: number
  ramps: boolean
  held: boolean
}

/** The share of the whole bracket elapsed. */
export function straightFraction(
  before: AircraftObservation,
  after: AircraftObservation,
  displayTime: number,
): BracketFraction {
  const interval = after.observedAt - before.observedAt
  return { t: interval > 0 ? (displayTime - before.observedAt) / interval : 1, ramps: false, held: false }
}

/** The fraction of a bracket held until `heldBracketMs` before its later sample, from 0 to 1 over that time. */
export function rampFraction(after: AircraftObservation, displayTime: number): BracketFraction {
  const rampMs = heldBracketMs(after)
  const t = Math.min(1, Math.max(0, (displayTime - (after.observedAt - rampMs)) / rampMs))
  return { t, ramps: true, held: t === 0 }
}

/**
 * The fraction of a bracket drawn at a display time by its samples alone, read by every field lerped across the bracket;
 * what live drew before decides for ADS-B there (`frameBracket`).
 *
 * A bracket whose earlier sample is the last before the aircraft was gone (`isLastBeforeGone`) is held at that sample
 * right up to the later one, whatever their sources: the aircraft came back there, it did not move there.
 * A bracket held until its last cadence (`holdsUntilLastCadence`) ramps linearly from 0 to 1 over the last
 * `heldBracketMs` before its later sample; any other bracket's fraction is the share of the whole bracket elapsed.
 * One an ADS-B aircraft was redrawn in (`wasRedrawn`) is held up to the receipt of its later sample and is straight from
 * then on.
 * All are pure functions of display time, so a display time that steps back draws what it drew going forward.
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
export function bracketFraction(
  timeline: AircraftTimeline,
  observations: AircraftObservation[],
  before: AircraftObservation | null,
  after: AircraftObservation | null,
  displayTime: number,
): BracketFraction {
  if (!before || !after) return { t: 1, ramps: false, held: false }
  if (isLastBeforeGone(before)) {
    const held = displayTime < after.observedAt
    return { t: held ? 0 : 1, ramps: true, held }
  }
  if (!holdsUntilLastCadence(timeline, observations, before, after)) return straightFraction(before, after, displayTime)
  if (!wasRedrawn(before, after)) return rampFraction(after, displayTime)
  if (displayTime < displayTimeAtReceipt(after)) return { t: 0, ramps: true, held: true }
  return straightFraction(before, after, displayTime)
}

/**
 * The ground track drawn across a bracket: lerped at the bracket fraction `t` when both samples carry one, else the
 * carried one, else (VATSIM carries none) the bearing from the earlier sample to the later one when they lie far
 * enough apart for a reliable bearing. While the bracket is held at its earlier sample, none, as the PARKED hold
 * reports: the bearing never points the nose at a sample not yet moved toward.
 */
export function bracketGroundTrack(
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
 * its last cadence (`ramps`), no earlier than `heldBracketMs` before the later sample, so the aircraft stays where it
 * was drawn until then.
 */
export function rampStartDisplayTime(displayTime: number, after: AircraftObservation, ramps: boolean): number {
  return ramps ? Math.max(displayTime, after.observedAt - heldBracketMs(after)) : displayTime
}

/**
 * The share of a reconciliation drawn at `displayTime`, from its start time to the later sample's, capped at 1. A held
 * bracket's (`ramps`) is also floored at 0, so a display time stepped back before its start draws the start spot.
 */
export function reconciliationFraction(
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
 * the altitude change over `spanMs`: the bracket's interval, or `heldBracketMs` for a bracket held until its last
 * cadence, however late its sample was received.
 */
export function bracketRates(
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
type DisplayAnchor = Pick<AircraftObservation, 'observedAt' | 'receivedAt'> & {
  /** Set when it stands for the clock of the whole source (`sourceClock.ts`), which is followed as it is */
  isSourceClock?: true
}

/** What a frame's display time hangs on, and its display delay */
interface FrameTiming {
  anchor: DisplayAnchor
  delayMs: number
}

/** The timing of a live frame whose newest sample is of a source with a fixed delay, else null. */
function sourceClockTiming(newest: AircraftObservation, now: number): FrameTiming | null {
  const delayMs = fixedDelayOf(newest.source)
  if (delayMs === null || !isLivePlayback()) return null
  const offsetMs = offsetAt(now)
  if (offsetMs === null) return null
  return { anchor: { observedAt: now + offsetMs, receivedAt: now, isSourceClock: true }, delayMs }
}

/**
 * What a frame's display time hangs on, and its display delay: in an instant replay now itself and the whole lag of its
 * track (`displayLagAt`), in live playback the source's clock and fixed delay when the drawn list's `newest` sample is of
 * a source that has them, else the anchor sample and the given delay.
 */
export function frameTiming(
  timeline: AircraftTimeline,
  now: number,
  other: FrameTiming & { newest: AircraftObservation },
): FrameTiming {
  if (!timeline.lagTrack) return sourceClockTiming(other.newest, now) ?? other
  return { anchor: { observedAt: now, receivedAt: now }, delayMs: displayLagAt(timeline.lagTrack, now) }
}

/** The oldest on-time sample of a stored drawn list (`oldestOnTimeSample`), of a played one worked out once. */
export function anchorSampleOf(stored: AircraftObservation[]): AircraftObservation {
  return isLivePlayback() ? oldestOnTimeSample(stored) : oncePerList(playedAnchors, stored, oldestOnTimeSample)
}

/**
 * The displayed instant of a frame.
 *
 * Display time hangs on the frame's anchor (`frameTiming`), never on a drop hold's point: the anchor's observed time plus
 * the time since its receipt, less the delay. In live playback (`liveState` set) a backward change of the anchor's offset
 * is carried (`carriedAnchorOffset`), except on the source's clock, which moves all its aircraft alike, and display
 * time stops at `holdUntil`, a drop hold's point while nothing newer is
 * drawn, so the lag behind now grows 1:1 while the aircraft is held.
 */
export function frameDisplayTime(
  anchor: DisplayAnchor,
  now: number,
  delayMs: number,
  liveState: DynamicDelayState | null,
  holdUntil: number | null,
): number {
  const rawOffsetMs = anchor.observedAt - anchor.receivedAt
  const rawDisplayTime = anchor.observedAt + (now - anchor.receivedAt) - delayMs
  const offsetMs = liveState && !anchor.isSourceClock ? carriedAnchorOffset(liveState, rawOffsetMs, now) : rawOffsetMs
  return Math.min(rawDisplayTime + (offsetMs - rawOffsetMs), holdUntil ?? Number.POSITIVE_INFINITY)
}

/** The list a frame outside live playback draws an aircraft from, and the frame's display time. */
interface PlayedFrame {
  stored: AircraftObservation[]
  displayTime: number
}

/** What a frame outside live playback draws an aircraft from (`PlayedFrame`); null without a sample. */
function replayFrameOf(
  timeline: AircraftTimeline,
  now: number,
  dynamicDelay: DynamicDelayState | undefined,
): PlayedFrame | null {
  const { stored } = drawnList(timeline, now, null)
  if (stored.length === 0) return null
  const newest = stored[stored.length - 1]
  const { anchor, delayMs } = frameTiming(timeline, now, {
    newest,
    anchor: anchorSampleOf(stored),
    delayMs: displayDelayFor(newest, timeline.lastSource, dynamicDelay),
  })
  return { stored, displayTime: frameDisplayTime(anchor, now, delayMs, null, null) }
}

/** Whether a played frame comes after the run it is drawn from ended with the aircraft's removal. */
function isPastRemoval({ stored, displayTime }: PlayedFrame): boolean {
  const end = lastObservedBy(stored, displayTime)?.sourceEnd
  return end?.gone === true && displayTime > end.at
}

/**
 * `isPastRemoval` for a stretch with ADS-B and another source: after the removal, whichever is drawn, or after the end of
 * the run it is drawn from when that was the last turn.
 */
function isPastLastTurn(turns: PlayedTurns, { stored, displayTime }: PlayedFrame, now: number): boolean {
  if (now >= turns.removedAt) return true
  if (turns.removedAt === Number.POSITIVE_INFINITY) return false
  const last = stored[stored.length - 1]
  if ((last.heardAt ?? last.receivedAt) > now || lastObservedBy(stored, displayTime) !== last) return false
  if (displayTime <= (last.sourceEnd?.at ?? displayTime)) return false
  return isLastTurn(turns, now)
}

/**
 * Whether a frame outside live playback comes at a time live did not draw the aircraft: before its first sample was
 * received, in an instant replay before live could draw its stretch (`Stretch`), or with a display time past the end of a
 * run it was removed with (`sourceEnd`), as long as that run's last sample, of any source, is the last one at or before
 * display time.
 */
export function isAbsentFromRecording(
  timeline: AircraftTimeline,
  now: number,
  dynamicDelay: DynamicDelayState | undefined,
): boolean {
  if (isLivePlayback()) return false
  if (now < playedFrom(timeline, now)) return true
  if (!timeline.drawnWhole) return false
  const frame = replayFrameOf(timeline, now, dynamicDelay)
  if (!frame) return false
  const turns = playedTurns(playedStretch(timeline, now))
  return turns ? isPastLastTurn(turns, frame, now) : isPastRemoval(frame)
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
 * playback the newest stored observation of the aircraft that is drawn (`samplesOfOneAircraft`), else where it is at display time.
 */
export function isBeyondDrawRange(
  timeline: AircraftTimeline,
  now: number,
  range: DrawRange,
  dynamicDelay: DynamicDelayState | undefined,
): boolean {
  if (range.keepCallsigns.has(timeline.callsign)) return false
  const position = isLivePlayback()
    ? samplesOfOneAircraft(timeline, now).at(-1)
    : replayPositionAt(timeline, now, dynamicDelay)
  if (!position) return false
  const distanceNM = calculateDistanceNM(range.latitude, range.longitude, position.latitude, position.longitude)
  return distanceNM > range.radiusNM + DRAW_RANGE_MARGIN_NM
}
