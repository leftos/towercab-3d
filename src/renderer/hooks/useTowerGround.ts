/**
 * Keeps the default camera on the ground drawn at the place the camera's height counts from.
 *
 * A camera with a height above ground stands on the terrain sampled at that place, sampled again on
 * every change of the globe's terrain. Only a height sampled from real terrain counts: without one the camera
 * stays at its height over the field, and a later sample that fails keeps the ground it has.
 */

import * as Cesium from 'cesium'
import { useEffect } from 'react'
import { useAirportStore } from '@/stores/airportStore'
import type { LoadedScenery, View3dPosition } from '@/types/mod'
import { terrainReady } from '@/utils/groundedModel'

/** Samples the ground at a place now and on every terrain change; the newest request wins. */
function watchGround(viewer: Cesium.Viewer, place: { icao: string; lat: number; lon: number }): () => void {
  let newest = 0
  let stopped = false

  const sample = async (): Promise<void> => {
    const provider = viewer.isDestroyed() ? undefined : viewer.terrainProvider
    if (!terrainReady(provider)) return
    const request = ++newest
    const isNewest = () => !stopped && request === newest
    try {
      const at = Cesium.Cartographic.fromDegrees(place.lon, place.lat)
      const [sampled] = await Cesium.sampleTerrainMostDetailed(provider, [at])
      if (!isNewest()) return
      // Cesium leaves the height undefined where the terrain has no data
      const height: number | undefined = sampled?.height
      if (height === undefined || !Number.isFinite(height)) throw new Error('the terrain has no height there')
      useAirportStore.getState().setTowerGround({ icao: place.icao, height })
    } catch (error) {
      if (!isNewest()) return
      console.warn(`[useTowerGround] No ground under the tower at ${place.icao}; the camera stays where it is:`, error)
    }
  }

  const removeListener = viewer.scene.globe.terrainProviderChanged.addEventListener(() => void sample())
  void sample()
  return () => {
    stopped = true
    removeListener()
  }
}

/**
 * Samples the ground at the place the camera's height counts from, while the camera has a height above ground.
 *
 * @param viewer - Cesium viewer (null during initialization)
 * @param scenery - The scenery of the airport on screen, or null without one (an inset has none)
 * @param eye - The default camera in use
 */
export function useTowerGround(
  viewer: Cesium.Viewer | null,
  scenery: LoadedScenery | null,
  eye: View3dPosition | null,
): void {
  const place = eye?.heightAboveGround === undefined ? undefined : scenery?.groundPlace
  const icao = scenery?.icao
  const lat = place?.lat
  const lon = place?.lon

  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || icao === undefined || lat === undefined || lon === undefined) return
    return watchGround(viewer, { icao, lat, lon })
  }, [viewer, icao, lat, lon])
}
