import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CAMERA_MIN_AGL } from '@/constants/camera'
import { useCesiumCamera } from '@/hooks/useCesiumCamera'
import { tellViewSet } from '@/stores/viewResets'
import type { InterpolatedAircraftState } from '@/types/vatsim'
import type { PositionOffset } from '@/utils/cameraGeometry'
import { hookRenderer } from './setup/hookRenderer'

// A state write only stores the value: as React, the fake renders after the caller is done, when a test calls render
vi.mock('react', async () => {
  const { hooks } = await import('./setup/hookRenderer')
  const useState = <T,>(initial: T): [T, (next: (previous: T) => T) => void] => {
    const state = hooks.useRef(initial)
    const setState = (next: (previous: T) => T) => {
      state.current = next(state.current)
    }
    return [state.current, setState]
  }
  const useCallback = <T,>(callback: T, deps: unknown[]): T => hooks.useMemo(() => callback, deps)
  const api = { ...hooks, useState, useCallback }
  return { ...api, default: api }
})
vi.mock('@/hooks/useCameraInput', () => ({ useCameraInput: () => {} }))

const TOWER = vi.hoisted(() => ({ latitude: 37.615878, longitude: -122.383762, height: 33.66 }))
vi.mock('@/utils/towerHeight', async () => {
  const { applyPositionOffsets } = await import('@/utils/cameraGeometry')
  return { resolveCameraPoint: (_tower: unknown, offset: PositionOffset) => applyPositionOffsets(TOWER, offset) }
})

/** Store hooks over plain state: a selector call, getState and setState */
const stores = vi.hoisted(() => {
  const create = <T extends object>(state: T) =>
    Object.assign((selector: (state: T) => unknown) => selector(state), {
      getState: () => state,
      setState: (next: (state: T) => Partial<T>) => Object.assign(state, next(state)),
    })
  return {
    viewport: create({
      viewports: [] as Array<{ id: string; cameraState: Record<string, unknown> }>,
      beginMainFlight: () => {},
      checkMainFlight: () => {},
      landMainFlight: () => {},
      cancelMainFlight: () => {},
    }),
    airport: create({
      currentAirport: null as { icao: string; elevation: number } | null,
      placeAtOnce: true,
      towerHeight: 62,
      customTowerPosition: null,
    }),
    settings: create({ camera: { orbitCameraLag: 0 } }),
  }
})
vi.mock('@/stores/viewportStore', () => ({ useViewportStore: stores.viewport }))
vi.mock('@/stores/airportStore', () => ({ useAirportStore: stores.airport }))
vi.mock('@/stores/settingsStore', () => ({ useSettingsStore: stores.settings }))

const FIELD = -29.2
type Flight = { complete: () => void; cancel: () => void }
type Aim = { destination: Cesium.Cartesian3; orientation: { heading: number; pitch: number } }
let flight: Flight | null = null
let aimed: Aim | null = null
const preRender = new Cesium.Event()

const tile = {
  level: 16,
  rectangle: Cesium.Rectangle.fromDegrees(-123, 37, -122, 38),
  data: { renderedMesh: {}, vertexArray: {} },
}
/** Where the camera looks while a flight turns it, in radians */
const look = { heading: 0, pitch: 0 }

function lookTowards(heading: number, pitch: number): void {
  look.heading = Cesium.Math.toRadians(heading)
  look.pitch = Cesium.Math.toRadians(pitch)
}

type FakeViewer = Cesium.Viewer & { camera: { cancelFlight: () => void } }

