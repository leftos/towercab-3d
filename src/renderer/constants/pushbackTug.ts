/**
 * Figures of the pushback tug: what counts as a push, and how long each phase of the tug lasts.
 *
 * The speeds a backward step lies between are PUSHBACK_MIN_SPEED_KTS and PUSHBACK_MAX_SPEED_KTS.
 */

/** What a source's steps must add up to before a push begins */
export const PUSH_START = {
  vnas: { distanceM: 1, windowMs: 10_000, stepsInARow: 1, needsTrueHeading: false },
  realtraffic: { distanceM: 10, windowMs: 20_000, stepsInARow: 3, needsTrueHeading: true },
} as const

/** Longest step between two samples that says anything about how the aircraft moved */
export const PUSH_MAX_STEP_MS = 10_000

/** A push ends at its last backward step before this long without one */
export const PUSH_END_PAUSE_MS = 25_000

/** A push ends, and its tug fades, once the aircraft has moved this far forward since its last backward step */
export const PUSH_END_FORWARD_M = 1

/** How far past the displayed instant samples are read */
export const PUSH_LOOKAHEAD_MS = 1500

/** Under this distance to either side a push was straight */
export const PUSH_STRAIGHT_M = 5

/** How long a tug takes to fade in */
export const TUG_APPEAR_MS = 1000

/** How long a tug takes to let go, moving straight off by TUG_LET_GO_DISTANCE_M */
export const TUG_LET_GO_MS = 6000

/** How far a tug moves straight off as it lets go */
export const TUG_LET_GO_DISTANCE_M = 6

/** How long a tug takes to leave */
export const TUG_LEAVE_MS = 20_000

/** The last part of leaving, over which the tug fades out */
export const TUG_LEAVE_FADE_MS = 1500

/** How long a tug takes to fade when the aircraft moves off or is pushed again */
export const TUG_CUT_FADE_MS = 500

/** How long a tug still at the aircraft takes to fade when its feed is dropped */
export const TUG_DROP_FADE_MS = 1000

/** Shortest aircraft that gets a tug */
export const TUG_MIN_AIRCRAFT_LENGTH_M = 19.5

/** Aircraft length from which the tug is a towbarless one */
export const TUG_TOWBARLESS_MIN_LENGTH_M = 48

/** Tail-wheel types, which get no tug */
export const TUG_TAILWHEEL_TYPES: ReadonlySet<string> = new Set(['DC3', 'C47', 'DC3S', 'DC3T'])

/** How often a tug's beacon flashes */
export const TUG_BEACON_FLASHES_PER_MINUTE = 60

/** The most a tug or its bar stands off the aircraft's heading */
export const TUG_MAX_ANGLE_DEG = 60

/** The travel of the nose wheel that the bar or the low tug looks back over for its direction */
export const TUG_LOOK_BACK_M = 1

/** The travel of the nose wheel over which a direction is averaged */
export const TUG_AVERAGE_M = 1.25

/** The step between the points of travel a direction is averaged over */
export const TUG_AVERAGE_STEP_M = 0.25

/** The most the tow-bar tug stands off its bar */
export const TUG_HINGE_MAX_DEG = 15

/** The travel of the hitch pin that the tow-bar tug looks back over for its direction, and swings off its bar's over */
export const TUG_BODY_LOOK_BACK_M = 2

/** How far ahead of the nose tip the tow-bar tug's hitch pin stands */
export const TUG_BAR_CLEARANCE_M = 0.4

/** The shortest and longest tow bar */
export const TUG_BAR_LENGTH_M = { min: 2.6, max: 6.3 } as const

/** The radius of the quarter turn each kind of tug leaves by */
export const TUG_TURN_RADIUS_M = { towBar: 7.7, towbarless: 10.5 } as const

/** How far a tug goes on after its quarter turn */
export const TUG_AWAY_DISTANCE_M = 30

/** How far each of the low tug's gates opens */
export const TUG_GATE_OPEN_DEG = 90

/** How long the low tug's gates take to open, and to close */
export const TUG_GATE_MS = 1000

/** How far the nose wheel is behind the low tug when its gates start to close */
export const TUG_GATE_CLEAR_M = 3
