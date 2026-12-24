import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CameraStateUpdate } from '@/types/shared-worker'
import type { InsetCameraState } from '@/utils/insetCameraReporter'
import { createInsetCameraReporter } from '@/utils/insetCameraReporter'

function camera(overrides: Partial<InsetCameraState> = {}): InsetCameraState {
  return {
    heading: 10,
    pitch: -15,
    fov: 60,
    positionOffsetX: 0,
    positionOffsetY: 0,
    positionOffsetZ: 0,
    followingCallsign: null,
    followMode: 'tower',
    orbitDistance: 500,
    orbitHeading: 0,
    orbitPitch: -20,
    ...overrides,
  }
}

describe('createInsetCameraReporter', () => {
  it('sends each change once', () => {
    const reporter = createInsetCameraReporter()
    expect(reporter.report(camera())).toBeNull()
    expect(reporter.report(camera())).toBeNull()

    expect(reporter.report(camera({ heading: 20 }))).toEqual({ heading: 20 })
    expect(reporter.report(camera({ heading: 20 }))).toBeNull()

    expect(reporter.report(camera({ heading: 20, fov: 70 }))).toEqual({ fov: 70 })
    expect(reporter.report(camera({ heading: 20, fov: 70 }))).toBeNull()
  })

  it('sends nothing for heading and pitch while an aircraft is followed, and sends them with the stop', () => {
    const reporter = createInsetCameraReporter()
    reporter.report(camera())

    expect(reporter.report(camera({ followingCallsign: 'AAL1', followMode: 'tower' }))).toEqual({
      followingCallsign: 'AAL1',
      followMode: 'tower',
    })
    expect(reporter.report(camera({ followingCallsign: 'AAL1', heading: 45, pitch: -40 }))).toBeNull()
    expect(reporter.report(camera({ followingCallsign: 'AAL1', heading: 46, pitch: -41 }))).toBeNull()

    expect(reporter.report(camera({ followingCallsign: null, followMode: 'tower', heading: 46, pitch: -41 }))).toEqual({
      followingCallsign: null,
      followMode: 'tower',
      heading: 46,
      pitch: -41,
    })
  })

  it('sends heading and pitch when nothing is followed', () => {
    const reporter = createInsetCameraReporter()
    reporter.report(camera())

    expect(reporter.report(camera({ heading: 90 }))).toEqual({ heading: 90 })
    expect(reporter.report(camera({ heading: 90, pitch: -30 }))).toEqual({ pitch: -30 })
  })

  it('sends another aircraft and its changed heading in one message', () => {
    const reporter = createInsetCameraReporter()
    reporter.report(camera({ followingCallsign: 'AAL1', followMode: 'orbit' }))

    const update = reporter.report(camera({ followingCallsign: 'BAW2', followMode: 'tower', heading: 70 }))

    expect(update).toEqual({
      followingCallsign: 'BAW2',
      followMode: 'tower',
      heading: 70,
    })
  })

  it('does not echo what the main window sent', () => {
    let current = camera()
    const reporter = createInsetCameraReporter()
    reporter.report(current)

    const followUp = reporter.handleMainWindowMessage(
      { heading: 90, pitch: -30, fov: 55 },
      () => {
        expect(reporter.report(camera({ heading: 90 }))).toBeNull()
        current = camera({ heading: 90, pitch: -30, fov: 55 })
      },
      () => current,
    )

    expect(followUp).toBeNull()
    expect(reporter.report(current)).toBeNull()
  })

  it('reports what the inset holds differently after a main window update', () => {
    let current = camera()
    const reporter = createInsetCameraReporter()
    reporter.report(current)

    const followUp = reporter.handleMainWindowMessage(
      { heading: 90, pitch: -30 },
      () => {
        current = camera({ heading: 89, pitch: -30 })
      },
      () => current,
    )

    expect(followUp).toEqual({ heading: 89 })
    expect(reporter.report(current)).toBeNull()
  })

  it('keeps reporting after a handler that throws', () => {
    let current = camera()
    const reporter = createInsetCameraReporter()
    reporter.report(current)

    expect(() =>
      reporter.handleMainWindowMessage(
        { heading: 90 },
        () => {
          current = camera({ heading: 90 })
          throw new Error('handler failed')
        },
        () => current,
      ),
    ).toThrow('handler failed')

    expect(reporter.report(camera({ heading: 120 }))).toEqual({ heading: 120 })
  })

  it('sends nothing when the main window sends a stop the inset already holds', () => {
    let current = camera({ followingCallsign: 'AAL1', followMode: 'tower' })
    const reporter = createInsetCameraReporter()
    reporter.report(current)

    const followUp = reporter.handleMainWindowMessage(
      { followingCallsign: null, followMode: 'tower', heading: 10, pitch: -15 },
      () => {
        current = camera({ followingCallsign: null, followMode: 'tower', heading: 10, pitch: -15 })
      },
      () => current,
    )

    expect(followUp).toBeNull()
  })
})

