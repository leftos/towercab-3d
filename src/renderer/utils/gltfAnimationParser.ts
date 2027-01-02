/**
 * glTF Animation Parser
 *
 * Parses animation data directly from glTF/GLB files for manual control.
 * Based on Cesium-ModelAnimationPlayer by ProminentEdge.
 *
 * Unlike Cesium's built-in animation system, this allows direct control over
 * animation playback using setPercent() style API.
 *
 * @see https://github.com/ProminentEdge/Cesium-ModelAnimationPlayer
 */

import * as Cesium from 'cesium'

// Re-export types for external consumers
export type {
  Animation,
  AnimationKey,
  AnimationSet,
  AnimationTrack,
  ExtendedNodeData,
  MeshBounds,
  ModelGroundData,
  NodeData,
} from './gltf'
export { type AnimationClipClass, classifyAnimationClip, isGearClip } from './gltf/clipNames'

import type {
  Animation,
  AnimationKey,
  AnimationSet,
  AnimationTrack,
  ModelGroundData,
  ModelNodes,
  NodeData,
} from './gltf'
import { computeMinYAtGearState, getKeysAtTime, parseExtendedNodes, parseGroundDataGltf1 } from './gltf'
import { type AnimationClipClass, classifyAnimationClip, isGearClip } from './gltf/clipNames'
import { type GltfClip, readKeys, type UnreadClip } from './gltf/modelParts'
import { readNoseWheel } from './gltf/noseWheelReader'

// =============================================================================
// Caches
// =============================================================================

/** Cache of parsed animation sets by model URL */
const animationSetCache = new Map<string, AnimationSet>()

/** A parse under way, shared by all who ask for the address; one forgotten meanwhile leaves no trace in the caches */
interface PendingParse<T> {
  promise: Promise<T | null>
  isForgotten: boolean
}

/** Pending parses to avoid duplicate parsing */
const pendingParses = new Map<string, PendingParse<AnimationSet>>()

/** URLs that failed to fetch/parse (avoid repeated fetch attempts and log spam) */
const failedAnimationUrls = new Set<string>()

// =============================================================================
// CLIP TRANSFORM CACHE (gear, spoilers, reversers)
// =============================================================================
// Cache computed node transforms at discrete progress intervals to avoid
// expensive quaternion slerp and matrix operations every frame.
// Since gear, spoilers and reversers move slowly, snapping to nearest 2% interval is imperceptible.
// Wheel spin is not cached: 2% of a revolution is a visible step at taxi speed.

/** Number of cached progress steps (50 = 2% intervals from 0.0 to 1.0) */
const GEAR_CACHE_STEPS = 50

/** Progress step size (0.02 = 2%) */
const GEAR_CACHE_STEP_SIZE = 1.0 / GEAR_CACHE_STEPS

/** One node's cached pose delta */
interface CachedNodeTransform {
  translation: { x: number; y: number; z: number }
  rotation: { x: number; y: number; z: number; w: number }
  scale: { x: number; y: number; z: number }
}

/** Cached transforms: Map<modelUrl, Map<clipClass, Map<progressIndex, Map<nodeName, transform>>>> */
const clipTransformCache = new Map<string, Map<ProgressClipClass, Map<number, Map<string, CachedNodeTransform>>>>()

/**
 * Get the nearest cached progress index for a progress value
 */
function getProgressCacheIndex(progress: number): number {
  return Math.round(progress / GEAR_CACHE_STEP_SIZE)
}

/** Cache of ground data by model URL */
const groundDataCache = new Map<string, ModelGroundData>()

/** Pending ground data parses */
const pendingGroundDataParses = new Map<string, PendingParse<ModelGroundData>>()

/** URLs that failed to fetch (avoid repeated fetch attempts) */
const failedGroundDataUrls = new Set<string>()

// =============================================================================
// Animation Set Parsing
// =============================================================================

/**
 * Parse animation set from a GLB URL
 * Results are cached by URL to avoid re-parsing
 */
