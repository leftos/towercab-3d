import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'

const SCENERY_CAMERA = { lat: 37.6, lon: -122.3, height: 60, heading: 90 }
const NEW_CAMERA = { lat: 37.61, lon: -122.31, height: 72.7, heading: 180 }

const { getDefaultCamera, getScenery, hasDefaultCameraInCab } = vi.hoisted(() => ({
  getDefaultCamera: vi.fn(),
  getScenery: vi.fn(),
  hasDefaultCameraInCab: vi.fn(),
}))
vi.mock('../src/renderer/services/ModService', () => ({
  modService: {
    getDefaultCamera,
    hasDefaultCameraInCab,
    getScenery,
    get3dPosition: () => undefined,
    get2dPosition: () => undefined,
  },
}))
vi.mock('../src/renderer/hooks/useRemoteObservations', () => ({ requestRemoteAirportChange: () => {} }))

import { useAirportStore } from '../src/renderer/stores/airportStore'
import { useViewportStore } from '../src/renderer/stores/viewportStore'
import { type Airport, getEstimatedTowerHeight } from '../src/renderer/types/airport'
import type { ViewportCameraState } from '../src/renderer/types'
import { FOV_DEFAULT, PITCH_DEFAULT } from '../src/renderer/constants'
import { getTowerPosition } from '../src/renderer/utils/towerHeight'

const KSFO: Airport = {
  icao: 'KSFO',
  iata: 'SFO',
  name: 'San Francisco',
  city: '',
  state: '',
  country: 'US',
  elevation: 13,
  lat: 37.62,
  lon: -122.38,
  tz: '',
}
const OFFSETS = { positionOffsetX: 10, positionOffsetY: -20, positionOffsetZ: 5 }
const NO_OFFSETS = { positionOffsetX: 0, positionOffsetY: 0, positionOffsetZ: 0 }

function eye() {
  const { customTowerPosition, customHeading, towerHeight } = useAirportStore.getState()
  return { customTowerPosition, customHeading, towerHeight }
}

/** Puts KSFO on screen at the old eye, with one view whose camera was moved and turned; gives that camera. */
function showKsfo(camera: Partial<ViewportCameraState> = {}): ViewportCameraState {
  useAirportStore.setState({
    airports: new Map([['KSFO', KSFO]]),
    currentAirport: KSFO,
    customTowerPosition: SCENERY_CAMERA,
    customHeading: 90,
    towerHeight: 60,
  })
  useViewportStore.getState().setCurrentAirport('KSFO')
  const [main] = useViewportStore.getState().viewports
  const moved = { viewMode: '3d' as const, savedMode3dState: undefined, heading: 123, pitch: -7, fov: 33, ...OFFSETS }
  const cameraState = { ...main.cameraState, ...moved, ...camera }
  useViewportStore.setState({ viewports: [{ ...main, cameraState }], activeViewportId: main.id })
  return cameraState
}

function shownCamera(): ViewportCameraState {
  return useViewportStore.getState().viewports[0].cameraState
}

beforeEach(() => {
  getDefaultCamera.mockReset().mockReturnValue(SCENERY_CAMERA)
  getScenery.mockReset().mockReturnValue({})
  hasDefaultCameraInCab.mockReset().mockReturnValue(true)
  useViewportStore.getState().cancelMainFlight?.()
})

describe('viewportStore.resetToAppDefault', () => {
  it('uses the default camera of the airport scenery', () => {
    useViewportStore.getState().setCurrentAirport('KSFO')

    useViewportStore.getState().resetToAppDefault()

    const airport = useAirportStore.getState()
    expect(airport.customTowerPosition).toEqual(SCENERY_CAMERA)
    expect(airport.customHeading).toBe(90)
    expect(airport.towerHeight).toBe(60)
    const { viewports, activeViewportId } = useViewportStore.getState()
    expect(viewports.find((viewport) => viewport.id === activeViewportId)?.cameraState.heading).toBe(90)
  })

  it('reset clears an eye that nothing defines', () => {
    showKsfo()
    getDefaultCamera.mockReturnValue(null)

    useViewportStore.getState().resetToAppDefault()

    expect(eye()).toEqual({
      customTowerPosition: null,
      customHeading: null,
      towerHeight: getEstimatedTowerHeight(KSFO),
    })
  })

  it('keeps the tower height of an airport the page has no data for, as an inset has none', () => {
    showKsfo()
    useAirportStore.setState({ airports: new Map() })
    getDefaultCamera.mockReturnValue(null)

    useViewportStore.getState().resetToAppDefault()

    expect(eye()).toEqual({ customTowerPosition: null, customHeading: null, towerHeight: 60 })
  })
})

