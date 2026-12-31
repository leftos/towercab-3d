import type { Cartesian3 } from 'cesium'
import { useAirportStore } from '@/stores/airportStore'
import { type BinocularRequest, keptStrength, useBinocularStore } from '@/stores/binocularStore'
import { useTowerPositioningStore } from '@/stores/towerPositioningStore'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import { MAIN_VIEWPORT_ID } from '@/stores/viewport/viewportHelpers'
import { useViewportStore } from '@/stores/viewportStore'
import type { ViewportCameraState } from '@/types'
import { keptFieldOfView, startStrength } from '@/utils/binoculars'

/** The view's camera, or null where the binoculars do not open: on the bare globe, in the wizard, in a flight */
function zoomableCamera(viewportId: string): ViewportCameraState | null {
  if (useUIFeedbackStore.getState().isInputBlocked() || useTowerPositioningStore.getState().isActive) return null
  const { viewports, mainFlight } = useViewportStore.getState()
  const camera = viewports.find((viewport) => viewport.id === viewportId)?.cameraState
  if (!camera || mainFlight !== null) return null
  return useAirportStore.getState().currentAirport || camera.followingCallsign ? camera : null
}

/** Puts the active view where it is turning to, so that the kept view of the zoom is the finished one */
function finishTurn({ lookAtTarget }: ViewportCameraState): void {
  if (!lookAtTarget) return
  const { setHeading, setPitch, clearLookAtTarget } = useViewportStore.getState()
  setHeading(lookAtTarget.heading)
  setPitch(lookAtTarget.pitch)
  clearLookAtTarget()
}

/**
 * The key or the button goes down: opens the binoculars, or closes them when they are open.
 *
 * @param viewportId - The view of this window, which is its active one
 * @param at - When it went down, in milliseconds of the clock its release is given in
 * @param readDirection - Reads where the pointer points, null for the middle; not asked while an aircraft is followed
 */
export function pressBinoculars(viewportId: string, at: number, readDirection: () => Cartesian3 | null): void {
  const binoculars = useBinocularStore.getState()
  if (binoculars.hold !== null) {
    binoculars.close()
    return
  }
  const camera = zoomableCamera(viewportId)
  if (!camera) return
  const callsign = camera.followingCallsign
  const aim = { callsign, direction: callsign ? null : readDirection() }
  finishTurn(camera)
  binoculars.open(aim, startStrength(keptStrength(), keptFieldOfView(camera)), at)
}

export function releaseBinoculars(at: number): void {
  useBinocularStore.getState().release(at)
}

/** Does in an inset what the main window's buttons asked of it */
export function answerBinocularRequest(viewportId: string, request: BinocularRequest): void {
  const binoculars = useBinocularStore.getState()
  switch (request.action) {
    case 'press':
      pressBinoculars(viewportId, request.at, () => null)
      return
    case 'release':
      binoculars.release(request.at)
      return
    case 'strength':
      binoculars.scaleStrength(request.factor)
      return
    case 'close':
      binoculars.close()
  }
}

/** Sends the request to the active view, in this window or in an inset's */
function askActiveView(request: BinocularRequest): void {
  const { activeViewportId } = useViewportStore.getState()
  if (activeViewportId === MAIN_VIEWPORT_ID) answerBinocularRequest(activeViewportId, request)
  else useBinocularStore.getState().askInset(activeViewportId, request)
}

/** The main window's button goes down: zooms the active view on its middle, or on its followed aircraft */
export function pressActiveBinoculars(at: number): void {
  askActiveView({ action: 'press', at })
}

export function releaseActiveBinoculars(at: number): void {
  askActiveView({ action: 'release', at })
}

/** Multiplies the strength of the active view's binoculars */
export function scaleActiveStrength(factor: number): void {
  askActiveView({ action: 'strength', factor })
}
