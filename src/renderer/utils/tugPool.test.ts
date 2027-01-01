// @vitest-environment node
/** The slots the tug models are loaded into: who gets which, and what becomes of a load that fails or lands too late. */
import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createNodePoses, TUG_MOVING_NODES } from '@/utils/tugModel'
import { poseTugNodes, TUG_MODEL_URLS, TUG_POOL_SIZE, TugPool } from '@/utils/tugPool'

vi.mock('@/utils/environmentMap', () => ({ keepSkyAboveEllipsoid: () => {}, neutralEnvironmentMapOptions: () => ({}) }))

interface Load {
  url: string
  show: boolean | undefined
  onGltf: ((gltf: object) => void) | undefined
  land: () => Promise<FakeModel>
  fail: () => Promise<void>
}
type FakeModel = {
  ready: boolean
  show: boolean
  customShader: Cesium.CustomShader | undefined
  update: () => void
  destroy: ReturnType<typeof vi.fn>
}

const loads: Load[] = []
const shader = {} as Cesium.CustomShader
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

beforeEach(() => {
  loads.length = 0
  vi.spyOn(Cesium.Model, 'fromGltfAsync').mockImplementation(({ url, show, customShader, gltfCallback }) => {
    const { promise, resolve, reject } = Promise.withResolvers<Cesium.Model>()
    const land = async () => {
      const model: FakeModel = { ready: true, show: false, customShader, update: () => {}, destroy: vi.fn() }
      resolve(model as unknown as Cesium.Model)
      await settle()
      return model
    }
    const fail = async () => {
      reject(new Error('no such file'))
      await settle()
    }
    loads.push({ url: String(url), show, onGltf: gltfCallback, land, fail })
    return promise
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

function newPool() {
  const scene = { primitives: { add: vi.fn(), remove: vi.fn() } }
  const state = { isDestroyed: false }
  const viewer = { scene, isDestroyed: () => state.isDestroyed } as unknown as Cesium.Viewer
  const tracked: { key: string; load: Promise<boolean> }[] = []
  const pool = new TugPool(viewer, (key, load) => tracked.push({ key, load }), shader)
  return { pool, scene, state, tracked }
}

describe('the pool of tug models', () => {
  it('loads a model hidden for the first push, tells of the load and uses the model again for a later one', async () => {
    const { pool, tracked } = newPool()
    expect(loads).toHaveLength(0)
    expect(pool.modelFor('AAL1', 'towBar')).toBeNull()
    expect(pool.modelFor('AAL1', 'towBar')).toBeNull()
    expect(loads.map(({ url, show }) => [url, show])).toEqual([[TUG_MODEL_URLS.towBar, false]])
    expect(tracked.map(({ key }) => key)).toEqual([`model ${TUG_MODEL_URLS.towBar}`])

    const model = await loads[0].land()
    expect(await tracked[0].load).toBe(true)
    expect(pool.modelFor('AAL1', 'towBar')).toBe(model)
    model.show = true
    pool.keepOnly(new Set())
    expect(model.show).toBe(false)
    expect(pool.modelFor('AAL2', 'towBar')).toBe(model)
    expect(loads).toHaveLength(1)
  })

  it('takes a free slot of the same kind first, and else replaces the model of the other kind', async () => {
    const { pool, scene } = newPool()
    const callsigns = Array.from({ length: TUG_POOL_SIZE }, (_, i) => `AAL${i}`)
    for (const callsign of callsigns) pool.modelFor(callsign, callsign === 'AAL7' ? 'towbarless' : 'towBar')
    const models = []
    for (const load of loads) models.push(await load.land())
    pool.release('AAL3')
    pool.release('AAL7')

    expect(pool.modelFor('DAL1', 'towbarless')).toBe(models[7])
    expect(loads).toHaveLength(TUG_POOL_SIZE)
    expect(pool.modelFor('DAL2', 'towbarless')).toBeNull()
    expect(scene.primitives.remove).toHaveBeenCalledExactlyOnceWith(models[3])
    expect(loads[TUG_POOL_SIZE].url).toBe(TUG_MODEL_URLS.towbarless)
    expect(pool.modelFor('DAL3', 'towBar')).toBeNull()
    expect(loads).toHaveLength(TUG_POOL_SIZE + 1)
  })

  it('logs a failed load once and tries it again at the next push, not in the next frame', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { pool, tracked } = newPool()
    pool.modelFor('AAL1', 'towBar')
    await loads[0].fail()
    expect(await tracked[0].load).toBe(false)
    expect(pool.modelFor('AAL1', 'towBar')).toBeNull()
    pool.keepOnly(new Set())
    expect(pool.modelFor('AAL1', 'towBar')).toBeNull()
    expect(loads).toHaveLength(1)

    pool.endPush('AAL1')
    pool.modelFor('AAL1', 'towBar')
    expect(loads).toHaveLength(2)
    await loads[1].fail()
    expect(warn).toHaveBeenCalledOnce()
  })

  it('destroys a model that lands after the viewer or the pool is gone', async () => {
    const closed = newPool()
    closed.pool.modelFor('AAL1', 'towBar')
    closed.state.isDestroyed = true
    expect((await loads[0].land()).destroy).toHaveBeenCalledOnce()
    expect(closed.scene.primitives.add).not.toHaveBeenCalled()

    const switchedOff = newPool()
    switchedOff.pool.modelFor('AAL1', 'towBar')
    switchedOff.pool.destroy()
    expect((await loads[1].land()).destroy).toHaveBeenCalledOnce()
    expect(switchedOff.scene.primitives.add).not.toHaveBeenCalled()
  })

  it('destroys a model that lands in a slot the other kind has taken meanwhile', async () => {
    const { pool, scene } = newPool()
    for (let i = 0; i < TUG_POOL_SIZE; i++) pool.modelFor(`AAL${i}`, 'towBar')
    pool.release('AAL5')
    pool.modelFor('DAL1', 'towbarless')
    expect((await loads[5].land()).destroy).toHaveBeenCalledOnce()
    const model = await loads[TUG_POOL_SIZE].land()
    expect(pool.modelFor('DAL1', 'towbarless')).toBe(model)
    expect(scene.primitives.add).toHaveBeenCalledExactlyOnceWith(model)
  })
})

describe('the lamps of a tug model', () => {
  const glTF = (name: string) => ({ materials: [{ name, emissiveFactor: [1, 0.45, 0.05] }] })

  it('draws every landed model with the shader', async () => {
    const { pool } = newPool()
    pool.modelFor('AAL1', 'towBar')
    pool.modelFor('AAL2', 'towbarless')
    for (const load of loads) expect((await load.land()).customShader).toBe(shader)
  })

  it('marks the beacon as flashing while the model loads', () => {
    const { pool } = newPool()
    pool.modelFor('AAL1', 'towBar')
    const gltf = glTF('beacon')
    loads[0].onGltf?.(gltf)
    expect(gltf.materials[0].emissiveFactor).toEqual([-1, -0.45, -0.05])
  })

  it('warns once of a model that has no beacon, and draws it all the same', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { pool, scene } = newPool()
    pool.modelFor('AAL1', 'towBar')
    pool.modelFor('AAL2', 'towBar')
    for (const load of loads) load.onGltf?.(glTF('lamps'))
    const model = await loads[0].land()
    expect(warn).toHaveBeenCalledOnce()
    expect(scene.primitives.add).toHaveBeenCalledExactlyOnceWith(model)
  })
})

describe('the parts of a tug model', () => {
  it('names a node the model has not got', () => {
    const model = { getNode: () => undefined } as unknown as Cesium.Model
    const [first] = TUG_MOVING_NODES.towBar
    expect(() => poseTugNodes(model, 'towBar', createNodePoses())).toThrow(`no node ${first}`)
  })
})
