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
vi.mock('@/utils/deviceDetection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/deviceDetection')>()),
  isTouchDevice: () => true,
}))

import { useTouchInput } from '@/hooks/useTouchInput'
import { useAirportStore } from '@/stores/airportStore'
import { pressBinoculars } from '@/stores/binocularPress'
import { useBinocularStore } from '@/stores/binocularStore'
import { useViewportStore } from '@/stores/viewportStore'
import type { Airport, ViewportCameraState } from '@/types'

const { LEFT_DOWN, LEFT_UP, MOUSE_MOVE, PINCH_START, PINCH_MOVE } = Cesium.ScreenSpaceEventType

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

const onBreakTowerFollow = vi.fn()

function mount(camera: Partial<ViewportCameraState> = {}): void {
  setCamera(camera)
  const viewer = { canvas: {}, isDestroyed: () => false }
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the fake react above, one render per call
  useTouchInput(viewer as unknown as Cesium.Viewer, 'main', { onBreakTowerFollow })
}

/** Two fingers that move apart by some pixels and turn by some degrees */
function pinch(pixels: number, degrees = 0): void {
  gesture(PINCH_MOVE, {
    distance: { startPosition: { x: 0, y: 25 }, endPosition: { x: 0, y: 25 + pixels / 4 } },
    angleAndHeight: { startPosition: { x: 0, y: 0 }, endPosition: { x: Cesium.Math.toRadians(degrees), y: 0 } },
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  gestures.clear()
  resetStores()
})

describe('two fingers on a zoomed view', () => {
  it.each([
    ['the free view', {}],
    ['the top-down view', { viewMode: 'topdown' as const }],
    ['an orbit', { followingCallsign: 'UAL3', followMode: 'orbit' as const }],
    ['a tower follow', { followingCallsign: 'UAL3' }],
  ])('change the strength and nothing of %s, turned or not', (_name, camera) => {
    mount(camera)
    openZoom()
    const before = kept()
    gesture(PINCH_START)
    pinch(80, 20)
    const stronger = zoom().strength
    expect(stronger).toBeGreaterThan(7)
    pinch(-120)
    expect(zoom().strength).toBeLessThan(7)
    expect(kept()).toBe(before)
  })
})

describe('one finger on a zoomed view', () => {
  it('pulls the picture along and leaves the view', () => {
    mount({ heading: 90 })
    openZoom()
    const before = kept()
    gesture(LEFT_DOWN, { position: { x: 100, y: 100 } })
    gesture(MOUSE_MOVE, { endPosition: { x: 110, y: 120 } })
    expect(zoom().nudge.heading).toBeCloseTo(-3, 10)
    expect(zoom().nudge.pitch).toBeCloseTo(6, 10)
    expect(kept()).toBe(before)
    zoom().cut()
    gesture(MOUSE_MOVE, { endPosition: { x: 150, y: 120 } })
    expect(kept()).toBe(before)
    gesture(LEFT_UP)
    gesture(LEFT_DOWN, { position: { x: 100, y: 100 } })
    gesture(MOUSE_MOVE, { endPosition: { x: 110, y: 100 } })
    expect(kept().heading).toBeCloseTo(87, 10)
  })

  it('does not end a follow', () => {
    mount({ followingCallsign: 'UAL3' })
    openZoom()
    const before = kept()
    gesture(LEFT_DOWN, { position: { x: 100, y: 100 } })
    gesture(MOUSE_MOVE, { endPosition: { x: 200, y: 200 } })
    expect(onBreakTowerFollow).not.toHaveBeenCalled()
    expect(kept()).toBe(before)
  })
})

describe('a touch while the main view flies, a look waiting', () => {
  const LOOK = { heading: 200, pitch: -3 }

  it.each([
    ['keeps the look', true, LOOK],
    ['drops the look after the landing', false, null],
  ])('%s', (_name, isFlying, left) => {
    if (isFlying) useViewportStore.getState().beginMainFlight('airport')
    mount({ lookAtTarget: LOOK })
    gesture(LEFT_DOWN, { position: { x: 100, y: 100 } })
    expect(kept().lookAtTarget).toEqual(left)
  })
})

describe('a finger still down when the main view lands, a look waiting', () => {
  const LOOK = { heading: 200, pitch: -3 }
  const move = () => gesture(MOUSE_MOVE, { endPosition: { x: 110, y: 100 } })

  it.each([
    ['a drag', () => gesture(LEFT_DOWN, { position: { x: 100, y: 100 } }), move],
    ['a twist', () => gesture(PINCH_START), () => pinch(0, 20)],
  ])('drops the look at the first move after the landing of %s', (_name, press, turn) => {
    useViewportStore.getState().beginMainFlight('airport')
    mount({ lookAtTarget: LOOK })
    press()
    turn()
    expect(kept().lookAtTarget).toEqual(LOOK)
    useViewportStore.getState().landMainFlight()

    turn()

    expect(kept().lookAtTarget).toBeNull()
  })

  it('keeps the look after a finger lifted in flight', () => {
    useViewportStore.getState().beginMainFlight('airport')
    mount({ lookAtTarget: LOOK })
    gesture(LEFT_DOWN, { position: { x: 100, y: 100 } })
    move()
    gesture(LEFT_UP)
    useViewportStore.getState().landMainFlight()
    move()
    expect(kept().lookAtTarget).toEqual(LOOK)
  })
})
