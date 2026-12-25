import { beforeEach, describe, expect, it, vi } from 'vitest'

const SCENERY_CAMERA = { lat: 37.6, lon: -122.3, height: 60, heading: 90 }
const NEW_CAMERA = { lat: 37.61, lon: -122.31, height: 72.7, heading: 180 }

const { getDefaultCamera } = vi.hoisted(() => ({ getDefaultCamera: vi.fn() }))
vi.mock('../src/renderer/services/ModService', () => ({
  modService: {
    getDefaultCamera,
    get3dPosition: () => undefined,
    get2dPosition: () => undefined,
    getTowerModel: () => undefined,
  },
  getCameraPositionFromManifest: () => null,
}))
vi.mock('../src/renderer/hooks/useRemoteObservations', () => ({ requestRemoteAirportChange: () => {} }))

import { useAirportStore } from '../src/renderer/stores/airportStore'
import { useViewportStore } from '../src/renderer/stores/viewportStore'
import { type Airport, getEstimatedTowerHeight } from '../src/renderer/types/airport'
import type { ViewportCameraState } from '../src/renderer/types'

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

describe('airportStore.followDefaultCamera', () => {
  it('the view moves to the new eye and keeps heading, pitch and zoom', () => {
    const before = showKsfo()
    getDefaultCamera.mockReturnValue(NEW_CAMERA)

    useAirportStore.getState().followDefaultCamera('ksfo')

    expect(eye()).toEqual({ customTowerPosition: NEW_CAMERA, customHeading: 180, towerHeight: 72.7 })
    expect(shownCamera()).toEqual({ ...before, ...NO_OFFSETS })
  })

  it('removal at the shown airport clears its camera', () => {
    const before = showKsfo()
    getDefaultCamera.mockReturnValue(null)

    useAirportStore.getState().followDefaultCamera('KSFO')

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

    useAirportStore.getState().followDefaultCamera('KLAX')
    useAirportStore.setState({ currentAirport: null })
    useAirportStore.getState().followDefaultCamera('KSFO')

    expect(eye()).toEqual(eyeBefore)
    expect(shownCamera()).toBe(before)
  })

  it('an unchanged eye moves nothing', () => {
    const before = showKsfo()
    const eyeBefore = eye()
    getDefaultCamera.mockReturnValue({ ...SCENERY_CAMERA })

    useAirportStore.getState().followDefaultCamera('KSFO')

    expect(eye()).toEqual(eyeBefore)
    expect(shownCamera()).toBe(before)
  })

  it('a new heading at the same place turns no view on screen', () => {
    const before = showKsfo()
    getDefaultCamera.mockReturnValue({ ...SCENERY_CAMERA, heading: 200 })

    useAirportStore.getState().followDefaultCamera('KSFO')

    expect(eye()).toEqual({ customTowerPosition: SCENERY_CAMERA, customHeading: 200, towerHeight: 60 })
    expect(shownCamera()).toBe(before)
  })

  it('the top-down view stays, and the 3D view behind it stands at the new eye', () => {
    const saved = { heading: 200, pitch: -3, fov: 40, topdownAltitude: 5000 }
    const before = showKsfo({ viewMode: 'topdown', savedMode3dState: { ...saved, ...OFFSETS } })
    getDefaultCamera.mockReturnValue(NEW_CAMERA)

    useAirportStore.getState().followDefaultCamera('KSFO')

    expect(shownCamera()).toEqual({ ...before, savedMode3dState: { ...saved, ...NO_OFFSETS } })
  })

  it('an inset stays where the user put it', () => {
    showKsfo()
    const [main] = useViewportStore.getState().viewports
    const inset = { ...main, id: 'inset-1' }
    useViewportStore.setState({ viewports: [main, inset] })
    getDefaultCamera.mockReturnValue(NEW_CAMERA)

    useAirportStore.getState().followDefaultCamera('KSFO')

    expect(shownCamera()).toMatchObject(NO_OFFSETS)
    expect(useViewportStore.getState().viewports[1]).toEqual(inset)
  })

  it('a followed aircraft stays followed', () => {
    const before = showKsfo({ followingCallsign: 'AAL123', followMode: 'orbit', orbitHeading: 45 })
    getDefaultCamera.mockReturnValue(NEW_CAMERA)

    useAirportStore.getState().followDefaultCamera('KSFO')

    expect(shownCamera()).toEqual({ ...before, ...NO_OFFSETS })
  })
})
