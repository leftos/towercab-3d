/**
 * Lighting constants: sun shadows, the night light of buildings and scenery, and the sky's light on models.
 */

// =============================================================================
// Sun Elevations (degrees)
// =============================================================================

/**
 * Sun elevation at horizon (sunrise/sunset)
 * Above this = full daylight
 */
export const SUN_ELEVATION_DAY = 0

// =============================================================================
// Night Brightness
// =============================================================================

/**
 * The range of the Night Brightness setting: the ground's share of its daylight that stays with no light at all. Below
 * the minimum asphalt goes black, above the maximum the ground outshines even the glow of dusk toward the sun
 */
export const NIGHT_BRIGHTNESS = { default: 0.16, min: 0.08, max: 0.3 }

// =============================================================================
// Facade Night Curve and Scenery Light
// =============================================================================

/** Sine of the sun elevation where the facade night curve starts */
export const FACADE_NIGHT_START_SIN = 0.05

/** Sine of the sun elevation where the facade night curve reaches full night */
export const FACADE_NIGHT_END_SIN = -0.12

/** Share of each flashing lamp's period it stays lit: half, per FAA AC 150/5345-43J, Table 3-5 */
export const SCENERY_LAMP_LIT_SHARE = 0.5

/** Share of their ambient reflections scenery models keep at full night, so glass does not mirror a day sky */
export const SCENERY_NIGHT_REFLECTION = 0.1

/** Grey night light on scenery walls from the side, before the darkness of the night: it keeps unlit walls from staying blue */
export const SCENERY_NIGHT_SKY_SIDE = 0.2176

/**
 * The same light on roofs and decks from above. It is as strong as CesiumJS's day sky on a flat roof, so that the change
 * from day sky to night sky changes only the colour, and the light outside alone darkens a roof
 */
export const SCENERY_NIGHT_SKY_ABOVE = 0.2755

/** Neutral light from the ground on scenery models by day: full on undersides, half on walls, none on roofs */
export const SCENERY_DAY_BOUNCE = 0.06

/** The same light in a scenery mod's tower cab, before the cab's day gain: a room gets more of it from its floor and walls */
export const CAB_DAY_BOUNCE = 0.17

/** How far the day sky on scenery models is drained of its blue, 0 (CesiumJS's own) to 1 (grey) */
export const SCENERY_SKY_GREY = 0.5

/** Neutral light from the ground on aircraft by day, placed as the scenery's: it sets how light their shaded side is */
export const AIRCRAFT_DAY_BOUNCE = 0.1

/** How far the day sky on aircraft is drained of its blue, 0 (CesiumJS's own) to 1 (grey): more keeps white paint white */
export const AIRCRAFT_SKY_GREY = 0.7

/** How much brighter the day sky on aircraft is than CesiumJS's greyed one with the bounce; the night sky stays as it is */
export const AIRCRAFT_SKY_GAIN = 1.3

/**
 * Share of their night light scenery models' windows and lamps keep, which brings their panes to the level of the other
 * terminals'; red lamps keep all of it
 */
export const SCENERY_WINDOW_GLOW = 0.65

/**
 * The least green a scenery light has, as a share of its red, to count as a window or lamp to bring down. It lies
 * between the red obstruction lamps (0.05) and the reddest painted light (0.25), so that no gradient crosses it
 */
export const SCENERY_WINDOW_MIN_GREEN = 0.15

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
