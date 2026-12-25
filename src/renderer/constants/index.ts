/**
 * Central constants barrel export
 *
 * This file provides a single entry point for importing constants from across
 * the application. All constants are organized into domain-specific files.
 *
 * @example
 * // Import specific constants
 * import { FOV_DEFAULT, VATSIM_POLL_INTERVAL } from '@/constants'
 *
 * // Or import everything from a domain
 * import * as CameraConstants from '@/constants/camera'
 */

// ============================================================================
// RENDERING CONSTANTS
// ============================================================================

export {
  // Aircraft model pool
  AIRCRAFT_POOL_SIZE,
  // Aircraft interpolation
  AOA_HIGH_SPEED_THRESHOLD_KNOTS,
  AOA_LOW_SPEED_THRESHOLD_KNOTS,
  AOA_OFFSET_HIGH_SPEED_DEGREES,
  AOA_OFFSET_LOW_SPEED_DEGREES,
  // Facade shader
  BUILDING_LOOKUP_BUILD_BUDGET_MS,
  DEPARTURE_BLEND_END_AGL,
  DEPARTURE_BLEND_START_AGL,
  FACADE_BASE_BAND_M,
  FACADE_BAY_WIDTH_M,
  FACADE_FADE_END,
  FACADE_FADE_START,
  FACADE_FLOOR_HEIGHT_M,
  FACADE_PARAPET_M,
  FACADE_PIER_M,
  FACADE_ROOF_COS,
  FACADE_WINDOW_HI,
  FACADE_WINDOW_LO,
  FACE_BUILD_CHUNK_PLANE_TESTS,
  FACE_BUILD_CHUNK_TRIANGLES,
  FACE_GATE_COS,
  FACE_JOIN_GAP_M,
  FACE_LEAN_SLOPE,
  FACE_LINK_CHUNK_WORK,
  FACE_PLANE_MERGE_M,
  FACE_PLANE_TOL_M,
  FACE_S_TOL_M,
  FACE_STRONG_ALTITUDE_M,
  FACE_TOP_JUMP_M,
  FACE_VERTICAL_COS,
  FACES_PER_FEATURE_MAX,
  FACES_PER_TILE_MAX,
  FALLBACK_FLARE_PITCH_DEGREES,
  // Colors
  FALLBACK_MODEL_COLOR,
  FLARE_START_ALTITUDE_METERS,
  FSLTL_MODEL_HEIGHT_OFFSET,
  // Aircraft positioning
  GROUND_AIRCRAFT_TERRAIN_OFFSET,
  GROUNDSPEED_THRESHOLD_KNOTS,
  HEIGHT_TRANSITION_LERP_FACTOR,
  // Rendering performance
  LABEL_CENTER_SCREEN_THRESHOLD_PX,
  LABEL_PROJECTION_MIN_DISTANCE_M,
  LANDING_BLEND_DESCENT_RATE,
  LANDING_BLEND_END_AGL,
  LANDING_BLEND_START_AGL,
  MAX_HEADING_RATE_DEG_PER_SEC_AIR,
  MAX_HEADING_RATE_DEG_PER_SEC_GROUND,
  MAX_PITCH_DEGREES,
  MAX_PITCH_RATE_DEG_PER_SEC,
  MAX_ROLL_DEGREES,
  MAX_ROLL_RATE_DEG_PER_SEC,
  MODEL_POOL_SIZE,
  NOSEWHEEL_LOWERING_LERP_FACTOR,
  PITCH_RATE_MULTIPLIER,
  ROLL_RATE_MULTIPLIER,
  RUN_CLOSE_BOTTOM_M,
  RUN_CLOSE_FACE_SHARE_MAX,
  RUN_CLOSE_LINKS_PER_END,
  RUN_CLOSE_SHARE_MAX,
  RUN_CLOSE_TOP_M,
  RUN_CLOSE_TURN_DEG,
  RUN_LINK_M,
  RUN_STEP_HIGH_MIN_M,
  RUN_STEP_MIN_M,
  RUN_TURN_DEG,
  SHADOW_COLOR,
  SHADOW_DISC_RADIUS,
  // Shadow configuration
  SHADOW_MAX_DISTANCE_KM,
  TERRAIN_SMOOTHING_LERP_FACTOR,
  TOWER_STRIP_MIN_M,
} from './rendering'

// ============================================================================
// CAMERA CONSTANTS
// ============================================================================

