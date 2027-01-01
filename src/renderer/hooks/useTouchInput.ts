/**
 * Touch Input Hook for Camera Controls
 *
 * Implements touch gestures for camera manipulation on touch devices (iPad, etc.).
 * Uses Cesium's ScreenSpaceEventHandler for reliable touch event handling.
 *
 * ## Touch Gestures
 *
 * ### Single-finger drag
 * - **3D/Tower view**: Rotate camera (heading/pitch)
 * - **Top-down view**: Pan the map
 * - **Orbit follow mode**: Rotate orbit (heading/pitch)
 *
 * ### Two-finger pinch
 * - **3D/Tower view**: Zoom (FOV adjustment)
 * - **Top-down view**: Altitude adjustment
 * - **Tower follow mode**: Follow zoom adjustment
 * - **Orbit follow mode**: Orbit distance adjustment
 *
 * ### Two-finger rotate (twist)
 * - Rotates heading in all view modes
 *
 * @see useCameraInput - Main input hook that integrates this
 */

import * as Cesium from 'cesium'
import { useEffect, useRef } from 'react'
import { createBinocularGesture, isViewZoomed } from '@/hooks/binocularInput'
import { useSettingsStore } from '../stores/settingsStore'
import { clearLookByHand } from '../stores/viewport/mainFlight'
import { useViewportStore } from '../stores/viewportStore'
import { isTouchDevice } from '../utils/deviceDetection'

interface UseTouchInputOptions {
  /** Callback when user manually breaks out of tower follow mode */
  onBreakTowerFollow?: () => void
  /**
   * When false, all touch input processing is disabled.
   * Used for iframe insets where input should only be processed when
   * the inset is activated by the parent window.
   * Defaults to true.
   */
  isInputEnabled?: boolean
}

interface PinchState {
  /** Is a two-finger gesture in progress */
  isPinching: boolean
  /** Has this gesture sequence ever had multiple fingers? If so, don't break follow. */
  wasMultiTouch: boolean
}

/**
 * Cesium's PINCH_MOVE callback receives this custom format,
 * NOT the documented TwoPointMotionEvent type.
 * See: packages/engine/Source/Core/ScreenSpaceEventHandler.js
 */
interface CesiumPinchMoveEvent {
  /** Distance info: startPosition.y = prev distance, endPosition.y = curr distance (scaled ×0.25) */
  distance: {
    startPosition: Cesium.Cartesian2
    endPosition: Cesium.Cartesian2
  }
  /** Angle/height info: x = angle (radians), y = center Y (scaled ×0.125) */
  angleAndHeight: {
    startPosition: Cesium.Cartesian2
    endPosition: Cesium.Cartesian2
  }
}

/**
 * Hook for handling touch input on camera controls
 * Uses Cesium's ScreenSpaceEventHandler for reliable event handling.
 *
 * @param viewer - The Cesium viewer instance
 * @param viewportId - The unique ID of this viewport
 * @param options - Optional configuration
 */
