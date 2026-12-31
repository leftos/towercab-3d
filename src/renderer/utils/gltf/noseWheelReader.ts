/** Reads the nose wheel of a model file, whichever glTF version it has. */

import { BUILTIN_NOSE_WHEELS } from '@/constants/builtinNoseWheels'
import { isCentreWheelClip } from '@/utils/gltf/clipNames'
import { type Gltf1Json, gltf1BodyParts } from '@/utils/gltf/gltf1Parts'
import { type Gltf2Json, type PosedModel, poseGearDown } from '@/utils/gltf/modelParts'
import { readNoseSteering } from '@/utils/gltf/noseSteering'
import { findNoseWheels, placeNoseWheelsByShare, type WheelNode } from '@/utils/gltf/noseWheel'
import type { NoseSteering, NoseWheelData } from '@/utils/gltf/types'

/** A parsed model file: the version 2.0 rules need its binary chunk for the clips, version 1.0 has none */
export type ModelDocument = { version: 1; json: Gltf1Json } | { version: 2; json: Gltf2Json; bin: ArrayBuffer }

/** How far a file's own ends may lie from the table's, in model units, for it to be the built-in file */
const SAME_FILE_TOLERANCE = 0.01

/** The nodes that centre wheel clips turn, each once; a clip may name a node the file does not have */
function wheelNodes(json: Gltf2Json, model: PosedModel): WheelNode[] {
  const nodes = new Set<number>()
  for (const clip of json.animations ?? []) {
    if (!isCentreWheelClip(clip.name ?? '')) continue
    for (const { target } of clip.channels) {
      if (target.path === 'rotation' && target.node !== undefined) nodes.add(target.node)
    }
  }
  return [...nodes].flatMap((node) => {
    const world = model.worlds[node]
    return world ? [{ node, origin: [world[12], world[13], world[14]] }] : []
  })
}

/** The steering, or null with a line in the log when its clip cannot be read: the wheel still stands */
function steeringOf(url: string, ...source: Parameters<typeof readNoseSteering>): NoseSteering | null {
  try {
    return readNoseSteering(...source)
  } catch (error) {
    console.error(`[NoseWheel] Could not read the steering clip of ${url}:`, error)
    return null
  }
}

function fromGltf2(json: Gltf2Json, bin: DataView, url: string): NoseWheelData {
  const model = poseGearDown(json, bin)
  for (const { name, error } of model.unread) {
    console.error(`[NoseWheel] Could not read the gear clip ${name} of ${url}, so its parts stand at rest:`, error)
  }
  const { x, z, nodes } = findNoseWheels({ parts: model.parts, wheelNodes: wheelNodes(json, model) })
  return { x, z, steering: steeringOf(url, json, bin, model, nodes) }
}

/** The last part of an address, without its query */
function fileNameOf(url: string): string {
  return url.split(/[?#]/)[0].split(/[\\/]/).at(-1) ?? ''
}

/** A version 1.0 file has no clips and often no gear, so only the table of the built-in files knows more than a share */
function fromGltf1(json: Gltf1Json, url: string): NoseWheelData {
  const { x, z } = placeNoseWheelsByShare(gltf1BodyParts(json))
  const row = BUILTIN_NOSE_WHEELS[fileNameOf(url)]
  const isBuiltin =
    row !== undefined &&
    Math.abs(row.noseZ - z.negative.tip) < SAME_FILE_TOLERANCE &&
    Math.abs(row.tailZ - z.positive.tip) < SAME_FILE_TOLERANCE
  const negative = isBuiltin ? { tip: row.noseZ, wheel: row.wheel, rule: 'table' as const } : z.negative
  return { x, z: { ...z, negative }, steering: null }
}

/**
 * Read where a model's nose wheel stands and how it steers.
 *
 * @param url - The model's address, for the built-in files' table and the log
 * @param model - The parsed file
 * @returns The nose wheel, or null when it could not be read: the ground heights of the same file still stand
 */
export function readNoseWheel(url: string, model: ModelDocument): NoseWheelData | null {
  try {
    return model.version === 1 ? fromGltf1(model.json, url) : fromGltf2(model.json, new DataView(model.bin), url)
  } catch (error) {
    console.error(`[NoseWheel] Could not read the nose wheel of ${url}:`, error)
    return null
  }
}
