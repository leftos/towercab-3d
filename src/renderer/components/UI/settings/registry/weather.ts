import { MetarPanel, WEATHER_EFFECTS_REASON } from '@/components/UI/settings/panels/MetarPanel'
import { WeatherSourcesPanel } from '@/components/UI/settings/panels/WeatherSourcesPanel'
import { deviceSetting } from '@/components/UI/settings/registry/defineSetting'
import type { AllSettings, SettingDependency, SettingSection } from '@/components/UI/settings/registry/types'

const NEEDS_BABYLON_FOG = 'Needs Babylon Fog'
const NEEDS_PRECIPITATION = 'Needs Show Precipitation'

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

const needsBabylonFog = withWeatherEffects(({ device }) => device.weather.showBabylonFog, NEEDS_BABYLON_FOG)
const needsPrecipitation = withWeatherEffects(({ device }) => device.weather.showPrecipitation, NEEDS_PRECIPITATION)

export const WEATHER_SECTIONS: readonly SettingSection[] = [
  {
    title: 'Weather from the airport report',
    items: [
      deviceSetting({
        id: 'weather.report.enableWeatherEffects',
        fileKeys: ['weather.showWeatherEffects'],
        label: 'Enable Weather Effects',
        hint: 'Fetches real weather data for the current airport.',
        keywords: ['metar'],
        get: (settings) => settings.weather.showWeatherEffects,
        set: (store, showWeatherEffects) => store.updateWeatherSettings({ showWeatherEffects }),
        control: { kind: 'toggle' },
      }),
      deviceSetting({
        id: 'weather.report.enableInterpolation',
        fileKeys: ['weather.enableWeatherInterpolation'],
        label: 'Interpolate Weather from Nearby Stations',
        hint: 'Blend weather from the 3 nearest METAR stations based on camera position.',
        dependsOn: weatherEffects,
        get: (settings) => settings.weather.enableWeatherInterpolation,
        set: (store, enableWeatherInterpolation) => store.updateWeatherSettings({ enableWeatherInterpolation }),
        control: { kind: 'toggle' },
      }),
      {
        kind: 'panel',
        id: 'weather.report.sources',
        label: 'Weather Sources',
        keywords: ['stations', 'metar', 'interpolation'],
        unlabelled: true,
        Component: WeatherSourcesPanel,
      },
      deviceSetting({
        id: 'weather.report.stageQuality',
        fileKeys: ['weather.stageQuality'],
        label: 'Weather Quality',
        hint: 'Cloud, fog, rain and snow detail. Lower draws clouds nearer and coarser and fewer drops and flakes for a faster frame; smaller insets use a lower quality. Low also leaves the ground dry in rain.',
        keywords: ['performance', 'slow'],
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
        label: 'Show Cloud Layers',
        keywords: ['sky'],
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
        label: 'Cesium Fog (Distance Fade)',
        hint: 'Reduces terrain/imagery draw distance based on visibility.',
        keywords: ['haze', 'mist'],
        dependsOn: weatherEffects,
        get: (settings) => settings.weather.showCesiumFog,
        set: (store, showCesiumFog) => store.updateWeatherSettings({ showCesiumFog }),
        control: { kind: 'toggle' },
      }),
      deviceSetting({
        id: 'weather.fog.babylonFog',
        fileKeys: ['weather.showBabylonFog'],
        label: 'Babylon Fog (Visual Atmosphere)',
        hint: 'Draws visible fog over aircraft, buildings and terrain, and hides the labels of aircraft lost in it.',
        keywords: ['haze', 'mist'],
        dependsOn: weatherEffects,
        get: (settings) => settings.weather.showBabylonFog,
        set: (store, showBabylonFog) => store.updateWeatherSettings({ showBabylonFog }),
        control: { kind: 'toggle' },
      }),
      deviceSetting({
        id: 'weather.fog.intensity',
        fileKeys: ['weather.fogIntensity'],
        label: 'Fog Intensity',
        hint: 'How opaque the fog dome appears. Lower = clearer.',
        keywords: ['haze', 'mist', 'foggy'],
        dependsOn: needsBabylonFog,
        get: (settings) => settings.weather.fogIntensity,
        set: (store, fogIntensity) => store.updateWeatherSettings({ fogIntensity }),
        control: { kind: 'slider', min: 0.5, max: 2, step: 0.1, unit: 'x' },
      }),
      deviceSetting({
        id: 'weather.fog.visibilityScale',
        fileKeys: ['weather.visibilityScale'],
        label: 'Visibility Scale',
        hint: 'Multiplier for fog distance. 2.0 = see twice as far as METAR visibility.',
        keywords: ['haze', 'mist', 'fog', 'far'],
        dependsOn: needsBabylonFog,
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
        label: 'Show Precipitation (Rain/Snow)',
        dependsOn: weatherEffects,
        get: (settings) => settings.weather.showPrecipitation,
        set: (store, showPrecipitation) => store.updateWeatherSettings({ showPrecipitation }),
        control: { kind: 'toggle' },
      }),
      deviceSetting({
        id: 'weather.precipitation.glassDroplets',
        fileKeys: ['weather.showGlassDroplets'],
        label: 'Droplets on the glass',
        hint: 'Raindrops on the tower cab windows while it rains. Not drawn at Low weather quality.',
        keywords: ['rain', 'window', 'cab'],
        dependsOn: needsPrecipitation,
        get: (settings) => settings.weather.showGlassDroplets,
        set: (store, showGlassDroplets) => store.updateWeatherSettings({ showGlassDroplets }),
        control: { kind: 'toggle' },
      }),
      deviceSetting({
        id: 'weather.precipitation.intensity',
        fileKeys: ['weather.precipitationIntensity'],
        label: 'Precipitation Intensity',
        hint: 'Particle density for rain and snow effects.',
        keywords: ['rain', 'snow'],
        dependsOn: needsPrecipitation,
        get: (settings) => settings.weather.precipitationIntensity,
        set: (store, precipitationIntensity) => store.updateWeatherSettings({ precipitationIntensity }),
        control: { kind: 'slider', min: 0.5, max: 2, step: 0.1, unit: 'x' },
      }),
      deviceSetting({
        id: 'weather.precipitation.lightning',
        fileKeys: ['weather.showLightning'],
        label: 'Show Lightning (Thunderstorms)',
        keywords: ['flash', 'storm'],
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
        label: 'METAR Report',
        keywords: ['weather', 'station', 'readout'],
        unlabelled: true,
        Component: MetarPanel,
      },
    ],
  },
]