describe('the eye of a camera with a height above ground', () => {
  const GROUND = { icao: 'KSFO', height: -20 }
  const CAMERA = { ...SCENERY_CAMERA, heightAboveGround: 63 }

  /** The eye's height above the ellipsoid. */
  function eyeHeight(): number {
    const { towerHeight, customTowerPosition } = useAirportStore.getState()
    expect(towerHeight).toBe(customTowerPosition?.height)
    return getTowerPosition(KSFO, towerHeight, customTowerPosition ?? undefined).height
  }

  /** Puts KSFO on screen with a moved view, its eye standing on the sampled ground. */
  function standOnGround(): ViewportCameraState {
    getDefaultCamera.mockReturnValue(CAMERA)
    getScenery.mockReturnValue({ groundPlace: { lat: 37.6, lon: -122.3 }, models: [{ isTower: true }] })
    const camera = showKsfo()
    useAirportStore.setState({ customTowerPosition: CAMERA })
    useAirportStore.getState().setTowerGround(GROUND)
    expect(eyeHeight()).toBeCloseTo(GROUND.height + 63, 6)
    return camera
  }

  beforeEach(() => {
    useAirportStore.setState({ towerGround: null })
  })

  it('stays on the ground after a reset to the default', () => {
    standOnGround()

    useViewportStore.getState().resetToAppDefault()

    expect(eyeHeight()).toBeCloseTo(GROUND.height + 63, 6)
    expect(shownCamera()).toMatchObject(NO_OFFSETS)
  })

  it('moves and drops the offsets when an update changes only the height above ground', () => {
    const before = standOnGround()
    getDefaultCamera.mockReturnValue({ ...CAMERA, heightAboveGround: 70 })

    useAirportStore.getState().followDefaultCamera('KSFO', { turnIfUnmoved: false })

    expect(eyeHeight()).toBeCloseTo(GROUND.height + 70, 6)
    expect(shownCamera()).toEqual({ ...before, ...NO_OFFSETS })
  })

  it.each([
    ['latitude', { lat: 37.601 }],
    ['longitude', { lon: -122.301 }],
    ['height', { height: 61 }],
  ])('drops the offsets when an update changes the %s of the camera', (_name, change) => {
    const before = standOnGround()
    getDefaultCamera.mockReturnValue({ ...CAMERA, ...change })

    useAirportStore.getState().followDefaultCamera('KSFO', { turnIfUnmoved: false })

    expect(eyeHeight()).toBeCloseTo(GROUND.height + 63, 6)
    expect(shownCamera()).toEqual({ ...before, ...NO_OFFSETS })
  })

  it('takes the new height above ground of an update that comes before the ground is known', () => {
    getDefaultCamera.mockReturnValue({ ...CAMERA, heightAboveGround: 70 })
    showKsfo()
    useAirportStore.setState({ customTowerPosition: CAMERA })

    useAirportStore.getState().followDefaultCamera('KSFO', { turnIfUnmoved: false })
    expect(eye().towerHeight).toBe(60)
    useAirportStore.getState().setTowerGround(GROUND)

    expect(eyeHeight()).toBeCloseTo(GROUND.height + 70, 6)
  })

  it('stays where it is when an update changes a model file and nothing about the camera', () => {
    const before = standOnGround()
    const eyeBefore = eye()
    getDefaultCamera.mockReturnValue({ ...CAMERA })
    getScenery.mockReturnValue({ groundPlace: { lat: 37.6, lon: -122.3 }, models: [{ isTower: true, modelUrl: 'new.glb' }] })

    useAirportStore.getState().followDefaultCamera('KSFO', { turnIfUnmoved: false })

    expect(eye()).toEqual(eyeBefore)
    expect(shownCamera()).toBe(before)
  })

  it('stands at its height over the field when the scenery has no tower model', () => {
    standOnGround()
    getScenery.mockReturnValue({ groundPlace: null, models: [] })

    useViewportStore.getState().resetToAppDefault()

    expect(eye().towerHeight).toBe(60)
  })

  it('returns to the bundled eye when the scenery is removed', () => {
    standOnGround()
    const bundled = { lat: 37.62, lon: -122.38, height: 50, heading: 10 }
    getDefaultCamera.mockReturnValue(bundled)
    getScenery.mockReturnValue(null)

    useAirportStore.getState().followDefaultCamera('KSFO', { turnIfUnmoved: false })

    expect(eye()).toEqual({ customTowerPosition: bundled, customHeading: 10, towerHeight: 50 })
  })

  it('forgets the ground when the airport is left', () => {
    standOnGround()
    vi.stubGlobal('window', { __TAURI_INTERNALS__: {} })
    onTestFinished(() => {
      vi.unstubAllGlobals()
    })

    useAirportStore.getState().deselectAirport()

    expect(useAirportStore.getState().towerGround).toBeNull()
  })
})

