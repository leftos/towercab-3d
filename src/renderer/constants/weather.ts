/**
 * Weather interpolation constants
 *
 * Configuration for METAR weather interpolation and auto-airport switching features.
 */

import type { Obscuration, PrecipitationState, WeatherQualityPreset } from '@/types'

// ============================================================================
// WEATHER INTERPOLATION
// ============================================================================

/**
 * Number of METAR stations to use for interpolation
 * More stations = smoother transitions, for the same requests: one box brings every station in reach
 */
export const INTERPOLATION_STATION_COUNT = 3

/**
 * Maximum search radius for METAR stations in nautical miles
 * Stations beyond this distance are not considered
 */
export const INTERPOLATION_RADIUS_NM = 100

/**
 * Exponent for inverse distance weighting
 * - 1 = linear (1/d)
 * - 2 = inverse square (1/d^2) - default, gives more weight to closer stations
 * - 3 = inverse cube (1/d^3) - heavily weighted toward nearest
 */
export const INTERPOLATION_DISTANCE_POWER = 2

/**
 * Minimum weight threshold for including a station
 * Stations with weight below this are excluded from interpolation
 */
export const INTERPOLATION_MIN_WEIGHT = 0.05

/**
 * Altitude band for matching cloud layers when interpolating (feet)
 * Cloud layers within this altitude difference are considered the same layer
 */
export const CLOUD_ALTITUDE_BAND_FEET = 500

/**
 * Throttle interval for weather interpolation updates (ms)
 * Limits how often interpolation is recalculated as camera moves
 */
export const INTERPOLATION_UPDATE_THROTTLE_MS = 2000

/**
 * Minimum distance camera must move before re-fetching weather (degrees)
 * Approximately 0.05 degrees = 3 nautical miles
 */
export const INTERPOLATION_POSITION_THRESHOLD_DEG = 0.05

// ============================================================================
// METAR REQUESTS
// ============================================================================

/**
 * How far the box of a METAR request reaches from its centre, in nautical miles
 * The part beyond INTERPOLATION_RADIUS_NM is how far a place may lie from the centre and still be answered by the box
 */
export const METAR_BOX_HALF_SIDE_NM = 150

/**
 * How long a box of METARs is used after it was asked for (ms)
 * Shorter than WEATHER_REFRESH_INTERVAL, so that each refresh asks for new reports
 */
export const METAR_BOX_MAX_AGE_MS = 240_000

/**
 * How long a METAR request that has no answer yet is waited on for a later question too (ms)
 * After that the question is asked again, so that a stalled request holds up nobody else
 */
export const METAR_SHARED_REQUEST_MAX_AGE_MS = 15_000

/**
 * How long ago a report may have been asked for that is given when the request for a newer one fails (ms)
 */
export const METAR_FALLBACK_MAX_AGE_MS = 3_600_000

/**
 * The most reports the API gives in one answer
 * An answer with this many may leave stations out
 */
export const METAR_BOX_MAX_ENTRIES = 400

/**
 * How long no METAR request is made after the API refused one for its rate limit (ms)
 */
export const METAR_RATE_LIMIT_HOLD_MS = 60_000

// ============================================================================
// AUTO-AIRPORT SWITCHING
// ============================================================================

/**
 * Interval for checking camera distance to airports (ms)
 * Lower = more responsive but more CPU usage
 */
export const AUTO_SWITCH_CHECK_INTERVAL_MS = 2000

/**
 * Hysteresis distance for preventing rapid airport switching (nm)
 * Must move this far past the nearest airport boundary before switching back
 */
export const AUTO_SWITCH_HYSTERESIS_NM = 5

/**
 * Minimum distance from current airport before considering a switch (nm)
 * Prevents switching when very close to current airport
 */
export const AUTO_SWITCH_MIN_DISTANCE_NM = 2

// ============================================================================
// WEATHER HYSTERESIS
// ============================================================================

/**
 * Hysteresis threshold for thunderstorm activation (seconds)
 */
export const THUNDERSTORM_ONSET_DELAY = 1.0

/**
 * Hysteresis threshold for thunderstorm deactivation (seconds)
 */
