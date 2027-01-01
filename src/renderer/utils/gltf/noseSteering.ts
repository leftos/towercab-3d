/** How far, and which way, a model's clip steers its nose wheel. */

import { isNoseSteeringClip } from '@/utils/gltf/clipNames'
import { identityMatrix } from '@/utils/gltf/matrixMath'
import { type Gltf2Json, type GltfChannel, type GltfClip, type PosedModel, readKeys } from '@/utils/gltf/modelParts'
import type { AnimationKey, NoseSteering } from '@/utils/gltf/types'

/** From this turn between two keys on, in degrees, the shortest way round no longer tells the direction */
const AMBIGUOUS_STEP_DEG = 170

/** A clip that turns the wheel less than this in all, in degrees, does not steer it */
const LEAST_STEERING_DEG = 5

/** A step smaller than this, in degrees, is a held key: rounding alone turns a repeated key by less */
const HELD_STEP_DEG = 0.05

/** Two turns that differ by no more than this, in degrees, are even */
const EVEN_DEG = 1

/** A sweep that turns the wheel this far, in degrees, goes all the way round and is straight where it starts */
const FULL_TURN_DEG = 300

const DEGREES = 180 / Math.PI

/** One node that a steering clip turns */
interface SteeringTrack {
  clip: GltfClip
  channel: GltfChannel
  node: number
}

function steeringTracks(json: Gltf2Json): SteeringTrack[] {
  return (json.animations ?? [])
    .filter((clip) => isNoseSteeringClip(clip.name ?? ''))
    .flatMap((clip) =>
      clip.channels.flatMap((channel) => {
        const { node, path } = channel.target
        return path === 'rotation' && node !== undefined ? [{ clip, channel, node }] : []
      }),
    )
}

function isAtOrAbove(node: number, wheel: number, parents: number[]): boolean {
  for (let at = wheel; at >= 0; at = parents[at]) {
    if (at === node) return true
  }
  return false
}

/** The track that carries the wheel, else the first */
function trackOfWheel(tracks: SteeringTrack[], wheels: number[], parents: number[]): SteeringTrack | undefined {
  for (const wheel of wheels) {
    const carrying = tracks.find((track) => isAtOrAbove(track.node, wheel, parents))
    if (carrying) return carrying
  }
  return tracks[0]
}

/**
 * How far a turn about an axis given in a node's parent points up in model space, from -1 to 1. An axis of rotation
 * follows the cofactors of the parent's matrix, which keeps its sense in a mirrored parent.
 */
function upShare([ax, ay, az]: number[], parent: number[]): number {
  const [m0, m1, m2, , m4, m5, m6, , m8, m9, m10] = parent
  const x = ax * (m5 * m10 - m6 * m9) + ay * (m9 * m2 - m10 * m1) + az * (m1 * m6 - m2 * m5)
  const y = ax * (m6 * m8 - m4 * m10) + ay * (m10 * m0 - m8 * m2) + az * (m2 * m4 - m0 * m6)
  const z = ax * (m4 * m9 - m5 * m8) + ay * (m8 * m1 - m9 * m0) + az * (m0 * m5 - m1 * m4)
  return y / (Math.hypot(x, y, z) || 1)
}

/** The rotation that leads from one quaternion to another, the shortest way: its angle, and its axis in the parent */
function stepBetween(from: number[], to: number[]): { degrees: number; axis: number[] } {
  const [ax, ay, az, aw] = [-from[0], -from[1], -from[2], from[3]]
  const [bx, by, bz, bw] = to
  const w = bw * aw - bx * ax - by * ay - bz * az
  const axis = [bw * ax + bx * aw + by * az - bz * ay, bw * ay - bx * az + by * aw + bz * ax]
  axis.push(bw * az + bx * ay - by * ax + bz * aw)
  const degrees = 2 * Math.atan2(Math.hypot(...axis), Math.abs(w)) * DEGREES
  return { degrees, axis: w < 0 ? axis.map((v) => -v) : axis }
}

/**
 * The wheel's angle at each key against the first, added up from key to key and positive to the aircraft's right: seen
 * from above that is clockwise, the other way round than a positive turn about the up axis.
 *
 * @returns Null when a step is too near a half turn to have a direction
 */
function anglesFromFirstKey(keys: AnimationKey[], parent: number[]): number[] | null {
  const angles = [0]
  for (let i = 1; i < keys.length; i++) {
    const { degrees, axis } = stepBetween(keys[i - 1].value, keys[i].value)
    if (degrees >= AMBIGUOUS_STEP_DEG) return null
    angles.push(angles[i - 1] + (upShare(axis, parent) > 0 ? -degrees : degrees))
  }
  return angles
}

/** A run of keys that turns the wheel one way, from the index of its first key to that of its last */
interface Sweep {
  first: number
  last: number
}

/**
 * The sweep of a clip: the run of keys that turns the wheel one way the farthest, the first of even ones. Held keys
 * count within a run and are left out at its ends, so a rest pose before the steering is no part of it.
 */
