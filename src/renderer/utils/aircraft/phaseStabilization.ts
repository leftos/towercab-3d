/**
 * Flight Phase Stabilization
 *
 * Provides stable phase detection by wrapping raw detection with:
 * 1. State machine with dwell times - phases must persist before confirming
 * 2. Hysteresis - separate enter/exit thresholds prevent oscillation
 * 3. Window-based acceleration - uses timeline history instead of noisy frame-to-frame
 * 4. The runway stay (runwayStay.ts) - labels an aircraft on the runway for a source that reports every few seconds
 * 5. Multi-signal roll classification for other sources - combines acceleration, speed, phase history
 * 6. Go-around check - a sustained approach must have led to it, and height must have been gained
 */

import {
  ACCEL_WINDOW_MAX_SPAN_MS,
  ACCEL_WINDOW_MS,
  ACCELERATION_HYSTERESIS,
  CLIMBING_THRESHOLD_FPM,
  DISPLAY_TIME_JUMP_MS,
  DISPLAY_TIME_REGRESSION_TOLERANCE_MS,
  DISTANCE_HYSTERESIS,
  DROP_CONTACT_MAX_HEIGHT_METERS,
  GO_AROUND_CLIMB_FPM,
  GO_AROUND_DISTANCE_NM,
  GO_AROUND_LOWEST_WINDOW_MS,
  GO_AROUND_MIN_GAIN_FT,
  LANDING_ROLL_MIN_EXIT_SPEED_KTS,
  METERS_TO_FEET,
  NEW_APPROACH_MIN_HEIGHT_FT,
  PHASE_DWELL_TIMES,
  ROLL_ACCELERATION_MIN_SPEED_KTS,
  ROLL_PHASE_SCORES,
  STICKY_PHASE_EXIT_TIMES,
  SUSTAINED_APPROACH_THRESHOLD_MS,
} from '@/constants'
import { ROLL_CERTAIN_SPEED_KTS } from '@/constants/flightPhase'
import type { AircraftObservation } from '../../types/aircraft-timeline'
import type { InterpolatedAircraftState } from '../../types/vatsim'
import {
  advanceStay,
  calledRolling,
  type GroundState,
  isReportedOften,
  isSparseAt,
  type RunwayStay,
  type RunwaySurface,
  reportedClimbFpm,
  runwayLabel,
  type StayFrame,
  withoutStandInSpeed,
} from './runwayStay'
import type { FlightPhase, PhaseDetectionResult, RunwayProximity, SmartSortContext } from './types'

// How long a sustained approach stays on record after it was last seen, so a go-around that
// starts just after the aircraft leaves the approach is still detected.
const GO_AROUND_APPROACH_TTL_MS = 15000

// ============================================================================
// STATE MANAGEMENT
// ============================================================================

/**
 * Per-aircraft stabilization state.
 * Tracks confirmed phase, candidate phase, and timing for state machine.
 */
interface PhaseStabilizationState {
  // Core state machine
  confirmedPhase: FlightPhase
  candidatePhase: FlightPhase
  candidateStartTime: number
  phaseEntryTime: number
  // The phase clock's last reading (see phaseClock)
  lastDisplayTime: number

  // Hysteresis tracking
  distanceState: 'short' | 'long' | 'beyond' // For final approach hysteresis

  // Roll phase tracking
  rollPhaseEntrySpeed: number
  lastPhaseBeforeRoll: FlightPhase | null

  // Approach tracking for go-around
  approachStartTime: number | null
  approachLastSeenTime: number | null
  wasOnSustainedApproach: boolean

  // Whether an approach was seen since the aircraft last taxied or was called Rolling
  approachSeen: boolean
  // The aircraft's time on the runway, null while it is not on one
  stay: RunwayStay | null

  // The runway end named with the confirmed phase, null for a phase that names none
  runway: string | null
  // The runway end it landed on, null until its rollout is shown and again once it flies, takes off or has taxied off
  landedOn: string | null

  // Reported altitudes (ft) of the last GO_AROUND_LOWEST_WINDOW_MS, for a source that reports every few seconds
  altitudes: { timestamp: number; altitudeFt: number }[]
  // The altitude (ft) it last touched down at, null once it has been NEW_APPROACH_MIN_HEIGHT_FT above that
  touchdownFt: number | null
}

/** Map of callsign -> stabilization state */
const stabilizationStates = new Map<string, PhaseStabilizationState>()

/**
 * Get or create stabilization state for an aircraft.
 */
