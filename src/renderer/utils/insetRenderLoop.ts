import { insetLog } from '@/hooks/useSharedWorkerConsumer'
import { readInterpolationWork } from '@/utils/interpolationWork'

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
  /** Reads the frame rate cap, 0 for none; called every tick, so a new cap holds from the next one */
  readMaxFps: () => number
}

/** An inset's side of taking turns: whether it may draw now, and what it reports back. */
export interface InsetTurnsClient {
  /** Asks to draw now; after a true answer the inset draws */
  request(): boolean
  /** Reports the page thread time the draw took; the client adds that of this window's interpolation loop itself */
  drew(workMs: number): void
  /** Says that this inset draws no more */
  leave(): void
}

/** The calls of the main window's arbiter an inset makes. */
interface InsetTurnsArbiter {
  request(id: string): boolean
  drew(id: string, workMs: number, maxFps: number, tickMs: number): void
  leave(id: string): void
}

/**
 * Makes the client one inset takes turns through. An inset never depends on the main window to draw: without an
 * arbiter, or when reading or calling it throws, every request is granted. The first throw is logged, the rest are not.
 *
 * @param id - The inset's viewport id
 * @param readMaxFps - Reads the inset's frame rate cap, 0 for none
 * @param readArbiter - Reads the main window's arbiter; called every time, since that window may replace it
 */
export function createInsetTurnsClient(
  id: string,
  readMaxFps: () => number,
  readArbiter: () => InsetTurnsArbiter | undefined,
): InsetTurnsClient {
  let hasWarned = false
  const call = <T>(use: (arbiter: InsetTurnsArbiter | undefined) => T, fallback: T): T => {
    try {
      return use(readArbiter())
    } catch (error) {
      if (!hasWarned) console.warn('[Inset render loop] Drawing without taking turns:', error)
      hasWarned = true
      return fallback
    }
  }
  return {
    request: () => call((arbiter) => arbiter?.request(id) ?? true, true),
    drew: (workMs) => call((arbiter) => arbiter?.drew(id, workMs, readMaxFps(), readInterpolationWork()), undefined),
    leave: () => call((arbiter) => arbiter?.leave(id), undefined),
  }
}

const FPS_LOG_INTERVAL_MS = 5000
// Browsers round requestAnimationFrame timestamps to 0.1 ms, so a tick can arrive a fraction early.
const FRAME_INTERVAL_SLACK_MS = 1
const failedViewers = new WeakSet<InsetRenderLoopViewer>()

/** The time a draw counts as made: the part of an interval by which it came late goes to the next one, which keeps the cap's rhythm. */
function countedDrawTime(timestamp: number, previous: number | null, frameInterval: number): number {
  if (previous === null || frameInterval === 0) return timestamp
  return timestamp - (Math.max(0, timestamp - previous - frameInterval) % frameInterval)
}

/** Milliseconds between two draws at the cap, 0 for no cap. */
function capInterval(maxFps: number): number {
  return maxFps > 0 ? 1000 / maxFps : 0
}

/**
 * Starts the requestAnimationFrame loop that draws an inset viewport's frames: each drawn tick calls
 * `viewer.resize()` then `viewer.render()`, at most `readMaxFps()` frames per second (0 means uncapped).
 * Each due tick first asks `turns`; a refused one draws nothing and the inset stays due.
 * A scene `renderError` stops the loop for good for that viewer, logging the error once; a destroyed
 * viewer ends the loop too. Returns a stop function that cancels the pending tick and removes the
 * render-error listener. However the loop ends, it leaves the turns once.
 */
export function startInsetRenderLoop(
  viewer: InsetRenderLoopViewer,
  options: InsetRenderLoopOptions,
  turns: InsetTurnsClient,
): () => void {
  if (failedViewers.has(viewer) || viewer.isDestroyed()) {
    return () => {}
  }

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
    turns.leave()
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

  const isDue = (timestamp: number, frameInterval: number) =>
    lastRenderTime === null || timestamp - lastRenderTime >= frameInterval - FRAME_INTERVAL_SLACK_MS

  const draw = () => {
    const start = performance.now()
    try {
      viewer.resize()
      viewer.render()
    } catch (error) {
      stop()
      throw error
    }
    if (!running) return
    turns.drew(performance.now() - start)
    logFrameRate()
  }

  const tick = (timestamp: number) => {
    frameId = undefined
    if (!running) return
    if (viewer.isDestroyed()) {
      stop()
      return
    }
    const frameInterval = capInterval(options.readMaxFps())
    if (isDue(timestamp, frameInterval) && turns.request()) {
      lastRenderTime = countedDrawTime(timestamp, lastRenderTime, frameInterval)
      draw()
    }
    if (running) requestTick()
  }

  requestTick()
  return stop
}
