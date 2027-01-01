import type * as Cesium from 'cesium'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Airport } from '@/types/airport'
import type { ResolvedView2dPosition, View3dPosition } from '@/types/mod'
import type { InterpolatedAircraftState } from '@/types/vatsim'

/** One render: every ref is new, every memo is computed and every effect runs once. */
vi.mock('react', () => ({
  useRef: <T>(initial: T) => ({ current: initial }),
  useState: <T>(initial: T) => [initial, () => {}],
  useMemo: <T>(compute: () => T) => compute(),
  useCallback: <T>(fn: T) => fn,
  useEffect: (fn: () => void) => {
    fn()
  },
}))

vi.mock('cesium', () => ({
  Cartesian3: {
    fromDegrees: (longitude: number, latitude: number, height: number) => ({ longitude, latitude, height }),
  },
  Cartographic: { fromDegrees: () => ({}) },
  Math: { toRadians: (degrees: number) => degrees, toDegrees: (radians: number) => radians },
  PerspectiveFrustum: class {},
}))

vi.mock('@/hooks/useCameraInput', () => ({
  useCameraInput: (_viewer: unknown, _viewportId: string, options: { onEscapeOrbitMode: () => void }) => {
    stores.escapeOrbit = options.onEscapeOrbitMode
  },
}))

const stores = vi.hoisted(() => ({
  airport: {} as Record<string, unknown>,
  viewport: {} as Record<string, unknown>,
  escapeOrbit: () => {},
  stopFollowingWithView: vi.fn<(heading: number, pitch: number) => void>(),
}))
const fakeStore = vi.hoisted(() => (read: () => Record<string, unknown>) => {
  const hook = <T>(selector: (state: Record<string, unknown>) => T): T => selector(read())
  return Object.assign(hook, { getState: read, setState: () => {} })
})
vi.mock('@/stores/airportStore', () => ({ useAirportStore: fakeStore(() => stores.airport) }))
vi.mock('@/stores/viewportStore', () => ({ useViewportStore: fakeStore(() => stores.viewport) }))
vi.mock('@/stores/settingsStore', () => ({ useSettingsStore: fakeStore(() => ({ camera: {} })) }))

import { useCesiumCamera } from '@/hooks/useCesiumCamera'
import { createDefaultCameraState } from '@/stores/viewport/viewportHelpers'
import type { ViewportCameraState } from '@/types'
import { applyPositionOffsets, calculateTowerLookAt, feetToMeters, type GeoPosition } from '@/utils/cameraGeometry'
import { getTowerPosition } from '@/utils/towerHeight'

const ORIGIN = { lat: 45.803755555555554, lon: -108.5397611111111, height: 40.2 }
const EYE = { lat: 45.803738, lon: -108.539728, height: 7.9 }
const CORRECTED: View3dPosition = { ...EYE, viewOrigin: ORIGIN }
const VIEW_2D: ResolvedView2dPosition = { lat: 45.8, lon: -108.5, altitude: 3000 }
const AIRPORT = { icao: 'KBIL', lat: 45.8077, lon: -108.5429, elevation: 3581 } as Airport
const SAVED = { positionOffsetX: 12, positionOffsetY: -7, positionOffsetZ: -3 }
const AIRCRAFT = {
  interpolatedLatitude: 45.81,
  interpolatedLongitude: -108.53,
  interpolatedAltitude: 1200,
  interpolatedHeading: 0,
  latitude: 45.81,
  longitude: -108.53,
  altitude: 4000,
} as InterpolatedAircraftState

const eye = getTowerPosition(AIRPORT, EYE.height, EYE)
const saved = applyPositionOffsets(getTowerPosition(AIRPORT, ORIGIN.height, ORIGIN), { x: 12, y: -7, z: -3 })

