import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** Runs the hook without a DOM: keeps refs and effect deps by call order and runs the effects after each render. */
const hookState = vi.hoisted(() => {
  interface Slot {
    deps?: unknown[]
    cleanup?: (() => void) | undefined
    ref?: { current: unknown }
  }
  const slots: Slot[] = []
  let effects: Array<() => void> = []
  let index = 0
  const depsChanged = (a: unknown[] | undefined, b: unknown[] | undefined) =>
    !a || !b || a.length !== b.length || a.some((value, i) => !Object.is(value, b[i]))
  const slot = (): Slot => {
    if (!slots[index]) slots[index] = {}
    return slots[index++]
  }
  return {
    begin() {
      index = 0
      effects = []
    },
    runEffects() {
      const queued = effects.splice(0)
      for (const run of queued) run()
    },
    reset() {
      slots.length = 0
      index = 0
      effects = []
    },
    unmount() {
      for (const target of slots) {
        target.cleanup?.()
        target.cleanup = undefined
      }
    },
    useRef<T>(initial: T): { current: T } {
      const target = slot()
      if (!target.ref) target.ref = { current: initial }
      return target.ref as { current: T }
    },
    useEffect(fn: () => (() => void) | undefined, deps?: unknown[]) {
      const target = slot()
      if (!depsChanged(target.deps, deps)) return
      target.deps = deps
      effects.push(() => {
        target.cleanup?.()
        target.cleanup = fn() ?? undefined
      })
    },
  }
})

vi.mock('react', () => {
  const api = {
    useRef: <T>(initial: T) => hookState.useRef(initial),
    useEffect: (fn: () => (() => void) | undefined, deps?: unknown[]) => hookState.useEffect(fn, deps),
  }
  return { ...api, default: api }
})

import { useInsetTurns } from '@/hooks/useInsetTurns'
import { InsetTurns } from '@/utils/insetTurns'
import { noteInterpolationWork } from '@/utils/interpolationWork'

let now = 0

function fakeViewer() {
  const scene = { preUpdate: new Cesium.Event(), postRender: new Cesium.Event() }
  const drawFrame = (workMs: number) => {
    scene.preUpdate.raiseEvent()
    now += workMs
    scene.postRender.raiseEvent()
  }
  const listeners = () => scene.preUpdate.numberOfListeners + scene.postRender.numberOfListeners
  return { viewer: { scene, isDestroyed: () => false } as unknown as Cesium.Viewer, drawFrame, listeners }
}

function render(viewer: Cesium.Viewer | null, options: { isInset: boolean; maxFps: number }) {
  hookState.begin()
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer above, one render per call
  useInsetTurns(viewer, options)
  hookState.runEffects()
}

beforeEach(() => {
  now = 1000
  hookState.reset()
  vi.stubGlobal('window', {})
  vi.spyOn(performance, 'now').mockImplementation(() => now)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('useInsetTurns', () => {
  it('creates nothing in an inset', () => {
    const { viewer, listeners } = fakeViewer()
    render(viewer, { isInset: true, maxFps: 60 })
    expect(window.__insetTurns).toBeUndefined()
    expect(listeners()).toBe(0)
  })

  it('reports each main frame with its work, and the cap and loop time of the moment, to one arbiter per viewer', () => {
    const { viewer, drawFrame } = fakeViewer()
    const mainFrame = vi.spyOn(InsetTurns.prototype, 'mainFrame')
    render(viewer, { isInset: false, maxFps: 60 })
    const arbiter = window.__insetTurns
    expect(arbiter).toBeInstanceOf(InsetTurns)
    noteInterpolationWork(2)
    drawFrame(12)

    render(viewer, { isInset: false, maxFps: 30 })
    noteInterpolationWork(3)
    drawFrame(7)

    expect(window.__insetTurns).toBe(arbiter)
    expect(mainFrame.mock.calls).toEqual([
      [12, 60, 2],
      [7, 30, 3],
    ])
  })

  it('removes its own arbiter and listeners on cleanup', () => {
    const { viewer, listeners } = fakeViewer()
    render(viewer, { isInset: false, maxFps: 60 })
    expect(listeners()).toBe(2)
    hookState.unmount()
    expect('__insetTurns' in window).toBe(false)
    expect(listeners()).toBe(0)
  })

  it('leaves a newer arbiter in place on cleanup', () => {
    render(fakeViewer().viewer, { isInset: false, maxFps: 60 })
    const newer = new InsetTurns(() => 0)
    window.__insetTurns = newer
    hookState.unmount()
    expect(window.__insetTurns).toBe(newer)
  })
})
