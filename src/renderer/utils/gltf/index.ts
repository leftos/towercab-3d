/**
 * glTF Parsing Utilities
 *
 * Barrel export for glTF animation parsing and ground data computation modules.
 */

// Animation interpolation
export {
  getKeysAtTime,
  interpolateQuat,
  interpolateVec3,
  slerpQuat,
} from './animationInterpolation'
// Ground data computation
export {
  computeGearAnimationTransforms,
  computeMinYAtGearState,
  getMeshBounds,
  getWorldMatrix,
  parseExtendedNodes,
  parseGroundDataGltf1,
} from './groundDataComputation'
// Matrix math utilities
export {
  getBoundingBoxCorners,
  identityMatrix,
  matrixFromTRS,
  multiplyMatrices,
  transformPoint,
} from './matrixMath'
// Types
export type {
  Animation,
  AnimationKey,
  AnimationSet,
  AnimationTrack,
  ExtendedNodeData,
  MeshBounds,
  ModelGroundData,
  ModelNodes,
  NodeData,
} from './types'
