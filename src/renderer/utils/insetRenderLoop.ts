import { insetLog } from '@/hooks/useSharedWorkerConsumer'

type RenderErrorListener = (scene: unknown, error: unknown) => void

export interface InsetRenderLoopViewer {
  resize(): void
  render(): void
  isDestroyed(): boolean
  readonly scene: {
    renderError: {
      addEventListener(listener: RenderErrorListener): () => void
    }
  }
}

interface InsetRenderLoopOptions {
  maxFps: number
}

const FPS_LOG_INTERVAL_MS = 5000
// Browsers round requestAnimationFrame timestamps to 0.1 ms, so a tick can arrive a fraction early.
const FRAME_INTERVAL_SLACK_MS = 1
const failedViewers = new WeakSet<InsetRenderLoopViewer>()

/**
 * Starts the requestAnimationFrame loop that draws an inset viewport's frames: each drawn tick calls
 * `viewer.resize()` then `viewer.render()`, at most `maxFps` frames per second (0 means uncapped).
 * A scene `renderError` stops the loop for good for that viewer, logging the error once; a destroyed
 * viewer ends the loop too. Returns a stop function that cancels the pending tick and removes the
 * render-error listener.
 */
export function startInsetRenderLoop(viewer: InsetRenderLoopViewer, options: InsetRenderLoopOptions): () => void {
  if (failedViewers.has(viewer) || viewer.isDestroyed()) {
    return () => {}
  }

  const { maxFps } = options
  const frameInterval = maxFps > 0 ? 1000 / maxFps : 0

  let running = true
  let frameId: number | undefined
  let lastRenderTime: number | null = null
  let renderCount = 0
  let lastFpsLogTime = performance.now()
  let removeRenderErrorListener: () => void = () => {}

  const cancelPendingTick = () => {
    if (frameId !== undefined) {
      cancelAnimationFrame(frameId)
      frameId = undefined
    }
  }

  const stop = () => {
    if (!running) return
    running = false
    cancelPendingTick()
    removeRenderErrorListener()
  }

  const onRenderError = (_scene: unknown, error: unknown) => {
    failedViewers.add(viewer)
    console.error('[Inset render loop] Stopped after a render error:', error)
    stop()
  }

  removeRenderErrorListener = viewer.scene.renderError.addEventListener(onRenderError)

  const requestTick = () => {
    frameId = requestAnimationFrame(tick)
  }

  const logFrameRate = () => {
    renderCount++
    const now = performance.now()
    if (now - lastFpsLogTime < FPS_LOG_INTERVAL_MS) return
    const fps = (renderCount / (now - lastFpsLogTime)) * 1000
    insetLog(
      `[Inset FPS] ${fps.toFixed(1)} FPS (${renderCount} frames in ${((now - lastFpsLogTime) / 1000).toFixed(1)}s)`,
    )
    renderCount = 0
    lastFpsLogTime = now
  }

  const tick = (timestamp: number) => {
    frameId = undefined
    if (!running) return
    if (viewer.isDestroyed()) {
      stop()
      return
    }
    if (lastRenderTime !== null && frameInterval > 0) {
      const delta = timestamp - lastRenderTime
      if (delta < frameInterval - FRAME_INTERVAL_SLACK_MS) {
        requestTick()
        return
      }
      lastRenderTime = timestamp - (Math.max(0, delta - frameInterval) % frameInterval)
    } else {
      lastRenderTime = timestamp
    }
    viewer.resize()
    viewer.render()
    if (!running) return
    logFrameRate()
    requestTick()
  }

  requestTick()
  return stop
}
