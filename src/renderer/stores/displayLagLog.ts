/**
 * How far display time lay behind now in the live frames, written down as they are drawn, so that an instant replay draws
 * each aircraft when live did. A lag is kept as straight lines between points, each within MAX_LAG_ERROR_MS of what was
 * drawn. No live frame reads it.
 *
 * The module imports no store.
 */
import type { LagPoint } from '@/types/aircraft-timeline'
import type { KeptLimit } from './droppedSamples'

/** How far a line may lie from a lag live drew with (ms) */
const MAX_LAG_ERROR_MS = 20

/** The longest time between two frames that a line is drawn over (ms) */
export const MAX_FRAME_GAP_MS = 2000

/** A point of the log. */
export interface LoggedPoint extends LagPoint {
  /** Whether live did not draw the aircraft since the point before it, so that nothing is known in between */
  isAfterGap: boolean
}

/** What is written down of an aircraft. The present line goes from the last point to the frame noted last. */
interface LagLog {
  points: LoggedPoint[]
  lastAt: number
  lastLagMs: number
  /** The slopes between which a line from the last point passes near enough to every frame noted since */
  leastSlope: number
  mostSlope: number
  isInterrupted: boolean
}

const logs = new Map<string, LagLog>()

/** Ends the present line at the frame noted last. */
function endLine(log: LagLog): void {
  if (log.lastAt === log.points[log.points.length - 1].at) return
  log.points.push({ at: log.lastAt, lagMs: log.lastLagMs, isAfterGap: false })
}

/** Starts a line at a new point. */
function startLine(log: LagLog, point: LoggedPoint): void {
  log.points.push(point)
  log.lastAt = point.at
  log.lastLagMs = point.lagMs
  log.leastSlope = Number.NEGATIVE_INFINITY
  log.mostSlope = Number.POSITIVE_INFINITY
  log.isInterrupted = false
}

/** Takes a frame onto the present line. */
function extendLine(log: LagLog, now: number, lagMs: number): void {
  const start = log.points[log.points.length - 1]
  const elapsedMs = now - start.at
  log.leastSlope = Math.max(log.leastSlope, (lagMs - MAX_LAG_ERROR_MS - start.lagMs) / elapsedMs)
  log.mostSlope = Math.min(log.mostSlope, (lagMs + MAX_LAG_ERROR_MS - start.lagMs) / elapsedMs)
  log.lastAt = now
  log.lastLagMs = lagMs
}

/** Ends the present line, and starts one from its end to a frame off it. */
function bendLine(log: LagLog, now: number, lagMs: number): void {
  endLine(log)
  log.leastSlope = Number.NEGATIVE_INFINITY
  log.mostSlope = Number.POSITIVE_INFINITY
  extendLine(log, now, lagMs)
}

/** Takes out what lies at or after `now`, as the clock was set back to it, and goes on from there. */
function restartAt(log: LagLog, now: number, lagMs: number): void {
  endLine(log)
  const kept = log.points.filter(({ at }) => at < now)
  const before = kept.at(-1)
  const next = log.points[kept.length]
  const isKnown = before !== undefined && !next.isAfterGap
  if (isKnown) kept.push({ at: now, lagMs: lagBetween(before, next, now), isAfterGap: false })
  log.points = kept
  startLine(log, { at: now, lagMs, isAfterGap: !isKnown })
}

/**
 * Args:
 *   from: A point.
 *   to: A later one.
 *   at: A time between them (ms).
 *
 * Returns:
 *   The lag on the straight line between the points (ms).
 */
export function lagBetween(from: LagPoint, to: LagPoint, at: number): number {
  return from.lagMs + ((to.lagMs - from.lagMs) * (at - from.at)) / (to.at - from.at)
}

/**
 * Writes down the lag a live frame drew an aircraft with. Runs per aircraft per frame: while the lag goes on along the
 * present line it makes no object.
 *
 * Args:
 *   callsign: The aircraft.
 *   now: The frame's now (ms).
 *   lagMs: How far its display time lay behind now (ms).
 */