export {
  // Airport transition
  AIRPORT_FLYTO_DURATION,
  // Camera speeds
  CAMERA_MOVE_SPEED_MULTIPLIER,
  CAMERA_ROTATION_SPEED,
  CAMERA_ZOOM_SPEED,
  // Follow mode
  FOLLOW_ZOOM_DEFAULT,
  FOLLOW_ZOOM_MAX,
  FOLLOW_ZOOM_MIN,
  FOV_DEFAULT,
  FOV_MAX,
  // FOV limits
  FOV_MIN,
  GLOBE_FLYTO_DURATION,
  // Globe view (main menu)
  GLOBE_VIEW_HEIGHT,
  // Heading
  HEADING_DEFAULT,
  ORBIT_DISTANCE_DEFAULT,
  ORBIT_DISTANCE_MAX,
  // Orbit mode
  ORBIT_DISTANCE_MIN,
  ORBIT_HEADING_DEFAULT,
  ORBIT_PITCH_DEFAULT,
  ORBIT_PITCH_MAX,
  ORBIT_PITCH_MIN,
  PITCH_DEFAULT,
  PITCH_MAX,
  // Pitch limits
  PITCH_MIN,
  // Top-down view
  TOPDOWN_ALTITUDE_DEFAULT,
  TOPDOWN_ALTITUDE_MAX,
  TOPDOWN_ALTITUDE_MIN,
} from './camera'

// ============================================================================
// API CONSTANTS
// ============================================================================

export {
  AIRPORTS_DB_URL,
  // Retry configuration
  API_MAX_RETRIES,
  API_RETRY_DELAY,
  AVIATION_WEATHER_URL,
  NEAREST_METAR_THROTTLE,
  POSITION_CHANGE_THRESHOLD,
  // Caching
  TILE_CACHE_TTL,
  VATSIM_ACTUAL_UPDATE_INTERVAL,
  // API endpoints
  VATSIM_DATA_URL,
  // VATSIM polling
  VATSIM_POLL_INTERVAL,
  // Weather refresh
  WEATHER_REFRESH_INTERVAL,
} from './api'

// ============================================================================
// BABYLON.JS CONSTANTS
// ============================================================================

export {
  CAMERA_MAX_Z,
  // Scene and camera
  CAMERA_MIN_Z,
  DIRECTIONAL_LIGHT_INTENSITY,
  HEMISPHERIC_LIGHT_GROUND_COLOR,
  // Lighting
  HEMISPHERIC_LIGHT_INTENSITY,
  // Unit conversions
  STATUTE_MILES_TO_METERS,
} from './babylon'

// ============================================================================
// REPLAY CONSTANTS
// ============================================================================

export {
  // Memory estimates
  BYTES_PER_AIRCRAFT_STATE,
  DEFAULT_PLAYBACK_SPEED,
  DEFAULT_REPLAY_DURATION_MINUTES,
  estimateReplayMemoryMB,
  MAX_REPLAY_DURATION_MINUTES,
  MIN_REPLAY_DURATION_MINUTES,
  // Playback configuration
  PLAYBACK_SPEEDS,
  PLAYBACK_UI_UPDATE_INTERVAL_MS,
  // Export file format
  REPLAY_EXPORT_VERSION,
  REPLAY_FILE_EXTENSION,
  REPLAY_FILE_PREFIX,
  // Snapshot configuration
  SNAPSHOT_INTERVAL_MS,
} from './replay'

// ============================================================================
// UNIT CONVERSIONS
// ============================================================================

export { KNOTS_TO_MS } from './units'

// ============================================================================
// WEATHER INTERPOLATION CONSTANTS
// ============================================================================

