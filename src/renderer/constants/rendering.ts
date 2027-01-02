/**
 * Rendering configuration constants
 *
 * This file centralizes magic numbers and configuration values used for
 * 3D rendering, aircraft models, shadows, and visual effects.
 *
 * Used by: CesiumViewer
 */

// ============================================================================
// AIRCRAFT MODEL POOL
// ============================================================================

/**
 * Maximum number of aircraft model instances to pool
 *
 * Pool size determines how many aircraft can be rendered simultaneously
 * before older models are recycled.
 */
export const AIRCRAFT_POOL_SIZE = 100

// ============================================================================
// FACADE SHADER
// ============================================================================

/** Storey height (metres) of the window grid the facade shader lays on OSM building walls. */
export const FACADE_FLOOR_HEIGHT_M = 3.0

/** Bay width (metres): the horizontal spacing of the facade shader's windows. */
export const FACADE_BAY_WIDTH_M = 2.6

/** Lower-left corner of the window rectangle in one grid cell, as fractions of the bay width and storey height. */
export const FACADE_WINDOW_LO = [0.2, 0.32] as const

/** Upper-right corner of the window rectangle in one grid cell, as fractions of the bay width and storey height. */
export const FACADE_WINDOW_HI = [0.8, 0.82] as const

/**
 * Grid-cell footprint (cells per pixel, the larger of the two axes) where the window grid starts
 * fading to the facade's flat mean tint.
 */
export const FACADE_FADE_START = 0.25

/** Grid-cell footprint (cells per pixel) where the window grid has fully faded to the flat tint. */
export const FACADE_FADE_END = 0.6

/** Metres of solid wall at each end of an open run of wall faces, where no window reaches. */
export const FACADE_PIER_M = 0.6

/** Metres of solid wall above a face's bottom, below its lowest row of windows. */
export const FACADE_BASE_BAND_M = 0.4

/** Metres of solid wall (the parapet) below a face's top, above its highest row of windows. */
export const FACADE_PARAPET_M = 0.8

/**
 * Milliseconds per frame, after the render, in which building tiles may take steps of their
 * floor-line lookup and face table build; the rest wait for the next frame. The step in flight
 * always finishes, so the worst frame spends about this plus one step.
 */
export const BUILDING_LOOKUP_BUILD_BUDGET_MS = 4

/** A face whose normal is within this cosine of up is a roof: the facade shader's roof test. */
export const FACADE_ROOF_COS = 0.6

/**
 * The share of the tiles' diffuse colour a roof of an OSM building keeps. The tiles draw roofs in a pale
 * grey; this holds the big roofs at about L* 71 at noon under the airport's greyed sky.
 */
export const FACADE_ROOF_SHADE = 0.75

/** A wall face whose normal is within this cosine of horizontal is vertical, and only vertical faces join runs. */
export const FACE_VERTICAL_COS = 0.2

/** A wall triangle whose smallest altitude reaches this many metres is strong: it can start a face. */
export const FACE_STRONG_ALTITUDE_M = 0.1

/** Metres from a face's plane within which all three vertices of a triangle lie for it to join the face. */
export const FACE_PLANE_MERGE_M = 0.05

/** Cosine of the largest angle between a strong triangle's normal and a face's for it to join the face (30°). */
export const FACE_GATE_COS = 0.866

/** Metres of gap along a face across which two pieces of its plane still count as one face. */
export const FACE_JOIN_GAP_M = 0.05

/**
 * A bound above the most a tile's wall edge leans from the feature's geocentric up per metre of height:
 * the tiles extrude walls along the ellipsoid normal, and the geodetic-geocentric latitude difference
 * peaks at 0.192° at 45° (tan 0.00336).
 */
export const FACE_LEAN_SLOPE = 0.004

/** Metres between one face's end and the next one's start within which the two link into a run. */
export const RUN_LINK_M = 0.15

/** Largest turn, in degrees, between two linked faces of a run. */
export const RUN_TURN_DEG = 25

/** Metres along the wall below which a run cut off by `FACE_TOP_JUMP_M` keeps its link to the walls beside it. */
export const RUN_STEP_MIN_M = 4

/**
 * Metres along the wall below which the higher side of a `FACE_TOP_JUMP_M` cut keeps its link to the low
 * wall beside it: a narrow tall piece gets no windows of its own.
 */
export const RUN_STEP_HIGH_MIN_M = 9

/** Largest turn, in degrees, of a joint that joins open ends only to close their chain into a loop. */
export const RUN_CLOSE_TURN_DEG = 35

/** Largest share of a closed run's joints that may turn more than `RUN_TURN_DEG`, up to `RUN_CLOSE_TURN_DEG`. */
export const RUN_CLOSE_SHARE_MAX = 0.25

