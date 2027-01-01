/**
 * How the two tug models are posed: the nose wheel of the aircraft's model as the tug's placement reads it, and the
 * matrices of the tug's model and of the nodes that move in it.
 *
 * Both models are in metres with their origin at the hitch on the ground and glTF +X pointing away from the aircraft,
 * and every node has an identity transform, so a node's matrix is its pose in the model's own glTF frame. Every function
 * writes into an object passed in, since it is called for each tug in each frame.
 */

import * as Cesium from 'cesium'
import type { ModelPlacement } from '@/utils/aircraft/modelPool'
import type { TugKind } from '@/utils/aircraft/pushbackTug'
import { noseWheelAt } from '@/utils/gltf/noseWheel'
import type { NoseWheelData } from '@/utils/gltf/types'
import { compassToModelHeading } from '@/utils/modelOrientation'
import type { TugNose, TugPlacement, TugPose } from '@/utils/tugPlacement'

/** The tow bar from the nose wheel's axle to the hitch pin as the model file has it, in metres */
const FILE_BAR_LENGTH_M = 4.5

/** Where the bar's head ends and its tube is stretched from, and the length at its ends that is never stretched */
const TUBE_START_M = 0.8
const UNSTRETCHED_M = 1.2

const RADIANS = Math.PI / 180

/** The nodes that move in either model */
export type TugNode = 'bar_tube' | 'bar_eye' | 'tug' | 'wheels_front' | 'wheels_rear' | 'gate_left' | 'gate_right'

/** The nodes that move in each kind's model; the whole low tug turns with its model matrix */
export const TUG_MOVING_NODES: Readonly<Record<TugKind, readonly TugNode[]>> = {
  towBar: ['bar_tube', 'bar_eye', 'tug', 'wheels_front', 'wheels_rear'],
  towbarless: ['wheels_front', 'wheels_rear', 'gate_left', 'gate_right'],
}

/** A matrix for each node, in the model's own glTF frame */
export type TugNodePoses = Record<TugNode, Cesium.Matrix4>

/** A point in the model's glTF frame: ahead along +X, to the left of it, and over the ground */
const modelPoint = (aheadM: number, leftM: number, heightM: number) => new Cesium.Cartesian3(aheadM, heightM, -leftM)

const TOWBAR_PIN = modelPoint(FILE_BAR_LENGTH_M, 0, 0)

/** The middle of each axle, a wheel's radius over the ground */
const AXLES = {
  towBar: { wheels_front: modelPoint(6.05, 0, 0.38), wheels_rear: modelPoint(8.05, 0, 0.38) },
  towbarless: { wheels_front: modelPoint(5.84, 0, 0.53), wheels_rear: modelPoint(0.34, 0, 0.53) },
} as const

/** The hinge of each gate, and which way about glTF +Y it opens: both outward to -X */
const GATES = {
  gate_left: { hinge: modelPoint(-0.7, 1.12, 0.42), turn: -1 },
  gate_right: { hinge: modelPoint(-0.7, -1.12, 0.42), turn: 1 },
} as const

const scratchRotation = new Cesium.Matrix3()
const scratchVector = new Cesium.Cartesian3()
const scratchPoint = new Cesium.Cartesian3()
const scratchMatrix = new Cesium.Matrix4()

/**
 * The nose wheel of an aircraft's model in metres, as it is drawn.
 *
 * The model frame has glTF +Z ahead and glTF +X to its left, and the placement's scale is per model-frame axis: x for
 * glTF Z and y for glTF X.
 *
 * Args:
 *   noseWheel: What was read from the model file.
 *   placement: The yaw offset and scale the model is drawn with.
 *   result: Where the answer is written.
 *
 * Returns:
 *   The result: the axle ahead of and to the right of the aircraft's reference point, and the nose tip ahead of it.
 */
export function noseOf(noseWheel: NoseWheelData, placement: ModelPlacement, result: TugNose): TugNose {
  const { axis, direction, tip, wheel, rule } = noseWheelAt(noseWheel, placement.rotationOffset)
  const { x, y } = placement.scale
  const [alongScale, acrossScale] = axis === 'z' ? [x, y] : [y, x]
  // Right of a nose on +Z is -X, and right of one on +X is +Z
  const rightSign = axis === 'z' ? -direction : direction
  result.aheadM = wheel.along * direction * alongScale
  result.rightM = wheel.across * rightSign * acrossScale
  result.tipAheadM = (tip - wheel.along) * direction * alongScale
  result.rule = rule
  return result
}

/**
 * Returns:
 *   An identity matrix for every node, to be written by nodePoses.
 */
export function createNodePoses(): TugNodePoses {
  const identity = () => Cesium.Matrix4.clone(Cesium.Matrix4.IDENTITY)
  return {
    bar_tube: identity(),
    bar_eye: identity(),
    tug: identity(),
    wheels_front: identity(),
    wheels_rear: identity(),
    gate_left: identity(),
    gate_right: identity(),
  }
}