export async function parseAnimationSetFromUrl(glbUrl: string): Promise<AnimationSet | null> {
  // Skip empty URLs (pending conversions have no URL yet)
  if (!glbUrl || glbUrl === '') {
    return null
  }

  // Check cache first
  if (animationSetCache.has(glbUrl)) {
    return animationSetCache.get(glbUrl)!
  }

  // Skip URLs that have already failed (avoid log spam)
  if (failedAnimationUrls.has(glbUrl)) {
    return null
  }

  // Check if already parsing
  if (pendingParses.has(glbUrl)) {
    return pendingParses.get(glbUrl)!.promise
  }

  // Start parsing
  const parse: PendingParse<AnimationSet> = { promise: Promise.resolve(null), isForgotten: false }
  parse.promise = (async () => {
    try {
      const response = await fetch(glbUrl)
      if (!response.ok) {
        console.warn(`[AnimParser] Failed to fetch ${glbUrl}: ${response.statusText}`)
        if (!parse.isForgotten) failedAnimationUrls.add(glbUrl)
        return null
      }

      const arrayBuffer = await response.arrayBuffer()
      const animationSet = parseAnimationSetFromArrayBuffer(arrayBuffer, glbUrl)

      if (animationSet && !parse.isForgotten) {
        animationSetCache.set(glbUrl, animationSet)
      }

      return animationSet
    } catch (error) {
      console.error(`[AnimParser] Error parsing ${glbUrl}:`, error)
      if (!parse.isForgotten) failedAnimationUrls.add(glbUrl)
      return null
    } finally {
      if (!parse.isForgotten) pendingParses.delete(glbUrl)
    }
  })()

  pendingParses.set(glbUrl, parse)
  return parse.promise
}

/**
 * Parse animation set from a GLB array buffer
 */
function parseAnimationSetFromArrayBuffer(arrayBuffer: ArrayBuffer, glbUrl: string): AnimationSet | null {
  try {
    // Parse glTF JSON from GLB
    const dv = new DataView(arrayBuffer, 12, 4)
    const jsonChunkLength = dv.getUint32(0, true)

    const jsonDataChunk = arrayBuffer.slice(20, 20 + jsonChunkLength)
    const decoder = new TextDecoder('UTF-8')
    const jsonText = decoder.decode(jsonDataChunk)
    const gltfJson = JSON.parse(jsonText)

    // Get binary data chunk
    const binOffset = 20 + jsonChunkLength
    const binDv = new DataView(arrayBuffer, binOffset, 4)
    const binChunkLength = binDv.getUint32(0, true)
    const binDataChunk = arrayBuffer.slice(binOffset + 8, binOffset + 8 + binChunkLength)

    // Parse nodes
    const nodes = parseNodes(gltfJson)

    // Parse animations
    const { animations, unread } = parseAnimations(gltfJson, binDataChunk)
    for (const { name, error } of unread) {
      console.error(`[AnimParser] Could not read the clip ${name} of ${glbUrl}, so it is not played:`, error)
    }

    return { animations, nodes }
  } catch (error) {
    console.error('[AnimParser] Failed to parse GLB:', error)
    return null
  }
}

/**
 * Parse node data from glTF JSON
 */
// biome-ignore lint/suspicious/noExplicitAny: glTF JSON parsing
function parseNodes(gltfJson: any): Map<string, NodeData> {
  const nodes = new Map<string, NodeData>()

  if (!gltfJson.nodes) return nodes

  for (let i = 0; i < gltfJson.nodes.length; i++) {
    const node = gltfJson.nodes[i]
    const name = node.name || `node_${i}`

    // Default transforms
    const translation = node.translation || [0, 0, 0]
    const rotation = node.rotation || [0, 0, 0, 1]
    const scale = node.scale || [1, 1, 1]

    // Compute inverse rotation for transform calculations
    const origQuat = new Cesium.Quaternion(rotation[0], rotation[1], rotation[2], rotation[3])
    const invQuat = Cesium.Quaternion.inverse(origQuat, new Cesium.Quaternion())
    const invMatrix = Cesium.Matrix3.fromQuaternion(invQuat, new Cesium.Matrix3())

    nodes.set(name, {
      name,
      translation,
      rotation,
      scale,
      invRotation: invQuat,
      invRotationMatrix: invMatrix,
    })
  }

  return nodes
}

/** The clips of a file, with those left out because an accessor of theirs could not be read */
interface ParsedClips {
  animations: Animation[]
  unread: UnreadClip[]
}

