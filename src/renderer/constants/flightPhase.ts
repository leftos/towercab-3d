/**
 * Flight Phase Detection Constants
 *
 * Thresholds, hysteresis values, and dwell times for stable phase detection.
 * These values are tuned to prevent oscillation with 1Hz vNAS updates.
 */

import type { FlightPhase } from '../utils/aircraft/types'

// ============================================================================
// DISTANCE THRESHOLDS (nautical miles unless noted)
// ============================================================================

/** Short final approach distance - within this range = short_final */
export const SHORT_FINAL_NM = 2

/** Long final approach distance - within this range = long_final */
export const LONG_FINAL_NM = 6

/** Pattern airspace distance from airport */
export const PATTERN_DISTANCE_NM = 5

/** Maximum distance for go-around detection */
export const GO_AROUND_DISTANCE_NM = 3

// ============================================================================
// ALTITUDE THRESHOLDS (feet)
// ============================================================================

/**
 * Ground altitude threshold (feet AGL).
 * 100ft AGL accounts for GPS inaccuracy while avoiding false positives from low pattern work.
 * Note: AGL is calculated from airport elevation, not actual terrain.
 */
export const GROUND_ALTITUDE_AGL_FT = 100

/** Typical traffic pattern altitude ceiling */
export const PATTERN_ALTITUDE_FT = 2000

// ============================================================================
// SPEED THRESHOLDS (knots)
// ============================================================================

/** Pushback maximum speed - pushback is typically 2-5 kts */
export const PUSHBACK_MAX_SPEED_KTS = 8

/** Pushback minimum speed: below it the track defaults to the heading, so a standing aircraft is not pushing back */
export const PUSHBACK_MIN_SPEED_KTS = 0.5

/** Below this speed = truly stopped (accounts for GPS jitter) */
export const STOPPED_SPEED_KTS = 2

/**
 * Below this speed an aircraft aligned on the runway reads lined up to the raw detector, not a takeoff roll; a
 * confirmed landing roll keeps rolling out below it until the aircraft turns off or taxis.
 */
export const ROLL_MIN_SPEED_KTS = 15

/** The speed from which an aircraft shown rolling out and not touched down reads Short final again (kt) */
export const SHORT_FINAL_AGAIN_MIN_SPEED_KTS = 25

/**
 * Drawn groundspeed at or above which the measured acceleration of a source that reports every 15 s scores a roll,
 * either sign: no aircraft taxis this fast, so a change of speed above it is a takeoff or landing roll.
 */
export const ROLL_ACCELERATION_MIN_SPEED_KTS = 40

/**
 * Speed (kt) at or above which an aircraft on the runway with no evidence of a landing is taking off. Measured: no
 * line-up of a 71-minute vNAS recording came onto the runway faster than 26 kt.
 */
export const ROLL_CERTAIN_SPEED_KTS = 40

/**
 * Acceleration (kt/s) over which an aircraft on the runway at ROLL_MIN_SPEED_KTS or more takes off, for a source that
 * reports every few seconds. An estimate over the speed noise: 1 kt of noise in each of two reports 3 s apart spreads
 * the reading by about 0.5 kt/s, and a false Rolling holds for about 20 s.
 */
export const ROLL_MIN_ACCELERATION_KTS_PER_S = 1

/**
 * Speed (kt) a landed aircraft must gain over its lowest since the landing before it reads as taking off again.
 * Measured: the largest false rise in the rollouts of a 71-minute vNAS recording was 18 kt.
 */
export const LANDED_ROLL_MIN_GAIN_KTS = 20

/**
 * Spacing of reports (ms) from which one pair of them is enough to tell an acceleration: the 4 s window never holds
 * the four a denser source is averaged over. An estimate, under RealTraffic's default 3 s poll.
 */
export const SPARSE_REPORT_SPACING_MS = 2000

/** Speed (kt) over which a landing roll is not left for a taxi phase, and an aircraft off the runway's line not taxiing */
export const LANDING_ROLL_MIN_EXIT_SPEED_KTS = 35