export function noteLag(callsign: string, now: number, lagMs: number): void {
  const log = logs.get(callsign)
  if (!log) {
    const empty = { points: [], lastAt: now, lastLagMs: lagMs, leastSlope: 0, mostSlope: 0, isInterrupted: false }
    startLine(empty, { at: now, lagMs, isAfterGap: true })
    logs.set(callsign, empty)
    return
  }
  if (now <= log.lastAt) {
    if (now < log.lastAt || lagMs !== log.lastLagMs) restartAt(log, now, lagMs)
    return
  }
  if (log.isInterrupted || now - log.lastAt > MAX_FRAME_GAP_MS) {
    endLine(log)
    startLine(log, { at: now, lagMs, isAfterGap: true })
    return
  }
  const start = log.points[log.points.length - 1]
  const slope = (lagMs - start.lagMs) / (now - start.at)
  if (slope < log.leastSlope || slope > log.mostSlope) bendLine(log, now, lagMs)
  else extendLine(log, now, lagMs)
}

/** Notes that live no longer draws an aircraft: nothing is known from its last frame to its next. */
export function interruptLag(callsign: string): void {
  const log = logs.get(callsign)
  if (log) log.isInterrupted = true
}

/** Notes that live draws nothing for now, as while a replay is open. */
export function interruptLags(): void {
  for (const log of logs.values()) log.isInterrupted = true
}

/** A span of frames, from a time up to but not including another (ms). */
export interface FrameSpan {
  from: number
  until: number
}

/** Cuts the line that goes over a time in two there, so that either part can be moved alone: two points share the time then. */
function cutLineAt(points: LoggedPoint[], at: number): void {
  const next = points.findIndex((point) => point.at >= at)
  if (next < 1 || points[next].isAfterGap || points[next + 1]?.at === at) return
  const cut = { at, lagMs: lagBetween(points[next - 1], points[next], at), isAfterGap: false }
  points.splice(next, 0, cut)
  if (points[next + 1].at > at) points.splice(next, 0, { ...cut })
}

/** Whether a point is of a frame in one of the spans. The first of two points at one time is of the frames before it. */
function isInSpans(points: LoggedPoint[], index: number, spans: FrameSpan[]): boolean {
  const { at } = points[index]
  const isBefore = points[index + 1]?.at === at
  return spans.some(({ from, until }) => (isBefore ? at > from && at <= until : at >= from && at < until))
}

/**
 * Moves the display times written down of an aircraft by a step of the clock they are on.
 *
 * Args:
 *   callsign: The aircraft.
 *   stepMs: By how much its samples' observed time was moved.
 *   kept: The frames whose display times were on another clock, which stay; none for an aircraft of one clock.
 */
export function moveLoggedDisplayTimes(callsign: string, stepMs: number, kept: FrameSpan[]): void {
  const log = logs.get(callsign)
  if (!log) return
  if (kept.length === 0) {
    for (const point of log.points) point.lagMs -= stepMs
    log.lastLagMs -= stepMs
    return
  }
  endLine(log)
  for (const { from, until } of kept) for (const at of [from, until]) cutLineAt(log.points, at)
  log.points = log.points.map((point, i, points) =>
    isInSpans(points, i, kept) ? point : { ...point, lagMs: point.lagMs - stepMs },
  )
  log.lastLagMs = log.points[log.points.length - 1].lagMs
  log.leastSlope = Number.NEGATIVE_INFINITY
  log.mostSlope = Number.POSITIVE_INFINITY
}

/**
 * Returns:
 *   The points written down of an aircraft by time, the frame noted last included; none when live never drew it.
 */
export function loggedLags(callsign: string): LoggedPoint[] {
  const log = logs.get(callsign)
  if (!log) return []
  const points = log.points.map((point) => ({ ...point }))
  if (log.lastAt > points[points.length - 1].at) {
    points.push({ at: log.lastAt, lagMs: log.lastLagMs, isAfterGap: false })
  }
  return points
}

/** Takes the points past the limit out, up to the newest of them, and forgets an aircraft last drawn before it. */
export function trimLags(limit: KeptLimit): void {
  const isTooOld = (at: number) => limit.at - at > limit.maxAgeMs
  for (const [callsign, { points, lastAt }] of logs) {
    if (isTooOld(lastAt)) {
      logs.delete(callsign)
      continue
    }
    let newestOld = 0
    while (newestOld + 1 < points.length && isTooOld(points[newestOld + 1].at)) newestOld++
    if (newestOld > 0) points.splice(0, newestOld)
  }
}

export function clearLags(): void {
  logs.clear()
}
