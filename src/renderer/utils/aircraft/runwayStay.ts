/**
 * One stay of an aircraft on the runway, and the label a source reporting every few seconds gives it there.
 *
 * On the runway a line-up, a takeoff, a rollout and a rejected takeoff share the same speeds and accelerations, so the
 * label comes from what is known of the stay: whether there is evidence of a landing, whether it was called Rolling,
 * and what the speed did since. Speed gained on this runway is never evidence of a landing.
 */

import {
  FIRST_REPORT_MAX_STEP_KTS_PER_S,
  LANDED_ROLL_MIN_GAIN_KTS,
  LANDING_ROLL_MIN_EXIT_SPEED_KTS,
  METERS_TO_FEET,
  ROLL_CERTAIN_SPEED_KTS,
  ROLL_MIN_ACCELERATION_KTS_PER_S,
  ROLL_MIN_SPEED_KTS,
  SPARSE_REPORT_SPACING_MS,
  STOPPED_SPEED_KTS,
} from '@/constants/flightPhase'
import { lastObservedBy } from '@/stores/observationSearch'
import type { AircraftObservation } from '@/types/aircraft-timeline'

/** An aircraft over a runway and low, not floating on after an approach */
export interface RunwaySurface {
  /** Whether it points along the runway, either way */
  aligned: boolean
  /** Whether it has touched down, as its source tells it */
  onGround: boolean
}

export interface RunwayStay {
  /** Whether there is evidence that this stay began with a landing */
  landed: boolean
  /** Whether it was called Rolling, and has not been under ROLL_MIN_SPEED_KTS since */
  rolling: boolean
  /** Lowest known speed of the stay (kt), which for a landing is the lowest since it landed */
  lowestKts: number
  /** Whether it has stopped during the stay */
  stopped: boolean
  /**
   * Set while an aircraft whose very first frame was on the runway waits for a measured acceleration to tell a landing:
   * the speed it was first seen at (kt), null until two reports give one. Null for any other stay.
   */
  firstSeen: { speedKts: number | null } | null
}

/**
 * Whether the aircraft is on the ground: yes with its source's contact, maybe for one low enough to stand there whose
 * contact is not decided yet (vNAS needs a few height samples), no in the air or climbing away.
 */
export type GroundState = 'yes' | 'maybe' | 'no'

/** What one frame tells of an aircraft on the runway */
export interface StayFrame {
  aligned: boolean
  speedKts: number
  /** Change of speed (kt/s), and whether enough reports back it; null when there is no pair of reports to measure */
  acceleration: { ktsPerS: number; isMeasured: boolean } | null
  ground: GroundState
  /** Whether two reports or more give the speed: a lone first report's may be a stand-in */
  hasReportedSpeed: boolean
  /** Whether an approach led to this time on the runway */
  approachSeen: boolean
  /** Whether the flight plan departs here and does not arrive here */
  departsOnly: boolean
}

export type RunwayLabel = 'lined_up' | 'departure_roll' | 'landing_roll'

/**
 * Whether the newest observation shown is from a source that reports every few seconds, not every 15. A timeline that
 * falls back from vNAS to VATSIM changes its answer when the display reaches the first VATSIM report.
 */
export function isReportedOften(shown: AircraftObservation[] | undefined, displayTime: number): boolean {
  const newest = shown && (lastObservedBy(shown, displayTime) ?? shown[0])
  return newest?.source === 'vnas' || newest?.source === 'realtraffic' || newest?.source === 'adsb'
}

/**
 * The observations without a first one whose speed is a stand-in: vNAS sends no speed, so an aircraft it reports first
 * reads 0 kt until its second position. No aircraft changes speed by FIRST_REPORT_MAX_STEP_KTS_PER_S.
 */
export function withoutStandInSpeed(shown: AircraftObservation[]): AircraftObservation[] {
  if (shown.length < 2) return shown
  const [first, second] = shown
  const stepKts = Math.abs(second.groundspeed - first.groundspeed)
  const seconds = (second.observedAt - first.observedAt) / 1000
  return stepKts > FIRST_REPORT_MAX_STEP_KTS_PER_S * seconds ? shown.slice(1) : shown
}

/** The newest report at or before an instant with the one after it, else the one before it, in order; null without two */
function reportsAround(
  reports: AircraftObservation[],
  timeMs: number,
): [AircraftObservation, AircraftObservation] | null {
  const newest = reports.findLastIndex((obs) => obs.observedAt <= timeMs)
  if (newest < 0 || reports.length < 2) return null
  const from = Math.min(newest, reports.length - 2)
  return [reports[from], reports[from + 1]]
}

/**
 * Whether the reports around an instant are SPARSE_REPORT_SPACING_MS or more apart, so that no window ever holds more
 * of them and a single pair is the best measurement there will be.
 */
export function isSparseAt(reports: AircraftObservation[], timeMs: number): boolean {
  const pair = reportsAround(reports, timeMs)
  return pair !== null && pair[1].observedAt - pair[0].observedAt >= SPARSE_REPORT_SPACING_MS
}

/**
 * Climb (fpm) between the reports around an instant, 0 without two: a first frame is drawn with no climb of its own.
 * Measured over the ground where both reports carry that height, so that a sloping runway is no climb.
 */
