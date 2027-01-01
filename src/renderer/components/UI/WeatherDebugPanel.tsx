import { useState } from 'react'
import { GroundStateLine } from '@/components/UI/GroundStateLine'
import { useWeatherStore } from '@/stores/weatherStore'
import type { CloudLayer, Convective, PrecipitationType } from '@/types'
import { cloudCoverage } from '@/utils/metarDerived'
import './WeatherDebugPanel.css'

type PrecipIntensity = 'none' | 'light' | 'moderate' | 'heavy'
type PrecipType = 'rain' | 'snow'
type CloudCoverage = 'CLR' | 'FEW' | 'SCT' | 'BKN' | 'OVC'

interface DebugCloudLayer {
  coverage: CloudCoverage
  altitudeHundreds: number // Altitude in hundreds of feet AGL
  convective: Convective | null
}

/** The store's cloud layers for those set in the panel: lowest first, clear ones left out */
export function debugCloudLayers(layers: readonly DebugCloudLayer[]): CloudLayer[] {
  return layers
    .filter((l) => l.coverage !== 'CLR')
    .map((l) => ({
      type: l.coverage,
      coverage: cloudCoverage(l.coverage),
      altitude: l.altitudeHundreds * 100 * 0.3048, // Convert hundreds of feet to meters
      convective: l.convective,
    }))
    .sort((a, b) => a.altitude - b.altitude)
}

/**
 * Dev-only panel for overriding METAR weather settings
 * to test precipitation effects without waiting for real weather
 */
