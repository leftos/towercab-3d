/**
 * When an aircraft is taking off and when it has rejected its takeoff, for what is drawn of it.
 *
 * It is judged by the speeds its source reports around the drawn moment, never by the drawn speed, which the app slows
 * by itself in a silence. A real takeoff seems to slow down now and then, and a real rollout to speed up, so a change of
 * speed has to hold for a time. Without a measurement every state and every hold stays as it is.
 *
 * The runway labels (`runwayStay`) judge the same motion on other evidence and answer earlier.
 */

import {
  ACCEL_WINDOW_MAX_SPAN_MS,
  FIRST_REPORT_MAX_STEP_KTS_PER_S,
  REJECTED_TAKEOFF_END_KTS,
  REJECTED_TAKEOFF_MIN_LOSS_KTS,
  REJECTED_TAKEOFF_MIN_SLOWING_KTS_PER_S,
  ROLL_CERTAIN_SPEED_KTS,
  SPARSE_PAIR_MIN_CHANGE_KTS,
  SPARSE_PAIR_MIN_KTS_PER_S,
  SPARSE_PAIR_MIN_MS,
  SPEED_TREND_AHEAD_MS,
  SPEED_TREND_BEHIND_MS,
  SPEED_TREND_MIN_SPAN_MS,
  TAKEOFF_AFTER_TOUCHDOWN_SECONDS,
  TAKEOFF_CERTAIN_SPEED_KTS,
  TAKEOFF_HOLD_SECONDS,
  TAKEOFF_LIFTOFF_SECONDS,
  TAKEOFF_MIN_GAIN_KTS_PER_S,
  TAKEOFF_STALLED_FAST_SECONDS,
  TAKEOFF_STALLED_KTS_PER_S,
  TAKEOFF_STALLED_SLOW_SECONDS,
  TAKEOFF_STALLED_SPARSE_SECONDS,
} from '@/constants/flightPhase'
import {
  REJECTED_TAKEOFF_DEPLOY_MIN_KTS,
  REJECTED_TAKEOFF_STOW_KTS,
  SURFACE_TOUCH_AND_GO_SPEEDUP_KTS,
  SURFACE_TOUCHDOWN_ARM_SECONDS,
} from '@/constants/rendering'
import { indexOfObservation, lastObservedBy } from '@/stores/observationSearch'
import type { AircraftObservation } from '@/types/aircraft-timeline'
import { withoutStandInSpeed } from '@/utils/aircraft/runwayStay'

/** The change of speed around the drawn moment, between two reports */
export interface SpeedTrend {
  ktsPerS: number
  /** Whether the two are over SPARSE_PAIR_MIN_MS apart, as VATSIM's are */
  isSparse: boolean
  fromKts: number
  toKts: number
}

/** Whether an aircraft is on a runway and along it: unknown while no runway is, or away from their airport */
export type RunwayAnswer = 'yes' | 'no' | 'unknown'

/** What one frame tells of an aircraft's takeoff */
export interface TakeoffFrame {
  /** The surface contact */
  inContact: boolean
  /** The drawn groundspeed (kt), for the surfaces alone */
  groundspeedKts: number
  trend: SpeedTrend | null
  onRunway: RunwayAnswer
  /** Seconds since the touchdown of the running rollout, 0 in its own frame; null when none runs */
  secondsSinceTouchdown: number | null
  /** Lowest drawn speed since that touchdown (kt) */
  lowestSinceTouchdownKts: number
  /** Whether the type is one that hovers, which takes off no runway */
  hovers: boolean
  /** Data time of the frame (ms) */
  dataTime: number
  /** Whether the frame follows a seek or is the aircraft's first */
  isSeek: boolean
}

/** What is kept of an aircraft's takeoff from frame to frame. Each hold is null while it does not run. */
export interface TakeoffState {
  phase: 'idle' | 'takingOff' | 'rejected'
  /** Data time of the last frame (ms) */
  dataTime: number
  gainingMs: number | null
  slowingMs: number | null
  /** How long a takeoff has gained next to nothing */
  stalledMs: number | null
  outOfContactMs: number | null
  /** Highest report of the takeoff (kt) */
  highestKts: number
  /** Lowest drawn speed since the rejection (kt) */
  lowestKts: number
  /** Whether the spoilers and reversers are out for a rejected takeoff */
  holdsSurfacesOut: boolean
}

/** An aircraft that is not taking off. */
export function startTakeoffState(dataTime: number): TakeoffState {
  return {
    phase: 'idle',
    dataTime,
    gainingMs: null,
    slowingMs: null,
    stalledMs: null,
    outOfContactMs: null,
    highestKts: 0,
    lowestKts: 0,
    holdsSurfacesOut: false,
  }
}