/** Most joints wider than `RUN_TURN_DEG` one wall end is tried with to close a loop, smallest turn first. */
export const RUN_CLOSE_LINKS_PER_END = 4

/**
 * Largest share of a closed run's length its longest face may take when wide joints close it: a round
 * building's faces are all short, while a box with rounded corners keeps its long flat sides.
 */
export const RUN_CLOSE_FACE_SHARE_MAX = 1 / 8

/** Metres a run's window rows may start below a loop wide joints close it into: more than at the top, since buildings follow the ground. */
export const RUN_CLOSE_BOTTOM_M = 1

/** Metres a run's window rows may end above a loop wide joints close it into: a round building's tops are level. */
export const RUN_CLOSE_TOP_M = 0.5

/** Metres of wall height from which a control tower draws its window strips, so no loop joins runs on both sides of it. */
export const TOWER_STRIP_MIN_M = 12

/** Metres by which two linked faces' tops may differ before they are too far apart to link. */
export const FACE_TOP_JUMP_M = 6

/** Metres from a face's plane within which a wall fragment matches the face. */
export const FACE_PLANE_TOL_M = 0.1

/** Metres past a face's ends within which a wall fragment still matches the face. */
export const FACE_S_TOL_M = 0.1

/** Most faces one building feature keeps in the face table; whole runs past it are dropped. */
export const FACES_PER_FEATURE_MAX = 256

/** Most faces one tile keeps in the face table; features past it in id order keep none. */
export const FACES_PER_TILE_MAX = 65536

/** Source triangles one collect step reads, and wall triangles one grouping step groups, before the frame budget is checked again. */
export const FACE_BUILD_CHUNK_TRIANGLES = 1000

/** Wall-triangle-against-plane tests one step of a tile's face build makes before the frame budget is checked again. */
export const FACE_BUILD_CHUNK_PLANE_TESTS = 16000

/**
 * Run-linking work (wall triangles read, faces linked, candidate pairs examined, and the links and faces
 * looked at to rejoin stepped runs and close loops) one step of a tile's face build passes before it ends:
 * about 60 boxes or 15 round towers. The rest of a feature's work is not split.
 */
export const FACE_LINK_CHUNK_WORK = 1000

// ============================================================================
// SHADOW CONFIGURATION
// ============================================================================

/**
 * Maximum distance for shadow rendering in kilometers
 *
 * Shadows beyond this distance are not rendered to improve performance.
 * Matches Cesium Sandcastle examples to reduce banding artifacts.
 *
 * Default: 10km (10,000 meters)
 */
export const SHADOW_MAX_DISTANCE_KM = 10

/**
 * Shadow disc radius in meters
 *
 * Circular shadow mesh rendered beneath each aircraft at ground level.
 * Radius controls the size of the shadow projection.
 */
export const SHADOW_DISC_RADIUS = 3.5

// ============================================================================
// AIRCRAFT POSITIONING
// ============================================================================

/**
 * Ground speed threshold in knots for determining if aircraft is on ground
 *
 * Aircraft with groundspeed below this threshold are considered on the ground:
 * - Display orange datablocks (ground traffic)
 * - Position at ground elevation + small offset
 * - Show groundspeed only (no altitude) in datablock
 *
 * Aircraft with groundspeed >= this threshold are considered airborne:
 * - Display green datablocks (airborne traffic)
 * - Position at reported altitude
 * - Show altitude and groundspeed in datablock
 *
 * Standard ATC threshold: 40 knots
 */
export const GROUNDSPEED_THRESHOLD_KNOTS = 40

/**
 * Ground speed threshold for transitioning from ground to air (knots)
 *
 * Higher threshold for ground→air transition to prevent flickering
 * during fast taxi. Aircraft must exceed this speed to be considered airborne.
 */
export const GROUNDSPEED_THRESHOLD_TO_AIR = 40

/**
 * Ground speed threshold for transitioning from air to ground (knots)
 *
 * Lower threshold for air→ground transition to provide hysteresis.
 * Aircraft must drop below this speed to be considered on ground.
 * This prevents oscillation during takeoff roll and fast taxi.
 */
export const GROUNDSPEED_THRESHOLD_TO_GROUND = 35

/**
 * Low altitude threshold for terrain sampling in meters AGL
 *
 * Aircraft below this altitude (above ground level) will have terrain
 * sampled even if their groundspeed exceeds GROUNDSPEED_THRESHOLD_KNOTS.
 * This ensures landing aircraft get terrain samples before they slow down,
 * preventing clipping through runways during landing roll.
 *
 * 300 meters ≈ 1000 feet AGL - covers final approach and landing roll
 */