export function WeatherDebugPanel() {
  const [isOpen, setIsOpen] = useState(false)
  const [precipType, setPrecipType] = useState<PrecipType>('rain')
  const [precipIntensity, setPrecipIntensity] = useState<PrecipIntensity>('none')
  const [windSpeed, setWindSpeed] = useState(10)
  const [windGust, setWindGust] = useState(0)
  const [windDirection, setWindDirection] = useState(270)
  const [hasThunderstorm, setHasThunderstorm] = useState(false)

  // Cloud layer override state
  const [cloudLayersOverride, setCloudLayersOverride] = useState<DebugCloudLayer[]>([])

  const setPrecipitation = useWeatherStore((state) => state.setPrecipitation)
  const setWind = useWeatherStore((state) => state.setWind)
  const setCloudLayers = useWeatherStore((state) => state.setCloudLayers)
  const setDebugOverriding = useWeatherStore((state) => state.setDebugOverriding)
  const isDebugOverriding = useWeatherStore((state) => state.isDebugOverriding)
  const currentCloudLayers = useWeatherStore((state) => state.cloudLayers)

  // Apply all weather overrides (precipitation, wind, and clouds)
  const applyOverride = () => {
    // Build precipitation data
    const types: { type: PrecipitationType; intensity: 'light' | 'moderate' | 'heavy'; code: string }[] = []

    if (precipIntensity !== 'none') {
      // Build METAR-style code: '-RA', 'RA', '+RA', etc.
      const intensityPrefix = precipIntensity === 'light' ? '-' : precipIntensity === 'heavy' ? '+' : ''
      const typeCode = precipType === 'rain' ? 'RA' : 'SN'
      types.push({
        type: precipType,
        intensity: precipIntensity as 'light' | 'moderate' | 'heavy',
        code: `${intensityPrefix}${typeCode}`,
      })
    }

    const precipState = {
      active: precipIntensity !== 'none',
      types,
      hasThunderstorm,
      blowingSnow: null,
    }
    setPrecipitation(precipState)

    setWind({
      speed: windSpeed,
      direction: windDirection,
      gustSpeed: windGust > 0 ? windGust : null,
      isVariable: false,
    })

    setCloudLayers(debugCloudLayers(cloudLayersOverride))

    // Enable debug override mode to prevent METAR updates from overwriting
    setDebugOverriding(true)
  }

  const clearOverride = () => {
    // Clear local UI state
    setPrecipIntensity('none')
    setHasThunderstorm(false)
    setWindSpeed(10)
    setWindGust(0)
    setWindDirection(270)
    setCloudLayersOverride([])

    // Disable debug override mode - this will restore weather from METAR
    setDebugOverriding(false)
  }

  // Cloud layer management
  const addCloudLayer = () => {
    if (cloudLayersOverride.length >= 4) return // Max 4 layers
    setCloudLayersOverride([...cloudLayersOverride, { coverage: 'SCT', altitudeHundreds: 30, convective: null }])
  }

  const removeCloudLayer = (index: number) => {
    setCloudLayersOverride(cloudLayersOverride.filter((_, i) => i !== index))
  }

  const updateCloudLayer = (index: number, updates: Partial<DebugCloudLayer>) => {
    setCloudLayersOverride(cloudLayersOverride.map((layer, i) => (i === index ? { ...layer, ...updates } : layer)))
  }

  if (!isOpen) {
    return (
      <button
        type="button"
        className="weather-debug-toggle"
        onClick={() => setIsOpen(true)}
        title="Weather Debug Panel"
      >
        WX
      </button>
    )
  }

  return (
    <div className="weather-debug-panel">
      <div className="weather-debug-header">
        <span>Weather Debug</span>
        <button type="button" onClick={() => setIsOpen(false)}>
          X
        </button>
      </div>

      <div className="weather-debug-content">
        <div className="weather-debug-row">
          <span>Precipitation</span>
          <select value={precipType} onChange={(e) => setPrecipType(e.target.value as PrecipType)}>
            <option value="rain">Rain</option>
            <option value="snow">Snow</option>
          </select>
        </div>

        <div className="weather-debug-row">
          <span>Intensity</span>
          <select value={precipIntensity} onChange={(e) => setPrecipIntensity(e.target.value as PrecipIntensity)}>
            <option value="none">None</option>
            <option value="light">Light (-)</option>
            <option value="moderate">Moderate</option>
            <option value="heavy">Heavy (+)</option>
          </select>
        </div>

        <div className="weather-debug-row">
          <span>Wind Dir: {windDirection}°</span>
          <input
            type="range"
            min="0"
            max="360"
            step="10"
            value={windDirection}
            onChange={(e) => setWindDirection(Number(e.target.value))}
          />
        </div>

        <div className="weather-debug-row">
          <span>Wind: {windSpeed} kt</span>
          <input
            type="range"
            min="0"
            max="50"
            step="1"
            value={windSpeed}
            onChange={(e) => setWindSpeed(Number(e.target.value))}
          />
        </div>

        <div className="weather-debug-row">
          <span>Gust: {windGust > 0 ? `${windGust} kt` : 'None'}</span>
          <input
            type="range"
            min="0"
            max="60"
            step="1"
            value={windGust}
            onChange={(e) => setWindGust(Number(e.target.value))}
          />
        </div>

        <div className="weather-debug-row">
          <label>
            <input type="checkbox" checked={hasThunderstorm} onChange={(e) => setHasThunderstorm(e.target.checked)} />
            Thunderstorm (TS)
          </label>
        </div>

        {/* Cloud Layers Section */}
        <div className="weather-debug-section">
          <div className="weather-debug-section-header">
            <span>Cloud Layers</span>
            <button
              type="button"
              onClick={addCloudLayer}
              disabled={cloudLayersOverride.length >= 4}
              title="Add cloud layer"
            >
              +
            </button>
          </div>

          {/* Current METAR clouds display */}
          {!isDebugOverriding && currentCloudLayers.length > 0 && (
            <div className="weather-debug-metar-clouds">
              <span className="weather-debug-label">From METAR:</span>
              {currentCloudLayers.map((layer) => (
                <span key={`${layer.type}-${layer.altitude}`} className="weather-debug-cloud-tag">
                  {layer.type}
                  {String(Math.round(layer.altitude / 0.3048 / 100)).padStart(3, '0')}
                  {layer.convective}
                </span>
              ))}
            </div>
          )}

          {/* Override cloud layers */}
          {cloudLayersOverride.map((layer, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: cloud layer order is the identity; layers are added/removed by index
            <div key={index} className="weather-debug-cloud-layer">
              <select
                value={layer.coverage}
                onChange={(e) => updateCloudLayer(index, { coverage: e.target.value as CloudCoverage })}
              >
                <option value="CLR">CLR</option>
                <option value="FEW">FEW</option>
                <option value="SCT">SCT</option>
                <option value="BKN">BKN</option>
                <option value="OVC">OVC</option>
              </select>
              <input
                type="number"
                min="1"
                max="500"
                value={layer.altitudeHundreds}
                onChange={(e) => updateCloudLayer(index, { altitudeHundreds: Number(e.target.value) })}
                title="Altitude in hundreds of feet AGL"
              />
              <span className="weather-debug-altitude-label">00 ft</span>
              <select
                value={layer.convective ?? ''}
                onChange={(e) => updateCloudLayer(index, { convective: (e.target.value || null) as Convective | null })}
                title="Cloud type: none, towering cumulus or cumulonimbus"
              >
                <option value="">--</option>
                <option value="TCU">TCU</option>
                <option value="CB">CB</option>
              </select>
              <button
                type="button"
                onClick={() => removeCloudLayer(index)}
                className="weather-debug-remove"
                title="Remove layer"
              >
                ×
              </button>
            </div>
          ))}
        </div>

        <GroundStateLine />

        {/* Unified Apply/Clear buttons at the bottom */}
        <div className="weather-debug-buttons">
          <button type="button" className={isDebugOverriding ? 'active' : ''} onClick={applyOverride}>
            Apply
          </button>
          <button type="button" onClick={clearOverride}>
            Clear
          </button>
        </div>

        {isDebugOverriding && <div className="weather-debug-status">Override active (METAR will not overwrite)</div>}
      </div>
    </div>
  )
}
