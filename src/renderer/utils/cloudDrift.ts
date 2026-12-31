/**
 * Drift of the cloud decks with the reported wind, pure of Cesium and the stores.
 *
 * The shader samples its noise at the point plus an offset, so the clouds move
 * against the offset: a wind from `d` degrees at `v` m/s grows the offset by
 * (sin d, cos d) * v * dt in (east, north), and features move downwind. The
 * velocity eases towards the target wind in closed form, so a step's length
 * does not change the result, and each active layer slot integrates with the
 * shear of its own base, so a changing base never rescales an offset already
 * grown. An offset belongs to the deck a slot held at the last step: when the
 * layers appear, go or move, a surviving deck takes the offset of the last
 * step's nearest deck of its kind (CB or TCU, or neither) rather than another
 * slot's.
 */

import { KNOTS_TO_MS } from '@/constants'
import { CLOUD_DRIFT_EASE_S, CLOUD_DRIFT_SHEAR_TOP_M, WEATHER_STAGE_MAX_LAYERS } from '@/constants/weather'
import type { WindState } from '@/types'

const DEG_TO_RAD = Math.PI / 180

/** One layer slot as `stepCloudDrift` sees it */
export interface CloudDriftLayer {
  /** Cloud base in meters above the ground */
  baseM: number
  /** Whether the slot holds a layer */
  active: boolean
  /** Whether the layer is a CB or TCU */
  isStorm: boolean
}

/** Eased wind and each layer slot's accumulated drift offset, in meters east and north */
export interface CloudDriftState {
  /** Eased wind velocity, meters a second east (positive) and north (positive) */
  eastMs: number
  northMs: number
  /** Last known wind direction in degrees (the direction the wind blows from), or null before one is known */
  directionDeg: number | null
  /** Offset in meters added to the noise sample's east coordinate, per layer slot */
  offsetEastM: number[]
  /** Offset in meters added to the noise sample's north coordinate, per layer slot */
  offsetNorthM: number[]
  /** Base above the ground in meters of each active layer slot at the last step */
  basesM: number[]
  /** Whether each layer slot held a layer at the last step */
  active: boolean[]
  /** Whether each active layer slot held a CB or TCU at the last step */
  storms: boolean[]
}

/** A fresh drift at rest with no known direction, no offset and no layers */
export function createCloudDrift(): CloudDriftState {
  return {
    eastMs: 0,
    northMs: 0,
    directionDeg: null,
    offsetEastM: Array.from({ length: WEATHER_STAGE_MAX_LAYERS }, () => 0),
    offsetNorthM: Array.from({ length: WEATHER_STAGE_MAX_LAYERS }, () => 0),
    basesM: Array.from({ length: WEATHER_STAGE_MAX_LAYERS }, () => 0),
    active: Array.from({ length: WEATHER_STAGE_MAX_LAYERS }, () => false),
    storms: Array.from({ length: WEATHER_STAGE_MAX_LAYERS }, () => false),
  }
}

/**
 * Copies a drift into another, whose arrays are written in place, since the stage's uniforms hold on to them.
 *
 * @param from - The drift to copy; it may come from another window
 * @param to - Overwritten; shares nothing with `from` afterwards
 */
export function copyCloudDrift(from: CloudDriftState, to: CloudDriftState): void {
  to.eastMs = from.eastMs
  to.northMs = from.northMs
  to.directionDeg = from.directionDeg
  for (let slot = 0; slot < WEATHER_STAGE_MAX_LAYERS; slot++) {
    to.offsetEastM[slot] = from.offsetEastM[slot]
    to.offsetNorthM[slot] = from.offsetNorthM[slot]
    to.basesM[slot] = from.basesM[slot]
    to.active[slot] = from.active[slot]
    to.storms[slot] = from.storms[slot]
  }
}

/**
 * How much faster than the reported ground wind a cloud deck drifts at its base:
 * 1 at the ground, rising evenly to 2 at CLOUD_DRIFT_SHEAR_TOP_M and held above.
 *
 * @param baseM - Cloud base in meters above the ground
 */
export function cloudDriftShear(baseM: number): number {
  return 1 + Math.min(Math.max(baseM / CLOUD_DRIFT_SHEAR_TOP_M, 0), 1)
}

/** Target wind velocity for a report, remembering the direction it establishes */
function targetVelocity(state: CloudDriftState, wind: WindState): { eastMs: number; northMs: number } {
  if (wind.speed === 0) {
    return { eastMs: 0, northMs: 0 }
  }
  const directionDeg = wind.isVariable ? state.directionDeg : wind.direction
  if (directionDeg === null) {
    return { eastMs: 0, northMs: 0 }
  }
  state.directionDeg = directionDeg
  const from = directionDeg * DEG_TO_RAD
  const speedMs = wind.speed * KNOTS_TO_MS
  return { eastMs: Math.sin(from) * speedMs, northMs: Math.cos(from) * speedMs }
}

