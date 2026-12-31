/**
 * Where an aircraft model's nose wheel stands, by three rules: the node a centre wheel clip turns, else the frontmost
 * small part on the centreline that reaches the ground, else a share of the length behind the tip. A model file does
 * not say which way its nose points, so each rule is asked for every end the fuselage could have.
 */

import type { ModelPart } from '@/utils/gltf/modelParts'
import type {
  FuselageEnd,
  FuselageEnds,
  FuselagePoint,
  MeshBounds,
  NoseSteering,
  NoseWheelData,
  NoseWheelRule,
} from '@/utils/gltf/types'

/** A nose wheel stands in the front third or so of the fuselage; one farther aft belongs to a body or tail gear */
const FRONT_SHARE = 0.35

/** How far from the centreline, in metres, the middle of a nose wheel can lie; a main wheel stands farther out */
const CENTRELINE_M = 0.5

/**
 * How far above the model's lowest point, in metres, a nose wheel can end: tyres are not modelled equally low, and the nose
 * tyre of the FSLTL 777s ends 0.26 m above their main ones
 */
const GROUND_REACH_M = 0.3

/** The longest a nose wheel or its leg can be, in metres; a belly or a fuselage section is longer */
const WHEEL_LENGTH_M = 2

/** The nose wheel's place behind the tip as a share of the length, the median of the converted models */
export const TIP_TO_WHEEL_SHARE = 0.105

/** A part at least this share of the longest one's length may be the fuselage; so may an engine pod or a wing half */
const FUSELAGE_LENGTH_SHARE = 0.95

/** The widest gap, in metres, between two halves of one fuselage */
const HALVES_GAP_M = 0.1

/** How far, in metres, a pair of parts left and right of the middle may differ in their distance from it */
const PAIR_TOLERANCE_M = 0.3

/** Index of a horizontal axis in a point: 0 is X, 2 is Z */
type HorizontalAxis = 0 | 2

/** The node a centre wheel clip turns, and its origin in model space */
export interface WheelNode {
  node: number
  origin: [number, number, number]
}

/** What the rules look at: the model's parts with the gear down, and the nodes its centre wheel clips turn */
export interface NoseWheelSource {
  parts: ModelPart[]
  wheelNodes: WheelNode[]
}

/** The two ends of both horizontal axes, and the nodes that the first two rules found wheels at, rule 1 first */
export interface FoundNoseWheels {
  x: FuselageEnds
  z: FuselageEnds
  nodes: number[]
}

/** The wheel one rule found for one end */
interface FoundWheel {
  wheel: FuselagePoint
  rule: NoseWheelRule
  nodes: number[]
}

/** One end of the fuselage as the rules see it */
interface EndView {
  source: NoseWheelSource
  bounds: MeshBounds
  axis: HorizontalAxis
  /** The fuselage's middle on the axis across it */
  centreline: number
  length: number
  tip: number
  /** Direction from the tip into the fuselage, on its axis */
  inward: 1 | -1
}

const middle = (bounds: MeshBounds, axis: number): number => (bounds.min[axis] + bounds.max[axis]) / 2

const acrossAxis = (axis: HorizontalAxis): HorizontalAxis => (axis === 0 ? 2 : 0)

/** The box around every part of a model */
export function boundsOfParts(parts: ModelPart[]): MeshBounds {
  if (parts.length === 0) throw new Error('The model has no part with bounds')
  const bounds: MeshBounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }
  for (const part of parts) {
    for (const axis of [0, 1, 2]) {
      bounds.min[axis] = Math.min(bounds.min[axis], part.min[axis])
      bounds.max[axis] = Math.max(bounds.max[axis], part.max[axis])
    }
  }
  return bounds
}

/** The free width between two parts on an axis, 0 where they overlap */
function gapBetween(a: MeshBounds, b: MeshBounds, axis: number): number {
  return Math.max(0, a.min[axis] - b.max[axis], b.min[axis] - a.max[axis])
}

/**
 * The middle, across, of the fuselage: the longest part on its axis, with the other half where it is cut into two. Of
 * several long parts it is the one whose side comes nearest to the middle of the whole model. That middle itself will
 * not do, since uneven wings or a stray part move it by metres. It does where the longest parts are a pair to its left
 * and right: the wings of a model whose fuselage is cut into sections.
 */
function centrelineOf(parts: ModelPart[], bounds: MeshBounds, axis: HorizontalAxis): number {
  const across = acrossAxis(axis)
  const lengthOf = (part: ModelPart): number => part.max[axis] - part.min[axis]
  const longest = parts.reduce((most, part) => Math.max(most, lengthOf(part)), 0)
  const long = parts.filter((part) => lengthOf(part) >= FUSELAGE_LENGTH_SHARE * longest)
  const center = middle(bounds, across)
  const offCenter = (part: ModelPart): number => Math.max(0, part.min[across] - center, center - part.max[across])
  const fuselage = long.reduce((best, part) => (offCenter(part) < offCenter(best) ? part : best))
  const isJoined = (part: ModelPart): boolean => gapBetween(part, fuselage, across) <= HALVES_GAP_M
  const found = middle(boundsOfParts(long.filter(isJoined)), across)
  const mirrored = 2 * center - found
  const isPaired = long.some((part) => !isJoined(part) && Math.abs(middle(part, across) - mirrored) <= PAIR_TOLERANCE_M)
  return isPaired ? center : found
}

function pointOf(point: [number, number, number], axis: HorizontalAxis): FuselagePoint {
  return { along: point[axis], across: point[acrossAxis(axis)], up: point[1] }
}