/**
 * Parse animations from glTF JSON and binary data
 */
// biome-ignore lint/suspicious/noExplicitAny: glTF JSON parsing
function parseAnimations(gltfJson: any, binData: ArrayBuffer): ParsedClips {
  const parsed: ParsedClips = { animations: [], unread: [] }
  const bin = new DataView(binData)
  // A glTF 1.0 file has an object here, which has no length
  const count = gltfJson.animations?.length ?? 0
  for (let i = 0; i < count; i++) {
    const clip = gltfJson.animations[i]
    const name = clip.name || `animation_${i}`
    try {
      parsed.animations.push({ name, ...readTracks(gltfJson, bin, clip) })
    } catch (error) {
      parsed.unread.push({ name, error })
    }
  }
  return parsed
}

/**
 * The keys of a clip by the name of the node they move, and the time of its last key
 *
 * @throws When an accessor of the clip cannot be read
 */
// biome-ignore lint/suspicious/noExplicitAny: glTF JSON parsing
function readTracks(gltfJson: any, bin: DataView, clip: GltfClip): Omit<Animation, 'name'> {
  const tracks = new Map<string, AnimationTrack>()
  let duration = 0
  for (const channel of clip.channels) {
    const { node: nodeIndex, path } = channel.target
    const node = nodeIndex === undefined ? undefined : gltfJson.nodes[nodeIndex]
    if (!node) continue
    const nodeName = node.name || `node_${nodeIndex}`
    const track = tracks.get(nodeName) ?? { translationKeys: [], rotationKeys: [], scaleKeys: [] }
    tracks.set(nodeName, track)
    const moved = keysOfPath(track, path)
    for (const key of readKeys(gltfJson, bin, clip, channel)) {
      if (key.time > duration) duration = key.time
      moved?.push(key)
    }
  }
  return { duration, tracks }
}

/** The keys of a track that a channel's path adds to, or undefined for a path that moves no node */
function keysOfPath(track: AnimationTrack, path: string): AnimationKey[] | undefined {
  if (path === 'translation') return track.translationKeys
  if (path === 'rotation') return track.rotationKeys
  if (path === 'scale') return track.scaleKeys
  return undefined
}

// =============================================================================
// Animation Application (Cesium-specific)
// =============================================================================

/** A node's pose relative to its rest pose, as a clip's keys give it at one time */
interface NodePoseDelta {
  translation: Cesium.Cartesian3
  rotation: Cesium.Quaternion
  scale: Cesium.Cartesian3
}

/** A model node with the matrix it had before any clip was applied */
type PosedNode = Cesium.ModelNode & { _originalMatrix?: Cesium.Matrix4 }

/** Linear interpolation of Vec3 keys at a time, or null for a track without keys */
function vec3AtTime(keys: AnimationKey[], time: number): Cesium.Cartesian3 | null {
  const pair = getKeysAtTime(keys, time)
  if (!pair) return null
  const [k0, k1] = pair
  const start = new Cesium.Cartesian3(k0.value[0], k0.value[1], k0.value[2])
  if (k0.time === k1.time) return start
  const end = new Cesium.Cartesian3(k1.value[0], k1.value[1], k1.value[2])
  return Cesium.Cartesian3.lerp(start, end, (time - k0.time) / (k1.time - k0.time), new Cesium.Cartesian3())
}

/** Translation from the node's rest translation, in the node's local space */
function translationDelta(track: AnimationTrack, nodeData: NodeData, time: number): Cesium.Cartesian3 {
  const value = vec3AtTime(track.translationKeys, time)
  if (!value) return new Cesium.Cartesian3(0, 0, 0)
  const delta = new Cesium.Cartesian3(
    value.x - nodeData.translation[0],
    value.y - nodeData.translation[1],
    value.z - nodeData.translation[2],
  )
  return Cesium.Matrix3.multiplyByVector(nodeData.invRotationMatrix, delta, delta)
}

/** Scale relative to the node's rest scale */
function scaleDelta(track: AnimationTrack, nodeData: NodeData, time: number): Cesium.Cartesian3 {
  const value = vec3AtTime(track.scaleKeys, time)
  if (!value) return new Cesium.Cartesian3(1, 1, 1)
  return new Cesium.Cartesian3(value.x / nodeData.scale[0], value.y / nodeData.scale[1], value.z / nodeData.scale[2])
}

