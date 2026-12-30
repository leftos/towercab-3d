import type * as Cesium from 'cesium'
import { useEffect, useRef } from 'react'
import { NaturalSky } from '@/utils/naturalSky'

/**
 * Draws a sky that follows natural light from day to night, in the place of CesiumJS's own
 *
 * The sun is drawn in it, and the stars, the moon and the weather over or through it. CesiumJS's sky is put back when
 * the hook ends, and its sun is left shown unless there is an overcast.
 *
 * @param viewer - Initialized Cesium.Viewer instance, or null
 * @param sunElevation - Sun elevation in degrees, or null before it is known, when CesiumJS's own sky is drawn
 * @param isOvercast - Whether a cloud layer covers the whole sky, which hides the sun
 * @param airportElevationM - The selected airport's elevation, metres, or null without an airport
 */
export function useNaturalSky(
  viewer: Cesium.Viewer | null,
  sunElevation: number | null,
  isOvercast: boolean,
  airportElevationM: number | null,
): void {
  const isSunKnownRef = useRef(false)
  isSunKnownRef.current = sunElevation !== null
  const isOvercastRef = useRef(isOvercast)
  isOvercastRef.current = isOvercast
  const airportElevationRef = useRef(airportElevationM)
  airportElevationRef.current = airportElevationM

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    const { scene } = viewer
    const original = scene.skyAtmosphere
    if (!original) return
    const sky = new NaturalSky(original, {
      isSunKnown: () => isSunKnownRef.current,
      isSunShown: () => !isOvercastRef.current,
      showEngineSun: (shown) => {
        if (scene.sun) scene.sun.show = shown
      },
      airportElevationM: () => airportElevationRef.current,
      isHdr: () => Boolean(scene.highDynamicRange),
    })
    scene.skyAtmosphere = sky as unknown as Cesium.SkyAtmosphere
    return () => {
      // A destroyed viewer has destroyed both skies.
      if (viewer.isDestroyed()) return
      scene.skyAtmosphere = original
      if (scene.sun) scene.sun.show = !isOvercastRef.current
      sky.release()
    }
  }, [viewer])
}
