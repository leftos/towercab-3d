import { describe, expect, it, vi } from 'vitest'
import type { FollowMode, ViewportCameraState } from '@/types'
import { applyInsetCamera, applyInsetCameraMessage, type InsetCameraStore } from '@/utils/insetCamera'

function cameraState(overrides: Partial<ViewportCameraState> = {}): ViewportCameraState {
  return {
    viewMode: '3d',
    heading: 10,
    pitch: -15,
    fov: 60,
    positionOffsetX: 0,
    positionOffsetY: 0,
    positionOffsetZ: 0,
    topdownAltitude: 5000,
    followingCallsign: null,
    followMode: 'tower',
    followZoom: 1,
    preFollowState: null,
    orbitDistance: 500,
    orbitHeading: 0,
    orbitPitch: -20,
    lookAtTarget: null,
    pendingLookAtPosition: null,
    cameraVersion: 0,
    savedMode3dState: null,
    savedMode2dState: null,
    ...overrides,
  }
}

describe('applyInsetCamera', () => {
  it('carries a follow, a stop and the follow mode from an inset to its viewport', () => {
    const followed = applyInsetCamera(cameraState(), { followingCallsign: 'AAL1', followMode: 'tower' })
    expect(followed.followingCallsign).toBe('AAL1')
    expect(followed.followMode).toBe('tower')

    const orbit = applyInsetCamera(followed, { followMode: 'orbit' })
    expect(orbit.followingCallsign).toBe('AAL1')
    expect(orbit.followMode).toBe('orbit')

    const stopped = applyInsetCamera(orbit, { followingCallsign: null, followMode: 'orbit' })
    expect(stopped.followingCallsign).toBeNull()
    expect(stopped.followMode).toBe('orbit')
  })

  it('changes the followed aircraft', () => {
    const followed = cameraState({ followingCallsign: 'AAL1' })

    const changed = applyInsetCamera(followed, { followingCallsign: 'BAW2', followMode: 'tower' })

    expect(changed.followingCallsign).toBe('BAW2')
    expect(followed.followingCallsign).toBe('AAL1')
  })

  it('leaves the follow alone when the inset sends only a heading', () => {
    const followed = cameraState({ followingCallsign: 'AAL1', followMode: 'orbit', heading: 10 })

    const turned = applyInsetCamera(followed, { heading: 90 })

    expect(turned.heading).toBe(90)
    expect(turned.followingCallsign).toBe('AAL1')
    expect(turned.followMode).toBe('orbit')
    expect(turned.pitch).toBe(followed.pitch)
  })
})

function fakeStore(current: { followingCallsign: string | null; followMode: FollowMode }): InsetCameraStore {
  return {
    getActiveViewport: () => ({ cameraState: current }),
    followAircraft: vi.fn(),
    followAircraftInOrbit: vi.fn(),
    stopFollowing: vi.fn(),
    setFollowMode: vi.fn(),
    lookAtPosition: vi.fn(),
    clearLookAtTarget: vi.fn(),
    setHeading: vi.fn(),
    setPitch: vi.fn(),
    setFov: vi.fn(),
    setPositionOffsetX: vi.fn(),
    setPositionOffsetY: vi.fn(),
    setPositionOffsetZ: vi.fn(),
    setOrbitDistance: vi.fn(),
    setOrbitHeading: vi.fn(),
    setOrbitPitch: vi.fn(),
  }
}

describe('applyInsetCameraMessage', () => {
  it('switches a followed inset from orbit to tower', () => {
    const followed = fakeStore({ followingCallsign: 'AAL1', followMode: 'orbit' })

    applyInsetCameraMessage(followed, { followingCallsign: 'AAL1', followMode: 'tower' })

    expect(followed.setFollowMode).toHaveBeenCalledWith('tower')
    expect(followed.followAircraft).not.toHaveBeenCalled()
    expect(followed.followAircraftInOrbit).not.toHaveBeenCalled()

    const fresh = fakeStore({ followingCallsign: null, followMode: 'tower' })
    applyInsetCameraMessage(fresh, { followingCallsign: 'BAW2', followMode: 'tower' })
    expect(fresh.followAircraft).toHaveBeenCalledWith('BAW2')
    expect(fresh.setFollowMode).not.toHaveBeenCalled()
  })
})