export const LOW_ALTITUDE_AGL_THRESHOLD_M = 300

/**
 * Terrain offset for ground aircraft in meters
 *
 * Vertical offset above sampled terrain elevation for aircraft on the ground.
 * Prevents z-fighting and ensures aircraft appear resting on the surface.
 *
 * Minimal offset (0.1m) to prevent z-fighting while keeping aircraft on ground.
 */
export const GROUND_AIRCRAFT_TERRAIN_OFFSET = 0.1

/**
 * Additional height offset for FSLTL models in meters
 *
 * FSLTL models have their origin at ground level (gear touching ground),
 * but may need a small additional offset to prevent ground clipping due to:
 * - Model geometry extending below the origin point
 * - Terrain mesh resolution differences
 * - Slight variations in model scales
 *
 * This offset is added on top of GROUND_AIRCRAFT_TERRAIN_OFFSET for FSLTL models.
 *
 * Default: 1.0m - lifts models slightly to prevent clipping
 */
export const FSLTL_MODEL_HEIGHT_OFFSET = 1.0

// ============================================================================
// COLORS (RGBA)
// ============================================================================

/**
 * Default fallback color for aircraft models (blue)
 *
 * RGBA format: [Red, Green, Blue, Alpha]
 * Values: 0.0 to 1.0
 */
export const FALLBACK_MODEL_COLOR = [0.2, 0.4, 1.0, 1.0] as const

/**
 * Shadow color (semi-transparent black)
 *
 * RGBA format: [Red, Green, Blue, Alpha]
 * Alpha = 0.3 for subtle shadow effect
 */
export const SHADOW_COLOR = [0, 0, 0, 0.3] as const

/**
 * Default model color RGB values (light gray)
 *
 * Used for MIX color blend mode to apply subtle tinting to aircraft models.
 * Values: 0.0 to 1.0
 */
export const MODEL_DEFAULT_COLOR_RGB = [0.9, 0.9, 0.9] as const

/**
 * Model color blend amount (0-1)
 *
 * Controls how much of the default color is mixed with original textures:
 * - 0.0 = Original textures (no tint)
 * - 1.0 = Full replacement with default color
 * - 0.15 = Subtle blend that preserves textures while adding consistent tint
 */
export const MODEL_COLOR_BLEND_AMOUNT = 0.15

/**
 * Model brightness range (multiplier)
 * - Minimum: 0.5x (darker models)
 * - Default: 1.0x (original light gray tint)
 * - Maximum: 3.0x (brightest with emissive glow)
 */
export const MODEL_BRIGHTNESS_MIN = 0.5
export const MODEL_BRIGHTNESS_MAX = 3.0

/**
 * Aircraft tint color RGB values
 *
 * Maps tint color preset names to RGB values (0-1 range).
 * These are the base colors before brightness adjustment.
 */
export const AIRCRAFT_TINT_COLORS: Record<string, readonly [number, number, number]> = {
  white: [0.95, 0.95, 0.95], // Pure white (original)
  lightBlue: [0.7, 0.85, 1.0], // Light blue - contrasts with terrain
  tan: [0.95, 0.9, 0.8], // Tan/beige - contrasts with sky
  yellow: [1.0, 0.95, 0.7], // Yellow - high visibility
  orange: [1.0, 0.8, 0.5], // Orange - very high visibility
  lightGray: [0.85, 0.85, 0.85], // Light gray - subtle, neutral
} as const

/**
 * Calculate model tint color based on brightness multiplier and tint color preset
 *
 * For white tint (original behavior):
 * - Brightness multiplier adjusts RGB values (0.5-3.0 → darker to glow)
 *
 * For colored tints:
 * - Returns the tint color directly without brightness multiplication
 * - This preserves the color hue (prevents wash-out at high brightness)
 * - Brightness is applied via blend amount instead (see getBuiltinModelColorBlendAmount)
 *
 * @param brightness - Brightness multiplier (0.5-3.0)
 * @param tintColor - Tint color preset name (default: 'white')
 * @returns RGB array suitable for Cesium.Color constructor
 */
export function getModelColorRgb(brightness: number, tintColor: string = 'white'): readonly [number, number, number] {
  const baseColors = AIRCRAFT_TINT_COLORS[tintColor] ?? AIRCRAFT_TINT_COLORS.white

  // For non-white tints, return color directly without brightness multiplication
  // This preserves the tint hue - brightness affects visibility via blend amount
  if (tintColor !== 'white') {
    return baseColors
  }

  // For white tint, brightness multiplies to create glow effect (original behavior)
  return [
    Math.min(baseColors[0] * brightness, 1.0),
    Math.min(baseColors[1] * brightness, 1.0),
    Math.min(baseColors[2] * brightness, 1.0),
  ] as const
}

