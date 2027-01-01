/**
 * Camera configuration and limits
 *
 * This file centralizes camera-related constants including FOV limits,
 * camera speeds, pitch/heading constraints, and orbit mode defaults.
 *
 * Used by: useCesiumCamera, useCameraInput, viewportStore
 */

// ============================================================================
// FIELD OF VIEW (FOV) LIMITS
// ============================================================================

/**
 * Minimum field of view in degrees
 *
 * Lower bound for camera zoom.
 * Smaller FOV = more zoomed in (telephoto effect)
 */
export const FOV_MIN = 3

/**
 * Maximum field of view in degrees
 *
 * Upper bound for camera zoom.
 * Larger FOV = more zoomed out (wide-angle effect)
 */
export const FOV_MAX = 120

/**
 * Default field of view in degrees
 *
 * Standard perspective matching human vision (~60°)
 */
export const FOV_DEFAULT = 60

// ============================================================================
// BINOCULARS
// ============================================================================

/** Strength of the binoculars before the user changes it, in times the `FOV_DEFAULT` view */
export const BINOCULAR_STRENGTH_DEFAULT = 7

/** Weakest strength of the binoculars */
export const BINOCULAR_STRENGTH_MIN = 3

/** Greatest strength of the binoculars: `FOV_DEFAULT` over it is `FOV_MIN` */
export const BINOCULAR_STRENGTH_MAX = 20

/** How long the binoculars take to open or close, in milliseconds of drawn frames */
export const BINOCULAR_OPENING_MS = 150

/** A press shorter than this many milliseconds is a tap, which keeps the zoom */
export const BINOCULAR_TAP_MS = 250

/** How much one press of a zoom button on the screen multiplies or divides the strength */
export const BINOCULAR_BUTTON_FACTOR = 1.2

// ============================================================================
// CAMERA MOVEMENT SPEEDS
// ============================================================================

/**
 * Camera movement speed multiplier
 *
 * Applied to WASD/arrow key movement.
 * Higher values = faster camera movement
 */
export const CAMERA_MOVE_SPEED_MULTIPLIER = 0.05

/**
 * Camera rotation speed (radians per pixel)
 *
 * Applied to mouse drag rotation.
 * Lower values = slower, smoother rotation
 */
export const CAMERA_ROTATION_SPEED = 0.005

/**
 * Camera zoom speed (FOV change per scroll tick)
 *
 * Applied to mouse wheel zoom.
 * Higher values = faster zoom
 */
export const CAMERA_ZOOM_SPEED = 0.1

// ============================================================================
// PITCH LIMITS
// ============================================================================

/**
 * Minimum camera pitch in degrees
 *
 * -90 = looking straight down
 */
export const PITCH_MIN = -90

/**
 * Maximum camera pitch in degrees
 *
 * +90 = looking straight up
 */
export const PITCH_MAX = 90

/**
 * Default camera pitch in degrees
 *
 * -10 = looking slightly downward (tower view default)
 */
export const PITCH_DEFAULT = -10

// ============================================================================
// HEADING
// ============================================================================

/**
 * Default camera heading in degrees
 *
 * 0 = North, 90 = East, 180 = South, 270 = West
 */
export const HEADING_DEFAULT = 0

// ============================================================================
// ORBIT FOLLOW MODE DEFAULTS
// ============================================================================

/**
 * Minimum orbit distance from aircraft in meters
 *
 * Prevents camera from getting too close to the followed aircraft.
 */
export const ORBIT_DISTANCE_MIN = 50

/**
 * Maximum orbit distance from aircraft in meters
 *
 * Limits how far the camera can orbit from the followed aircraft.
 */
export const ORBIT_DISTANCE_MAX = 5000

/**
 * Default orbit distance from aircraft in meters
 *
 * Standard distance for orbit following (500m = ~1/3 NM)
 */
export const ORBIT_DISTANCE_DEFAULT = 500

/**
 * Minimum orbit pitch in degrees
 *
 * Limited to -89° to prevent gimbal lock (avoid straight down)
 */
export const ORBIT_PITCH_MIN = -89

