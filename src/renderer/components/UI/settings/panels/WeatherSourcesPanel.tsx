import { useSettingsStore } from '@/stores/settingsStore'
import { useWeatherStore } from '@/stores/weatherStore'
import type { InterpolationSource } from '@/types/weather'
import '@/components/UI/settings/SettingsDrawer.css'

export interface WeatherSourcesPanelViewProps {
  /** Whether Enable Weather Effects is on */
  effectsOn: boolean
  /** Whether weather is interpolated from nearby stations */
  interpolationOn: boolean
  /** The stations blended, or null when there is no interpolated weather */
  stations: readonly InterpolationSource[] | null
}

/** The stations blended into the current weather, with their weights */
export function WeatherSourcesPanelView({ effectsOn, interpolationOn, stations }: WeatherSourcesPanelViewProps) {
  if (!effectsOn || !interpolationOn || stations === null || stations.length <= 1) return null
  const listed = stations.map((station) => `${station.icao} (${Math.round(station.weight * 100)}%)`).join(', ')
  return (
    <div className="drawer-row">
      <p className="drawer-hint">Sources: {listed}</p>
    </div>
  )
}

/** Reads the weather settings and the interpolated stations for its view */
export function WeatherSourcesPanel() {
  const effectsOn = useSettingsStore((state) => state.weather.showWeatherEffects)
  const interpolationOn = useSettingsStore((state) => state.weather.enableWeatherInterpolation)
  const stations = useWeatherStore((state) => state.interpolatedWeather?.sourceStations ?? null)
  return <WeatherSourcesPanelView effectsOn={effectsOn} interpolationOn={interpolationOn} stations={stations} />
}
