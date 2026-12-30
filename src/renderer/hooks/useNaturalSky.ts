import type * as Cesium from 'cesium'
import { useEffect, useRef } from 'react'
import { NaturalSky } from '@/utils/naturalSky'

/**
 * Draws a sky that follows natural light from day to night, in the place of CesiumJS's own
 *
 * The stars, the sun, the moon and the weather are drawn over or through it as before. CesiumJS's sky is put back when
 * the hook ends.
 *
 * @param viewer - Initialized Cesium.Viewer instance, or null
 * @param sunElevation - Sun elevation in degrees, or null before it is known, when CesiumJS's own sky is drawn
 */
export function useNaturalSky(viewer: Cesium.Viewer | null, sunElevation: number | null): void {
  const isSunKnownRef = useRef(false)
  isSunKnownRef.current = sunElevation !== null

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    const { scene } = viewer
    const original = scene.skyAtmosphere
    if (!original) return
    const sky = new NaturalSky(original, {
      isSunKnown: () => isSunKnownRef.current,
      isSunShown: () => scene.sun?.show ?? true,
      isHdr: () => Boolean(scene.highDynamicRange),
    })
    scene.skyAtmosphere = sky as unknown as Cesium.SkyAtmosphere
    return () => {
      // A destroyed viewer has destroyed both skies.
      if (viewer.isDestroyed()) return
      scene.skyAtmosphere = original
      sky.release()
    }
  }, [viewer])
}