export function reportedClimbFpm(reports: AircraftObservation[], timeMs: number): number {
  const pair = reportsAround(reports, timeMs)
  if (pair === null) return 0
  const [from, to] = pair
  const heights = [from.heightAboveGround, to.heightAboveGround]
  const [low, high] = heights.includes(undefined) ? [from.altitude, to.altitude] : (heights as number[])
  return ((high - low) * METERS_TO_FEET * 60_000) / (to.observedAt - from.observedAt)
}

function isAccelerating({ acceleration }: StayFrame): boolean {
  return acceleration !== null && acceleration.ktsPerS > ROLL_MIN_ACCELERATION_KTS_PER_S
}

/**
 * Whether an aircraft first seen on the runway at a speed has landed: on the ground, not accelerating, and fast or,
 * unless it only departs, rolling out.
 */
function isFirstSeenLanding(speedKts: number, frame: StayFrame): boolean {
  if (frame.ground === 'no' || isAccelerating(frame)) return false
  return speedKts >= ROLL_CERTAIN_SPEED_KTS || (speedKts >= ROLL_MIN_SPEED_KTS && !frame.departsOnly)
}

function startStay(frame: StayFrame, isFirstSeen: boolean): RunwayStay {
  return {
    landed: frame.approachSeen,
    rolling: false,
    lowestKts: Number.POSITIVE_INFINITY,
    stopped: false,
    firstSeen: isFirstSeen ? { speedKts: null } : null,
  }
}

/**
 * Takes the speed an aircraft was first seen at, and decides whether it landed once its contact is known and
 * its acceleration is measured.
 */
function settleFirstSeen(stay: RunwayStay, frame: StayFrame): RunwayStay {
  if (stay.firstSeen === null) return stay
  const speedKts = stay.firstSeen.speedKts ?? (frame.hasReportedSpeed ? frame.speedKts : null)
  if (speedKts === null || frame.ground !== 'yes' || !frame.acceleration?.isMeasured)
    return { ...stay, firstSeen: { speedKts } }
  return { ...stay, firstSeen: null, landed: isFirstSeenLanding(speedKts, frame) }
}

/**
 * The stay after one more frame, or null when there is none.
 *
 * @param stay The stay so far, null when the aircraft was not on the runway
 * @param frame The frame, null when the aircraft is not on the runway surface, which ends the stay
 * @param isFirstSeen Whether this is the aircraft's very first frame
 */
export function advanceStay(stay: RunwayStay | null, frame: StayFrame | null, isFirstSeen: boolean): RunwayStay | null {
  if (frame === null) return null
  if (!frame.aligned) {
    // An aircraft that landed and turns around on the runway has still landed; it leaves the surface to turn off
    const goesOn = stay?.landed || frame.speedKts > LANDING_ROLL_MIN_EXIT_SPEED_KTS
    return goesOn ? stay : null
  }
  const current = settleFirstSeen(stay ?? startStay(frame, isFirstSeen), frame)
  // A lone first report's speed may be a stand-in, which is no stop and no lowest speed
  if (current.firstSeen?.speedKts === null) return current
  return {
    ...current,
    rolling: current.rolling && frame.speedKts >= ROLL_MIN_SPEED_KTS,
    lowestKts: Math.min(current.lowestKts, frame.speedKts),
    stopped: current.stopped || frame.speedKts < STOPPED_SPEED_KTS,
  }
}

/**
 * Whether an aircraft that landed is taking off again: clearly faster than its slowest at a speed no aircraft taxis at,
 * or moving off from a stop on the ground.
 */
function takesOffAgain(stay: RunwayStay, frame: StayFrame): boolean {
  const gainKts = frame.speedKts - stay.lowestKts
  if (frame.speedKts >= ROLL_CERTAIN_SPEED_KTS && gainKts >= LANDED_ROLL_MIN_GAIN_KTS) return true
  // One in the air moves off from no stop: a helicopter's hover-taxi is no takeoff
  return stay.stopped && frame.ground !== 'no' && frame.speedKts >= ROLL_MIN_SPEED_KTS && isAccelerating(frame)
}

/** Whether the stay began with a landing, as far as is known: an unmeasured acceleration still decides a first sight. */
function hasLanded(stay: RunwayStay, frame: StayFrame): boolean {
  const firstSeenKts = stay.firstSeen?.speedKts ?? null
  return stay.landed || (firstSeenKts !== null && isFirstSeenLanding(firstSeenKts, frame))
}

/** The label of an aligned aircraft on the runway, from its stay up to and with this frame. */
export function runwayLabel(stay: RunwayStay, frame: StayFrame): RunwayLabel {
  if (hasLanded(stay, frame)) return takesOffAgain(stay, frame) ? 'departure_roll' : 'landing_roll'
  if (frame.speedKts < ROLL_MIN_SPEED_KTS) return 'lined_up'
  const isTakeoff = stay.rolling || frame.speedKts >= ROLL_CERTAIN_SPEED_KTS || isAccelerating(frame)
  return isTakeoff ? 'departure_roll' : 'lined_up'
}

/** The stay once a takeoff has begun, the aircraft being shown Rolling: what landed before is over. */
export function calledRolling(stay: RunwayStay): RunwayStay {
  return { ...stay, landed: false, rolling: true }
}
