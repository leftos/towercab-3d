import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Field elevation becomes ellipsoidal height by a fixed 30 m undulation.
const GEOID_UNDULATION = 30
vi.mock('@/services/GeoidService', () => ({
  geoidService: { mslToEllipsoidal: (_lat: number, _lon: number, msl: number) => msl + GEOID_UNDULATION },
}))

const cesiumFakes = vi.hoisted(() => ({ fromGltfAsync: vi.fn(), sampleTerrainMostDetailed: vi.fn() }))
vi.mock('cesium', async (importOriginal) => {
  const actual = await importOriginal<typeof import('cesium')>()
  return {
    ...actual,
    Model: { fromGltfAsync: cesiumFakes.fromGltfAsync },
    sampleTerrainMostDetailed: cesiumFakes.sampleTerrainMostDetailed,
  }
})

import { addGroundedModel, type GroundReport } from '@/utils/groundedModel'

const TERRAIN = 12
let position = { lat: 37.6, lon: -122.4 }
/** The x translation of the matrix that `matrixAt` makes, an input beside the ground */
let shift = 0

/** A model that, like Cesium's, throws when it is destroyed twice. */
function fakeModel() {
  let destroyed = false
  const destroy = vi.fn(() => {
    if (destroyed) throw new Error('This object was destroyed')
    destroyed = true
  })
  const environmentMapManager = new Cesium.DynamicEnvironmentMapManager()
  return { modelMatrix: Cesium.Matrix4.IDENTITY, environmentMapManager, destroy, isDestroyed: () => destroyed }
}
type FakeModel = ReturnType<typeof fakeModel>

/** Cesium's draw lists of one frustum: per pass, the commands and how many of them the last frame wrote. */
interface FakeFrustum {
  commands: string[][]
  indices: number[]
}

/** A viewer that destroys a model it removes, and all it holds with itself; its scene throws from then on. */
function fakeViewer(terrainProvider: unknown) {
  let destroyed = false
  const held = new Set<FakeModel>()
  const live = () => {
    if (destroyed) throw new Error('This object was destroyed')
  }
  return {
    terrainProvider,
    isDestroyed: () => destroyed,
    destroy: () => {
      destroyed = true
      for (const model of held) model.destroy()
    },
    scene: {
      primitives: {
        add: vi.fn((model: FakeModel) => {
          live()
          held.add(model)
        }),
        remove: vi.fn((model: FakeModel) => {
          live()
          if (held.delete(model)) model.destroy()
        }),
      },
      globe: { getHeight: vi.fn((): number | undefined => undefined), terrainProviderChanged: new Cesium.Event() },
      requestRender: vi.fn(),
      postRender: new Cesium.Event(),
      _defaultView: { frustumCommandsList: [] } as { frustumCommandsList: FakeFrustum[] } | undefined,
    },
  }
}

/** Makes the model's load wait until the returned function lands it. */
function holdLoad(model: FakeModel): () => void {
  let land!: () => void
  cesiumFakes.fromGltfAsync.mockReturnValue(
    new Promise((resolve) => {
      land = () => resolve(model)
    }),
  )
  return () => land()
}