/**
 * Calculate color blend amount for built-in models
 *
 * For white tint (original behavior):
 * - 0.5-1.1 brightness: blend amount = 0.15 (subtle texture blending)
 * - 1.1-3.0 brightness: blend amount increases to 1.0 (brightening/glow effect)
 *
 * For colored tints:
 * - Uses higher base blend (0.5) so the tint color is clearly visible
 * - Brightness still increases blend toward 1.0 for glow effect
 *
 * @param brightness - Brightness multiplier (0.5-3.0)
 * @param tintColor - Tint color preset name (default: 'white')
 * @returns Color blend amount (0.15-1.0 for white, 0.5-1.0 for colors)
 */
export function getModelColorBlendAmount(brightness: number, tintColor: string = 'white'): number {
  // Colored tints need higher base blend to be visible
  // White tint uses lower blend for subtle brightening effect
  const BASE_BLEND_AMOUNT = tintColor !== 'white' ? 0.5 : 0.15
  const BRIGHTNESS_THRESHOLD = 1.1
  const MAX_BLEND_AMOUNT = 1.0

  if (brightness <= BRIGHTNESS_THRESHOLD) {
    return BASE_BLEND_AMOUNT
  }

  // Map brightness above threshold to higher blend (toward glow effect)
  const excessBrightness = brightness - BRIGHTNESS_THRESHOLD
  const maxExcess = MODEL_BRIGHTNESS_MAX - BRIGHTNESS_THRESHOLD
  const blendIncrease = (excessBrightness / maxExcess) * (MAX_BLEND_AMOUNT - BASE_BLEND_AMOUNT)

  return Math.min(BASE_BLEND_AMOUNT + blendIncrease, MAX_BLEND_AMOUNT)
}

/**
 * Calculate color blend amount for FSLTL models (preserves livery textures)
 *
 * FSLTL models have custom liveries that should be visible by default.
 * Only apply color blending when brightness is increased for the glow effect.
 *
 * - 0.5-1.1 brightness: blend amount = 0 (preserve original livery textures)
 * - 1.1-3.0 brightness: blend amount increases to 1.0 (brightening/glow effect)
 *
 * @param brightness - Brightness multiplier (0.5-3.0)
 * @returns Color blend amount (0-1.0)
 */
export function getFsltlModelColorBlendAmount(brightness: number): number {
  const BRIGHTNESS_THRESHOLD = 1.1
  const MAX_BLEND_AMOUNT = 1.0

  if (brightness <= BRIGHTNESS_THRESHOLD) {
    // No color blend - preserve original livery textures
    return 0
  }

  // Map brightness 1.1 -> 0, MODEL_BRIGHTNESS_MAX -> 1.0 (full emissive glow)
  const excessBrightness = brightness - BRIGHTNESS_THRESHOLD
  const maxExcess = MODEL_BRIGHTNESS_MAX - BRIGHTNESS_THRESHOLD
  const blendAmount = (excessBrightness / maxExcess) * MAX_BLEND_AMOUNT

  return Math.min(blendAmount, MAX_BLEND_AMOUNT)
}

// ============================================================================
// RENDERING PERFORMANCE
// ============================================================================

/**
 * Label projection check threshold in pixels
 *
 * Labels within this distance from screen center when aircraft is far away
 * are considered suspicious and may indicate invalid transform matrices.
 *
 * Used to detect and prevent labels from appearing at screen center incorrectly.
 */
export const LABEL_CENTER_SCREEN_THRESHOLD_PX = 5

/**
 * Minimum distance for label projection check in meters
 *
 * Only check for suspicious center-screen projections if aircraft is
 * further than this distance from the camera.
 */
export const LABEL_PROJECTION_MIN_DISTANCE_M = 100

// ============================================================================
// INSET TURNS (utils/insetTurns.ts)
// ============================================================================

/** Insets that may draw per main view frame while they take turns: more leaves the main view no time, fewer looks jerky. */
export const INSET_TURNS_DRAWS_PER_FRAME = 2

/**
 * Milliseconds since its last ask after which an inset no longer counts as drawing: covers an iframe that vanished,
 * and is longer than the slowest frame that counts, so an inset on a very slow page stays active between its asks.
 */
export const INSET_TURNS_ACTIVE_MS = 2000

/**
 * Milliseconds with too few insets to take turns before turns end: an inset whose viewer is made again, or that
 * reloads, is back sooner and finds them still on.
 */
export const INSET_TURNS_FEW_WAIT_MS = 1000