/** Rotation from the node's rest rotation, in the node's local space */
function rotationDelta(track: AnimationTrack, nodeData: NodeData, time: number): Cesium.Quaternion {
  const pair = getKeysAtTime(track.rotationKeys, time)
  if (!pair) return new Cesium.Quaternion(0, 0, 0, 1)
  const [k0, k1] = pair
  let result = new Cesium.Quaternion(k0.value[0], k0.value[1], k0.value[2], k0.value[3])
  if (k0.time !== k1.time) {
    const end = new Cesium.Quaternion(k1.value[0], k1.value[1], k1.value[2], k1.value[3])
    result = Cesium.Quaternion.slerp(result, end, (time - k0.time) / (k1.time - k0.time), new Cesium.Quaternion())
  }

  const resultAxis = new Cesium.Cartesian3(1, 0, 0)
  const resultAngle = Cesium.Quaternion.computeAngle(result)
  if (Math.abs(resultAngle) > Cesium.Math.EPSILON5) {
    Cesium.Quaternion.computeAxis(result, resultAxis)
  }
  Cesium.Matrix3.multiplyByVector(nodeData.invRotationMatrix, resultAxis, resultAxis)
  Cesium.Quaternion.fromAxisAngle(resultAxis, resultAngle, result)
  return Cesium.Quaternion.multiply(result, nodeData.invRotation, new Cesium.Quaternion())
}

/** Set a node's matrix to its original matrix times a pose delta */
function setNodePose(node: PosedNode, pose: NodePoseDelta): void {
  if (!node._originalMatrix) {
    node._originalMatrix = node.matrix.clone()
  }
  const transformMatrix = Cesium.Matrix4.fromTranslationQuaternionRotationScale(
    pose.translation,
    pose.rotation,
    pose.scale,
    new Cesium.Matrix4(),
  )
  node.matrix = Cesium.Matrix4.multiply(node._originalMatrix, transformMatrix, new Cesium.Matrix4())
}

/** A clip class driven by a progress from 0 to 1, through the progress cache */
export type ProgressClipClass = Exclude<AnimationClipClass, 'wheelSpin'>

/** Degrees a wheel clip may miss one revolution by, step off its axis by, or come within of a half-turn step */
const WHEEL_REVOLUTION_TOLERANCE_DEG = 4

/** A rotation step smaller than this, in radians, is a held key (float32 noise on a repeated key is far below it) */
const HELD_KEY_RADIANS = 1e-5

/** Clips per class for each parsed animation set; wheel-spin clips only when they make one revolution */
const clipsByClass = new WeakMap<AnimationSet, Map<AnimationClipClass, Animation[]>>()

/**
 * The clips of one class in an animation set, classified once per set. Wheel-spin clips that do not make one
 * revolution (isOneRevolutionClip) are left out.
 */
function clipsOfClass(animationSet: AnimationSet, clipClass: AnimationClipClass): Animation[] {
  let byClass = clipsByClass.get(animationSet)
  if (!byClass) {
    byClass = new Map()
    for (const animation of animationSet.animations) {
      const found = classifyAnimationClip(animation.name)
      if (found === null || (found === 'wheelSpin' && !isOneRevolutionClip(animation))) continue
      byClass.set(found, [...(byClass.get(found) ?? []), animation])
    }
    dropWheelClipsOnGearNodes(byClass)
    clipsByClass.set(animationSet, byClass)
  }
  return byClass.get(clipClass) ?? []
}

/**
 * Leave out wheel-spin clips that target a node a gear clip of the same model moves: the two would overwrite each
 * other's pose. The converted FSLTL and AIG models have none; a model that does is logged once.
 */
function dropWheelClipsOnGearNodes(byClass: Map<AnimationClipClass, Animation[]>): void {
  const gearNodes = new Set((byClass.get('gear') ?? []).flatMap((a) => [...a.tracks.keys()]))
  const wheels = byClass.get('wheelSpin') ?? []
  const shared = wheels.filter((a) => [...a.tracks.keys()].some((node) => gearNodes.has(node)))
  if (shared.length === 0) return
  byClass.set(
    'wheelSpin',
    wheels.filter((a) => !shared.includes(a)),
  )
  console.warn(`[AnimParser] Not spinning wheel clips that move a gear node: ${shared.map((a) => a.name).join(', ')}`)
}

