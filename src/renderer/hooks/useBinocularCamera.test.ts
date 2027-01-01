import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StateCreator } from 'zustand'
import { hookState } from '@/hooks/hookRenderer.testing'
import type { InterpolatedAircraftState } from '@/types/vatsim'

vi.mock('react', async (importOriginal) => {
  const { hookState: hooks, reactFake } = await import('@/hooks/hookRenderer.testing')
  const useMemo = <T>(factory: () => T, deps: unknown[]): T => {
    const memo = hooks.useRef<{ deps: unknown[]; value: T } | null>(null)
    const isKept = memo.current?.deps.every((dep, i) => Object.is(dep, deps[i]))
    if (!memo.current || !isKept) memo.current = { deps, value: factory() }
    return memo.current.value
  }
  const api = {
    ...(await importOriginal<typeof import('react')>()),
    ...reactFake,
    useMemo,
    useCallback: <T>(callback: T, deps: unknown[]): T => useMemo(() => callback, deps),
  }
  return { ...api, default: api }
})
/** The stores as hooks that only read: the test renders again itself */
vi.mock('zustand', async (importOriginal) => {
  const { createStore } = await import('zustand/vanilla')
  const make = (initializer: StateCreator<unknown>) => {
    const store = createStore(initializer)
    return Object.assign((selector: (state: unknown) => unknown) => selector(store.getState()), store)
  }
  return {
    ...(await importOriginal<typeof import('zustand')>()),
    create: (initializer?: StateCreator<unknown>) => (initializer ? make(initializer) : make),
  }
})
vi.mock('@/utils/urlParams', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/urlParams')>()),
  updateUrlParams: () => {},
}))
vi.mock('@/hooks/useCameraInput', () => ({ useCameraInput: () => {} }))

const TOWER = vi.hoisted(() => ({ latitude: 37.61, longitude: -122.38, height: 60 }))
vi.mock('@/utils/towerHeight', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/towerHeight')>()),
  resolveCameraPoint: () => TOWER,
}))
vi.mock('@/utils/cameraGround', () => ({
  createCameraGround: () => ({ heightAt: () => undefined, isSettled: () => true, forget: () => {} }),
}))

import { useBinocularCamera } from '@/hooks/useBinocularCamera'
import { useCesiumCamera } from '@/hooks/useCesiumCamera'
import { modService } from '@/services/ModService'
import { useAirportStore } from '@/stores/airportStore'
import { pressBinoculars, releaseBinoculars } from '@/stores/binocularPress'
import { useBinocularStore } from '@/stores/binocularStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { useTowerPositioningStore } from '@/stores/towerPositioningStore'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import { useViewportStore } from '@/stores/viewportStore'
import type { Airport, ViewportCameraState } from '@/types'

const rad = Cesium.Math.toRadians
const deg = Cesium.Math.toDegrees
const zoom = () => useBinocularStore.getState()
const views = () => useViewportStore.getState()
const mainCamera = () => views().viewports[0].cameraState

interface Flight {
  complete: () => void
  cancel: () => void
}

/** A camera with the vectors, angles and calls the camera code uses, standing at the tower */
class FakeCamera {
  direction = new Cesium.Cartesian3()
  up = new Cesium.Cartesian3()
  right = new Cesium.Cartesian3()
  positionWC = Cesium.Cartesian3.fromDegrees(TOWER.longitude, TOWER.latitude, TOWER.height)
  positionCartographic = Cesium.Cartographic.fromDegrees(TOWER.longitude, TOWER.latitude, TOWER.height)
  frustum = new Cesium.PerspectiveFrustum({ fov: rad(60), aspectRatio: 1.6, near: 1, far: 1e6 })
  flight: Flight | null = null
  /** The heading each flight took off with */
  takeOffs: number[] = []

  get heading(): number {
    const { x, y } = this.level(this.direction)
    return Cesium.Math.zeroToTwoPi(Math.atan2(x, y))
  }

  get pitch(): number {
    return Math.asin(Cesium.Math.clamp(this.level(this.direction).z, -1, 1))
  }

