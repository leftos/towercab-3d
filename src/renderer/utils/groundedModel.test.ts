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

import { addGroundedModel } from '@/utils/groundedModel'

const TERRAIN = 12

/** A model that, like Cesium's, throws when it is destroyed twice. */
function fakeModel() {
  let destroyed = false
  const destroy = vi.fn(() => {
    if (destroyed) throw new Error('This object was destroyed')
    destroyed = true
  })
  return { modelMatrix: Cesium.Matrix4.IDENTITY, destroy, isDestroyed: () => destroyed }
}
type FakeModel = ReturnType<typeof fakeModel>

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
      globe: { getHeight: vi.fn(() => undefined), terrainProviderChanged: new Cesium.Event() },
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

/** Starts a model whose matrix carries the ground height as its z translation. */
function start(viewer: ReturnType<typeof fakeViewer>, onGltf: ((gltf: object) => void) | undefined = undefined) {
  const onLoaded = vi.fn()
  const onFailed = vi.fn()
  const handle = addGroundedModel({
    viewer: viewer as unknown as Cesium.Viewer,
    url: 'model.glb',
    label: { source: 'test', subject: 'KSFO' },
    lat: 37.6,
    lon: -122.4,
    fieldElevationFt: 0,
    matrixAt: (ground) => Cesium.Matrix4.fromTranslation(new Cesium.Cartesian3(0, 0, ground)),
    shadows: Cesium.ShadowMode.DISABLED,
    customShader: undefined,
    onLoaded,
    onFailed,
    onGltf,
  })
  return { handle, onLoaded, onFailed }
}

function heightOf(model: { modelMatrix: Cesium.Matrix4 }): number {
  return model.modelMatrix[14]
}

beforeEach(() => {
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
})