/** Whether a place on the fuselage's axis lies in the part of the fuselage a nose wheel can stand in */
function isNearTip(view: EndView, along: number): boolean {
  const behindTip = (along - view.tip) * view.inward
  return behindTip >= 0 && behindTip <= FRONT_SHARE * view.length
}

function wheelByClip(view: EndView): FoundWheel | null {
  const near = view.source.wheelNodes.filter((w) => isNearTip(view, w.origin[view.axis]))
  if (near.length === 0) return null
  const mean = (axis: number): number => near.reduce((sum, w) => sum + w.origin[axis], 0) / near.length
  return { wheel: pointOf([mean(0), mean(1), mean(2)], view.axis), rule: 1, nodes: near.map((w) => w.node) }
}

function couldBeWheel(view: EndView, part: ModelPart): boolean {
  const { axis, bounds } = view
  return (
    isNearTip(view, middle(part, axis)) &&
    Math.abs(middle(part, acrossAxis(axis)) - view.centreline) <= CENTRELINE_M &&
    part.min[1] <= bounds.min[1] + GROUND_REACH_M &&
    part.max[axis] - part.min[axis] <= WHEEL_LENGTH_M
  )
}

function wheelByPart(view: EndView): FoundWheel | null {
  const behindTip = (part: ModelPart): number => (middle(part, view.axis) - view.tip) * view.inward
  let front: ModelPart | null = null
  for (const part of view.source.parts) {
    if (couldBeWheel(view, part) && (front === null || behindTip(part) < behindTip(front))) front = part
  }
  if (!front) return null
  const center: [number, number, number] = [middle(front, 0), middle(front, 1), middle(front, 2)]
  return { wheel: pointOf(center, view.axis), rule: 2, nodes: front.node === null ? [] : [front.node] }
}

function wheelByShare({ tip, inward, length, bounds, centreline }: EndView): FoundWheel {
  const along = tip + inward * TIP_TO_WHEEL_SHARE * length
  return { wheel: { along, across: centreline, up: bounds.min[1] }, rule: 3, nodes: [] }
}

/** Look at every end the fuselage could have: both ends of both horizontal axes */
function findEnds(source: NoseWheelSource, findWheel: (view: EndView) => FoundWheel): FoundNoseWheels {
  const bounds = boundsOfParts(source.parts)
  const centrelines = { 0: centrelineOf(source.parts, bounds, 0), 2: centrelineOf(source.parts, bounds, 2) }
  const found: FoundWheel[] = []
  const endOf = (axis: HorizontalAxis, side: 'min' | 'max'): FuselageEnd => {
    const length = bounds.max[axis] - bounds.min[axis]
    const tip = bounds[side][axis]
    const inward = side === 'min' ? 1 : -1
    const wheel = findWheel({ source, bounds, axis, centreline: centrelines[axis], length, tip, inward })
    found.push(wheel)
    return { tip, wheel: wheel.wheel, rule: wheel.rule }
  }
  const z = { negative: endOf(2, 'min'), positive: endOf(2, 'max') }
  const x = { negative: endOf(0, 'min'), positive: endOf(0, 'max') }
  const nodes = [1, 2].flatMap((rule) => found.filter((f) => f.rule === rule).flatMap((f) => f.nodes))
  return { x, z, nodes }
}

/**
 * Ask the three rules for the nose wheel at every end the fuselage could have.
 *
 * @param source - The model's parts with the gear down and the nodes its centre wheel clips turn
 * @returns Both ends of both horizontal axes
 */
export function findNoseWheels(source: NoseWheelSource): FoundNoseWheels {
  return findEnds(source, (view) => wheelByClip(view) ?? wheelByPart(view) ?? wheelByShare(view))
}

/**
 * Place the nose wheel at every end by the third rule alone.
 *
 * @param parts - The model's parts
 * @returns Both ends of both horizontal axes
 */
export function placeNoseWheelsByShare(parts: ModelPart[]): Pick<FoundNoseWheels, 'x' | 'z'> {
  return findEnds({ parts, wheelNodes: [] }, wheelByShare)
}

/** The nose of a model whose yaw offset is known. Its points are in model units and model coordinates. */
export interface ModelNose extends FuselageEnd {
  /** The horizontal axis the fuselage lies on */
  axis: 'x' | 'z'
  /** Which way along that axis the nose points */
  direction: 1 | -1
  steering: NoseSteering | null
}

/** Where the nose points for each quarter turn of the yaw offset */
const NOSE_BY_QUARTER = [
  { axis: 'z', direction: -1 },
  { axis: 'x', direction: -1 },
  { axis: 'z', direction: 1 },
  { axis: 'x', direction: 1 },
] as const

/**
 * The nose wheel and the nose tip of a model drawn with a yaw offset, by the convention of utils/modelOrientation.ts:
 * with no offset the nose is on glTF -Z, and with 180 degrees on +Z.
 *
 * @param data - What was read from the model file
 * @param rotationOffset - The model's own yaw offset in degrees (0 when it declares none), taken to the nearest quarter
 * @returns The end of the fuselage that is the nose, with the steering
 */
export function noseWheelAt(data: NoseWheelData, rotationOffset: number): ModelNose {
  const quarter = ((Math.round(rotationOffset / 90) % 4) + 4) % 4
  const { axis, direction } = NOSE_BY_QUARTER[quarter]
  const end = direction < 0 ? data[axis].negative : data[axis].positive
  return { ...end, axis, direction, steering: data.steering }
}
