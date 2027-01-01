/**
 * The parts of a glTF 2.0 model as boxes in model space with the gear down, by node index, so that nodes that share a
 * name stay apart.
 */

import { isGearClip } from '@/utils/gltf/clipNames'
import { getMeshBounds } from '@/utils/gltf/groundDataComputation'
import {
  getBoundingBoxCorners,
  identityMatrix,
  matrixFromTRS,
  multiplyMatrices,
  transformPoint,
} from '@/utils/gltf/matrixMath'
import type { AnimationKey, MeshBounds } from '@/utils/gltf/types'

interface GltfNode {
  matrix?: number[]
  translation?: number[]
  rotation?: number[]
  scale?: number[]
  children?: number[]
  mesh?: number
}

interface GltfAccessor {
  bufferView: number
  byteOffset?: number
  componentType: number
  normalized?: boolean
  count: number
  type: string
}

interface GltfBufferView {
  byteOffset?: number
  byteStride?: number
}

export interface GltfChannel {
  sampler: number
  target: { node?: number; path: string }
}

export interface GltfClip {
  name?: string
  channels: GltfChannel[]
  samplers: { input: number; output: number }[]
}

/** The parts of a glTF 2.0 document that the nose wheel is read from */
export interface Gltf2Json {
  nodes?: GltfNode[]
  accessors?: GltfAccessor[]
  bufferViews?: GltfBufferView[]
  animations?: GltfClip[]
}

/** A mesh's box in model space, and the index of the node that holds it; null in glTF 1.0, which names its nodes */
export interface ModelPart extends MeshBounds {
  node: number | null
}

/** A clip whose keys could not be read */
export interface UnreadClip {
  name: string
  error: unknown
}

/** A glTF 2.0 model posed with its gear down */
export interface PosedModel {
  parts: ModelPart[]
  /** Each node's parent, by node index; -1 for a root */
  parents: number[]
  /** Each node's matrix to model space, by node index */
  worlds: number[][]
  /** The gear clips that could not be read, whose nodes stand as the file has them at rest */
  unread: UnreadClip[]
}

/** How one number of an accessor is stored */
interface NumberFormat {
  bytes: number
  read(bin: DataView, offset: number): number
}

const FLOAT = 5126

/** Floats, and the integers that glTF 2.0 scales to -1..1 or 0..1 where an accessor is normalized */
const NUMBER_FORMATS: Record<number, NumberFormat> = {
  5120: { bytes: 1, read: (bin, offset) => Math.max(bin.getInt8(offset) / 127, -1) },
  5121: { bytes: 1, read: (bin, offset) => bin.getUint8(offset) / 255 },
  5122: { bytes: 2, read: (bin, offset) => Math.max(bin.getInt16(offset, true) / 32767, -1) },
  5123: { bytes: 2, read: (bin, offset) => bin.getUint16(offset, true) / 65535 },
  [FLOAT]: { bytes: 4, read: (bin, offset) => bin.getFloat32(offset, true) },
}

const COMPONENTS: Record<string, number> = { SCALAR: 1, VEC3: 3, VEC4: 4 }

/** Where an accessor's first element starts in the binary chunk, and the bytes from one element to the next */
function layoutOf(accessor: GltfAccessor, view: GltfBufferView, packed: number): [start: number, stride: number] {
  return [(view.byteOffset ?? 0) + (accessor.byteOffset ?? 0), view.byteStride ?? packed]
}

function numberFormatOf(accessor: GltfAccessor): NumberFormat | undefined {
  return accessor.normalized || accessor.componentType === FLOAT ? NUMBER_FORMATS[accessor.componentType] : undefined
}

/** An accessor's elements as numbers, stepping by its buffer view's stride */
function readNumbers(json: Gltf2Json, bin: DataView, accessorIndex: number): number[][] {
  const accessor = json.accessors?.[accessorIndex]
  const view = accessor && json.bufferViews?.[accessor.bufferView]
  const width = accessor && COMPONENTS[accessor.type]
  const format = accessor && numberFormatOf(accessor)
  if (!view || !width || !format) {
    throw new Error(`Accessor ${accessorIndex} of an animation holds neither floats nor normalized integers`)
  }
  const [start, stride] = layoutOf(accessor, view, width * format.bytes)
  return Array.from({ length: accessor.count }, (_, i) =>
    Array.from({ length: width }, (_, k) => format.read(bin, start + i * stride + k * format.bytes)),
  )
}