export const THUNDERSTORM_CESSATION_DELAY = 8.0

/** Camera move between two weather updates, in degrees of latitude (about 5 NM), that counts as a jump */
export const WEATHER_CAMERA_JUMP_DEG = 0.083

// ============================================================================
// LIGHTNING
// ============================================================================

/** Shortest time from one flash's start to the next (seconds) */
export const LIGHTNING_INTERVAL_MIN = 4

/** Longest time from one flash's start to the next (seconds) */
export const LIGHTNING_INTERVAL_MAX = 12

/** Chance that a flash falls within the camera's horizontal field of view instead of anywhere around */
export const LIGHTNING_IN_VIEW_PROBABILITY = 0.5

/** Chance of each further stroke after a flash's first */
export const LIGHTNING_MULTI_FLASH_PROBABILITY = 0.3

/** Most strokes in one flash */
export const LIGHTNING_MULTI_FLASH_MAX = 3

/** Time from one stroke of a flash to the next (milliseconds) */
export const LIGHTNING_STROKE_SPACING_MS = 180

/** Time over which a stroke's light falls to 1/e (milliseconds) */
export const LIGHTNING_STROKE_DECAY_MS = 110

/** Weakest a further stroke can be, against the first stroke's 1 */
export const LIGHTNING_STROKE_STRENGTH_MIN = 0.6

/** Strength below which a flash counts as dark, so the weather stage stops drawing it */
export const LIGHTNING_STRENGTH_FLOOR = 0.004

/** Nearest a flash falls to the camera (meters) */
export const LIGHTNING_DISTANCE_MIN_M = 2000

/** Farthest a flash falls from the camera (meters) */
export const LIGHTNING_DISTANCE_MAX_M = 20000

/** Farthest a flash turns from its bearing to start inside a cumulonimbus, degrees */
export const LIGHTNING_CLOUD_BEARING_MAX_DEG = 30

/** Bearings of two clouds that count as one, degrees: the flash takes the nearer cloud */
export const LIGHTNING_BEARING_TIE_DEG = 1

/** Height of a flash inside its cloud layer, the cumulonimbus or else the top one, as a fraction of its thickness above its base */
export const LIGHTNING_CLOUD_HEIGHT_FRACTION = 0.45

/** Height of a flash above the ground when no cloud layer is drawn (meters) */
export const LIGHTNING_NO_CLOUD_HEIGHT_M = 1800

/** Mix toward white at the center of the sky glow, at full strength, when no broken or overcast layer is drawn */
export const LIGHTNING_SKY_GLOW_PEAK = 0.35

// ============================================================================
// CESIUM CLOUD AND FOG STAGE
// ============================================================================

/**
 * Optical depth of the fog over the reported visibility: the distance at which 5 percent
 * of the contrast is left (WMO-No. 8, Part I, chapter 9).
 */
export const METAR_VISIBILITY_OPTICAL_DEPTH = Math.log(20)

/**
 * Knobs of the Cesium cloud and fog post-process stage and of the drawn rain and snow at
 * one quality preset.
 *
 * - `steps`: raymarch steps per cloud layer crossing (shader maximum 256)
 * - `resolutionScale`: cloud pass resolution relative to the canvas (0.25..1); read when
 *   the stage is created, independent of the canvas's own resolution
 * - `densityScale`: cloud extinction per meter at full density
 * - `fogExtinction`: multiplier on `METAR_VISIBILITY_OPTICAL_DEPTH`; 1 is the reported visibility
 * - `fogHeightScale`: height in meters over which fog density falls by 1/e
 * - `radius`: radius in meters around the anchor that cloud layers cover
 * - `precipitationShare`: the share of the drops and flakes of High that this preset draws
 * - `depthAwareUpsample`: whether the clouds' edges are held to the scene's when the cloud pass is
 *   scaled up to the canvas; without it the scaling is bilinear
 * - `stepCap`: how short the march's steps through a sheet are held, and the noise read no finer than them: a step is
 *   at most `perM` of its distance, and `leastM` meters where that is less; null leaves the steps even
 */
