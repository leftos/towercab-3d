// @vitest-environment node
/** The ground heights read from a model file, and which files are downloaded again. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { box, buildGlb1, buildGlb2, turn } from '@/utils/gltf/glbBuilder.test-support'
import {
  clearAnimationCache,
  getModelGroundData,
  parseAnimationSetFromUrl,
  parseGroundDataFromUrl,
} from '@/utils/gltfAnimationParser'

/** The lowest point of the built-in 737-800 file */
const B738_MIN = -2.196799993515014

const files = new Map<string, ArrayBuffer>()
const fetched = vi.fn(async (url: string) => {
  const body = files.get(url)
  return { ok: body !== undefined, statusText: body ? 'OK' : 'Not Found', arrayBuffer: async () => body }
})

beforeEach(() => {
  files.clear()
  clearAnimationCache()
  fetched.mockClear()
  vi.stubGlobal('fetch', fetched)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** A fuselage whose wheel hangs 3 m lower on a leg that a gear clip swings down */
const withGear = (): ArrayBuffer =>
  buildGlb2(
    [
      { name: 'body', box: box([0, 0, 0], [4, 4, 30]) },
      { name: 'leg', translation: [0, -1, -10], rotation: turn([1, 0, 0], 90), children: [2] },
      { name: 'wheel', translation: [0, -3, 0], box: box([0, 0, 0], [0.4, 1, 1]) },
    ],
    [
      {
        name: 'c_gear',
        channels: [
          {
            node: 1,
            path: 'rotation',
            keys: [
              [0, turn([1, 0, 0], 90)],
              [2, [0, 0, 0, 1]],
            ],
          },
        ],
      },
    ],
  )

describe('the lowest point of a model file', () => {
  it('follows the gear clip of a glTF 2.0 file', async () => {
    files.set('m.glb', withGear())
    const data = await parseGroundDataFromUrl('m.glb')
    expect(data?.gearUpMinY).toBeCloseTo(-2, 5)
    expect(data?.gearDownMinY).toBeCloseTo(-4.5, 5)
  })

  it('comes with the names of its nodes and the scale of model_scale', async () => {
    files.set('m.glb', withGear())
    expect((await parseGroundDataFromUrl('m.glb'))?.nodes).toEqual({ names: ['body', 'leg', 'wheel'], scale: 1 })
    const scaled = { name: 'model_scale', scale: [0.82, 0.82, 0.82], children: [0] }
    files.set('small.glb', buildGlb2([{ name: 'body', box: box([0, 0, 0], [4, 4, 30]) }, scaled], []))
    expect((await parseGroundDataFromUrl('small.glb'))?.nodes).toEqual({ names: ['body', 'model_scale'], scale: 0.82 })
  })

  it('is one figure for a glTF 1.0 file, from the axis most parts are low on', async () => {
    files.set(
      'old.glb',
      buildGlb1(
        { a: { boxes: [{ min: [-20, -30, -2.5], max: [20, 10, 3] }] }, b: { boxes: [box([0, 9, -1], [1, 1, 1])] } },
        ['a', 'b'],
      ),
    )
    expect(await parseGroundDataFromUrl('old.glb')).toMatchObject({ gearUpMinY: -2.5, gearDownMinY: -2.5 })
  })

  it('takes the thinnest axis of a glTF 1.0 file with no low part, held at 4 m', async () => {
    files.set('odd.glb', buildGlb1({ a: { boxes: [{ min: [-20, -30, -9], max: [20, 10, 8] }] } }, ['a']))
    expect(await parseGroundDataFromUrl('odd.glb')).toMatchObject({ gearUpMinY: -4, gearDownMinY: -4 })
  })

  it('stays as it is for a built-in model', async () => {
    const bytes = readFileSync(resolve(import.meta.dirname, '../src/renderer/public/b738.glb'))
    files.set('./b738.glb', new Uint8Array(bytes).buffer)
    const data = await parseGroundDataFromUrl('./b738.glb')
    expect(data?.gearUpMinY).toBeCloseTo(B738_MIN, 5)
    expect(data?.gearDownMinY).toBeCloseTo(B738_MIN, 5)
    expect(getModelGroundData('./b738.glb')).toBe(data)
  })
})

describe('the nose wheel beside the ground heights', () => {
  it('is read from the same download', async () => {
    files.set('m.glb', withGear())
    const data = await parseGroundDataFromUrl('m.glb')
    expect(data?.noseWheel?.z.negative).toMatchObject({ tip: -15, rule: 2 })
    expect(fetched).toHaveBeenCalledTimes(1)
  })

  it('leaves the heights standing when it cannot be read, and the file does not count as failed', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    files.set('empty.glb', buildGlb2([{ name: 'nothing' }]))
    const data = await parseGroundDataFromUrl('empty.glb')
    const nodes = { names: ['nothing'], scale: 1 }
    expect(data).toEqual({ gearUpMinY: 0, gearDownMinY: 0, noseWheel: null, nodes })
    expect(logged.mock.calls[0][0]).toContain('empty.glb')
    expect(getModelGroundData('empty.glb')).toBe(data)
  })
})

describe('downloading a model file again', () => {
  const broken = (): ArrayBuffer =>
    new TextEncoder().encode('<html>this is no model, but it did download</html>').buffer

  it('does not happen for a file that cannot be read', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    files.set('broken.glb', broken())
    expect(await parseGroundDataFromUrl('broken.glb')).toBeNull()
    expect(await parseGroundDataFromUrl('broken.glb')).toBeNull()
    expect(fetched).toHaveBeenCalledTimes(1)
    expect(logged).toHaveBeenCalledTimes(1)
    expect(logged.mock.calls[0].join(' ')).toContain('broken.glb')
  })

  it('does not happen for a file that was read', async () => {
    files.set('m.glb', withGear())
    const first = await parseGroundDataFromUrl('m.glb')
    expect(first).not.toBeNull()
    expect(await parseGroundDataFromUrl('m.glb')).toBe(first)
    expect(fetched).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['its address', 'broken.glb'],
    ['everything', undefined],
  ])('happens once %s is cleared', async (_, cleared) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    files.set('broken.glb', broken())
    await parseGroundDataFromUrl('broken.glb')
    clearAnimationCache(cleared)
    files.set('broken.glb', withGear())
    expect(await parseGroundDataFromUrl('broken.glb')).not.toBeNull()
    expect(fetched).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['ground data', parseGroundDataFromUrl],
    ['animations', parseAnimationSetFromUrl],
  ])('happens for %s once its address is cleared while it still fails, and for no other address', async (_, parse) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    files.set('other.glb', withGear())
    const other = await parse('other.glb')
    const failing = parse('m.glb')

    clearAnimationCache('m.glb')
    expect(await failing).toBeNull()
    files.set('m.glb', withGear())

    expect(await parse('m.glb')).not.toBeNull()
    expect(await parse('other.glb')).toBe(other)
    expect(fetched.mock.calls.map(([url]) => url)).toEqual(['other.glb', 'm.glb', 'm.glb'])
  })
})