/**
 * The keys of one channel of a clip, in whichever number format and layout glTF 2.0 allows
 *
 * @throws When an accessor of the channel cannot be read or there are fewer values than times
 */
export function readKeys(json: Gltf2Json, bin: DataView, clip: GltfClip, channel: GltfChannel): AnimationKey[] {
  const sampler = clip.samplers[channel.sampler]
  const values = readNumbers(json, bin, sampler.output)
  const times = readNumbers(json, bin, sampler.input)
  if (values.length < times.length) {
    throw new Error(`An animation has ${times.length} key times and only ${values.length} values`)
  }
  return times.map(([time], i) => ({ time, value: values[i] }))
}

/** The values a clip leaves each node it moves with at its last keys, by node index and then by path */
function lastPoses(json: Gltf2Json, bin: DataView, clip: GltfClip): Map<number, Record<string, number[]>> {
  const poses = new Map<number, Record<string, number[]>>()
  for (const channel of clip.channels) {
    const { node, path } = channel.target
    const last = readKeys(json, bin, clip, channel).at(-1)
    if (node !== undefined && last) poses.set(node, { ...poses.get(node), [path]: last.value })
  }
  return poses
}

/**
 * The local matrices of the nodes that gear clips move, at the clips' last keys, where the gear is down. A clip that
 * cannot be read moves nothing and is named instead.
 */
function gearDownMatrices(json: Gltf2Json, bin: DataView): { moved: Map<number, number[]>; unread: UnreadClip[] } {
  const moved = new Map<number, number[]>()
  const unread: UnreadClip[] = []
  for (const clip of json.animations ?? []) {
    if (!isGearClip(clip.name ?? '')) continue
    try {
      for (const [node, pose] of lastPoses(json, bin, clip)) {
        moved.set(node, trsMatrix({ ...json.nodes?.[node], ...pose }))
      }
    } catch (error) {
      unread.push({ name: clip.name ?? '', error })
    }
  }
  return { moved, unread }
}

function trsMatrix(node: GltfNode): number[] {
  return matrixFromTRS(node.translation ?? [0, 0, 0], node.rotation ?? [0, 0, 0, 1], node.scale ?? [1, 1, 1])
}

/** A box's bounds after a matrix has moved its corners */
export function transformBounds(bounds: MeshBounds, matrix: number[]): MeshBounds {
  const corners = getBoundingBoxCorners(bounds).map((corner) => transformPoint(corner, matrix))
  const across = (pick: (...values: number[]) => number): [number, number, number] => [
    pick(...corners.map((c) => c[0])),
    pick(...corners.map((c) => c[1])),
    pick(...corners.map((c) => c[2])),
  ]
  return { min: across(Math.min), max: across(Math.max) }
}

/**
 * Pose a glTF 2.0 model with its gear down.
 *
 * @param json - The glTF document
 * @param bin - Its binary chunk
 * @returns Every mesh as a box in model space, with the node tree
 */
export function poseGearDown(json: Gltf2Json, bin: DataView): PosedModel {
  const nodes = json.nodes ?? []
  const parents = nodes.map(() => -1)
  nodes.forEach((node, index) => {
    for (const child of node.children ?? []) parents[child] = index
  })
  const { moved, unread } = gearDownMatrices(json, bin)
  const worlds: number[][] = []
  const worldOf = (index: number): number[] => {
    if (index < 0) return identityMatrix()
    worlds[index] ??= multiplyMatrices(
      worldOf(parents[index]),
      moved.get(index) ?? nodes[index].matrix ?? trsMatrix(nodes[index]),
    )
    return worlds[index]
  }
  const parts: ModelPart[] = []
  nodes.forEach((node, index) => {
    const world = worldOf(index)
    const bounds = node.mesh === undefined ? null : getMeshBounds(json, node.mesh)
    if (bounds) parts.push({ node: index, ...transformBounds(bounds, world) })
  })
  return { parts, parents, worlds, unread }
}