export interface WeatherStageQuality {
  readonly steps: number
  readonly resolutionScale: number
  readonly densityScale: number
  readonly fogExtinction: number
  readonly fogHeightScale: number
  readonly radius: number
  readonly precipitationShare: number
  readonly depthAwareUpsample: boolean
  readonly stepCap: { readonly leastM: number; readonly perM: number } | null
}

/**
 * Knobs of the stage per quality preset. Only the cost knobs (steps, resolutionScale,
 * radius, precipitationShare, depthAwareUpsample, stepCap) differ; the look knobs (densityScale, fogExtinction,
 * fogHeightScale) are equal. `precipitationShare` is the share of the drops and flakes of
 * High that this preset draws, a cost knob like steps, resolutionScale and radius.
 *
 * High: the deck curves down with the earth, so from a tower cab an overcast base at
 * 2,000 ft ends about 0.15 deg above the horizon at 100 km (a flat 40 km deck leaves a
 * degree of clear sky). About 120 km would reach the horizon, but would need 144 steps at
 * the same step length; 100 km keeps the sliver small for 120 steps, which keep the step
 * length of 48 steps over 40 km. Medium and Low trade a wider band of clear sky at the
 * horizon and a coarser cloud pass for frame time.
 */
export const WEATHER_STAGE_PRESETS: Readonly<Record<WeatherQualityPreset, WeatherStageQuality>> = {
  low: {
    steps: 48,
    resolutionScale: 0.25,
    densityScale: 0.04,
    fogExtinction: 1.0,
    fogHeightScale: 400,
    radius: 40000,
    precipitationShare: 0.45,
    depthAwareUpsample: false,
    stepCap: null,
  },
  medium: {
    steps: 72,
    resolutionScale: 0.375,
    densityScale: 0.04,
    fogExtinction: 1.0,
    fogHeightScale: 400,
    radius: 60000,
    precipitationShare: 0.75,
    depthAwareUpsample: false,
    stepCap: null,
  },
  high: {
    steps: 120,
    resolutionScale: 0.5,
    densityScale: 0.04,
    fogExtinction: 1.0,
    fogHeightScale: 400,
    radius: 100000,
    precipitationShare: 1,
    depthAwareUpsample: true,
    stepCap: { leastM: 20, perM: 0.002 },
  },
}

/** How strongly wet ground shows; each is a strength at full wetness, 0 for none */
export interface WetGroundLook {
  /** Share of the ground's brightness that goes */
  readonly darken: number
  /** Strength of the sky's sheen, on top of what the viewing angle gives */
  readonly sheen: number
  /** Strength of the mirrored light of buildings, aircraft and lamps; 0 runs no search for it */
  readonly mirror: number
  /** How much more the puddles shine than the ground between them */
  readonly puddles: number
}

/** The look of wet ground */
export const WET_GROUND_LOOK: WetGroundLook = { darken: 0.35, sheen: 0.6, mirror: 1, puddles: 0.4 }

/**
 * The puddles of a film of water, where a noise from 0 to 1 is high: the noise at which one starts, how much higher
 * it is in full, and the share of the ground they cover.
 */
export const FILM_PUDDLES = { noiseFrom: 0.54, noiseSoft: 0.2, share: 0.22 } as const

/** Share of the ground under pools of standing water at most */
export const POOL_TOP_SHARE = 0.5

/** Snow the wind has lifted off the ground: below eye level (DRSN), or higher (BLSN) */
export type BlowingSnowKind = NonNullable<PrecipitationState['blowingSnow']>

/** Shares of the wind that the gust patches and the groups of streaming snow go with */
export interface BlowingSnowSpeeds {
  gusts: number
  groups: number
}

interface BlowingSnowLook {
  speeds: BlowingSnowSpeeds
  /** Thickness, seen from straight above, of the snow that streams over the ground, and of the body of snow over it */
  ground: number
  body: number
  /** How strong the pattern is between the gusts and in them */
  gusts: readonly [number, number]
  /** The most that the snow over the ground hides */
  mostHidden: number
}