describe('airportStore.followDefaultCamera', () => {
  it('the view moves to the new eye and keeps heading, pitch and zoom', () => {
    const before = showKsfo()
    getDefaultCamera.mockReturnValue(NEW_CAMERA)

    useAirportStore.getState().followDefaultCamera('ksfo', { turnIfUnmoved: false })

    expect(eye()).toEqual({ customTowerPosition: NEW_CAMERA, customHeading: 180, towerHeight: 72.7 })
    expect(shownCamera()).toEqual({ ...before, ...NO_OFFSETS })
  })

  it('removal at the shown airport clears its camera', () => {
    const before = showKsfo()
    getDefaultCamera.mockReturnValue(null)

    useAirportStore.getState().followDefaultCamera('KSFO', { turnIfUnmoved: false })

    expect(eye()).toEqual({
      customTowerPosition: null,
      customHeading: null,
      towerHeight: getEstimatedTowerHeight(KSFO),
    })
    expect(shownCamera()).toEqual({ ...before, ...NO_OFFSETS })
  })

  it('a change at another airport moves nothing, nor does one with no airport on screen', () => {
    const before = showKsfo()
    const eyeBefore = eye()
    getDefaultCamera.mockReturnValue(NEW_CAMERA)

    useAirportStore.getState().followDefaultCamera('KLAX', { turnIfUnmoved: false })
    useAirportStore.setState({ currentAirport: null })
    useAirportStore.getState().followDefaultCamera('KSFO', { turnIfUnmoved: false })

    expect(eye()).toEqual(eyeBefore)
    expect(shownCamera()).toBe(before)
  })

  it('an unchanged eye moves nothing', () => {
    const before = showKsfo()
    const eyeBefore = eye()
    getDefaultCamera.mockReturnValue({ ...SCENERY_CAMERA })

    useAirportStore.getState().followDefaultCamera('KSFO', { turnIfUnmoved: false })

    expect(eye()).toEqual(eyeBefore)
    expect(shownCamera()).toBe(before)
  })

  it('a new heading at the same place turns no view on screen', () => {
    const before = showKsfo()
    getDefaultCamera.mockReturnValue({ ...SCENERY_CAMERA, heading: 200 })

    useAirportStore.getState().followDefaultCamera('KSFO', { turnIfUnmoved: false })

    expect(eye()).toEqual({ customTowerPosition: SCENERY_CAMERA, customHeading: 200, towerHeight: 60 })
    expect(shownCamera()).toBe(before)
  })

  it('the top-down view stays, and the 3D view behind it stands at the new eye', () => {
    const saved = { heading: 200, pitch: -3, fov: 40, topdownAltitude: 5000 }
    const before = showKsfo({ viewMode: 'topdown', savedMode3dState: { ...saved, ...OFFSETS } })
    getDefaultCamera.mockReturnValue(NEW_CAMERA)

    useAirportStore.getState().followDefaultCamera('KSFO', { turnIfUnmoved: false })

    expect(shownCamera()).toEqual({ ...before, savedMode3dState: { ...saved, ...NO_OFFSETS } })
  })

  it('an inset stays where the user put it', () => {
    showKsfo()
    const [main] = useViewportStore.getState().viewports
    const inset = { ...main, id: 'inset-1' }
    useViewportStore.setState({ viewports: [main, inset] })
    getDefaultCamera.mockReturnValue(NEW_CAMERA)

    useAirportStore.getState().followDefaultCamera('KSFO', { turnIfUnmoved: false })

    expect(shownCamera()).toMatchObject(NO_OFFSETS)
    expect(useViewportStore.getState().viewports[1]).toEqual(inset)
  })

  it('a followed aircraft stays followed', () => {
    const before = showKsfo({ followingCallsign: 'AAL123', followMode: 'orbit', orbitHeading: 45 })
    getDefaultCamera.mockReturnValue(NEW_CAMERA)

    useAirportStore.getState().followDefaultCamera('KSFO', { turnIfUnmoved: false })

    expect(shownCamera()).toEqual({ ...before, ...NO_OFFSETS })
  })
})

