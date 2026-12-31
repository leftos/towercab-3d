import { Cartesian3, type Viewer } from 'cesium'
import { useEffect, useRef } from 'react'
import { createBinocularCamera } from '@/hooks/binocularCamera'
import { watchBinocularEnds } from '@/hooks/binocularEnds'
import type { InterpolatedAircraftState } from '@/types/vatsim'

/**
 * Draws this window's view through the binoculars while they are open.
 *
 * Call it after `useCesiumCamera`: its preRender listener must run after the camera code's, whose camera it
 * keeps and gives back.
 *
 * @param viewer - The Cesium viewer
 * @param viewportId - The view of this window
 * @param interpolatedAircraft - Where the aircraft are drawn
 * @param isInputEnabled - False in an inset that is not activated, which ends its zoom
 */
export function useBinocularCamera(
  viewer: Viewer | null,
  viewportId: string,
  interpolatedAircraft: Map<string, InterpolatedAircraftState>,
  isInputEnabled: boolean,
): void {
  const aircraftRef = useRef(interpolatedAircraft)
  aircraftRef.current = interpolatedAircraft

  useEffect(() => {
    if (!isInputEnabled || !viewer || viewer.isDestroyed()) return

    const positionOf = (callsign: string) => {
      const aircraft = aircraftRef.current.get(callsign)
      if (!aircraft) return null
      const { interpolatedLongitude, interpolatedLatitude, interpolatedAltitude } = aircraft
      return Cartesian3.fromDegrees(interpolatedLongitude, interpolatedLatitude, interpolatedAltitude)
    }
    const binoculars = createBinocularCamera(viewer.camera, positionOf)
    const onPreRender = () => binoculars.draw(performance.now())
    const stopWatching = watchBinocularEnds(viewportId, binoculars.cut)
    viewer.scene.preRender.addEventListener(onPreRender)
    return () => {
      stopWatching()
      binoculars.cut()
      if (!viewer.isDestroyed()) viewer.scene.preRender.removeEventListener(onPreRender)
    }
  }, [viewer, viewportId, isInputEnabled])
}