/** Drifting and blowing snow, which streams over the ground with the wind. The strengths are set by eye. */
export const BLOWING_SNOW = {
  /** Meters that each tiling picture spans along and across the wind */
  gustTileM: [512, 256],
  groupTileM: [256, 128],
  /** Mean of each picture, 0 to 1 */
  gustMean: 0.17,
  groupMean: 0.38,
  /** Mean strength that the two pictures together are scaled to */
  patternMean: 0.35,
  /** A wind this far off the pattern's axis, degrees, brings a pattern along the new one, which takes this long, seconds */
  turnDeg: 10,
  turnS: 8,
  /**
   * Between these heights over the ground under the camera the snow fades out, meters: on terrain, where a runway that
   * lies higher keeps it and hills do not, and on what is built on it, whose roofs stay clear
   */
  groundBandM: { terrain: [40, 80], built: [3, 6] },
  /** Height up to which the body is at its full density, and where it ends, meters */
  bodyM: [4, 8],
  /** How much thicker the body is drawn in front of aircraft and other models */
  onModels: 2,
  drifting: {
    speeds: { gusts: 0.85, groups: 0.65 },
    ground: 0.06,
    body: 0,
    gusts: [0.5, 1.6],
    mostHidden: 0.85,
  } as BlowingSnowLook,
  blowing: {
    speeds: { gusts: 0.9, groups: 0.7 },
    ground: 0.08,
    body: 0.06,
    gusts: [1, 1.3],
    mostHidden: 1,
  } as BlowingSnowLook,
} as const

/**
 * Splashes of rain on wet ground, at their real size. The sizes and times follow a drop's splash; the
 * strengths and the rate scale are set by eye.
 */
export const WET_GROUND_SPLASHES = {
  /** Side of a ground cell, which holds one splash at a time, meters */
  cellM: 0.3,
  /** Cells after which the splash pattern repeats */
  cellWrap: 1024,
  /** Least distance of a splash's middle from its cell's edge, meters */
  marginM: 0.075,
  /** Time from one chance of a splash in a cell to the next, seconds */
  periodS: 0.4,
  /** Periods after which the splash clock starts again */
  wrapPeriods: 1024,
  /** Time a splash lasts, seconds */
  lifeS: 0.25,
  /** Radius of the ring as it starts and as it goes, meters */
  ringFromM: 0.01,
  ringToM: 0.055,
  /** Width of the ring's soft edge on either side, meters, where a pixel is smaller */
  softM: 0.006,
  /** Share of the sky's light a new ring adds */
  ringStrength: 0.8,
  /** Radius of the speck in the middle, meters */
  speckM: 0.012,
  /** Share of the sky's light a new speck adds */
  speckStrength: 0.9,
  /** Share of the splash's life the speck lasts */
  speckLife: 0.3,
  /** Rain rate at which 1 - 1/e of the chances splash, millimetres an hour */
  rateScaleMmH: 6,
  /** Distance from which the splashes fade out, meters */
  fadeM: 15,
  /** Distance at which the splashes are gone, meters: set by the camera's nearness to the ground */
  endM: 25,
  /** Height off the ground up to which splashes are drawn in full, meters */
  groundBandM: 0.75,
  /** Height off the ground at which they are gone, meters */
  groundBandEndM: 1.5,
} as const

/** How many droplets heavy rain leaves on the tower cab glass; each share is of the places a droplet can be, 0 to 1 */
export interface CabGlassLook {
  /** Size of every drop and streak against the angles given for them; the share of the glass under a drop stays */
  readonly dropSize: number
  readonly smallBeads: number
  readonly mediumBeads: number
  readonly largeBeads: number
  /** Share of the streak columns with a running drop */
  readonly streaks: number
  /** Width of a streak column, thousandths of a radian */
  readonly streakColumnMrad: number
  /** Mean radius of a running drop, thousandths of a radian */
  readonly streakHeadMrad: number
}

/** The look of rain on the tower cab glass: about 13 percent of it is under a drop in heavy rain */
export const CAB_GLASS_LOOK: CabGlassLook = {
  dropSize: 0.42,
  smallBeads: 0.65,
  mediumBeads: 0.5,
  largeBeads: 0.1,
  streaks: 0.75,
  streakColumnMrad: 40,
  streakHeadMrad: 4.5,
}