function getOrCreateState(callsign: string, initial: PhaseDetectionResult, now: number): PhaseStabilizationState {
  let state = stabilizationStates.get(callsign)
  if (!state) {
    state = {
      confirmedPhase: initial.phase,
      candidatePhase: initial.phase,
      candidateStartTime: now,
      phaseEntryTime: now,
      lastDisplayTime: now,
      distanceState: 'beyond',
      rollPhaseEntrySpeed: 0,
      lastPhaseBeforeRoll: null,
      approachStartTime: null,
      approachLastSeenTime: null,
      wasOnSustainedApproach: false,
      approachSeen: false,
      stay: null,
      altitudes: [],
      runway: initial.runway,
      landedOn: null,
      touchdownFt: null,
    }
    stabilizationStates.set(callsign, state)
  }
  return state
}

/**
 * The phase clock of an aircraft: its display time, which every dwell, sticky exit and history entry runs on. Live
 * display time steps back a little when the timeline re-anchors; up to DISPLAY_TIME_REGRESSION_TOLERANCE_MS the clock
 * holds at its last reading instead, so no timer restarts. A larger step back is a replay scrubbed back, and one forward
 * by more than DISPLAY_TIME_JUMP_MS a replay sought on or an aircraft unseen for that long: the aircraft's stabilization
 * state is dropped so it starts fresh, and `isRestarted` tells the caller to drop what it keeps for the aircraft too.
 *
 * @param callsign Aircraft callsign
 * @param displayTime The aircraft's displayed instant (ms)
 * @returns The clock reading, and whether the aircraft's state was dropped
 */
export function phaseClock(callsign: string, displayTime: number): { now: number; isRestarted: boolean } {
  const state = stabilizationStates.get(callsign)
  if (!state) return { now: displayTime, isRestarted: false }
  const stepMs = displayTime - state.lastDisplayTime
  if (stepMs < -DISPLAY_TIME_REGRESSION_TOLERANCE_MS || stepMs > DISPLAY_TIME_JUMP_MS) {
    stabilizationStates.delete(callsign)
    return { now: displayTime, isRestarted: true }
  }
  return { now: Math.max(displayTime, state.lastDisplayTime), isRestarted: false }
}

/**
 * The runway end to name with an aircraft's confirmed phase.
 *
 * @param callsign Aircraft callsign
 * @returns The end's ident, or null for a phase that names none and for an aircraft with no state
 */
export function shownRunway(callsign: string): string | null {
  return stabilizationStates.get(callsign)?.runway ?? null
}

/**
 * Whether an aircraft has been shown rolling out since it last flew, took off or taxied off the runway.
 *
 * @param callsign Aircraft callsign
 * @returns True while the end it landed on is kept
 */
export function hasRolledOut(callsign: string): boolean {
  return (stabilizationStates.get(callsign)?.landedOn ?? null) !== null
}

/**
 * Clean up stale stabilization states (aircraft not seen recently).
 */
export function cleanupStabilizationStates(activeCallsigns: Set<string>): void {
  for (const callsign of stabilizationStates.keys()) {
    if (!activeCallsigns.has(callsign)) {
      stabilizationStates.delete(callsign)
    }
  }
}

/** Forget one aircraft's stabilization state. */
export function forgetStabilization(callsign: string): void {
  stabilizationStates.delete(callsign)
}

/**
 * Clear all stabilization states (call when switching airports).
 */
export function clearStabilizationStates(): void {
  stabilizationStates.clear()
}

// ============================================================================
// WINDOW-BASED ACCELERATION
// ============================================================================

/**
 * Compute acceleration from a window of the shown observations ending at the display time.
 * This is much more stable than frame-to-frame acceleration.
 *
 * The window holds the observations of the ACCEL_WINDOW_MS before `displayTime`. When it holds two or more, the
 * oldest and newest of them are the pair measured over, and observations newer than `displayTime` are left out. When
 * it holds fewer than two, the pair is the one the drawn position lies between: the newest observation at or before
 * `displayTime` and the next one after it, if they span at most ACCEL_WINDOW_MAX_SPAN_MS. With no later observation,
 * or a longer span to it, the pair is the two newest observations at or before `displayTime`.
 *
 * Confidence is 1 for a chord spanning at least ACCEL_WINDOW_MS, however many samples it holds: density guards against
 * a noisy short window, and a chord that long is not one. A shorter chord's confidence is its coverage times its
 * observation density. With no observation at or before `displayTime`, or no usable pair, confidence is 0.
 *
 * `dense` is whether coverage times observation density is over 0.5: a dense measurement has enough samples to trust
 * at any speed. One that is not dense but spans at least ACCEL_WINDOW_MS is sparse.
 *
 * @param shown The aircraft's shown observations, oldest first (`getShownObservations`)
 * @param displayTime The displayed instant, in the observations' `observedAt` domain (ms)
 * @returns Acceleration in knots/second, a confidence value (0-1), and whether the measurement is dense
 */
