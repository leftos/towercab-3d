/**
 * RealTraffic API Constants
 *
 * Configuration constants for the RealTraffic (RTAPI) integration.
 *
 * @see RealTrafficService - Service that uses these constants
 * @see realTrafficStore - Store that manages RealTraffic data
 */

// ============================================================================
// LICENSE FILE CONFIGURATION
// ============================================================================

/**
 * License file path relative to user's home directory (Windows)
 *
 * Full path: %APPDATA%/InsideSystems/RealTraffic.lic
 * The license file is typically created by the RealTraffic application.
 */
export const REALTRAFFIC_LICENSE_PATH_WIN = 'AppData/Roaming/InsideSystems/RealTraffic.lic'

/**
 * License file path relative to user's home directory (macOS)
 *
 * Full path: ~/Library/Application Support/InsideSystems/RealTraffic.lic
 */
export const REALTRAFFIC_LICENSE_PATH_MAC = 'Library/Application Support/InsideSystems/RealTraffic.lic'

// ============================================================================
// POLLING CONFIGURATION
// ============================================================================

/**
 * Default poll interval in milliseconds
 *
 * This is the initial poll interval before the API returns the actual rate limit.
 * The API response includes 'rrl' (rate limit in ms) which overrides this value.
 *
 * Default: 3000ms (3 seconds)
 */
export const REALTRAFFIC_DEFAULT_POLL_INTERVAL = 3000

/**
 * Minimum poll interval in milliseconds
 *
 * Safety floor to prevent excessive API requests even if the server
 * returns a very low rate limit value.
 *
 * Default: 1000ms (1 second)
 */
export const REALTRAFFIC_MIN_POLL_INTERVAL = 1000

/**
 * Maximum poll interval in milliseconds
 *
 * Maximum time to wait between poll requests.
 *
 * Default: 10000ms (10 seconds)
 */
export const REALTRAFFIC_MAX_POLL_INTERVAL = 10000

/**
 * The least time between two requests for the parked aircraft of one airport, in milliseconds
 */
export const REALTRAFFIC_PARKED_INTERVAL = 60_000

/**
 * The longest a list of parked aircraft may lie unused, in milliseconds. One that lay longer is from before a pause,
 * such as a sleep of the computer, and its aircraft can be gone.
 */
export const REALTRAFFIC_PARKED_MAX_GAP = 60_000

/**
 * How old a parked aircraft's report can be, in milliseconds: the API lists it for 24 hours
 */
export const REALTRAFFIC_PARKED_MAX_AGE = 24 * 60 * 60 * 1000

// ============================================================================
// SIGN-IN CONFIGURATION
// ============================================================================

/**
 * The first and the longest wait before the app tries again to reach a server it could not sign in to, in milliseconds.
 * The wait doubles from one to the other.
 */
export const REALTRAFFIC_SIGN_IN_FIRST_WAIT = 10_000
export const REALTRAFFIC_SIGN_IN_MAX_WAIT = 120_000

/**
 * How often the app tries to get a lost session back while the server refuses, and the wait between two tries in
 * milliseconds: the server can hold the old session's place for up to 120 s.
 */
export const REALTRAFFIC_REFUSED_TRIES = 3
export const REALTRAFFIC_REFUSED_WAIT = 60_000

// ============================================================================
// QUERY CONFIGURATION
// ============================================================================

/**
 * Default query radius in nautical miles
 *
 * Controls the bounding box size for traffic queries.
 * Larger radius = more aircraft but higher data usage.
 *
 * Default: 100 NM
 */
export const REALTRAFFIC_DEFAULT_RADIUS_NM = 100

/**
 * Minimum query radius in nautical miles
 *
 * Default: 10 NM
 */
export const REALTRAFFIC_MIN_RADIUS_NM = 10

/**
 * Maximum query radius in nautical miles
 *
 * Larger values may return excessive data or hit API limits.
 *
 * Default: 200 NM
 */
export const REALTRAFFIC_MAX_RADIUS_NM = 200

/**
 * Query type for bounding box queries
 *
 * The API supports different query types; type 1 is bounding box.
 */
export const REALTRAFFIC_QUERY_TYPE_BBOX = 1

// ============================================================================
// UNIT CONVERSION
// ============================================================================

/**
 * Feet to meters conversion factor
 *
 * Used to convert RealTraffic altitude (feet) to internal meters.
 */
export const FEET_TO_METERS = 0.3048

/**
 * Nautical miles to degrees (approximate at equator)
 *
 * 1 NM = 1/60 degree of latitude
 * Used for bounding box calculations.
 */
export const NM_TO_DEGREES = 1 / 60
