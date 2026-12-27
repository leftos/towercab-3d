/**
 * How a drawn aircraft closes the gap to where a new report puts it.
 *
 * When the report an aircraft is extrapolated from changes, it starts where it was drawn, and the gap closes at a
 * constant rate of host time on top of normal flight: position, height and heading each over its own time. A gap too long
 * to fly off is not closed: the aircraft is drawn at the report. Everything here is a pure function of its arguments.
 */

import {
  DROP_HOLD_RELEASE_MS,
  REPORT_EASE_FASTEST_TURN_LIMIT_DEG_PER_S,
  REPORT_EASE_MAX_CLIMB_MPS,
  REPORT_EASE_MAX_MS,
  REPORT_EASE_MIN_MS,
  REPORT_EASE_MIN_SPEED_MPS,
  REPORT_EASE_SLOWEST_TURN_LIMIT_DEG_PER_S,
  REPORT_EASE_SPEED_SHARE,
  REPORT_EASE_TURN_DEG_KT_PER_S,
  REPORT_REDRAW_BEHIND_MS,
  REPORT_REDRAW_GAP_MS,
  REPORT_REDRAW_HEIGHT_M,
} from '@/constants'
import { knotsToMps } from '@/utils/coordinates'
import { angleDifference, normalizeAngle } from '@/utils/geoMath'

/** Metres per degree of latitude, as the timeline's extrapolation has it */
const METERS_PER_DEGREE = 111_320

/** A position an aircraft is drawn at. */
export type DrawnPosition = { latitude: number; longitude: number; altitude: number }

/** A position and the heading (degrees) drawn there. */
export type DrawnPose = DrawnPosition & { heading: number }

/** How a gap closes besides its position's duration. */
export interface GapKind {
  /** Fastest its heading closes (degrees a second) */
  turnDegPerS: number
  /** It began with a drop hold's release, or during one: it has no redraw limit, nor has a gap opened during it */
  release: boolean
}

/** How far an aircraft was drawn off where its report puts it, since when (host ms), and how each part of that closes. */
export type HoldGap = DrawnPose & {
  startedAt: number
  /** Over how long the horizontal position closes */
  durationMs: number
  /** 0 for a gap with no height part (`hasHeightPart`) */
  heightDurationMs: number
  headingDurationMs: number
  /** See `GapKind.release` */
  release: boolean
}

/**
 * The horizontal size (m) of a gap, how far of it the report lies behind the drawn position along its own track, and its
 * height, up or down.
 */
export interface GapSize {
  distanceM: number
  behindM: number
  heightM: number
}

/** The course (degrees) and groundspeed (kt) a report gives. */
export interface ReportMotion {
  trackDeg: number
  speedKts: number
}

/** The gap from a drawn position to where a report on `trackDeg` puts the aircraft. */
export function gapSize(drawn: DrawnPosition, target: DrawnPosition, trackDeg: number): GapSize {
  const northM = (target.latitude - drawn.latitude) * METERS_PER_DEGREE
  const eastM = (target.longitude - drawn.longitude) * METERS_PER_DEGREE * Math.cos((target.latitude * Math.PI) / 180)
  const trackRad = (trackDeg * Math.PI) / 180
  const aheadM = northM * Math.cos(trackRad) + eastM * Math.sin(trackRad)
  const heightM = Math.abs(target.altitude - drawn.altitude)
  return { distanceM: Math.hypot(northM, eastM), behindM: Math.max(0, -aheadM), heightM }
}

/**
 * How long the horizontal part of the gap to a new report takes to close.
 *
 * Args:
 *   gap: The gap from the last drawn position (`gapSize`).
 *   speedKts: The report's own groundspeed; under REPORT_EASE_MIN_SPEED_MPS it counts as that.
 *
 * Returns:
 *   Host time (ms), REPORT_EASE_MIN_MS to REPORT_EASE_MAX_MS, or null when the gap is too long or too high to
 *   close and the aircraft is redrawn at the report.
 */
