import type * as Cesium from 'cesium'
import { useEffect, useRef } from 'react'
import type { HazeInputs } from '@/utils/haze'
import { addSeaMirror } from '@/utils/seaMirror'

/**
 * Makes the water of a viewer's globe mirror some of the evening sky
 *
 * This hook alone switches CesiumJS's water effect on (`useCesiumViewer` makes each globe with it off), and only once the
 * mirror has taken the place of CesiumJS's own blue water.
 *
 * @param viewer - Initialized Cesium.Viewer instance, or null
 * @param options - What the mirror follows, which is what the haze follows
 */
export function useSeaMirror(viewer: Cesium.Viewer | null, options: HazeInputs): void {
  const latest = useRef(options)
  latest.current = options

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    const { scene } = viewer
    if (!addSeaMirror(scene, () => latest.current)) return
    scene.globe.showWaterEffect = true
    return () => {
      if (!viewer.isDestroyed()) scene.globe.showWaterEffect = false
    }
  }, [viewer])
}
