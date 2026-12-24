import { useCallback } from 'react'
import { useSettingsStore } from '@/stores/settingsStore'
import { useViewportStore } from '@/stores/viewportStore'
import { useWeatherStore } from '@/stores/weatherStore'
import { isVisibleThroughWeather, weatherVisibilityToggles } from '@/utils/weatherVisibility'

/** Whether the weather lets the camera see an aircraft's datablock. Heights are above ground, all in meters. */
export type DatablockWeatherCheck = (
  cameraAltitudeAGL: number,
  aircraftAltitudeAGL: number,
  distanceMeters: number,
) => boolean

/**
 * Weather culling of the datablocks: beyond the METAR visibility or behind a BKN/OVC ceiling.
 *
 * @see utils/weatherVisibility.ts - The culling rules
 */
export function useDatablockWeather(): DatablockWeatherCheck {
  const viewMode = useViewportStore((state) => state.viewports.find((v) => v.id === 'main')?.cameraState.viewMode)
  const isTopDownView = viewMode === 'topdown'
  const cloudLayers = useWeatherStore((state) => state.cloudLayers)
  const currentMetar = useWeatherStore((state) => state.currentMetar)
  const showWeatherEffects = useSettingsStore((state) => state.weather.showWeatherEffects)
  const showBabylonFog = useSettingsStore((state) => state.weather.showBabylonFog)
  const showClouds = useSettingsStore((state) => state.weather.showClouds)
  const visibilityScale = useSettingsStore((state) => state.weather.visibilityScale)

  return useCallback(
    (cameraAltitudeAGL, aircraftAltitudeAGL, distanceMeters) =>
      isVisibleThroughWeather(
        {
          ...weatherVisibilityToggles({ showWeatherEffects, showBabylonFog, showClouds, visibilityScale }),
          isTopDownView,
          visibilityStatuteMiles: currentMetar ? currentMetar.visib : null,
          cloudLayers,
        },
        {
          cameraAltitudeMeters: cameraAltitudeAGL,
          aircraftAltitudeMeters: aircraftAltitudeAGL,
          horizontalDistanceMeters: distanceMeters,
        },
      ),
    [showWeatherEffects, showBabylonFog, showClouds, currentMetar, cloudLayers, visibilityScale, isTopDownView],
  )
}
