import type * as Cesium from 'cesium'
import { useEffect, useRef } from 'react'
import { useSeaMirror } from '@/hooks/useSeaMirror'
import { canDrawHaze, createHazeStage, type HazeInputs, isHazeDrawn } from '@/utils/haze'

/** Inputs of `useHaze` from the viewer component */
export interface HazeOptions extends HazeInputs {
  /** Whether METAR visibility tunes CesiumJS's own fog, which is then drawn too (`useCesiumWeather`) */
  isFogTuned: boolean
}

/**
 * Draws a haze over the far ground in the colour of the evening sky, in the place of CesiumJS's own fog
 *
 * It is light and not weather, so no weather setting switches it. In a scene that can draw it, CesiumJS keeps its fog
 * only to load less far terrain, unless METAR visibility tunes it; this hook alone writes `scene.fog.renderable`.
 *
 * The mirror in the water follows the same inputs, so it is set up here too.
 *
 * The stage is added once, as soon as there is a viewer: the aircraft outlines come a few frames later and the weather
 * stage keeps itself last, so both are drawn over the haze.
 *
 * @param viewer - Initialized Cesium.Viewer instance, or null
 * @param options - What the haze follows
 */
export function useHaze(viewer: Cesium.Viewer | null, options: HazeOptions): void {
  const latest = useRef(options)
  latest.current = options
  useSeaMirror(viewer, options)

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    const { scene } = viewer
    const stage = createHazeStage(scene, () => latest.current)
    stage.enabled = false
    scene.postProcessStages.add(stage)
    const stopFollowing = scene.preRender.addEventListener(() => {
      stage.enabled = isHazeDrawn(scene, latest.current)
      // Not switched with the haze: each change makes CesiumJS rebuild the draw commands of every model and building tile.
      const isFogDrawn = latest.current.isFogTuned || !canDrawHaze(scene)
      if (scene.fog.renderable !== isFogDrawn) scene.fog.renderable = isFogDrawn
    })
    return () => {
      // A destroyed viewer has destroyed its stages.
      if (viewer.isDestroyed()) return
      stopFollowing()
      scene.postProcessStages.remove(stage)
      scene.fog.renderable = true
    }
  }, [viewer])
}
