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

export interface InsetRenderLoopOptions {
  maxFps: number
  onFrameDrawn?: () => void
}

const FPS_LOG_INTERVAL_MS = 5000
const failedViewers = new WeakSet<InsetRenderLoopViewer>()

export function startInsetRenderLoop(viewer: InsetRenderLoopViewer, options: InsetRenderLoopOptions): () => void {
  if (failedViewers.has(viewer) || viewer.isDestroyed()) {
    return () => {}
  }

  const { maxFps, onFrameDrawn } = options
  const minFrameInterval = maxFps > 0 ? 1000 / maxFps : 0

  let running = true
  let frameId: number | undefined
  let lastRenderTime = 0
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
    if (minFrameInterval > 0 && timestamp - lastRenderTime < minFrameInterval) {
      requestTick()
      return
    }
    lastRenderTime = timestamp
    viewer.resize()
    viewer.render()
    if (!running) return
    logFrameRate()
    onFrameDrawn?.()
    requestTick()
  }

  requestTick()
  return stop
}
