/**
 * Pure inputs of the Cesium cloud and fog stage (`useCesiumWeatherStages`):
 * cloud layer uniforms from the weather store, fog visibility, settings gating
 * and the anchor of the stage's east-north-up frame. Kept free of Cesium so
 * they can be unit tested.
 */

import {
  FEET_TO_METERS,
  STATUTE_MILES_TO_METERS,
  WEATHER_STAGE_AIRPORT_REANCHOR_DISTANCE_M,
  WEATHER_STAGE_FOG_EASE_MS,
  WEATHER_STAGE_FOG_GLOW,
  WEATHER_STAGE_FOG_TINTS,
  WEATHER_STAGE_FULL_FOG_VISIBILITY_SM,
  WEATHER_STAGE_GROUND_BLEND_MS,
  WEATHER_STAGE_INSET_FULL_AREA_RATIO,
  WEATHER_STAGE_INSET_STEP_DOWN_AREA_RATIO,
  WEATHER_STAGE_MAX_LAYERS,
  WEATHER_STAGE_MIN_VISIBILITY_SM,
  WEATHER_STAGE_NO_FOG_VISIBILITY_SM,
  WEATHER_STAGE_NOISE_ORIGIN_RESET_M,
  WEATHER_STAGE_PRESETS,
  WEATHER_STAGE_REANCHOR_DISTANCE_M,
  WEATHER_STAGE_SUN_SHADE_COVERAGE,
  type WeatherStageQuality,
} from '@/constants'
import {
  CLOUD_LAYER_APART_M,
  CLOUD_LAYER_MOVED_FT,
  type CloudForm,
  METAR_VISIBILITY_OPTICAL_DEPTH,
} from '@/constants/weather'
import type { CloudLayer, Convective, Obscuration, ViewMode, WeatherQualityPreset } from '@/types'
import { haversineDistanceNm } from '@/utils/aircraft/geoMath'
import { type CloudLayerUniform, CONVECTIVE_FORMS, cloudFormOf, type HeldForm, isStormForm } from '@/utils/cloudForm'
import { nmToMeters } from '@/utils/coordinates'

/** Whether a held form is one a layer with this suffix can have been drawn as */
function isOfKind(form: CloudForm, convective: Convective | null): boolean {
  if (convective) return CONVECTIVE_FORMS[convective] === form
  return !isStormForm(form)
}

/**
 * The held entry of each layer, or null: each goes to one layer of its kind (CB, TCU or neither), the nearest
 * less than CLOUD_LAYER_MOVED_FT away
 */
function matchHeldForms(layers: readonly CloudLayer[], held: readonly HeldForm[]): (HeldForm | null)[] {
  const pairs = layers
    .flatMap(({ altitude, convective }, at) =>
      held.map(({ base, form }, from) => ({
        at,
        from,
        apartM: Math.abs(altitude - base),
        ofKind: isOfKind(form, convective),
      })),
    )
    .filter(({ ofKind }) => ofKind)
    .filter(({ apartM }) => apartM < CLOUD_LAYER_MOVED_FT * FEET_TO_METERS)
    .sort((a, b) => a.apartM - b.apartM)
  const forms: (HeldForm | null)[] = layers.map(() => null)
  const taken = new Set<number>()
  for (const { at, from } of pairs) {
    if (forms[at] !== null || taken.has(from)) continue
    forms[at] = held[from]
    taken.add(from)
  }
  return forms
}

/**
 * Cloud layers for the stage: clear layers dropped, lowest first, each with the
 * form and slab thickness its cover, height and convective suffix call for (`cloudFormOf`).
 * Only the lowest WEATHER_STAGE_MAX_LAYERS, which are drawn, cut off the clouds under them.
 *
 * @param layers - Weather store cloud layers (altitude in meters AGL)
 * @param held - What the layers were last drawn as; empty to go by the report alone
 * @returns Every layer, lowest first
 */
export function buildCloudLayerUniforms(layers: readonly CloudLayer[], held: readonly HeldForm[]): CloudLayerUniform[] {
  const cloudy = layers.filter((layer) => layer.coverage > 0).sort((a, b) => a.altitude - b.altitude)
  const basesM = cloudy.slice(0, WEATHER_STAGE_MAX_LAYERS).map((layer) => layer.altitude)
  const heldForms = matchHeldForms(cloudy, held)
  return cloudy.map((layer, at) => {
    const { form, thicknessM, capped } = cloudFormOf(layer, basesM, heldForms[at])
    return { base: layer.altitude, thickness: thicknessM, coverage: layer.coverage, form, capped }
  })
}

/**
 * Whether each cloud layer is shaded from direct sun by a layer of BKN or
 * more (WEATHER_STAGE_SUN_SHADE_COVERAGE) above it: a shaded layer's top is lit
 * no brighter than its underside, so its tops seen through gaps in the higher one
 * do not shine. Above a cumulonimbus or towering cumulus means a base at or above
 * the middle of its slab, so one that rises through a deck stays lit; above any
 * other form means a base at least CLOUD_LAYER_APART_M higher.
 *
 * @param layers - Cloud layers, lowest first (`buildCloudLayerUniforms`); pass every
 *   layer, not just the drawn ones, so a layer above the cloud pass still shades them
 * @returns Per layer, 1 when shaded and 0 when lit, in the same order
 */
export function layerSunShade(layers: readonly CloudLayerUniform[]): number[] {
  return layers.map(({ base, thickness, form }) => {
    const risesThrough = isStormForm(form)
    const isAbove = (aboveM: number) =>
      risesThrough ? aboveM >= base + thickness / 2 : aboveM - base >= CLOUD_LAYER_APART_M
    return layers.some((above) => isAbove(above.base) && above.coverage >= WEATHER_STAGE_SUN_SHADE_COVERAGE) ? 1 : 0
  })
}