/** A turn about a point that moves that point to another */
function turnAbout(
  rotation: Cesium.Matrix3,
  point: Cesium.Cartesian3,
  movedTo: Cesium.Cartesian3,
  result: Cesium.Matrix4,
): Cesium.Matrix4 {
  const turned = Cesium.Matrix3.multiplyByVector(rotation, point, scratchVector)
  const translation = Cesium.Cartesian3.subtract(movedTo, turned, scratchVector)
  return Cesium.Matrix4.fromRotationTranslation(rotation, translation, result)
}

/** Wheels turned about their axle as far as the tug has rolled: rolling along +X turns them clockwise about glTF +Z */
function rollWheels(axle: Cesium.Cartesian3, rolledM: number, result: Cesium.Matrix4): Cesium.Matrix4 {
  return turnAbout(Cesium.Matrix3.fromRotationZ(-rolledM / axle.y, scratchRotation), axle, axle, result)
}

/** The bar stretched to its length, and the tug with its wheels at the bar's end, turned about the hitch pin */
function poseTowBarTug({ barLengthM, barHeading, tugHeading, rolledM }: TugPlacement, result: TugNodePoses): void {
  if (barLengthM === null || barHeading === null) throw new Error('The placement of a tow-bar tug has no tow bar')
  const stretch = (barLengthM - UNSTRETCHED_M) / (FILE_BAR_LENGTH_M - UNSTRETCHED_M)
  const { bar_tube: tube, bar_eye: eye, tug } = result
  Cesium.Matrix4.fromScale(Cesium.Cartesian3.fromElements(stretch, 1, 1, scratchVector), tube)
  const tubeShift = Cesium.Cartesian3.fromElements(TUBE_START_M * (1 - stretch), 0, 0, scratchVector)
  Cesium.Matrix4.setTranslation(tube, tubeShift, tube)
  const eyeShift = Cesium.Cartesian3.fromElements(barLengthM - FILE_BAR_LENGTH_M, 0, 0, scratchVector)
  Cesium.Matrix4.fromTranslation(eyeShift, eye)

  // Headings grow clockwise from above, and a turn about glTF +Y is counterclockwise
  const turn = Cesium.Matrix3.fromRotationY((barHeading - tugHeading) * RADIANS, scratchRotation)
  turnAbout(turn, TOWBAR_PIN, Cesium.Cartesian3.fromElements(barLengthM, 0, 0, scratchPoint), tug)
  for (const node of ['wheels_front', 'wheels_rear'] as const) {
    rollWheels(AXLES.towBar[node], rolledM, result[node])
    Cesium.Matrix4.multiplyTransformation(tug, result[node], result[node])
  }
}

function poseLowTug({ rolledM, gateOpenDeg }: TugPlacement, result: TugNodePoses): void {
  for (const node of ['wheels_front', 'wheels_rear'] as const) {
    rollWheels(AXLES.towbarless[node], rolledM, result[node])
  }
  for (const node of ['gate_left', 'gate_right'] as const) {
    const { hinge, turn } = GATES[node]
    const rotation = Cesium.Matrix3.fromRotationY(turn * gateOpenDeg * RADIANS, scratchRotation)
    turnAbout(rotation, hinge, hinge, result[node])
  }
}

/**
 * The matrix of each node that moves in a tug's model, for a model whose matrix is tugModelMatrix.
 *
 * Args:
 *   kind: The tug.
 *   placement: Where the tug stands and how its parts are posed.
 *   result: Where the matrices are written: those of the kind's TUG_MOVING_NODES, the others being left as they are.
 *
 * Returns:
 *   The result.
 */
export function nodePoses(kind: TugKind, placement: TugPlacement, result: TugNodePoses): TugNodePoses {
  if (kind === 'towBar') poseTowBarTug(placement, result)
  else poseLowTug(placement, result)
  return result
}

/**
 * The matrix of a tug's model: its origin at the hitch, its glTF +X along the bar, or along the low tug.
 *
 * Args:
 *   placement: Where the tug stands.
 *   pose: What the placement's metres are measured from.
 *   heightM: The ground under the tug, in metres above the ellipsoid.
 *   result: Where the matrix is written.
 *
 * Returns:
 *   The result.
 */
export function tugModelMatrix(
  placement: TugPlacement,
  pose: TugPose,
  heightM: number,
  result: Cesium.Matrix4,
): Cesium.Matrix4 {
  const { origin, barHeading, tugHeading } = placement
  const reference = Cesium.Cartesian3.fromDegrees(pose.longitude, pose.latitude, heightM, undefined, scratchPoint)
  Cesium.Transforms.eastNorthUpToFixedFrame(reference, undefined, result)
  // Cesium's heading turns clockwise about up
  const turn = Cesium.Matrix3.fromRotationZ(-compassToModelHeading(barHeading ?? tugHeading, 90), scratchRotation)
  const hitch = Cesium.Cartesian3.fromElements(origin.eastM, origin.northM, 0, scratchVector)
  return Cesium.Matrix4.multiplyTransformation(
    result,
    Cesium.Matrix4.fromRotationTranslation(turn, hitch, scratchMatrix),
    result,
  )
}
