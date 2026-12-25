import type * as Cesium from 'cesium'
import { useEffect, useRef } from 'react'
import { InsetTurns } from '@/utils/insetTurns'
import { readInterpolationWork } from '@/utils/interpolationWork'

declare global {
  interface Window {
    /** Shares the page thread between the main view and its insets; set in the main window only, read by the insets */
    __insetTurns?: InsetTurns
  }
}

interface InsetTurnsOptions {
  isInset: boolean
  /** The main view's frame rate cap, 0 for none */
  maxFps: number
}

/**
 * Runs the arbiter that lets insets take turns drawing while the main view cannot keep up: creates it for the main
 * viewer, reports every frame that viewer draws, and puts it on `window.__insetTurns`, where the insets' render loops
 * find it. Does nothing in an inset.
 *
 * Call it after the hooks that draw in `scene.postRender`, so that their work counts as the main view's.
 *
 * @param viewer - The Cesium viewer, or null before it exists
 * @param options - Whether this window is an inset, and the main view's frame rate cap
 */
export function useInsetTurns(viewer: Cesium.Viewer | null, { isInset, maxFps }: InsetTurnsOptions): void {
  const maxFpsRef = useRef(maxFps)
  maxFpsRef.current = maxFps

  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || isInset) return

    const turns = new InsetTurns(() => performance.now())
    window.__insetTurns = turns

    let frameStart: number | null = null
    const removePreUpdate = viewer.scene.preUpdate.addEventListener(() => {
      frameStart = performance.now()
    })
    const removePostRender = viewer.scene.postRender.addEventListener(() => {
      if (frameStart !== null) {
        turns.mainFrame(performance.now() - frameStart, maxFpsRef.current, readInterpolationWork())
      }
      frameStart = null
    })

    return () => {
      removePreUpdate()
      removePostRender()
      if (window.__insetTurns === turns) delete window.__insetTurns
    }
  }, [viewer, isInset])
}
