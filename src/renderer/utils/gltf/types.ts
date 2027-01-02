/**
 * glTF Animation Parser Types
 *
 * Type definitions for glTF animation parsing and ground data computation.
 */

import type * as Cesium from 'cesium'

/** Single animation keyframe with time and value */
export interface AnimationKey {
  time: number
  value: number[]
}

/** Animation track for a single node (translation, rotation, scale) */
export interface AnimationTrack {
  translationKeys: AnimationKey[]
  rotationKeys: AnimationKey[]
  scaleKeys: AnimationKey[]
}

/** Single animation with name, duration, and tracks per node */
export interface Animation {
  name: string
  duration: number
  tracks: Map<string, AnimationTrack>
}

/** Node data from glTF including original transforms */
export interface NodeData {
  name: string
  translation: number[]
  rotation: number[]
  scale: number[]
  invRotation: Cesium.Quaternion
  invRotationMatrix: Cesium.Matrix3
}

/** Complete animation set for a model */
export interface AnimationSet {
  animations: Animation[]
  nodes: Map<string, NodeData>
}

/** Mesh bounding box from glTF POSITION accessor min/max */
export interface MeshBounds {
  min: [number, number, number]
  max: [number, number, number]
}

/** Extended node data including hierarchy and mesh bounds */
export interface ExtendedNodeData {
  index: number
  name: string
  parentIndex: number | null
  childIndices: number[]
  meshIndex: number | null
  localMatrix: number[] // 4x4 matrix as 16 floats (column-major)
  meshBounds: MeshBounds | null // Bounds of attached mesh in local space
}

/** The lowest point of a model with its gear up and down */
export interface ModelGroundHeights {
  /** Lowest Y coordinate when gear is retracted (0%), in model space */
  gearUpMinY: number
  /** Lowest Y coordinate when gear is extended (100%), in model space */
  gearDownMinY: number
}

/** What the nodes of a model file tell of the lights its package places on it */
export interface ModelNodes {
  names: readonly string[]
  /** The factor the converter draws the model at, 1 for nearly all */
  scale: number
}

/** What is read once from a model file: its ground offsets, its nose wheel and its nodes */
export interface ModelGroundData extends ModelGroundHeights {
  /** Where the nose wheel stands and how it steers, or null for a file it could not be read from */
  noseWheel: NoseWheelData | null
  nodes: ModelNodes
}

/**
 * A point of a model, in model units and model coordinates: `along` on the horizontal axis the fuselage lies on,
 * `across` on the other horizontal axis, `up` on Y
 */
export interface FuselagePoint {
  along: number
  across: number
  up: number
}

/**
 * What a nose wheel's place comes from: 1 the node a centre wheel clip turns, 2 the frontmost small part on the
 * centreline that reaches the ground, 3 a share of the length behind the tip, 'table' the built-in models' table
 */
export type NoseWheelRule = 1 | 2 | 3 | 'table'

/** One end of the fuselage, with the nose wheel it has if that end is the nose */
export interface FuselageEnd {
  /** Where the fuselage ends, on the fuselage's axis */
  tip: number
  wheel: FuselagePoint
  rule: NoseWheelRule
}

/** The two ends of a fuselage that lies on one horizontal axis */
export interface FuselageEnds {
  negative: FuselageEnd
  positive: FuselageEnd
}

/**
 * How a clip steers the nose wheel. Angles are in degrees about the model's up axis against the neutral, positive
 * where the wheel turns to the aircraft's right. The first and last key are those of the clip's sweep, the run of keys
 * that turns the wheel one way the farthest; times are clip times in seconds. Many clips reach far past the limit of a
 * real nose wheel, up to a half turn, so what draws them holds the angle.
 */
export interface NoseSteering {
  /** The clip's name */
  clip: string
  firstKeyTime: number
  /** When the wheel points straight ahead */
  neutralTime: number
  lastKeyTime: number
  firstKeyDeg: number
  lastKeyDeg: number
}

/**
 * The nose wheel of a model file. The file does not say which way its nose points, so both ends are kept for both
 * horizontal axes, and noseWheelAt picks one by the model's yaw offset.
 */
export interface NoseWheelData {
  x: FuselageEnds
  z: FuselageEnds
  steering: NoseSteering | null
}