async function flush() {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

function deferredSample() {
  let resolve!: (value: { height: number }[]) => void
  const promise = new Promise<{ height: number }[]>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

/** Starts a model whose matrix carries `shift` as its x translation and the ground height as its z one. */
function start(viewer: ReturnType<typeof fakeViewer>, onGltf: ((gltf: object) => void) | undefined = undefined) {
  const onLoaded = vi.fn()
  const onFailed = vi.fn()
  const onGround = vi.fn<(ground: GroundReport) => void>()
  const handle = addGroundedModel({
    viewer: viewer as unknown as Cesium.Viewer,
    url: 'model.glb',
    label: { source: 'test', subject: 'KSFO' },
    position: () => position,
    fieldElevationFt: 0,
    matrixAt: (ground) => Cesium.Matrix4.fromTranslation(new Cesium.Cartesian3(shift, 0, ground)),
    shadows: Cesium.ShadowMode.DISABLED,
    customShader: undefined,
    onLoaded,
    onFailed,
    onGltf,
    onGround,
  })
  return { handle, onLoaded, onFailed, onGround }
}

function heightOf(model: { modelMatrix: Cesium.Matrix4 }): number {
  return model.modelMatrix[14]
}

beforeEach(() => {
  position = { lat: 37.6, lon: -122.4 }
  shift = 0
  cesiumFakes.fromGltfAsync.mockReset()
  cesiumFakes.sampleTerrainMostDetailed.mockReset()
  cesiumFakes.sampleTerrainMostDetailed.mockResolvedValue([{ height: TERRAIN }])
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('addGroundedModel', () => {
  it('adds the model on the sampled terrain and reports that ground', async () => {
    const model = fakeModel()
    cesiumFakes.fromGltfAsync.mockResolvedValue(model)
    const viewer = fakeViewer({})
    const { handle, onLoaded } = start(viewer)
    await flush()
    expect(viewer.scene.primitives.add).toHaveBeenCalledExactlyOnceWith(model)
    expect(onLoaded).toHaveBeenCalledExactlyOnceWith(model, TERRAIN)
    expect(heightOf(model)).toBe(TERRAIN)
    expect(handle.groundHeight()).toBe(TERRAIN)
  })

  it('keeps the sky light of a landed model above the ellipsoid', async () => {
    const model = fakeModel()
    cesiumFakes.fromGltfAsync.mockResolvedValue(model)
    start(fakeViewer({}))
    await flush()

    model.environmentMapManager.position = Cesium.Cartesian3.fromDegrees(position.lon, position.lat, -29)

    const held = Cesium.Cartographic.fromCartesian(model.environmentMapManager.position as Cesium.Cartesian3)
    expect(held.height).toBeCloseTo(5, 6)
  })

  it('lands a load in flight on terrain that arrived meanwhile', async () => {
    const model = fakeModel()
    let land!: (value: unknown) => void
    cesiumFakes.fromGltfAsync.mockReturnValue(
      new Promise((resolve) => {
        land = resolve
      }),
    )
    const viewer = fakeViewer(undefined)
    const { handle } = start(viewer)
    expect(handle.groundHeight()).toBe(GEOID_UNDULATION)
    viewer.terrainProvider = {}
    viewer.scene.globe.terrainProviderChanged.raiseEvent()
    await flush()
    land(model)
    await flush()
    expect(cesiumFakes.fromGltfAsync).toHaveBeenCalledTimes(1)
    expect(heightOf(model)).toBe(TERRAIN)
  })

  it('destroys a model that lands after dispose and never adds it', async () => {
    const model = fakeModel()
    let land!: (value: unknown) => void
    cesiumFakes.fromGltfAsync.mockReturnValue(
      new Promise((resolve) => {
        land = resolve
      }),
    )
    const viewer = fakeViewer(undefined)
    const { handle, onLoaded } = start(viewer)
    handle.dispose()
    land(model)
    await flush()
    expect(model.destroy).toHaveBeenCalledTimes(1)
    expect(viewer.scene.primitives.add).not.toHaveBeenCalled()
    expect(onLoaded).not.toHaveBeenCalled()
    expect(viewer.scene.globe.terrainProviderChanged.numberOfListeners).toBe(0)
  })

  it('removes and destroys a loaded model once, however often it is disposed', async () => {
    const model = fakeModel()
    cesiumFakes.fromGltfAsync.mockResolvedValue(model)
    const viewer = fakeViewer({})
    const { handle } = start(viewer)
    await flush()
    handle.dispose()
    handle.dispose()
    expect(viewer.scene.primitives.remove).toHaveBeenCalledExactlyOnceWith(model)
    expect(model.destroy).toHaveBeenCalledTimes(1)
  })

  it('disposes of a model after its viewer was destroyed', async () => {
    const model = fakeModel()
    cesiumFakes.fromGltfAsync.mockResolvedValue(model)
    const viewer = fakeViewer({})
    const { handle } = start(viewer)
    await flush()
    viewer.destroy()
    expect(() => handle.dispose()).not.toThrow()
    expect(model.destroy).toHaveBeenCalledTimes(1)
  })

  it('destroys a model that lands after its viewer was destroyed', async () => {
    const model = fakeModel()
    const land = holdLoad(model)
    const viewer = fakeViewer(undefined)
    const { onLoaded, onFailed } = start(viewer)
    viewer.destroy()
    land()
    await flush()
    expect(model.destroy).toHaveBeenCalledTimes(1)
    expect(onLoaded).not.toHaveBeenCalled()
    expect(onFailed).not.toHaveBeenCalled()
  })

  it('never loads the model when disposed while the terrain sample is pending', async () => {
    const { handle } = start(fakeViewer({}))
    handle.dispose()
    await flush()
    expect(cesiumFakes.sampleTerrainMostDetailed).toHaveBeenCalledTimes(1)
    expect(cesiumFakes.fromGltfAsync).not.toHaveBeenCalled()
  })

  it('warns and places on the field elevation when the terrain sample fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const model = fakeModel()
    cesiumFakes.fromGltfAsync.mockResolvedValue(model)
    const error = new Error('no tile')
    cesiumFakes.sampleTerrainMostDetailed.mockRejectedValue(error)
    start(fakeViewer({}))
    await flush()
    expect(heightOf(model)).toBe(GEOID_UNDULATION)
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      '[test] Failed to sample terrain for KSFO; placing on the field elevation:',
      error,
    )
  })

  it('reports a failed load and adds nothing', async () => {
    const error = new Error('404')
    cesiumFakes.fromGltfAsync.mockRejectedValue(error)
    const viewer = fakeViewer({})
    const { onLoaded, onFailed } = start(viewer)
    await flush()
    expect(onFailed).toHaveBeenCalledExactlyOnceWith(error)
    expect(onLoaded).not.toHaveBeenCalled()
    expect(viewer.scene.primitives.add).not.toHaveBeenCalled()
  })

  it('hands the glTF to the caller', async () => {
    const model = fakeModel()
    cesiumFakes.fromGltfAsync.mockResolvedValue(model)
    const onGltf = vi.fn<(gltf: object) => void>()
    start(fakeViewer({}), onGltf)
    await flush()
    expect(cesiumFakes.fromGltfAsync).toHaveBeenCalledWith(expect.objectContaining({ gltfCallback: onGltf }))
    const gltf = { materials: [] }
    cesiumFakes.fromGltfAsync.mock.calls[0][0].gltfCallback?.(gltf)
    expect(onGltf).toHaveBeenCalledExactlyOnceWith(gltf)
  })

  it('moves a landed model when the ground changes', async () => {
    const model = fakeModel()
    cesiumFakes.fromGltfAsync.mockResolvedValue(model)
    const viewer = fakeViewer({})
    const { handle, onLoaded } = start(viewer)
    await flush()
    expect(heightOf(model)).toBe(TERRAIN)

    cesiumFakes.sampleTerrainMostDetailed.mockReturnValueOnce(Promise.resolve([{ height: 13 }]))
    viewer.scene.globe.terrainProviderChanged.raiseEvent()
    await flush()

    expect(heightOf(model)).toBe(13)
    expect(handle.groundHeight()).toBe(13)
    expect(cesiumFakes.fromGltfAsync).toHaveBeenCalledTimes(1)
    expect(onLoaded).toHaveBeenCalledTimes(1)
    expect(viewer.scene.requestRender).toHaveBeenCalled()
  })

  it('follows a second and a third change', async () => {
    const model = fakeModel()
    cesiumFakes.fromGltfAsync.mockResolvedValue(model)
    const viewer = fakeViewer({})
    const { handle } = start(viewer)
    await flush()

    for (const height of [13, 14]) {
      cesiumFakes.sampleTerrainMostDetailed.mockReturnValueOnce(Promise.resolve([{ height }]))
      viewer.scene.globe.terrainProviderChanged.raiseEvent()
      await flush()
      expect(heightOf(model)).toBe(height)
      expect(handle.groundHeight()).toBe(height)
    }
  })

  it.each(['newer first', 'older first'])(
    'keeps the newest of two samples whichever resolves first: %s',
    async (order) => {
      const model = fakeModel()
      cesiumFakes.fromGltfAsync.mockResolvedValue(model)
      const viewer = fakeViewer({})
      const { handle } = start(viewer)
      await flush()

      const first = deferredSample()
      const second = deferredSample()
      cesiumFakes.sampleTerrainMostDetailed.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
      viewer.scene.globe.terrainProviderChanged.raiseEvent()
      viewer.scene.globe.terrainProviderChanged.raiseEvent()
      if (order === 'newer first') {
        second.resolve([{ height: 14 }])
        await flush()
        expect(heightOf(model)).toBe(14)
        first.resolve([{ height: 13 }])
        await flush()
      } else {
        first.resolve([{ height: 13 }])
        await flush()
        expect(heightOf(model)).toBe(TERRAIN)
        expect(handle.groundHeight()).toBe(TERRAIN)
        second.resolve([{ height: 14 }])
        await flush()
      }

      expect(heightOf(model)).toBe(14)
      expect(handle.groundHeight()).toBe(14)
    },
  )

  it('lands on the newest ground when it changes before the first sample resolves', async () => {
    const model = fakeModel()
    cesiumFakes.fromGltfAsync.mockResolvedValue(model)
    let resolveFirst!: (value: { height: number }[]) => void
    let resolveSecond!: (value: { height: number }[]) => void
    cesiumFakes.sampleTerrainMostDetailed
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveFirst = resolve
        }),
      )
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveSecond = resolve
        }),
      )
    const viewer = fakeViewer({})
    const { handle } = start(viewer)

    viewer.scene.globe.terrainProviderChanged.raiseEvent()
    resolveSecond([{ height: 13 }])
    await flush()
    expect(heightOf(model)).toBe(13)
    expect(cesiumFakes.fromGltfAsync).toHaveBeenCalledTimes(1)

    resolveFirst([{ height: 12 }])
    await flush()
    expect(heightOf(model)).toBe(13)
    expect(handle.groundHeight()).toBe(13)
    expect(cesiumFakes.fromGltfAsync).toHaveBeenCalledTimes(1)
  })

  it.each(['a rejected sample', 'a sample with no height'])(
    'keeps its ground when a later sample fails or has no height: %s',
    async (kind) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const model = fakeModel()
      cesiumFakes.fromGltfAsync.mockResolvedValue(model)
      const viewer = fakeViewer({})
      const { handle } = start(viewer)
      await flush()
      const error = new Error('no tile')

      if (kind === 'a rejected sample') {
        cesiumFakes.sampleTerrainMostDetailed.mockRejectedValueOnce(error)
      } else {
        cesiumFakes.sampleTerrainMostDetailed.mockResolvedValueOnce([{ height: undefined }])
      }
      viewer.scene.globe.terrainProviderChanged.raiseEvent()
      await flush()

      expect(cesiumFakes.sampleTerrainMostDetailed).toHaveBeenCalledTimes(2)
      expect(heightOf(model)).toBe(TERRAIN)
      expect(handle.groundHeight()).toBe(TERRAIN)
      if (kind === 'a rejected sample') {
        expect(warn).toHaveBeenCalledExactlyOnceWith(
          '[test] Failed to sample terrain for KSFO; keeping the ground it stands on:',
          error,
        )
      } else {
        expect(warn).not.toHaveBeenCalled()
      }
    },
  )

  it('ignores the ellipsoid stand-in', async () => {
    const model = fakeModel()
    cesiumFakes.fromGltfAsync.mockResolvedValue(model)
    const viewer = fakeViewer({})
    const { handle } = start(viewer)
    await flush()

    viewer.terrainProvider = new Cesium.EllipsoidTerrainProvider()
    viewer.scene.globe.terrainProviderChanged.raiseEvent()
    await flush()
    expect(cesiumFakes.sampleTerrainMostDetailed).toHaveBeenCalledTimes(1)
    expect(heightOf(model)).toBe(TERRAIN)
    expect(handle.groundHeight()).toBe(TERRAIN)

    cesiumFakes.sampleTerrainMostDetailed.mockReturnValueOnce(Promise.resolve([{ height: 13 }]))
    viewer.terrainProvider = {}
    viewer.scene.globe.terrainProviderChanged.raiseEvent()
    await flush()
    expect(cesiumFakes.sampleTerrainMostDetailed).toHaveBeenCalledTimes(2)
    expect(heightOf(model)).toBe(13)
    expect(handle.groundHeight()).toBe(13)
  })

  it('stops listening when disposed', async () => {
    const model = fakeModel()
    cesiumFakes.fromGltfAsync.mockResolvedValue(model)
    const viewer = fakeViewer({})
    const { handle } = start(viewer)
    await flush()
    expect(viewer.scene.globe.terrainProviderChanged.numberOfListeners).toBe(1)

    handle.dispose()
    expect(viewer.scene.globe.terrainProviderChanged.numberOfListeners).toBe(0)

    viewer.scene.globe.terrainProviderChanged.raiseEvent()
    await flush()
    expect(cesiumFakes.sampleTerrainMostDetailed).toHaveBeenCalledTimes(1)
  })

  it('touches nothing on an event after its viewer was destroyed', async () => {
    const model = fakeModel()
    cesiumFakes.fromGltfAsync.mockResolvedValue(model)
    const viewer = fakeViewer({})
    start(viewer)
    await flush()

    viewer.destroy()
    expect(() => viewer.scene.globe.terrainProviderChanged.raiseEvent()).not.toThrow()
    await flush()
    expect(cesiumFakes.sampleTerrainMostDetailed).toHaveBeenCalledTimes(1)
  })

  it('samples at the position the model stands on now', async () => {
    const model = fakeModel()
    cesiumFakes.fromGltfAsync.mockResolvedValue(model)
    const viewer = fakeViewer({})
    const { handle } = start(viewer)
    await flush()
    expect(heightOf(model)).toBe(TERRAIN)

    const moved = { lat: 38.1, lon: -121.9 }
    position = moved
    cesiumFakes.sampleTerrainMostDetailed.mockReturnValueOnce(Promise.resolve([{ height: 15 }]))
    viewer.scene.globe.terrainProviderChanged.raiseEvent()
    await flush()

    const lastCall = cesiumFakes.sampleTerrainMostDetailed.mock.calls.at(-1)
    const [provider, positions] = lastCall as [unknown, Cesium.Cartographic[]]
    expect(provider).toBe(viewer.terrainProvider)
    expect(positions[0].latitude).toBeCloseTo(Cesium.Math.toRadians(moved.lat), 6)
    expect(positions[0].longitude).toBeCloseTo(Cesium.Math.toRadians(moved.lon), 6)
    expect(heightOf(model)).toBe(15)
    expect(handle.groundHeight()).toBe(15)
  })

  it.each(['a rejected sample', 'a sample with no height'])(
    'places a model without terrain on the field elevation and keeps it on %s',
    async (kind) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const model = fakeModel()
      cesiumFakes.fromGltfAsync.mockResolvedValue(model)
      const viewer = fakeViewer(new Cesium.EllipsoidTerrainProvider())
      viewer.scene.globe.getHeight.mockReturnValue(0.5)
      const { handle } = start(viewer)
      await flush()
      expect(cesiumFakes.sampleTerrainMostDetailed).not.toHaveBeenCalled()
      expect(heightOf(model)).toBe(GEOID_UNDULATION)
      expect(handle.groundHeight()).toBe(GEOID_UNDULATION)

      const error = new Error('no tile')
      if (kind === 'a rejected sample') {
        cesiumFakes.sampleTerrainMostDetailed.mockRejectedValueOnce(error)
      } else {
        cesiumFakes.sampleTerrainMostDetailed.mockResolvedValueOnce([{ height: undefined }])
      }
      viewer.terrainProvider = {}
      viewer.scene.globe.terrainProviderChanged.raiseEvent()
      await flush()

      expect(cesiumFakes.sampleTerrainMostDetailed).toHaveBeenCalledTimes(1)
      expect(heightOf(model)).toBe(GEOID_UNDULATION)
      expect(handle.groundHeight()).toBe(GEOID_UNDULATION)
      if (kind === 'a rejected sample') {
        expect(warn).toHaveBeenCalledExactlyOnceWith(
          '[test] Failed to sample terrain for KSFO; keeping the ground it stands on:',
          error,
        )
      } else {
        expect(warn).not.toHaveBeenCalled()
      }
    },
  )

  it('keeps a pending sample when a stand-in provider event arrives', async () => {
    const model = fakeModel()
    cesiumFakes.fromGltfAsync.mockResolvedValue(model)
    const pending = deferredSample()
    cesiumFakes.sampleTerrainMostDetailed.mockReturnValueOnce(pending.promise)
    const viewer = fakeViewer({})
    const { handle } = start(viewer)

    viewer.terrainProvider = new Cesium.EllipsoidTerrainProvider()
    viewer.scene.globe.terrainProviderChanged.raiseEvent()
    expect(cesiumFakes.sampleTerrainMostDetailed).toHaveBeenCalledTimes(1)

    pending.resolve([{ height: 13 }])
    await flush()
    expect(heightOf(model)).toBe(13)
    expect(handle.groundHeight()).toBe(13)
  })

  it('samples the new provider after a terrain provider change', async () => {
    const model = fakeModel()
    cesiumFakes.fromGltfAsync.mockResolvedValue(model)
    const firstProvider = {}
    const viewer = fakeViewer(firstProvider)
    const { handle } = start(viewer)
    await flush()

    const secondProvider = {}
    viewer.terrainProvider = secondProvider
    cesiumFakes.sampleTerrainMostDetailed.mockReturnValueOnce(Promise.resolve([{ height: 13 }]))
    viewer.scene.globe.terrainProviderChanged.raiseEvent()
    await flush()

    const lastCall = cesiumFakes.sampleTerrainMostDetailed.mock.calls.at(-1)
    expect(lastCall?.[0]).toBe(secondProvider)
    expect(lastCall?.[1]).toHaveLength(1)
    expect(heightOf(model)).toBe(13)
    expect(handle.groundHeight()).toBe(13)
  })

  it('leaves a pending re-sample untouched when the viewer is destroyed', async () => {
    const model = fakeModel()
    cesiumFakes.fromGltfAsync.mockResolvedValue(model)
    const viewer = fakeViewer({})
    const { handle } = start(viewer)
    await flush()

    const pending = deferredSample()
    cesiumFakes.sampleTerrainMostDetailed.mockReturnValueOnce(pending.promise)
    viewer.scene.globe.terrainProviderChanged.raiseEvent()
    viewer.destroy()
    expect(() => pending.resolve([{ height: 14 }])).not.toThrow()
    await flush()

    expect(heightOf(model)).toBe(TERRAIN)
    expect(handle.groundHeight()).toBe(TERRAIN)
    expect(viewer.scene.requestRender).not.toHaveBeenCalled()
  })
})

