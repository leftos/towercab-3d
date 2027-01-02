// @vitest-environment node
/** The lowest point of a model: its lowest vertex, which the box of a part that is posed turned reaches below. */
import { describe, expect, it } from 'vitest'
import { computeMinYAtGearState, parseExtendedNodes } from '@/utils/gltf/groundDataComputation'
import type { Animation } from '@/utils/gltf/types'

type Vec3 = [number, number, number]

/** A primitive known by its box alone: its accessor has no buffer view */
interface TestBox {
  min: Vec3
  max: Vec3
}

/** A primitive with its positions in the buffer, its accessor's min and max taken from them */
interface TestVertices {
  vertices: Vec3[]
  /** Bytes from one vertex to the next in the buffer view; packed when absent */
  byteStride?: number
  /** Fields that replace those of the built accessor and of its buffer view; undefined drops one */
  accessor?: Record<string, unknown>
  view?: Record<string, unknown>
}

interface TestNode {
  name?: string
  translation?: Vec3
  rotation?: number[]
  primitives: (TestBox | TestVertices)[]
}

/** The quaternion of a turn about the model's long axis */
function turn(degrees: number): number[] {
  const half = (degrees * Math.PI) / 360
  return [0, 0, Math.sin(half), Math.cos(half)]
}

/** A glTF 2.0 document of nodes without parents, and its buffer */
function buildDocument(nodes: TestNode[]): { json: object; bin: DataView } {
  const data: number[] = []
  const accessors: object[] = []
  const bufferViews: object[] = []
  const addPrimitive = (primitive: TestBox | TestVertices): object => {
    if ('min' in primitive) {
      accessors.push({ componentType: 5126, count: 8, type: 'VEC3', ...primitive })
    } else {
      const { vertices, byteStride, accessor, view } = primitive
      const padding: number[] = Array((byteStride ?? 12) / 4 - 3).fill(Number.NaN)
      const byteOffset = data.length * 4
      // NaN between the vertices, so a reader that ignores the stride cannot pass by luck
      for (const v of vertices) data.push(...v, ...padding)
      const byteLength = data.length * 4 - byteOffset
      bufferViews.push({
        buffer: 0,
        byteOffset,
        byteLength,
        ...(byteStride === undefined ? {} : { byteStride }),
        ...view,
      })
      const along = (pick: (...values: number[]) => number) =>
        [0, 1, 2].map((axis) => pick(...vertices.map((v) => v[axis])))
      const bounds = { min: along(Math.min), max: along(Math.max) }
      const bufferView = bufferViews.length - 1
      accessors.push({ bufferView, componentType: 5126, count: vertices.length, type: 'VEC3', ...bounds, ...accessor })
    }
    return { attributes: { POSITION: accessors.length - 1 } }
  }
  const meshes = nodes.map(({ primitives }) => ({ primitives: primitives.map(addPrimitive) }))
  const json = {
    nodes: nodes.map(({ primitives, ...node }, mesh) => ({ ...node, mesh })),
    meshes,
    accessors,
    bufferViews,
  }
  return { json, bin: new DataView(new Float32Array(data).buffer) }
}

const TURNED = turn(45)

/** A flat disc of eight points across the long axis, so that a turn of 45 degrees leaves its lowest point at -radius */
const disc = (radius: number): TestVertices => ({
  vertices: Array.from({ length: 8 }, (_, i) => [
    radius * Math.cos((i * Math.PI) / 4),
    radius * Math.sin((i * Math.PI) / 4),
    0,
  ]),
})

/** A wheel whose lowest points are at a height */
const wheel = (bottom: number): TestNode => ({
  name: 'wheel',
  primitives: [
    {
      vertices: [
        [-0.2, bottom, 0],
        [0.2, bottom, 0],
        [0, bottom + 1, 0],
      ],
    },
  ],
})

function lowest(nodes: TestNode[], clips: Animation[] = [], progress = 1): number {
  const { json, bin } = buildDocument(nodes)
  return computeMinYAtGearState(parseExtendedNodes(json), clips, progress, json, bin)
}

describe('the lowest point of a model', () => {
  it('is the wheel under a turned disc whose box reaches lower', () => {
    expect(lowest([{ rotation: TURNED, primitives: [disc(2)] }, wheel(-2.5)])).toBeCloseTo(-2.5, 5)
  })

  it('is the vertex of a turned disc that reaches below the wheel', () => {
    expect(lowest([{ rotation: TURNED, primitives: [disc(2)] }, wheel(-1.5)])).toBeCloseTo(-2, 5)
  })

  it.each([
    [0, -1],
    [1, -3 * Math.SQRT1_2],
  ])('is posed by the gear clip, at progress %s', (progress, height) => {
    const leg: TestNode = {
      name: 'leg',
      primitives: [
        {
          vertices: [
            [0, 0, 0],
            [3, 0, 0],
            [0, -1, 0],
          ],
        },
      ],
    }
    const keys = [
      { time: 0, value: turn(0) },
      { time: 1, value: turn(-45) },
    ]
    const clip: Animation = {
      name: 'c_gear',
      duration: 1,
      tracks: new Map([['leg', { translationKeys: [], rotationKeys: keys, scaleKeys: [] }]]),
    }
    expect(lowest([leg], [clip], progress)).toBeCloseTo(height, 5)
  })

  it('is the foot of an upright part', () => {
    expect(lowest([{ translation: [0, -1, 0], primitives: [disc(2)] }])).toBeCloseTo(-3, 5)
  })

  it.each([undefined, 24])('is read from positions with a stride of %s', (byteStride) => {
    expect(lowest([{ rotation: TURNED, primitives: [{ ...disc(2), byteStride }] }])).toBeCloseTo(-2, 5)
  })

  it.each<[string, Partial<TestVertices>]>([
    ['have no buffer view', { accessor: { bufferView: undefined } }],
    ['are sparse', { accessor: { sparse: { count: 1 } } }],
    ['are no floats', { accessor: { componentType: 5123 } }],
    ['end past their view', { view: { byteLength: 84 } }],
    ['lie in another buffer', { view: { buffer: 1 } }],
    ['are compressed', { view: { extensions: { EXT_meshopt_compression: {} } } }],
  ])('takes the box of a part whose positions %s', (_, fault) => {
    const height = lowest([{ rotation: TURNED, primitives: [{ ...disc(2), ...fault }] }])
    expect(height).toBeCloseTo(-4 * Math.SQRT1_2, 5)
  })

  it('skips a vertex that is no number', () => {
    const { vertices } = disc(2)
    const broken: TestVertices = {
      vertices: [[Number.NaN, Number.NaN, 0], ...vertices],
      accessor: { min: [-2, -2, 0], max: [2, 2, 0] },
    }
    expect(lowest([{ rotation: TURNED, primitives: [broken] }])).toBeCloseTo(-2, 5)
  })

  it('takes the box of a primitive with no vertex that is a number', () => {
    const broken: TestVertices = {
      vertices: [[Number.NaN, Number.NaN, Number.NaN]],
      accessor: { min: [-2, -2, 0], max: [2, 2, 0] },
    }
    const height = lowest([{ rotation: TURNED, primitives: [disc(1), broken] }])
    expect(height).toBeCloseTo(-4 * Math.SQRT1_2, 5)
  })

  it('takes the box of the one primitive of a mesh that cannot be read', () => {
    const unread: TestBox = { min: [-0.5, -3, 0], max: [0.5, 0, 0] }
    const height = lowest([{ rotation: TURNED, primitives: [disc(2), unread] }])
    expect(height).toBeCloseTo(-3.5 * Math.SQRT1_2, 5)
  })
})