export function computeWindowedAcceleration(
  shown: AircraftObservation[] | undefined,
  displayTime: number,
): {
  acceleration: number
  confidence: number
  dense: boolean
} {
  if (!shown) {
    return { acceleration: 0, confidence: 0, dense: false }
  }

  const chord = accelerationChord(shown, displayTime)
  if (!chord) {
    return { acceleration: 0, confidence: 0, dense: false }
  }

  const { oldest, newest, count } = chord
  const timeDeltaMs = newest.observedAt - oldest.observedAt
  if (timeDeltaMs < 500 || timeDeltaMs > ACCEL_WINDOW_MAX_SPAN_MS) {
    // Need at least 500ms for meaningful acceleration
    return { acceleration: 0, confidence: 0, dense: false }
  }

  const speedDelta = newest.groundspeed - oldest.groundspeed
  const acceleration = (speedDelta / timeDeltaMs) * 1000 // knots/sec

  // A chord spanning the window has confidence 1 and needs no density guard
  const coverage = Math.min(1, timeDeltaMs / ACCEL_WINDOW_MS)
  const observationDensity = Math.min(1, count / 4)
  const densityScore = coverage * observationDensity
  const confidence = timeDeltaMs >= ACCEL_WINDOW_MS ? 1 : densityScore

  return { acceleration, confidence, dense: densityScore > 0.5 }
}

/**
 * The change of speed and the rate of climb of the motion the drawn position is in: over the window when it holds two
 * or more reports (a feed that reports often), else between the two reports the display time lies between, however far
 * apart, since the drawn position lies on the line between them. A pair wholly in the past is motion already over (past
 * the last report of a landing, the finished descent), so it counts as none. Unlike a frame's own rates, these are
 * measured however far apart in data time the frames are.
 *
 * @param shown The aircraft's shown observations, oldest first (`getShownObservations`)
 * @param displayTime The displayed instant, in the observations' `observedAt` domain (ms)
 * @returns Acceleration in knots/second and climb in ft/min, or null without such a pair at least 500 ms apart
 */
export function reportedMotion(
  shown: AircraftObservation[] | undefined,
  displayTime: number,
): { accelerationKtsPerS: number; climbFpm: number } | null {
  if (!shown) return null
  const chord = windowChord(shown, displayTime) ?? straddlingChord(shown, displayTime)
  if (!chord) return null
  const spanMs = chord.newest.observedAt - chord.oldest.observedAt
  // Under 500 ms the change is too small against the noise of the reports
  if (spanMs < 500) return null
  const seconds = spanMs / 1000
  return {
    accelerationKtsPerS: (chord.newest.groundspeed - chord.oldest.groundspeed) / seconds,
    climbFpm: ((chord.newest.altitude - chord.oldest.altitude) * METERS_TO_FEET * 60) / seconds,
  }
}

/** The pair of observations the acceleration is measured over, and how many observations it holds. */
interface AccelerationChord {
  oldest: AircraftObservation
  newest: AircraftObservation
  count: number
}

/**
 * The observations computeWindowedAcceleration measures over: the window's pair, else the pair the drawn position lies
 * between when it spans at most ACCEL_WINDOW_MAX_SPAN_MS, else the two newest at or before `displayTime`. Null when no
 * observation is at or before `displayTime`, or fewer than two are usable.
 */
function accelerationChord(shown: AircraftObservation[], displayTime: number): AccelerationChord | null {
  const inWindow = windowChord(shown, displayTime)
  if (inWindow) return inWindow

  const straddling = straddlingChord(shown, displayTime)
  if (straddling && straddling.newest.observedAt - straddling.oldest.observedAt <= ACCEL_WINDOW_MAX_SPAN_MS) {
    return straddling
  }
  const reached = shown.filter((obs) => obs.observedAt <= displayTime)
  if (reached.length < 2) return null
  return { oldest: reached[reached.length - 2], newest: reached[reached.length - 1], count: 2 }
}

/** The oldest and newest observations in the ACCEL_WINDOW_MS before `displayTime`, or null when it holds under two */
function windowChord(shown: AircraftObservation[], displayTime: number): AccelerationChord | null {
  const windowStart = displayTime - ACCEL_WINDOW_MS
  const inWindow = shown.filter((obs) => obs.observedAt >= windowStart && obs.observedAt <= displayTime)
  if (inWindow.length < 2) return null
  return { oldest: inWindow[0], newest: inWindow[inWindow.length - 1], count: inWindow.length }
}

