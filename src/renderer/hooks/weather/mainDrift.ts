/**
 * The cloud drift of a view: how far the wind has moved the noise in each layer, and where the noise is fixed in
 * the world. Each view steps its own; an inset takes the main view's as it stands when it opens, read straight
 * from the main window, and goes on by its own clock from there.
 */

import * as Cesium from 'cesium'
import { WEATHER_STAGE_MAX_LAYERS } from '@/constants/weather'
import { type Lightning, lightningNow } from '@/hooks/useLightning'
import type { CloudLayer, WindState } from '@/types'
import {
  type CloudDriftLayer,
  type CloudDriftState,
  copyCloudDrift,
  createCloudDrift,
  stepCloudDrift,
} from '@/utils/cloudDrift'
import { isStormForm } from '@/utils/cloudForm'
import {
  buildCloudLayerUniforms,
  horizontalNoiseOffset,
  type NoiseOriginAnchor,
  noiseOriginNeedsReset,
} from '@/utils/weatherStage'

/** Where the noise field is fixed in the world; moved per `noiseOriginNeedsReset` */
export interface NoiseOrigin extends NoiseOriginAnchor {
  point: Cesium.Cartesian3
  /** ECEF to east-north-up at the point: the axes the noise is fixed in */
  rotation: Cesium.Matrix3
}

/** Where a frame lies in the noise field */
interface NoisePlacement {
  /** The frame's origin from the noise origin, horizontal only, in the frame's axes; for the puddles and splashes */
  noiseOffset: Cesium.Cartesian3
  /** From the frame to the cloud noise field: its east and north in the frame's axes, and the frame's origin in it */
  noiseEast: Cesium.Cartesian3
  noiseNorth: Cesium.Cartesian3
  noisePlace: Cesium.Cartesian2
}

/** The part of the stage's east-north-up frame that places it in the noise field */
export interface NoiseFrame extends NoisePlacement {
  anchor: NoiseOriginAnchor
  /** The ground the frame sits on, ellipsoid height in meters */
  ground: { groundM: number }
  ecefToEnuRotation: Cesium.Matrix3
}

/** The main view's clouds at the moment of reading, for an inset to copy */
export interface MainCloudDrift {
  drift: CloudDriftState
  noiseOrigin: NoiseOrigin | null
}

declare global {
  interface Window {
    /**
     * Reads the main view's cloud drift, as its next step with these layers would leave it; set in the main window
     * only, read by the insets
     */
    __mainCloudDrift?: (layers: readonly CloudDriftLayer[]) => MainCloudDrift
  }
}

/** The part of the weather stage's state that the drift is stepped, published and copied from */
export interface DriftRefs {
  frame: { current: NoiseFrame | null }
  /** Cloud drift: eased wind and per-layer offsets, stepped in `preRender` (`stepCloudDrift`) */
  drift: { current: CloudDriftState }
  /** `lightningNow` of the last drift step, or of the view's start before the first; null before that */
  driftTimeMs: { current: number | null }
  /** The noise origin of the frames built so far, or null before the first */
  noiseOrigin: { current: NoiseOrigin | null }
  /** Whether the view is an inset, which copies the main view's drift */
  isInset: boolean
  /** Whether an inset has had its one copy of the main view's drift */
  hasCopiedDrift: { current: boolean }
  /** The weather store's wind, read when stepping the drift */
  wind: { current: WindState }
  /** The weather store's clouds as the drift sees them (`driftLayersOf`), whether the stage draws them or not */
  driftLayers: { current: readonly CloudDriftLayer[] }
  /** Stepped by `useLightning`; only read here */
  lightning: Lightning
}

/** ECEF to the east-north-up axes at a point */
export function fixedToEnuAt(point: Cesium.Cartesian3): Cesium.Matrix4 {
  return Cesium.Matrix4.inverseTransformation(Cesium.Transforms.eastNorthUpToFixedFrame(point), new Cesium.Matrix4())
}

export function noiseOriginAt({ key, lat, lon }: NoiseOriginAnchor, groundM: number): NoiseOrigin {
  const point = Cesium.Cartesian3.fromDegrees(lon, lat, groundM)
  return { key, lat, lon, point, rotation: Cesium.Matrix4.getMatrix3(fixedToEnuAt(point), new Cesium.Matrix3()) }
}

/** The way from a frame, given by its origin and ECEF rotation, to the noise field */
export function noisePlacement(
  origin: NoiseOrigin,
  point: Cesium.Cartesian3,
  ecefToEnuRotation: Cesium.Matrix3,
): NoisePlacement {
  const enuToEcef = Cesium.Matrix3.transpose(ecefToEnuRotation, new Cesium.Matrix3())
  const turn = Cesium.Matrix3.multiply(origin.rotation, enuToEcef, new Cesium.Matrix3())
  const fromOrigin = Cesium.Cartesian3.subtract(point, origin.point, new Cesium.Cartesian3())
  const offset = horizontalNoiseOffset(
    Cesium.Matrix3.multiplyByVector(ecefToEnuRotation, fromOrigin, new Cesium.Cartesian3()),
  )
  const place = Cesium.Matrix3.multiplyByVector(origin.rotation, fromOrigin, new Cesium.Cartesian3())
  return {
    noiseOffset: new Cesium.Cartesian3(offset.x, offset.y, offset.z),
    noiseEast: Cesium.Matrix3.getRow(turn, 0, new Cesium.Cartesian3()),
    noiseNorth: Cesium.Matrix3.getRow(turn, 1, new Cesium.Cartesian3()),
    noisePlace: new Cesium.Cartesian2(place.x, place.y),
  }
}

