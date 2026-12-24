import type * as Cesium from 'cesium'
import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * Drives `useViewportGraphics` without a DOM: react's hooks are replaced by a minimal renderer
 * that keeps refs and effect deps by call order and runs the queued effects after each render.
 */
const hookState = vi.hoisted(() => {
  interface Slot {
    deps?: unknown[]
    cleanup?: (() => void) | undefined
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
  }
  return { ...api, default: api }
})

import { useViewportGraphics } from '@/hooks/useViewportGraphics'
import type { ViewportGraphics } from '@/utils/viewportGraphics'

const OFF: ViewportGraphics = {
  msaaSamples: 1,
  fxaa: false,
  hdr: false,
  ambientOcclusion: false,
  preloadTiles: false,
  outlines: false,
  terrainScreenSpaceError: 16,
  tileCacheSize: 50,
}

const ALL_ON: ViewportGraphics = {
  msaaSamples: 4,
  fxaa: true,
  hdr: true,
  ambientOcclusion: true,
  preloadTiles: true,
  outlines: true,
  terrainScreenSpaceError: 2,
  tileCacheSize: 2000,
}

function recordingTarget<T extends Record<string, unknown>>(initial: T, writes: string[], prefix: string): T {
  const target = {} as T
  for (const key of Object.keys(initial) as Array<keyof T>) {
    let value = initial[key]
    Object.defineProperty(target, key, {
      enumerable: true,
      get: () => value,
      set: (next: unknown) => {
        writes.push(`${prefix}.${String(key)}`)
        value = next as T[keyof T]
      },
    })
  }
  return target
}

function fakeViewer(options: { destroyed?: boolean } = {}) {
  let destroyed = options.destroyed ?? false
  const writes: string[] = []
  const requestRender = vi.fn()
  const scene = recordingTarget(
    {
      msaaSamples: 1,
      highDynamicRange: false,
      frameState: { shadowState: { lastDirtyTime: 0 } },
      postProcessStages: {
        fxaa: recordingTarget({ enabled: false }, writes, 'fxaa'),
        ambientOcclusion: recordingTarget({ enabled: false }, writes, 'ao'),
      },
      globe: recordingTarget({ preloadAncestors: false, preloadSiblings: false }, writes, 'globe'),
      requestRender,
    },
    writes,
    'scene',
  )
  const raw = {
    isDestroyed: () => destroyed,
    shadows: false,
    shadowMap: { dirty: false },
    scene,
  }
  return {
    viewer: raw as unknown as Cesium.Viewer,
    raw,
    writes,
    requestRender,
    destroy: () => {
      destroyed = true
    },
  }
}

afterEach(() => {
  hookState.unmount()
  hookState.reset()
})