/** Cloud layers staged for the shader: the drawn layers and their sun shade */
export interface StagedClouds {
  /** The lowest WEATHER_STAGE_MAX_LAYERS layers the cloud pass draws */
  drawn: CloudLayerUniform[]
  /** Per drawn layer, 1 when shaded and 0 when lit, judged from every reported layer (`layerSunShade`) */
  shade: number[]
  /** What every reported layer is drawn as now, to hold at the next staging */
  forms: HeldForm[]
  /** A drawn layer is broken or overcast */
  overcast: boolean
}

/**
 * Stages clouds for the shader. Sun shade is judged from every reported layer,
 * so a layer above the cloud pass still shades the ones under it; only the
 * lowest WEATHER_STAGE_MAX_LAYERS are returned, for the cloud pass to draw.
 *
 * @param layers - Weather store cloud layers (altitude in meters AGL)
 * @param held - The `forms` of the last staging; empty to go by the report alone
 * @returns The drawn layers, their sun shade and overlaps, and whether any drawn layer is BKN or OVC
 */
export function stageClouds(layers: readonly CloudLayer[], held: readonly HeldForm[]): StagedClouds {
  const all = buildCloudLayerUniforms(layers, held)
  const drawn = all.slice(0, WEATHER_STAGE_MAX_LAYERS)
  const drawnLayers = layers
    .filter((layer) => layer.coverage > 0)
    .sort((a, b) => a.altitude - b.altitude)
    .slice(0, drawn.length)
  return {
    drawn,
    shade: layerSunShade(all).slice(0, WEATHER_STAGE_MAX_LAYERS),
    forms: all.map(({ base, form, thickness, capped }) => ({ base, form, thickness, capped })),
    overcast: drawnLayers.some((layer) => layer.type === 'BKN' || layer.type === 'OVC'),
  }
}

/** Where cloud layers come from; held forms do not outlive a change of it */
interface CloudSource {
  airportIcao: string | null
  /** Whether the debug panel holds the weather */
  overridden: boolean
}

/** What a view remembers between stagings to hold the forms of its layers */
export interface FormMemory extends CloudSource {
  forms: readonly HeldForm[]
  /** The layers last staged */
  cloudLayers: readonly CloudLayer[]
  /** The source changed and these are still the layers of the one before it */
  outdated: boolean
}

/** The memory of a view that has staged nothing */
export const NO_FORM_MEMORY: FormMemory = {
  airportIcao: null,
  overridden: false,
  forms: [],
  cloudLayers: [],
  outdated: false,
}

function sameLayers(a: readonly CloudLayer[], b: readonly CloudLayer[]): boolean {
  const key = (layers: readonly CloudLayer[]) =>
    layers.map(({ altitude, coverage, type, convective }) => [altitude, coverage, type, convective].join()).join(';')
  return key(a) === key(b)
}

/**
 * Stages a view's clouds, holding the form of each layer that is hardly past a limit between two forms, and how a
 * layer above cuts it off (`cloudFormOf`). The held forms are dropped with the clouds off and when the airport or the debug override
 * changes; layers left over from before such a change are not remembered either.
 *
 * @param memory - What the last call returned, or NO_FORM_MEMORY
 * @param input - The weather store's layers, where they come from and whether the clouds are drawn
 */
export function stageHeldClouds(
  memory: FormMemory,
  input: CloudSource & { cloudLayers: readonly CloudLayer[]; cloudsOn: boolean },
): { staged: StagedClouds; memory: FormMemory } {
  const { airportIcao, overridden, cloudLayers, cloudsOn } = input
  const moved = airportIcao !== memory.airportIcao || overridden !== memory.overridden
  const outdated = (moved || memory.outdated) && sameLayers(cloudLayers, memory.cloudLayers)
  const staged = stageClouds(cloudsOn ? cloudLayers : [], moved ? [] : memory.forms)
  const forms = outdated ? [] : staged.forms
  return { staged, memory: { airportIcao, overridden, forms, cloudLayers, outdated } }
}

/**
 * Strength of the stage's fog against the METAR's, so visibility crossing
 * 10 SM fades the fog in instead of switching it on.
 *
 * @param visibSM - Visibility in statute miles
 * @returns 0 at WEATHER_STAGE_NO_FOG_VISIBILITY_SM and above, 1 at
 *   WEATHER_STAGE_FULL_FOG_VISIBILITY_SM and below, linear in between
 */
export function stageFogFade(visibSM: number): number {
  const width = WEATHER_STAGE_NO_FOG_VISIBILITY_SM - WEATHER_STAGE_FULL_FOG_VISIBILITY_SM
  return Math.min(Math.max((WEATHER_STAGE_NO_FOG_VISIBILITY_SM - visibSM) / width, 0), 1)
}

/**
 * The drawn visibility in meters: the visibility floored at
 * WEATHER_STAGE_MIN_VISIBILITY_SM and scaled by the `visibilityScale` setting.
 * The fog's density and its height scale both come from it.
 *
 * @param visibSM - Visibility in statute miles
 * @param visibilityScale - The `visibilityScale` weather setting (2 = see twice as far)
 * @returns Drawn visibility in meters
 */
function drawnVisibilityM(visibSM: number, visibilityScale: number): number {
  return Math.max(visibSM, WEATHER_STAGE_MIN_VISIBILITY_SM) * STATUTE_MILES_TO_METERS * visibilityScale
}

/**
 * Fog density for the stage per meter: one over the drawn visibility in meters
 * (`drawnVisibilityM`), scaled by `stageFogFade`.
 *
 * @param visibSM - Visibility in statute miles, undefined without a METAR
 * @param visibilityScale - The `visibilityScale` weather setting (2 = see twice as far)
 * @returns Density per meter, 0 at 10 SM and above or without a METAR
 */
