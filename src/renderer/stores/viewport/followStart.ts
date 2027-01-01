/** What a view's camera becomes when it starts to follow an aircraft */

import { FOLLOW_ZOOM_MIN, FOV_DEFAULT } from '@/constants'
import type { FollowMode, ViewportCameraState } from '@/types'
import { cameraBeforeFlight, type ScreenState } from './deviceViews'
import { NO_LOOK } from './mainFlight'

/** The most a follow magnifies at its start, however narrow the view was */
const STARTING_ZOOM_MAX = 5

/**
 * The camera fields a follow starts with in the active view. From one aircraft to the next the zoom and the view to go
 * back to stay; else the zoom is the view's own, and the view to go back to is never one a flight wrote
 * @param state - What is on screen
 * @param camera - The active view's camera
 * @param callsign - The aircraft to follow
 * @param followMode - How to follow it
 */
export function followStart(
  state: ScreenState,
  camera: ViewportCameraState,
  callsign: string,
  followMode: FollowMode,
): Partial<ViewportCameraState> {
  const followed = { followingCallsign: callsign, followMode, ...NO_LOOK }
  if (camera.followingCallsign) return followed
  const { heading, pitch, fov, viewMode } = cameraBeforeFlight(state, state.activeViewportId, camera)
  return {
    ...followed,
    followZoom: Math.max(FOLLOW_ZOOM_MIN, Math.min(STARTING_ZOOM_MAX, FOV_DEFAULT / fov)),
    preFollowState: { heading, pitch, fov, viewMode },
  }
}