/** Displacement of one velocity component over dtS while easing from v0 to vT */
function easedDisplacement(v0: number, vT: number, dtS: number, decay: number): number {
  return vT * dtS + (v0 - vT) * CLOUD_DRIFT_EASE_S * (1 - decay)
}

/** Whether the layers' bases, kinds or active slots differ from the last step's */
function layersChanged(state: CloudDriftState, layers: readonly CloudDriftLayer[]): boolean {
  return layers.some(
    (layer, slot) =>
      layer.active !== state.active[slot] ||
      (layer.active && (layer.baseM !== state.basesM[slot] || layer.isStorm !== state.storms[slot])),
  )
}

/** The previously active slot whose base is nearest baseM; ties go to the lower slot, -1 when none was active */
function nearestActiveSlot(active: readonly boolean[], bases: readonly number[], baseM: number): number {
  let source = -1
  let best = Infinity
  for (let slot = 0; slot < WEATHER_STAGE_MAX_LAYERS; slot++) {
    if (!active[slot]) continue
    const distance = Math.abs(bases[slot] - baseM)
    if (distance < best) {
      best = distance
      source = slot
    }
  }
  return source
}

/**
 * The last step's slot a layer takes its offset from: the nearest of its kind, or of either kind when there was
 * none of its own, -1 when no slot was active
 */
function sourceSlot(state: CloudDriftState, layer: CloudDriftLayer): number {
  const ofKind = state.active.map((active, slot) => active && state.storms[slot] === layer.isStorm)
  return nearestActiveSlot(ofKind.includes(true) ? ofKind : state.active, state.basesM, layer.baseM)
}

/** Hands each active slot the offset of its source deck (`sourceSlot`), all read before any is written */
function reassignOffsets(state: CloudDriftState, layers: readonly CloudDriftLayer[]): void {
  const oldEast = state.offsetEastM.slice()
  const oldNorth = state.offsetNorthM.slice()
  for (let slot = 0; slot < WEATHER_STAGE_MAX_LAYERS; slot++) {
    if (!layers[slot].active) continue
    const source = sourceSlot(state, layers[slot])
    if (source < 0) continue
    state.offsetEastM[slot] = oldEast[source]
    state.offsetNorthM[slot] = oldNorth[source]
  }
}

/** Records the layers of this step as the last step's */
function rememberLayers(state: CloudDriftState, layers: readonly CloudDriftLayer[]): void {
  for (let slot = 0; slot < WEATHER_STAGE_MAX_LAYERS; slot++) {
    state.active[slot] = layers[slot].active
    if (layers[slot].active) {
      state.basesM[slot] = layers[slot].baseM
      state.storms[slot] = layers[slot].isStorm
    }
  }
}

/**
 * Advances the cloud drift by dtS seconds under the reported wind.
 *
 * When the layers differ from the last step's, each active slot first takes over
 * the offset of the last step's active slot of its kind whose base is nearest to
 * its own, or of either kind when there was none of its kind (ties go to the
 * lower slot; with none active before it keeps its own), then
 * the velocity eases towards the wind over CLOUD_DRIFT_EASE_S in closed form and
 * each active slot's offset grows by the eased displacement times its shear.
 * Inactive slots do not move and are not read.
 *
 * @param state - Stepped in place
 * @param wind - The weather store's wind; gusts are not used
 * @param layers - Each layer slot's base, kind and whether it holds a layer
 * @param dtS - Seconds since the last step; 0 changes nothing except a layer reassignment
 */
export function stepCloudDrift(
  state: CloudDriftState,
  wind: WindState,
  layers: readonly CloudDriftLayer[],
  dtS: number,
): void {
  if (layersChanged(state, layers)) {
    reassignOffsets(state, layers)
    rememberLayers(state, layers)
  }
  const target = targetVelocity(state, wind)
  const decay = Math.exp(-dtS / CLOUD_DRIFT_EASE_S)
  const eastM = easedDisplacement(state.eastMs, target.eastMs, dtS, decay)
  const northM = easedDisplacement(state.northMs, target.northMs, dtS, decay)
  state.eastMs = target.eastMs + (state.eastMs - target.eastMs) * decay
  state.northMs = target.northMs + (state.northMs - target.northMs) * decay
  for (let slot = 0; slot < WEATHER_STAGE_MAX_LAYERS; slot++) {
    if (!layers[slot].active) continue
    const shear = cloudDriftShear(layers[slot].baseM)
    state.offsetEastM[slot] += eastM * shear
    state.offsetNorthM[slot] += northM * shear
  }
}
