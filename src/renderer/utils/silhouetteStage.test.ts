import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SilhouetteRefs } from '@/hooks/useCesiumViewer'

interface FakeEdgeDetection {
  uniforms: Record<string, unknown>
  selected: unknown[]
}

interface FakeComposite {
  enabled: boolean
  destroy: () => void
}

const cesiumFakes = vi.hoisted(() => {
  const edgeStages: FakeEdgeDetection[] = []
  const composites: FakeComposite[] = []
  let failCreate = false
  return {
    edgeStages,
    composites,
    setFailCreate(value: boolean) {
      failCreate = value
    },
    createEdgeDetectionStage: vi.fn(() => {
      const stage: FakeEdgeDetection = { uniforms: {}, selected: [] }
      edgeStages.push(stage)
      return stage
    }),
    createSilhouetteStage: vi.fn((_edges: unknown[]) => {
      if (failCreate) throw new Error('shader compile failed')
      const composite: FakeComposite = { enabled: false, destroy: vi.fn() }
      composites.push(composite)
      return composite
    }),
  }
})

vi.mock('cesium', async (importOriginal) => {
  const actual = await importOriginal<typeof import('cesium')>()
  return {
    ...actual,
    PostProcessStageLibrary: {
      createEdgeDetectionStage: cesiumFakes.createEdgeDetectionStage,
      createSilhouetteStage: cesiumFakes.createSilhouetteStage,
    },
  }
})

import { attachSilhouetteStage } from '@/utils/silhouetteStage'

interface ViewerHandle {
  viewer: Cesium.Viewer
  stages: unknown[]
  add: ReturnType<typeof vi.fn>
  remove: ReturnType<typeof vi.fn>
  requestRender: ReturnType<typeof vi.fn>
  destroy: () => void
}

function fakeViewer(options: { shaderCache?: boolean } = {}): ViewerHandle {
  let destroyed = false
  const stages: unknown[] = []
  const add = vi.fn((stage: unknown) => {
    stages.push(stage)
    return stage
  })
  const remove = vi.fn((stage: unknown) => {
    const index = stages.indexOf(stage)
    if (index < 0) return false
    stages.splice(index, 1)
    ;(stage as FakeComposite).destroy()
    return true
  })
  const requestRender = vi.fn()
  const scene = {
    context: options.shaderCache === false ? {} : { _shaderCache: {} },
    postProcessStages: { add, remove },
    requestRender,
  }
  const viewer = {
    isDestroyed: () => destroyed,
    scene,
  } as unknown as Cesium.Viewer
  return {
    viewer,
    stages,
    add,
    remove,
    requestRender,
    destroy: () => {
      destroyed = true
    },
  }
}

function makeRefs(): SilhouetteRefs {
  return { edgeDetection: { current: null }, silhouetteStage: { current: null } }
}

function frameQueue() {
  const queue: FrameRequestCallback[] = []
  const nextFrame = vi.fn((callback: FrameRequestCallback) => {
    queue.push(callback)
    return queue.length
  })
  const run = (count: number) => {
    for (let i = 0; i < count; i++) {
      const callback = queue.shift()
      if (!callback) return
      callback(0)
    }
  }
  return { nextFrame, run }
}

