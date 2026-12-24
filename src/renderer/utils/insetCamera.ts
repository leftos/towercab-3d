import type { FollowMode, ViewportCameraState } from '@/types'
import type { CameraStateUpdate } from '@/types/shared-worker'

/**
 * Folds a camera update sent by an inset viewport into that viewport's state in the main window.
 *
 * Every defined field of the update is copied, including `followingCallsign: null`, which stops a
 * follow; `undefined` means the inset did not send the field, so the current value stays.
 */
export function applyInsetCamera(cameraState: ViewportCameraState, update: CameraStateUpdate): ViewportCameraState {
  const next = { ...cameraState } as Record<string, unknown>
  for (const [field, value] of Object.entries(update)) {
    if (value !== undefined) next[field] = value
  }
  return next as unknown as ViewportCameraState
}

export type InsetCameraMessage = CameraStateUpdate & {
  pendingLookAtPosition?: { lat: number; lon: number; altitudeFt: number } | null
}

export interface InsetCameraStore {
  getActiveViewport: () => { cameraState: { followingCallsign: string | null; followMode: FollowMode } } | undefined
  followAircraft: (callsign: string) => void
  followAircraftInOrbit: (callsign: string) => void
  stopFollowing: () => void
  setFollowMode: (mode: FollowMode) => void
  lookAtPosition: (lat: number, lon: number, altitudeFt: number) => void
  clearLookAtTarget: () => void
  setHeading: (heading: number) => void
  setPitch: (pitch: number) => void
  setFov: (fov: number) => void
  setPositionOffsetX: (x: number) => void
  setPositionOffsetY: (y: number) => void
  setPositionOffsetZ: (z: number) => void
  setOrbitDistance: (distance: number) => void
  setOrbitHeading: (heading: number) => void
  setOrbitPitch: (pitch: number) => void
}

function applyFollow(store: InsetCameraStore, updates: InsetCameraMessage): void {
  const callsign = updates.followingCallsign
  if (!callsign) {
    store.stopFollowing()
    return
  }
  const current = store.getActiveViewport()?.cameraState
  if (current && current.followingCallsign === callsign) {
    // Switching the mode of the aircraft already followed; followAircraft keeps the current mode.
    if (updates.followMode !== undefined && updates.followMode !== current.followMode) {
      store.setFollowMode(updates.followMode)
    }
    return
  }
  if (updates.followMode === 'orbit') {
    store.followAircraftInOrbit(callsign)
  } else {
    store.followAircraft(callsign)
  }
}

function applyLookAtPosition(store: InsetCameraStore, updates: InsetCameraMessage): boolean {
  if (!('pendingLookAtPosition' in updates)) return false
  const position = updates.pendingLookAtPosition
  if (!position) {
    store.clearLookAtTarget()
    return false
  }
  store.lookAtPosition(position.lat, position.lon, position.altitudeFt)
  return true
}

function applyAngles(store: InsetCameraStore, updates: InsetCameraMessage): void {
  if (updates.heading !== undefined) store.setHeading(updates.heading)
  if (updates.pitch !== undefined) store.setPitch(updates.pitch)
}

function applyLensAndPosition(store: InsetCameraStore, updates: InsetCameraMessage): void {
  if (updates.fov !== undefined) store.setFov(updates.fov)
  if (updates.positionOffsetX !== undefined) store.setPositionOffsetX(updates.positionOffsetX)
  if (updates.positionOffsetY !== undefined) store.setPositionOffsetY(updates.positionOffsetY)
  if (updates.positionOffsetZ !== undefined) store.setPositionOffsetZ(updates.positionOffsetZ)
}

function applyOrbit(store: InsetCameraStore, updates: InsetCameraMessage): void {
  if (updates.orbitDistance !== undefined) store.setOrbitDistance(updates.orbitDistance)
  if (updates.orbitHeading !== undefined) store.setOrbitHeading(updates.orbitHeading)
  if (updates.orbitPitch !== undefined) store.setOrbitPitch(updates.orbitPitch)
}

/**
 * Applies a camera-update message from the main window to the inset's store.
 *
 * Heading and pitch are skipped when a look-at position arrives, because the inset computes its
 * own heading and pitch from its camera position and the main window's would overwrite them.
 */
export function applyInsetCameraMessage(store: InsetCameraStore, updates: InsetCameraMessage): void {
  if ('followingCallsign' in updates) applyFollow(store, updates)
  if (!applyLookAtPosition(store, updates)) applyAngles(store, updates)
  applyLensAndPosition(store, updates)
  applyOrbit(store, updates)
}