const SAMPLING: GroundReport = { kind: 'sampling' }
const UNKNOWN: GroundReport = { kind: 'unknown' }
const sampled = (height: number): GroundReport => ({ kind: 'sampled', height })

describe('a model whose place changes', () => {
  /** A landed model and its handle. */
  async function landOne() {
    const model = fakeModel()
    cesiumFakes.fromGltfAsync.mockResolvedValue(model)
    const viewer = fakeViewer({})
    const started = start(viewer)
    await flush()
    return { model, viewer, ...started }
  }

  it('is written the matrix of its new place on the same ground, and asks for a frame', async () => {
    const { model, viewer, handle } = await landOne()
    shift = 4

    handle.reposition()

    expect(model.modelMatrix[12]).toBe(4)
    expect(heightOf(model)).toBe(TERRAIN)
    expect(viewer.scene.requestRender).toHaveBeenCalledTimes(1)
    expect(cesiumFakes.sampleTerrainMostDetailed).toHaveBeenCalledTimes(1)
  })

  it('is left alone before it lands, and lands at the place that holds by then', async () => {
    const model = fakeModel()
    const land = holdLoad(model)
    const viewer = fakeViewer({})
    const { handle } = start(viewer)
    await flush()
    shift = 4

    handle.reposition()

    expect(model.modelMatrix).toBe(Cesium.Matrix4.IDENTITY)
    expect(viewer.scene.requestRender).not.toHaveBeenCalled()
    land()
    await flush()
    expect(model.modelMatrix[12]).toBe(4)
  })

  it('stands on the newest answer for the place that holds when the ground is asked for', async () => {
    const { model, handle } = await landOne()
    const [first, second] = [deferredSample(), deferredSample()]
    cesiumFakes.sampleTerrainMostDetailed.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)

    handle.resample()
    position = { lat: 38.1, lon: -121.9 }
    handle.resample()
    second.resolve([{ height: 14 }])
    await flush()
    first.resolve([{ height: 13 }])
    await flush()

    const [, [at]] = cesiumFakes.sampleTerrainMostDetailed.mock.lastCall as [unknown, Cesium.Cartographic[]]
    expect(at.latitude).toBeCloseTo(Cesium.Math.toRadians(38.1), 9)
    expect(at.longitude).toBeCloseTo(Cesium.Math.toRadians(-121.9), 9)
    expect(heightOf(model)).toBe(14)
  })

  it('asks for no ground without real terrain', () => {
    holdLoad(fakeModel())
    const { handle } = start(fakeViewer(new Cesium.EllipsoidTerrainProvider()))
    handle.resample()
    expect(cesiumFakes.sampleTerrainMostDetailed).not.toHaveBeenCalled()
  })

  it('reports a sample on its way and its answer, also at a later terrain change', async () => {
    const { viewer, onGround } = await landOne()
    expect(onGround.mock.calls).toEqual([[SAMPLING], [sampled(TERRAIN)]])
    const pending = deferredSample()
    cesiumFakes.sampleTerrainMostDetailed.mockReturnValueOnce(pending.promise)
    onGround.mockClear()

    viewer.scene.globe.terrainProviderChanged.raiseEvent()
    expect(onGround.mock.calls).toEqual([[SAMPLING]])
    pending.resolve([{ height: 13 }])
    await flush()

    expect(onGround.mock.calls).toEqual([[SAMPLING], [sampled(13)]])
  })

  it('reports an unknown ground at a start without real terrain, and when it is asked again', async () => {
    const model = fakeModel()
    cesiumFakes.fromGltfAsync.mockResolvedValue(model)
    const { handle, onGround } = start(fakeViewer(new Cesium.EllipsoidTerrainProvider()))
    await flush()
    expect(heightOf(model)).toBe(GEOID_UNDULATION)
    expect(onGround.mock.calls).toEqual([[UNKNOWN]])
    handle.resample()
    expect(onGround.mock.calls).toEqual([[UNKNOWN], [UNKNOWN]])
  })

  it.each([
    ['first', 'fails', GEOID_UNDULATION],
    ['first', 'has no height', 7],
    ['later', 'fails', TERRAIN],
    ['later', 'has no height', TERRAIN],
  ])('reports an unknown ground when the %s sample %s', async (which, how, ground) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const model = fakeModel()
    cesiumFakes.fromGltfAsync.mockResolvedValue(model)
    const viewer = fakeViewer({})
    viewer.scene.globe.getHeight.mockReturnValue(how === 'fails' ? undefined : 7)
    const spoil = () => {
      if (how === 'fails') cesiumFakes.sampleTerrainMostDetailed.mockRejectedValueOnce(new Error('no tile'))
      else cesiumFakes.sampleTerrainMostDetailed.mockResolvedValueOnce([{ height: undefined }])
    }
    if (which === 'first') spoil()
    const { handle, onGround } = start(viewer)
    await flush()
    if (which === 'later') {
      onGround.mockClear()
      spoil()
      handle.resample()
      await flush()
    }

    expect(onGround.mock.calls).toEqual([[SAMPLING], [UNKNOWN]])
    expect(heightOf(model)).toBe(ground)
  })

  it('reports the ground before it lands, and nothing at the landing', async () => {
    const land = holdLoad(fakeModel())
    const { onLoaded, onGround } = start(fakeViewer({}))
    await flush()
    expect(onGround.mock.calls).toEqual([[SAMPLING], [sampled(TERRAIN)]])

    land()
    await flush()

    expect(onLoaded).toHaveBeenCalledTimes(1)
    expect(onGround).toHaveBeenCalledTimes(2)
  })

  it.each(['answers', 'fails'])('reports nothing of an outdated sample that %s last', async (how) => {
    const { handle, onGround } = await landOne()
    const newest = deferredSample()
    let settleFirst!: () => void
    const first = new Promise((resolve, reject) => {
      settleFirst = () => (how === 'fails' ? reject(new Error('no tile')) : resolve([{ height: 13 }]))
    })
    cesiumFakes.sampleTerrainMostDetailed.mockReturnValueOnce(first).mockReturnValueOnce(newest.promise)
    onGround.mockClear()
    handle.resample()
    handle.resample()
    newest.resolve([{ height: 14 }])
    await flush()

    settleFirst()
    await flush()

    expect(onGround.mock.calls).toEqual([[SAMPLING], [SAMPLING], [sampled(14)]])
  })

  it('stands on a ground it is given, and reports nothing', async () => {
    const { model, viewer, handle, onGround } = await landOne()

    handle.standOn(20)

    expect(heightOf(model)).toBe(20)
    expect(handle.groundHeight()).toBe(20)
    expect(viewer.scene.requestRender).toHaveBeenCalledTimes(1)
    handle.reposition()
    expect(onGround).toHaveBeenCalledTimes(2)
  })

  it('is left alone after dispose', async () => {
    const { model, viewer, handle, onGround } = await landOne()
    handle.dispose()
    viewer.scene.requestRender.mockClear()
    shift = 4

    handle.reposition()
    handle.standOn(20)
    handle.resample()
    await flush()

    expect(model.modelMatrix[12]).toBe(0)
    expect(heightOf(model)).toBe(TERRAIN)
    expect(handle.groundHeight()).toBe(TERRAIN)
    expect(viewer.scene.requestRender).not.toHaveBeenCalled()
    expect(cesiumFakes.sampleTerrainMostDetailed).toHaveBeenCalledTimes(1)
    expect(onGround).toHaveBeenCalledTimes(2)
  })
})