export {
  // Auto-airport switching
  AUTO_SWITCH_CHECK_INTERVAL_MS,
  AUTO_SWITCH_HYSTERESIS_NM,
  AUTO_SWITCH_MIN_DISTANCE_NM,
  CLOUD_ALTITUDE_BAND_FEET,
  CLOUD_CEILING_COVERAGE_THRESHOLD,
  // Cesium cloud and fog stage
  CLOUD_THICKNESS_BY_TYPE_M,
  CLOUD_THICKNESS_DEFAULT_M,
  INTERPOLATION_DISTANCE_POWER,
  INTERPOLATION_MIN_WEIGHT,
  INTERPOLATION_POSITION_THRESHOLD_DEG,
  INTERPOLATION_RADIUS_NM,
  // Interpolation settings
  INTERPOLATION_STATION_COUNT,
  INTERPOLATION_UPDATE_THROTTLE_MS,
  // Lightning
  LIGHTNING_CLOUD_HEIGHT_FRACTION,
  LIGHTNING_DISTANCE_MAX_M,
  LIGHTNING_DISTANCE_MIN_M,
  LIGHTNING_IN_VIEW_PROBABILITY,
  LIGHTNING_INTERVAL_MAX,
  LIGHTNING_INTERVAL_MIN,
  LIGHTNING_MULTI_FLASH_MAX,
  LIGHTNING_MULTI_FLASH_PROBABILITY,
  LIGHTNING_NO_CLOUD_HEIGHT_M,
  LIGHTNING_SKY_GLOW_PEAK,
  LIGHTNING_STRENGTH_FLOOR,
  LIGHTNING_STROKE_DECAY_MS,
  LIGHTNING_STROKE_SPACING_MS,
  LIGHTNING_STROKE_STRENGTH_MIN,
  // Weather hysteresis
  THUNDERSTORM_CESSATION_DELAY,
  THUNDERSTORM_ONSET_DELAY,
  WEATHER_CAMERA_JUMP_DEG,
  WEATHER_DAYLIGHT_END_SINE,
  WEATHER_DAYLIGHT_START_SINE,
  WEATHER_STAGE_AIRPORT_REANCHOR_DISTANCE_M,
  WEATHER_STAGE_FOG_EASE_MS,
  WEATHER_STAGE_FOG_GLOW,
  WEATHER_STAGE_FOG_TINTS,
  WEATHER_STAGE_FULL_FOG_VISIBILITY_SM,
  WEATHER_STAGE_GROUND_BLEND_MS,
  WEATHER_STAGE_INSET_FULL_AREA_RATIO,
  WEATHER_STAGE_INSET_RESIZE_SETTLE_MS,
  WEATHER_STAGE_INSET_STEP_DOWN_AREA_RATIO,
  WEATHER_STAGE_MAX_LAYERS,
  WEATHER_STAGE_MIN_VISIBILITY_SM,
  WEATHER_STAGE_NO_FOG_VISIBILITY_SM,
  WEATHER_STAGE_NOISE_ORIGIN_RESET_M,
  WEATHER_STAGE_PRESETS,
  WEATHER_STAGE_REANCHOR_CHECK_MS,
  WEATHER_STAGE_REANCHOR_DISTANCE_M,
  WEATHER_STAGE_SUN_SHADE_COVERAGE,
  WET_GROUND_LOOK,
  type WeatherStageQuality,
  type WetGroundLook,
} from './weather'

// ============================================================================
// LIGHTING / NIGHT DARKENING CONSTANTS
// ============================================================================

export {
  // Cesium environment map
  ENVIRONMENT_MAP_GROUND_COLOR,
  // Facade night curve and building direct light
  FACADE_NIGHT_END_SIN,
  FACADE_NIGHT_START_SIN,
  NIGHT_BRIGHTNESS_CIVIL,
  // Imagery brightness values
  NIGHT_BRIGHTNESS_MIN,
  NIGHT_BRIGHTNESS_TWILIGHT,
  NIGHT_GAMMA_BOOST,
  // Weather particle pre-warming
  PARTICLE_PREWARM_JUMP_THRESHOLD,
  SUN_ELEVATION_CIVIL_TWILIGHT,
  // Sun elevation thresholds
  SUN_ELEVATION_DAY,
  SUN_ELEVATION_NAUTICAL_TWILIGHT,
  SUN_ELEVATION_NIGHT,
  // Performance
  SUN_POSITION_UPDATE_INTERVAL,
} from './lighting'

// ============================================================================
// FLIGHT PHASE CONSTANTS
// ============================================================================

export {
  ACCEL_WINDOW_MAX_SPAN_MS,
  ACCEL_WINDOW_MS,
  ACCELERATION_HYSTERESIS,
  DISPLAY_TIME_REGRESSION_TOLERANCE_MS,
  DISTANCE_HYSTERESIS,
  FEET_TO_METERS,
  GO_AROUND_APPROACH_WINDOW_MS,
  GO_AROUND_CLIMB_FPM,
  GO_AROUND_DISTANCE_NM,
  LEVEL_TOUCHDOWN_MAX_AGL_FT,
  METERS_TO_FEET,
  MIN_OBSERVATIONS_FOR_ANALYSIS,
  PHASE_DWELL_TIMES,
  ROLL_ACCELERATION_MIN_SPEED_KTS,
  ROLL_MIN_SPEED_KTS,
  ROLL_PHASE_SCORES,
  STICKY_PHASE_EXIT_TIMES,
  STOPPED_SPEED_KTS,
  SUSTAINED_APPROACH_THRESHOLD_MS,
  TOUCHDOWN_AGL_FT,
} from './flightPhase'