  setView({
    destination,
    orientation,
  }: {
    destination: Cesium.Cartesian3
    orientation: { heading: number; pitch: number }
  }) {
    Cesium.Cartesian3.clone(destination, this.positionWC)
    this.look(orientation.heading, orientation.pitch)
  }

  look(h: number, p: number): void {
    this.world(Math.cos(p) * Math.sin(h), Math.cos(p) * Math.cos(h), Math.sin(p), this.direction)
    this.world(-Math.sin(p) * Math.sin(h), -Math.sin(p) * Math.cos(h), Math.cos(p), this.up)
    Cesium.Cartesian3.cross(this.direction, this.up, this.right)
  }

  flyTo(options: Flight): void {
    this.cancelFlight()
    this.flight = options
    this.takeOffs.push(deg(this.heading))
  }

  cancelFlight(): void {
    const ended = this.flight
    this.flight = null
    ended?.cancel()
  }

  private frame(): Cesium.Matrix4 {
    return Cesium.Transforms.eastNorthUpToFixedFrame(this.positionWC)
  }

  private level(vector: Cesium.Cartesian3): Cesium.Cartesian3 {
    const toLevel = Cesium.Matrix4.inverseTransformation(this.frame(), new Cesium.Matrix4())
    return Cesium.Matrix4.multiplyByPointAsVector(toLevel, vector, new Cesium.Cartesian3())
  }

  private world(east: number, north: number, up: number, result: Cesium.Cartesian3): void {
    Cesium.Matrix4.multiplyByPointAsVector(this.frame(), new Cesium.Cartesian3(east, north, up), result)
  }
}

let camera: FakeCamera
let viewer: Cesium.Viewer
let isActivated: boolean
let aircraft: Map<string, InterpolatedAircraftState>

/** Renders the hooks and runs their effects, as React does after a store changed */
function render(): void {
  hookState.begin()
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer above, one render per call
  useCesiumCamera(viewer, 'main', aircraft, isActivated)
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer above, one render per call
  useBinocularCamera(viewer, 'main', aircraft, isActivated)
  hookState.runEffects()
}

/** One drawn frame; the first few open the zoom fully */
function frame(count = 1): void {
  for (let i = 0; i < count; i++) {
    clock += 100
    viewer.scene.preRender.raiseEvent()
  }
}

let clock = 0

const press = () => pressBinoculars('main', 0, () => null)
const kept = () => ({ heading: deg(camera.heading), pitch: deg(camera.pitch), fov: deg(camera.frustum.fov as number) })

function setCamera(updates: Partial<ViewportCameraState>): void {
  useViewportStore.setState((state) => ({
    viewports: state.viewports.map((v) => ({ ...v, cameraState: { ...v.cameraState, ...updates } })),
  }))
}

/** Opens the zoom on a point well off the middle, so that a zoomed camera shows by its heading */
function openAside(): void {
  const aside = new FakeCamera()
  aside.look(rad(130), rad(2))
  pressBinoculars('main', 0, () => aside.direction)
  frame(3)
  expect(kept().heading).toBeCloseTo(130, 6)
}

function expectKeptView(): void {
  expect(kept().heading).toBeCloseTo(100, 6)
  expect(kept().pitch).toBeCloseTo(-5, 6)
  expect(kept().fov).toBeCloseTo(50, 6)
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
  clock = 0
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  hookState.reset()
  useBinocularStore.setState(useBinocularStore.getInitialState(), true)
  useViewportStore.setState(useViewportStore.getInitialState(), true)
  useUIFeedbackStore.setState(useUIFeedbackStore.getInitialState(), true)
  useTowerPositioningStore.setState({ isActive: false })
  useSettingsStore.getState().updateCameraSettings({ binocularStrength: 7 })
  useAirportStore.setState({ currentAirport: { icao: 'KSFO', elevation: 13 } as Airport, placeAtOnce: true })
  useViewportStore.setState({ currentAirportIcao: 'KSFO' })
  setCamera({ viewMode: '3d', heading: 100, pitch: -5, fov: 50, followingCallsign: null, followMode: 'tower' })
  camera = new FakeCamera()
  isActivated = true
  aircraft = new Map([
    [
      'UAL3',
      {
        callsign: 'UAL3',
        interpolatedLatitude: 37.63,
        interpolatedLongitude: -122.35,
        interpolatedHeading: 298,
        interpolatedAltitude: 400,
      } as InterpolatedAircraftState,
    ],
  ])
  viewer = {
    isDestroyed: () => false,
    camera,
    scene: { preRender: new Cesium.Event(), screenSpaceCameraController: {} },
  } as unknown as Cesium.Viewer
  render()
  frame()
})

