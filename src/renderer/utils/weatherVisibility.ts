import { CLOUD_CEILING_COVERAGE_THRESHOLD, STATUTE_MILES_TO_METERS } from '@/constants'
import type { WeatherSettings, WeatherVisibilityConditions, WeatherVisibilityParams } from '@/types'

/** Weather toggles shared by every weather-visibility caller, with the fog choice resolved once. */
export type WeatherVisibilityToggles = Pick<
  WeatherVisibilityConditions,
  'showWeatherEffects' | 'cullBeyondVisibility' | 'showClouds' | 'visibilityScale'
>

/**
 * Reads the weather settings group into the toggles that gate weather effects.
 *
 * The fog drawn over aircraft, buildings and terrain is `showBabylonFog`, so that
 * toggle also decides whether aircraft beyond the reported visibility are hidden;
 * `showCesiumFog` has no say in it.
 *
 * Args:
 *   weather: Weather settings group, or the fields read here.
 *
 * Returns:
 *   The shared toggles, with `cullBeyondVisibility` following `showBabylonFog`.
 */
export function weatherVisibilityToggles(
  weather: Pick<WeatherSettings, 'showWeatherEffects' | 'showBabylonFog' | 'showClouds' | 'visibilityScale'>,
): WeatherVisibilityToggles {
  return {
    showWeatherEffects: weather.showWeatherEffects,
    cullBeyondVisibility: weather.showBabylonFog,
    showClouds: weather.showClouds,
    visibilityScale: weather.visibilityScale,
  }
}

/**
 * Decides whether weather leaves an aircraft visible from the camera.
 *
 * Two rules hide an aircraft, each behind its own toggle:
 * - Surface visibility: the aircraft is farther than the METAR visibility
 *   (statute miles × `visibilityScale`). An aircraft exactly at that distance stays visible.
 * - Cloud ceiling: a layer with coverage at or above BKN lies strictly between the
 *   camera and aircraft altitudes. A layer exactly at either altitude does not hide it.
 *   Skipped in top-down view.
 *
 * Args:
 *   conditions: Weather state and toggles, shared by every aircraft in one pass.
 *   geometry: Camera and aircraft heights above ground, like the METAR cloud bases, and the
 *     horizontal distance between them, all in meters. `useAircraftFiltering` currently
 *     passes sea-level heights instead (known issue, tracked separately).
 *
 * Returns:
 *   True when the aircraft is visible, false when weather hides it.
 */
export function isVisibleThroughWeather(
  conditions: WeatherVisibilityConditions,
  geometry: WeatherVisibilityParams,
): boolean {
  if (!conditions.showWeatherEffects) return true
  if (isBeyondVisibility(conditions, geometry.horizontalDistanceMeters)) return false
  if (isBehindCeiling(conditions, geometry.cameraAltitudeMeters, geometry.aircraftAltitudeMeters)) return false
  return true
}

function isBeyondVisibility(conditions: WeatherVisibilityConditions, horizontalDistanceMeters: number): boolean {
  if (conditions.visibilityStatuteMiles === null || !conditions.cullBeyondVisibility) return false
  const visibilityMeters = conditions.visibilityStatuteMiles * STATUTE_MILES_TO_METERS * conditions.visibilityScale
  return horizontalDistanceMeters > visibilityMeters
}

function isBehindCeiling(
  conditions: WeatherVisibilityConditions,
  cameraAltitudeMeters: number,
  aircraftAltitudeMeters: number,
): boolean {
  if (!conditions.showClouds || conditions.isTopDownView) return false
  const lowerAlt = Math.min(cameraAltitudeMeters, aircraftAltitudeMeters)
  const higherAlt = Math.max(cameraAltitudeMeters, aircraftAltitudeMeters)
  return conditions.cloudLayers.some(
    (layer) =>
      layer.coverage >= CLOUD_CEILING_COVERAGE_THRESHOLD && layer.altitude > lowerAlt && layer.altitude < higherAlt,
  )
}