/** The newest observation at or before `displayTime` and the next one after it, or null when either is missing */
function straddlingChord(shown: AircraftObservation[], displayTime: number): AccelerationChord | null {
  const oldest = shown.findLast((obs) => obs.observedAt <= displayTime)
  const newest = shown.find((obs) => obs.observedAt > displayTime)
  return oldest && newest ? { oldest, newest, count: 2 } : null
}

// ============================================================================
// GO-AROUND DETECTION
// ============================================================================

/**
 * Whether a raw go-around follows a sustained approach that has not ended in a touchdown, near a runway, and climbs.
 */
function isValidGoAround(
  aircraft: InterpolatedAircraftState,
  nearestRunway: RunwayProximity | null,
  state: PhaseStabilizationState,
): boolean {
  if (!state.wasOnSustainedApproach) return false
  if (!nearestRunway || nearestRunway.distanceNm > GO_AROUND_DISTANCE_NM) return false
  const verticalRateFpm = aircraft.verticalRate * METERS_TO_FEET // m/min to ft/min
  return verticalRateFpm >= GO_AROUND_CLIMB_FPM * 0.6 // Allow some margin
}

// ============================================================================
// ROLL PHASE CLASSIFICATION
// ============================================================================

/**
 * Score the measured acceleration for a roll classification: either sign, at or above ROLL_ACCELERATION_MIN_SPEED_KTS.
 */
function scoreRollAcceleration(
  aircraft: InterpolatedAircraftState,
  shown: AircraftObservation[] | undefined,
): { departure: number; landing: number } {
  const { acceleration, confidence } = computeWindowedAcceleration(shown, aircraft.displayTime)
  if (confidence <= 0.5 || aircraft.interpolatedGroundspeed < ROLL_ACCELERATION_MIN_SPEED_KTS) {
    return { departure: 0, landing: 0 }
  }
  if (acceleration > ACCELERATION_HYSTERESIS.accelerating.exit) {
    return { departure: ROLL_PHASE_SCORES.acceleratingPositive, landing: 0 }
  }
  if (acceleration >= ACCELERATION_HYSTERESIS.decelerating.exit) return { departure: 0, landing: 0 }
  return { departure: 0, landing: ROLL_PHASE_SCORES.acceleratingNegative }
}

/**
 * Classify roll phase using multiple signals.
 * More robust than relying solely on noisy acceleration.
 */
function classifyRollPhase(
  aircraft: InterpolatedAircraftState,
  shown: AircraftObservation[] | undefined,
  state: PhaseStabilizationState,
  context: SmartSortContext,
): 'departure_roll' | 'landing_roll' | 'ambiguous' {
  let departureScore = 0
  let landingScore = 0

  // 1. Windowed acceleration (primary signal, scored only where it can be a roll's)
  const accelerationScore = scoreRollAcceleration(aircraft, shown)
  departureScore += accelerationScore.departure
  landingScore += accelerationScore.landing

  // 2. Speed trajectory since entering runway
  if (state.rollPhaseEntrySpeed > 0) {
    const speedDelta = aircraft.interpolatedGroundspeed - state.rollPhaseEntrySpeed
    if (speedDelta > 15) departureScore += ROLL_PHASE_SCORES.speedGained15Plus
    if (speedDelta < -15) landingScore += ROLL_PHASE_SCORES.speedLost15Plus
  }

  // 3. Current speed (contextual hint)
  const speed = aircraft.interpolatedGroundspeed
  if (speed > 100) departureScore += ROLL_PHASE_SCORES.highSpeed100Plus
  if (speed > 30 && speed < 80) landingScore += ROLL_PHASE_SCORES.midSpeed30to80

  // 4. What phase were we before entering the runway?
  const prevPhase = state.lastPhaseBeforeRoll
  if (prevPhase === 'lined_up') departureScore += ROLL_PHASE_SCORES.wasLinedUp
  if (prevPhase === 'short_final') landingScore += ROLL_PHASE_SCORES.wasShortFinal
  if (prevPhase === 'long_final') landingScore += ROLL_PHASE_SCORES.wasLongFinal

  // 5. Flight plan (if available)
  const icao = context.icao.toUpperCase()
  if (aircraft.departure?.toUpperCase() === icao) departureScore += ROLL_PHASE_SCORES.flightPlanDeparture
  if (aircraft.arrival?.toUpperCase() === icao) landingScore += ROLL_PHASE_SCORES.flightPlanArrival

  // Require clear winner
  const margin = ROLL_PHASE_SCORES.decisionMargin
  if (departureScore > landingScore + margin) return 'departure_roll'
  if (landingScore > departureScore + margin) return 'landing_roll'
  return 'ambiguous'
}

// ============================================================================
// HYSTERESIS HELPERS
// ============================================================================

/**
 * Apply hysteresis to distance state for final approach phases.
 * Prevents oscillation between short_final and long_final at the 2nm boundary.
 */
