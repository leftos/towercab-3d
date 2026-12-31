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

/** How long a tug takes to let go, backing straight off by TUG_LET_GO_DISTANCE_M */
export const TUG_LET_GO_MS = 6000

/** How far a tug backs straight off as it lets go */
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
