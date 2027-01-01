import * as Cesium from 'cesium'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AIRPORT_FLYTO_DURATION,
  CAMERA_MIN_AGL,
  GLOBE_ARRIVAL_LOOK_DOWN_HEIGHT,
  GLOBE_VIEW_HEIGHT,
} from '@/constants/camera'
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
    airport: create({
      currentAirport: { icao: 'KSFO', elevation: 13 } as { icao: string; elevation: number } | null,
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

type FlightEnds = { complete: () => void; cancel: () => void; duration: number }
type Aim = {
  destination: Cesium.Cartesian3
  orientation: { heading: number; pitch: number }
  pitchAdjustHeight?: number
}
/** What the camera was last sent to look at, by a flight or at once */
let aimed: Aim | null = null
let flight: FlightEnds | null = null
/** Where the camera looks while a flight turns it, in radians */
const look = { heading: 0, pitch: 0 }

/** Where the camera stands, high up while it flies or rests on the globe */
const flown = Cesium.Cartographic.fromDegrees(TOWER.longitude, TOWER.latitude, TOWER.height)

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
      setView: (aim: Aim) => {
        aimed = aim
        heights.push(Cesium.Cartographic.fromCartesian(aim.destination).height)
      },
      // As Cesium does: a new flight cancels the one under way, and setView leaves it running
      flyTo: (options: FlightEnds & Aim) => {
        viewer.camera.cancelFlight()
        flight = options
        aimed = options
      },
      cancelFlight: () => {
        const ended = flight
        flight = null
        ended?.cancel()
      },
      positionCartographic: flown,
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
  Object.assign(stores.airport.getState(), { currentAirport, placeAtOnce: false })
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
  Object.assign(stores.airport.getState(), { currentAirport: KSFO, placeAtOnce: true })
  flight = null
  aimed = null
  flown.height = TOWER.height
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

  it('leaves the top-down view that was chosen during the flight where it is once the ground arrives', () => {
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

describe('an airport picked while the camera flies', () => {
  const KMRY = { icao: 'KMRY', elevation: 257 }
  const SAVED = { heading: 226, pitch: -31 }

  /** Picks an airport as the stores do: its saved view is in the store before the hook renders */
  function pick(currentAirport: typeof KSFO | null, view: object = {}): void {
    Object.assign(stores.airport.getState(), { currentAirport, placeAtOnce: false })
    render(view)
  }

  /** The camera stands at KSFO's tower, where the page opened */
  function standAtTower(view: object = {}): void {
    render({ ...TOWER_VIEW, positionOffsetZ: 0, ...view })
  }

  /** The flight under way, if any, flies one frame and lands */
  function arrive(): void {
    frame(FIELD)
    const landing = flight
    flight = null
    landing?.complete()
    frame(FIELD)
  }

  function lastAim() {
    if (!aimed) throw new Error('the camera was sent nowhere')
    return {
      height: Cesium.Cartographic.fromCartesian(aimed.destination).height,
      heading: Cesium.Math.toDegrees(aimed.orientation.heading),
      pitch: Cesium.Math.toDegrees(aimed.orientation.pitch),
    }
  }

  const atTower = ({ heading, pitch }: typeof SAVED) => ({
    height: expect.closeTo(TOWER.height, 1),
    heading: expect.closeTo(heading, 6),
    pitch: expect.closeTo(pitch, 6),
  })

  const shown = () => stores.viewport.getState().viewports[0].cameraState

  it.each<[string, () => void, [number, number]]>([
    ['early on the way out to the globe', () => pick(null), [40, -70]],
    ['late on the way out to the globe', () => pick(null), [0, -89.9]],
    ['on the way to another airport', () => pick(KOAK), [40, -70]],
  ])('is where the camera ends, in its saved view: %s', (_name, takeOff, [heading, pitch]) => {
    standAtTower()
    takeOff()
    lookTowards(heading, pitch)
    frame(FIELD)

    pick(KMRY, SAVED)
    expect(currentFlight().duration).toBe(AIRPORT_FLYTO_DURATION)
    arrive()

    expect(lastAim()).toEqual(atTower(SAVED))
    expect(shown()).toMatchObject(SAVED)
  })

  it('is flown to when it is the one just left', () => {
    standAtTower()
    pick(null)
    lookTowards(40, -70)
    frame(FIELD)

    pick(KSFO, SAVED)
    expect(currentFlight().duration).toBe(AIRPORT_FLYTO_DURATION)
    arrive()

    expect(lastAim()).toEqual(atTower(SAVED))
  })

  it('gives way to the next one picked before the landing', () => {
    standAtTower()
    pick(null)
    pick(KOAK, { heading: 10, pitch: -3 })
    frame(FIELD)
    pick(KMRY, SAVED)
    arrive()

    expect(lastAim()).toEqual(atTower(SAVED))
    expect(shown()).toMatchObject(SAVED)
  })

  it('ends the flight before its own starts, and the one left behind never lands', () => {
    standAtTower()
    pick(KOAK)
    pick(KMRY, SAVED)
    arrive()

    const [, second] = flights.beginMainFlight.mock.invocationCallOrder
    expect(flights.beginMainFlight).toHaveBeenCalledTimes(2)
    expect(flights.cancelMainFlight).toHaveBeenCalledTimes(1)
    expect(flights.cancelMainFlight.mock.invocationCallOrder[0]).toBeLessThan(second)
    expect(flights.landMainFlight).toHaveBeenCalledTimes(1)
  })

  it('takes no heading of a follow that was starting', () => {
    standAtTower()
    render({ followingCallsign: 'UAL3', followZoom: 1 })
    pick(KMRY, { ...SAVED, followingCallsign: null })
    expect(currentFlight().duration).toBe(AIRPORT_FLYTO_DURATION)
    arrive()
    expect(shown()).toMatchObject(SAVED)
  })

  it('cuts short the flight back from a followed aircraft', () => {
    standAtTower({ followMode: 'orbit', followingCallsign: 'UAL3' })
    render({ followingCallsign: null, heading: 200 })
    pick(KMRY, SAVED)
    expect(currentFlight().duration).toBe(AIRPORT_FLYTO_DURATION)
    arrive()
    expect(lastAim()).toEqual(atTower(SAVED))
  })

  it('takes the long flight when the follow ends with the pick', () => {
    standAtTower({ followMode: 'orbit', followingCallsign: 'UAL3' })
    pick(KMRY, { ...SAVED, followingCallsign: null })
    expect(currentFlight().duration).toBe(AIRPORT_FLYTO_DURATION)
    expect(flights.beginMainFlight).toHaveBeenLastCalledWith('airport')
  })

  it('leaves for the globe when the airport is left on the way to it', () => {
    standAtTower()
    pick(KOAK)
    pick(null)
    arrive()
    expect(lastAim().height).toBeCloseTo(GLOBE_VIEW_HEIGHT, -2)
    expect(flights.landMainFlight).not.toHaveBeenCalled()
  })

  it('shows a top-down view chosen on the way', () => {
    // What the store keeps of the view at a take-off, which withFlightWritten reads
    Object.assign(stores.viewport.getState(), {
      openedLook: { viewMode: '3d', heading: 118, pitch: -10 },
      flownView: null,
    })
    standAtTower()
    pick(KOAK)
    render({ viewMode: 'topdown', heading: 33, pitch: -90, topdownAltitude: 5000 })
    arrive()
    render()
    expect(lastAim()).toMatchObject({ heading: expect.closeTo(33, 6), pitch: expect.closeTo(-90, 6) })
  })

  it('is where an inset ends too, which tells the store of no flight', () => {
    shownId = 'inset-1'
    standAtTower()
    pick(KOAK)
    pick(KMRY, SAVED)
    arrive()
    expect(lastAim()).toEqual(atTower(SAVED))
    expect(flights.beginMainFlight).not.toHaveBeenCalled()
    expect(flights.cancelMainFlight).not.toHaveBeenCalled()
  })

  describe('from the globe', () => {
    /** The camera has flown out to the globe and rests there */
    function restOnGlobe(): void {
      standAtTower()
      pick(null)
      arrive()
      flown.height = GLOBE_VIEW_HEIGHT
      vi.clearAllMocks()
      heights.length = 0
    }

    it.each([
      { name: '3D', view: { viewMode: '3d', ...SAVED } },
      { name: 'top-down', view: { viewMode: 'topdown', heading: 33, pitch: -90, topdownAltitude: 5000 } },
    ])('is flown to, in the $name view', ({ view }) => {
      restOnGlobe()

      pick(KMRY, view)

      expect(currentFlight().duration).toBe(AIRPORT_FLYTO_DURATION)
      expect(flights.beginMainFlight).toHaveBeenCalledWith('airport')
      expect(heights).toHaveLength(0)
      expect(lastAim()).toMatchObject({
        heading: expect.closeTo(view.heading, 6),
        pitch: expect.closeTo(view.pitch, 6),
      })
    })

    it.each<[string, () => void]>([
      ['from rest', restOnGlobe],
      [
        'on the way out',
        () => {
          standAtTower()
          pick(null)
          flown.height = 3_000_000
        },
      ],
      [
        'high up on the way to another airport',
        () => {
          standAtTower()
          pick(KOAK)
          flown.height = 3_000_000
        },
      ],
    ])('is flown to with the Earth kept in view: %s', (_name, leave) => {
      leave()
      pick(KMRY, SAVED)
      expect(aimed?.pitchAdjustHeight).toBe(GLOBE_ARRIVAL_LOOK_DOWN_HEIGHT)
    })

    it('turns evenly on the way from a tower, and when it is picked just after the airport was left', () => {
      standAtTower()
      pick(null)
      pick(KMRY, SAVED)
      expect(aimed?.pitchAdjustHeight).toBeUndefined()
      arrive()
      pick(KOAK)
      expect(currentFlight().duration).toBe(AIRPORT_FLYTO_DURATION)
      expect(aimed?.pitchAdjustHeight).toBeUndefined()
    })

    it('is flown to as the first one of a page that opened without an airport', () => {
      Object.assign(stores.airport.getState(), { currentAirport: null, placeAtOnce: false })
      standAtTower()
      pick(KMRY, SAVED)
      expect(currentFlight().duration).toBe(AIRPORT_FLYTO_DURATION)
    })

    it('is shown at once when the page opens with it', () => {
      standAtTower()
      expect(flight).toBeNull()
      expect(heights).toHaveLength(1)
    })

    it('is shown at once as the first one of an inset', () => {
      shownId = 'inset-1'
      Object.assign(stores.airport.getState(), { currentAirport: null, placeAtOnce: false })
      standAtTower()
      pick(KMRY, SAVED)
      expect(flight).toBeNull()
      expect(lastAim()).toEqual(atTower(SAVED))
    })
  })

  describe('with another zoom', () => {
    let now = 0
    const clock = vi.spyOn(Date, 'now')
    beforeEach(() => {
      now = 1_000_000
      clock.mockImplementation(() => now)
    })
    afterAll(() => clock.mockRestore())

    /** The field of view a frame is drawn with, this long after the one before */
    function fovAfter(seconds: number): number {
      now += seconds * 1000
      frame(FIELD)
      return shownFov()
    }
    const shownFov = () => Cesium.Math.toDegrees((viewer.camera.frustum as Cesium.PerspectiveFrustum).fov as number)

    /** KSFO, seen with a field of view of 10 degrees, was left for the globe */
    function leaveZoomedIn(): void {
      standAtTower({ fov: 10 })
      pick(null)
      arrive()
    }

    it.each([
      { name: '3D', view: { ...SAVED, fov: 50 }, halfway: 30, end: 50 },
      { name: 'top-down', view: { viewMode: 'topdown', pitch: -90, topdownAltitude: 5000, fov: 20 }, halfway: 35, end: 60 },
    ])('opens it step by step on the way from the globe, in the $name view', ({ view, halfway, end }) => {
      leaveZoomedIn()
      pick(KMRY, view)

      expect(fovAfter(0)).toBeCloseTo(10, 6)
      expect(fovAfter(2.5)).toBeCloseTo(halfway, 6)
      expect(fovAfter(2.5)).toBeCloseTo(end, 6)
      arrive()
      expect(shownFov()).toBeCloseTo(end, 6)
    })

    it('goes on from the one of the moment when another airport is picked', () => {
      leaveZoomedIn()
      pick(KMRY, { ...SAVED, fov: 50 })
      expect(fovAfter(2.5)).toBeCloseTo(30, 6)

      pick(KOAK, { fov: 20 })

      expect(fovAfter(0)).toBeCloseTo(30, 6)
      expect(fovAfter(2.5)).toBeCloseTo(25, 6)
      arrive()
      expect(shownFov()).toBeCloseTo(20, 6)
    })

    it('stays at the one of the moment when the airport is left on the way', () => {
      leaveZoomedIn()
      pick(KMRY, { ...SAVED, fov: 50 })
      expect(fovAfter(2.5)).toBeCloseTo(30, 6)

      pick(null)

      expect(fovAfter(1)).toBeCloseTo(30, 6)
    })

    it('takes it at the landing between two airports', () => {
      standAtTower({ fov: 10 })
      pick(KOAK, { fov: 50 })
      expect(fovAfter(2.5)).toBeCloseTo(10, 6)
      arrive()
      expect(shownFov()).toBeCloseTo(50, 6)
    })
  })
})
