/**
 * useNaturalLight Hook
 *
 * Darkens and tints the ground with the sun's height, through the scene's light: CesiumJS multiplies every globe pixel
 * by it while globe lighting is on. Models do not read it: `applySurfaceLight` gives them a light of their own.
 */

import type * as Cesium from 'cesium'
import { useEffect } from 'react'
import { displayCode, groundShare, groundTint } from '@/utils/naturalLight'

/** Linear light of the ground's middle tones by day, on airfields and towns at KLAX and KSFO. */
const MIDDLE_TONE = 0.17

/** The factor on a display code that brings the ground's middle tones to a share of their linear light. */
function displayFactor(share: number): number {
  return displayCode(MIDDLE_TONE * share) / displayCode(MIDDLE_TONE)
}

/**
 * Sets the scene light whenever the sun's height changes.
 *
 * @param viewer - Cesium viewer (null during initialization)
 * @param sunElevation - Sun elevation in degrees at the camera, or null for the light of day
 */
export function useNaturalLight(viewer: Cesium.Viewer | null, sunElevation: number | null): void {
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    const { scene } = viewer
    const height = sunElevation ?? 90
    const share = groundShare(height)
    // The globe's colours are display codes unless the scene is drawn in high dynamic range.
    const [red, green, blue] = groundTint(height).map((channel) => {
      const linear = Math.min(1, channel * share)
      return scene.highDynamicRange ? linear : displayFactor(linear)
    })
    scene.light.color.red = red
    scene.light.color.green = green
    scene.light.color.blue = blue
    scene.light.intensity = 1
    scene.requestRender()
  }, [viewer, sunElevation])
}