/** Whether a report's speed is measured: neither a seed nor the stand-in of a first report. */
function hasOwnSpeed(reports: AircraftObservation[], index: number): boolean {
  if (reports[index].groundspeedIsSeed) return false
  return index > 0 || reports.length < 2 || withoutStandInSpeed(reports.slice(0, 2)).length === 2
}

/**
 * The reports with a speed of their own met from an index on, one way, up to a time.
 *
 * @param reports The reports, oldest first
 * @param start The index to begin at
 * @param step 1 for later reports, -1 for earlier ones
 * @param untilMs The time up to which to go, included
 * @returns The nearest and the farthest of them, or null when there is none
 */
function reportsFrom(reports: AircraftObservation[], start: number, step: 1 | -1, untilMs: number) {
  let nearest: AircraftObservation | null = null
  let farthest: AircraftObservation | null = null
  for (let i = start; reports[i] && (untilMs - reports[i].observedAt) * step >= 0; i += step) {
    if (!hasOwnSpeed(reports, i)) continue
    nearest ??= reports[i]
    farthest = reports[i]
  }
  return nearest && farthest ? { nearest, farthest } : null
}

type ReportPair = [from: AircraftObservation, to: AircraftObservation]

/** The time between two reports (ms), or 0 when they are of two sources. */
function spanMs(from: AircraftObservation, to: AircraftObservation): number {
  return from.source === to.source ? to.observedAt - from.observedAt : 0
}

type ReportsMet = ReturnType<typeof reportsFrom>

/** The first and last report of the window around the drawn moment, or null where they are too close to measure. */
function windowEnds(behind: ReportsMet, ahead: ReportsMet): ReportPair | null {
  const first = behind?.farthest ?? ahead?.nearest
  const last = ahead?.farthest ?? behind?.nearest
  return first && last && spanMs(first, last) >= SPEED_TREND_MIN_SPAN_MS ? [first, last] : null
}

/** The ends of the window around the drawn moment, else the two reports around that moment; null without either. */
function reportsToMeasure(reports: AircraftObservation[], displayTimeMs: number): ReportPair | null {
  const drawn = lastObservedBy(reports, displayTimeMs)
  const last = drawn ? indexOfObservation(reports, drawn) : -1
  const behind = reportsFrom(reports, last, -1, displayTimeMs - SPEED_TREND_BEHIND_MS)
  const ahead = reportsFrom(reports, last + 1, 1, displayTimeMs + SPEED_TREND_AHEAD_MS)
  const ends = windowEnds(behind, ahead)
  if (ends) return ends

  const before = behind ?? reportsFrom(reports, last, -1, displayTimeMs - ACCEL_WINDOW_MAX_SPAN_MS)
  const after = ahead ?? reportsFrom(reports, last + 1, 1, displayTimeMs + ACCEL_WINDOW_MAX_SPAN_MS)
  return before && after ? [before.nearest, after.nearest] : null
}

/**
 * The change of speed around the drawn moment. Of a feed that reports often it is measured over the reports from
 * SPEED_TREND_BEHIND_MS before that moment to SPEED_TREND_AHEAD_MS after it, else between the two reports around it.
 * Feeds are told apart by their spacing alone, so that a replay needs no more than its reports.
 *
 * @param reports The aircraft's shown reports, oldest first
 * @param displayTimeMs The drawn moment, in the reports' `observedAt` domain
 * @returns The change, or null without two reports of one source that can tell it
 */
export function speedTrend(reports: AircraftObservation[], displayTimeMs: number): SpeedTrend | null {
  const pair = reportsToMeasure(reports, displayTimeMs)
  if (!pair) return null
  const [from, to] = pair
  const betweenMs = spanMs(from, to)
  if (betweenMs <= 0 || betweenMs > ACCEL_WINDOW_MAX_SPAN_MS) return null
  const ktsPerS = ((to.groundspeed - from.groundspeed) * 1000) / betweenMs
  if (Math.abs(ktsPerS) > FIRST_REPORT_MAX_STEP_KTS_PER_S) return null
  return { ktsPerS, isSparse: betweenMs > SPARSE_PAIR_MIN_MS, fromKts: from.groundspeed, toKts: to.groundspeed }
}