const createViewer = (): FakeViewer => {
  const made = {
  isDestroyed: () => false,
  camera: {
    frustum: new Cesium.PerspectiveFrustum(),
    setView: (aim: Aim) => {
      aimed = aim
    },
    flyTo: (options: Flight & Aim) => {
      made.camera.cancelFlight()
      flight = options
      aimed = options
    },
    cancelFlight: () => {
      const ended = flight
      flight = null
      ended?.cancel()
    },
    positionCartographic: Cesium.Cartographic.fromDegrees(TOWER.longitude, TOWER.latitude, TOWER.height),
    get heading() {
      return look.heading
    },
    get pitch() {
      return look.pitch
    },
  },
  scene: {
    preRender,
    screenSpaceCameraController: {},
    globe: {
      getHeight: () => FIELD,
      _surface: { forEachLoadedTile: (visit: (loaded: typeof tile) => void) => visit(tile) },
    },
  },
} as unknown as FakeViewer
  return made
}
let viewer = createViewer()

const UAL3 = {
  callsign: 'UAL3',
  interpolatedLatitude: 37.6152,
  interpolatedLongitude: -122.3804,
  interpolatedHeading: 298,
  interpolatedAltitude: -26.9,
} as InterpolatedAircraftState
const aircraft = new Map([['UAL3', UAL3]])

/** The view the hook under test drives */
let shownId = 'main'
const camera = () => stores.viewport.getState().viewports[0].cameraState

function render(view: Record<string, unknown> = {}): void {
  const current = stores.viewport.getState().viewports[0]?.cameraState
  stores.viewport.getState().viewports = [{ id: shownId, cameraState: { ...current, ...view } }]
  hookRenderer.begin()
  useCesiumCamera(viewer, shownId, aircraft)
  for (const run of hookRenderer.pending.splice(0)) run()
}

const TOWER_VIEW = {
  viewMode: '3d',
  followMode: 'tower',
  followingCallsign: null,
  heading: 118,
  pitch: -10,
  fov: 60,
  positionOffsetX: 0,
  positionOffsetY: 0,
  positionOffsetZ: -200,
  cameraVersion: 0,
}
/** The way from the tower to UAL3, so ending its follow turns the camera too little for a flight back */
const TOWARDS_UAL3 = { heading: 104.3, pitch: -0.5 }
const SET = { heading: 226, pitch: -31 }

function flyToAnotherAirport(): void {
  render(TOWER_VIEW)
  Object.assign(stores.airport.getState(), { currentAirport: { icao: 'KOAK', elevation: 9 }, placeAtOnce: false })
  render()
}

function startFollow(): void {
  render({ ...TOWER_VIEW, ...TOWARDS_UAL3 })
  render({ followingCallsign: 'UAL3', followZoom: 1 })
}

/** As the store does it: tells of the new camera, then writes it */
function give(view: object, viewportId = shownId): void {
  tellViewSet(viewportId)
  render({ ...view })
}

const height = () => Cesium.Cartographic.fromCartesian((aimed as Aim).destination).height

function expectEndedAt({ heading, pitch }: typeof SET): void {
  expect(flight).toBeNull()
  expect(aimed?.orientation).toMatchObject({
    heading: expect.closeTo(Cesium.Math.toRadians(heading), 6),
    pitch: expect.closeTo(Cesium.Math.toRadians(pitch), 6),
  })
  expect(height()).toBeCloseTo(FIELD + CAMERA_MIN_AGL, 2)
  preRender.raiseEvent()
  expect(camera()).toMatchObject({ heading, pitch })
}

beforeEach(() => {
  stores.viewport.getState().viewports = []
  Object.assign(stores.airport.getState(), { currentAirport: { icao: 'KSFO', elevation: 13 }, placeAtOnce: true })
  flight = null
  aimed = null
  shownId = 'main'
  viewer = createViewer()
  lookTowards(160, -30)
  Object.assign(stores.viewport.getState(), { openedLook: null, flownView: null })
})

afterEach(() => hookRenderer.reset())