function updateDistanceState(
  currentState: 'short' | 'long' | 'beyond',
  distanceNm: number | null,
): 'short' | 'long' | 'beyond' {
  if (distanceNm === null) return 'beyond'

  const { shortFinal, longFinal } = DISTANCE_HYSTERESIS

  if (currentState === 'short') {
    // Stay in short until distance exceeds exit threshold
    if (distanceNm > shortFinal.exit) {
      // Check if we're still in long final range
      if (distanceNm < longFinal.exit) return 'long'
      return 'beyond'
    }
    return 'short'
  }

  if (currentState === 'long') {
    // Can transition to short if below entry threshold
    if (distanceNm < shortFinal.enter) return 'short'
    // Stay in long until distance exceeds exit threshold
    if (distanceNm > longFinal.exit) return 'beyond'
    return 'long'
  }

  // Beyond - check entry thresholds
  if (distanceNm < shortFinal.enter) return 'short'
  if (distanceNm < longFinal.enter) return 'long'
  return 'beyond'
}

// ============================================================================
// APPROACH TRACKING
// ============================================================================

/**
 * Track the reported altitudes and the touchdown of an aircraft whose source reports every few seconds. A touchdown ends
 * the sustained approach: a climb from it is a takeoff and not a go-around.
 */
function trackHeight(state: PhaseStabilizationState, altitudeFt: number, now: number, isOnGround: boolean): void {
  const recent = state.altitudes.filter((entry) => now - entry.timestamp <= GO_AROUND_LOWEST_WINDOW_MS)
  state.altitudes = [...recent, { timestamp: now, altitudeFt }]
  if (!isOnGround) return
  state.touchdownFt = altitudeFt
  endSustainedApproach(state)
}

/** Forget the touchdown once the aircraft is NEW_APPROACH_MIN_HEIGHT_FT over it, whichever source reports it by then */
function clearTouchdownByHeight(state: PhaseStabilizationState, altitudeFt: number): void {
  if (state.touchdownFt === null) return
  if (altitudeFt - state.touchdownFt >= NEW_APPROACH_MIN_HEIGHT_FT) state.touchdownFt = null
}

/** Whether the newest tracked altitude is GO_AROUND_MIN_GAIN_FT or more over the lowest one */
function hasGainedHeight({ altitudes }: PhaseStabilizationState): boolean {
  const newest = altitudes.at(-1)
  if (newest === undefined) return false
  return newest.altitudeFt - Math.min(...altitudes.map((entry) => entry.altitudeFt)) >= GO_AROUND_MIN_GAIN_FT
}

function isFinalPhase(phase: FlightPhase): boolean {
  return phase === 'short_final' || phase === 'long_final'
}

/**
 * Update approach tracking state for go-around detection. A final read after a touchdown is a hover or a skip, not a new
 * approach.
 */
function updateApproachTracking(state: PhaseStabilizationState, rawPhase: FlightPhase, now: number): void {
  const isOnApproach = isFinalPhase(rawPhase) && state.touchdownFt === null

  if (isOnApproach) {
    state.approachSeen = true
    if (state.approachStartTime === null) {
      state.approachStartTime = now
    }
    state.approachLastSeenTime = now
    if (now - state.approachStartTime >= SUSTAINED_APPROACH_THRESHOLD_MS) {
      state.wasOnSustainedApproach = true
    }
    return
  }

  // Off approach - keep wasOnSustainedApproach true for a short window after the approach
  // was last seen, to catch go-arounds that happen just after touch-and-go
  if (state.approachLastSeenTime !== null && now - state.approachLastSeenTime > GO_AROUND_APPROACH_TTL_MS) {
    endSustainedApproach(state)
  }
}

/** Forget the sustained approach. */
function endSustainedApproach(state: PhaseStabilizationState): void {
  state.wasOnSustainedApproach = false
  state.approachStartTime = null
  state.approachLastSeenTime = null
}

/** Whether a phase is a roll on the runway, landing or departure */
export function isRollPhase(phase: FlightPhase): boolean {
  return phase === 'departure_roll' || phase === 'landing_roll'
}

/**
 * Track roll phase entry for speed comparison.
 */
function updateRollTracking(
  state: PhaseStabilizationState,
  currentPhase: FlightPhase,
  newPhase: FlightPhase,
  speed: number,
): void {
  if (isRollPhase(newPhase) && !isRollPhase(currentPhase)) {
    state.rollPhaseEntrySpeed = speed
    state.lastPhaseBeforeRoll = currentPhase
  }
}

