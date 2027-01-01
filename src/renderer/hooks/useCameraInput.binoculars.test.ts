import * as Cesium from 'cesium'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { StateCreator } from 'zustand'

/** One render with every effect run */
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useRef: (initial: unknown) => ({ current: initial }),
  useMemo: (factory: () => unknown) => factory(),
  useEffect: (fn: () => void) => {
    fn()
  },
}))
type Action = (movement: Record<string, unknown>) => void
const gestures = vi.hoisted(() => new Map<number, (movement: Record<string, unknown>) => void>())
vi.mock('cesium', async (importOriginal) => ({
  ...(await importOriginal<typeof import('cesium')>()),
  ScreenSpaceEventHandler: class {
    setInputAction(action: Action, type: number) {
      gestures.set(type, action)
    }
    destroy() {}
  },
}))
/** The stores as hooks that only read */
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
vi.mock('@/hooks/useTouchInput', () => ({ useTouchInput: () => {} }))

import { useCameraInput } from '@/hooks/useCameraInput'
import { useAirportStore } from '@/stores/airportStore'
import { pressBinoculars } from '@/stores/binocularPress'
import { useBinocularStore } from '@/stores/binocularStore'
import { useDatablockPositionStore } from '@/stores/datablockPositionStore'
import { useViewportStore } from '@/stores/viewportStore'
import type { Airport, ViewportCameraState } from '@/types'

const { LEFT_DOWN, RIGHT_DOWN, RIGHT_UP, MOUSE_MOVE } = Cesium.ScreenSpaceEventType

const zoom = () => useBinocularStore.getState()
const kept = () => useViewportStore.getState().viewports[0].cameraState
const gesture = (type: number, movement: Record<string, unknown> = {}) => gestures.get(type)?.(movement)

function resetStores(): void {
  useBinocularStore.setState(useBinocularStore.getInitialState(), true)
  useViewportStore.setState(useViewportStore.getInitialState(), true)
  useAirportStore.setState({ currentAirport: { icao: 'KSFO', elevation: 13 } as Airport })
}

function setCamera(updates: Partial<ViewportCameraState>): void {
  useViewportStore.setState((state) => ({
    viewports: state.viewports.map((v) => ({ ...v, cameraState: { ...v.cameraState, ...updates } })),
  }))
}

const openZoom = () => pressBinoculars('main', 0, () => new Cesium.Cartesian3(1, 0, 0))

let listeners: Map<string, (event: Record<string, unknown>) => void>
let wheel: (event: Record<string, unknown>) => void
let animate: (time: number) => void
let time: number
const onBreakTowerFollow = vi.fn()
const onEscapeOrbitMode = vi.fn()

function mount(camera: Partial<ViewportCameraState> = {}): void {
  setCamera(camera)
  const canvas = {
    clientWidth: 1600,
    clientHeight: 900,
    addEventListener: (name: string, listener: typeof wheel) => {
      if (name === 'wheel') wheel = listener
    },
    removeEventListener: () => {},
  }
  const viewer = { canvas, camera: { heading: 0 }, isDestroyed: () => false }
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the fake react above, one render per call
  useCameraInput(viewer as unknown as Cesium.Viewer, 'main', { onBreakTowerFollow, onEscapeOrbitMode })
}

const key = (name: string, repeat = false) =>
  listeners.get('keydown')?.({ key: name, repeat, defaultPrevented: false, preventDefault: () => {} })
const turnWheel = (deltaY: number) => wheel({ deltaY, preventDefault: () => {} })

function animateFor(ms: number): void {
  for (const end = time + ms; time < end; ) {
    time += 20
    animate(time)
  }
}

function drag(x: number, y: number): void {
  gesture(MOUSE_MOVE, { startPosition: { x: 0, y: 0 }, endPosition: { x, y } })
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  gestures.clear()
  listeners = new Map()
  time = 1000
  vi.stubGlobal('HTMLInputElement', class {})
  vi.stubGlobal('HTMLTextAreaElement', class {})
  vi.stubGlobal('requestAnimationFrame', (next: typeof animate) => {
    animate = next
    return 1
  })
  vi.stubGlobal('window', {
    location: { search: '' },
    addEventListener: (name: string, listener: (event: Record<string, unknown>) => void) =>
      listeners.set(name, listener),
    removeEventListener: () => {},
  })
  resetStores()
  useDatablockPositionStore.getState().setPendingDirection(null)
})

