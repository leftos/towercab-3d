import { Cartesian3 } from 'cesium'
import { CLOUD_CEILING_COVERAGE_THRESHOLD } from '@/constants'
import type { DrawnFog, WeatherVisibilityConditions, WeatherVisibilityParams } from '@/types'

/**
 * Decides whether weather leaves an aircraft visible from the camera.
 *
 * Two rules hide an aircraft, each behind its own toggle:
 * - Drawn fog: when fog is drawn (`fog` non-null), the aircraft is farther from
 *   the camera than one over the drawn density, the distance the fog on screen
 *   hides. An aircraft exactly at that distance stays visible. The fog's thinning
 *   with height is left out.
 * - Cloud ceiling: a layer with coverage at or above BKN lies strictly between the
 *   camera and aircraft altitudes. A layer exactly at either altitude does not hide it.
 *   Skipped in top-down view.
 *
 * Args:
 *   conditions: Weather state and drawn fog, shared by every aircraft in one pass.
 *   geometry: Camera and aircraft heights above ground, like the METAR cloud bases, and the
 *     aircraft position, all in meters; the camera's position comes with `conditions.fog`.
 *     `useAircraftFiltering` currently passes sea-level heights instead (known issue, tracked
 *     separately).
 *
 * Returns:
 *   True when the aircraft is visible, false when weather hides it.
 */
export function isVisibleThroughWeather(
  conditions: WeatherVisibilityConditions,
  geometry: WeatherVisibilityParams,
): boolean {
  if (!conditions.showWeatherEffects) return true
  if (isBeyondDrawnFog(conditions.fog, geometry.aircraftPosition)) return false
  if (isBehindCeiling(conditions, geometry.cameraAltitudeMeters, geometry.aircraftAltitudeMeters)) return false
  return true
}

function isBeyondDrawnFog(fog: DrawnFog | null, aircraftPosition: Cartesian3): boolean {
  if (!fog) return false
  return Cartesian3.distance(fog.cameraPosition, aircraftPosition) > 1 / fog.densityPerMeter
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