export function easeDurationMs(gap: GapSize, speedKts: number): number | null {
  if (gap.heightM > REPORT_REDRAW_HEIGHT_M) return null
  const speedMps = Math.max(knotsToMps(speedKts), REPORT_EASE_MIN_SPEED_MPS)
  const flightMs = (gap.distanceM / speedMps) * 1000
  const behindMs = (gap.behindM / speedMps) * 1000
  if (flightMs > REPORT_REDRAW_GAP_MS || behindMs > REPORT_REDRAW_BEHIND_MS) return null
  return Math.min(REPORT_EASE_MAX_MS, Math.max(REPORT_EASE_MIN_MS, flightMs / REPORT_EASE_SPEED_SHARE))
}

/**
 * How fast a heading may close on a report's.
 *
 * Args:
 *   speedKts: The report's own groundspeed.
 *
 * Returns:
 *   Degrees a second: a coordinated turn at that speed, between the slowest limit and the fastest, which 0 kt gives.
 */
export function turnLimitDegPerS(speedKts: number): number {
  const coordinated = REPORT_EASE_TURN_DEG_KT_PER_S / speedKts
  return Math.min(
    REPORT_EASE_FASTEST_TURN_LIMIT_DEG_PER_S,
    Math.max(REPORT_EASE_SLOWEST_TURN_LIMIT_DEG_PER_S, coordinated),
  )
}

/** The least time (ms) a height gap (m) takes to close. */
function climbMs(altitudeM: number): number {
  return (Math.abs(altitudeM) / REPORT_EASE_MAX_CLIMB_MPS) * 1000
}

/** The least time (ms) a heading gap (degrees) takes to close at `turnDegPerS`. */
function turnMs(headingDeg: number, turnDegPerS: number): number {
  return (Math.abs(headingDeg) / turnDegPerS) * 1000
}

/**
 * The gap from where a report puts an aircraft to where it was drawn.
 *
 * Args:
 *   drawn: Where the last frame drew the aircraft.
 *   target: Where the report puts it.
 *   startedAt: Host time (ms) the gap starts to close.
 *   durationMs: How long the horizontal position takes; height and heading take as long, or longer where that would climb
 *     or turn the aircraft too fast.
 *   kind: How fast the heading may close, and whether the gap belongs to a drop hold's release.
 */
export function openGap(
  drawn: DrawnPose,
  target: DrawnPose,
  startedAt: number,
  durationMs: number,
  kind: GapKind,
): HoldGap {
  const altitude = drawn.altitude - target.altitude
  const heading = angleDifference(target.heading, drawn.heading)
  return {
    latitude: drawn.latitude - target.latitude,
    longitude: drawn.longitude - target.longitude,
    altitude,
    heading,
    startedAt,
    durationMs,
    heightDurationMs: Math.max(durationMs, climbMs(altitude)),
    headingDurationMs: Math.max(durationMs, turnMs(heading, kind.turnDegPerS)),
    release: kind.release,
  }
}

/**
 * The gap to a new report, or undefined when it is too long to close and the aircraft is redrawn at the report. One that
 * belongs to a drop hold's `release` always closes, over DROP_HOLD_RELEASE_MS.
 */
export function openReportGap(
  drawn: DrawnPose,
  target: DrawnPose,
  report: ReportMotion,
  startedAt: number,
  release: boolean,
): HoldGap | undefined {
  const durationMs = release
    ? DROP_HOLD_RELEASE_MS
    : easeDurationMs(gapSize(drawn, target, report.trackDeg), report.speedKts)
  if (durationMs === null) return undefined
  return openGap(drawn, target, startedAt, durationMs, { turnDegPerS: turnLimitDegPerS(report.speedKts), release })
}

/** A height and a heading, of an aircraft whose horizontal position is drawn without a gap. */
export type HeightAndHeading = Pick<DrawnPose, 'altitude' | 'heading'>

/** The least time each part of a gap that leaves the horizontal position alone takes to close. */
export interface PartTimes {
  headingMs: number
  /** Null for a gap with no height part */
  heightMs: number | null
}

/** What `openPartGap` opens a gap with. */
export interface PartGapTerms {
  /** Host time (ms) the gap starts to close */
  startedAt: number
  /** The groundspeed of the report the aircraft is drawn on its way to */
  speedKts: number
  least: PartTimes
  /** See `GapKind.release` */
  release: boolean
}

/**
 * The gap in heading, and in height where it has that part, for an aircraft whose horizontal position is drawn without one.
 *
 * Args:
 *   drawn: The height and heading the last frame drew.
 *   target: Those this frame gives without a gap.
 *   terms: When it starts and the least time each part takes; either takes longer where that would climb or turn the
 *     aircraft too fast.
 */