const SAVED_3D = { heading: 200, pitch: -3, fov: 40, topdownAltitude: 5000, ...NO_OFFSETS }

/** Selects KSFO at the old eye, restoring a saved view with this camera. */
function selectKsfo(camera: Partial<ViewportCameraState> = {}): void {
  showKsfo({ ...NO_OFFSETS, ...camera })
  const { viewports, activeViewportId } = useViewportStore.getState()
  useViewportStore.setState({ currentAirportIcao: null, airportViewportConfigs: { KSFO: { viewports, activeViewportId } } })
  useViewportStore.getState().setCurrentAirport('KSFO')
}

/** Writes the main view's camera as the user's input does. */
function touch(camera: Partial<ViewportCameraState>): void {
  const [main, ...insets] = useViewportStore.getState().viewports
  useViewportStore.setState({ viewports: [{ ...main, cameraState: { ...main.cameraState, ...camera } }, ...insets] })
}

/** The host's scenery changes: the default camera becomes `camera`, and the views follow. */
function follow(camera: object | null = NEW_CAMERA, turnIfUnmoved = true): void {
  getDefaultCamera.mockReturnValue(camera)
  useAirportStore.getState().followDefaultCamera('KSFO', { turnIfUnmoved })
}

describe('the view turns on a first scenery install', () => {
  it('turns an untouched camera, keeping pitch and zoom', () => {
    selectKsfo()

    follow()

    expect(shownCamera()).toMatchObject({ heading: 180, pitch: -7, fov: 33 })
  })

  it('turns a saved view restored with offsets, and puts it at the eye', () => {
    selectKsfo(OFFSETS)

    follow()

    expect(shownCamera()).toMatchObject({ heading: 180, ...NO_OFFSETS })
  })

  it('keeps the heading the user turned to', () => {
    selectKsfo()
    touch({ heading: 123.5 })

    follow()

    expect(shownCamera().heading).toBe(123.5)
  })

  it.each([{ pitch: -8 }, { fov: 34 }, { positionOffsetZ: 2 }])(
    'keeps the heading when only %j changed, also on a later install',
    (change) => {
      selectKsfo()
      touch(change)

      follow()
      expect(shownCamera().heading).toBe(123)

      follow(null, false)
      follow()
      expect(shownCamera().heading).toBe(123)
    },
  )

  it('turns a camera turned away and back', () => {
    selectKsfo()
    touch({ heading: 10 })
    touch({ heading: 123 })

    follow()

    expect(shownCamera().heading).toBe(180)
  })

  it('compares headings around the circle', () => {
    selectKsfo({ heading: 359.999 })
    touch({ heading: 0.001 })

    follow()

    expect(shownCamera().heading).toBe(180)
  })

  it('keeps the heading of a view following an aircraft', () => {
    selectKsfo()
    touch({ followingCallsign: 'AAL123' })

    follow()

    expect(shownCamera().heading).toBe(123)
  })

  it.each([
    ['untouched', {}],
    ['panned and zoomed', { positionOffsetX: 300, positionOffsetY: 40, topdownAltitude: 900 }],
  ])('turns the 3D view behind a top-down view, %s', (_name, change) => {
    selectKsfo({ viewMode: 'topdown', savedMode3dState: SAVED_3D })
    touch(change)
    const before = shownCamera()

    follow()

    expect(shownCamera()).toEqual({ ...before, savedMode3dState: { ...SAVED_3D, heading: 180 } })
  })

  it('writes nothing to a top-down view without a saved 3D camera', () => {
    selectKsfo({ viewMode: 'topdown' })
    const before = shownCamera()

    follow()

    expect(shownCamera()).toBe(before)
    expect(useAirportStore.getState().customHeading).toBe(180)
  })

  it('turns for a new heading at the same place', () => {
    selectKsfo()

    follow({ ...SCENERY_CAMERA, heading: 180 })

    expect(shownCamera().heading).toBe(180)
  })

  it.each([
    ['a new camera has no heading', { lat: 37.61, lon: -122.31, height: 72.7 }, true],
    ["the eye did not change, as under the user's own scenery", { ...SCENERY_CAMERA }, true],
    ['it is no first install', NEW_CAMERA, false],
  ])('keeps the heading when %s', (_name, camera, turnIfUnmoved) => {
    selectKsfo()

    follow(camera, turnIfUnmoved)

    expect(shownCamera().heading).toBe(123)
  })

  it('turns the main view while an inset is active, leaving the inset', () => {
    selectKsfo()
    const [main] = useViewportStore.getState().viewports
    const inset = { ...main, id: 'inset-1' }
    useViewportStore.setState({ viewports: [main, inset], activeViewportId: inset.id })

    follow()

    expect(shownCamera().heading).toBe(180)
    expect(useViewportStore.getState().viewports[1]).toEqual(inset)
  })

  it.each([
    ['at the eye', NO_OFFSETS],
    ['restored with offsets', OFFSETS],
  ])('turns again on a second install after a removal, %s', (_name, offsets) => {
    selectKsfo(offsets)

    follow({ ...NEW_CAMERA, heading: 270 })
    follow(null, false)
    follow()

    expect(shownCamera().heading).toBe(180)
  })

  it('leaves everything for another airport', () => {
    selectKsfo()
    const before = shownCamera()
    getDefaultCamera.mockReturnValue(NEW_CAMERA)

    useAirportStore.getState().followDefaultCamera('KLAX', { turnIfUnmoved: true })

    expect(shownCamera()).toBe(before)
  })
})