/** First and last key time over every track of a clip; [0, duration] for a clip without keys */
function clipKeyRange(animation: Animation): { start: number; end: number } {
  let range = keyRanges.get(animation)
  if (!range) {
    range = computeClipKeyRange(animation)
    keyRanges.set(animation, range)
  }
  return range
}

/** Key ranges per clip, computed once */
const keyRanges = new WeakMap<Animation, { start: number; end: number }>()

function computeClipKeyRange(animation: Animation): { start: number; end: number } {
  let start = Number.POSITIVE_INFINITY
  let end = Number.NEGATIVE_INFINITY
  for (const track of animation.tracks.values()) {
    for (const keys of [track.translationKeys, track.rotationKeys, track.scaleKeys]) {
      if (keys.length === 0) continue
      start = Math.min(start, keys[0].time)
      end = Math.max(end, keys[keys.length - 1].time)
    }
  }
  return start <= end ? { start, end } : { start: 0, end: animation.duration }
}

/**
 * The clip time for a progress, over the clip's own key range: some clips start mid-timeline (E170/E190 at 4.17 s,
 * ATR 72 wheels at 100 s), so progress 0 is the first key, not time 0.
 *
 * @param animation - The clip
 * @param percent - Progress, clamped to 0..1
 * @returns Clip time in seconds
 */
export function clipTimeAtPercent(animation: Animation, percent: number): number {
  const { start, end } = clipKeyRange(animation)
  return start + (end - start) * Math.max(0, Math.min(1, percent))
}

/** The rotation from quaternion a to quaternion b, as an angle in radians (0..π, the shortest way) and a unit axis */
function rotationStep(a: number[], b: number[]): { angle: number; axis: [number, number, number] } {
  const [ax, ay, az, aw] = [-a[0], -a[1], -a[2], a[3]]
  const [bx, by, bz, bw] = b
  let w = aw * bw - ax * bx - ay * by - az * bz
  let x = aw * bx + ax * bw + ay * bz - az * by
  let y = aw * by - ax * bz + ay * bw + az * bx
  let z = aw * bz + ax * by - ay * bx + az * bw
  if (w < 0) [w, x, y, z] = [-w, -x, -y, -z]
  const sinHalf = Math.hypot(x, y, z)
  const angle = 2 * Math.atan2(sinHalf, w)
  return { angle, axis: sinHalf > 0 ? [x / sinHalf, y / sinHalf, z / sinHalf] : [1, 0, 0] }
}

/** Whether rotation keys turn one revolution, every step the same way about one axis and short of a half-turn */
function turnsOnceAboutOneAxis(keys: AnimationKey[]): boolean {
  const tolerance = Cesium.Math.toRadians(WHEEL_REVOLUTION_TOLERANCE_DEG)
  let axis: [number, number, number] | null = null
  let total = 0
  for (let i = 1; i < keys.length; i++) {
    const step = rotationStep(keys[i - 1].value, keys[i].value)
    if (step.angle < HELD_KEY_RADIANS) continue
    if (step.angle > Math.PI - tolerance) return false
    axis ??= step.axis
    const alignment = step.axis[0] * axis[0] + step.axis[1] * axis[1] + step.axis[2] * axis[2]
    if (alignment < Math.cos(tolerance)) return false
    total += step.angle
  }
  return Math.abs(total - 2 * Math.PI) <= tolerance
}

/**
 * Whether a wheel clip can be driven by a spin phase: every rotation track turns one revolution, monotonic about one
 * axis, within WHEEL_REVOLUTION_TOLERANCE_DEG (4°) of 360°, with no step of a half-turn or more. Clips that reverse
 * partway, stop short of a turn or step 180° (where the direction between keys is undefined) fail.
 *
 * @param animation - A wheel-spin clip
 * @returns True when the clip makes one revolution
 */