/** Inset area, as a fraction of the main viewport's, from which an inset uses the main view's preset */
export const WEATHER_STAGE_INSET_FULL_AREA_RATIO = 0.5

/** Inset area fraction from which an inset uses one preset below the main view's; under it, Low */
export const WEATHER_STAGE_INSET_STEP_DOWN_AREA_RATIO = 0.15

/** Quiet time after an inset's or the main viewport's drawn size changes before the inset's share is measured again, in ms */
export const WEATHER_STAGE_INSET_RESIZE_SETTLE_MS = 300

/**
 * How the clouds are shaped from the two noise cubes (`utils/cloudNoise.ts`). `low`, `high` and `edgeGain` are
 * set so that each cover code covers the share of the sky it stands for; a change of any value here, or of the
 * noise, calls for measuring those shares again.
 */
export const CLOUD_NOISE = {
  /** Size in the sky of the shape cube, meters: its largest masses are a quarter of it */
  shapeTileM: { acrossM: 10000, upM: 5000 },
  /**
   * How far up the cube the lookup climbs per meter east and north, so that neighbouring repeats are cut through it at
   * different heights and look different
   */
  shapeSlant: { east: 0.21, north: 0.095 },
  /** Size of the second, larger lookup that keeps far repeats from looking alike, meters */
  wideTileM: 31000,
  /** How far that lookup moves the noise, as a share of its whole range */
  wideShare: 0.5,
  /** Size of the detail cube, meters, and of its second, finer lookup */
  detailTileM: { acrossM: 900, upM: 700 },
  fineTileM: { acrossM: 230, upM: 180 },
  /** Strength of the finer lookup against the first */
  fineShare: 0.5,
  /** How much more the detail takes away than it adds, as a share of its strength */
  detailBias: 0.15,
  /** Noise at which a cloud is thinnest and at which it is full */
  low: -0.1,
  high: 1.12,
  /** How steeply a cloud thickens in from its edge */
  edgeGain: 4,
  /** Coverage from which a sheet is overcast and leaves no gap */
  overcastCoverage: 0.95,
  /** Strength of the torn edges, which Low leaves out */
  erosion: 2,
  /**
   * Shares of a slab's height over which what the detail adds fades out: from its base up to `foot`, and from `top` up
   * to its top
   */
  detailRim: { foot: 0.12, top: 0.85 },
  /** Distance from which the detail fades out and at which it is gone, meters */
  detailFadeM: 16000,
  detailEndM: 50000,
  /** Distance up to which the detail is read at its sharpest, meters */
  detailSharpM: 20000,
  /** The same for the finer lookup */
  fineFadeM: 3000,
  fineEndM: 8000,
  /** Distance up to which the shape is read at its sharpest, meters; twice as far it is read half as fine */
  shapeSharpM: 40000,
} as const

/** How long after a failed load of the cloud noise a view asks for it again, ms */
export const CLOUD_NOISE_RETRY_MS = 30000

/** The kinds of cloud a layer is drawn as */
export type CloudForm = 'stratus' | 'stratocumulus' | 'cumulus' | 'toweringCumulus' | 'cumulonimbus'

/** Base above the ground (feet) under which a broken or overcast layer is stratus */
export const STRATUS_BASE_BELOW_FT = 2000

/** Base above the ground (feet) from which few and scattered clouds are flat patches instead of cumulus */
export const CUMULUS_BASE_BELOW_FT = 6500

/** Slab thickness in meters by cloud form and METAR cover code; `other` is for a code not listed */
export const CLOUD_THICKNESS_M: Readonly<Record<CloudForm, Readonly<Record<string, number>> & { other: number }>> = {
  stratus: { BKN: 300, OVC: 400, other: 400 },
  stratocumulus: { FEW: 250, SCT: 350, BKN: 450, OVC: 600, other: 400 },
  cumulus: { FEW: 500, SCT: 700, other: 700 },
  toweringCumulus: { other: 3000 },
  cumulonimbus: { other: 8000 },
}

/** Least height of one layer's base above another's (meters) for cumulus in the lower one to end under it */
export const CLOUD_LAYER_APART_M = 30