/** A frame of the main view's flight, as the camera hook draws one that writes where the camera looks. */
function flightFrame(written: Partial<ViewportCameraState> = {}): void {
  useViewportStore.getState().checkMainFlight(written)
  touch(written)
}

/** The main view flies from the marked camera, showing the flying heading and pitch in the store. */
function takeOff(): void {
  useViewportStore.getState().beginMainFlight('airport')
  flightFrame({ heading: 80, pitch: -20 })
}

/** The flight's exact target is written, as the camera hook does before it lands the flight. */
function arrive(): void {
  flightFrame({ heading: 123, pitch: -7 })
}

describe('a first scenery install during a flight', () => {
  it('turns the view after the flight, not during it', () => {
    selectKsfo()
    takeOff()

    follow()
    expect(shownCamera().heading).toBe(80)

    arrive()
    useViewportStore.getState().landMainFlight()
    expect(shownCamera().heading).toBe(180)
  })

  it('turns the view after the restore flight of a followed aircraft', () => {
    selectKsfo()
    touch({ followingCallsign: 'AAL123' })
    touch({ followingCallsign: null })
    takeOff()

    follow()
    arrive()
    useViewportStore.getState().landMainFlight()

    expect(shownCamera().heading).toBe(180)
  })

  it('turns nothing when the flight is cancelled', () => {
    selectKsfo()
    takeOff()
    follow()
    arrive()

    useViewportStore.getState().cancelMainFlight()
    useViewportStore.getState().landMainFlight()

    expect(shownCamera().heading).toBe(123)
  })

  it('turns nothing at either airport when another one is picked', () => {
    selectKsfo()
    const { viewports } = useViewportStore.getState()
    const klax = [{ ...viewports[0], cameraState: { ...viewports[0].cameraState, heading: 10 } }]
    useViewportStore.setState({ airportViewportConfigs: { KLAX: { viewports: klax, activeViewportId: klax[0].id } } })
    takeOff()
    follow()
    arrive()

    useViewportStore.getState().setCurrentAirport('KLAX')
    useViewportStore.getState().landMainFlight()
    expect(shownCamera().heading).toBe(10)

    useViewportStore.getState().setCurrentAirport('KSFO')
    expect(shownCamera().heading).toBe(123)
  })
})

