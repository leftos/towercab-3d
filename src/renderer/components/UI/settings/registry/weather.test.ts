import { describe, expect, it } from 'vitest'
import { isPanel, SETTINGS } from '@/components/UI/settings/registry'
import type { AllSettings, SettingDef } from '@/components/UI/settings/registry/types'
import { WEATHER_SECTIONS } from '@/components/UI/settings/registry/weather'
import type { WeatherSettings } from '@/types/settings'
import { DEFAULT_GLOBAL_SETTINGS, DEFAULT_SETTINGS } from '@/types/settings'

const needs = (id: string) => `Needs ${SETTINGS.find((setting) => setting.id === id)?.label}`
const EFFECTS = needs('weather.report.enableWeatherEffects')
const BABYLON = needs('weather.fog.babylonFog')
const PRECIPITATION = needs('weather.precipitation.show')

const withWeather = (weather: Partial<WeatherSettings>): AllSettings => ({
  device: { ...DEFAULT_SETTINGS, weather: { ...DEFAULT_SETTINGS.weather, ...weather } },
  shared: DEFAULT_GLOBAL_SETTINGS,
})

const settingById = (id: string): SettingDef | undefined => SETTINGS.find((def) => def.id === id)

/** The reason a row shows while its condition fails, whether fixed or picked from the settings */
function reasonOf(def: SettingDef | undefined, settings: AllSettings): string | null {
  const dependsOn = def?.dependsOn
  if (!dependsOn || dependsOn.met(settings)) return null
  return typeof dependsOn.reason === 'function' ? dependsOn.reason(settings) : dependsOn.reason
}

describe('the Weather page', () => {
  it('has its sections, rows and panels in order', () => {
    expect(WEATHER_SECTIONS.map(({ items }) => items.map((item) => item.id))).toEqual([
      [
        'weather.report.enableWeatherEffects',
        'weather.report.enableInterpolation',
        'weather.report.sources',
        'weather.report.stageQuality',
      ],
      ['weather.clouds.showClouds'],
      ['weather.fog.cesiumFog', 'weather.fog.babylonFog', 'weather.fog.intensity', 'weather.fog.visibilityScale'],
      [
        'weather.precipitation.show',
        'weather.precipitation.glassDroplets',
        'weather.precipitation.intensity',
        'weather.precipitation.lightning',
      ],
      ['weather.currentReport.metar'],
    ])
  })

  it('has the two panels, and leaves out Cloud Opacity', () => {
    const items = WEATHER_SECTIONS.flatMap(({ items }) => items)
    expect(items.filter(isPanel).map((item) => item.id)).toEqual([
      'weather.report.sources',
      'weather.currentReport.metar',
    ])
    expect(items.filter((item) => /opacity/i.test(item.id))).toEqual([])
  })

  it('has a dependency on the weather effects and each condition it needs', () => {
    const dependent = WEATHER_SECTIONS.flatMap(({ items }) => items).filter((item) => 'dependsOn' in item)
    expect(dependent.map((item) => item.id)).toEqual([
      'weather.report.enableInterpolation',
      'weather.report.stageQuality',
      'weather.clouds.showClouds',
      'weather.fog.cesiumFog',
      'weather.fog.babylonFog',
      'weather.fog.intensity',
      'weather.fog.visibilityScale',
      'weather.precipitation.show',
      'weather.precipitation.glassDroplets',
      'weather.precipitation.intensity',
      'weather.precipitation.lightning',
    ])
  })

  it.each([
    ['weather.report.enableInterpolation', { showWeatherEffects: true }, true, null],
    ['weather.report.enableInterpolation', { showWeatherEffects: false }, false, EFFECTS],
    ['weather.report.stageQuality', { showWeatherEffects: true }, true, null],
    ['weather.report.stageQuality', { showWeatherEffects: false }, false, EFFECTS],
    ['weather.clouds.showClouds', { showWeatherEffects: true }, true, null],
    ['weather.clouds.showClouds', { showWeatherEffects: false }, false, EFFECTS],
    ['weather.fog.cesiumFog', { showWeatherEffects: true }, true, null],
    ['weather.fog.cesiumFog', { showWeatherEffects: false }, false, EFFECTS],
    ['weather.fog.babylonFog', { showWeatherEffects: true }, true, null],
    ['weather.fog.babylonFog', { showWeatherEffects: false }, false, EFFECTS],
    ['weather.fog.intensity', { showWeatherEffects: true, showBabylonFog: true }, true, null],
    ['weather.fog.intensity', { showWeatherEffects: true, showBabylonFog: false }, false, BABYLON],
    ['weather.fog.intensity', { showWeatherEffects: false, showBabylonFog: true }, false, EFFECTS],
    ['weather.fog.intensity', { showWeatherEffects: false, showBabylonFog: false }, false, EFFECTS],
    ['weather.fog.visibilityScale', { showWeatherEffects: true, showBabylonFog: true }, true, null],
    ['weather.fog.visibilityScale', { showWeatherEffects: true, showBabylonFog: false }, false, BABYLON],
    ['weather.fog.visibilityScale', { showWeatherEffects: false, showBabylonFog: true }, false, EFFECTS],
    ['weather.fog.visibilityScale', { showWeatherEffects: false, showBabylonFog: false }, false, EFFECTS],
    ['weather.precipitation.show', { showWeatherEffects: true }, true, null],
    ['weather.precipitation.show', { showWeatherEffects: false }, false, EFFECTS],
    ['weather.precipitation.glassDroplets', { showWeatherEffects: true, showPrecipitation: true }, true, null],
    [
      'weather.precipitation.glassDroplets',
      { showWeatherEffects: true, showPrecipitation: false },
      false,
      PRECIPITATION,
    ],
    ['weather.precipitation.glassDroplets', { showWeatherEffects: false, showPrecipitation: true }, false, EFFECTS],
    ['weather.precipitation.glassDroplets', { showWeatherEffects: false, showPrecipitation: false }, false, EFFECTS],
    ['weather.precipitation.intensity', { showWeatherEffects: true, showPrecipitation: true }, true, null],
    ['weather.precipitation.intensity', { showWeatherEffects: true, showPrecipitation: false }, false, PRECIPITATION],
    ['weather.precipitation.intensity', { showWeatherEffects: false, showPrecipitation: true }, false, EFFECTS],
    ['weather.precipitation.intensity', { showWeatherEffects: false, showPrecipitation: false }, false, EFFECTS],
    ['weather.precipitation.lightning', { showWeatherEffects: true }, true, null],
    ['weather.precipitation.lightning', { showWeatherEffects: false }, false, EFFECTS],
  ] as const)('%s with %j is %s, showing %s', (id, weather, met, reason) => {
    const settings = withWeather(weather)
    const def = settingById(id)
    expect(def?.dependsOn?.met(settings)).toBe(met)
    expect(reasonOf(def, settings)).toBe(reason)
  })

  it('names the weather quality apart from the graphics quality', () => {
    const label = settingById('weather.report.stageQuality')?.label
    expect(label).toBeTruthy()
    expect(label).not.toBe(settingById('scene.quality.level')?.label)
  })
})
