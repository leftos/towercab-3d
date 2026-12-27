/**
 * Drives the flashing lights of the scenery being drawn from the wall clock on every scene update.
 * postUpdate, not preRender: an inset only fires preRender on frames it already draws and draws only
 * on request, so the on/off change itself asks for the frame that shows it.
 */

import type * as Cesium from 'cesium'
import { type RefObject, useEffect } from 'react'
import type { SceneryShaders } from '@/utils/sceneryLight'

/**
 * Steps the scenery's flashing lamps while the scenery is drawn with a flashing model, asking for a
 * frame only when a lamp changed at night.
 *
 * @param viewer - Cesium viewer (null during initialization)
 * @param shadersRef - The viewport's scenery shaders
 * @param flashing - Whether the drawn scenery has a model with a flashing light
 */
export function useLampFlash(
  viewer: Cesium.Viewer | null,
  shadersRef: RefObject<SceneryShaders | null>,
  flashing: boolean,
): void {
  useEffect(() => {
    const shaders = shadersRef.current
    if (!viewer || viewer.isDestroyed() || !shaders || !flashing) {
      return
    }
    const scene = viewer.scene
    return scene.postUpdate.addEventListener(() => {
      if (shaders.stepLamps(Date.now())) {
        scene.requestRender()
      }
    })
  }, [viewer, shadersRef, flashing])
}