describe('the wheel over a zoomed view', () => {
  it.each([
    ['the free view', {}],
    ['the top-down view', { viewMode: 'topdown' as const }],
    ['an orbit', { followingCallsign: 'UAL3', followMode: 'orbit' as const }],
    ['a tower follow', { followingCallsign: 'UAL3' }],
  ])('changes the strength and nothing of %s', (_name, camera) => {
    mount(camera)
    openZoom()
    const before = kept()
    turnWheel(-100)
    expect(zoom().strength).toBeCloseTo(7 * 1.08, 10)
    turnWheel(100)
    turnWheel(100)
    expect(zoom().strength).toBeCloseTo(7 / 1.08, 10)
    expect(kept()).toBe(before)
  })

  it('does nothing while the zoom closes, and is the view’s again after it', () => {
    mount({ fov: 50 })
    openZoom()
    zoom().setProgress(1)
    zoom().close()
    turnWheel(-100)
    expect(zoom().strength).toBe(7)
    expect(kept().fov).toBe(50)
    zoom().setProgress(0)
    turnWheel(-100)
    expect(kept().fov).toBeLessThan(50)
  })

  it('in the main window asks a zoomed inset', () => {
    mount({ fov: 50 })
    zoom().reportInset('inset-1', true)
    turnWheel(-100)
    expect(kept().fov).toBe(50)
    expect(zoom().insetRequest).toEqual({ viewportId: 'inset-1', request: { action: 'strength', factor: 1.08 } })
  })
})

describe('the keys over a zoomed view', () => {
  it('= and - change the strength', () => {
    mount()
    openZoom()
    const before = kept()
    key('=')
    animateFor(500)
    const stronger = zoom().strength
    expect(stronger).toBeGreaterThan(7)
    listeners.get('keyup')?.({ key: '=' })
    key('-')
    animateFor(500)
    expect(zoom().strength).toBeLessThan(stronger)
    expect(kept()).toBe(before)
  })

  it.each([
    ['the free view', {}],
    ['a tower follow', { followingCallsign: 'UAL3' }],
    ['an orbit', { followingCallsign: 'UAL3', followMode: 'orbit' as const }],
  ])('that move or turn the camera do nothing in %s', (_name, camera) => {
    mount({ positionOffsetX: 30, ...camera })
    openZoom()
    const before = kept()
    for (const name of ['w', 'A', 's', 'd', 'q', 'e', 'ArrowLeft', 'ArrowUp', 'r', 'R', 'Home']) key(name)
    animateFor(500)
    expect(kept()).toBe(before)
    expect(onBreakTowerFollow).not.toHaveBeenCalled()
    expect(onEscapeOrbitMode).not.toHaveBeenCalled()
    expect(zoom().hold).toBe('held')
  })

  it('stop a movement that was under way when the zoom opens', () => {
    mount()
    key('w')
    animateFor(500)
    openZoom()
    const before = kept()
    animateFor(500)
    expect(kept()).toBe(before)
  })
})

describe('what is held as the zoom ends', () => {
  const up = (name: string) => listeners.get('keyup')?.({ key: name })

  it('= leaves the kept field of view until it is let go', () => {
    mount({ fov: 50 })
    openZoom()
    zoom().setProgress(1)
    key('=')
    animateFor(200)
    zoom().close()
    animateFor(40)
    zoom().setProgress(0)
    key('=', true)
    animateFor(500)
    expect(kept().fov).toBe(50)
    up('=')
    key('=')
    animateFor(500)
    expect(kept().fov).toBeLessThan(50)
  })

  it('a movement key that was down before the zoom leaves the view, also with Shift pressed meanwhile', () => {
    mount()
    key('w')
    openZoom()
    animateFor(100)
    zoom().cut()
    const before = kept()
    key('W', true)
    animateFor(500)
    expect(kept()).toBe(before)
  })

  it('an arrow does not end a tower follow until it is let go', () => {
    mount({ followingCallsign: 'UAL3' })
    openZoom()
    key('ArrowLeft')
    zoom().cut()
    key('ArrowLeft', true)
    expect(onBreakTowerFollow).not.toHaveBeenCalled()
    up('ArrowLeft')
    key('ArrowLeft')
    expect(onBreakTowerFollow).toHaveBeenCalledOnce()
  })

  it('T changes the view mode once', () => {
    mount()
    openZoom()
    key('t')
    zoom().cut()
    key('t', true)
    expect(kept().viewMode).toBe('topdown')
  })

  it.each([
    ['went down before the zoom', () => {}, openZoom],
    ['went down during it', openZoom, () => {}],
  ])('a mouse button that %s and did not move turns nothing', (_name, first, second) => {
    mount({ heading: 90 })
    first()
    gesture(RIGHT_DOWN, { position: { x: 100, y: 100 } })
    second()
    zoom().cut()
    drag(150, 100)
    expect(kept().heading).toBe(90)
  })
})

describe('Escape', () => {
  it('ends the zoom and keeps the follow; the next one stops the follow', () => {
    mount({ followingCallsign: 'UAL3' })
    openZoom()
    key('Escape')
    expect(zoom().hold).toBeNull()
    expect(kept().followingCallsign).toBe('UAL3')
    key('Escape', true)
    expect(kept().followingCallsign).toBe('UAL3')
    key('Escape')
    expect(kept().followingCallsign).toBeNull()
  })

  it('first cancels a datablock that waits for its aircraft', () => {
    mount()
    openZoom()
    useDatablockPositionStore.getState().setPendingDirection(3)
    key('Escape')
    expect(useDatablockPositionStore.getState().pendingDirection).toBeNull()
    expect(zoom().hold).toBe('held')
    key('Escape')
    expect(zoom().hold).toBeNull()
  })
})