/** Share of the way to the next layer's base that clouds growing towards it fill */
export const CLOUD_CAP_SHARE = 0.95

/** Least thickness (meters) a layer above leaves to cumulus */
export const CUMULUS_THICKNESS_MIN_M = 250

/** Least thickness (meters) of a CB and a TCU: a layer above that leaves less does not cut them, they rise through it */
export const CB_THICKNESS_MIN_M = 2000
export const TCU_THICKNESS_MIN_M = 1000

/**
 * How far past the limit between two forms a layer's cover (0..1) or base (feet) goes before its form changes;
 * the base figure also holds how thick a layer above leaves a CB or TCU and whether it cuts clouds off
 */
export const CLOUD_FORM_HOLD = { coverage: 0.04, baseFt: 150 } as const

/** Change of a layer's base (feet) from which it counts as another layer */
export const CLOUD_LAYER_MOVED_FT = 500

/** A sheet of cloud: one field of noise under a threshold */
export interface CloudSheetLook {
  /** Size of the billows against `CLOUD_NOISE.shapeTileM` */
  readonly billow: number
  /** How steeply an overcast sheet thickens with the noise, and what it holds everywhere on top of that */
  readonly overcastGain: number
  readonly overcastFloor: number
  /** What a sheet with gaps holds on top of its noise, so that it leaves the share of the sky it should */
  readonly brokenFloor: number
}

/** Clouds that stand apart, each on a place of the cell map (`cloudCellMap`) */
export interface CloudCellLook {
  readonly billow: number
  /** Mean distance from one cloud to the next, meters */
  readonly cellM: number
  /** How steeply a cloud thickens in from its surface */
  readonly gain: number
  /** How far the billows push its surface in and out, as a share of its half width */
  readonly lumps: number
  /** Its outline from the side: 2 is a dome, more a column with a flatter top */
  readonly column: number
  /** How much lower than the slab the lowest clouds end, as a share of it */
  readonly uneven: number
  /** How much darker than other undersides its underside is, as a share */
  readonly gloom: number
  /** Factor on `CLOUD_CELL_FILL` short of a full sky, so that the billows leave the share as it should be */
  readonly fill: number
  /** The same for clouds that a layer above cuts off, which have no rounded top */
  readonly cutFill: number
}

/** The look of the forms that are sheets */
export const CLOUD_SHEETS: Readonly<Record<'stratus' | 'stratocumulus', CloudSheetLook>> = {
  stratus: { billow: 1.8, overcastGain: 4, overcastFloor: 0.45, brokenFloor: 0.2 },
  stratocumulus: { billow: 1, overcastGain: 1.4, overcastFloor: 0.28, brokenFloor: 0 },
}

/** The look of the forms that are clouds standing apart */
export const CLOUD_CELLS: Readonly<Record<'cumulus' | 'toweringCumulus', CloudCellLook>> = {
  cumulus: {
    billow: 0.3,
    cellM: 2600,
    gain: 5,
    lumps: 0.9,
    column: 2,
    uneven: 0.4,
    gloom: 0.08,
    fill: 1,
    cutFill: 1,
  },
  toweringCumulus: {
    billow: 0.55,
    cellM: 6500,
    gain: 8,
    lumps: 0.8,
    column: 3,
    uneven: 0.4,
    gloom: 0.2,
    fill: 0.79,
    cutFill: 0.83,
  },
}