const NO_LAYER: CloudDriftLayer = { baseM: 0, active: false, isStorm: false }

/** The reported layers in the slots the stage draws them in */
export function driftLayersOf(cloudLayers: readonly CloudLayer[]): CloudDriftLayer[] {
  const staged = buildCloudLayerUniforms(cloudLayers, [])
  return Array.from({ length: WEATHER_STAGE_MAX_LAYERS }, (_, slot) => {
    const layer = staged[slot]
    return layer ? { baseM: layer.base, active: true, isStorm: isStormForm(layer.form) } : NO_LAYER
  })
}

/** Seconds from the last drift step to a time on the flash clock; 0 before the view starts */
function secondsSinceStep(refs: DriftRefs, nowMs: number): number {
  const lastMs = refs.driftTimeMs.current
  return lastMs === null ? 0 : Math.max(0, (nowMs - lastMs) / 1000)
}

/**
 * Moves an inset's noise to the main view's origin, copied into this window's Cesium classes, and its frame with it.
 * An origin that the reset rule would not keep at the inset's anchor, such as another airport's, is left alone.
 */
function takeNoiseOrigin(refs: DriftRefs, main: NoiseOrigin): void {
  const frame = refs.frame.current
  if (frame && noiseOriginNeedsReset(main, frame.anchor)) return
  const origin: NoiseOrigin = {
    key: main.key,
    lat: main.lat,
    lon: main.lon,
    point: Cesium.Cartesian3.clone(main.point, new Cesium.Cartesian3()),
    rotation: Cesium.Matrix3.clone(main.rotation, new Cesium.Matrix3()),
  }
  refs.noiseOrigin.current = origin
  if (!frame) return
  const { anchor, ground, ecefToEnuRotation } = frame
  const point = Cesium.Cartesian3.fromDegrees(anchor.lon, anchor.lat, ground.groundM)
  Object.assign(frame, noisePlacement(origin, point, ecefToEnuRotation))
}

/** Gives an inset the main view's drift and noise origin as they stand now, at the first call only; whether it did */
function copyMainDrift(refs: DriftRefs, layers: readonly CloudDriftLayer[]): boolean {
  if (!refs.isInset || refs.hasCopiedDrift.current) return false
  refs.hasCopiedDrift.current = true
  const main = window.parent.__mainCloudDrift?.(layers)
  if (!main) return false
  copyCloudDrift(main.drift, refs.drift.current)
  if (main.noiseOrigin) takeNoiseOrigin(refs, main.noiseOrigin)
  return true
}

/**
 * Advances the cloud drift by the seconds since the last frame, on the flash clock. An inset's first step with a
 * layer starts from the main view's drift instead.
 */
function stepDrift(refs: DriftRefs): void {
  const nowMs = lightningNow(refs.lightning)
  const layers = refs.driftLayers.current
  const isCopied = layers.some(({ active }) => active) && copyMainDrift(refs, layers)
  const dtS = isCopied ? 0 : secondsSinceStep(refs, nowMs)
  refs.driftTimeMs.current = nowMs
  stepCloudDrift(refs.drift.current, refs.wind.current, layers, dtS)
}

/** A copy of the drift stepped on from the last frame to now with the layers given */
function driftNow(refs: DriftRefs, layers: readonly CloudDriftLayer[]): CloudDriftState {
  const drift = createCloudDrift()
  copyCloudDrift(refs.drift.current, drift)
  stepCloudDrift(drift, refs.wind.current, layers, secondsSinceStep(refs, lightningNow(refs.lightning)))
  return drift
}

/** Puts the main view's drift on `window.__mainCloudDrift`, where the insets read it; returns the removal */
function publishMainDrift(refs: DriftRefs): () => void {
  const read = (layers: readonly CloudDriftLayer[]) => ({
    drift: driftNow(refs, layers),
    noiseOrigin: refs.noiseOrigin.current,
  })
  window.__mainCloudDrift = read
  return () => {
    if (window.__mainCloudDrift === read) delete window.__mainCloudDrift
  }
}

/**
 * Runs a view's cloud drift from now on, a step a frame whether the weather stage is on or not, so that a view back
 * in 3D finds its clouds where the wind has moved them. The main view's is published for the insets.
 *
 * @returns Stops it
 */
export function runDrift(viewer: Cesium.Viewer, refs: DriftRefs): () => void {
  refs.driftTimeMs.current ??= lightningNow(refs.lightning)
  const removeStep = viewer.scene.preRender.addEventListener(() => stepDrift(refs))
  const unpublish = refs.isInset ? null : publishMainDrift(refs)
  return () => {
    removeStep()
    unpublish?.()
  }
}