/** Whether a change of speed is a takeoff's gain. A sparse pair tells it by itself, a dense one once held. */
function showsGain({ ktsPerS, isSparse, fromKts, toKts }: SpeedTrend): boolean {
  if (!isSparse) return ktsPerS >= TAKEOFF_MIN_GAIN_KTS_PER_S
  const gains = ktsPerS >= SPARSE_PAIR_MIN_KTS_PER_S && toKts - fromKts >= SPARSE_PAIR_MIN_CHANGE_KTS
  return gains && toKts >= ROLL_CERTAIN_SPEED_KTS
}

/** Whether a change of speed is a rejected takeoff's slowing. A sparse pair tells it by itself, a dense one once held. */
function showsSlowing({ ktsPerS, isSparse, fromKts, toKts }: SpeedTrend): boolean {
  if (!isSparse) return ktsPerS <= -REJECTED_TAKEOFF_MIN_SLOWING_KTS_PER_S
  return ktsPerS <= -SPARSE_PAIR_MIN_KTS_PER_S && fromKts - toKts >= SPARSE_PAIR_MIN_CHANGE_KTS
}

const hasHeld = (holdMs: number | null, seconds: number): boolean => holdMs !== null && holdMs >= seconds * 1000

/**
 * The state with its holds run on to a frame. Each counts the time between frames that both show what it stands for, and
 * a frame without a measurement neither adds to it nor breaks it off. The gain counts from the last contact on.
 */
function runHolds(state: TakeoffState, frame: TakeoffFrame): TakeoffState {
  const { trend, inContact, dataTime } = frame
  const elapsedMs = dataTime - state.dataTime
  const run = (holdMs: number | null, isShown: boolean) => (isShown ? (holdMs === null ? 0 : holdMs + elapsedMs) : null)
  const outOfContactMs = run(state.outOfContactMs, !inContact)
  if (!inContact) return { ...state, dataTime, outOfContactMs, gainingMs: null }
  if (!trend) return { ...state, dataTime, outOfContactMs }
  return {
    ...state,
    dataTime,
    outOfContactMs,
    gainingMs: run(state.gainingMs, showsGain(trend)),
    slowingMs: run(state.slowingMs, showsSlowing(trend)),
    stalledMs: run(state.stalledMs, trend.ktsPerS < TAKEOFF_STALLED_KTS_PER_S),
    highestKts: Math.max(state.highestKts, trend.fromKts, trend.toKts),
  }
}

/** The state of a takeoff that begins in this frame. */
function beginTakeoff(trend: SpeedTrend, dataTime: number): TakeoffState {
  return { ...startTakeoffState(dataTime), phase: 'takingOff', highestKts: Math.max(trend.fromKts, trend.toKts) }
}

/** Whether the aircraft is fast enough for a takeoff, which takes more where no runway is known and after a landing. */
function isTakeoffSpeed(trend: SpeedTrend, frame: TakeoffFrame): boolean {
  // A sparse pair's second report is of a moment long after the drawn one
  const reachedKts = trend.isSparse ? trend.fromKts : trend.toKts
  if (frame.onRunway === 'unknown' && reachedKts < TAKEOFF_CERTAIN_SPEED_KTS) return false
  if (frame.secondsSinceTouchdown === null) return true
  const gainedKts = trend.toKts - frame.lowestSinceTouchdownKts
  return (
    frame.secondsSinceTouchdown >= TAKEOFF_AFTER_TOUCHDOWN_SECONDS &&
    trend.toKts >= ROLL_CERTAIN_SPEED_KTS &&
    gainedKts >= SURFACE_TOUCH_AND_GO_SPEEDUP_KTS
  )
}

/** An aircraft that is not taking off, which begins to once its gain has held. */
function stepIdle(held: TakeoffState, frame: TakeoffFrame): TakeoffState {
  const { trend, dataTime } = frame
  if (!frame.inContact || frame.onRunway === 'no') return startTakeoffState(dataTime)
  if (!trend || !hasHeld(held.gainingMs, trend.isSparse ? 0 : TAKEOFF_HOLD_SECONDS)) return held
  return isTakeoffSpeed(trend, frame) ? beginTakeoff(trend, dataTime) : held
}

/** Whether a takeoff is being broken off: slowing long enough, and under its highest report by more than noise. */
function isBreakingOff(held: TakeoffState, trend: SpeedTrend): boolean {
  if (trend.isSparse) return showsSlowing(trend)
  const lostKts = held.highestKts - trend.toKts
  return hasHeld(held.slowingMs, TAKEOFF_HOLD_SECONDS) && lostKts >= REJECTED_TAKEOFF_MIN_LOSS_KTS
}