/**
 * Keep a confirmed landing roll against raw phases that would end it early. Slowing below roll speed on the runway
 * it is still rolling out, not lined up, at any speed. It does not drop to a taxi phase while still moving fast, which
 * prevents a premature exit due to GPS position noise at the runway edge.
 */
function holdLandingRoll(confirmedPhase: FlightPhase, rawPhase: FlightPhase, groundspeedKts: number): FlightPhase {
  if (confirmedPhase !== 'landing_roll') return rawPhase
  if (rawPhase === 'lined_up') return 'landing_roll'
  const isTaxiPhase = rawPhase === 'active_taxi' || rawPhase === 'stopped_taxi' || rawPhase === 'holding_short'
  return isTaxiPhase && groundspeedKts > LANDING_ROLL_MIN_EXIT_SPEED_KTS ? 'landing_roll' : rawPhase
}

// ============================================================================
// STAGES OF ONE STABILIZATION
// ============================================================================

/** What one frame hands the roll classification and the go-around check */
interface StabilizationFrame {
  aircraft: InterpolatedAircraftState
  context: SmartSortContext
  shown: AircraftObservation[] | undefined
  nearestRunway: RunwayProximity | null
}

/**
 * The phase a raw roll phase stands for after multi-signal classification: the classifier's answer when it has one,
 * else the confirmed roll phase, else the raw answer. Any other raw phase is returned as it is.
 */
function resolveRollPhase(
  rawPhase: FlightPhase,
  frame: StabilizationFrame,
  state: PhaseStabilizationState,
): FlightPhase {
  if (!isRollPhase(rawPhase)) return rawPhase
  const rollClass = classifyRollPhase(frame.aircraft, frame.shown, state, frame.context)
  if (rollClass !== 'ambiguous') return rollClass
  return isRollPhase(state.confirmedPhase) ? state.confirmedPhase : rawPhase
}

/**
 * Apply distance hysteresis to the final approach phases: a final reads short_final or long_final as the hysteresis
 * says, and beyond both keeps the phase it has (handled by dwell times).
 */
function applyFinalDistance(phase: FlightPhase, distanceState: PhaseStabilizationState['distanceState']): FlightPhase {
  if (phase !== 'short_final' && phase !== 'long_final') return phase
  if (distanceState === 'short') return 'short_final'
  return distanceState === 'long' ? 'long_final' : phase
}

/** A go-around, which only an airborne aircraft reads, that no sustained approach led to is a normal departure */
function resolveGoAround(phase: FlightPhase, frame: StabilizationFrame, state: PhaseStabilizationState): FlightPhase {
  if (phase !== 'go_around') return phase
  return isValidGoAround(frame.aircraft, frame.nearestRunway, state) ? phase : 'departing_climb'
}

/**
 * Whether an aircraft over the runway is on the ground. The source's own contact or ground flag answers first. A climb
 * counts only while vNAS has not decided contact, or where the ground is read from the height alone (VATSIM).
 */
function readGround(aircraft: InterpolatedAircraftState, surface: RunwaySurface, reportedFpm: number): GroundState {
  const height = aircraft.heightAboveGround
  if (height != null) {
    if (surface.onGround) return 'yes'
    return height <= DROP_CONTACT_MAX_HEIGHT_METERS && reportedFpm <= CLIMBING_THRESHOLD_FPM ? 'maybe' : 'no'
  }
  if (!surface.onGround) return 'no'
  if (aircraft.isOnGround != null) return 'yes'
  const climbFpm = Math.max(aircraft.verticalRate * METERS_TO_FEET, reportedFpm)
  return climbFpm > CLIMBING_THRESHOLD_FPM ? 'no' : 'yes'
}

/** The speed of an aircraft on the runway, its change and whether it is on the ground, from what is drawn and shown */
function readMotion(
  aircraft: InterpolatedAircraftState,
  shown: AircraftObservation[],
  surface: RunwaySurface,
): Pick<StayFrame, 'speedKts' | 'acceleration' | 'hasReportedSpeed' | 'ground'> {
  const reports = withoutStandInSpeed(shown)
  const first = reports[0]
  // Held at its first report until the display reaches it, a moving aircraft is drawn standing
  const isHeld = first !== undefined && aircraft.displayTime < first.observedAt
  const measuredAt = isHeld ? first.observedAt : aircraft.displayTime
  const { acceleration, confidence, dense } = computeWindowedAcceleration(reports, measuredAt)
  return {
    speedKts: isHeld ? first.groundspeed : aircraft.interpolatedGroundspeed,
    acceleration:
      confidence > 0 ? { ktsPerS: acceleration, isMeasured: dense || isSparseAt(reports, measuredAt) } : null,
    hasReportedSpeed: shown.length >= 2,
    ground: readGround(aircraft, surface, reportedClimbFpm(reports, measuredAt)),
  }
}

