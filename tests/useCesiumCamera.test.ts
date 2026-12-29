import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CAMERA_MIN_AGL } from '@/constants/camera'
import { useCesiumCamera } from '@/hooks/useCesiumCamera'
import type { InterpolatedAircraftState } from '@/types/vatsim'
import type { PositionOffset } from '@/utils/cameraGeometry'
import { hookRenderer } from './setup/hookRenderer'

vi.mock('react', async () => {
  const { hooks, hookRenderer: renderer } = await import('./setup/hookRenderer')
  const useState = <T,>(initial: T): [T, (next: T | ((previous: T) => T)) => void] => {
    const state = hooks.useRef(initial)
    const setState = (next: T | ((previous: T) => T)) => {
      const value = typeof next === 'function' ? (next as (previous: T) => T)(state.current) : next
      if (Object.is(value, state.current)) return
      state.current = value
      renderer.externalStoreChanged()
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

/** Store hooks over plain state: a selector call, getState and setState. */
const stores = vi.hoisted(() => {
  const create = <T extends object>(state: T) =>
    Object.assign((selector: (state: T) => unknown) => selector(state), {
      getState: () => state,
      setState: (next: (state: T) => Partial<T>) => Object.assign(state, next(state)),
    })
  return {
    viewport: create({ viewports: [] as Array<{ id: string; cameraState: Record<string, unknown> }> }),
    airport: create({ currentAirport: { icao: 'KSFO', elevation: 13 }, towerHeight: 62, customTowerPosition: null }),
    settings: create({ camera: { orbitCameraLag: 0 } }),
  }
})
vi.mock('@/stores/viewportStore', () => ({ useViewportStore: stores.viewport }))
vi.mock('@/stores/airportStore', () => ({ useAirportStore: stores.airport }))
vi.mock('@/stores/settingsStore', () => ({ useSettingsStore: stores.settings }))

const FIELD = { height: -29.2, level: 16 }
/** What the globe reports over KSFO while its tiles come back after a reload, as measured in the app */
const COARSE = { height: 335.66, level: 5 }
const NO_TILE = { height: undefined, level: 0 }
/** Fine ground above the 10 m orbit floor, so the orbit terrain clamp engages */
const HIGH_GROUND = { height: 20, level: 16 }
const BELOW_GROUND = -200

const ground: { height: number | undefined; level: number } = { ...FIELD }
const controller = { enableCollisionDetection: true }
const preRender = new Cesium.Event()
const heights: number[] = []

type FlightEnds = { complete: () => void; cancel: () => void }
let flight: FlightEnds | null = null
/** Where the camera looks while a flight turns it, in radians */
const look = { heading: 0, pitch: 0 }

function createViewer(): Cesium.Viewer {
  const tile = () => ({
    level: ground.level,
    rectangle: Cesium.Rectangle.fromDegrees(-123, 37, -122, 38),
    data: ground.height === undefined ? undefined : { renderedMesh: {}, vertexArray: {} },
  })
  return {
    isDestroyed: () => false,
    camera: {
      frustum: new Cesium.PerspectiveFrustum(),
      setView: ({ destination }: { destination: Cesium.Cartesian3 }) =>
        heights.push(Cesium.Cartographic.fromCartesian(destination).height),
      flyTo: (options: FlightEnds) => {
        flight = options
      },
      get heading() {
        return look.heading
      },
      get pitch() {
        return look.pitch
      },
    },
    scene: {
      preRender,
      screenSpaceCameraController: controller,
      globe: {
        getHeight: () => ground.height,
        _surface: { forEachLoadedTile: (visit: (loaded: ReturnType<typeof tile>) => void) => visit(tile()) },
      },
    },
  } as unknown as Cesium.Viewer
}

const viewer = createViewer()
const aircraft = new Map([
  [
    'UAL3',
    {
      callsign: 'UAL3',
      interpolatedLatitude: 37.6152,
      interpolatedLongitude: -122.3804,
      interpolatedHeading: 298,
      interpolatedAltitude: -26.9,
    } as InterpolatedAircraftState,
  ],
])

/** The view the hook under test drives */
let shownId = 'main'

function render(cameraState: Record<string, unknown> = {}): void {
  const current = stores.viewport.getState().viewports[0]?.cameraState
  stores.viewport.getState().viewports = [{ id: shownId, cameraState: { ...current, ...cameraState } }]
  hookRenderer.begin()
  useCesiumCamera(viewer, shownId, aircraft)
  for (const run of hookRenderer.pending.splice(0)) run()
}

/** Draws a frame over the given ground and returns the camera height it was drawn from. */
function frame(over: typeof ground): number {
  Object.assign(ground, over)
  preRender.raiseEvent()
  return heights[heights.length - 1]
}

const KSFO = { icao: 'KSFO', elevation: 13 }
const KOAK = { icao: 'KOAK', elevation: 9 }
const TOWER_VIEW = {
  viewMode: '3d',
  followMode: 'tower',
  followingCallsign: null,
  heading: 118,
  pitch: -10,
  fov: 60,
  positionOffsetX: 0,
  positionOffsetY: 0,
  positionOffsetZ: BELOW_GROUND,
  cameraVersion: 0,
}

/** The way from the tower to UAL3, so ending its follow turns the camera too little for a flight back */
const TOWARDS_UAL3 = { heading: 104.3, pitch: -0.5 }

function lookTowards(headingDegrees: number, pitchDegrees: number): void {
  look.heading = Cesium.Math.toRadians(headingDegrees)
  look.pitch = Cesium.Math.toRadians(pitchDegrees)
}

function selectAirport(currentAirport: typeof KSFO): void {
  Object.assign(stores.airport.getState(), { currentAirport })
  render()
}

function currentFlight(): FlightEnds {
  if (!flight) throw new Error('the camera started no flight')
  return flight
}

function flyToAnotherAirport(): FlightEnds {
  render(TOWER_VIEW)
  selectAirport(KOAK)
  return currentFlight()
}

function flyBackFromFollowedAircraft(): FlightEnds {
  render({ ...TOWER_VIEW, followMode: 'orbit', followingCallsign: 'UAL3' })
  render({ followingCallsign: null, heading: 200 })
  return currentFlight()
}

/** The globe drops its tiles, gets them back, and the app then refreshes the camera. */
function reloadGround(): void {
  for (const over of [NO_TILE, COARSE, FIELD]) frame(over)
  const { cameraVersion } = stores.viewport.getState().viewports[0].cameraState
  render({ cameraVersion: Number(cameraVersion) + 1 })
}

function expectPlacedOnceAt(height: number, placements: number): void {
  expect(heights).toHaveLength(placements)
  frame(FIELD)
  expect(heights).toHaveLength(placements + 1)
  expect(heights.at(-1)).toBeCloseTo(height, 2)
  frame(FIELD)
  frame(FIELD)
  expect(heights).toHaveLength(placements + 1)
}

function expectPlacedOnceAfter(placements: number): void {
  expectPlacedOnceAt(FIELD.height + CAMERA_MIN_AGL, placements)
}

function expectNotPlacedAfter(placements: number): void {
  for (let drawn = 0; drawn < 3; drawn++) frame(FIELD)
  expect(heights).toHaveLength(placements)
}

/** What the store is told of the main view's flights, with the camera it holds at a landing */
const flights = {
  beginMainFlight: vi.fn(),
  landMainFlight: vi.fn(() => stores.viewport.getState().viewports[0].cameraState.heading),
  cancelMainFlight: vi.fn(),
  /** Gives the heading the store holds when asked, which is the one before the hook's write */
  checkMainFlight: vi.fn((_written: object) => stores.viewport.getState().viewports[0].cameraState.heading),
}

Object.assign(stores.viewport.getState(), {
  ...flights,
  setHeading: (heading: number) => render({ heading }),
  setPitch: (pitch: number) => render({ pitch }),
})

const orbitPitch = () => stores.viewport.getState().viewports[0].cameraState.orbitPitch

beforeEach(() => {
  heights.length = 0
  Object.assign(ground, FIELD)
  controller.enableCollisionDetection = true
  stores.viewport.getState().viewports = []
  Object.assign(stores.airport.getState(), { currentAirport: KSFO })
  flight = null
  shownId = 'main'
  vi.clearAllMocks()
  lookTowards(118, -10)
  hookRenderer.setRender(() => render())
})

afterEach(() => hookRenderer.reset())

describe('while the globe loads its tiles again', () => {
  it('keeps the orbit camera and its pitch where they were', () => {
    render({ viewMode: '3d', followMode: 'orbit', followingCallsign: 'UAL3', orbitDistance: 500, orbitHeading: 315, orbitPitch: 15, heading: 0, pitch: -15, followZoom: 1 })
    const before = frame(FIELD)

    const during = [NO_TILE, COARSE, COARSE].map(frame)
    const after = frame(FIELD)

    for (const height of [...during, after]) expect(height).toBeCloseTo(before, 2)
    expect(orbitPitch()).toBe(15)
  })

  it('does not lift the tower camera onto a coarse tile when it is refreshed', () => {
    render({ viewMode: '3d', followMode: 'tower', followingCallsign: null, heading: 118, pitch: -10, fov: 60, cameraVersion: 0 })
    expect(heights.at(-1)).toBeCloseTo(TOWER.height, 2)

    Object.assign(ground, COARSE)
    render({ cameraVersion: 1 })

    expect(heights.at(-1)).toBeCloseTo(TOWER.height, 2)
  })

  it('rests the tower camera a minimum height above the ground and keeps it there through a reload', () => {
    render({
      viewMode: '3d',
      followMode: 'tower',
      followingCallsign: null,
      heading: 118,
      pitch: -10,
      fov: 60,
      positionOffsetZ: BELOW_GROUND,
      cameraVersion: 0,
    })
    const resting = FIELD.height + CAMERA_MIN_AGL
    expect(heights.at(-1)).toBeCloseTo(resting, 2)

    Object.assign(ground, NO_TILE)
    render({ cameraVersion: 1 })
    expect(heights.at(-1)).toBeCloseTo(resting, 2)

    Object.assign(ground, COARSE)
    render({ cameraVersion: 2 })
    expect(heights.at(-1)).toBeCloseTo(resting, 2)
  })

  it('places the tower camera again once the fine ground arrives, exactly once', () => {
    Object.assign(ground, NO_TILE)
    render({
      viewMode: '3d',
      followMode: 'tower',
      followingCallsign: null,
      heading: 118,
      pitch: -10,
      fov: 60,
      positionOffsetZ: BELOW_GROUND,
      cameraVersion: 0,
    })
    expect(heights).toHaveLength(1)
    expect(heights[0]).toBeCloseTo(TOWER.height + BELOW_GROUND, 2)

    const placed = frame(FIELD)

    expect(heights).toHaveLength(2)
    expect(placed).toBeCloseTo(FIELD.height + CAMERA_MIN_AGL, 2)

    frame(FIELD)
    frame(FIELD)
    expect(heights).toHaveLength(2)
  })

  it('holds the tower-follow camera height through a reload', () => {
    render({
      viewMode: '3d',
      followMode: 'orbit',
      followingCallsign: 'UAL3',
      orbitDistance: 500,
      orbitHeading: 315,
      orbitPitch: 15,
      heading: 0,
      pitch: -15,
      followZoom: 1,
    })
    render({
      viewMode: '3d',
      followMode: 'tower',
      followingCallsign: 'UAL3',
      heading: 118,
      pitch: -10,
      fov: 60,
      positionOffsetX: 0,
      positionOffsetY: 0,
      positionOffsetZ: BELOW_GROUND,
      followZoom: 1,
    })
    const resting = frame(FIELD)
    expect(resting).toBeCloseTo(FIELD.height + CAMERA_MIN_AGL, 2)

    const during = [NO_TILE, COARSE, COARSE, FIELD].map(frame)

    for (const height of during) expect(height).toBeCloseTo(resting, 2)
  })

  it('holds an orbit camera clamped by the terrain height and its pitch through a reload', () => {
    render({
      viewMode: '3d',
      followMode: 'orbit',
      followingCallsign: 'UAL3',
      orbitDistance: 500,
      orbitHeading: 315,
      orbitPitch: 5.6,
      heading: 0,
      pitch: -15,
      followZoom: 1,
    })
    const before = frame(HIGH_GROUND)
    const pitchedHeight =
      (aircraft.get('UAL3')?.interpolatedAltitude ?? 0) + 500 * Math.sin((5.6 * Math.PI) / 180)
    expect(before).toBeCloseTo(HIGH_GROUND.height + CAMERA_MIN_AGL, 2)
    expect(before).toBeGreaterThan(pitchedHeight)
    const storedPitch = orbitPitch()

    const during = [NO_TILE, COARSE, COARSE, HIGH_GROUND].map(frame)

    for (const height of during) expect(height).toBeCloseTo(before, 2)
    expect(orbitPitch()).toBe(storedPitch)
  })

  it('does not place the camera again when the ground arrives after leaving the 3D tower view', () => {
    Object.assign(ground, NO_TILE)
    render({
      viewMode: '3d',
      followMode: 'tower',
      followingCallsign: null,
      heading: 118,
      pitch: -10,
      fov: 60,
      positionOffsetZ: BELOW_GROUND,
    })
    expect(heights).toHaveLength(1)

    render({ viewMode: 'topdown' })
    const placed = heights.length
    const topdownHeight = heights.at(-1)

    frame(FIELD)

    expect(heights).toHaveLength(placed)
    expect(heights.at(-1)).toBe(topdownHeight)
  })
})

describe('when the ground reloads around a camera flight', () => {
  const cameraFlights = [
    { name: 'to another airport', kind: 'airport', takeOff: flyToAnotherAirport },
    { name: 'back from a followed aircraft', kind: 'followEnd', takeOff: flyBackFromFollowedAircraft },
  ]

  it.each(cameraFlights)('tells the store which flight the one $name is', ({ kind, takeOff }) => {
    takeOff()

    expect(flights.beginMainFlight).toHaveBeenLastCalledWith(kind)
  })

  it.each(cameraFlights)('places the tower camera once after the flight $name lands', ({ takeOff }) => {
    const { complete } = takeOff()
    const placements = heights.length

    reloadGround()
    complete()

    expectPlacedOnceAfter(placements)
  })

  it.each(cameraFlights)('adds no placement after a flight $name that no reload overtook', ({ takeOff }) => {
    const { complete } = takeOff()
    const placements = heights.length

    lookTowards(160, -30)
    frame(FIELD)
    render()
    complete()

    expectNotPlacedAfter(placements)
  })

  it('places the tower camera once after the flight is cancelled', () => {
    const { cancel } = flyToAnotherAirport()
    const placements = heights.length

    reloadGround()
    cancel()

    expectPlacedOnceAfter(placements)
  })

  it('keeps the dropped placement through the frame in which the start of a tower follow lands', async () => {
    render({ ...TOWER_VIEW, ...TOWARDS_UAL3 })
    lookTowards(TOWARDS_UAL3.heading, TOWARDS_UAL3.pitch)
    render({ followingCallsign: 'UAL3', followZoom: 1 })
    const { complete } = currentFlight()
    render({ followingCallsign: null })
    reloadGround()
    const placements = heights.length

    // React runs the effects of a render caused in this frame before the microtasks queued in it
    complete()
    frame(FIELD)
    expect(heights).toHaveLength(placements)

    await Promise.resolve()
    expectPlacedOnceAfter(placements)
  })

  it('places the tower camera once with the zoom chosen during the flight', () => {
    const { complete } = flyToAnotherAirport()
    const placements = heights.length

    render({ fov: 30 })
    complete()

    expectPlacedOnceAfter(placements)
    expect((viewer.camera.frustum as Cesium.PerspectiveFrustum).fov).toBeCloseTo(Cesium.Math.toRadians(30), 6)
  })

  it('places the tower camera once at the position chosen during the flight', () => {
    const { complete } = flyToAnotherAirport()
    const placements = heights.length

    render({ positionOffsetZ: 50 })
    complete()

    expectPlacedOnceAt(TOWER.height + 50, placements)
  })

  it('leaves the camera to the follow when an aircraft was followed during the flight', () => {
    const { complete } = flyToAnotherAirport()

    reloadGround()
    render({ followingCallsign: 'UAL3' })
    flight = null
    complete()
    const [first, second] = [frame(FIELD), frame(FIELD)]

    expect(flight).toBeNull()
    expect(second).toBe(first)
  })

  it('waits for the fine ground when the flight lands on coarse tiles', () => {
    const { complete } = flyToAnotherAirport()
    const placements = heights.length

    reloadGround()
    Object.assign(ground, COARSE)
    complete()
    frame(COARSE)
    frame(COARSE)

    expectPlacedOnceAfter(placements)
  })

  it('places the tower camera once when the top-down view was chosen and left again during the flight', () => {
    const { complete } = flyToAnotherAirport()
    const placements = heights.length

    reloadGround()
    render({ viewMode: 'topdown' })
    render({ viewMode: '3d' })
    complete()

    expectPlacedOnceAfter(placements)
  })

  it('does not place the camera when the top-down view was chosen during the flight and kept', () => {
    const { complete } = flyToAnotherAirport()
    const placements = heights.length

    reloadGround()
    render({ viewMode: 'topdown' })
    complete()

    expectNotPlacedAfter(placements)
  })
})

describe('after an orbited aircraft is no longer followed', () => {
  function stopOrbitingOverMissingTiles(): void {
    render({
      ...TOWER_VIEW,
      followMode: 'orbit',
      followingCallsign: 'UAL3',
      orbitDistance: 500,
      orbitHeading: 315,
      orbitPitch: 15,
      followZoom: 1,
    })
    Object.assign(ground, NO_TILE)
    render({ followingCallsign: null })
  }

  it('places the tower camera once when the ground arrives', () => {
    stopOrbitingOverMissingTiles()

    expectPlacedOnceAfter(heights.length)
  })

  it('does not place the camera when the top-down view was chosen before the ground arrived', () => {
    stopOrbitingOverMissingTiles()
    render({ viewMode: 'topdown' })

    expectNotPlacedAfter(heights.length)
  })
})

it('switches off the lift Cesium gives a camera below the terrain', () => {
  render({ viewMode: '3d', followMode: 'tower', followingCallsign: null, heading: 118, pitch: -10, fov: 60 })

  expect(controller.enableCollisionDetection).toBe(false)
})

describe('where a camera flight ends', () => {
  const shown = () => stores.viewport.getState().viewports[0].cameraState
  /** Draws frames in which the flying camera stands this far off, so the store holds its heading and pitch */
  const flyAt = (headingDegrees: number, pitchDegrees: number) => {
    lookTowards(headingDegrees, pitchDegrees)
    frame(FIELD)
  }

  it.each([
    { name: 'to another airport', takeOff: flyToAnotherAirport, target: { heading: 118, pitch: -10 } },
    { name: 'back from a followed aircraft', takeOff: flyBackFromFollowedAircraft, target: { heading: 200, pitch: -10 } },
    {
      name: 'to another airport, top-down',
      takeOff: () => {
        render({ ...TOWER_VIEW, viewMode: 'topdown', pitch: -90 })
        selectAirport(KOAK)
        return currentFlight()
      },
      target: { heading: 118, pitch: -90 },
    },
  ])('holds the exact target of the flight $name, then lands it', ({ takeOff, target }) => {
    const { complete } = takeOff()
    expect(flights.beginMainFlight).toHaveBeenCalledTimes(1)
    flyAt(target.heading - 0.9, target.pitch + 0.9)
    flyAt(target.heading - 0.4, target.pitch + 0.4)

    complete()

    expect(shown()).toMatchObject(target)
    expect(flights.landMainFlight).toHaveReturnedWith(target.heading)
    expect(flights.cancelMainFlight).not.toHaveBeenCalled()
  })

  it('asks the store about each frame and the landing before it writes over the view', () => {
    const { complete } = flyToAnotherAirport()
    const before = shown().heading

    flyAt(100, -12)

    expect(flights.checkMainFlight).toHaveBeenLastCalledWith({ heading: expect.closeTo(100), pitch: expect.closeTo(-12) })
    expect(flights.checkMainFlight).toHaveLastReturnedWith(before)
    const flying = shown().heading
    flyAt(100.2, -12)
    expect(flights.checkMainFlight).toHaveBeenLastCalledWith({})

    complete()

    expect(flights.checkMainFlight).toHaveBeenLastCalledWith({})
    expect(flights.checkMainFlight).toHaveLastReturnedWith(flying)
  })

  it('drops the flight that is cancelled', () => {
    const { cancel } = flyToAnotherAirport()

    cancel()

    expect(flights.cancelMainFlight).toHaveBeenCalledTimes(1)
    expect(flights.landMainFlight).not.toHaveBeenCalled()
  })

  it('writes no target over a view that left the 3D view during the flight', () => {
    const { complete } = flyToAnotherAirport()
    render({ viewMode: 'topdown', heading: 33, pitch: -90 })

    complete()

    expect(shown()).toMatchObject({ heading: 33, pitch: -90 })
  })

  it('writes no target over the view of an airport picked during the flight', () => {
    const { complete } = flyToAnotherAirport()
    selectAirport(KSFO)
    render({ heading: 33 })

    complete()

    expect(shown().heading).toBe(33)
  })

  it("tells the store nothing of an inset's flight", () => {
    shownId = 'inset-1'
    const { complete } = flyToAnotherAirport()
    flyAt(117.6, -9.6)

    complete()

    expect(shown()).toMatchObject({ heading: 118, pitch: -10 })
    expect(flights.beginMainFlight).not.toHaveBeenCalled()
    expect(flights.landMainFlight).not.toHaveBeenCalled()
    expect(flights.checkMainFlight).not.toHaveBeenCalled()
  })
})
