import type { Viewer } from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Drives `useTerrainQuality` without a DOM: react's hooks are replaced by a minimal renderer
 * that keeps refs and effect deps by call order and runs the queued effects after each render.
 */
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
      for (const run of effects.splice(0)) run()
    },
    reset() {
      for (const target of slots) target.cleanup?.()
      slots.length = 0
      index = 0
      effects = []
    },
    useRef(initial: unknown) {
      const target = slot()
      target.ref ??= { current: initial }
      return target.ref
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
    useEffect: (fn: () => (() => void) | undefined, deps?: unknown[]) => hookState.useEffect(fn, deps),
    useRef: (initial: unknown) => hookState.useRef(initial),
  }
  return { ...api, default: api }
})

import { useTerrainQuality } from '@/hooks/useTerrainQuality'

const FLUSH_FRAMES = 10

let frames: Array<() => void> = []

function stepFrames(count: number): void {
  for (let i = 0; i < count; i++) {
    for (const run of frames.splice(0)) run()
  }
}

function fakeViewer() {
  let destroyed = false
  const calls: string[] = []
  const globe = { maximumScreenSpaceError: 2, tileCacheSize: 100, show: true }
  const scene = {
    globe,
    requestRender: () => {
      calls.push('requestRender')
    },
    render: () => {
      calls.push('render')
    },
  }
  return {
    viewer: { isDestroyed: () => destroyed, scene } as unknown as Viewer,
    globe,
    calls,
    destroy: () => {
      destroyed = true
    },
  }
}

function useRendered(viewer: Viewer | null, screenSpaceError: number, tileCacheSize: number): void {
  hookState.begin()
  useTerrainQuality(viewer, screenSpaceError, tileCacheSize)
  hookState.runEffects()
}

const settled = (maximumScreenSpaceError: number, tileCacheSize: number) => ({
  maximumScreenSpaceError,
  tileCacheSize,
  show: true,
})
const FLUSHING = { maximumScreenSpaceError: 16, tileCacheSize: 1, show: false }

beforeEach(() => {
  frames = []
  vi.stubGlobal('requestAnimationFrame', (callback: () => void) => frames.push(callback))
})

afterEach(() => {
  hookState.reset()
  vi.unstubAllGlobals()
})

describe('useTerrainQuality', () => {
  it('holds the given error and cache size after mount, without a flush', () => {
    const { viewer, globe } = fakeViewer()
    useRendered(viewer, 16, 50)
    expect(globe).toEqual(settled(16, 50))
    expect(frames).toHaveLength(0)
  })

  it('writes a cache change alone at once', () => {
    const { viewer, globe } = fakeViewer()
    useRendered(viewer, 16, 50)
    useRendered(viewer, 16, 200)
    expect(globe).toEqual(settled(16, 200))
    expect(frames).toHaveLength(0)
  })

  it('hides the globe and empties the cache until an error change has flushed', () => {
    const { viewer, globe } = fakeViewer()
    useRendered(viewer, 16, 50)
    useRendered(viewer, 4, 50)
    stepFrames(FLUSH_FRAMES - 1)
    expect(globe).toEqual(FLUSHING)
    stepFrames(1)
    expect(globe).toEqual(settled(4, 50))
    expect(frames).toHaveLength(0)
  })

  it('ends at the new cache size when both change together', () => {
    const { viewer, globe } = fakeViewer()
    useRendered(viewer, 16, 50)
    useRendered(viewer, 4, 2000)
    expect(globe).toEqual(FLUSHING)
    stepFrames(FLUSH_FRAMES)
    expect(globe).toEqual(settled(4, 2000))
  })

  it('ends at the second of two quick error changes', () => {
    const { viewer, globe } = fakeViewer()
    useRendered(viewer, 16, 50)
    useRendered(viewer, 4, 50)
    stepFrames(3)
    useRendered(viewer, 1, 50)
    expect(globe).toEqual(FLUSHING)
    stepFrames(FLUSH_FRAMES)
    expect(globe).toEqual(settled(1, 50))
  })

  it('keeps a cache change made in the middle of a flush', () => {
    const { viewer, globe } = fakeViewer()
    useRendered(viewer, 16, 50)
    useRendered(viewer, 4, 50)
    stepFrames(3)
    useRendered(viewer, 4, 200)
    expect(globe).toEqual(FLUSHING)
    stepFrames(FLUSH_FRAMES)
    expect(globe).toEqual(settled(4, 200))
  })

  it('keeps both when error and cache change in the middle of a flush', () => {
    const { viewer, globe } = fakeViewer()
    useRendered(viewer, 16, 50)
    useRendered(viewer, 4, 50)
    stepFrames(3)
    useRendered(viewer, 1, 2000)
    stepFrames(FLUSH_FRAMES)
    expect(globe).toEqual(settled(1, 2000))
  })

  it('takes further changes after a flush has ended', () => {
    const { viewer, globe } = fakeViewer()
    useRendered(viewer, 16, 50)
    useRendered(viewer, 4, 50)
    stepFrames(FLUSH_FRAMES)
    useRendered(viewer, 4, 200)
    expect(globe).toEqual(settled(4, 200))
    useRendered(viewer, 1, 2000)
    stepFrames(FLUSH_FRAMES)
    expect(globe).toEqual(settled(1, 2000))
  })

  it('lets a viewer that replaces one in the middle of a flush take the next change', () => {
    const first = fakeViewer()
    const second = fakeViewer()
    useRendered(first.viewer, 16, 50)
    useRendered(first.viewer, 4, 50)
    stepFrames(3)
    first.destroy()
    useRendered(null, 4, 50)
    useRendered(second.viewer, 4, 50)
    expect(second.globe).toEqual(settled(4, 50))
    useRendered(second.viewer, 1, 200)
    stepFrames(FLUSH_FRAMES)
    expect(second.globe).toEqual(settled(1, 200))
    expect(frames).toHaveLength(0)
  })

  it('asks for each forced frame before rendering it', () => {
    const { viewer, calls } = fakeViewer()
    useRendered(viewer, 16, 50)
    useRendered(viewer, 4, 50)
    stepFrames(FLUSH_FRAMES - 1)
    expect(calls).toEqual(Array.from({ length: FLUSH_FRAMES - 1 }, () => ['requestRender', 'render']).flat())
  })
})