describe('what happens during a flight', () => {
  function land(): void {
    arrive()
    useViewportStore.getState().landMainFlight()
  }

  it('turns to the heading of an update that followed the install', () => {
    selectKsfo()
    takeOff()

    follow()
    follow({ ...NEW_CAMERA, heading: 270 }, false)
    land()

    expect(shownCamera().heading).toBe(270)
  })

  it.each([
    ['another camera has a heading', SCENERY_CAMERA, null],
    ['no camera is left', null, null],
    ['the camera left has no heading', { lat: 37.6, lon: -122.3, height: 60 }, {}],
  ])('turns nothing when the scenery was removed and %s', (_name, camera, scenery) => {
    selectKsfo()
    takeOff()
    follow()

    getScenery.mockReturnValue(scenery)
    follow(camera, false)
    getDefaultCamera.mockReturnValue(SCENERY_CAMERA)
    land()

    expect(shownCamera().heading).toBe(123)
  })

  const inputs: Array<[string, Partial<ViewportCameraState>]> = [
    ['heading', { heading: 85 }],
    ['pitch', { pitch: -25 }],
    ['fov', { fov: 38 }],
    ['offset', { positionOffsetZ: 5 }],
  ]

  it.each(inputs)('turns nothing after the user changed the %s', (_name, input) => {
    selectKsfo()
    takeOff()
    follow()

    touch(input)
    flightFrame()
    land()

    expect(shownCamera().heading).toBe(123)
  })

  it('turns nothing when the user moved the view before the install', () => {
    selectKsfo()
    takeOff()
    touch({ heading: 85 })
    flightFrame({ heading: 90 })

    follow()
    land()

    expect(shownCamera().heading).toBe(123)
  })

  it('counts input that came after the last frame', () => {
    selectKsfo()
    takeOff()
    follow()

    touch({ heading: 85 })
    land()

    expect(shownCamera().heading).toBe(123)
  })

  it('still turns when the install cleared the offsets of a restored view', () => {
    selectKsfo(OFFSETS)
    takeOff()

    follow()
    flightFrame()
    land()

    expect(shownCamera()).toMatchObject({ heading: 180, ...NO_OFFSETS })
  })

  it('still turns when a restore wrote the view and marked it', () => {
    selectKsfo()
    takeOff()
    touch({ heading: 200, fov: 40 })
    useViewportStore.getState().markCameraUnmoved()
    flightFrame()

    follow()
    useViewportStore.getState().landMainFlight()

    expect(shownCamera().heading).toBe(180)
  })

  it('turns the main view when an inset was turned during the flight', () => {
    selectKsfo()
    const [main] = useViewportStore.getState().viewports
    useViewportStore.setState({ viewports: [main, { ...main, id: 'inset-1' }] })
    takeOff()
    follow()

    const [flying, inset] = useViewportStore.getState().viewports
    const turned = { ...inset, cameraState: { ...inset.cameraState, heading: 5 } }
    useViewportStore.setState({ viewports: [flying, turned] })
    flightFrame()
    land()

    expect(shownCamera().heading).toBe(180)
  })
})

describe('the mark of an unmoved camera', () => {
  it('is kept when the airport on screen is picked again', () => {
    selectKsfo()
    touch({ heading: 200 })
    const { viewports, activeViewportId } = useViewportStore.getState()
    useViewportStore.setState({ airportViewportConfigs: { KSFO: { viewports, activeViewportId } } })
    useViewportStore.getState().setCurrentAirport('ksfo')

    follow()

    expect(shownCamera().heading).toBe(200)
  })

  const switches = [
    { name: 'toggleViewMode', enter3d: () => useViewportStore.getState().toggleViewMode() },
    { name: 'setViewMode', enter3d: () => useViewportStore.getState().setViewMode('3d') },
  ]

  it.each(switches)('takes the default 3D camera that $name creates', ({ enter3d }) => {
    selectKsfo({ viewMode: 'topdown' })
    enter3d()

    follow()

    expect(shownCamera().heading).toBe(180)
  })

  it.each(switches)('keeps a 3D camera turned after $name created it', ({ enter3d }) => {
    selectKsfo({ viewMode: 'topdown' })
    enter3d()
    touch({ heading: 45 })

    follow()

    expect(shownCamera().heading).toBe(45)
  })

  it('is left alone when an inset switches to 3D', () => {
    selectKsfo()
    touch({ heading: 45 })
    const [main] = useViewportStore.getState().viewports
    const inset = { ...main, id: 'inset-1', cameraState: { ...main.cameraState, viewMode: 'topdown' as const } }
    useViewportStore.setState({ viewports: [main, inset], activeViewportId: inset.id })

    useViewportStore.getState().toggleViewMode()
    follow()

    expect(shownCamera().heading).toBe(45)
  })
})

