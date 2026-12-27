import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Airport } from '@/types/airport'
import type { ResolvedView2dPosition, View3dPosition } from '@/types/mod'

vi.hoisted(() => {
  const items = new Map<string, string>()
  const storage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value)
    },
    removeItem: (key: string) => {
      items.delete(key)
    },
  }
  // zustand's persist middleware looks its storage up at window.localStorage when the store is created
  globalThis.window = { localStorage: storage, location: { search: '' } } as unknown as Window & typeof globalThis
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })
})

const files = vi.hoisted(() => ({
  view3d: undefined as View3dPosition | undefined,
  view2d: undefined as ResolvedView2dPosition | undefined,
}))

vi.mock('@/services/ModService', () => ({
  modService: {
    getTowerModel: () => undefined,
    getDefaultCamera: () => files.view3d ?? null,
    get3dPosition: () => files.view3d,
    get2dPosition: () => files.view2d,
  },
  getCameraPositionFromManifest: () => null,
}))
vi.mock('@/stores/globalSettingsStore', () => ({
  useGlobalSettingsStore: {
    getState: () => ({
      initialized: false,
      setViewports: async () => {},
      realtraffic: { dataSource: 'vatsim' },
      airports: { recentAirports: [] },
      updateAirports: () => {},
      display: { defaultDatablockDirection: 9 },
    }),
    subscribe: () => () => {},
  },
}))
vi.mock('@/stores/realTrafficStore', () => ({ useRealTrafficStore: { getState: () => ({}) } }))
vi.mock('@/stores/vatsimStore', () => ({
  useVatsimStore: { getState: () => ({ allPilots: [], setReferencePosition: () => {} }) },
}))
vi.mock('@/stores/vnasStore', () => ({ useVnasStore: { getState: () => ({ canSubscribe: () => false }) } }))
vi.mock('@/hooks/useRemoteObservations', () => ({ requestRemoteAirportChange: () => {} }))
vi.mock('@/utils/urlParams', () => ({ updateUrlParams: () => {} }))
vi.mock('@/utils/tauriApi', () => ({
  isTauri: () => false,
  isInsetContext: () => false,
  pageStorage: () => window.localStorage,
}))

import { useAirportStore } from '@/stores/airportStore'
import { createDefaultCameraState, createMainViewport } from '@/stores/viewport/viewportHelpers'
import { useViewportStore } from '@/stores/viewportStore'
import type { ViewportCameraState } from '@/types'
import type { GeoPosition } from '@/utils/cameraGeometry'
import { getTowerPosition, resolveCameraPoint } from '@/utils/towerHeight'

const ORIGIN = { lat: 45.803755555555554, lon: -108.5397611111111, height: 40.2 }
const EYE = { lat: 45.803738, lon: -108.539728, height: 7.9, heading: 95.9 }
const CORRECTED: View3dPosition = { ...EYE, viewOrigin: ORIGIN }
const VIEW_2D: ResolvedView2dPosition = { lat: 45.803754, lon: -108.539624, altitude: 3000 }
const INSET_ID = 'inset-1'
const KBIL: Airport = {
  icao: 'KBIL',
  iata: '',
  name: 'KBIL',
  city: '',
  state: '',
  country: 'US',
  elevation: 3581,
  lat: 45.8077,
  lon: -108.5429,
  tz: '',
}

const store = () => useViewportStore.getState()

function select(view3d: View3dPosition | undefined, view2d?: ResolvedView2dPosition): void {
  files.view3d = view3d
  files.view2d = view2d
  useAirportStore.getState().loadAirports({ KBIL })
  useAirportStore.getState().selectAirport('KBIL')
}

function camera(id = 'main'): ViewportCameraState {
  const viewport = store().viewports.find((v) => v.id === id)
  if (!viewport) throw new Error(`no viewport ${id}`)
  return viewport.cameraState
}

function offsets(id = 'main') {
  const { positionOffsetX, positionOffsetY, positionOffsetZ } = camera(id)
  return { x: positionOffsetX, y: positionOffsetY, z: positionOffsetZ }
}

function setOffsets(x: number, y: number, z: number): void {
  store().setPositionOffsetX(x)
  store().setPositionOffsetY(y)
  store().setPositionOffsetZ(z)
}

function point(): GeoPosition {
  const { towerHeight, customTowerPosition } = useAirportStore.getState()
  return resolveCameraPoint({ airport: KBIL, towerHeight, position: customTowerPosition }, offsets())
}

const eyePoint = () => getTowerPosition(KBIL, EYE.height, EYE)

function expectSamePoint(actual: GeoPosition, expected: GeoPosition): void {
  expect(Math.abs(actual.latitude - expected.latitude)).toBeLessThan(5e-9)
  expect(Math.abs(actual.longitude - expected.longitude)).toBeLessThan(5e-9)
  expect(Math.abs(actual.height - expected.height)).toBeLessThan(0.001)
}