/**
 * Milliseconds without a main view frame after which the main view counts as stopped and every inset draws. An interval
 * up to this is a slow frame of an overloaded page and counts; a longer one is a stall or a hidden page, which says
 * nothing about the load, and is left out.
 */
export const INSET_TURNS_MAIN_GAP_MS = 1000

/**
 * Milliseconds without asking after which a waiting inset gives up its place: as long as the slowest frame that counts,
 * so on a slow page it keeps the place until it asks again.
 */
export const INSET_TURNS_GIVE_UP_MS = 1000

/**
 * Share of an inset's own frame interval after which it is expected to ask again and its place is kept: halfway
 * between two screen refreshes for a cap of half the screen's rate, so jitter does not matter.
 */
export const INSET_TURNS_DUE_SHARE = 0.75

/** Highest frame rate the main view is judged against: a fast screen must not make insets take turns for good. */
export const INSET_TURNS_TARGET_FPS_MAX = 60

/** Main frame interval, as a share of its target, above which the main view is late: clear of ordinary jitter. */
export const INSET_TURNS_LATE_FACTOR = 1.15

/** Milliseconds of main frames whose median interval decides whether the main view is late: outlasts single stalls. */
export const INSET_TURNS_LATE_WINDOW_MS = 2000

/** Main frame intervals kept: the late window on a 240 Hz screen, with room to spare. */
export const INSET_TURNS_INTERVAL_SAMPLES = 512

/** Latest work times whose median stands for one view's cost: about half a second of frames. */
export const INSET_TURNS_WORK_SAMPLES = 30

/** Work times a view needs before its median is trusted. */
export const INSET_TURNS_WORK_SAMPLES_MIN = 10

/** Share of the target interval above which drawing every inset each frame does not fit. */
export const INSET_TURNS_ON_SHARE = 0.95

/** Share of the target interval up to which it fits again; the band below the ON share keeps the state from swinging. */
export const INSET_TURNS_OFF_SHARE = 0.8

/** Milliseconds the main view must be late and overfull without a break before insets take turns. */
export const INSET_TURNS_ON_WAIT_MS = 2000

/** Milliseconds everything must fit without a break before all insets draw again. */
export const INSET_TURNS_OFF_WAIT_MS = 5000

/** Longest the wait to draw all again grows to by doubling: a load that swings for good is still tried now and then. */
export const INSET_TURNS_OFF_WAIT_MAX_MS = 300000

/**
 * Milliseconds after the load let all draw again within which a return to turns shows the wait was too short, and
 * doubles it. Turns that ended because too few insets were left say nothing about the wait.
 */
export const INSET_TURNS_RELAPSE_MS = 30000

/**
 * Milliseconds without a switch, counted only while turns are off, after which the doubled wait returns to its first
 * length: everything has drawn without trouble. Turns that stay on prove nothing of the kind, so they keep the doubled
 * wait, and recovery can then need up to `INSET_TURNS_OFF_WAIT_MAX_MS` of a load that fits.
 */
export const INSET_TURNS_OFF_WAIT_RESET_MS = 120000

/** Shortest time in milliseconds a state lasts before the load may switch it again, so no change follows on another. */
export const INSET_TURNS_HOLD_MS = 10000

/** Milliseconds after an inset starts drawing in which nothing switches: its first frames load and cost more. */
export const INSET_TURNS_JOIN_SETTLE_MS = 3000

/** Milliseconds between two looks at the load: its medians need no computing every frame. */
export const INSET_TURNS_RULE_INTERVAL_MS = 250

// ============================================================================
// DATABLOCK POSITIONING
// ============================================================================

/**
 * Vertical height multiplier for datablock attachment point
 *
 * Multiplied by aircraft wingspan to determine how far above the aircraft
 * the datablock label is positioned. Higher values raise the label further.
 *
 * Default: ~0.4 of wingspan (closer to aircraft)
 * Example: For B738 with 35m wingspan, label attaches ~14m above aircraft
 */
export const DATABLOCK_HEIGHT_MULTIPLIER = 0.4

/**
 * Vertical height multiplier for leader line endpoint
 *
 * Multiplied by aircraft wingspan to determine how far above the aircraft
 * the leader line connects (where the line ends at the aircraft).
 * Smaller than DATABLOCK_HEIGHT_MULTIPLIER to position endpoint above fuselage
 * but below the label itself.
 *
 * Default: ~0.25 of wingspan (positioned above fuselage)
 * Example: For B738 with 35m wingspan, leader line connects ~8.75m above center
 */
export const DATABLOCK_LEADER_LINE_HEIGHT_MULTIPLIER = 0.25

/**
 * Horizontal offset for datablock attachment point in meters
 *
 * Shifts the leader line connection point to the left (negative) or right (positive)
 * of the aircraft center. Useful for avoiding overlap with aircraft models.
 *
 * Default: -2 meters (slightly to the left of aircraft center)
 */
