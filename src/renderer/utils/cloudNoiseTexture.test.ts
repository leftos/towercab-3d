import type * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface CubeOptions {
  context: unknown
  width: number
  flipY: boolean
  source: { arrayBufferView: Uint8Array; mipLevels: Uint8Array[] }
  sampler: { options: Record<string, unknown> }
}

const fakes = vi.hoisted(() => ({
  made: [] as { options: CubeOptions; destroyed: boolean }[],
  present: true,
  failAt: -1,
}))

vi.mock('cesium', () => {
  class Texture3D {
    destroyed = false
    constructor(readonly options: CubeOptions) {
      if (fakes.made.length === fakes.failAt) throw new Error('out of memory')
      fakes.made.push(this)
    }
    destroy() {
      this.destroyed = true
    }
  }
  class Sampler {
    constructor(readonly options: Record<string, unknown>) {}
  }
  return {
    VERSION: 'test',
    Texture: Texture3D,
    get Texture3D() {
      return fakes.present ? Texture3D : undefined
    },
    Sampler,
    PixelFormat: { RED: 'red', RG: 'rg' },
    PixelDatatype: { UNSIGNED_BYTE: 'byte' },
    TextureWrap: { REPEAT: 'repeat' },
    TextureMinificationFilter: { LINEAR_MIPMAP_LINEAR: 'mipmap' },
    TextureMagnificationFilter: { LINEAR: 'linear' },
  }
})

const context = { name: 'context' }
let destroyed = false
const viewer = { scene: { context }, isDestroyed: () => destroyed } as unknown as Cesium.Viewer

const answer = (length: number, ok = true) => ({
  ok,
  status: ok ? 200 : 404,
  arrayBuffer: async () => new ArrayBuffer(length),
})
const BYTES = { shape: 128 ** 3, detail: 32 ** 3, cells: 512 ** 2 * 2, storms: 512 ** 2 * 2 }
const sizeOf = (url: string) => Object.entries(BYTES).find(([name]) => url.includes(`/${name}-`))?.[1] ?? 0
const fetchCube = vi.fn(async (url: string) => answer(sizeOf(url)))

/** The module fresh, as a new window has it */
async function freshModule() {
  vi.resetModules()
  return import('@/utils/cloudNoiseTexture')
}

let errors: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  Object.assign(fakes, { present: true, failAt: -1 })
  fakes.made.length = 0
  destroyed = false
  fetchCube.mockClear()
  vi.stubGlobal('fetch', fetchCube)
  errors = vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('loadCloudNoise', () => {
  it('fetches every noise file once, however often it is asked', async () => {
    const { loadCloudNoise } = await freshModule()
    const [first, second] = await Promise.all([loadCloudNoise(), loadCloudNoise()])
    expect(second).toBe(first)
    expect(await loadCloudNoise()).toBe(first)
    expect(fetchCube.mock.calls.map(([url]) => url)).toEqual([
      './cloud-noise/shape-128.bin',
      './cloud-noise/detail-32.bin',
      './cloud-noise/cells-512.bin',
      './cloud-noise/storms-512.bin',
    ])
    expect(errors).not.toHaveBeenCalled()
  })

  it.each([
    ['is missing', async () => answer(0, false), 'HTTP 404'],
    ['is a page instead of noise', async () => answer(1200), '1200 bytes'],
    [
      'cannot be reached',
      async () => {
        throw new Error('offline')
      },
      'offline',
    ],
  ])('gives nothing and says so once when a file %s', async (_case, reply, reason) => {
    vi.stubGlobal('fetch', vi.fn(reply))
    const { loadCloudNoise } = await freshModule()
    expect(await loadCloudNoise()).toBeNull()
    expect(await loadCloudNoise()).toBeNull()
    expect(errors).toHaveBeenCalledTimes(1)
    expect(String(errors.mock.calls[0][1])).toContain(reason)
  })
})