// ============================================================================
// AIRCRAFT TIMELINE CONSTANTS
// ============================================================================

export {
  AIRCRAFT_TIMEOUT,
  CADENCE_ANY_MOTION_MAX_MS,
  CONTACT_ENTER_HEIGHT_METERS,
  CONTACT_EXIT_HEIGHT_METERS,
  CONTACT_HOLD_MAX_ARM_STEP_M,
  CONTACT_HOLD_MS,
  DISPLAY_TIME_MIN_RATE,
  DRAW_RANGE_MARGIN_NM,
  DROP_CONTACT_EASE_MS,
  DROP_CONTACT_EXIT_HEIGHT_METERS,
  DROP_CONTACT_MAX_HEIGHT_METERS,
  DROP_CONTACT_REST_DROP_HEIGHT_METERS,
  DROP_CONTACT_SEEK_MS,
  DROP_CONTACT_SETTLE_MIN_SAMPLES,
  DROP_CONTACT_SETTLE_SPAN_MS,
  DROP_HOLD_RELEASE_MS,
  DYNAMIC_DELAY_EXTRAPOLATION_BUMP_MS,
  DYNAMIC_DELAY_EXTRAPOLATION_DECAY_RATE,
  DYNAMIC_DELAY_INTERVAL_WINDOW,
  DYNAMIC_DELAY_JITTER_BUFFER_MS,
  DYNAMIC_DELAY_MAX_DECREASE_RATE,
  DYNAMIC_DELAY_MAX_ELAPSED_MS,
  DYNAMIC_DELAY_MAX_INCREASE_RATE,
  DYNAMIC_DELAY_MAX_MS,
  DYNAMIC_DELAY_MIN_MS,
  DYNAMIC_DELAY_MIN_OBSERVATIONS,
  DYNAMIC_DELAY_STOPPED_DECREASE_RATE,
  LISTED_AIRCRAFT_TIMEOUT_MS,
  MAX_EXTRAPOLATION_TIME,
  MAX_OBSERVATION_AGE_MS,
  MAX_OBSERVATIONS_PER_AIRCRAFT,
  MIN_OBSERVATION_INTERVAL,
  PRUNE_INTERVAL,
  RAISED_REST_FADE_END_METERS,
  RAISED_REST_FADE_START_METERS,
  RAISED_REST_MAX_HEIGHT_METERS,
  RAISED_REST_MAX_SPEED_KTS,
  RAISED_REST_SPAN_MS,
  RESTING_HEIGHT_EASE_MS,
  RESTING_HEIGHT_MAX_GROUNDSPEED_KTS,
  RESTING_HEIGHT_MAX_SAMPLE_METERS,
  RESTING_HEIGHT_MAX_TALL_SAMPLE_METERS,
  RESTING_HEIGHT_MIN_SAMPLE_METERS,
  RESTING_HEIGHT_MIN_SAMPLES,
  RESTING_HEIGHT_SAMPLE_WINDOW,
  SOURCE_DISPLAY_DELAYS,
  TYPE_REST_CONFIRM_MAX_OFFSET_METERS,
  TYPE_REST_CONFIRM_MAX_STEP_METERS,
  VATSIM_MOVING_MIN_SPEED_KTS,
  VERY_TALL_TYPES,
  VNAS_CADENCE_MS,
  VNAS_PREFERENCE_THRESHOLD_MS,
  VNAS_STOP_WINDOW_MS,
} from './aircraft-timeline'

// ============================================================================
// GRAPHICS QUALITY LEVELS
// ============================================================================

export { QUALITY_LEVELS, SETTINGS_PRESETS } from './qualityLevels'

// ============================================================================
// ROTORCRAFT TYPES (generated)
// ============================================================================

export { isRotorcraftType, ROTORCRAFT_TYPES } from './rotorcraftTypes'

// ============================================================================
// VNAS CONSTANTS
// ============================================================================

export { VNAS_ENVIRONMENT_OPTIONS, type VnasEnvironmentOption } from './vnas'