/** The look of cumulonimbus, each a storm of the storm map (`cloudStormMap`) */
export const CLOUD_STORM = {
  /** Mean distance from one storm to the next, meters, and between those a layer above cuts off, which have no anvil to hold apart */
  cellM: 16000,
  cutCellM: 10000,
  /** How steeply it thickens in from its surface */
  gain: 12,
  /** How much darker than other undersides its underside is, as a share */
  gloom: 0.35,
  /** Size of the bulges on its sides against `CLOUD_NOISE.shapeTileM`, whole and cut off, and how far they push the surface in and out */
  billow: 0.9,
  cutBillow: 0.55,
  lumps: 1.15,
  /** Outline of each turret from the side: more is a flatter top */
  column: 5,
  /** Share of the anvil's area by which the body under it is smaller */
  anvil: 0.64,
  /** How much lower than the strongest storms the weakest end, as a share of the slab, and how strong one of full height is */
  uneven: 0.7,
  fullStrength: 0.12,
  /** How strong the weakest storm drawn is: a weaker one would be a speck under a disc */
  leastStrength: 0.02,
  /** How much stronger than the weakest a cover shows a storm has to be for lightning to flash in it: tall enough to hide the flash */
  flashStrength: 0.06,
  /** How much narrower its body is at the top than at the base, as a share of its area */
  taper: 0.9,
  /** Size in the sky of the noise that gives each turret its height, meters */
  turretTileM: 9000,
  /** The same upwards: smaller, a turret bulges sooner on its way up; larger, it is a pillar */
  turretUpM: 14000,
  /** Lowest top of a turret at the body's edge, as a share of the storm's height, and how much higher the highest there is */
  turretLow: 0.12,
  turretSpan: 0.8,
  /** How much farther out the tall turrets stand than the low ones, as a share of the body's area */
  turretPush: 0.4,
  /** Height of the anvil's middle and how far it reaches up and down from there, as shares of the storm's height */
  anvilMiddle: 0.92,
  anvilUp: 0.06,
  anvilDown: 0.07,
  /** How much deeper it reaches down over the body, where it flares out of it, as a share of the storm's height */
  anvilFlare: 0.3,
  /** How far its rim runs in and out, as a share of its area */
  anvilRagged: 0.5,
  /** How much firmer than the sides the anvil is against the bulges, which would tear so thin a sheet */
  anvilFirm: 6,
  /** Share of the way out from the middle where the anvil starts to thin into a veil, and the share of its density at the rim */
  veilFrom: 0.2,
  veilLeast: 0.003,
  /** How far the wind up high carries the top to the east, as a share of cellM */
  lean: 0.2,
} as const

/**
 * How far down the strengths of the storm map a cover shows storms, and so how large each is, by coverage: `open` for
 * storms with an anvil, `cut` for those a layer above cuts off. Past 1 even the weakest place holds cloud.
 */
export const CLOUD_STORM_FILL: Readonly<
  Record<'open' | 'cut', readonly (readonly [coverage: number, fill: number])[]>
> = {
  open: [
    [0, 0],
    [0.1875, 0.226],
    [0.4375, 0.474],
    [0.6875, 0.737],
    [1, 4],
  ],
  cut: [
    [0, 0],
    [0.1875, 0.203],
    [0.4375, 0.428],
    [0.6875, 0.675],
    [1, 4],
  ],
}

/**
 * Share of the sky that clouds standing apart fill at a coverage, as the sheets draw it: the coverage of each cover
 * code and points between. Past 1 even the thinnest place of a full sky holds cloud.
 */
export const CLOUD_CELL_FILL: readonly (readonly [coverage: number, fill: number])[] = [
  [0, 0],
  [0.1875, 0.1],
  [0.4375, 0.39],
  [0.6875, 0.73],
  [1, 1.6],
]

/** Time constant (seconds) over which cloud decks ease to a change of wind */
export const CLOUD_DRIFT_EASE_S = 20

/** Height above the ground (meters) at which a cloud deck drifts at twice the reported ground wind */
export const CLOUD_DRIFT_SHEAR_TOP_M = 3000

/** How clouds scatter sunlight by the angle to the sun */
export const CLOUD_PHASE = {
  /** How narrow the lobe toward the sun is, 0 (even) to 1: it makes the edges round the sun glow */
  forward: 0.55,
  /** The same for the lobe back toward the sun's side of the sky */
  back: 0.2,
  /** Share of the back lobe in the two */
  backShare: 0.35,
  /** Share of the lobes against light scattered evenly */
  strength: 0.35,
} as const

/** What each further octave of light scattered many times keeps of the one before */
export const CLOUD_OCTAVES = {
  /** Of the optical depth: less lets light reach deeper into a cloud */
  depth: 0.6,
  /** Of the light */
  light: 0.4,
  /** Of the lobes' narrowness: less spreads the light more evenly */
  lobes: 0.5,
} as const