export const DATABLOCK_HORIZONTAL_OFFSET_M = -10

/**
 * Gap in pixels between leader line end and aircraft position (3D view)
 *
 * Small gap to prevent the line from overlapping the aircraft model.
 * Used in 3D tower view mode.
 */
export const LEADER_LINE_END_GAP_3D_PX = 3

/**
 * Gap in pixels between leader line end and aircraft position (2D top-down view)
 *
 * Larger gap for 2D view because aircraft icons appear larger and need more separation.
 * Used in top-down view mode.
 */
export const LEADER_LINE_END_GAP_2D_PX = 12

// ============================================================================
// LANDING FLARE EMULATION
// ============================================================================

/**
 * Altitude AGL (meters) where flare pitch-up begins
 *
 * Aircraft below this altitude while descending will begin to pitch up
 * to simulate the landing flare maneuver. Typical values:
 * - Small aircraft: 10-20 feet (3-6m)
 * - Regional jets: 20-30 feet (6-9m)
 * - Airliners: 30-50 feet (9-15m)
 *
 * Default: 15 meters (~50 feet) - suitable for all aircraft types
 */
export const FLARE_START_ALTITUDE_METERS = 15

/**
 * Altitude AGL (meters) where full flare pitch is achieved
 *
 * At this altitude, the aircraft will have reached its maximum flare pitch.
 * Just before touchdown.
 *
 * Default: 2 meters (~6 feet)
 */
export const FLARE_END_ALTITUDE_METERS = 2

/**
 * Target nose-up pitch angle during flare (degrees)
 *
 * The pitch the aircraft will transition toward during the flare.
 * Typical landing attitudes are 3-8 degrees nose up.
 *
 * Default: 6 degrees
 */
export const FLARE_TARGET_PITCH_DEGREES = 6

/**
 * Minimum descent rate (m/min) to trigger flare
 *
 * Prevents flare during level flight at low altitude.
 * Must be negative (descending). Aircraft must be descending faster
 * than this rate to trigger the flare.
 *
 * Default: -150 m/min (~490 fpm descent)
 * Note: Normal approach descent rates are 600-800 fpm (183-244 m/min).
 * Using -150 m/min ensures flare only triggers during actual approaches.
 */
export const FLARE_MIN_DESCENT_RATE = -150

// ============================================================================
// INTERPOLATION TIMING
// ============================================================================

/**
 * Decay time constant for turn rate extrapolation in milliseconds
 *
 * When extrapolating aircraft position beyond known data, turn rate
 * decays exponentially with this time constant. Higher values = slower decay.
 *
 * Default: 10000ms (10 seconds) - turn rate halves roughly every 7 seconds
 */
export const TURN_RATE_DECAY_MS = 10000

/**
 * Lerp factor for terrain height smoothing
 *
 * Controls how quickly sampled terrain height is blended with previous value.
 * Lower values = smoother but slower response to terrain changes.
 *
 * Default: 0.2 (20% blend per frame at 60fps ≈ 0.5s settling time)
 */
export const TERRAIN_SMOOTHING_LERP_FACTOR = 0.2

/**
 * Lerp factor for ground/air height transitions
 *
 * Controls transition speed when aircraft switches between ground clamping
 * and reported altitude. Lower values = slower, smoother transitions.
 *
 * Default: 0.07 (~15 frames / 0.25 seconds at 60fps)
 */
export const HEIGHT_TRANSITION_LERP_FACTOR = 0.07

/**
 * Lerp factor for nosewheel lowering animation
 *
 * Controls how quickly the nose lowers after touchdown (flare to ground pitch).
 * Lower values = slower, more realistic nosewheel lowering.
 *
 * Default: 0.017 (~60 frames / 1 second at 60fps)
 */
export const NOSEWHEEL_LOWERING_LERP_FACTOR = 0.017

/**
 * Fallback flare pitch when no stored flare pitch is available (degrees)
 *
 * Used when starting nosewheel transition but no actual flare pitch was captured.
 * Added to base pitch as a reasonable nose-up attitude estimate.
 *
 * Default: 4 degrees
 */
export const FALLBACK_FLARE_PITCH_DEGREES = 4

// ============================================================================
// ORIENTATION EMULATION CONSTANTS
// ============================================================================

/**
 * Pitch rate multiplier for orientation emulation
 *
 * Converts vertical rate (fpm / 1000) to pitch angle.
 * At 1000 fpm climb, aircraft will show approximately this many degrees pitch up.
 *
 * Default: 5 degrees per 1000 fpm
 */
