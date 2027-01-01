import type { BlowingSnowKind } from '@/constants/weather'
import type { ViewMode, WeatherQualityPreset } from '@/types'

/** Settings and scene state that decide whether and what the stage draws */
export interface WeatherStageGateInput {
  showWeatherEffects: boolean
  showClouds: boolean
  showFog: boolean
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
  /** Whether snow lies on the ground (`useSnowCover`) */
  snowLies: boolean
  /** Snow the wind carries over the ground, as the weather reports it, null for none */
  blowingSnow: BlowingSnowKind | null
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
  /** Whether lying snow is drawn */
  snow: boolean
  /** What snow is drawn that the wind carries over the ground, null for none */
  blowingSnow: BlowingSnowKind | null
  /** Clouds or fog are wanted but hidden because the logarithmic depth buffer is off */
  missingLogDepth: boolean
}

/**
 * Settings gating of the stage: `showClouds` gates the clouds and
 * `showFog` the fog, under the `showWeatherEffects` master switch; the
 * top-down view draws neither, and without the logarithmic depth buffer the
 * stage hides itself. A thunderstorm brings the stage in for its flashes even
 * with clouds and fog off, unless `showLightning` is off; an inset draws the main
 * window's flashes. Wet ground brings it in likewise, under `showPrecipitation`,
 * above Low quality and never in an inset. Lying snow and blowing snow do too, in
 * every view and at every quality, and are all that the top-down view draws.
 *
 * @param input - Settings, view mode and depth buffer state
 * @returns What the stage draws
 */
export function weatherStageGates(input: WeatherStageGateInput): WeatherStageGates {
  const wanted = wantedParts(input)
  if (!input.logDepth) return { ...NO_PARTS, stage: false, missingLogDepth: wanted.clouds || wanted.fog }
  return { ...wanted, stage: Object.values(wanted).some(Boolean), missingLogDepth: false }
}

type StageParts = Omit<WeatherStageGates, 'stage' | 'missingLogDepth'>

const NO_PARTS: StageParts = {
  clouds: false,
  fog: false,
  lightning: false,
  wetGround: false,
  snow: false,
  blowingSnow: null,
}

/** What the settings, the view and the weather ask for, whether or not the scene can draw it */
function wantedParts(input: WeatherStageGateInput): StageParts {
  if (!input.showWeatherEffects) return NO_PARTS
  const snow = input.showPrecipitation && input.snowLies
  const blowingSnow = input.showPrecipitation ? input.blowingSnow : null
  if (input.viewMode === 'topdown') return { ...NO_PARTS, snow, blowingSnow }
  return {
    clouds: input.showClouds,
    fog: input.showFog,
    lightning: flashesWanted(input),
    wetGround: wetGroundWanted(input),
    snow,
    blowingSnow,
  }
}

function wetGroundWanted(input: WeatherStageGateInput): boolean {
  return input.showPrecipitation && input.groundWet && !input.isInset && input.preset !== 'low'
}

function flashesWanted(input: WeatherStageGateInput): boolean {
  return input.showLightning && input.stormActive
}

/**
 * Whether the stage has anything to draw; without a frame (no anchor yet),
 * or with no cloud layers, no fog, no storm that can flash, no wet ground, no lying
 * snow and no blowing snow, it is disabled so its passes cost nothing.
 * Through such a storm it stays enabled between flashes: Cesium frees a disabled
 * stage's shaders, so enabling it per flash would compile them each time.
 *
 * @param work.layerCount - Cloud layers the stage draws
 * @param work.fogDensity - Fog density per meter, 0 for no fog
 * @param work.lightning - Whether a storm's flashes are drawn (`weatherStageGates`), lit now or not
 * @param work.wetGround - Whether wet ground is drawn (`weatherStageGates`)
 * @param work.snow - Whether lying snow is drawn (`weatherStageGates`)
 * @param work.blowingSnow - Whether snow is drawn that the wind carries (`weatherStageGates`)
 * @param work.hasFrame - Whether the stage's east-north-up frame is set
 */
export function weatherStageHasWork(work: {
  layerCount: number
  fogDensity: number
  lightning: boolean
  wetGround: boolean
  snow: boolean
  blowingSnow: boolean
  hasFrame: boolean
}): boolean {
  const { layerCount, fogDensity, lightning, wetGround, snow, blowingSnow } = work
  const hasGroundWork = wetGround || snow || blowingSnow
  return work.hasFrame && (layerCount > 0 || fogDensity > 0 || lightning || hasGroundWork)
}
