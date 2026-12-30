/**
 * useNaturalLight Hook
 *
 * Darkens and tints the ground with the light outside, through the scene's light: CesiumJS multiplies every globe pixel
 * by it while globe lighting is on. Models do not read it: `applySurfaceLight` gives them a light of their own. The moon
 * does, and `cancelLightOnMoon` takes it off again.
 */

import type * as Cesium from 'cesium'
import { useEffect } from 'react'
import { cancelLightOnMoon } from '@/utils/moonLight'
import { displayFactor, groundShareIn, groundTint, hdrFactor, type OutsideLight } from '@/utils/naturalLight'

/** Sets a light's colour, leaving its strength. */
function setColor(light: Cesium.Light, [red, green, blue]: readonly number[]): void {
  light.color.red = red
  light.color.green = green
  light.color.blue = blue
}

/**
 * Sets the scene light whenever the light outside or the drawing in high dynamic range changes, and puts CesiumJS's white
 * light back when the viewer goes or the component unmounts.
 *
 * Call it after `useCesiumViewer`, whose effects switch the scene's high dynamic range: this hook's then sees the new state.
 *
 * @param viewer - Cesium viewer (null during initialization)
 * @param light - The light outside
 * @param hdr - Whether this viewport is set to draw in high dynamic range; a graphics card without it draws as without
 */
export function useNaturalLight(viewer: Cesium.Viewer | null, light: OutsideLight, hdr: boolean): void {
  // Stands before the effect that writes the light, so that it finds the strength CesiumJS gave it.
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    const { intensity } = viewer.scene.light
    return () => {
      if (viewer.isDestroyed()) return
      const { scene } = viewer
      setColor(scene.light, [1, 1, 1])
      scene.light.intensity = intensity
      cancelLightOnMoon(scene.moon, scene.light.color)
      scene.requestRender()
    }
  }, [viewer])

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    const { scene } = viewer
    const share = groundShareIn(light)
    const tint = light.sunHeight === null ? [1, 1, 1] : groundTint(light.sunHeight)
    // The globe's colours are display codes unless the scene is drawn in high dynamic range.
    const isLinear = hdr && scene.highDynamicRange
    setColor(
      scene.light,
      tint.map((channel) => {
        const linear = Math.min(1, channel * share)
        return isLinear ? hdrFactor(linear) : displayFactor(linear)
      }),
    )
    scene.light.intensity = 1
    cancelLightOnMoon(scene.moon, scene.light.color)
    scene.requestRender()
  }, [viewer, light, hdr])
}