afterEach(() => {
  hookState.unmount()
  vi.restoreAllMocks()
})

describe('the view under the zoom', () => {
  it('is untouched in the store, and comes back exactly', () => {
    const before = kept()
    const stored = views().viewports
    openAside()
    zoom().scaleStrength(1.4)
    zoom().nudgeAim(5, 5)
    frame(3)
    zoom().close()
    frame(3)
    expect(kept()).toEqual(before)
    expect(views().viewports).toBe(stored)
  })

  it('that the camera code placed anew meanwhile is the one that comes back', () => {
    openAside()
    setCamera({ heading: 210, fov: 45 })
    render()
    frame()
    expect(kept().heading).toBeCloseTo(130, 6)
    zoom().close()
    frame(3)
    expect(kept().heading).toBeCloseTo(210, 6)
    expect(kept().fov).toBeCloseTo(45, 6)
  })
})

describe.each([
  ['the airport changes', () => useAirportStore.setState({ currentAirport: { icao: 'EGLL' } as Airport })],
  ['the main menu opens', () => useAirportStore.setState({ currentAirport: null })],
  ['another view becomes active', () => useViewportStore.setState({ activeViewportId: views().addViewport() })],
  ['the view mode changes', () => views().toggleViewMode()],
  ['an aircraft is followed', () => views().followAircraft('UAL3')],
  ['the view is told to turn to a place', () => views().lookAtPosition(37.63, -122.35, 400)],
  ['the view is told to turn', () => views().setLookAtTarget(200, -3)],
  ['the view goes back to its default', () => views().resetToDefault()],
  ['the view goes back to the default of the app', () => views().resetToAppDefault()],
  ['the view goes back to its place', () => views().resetPosition()],
  [
    'the view goes to the cab',
    () => {
      vi.spyOn(modService, 'hasDefaultCameraInCab').mockReturnValue(true)
      views().goToCab()
    },
  ],
  ['the cab wizard starts', () => useTowerPositioningStore.setState({ isActive: true })],
  [
    'a bookmark is loaded',
    () => {
      const [{ cameraState }] = views().viewports
      const bookmark = { ...cameraState, heading: 101 }
      useViewportStore.setState({ airportViewportConfigs: { KSFO: { bookmarks: { 5: bookmark } } as never } })
      views().loadBookmark(5)
    },
  ],
])('when %s', (_name, change) => {
  it('the kept camera is back before anything else reads it', () => {
    openAside()
    change()
    expect(zoom()).toMatchObject({ hold: null, progress: 0 })
    expectKeptView()
  })

  it('the kept camera is back from the middle of the closing too', () => {
    openAside()
    releaseBinoculars(9000)
    clock += 50
    viewer.scene.preRender.raiseEvent()
    expect(zoom().progress).toBeGreaterThan(0)
    change()
    expect(zoom().progress).toBe(0)
    expectKeptView()
  })
})

