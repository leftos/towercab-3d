import type * as Cesium from 'cesium'
import { useEffect } from 'react'

export interface NightDarkeningSettings {
  /** Whether night darkening is enabled */
  enabled: boolean
  /** Intensity of the darkening effect (0.0-1.0, higher = darker nights) */
  intensity: number
}

/**
 * Keeps the base imagery layer's brightness and gamma at 1: `useNaturalLight` darkens the ground, whatever its imagery.
 *
 * @param viewer - Initialized Cesium.Viewer instance
 * @param _sunElevation - Sun elevation, not read
 * @param _settings - Night darkening settings, not read
 */
export function useCesiumNightDarkening(
  viewer: Cesium.Viewer | null,
  _sunElevation: number | null,
  _settings: NightDarkeningSettings,
): void {
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || viewer.imageryLayers.length === 0) return
    const baseLayer = viewer.imageryLayers.get(0)
    baseLayer.brightness = 1.0
    baseLayer.gamma = 1.0
  }, [viewer])
}