export function isOneRevolutionClip(animation: Animation): boolean {
  const rotating = [...animation.tracks.values()].filter((t) => t.rotationKeys.length >= 2)
  return rotating.length > 0 && rotating.every((t) => turnsOnceAboutOneAxis(t.rotationKeys))
}

/** The progress cache of one model URL and clip class */
function progressCacheFor(
  modelUrl: string,
  clipClass: ProgressClipClass,
): Map<number, Map<string, CachedNodeTransform>> {
  let urlCache = clipTransformCache.get(modelUrl)
  if (!urlCache) {
    urlCache = new Map()
    clipTransformCache.set(modelUrl, urlCache)
  }
  let classCache = urlCache.get(clipClass)
  if (!classCache) {
    classCache = new Map()
    urlCache.set(clipClass, classCache)
  }
  return classCache
}

/**
 * Apply every clip of one class (gear, spoiler or reverser) to a model at a progress.
 *
 * Uses transforms cached per model URL and class at discrete 2% intervals, to avoid quaternion slerp and matrix
 * operations every frame.
 *
 * @param model - Cesium Model primitive
 * @param animationSet - Parsed animation set
 * @param clipClass - The class of clips to apply
 * @param percent - Progress (0 = stowed or retracted, 1 = deployed or extended)
 * @param modelUrl - Model URL, the cache key
 * @returns Number of nodes the pose covers (written now, or already in place from the last frame at the same 2% step);
 *   0 when the model has no node of this class
 */
export function applyClipAnimationsPercent(
  model: Cesium.Model,
  animationSet: AnimationSet,
  clipClass: ProgressClipClass,
  percent: number,
  modelUrl: string,
): number {
  const cacheIndex = getProgressCacheIndex(Math.max(0, Math.min(1, percent)))
  const classCache = progressCacheFor(modelUrl, clipClass)
  const cached = classCache.get(cacheIndex)
  const lastByClass = lastAppliedIndex.get(model) ?? new Map<ProgressClipClass, number>()
  lastAppliedIndex.set(model, lastByClass)
  if (cached && lastByClass.get(clipClass) === cacheIndex) {
    return cached.size
  }
  lastByClass.set(clipClass, cacheIndex)
  if (cached) {
    return applyCachedTransforms(model, animationSet, cached)
  }

  const progressCache = new Map<string, CachedNodeTransform>()
  for (const animation of clipsOfClass(animationSet, clipClass)) {
    const time = clipTimeAtPercent(animation, cacheIndex * GEAR_CACHE_STEP_SIZE)
    applyClipAtTime(model, animationSet, animation, time, progressCache)
  }
  classCache.set(cacheIndex, progressCache)
  return progressCache.size
}

/** The cache index last applied per model and clip class, so a pose held between frames is not rewritten */
const lastAppliedIndex = new WeakMap<Cesium.Model, Map<ProgressClipClass, number>>()

/** The wheel phase last applied per model, so parked or held wheels are not rewritten */
const lastWheelTurn = new WeakMap<Cesium.Model, number>()

/**
 * Turn every one-revolution wheel clip of a model to a spin phase, uncached so the wheel turns smoothly at taxi speed.
 *
 * @param model - Cesium Model primitive
 * @param animationSet - Parsed animation set
 * @param phase - Wheel phase in revolutions; only the fraction counts
 * @returns Number of wheel clips applied
 */
export function applyWheelSpin(model: Cesium.Model, animationSet: AnimationSet, phase: number): number {
  const turn = phase - Math.floor(phase)
  const clips = clipsOfClass(animationSet, 'wheelSpin')
  if (lastWheelTurn.get(model) === turn) {
    return clips.length
  }
  lastWheelTurn.set(model, turn)
  for (const animation of clips) {
    applyClipAtTime(model, animationSet, animation, clipTimeAtPercent(animation, turn), null)
  }
  return clips.length
}

/**
 * Apply cached transforms directly to model nodes - O(nodes) with minimal computation
 */