export function stageFogDensity(visibSM: number | undefined, visibilityScale: number): number {
  if (visibSM === undefined) {
    return 0
  }
  const fade = stageFogFade(visibSM)
  if (fade === 0) {
    return 0
  }
  return fade / drawnVisibilityM(visibSM, visibilityScale)
}

/**
 * Height scale the stage's fog falls off over, in meters: the preset's base
 * height, or the drawn visibility in meters (`drawnVisibilityM`) when the sky is
 * obscured and that is higher. With the scale at the drawn visibility, the fog
 * straight up leaves as little contrast as along the ground over it.
 *
 * @param input.baseM - The quality preset's `fogHeightScale`
 * @param input.skyObscured - Whether the effective METAR reports a vertical visibility group
 * @param input.visibilitySM - The effective visibility in statute miles, undefined without one
 * @param input.visibilityScale - The `visibilityScale` weather setting (2 = see twice as far)
 * @returns Height in meters
 */
export function stageFogHeightM(input: {
  baseM: number
  skyObscured: boolean
  visibilitySM: number | undefined
  visibilityScale: number
}): number {
  if (!input.skyObscured || input.visibilitySM === undefined) {
    return input.baseM
  }
  return Math.max(input.baseM, drawnVisibilityM(input.visibilitySM, input.visibilityScale))
}

/**
 * Daylight colour of the stage's fog for the obscuration the effective METAR reports.
 *
 * @param obscuration - Obscuration kind, or null for none (the neutral fog colour)
 * @returns RGB 0..1 from WEATHER_STAGE_FOG_TINTS
 */
export function stageFogTint(obscuration: Obscuration | null): FogTint {
  return WEATHER_STAGE_FOG_TINTS[obscuration ?? 'fog']
}

/**
 * Strength of the low-sun glow in the stage's fog: WEATHER_STAGE_FOG_GLOW,
 * unless the sky is obscured or a drawn cloud layer is broken or overcast.
 *
 * @param input.cloudLayers - Cloud layers the store reports
 * @param input.cloudsOn - Whether the cloud gate is open; with the clouds off the glow shows
 * @param input.skyObscured - Whether the effective METAR reports a vertical visibility group
 * @returns Glow strength, 0 or WEATHER_STAGE_FOG_GLOW
 */
export function stageFogGlow(input: {
  cloudLayers: readonly CloudLayer[]
  cloudsOn: boolean
  skyObscured: boolean
}): number {
  if (input.skyObscured) return 0
  const staged = stageClouds(input.cloudsOn ? input.cloudLayers : [], [])
  return staged.overcast ? 0 : WEATHER_STAGE_FOG_GLOW
}

/** Fog colour in daylight, RGB 0..1 */
export type FogTint = readonly [number, number, number]

/** The stage's fog values: density, height scale, tint and glow, shown or targeted */
export interface FogValues {
  /** Density per meter */
  density: number
  /** Height scale in meters */
  heightM: number
  /** Daylight fog colour, RGB 0..1 */
  tint: FogTint
  /** Strength of the low-sun glow */
  glow: number
}

/**
 * An ease of the stage's fog values after a step: the gaps between what is
 * shown and the new targets when the step came, closed over
 * WEATHER_STAGE_FOG_EASE_MS. The ease is decided by `nextFogEase`.
 */
export interface FogEase {
  /** Density shown minus the new target when the ease started, per meter */
  gap: number
  /** Height scale shown minus the new target when the ease started, meters */
  heightGapM: number
  /** Tint shown minus the new target when the ease started, RGB */
  tintGap: FogTint
  /** Glow shown minus the new target when the ease started */
  glowGap: number
  startMs: number
}

const ZERO_TINT: FogTint = [0, 0, 0]

/** An ease with nothing left to close: the density, height, tint and glow are the targets */
export const NO_FOG_EASE: FogEase = { gap: 0, heightGapM: 0, tintGap: ZERO_TINT, glowGap: 0, startMs: 0 }

/** The gap left to close at `nowMs`, with a smoothstep over WEATHER_STAGE_FOG_EASE_MS; 0 once the ease has run */
function remainingGap(gap: number, startMs: number, nowMs: number): number {
  const x = Math.min(Math.max((nowMs - startMs) / WEATHER_STAGE_FOG_EASE_MS, 0), 1)
  return x === 1 ? 0 : gap * (1 - x * x * (3 - 2 * x))
}

/** Whether two fog colours are equal channel by channel */
function sameTint(a: FogTint, b: FogTint): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2]
}

/**
 * Starts an ease toward new fog values, from what is shown now. With no density
 * shown there is nothing of the old colour on screen, so the tint and the glow
 * apply at once.
 *
 * @param shown - Fog values shown now (the eased values of the previous ease)
 * @param target - The new values to ease toward
 * @param nowMs - Time of the step
 */
export function startFogEase(shown: FogValues, target: FogValues, nowMs: number): FogEase {
  const onScreen = shown.density > 0
  return {
    gap: shown.density - target.density,
    heightGapM: shown.heightM - target.heightM,
    tintGap: onScreen
      ? [shown.tint[0] - target.tint[0], shown.tint[1] - target.tint[1], shown.tint[2] - target.tint[2]]
      : ZERO_TINT,
    glowGap: onScreen ? shown.glow - target.glow : 0,
    startMs: nowMs,
  }
}

/**
 * Fog density to draw: the target plus what is left of the ease's gap.
 *
 * @param ease - The last METAR step's ease (`startFogEase`), or NO_FOG_EASE
 * @param targetDensity - Density the fog is heading to now
 * @param nowMs - Current time, on the clock `ease.startMs` was taken on
 * @returns Density per meter, never below 0; exactly the target once the ease has run
 */
