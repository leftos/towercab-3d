import { useSettingsStore } from '@/stores/settingsStore'
import { useWeatherStore } from '@/stores/weatherStore'
import '@/components/UI/settings/SettingsDrawer.css'

/** What the weather report panel says in place of its report while weather effects are off */
export const WEATHER_EFFECTS_REASON = 'Needs Enable Weather Effects'

/** The parts of the airport report the panel shows */
export interface MetarReport {
  flightCategory: string
  visibilitySm: number
  clouds: readonly { cover: string; base: number }[]
}

export interface MetarPanelViewProps {
  /** Whether Enable Weather Effects is on */
  effectsOn: boolean
  /** Whether the first report is still being fetched */
  loading: boolean
  /** The current airport report, or null when none has arrived */
  report: MetarReport | null
}

/** A cloud layer as the readout writes it: cover and height in hundreds of feet, padded to three digits */
function cloudText({ cover, base }: MetarReport['clouds'][number]): string {
  return `${cover}${Math.round(base / 100)
    .toString()
    .padStart(3, '0')}`
}

/** The current airport report: flight category, visibility and cloud layers */
export function MetarPanelView({ effectsOn, loading, report }: MetarPanelViewProps) {
  if (!effectsOn) {
    return (
      <div className="drawer-row blocked">
        <div className="drawer-foot">
          <span>{WEATHER_EFFECTS_REASON}</span>
        </div>
      </div>
    )
  }
  return (
    <div className="drawer-row">
      {loading ? (
        <p className="drawer-status">
          <span className="loading">Loading weather...</span>
        </p>
      ) : report ? (
        <p className="drawer-status">
          <strong>{report.flightCategory}</strong> - Vis {report.visibilitySm}SM
          {report.clouds.length > 0 && <> | {report.clouds.map(cloudText).join(' ')}</>}
        </p>
      ) : (
        <p className="drawer-status">
          <span className="no-data">No weather data available</span>
        </p>
      )}
    </div>
  )
}

/** Reads the weather effects setting and the current report for its view */
export function MetarPanel() {
  const effectsOn = useSettingsStore((state) => state.weather.showWeatherEffects)
  const loading = useWeatherStore((state) => state.isLoading)
  const currentMetar = useWeatherStore((state) => state.currentMetar)
  const report = currentMetar
    ? { flightCategory: currentMetar.fltCat, visibilitySm: currentMetar.visib, clouds: currentMetar.clouds }
    : null
  return <MetarPanelView effectsOn={effectsOn} loading={loading} report={report} />
}