/** What this frame tells of the aircraft's stay, or null when it is not on a runway */
function readStayFrame(
  { aircraft, context, shown }: StabilizationFrame,
  surface: RunwaySurface | null,
  approachSeen: boolean,
): StayFrame | null {
  if (surface === null) return null
  const icao = context.icao.toUpperCase()
  return {
    ...readMotion(aircraft, shown ?? [], surface),
    aligned: surface.aligned,
    approachSeen,
    departsOnly: aircraft.departure?.toUpperCase() === icao && aircraft.arrival?.toUpperCase() !== icao,
  }
}

/**
 * Advances the aircraft's stay by one frame and returns the label it gives, or null where it gives none: off the
 * runway, not aligned with it, or under a source that reports only every 15 s.
 */
function resolveStayPhase(
  state: PhaseStabilizationState,
  frame: StabilizationFrame,
  surface: RunwaySurface | null,
  isFirstSeen: boolean,
): FlightPhase | null {
  const stayFrame = readStayFrame(frame, surface, state.approachSeen)
  state.stay = advanceStay(state.stay, stayFrame, isFirstSeen)
  if (!isReportedOften(frame.shown, frame.aircraft.displayTime)) return null
  if (!stayFrame?.aligned || state.stay === null) return null
  const phase = runwayLabel(state.stay, stayFrame)
  if (isFirstSeen) {
    state.confirmedPhase = phase
    state.candidatePhase = phase
  }
  return phase
}

/** The phase of an aircraft no stay labels, from the raw phase through each stage that may replace it */
function resolveWithoutStay(
  rawPhase: FlightPhase,
  frame: StabilizationFrame,
  state: PhaseStabilizationState,
): FlightPhase {
  // A takeoff that skips or lifts off after a touch and go is not back on final
  const isSkipping = state.touchdownFt !== null && isFinalPhase(rawPhase)
  if (isSkipping && isRollPhase(state.confirmedPhase)) return state.confirmedPhase
  const rolled = resolveRollPhase(rawPhase, frame, state)
  const distanced = applyFinalDistance(rolled, state.distanceState)
  const checked = resolveGoAround(distanced, frame, state)
  return holdLandingRoll(state.confirmedPhase, checked, frame.aircraft.interpolatedGroundspeed)
}

const TAXI_PHASES: ReadonlySet<FlightPhase> = new Set(['active_taxi', 'stopped_taxi', 'holding_short', 'pushback'])

/**
 * Whether the aircraft is shown Rolling and a takeoff has begun. While what it was first seen doing is not settled (see
 * `readGround`), it may still turn out to have landed, whatever it is shown as.
 */
function hasBegunTakeoff(state: PhaseStabilizationState, stayPhase: FlightPhase | null): boolean {
  if (stayPhase !== 'departure_roll' || state.confirmedPhase !== 'departure_roll') return false
  return state.stay !== null && state.stay.firstSeen === null
}

/**
 * Keep the evidence of a landing for a bounce, and forget it once the aircraft is shown taking off again, or on the
 * ground off the runway.
 */
function updateLandingEvidence(
  state: PhaseStabilizationState,
  stayPhase: FlightPhase | null,
  surface: RunwaySurface | null,
): void {
  if (state.stay?.landed) state.approachSeen = true
  if (state.stay && hasBegunTakeoff(state, stayPhase)) {
    state.stay = calledRolling(state.stay)
    state.approachSeen = false
  }
  if (surface === null && TAXI_PHASES.has(state.confirmedPhase)) state.approachSeen = false
}

/** Whether the confirmed phase is sticky and was entered too recently to be left */
function isHeldSticky(state: PhaseStabilizationState, now: number): boolean {
  const stickyExitTime = STICKY_PHASE_EXIT_TIMES[state.confirmedPhase]
  return !!stickyExitTime && now - state.phaseEntryTime < stickyExitTime
}

/**
 * The state machine: a phase that stays the candidate for its dwell time is confirmed, unless a sticky confirmed phase
 * still holds or `isProven` is false, when the label shown stays. Returns the confirmed phase.
 */
function applyDwell(state: PhaseStabilizationState, phase: FlightPhase, now: number, isProven: boolean): FlightPhase {
  if (phase !== state.candidatePhase) {
    state.candidatePhase = phase
    state.candidateStartTime = now
  } else if (now - state.candidateStartTime >= PHASE_DWELL_TIMES[phase]) {
    if (phase !== state.confirmedPhase && isProven && !isHeldSticky(state, now)) {
      state.confirmedPhase = phase
      state.phaseEntryTime = now
    }
  }
  return state.confirmedPhase
}