/**
 * Change of speed (kt/s) from an aircraft's first report to its second over which the first speed was a stand-in. An
 * estimate, above the 6.3 kt/s of the hardest slowing measured in a 71-minute vNAS recording.
 */
export const FIRST_REPORT_MAX_STEP_KTS_PER_S = 10

/**
 * Drawn height above the field (feet) under which an aircraft already shown rolling is still on the runway while it
 * climbs away, for a source that reports no ground contact (VATSIM).
 */
export const TOUCHDOWN_AGL_FT = 10

/**
 * Rate of descent (ft/min) under which an aircraft low over the runway counts as running level when its source reports
 * no ground contact (VATSIM). Over the 15 s between two reports it is 15 ft, under the 5 m at which the departure blend
 * already draws the aircraft on the ground, so a line down to a correct ground report is either steeper than this or
 * already drawn there.
 */
export const LEVEL_TOUCHDOWN_MAX_DESCENT_FPM = 60

// ============================================================================
// TAKEOFF AND REJECTED TAKEOFF (utils/aircraft/takeoffMotion.ts)
// ============================================================================

/** How far back from the drawn moment the change of speed is measured (ms): vNAS's own speed covers the last 3 s */
export const SPEED_TREND_BEHIND_MS = 3000

/** How far ahead of the drawn moment it reads reports (ms): a rejected takeoff is told 1 to 2 s sooner by them */
export const SPEED_TREND_AHEAD_MS = 2000

/** Shortest time between the two ends of that window (ms): a 2 s feed's spacing, less the jitter of its times */
export const SPEED_TREND_MIN_SPAN_MS = 1900

/** Spacing (ms) over which a pair of reports is sparse: it is judged by the speed it changes, with no hold */
export const SPARSE_PAIR_MIN_MS = 5000

/** Gain (kt/s) that begins a takeoff once held. Over the speed noise of vNAS, and over most taxiing. */
export const TAKEOFF_MIN_GAIN_KTS_PER_S = 2

/** Seconds the gain of a takeoff, or the slowing of a rejected one, must hold. At 1 s noise alone told rejections. */
export const TAKEOFF_HOLD_SECONDS = 2

/** Speed (kt) a sparse pair must gain to begin a takeoff, or lose to reject one */
export const SPARSE_PAIR_MIN_CHANGE_KTS = 15

/** Change of speed (kt/s) a sparse pair must show as well, either way */
export const SPARSE_PAIR_MIN_KTS_PER_S = 1

/**
 * Speed (kt) from which an aircraft takes off where no runway is known, and from which a takeoff can be rejected.
 * Measured: the fastest taxi of a 71-minute vNAS recording reached 58 kt.
 */
export const TAKEOFF_CERTAIN_SPEED_KTS = 60

/** Seconds after a touchdown before a new takeoff can begin: the speed vNAS gives still jumps at the touchdown */
export const TAKEOFF_AFTER_TOUCHDOWN_SECONDS = 3

/** Gain (kt/s) under which a takeoff has stalled. An estimate. */
export const TAKEOFF_STALLED_KTS_PER_S = 0.5

/** Seconds stalled after which a takeoff under ROLL_CERTAIN_SPEED_KTS is over: it was a false start */
export const TAKEOFF_STALLED_SLOW_SECONDS = 2

/** Seconds stalled after which a faster one is over. An estimate, longer than the noise of a real roll. */
export const TAKEOFF_STALLED_FAST_SECONDS = 10

/** Seconds stalled after which a takeoff measured by sparse pairs is over: it outlasts one flat pair of 15 s reports */
export const TAKEOFF_STALLED_SPARSE_SECONDS = 20

/**
 * Seconds without ground contact after which a takeoff is over: it has lifted off. An estimate, longer than any flicker
 * of a source's ground flag and shorter than a circuit, whose landing is then one like any other.
 */
export const TAKEOFF_LIFTOFF_SECONDS = 30

/** Slowing (kt/s) that rejects a takeoff once held */
export const REJECTED_TAKEOFF_MIN_SLOWING_KTS_PER_S = 1.5

