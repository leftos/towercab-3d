import { MetarPanel, WEATHER_EFFECTS_REASON } from '@/components/UI/settings/panels/MetarPanel'
import { WeatherSourcesPanel } from '@/components/UI/settings/panels/WeatherSourcesPanel'
import { deviceSetting } from '@/components/UI/settings/registry/defineSetting'
import type { AllSettings, SettingDependency, SettingSection } from '@/components/UI/settings/registry/types'

const NEEDS_VISIBLE_FOG = 'Needs Visible fog'
const NEEDS_PRECIPITATION = 'Needs Rain and snow'

const weatherEffects: SettingDependency = {
  met: ({ device }) => device.weather.showWeatherEffects,
  reason: WEATHER_EFFECTS_REASON,
}

/**
 * Weather effects, and one more condition that matters only while effects are on. While both fail,
 * the row names weather effects, the outer condition.
 */
function withWeatherEffects(met: (settings: AllSettings) => boolean, innerReason: string): SettingDependency {
  return {
    met: (settings) => settings.device.weather.showWeatherEffects && met(settings),
    reason: (settings) => (settings.device.weather.showWeatherEffects ? innerReason : WEATHER_EFFECTS_REASON),
  }
}

const needsVisibleFog = withWeatherEffects(({ device }) => device.weather.showFog, NEEDS_VISIBLE_FOG)
const needsPrecipitation = withWeatherEffects(({ device }) => device.weather.showPrecipitation, NEEDS_PRECIPITATION)