/** Names a rollout after the end it landed on, which it keeps when it turns around to backtrack or hover-taxi back */
function nameLanding(state: PhaseStabilizationState, end: string | null): void {
  state.landedOn ??= end
  state.runway = state.landedOn
}

const FLYING_PHASES: ReadonlySet<FlightPhase> = new Set(['departing_climb', 'go_around', 'short_final', 'long_final'])

/**
 * Forgets the end landed on once the aircraft flies again, has taxied off the runway, or is shown taking off. A roll it
 * is shown Rolling in at a speed a taxi has too, as a backtrack from VATSIM, is no takeoff.
 */
function forgetLandedEnd(state: PhaseStabilizationState, surface: RunwaySurface | null, speedKts: number): void {
  const phase = state.confirmedPhase
  const isTakingOff = phase === 'departure_roll' && speedKts >= ROLL_CERTAIN_SPEED_KTS
  const hasTaxiedOff = surface === null && TAXI_PHASES.has(phase)
  if (isTakingOff || hasTaxiedOff || FLYING_PHASES.has(phase)) state.landedOn = null
}

/**
 * Keeps the runway named with the confirmed phase: while another phase waits out its dwell, the name stays with the one
 * shown. A roll shown on keeps its name through a frame that has none.
 */
function updateRunway(
  state: PhaseStabilizationState,
  before: FlightPhase,
  phase: FlightPhase,
  end: string | null,
): void {
  if (phase !== state.confirmedPhase) return
  if (phase === 'landing_roll' && (state.stay?.landed || state.landedOn !== null)) {
    nameLanding(state, end)
    return
  }
  const isNamelessInRoll = end === null && phase === before && isRollPhase(phase)
  if (!isNamelessInRoll) state.runway = end
}

// ============================================================================
// MAIN STABILIZATION FUNCTION
// ============================================================================

/**
 * Stabilize a flight phase detection result.
 *
 * Takes raw detection and applies:
 * 1. State machine with dwell times
 * 2. The runway stay's label, or the multi-signal roll classification
 * 3. Go-around check
 *
 * @param callsign Aircraft callsign
 * @param rawResult Raw detection result from detectRawFlightPhase
 * @param aircraft Current interpolated aircraft state; its `displayTime` is the clock for every timer and window
 * @param context Smart sort context (airport info, runways)
 * @param shown The aircraft's shown observations its speed is measured over (`getShownObservations`)
 * @param nearestRunway Nearest runway proximity info
 * @returns Stabilized phase
 */
export function stabilizePhase(
  callsign: string,
  rawResult: PhaseDetectionResult & { runwaySurface: RunwaySurface | null },
  aircraft: InterpolatedAircraftState,
  context: SmartSortContext,
  shown: AircraftObservation[] | undefined,
  nearestRunway: RunwayProximity | null,
): FlightPhase {
  // Dwell, sticky exits and approach tracking run on the phase clock (the displayed instant), not the wall clock
  const { now } = phaseClock(callsign, aircraft.displayTime)
  const rawPhase = rawResult.phase
  const isFirstSeen = !stabilizationStates.has(callsign)
  const state = getOrCreateState(callsign, rawResult, now)
  state.lastDisplayTime = now

  const reportsOften = isReportedOften(shown, aircraft.displayTime)
  const altitudeFt = aircraft.reportedAltitude * METERS_TO_FEET
  if (reportsOften) trackHeight(state, altitudeFt, now, rawResult.runwaySurface?.onGround ?? false)
  clearTouchdownByHeight(state, altitudeFt)

  // Update approach tracking for go-around detection
  updateApproachTracking(state, rawPhase, now)

  // Update distance state with hysteresis (for final approach phases)
  state.distanceState = updateDistanceState(state.distanceState, rawResult.runwayDistance)

  const frame = { aircraft, context, shown, nearestRunway }
  const stayPhase = resolveStayPhase(state, frame, rawResult.runwaySurface, isFirstSeen)
  const phase = stayPhase ?? resolveWithoutStay(rawPhase, frame, state)

  // Track roll entry before updating phase
  updateRollTracking(state, state.confirmedPhase, phase, aircraft.interpolatedGroundspeed)

  // A source that reports every 15 s cannot show the height gained in time, so its go-around needs no such proof
  const isProven = phase !== 'go_around' || !reportsOften || hasGainedHeight(state)
  const before = state.confirmedPhase
  const confirmed = applyDwell(state, phase, now, isProven)
  updateRunway(state, before, phase, rawResult.runway)
  updateLandingEvidence(state, stayPhase, rawResult.runwaySurface)
  forgetLandedEnd(state, rawResult.runwaySurface, aircraft.interpolatedGroundspeed)
  return confirmed
}