beforeEach(() => {
  const main = createMainViewport()
  useViewportStore.setState({
    viewports: [main],
    activeViewportId: main.id,
    currentAirportIcao: null,
    airportViewportConfigs: {},
  })
})

describe('a view at an airport with a corrected tower position', () => {
  it('stands at the corrected eye after the airport is selected', () => {
    select(CORRECTED)

    expect(offsets()).toEqual({ x: 0, y: 0, z: 0 })
    expect(point()).toEqual(eyePoint())
  })

  it.each([
    ['up', () => store().moveUp(5), { height: 5 }],
    ['north', () => store().moveForward(5), { latitude: 5 / 111111 }],
    ['south', () => store().moveForward(-5), { latitude: -5 / 111111 }],
  ])('moves 5 m %s from the corrected eye without a jump', (_, move, change) => {
    select(CORRECTED)
    store().setHeading(0)

    move()

    const eye = eyePoint()
    const { latitude = 0, height = 0 } = change as Partial<GeoPosition>
    expectSamePoint(point(), { ...eye, latitude: eye.latitude + latitude, height: eye.height + height })
  })

  it('goes back to the corrected eye on every reset', () => {
    select(CORRECTED)
    const resets = [store().resetPosition, store().resetView, store().resetToDefault, store().resetToAppDefault]
    for (const reset of resets) {
      store().moveRight(20)
      expect(point()).not.toEqual(eyePoint())

      reset()

      expect(offsets()).toEqual({ x: 0, y: 0, z: 0 })
      expect(point()).toEqual(eyePoint())
    }
  })

  it('brings a moved view back from a saved default and from a bookmark', () => {
    select(CORRECTED)
    store().moveUp(12)
    store().moveRight(3)
    const saved = offsets()
    store().saveCurrentAsDefault()
    store().saveBookmark(4)

    store().resetPosition()
    store().resetToDefault()
    expect(offsets()).toEqual(saved)

    store().resetPosition()
    expect(store().loadBookmark(4)).toBe(true)
    expect(offsets()).toEqual(saved)
  })

  it('keeps a stored default as it is and shows it where it was saved', () => {
    const main = createMainViewport()
    const stored = { ...createDefaultCameraState(), positionOffsetX: 12, positionOffsetY: -7, positionOffsetZ: -30 }
    const config = { viewports: [main], activeViewportId: 'main', default3d: stored }
    useViewportStore.setState({ airportViewportConfigs: { KBIL: config } })
    select(CORRECTED)

    store().resetToDefault()

    expect(offsets()).toEqual({ x: 12, y: -7, z: -30 })
    const before = resolveCameraPoint({ airport: KBIL, towerHeight: ORIGIN.height, position: ORIGIN }, offsets())
    expect(point()).toEqual(before)
  })

  it('aims from the corrected eye when untouched, and from where a saved view was saved', () => {
    const aim = (view3d: View3dPosition, saved: boolean) => {
      select(view3d)
      store().resetPosition()
      if (saved) setOffsets(12, -7, -3)
      store().lookAtPosition(45.81, -108.53, 3600)
      return camera().lookAtTarget
    }

    expect(aim(CORRECTED, false)).toEqual(aim(EYE, false))
    expect(aim(CORRECTED, true)).toEqual(aim(ORIGIN, true))
    expect(aim(CORRECTED, true)).not.toEqual(aim(EYE, true))
  })
})

describe('a view at an airport without a view origin', () => {
  it('counts a move from 0', () => {
    select(EYE)
    store().setHeading(0)

    store().moveForward(5)
    store().moveUp(2)

    expect(offsets()).toEqual({ x: 0, y: 5, z: 2 })
  })
})

describe('a topdown view', () => {
  it('pans from the corrected eye when it has no centre of its own', () => {
    select(CORRECTED)
    store().setViewMode('topdown')
    store().setHeading(0)

    store().moveForward(50)

    expect(offsets().z).toBe(0)
    const eye = eyePoint()
    expect(Math.abs(point().latitude - (eye.latitude + 50 / 111111))).toBeLessThan(5e-9)
    expect(Math.abs(point().longitude - eye.longitude)).toBeLessThan(5e-9)
  })

  it('pans from 0 when it has a centre of its own', () => {
    select(CORRECTED, VIEW_2D)
    store().setViewMode('topdown')
    store().setHeading(0)

    store().moveForward(50)

    expect(offsets()).toEqual({ x: 0, y: 50, z: 0 })
  })
})

describe('an inset', () => {
  it("moves from the view origin's height over the centre of the airport", () => {
    select(CORRECTED)
    const inset = { ...createMainViewport(), id: INSET_ID }
    useViewportStore.setState({ viewports: [...store().viewports, inset], activeViewportId: INSET_ID })

    store().moveUp(5)

    const { x, y, z } = offsets(INSET_ID)
    expect([x, y]).toEqual([0, 0])
    expect(z).toBeCloseTo(5, 6)
  })
})