export function easedFogDensity(ease: FogEase, targetDensity: number, nowMs: number): number {
  if (ease.gap === 0) {
    return targetDensity
  }
  return Math.max(0, targetDensity + remainingGap(ease.gap, ease.startMs, nowMs))
}

/**
 * Fog height scale to draw: the target plus what is left of the ease's height gap.
 *
 * @param ease - The last METAR step's ease (`startFogEase`), or NO_FOG_EASE
 * @param targetHeightM - Height scale the fog is heading to now
 * @param nowMs - Current time, on the clock `ease.startMs` was taken on
 * @returns Height in meters, never below 0; exactly the target once the ease has run
 */
export function easedFogHeightM(ease: FogEase, targetHeightM: number, nowMs: number): number {
  if (ease.heightGapM === 0) {
    return targetHeightM
  }
  return Math.max(0, targetHeightM + remainingGap(ease.heightGapM, ease.startMs, nowMs))
}

/**
 * Fog tint to draw: the target colour plus what is left of the ease's tint gap.
 *
 * @param ease - The last METAR step's ease (`startFogEase`), or NO_FOG_EASE
 * @param targetTint - Colour the fog is heading to now
 * @param nowMs - Current time, on the clock `ease.startMs` was taken on
 * @returns Colour to draw, RGB 0..1; exactly the target once the ease has run
 */
export function easedFogTint(ease: FogEase, targetTint: FogTint, nowMs: number): FogTint {
  const [r, g, b] = ease.tintGap
  if (r === 0 && g === 0 && b === 0) {
    return targetTint
  }
  return [
    targetTint[0] + remainingGap(r, ease.startMs, nowMs),
    targetTint[1] + remainingGap(g, ease.startMs, nowMs),
    targetTint[2] + remainingGap(b, ease.startMs, nowMs),
  ]
}

/**
 * Fog glow to draw: the target glow plus what is left of the ease's glow gap.
 *
 * @param ease - The last METAR step's ease (`startFogEase`), or NO_FOG_EASE
 * @param targetGlow - Glow strength the fog is heading to now
 * @param nowMs - Current time, on the clock `ease.startMs` was taken on
 * @returns Glow strength, never below 0; exactly the target once the ease has run
 */
export function easedFogGlow(ease: FogEase, targetGlow: number, nowMs: number): number {
  if (ease.glowGap === 0) {
    return targetGlow
  }
  return Math.max(0, targetGlow + remainingGap(ease.glowGap, ease.startMs, nowMs))
}

/**
 * Fog values to draw at `nowMs`: each target plus what is left of its ease gap.
 *
 * @param ease - The last METAR step's ease (`startFogEase`), or NO_FOG_EASE
 * @param target - The values the fog is heading to now
 * @param nowMs - Current time, on the clock `ease.startMs` was taken on
 * @returns Density, height scale, tint and glow to draw
 */
export function easedFog(ease: FogEase, target: FogValues, nowMs: number): FogValues {
  return {
    density: easedFogDensity(ease, target.density, nowMs),
    heightM: easedFogHeightM(ease, target.heightM, nowMs),
    tint: easedFogTint(ease, target.tint, nowMs),
    glow: easedFogGlow(ease, target.glow, nowMs),
  }
}

/** The inputs the fog's ease is decided on */
export interface FogEaseInput {
  /** Visibility input in SM (`effectiveVisibilitySM`), undefined when there is none */
  visibilitySM: number | undefined
  /** Whether the effective METAR reports a vertical visibility group (`effectiveSkyObscured`) */
  skyObscured: boolean
  /** Whether the fog gate is open (`gates.fog`) */
  gateOpen: boolean
  /** Target density per meter (`stageFogDensity`, or 0 when the gate is closed) */
  targetDensity: number
  /** Target height scale in meters (`stageFogHeightM`) */
  targetHeightM: number
  /** Target tint (`stageFogTint`) */
  targetTint: FogTint
  /** Target glow strength (`stageFogGlow`) */
  targetGlow: number
  /** Whether the cloud gate is open (`gates.clouds`): switching it changes the glow without a weather step */
  cloudsOn: boolean
}

/** The target fog values of one input */
function targetValues(input: FogEaseInput): FogValues {
  return {
    density: input.targetDensity,
    heightM: input.targetHeightM,
    tint: input.targetTint,
    glow: input.targetGlow,
  }
}

/** Whether the gate is open on both runs and a weather input or target changed */
function easesFog(next: FogEaseInput, previous: FogEaseInput): boolean {
  if (!next.gateOpen || !previous.gateOpen) return false
  return (
    next.visibilitySM !== previous.visibilitySM ||
    next.skyObscured !== previous.skyObscured ||
    !sameTint(next.targetTint, previous.targetTint) ||
    (next.cloudsOn === previous.cloudsOn && next.targetGlow !== previous.targetGlow)
  )
}

/** Whether any target fog value but the glow differs between two runs */
function targetsDiffer(next: FogEaseInput, previous: FogEaseInput): boolean {
  return (
    next.targetDensity !== previous.targetDensity ||
    next.targetHeightM !== previous.targetHeightM ||
    !sameTint(next.targetTint, previous.targetTint)
  )
}

/**
 * Ease to use after the fog's inputs changed. A weather step (the gate open on
 * both runs and the visibility, sky obscuration, obscuration kind or glow
 * changed, METAR or interpolated) eases the density, height scale, tint and
 * glow from what is drawn at this instant; switching the clouds applies the glow
 * at once and leaves the rest of the ease in flight; any other change of a target (the
 * visibility scale, the preset height, the gate opening or closing, a view
 * change) applies at once; with nothing changed the ease in flight is left alone.
 *
 * @param ease - The ease in flight
 * @param previous - The inputs the last run drew with
 * @param next - This run's inputs
 * @param nowMs - Current time
 * @returns The ease to draw with
 */