/** Whether a takeoff has gained next to nothing for long enough to be over, sooner on a dense feed while it is slow. */
function hasStalled(held: TakeoffState, trend: SpeedTrend): boolean {
  if (trend.isSparse) return hasHeld(held.stalledMs, TAKEOFF_STALLED_SPARSE_SECONDS)
  const isSlow = trend.toKts < ROLL_CERTAIN_SPEED_KTS
  return hasHeld(held.stalledMs, isSlow ? TAKEOFF_STALLED_SLOW_SECONDS : TAKEOFF_STALLED_FAST_SECONDS)
}

/** A takeoff under way, which ends at a lift-off, a touchdown or a stall, and by slowing is rejected. */
function stepTakingOff(held: TakeoffState, frame: TakeoffFrame): TakeoffState {
  const { trend, dataTime, groundspeedKts } = frame
  const isTouchdown = frame.secondsSinceTouchdown === 0
  if (isTouchdown || hasHeld(held.outOfContactMs, TAKEOFF_LIFTOFF_SECONDS)) return startTakeoffState(dataTime)
  if (!trend || !frame.inContact) return held
  if (isBreakingOff(held, trend)) {
    if (held.highestKts < TAKEOFF_CERTAIN_SPEED_KTS) return startTakeoffState(dataTime)
    const holdsSurfacesOut = groundspeedKts > REJECTED_TAKEOFF_DEPLOY_MIN_KTS
    return { ...held, phase: 'rejected', lowestKts: groundspeedKts, holdsSurfacesOut }
  }
  return hasStalled(held, trend) ? startTakeoffState(dataTime) : held
}

/** A rejected takeoff, which stows the surfaces once and is over at a taxi's speed or in the air. */
function stepRejected(held: TakeoffState, { groundspeedKts, dataTime }: TakeoffFrame): TakeoffState {
  const isInAir = hasHeld(held.outOfContactMs, SURFACE_TOUCHDOWN_ARM_SECONDS)
  if (isInAir || groundspeedKts < REJECTED_TAKEOFF_END_KTS) return startTakeoffState(dataTime)
  const lowestKts = Math.min(held.lowestKts, groundspeedKts)
  const isGoingAgain = groundspeedKts - lowestKts >= SURFACE_TOUCH_AND_GO_SPEEDUP_KTS
  const holdsSurfacesOut = held.holdsSurfacesOut && groundspeedKts > REJECTED_TAKEOFF_STOW_KTS && !isGoingAgain
  return { ...held, lowestKts, holdsSurfacesOut }
}

/**
 * The state after a seek or at first sight, judged from this frame alone. A fast gain on a runway is a takeoff; slowing
 * there can be a landing as well as a rejection, so nothing is made of it.
 */
function judgeAfresh({ inContact, trend, onRunway, dataTime }: TakeoffFrame): TakeoffState {
  const isTakeoff =
    inContact && onRunway === 'yes' && trend && showsGain(trend) && trend.toKts >= ROLL_CERTAIN_SPEED_KTS
  return isTakeoff ? beginTakeoff(trend, dataTime) : startTakeoffState(dataTime)
}

/**
 * Steps an aircraft's takeoff by one frame, on data time. A frame of the same time as the last changes nothing.
 *
 * @param state The state after the last frame
 * @param frame What this frame tells
 * @returns The state after it
 */
export function nextTakeoffState(state: TakeoffState, frame: TakeoffFrame): TakeoffState {
  if (frame.hovers) return startTakeoffState(frame.dataTime)
  if (frame.isSeek) return judgeAfresh(frame)
  const held = runHolds(state, frame)
  if (state.phase === 'takingOff') return stepTakingOff(held, frame)
  if (state.phase === 'rejected') return stepRejected(held, frame)
  return stepIdle(held, frame)
}

/**
 * Whether contact that came back is no touchdown yet: an aircraft that takes off and is not seen to slow is taken to be
 * rolling still, since a source's ground flag flickers.
 *
 * @param state The takeoff's state after the last frame
 * @param trend The change of speed in this frame
 * @returns True while the takeoff goes on
 */
export function isTouchdownBarred(state: TakeoffState, trend: SpeedTrend | null): boolean {
  return state.phase === 'takingOff' && !(trend && showsSlowing(trend))
}

/**
 * Whether a takeoff has gone on since contact came back, gaining long enough to tell that it was a flicker. If it slows
 * later, it is rejected.
 *
 * @param state The takeoff's state after the last frame
 * @returns True once the gain has held
 */
export function hasTakeoffGoneOn(state: TakeoffState): boolean {
  return state.phase === 'takingOff' && hasHeld(state.gainingMs, TAKEOFF_HOLD_SECONDS)
}