function applyCachedTransforms(
  model: Cesium.Model,
  animationSet: AnimationSet,
  cache: Map<string, CachedNodeTransform>,
): number {
  let appliedCount = 0
  for (const [nodeName, transform] of cache) {
    if (!animationSet.nodes.has(nodeName)) continue
    const node = model.getNode(nodeName)
    if (!node) continue
    const { translation: t, rotation: r, scale: s } = transform
    setNodePose(node, {
      translation: new Cesium.Cartesian3(t.x, t.y, t.z),
      rotation: new Cesium.Quaternion(r.x, r.y, r.z, r.w),
      scale: new Cesium.Cartesian3(s.x, s.y, s.z),
    })
    appliedCount++
  }
  return appliedCount
}

/**
 * Pose every node a clip animates at a clip time, recording each pose in the cache when one is given
 */
function applyClipAtTime(
  model: Cesium.Model,
  animationSet: AnimationSet,
  animation: Animation,
  time: number,
  cache: Map<string, CachedNodeTransform> | null,
): void {
  for (const [nodeName, track] of animation.tracks) {
    const nodeData = animationSet.nodes.get(nodeName)
    if (!nodeData) continue
    const node = model.getNode(nodeName)
    if (!node) continue
    const pose: NodePoseDelta = {
      translation: translationDelta(track, nodeData, time),
      rotation: rotationDelta(track, nodeData, time),
      scale: scaleDelta(track, nodeData, time),
    }
    const { translation: t, rotation: r, scale: s } = pose
    cache?.set(nodeName, {
      translation: { x: t.x, y: t.y, z: t.z },
      rotation: { x: r.x, y: r.y, z: r.z, w: r.w },
      scale: { x: s.x, y: s.y, z: s.z },
    })
    setNodePose(node, pose)
  }
}

/**
 * Pose what one clip animates as the clip has it at a time. Nothing is cached: every call writes the nodes.
 *
 * @param model - Cesium Model primitive, ready
 * @param animationSet - Parsed animation set
 * @param clipName - The clip's name; every clip that has it is posed
 * @param time - Clip time in seconds
 */
export function poseClip(model: Cesium.Model, animationSet: AnimationSet, clipName: string, time: number): void {
  for (const animation of animationSet.animations) {
    if (animation.name === clipName) applyClipAtTime(model, animationSet, animation, time, null)
  }
}

// =============================================================================
// Cache Management
// =============================================================================

/** Drop a parse under way, or all of them: who asks next starts one of its own */
function forgetPending<T>(pending: Map<string, PendingParse<T>>, url?: string): void {
  for (const [address, parse] of pending) {
    if (url && address !== url) continue
    parse.isForgotten = true
    pending.delete(address)
  }
}

/**
 * Clear what was read from a URL, or failed to be, or everything
 */
export function clearAnimationCache(url?: string): void {
  forgetPending(pendingParses, url)
  forgetPending(pendingGroundDataParses, url)
  if (url) {
    animationSetCache.delete(url)
    groundDataCache.delete(url)
    clipTransformCache.delete(url)
    failedGroundDataUrls.delete(url)
    failedAnimationUrls.delete(url)
  } else {
    animationSetCache.clear()
    groundDataCache.clear()
    clipTransformCache.clear()
    failedGroundDataUrls.clear()
    failedAnimationUrls.clear()
  }
}

// =============================================================================
// Ground Data Computation
// =============================================================================

/**
 * Get cached ground data for a model URL, or null if not yet computed
 */
export function getModelGroundData(modelUrl: string): ModelGroundData | null {
  return groundDataCache.get(modelUrl) ?? null
}

/**
 * Parse ground data from a GLB URL
 * Results are cached by URL to avoid re-parsing
 */
