/**
 * Builds small glTF binaries for tests: meshes, a node tree and keyed clips.
 * A box mesh carries no vertices, only its accessor's min and max; a mesh of vertices carries both.
 */

import type { ModelDocument } from '@/utils/gltf/noseWheelReader'

type Vec3 = [number, number, number]

/** A box mesh by its two corners, in the node's own space */
export interface TestBox {
  min: Vec3
  max: Vec3
}

/** A primitive with its positions in the binary chunk, its accessor's min and max taken from them */
export interface TestVertices {
  vertices: Vec3[]
  /** Bytes from one vertex to the next in the buffer view; packed when absent */
  byteStride?: number
  /** Fields that replace those of the built accessor and of its buffer view; undefined drops one */
  accessor?: Record<string, unknown>
  view?: Record<string, unknown>
}

export type TestPrimitive = TestBox | TestVertices

export interface TestNode {
  name?: string
  translation?: Vec3
  rotation?: number[]
  scale?: Vec3
  matrix?: number[]
  children?: number[]
  box?: TestBox
  /** The primitives of the node's mesh, in place of `box` */
  primitives?: TestPrimitive[]
}

export interface TestChannel {
  node: number
  path: 'translation' | 'rotation' | 'scale'
  /** One time and value per key */
  keys: [time: number, value: number[]][]
}

export interface TestClip {
  name: string
  channels: TestChannel[]
  /** Bytes from one value to the next in the buffer view; packed when absent */
  byteStride?: number
  /** How the values are stored; as floats when absent */
  stored?: StoredAs
}

/** A number format of glTF 2.0. Integers without `normalized` are no valid animation values. */
export interface StoredAs {
  componentType: 5120 | 5121 | 5122 | 5123 | 5126
  normalized?: boolean
}

const FLOATS: StoredAs = { componentType: 5126 }

/** The bytes of one value, integers scaled so that their greatest stands for 1 */
function encode(value: number, { componentType }: StoredAs): Uint8Array {
  switch (componentType) {
    case 5120:
      return new Uint8Array(new Int8Array([Math.round(value * 127)]).buffer)
    case 5121:
      return new Uint8Array([Math.round(value * 255)])
    case 5122:
      return new Uint8Array(new Int16Array([Math.round(value * 32767)]).buffer)
    case 5123:
      return new Uint8Array(new Uint16Array([Math.round(value * 65535)]).buffer)
    default:
      return new Uint8Array(new Float32Array([value]).buffer)
  }
}

const GLB_MAGIC = 0x46546c67
const JSON_CHUNK = 0x4e4f534a
const BIN_CHUNK = 0x004e4942

/** A box around a centre */
export function box(center: Vec3, size: Vec3): TestBox {
  return {
    min: [center[0] - size[0] / 2, center[1] - size[1] / 2, center[2] - size[2] / 2],
    max: [center[0] + size[0] / 2, center[1] + size[1] / 2, center[2] + size[2] / 2],
  }
}

/** The smallest box that holds some points */
function boundsOf(points: Vec3[]): TestBox {
  const along = (pick: (...values: number[]) => number): Vec3 => [
    pick(...points.map((p) => p[0])),
    pick(...points.map((p) => p[1])),
    pick(...points.map((p) => p[2])),
  ]
  return { min: along(Math.min), max: along(Math.max) }
}

/** The quaternion of a turn about an axis, counterclockwise when seen with the axis pointing at the viewer */
export function turn(axis: Vec3, degrees: number): number[] {
  const half = (degrees * Math.PI) / 360
  const length = Math.hypot(...axis)
  const s = Math.sin(half) / length
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(half)]
}

function paddedJson(json: unknown): Uint8Array {
  const text = new TextEncoder().encode(JSON.stringify(json))
  const padded = new Uint8Array(Math.ceil(text.length / 4) * 4).fill(0x20)
  padded.set(text)
  return padded
}