/** Draws one frame as Cesium's View does: each pass's count restarts at 0 and the old commands are written over. */
function drawFrame(viewer: ReturnType<typeof fakeViewer>, passCommands: string[][][]): void {
  viewer.scene._defaultView?.frustumCommandsList.forEach((frustum, f) => {
    passCommands[f].forEach((written, pass) => {
      frustum.indices[pass] = written.length
      frustum.commands[pass].splice(0, written.length, ...written)
    })
  })
  viewer.scene.postRender.raiseEvent()
}

/** Starts models on one viewer and lands them. */
async function startLanded(viewer: ReturnType<typeof fakeViewer>, count: number) {
  const handles = []
  for (let i = 0; i < count; i++) {
    cesiumFakes.fromGltfAsync.mockResolvedValueOnce(fakeModel())
    handles.push(start(viewer).handle)
  }
  await flush()
  return handles
}

describe('draw lists after a model is removed', () => {
  const oldLists = (): FakeFrustum[] => [
    { commands: [['a', 'old', 'old'], ['old']], indices: [3, 1] },
    {
      commands: [
        ['old', 'old'],
        ['b', 'old'],
      ],
      indices: [2, 2],
    },
  ]

  it('cuts each pass of each frustum to the count the next frame wrote', async () => {
    const viewer = fakeViewer({})
    viewer.scene._defaultView = { frustumCommandsList: oldLists() }
    const [handle] = await startLanded(viewer, 1)

    handle.dispose()
    drawFrame(viewer, [
      [['a'], []],
      [[], ['b']],
    ])
    expect(viewer.scene.requestRender).toHaveBeenCalled()

    expect(viewer.scene._defaultView.frustumCommandsList.map(({ commands }) => commands)).toEqual([
      [['a'], []],
      [[], ['b']],
    ])
  })

  it('stops listening after that frame', async () => {
    const viewer = fakeViewer({})
    viewer.scene._defaultView = { frustumCommandsList: oldLists() }
    const handles = await startLanded(viewer, 2)

    for (const handle of handles) handle.dispose()
    viewer.scene.postRender.raiseEvent()

    expect(viewer.scene.postRender.numberOfListeners).toBe(0)
  })

  it('logs once and throws nothing without Cesium’s draw lists', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const viewer = fakeViewer({})
    viewer.scene._defaultView = undefined
    const handles = await startLanded(viewer, 2)

    expect(() => {
      for (const handle of handles) {
        handle.dispose()
        viewer.scene.postRender.raiseEvent()
      }
    }).not.toThrow()

    expect(error).toHaveBeenCalledExactlyOnceWith(
      "[GroundedModel] Cesium's private field _defaultView.frustumCommandsList is missing, " +
        'so removed models stay in memory until their draw slots are reused',
    )
  })

  it('adds no listener when disposed before the model lands', async () => {
    const land = holdLoad(fakeModel())
    const viewer = fakeViewer(undefined)
    const { handle } = start(viewer)

    handle.dispose()
    land()
    await flush()

    expect(viewer.scene.postRender.numberOfListeners).toBe(0)
  })
})