describe('attachSilhouetteStage', () => {
  let warnSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    cesiumFakes.edgeStages.length = 0
    cesiumFakes.composites.length = 0
    cesiumFakes.setFailCreate(false)
    cesiumFakes.createEdgeDetectionStage.mockClear()
    cesiumFakes.createSilhouetteStage.mockClear()
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    warnSpy.mockRestore()
  })

  it('creates one composite after the fifth frame and sets both refs', () => {
    const viewer = fakeViewer()
    const refs = makeRefs()
    const frames = frameQueue()
    const cleanup = attachSilhouetteStage(viewer.viewer, refs, frames.nextFrame)

    frames.run(4)
    expect(cesiumFakes.composites).toHaveLength(0)
    expect(viewer.stages).toHaveLength(0)

    frames.run(1)
    expect(cesiumFakes.composites).toHaveLength(1)
    expect(viewer.stages).toEqual([cesiumFakes.composites[0]])
    const edge = cesiumFakes.edgeStages[0]
    expect(refs.edgeDetection.current).toBe(edge)
    expect(refs.silhouetteStage.current).toBe(cesiumFakes.composites[0])
    expect(refs.silhouetteStage.current?.enabled).toBe(true)
    expect(edge.uniforms.color).toBe(Cesium.Color.BLACK)
    expect(edge.uniforms.length).toBe(0.5)
    expect(edge.selected).toEqual([])
    expect(viewer.requestRender).toHaveBeenCalled()
    cleanup()
  })

  it('removes the composite and nulls both refs when cleaned up', () => {
    const viewer = fakeViewer()
    const refs = makeRefs()
    const frames = frameQueue()
    const cleanup = attachSilhouetteStage(viewer.viewer, refs, frames.nextFrame)
    frames.run(5)
    expect(viewer.stages).toHaveLength(1)
    viewer.requestRender.mockClear()

    cleanup()
    expect(viewer.remove).toHaveBeenCalledWith(cesiumFakes.composites[0])
    expect(viewer.stages).toHaveLength(0)
    expect(refs.edgeDetection.current).toBeNull()
    expect(refs.silhouetteStage.current).toBeNull()
    expect(viewer.requestRender).toHaveBeenCalled()
  })

  it('creates nothing when cleaned up before the fifth frame, then or later', () => {
    const viewer = fakeViewer()
    const refs = makeRefs()
    const frames = frameQueue()
    const cleanup = attachSilhouetteStage(viewer.viewer, refs, frames.nextFrame)
    frames.run(2)

    cleanup()
    frames.run(10)
    expect(cesiumFakes.composites).toHaveLength(0)
    expect(cesiumFakes.createEdgeDetectionStage).not.toHaveBeenCalled()
    expect(viewer.stages).toHaveLength(0)
    expect(refs.edgeDetection.current).toBeNull()
    expect(refs.silhouetteStage.current).toBeNull()
    expect(viewer.remove).not.toHaveBeenCalled()
  })

  it('creates exactly one composite when switched on, off and on inside five frames', () => {
    const viewer = fakeViewer()
    const refs = makeRefs()
    const frames = frameQueue()
    const cleanupFirst = attachSilhouetteStage(viewer.viewer, refs, frames.nextFrame)
    frames.run(2)

    cleanupFirst()
    const cleanupSecond = attachSilhouetteStage(viewer.viewer, refs, frames.nextFrame)
    frames.run(10)
    expect(cesiumFakes.composites).toHaveLength(1)
    expect(viewer.stages).toEqual([cesiumFakes.composites[0]])
    expect(refs.silhouetteStage.current).toBe(cesiumFakes.composites[0])
    expect(viewer.remove).not.toHaveBeenCalled()
    cleanupSecond()
  })

  it('creates nothing and does not throw when the viewer is destroyed before the fifth frame', () => {
    const viewer = fakeViewer()
    const refs = makeRefs()
    const frames = frameQueue()
    const cleanup = attachSilhouetteStage(viewer.viewer, refs, frames.nextFrame)
    frames.run(2)

    viewer.destroy()
    expect(() => frames.run(5)).not.toThrow()
    expect(cesiumFakes.composites).toHaveLength(0)
    expect(viewer.stages).toHaveLength(0)
    expect(() => cleanup()).not.toThrow()
    expect(refs.edgeDetection.current).toBeNull()
    expect(refs.silhouetteStage.current).toBeNull()
    expect(viewer.remove).not.toHaveBeenCalled()
  })

  it('skips the remove call and nulls the refs when the viewer was destroyed before cleanup', () => {
    const viewer = fakeViewer()
    const refs = makeRefs()
    const frames = frameQueue()
    const cleanup = attachSilhouetteStage(viewer.viewer, refs, frames.nextFrame)
    frames.run(5)
    expect(viewer.stages).toHaveLength(1)

    viewer.destroy()
    viewer.requestRender.mockClear()
    cleanup()
    expect(viewer.remove).not.toHaveBeenCalled()
    expect(refs.edgeDetection.current).toBeNull()
    expect(refs.silhouetteStage.current).toBeNull()
    expect(viewer.requestRender).not.toHaveBeenCalled()
  })

  it('warns and leaves the refs null when the shader cache is missing', () => {
    const viewer = fakeViewer({ shaderCache: false })
    const refs = makeRefs()
    const frames = frameQueue()
    const cleanup = attachSilhouetteStage(viewer.viewer, refs, frames.nextFrame)
    frames.run(5)

    expect(warnSpy).toHaveBeenCalledWith('[useCesiumViewer] Shader cache not ready, skipping silhouette stage')
    expect(viewer.requestRender).not.toHaveBeenCalled()
    expect(cesiumFakes.composites).toHaveLength(0)
    expect(refs.edgeDetection.current).toBeNull()
    expect(refs.silhouetteStage.current).toBeNull()
    expect(() => cleanup()).not.toThrow()
    expect(viewer.remove).not.toHaveBeenCalled()
  })

  it('warns and leaves the refs null when creating the stage throws', () => {
    cesiumFakes.setFailCreate(true)
    const viewer = fakeViewer()
    const refs = makeRefs()
    const frames = frameQueue()
    const cleanup = attachSilhouetteStage(viewer.viewer, refs, frames.nextFrame)
    frames.run(5)

    expect(warnSpy).toHaveBeenCalledWith('[useCesiumViewer] Failed to create silhouette stage:', expect.any(Error))
    expect(cesiumFakes.composites).toHaveLength(0)
    expect(viewer.stages).toHaveLength(0)
    expect(refs.edgeDetection.current).toBeNull()
    expect(refs.silhouetteStage.current).toBeNull()
    expect(() => cleanup()).not.toThrow()
    expect(viewer.remove).not.toHaveBeenCalled()
  })
})