export async function parseGroundDataFromUrl(glbUrl: string): Promise<ModelGroundData | null> {
  // Skip empty URLs (pending conversions have no URL yet)
  if (!glbUrl || glbUrl === '') {
    return null
  }

  // Check cache first
  if (groundDataCache.has(glbUrl)) {
    return groundDataCache.get(glbUrl)!
  }

  // Skip URLs that have already failed (avoid console spam)
  if (failedGroundDataUrls.has(glbUrl)) {
    return null
  }

  // Check if already parsing
  if (pendingGroundDataParses.has(glbUrl)) {
    return pendingGroundDataParses.get(glbUrl)!.promise
  }

  // Start parsing
  const parse: PendingParse<ModelGroundData> = { promise: Promise.resolve(null), isForgotten: false }
  parse.promise = (async () => {
    try {
      const response = await fetch(glbUrl)
      if (!response.ok) {
        // Don't log warning for Tauri asset failures (common during dev)
        if (!glbUrl.includes('asset.localhost')) {
          console.warn(`[GroundData] Failed to fetch ${glbUrl}: ${response.statusText}`)
        }
        if (!parse.isForgotten) failedGroundDataUrls.add(glbUrl)
        return null
      }

      const arrayBuffer = await response.arrayBuffer()
      const groundData = parseGroundDataFromArrayBuffer(arrayBuffer, glbUrl)
      if (!parse.isForgotten) groundDataCache.set(glbUrl, groundData)
      return groundData
    } catch (error) {
      console.error(`[GroundData] Error parsing ${glbUrl}:`, error)
      if (!parse.isForgotten) failedGroundDataUrls.add(glbUrl)
      return null
    } finally {
      if (!parse.isForgotten) pendingGroundDataParses.delete(glbUrl)
    }
  })()

  pendingGroundDataParses.set(glbUrl, parse)
  return parse.promise
}

/** The name of the one node the converter hangs a model under that its package draws too large (gltf_scale.py) */
const SCALE_NODE = 'model_scale'

function readModelNodes(nodes: { name?: string; scale?: number[] }[]): ModelNodes {
  const names = nodes.flatMap(({ name }) => (name ? [name] : []))
  return { names, scale: nodes.find(({ name }) => name === SCALE_NODE)?.scale?.[0] ?? 1 }
}

/**
 * Parse ground data from a GLB array buffer
 *
 * Handles both glTF 2.0 (arrays, Y-up) and glTF 1.0 (objects, Z-up) formats.
 * FR24/FlightGear models use glTF 1.0 with Z as vertical axis.
 * FSLTL models use glTF 2.0 with Y as vertical axis.
 *
 * @throws When the bytes are no glTF binary
 */
function parseGroundDataFromArrayBuffer(arrayBuffer: ArrayBuffer, glbUrl: string): ModelGroundData {
  // Parse glTF JSON from GLB
  const dv = new DataView(arrayBuffer, 12, 4)
  const jsonChunkLength = dv.getUint32(0, true)

  const jsonDataChunk = arrayBuffer.slice(20, 20 + jsonChunkLength)
  const decoder = new TextDecoder('UTF-8')
  const jsonText = decoder.decode(jsonDataChunk)
  const gltfJson = JSON.parse(jsonText)

  // Detect glTF version: 1.0 uses object-based collections, 2.0 uses arrays
  const isGltf1 = gltfJson.meshes && !Array.isArray(gltfJson.meshes)

  if (isGltf1) {
    // glTF 1.0 format (FR24/FlightGear models)
    const noseWheel = readNoseWheel(glbUrl, { version: 1, json: gltfJson })
    return { ...parseGroundDataGltf1(gltfJson), noseWheel, nodes: { names: [], scale: 1 } }
  }

  // glTF 2.0 format (FSLTL models)
  // Get binary data chunk for animation parsing
  const binOffset = 20 + jsonChunkLength
  const binDv = new DataView(arrayBuffer, binOffset, 4)
  const binChunkLength = binDv.getUint32(0, true)
  const binDataChunk = arrayBuffer.slice(binOffset + 8, binOffset + 8 + binChunkLength)

  // Parse extended node data with hierarchy and mesh bounds
  const extendedNodes = parseExtendedNodes(gltfJson)

  // Parse animations to identify gear-related nodes. readNoseWheel names a gear clip that cannot be read.
  const { animations } = parseAnimations(gltfJson, binDataChunk)
  const gearAnimations = animations.filter((a) => isGearClip(a.name))

  // Compute ground data at both gear states
  const bin = new DataView(binDataChunk)
  const gearUpMinY = computeMinYAtGearState(extendedNodes, gearAnimations, 0.0, gltfJson, bin)
  const gearDownMinY = computeMinYAtGearState(extendedNodes, gearAnimations, 1.0, gltfJson, bin)

  const noseWheel = readNoseWheel(glbUrl, { version: 2, json: gltfJson, bin: binDataChunk })
  return { gearUpMinY, gearDownMinY, noseWheel, nodes: readModelNodes(gltfJson.nodes ?? []) }
}