function widestSweep(angles: number[]): Sweep {
  const turned = (sweep: Sweep): number => Math.abs(angles[sweep.last] - angles[sweep.first])
  let widest: Sweep = { first: 0, last: 0 }
  let run: Sweep = { first: 0, last: 0 }
  let way = 0
  for (let i = 1; i < angles.length; i++) {
    const step = angles[i] - angles[i - 1]
    if (Math.abs(step) < HELD_STEP_DEG) continue
    if (Math.sign(step) !== way) run = { first: i - 1, last: i }
    way = Math.sign(step)
    run.last = i
    if (run.first === widest.first || turned(run) > turned(widest) + EVEN_DEG) widest = { ...run }
  }
  return widest
}

/** The neutral of a sweep: its middle key, or the time between the two middle keys when that leaves even sides */
function neutralOf(sweep: Sweep, angles: number[], keys: AnimationKey[]): { time: number; degrees: number } | null {
  const half = (sweep.first + sweep.last) / 2
  const [before, after] = [Math.floor(half), Math.ceil(half)]
  const degrees = (angles[before] + angles[after]) / 2
  const unevenness = Math.abs(angles[sweep.first] + angles[sweep.last] - 2 * degrees)
  if (before !== after && unevenness > EVEN_DEG) return null
  return { time: (keys[before].time + keys[after].time) / 2, degrees }
}

/** Whether a steering goes all the way round from its neutral, so that the other side lies before the last key */
const isFullTurn = ({ firstKeyDeg, lastKeyDeg }: NoseSteering): boolean =>
  firstKeyDeg === 0 && Math.abs(lastKeyDeg) >= FULL_TURN_DEG

/**
 * The time on a full turn of an angle to the side the clip does not turn first: the rest of the way round from the
 * first key. A clip may stop short of all the way round; in that gap, the nearer of the last and the first key.
 */
function otherSideTime({ neutralTime, lastKeyTime, lastKeyDeg }: NoseSteering, deg: number): number {
  const span = Math.abs(lastKeyDeg)
  const round = Math.max(0, 360 - Math.abs(deg))
  if (round <= span) return neutralTime + (lastKeyTime - neutralTime) * (round / span)
  return round - span < 360 - round ? lastKeyTime : neutralTime
}

/**
 * The time in a steering clip at which the wheel stands at an angle. The clip is taken to turn evenly from its neutral
 * to either end, and a full turn to turn on all the way round to straight again.
 *
 * @param steering - How the clip steers the wheel
 * @param deg - The angle against straight ahead, in degrees, positive to the aircraft's right
 * @returns The clip time in seconds, that of the clip's end for an angle past it
 */
export function steeringTime(steering: NoseSteering, deg: number): number {
  const { firstKeyTime, neutralTime, lastKeyTime, firstKeyDeg, lastKeyDeg } = steering
  const isTowardLast = Math.sign(deg) === Math.sign(lastKeyDeg)
  if (deg !== 0 && !isTowardLast && isFullTurn(steering)) return otherSideTime(steering, deg)
  const [endTime, endDeg] = isTowardLast ? [lastKeyTime, lastKeyDeg] : [firstKeyTime, firstKeyDeg]
  if (deg === 0 || Math.sign(deg) !== Math.sign(endDeg)) return neutralTime
  return neutralTime + (endTime - neutralTime) * Math.min(1, deg / endDeg)
}

/**
 * Read the steering of a model's nose wheel.
 *
 * The neutral of a sweep that makes a full turn is its first key, and of any other its middle key. Neither the pose a
 * converted node rests in nor the clip's first keys tell the latter: both can be full lock, or a rest pose ahead of
 * the sweep.
 *
 * @param json - The glTF document
 * @param bin - Its binary chunk
 * @param model - The model with its gear down
 * @param wheels - The nodes the nose wheel may be, the likeliest first
 * @returns The steering, or null when no clip steers the nose wheel or its direction or neutral cannot be told
 */
export function readNoseSteering(
  json: Gltf2Json,
  bin: DataView,
  model: PosedModel,
  wheels: number[],
): NoseSteering | null {
  const track = trackOfWheel(steeringTracks(json), wheels, model.parents)
  if (!track) return null
  const keys = readKeys(json, bin, track.clip, track.channel)
  const angles = anglesFromFirstKey(keys, model.worlds[model.parents[track.node]] ?? identityMatrix())
  if (!angles) return null
  const sweep = widestSweep(angles)
  const turned = Math.abs(angles[sweep.last] - angles[sweep.first])
  if (turned < LEAST_STEERING_DEG) return null
  const neutral =
    turned >= FULL_TURN_DEG
      ? { time: keys[sweep.first].time, degrees: angles[sweep.first] }
      : neutralOf(sweep, angles, keys)
  if (!neutral) return null
  return {
    clip: track.clip.name ?? '',
    firstKeyTime: keys[sweep.first].time,
    neutralTime: neutral.time,
    lastKeyTime: keys[sweep.last].time,
    firstKeyDeg: angles[sweep.first] - neutral.degrees,
    lastKeyDeg: angles[sweep.last] - neutral.degrees,
  }
}
