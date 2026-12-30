/**
 * Night-time darkening constants
 *
 * These constants define the sun elevation thresholds for twilight phases
 * and brightness values used to darken satellite imagery at night.
 */

// =============================================================================
// Sun Elevation Thresholds (degrees)
// =============================================================================

/**
 * Sun elevation at horizon (sunrise/sunset)
 * Above this = full daylight
 */
export const SUN_ELEVATION_DAY = 0

/** Degrees above the horizon over which sun shadows fade: whole at this elevation, gone when the sun is down */
export const SUN_SHADOW_FADE_DEG = 3

/**
 * Civil twilight threshold (-6 degrees)
 * Enough light for outdoor activities without artificial lighting
 */
export const SUN_ELEVATION_CIVIL_TWILIGHT = -6

/**
 * Nautical twilight threshold (-12 degrees)
 * Horizon still visible at sea, stars becoming visible
 */
export const SUN_ELEVATION_NAUTICAL_TWILIGHT = -12

/**
 * Astronomical twilight threshold (-18 degrees)
 * Full darkness for astronomical observations
 */
export const SUN_ELEVATION_NIGHT = -18

// =============================================================================
// Imagery Brightness Values
// =============================================================================

/**
 * Minimum imagery brightness at full night (0.0-1.0)
 * This is the darkest the imagery will get at maximum intensity setting
 */
export const NIGHT_BRIGHTNESS_MIN = 0.15

/**
 * Brightness during nautical twilight transition point
 */
export const NIGHT_BRIGHTNESS_TWILIGHT = 0.3

/**
 * Brightness during civil twilight transition point
 */
export const NIGHT_BRIGHTNESS_CIVIL = 0.6

/**
 * Gamma boost for twilight (warmer tones near sunrise/sunset)
 */
export const NIGHT_GAMMA_BOOST = 1.15

// =============================================================================
// Facade Night Curve and Building Direct Light
// =============================================================================

/** Sine of the sun elevation where the facade night curve starts and building direct light is full */
export const FACADE_NIGHT_START_SIN = 0.05

/** Sine of the sun elevation where the facade night curve reaches full night */
export const FACADE_NIGHT_END_SIN = -0.12

/** Share of each flashing lamp's period it stays lit: half, per FAA AC 150/5345-43J, Table 3-5 */
export const SCENERY_LAMP_LIT_SHARE = 0.5

/** Share of their ambient reflections scenery models keep at full night, so glass does not mirror a day sky */
export const SCENERY_NIGHT_REFLECTION = 0.1

/** Grey night light on scenery walls from the side, so unlit walls do not stay blue at night */
export const SCENERY_NIGHT_SKY_SIDE = 0.158

/** Grey night light on scenery roofs and decks from above, so flat surfaces do not stay blue at night */
export const SCENERY_NIGHT_SKY_ABOVE = 0.2

/** Neutral light from the ground on scenery models by day: full on undersides, half on walls, none on roofs */
export const SCENERY_DAY_BOUNCE = 0.06

/** The same light in a scenery package's tower cab, before the cab's day gain: a room gets more of it from its floor and walls */
export const CAB_DAY_BOUNCE = 0.17

/** How far the day sky on scenery models is drained of its blue, 0 (CesiumJS's own) to 1 (grey) */
export const SCENERY_SKY_GREY = 0.5

// =============================================================================
// Performance Constants
// =============================================================================

/**
 * Interval in milliseconds between sun position recalculations
 * Sun moves slowly, so we don't need to recalculate every frame
 * Immediate recalculation is triggered when time settings change
 */
export const SUN_POSITION_UPDATE_INTERVAL = 30000 // 30 seconds

// =============================================================================
// Weather Particle Pre-warming Constants
// =============================================================================

/**
 * Camera position jump threshold (meters)
 * When camera moves more than this distance in a single update,
 * particle systems are recreated with pre-warming
 */
export const PARTICLE_PREWARM_JUMP_THRESHOLD = 500

// =============================================================================
// Cesium Environment Map
// =============================================================================

/**
 * CSS colour used as the ground colour of Cesium's dynamic environment map
 * A neutral grey with the same luminance as Cesium's olive default (#717145),
 * so image-based lighting keeps its brightness without tinting buildings or models
 */
export const ENVIRONMENT_MAP_GROUND_COLOR = '#6E6E6E'
