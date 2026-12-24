import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Drives `useInsetLabelClickGuard` without a DOM: react's `useEffect` is replaced by one that keeps
 * its deps by call order and runs the queued effects after each render.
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

// The stores read no Cesium value at module load; the measure store imports the namespace only.
vi.mock('cesium', () => ({}))

import { useInsetLabelClickGuard } from '@/hooks/useInsetLabelClickGuard'
import { useDatablockPositionStore } from '@/stores/datablockPositionStore'
import { useMeasureStore } from '@/stores/measureStore'

const sends: Array<[string, unknown]> = []
const sendToIframe = vi.fn((type: string, payload?: unknown) => {
  sends.push([type, payload])
})
const measure = useMeasureStore.getState()
const position = useDatablockPositionStore.getState()

function render(isInsetReady = true): void {
  hookState.begin()
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer above, one render per call
  useInsetLabelClickGuard(isInsetReady, sendToIframe)
  hookState.runEffects()
}

function taken(): [string, unknown] {
  return ['set-label-clicks-taken', { taken: true }]
}

function notTaken(): [string, unknown] {
  return ['set-label-clicks-taken', { taken: false }]
}

beforeEach(() => {
  sendToIframe.mockClear()
  sends.length = 0
  measure.stopMeasuring()
  position.setPendingDirection(null)
  useMeasureStore.setState({ previewDistance: null })
})

afterEach(() => {
  hookState.unmount()
})

describe('useInsetLabelClickGuard', () => {
  it('takes no click in an inset while the main window measures or waits for a label direction', () => {
    render()
    expect(sends).toEqual([notTaken()])

    measure.startMeasuring()
    expect(sends).toHaveLength(2)
    expect(sends[1]).toEqual(taken())

    // Still taken: a store change that leaves the value true sends nothing.
    useMeasureStore.setState({ previewDistance: 12 })
    position.setPendingDirection(5)
    expect(sends).toHaveLength(2)

    // A direction pending keeps clicks taken after measuring ends.
    measure.stopMeasuring()
    expect(sends).toHaveLength(2)

    position.setPendingDirection(null)
    expect(sends).toHaveLength(3)
    expect(sends[2]).toEqual(notTaken())

    position.setPendingDirection(8)
    expect(sends.at(-1)).toEqual(taken())
    position.setPendingDirection(null)
    expect(sends.at(-1)).toEqual(notTaken())
  })

  it('sends nothing before the inset is ready', () => {
    render(false)
    measure.startMeasuring()
    position.setPendingDirection(4)
    expect(sends).toEqual([])

    render(true)
    expect(sends).toEqual([taken()])
  })

  it('stops listening on unmount', () => {
    render()
    expect(sends).toHaveLength(1)

    hookState.unmount()
    measure.startMeasuring()
    measure.stopMeasuring()
    position.setPendingDirection(4)

    expect(sends).toHaveLength(1)
  })
})