/** Speed (kt) under the highest report of the takeoff that the newest must be as well, so that one dip tells nothing */
export const REJECTED_TAKEOFF_MIN_LOSS_KTS = 5

/** Speed (kt) under which a rejected takeoff is over, so that a new one can begin: a taxi off the runway */
export const REJECTED_TAKEOFF_END_KTS = 25

/**
 * How far past the edge of a runway's width an aircraft still takes off from it (ft). An estimate, half the 150 ft from
 * the line at which a small field's parallel taxiway runs.
 */
export const TAKEOFF_RUNWAY_MARGIN_FT = 75

/**
 * Distance (NM) from every runway end of the selected airport past which an aircraft on none of its runways is not at
 * that airport: on the ground of even the widest airport, some runway end is nearer than this.
 */
export const TAKEOFF_AIRPORT_RANGE_NM = 2.5

// ============================================================================
// ALIGNMENT THRESHOLDS (degrees)
// ============================================================================

/** Runway alignment tolerance - generous for wind correction/crab angle */
export const RUNWAY_ALIGNMENT_DEG = 25

// ============================================================================
// PROXIMITY THRESHOLDS (feet)
// ============================================================================

/** Distance from runway threshold to be considered "holding short" */
export const HOLDING_SHORT_DISTANCE_FT = 500

/** Runway width buffer for on-runway detection */
export const RUNWAY_WIDTH_BUFFER_FT = 150

/** How far past a runway's pavement at each end an aircraft aligned with it still counts as on it */
export const RUNWAY_END_MARGIN_FT = 200

/** Ends of a runway closer together than this are one point: they draw no line and hold no surface */
export const RUNWAY_MIN_LINE_FT = 100

// ============================================================================
// VERTICAL RATE THRESHOLDS (feet per minute)
// ============================================================================

/**
 * Descent rate threshold. Typical approach is 500-700fpm, landing flare is 100-200fpm.
 * Use -200fpm to avoid false positives from level flight altitude corrections (±50fpm).
 */
export const DESCENDING_THRESHOLD_FPM = -200

/** Climbing threshold */
export const CLIMBING_THRESHOLD_FPM = 200

/** Go-around detection - must be climbing aggressively */
export const GO_AROUND_CLIMB_FPM = 500

// ============================================================================
// HYSTERESIS THRESHOLDS
// Separate enter/exit values to prevent oscillation at boundaries.
// "enter" = threshold to enter the state, "exit" = threshold to leave it.
// ============================================================================

/** Distance hysteresis for approach phases (nautical miles) */
export const DISTANCE_HYSTERESIS = {
  /** Short final: enter at 2.0nm, stay until 2.4nm */
  shortFinal: { enter: 2.0, exit: 2.4 },
  /** Long final: enter at 6.0nm, stay until 6.5nm */
  longFinal: { enter: 6.0, exit: 6.5 },
} as const

/** Acceleration hysteresis (knots per second): a measured acceleration scores a roll beyond these */
export const ACCELERATION_HYSTERESIS = {
  /** Accelerating above 0.3 kts/s */
  accelerating: { exit: 0.3 },
  /** Decelerating below -0.3 kts/s */
  decelerating: { exit: -0.3 },
} as const

// ============================================================================
// DWELL TIMES
// Minimum time a phase must persist before confirming transition (milliseconds).
// Prevents rapid oscillation between phases.
// ============================================================================

/**
 * Dwell times per phase (milliseconds).
 * A phase must be detected for this long before it becomes the confirmed phase.
 */
export const PHASE_DWELL_TIMES: Record<FlightPhase, number> = {
  // Critical phases - fast confirmation (500-1000ms)
  short_final: 500, // Need to see this quickly
  go_around: 1000, // Urgent but avoid false positives
  departure_roll: 800, // Important for sequencing
  landing_roll: 800,

  // High priority phases (1000-1500ms)
  long_final: 1000,
  lined_up: 1000,
  holding_short: 1500,

  // Medium priority phases (1500-2500ms)
  active_taxi: 2000,
  pattern: 2000,
  pushback: 1500,

  // Low priority phases (2000-3000ms)
  stopped_taxi: 2500,
  departing_climb: 2000,
  distant_arrival: 2500,

  // Fallback
  unknown: 500,
}

