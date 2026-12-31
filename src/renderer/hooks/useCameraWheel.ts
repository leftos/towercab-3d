import type * as Cesium from 'cesium'
import { type RefObject, useEffect } from 'react'
import { wheelBinoculars } from '@/hooks/binocularInput'
import { useViewportStore } from '@/stores/viewportStore'
import type { FollowMode, ViewMode } from '@/types'

/** What the wheel reads of the view and the settings at each turn, held in refs so that no change listens anew */
export interface CameraWheelRefs {
  invertWheelZoomRef: RefObject<boolean>
  viewModeRef: RefObject<ViewMode>
  followingCallsignRef: RefObject<string | null>
  followModeRef: RefObject<FollowMode>
  followZoomRef: RefObject<number>
  topdownAltitudeRef: RefObject<number>
  orbitDistanceRef: RefObject<number>
  fovRef: RefObject<number>
}

/**
 * The mouse wheel over the view, a direct adjustment per scroll notch: the altitude in the top-down view,
 * the distance in orbit, the follow zoom in tower follow and the field of view in the free camera.
 *
 * @param viewer - The Cesium viewer whose canvas takes the wheel
 * @param isInputEnabled - False in an inset that is not activated
 * @param refs - The view and the settings the wheel reads
 */
export function useCameraWheel(viewer: Cesium.Viewer | null, isInputEnabled: boolean, refs: CameraWheelRefs): void {
  const {
    invertWheelZoomRef,
    viewModeRef,
    followingCallsignRef,
    followModeRef,
    followZoomRef,
    topdownAltitudeRef,
    orbitDistanceRef,
    fovRef,
  } = refs
  const adjustFov = useViewportStore((state) => state.adjustFov)
  const adjustTopdownAltitude = useViewportStore((state) => state.adjustTopdownAltitude)
  const adjustFollowZoom = useViewportStore((state) => state.adjustFollowZoom)
  const adjustOrbitDistance = useViewportStore((state) => state.adjustOrbitDistance)

  useEffect(() => {
    // Skip wheel handling when input is disabled (e.g., inactive iframe inset)
    if (!isInputEnabled) return
    if (!viewer || viewer.isDestroyed()) return

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault()

      // Normalize wheel delta: one notch = ~1 unit
      // Cap at 150 to handle high-DPI mice, divide by 100 for unit scale
      let normalizedDelta = (Math.sign(event.deltaY) * Math.min(Math.abs(event.deltaY), 150)) / 100

      // Optionally invert wheel direction (user preference)
      if (invertWheelZoomRef.current) {
        normalizedDelta = -normalizedDelta
      }

      // Scale wheel sensitivity based on viewport size
      // Smaller viewports get reduced sensitivity to prevent aggressive zooming
      // Reference size is 800px - viewports smaller than this get proportionally reduced sensitivity
      const viewportSize = Math.min(canvas.clientWidth, canvas.clientHeight)
      const sizeScale = Math.min(1, Math.max(0.2, viewportSize / 800))
      normalizedDelta *= sizeScale

      if (wheelBinoculars(normalizedDelta)) return

      // Apply zoom directly based on current mode
      const currentViewMode = viewModeRef.current
      const currentFollowingCallsign = followingCallsignRef.current
      const currentFollowMode = followModeRef.current

      if (currentViewMode === 'topdown') {
        // Top-down: adjust altitude (scale with current altitude for natural feel)
        const altitudeStep = topdownAltitudeRef.current * 0.15 * normalizedDelta
        adjustTopdownAltitude(altitudeStep)
      } else if (currentFollowingCallsign && currentFollowMode === 'orbit') {
        // Orbit mode: adjust distance (scale with current distance)
        const distanceStep = orbitDistanceRef.current * 0.15 * normalizedDelta
        adjustOrbitDistance(distanceStep)
      } else if (currentFollowingCallsign && currentFollowMode === 'tower') {
        // Tower follow mode: proportional follow zoom (inverted so scroll down = zoom in)
        const zoomStep = -normalizedDelta * followZoomRef.current * 0.05
        adjustFollowZoom(zoomStep)
      } else {
        // Normal 3D mode: proportional FOV zoom
        // Each scroll notch changes FOV by ~8%, giving ~5° at 60° and ~0.24° at 3°
        const currentFov = fovRef.current
        const fovStep = currentFov * (1.08 ** normalizedDelta - 1)
        adjustFov(fovStep)
      }
    }

    const canvas = viewer.canvas
    canvas.addEventListener('wheel', handleWheel, { passive: false })

    return () => {
      canvas.removeEventListener('wheel', handleWheel)
    }
  }, [
    viewer,
    isInputEnabled,
    adjustFov,
    adjustTopdownAltitude,
    adjustFollowZoom,
    adjustOrbitDistance,
    invertWheelZoomRef,
    viewModeRef,
    followingCallsignRef,
    followModeRef,
    followZoomRef,
    topdownAltitudeRef,
    orbitDistanceRef,
    fovRef,
  ])
}