describe('viewportStore.goToCab', () => {
  const AT_CAB = {
    viewMode: '3d',
    heading: SCENERY_CAMERA.heading,
    pitch: PITCH_DEFAULT,
    fov: FOV_DEFAULT,
    ...NO_OFFSETS,
    followingCallsign: null,
    preFollowState: null,
    lookAtTarget: null,
    pendingLookAtPosition: null,
  }
  const PRE_FOLLOW = { heading: 5, pitch: -5, fov: 50, viewMode: '3d' as const }
  const TOPDOWN = { viewMode: 'topdown' as const, heading: 10, pitch: -90, fov: 45, topdownAltitude: 5000, ...OFFSETS }

  function expectAtCab() {
    expect(shownCamera()).toMatchObject(AT_CAB)
    expect(eye()).toEqual({ customTowerPosition: SCENERY_CAMERA, customHeading: 90, towerHeight: 60 })
  }

  /** KSFO with a view that was moved, whose airport store holds another eye. */
  function showMoved(camera: Partial<ViewportCameraState> = {}): ViewportCameraState {
    const shown = showKsfo(camera)
    useAirportStore.setState({ customTowerPosition: NEW_CAMERA, customHeading: 180, towerHeight: 72.7 })
    return shown
  }

  it('goes to the cab from the top-down view', () => {
    showMoved(TOPDOWN)

    useViewportStore.getState().goToCab()

    expectAtCab()
  })

  it.each(['tower', 'orbit'] as const)('ends a follow in %s mode and keeps the follow and orbit settings', (followMode) => {
    const kept = { followMode, followZoom: 2, orbitDistance: 750, orbitHeading: 40, orbitPitch: 12 }
    showMoved({ ...kept, followingCallsign: 'UAL1', preFollowState: PRE_FOLLOW })

    useViewportStore.getState().goToCab()

    expectAtCab()
    expect(shownCamera()).toMatchObject(kept)
  })

  it('ends a running look-at', () => {
    showMoved({ lookAtTarget: { heading: 200, pitch: -3 }, pendingLookAtPosition: { lat: 37.6, lon: -122.3, altitudeFt: 13 } })

    useViewportStore.getState().goToCab()

    expectAtCab()
  })

  it('drops the offsets and the zoom of a moved view', () => {
    showMoved()

    useViewportStore.getState().goToCab()

    expectAtCab()
  })

  it('changes nothing where the default camera is not inside the cab', () => {
    hasDefaultCameraInCab.mockReturnValue(false)
    const before = showMoved(TOPDOWN)
    const eyeBefore = eye()

    useViewportStore.getState().goToCab()

    expect(shownCamera()).toBe(before)
    expect(eye()).toEqual(eyeBefore)
  })

  it('changes nothing without an airport', () => {
    const before = showMoved(TOPDOWN)
    const eyeBefore = eye()
    useViewportStore.setState({ currentAirportIcao: null })

    useViewportStore.getState().goToCab()

    expect(shownCamera()).toBe(before)
    expect(eye()).toEqual(eyeBefore)
  })

  it('moves only the active viewport', () => {
    showMoved(TOPDOWN)
    const [main] = useViewportStore.getState().viewports
    const inset = { ...main, id: 'inset-1', cameraState: { ...main.cameraState } }
    useViewportStore.setState({ viewports: [main, inset], activeViewportId: main.id })

    useViewportStore.getState().goToCab()

    expectAtCab()
    expect(useViewportStore.getState().viewports[1]).toBe(inset)
  })

  it('leaves the saved default view and the bookmarks as they are', () => {
    showMoved()
    useViewportStore.getState().saveCurrentAsDefault()
    useViewportStore.getState().saveBookmark(3)
    const saved = () => {
      const config = useViewportStore.getState().airportViewportConfigs.KSFO
      return structuredClone([config?.default3d, config?.default2d, config?.bookmarks])
    }
    const before = saved()

    useViewportStore.getState().goToCab()

    expect(saved()).toEqual(before)
  })

  it('leaves the top-down view the user left to return to', () => {
    showMoved(TOPDOWN)

    useViewportStore.getState().goToCab()
    useViewportStore.getState().setViewMode('topdown')

    expect(shownCamera()).toMatchObject(TOPDOWN)
  })
})