export const WEATHER_SECTIONS: readonly SettingSection[] = [
  {
    title: 'Airport weather',
    items: [
      deviceSetting({
        id: 'weather.report.enableWeatherEffects',
        fileKeys: ['weather.showWeatherEffects'],
        label: 'Weather effects',
        hint: "Draws the clouds, fog, rain, snow and lightning in the current airport's METAR.",
        keywords: ['metar', 'enable', 'report'],
        get: (settings) => settings.weather.showWeatherEffects,
        set: (store, showWeatherEffects) => store.updateWeatherSettings({ showWeatherEffects }),
        control: { kind: 'toggle' },
      }),
      deviceSetting({
        id: 'weather.report.enableInterpolation',
        fileKeys: ['weather.enableWeatherInterpolation'],
        label: 'Blend nearby stations',
        hint:
          'Mixes the METARs of the 3 stations nearest to the camera while no airport is selected. ' +
          'With an airport selected, its own report counts.',
        keywords: ['interpolate from', 'interpolation', 'report'],
        dependsOn: weatherEffects,
        get: (settings) => settings.weather.enableWeatherInterpolation,
        set: (store, enableWeatherInterpolation) => store.updateWeatherSettings({ enableWeatherInterpolation }),
        control: { kind: 'toggle' },
      }),
      {
        kind: 'panel',
        id: 'weather.report.sources',
        label: 'Weather sources',
        keywords: ['stations', 'metar', 'interpolation'],
        unlabelled: true,
        Component: WeatherSourcesPanel,
      },
      deviceSetting({
        id: 'weather.report.stageQuality',
        fileKeys: ['weather.stageQuality'],
        label: 'Weather quality',
        hint:
          'Lower is faster: coarser clouds that end nearer, less fog detail, fewer drops and flakes. Low also leaves ' +
          'the ground dry in rain. Smaller insets use a lower quality.',
        keywords: ['performance', 'slow', 'report'],
        dependsOn: weatherEffects,
        get: (settings) => settings.weather.stageQuality,
        set: (store, stageQuality) => store.updateWeatherSettings({ stageQuality }),
        control: {
          kind: 'segmented',
          options: [
            { value: 'low', label: 'Low' },
            { value: 'medium', label: 'Medium' },
            { value: 'high', label: 'High' },
          ],
        },
      }),
    ],
  },
  {
    title: 'Clouds',
    items: [
      deviceSetting({
        id: 'weather.clouds.showClouds',
        fileKeys: ['weather.showClouds'],
        label: 'Cloud layers',
        keywords: ['sky', 'show'],
        dependsOn: weatherEffects,
        get: (settings) => settings.weather.showClouds,
        set: (store, showClouds) => store.updateWeatherSettings({ showClouds }),
        control: { kind: 'toggle' },
      }),
    ],
  },
  {
    title: 'Fog',
    items: [
      deviceSetting({
        id: 'weather.fog.cesiumFog',
        fileKeys: ['weather.showCesiumFog'],
        label: 'Far ground fade',
        hint: 'With Visible fog on, only lowers the detail of far ground. With it off, fades far ground by the METAR visibility.',
        keywords: ['haze', 'mist', 'cesium', 'distance', 'terrain', 'imagery'],
        dependsOn: weatherEffects,
        get: (settings) => settings.weather.showCesiumFog,
        set: (store, showCesiumFog) => store.updateWeatherSettings({ showCesiumFog }),
        control: { kind: 'toggle' },
      }),
      deviceSetting({
        id: 'weather.fog.visibleFog',
        fileKeys: ['weather.showFog'],
        label: 'Visible fog',
        hint: 'Draws fog over aircraft, buildings and terrain, and hides the datablocks of aircraft lost in it.',
        keywords: ['haze', 'mist', 'babylon', 'visual atmosphere', 'label'],
        dependsOn: weatherEffects,
        get: (settings) => settings.weather.showFog,
        set: (store, showFog) => store.updateWeatherSettings({ showFog }),
        control: { kind: 'toggle' },
      }),
      deviceSetting({
        id: 'weather.fog.intensity',
        fileKeys: ['weather.fogIntensity'],
        label: 'Fog intensity',
        hint: 'How thick the fog looks. Lower is clearer.',
        keywords: ['haze', 'mist', 'foggy', 'opaque', 'dome'],
        dependsOn: needsVisibleFog,
        get: (settings) => settings.weather.fogIntensity,
        set: (store, fogIntensity) => store.updateWeatherSettings({ fogIntensity }),
        control: { kind: 'slider', min: 0.5, max: 2, step: 0.1, unit: 'x' },
      }),
      deviceSetting({
        id: 'weather.fog.visibilityScale',
        fileKeys: ['weather.visibilityScale'],
        label: 'Fog distance',
        hint: 'How far you see in fog. At 2.0x it is twice the METAR visibility.',
        keywords: ['haze', 'mist', 'fog', 'far', 'scale'],
        dependsOn: needsVisibleFog,
        get: (settings) => settings.weather.visibilityScale,
        set: (store, visibilityScale) => store.updateWeatherSettings({ visibilityScale }),
        control: { kind: 'slider', min: 0.5, max: 2, step: 0.1, unit: 'x' },
      }),
    ],
  },
  {
    title: 'Rain, snow and storms',
    items: [
      deviceSetting({
        id: 'weather.precipitation.show',
        fileKeys: ['weather.showPrecipitation'],
        label: 'Rain and snow',
        keywords: ['show', 'precipitation'],
        dependsOn: weatherEffects,
        get: (settings) => settings.weather.showPrecipitation,
        set: (store, showPrecipitation) => store.updateWeatherSettings({ showPrecipitation }),
        control: { kind: 'toggle' },
      }),
      deviceSetting({
        id: 'weather.precipitation.glassDroplets',
        fileKeys: ['weather.showGlassDroplets'],
        label: 'Raindrops on the cab windows',
        hint: 'Not drawn at Low weather quality.',
        keywords: ['rain', 'window', 'cab', 'droplets', 'glass'],
        dependsOn: needsPrecipitation,
        get: (settings) => settings.weather.showGlassDroplets,
        set: (store, showGlassDroplets) => store.updateWeatherSettings({ showGlassDroplets }),
        control: { kind: 'toggle' },
      }),
      deviceSetting({
        id: 'weather.precipitation.intensity',
        fileKeys: ['weather.precipitationIntensity'],
        label: 'Rain and snow density',
        keywords: ['rain', 'snow', 'precipitation intensity', 'particle'],
        dependsOn: needsPrecipitation,
        get: (settings) => settings.weather.precipitationIntensity,
        set: (store, precipitationIntensity) => store.updateWeatherSettings({ precipitationIntensity }),
        control: { kind: 'slider', min: 0.5, max: 2, step: 0.1, unit: 'x' },
      }),
      deviceSetting({
        id: 'weather.precipitation.lightning',
        fileKeys: ['weather.showLightning'],
        label: 'Lightning',
        keywords: ['flash', 'storm', 'show', 'thunderstorms'],
        dependsOn: weatherEffects,
        get: (settings) => settings.weather.showLightning,
        set: (store, showLightning) => store.updateWeatherSettings({ showLightning }),
        control: { kind: 'toggle' },
      }),
    ],
  },
  {
    title: 'Current report',
    items: [
      {
        kind: 'panel',
        id: 'weather.currentReport.metar',
        label: 'METAR report',
        keywords: ['weather', 'station', 'readout'],
        unlabelled: true,
        Component: MetarPanel,
      },
    ],
  },
]