export const PITCH_RATE_MULTIPLIER = 5

/**
 * Roll rate multiplier for orientation emulation
 *
 * Converts turn rate (deg/sec) to roll angle.
 * Standard rate turn (3 deg/sec) should produce realistic bank.
 *
 * Default: 5 degrees roll per 1 deg/sec turn rate (15-20° at standard rate)
 */
export const ROLL_RATE_MULTIPLIER = 5

/**
 * Maximum pitch angle for orientation emulation (degrees)
 *
 * Clamps calculated pitch to realistic limits.
 */
export const MAX_PITCH_DEGREES = 20

/**
 * Maximum roll angle for orientation emulation (degrees)
 *
 * Clamps calculated roll to realistic limits.
 */
export const MAX_ROLL_DEGREES = 35

/**
 * Maximum pitch rate for orientation emulation (degrees per second)
 *
 * Limits how quickly pitch can change to prevent jerky motion from noisy data.
 * Transport aircraft typically pitch at 3-5 degrees/sec.
 */
export const MAX_PITCH_RATE_DEG_PER_SEC = 5

/**
 * Maximum roll rate for orientation emulation (degrees per second)
 *
 * Limits how quickly roll can change to prevent jerky motion from noisy data.
 * Transport aircraft typically roll at 10-15 degrees/sec.
 */
export const MAX_ROLL_RATE_DEG_PER_SEC = 10

/**
 * Maximum heading rate for airborne aircraft (degrees per second)
 *
 * Limits how quickly heading can change to prevent jerky yaw from noisy data.
 * Standard rate turn is 3 deg/sec; allow 6 deg/sec to capture snappy turns
 * while filtering out GPS/sensor jitter.
 */
export const MAX_HEADING_RATE_DEG_PER_SEC_AIR = 6

/**
 * Maximum heading rate for ground aircraft (degrees per second)
 *
 * Ground aircraft can pivot faster during taxi (sharp turns at intersections).
 * Allow higher rate than airborne to accommodate realistic taxi maneuvers.
 */
export const MAX_HEADING_RATE_DEG_PER_SEC_GROUND = 20

// ============================================================================
// ANGLE-OF-ATTACK OFFSET
// ============================================================================

/**
 * AoA offset at low (approach) speeds in degrees
 *
 * Real aircraft fly with positive body pitch even when descending.
 * On approach at ~130 kts, angle of attack is typically 5-8 degrees,
 * meaning a -3 degree glideslope results in ~2-5 degrees nose-up body pitch.
 *
 * Default: 5 degrees (conservative for transport aircraft on approach)
 */
export const AOA_OFFSET_LOW_SPEED_DEGREES = 5

/**
 * AoA offset at high (cruise) speeds in degrees
 *
 * At cruise speeds, angle of attack is lower (1-3 degrees).
 * Level cruise flight will show a slight nose-up attitude.
 *
 * Default: 2 degrees
 */
export const AOA_OFFSET_HIGH_SPEED_DEGREES = 2

/**
 * Groundspeed threshold (knots) below which full low-speed AoA applies
 *
 * Below this speed, AoA offset is at its maximum (approach configuration).
 * Using groundspeed rather than airspeed is intentional: headwinds reduce
 * groundspeed which directionally increases body pitch, matching reality.
 *
 * Default: 120 knots
 */
export const AOA_LOW_SPEED_THRESHOLD_KNOTS = 120

/**
 * Groundspeed threshold (knots) above which full high-speed AoA applies
 *
 * Above this speed, AoA offset is at its minimum (cruise configuration).
 * Between the low and high thresholds, AoA is linearly interpolated.
 *
 * Default: 350 knots
 */
export const AOA_HIGH_SPEED_THRESHOLD_KNOTS = 350

// ============================================================================
// PROGRESSIVE LANDING/DEPARTURE BLENDING
// ============================================================================

/**
 * Altitude AGL (meters) where landing blend toward terrain begins
 *
 * When aircraft is descending and below this altitude, we start progressively
 * blending from reported altitude toward terrain-clamped height. This creates
 * a smooth transition during landing instead of an abrupt "snap" to ground.
 *
 * Default: 50 meters (~165 feet) - covers short final approach
 */
export const LANDING_BLEND_START_AGL = 50

/**
 * Altitude AGL (meters) where landing blend is complete (fully on terrain)
 *
 * At this altitude and below, the aircraft is fully blended to terrain height.
 * Should be low enough that aircraft appears to touch down smoothly.
 *
 * Default: 10 meters (~33 feet)
 */
export const LANDING_BLEND_END_AGL = 10