export function nextFogEase(ease: FogEase, previous: FogEaseInput, next: FogEaseInput, nowMs: number): FogEase {
  if (easesFog(next, previous)) {
    return startFogEase(easedFog(ease, targetValues(previous), nowMs), targetValues(next), nowMs)
  }
  if (targetsDiffer(next, previous)) {
    return NO_FOG_EASE
  }
  if (next.targetGlow !== previous.targetGlow) {
    return { ...ease, glowGap: 0 }
  }
  return ease
}

/** Invalid preset values already warned about, so a bad stored value warns once */
const WARNED_INVALID_PRESETS = new Set<string>()

/**
 * Whether a value is one of `WEATHER_STAGE_PRESETS`' own keys, never an inherited
 * object property such as "constructor" or "__proto__".
 */
export function isWeatherQualityPreset(value: unknown): value is WeatherQualityPreset {
  return typeof value === 'string' && Object.hasOwn(WEATHER_STAGE_PRESETS, value)
}

/**
 * The stored preset, or High for a value that is no preset (an imported or
 * hand-edited settings file), warned about once per distinct value.
 */
function validStagePreset(preset: WeatherQualityPreset): WeatherQualityPreset {
  if (isWeatherQualityPreset(preset)) return preset
  if (!WARNED_INVALID_PRESETS.has(preset)) {
    WARNED_INVALID_PRESETS.add(preset)
    console.warn(`[WeatherStage] Unknown weather quality preset "${preset}"; using High`)
  }
  return 'high'
}

/**
 * The stage's knobs at a quality preset.
 *
 * @param preset - The `stageQuality` weather setting, or the preset an inset resolved
 * @returns The preset's knobs; High's, with one warning per distinct bad value, for a stored value that is no preset
 */
export function weatherStageQuality(preset: WeatherQualityPreset): WeatherStageQuality {
  return WEATHER_STAGE_PRESETS[validStagePreset(preset)]
}

/** One preset below each preset; Low stays Low */
const PRESET_ONE_STEP_DOWN: Readonly<Record<WeatherQualityPreset, WeatherQualityPreset>> = {
  high: 'medium',
  medium: 'low',
  low: 'low',
}

/** Whether the non-positive inset area share warning has been logged on this page */
let warnedNonPositiveAreaShare = false

/**
 * The preset an inset viewport's stage uses, from its share of the main viewport:
 * the main view's preset from WEATHER_STAGE_INSET_FULL_AREA_RATIO of the main
 * viewport's area, one step down from WEATHER_STAGE_INSET_STEP_DOWN_AREA_RATIO,
 * and Low below that.
 *
 * @param mainPreset - The main view's preset (the `stageQuality` weather setting)
 * @param areaShare - The inset's area as a fraction of the main viewport's area
 * @returns The inset's preset; the main preset, with one warning per page, when the share is not positive
 */
export function insetStageQuality(mainPreset: WeatherQualityPreset, areaShare: number): WeatherQualityPreset {
  const preset = validStagePreset(mainPreset)
  if (!(areaShare > 0)) {
    if (!warnedNonPositiveAreaShare) {
      warnedNonPositiveAreaShare = true
      console.warn(`[WeatherStage] Inset area share ${areaShare} is not positive; using the main preset ${preset}`)
    }
    return preset
  }
  if (areaShare >= WEATHER_STAGE_INSET_FULL_AREA_RATIO) return preset
  if (areaShare >= WEATHER_STAGE_INSET_STEP_DOWN_AREA_RATIO) return PRESET_ONE_STEP_DOWN[preset]
  return 'low'
}

/** A viewport's kind and its share of the main viewport, which its quality preset depends on */
export interface ViewportStagePresetInput {
  /** The `stageQuality` weather setting, the main view's preset */
  stageQuality: WeatherQualityPreset
  /** Whether the viewport is an inset */
  isInset: boolean
  /** The inset's area as a fraction of the main viewport's; null until the main window has sent it */
  insetAreaShare: number | null
}

/**
 * The quality preset a viewport's stage uses: the `stageQuality` setting in the
 * main view, or an inset at its share of the main viewport (`insetStageQuality`).
 *
 * @param input - The stored preset, the viewport's kind and the inset's share
 * @returns The preset this viewport's stage uses
 */
export function stagePresetForViewport({
  stageQuality,
  isInset,
  insetAreaShare,
}: ViewportStagePresetInput): WeatherQualityPreset {
  if (!isInset || insetAreaShare === null) return validStagePreset(stageQuality)
  return insetStageQuality(stageQuality, insetAreaShare)
}

/** Cesium `scene.fog` values the weather hook writes */
export interface SceneFogValues {
  /** Whether the scene's own fog is on at all */
  enabled: boolean
  /** Fog density, how quickly distant terrain fades */
  density: number
  /** How strongly the fog shows on screen */
  visualDensityScalar: number
  /** Screen space error factor: terrain loads coarser while fogged */
  screenSpaceErrorFactor: number
  /** Floor on how dark the fog may get */
  minimumBrightness: number
}

/** Cesium's default fog, applied whenever METAR visibility does not tune it */
const SCENE_FOG_DEFAULT = {
  density: 0.0006,
  visualDensityScalar: 0.15,
  screenSpaceErrorFactor: 2.0,
  minimumBrightness: 0.03,
} as const

/** Fog density the derived values reach their densest look at (see metarDerived's visibilityToFogDensity) */
const SCENE_FOG_DENSITY_MAX = 0.015

