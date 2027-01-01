/** The flight of the main view's camera, and the camera last seen on the way */

import type { ModeSpecificState, Viewport, ViewportCameraState } from '@/types'
import { MAIN_VIEWPORT_ID, updateViewportCameraState } from './viewportHelpers'

/** Where a 3D view looks and stands */
export type View3dCamera = Omit<ModeSpecificState, 'topdownAltitude'>

/** How far a camera's values may differ and still count as the same */
const SAME_CAMERA_TOLERANCE = 0.01

/** Whether two 3D cameras look and stand the same, within the tolerance */
export function isSameCamera(a: View3dCamera, b: View3dCamera): boolean {
  const turn = ((((a.heading - b.heading) % 360) + 540) % 360) - 180
  const others = (['pitch', 'fov', 'positionOffsetX', 'positionOffsetY', 'positionOffsetZ'] as const).map(
    (key) => a[key] - b[key],
  )
  return [turn, ...others].every((difference) => Math.abs(difference) <= SAME_CAMERA_TOLERANCE)
}

/** What of a view's camera the user can move while it flies */
type FlyingCamera = View3dCamera & Pick<ViewportCameraState, 'viewMode'>

/** Which flight the main view's camera is on: to its airport, or back from a followed aircraft */
export type FlightKind = 'airport' | 'followEnd'

/** A flight of the main view's camera: which one, whether a turn waits for it to land, and the camera last seen on the way */
export interface MainFlight {
  kind: FlightKind
  turnWaits: boolean
  seen: FlyingCamera
}

export function flyingCameraOf(camera: ViewportCameraState): FlyingCamera {
  const { viewMode, heading, pitch, fov, positionOffsetX, positionOffsetY, positionOffsetZ } = camera
  return { viewMode, heading, pitch, fov, positionOffsetX, positionOffsetY, positionOffsetZ }
}

/** Whether a flying 3D view was written by someone other than the flight; a top-down view is not the 3D camera */
export function isMovedInFlight(seen: FlyingCamera, camera: ViewportCameraState): boolean {
  return seen.viewMode === '3d' && camera.viewMode === '3d' && !isSameCamera(camera, seen)
}

/** The flight without its waiting turn, which belongs to the selection or the scenery it was asked for */
export function withoutWaitingTurn(flight: MainFlight | null): MainFlight | null {
  return flight && { ...flight, turnWaits: false }
}

/** The flight going on from a camera written on purpose, which is not the user's move */
export function seenFrom(flight: MainFlight | null, camera: ViewportCameraState): MainFlight | null {
  return flight && { ...flight, seen: flyingCameraOf(camera) }
}

/** The flight after the eye's offsets are cleared; a heading or zoom the user changed still shows */
export function seenAtEye(flight: MainFlight | null): MainFlight | null {
  return flight && { ...flight, seen: { ...flight.seen, positionOffsetX: 0, positionOffsetY: 0, positionOffsetZ: 0 } }
}

/** Written with a new camera or a follow: a look waiting for a landing must not turn the view away from it */
export const NO_LOOK = { lookAtTarget: null, pendingLookAtPosition: null }

/** NO_LOOK for a write that takes the camera from a waiting look only at times */
export function noLookIf(isTaken: boolean): Partial<typeof NO_LOOK> {
  return isTaken ? NO_LOOK : {}
}

/** The viewports with a view's waiting look dropped; the very same ones when it has none */
export function withoutLook(viewports: Viewport[], viewportId: string): Viewport[] {
  if (!viewports.some((v) => v.id === viewportId && v.cameraState.lookAtTarget)) return viewports
  return updateViewportCameraState(viewports, viewportId, () => NO_LOOK)
}

/**
 * Whether a view's camera is flying and the view is the main one, whose flights the store records
 *
 * @param state - The store's record of the main view's flight
 * @param viewportId - The view asked about
 */
export function isMainFlying(state: { mainFlight: MainFlight | null }, viewportId: string): boolean {
  return viewportId === MAIN_VIEWPORT_ID && state.mainFlight !== null
}

/**
 * Drops the active view's look-at for a hand that takes the view: one that starts to turn a flying view does nothing
 *
 * @param store - The store's record of the main view's flight, and its way to drop a look-at
 * @param viewportId - The view the hand is on, which is the active one
 */
export function clearLookByHand(
  store: { mainFlight: MainFlight | null; clearLookAtTarget: () => void },
  viewportId: string,
): void {
  if (!isMainFlying(store, viewportId)) store.clearLookAtTarget()
}
