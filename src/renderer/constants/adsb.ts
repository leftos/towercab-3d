/**
 * ADS-B feed constants
 */

/** A position older than this is left out (s) */
export const ADSB_MAX_POSITION_AGE_S = 60

/**
 * An answer whose time lies further than this from when this machine received it is refused whole (s): the timeline
 * draws by this machine's clock, so such an answer could not be drawn at the right moment anyway
 */
export const ADSB_MAX_CLOCK_GAP_S = 60

/** An unmoved aircraft is sent again once its position's time has moved on this far (ms) */
export const ADSB_REPEAT_AFTER_MS = 300

/**
 * An aircraft not sent for this long is forgotten (s): longer than ADSB_STOPPED_TIMEOUT_MS, so that one heard again in the
 * last seconds it is held keeps its name and is not drawn twice
 */
export const ADSB_MEMORY_S = 6 * 60

/** On the ground, the speed from which an aircraft counts as moving (kt) */
export const ADSB_MOVING_KTS = 1

/** A speed is not measured between two positions closer in time than this (ms), where their scatter would count too much */
export const ADSB_SPEED_MIN_INTERVAL_MS = 1000

/** A speed measured between two positions further apart in time than this (ms) says nothing of the speed at the later one */
export const ADSB_SPEED_MAX_INTERVAL_MS = 10_000

/** A step this long (m) or longer tells whether an aircraft goes forwards or backwards */
export const ADSB_PUSHBACK_MIN_STEP_M = 3

/** An aircraft faster than this is not pushed back (kt) */
export const ADSB_PUSHBACK_MAX_KTS = 10

/** A step from a place the aircraft was at longer ago than this (ms) does not tell its direction */
export const ADSB_PUSHBACK_REFERENCE_MAX_AGE_MS = 10_000

/** Silence after which an aircraft that was stopped at its last report is removed (ms) */
export const ADSB_STOPPED_TIMEOUT_MS = 300_000

/**
 * A silent taxiing aircraft moves on this long (ms) before it slows: an estimate. ADS-B sends while an aircraft stands, so
 * silence is mostly lost reception, not a stop
 */
export const ADSB_TAXI_GRACE_MS = 3000

/** After ADSB_TAXI_GRACE_MS it slows to a stand over this long (ms): an estimate, 1.5 m/s^2 from 15 kt */
export const ADSB_TAXI_RAMP_MS = 5000

/** A silent rollout moves on this long (ms) before it slows */
export const ADSB_ROLLOUT_GRACE_MS = 1000

/** How fast a silent rollout slows (kt a second): an estimate, 1.5 m/s^2 */
export const ADSB_ROLLOUT_SLOWING_KTS_PER_S = 3

/**
 * A stopped aircraft heard again over this long (ms) after its last report stands there until ADSB_HELD_BRACKET_MS before
 * display time reaches the new one. A standing aircraft sends a position every 5 s
 */
export const ADSB_HOLD_MIN_GAP_MS = 5000

/** How long a stopped aircraft heard again takes to move to its new report (ms) */
export const ADSB_HELD_BRACKET_MS = 3000

/** An aircraft heard again no further off than this (m), less what its speed covers in its move there, is not redrawn */
export const ADSB_REDRAW_MIN_M = 50

/** An aircraft that was moving is redrawn at a report further behind it than this (m): nearer, its positions' scatter shows */
export const ADSB_REDRAW_BEHIND_M = 10

/** A report flagged airborne at taxi speed still counts as on the ground when one this much older at most was (ms) */
export const ADSB_GROUND_FLAG_LOOKBACK_MS = 10_000

/** A takeoff roll gains at least this much speed (kt) on an earlier report */
export const ADSB_TAKEOFF_MIN_GAIN_KTS = 4

/** A takeoff roll gains speed at least this fast (kt a second) on an earlier report */
export const ADSB_TAKEOFF_MIN_GAIN_KTS_PER_S = 1.33

/** The earlier report a last speed is compared with is at least this much older (ms) */
export const ADSB_SPEED_LOOKBACK_MIN_MS = 2000

/** The earlier report a last speed is compared with is at most this much older (ms) */
export const ADSB_SPEED_LOOKBACK_MAX_MS = 6000

export const ADSB_STANDARD_PRESSURE_HPA = 1013.25

/** Height of one hectopascal of pressure near sea level (ft) */
export const ADSB_FEET_PER_HPA = 27.3
