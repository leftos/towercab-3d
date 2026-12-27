import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { View3dPosition } from '@/types/mod'

/** One render with every effect run. */
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useCallback: (fn: unknown) => fn,
  useEffect: (fn: () => void) => {
    fn()
  },
}))

const fakes = vi.hoisted(() => ({
  airport: {} as Record<string, unknown>,
  camera: {} as Record<string, unknown>,
  inset: null as Record<string, unknown> | null,
  captureCameraPosition: vi.fn<(position: Record<string, number>) => void>(),
}))
const fakeStore = vi.hoisted(() => (read: () => Record<string, unknown>) => {
  const hook = <T>(selector: (snapshot: Record<string, unknown>) => T): T => selector(read())
  return Object.assign(hook, { getState: read })
})

vi.mock('@/stores/airportStore', () => ({ useAirportStore: fakeStore(() => fakes.airport) }))
vi.mock('@/stores/towerPositioningStore', () => ({
  useTowerPositioningStore: fakeStore(() => ({
    isActive: true,
    step: 'camera',
    modelOffset: { north: 0, east: 0, up: 0 },
    modelRotation: 0,
    captureCameraPosition: fakes.captureCameraPosition,
  })),
}))
vi.mock('@/stores/uiFeedbackStore', () => ({ useUIFeedbackStore: fakeStore(() => ({})) }))
vi.mock('@/stores/viewportStore', () => ({
  useViewportStore: fakeStore(() => ({
    getActiveCameraState: () => fakes.inset ?? fakes.camera,
    getMainViewport: () => ({ id: 'main', cameraState: fakes.camera }),
  })),
}))
vi.mock('@/utils/tauriApi', () => ({ modApi: {}, shellApi: {} }))

import TowerPositioningOverlay from '@/components/UI/TowerPositioningOverlay'
import { applyPositionOffsets, type PositionOffset } from '@/utils/cameraGeometry'

const ORIGIN = { lat: 45.803755555555554, lon: -108.5397611111111, height: 40.2 }
const EYE = { lat: 45.803738, lon: -108.539728, height: 7.9 }
const CORRECTED: View3dPosition = { ...EYE, viewOrigin: ORIGIN }
const AIRPORT = { icao: 'KBIL', lat: 45.8077, lon: -108.5429, elevation: 3581 }

function capture(customTowerPosition: View3dPosition | null, offset: PositionOffset): Record<string, number> {
  fakes.airport = { currentAirport: AIRPORT, towerHeight: EYE.height, customTowerPosition }
  fakes.camera = {
    heading: 30,
    pitch: -5,
    positionOffsetX: offset.x,
    positionOffsetY: offset.y,
    positionOffsetZ: offset.z,
  }
  TowerPositioningOverlay()
  const captured = fakes.captureCameraPosition.mock.lastCall?.[0]
  if (!captured) throw new Error('nothing was captured')
  return captured
}

beforeEach(() => {
  fakes.inset = null
  fakes.captureCameraPosition.mockClear()
  vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} })
})

describe('the camera position the positioning wizard captures', () => {
  it('counts a moved view from the view origin', () => {
    const captured = capture(CORRECTED, { x: 0, y: 0, z: -27.3 })

    expect(captured).toMatchObject({ lat: ORIGIN.lat, lon: ORIGIN.lon, heading: 30, pitch: -5 })
    expect(captured.height).toBeCloseTo(12.9, 6)
  })

  it('is the corrected eye for an untouched view', () => {
    expect(capture(CORRECTED, { x: 0, y: 0, z: 0 })).toStrictEqual({ ...EYE, heading: 30, pitch: -5 })
  })

  it("is the main view's while an inset is active and moved", () => {
    fakes.inset = { heading: 200, pitch: -40, positionOffsetX: 50, positionOffsetY: 60, positionOffsetZ: 70 }

    expect(capture(CORRECTED, { x: 0, y: 0, z: 0 })).toStrictEqual({ ...EYE, heading: 30, pitch: -5 })
  })

  it("counts from the airport's centre and tower height without a custom position", () => {
    const base = { latitude: AIRPORT.lat, longitude: AIRPORT.lon, height: EYE.height }
    const { latitude, longitude, height } = applyPositionOffsets(base, { x: 12, y: -7, z: -3 })

    const captured = capture(null, { x: 12, y: -7, z: -3 })

    expect(captured).toStrictEqual({ lat: latitude, lon: longitude, height, heading: 30, pitch: -5 })
  })
})
