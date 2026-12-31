/**
 * The parts of a glTF 1.0 model as boxes in model space. Version 1.0 keys its collections by name, and its nodes carry
 * the matrices that turn and place each part, so an accessor's own bounds are not yet the model's.
 */

import { identityMatrix, matrixFromTRS, multiplyMatrices } from '@/utils/gltf/matrixMath'
import { type ModelPart, transformBounds } from '@/utils/gltf/modelParts'

interface Gltf1Node {
  matrix?: number[]
  translation?: number[]
  rotation?: number[]
  scale?: number[]
  children?: string[]
  meshes?: string[]
}

/** The parts of a glTF 1.0 document that a model's boxes are read from */
export interface Gltf1Json {
  scene?: string
  scenes?: Record<string, { nodes?: string[] }>
  nodes?: Record<string, Gltf1Node>
  meshes?: Record<string, { primitives?: { attributes?: { POSITION?: string } }[] }>
  accessors?: Record<string, { min?: number[]; max?: number[] }>
}

/**
 * A part smaller than this in every direction, in metres, does not say how far the model reaches: some files keep a
 * light's point or a stray sliver metres off the aircraft
 */
const SPECK_M = 0.5

type Corner = [number, number, number]

/** The boxes of a node's own meshes, one for each primitive */
function ownParts(json: Gltf1Json, name: string, world: number[]): ModelPart[] {
  const parts: ModelPart[] = []
  for (const mesh of json.nodes?.[name]?.meshes ?? []) {
    for (const primitive of json.meshes?.[mesh]?.primitives ?? []) {
      const accessor = json.accessors?.[primitive.attributes?.POSITION ?? '']
      if (!accessor?.min || !accessor.max) continue
      const bounds = { min: accessor.min as Corner, max: accessor.max as Corner }
      parts.push({ node: null, ...transformBounds(bounds, world) })
    }
  }
  return parts
}

/** The nodes a document draws from: its scene's, else its first scene's, else every node without a parent */
function rootNodes(json: Gltf1Json): string[] {
  const scenes = json.scenes ?? {}
  const scene = scenes[json.scene ?? ''] ?? Object.values(scenes)[0]
  if (scene) return scene.nodes ?? []
  const nodes = json.nodes ?? {}
  const children = new Set(Object.values(nodes).flatMap((node) => node.children ?? []))
  return Object.keys(nodes).filter((name) => !children.has(name))
}

/**
 * Walk the scene of a glTF 1.0 document.
 *
 * @param json - The glTF document
 * @returns Every primitive as a box in model space
 */
export function gltf1Parts(json: Gltf1Json): ModelPart[] {
  const walk = (name: string, parent: number[]): ModelPart[] => {
    const node = json.nodes?.[name]
    if (!node) return []
    const local =
      node.matrix ??
      matrixFromTRS(node.translation ?? [0, 0, 0], node.rotation ?? [0, 0, 0, 1], node.scale ?? [1, 1, 1])
    const world = multiplyMatrices(parent, local)
    return [...ownParts(json, name, world), ...(node.children ?? []).flatMap((child) => walk(child, world))]
  }
  return rootNodes(json).flatMap((root) => walk(root, identityMatrix()))
}

/**
 * The parts of a glTF 1.0 document that make up the aircraft's body, without specks.
 *
 * @param json - The glTF document
 * @returns The boxes that are at least SPECK_M in one direction
 */
export function gltf1BodyParts(json: Gltf1Json): ModelPart[] {
  return gltf1Parts(json).filter((part) => part.max.some((max, axis) => max - part.min[axis] >= SPECK_M))
}