/** The last place the camera is put after one render and one frame */
function cameraPlace(camera: Partial<ViewportCameraState>, view2d: ResolvedView2dPosition | null = null): GeoPosition {
  stores.airport = {
    currentAirport: AIRPORT,
    placeAtOnce: true,
    towerHeight: EYE.height,
    customTowerPosition: CORRECTED,
    custom2dPosition: view2d,
  }
  const cameraState = { ...createDefaultCameraState(), ...camera }
  stores.viewport = {
    viewports: [{ id: 'main', cameraState }],
    setHeading: () => {},
    setPitch: () => {},
    stopFollowingWithView: stores.stopFollowingWithView,
    beginMainFlight: () => {},
    checkMainFlight: () => {},
    landMainFlight: () => {},
  }
  const places: GeoPosition[] = []
  const frames: Array<() => void> = []
  const viewer = {
    isDestroyed: () => false,
    scene: {
      screenSpaceCameraController: {},
      globe: { getHeight: () => 0, _surface: { forEachLoadedTile: () => {} } },
      preRender: { addEventListener: (frame: () => void) => frames.push(frame), removeEventListener: () => {} },
    },
    camera: {
      frustum: {},
      setView: ({ destination }: { destination: GeoPosition }) => places.push(destination),
      flyTo: ({ complete }: { complete: () => void }) => complete(),
    },
  }
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the fake react above, one render per call
  useCesiumCamera(viewer as unknown as Cesium.Viewer, 'main', new Map([['UAL1', AIRCRAFT]]))
  for (const frame of frames) frame()
  const place = places.at(-1)
  if (!place) throw new Error('the camera was not put anywhere')
  return place
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('useCesiumCamera at a corrected tower', () => {
  it('puts an untouched 3D view at the corrected eye', () => {
    expect(cameraPlace({})).toEqual(eye)
  })

  it('puts a saved 3D view where it was saved', () => {
    expect(cameraPlace(SAVED)).toEqual(saved)
  })

  it('follows an aircraft from the corrected eye, and from where a saved view was saved', () => {
    const follow = { followingCallsign: 'UAL1', followMode: 'tower' as const }

    expect(cameraPlace(follow)).toEqual(eye)
    expect(cameraPlace({ ...follow, ...SAVED })).toEqual(saved)
  })

  it('centres an untouched topdown view without a centre of its own on the corrected eye, whatever its height offset', () => {
    const { latitude, longitude } = cameraPlace({ viewMode: 'topdown', positionOffsetZ: -3 })

    expect({ latitude, longitude }).toEqual({ latitude: eye.latitude, longitude: eye.longitude })
  })

  it('centres a saved topdown view without a centre of its own where it was saved', () => {
    const { latitude, longitude } = cameraPlace({ viewMode: 'topdown', ...SAVED })

    expect({ latitude, longitude }).toEqual({ latitude: saved.latitude, longitude: saved.longitude })
  })

  it('counts a topdown view with a centre of its own from that centre', () => {
    const centre = applyPositionOffsets({ latitude: 45.8, longitude: -108.5, height: 0 }, { x: 12, y: -7, z: 0 })
    const { latitude, longitude } = cameraPlace({ viewMode: 'topdown', ...SAVED }, VIEW_2D)

    expect({ latitude, longitude }).toEqual({ latitude: centre.latitude, longitude: centre.longitude })
  })

  it('looks at the aircraft from where the camera will stand when it leaves orbit', () => {
    const orbit = { followingCallsign: 'UAL1', followMode: 'orbit' as const }
    const movedPoint = applyPositionOffsets(getTowerPosition(AIRPORT, ORIGIN.height, ORIGIN), { x: 1, y: 0, z: 0 })

    for (const [camera, from] of [
      [{ ...orbit, positionOffsetX: 1 }, movedPoint],
      [orbit, eye],
    ] as const) {
      cameraPlace(camera)
      stores.escapeOrbit()

      const { heading, pitch } = calculateTowerLookAt(
        from.latitude,
        from.longitude,
        from.height,
        AIRCRAFT.latitude,
        AIRCRAFT.longitude,
        feetToMeters(AIRCRAFT.altitude),
      )
      expect(stores.stopFollowingWithView).toHaveBeenLastCalledWith(heading, pitch)
    }
  })
})