describe('a drag over a zoomed view', () => {
  const at = (x: number, y: number) => ({ position: { x, y } })

  it('moves the aim right and up by 0.3 degrees a pixel, and nothing of the view', () => {
    mount()
    openZoom()
    const before = kept()
    gesture(RIGHT_DOWN, at(100, 100))
    drag(110, 80)
    expect(zoom().nudge.heading).toBeCloseTo(3, 10)
    expect(zoom().nudge.pitch).toBeCloseTo(6, 10)
    expect(kept()).toBe(before)
  })

  it('pulls the picture along with the left button in the top-down view', () => {
    mount({ viewMode: 'topdown' })
    openZoom()
    const before = kept()
    gesture(LEFT_DOWN, at(100, 100))
    drag(110, 80)
    expect(zoom().nudge.heading).toBeCloseTo(-3, 10)
    expect(zoom().nudge.pitch).toBeCloseTo(-6, 10)
    expect(kept()).toBe(before)
  })

  it('is ignored over a followed aircraft and keeps the follow', () => {
    mount({ followingCallsign: 'UAL3' })
    openZoom()
    const before = kept()
    gesture(RIGHT_DOWN, at(100, 100))
    drag(150, 150)
    expect(zoom().nudge).toEqual({ heading: 0, pitch: 0 })
    expect(kept()).toBe(before)
    expect(onBreakTowerFollow).not.toHaveBeenCalled()
  })

  it('leaves the view alone after the zoom has ended, until the next press', () => {
    mount({ heading: 90 })
    openZoom()
    gesture(RIGHT_DOWN, at(100, 100))
    drag(110, 100)
    zoom().cut()
    drag(150, 100)
    expect(kept().heading).toBe(90)
    gesture(RIGHT_UP)
    gesture(RIGHT_DOWN, at(150, 100))
    drag(160, 100)
    expect(kept().heading).toBeCloseTo(93, 10)
  })
})

describe('a hand turn while the main view flies, a look waiting', () => {
  const LOOK = { heading: 200, pitch: -3 }
  const { MIDDLE_DOWN } = Cesium.ScreenSpaceEventType

  function mountFlying(): void {
    useViewportStore.getState().beginMainFlight('airport')
    mount({ heading: 90, pitch: -10, lookAtTarget: LOOK })
  }
  const land = () => useViewportStore.getState().landMainFlight()

  it.each([
    ['right', RIGHT_DOWN],
    ['middle', MIDDLE_DOWN],
  ])('keeps the look at a press of the %s button', (_name, press) => {
    mountFlying()
    gesture(press, { position: { x: 100, y: 100 } })
    expect(kept().lookAtTarget).toEqual(LOOK)
  })

  it('drops the look at a press after the landing', () => {
    mountFlying()
    land()
    gesture(RIGHT_DOWN, { position: { x: 100, y: 100 } })
    expect(kept().lookAtTarget).toBeNull()
  })

  it.each([
    ['a right drag', {}, RIGHT_DOWN],
    ['a top-down pan', { viewMode: 'topdown' as const }, LEFT_DOWN],
  ])('drops the look at the first move after the landing of %s begun before it', (_name, camera, press) => {
    useViewportStore.getState().beginMainFlight('airport')
    mount({ ...camera, lookAtTarget: LOOK })
    gesture(press, { position: { x: 100, y: 100 } })
    drag(10, 0)
    expect(kept().lookAtTarget).toEqual(LOOK)
    land()

    drag(10, 0)

    expect(kept().lookAtTarget).toBeNull()
  })

  it('keeps the look after a drag let go in flight', () => {
    mountFlying()
    gesture(RIGHT_DOWN, { position: { x: 100, y: 100 } })
    drag(10, 0)
    gesture(RIGHT_UP)
    land()
    drag(10, 0)
    expect(kept().lookAtTarget).toEqual(LOOK)
  })

  it('turns to the look after a turn key let go just before the landing', () => {
    mountFlying()
    key('ArrowRight')
    animateFor(500)
    listeners.get('keyup')?.({ key: 'ArrowRight' })
    land()

    animateFor(20)

    expect(kept().lookAtTarget).toEqual(LOOK)
    expect(kept().heading).toBeGreaterThan(90)
  })

  it('turns by a key still held after the landing', () => {
    mountFlying()
    key('ArrowRight')
    animateFor(500)
    land()

    animateFor(500)

    expect(kept().lookAtTarget).toBeNull()
    expect(kept().heading).not.toBe(90)
  })
})