describe('a view given a new camera while the camera flies', () => {
  it.each([
    ['other angles', SET],
    ['the angles the flight wrote last', { heading: 160, pitch: -30 }],
  ])('ends the flight to an airport and places the view at %s', (_what, view) => {
    const cancelled = vi.spyOn(stores.viewport.getState(), 'cancelMainFlight')
    const landed = vi.spyOn(stores.viewport.getState(), 'landMainFlight')
    flyToAnotherAirport()
    preRender.raiseEvent()
    render()

    give(view)

    expect(cancelled).toHaveBeenCalledTimes(1)
    expect(landed).not.toHaveBeenCalled()
    expectEndedAt(view)
  })

  it('ends the half second of a follow that starts, with no flight back', () => {
    startFollow()
    expect(flight).not.toBeNull()

    give({ ...SET, followingCallsign: null })

    expectEndedAt(SET)
  })

  it('leaves a follow that goes on to the follow, which can still fly back later', () => {
    startFollow()

    give(SET)
    expect(flight).toBeNull()

    render({ followingCallsign: null, heading: 20 })
    expect(flight).not.toBeNull()
  })

  it('ends the half second of a follow that ends', () => {
    render({ ...TOWER_VIEW, followMode: 'orbit', followingCallsign: 'UAL3' })
    render({ followingCallsign: null, heading: 200 })
    expect(flight).not.toBeNull()

    give(SET)

    expectEndedAt(SET)
  })

  it('places a top-down view given on a 3D flight', () => {
    flyToAnotherAirport()

    give({ viewMode: 'topdown', heading: 33, pitch: -90, topdownAltitude: 5000 })

    expect(flight).toBeNull()
    expect(aimed?.orientation).toMatchObject({ pitch: expect.closeTo(Cesium.Math.toRadians(-90), 6) })
    expect(height()).toBeGreaterThan(5000)
  })

  it('cancels nothing on the way out to the globe', () => {
    render(TOWER_VIEW)
    Object.assign(stores.airport.getState(), { currentAirport: null, placeAtOnce: false })
    render()
    const out = flight

    give(SET)

    expect(out).not.toBeNull()
    expect(flight).toBe(out)
  })

  it("ends an inset's flight for that inset alone", () => {
    shownId = 'inset-1'
    flyToAnotherAirport()
    const onTheWay = flight

    give({}, 'main')
    expect(onTheWay).not.toBeNull()
    expect(flight).toBe(onTheWay)

    give(SET)
    expectEndedAt(SET)
  })
})

describe('a flight whose viewer goes away', () => {
  /** KSFO seen at 123/0, its flight to KOAK looking straight down, as the store records a take-off */
  function flyLookingDown(): void {
    Object.assign(stores.viewport.getState(), { openedLook: { viewMode: '3d', heading: 123, pitch: 0 } })
    render({ ...TOWER_VIEW, heading: 123, pitch: 0 })
    Object.assign(stores.airport.getState(), { currentAirport: { icao: 'KOAK', elevation: 9 }, placeAtOnce: false })
    render()
    lookTowards(160, -90)
    preRender.raiseEvent()
    render()
    expect(camera()).toMatchObject({ heading: 160, pitch: -90 })
  }

  it('places the new viewer at the tower with the look of before the flight', () => {
    const cancelled = vi.spyOn(stores.viewport.getState(), 'cancelMainFlight')
    flyLookingDown()
    viewer = createViewer()
    aimed = null

    render()
    // The store's subscribers render again after the drop writes the view
    render()

    expect(cancelled).toHaveBeenCalledTimes(1)
    expect(height()).toBeCloseTo(FIELD + CAMERA_MIN_AGL, 2)
    expect(aimed).toMatchObject({
      orientation: { heading: expect.closeTo(Cesium.Math.toRadians(123), 6), pitch: expect.closeTo(0, 6) },
    })
  })

  it('leaves the view its own look when the hook unmounts', () => {
    flyLookingDown()

    hookRenderer.unmount()

    expect(camera()).toMatchObject({ heading: 123, pitch: 0 })
    expect(stores.viewport.getState()).toMatchObject({ flownView: null })
  })
})
