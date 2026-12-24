import type * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Drives `useLabelFollowClick` without a DOM: react's `useEffect` is replaced by one that keeps its
 * deps by call order and runs the queued effects after each render.
 */
const hookState = vi.hoisted(() => {
  interface Slot {
    deps?: unknown[]
    cleanup?: (() => void) | undefined
  }
  const slots: Slot[] = []
  const effects: Array<() => void> = []
  let index = 0
  const depsChanged = (a: unknown[] | undefined, b: unknown[] | undefined) =>
    !a || !b || a.length !== b.length || a.some((value, i) => !Object.is(value, b[i]))
  return {
    begin() {
      index = 0
    },
    runEffects() {
      for (const run of effects.splice(0)) run()
    },
    unmount() {
      for (const slot of slots) slot.cleanup?.()
      slots.length = 0
    },
    useEffect(fn: () => (() => void) | undefined, deps?: unknown[]) {
      if (!slots[index]) slots[index] = {}
      const slot = slots[index++]
      if (!depsChanged(slot.deps, deps)) return
      slot.deps = deps
      effects.push(() => {
        slot.cleanup?.()
        slot.cleanup = fn() ?? undefined
      })
    },
  }
})

vi.mock('react', () => {
  const api = {
    useEffect: (fn: () => (() => void) | undefined, deps?: unknown[]) => hookState.useEffect(fn, deps),
  }
  return { ...api, default: api }
})

type ClickAction = (click: { position: { x: number; y: number } }) => void

const cesiumFakes = vi.hoisted(() => {
  const LEFT_CLICK = 2
  /** The handlers not yet destroyed. */
  const attached = new Set<FakeHandler>()
  class FakeHandler {
    readonly actions = new Map<number, ClickAction>()
    constructor(readonly canvas: unknown) {
      attached.add(this)
    }
    setInputAction(action: ClickAction, type: number): void {
      this.actions.set(type, action)
    }
    destroy(): void {
      attached.delete(this)
    }
  }
  return { LEFT_CLICK, attached, FakeHandler }
})
vi.mock('cesium', () => ({
  ScreenSpaceEventHandler: cesiumFakes.FakeHandler,
  ScreenSpaceEventType: { LEFT_CLICK: cesiumFakes.LEFT_CLICK },
}))

const viewport = vi.hoisted(() => ({
  followingCallsign: null as string | null,
  followAircraft: vi.fn(),
}))
vi.mock('@/stores/viewportStore', () => ({
  useViewportStore: {
    getState: () => ({
      followAircraft: viewport.followAircraft,
      getActiveViewport: () => ({ cameraState: { followingCallsign: viewport.followingCallsign } }),
    }),
  },
}))

// The real store, read on each render without react's subscription.
vi.mock('@/stores/datablockPositionStore', async (importOriginal) => {
  const { useDatablockPositionStore: store } = await importOriginal<typeof import('@/stores/datablockPositionStore')>()
  type State = ReturnType<typeof store.getState>
  const read = <T>(selector: (state: State) => T): T => selector(store.getState())
  return { useDatablockPositionStore: Object.assign(read, { getState: store.getState }) }
})

import { useLabelFollowClick } from '@/hooks/useLabelFollowClick'
import { useDatablockPositionStore } from '@/stores/datablockPositionStore'

const CANVAS = {}
const store = useDatablockPositionStore.getState()

function render({ isMeasuring = false, isDestroyed = false } = {}): void {
  const viewer = { isDestroyed: () => isDestroyed, scene: { canvas: CANVAS } }
  hookState.begin()
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer above, one render per call
  useLabelFollowClick(viewer as unknown as Cesium.Viewer, isMeasuring)
  hookState.runEffects()
}

function click(x: number, y: number): void {
  for (const handler of cesiumFakes.attached) handler.actions.get(cesiumFakes.LEFT_CLICK)?.({ position: { x, y } })
}

beforeEach(() => {
  viewport.followingCallsign = null
  viewport.followAircraft.mockClear()
  store.setPendingDirection(null)
  store.clearAllLabelBounds()
  store.setLabelBounds('AAL1', { x: 100, y: 100, width: 60, height: 40 })
})

afterEach(() => {
  hookState.unmount()
})

describe('useLabelFollowClick', () => {
  it('follows the aircraft whose label is clicked', () => {
    render()
    expect([...cesiumFakes.attached].map((handler) => handler.canvas)).toEqual([CANVAS])

    click(130, 120)

    expect(viewport.followAircraft.mock.calls).toEqual([['AAL1']])
  })

  it('does nothing on a click beside every label', () => {
    render()

    click(90, 120)

    expect(viewport.followAircraft).not.toHaveBeenCalled()
  })

  it('does nothing for the aircraft already followed', () => {
    viewport.followingCallsign = 'AAL1'
    render()

    click(130, 120)

    expect(viewport.followAircraft).not.toHaveBeenCalled()
  })

  it('takes no click while measuring or while a label direction is pending', () => {
    render()
    expect(cesiumFakes.attached.size).toBe(1)

    render({ isMeasuring: true })
    expect(cesiumFakes.attached.size).toBe(0)

    store.setPendingDirection(5)
    render()
    expect(cesiumFakes.attached.size).toBe(0)

    store.setPendingDirection(null)
    render()
    expect(cesiumFakes.attached.size).toBe(1)
  })

  it('takes the handler down on unmount', () => {
    render()

    hookState.unmount()

    expect(cesiumFakes.attached.size).toBe(0)
  })

  it('does nothing on a destroyed viewer', () => {
    render({ isDestroyed: true })

    expect(cesiumFakes.attached.size).toBe(0)
  })
})