describe('loadCloudNoise after a failure', () => {
  it('fetches once for callers that fail together, again on the next call, and says once that the noise is here', async () => {
    const said = vi.spyOn(console, 'log').mockImplementation(() => {})
    const failing = vi.fn(async () => answer(0, false))
    vi.stubGlobal('fetch', failing)
    const { loadCloudNoise } = await freshModule()
    expect(await Promise.all([loadCloudNoise(), loadCloudNoise()])).toEqual([null, null])
    expect(failing).toHaveBeenCalledTimes(4)
    expect(await Promise.all([loadCloudNoise(), loadCloudNoise()])).toEqual([null, null])
    expect(failing).toHaveBeenCalledTimes(8)
    expect(errors).toHaveBeenCalledTimes(1)
    expect(said).not.toHaveBeenCalled()

    vi.stubGlobal('fetch', fetchCube)
    const [first, second] = await Promise.all([loadCloudNoise(), loadCloudNoise()])
    expect(first).not.toBeNull()
    expect(second).toBe(first)
    expect(await loadCloudNoise()).toBe(first)
    expect(fetchCube).toHaveBeenCalledTimes(4)
    expect(said.mock.calls).toEqual([['[CloudNoise] The cloud noise is here after a retry']])
  })
})

describe('createCloudNoiseTextures', () => {
  const noise = {
    shape: new Uint8Array(128 ** 3).fill(9),
    detail: new Uint8Array(32 ** 3).fill(7),
    cells: new Uint8Array(512 ** 2 * 2).fill(5),
    storms: new Uint8Array(512 ** 2 * 2).fill(3),
  }

  it('makes one repeating texture of each on the viewer context, down to a single cell', async () => {
    const { createCloudNoiseTextures } = await freshModule()
    const textures = createCloudNoiseTextures(viewer, noise)
    expect([textures?.shape, textures?.detail, textures?.cells, textures?.storms]).toEqual(fakes.made)
    expect(fakes.made.map(({ options }) => options.width)).toEqual([128, 32, 512, 512])
    for (const { options } of fakes.made) {
      expect(options.context).toBe(context)
      expect(options.flipY).toBe(false)
      expect(options.sampler.options).toMatchObject({ wrapS: 'repeat', wrapT: 'repeat' })
    }
    expect(fakes.made.map(({ options }) => options.source.mipLevels.at(-1)?.length)).toEqual([1, 1, 2, 2])
    expect(fakes.made[0].options.sampler.options).toMatchObject({ wrapR: 'repeat' })
    expect(fakes.made[0].options.source.arrayBufferView).toBe(noise.shape)
  })

  it('gives nothing and says so once when Cesium has no Texture3D', async () => {
    fakes.present = false
    const { createCloudNoiseTextures } = await freshModule()
    expect(createCloudNoiseTextures(viewer, noise)).toBeNull()
    expect(createCloudNoiseTextures(viewer, noise)).toBeNull()
    expect(errors).toHaveBeenCalledTimes(1)
  })

  it.each([1, 2, 3])('leaves nothing behind when texture %i after the first cannot be made', async (failAt) => {
    fakes.failAt = failAt
    const { createCloudNoiseTextures } = await freshModule()
    expect(createCloudNoiseTextures(viewer, noise)).toBeNull()
    expect(fakes.made.map((texture) => texture.destroyed)).toEqual(Array(failAt).fill(true))
  })

  it('frees every texture, but none of a viewer that is already destroyed', async () => {
    const { createCloudNoiseTextures, destroyCloudNoiseTextures } = await freshModule()
    const textures = createCloudNoiseTextures(viewer, noise)
    if (!textures) throw new Error('no textures')
    destroyed = true
    destroyCloudNoiseTextures(viewer, textures)
    expect(fakes.made.map((texture) => texture.destroyed)).toEqual([false, false, false, false])
    destroyed = false
    destroyCloudNoiseTextures(viewer, textures)
    expect(fakes.made.map((texture) => texture.destroyed)).toEqual([true, true, true, true])
  })
})