/** Scene fog brightness floor while tuned from METAR visibility, so dense fog is not black */
const SCENE_FOG_TUNED_MINIMUM_BRIGHTNESS = 0.1

/**
 * Extinction the stage's fog uses, from the quality knob and the user's `fogIntensity`.
 *
 * The shader multiplies its density integral, which reaches 1 at the reported visibility at ground
 * level, by `u_fogExtinction`. A base extinction and fogIntensity of 1 leave 5 percent of the
 * contrast at that distance; fogIntensity 2 doubles the optical depth and 0 removes the fog.
 *
 * @param baseExtinction - The active preset's `fogExtinction` (see `weatherStageQuality`)
 * @param fogIntensity - The `fogIntensity` weather setting
 * @returns Extinction for the shader, floored at 0
 */
export function stageFogExtinction(baseExtinction: number, fogIntensity: number): number {
  return Math.max(0, baseExtinction * fogIntensity) * METAR_VISIBILITY_OPTICAL_DEPTH
}

/**
 * The values to write to Cesium's `scene.fog`, from the fog toggle, the METAR
 * fog density and whether the Cesium stage draws the fog itself.
 *
 * While the stage fogs the scene in its composite pass, the scene's own fog stays
 * at Cesium's default (it still coarsens terrain LOD) instead of fogging the
 * terrain twice, whatever the visibility. While the stage draws no fog (the
 * Babylon overlay drawing instead, or the fog toggled off), the scene's fog is
 * tuned from `fogDensity` as it always has been.
 *
 * @param input.fogEnabled - `showWeatherEffects && showCesiumFog`
 * @param input.fogDensity - Fog density derived from METAR visibility (0 to 0.015)
 * @param input.stageDrawsFog - Whether the Cesium stage draws the fog (`gates.fog`)
 * @returns The enabled flag and the four values to copy onto `scene.fog`
 */
export function sceneFogValues(input: {
  fogEnabled: boolean
  fogDensity: number
  stageDrawsFog: boolean
}): SceneFogValues {
  if (!input.fogEnabled || input.stageDrawsFog || input.fogDensity <= 0) {
    return { enabled: input.fogEnabled, ...SCENE_FOG_DEFAULT }
  }
  // Dense fog shows strongly: 0.15 at no density up to 1.0 at SCENE_FOG_DENSITY_MAX.
  const visualDensityScalar = Math.min(
    1.0,
    SCENE_FOG_DEFAULT.visualDensityScalar + (input.fogDensity / SCENE_FOG_DENSITY_MAX) * 0.85,
  )
  return {
    enabled: true,
    density: input.fogDensity,
    visualDensityScalar,
    screenSpaceErrorFactor: SCENE_FOG_DEFAULT.screenSpaceErrorFactor,
    minimumBrightness: SCENE_FOG_TUNED_MINIMUM_BRIGHTNESS,
  }
}

/** Settings and scene state that decide whether and what the stage draws */
export interface WeatherStageGateInput {
  showWeatherEffects: boolean
  showClouds: boolean
  showBabylonFog: boolean
  viewMode: ViewMode
  /** Whether the scene uses the logarithmic depth buffer the stage's depth path needs */
  logDepth: boolean
  showLightning: boolean
  /** Whether a thunderstorm is going on, its onset and cessation delays applied */
  stormActive: boolean
  isInset: boolean
  showPrecipitation: boolean
  /** Whether the ground is wet at all (`useGroundWetness`); it is from the first frame of rain on */
  groundWet: boolean
  /** The quality preset this viewport's stage uses (`stagePresetForViewport`) */
  preset: WeatherQualityPreset
}

/** What the stage draws */
export interface WeatherStageGates {
  /** Whether the stage is in the scene at all */
  stage: boolean
  clouds: boolean
  fog: boolean
  /** Whether a storm's flashes are drawn */
  lightning: boolean
  /** Whether the ground is drawn wet */
  wetGround: boolean
  /** Clouds or fog are wanted but hidden because the logarithmic depth buffer is off */
  missingLogDepth: boolean
}

/**
 * Settings gating of the stage: `showClouds` gates the clouds and
 * `showBabylonFog` the fog, under the `showWeatherEffects` master switch; the
 * top-down view draws none, and without the logarithmic depth buffer the
 * stage hides itself. A thunderstorm brings the stage in for its flashes even
 * with clouds and fog off, unless `showLightning` is off; an inset draws the main
 * window's flashes. Wet ground brings it in likewise, under `showPrecipitation`,
 * above Low quality and never in an inset.
 *
 * @param input - Settings, view mode and depth buffer state
 * @returns What the stage draws
 */
export function weatherStageGates(input: WeatherStageGateInput): WeatherStageGates {
  const active = input.showWeatherEffects && input.viewMode !== 'topdown'
  const wanted = active && (input.showClouds || input.showBabylonFog)
  const lightning = active && flashesWanted(input)
  const wetGround = active && wetGroundWanted(input)
  if (!input.logDepth || !(wanted || lightning || wetGround)) {
    return { stage: false, clouds: false, fog: false, lightning: false, wetGround: false, missingLogDepth: wanted }
  }
  const { showClouds: clouds, showBabylonFog: fog } = input
  return { stage: true, clouds, fog, lightning, wetGround, missingLogDepth: false }
}

function wetGroundWanted(input: WeatherStageGateInput): boolean {
  return input.showPrecipitation && input.groundWet && !input.isInset && input.preset !== 'low'
}

function flashesWanted(input: WeatherStageGateInput): boolean {
  return input.showLightning && input.stormActive
}