/** A glTF 2.0 binary with one scene that holds every node without a parent */
export function buildGlb2(nodes: TestNode[], clips: TestClip[] = []): ArrayBuffer {
  const data: number[] = []
  const accessors: object[] = []
  const bufferViews: object[] = []
  const meshes: object[] = []

  const addKeys = (rows: number[][], type: string, stored = FLOATS, byteStride?: number): number => {
    const byteOffset = data.length
    for (const row of rows) {
      const end = data.length + (byteStride ?? 0)
      for (const value of row) data.push(...encode(value, stored))
      // Full bytes between the values (NaN as floats), so a reader that ignores the stride cannot pass by luck
      while (data.length < end) data.push(0xff)
    }
    const byteLength = data.length - byteOffset
    while (data.length % 4 !== 0) data.push(0xff)
    bufferViews.push({ buffer: 0, byteOffset, byteLength, ...(byteStride === undefined ? {} : { byteStride }) })
    accessors.push({ bufferView: bufferViews.length - 1, ...stored, count: rows.length, type })
    return accessors.length - 1
  }

  const addPrimitive = (primitive: TestPrimitive): object => {
    if ('min' in primitive) {
      accessors.push({ componentType: 5126, count: 8, type: 'VEC3', min: primitive.min, max: primitive.max })
    } else {
      const { vertices, byteStride, accessor, view } = primitive
      const index = addKeys(vertices, 'VEC3', FLOATS, byteStride)
      accessors[index] = { ...accessors[index], ...boundsOf(vertices), ...accessor }
      bufferViews[bufferViews.length - 1] = { ...bufferViews[bufferViews.length - 1], ...view }
    }
    return { attributes: { POSITION: accessors.length - 1 } }
  }

  const nodesJson = nodes.map(({ box: bounds, primitives = bounds ? [bounds] : [], ...node }) => {
    if (primitives.length === 0) return node
    meshes.push({ primitives: primitives.map(addPrimitive) })
    return { ...node, mesh: meshes.length - 1 }
  })
  const animations = clips.map((clip) => ({
    name: clip.name,
    channels: clip.channels.map((c, sampler) => ({ sampler, target: { node: c.node, path: c.path } })),
    samplers: clip.channels.map((c) => ({
      input: addKeys(
        c.keys.map(([time]) => [time]),
        'SCALAR',
      ),
      output: addKeys(
        c.keys.map(([, value]) => value),
        c.path === 'rotation' ? 'VEC4' : 'VEC3',
        clip.stored,
        clip.byteStride,
      ),
    })),
  }))
  const children = new Set(nodes.flatMap((n) => n.children ?? []))
  const json = paddedJson({
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i).filter((i) => !children.has(i)) }],
    nodes: nodesJson,
    meshes,
    accessors,
    bufferViews,
    buffers: [{ byteLength: data.length }],
    animations,
  })
  const bin = new Uint8Array(data)

  const glb = new Uint8Array(12 + 8 + json.length + 8 + bin.length)
  const view = new DataView(glb.buffer)
  const header = [GLB_MAGIC, 2, glb.length, json.length, JSON_CHUNK]
  header.forEach((word, i) => {
    view.setUint32(i * 4, word, true)
  })
  glb.set(json, 20)
  view.setUint32(20 + json.length, bin.length, true)
  view.setUint32(24 + json.length, BIN_CHUNK, true)
  glb.set(bin, 28 + json.length)
  return glb.buffer
}

export interface TestNodeGltf1 {
  matrix?: number[]
  translation?: Vec3
  rotation?: number[]
  scale?: Vec3
  children?: string[]
  boxes?: TestBox[]
}

/** A glTF 1.0 binary: collections keyed by name, one scene holding the root nodes */
export function buildGlb1(nodes: Record<string, TestNodeGltf1>, roots: string[]): ArrayBuffer {
  const accessors: Record<string, object> = {}
  const meshes: Record<string, object> = {}
  const nodesJson: Record<string, object> = {}
  for (const [name, { boxes = [], ...node }] of Object.entries(nodes)) {
    const meshNames = boxes.map((bounds, i) => {
      const key = `${name}_${i}`
      accessors[`accessor_${key}`] = { componentType: 5126, count: 8, type: 'VEC3', min: bounds.min, max: bounds.max }
      meshes[`mesh_${key}`] = { primitives: [{ attributes: { POSITION: `accessor_${key}` } }] }
      return `mesh_${key}`
    })
    nodesJson[name] = { ...node, meshes: meshNames }
  }
  const json = paddedJson({
    asset: { version: '1.0' },
    scene: 'defaultScene',
    scenes: { defaultScene: { nodes: roots } },
    nodes: nodesJson,
    meshes,
    accessors,
  })
  const glb = new Uint8Array(20 + json.length)
  const view = new DataView(glb.buffer)
  const header = [GLB_MAGIC, 1, glb.length, json.length, 0]
  header.forEach((word, i) => {
    view.setUint32(i * 4, word, true)
  })
  glb.set(json, 20)
  return glb.buffer
}

/** The parsed document of a built or read glTF binary, as the ground data's parser hands it on */
export function documentOf(glb: ArrayBuffer): ModelDocument {
  const jsonLength = new DataView(glb).getUint32(12, true)
  const json = JSON.parse(new TextDecoder().decode(glb.slice(20, 20 + jsonLength)))
  return Array.isArray(json.meshes) ? { version: 2, json, bin: glb.slice(28 + jsonLength) } : { version: 1, json }
}