/** Brightness of the strongest channel from which cloud light bends toward 1 instead of clipping */
export const CLOUD_ROLL_OFF_KNEE = 0.9

/** Coverage over which the clouds' shadow side turns from its own colour to the fog's, so an overcast meets it unseen */
export const CLOUD_HAZE_COVERAGE = { from: 0.5, to: 1 } as const

/** Visibility (meters) over which the clouds' shadow side turns from its own colour to the fog's as it falls */
export const CLOUD_HAZE_VISIBILITY_M = { from: 12000, to: 4000 } as const

/** Sine of the sun's elevation over which light scattered many times fades out as the sun sets */
export const CLOUD_SUN_FADE_SINE = { from: 0, to: -0.1 } as const

/** Coverage over which light scattered many times fades out, which would lift an overcast's underside off the haze */
export const CLOUD_OCTAVES_FADE_COVERAGE = { from: 0.7, to: 1 } as const

/** Cloud layers the stage shader takes (u_layer0..u_layer3) */
export const WEATHER_STAGE_MAX_LAYERS = 4

/**
 * Coverage at or above which a cloud layer is a ceiling, the lower bound of
 * BKN (5 oktas): a layer this broken or more hides aircraft behind it
 */
export const CLOUD_CEILING_COVERAGE_THRESHOLD = 5 / 8

/**
 * Coverage from which a cloud layer shades the layers under it from direct sun:
 * 5 oktas, the lower bound of BKN
 */
export const WEATHER_STAGE_SUN_SHADE_COVERAGE = CLOUD_CEILING_COVERAGE_THRESHOLD

/** Daylight fog colour by kind of obscuration, RGB 0..1 */
export const WEATHER_STAGE_FOG_TINTS: Readonly<Record<Obscuration, readonly [number, number, number]>> = {
  fog: [0.62, 0.66, 0.7],
  mist: [0.67, 0.7, 0.73],
  haze: [0.7, 0.66, 0.58],
  smoke: [0.5, 0.43, 0.36],
}

/** Visibility (statute miles) at and above which the stage draws no fog */
export const WEATHER_STAGE_NO_FOG_VISIBILITY_SM = 10

/**
 * Visibility (statute miles) at and below which the stage draws the METAR's full fog;
 * from here up to WEATHER_STAGE_NO_FOG_VISIBILITY_SM its density fades out linearly
 */
export const WEATHER_STAGE_FULL_FOG_VISIBILITY_SM = 8

/** Time (ms) over which the stage's fog density eases (smoothstep) to a new METAR's */
export const WEATHER_STAGE_FOG_EASE_MS = 6000

/** Lowest visibility (statute miles) the stage's fog uses, so 0 SM stays finite */
export const WEATHER_STAGE_MIN_VISIBILITY_SM = 0.05

/**
 * Distance in meters a followed aircraft (orbit mode without an airport) moves
 * before the cloud anchor follows it; small against the cloud radius, large
 * enough that a terrain sample is not taken every frame
 */
export const WEATHER_STAGE_REANCHOR_DISTANCE_M = 5000

/**
 * Distance in meters the reference moves within the same airport (a custom
 * tower position, a tower switch) before the cloud anchor follows it
 */
export const WEATHER_STAGE_AIRPORT_REANCHOR_DISTANCE_M = 100

/**
 * Distance in meters between the anchor and the cloud noise origin past which
 * the origin moves to the anchor: one deliberate noise pop per this distance.
 * Before it, the clouds stay put through a re-anchor, while the puddles, offset
 * in the frame's rotated axes, drift by under about 40 m per
 * WEATHER_STAGE_REANCHOR_DISTANCE_M step
 */
export const WEATHER_STAGE_NOISE_ORIGIN_RESET_M = 50000

/** How often (ms) the stage checks whether its anchor should move, and retries a failed terrain sample */
export const WEATHER_STAGE_REANCHOR_CHECK_MS = 1000

/** Time (ms) over which a change in the anchor's ground height blends into the cloud deck */
export const WEATHER_STAGE_GROUND_BLEND_MS = 5000
