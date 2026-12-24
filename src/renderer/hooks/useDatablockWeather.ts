import type * as Cesium from 'cesium'
import { useCallback } from 'react'
import { useSettingsStore } from '@/stores/settingsStore'
import { useViewportStore } from '@/stores/viewportStore'
import { useWeatherStore } from '@/stores/weatherStore'
import { drawnFog } from '@/utils/drawnFog'
import { isVisibleThroughWeather } from '@/utils/weatherVisibility'

/** Whether the weather lets the camera see an aircraft's datablock. Heights are above ground, all in meters. */
export type DatablockWeatherCheck = (
  cameraAltitudeAGL: number,
  aircraftAltitudeAGL: number,
  aircraftPosition: Cesium.Cartesian3,
) => boolean

/**
 * Weather culling of the datablocks: beyond the fog the weather stage draws now or behind a BKN/OVC ceiling.
 *
 * @see utils/weatherVisibility.ts - The culling rules
 */
export function useDatablockWeather(): DatablockWeatherCheck {
  const viewMode = useViewportStore((state) => state.viewports.find((v) => v.id === 'main')?.cameraState.viewMode)
  const isTopDownView = viewMode === 'topdown'
  const cloudLayers = useWeatherStore((state) => state.cloudLayers)
  const showWeatherEffects = useSettingsStore((state) => state.weather.showWeatherEffects)
  const showClouds = useSettingsStore((state) => state.weather.showClouds)

  return useCallback(
    (cameraAltitudeAGL, aircraftAltitudeAGL, aircraftPosition) =>
      isVisibleThroughWeather(
        {
          showWeatherEffects,
          showClouds,
          isTopDownView,
          fog: drawnFog(),
          cloudLayers,
        },
        {
          cameraAltitudeMeters: cameraAltitudeAGL,
          aircraftAltitudeMeters: aircraftAltitudeAGL,
          aircraftPosition,
        },
      ),
    [showWeatherEffects, showClouds, cloudLayers, isTopDownView],
  )
}
