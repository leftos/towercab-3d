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

/** An aircraft not sent for this long is forgotten (s) */
export const ADSB_MEMORY_S = 5 * 60

/** On the ground, the speed from which an aircraft counts as moving (kt) */
export const ADSB_MOVING_KTS = 1

export const ADSB_STANDARD_PRESSURE_HPA = 1013.25

/** Height of one hectopascal of pressure near sea level (ft) */
export const ADSB_FEET_PER_HPA = 27.3