export function useTouchInput(
  viewer: Cesium.Viewer | null,
  viewportId: string,
  options: UseTouchInputOptions = {},
): void {
  const { onBreakTowerFollow, isInputEnabled = true } = options

  // Settings
  const touchSensitivity = useSettingsStore((state) => state.camera.mouseSensitivity) // Reuse mouse sensitivity for touch
  const touchInvert = useSettingsStore((state) => state.camera.touchInvert)
  const touchOrbitInvert = useSettingsStore((state) => state.camera.touchOrbitInvert)

  // Viewport store actions
  const setActiveViewport = useViewportStore((state) => state.setActiveViewport)
  const adjustHeading = useViewportStore((state) => state.adjustHeading)
  const adjustPitch = useViewportStore((state) => state.adjustPitch)
  const adjustFov = useViewportStore((state) => state.adjustFov)
  const adjustTopdownAltitude = useViewportStore((state) => state.adjustTopdownAltitude)
  const adjustFollowZoom = useViewportStore((state) => state.adjustFollowZoom)
  const adjustOrbitHeading = useViewportStore((state) => state.adjustOrbitHeading)
  const adjustOrbitPitch = useViewportStore((state) => state.adjustOrbitPitch)
  const adjustOrbitDistance = useViewportStore((state) => state.adjustOrbitDistance)
  const moveForward = useViewportStore((state) => state.moveForward)
  const moveRight = useViewportStore((state) => state.moveRight)

  // Refs for current state (avoid stale closures)
  const viewportIdRef = useRef(viewportId)
  const touchSensitivityRef = useRef(touchSensitivity)
  const touchInvertRef = useRef(touchInvert)
  const touchOrbitInvertRef = useRef(touchOrbitInvert)
  const isDraggingRef = useRef(false)
  const lastPosRef = useRef({ x: 0, y: 0 })
  const pinchStateRef = useRef<PinchState>({
    isPinching: false,
    wasMultiTouch: false,
  })
  const binocularGestureRef = useRef(createBinocularGesture())
  // Track accumulated movement to require a threshold before breaking follow
  const accumulatedMovementRef = useRef(0)

  // Keep refs updated
  viewportIdRef.current = viewportId
  touchSensitivityRef.current = touchSensitivity
  touchInvertRef.current = touchInvert
  touchOrbitInvertRef.current = touchOrbitInvert

  useEffect(() => {
    // Skip touch handling when input is disabled (e.g., inactive iframe inset)
    if (!isInputEnabled) return
    if (!viewer || viewer.isDestroyed()) return

    // Only enable touch input on touch-capable devices
    // This prevents conflicts with useCameraInput's mouse handling on desktop
    if (!isTouchDevice()) return

    // Use Cesium's ScreenSpaceEventHandler for reliable touch handling
    const handler = new Cesium.ScreenSpaceEventHandler(viewer.canvas)

    // Get current viewport state (fresh each time)
    const getViewportState = () => {
      const state = useViewportStore.getState()
      const viewport = state.viewports.find((v) => v.id === viewportIdRef.current)
      return {
        viewMode: viewport?.cameraState.viewMode ?? '3d',
        heading: viewport?.cameraState.heading ?? 0,
        topdownAltitude: viewport?.cameraState.topdownAltitude ?? 5000,
        followingCallsign: viewport?.cameraState.followingCallsign ?? null,
        followMode: viewport?.cameraState.followMode ?? 'tower',
        lookAtTarget: viewport?.cameraState.lookAtTarget ?? null,
        isActive: state.activeViewportId === viewportIdRef.current,
      }
    }

    /** A hand that turns or pans the view takes it from a look-at, unless the view flies */
    const takeFromLook = () => {
      if (getViewportState().lookAtTarget) clearLookByHand(useViewportStore.getState(), viewportIdRef.current)
    }

    // Single-finger touch start (treated as LEFT_DOWN in Cesium)
    // Note: useCameraInput already handles LEFT_DOWN for mouse, but on touch devices
    // we need separate handling for single-finger drag (camera rotation)
    handler.setInputAction((movement: { position: Cesium.Cartesian2 }) => {
      // Activate this viewport on touch
      setActiveViewport(viewportIdRef.current)

      isDraggingRef.current = true
      lastPosRef.current = { x: movement.position.x, y: movement.position.y }

      // Reset gesture tracking - new gesture starting
      pinchStateRef.current.wasMultiTouch = false
      accumulatedMovementRef.current = 0

      binocularGestureRef.current.start()
      // Cancel any look-at animation
      if (!isViewZoomed()) clearLookByHand(useViewportStore.getState(), viewportIdRef.current)

      // NOTE: Don't break tower follow here - wait for intentional single-finger movement.
      // This prevents pinch-to-zoom from breaking follow mode. The break is deferred to
      // MOUSE_MOVE after we've confirmed it's not a multi-touch gesture.
    }, Cesium.ScreenSpaceEventType.LEFT_DOWN)

    // Single-finger touch end
    handler.setInputAction(() => {
      isDraggingRef.current = false
      // Reset gesture tracking
      pinchStateRef.current.wasMultiTouch = false
      accumulatedMovementRef.current = 0
    }, Cesium.ScreenSpaceEventType.LEFT_UP)

    // Single-finger drag (treated as MOUSE_MOVE in Cesium)
    handler.setInputAction((movement: { startPosition: Cesium.Cartesian2; endPosition: Cesium.Cartesian2 }) => {
      // Only handle if we initiated a touch drag (not a mouse drag)
      // useCameraInput handles right-click/middle-click drags
      if (!isDraggingRef.current || pinchStateRef.current.isPinching) return

      const vpState = getViewportState()
      const sensitivity = 0.3 * touchSensitivityRef.current

      const deltaX = movement.endPosition.x - lastPosRef.current.x
      const deltaY = movement.endPosition.y - lastPosRef.current.y

      // A finger pulls the picture along, against the direction a mouse turns it
      const { invertX, invertY } = touchInvertRef.current
      if (binocularGestureRef.current.drag(deltaX, deltaY, sensitivity, { invertX: !invertX, invertY: !invertY })) {
        lastPosRef.current = { x: movement.endPosition.x, y: movement.endPosition.y }
        return
      }
      takeFromLook()

      // Only break tower follow for gestures that were NEVER multi-touch
      // This prevents pinch-to-zoom from breaking follow mode even if the first
      // finger moves slightly before the second one lands
      if (!pinchStateRef.current.wasMultiTouch) {
        // Accumulate movement to require intentional drag before breaking follow
        const movementMagnitude = Math.sqrt(deltaX * deltaX + deltaY * deltaY)
        accumulatedMovementRef.current += movementMagnitude

        // Threshold in pixels - must move at least this much to break tower follow
        // This prevents tiny movements during pinch setup from breaking follow
        const BREAK_FOLLOW_THRESHOLD = 15

        // Break tower follow once we've confirmed intentional single-finger movement
        if (
          vpState.followingCallsign &&
          vpState.followMode === 'tower' &&
          accumulatedMovementRef.current >= BREAK_FOLLOW_THRESHOLD
        ) {
          onBreakTowerFollow?.()
        }
      }

      if (vpState.viewMode === 'topdown') {
        // Pan in top-down view
        const panScale = vpState.topdownAltitude / 1000
        const headingRad = (vpState.heading * Math.PI) / 180
        const cosH = Math.cos(headingRad)
        const sinH = Math.sin(headingRad)
        // Rotate delta by heading (inverted for grab-and-drag feel)
        const worldDeltaX = -(deltaX * cosH - deltaY * sinH)
        const worldDeltaY = -(deltaX * sinH + deltaY * cosH)
        moveRight(worldDeltaX * panScale)
        moveForward(worldDeltaY * panScale)
      } else if (vpState.followingCallsign && vpState.followMode === 'orbit') {
        // Orbit mode - rotate orbit (inverted for natural touch feel)
        const orbitXSign = touchOrbitInvertRef.current.invertX ? -1 : 1
        const orbitYSign = touchOrbitInvertRef.current.invertY ? -1 : 1
        adjustOrbitHeading(-deltaX * sensitivity * orbitXSign)
        adjustOrbitPitch(-deltaY * sensitivity * orbitYSign)
      } else {
        // 3D/Tower mode - rotate camera (inverted for natural touch feel)
        const xSign = touchInvertRef.current.invertX ? -1 : 1
        const ySign = touchInvertRef.current.invertY ? -1 : 1
        adjustHeading(-deltaX * sensitivity * xSign)
        adjustPitch(deltaY * sensitivity * ySign)
      }

      lastPosRef.current = { x: movement.endPosition.x, y: movement.endPosition.y }
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE)

    // Two-finger pinch start
    // Type: TwoPointEvent = { position1: Cartesian2, position2: Cartesian2 }
    handler.setInputAction(() => {
      // Stop single-finger drag when pinch starts
      isDraggingRef.current = false
      pinchStateRef.current.isPinching = true
      binocularGestureRef.current.start()
      // Mark this gesture as multi-touch so we never break follow for it
      pinchStateRef.current.wasMultiTouch = true
    }, Cesium.ScreenSpaceEventType.PINCH_START)

    // Two-finger pinch move
    // IMPORTANT: Cesium passes a custom format, NOT TwoPointMotionEvent!
    // Format: { distance: { startPosition, endPosition }, angleAndHeight: { startPosition, endPosition } }
    // distance.y values are finger distance (scaled ×0.25)
    // angleAndHeight.x values are angle in radians
    // biome-ignore lint/suspicious/noExplicitAny: Cesium event type
    handler.setInputAction((event: any) => {
      const pinchEvent = event as CesiumPinchMoveEvent
      if (!pinchStateRef.current.isPinching) return

      const vpState = getViewportState()

      // Extract distance delta from Cesium's pre-calculated values
      // Cesium scales by 0.25, so we multiply back to get pixel-like values
      const prevDistance = pinchEvent.distance.startPosition.y * 4
      const currDistance = pinchEvent.distance.endPosition.y * 4
      const pinchDelta = currDistance - prevDistance
      if (binocularGestureRef.current.pinch(pinchDelta)) return

      // Extract angle delta from Cesium's pre-calculated values (in radians)
      const prevAngle = pinchEvent.angleAndHeight.startPosition.x
      const currAngle = pinchEvent.angleAndHeight.endPosition.x
      let angleDelta = (currAngle - prevAngle) * (180 / Math.PI) // Convert to degrees

      // Handle angle wrap-around (e.g., 179 to -179)
      if (angleDelta > 180) angleDelta -= 360
      if (angleDelta < -180) angleDelta += 360

      // Apply rotation (two-finger twist)
      if (Math.abs(angleDelta) > 0.5) {
        takeFromLook()
        if (vpState.followingCallsign && vpState.followMode === 'orbit') {
          adjustOrbitHeading(-angleDelta * 0.5)
        } else {
          adjustHeading(-angleDelta * 0.5)
        }
      }

      // Apply pinch zoom
      const pinchSensitivity = 0.5
      if (Math.abs(pinchDelta) > 1) {
        if (vpState.viewMode === 'topdown') {
          // Top-down: adjust altitude (pinch out = lower altitude = zoom in)
          const altitudeDelta = -pinchDelta * vpState.topdownAltitude * 0.005
          adjustTopdownAltitude(altitudeDelta)
        } else if (vpState.followingCallsign) {
          if (vpState.followMode === 'tower') {
            // Tower follow: adjust follow zoom (pinch out = zoom in = higher value)
            adjustFollowZoom(pinchDelta * pinchSensitivity * 0.02)
          } else {
            // Orbit follow: adjust distance (pinch out = closer = lower distance)
            adjustOrbitDistance(-pinchDelta * pinchSensitivity * 2)
          }
        } else {
          // 3D view: proportional FOV zoom (pinch out = lower FOV = zoom in)
          const vp = useViewportStore.getState().viewports.find((v) => v.id === viewportIdRef.current)
          const fovScale = (vp?.cameraState?.fov ?? 60) / 60
          adjustFov(-pinchDelta * pinchSensitivity * 0.3 * fovScale)
        }
      }
    }, Cesium.ScreenSpaceEventType.PINCH_MOVE)

    // Two-finger pinch end
    handler.setInputAction(() => {
      pinchStateRef.current.isPinching = false
    }, Cesium.ScreenSpaceEventType.PINCH_END)

    return () => {
      handler.destroy()
    }
  }, [
    viewer,
    setActiveViewport,
    adjustHeading,
    adjustPitch,
    adjustFov,
    adjustTopdownAltitude,
    adjustFollowZoom,
    adjustOrbitHeading,
    adjustOrbitPitch,
    adjustOrbitDistance,
    moveForward,
    moveRight,
    onBreakTowerFollow,
    isInputEnabled,
  ])
}

// Re-export isTouchDevice for convenience
export { isTouchDevice } from '../utils/deviceDetection'