/**
 * Descent rate threshold (m/min) to trigger landing blend
 *
 * Aircraft must be descending faster than this rate (negative value) to
 * activate the progressive landing blend. Prevents blending during level
 * flight at low altitude (e.g., low passes, pattern work).
 *
 * Default: -50 m/min (~164 fpm) - light descent triggers blend
 * Note: Typical approach is 180-250 m/min (600-800 fpm)
 */
export const LANDING_BLEND_DESCENT_RATE = -50

/**
 * Altitude AGL (meters) where departure blend toward reported altitude begins
 *
 * When aircraft is on ground/low altitude and reported altitude starts rising
 * above terrain, we progressively blend from terrain toward reported altitude.
 *
 * Default: 5 meters - accounts for GPS error during ground roll
 */
export const DEPARTURE_BLEND_START_AGL = 5

/**
 * Altitude AGL (meters) where departure blend is complete (fully on reported)
 *
 * At this altitude, aircraft uses full reported altitude.
 *
 * Default: 35 meters (~115 feet) - generous transition zone
 */
export const DEPARTURE_BLEND_END_AGL = 35

// ============================================================================
// SPOILERS, REVERSERS AND WHEEL SPIN (utils/surfaceAnimationController.ts)
// ============================================================================

/** Groundspeed above which spoilers deploy at touchdown and reversers run; both stow at or below it (knots) */
export const SURFACE_DEPLOY_MIN_GROUNDSPEED_KTS = 60

/** Seconds out of ground contact before a new contact counts as a touchdown; a shorter loss is a contact flicker */
export const SURFACE_TOUCHDOWN_ARM_SECONDS = 2

/** Seconds for the spoilers to deploy fully */
export const SPOILER_DEPLOY_SECONDS = 1

/** Seconds for the spoilers to stow fully */
export const SPOILER_STOW_SECONDS = 1.5

/** Seconds after touchdown before the reversers deploy */
export const REVERSER_DELAY_SECONDS = 1.5

/** Seconds for the reverser sleeves to travel fully, either way */
export const REVERSER_TRAVEL_SECONDS = 2

/** Seconds over which the wheel spin coasts linearly to zero after liftoff */
export const WHEEL_COAST_SECONDS = 5

/**
 * In replay, a forward data-time step longer than this (seconds) is a seek; a backward step is a seek in any mode.
 * A seek snaps the surfaces to their targets and keeps the wheel phase. Live, a longer gap just continues.
 */
export const SURFACE_SEEK_SECONDS = 5

/** Knots the groundspeed may rise above its minimum since touchdown before the rollout counts as a touch-and-go */
export const SURFACE_TOUCH_AND_GO_SPEEDUP_KTS = 10

/**
 * Groundspeed above which the spoilers and reversers still go out when a rejected takeoff is told (knots). Under it they
 * would be called back at REJECTED_TAKEOFF_STOW_KTS before they were out.
 */
export const REJECTED_TAKEOFF_DEPLOY_MIN_KTS = 50

/** Groundspeed at or below which both stow after a rejected takeoff (knots) */
export const REJECTED_TAKEOFF_STOW_KTS = 40

/**
 * Seconds of data time over which the groundspeed change decides whether the aircraft is decelerating, for the
 * reversers. Measured by the surface controller itself, so it holds on slow frames and fast replay.
 */
export const SURFACE_DECELERATION_WINDOW_SECONDS = 0.5

/**
 * The ground blend weight from which a source without a height above ground (VATSIM, RealTraffic) counts as drawn
 * fully on the terrain. The spoilers, reversers and wheels read it while the landing blend draws the aircraft down, and
 * the phase detector reads it for a source that reports no ground contact. The gear's contact is the looser "more than
 * halfway" of `inContact`, which also stands for the surfaces in the departure blend and the ground cases.
 */
export const DRAWN_ON_TERRAIN_BLEND_WEIGHT = 0.99

/** Wheel radius of regional types (wingspan up to WHEEL_RADIUS_REGIONAL_MAX_WINGSPAN_M), meters */
export const WHEEL_RADIUS_REGIONAL_M = 0.45

/** Wheel radius of narrowbody types, and of types whose wingspan is unknown, meters */
export const WHEEL_RADIUS_NARROWBODY_M = 0.55

/** Wheel radius of widebody types (wingspan over WHEEL_RADIUS_NARROWBODY_MAX_WINGSPAN_M), meters */
export const WHEEL_RADIUS_WIDEBODY_M = 0.7

/** Largest wingspan of a regional type for the wheel radius, meters */
export const WHEEL_RADIUS_REGIONAL_MAX_WINGSPAN_M = 30

/** Largest wingspan of a narrowbody type for the wheel radius, meters */
export const WHEEL_RADIUS_NARROWBODY_MAX_WINGSPAN_M = 42