/**
 * Whether the stage actually draws the fog now: the fog gate is on and the
 * stage has an anchor frame to draw in.
 *
 * `gates.fog` alone only says the settings ask for fog. With no anchor (no
 * airport picked yet, or orbit-follow before the followed aircraft appears) the
 * stage stays off, so Cesium's own scene fog must keep being tuned from METAR
 * visibility instead of holding clear-weather values.
 *
 * @param gatesFog - Whether the settings gate asks the stage for fog (`gates.fog`)
 * @param hasAnchor - Whether the stage has an anchor frame yet
 * @returns True only when both hold
 */
export function stageDrawsFog(gatesFog: boolean, hasAnchor: boolean): boolean {
  return gatesFog && hasAnchor
}

/** Position of the stage's east-north-up frame and what it is keyed on */
export interface WeatherAnchor {
  /** `airport:<ICAO>` at an airport, `free` while following an aircraft without one */
  key: string
  lat: number
  lon: number
  /** Ground height to use until terrain is sampled (the airport elevation), or null */
  groundHintM: number | null
}

/** The viewer's reference position: the tower, or the followed aircraft without an airport */
export interface WeatherReference {
  airportIcao: string | null
  lat: number | null
  lon: number | null
  /** Airport elevation in meters, used as the ground until terrain is sampled */
  groundHintM?: number | null
}

/**
 * The anchor the stage's frame should use. The anchor moves only once the
 * reference is far enough from it: WEATHER_STAGE_AIRPORT_REANCHOR_DISTANCE_M
 * within the same airport (a custom tower position arriving late), and
 * WEATHER_STAGE_REANCHOR_DISTANCE_M while following an aircraft without an
 * airport, so the terrain under it is not resampled every frame. Changing
 * airport, or leaving it for orbit-follow, always re-anchors.
 *
 * @param previous - The current anchor, or null before the first
 * @param reference - The viewer's reference position now
 * @returns `previous` itself when it still holds, else a new anchor, or null
 * without a reference position
 */
export function nextWeatherAnchor(previous: WeatherAnchor | null, reference: WeatherReference): WeatherAnchor | null {
  const { airportIcao, lat, lon } = reference
  if (lat === null || lon === null) {
    return null
  }
  const key = airportIcao ? `airport:${airportIcao}` : 'free'
  if (previous && previous.key === key) {
    const limitMeters = airportIcao ? WEATHER_STAGE_AIRPORT_REANCHOR_DISTANCE_M : WEATHER_STAGE_REANCHOR_DISTANCE_M
    const movedMeters = nmToMeters(haversineDistanceNm(previous.lat, previous.lon, lat, lon))
    if (movedMeters < limitMeters) {
      return previous
    }
  }
  return { key, lat, lon, groundHintM: reference.groundHintM ?? null }
}

/** The ground a frame sits on, and whether it came from a terrain sample or is a placeholder */
export interface FrameGround {
  /** Key of the anchor the ground belongs to */
  key: string
  /** Ellipsoid height in meters */
  groundM: number
  /** False for a placeholder: the airport elevation hint (an MSL height) or 0 */
  sampled: boolean
}

/**
 * Ground for the anchor's frame. A real provider's sample wins. Without one,
 * the frame keeps the previous ground at the same location; at a new
 * location it takes, as a placeholder, the previous ground of the same anchor
 * key (a same-airport re-anchor), then the airport elevation hint, then the
 * previous ground of any key (leaving an airport for orbit-follow), then 0.
 * A ground carried to a new location is never marked sampled. The bare
 * ellipsoid provider, active until the world terrain loads, samples every
 * point at 0, so its sample never counts.
 *
 * @param input.key - Key of the anchor the frame is built for
 * @param input.sampledM - Sampled terrain height, undefined before or without a sample
 * @param input.ellipsoidProvider - Whether the terrain provider is the bare ellipsoid
 * @param input.hintM - Airport elevation hint, or null
 * @param input.previous - Ground of the frame being replaced, or null
 * @param input.moved - Whether the frame moves to a new anchor (false for a resample at the same one)
 * @returns The frame's ground
 */
export function anchorGround(input: {
  key: string
  sampledM: number | undefined
  ellipsoidProvider: boolean
  hintM: number | null
  previous: FrameGround | null
  moved: boolean
}): FrameGround {
  const { key, sampledM, ellipsoidProvider, hintM, previous } = input
  if (!ellipsoidProvider && sampledM !== undefined && Number.isFinite(sampledM)) {
    return { key, groundM: sampledM, sampled: true }
  }
  if (previous && !input.moved) {
    return previous
  }
  const sameKeyM = previous?.key === key ? previous.groundM : null
  return { key, groundM: sameKeyM ?? hintM ?? previous?.groundM ?? 0, sampled: false }
}

/** Where the cloud noise field is fixed: the anchor it was set at */
export interface NoiseOriginAnchor {
  key: string
  lat: number
  lon: number
}

/**
 * Whether the noise origin moves to the anchor. The clouds are looked up in the
 * origin's own axes and stay put through a re-anchor. The puddles are offset in
 * the frame's axes, which each re-anchor rotates, so they drift by an error that
 * grows with the distance from the noise origin. The origin moves once the anchor
 * is WEATHER_STAGE_NOISE_ORIGIN_RESET_M away, with one deliberate pop. An anchor
 * key change (airport switch) always moves it.
 *
 * @param origin - The current noise origin, or null before the first
 * @param anchor - The anchor the new frame is built for
 */
export function noiseOriginNeedsReset(origin: NoiseOriginAnchor | null, anchor: NoiseOriginAnchor): boolean {
  if (!origin || origin.key !== anchor.key) {
    return true
  }
  const distanceM = nmToMeters(haversineDistanceNm(origin.lat, origin.lon, anchor.lat, anchor.lon))
  return distanceM > WEATHER_STAGE_NOISE_ORIGIN_RESET_M
}