describe('a turn of the view to a place', () => {
  it('that ends the zoom still has its target', () => {
    openAside()
    views().setLookAtTarget(200, -3)
    expect(mainCamera().lookAtTarget).toEqual({ heading: 200, pitch: -3 })
  })

  it.each([
    ['at once', () => render()],
    ['a frame later', () => frame()],
  ])('is at its target before the zoom opens, when the camera is placed %s', (_name, first) => {
    views().setLookAtTarget(200, -3)
    press()
    expect(mainCamera()).toMatchObject({ heading: 200, pitch: -3, lookAtTarget: null })
    expect(zoom().hold).toBe('held')
    first()
    render()
    frame(3)
    expect(kept().heading).toBeCloseTo(200, 6)
    expect(kept().pitch).toBeCloseTo(-3, 6)
    zoom().close()
    frame(3)
    expect(kept().heading).toBeCloseTo(200, 6)
    expect(kept().fov).toBeCloseTo(50, 6)
  })

  it('leaves the zoom where a drag took it', () => {
    press()
    frame(3)
    zoom().nudgeAim(70, 0)
    frame()
    const { heading } = kept()
    expect(heading).toBeGreaterThan(101)
    frame(2)
    expect(kept().heading).toBeCloseTo(heading, 6)
  })
})

describe('when a menu opens', () => {
  it.each([
    ['a modal', () => useUIFeedbackStore.getState().pushModal()],
    ['the command line', () => useUIFeedbackStore.getState().setCommandInputActive(true)],
    ['the settings drawer', () => useUIFeedbackStore.getState().openBarScreen('settings')],
  ])('%s ends the zoom', (_name, openMenu) => {
    openAside()
    openMenu()
    expect(zoom().hold).toBeNull()
    frame(3)
    expectKeptView()
  })

  it('a drawer that is open already does not', () => {
    useUIFeedbackStore.getState().openBarScreen('settings')
    openAside()
    useUIFeedbackStore.getState().showFeedback('Saved', 'success')
    expect(zoom().hold).toBe('held')
    useUIFeedbackStore.getState().clearFeedback()
  })
})

describe('the flights', () => {
  it('start from the kept view when the airport changes, and write no zoomed heading to the store', () => {
    openAside()
    useAirportStore.setState({ currentAirport: { icao: 'EGLL', elevation: 83 } as Airport, placeAtOnce: false })
    render()
    expect(camera.takeOffs).toHaveLength(1)
    expect(camera.takeOffs[0]).toBeCloseTo(100, 6)
    frame(3)
    expect(mainCamera().heading).toBeCloseTo(100, 6)
  })

  it('never hand the store a zoomed heading when the zoom opens during the turn to a followed aircraft', () => {
    views().followAircraft('UAL3')
    render()
    expect(camera.flight).not.toBeNull()
    press()
    for (const heading of [96, 85, 70, 60, 50]) {
      camera.look(rad(heading), rad(-3))
      frame()
      expect(mainCamera().heading).toBeCloseTo(heading, 6)
      expect(zoom().progress).toBeGreaterThan(0)
    }
  })
})

describe('the cab wizard', () => {
  it('reads the kept heading from the camera, and the zoom does not open in it', () => {
    openAside()
    useTowerPositioningStore.setState({ isActive: true })
    expect(kept().heading).toBeCloseTo(100, 6)
    press()
    frame(3)
    expect(kept().heading).toBeCloseTo(100, 6)
  })
})

describe('the followed aircraft', () => {
  it('stays in the middle, and the follow keeps its own lens', () => {
    setCamera({ followingCallsign: 'UAL3', followZoom: 2 })
    render()
    camera.flight?.complete()
    frame()
    const before = kept()
    press()
    frame(3)
    const towards = Cesium.Cartesian3.subtract(
      Cesium.Cartesian3.fromDegrees(-122.35, 37.63, 400),
      camera.positionWC,
      new Cesium.Cartesian3(),
    )
    expect(Cesium.Cartesian3.angleBetween(camera.direction, towards)).toBeLessThan(1e-7)
    expect(kept().fov).toBeCloseTo(60 / 7, 6)
    expect(mainCamera()).toMatchObject({ followingCallsign: 'UAL3', followZoom: 2 })
    zoom().close()
    frame(3)
    expect(kept()).toEqual(before)
  })
})

describe('an inset that is no longer the active view', () => {
  it('gives its camera back', () => {
    openAside()
    isActivated = false
    render()
    expect(zoom()).toMatchObject({ hold: null, progress: 0 })
    expectKeptView()
  })
})