/**
 * Maximum orbit pitch in degrees
 *
 * Limited to +89° to prevent gimbal lock (avoid straight up)
 */
export const ORBIT_PITCH_MAX = 89

/**
 * Default orbit pitch in degrees
 *
 * Positive = looking up at aircraft from below
 */
export const ORBIT_PITCH_DEFAULT = 15

/**
 * Default orbit heading in degrees
 *
 * 315° = viewing from northwest (rear-left quarter)
 * Common "chase camera" angle for aircraft
 */
export const ORBIT_HEADING_DEFAULT = 315

// ============================================================================
// ORBIT CAMERA LAG (CINEMATIC EFFECT)
// ============================================================================

/**
 * Minimum orbit camera lag (0 = instant response, no lag)
 */
export const ORBIT_CAMERA_LAG_MIN = 0

/**
 * Maximum orbit camera lag (100 = maximum cinematic delay)
 */
export const ORBIT_CAMERA_LAG_MAX = 100

/**
 * Default orbit camera lag (50 = moderate cinematic effect)
 *
 * Controls how quickly the camera catches up to aircraft heading/altitude changes.
 * Lower values = faster response, higher values = more cinematic lag.
 */
export const ORBIT_CAMERA_LAG_DEFAULT = 50

// ============================================================================
// FOLLOW MODE
// ============================================================================

/**
 * Default follow zoom factor
 *
 * 1.0 = standard zoom
 * < 1.0 = zoomed in
 * > 1.0 = zoomed out
 */
export const FOLLOW_ZOOM_DEFAULT = 1.0

/**
 * Minimum follow zoom factor
 */
export const FOLLOW_ZOOM_MIN = 0.5

/**
 * Maximum follow zoom factor
 */
export const FOLLOW_ZOOM_MAX = 20.0

// ============================================================================
// TOP-DOWN VIEW
// ============================================================================

/**
 * Default altitude for top-down view in meters above airport
 *
 * 2000m (~6,500 ft) provides good overview of airport area
 */
export const TOPDOWN_ALTITUDE_DEFAULT = 2000

/**
 * Minimum altitude for top-down view in meters
 */
export const TOPDOWN_ALTITUDE_MIN = 500

/**
 * Maximum altitude for top-down view in meters
 */
export const TOPDOWN_ALTITUDE_MAX = 50000

// ============================================================================
// VNAS DATA CONVERSION
// ============================================================================

/**
 * Multiplier to convert vNAS defaultZoomRange to 2D view altitude (meters)
 *
 * The vNAS zoom range units are in hundreds of feet.
 *
 * Adjust this value to tune all vNAS-derived altitudes at once.
 */
export const VNAS_RANGE_TO_ALTITUDE_MULTIPLIER = 30.48 // 100 feet in meters

// ============================================================================
// TERRAIN COLLISION
// ============================================================================

/**
 * Minimum camera height above ground level in meters
 *
 * Prevents camera from clipping through terrain.
 * Camera will be clamped to this height above terrain surface.
 */
export const CAMERA_MIN_AGL = 5

// ============================================================================
// AIRPORT TRANSITION
// ============================================================================

/**
 * Duration of fly-to animation when switching airports (seconds)
 *
 * Longer durations allow terrain tiles to stream progressively
 * and give a smoother transition between airports.
 */
export const AIRPORT_FLYTO_DURATION = 5.0

/**
 * Height above which a flight to an airport looks down instead of turning evenly to its target (meters)
 * Only a flight that starts above it does: from the globe, or on the way to or from it.
 *
 * Without it the camera looks up too early, and the Earth leaves the picture on the way.
 */
export const GLOBE_ARRIVAL_LOOK_DOWN_HEIGHT = 200_000

// ============================================================================
// GLOBE VIEW (MAIN MENU)
// ============================================================================

/**
 * Camera height above Earth surface for globe view (meters)
 *
 * ~20,000 km shows the full globe nicely from space.
 * This is the view shown when returning to the main menu from an airport.
 */
export const GLOBE_VIEW_HEIGHT = 20_000_000

/**
 * Duration of fly-to animation when exiting to globe view (seconds)
 */
export const GLOBE_FLYTO_DURATION = 3.0