/**
 * Vertical deck shift a new frame starts with, so the deck slides from the old
 * ground to the new one. Only a change between two sampled grounds of the
 * same anchor key blends; a placeholder ground is replaced at once, since
 * blending from it would slide the deck by up to the airport's elevation.
 *
 * @param previous - The frame being replaced (its ground and blend start), or null
 * @param next - Ground of the new frame
 * @param nowMs - Time the new frame arrives
 * @returns New ground minus the old one plus the old shift still blending, or 0
 */
export function groundShiftStart(
  previous: { ground: FrameGround; shiftStartM: number; shiftStartMs: number } | null,
  next: FrameGround,
  nowMs: number,
): number {
  if (!previous || previous.ground.key !== next.key || !previous.ground.sampled || !next.sampled) {
    return 0
  }
  return next.groundM - previous.ground.groundM + groundBlendShift(previous.shiftStartM, nowMs - previous.shiftStartMs)
}

/** A vector in a frame's east-north-up axes, in meters */
export interface EnuVector {
  x: number
  y: number
  z: number
}

/**
 * Offset of a frame's puddles and splashes: its origin's horizontal position
 * from the noise origin. The vertical part of that chord is the earth's
 * curvature drop (about d² / 2R), which they, lying on the ground, do not use.
 *
 * @param fromNoiseOrigin - Frame origin minus noise origin, in the frame's axes
 * @returns The offset with its vertical component dropped
 */
export function horizontalNoiseOffset(fromNoiseOrigin: EnuVector): EnuVector {
  return { x: fromNoiseOrigin.x, y: fromNoiseOrigin.y, z: 0 }
}

/**
 * Remaining vertical shift of the cloud deck after its anchor's ground height
 * changed, so the deck slides to the new height instead of jumping.
 *
 * @param startShiftM - New ground height minus the old one when the new frame arrived, plus any shift still blending
 * @param elapsedMs - Time since the new frame arrived
 * @returns Shift in meters, falling linearly to 0 over WEATHER_STAGE_GROUND_BLEND_MS
 */
export function groundBlendShift(startShiftM: number, elapsedMs: number): number {
  const remaining = Math.max(0, 1 - elapsedMs / WEATHER_STAGE_GROUND_BLEND_MS)
  return remaining === 0 ? 0 : startShiftM * remaining
}

/**
 * Visibility the stage's fog uses: the interpolated visibility while weather
 * interpolation is active (as the store does for cloud layers and fog
 * density), else the METAR's.
 *
 * @param input.metarSM - Current METAR visibility in statute miles, undefined without one
 * @param input.useInterpolation - Whether weather interpolation drives the weather store
 * @param input.interpolatedSM - Interpolated visibility, undefined before the first result
 * @returns Visibility in statute miles, undefined without either
 */
export function effectiveVisibilitySM(input: {
  metarSM: number | undefined
  useInterpolation: boolean
  interpolatedSM: number | undefined
}): number | undefined {
  if (input.useInterpolation && input.interpolatedSM !== undefined) {
    return input.interpolatedSM
  }
  return input.metarSM
}

/**
 * Whether the sky is obscured for the stage: the interpolated value while
 * weather interpolation is active (as the store does for cloud layers and fog
 * density), else the METAR's.
 *
 * @param input.metarObscured - Current METAR's sky obscuration, undefined without one
 * @param input.useInterpolation - Whether weather interpolation drives the weather store
 * @param input.interpolatedObscured - Interpolated sky obscuration, undefined before the first result
 * @returns Whether the sky is obscured, undefined without either
 */
export function effectiveSkyObscured(input: {
  metarObscured: boolean | undefined
  useInterpolation: boolean
  interpolatedObscured: boolean | undefined
}): boolean | undefined {
  if (input.useInterpolation && input.interpolatedObscured !== undefined) {
    return input.interpolatedObscured
  }
  return input.metarObscured
}

/**
 * Obscuration for the stage: the interpolated value while weather interpolation
 * is active, else the METAR's; null from the interpolation is a value and
 * undefined is none.
 *
 * @param input.metarObscuration - Current METAR's obscuration, undefined without one
 * @param input.useInterpolation - Whether weather interpolation drives the weather store
 * @param input.interpolatedObscuration - Interpolated obscuration, undefined before the first result
 * @returns Obscuration kind, null for none, or undefined without either
 */
export function effectiveObscuration(input: {
  metarObscuration: Obscuration | null | undefined
  useInterpolation: boolean
  interpolatedObscuration: Obscuration | null | undefined
}): Obscuration | null | undefined {
  if (input.useInterpolation && input.interpolatedObscuration !== undefined) {
    return input.interpolatedObscuration
  }
  return input.metarObscuration
}

/**
 * Whether the stage has anything to draw; without a frame (no anchor yet),
 * or with no cloud layers, no fog, no storm that can flash and no wet ground, it is disabled so its passes cost nothing.
 * Through such a storm it stays enabled between flashes: Cesium frees a disabled
 * stage's shaders, so enabling it per flash would compile them each time.
 *
 * @param work.layerCount - Cloud layers the stage draws
 * @param work.fogDensity - Fog density per meter, 0 for no fog
 * @param work.lightning - Whether a storm's flashes are drawn (`weatherStageGates`), lit now or not
 * @param work.wetGround - Whether wet ground is drawn (`weatherStageGates`)
 * @param work.hasFrame - Whether the stage's east-north-up frame is set
 */
export function weatherStageHasWork(work: {
  layerCount: number
  fogDensity: number
  lightning: boolean
  wetGround: boolean
  hasFrame: boolean
}): boolean {
  return work.hasFrame && (work.layerCount > 0 || work.fogDensity > 0 || work.lightning || work.wetGround)
}