describe('useViewportGraphics', () => {
  it('writes only MSAA samples and requests one render when MSAA changes alone', () => {
    const { viewer, raw, writes, requestRender } = fakeViewer()
    hookState.begin()
    useViewportGraphics(viewer, OFF)
    hookState.runEffects()
    writes.length = 0
    requestRender.mockClear()

    hookState.begin()
    useViewportGraphics(viewer, { ...OFF, msaaSamples: 4 })
    hookState.runEffects()
    expect(raw.scene.msaaSamples).toBe(4)
    expect(writes).toEqual(['scene.msaaSamples'])
    expect(requestRender).toHaveBeenCalledTimes(1)

    writes.length = 0
    requestRender.mockClear()
    hookState.begin()
    useViewportGraphics(viewer, { ...OFF, msaaSamples: 4 })
    hookState.runEffects()
    expect(writes).toEqual([])
    expect(requestRender).not.toHaveBeenCalled()
  })

  it('writes only FXAA enabled and requests one render when FXAA changes alone', () => {
    const { viewer, raw, writes, requestRender } = fakeViewer()
    hookState.begin()
    useViewportGraphics(viewer, OFF)
    hookState.runEffects()
    writes.length = 0
    requestRender.mockClear()

    hookState.begin()
    useViewportGraphics(viewer, { ...OFF, fxaa: true })
    hookState.runEffects()
    expect(raw.scene.postProcessStages.fxaa.enabled).toBe(true)
    expect(writes).toEqual(['fxaa.enabled'])
    expect(requestRender).toHaveBeenCalledTimes(1)

    writes.length = 0
    requestRender.mockClear()
    hookState.begin()
    useViewportGraphics(viewer, { ...OFF, fxaa: true })
    hookState.runEffects()
    expect(writes).toEqual([])
    expect(requestRender).not.toHaveBeenCalled()
  })

  it('writes only ambient occlusion enabled and requests one render when it changes alone', () => {
    const { viewer, raw, writes, requestRender } = fakeViewer()
    hookState.begin()
    useViewportGraphics(viewer, OFF)
    hookState.runEffects()
    writes.length = 0
    requestRender.mockClear()

    hookState.begin()
    useViewportGraphics(viewer, { ...OFF, ambientOcclusion: true })
    hookState.runEffects()
    expect(raw.scene.postProcessStages.ambientOcclusion.enabled).toBe(true)
    expect(writes).toEqual(['ao.enabled'])
    expect(requestRender).toHaveBeenCalledTimes(1)

    writes.length = 0
    requestRender.mockClear()
    hookState.begin()
    useViewportGraphics(viewer, { ...OFF, ambientOcclusion: true })
    hookState.runEffects()
    expect(writes).toEqual([])
    expect(requestRender).not.toHaveBeenCalled()
  })

  it('advances the shadow lastDirtyTime counter on each HDR change with the shadow map disabled', () => {
    const { viewer, raw, writes, requestRender } = fakeViewer()
    hookState.begin()
    useViewportGraphics(viewer, OFF)
    hookState.runEffects()
    writes.length = 0
    requestRender.mockClear()

    hookState.begin()
    useViewportGraphics(viewer, { ...OFF, hdr: true })
    hookState.runEffects()
    expect(raw.scene.highDynamicRange).toBe(true)
    expect(raw.scene.frameState.shadowState.lastDirtyTime).toBe(1)
    expect(raw.shadowMap.dirty).toBe(false)
    expect(writes).toEqual(['scene.highDynamicRange'])
    expect(requestRender).toHaveBeenCalledTimes(1)

    writes.length = 0
    requestRender.mockClear()
    hookState.begin()
    useViewportGraphics(viewer, OFF)
    hookState.runEffects()
    expect(raw.scene.highDynamicRange).toBe(false)
    expect(raw.scene.frameState.shadowState.lastDirtyTime).toBe(2)
    expect(raw.shadowMap.dirty).toBe(false)
    expect(writes).toEqual(['scene.highDynamicRange'])
    expect(requestRender).toHaveBeenCalledTimes(1)

    writes.length = 0
    requestRender.mockClear()
    hookState.begin()
    useViewportGraphics(viewer, OFF)
    hookState.runEffects()
    expect(raw.scene.frameState.shadowState.lastDirtyTime).toBe(2)
    expect(writes).toEqual([])
    expect(requestRender).not.toHaveBeenCalled()
  })

  it('leaves the shadow lastDirtyTime counter alone when HDR is unchanged', () => {
    const { viewer, raw, writes, requestRender } = fakeViewer()
    hookState.begin()
    useViewportGraphics(viewer, OFF)
    hookState.runEffects()
    raw.scene.highDynamicRange = true
    writes.length = 0
    requestRender.mockClear()

    hookState.begin()
    useViewportGraphics(viewer, { ...OFF, hdr: true })
    hookState.runEffects()
    expect(raw.scene.highDynamicRange).toBe(true)
    expect(raw.scene.frameState.shadowState.lastDirtyTime).toBe(0)
    expect(writes).toEqual([])
    expect(requestRender).toHaveBeenCalledTimes(1)
  })

  it('writes both preload flags and requests one render when preload changes alone', () => {
    const { viewer, raw, writes, requestRender } = fakeViewer()
    hookState.begin()
    useViewportGraphics(viewer, OFF)
    hookState.runEffects()
    writes.length = 0
    requestRender.mockClear()

    hookState.begin()
    useViewportGraphics(viewer, { ...OFF, preloadTiles: true })
    hookState.runEffects()
    expect(raw.scene.globe.preloadAncestors).toBe(true)
    expect(raw.scene.globe.preloadSiblings).toBe(true)
    expect(writes).toEqual(['globe.preloadAncestors', 'globe.preloadSiblings'])
    expect(requestRender).toHaveBeenCalledTimes(1)

    writes.length = 0
    requestRender.mockClear()
    hookState.begin()
    useViewportGraphics(viewer, { ...OFF, preloadTiles: true })
    hookState.runEffects()
    expect(writes).toEqual([])
    expect(requestRender).not.toHaveBeenCalled()
  })

  it('does not touch a destroyed viewer', () => {
    const { viewer, raw, writes, requestRender } = fakeViewer({ destroyed: true })
    hookState.begin()
    useViewportGraphics(viewer, ALL_ON)
    hookState.runEffects()
    expect(writes).toEqual([])
    expect(raw.scene.msaaSamples).toBe(1)
    expect(raw.scene.highDynamicRange).toBe(false)
    expect(raw.scene.frameState.shadowState.lastDirtyTime).toBe(0)
    expect(raw.scene.postProcessStages.fxaa.enabled).toBe(false)
    expect(raw.scene.postProcessStages.ambientOcclusion.enabled).toBe(false)
    expect(raw.scene.globe.preloadAncestors).toBe(false)
    expect(raw.scene.globe.preloadSiblings).toBe(false)
    expect(requestRender).not.toHaveBeenCalled()
  })

  it('does nothing when the viewer is null', () => {
    hookState.begin()
    useViewportGraphics(null, ALL_ON)
    expect(() => hookState.runEffects()).not.toThrow()
  })
})
