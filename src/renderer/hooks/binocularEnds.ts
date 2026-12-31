import { useAirportStore } from '@/stores/airportStore'
import { isZoomed, useBinocularStore } from '@/stores/binocularStore'
import { useTowerPositioningStore } from '@/stores/towerPositioningStore'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import { useViewportStore } from '@/stores/viewportStore'
import { onViewReset } from '@/stores/viewResets'
import type { CameraBookmark, ViewportCameraState } from '@/types'

type ViewportState = ReturnType<typeof useViewportStore.getState>

const PLACE_3D = ['heading', 'pitch', 'fov', 'positionOffsetX', 'positionOffsetY', 'positionOffsetZ'] as const
const PLACE_TOPDOWN = ['heading', 'positionOffsetX', 'positionOffsetY', 'topdownAltitude'] as const

function cameraOf(state: ViewportState, viewportId: string): ViewportCameraState | undefined {
  return state.viewports.find((viewport) => viewport.id === viewportId)?.cameraState
}

function isSamePlace(camera: ViewportCameraState, other: CameraBookmark | ViewportCameraState): boolean {
  const fields = camera.viewMode === '3d' ? PLACE_3D : PLACE_TOPDOWN
  return camera.viewMode === other.viewMode && fields.every((field) => camera[field] === other[field])
}

/** Whether a view has just been put where one of the airport's bookmarks is */
export function isBookmarkLoaded(state: ViewportState, previous: ViewportState, viewportId: string): boolean {
  const now = cameraOf(state, viewportId)
  const before = cameraOf(previous, viewportId)
  if (!now || !before || now === before || isSamePlace(now, before)) return false
  const { currentAirportIcao, airportViewportConfigs } = state
  const bookmarks = currentAirportIcao ? airportViewportConfigs[currentAirportIcao]?.bookmarks : undefined
  return Object.values(bookmarks ?? {}).some((bookmark) => isSamePlace(now, bookmark))
}

function isTurnStarted(now: ViewportCameraState, before: ViewportCameraState): boolean {
  return now.lookAtTarget !== null && now.lookAtTarget !== before.lookAtTarget
}

/** Whether the view became another one: another active view, mode or followed aircraft, a turn to a place, or a bookmark */
function isOtherView(state: ViewportState, previous: ViewportState, viewportId: string): boolean {
  if (state.activeViewportId !== viewportId) return true
  const now = cameraOf(state, viewportId)
  const before = cameraOf(previous, viewportId)
  if (!now || !before) return true
  return (
    now.viewMode !== before.viewMode ||
    now.followMode !== before.followMode ||
    now.followingCallsign !== before.followingCallsign ||
    isTurnStarted(now, before) ||
    isBookmarkLoaded(state, previous, viewportId)
  )
}

/**
 * Ends the binoculars when the view under them changes or a menu opens.
 *
 * The stores call their listeners before React renders, so a view that changes gets its kept camera back
 * before the camera hooks start a flight from it or read it.
 *
 * @param viewportId - The view of this window
 * @param cut - Gives the camera back at once
 * @returns Stops the watch
 */
export function watchBinocularEnds(viewportId: string, cut: () => void): () => void {
  const isOn = () => isZoomed(useBinocularStore.getState())
  const stops = [
    useViewportStore.subscribe((state, previous) => {
      if (isOn() && isOtherView(state, previous, viewportId)) cut()
    }),
    onViewReset((resetViewportId) => {
      if (isOn() && resetViewportId === viewportId) cut()
    }),
    useAirportStore.subscribe((state, previous) => {
      if (isOn() && state.currentAirport?.icao !== previous.currentAirport?.icao) cut()
    }),
    useTowerPositioningStore.subscribe((state) => {
      if (isOn() && state.isActive) cut()
    }),
    useUIFeedbackStore.subscribe((state, previous) => {
      const isScreenOpened = state.barScreen !== null && state.barScreen !== previous.barScreen
      if (isScreenOpened || state.isInputBlocked()) useBinocularStore.getState().close()
    }),
  ]
  return () => {
    for (const stop of stops) stop()
  }
}
