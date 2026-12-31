/**
 * Serialization of the weather payload the main window sends to its insets.
 */

import type { MetarData } from '@/services/MetarService'
import { type GroundStateSource, groundStateInForce } from '@/stores/weather/groundState'
import type { CloudLayer, PrecipitationState, WindState } from '@/types'
import type { SerializedWeather } from '@/types/shared-worker'

/** Fields of the weather store the inset's weather payload is built from */
export interface SerializedWeatherSource extends GroundStateSource {
  fogDensity: number
  currentMetar: MetarData | null
  cloudLayers: CloudLayer[] | null
  wind: WindState
  precipitation: PrecipitationState
}

/**
 * Build the weather payload an inset receives over the SharedWorker.
 *
 * Visibility, sky obscuration and obscuration kind come from the current METAR and fall back to
 * clear weather when no METAR is loaded. Precipitation comes from the store's own state so
 * interpolated and debug weather carry over.
 *
 * @param weather - Fields of the main window's weather store
 * @returns The weather payload sent to insets
 */
export function serializedWeather(weather: SerializedWeatherSource): SerializedWeather {
  return {
    fogDensity: weather.fogDensity,
    visibility: weather.currentMetar?.visib ?? 10,
    skyObscured: weather.currentMetar?.skyObscured ?? false,
    obscuration: weather.currentMetar?.obscuration ?? null,
    cloudLayers:
      weather.cloudLayers?.map((c) => ({
        altitude: c.altitude,
        coverage: c.coverage,
        type: c.type,
        convective: c.convective,
      })) ?? [],
    wind: weather.wind,
    precipitation: weather.precipitation,
    groundState: groundStateInForce(weather),
  }
}
