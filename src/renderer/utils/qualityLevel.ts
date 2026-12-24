/**
 * Graphics quality levels: pick the quality values out of a settings state,
 * compare a state with the levels, and write a level's values into the settings
 * groups. Kept free of the store so it can be unit tested.
 */

import { QUALITY_LEVELS } from '@/constants'
import type {
  CesiumSettings,
  GraphicsSettings,
  MemorySettings,
  QualityLevel,
  QualityValues,
  ShownQualityLevel,
  WeatherSettings,
} from '@/types/settings'

/** The settings groups a graphics quality level writes, as the store holds them */
export interface QualitySettingsGroups {
  graphics: GraphicsSettings
  cesium: CesiumSettings
  weather: WeatherSettings
  memory: MemorySettings
}

/** Copies the keys of `shape` out of `source` */
function pickShape<T extends object>(source: Partial<T>, shape: T): T {
  const picked: Partial<T> = {}
  for (const key of Object.keys(shape) as (keyof T)[]) {
    picked[key] = source[key] as T[keyof T]
  }
  return picked as T
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** Deep value equality over every key the two objects hold */
export function sameValues(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (!isRecord(a) || !isRecord(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((key) => sameValues(a[key], b[key]))
}

/**
 * The quality values of the settings: only the keys the quality levels set,
 * picked by the keys of a level's own table row.
 *
 * @param settings - The settings groups holding the current values
 * @returns The current quality values
 */
export function qualityValuesOf(settings: QualitySettingsGroups): QualityValues {
  const template = QUALITY_LEVELS.high
  const { insetGraphics: insetTemplate, ...graphicsTemplate } = template.graphics
  return {
    graphics: {
      ...pickShape(settings.graphics, graphicsTemplate),
      insetGraphics: pickShape(settings.graphics.insetGraphics, insetTemplate),
    },
    cesium: pickShape(settings.cesium, template.cesium),
    weather: pickShape(settings.weather, template.weather),
    memory: pickShape(settings.memory, template.memory),
  }
}

/**
 * The quality level the settings show: the level whose values match every key
 * the levels set, or Custom when none does.
 *
 * @param settings - The settings groups holding the current values
 * @returns The matched level, or `'custom'`
 */
export function matchQualityLevel(settings: QualitySettingsGroups): ShownQualityLevel {
  const values = qualityValuesOf(settings)
  for (const [level, levelValues] of Object.entries(QUALITY_LEVELS) as [QualityLevel, QualityValues][]) {
    if (sameValues(values, levelValues)) return level
  }
  return 'custom'
}

/**
 * The settings groups with the quality values written in; every other key is
 * kept, and `insetGraphics` is merged rather than replaced.
 *
 * @param settings - The settings groups to write into
 * @param values - The quality values to write
 * @returns New settings groups holding the written values
 */
export function withQualityValues(settings: QualitySettingsGroups, values: QualityValues): QualitySettingsGroups {
  return {
    graphics: {
      ...settings.graphics,
      ...values.graphics,
      insetGraphics: { ...settings.graphics.insetGraphics, ...values.graphics.insetGraphics },
    },
    cesium: { ...settings.cesium, ...values.cesium },
    weather: { ...settings.weather, ...values.weather },
    memory: { ...settings.memory, ...values.memory },
  }
}
