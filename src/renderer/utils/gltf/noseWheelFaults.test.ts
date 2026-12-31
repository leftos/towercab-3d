// @vitest-environment node
/** What a clip that cannot be read costs the nose wheel, and which number formats can be read. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  box,
  buildGlb2,
  documentOf,
  type StoredAs,
  type TestClip,
  type TestNode,
  turn,
} from '@/utils/gltf/glbBuilder.test-support'
import { noseWheelAt } from '@/utils/gltf/noseWheel'
import { readNoseWheel } from '@/utils/gltf/noseWheelReader'

/** Plain integers, which glTF does not allow for a clip's values */
const UNREADABLE: StoredAs = { componentType: 5122 }

const NODES: TestNode[] = [
  { name: 'fuselage', box: box([0, 2, 0], [4, 4, 40]) },
  { name: 'leg', translation: [0, 0, -14], rotation: turn([1, 0, 0], 90), children: [2] },
  { name: 'wheel', translation: [0, -2, 0], box: box([0, 0, 0], [0.4, 1, 1]) },
]

const spin: TestClip = {
  name: 'c_tire',
  channels: [{ node: 2, path: 'rotation', keys: [0, 120, 240, 360].map((d) => [d, turn([1, 0, 0], d)]) }],
}

/** Swings the leg from its rest, folded aft, to straight down */
const gear = (stored?: StoredAs, byteStride?: number): TestClip => ({
  name: 'c_gear',
  stored,
  byteStride,
  channels: [
    {
      node: 1,
      path: 'rotation',
      keys: [
        [0, turn([1, 0, 0], 90)],
        [3, turn([1, 0, 0], 0)],
      ],
    },
  ],
})

/** Steers the leg from 30 to 90 degrees about the up axis, so that no value is negative and any format can hold it */
const steer = (stored?: StoredAs, byteStride?: number): TestClip => ({
  name: 'GEAR_STEER',
  stored,
  byteStride,
  channels: [{ node: 1, path: 'rotation', keys: [30, 60, 90].map((deg, i) => [i, turn([0, 1, 0], deg)]) }],
})

const read = (clips: TestClip[]) => readNoseWheel('mods/faulty.glb', documentOf(buildGlb2(NODES, clips)))

afterEach(() => {
  vi.restoreAllMocks()
})

describe('a clip that cannot be read', () => {
  it('costs only the steering when it is the steering clip', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const data = read([gear(), spin, steer(UNREADABLE)])
    expect(data?.steering).toBeNull()
    expect(data?.z.negative.rule).toBe(1)
    expect(data?.z.negative.wheel.along).toBeCloseTo(-14, 5)
    expect(logged).toHaveBeenCalledTimes(1)
    expect(logged.mock.calls[0].join(' ')).toContain('mods/faulty.glb')
  })

  it('leaves its parts at rest when it is a gear clip, and the rules and the steering go on', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const data = read([gear(UNREADABLE), spin, steer()])
    expect(data?.z.negative.rule).toBe(1)
    expect(data?.z.negative.wheel.along).toBeCloseTo(-16, 5)
    expect(data?.steering?.clip).toBe('GEAR_STEER')
    expect(logged).toHaveBeenCalledTimes(1)
    const line = logged.mock.calls[0].join(' ')
    expect(line).toContain('mods/faulty.glb')
    expect(line).toContain('c_gear')
  })

  it('costs nothing when a wheel clip turns a node the file does not have', () => {
    const lost: TestClip = { ...spin, channels: [...spin.channels, { ...spin.channels[0], node: 99 }] }
    const data = read([gear(), lost])
    expect(data?.z.negative.rule).toBe(1)
    expect(data?.z.negative.wheel.along).toBeCloseTo(-14, 5)
  })
})

describe('the keys of a clip', () => {
  it.each<[string, StoredAs, number]>([
    ['signed bytes', { componentType: 5120, normalized: true }, 1],
    ['unsigned bytes', { componentType: 5121, normalized: true }, 1],
    ['signed shorts', { componentType: 5122, normalized: true }, 0.01],
    ['unsigned shorts', { componentType: 5123, normalized: true }, 0.01],
  ])('are read as normalized %s, packed and strided', (_, stored, toleranceDeg) => {
    for (const byteStride of [undefined, 12]) {
      const data = read([gear(stored, byteStride), spin, steer(stored, byteStride)]) ?? expect.fail('nothing read')
      const { wheel, steering } = noseWheelAt(data, 0)
      expect(wheel.along).toBeCloseTo(-14, 3)
      expect(Math.abs((steering?.firstKeyDeg ?? 0) - 30)).toBeLessThan(toleranceDeg)
      expect(Math.abs((steering?.lastKeyDeg ?? 0) + 30)).toBeLessThan(toleranceDeg)
    }
  })

  it('stand for -1 at the least signed value too', () => {
    const nodes: TestNode[] = [
      NODES[0],
      { name: 'mount', translation: [0, 0, -14], children: [2] },
      { name: 'leg', children: [3] },
      NODES[2],
    ]
    const down: TestClip = {
      name: 'c_gear',
      stored: { componentType: 5122, normalized: true },
      channels: [
        {
          node: 2,
          path: 'translation',
          keys: [
            [0, [0, 0, 0]],
            [1, [0, -32768 / 32767, 0]],
          ],
        },
      ],
    }
    const roll: TestClip = { ...spin, channels: [{ ...spin.channels[0], node: 3 }] }
    const data = readNoseWheel('m.glb', documentOf(buildGlb2(nodes, [down, roll])))
    expect(data?.z.negative).toMatchObject({ rule: 1 })
    expect(data?.z.negative.wheel.up).toBeCloseTo(-3, 6)
  })
})