/**
 * The real viewport store carries the auto-save subscriber, which sets state inside the notification
 * before any subscriber added later, as InsetApp's is.
 */
vi.hoisted(() => {
  const store = new Map<string, string>()
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
    removeItem: (key: string) => {
      store.delete(key)
    },
  }
  // zustand's persist middleware looks its storage up at window.localStorage
  globalThis.window = { localStorage: storage, location: { search: '' } } as unknown as Window & typeof globalThis
})

vi.mock('@/services/ModService', () => ({
  modService: { getTowerModel: () => undefined, get3dPosition: () => undefined, get2dPosition: () => undefined },
  getCameraPositionFromManifest: () => null,
}))
vi.mock('@/stores/globalSettingsStore', () => ({
  useGlobalSettingsStore: {
    getState: () => ({ initialized: false, setViewports: async () => {} }),
    subscribe: () => () => {},
  },
}))
vi.mock('@/stores/airportStore', () => ({
  useAirportStore: { getState: () => ({ currentAirport: null }) },
}))
vi.mock('@/stores/vatsimStore', () => ({
  useVatsimStore: { getState: () => ({ allPilots: [], setReferencePosition: () => {} }) },
}))
vi.mock('@/utils/tauriApi', () => ({
  isTauri: () => false,
  isInsetContext: () => false,
  pageStorage: () => window.localStorage,
}))

import { createMainViewport } from '@/stores/viewport/viewportHelpers'
import { useViewportStore } from '@/stores/viewportStore'

const INSET_ID = 'inset-a'

function insetCamera(): InsetCameraState {
  const viewport = useViewportStore.getState().viewports.find((v) => v.id === INSET_ID)
  if (!viewport) throw new Error('inset viewport missing')
  return viewport.cameraState
}

beforeEach(() => {
  const main = createMainViewport()
  const inset = { ...main, id: INSET_ID, label: 'Inset A' }
  useViewportStore.setState({
    viewports: [main, inset],
    activeViewportId: INSET_ID,
    currentAirportIcao: 'KOAK',
    airportViewportConfigs: {},
  })
})

describe('createInsetCameraReporter with the real viewport store', () => {
  it('reports a follow, a stop and a mode switch although the auto-save sets state first', () => {
    const reporter = createInsetCameraReporter()
    const sent: CameraStateUpdate[] = []
    reporter.report(insetCamera())
    const unsubscribe = useViewportStore.subscribe((state) => {
      const viewport = state.viewports.find((v) => v.id === INSET_ID)
      if (!viewport) return
      const update = reporter.report(viewport.cameraState)
      if (update) sent.push(update)
    })

    const store = useViewportStore.getState()
    store.followAircraft('AAL1')
    store.setFollowMode('orbit')
    store.stopFollowing()
    unsubscribe()

    expect(sent).toEqual([
      { followingCallsign: 'AAL1', followMode: 'tower' },
      { followingCallsign: 'AAL1', followMode: 'orbit' },
      { followingCallsign: null, followMode: 'orbit' },
    ])
  })
})
