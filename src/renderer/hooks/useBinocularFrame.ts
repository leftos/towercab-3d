import { type RefObject, useEffect } from 'react'
import { binocularFrame } from '@/utils/binocularFrame'

/** The frame is soft all over, so a quarter of the view's width and height holds all of it */
const FRAME_SCALE = 1 / 4

/** A page that is never idle draws the frame after this many milliseconds all the same */
const IDLE_WAIT_MS = 1000

/** Runs something once the page has nothing else to do, and returns how to call it off */
function whenIdle(run: () => void): () => void {
  if (typeof window.requestIdleCallback !== 'function') {
    const timer = setTimeout(run, IDLE_WAIT_MS)
    return () => clearTimeout(timer)
  }
  const handle = window.requestIdleCallback(run, { timeout: IDLE_WAIT_MS })
  return () => window.cancelIdleCallback(handle)
}

/** Draws the frame for the size of the view, unless that is the size it already has */
function drawFrame(canvas: HTMLCanvasElement, view: Element): void {
  const width = Math.round(view.clientWidth * FRAME_SCALE)
  const height = Math.round(view.clientHeight * FRAME_SCALE)
  const size = `${width}x${height}`
  const context = canvas.getContext('2d')
  if (!context || width === 0 || height === 0 || canvas.dataset.frame === size) return
  canvas.width = width
  canvas.height = height
  const picture = context.createImageData(width, height)
  binocularFrame(width, height).forEach((alpha, pixel) => {
    picture.data[pixel * 4 + 3] = alpha
  })
  context.putImageData(picture, 0, 0)
  canvas.dataset.frame = size
}

/**
 * Draws the frame of the binoculars before it is needed: in idle time after the canvas is there and after each
 * resize of its view. Until then the canvas stays empty, or keeps the frame of the size before.
 *
 * @param canvasRef - The canvas over the view, which may be hidden
 */
export function useBinocularFrame(canvasRef: RefObject<HTMLCanvasElement | null>): void {
  useEffect(() => {
    const canvas = canvasRef.current
    // A hidden canvas has no size of its own
    const view = canvas?.closest('.cesium-viewer-container')
    if (!canvas || !view) return
    let callOff = () => {}
    const observer = new ResizeObserver(() => {
      callOff()
      callOff = whenIdle(() => drawFrame(canvas, view))
    })
    observer.observe(view)
    return () => {
      observer.disconnect()
      callOff()
    }
  }, [canvasRef])
}