/**
 * Sticky phase exit times (milliseconds).
 * Once entered, these phases require a longer dwell time before exiting.
 * This prevents accidental exit due to momentary data noise.
 */
export const STICKY_PHASE_EXIT_TIMES: Partial<Record<FlightPhase, number>> = {
  landing_roll: 5000, // Stay in landing_roll 5s minimum
  holding_short: 3000, // Stay in holding_short 3s minimum
  departure_roll: 3000, // Stay in departure_roll 3s minimum
}

/**
 * Largest step back of an aircraft's display time (milliseconds) that the phase clock reads as live jitter rather than
 * a replay scrubbed back. Live display time is anchored on the timeline's oldest observation and steps by the change in
 * receive lag (receivedAt - observedAt) when that observation is pruned: under about 1 s for VATSIM (the 1 s poll plus
 * the fetch; the motion harness models 0.4-1.4 s), none for vNAS, whose observedAt is its receive time. A step back
 * within it holds the phase clock where it was; a larger one restarts the aircraft's phase state and history.
 */
export const DISPLAY_TIME_REGRESSION_TOLERANCE_MS = 5000

/**
 * Step forward of an aircraft's display time (milliseconds) between two readings over which it starts afresh, as after
 * a replay sought on. An estimate, longer than any feed's spacing (VATSIM's 15 s).
 */
export const DISPLAY_TIME_JUMP_MS = 30000

// ============================================================================
// TIME WINDOWS
// ============================================================================

/** Window size for computing windowed acceleration (milliseconds) */
export const ACCEL_WINDOW_MS = 4000

/**
 * Longest span of the acceleration chord when the ACCEL_WINDOW_MS window holds fewer than two observations at or
 * before the display time (milliseconds): the pair the drawn position lies between, the newest observation at or
 * before the display time to the next one after it, or, when there is no later observation within this span, the two
 * newest at or before the display time. Two VATSIM samples, 15 s apart, fit.
 */
export const ACCEL_WINDOW_MAX_SPAN_MS = 20000

/**
 * Height (ft) an aircraft must have gained over its lowest of GO_AROUND_LOWEST_WINDOW_MS before it goes around, for a
 * source that reports every few seconds. An estimate: a gust or a glidepath correction on final gains less.
 */
export const GO_AROUND_MIN_GAIN_FT = 100

/** How far back the lowest height of a go-around is looked for (milliseconds). An estimate. */
export const GO_AROUND_LOWEST_WINDOW_MS = 30000

/**
 * Height (ft) over the place an aircraft touched down that it must reach before it can be on an approach again. An
 * estimate, above a hover or a skip and under a circuit.
 */
export const NEW_APPROACH_MIN_HEIGHT_FT = 200

/** Sustained approach threshold before go-around is possible (milliseconds) */
export const SUSTAINED_APPROACH_THRESHOLD_MS = 8000

// ============================================================================
// ROLL PHASE CLASSIFICATION SCORES
// Used for multi-signal departure/landing roll detection.
// ============================================================================

export const ROLL_PHASE_SCORES = {
  // Acceleration signals
  acceleratingPositive: 30,
  acceleratingNegative: 30,

  // Speed trajectory signals
  speedGained15Plus: 25,
  speedLost15Plus: 25,

  // Current speed signals
  highSpeed100Plus: 15,
  midSpeed30to80: 10,

  // Previous phase signals
  wasLinedUp: 30,
  wasShortFinal: 35,
  wasLongFinal: 25,

  // Flight plan signals
  flightPlanDeparture: 20,
  flightPlanArrival: 20,

  // Margin required for clear winner
  decisionMargin: 15,
} as const

// ============================================================================
// CONVERSION FACTORS
// ============================================================================

/** Meters to feet */
export const METERS_TO_FEET = 3.28084

/** Feet to meters */
export const FEET_TO_METERS = 0.3048
