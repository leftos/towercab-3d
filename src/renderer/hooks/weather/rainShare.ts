/**
 * How much of the rain and snow a view draws for how high its camera is in the clouds: the weather stage knows the
 * clouds and the ground under them, and registers the share by viewer for `useCesiumPrecipitation` to read.
 */

import * as Cesium from 'cesium'
import { curvatureDropM } from '@/utils/cloudDeckGeometry'
import { type CloudLayerUniform, isStormForm } from '@/utils/cloudForm'
import { type RainCeiling, rainCeilingOf, rainShareAt } from '@/utils/rainCeiling'
import { groundBlendShift } from '@/utils/weatherStage'

/** The part of the stage's east-north-up frame that places the camera among the clouds */
export interface CloudFrame {
  fixedToEnu: Cesium.Matrix4
  /** Vertical shift of the deck when the frame arrived, blending to 0 (see groundBlendShift) */
  shiftStartM: number
  shiftStartMs: number
}

/** The clouds of the stage's inputs */
interface StagedLayers {
  /** Every reported layer, lowest first, those above the drawn ones too; none with the clouds off */
  staged: readonly CloudLayerUniform[]
}

/** What the share is read from */
interface RainShareRefs {
  frame: { current: CloudFrame | null }
  inputs: { current: StagedLayers }
}

export function currentShift(frame: CloudFrame): number {
  return groundBlendShift(frame.shiftStartM, performance.now() - frame.shiftStartMs)
}

/**
 * The camera in the frame's axes, for the cloud shader and the rain share alike. The deck shift is added to it,
 * which moves the whole field (noise included) relative to it.
 *
 * @param result - Vector written with the position
 * @returns `result`
 */
export function cameraInFrame(frame: CloudFrame, camera: Cesium.Camera, result: Cesium.Cartesian3): Cesium.Cartesian3 {
  Cesium.Matrix4.multiplyByPoint(frame.fixedToEnu, camera.positionWC, result)
  result.z += currentShift(frame)
  return result
}

function ceilingOver({ staged }: StagedLayers): RainCeiling | null {
  return rainCeilingOf(
    staged.map(({ base, thickness, coverage, form }) => ({
      baseM: base,
      thicknessM: thickness,
      coverage,
      isStorm: isStormForm(form),
    })),
  )
}

/**
 * Reads a view's rain share.
 *
 * @param isFalling - Whether the weather still has rain or snow; without, the last drops thin out
 */
type RainShareReader = (isFalling: boolean) => number

/**
 * Makes the reader of a view's rain share. It works out where the rain ends once per change of the clouds, and
 * allocates nothing on the other reads. The last drops of a rain that is over keep the end it had, since the clouds
 * they fell from can go with it; where none was known, it is worked out once the clouds are staged.
 *
 * @returns Reads the share for the camera as it is now, by its height as the cloud shader measures it (`deckZ`);
 *   1 without a frame or a staged layer
 */
export function stageRainShare(viewer: Cesium.Viewer, { frame, inputs }: RainShareRefs): RainShareReader {
  const camera = new Cesium.Cartesian3()
  let clouds: StagedLayers | null = null
  let ceiling: RainCeiling | null = null
  return (isFalling) => {
    if ((isFalling || !ceiling) && clouds !== inputs.current) {
      clouds = inputs.current
      ceiling = ceilingOver(clouds)
    }
    if (!ceiling || !frame.current) return 1
    const { x, y, z } = cameraInFrame(frame.current, viewer.camera, camera)
    return rainShareAt(ceiling, z + curvatureDropM(Math.hypot(x, y)))
  }
}

/** The share reader of each viewer whose weather stage is mounted */
const shareByViewer = new WeakMap<Cesium.Viewer, RainShareReader>()

/** Has `rainShare` read a viewer's share from `read`; returns the removal */
export function registerRainShare(viewer: Cesium.Viewer, read: RainShareReader): () => void {
  shareByViewer.set(viewer, read)
  return () => {
    if (shareByViewer.get(viewer) === read) shareByViewer.delete(viewer)
  }
}

/**
 * Share of the rain and snow to draw at a viewer's camera.
 *
 * @param viewer - Cesium viewer of a viewport
 * @param isFalling - Whether the weather still has rain or snow; without, the last drops thin out
 * @returns 0 above the clouds it falls from to 1 below them; 1 when no weather stage runs for the viewer
 */
export function rainShare(viewer: Cesium.Viewer, isFalling: boolean): number {
  return shareByViewer.get(viewer)?.(isFalling) ?? 1
}
