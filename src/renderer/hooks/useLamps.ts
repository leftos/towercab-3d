import type * as Cesium from 'cesium'
import { useEffect, useRef } from 'react'
import { LampLayer } from '@/utils/lamps/lampLayer'

const layers = new WeakMap<Cesium.Viewer, LampLayer>()

/** The lamps of a viewer; null before `useLamps` has made them and once they are gone */
export function lampLayerOf(viewer: Cesium.Viewer): LampLayer | null {
  return layers.get(viewer) ?? null
}

/**
 * Makes the layer that draws the lamps of a viewer, which `lampLayerOf` finds from then on
 *
 * @param viewer - Cesium viewer of this viewport
 * @param isTopDown - Whether the view looks straight down, where no lamp is drawn
 */
export function useLamps(viewer: Cesium.Viewer | null, isTopDown: boolean): void {
  const isTopDownRef = useRef(isTopDown)
  isTopDownRef.current = isTopDown

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    const layer = new LampLayer(viewer, () => isTopDownRef.current)
    // First in the list, so the drops on the cab glass are drawn over the lamps.
    viewer.scene.primitives.add(layer, 0)
    layers.set(viewer, layer)
    return () => {
      layers.delete(viewer)
      // A destroyed viewer has destroyed its primitives.
      if (!viewer.isDestroyed()) viewer.scene.primitives.remove(layer)
    }
  }, [viewer])
}