export function openPartGap(drawn: HeightAndHeading, target: HeightAndHeading, terms: PartGapTerms): HoldGap {
  const { startedAt, speedKts, least, release } = terms
  const altitude = least.heightMs === null ? 0 : drawn.altitude - target.altitude
  const heading = angleDifference(target.heading, drawn.heading)
  return {
    latitude: 0,
    longitude: 0,
    altitude,
    heading,
    startedAt,
    durationMs: 0,
    heightDurationMs: least.heightMs === null ? 0 : Math.max(least.heightMs, climbMs(altitude)),
    headingDurationMs: Math.max(least.headingMs, turnMs(heading, turnLimitDegPerS(speedKts))),
    release,
  }
}

/** The duration (ms) of a height part with nothing left to close: the least that still tells it from none */
const REDRAWN_HEIGHT_MS = 1

/**
 * The gap as a bracket, a parked aircraft or a drop hold closes it: one over REPORT_REDRAW_HEIGHT_M in height has nothing of
 * that left, so the aircraft is redrawn at its target's height while the heading closes; one that belongs to a drop hold's release always closes. It
 * keeps saying that it has a height part (`hasHeightPart`).
 */
export function withHeightRedrawn(gap: HoldGap): HoldGap {
  if (gap.release || Math.abs(gap.altitude) <= REPORT_REDRAW_HEIGHT_M) return gap
  return { ...gap, altitude: 0, heightDurationMs: REDRAWN_HEIGHT_MS }
}

/** Whether a gap has a height part, open or closed: the aircraft is drawn at its target's height plus what is left. */
export function hasHeightPart(gap: HoldGap): boolean {
  return gap.heightDurationMs > 0
}

/** The time each part of an open gap has left at `now`, with no height part once that has closed. */
export function timesLeft(gap: HoldGap, now: number): PartTimes {
  const elapsedMs = now - gap.startedAt
  return {
    headingMs: Math.max(0, gap.headingDurationMs - elapsedMs),
    heightMs: isPositionClosed(gap, now) ? null : gap.heightDurationMs - elapsedMs,
  }
}

/** A gap closed at once, as on a seek; it keeps saying whether it has a height part. */
export function closedGap(gap: HoldGap): HoldGap {
  return { ...gap, startedAt: Number.NEGATIVE_INFINITY }
}

/** The share of a gap still open at `now` when it closes over `durationMs`: 1 at its start, 0 from its end on. */
function shareLeft(gap: HoldGap, durationMs: number, now: number): number {
  if (durationMs <= 0) return 0
  return Math.min(1, Math.max(0, 1 - (now - gap.startedAt) / durationMs))
}

/** Whether a gap's position (height included) has closed at `now`. */
export function isPositionClosed(gap: HoldGap, now: number): boolean {
  return shareLeft(gap, gap.heightDurationMs, now) === 0
}

/** Whether nothing of a gap is left at `now`, neither position nor heading. */
export function isGapClosed(gap: HoldGap, now: number): boolean {
  return isPositionClosed(gap, now) && shareLeft(gap, gap.headingDurationMs, now) === 0
}

/** Where a closing gap draws an aircraft its report puts at `target`: there, plus what is left of the gap. */
export function positionClosingGap(target: DrawnPosition, gap: HoldGap, now: number): DrawnPosition {
  const left = shareLeft(gap, gap.durationMs, now)
  return {
    latitude: target.latitude + left * gap.latitude,
    longitude: target.longitude + left * gap.longitude,
    altitude: heightClosingGap(target.altitude, gap, now),
  }
}

/** The height (m) drawn while a gap closes on `targetM`. */
export function heightClosingGap(targetM: number, gap: HoldGap, now: number): number {
  return targetM + shareLeft(gap, gap.heightDurationMs, now) * gap.altitude
}

/** The heading (degrees) drawn while a gap closes, the short way round to the report's; the report's without a gap. */
export function headingClosingGap(targetDeg: number, gap: HoldGap | undefined, now: number): number {
  if (!gap) return targetDeg
  const leftDeg = shareLeft(gap, gap.headingDurationMs, now) * gap.heading
  return leftDeg === 0 ? targetDeg : normalizeAngle(targetDeg + leftDeg)
}
