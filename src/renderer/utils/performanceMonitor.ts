/**
 * Performance monitoring utility for tracking frame timing
 * Provides frame-by-frame timing data for performance optimization
 */

import type { Viewer } from 'cesium'
import type {
  DrawnCounts,
  FramePeriod,
  FrameSample,
  FrameWindowSummary,
  PerformanceMetrics,
  TimingFigure,
  TimingSummary,
} from '@/types'
import { FrameWindow, NumberWindow, SeriesWindows } from '@/utils/frameStats'

function emptyMetrics(): PerformanceMetrics {
  return {
    interpolation: 0,
    aircraftUpdate: 0,
    cesiumRender: 0,
    cesiumUpdate: 0,
    cesiumDraw: 0,
    cesiumPrimitives: 0,
    cesiumTilesLoaded: 0,
    cesiumTilesLoading: 0,
    totalFrame: 0,
    fps: 0,
    frameInterval: 0,
    idleTime: 0,
    unaccountedTime: 0,
    gpuCesiumMs: -1,
    gpuSupported: false,
    blockedJsMs: 0,
    gpuRenderer: '',
    tugUpdate: 0,
  }
}

function emptyPeriod(): FramePeriod {
  return {
    frameInterval: 0,
    work: 0,
    idle: 0,
    blockedJs: 0,
    present: 0,
    cesium: 0,
    cesiumUpdate: 0,
    cesiumDraw: 0,
    interpolation: 0,
    aircraft: 0,
    labels: 0,
    tugs: 0,
    other: 0,
  }
}

const PERIOD_KEYS = Object.keys(emptyPeriod()) as (keyof FramePeriod)[]

/** The timers of work that runs inside a frame, and the series each fills */
const PART_OF_TIMER: Readonly<Record<string, 'aircraft' | 'labels' | 'tugs' | undefined>> = {
  aircraftUpdate: 'aircraft',
  labels: 'labels',
  tugUpdate: 'tugs',
}

/** Whether this browser tells of long tasks, without which blocked JavaScript cannot be measured */
function measuresLongTasks(): boolean {
  return typeof PerformanceObserver !== 'undefined' && !!PerformanceObserver.supportedEntryTypes?.includes('longtask')
}

/** The frame rates of a frame interval's mean and p95 */
function ratesOf(interval: TimingFigure | null): TimingFigure | null {
  if (!interval || interval.mean <= 0 || interval.p95 <= 0) return null
  return { mean: 1000 / interval.mean, p95: 1000 / interval.p95 }
}

class PerformanceMonitor {
  private timers: Map<string, number> = new Map()
  private metrics = emptyMetrics()

  // Cesium phase timestamps for detailed timing
  private cesiumPreUpdateTime = 0
  private cesiumPreRenderTime = 0

  private frameStartTime = 0
  private previousFrameStartTime = 0
  private frameTimes: number[] = []
  private idleTimes: number[] = []
  private readonly MAX_FRAME_SAMPLES = 60
  private previousFrameEndTime = 0

  // Per-frame (not averaged) values behind `getFrameWindow()`
  private readonly frameWindow = new FrameWindow()
  private readonly gpuCesiumWindow = new NumberWindow()
  private lastFrameInterval = 0
  /** Filled again for each frame, since the window copies it */
  private readonly sample: FrameSample = {
    frameInterval: 0,
    totalFrame: 0,
    cesiumUpdate: 0,
    cesiumDraw: 0,
    tugUpdate: 0,
  }

  // Values behind `getTimingSummary()`. A period is a frame's work and the idle time after it, so it is complete
  // only when the next frame starts; then its parts add up to its interval exactly.
  private readonly periods = new SeriesWindows(PERIOD_KEYS)
  private readonly period = emptyPeriod()
  private isPeriodOpen = false
  private isDrawing = false
  /** Time the other timers took between Cesium's preRender and postRender marks in this frame */
  private timedWhileDrawing = 0
  private readonly drawn: DrawnCounts = { models: null, labels: null }
  private viewer: Viewer | null = null

  // Longtask attribution: a PerformanceObserver records main-thread tasks >50ms so we can
  // tell how much of the inter-frame "idle" gap is actually JS blocking vs GPU/present wait.
  private longTaskStamps: Array<{ start: number; duration: number }> = []
  private blockedJsTimes: number[] = []

  constructor() {
    this.initLongTaskObserver()
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => this.forgetLastFrame())
    }
  }

  /** Drops the open period and the last frame's times, so that the time a page was hidden counts as no frame */
  private forgetLastFrame(): void {
    this.isPeriodOpen = false
    this.previousFrameStartTime = 0
    this.previousFrameEndTime = 0
    this.longTaskStamps = []
  }

  private initLongTaskObserver(): void {
    if (typeof PerformanceObserver === 'undefined') {
      return
    }
    try {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          this.longTaskStamps.push({ start: entry.startTime, duration: entry.duration })
        }
        // Cap buffer growth; only the most recent inter-frame window is ever consumed.
        if (this.longTaskStamps.length > 256) {
          this.longTaskStamps.splice(0, this.longTaskStamps.length - 256)
        }
      })
      observer.observe({ entryTypes: ['longtask'] })
    } catch (err) {
      // longtask is unsupported in some embedded webviews — degrade silently (blockedJsMs stays 0).
      console.debug('[performanceMonitor] longtask observer unavailable:', err)
    }
  }

  /**
   * Start timing a specific operation
   */
  startTimer(name: string): void {
    this.timers.set(name, performance.now())
  }

  /**
   * End timing and record the duration
   *
   * @param name - The name given to `startTimer`
   * @param drawnCount - How many aircraft the work drew, for the 'aircraftUpdate' and 'labels' timers
   */
  endTimer(name: string, drawnCount?: number): number {
    const start = this.timers.get(name)
    if (start === undefined) return 0

    const duration = performance.now() - start
    this.timers.delete(name)
    this.recordPart(name, duration, drawnCount)

    // Update metrics
    switch (name) {
      case 'interpolation':
        this.metrics.interpolation = duration
        break
      case 'aircraftUpdate':
        this.metrics.aircraftUpdate = duration
        break
      case 'cesiumRender':
        this.metrics.cesiumRender = duration
        break
      case 'tugUpdate':
        this.metrics.tugUpdate = duration
        break
    }

    return duration
  }

  private recordPart(name: string, duration: number, drawnCount: number | undefined): void {
    const part = PART_OF_TIMER[name]
    if (!part) return
    this.period[part] += duration
    if (this.isDrawing) this.timedWhileDrawing += duration
    if (drawnCount === undefined) return
    if (part === 'aircraft') this.drawn.models = drawnCount
    if (part === 'labels') this.drawn.labels = drawnCount
  }

  /**
   * Called at Cesium scene.preUpdate to start timing Cesium's update phase
   */
  markCesiumPreUpdate(): void {
    this.cesiumPreUpdateTime = performance.now()
  }

  /**
   * Called at Cesium scene.postUpdate to end timing Cesium's update phase
   */
  markCesiumPostUpdate(): void {
    if (this.cesiumPreUpdateTime > 0) {
      this.metrics.cesiumUpdate = performance.now() - this.cesiumPreUpdateTime
    }
  }

  /**
   * Called at Cesium scene.preRender to start timing Cesium's render/draw phase
   */
  markCesiumPreRender(): void {
    this.cesiumPreRenderTime = performance.now()
    this.isDrawing = true
  }

  /**
   * Called at Cesium scene.postRender to end timing Cesium's render/draw phase
   * Also updates Cesium scene statistics
   */
  markCesiumPostRender(primitiveCount?: number, tilesLoaded?: number, tilesLoading?: number): void {
    const now = performance.now()
    if (this.cesiumPreRenderTime > 0) {
      this.metrics.cesiumDraw = now - this.cesiumPreRenderTime
    }
    this.isDrawing = false
    // Total Cesium time = update + draw
    this.metrics.cesiumRender = this.metrics.cesiumUpdate + this.metrics.cesiumDraw
    if (primitiveCount !== undefined) {
      this.metrics.cesiumPrimitives = primitiveCount
    }
    if (tilesLoaded !== undefined) {
      this.metrics.cesiumTilesLoaded = tilesLoaded
    }
    if (tilesLoading !== undefined) {
      this.metrics.cesiumTilesLoading = tilesLoading
    }
  }

  /**
   * Mark the start of a new frame
   */
  startFrame(): void {
    const now = performance.now()
    this.frameStartTime = now
    this.lastFrameInterval = 0
    // The tugs are not run in every frame, and one without them took no time for them
    this.metrics.tugUpdate = 0

    // Longtasks that ran since the last frame ended
    let blockedThisFrame = 0
    // Calculate frame interval (start-to-start) - the true frame rate
    if (this.previousFrameStartTime > 0) {
      const frameInterval = now - this.previousFrameStartTime
      this.lastFrameInterval = frameInterval
      this.frameTimes.push(frameInterval)
      if (this.frameTimes.length > this.MAX_FRAME_SAMPLES) {
        this.frameTimes.shift()
      }

      // Calculate FPS from frame interval
      const avgFrameTime = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length
      this.metrics.fps = avgFrameTime > 0 ? 1000 / avgFrameTime : 0
      this.metrics.frameInterval = avgFrameTime
    }

    // Calculate idle time (end of last frame to start of this frame)
    // This is time spent waiting for VSync, GPU, or browser processing
    if (this.previousFrameEndTime > 0) {
      const idleTime = now - this.previousFrameEndTime
      this.idleTimes.push(idleTime)
      if (this.idleTimes.length > this.MAX_FRAME_SAMPLES) {
        this.idleTimes.shift()
      }

      const avgIdleTime = this.idleTimes.reduce((a, b) => a + b, 0) / this.idleTimes.length
      this.metrics.idleTime = avgIdleTime

      blockedThisFrame = this.takeBlockedJs()
      this.blockedJsTimes.push(blockedThisFrame)
      if (this.blockedJsTimes.length > this.MAX_FRAME_SAMPLES) {
        this.blockedJsTimes.shift()
      }
      this.metrics.blockedJsMs = this.blockedJsTimes.reduce((a, b) => a + b, 0) / this.blockedJsTimes.length
    }

    this.closePeriod(now, blockedThisFrame)
    this.previousFrameStartTime = now
  }

  /** The time of the longtasks that started since the last frame ended, which are then forgotten */
  private takeBlockedJs(): number {
    let blocked = 0
    for (const stamp of this.longTaskStamps) {
      if (stamp.start >= this.previousFrameEndTime) blocked += stamp.duration
    }
    this.longTaskStamps.length = 0
    return blocked
  }

  /** Puts the last frame, with the idle time up to `now`, in the window, and starts on the next one. */
  private closePeriod(now: number, blockedJs: number): void {
    const { period } = this
    if (this.isPeriodOpen) {
      period.frameInterval = now - this.previousFrameStartTime
      period.idle = now - this.previousFrameEndTime
      period.blockedJs = blockedJs
      period.present = Math.max(0, period.idle - blockedJs)
      this.periods.push(period)
    }
    this.isPeriodOpen = false
    this.isDrawing = false
    this.timedWhileDrawing = 0
    period.aircraft = 0
    period.labels = 0
    period.tugs = 0
  }

  /** Splits a frame's work into its parts; `closePeriod` adds the idle time once the next frame starts. */
  private openPeriod(work: number): void {
    const { period, metrics } = this
    period.work = work
    period.interpolation = metrics.interpolation
    period.cesiumUpdate = metrics.cesiumUpdate
    period.cesiumDraw = Math.max(0, metrics.cesiumDraw - this.timedWhileDrawing)
    period.cesium = period.cesiumUpdate + period.cesiumDraw
    period.other = Math.max(0, work - period.cesium - period.aircraft - period.labels - period.tugs)
    this.isPeriodOpen = true
  }

  /**
   * Record the real GPU frame time measured via timer queries, for the HUD.
   * Pass -1 when it is unavailable.
   */
  setGpuTimings(cesiumMs: number, supported: boolean): void {
    this.metrics.gpuCesiumMs = cesiumMs
    this.metrics.gpuSupported = supported
  }

  /**
   * Record the GPU timer results read since the last poll, one window sample each.
   *
   * A frame that drains several results keeps every one of them, and a frame with
   * no new result adds none, so the series never repeats a stale value.
   *
   * @param cesium - Results from the Cesium context, in milliseconds
   */
  pushGpuSamples(cesium: readonly number[]): void {
    for (const milliseconds of cesium) this.gpuCesiumWindow.push(milliseconds)
  }

  /** Record the unmasked GPU/driver string for the main rendering context. */
  setRendererInfo(renderer: string): void {
    this.metrics.gpuRenderer = renderer
  }

  /**
   * Mark the end of a frame and record total operations time
   */
  endFrame(): void {
    const now = performance.now()
    const operationsTime = now - this.frameStartTime
    this.metrics.totalFrame = operationsTime

    // Interpolation is no part of the work: its animation loop runs between frames
    this.openPeriod(operationsTime)
    this.metrics.unaccountedTime = this.period.other

    this.previousFrameEndTime = now

    this.sample.frameInterval = this.lastFrameInterval
    this.sample.totalFrame = this.metrics.totalFrame
    this.sample.cesiumUpdate = this.metrics.cesiumUpdate
    this.sample.cesiumDraw = this.metrics.cesiumDraw
    this.sample.tugUpdate = this.metrics.tugUpdate
    this.frameWindow.push(this.sample)
  }

  /** The last frame's timings, and rates over the last 60 frames */
  getMetrics(): PerformanceMetrics {
    return { ...this.metrics }
  }

  /** Median and p95 of the last 300 frames' CPU series and the last 300 GPU results. */
  getFrameWindow(): FrameWindowSummary {
    return {
      ...this.frameWindow.summarize(),
      gpuCesiumMs: this.gpuCesiumWindow.summarize(),
    }
  }

  /**
   * Mean and p95 of every series over the last 300 frames, and of the last 300 GPU results. Blocked JavaScript and
   * what is left of the idle time beside it are null in a browser that cannot measure the former.
   */
  getTimingSummary(): TimingSummary {
    const figures = this.periods.summarize((window) => window.figure())
    const unmeasured = measuresLongTasks() ? {} : { blockedJs: null, present: null }
    return { ...figures, ...unmeasured, fps: ratesOf(figures.frameInterval), gpu: this.gpuCesiumWindow.figure() }
  }

  /** How many aircraft the last frame drew as models, and how many with a label */
  getDrawnCounts(): DrawnCounts {
    return { ...this.drawn }
  }

  /** Sets the main viewport's viewer, whose frames are timed; null once it is gone */
  setViewer(viewer: Viewer | null): void {
    this.viewer = viewer
  }

  /** The viewer whose frames are timed, or null while there is none */
  getViewer(): Viewer | null {
    return this.viewer && !this.viewer.isDestroyed() ? this.viewer : null
  }

  /**
   * Reset all metrics
   */
  reset(): void {
    this.metrics = emptyMetrics()
    this.frameWindow.clear()
    this.gpuCesiumWindow.clear()
    this.periods.clear()
    this.isPeriodOpen = false
    this.isDrawing = false
    this.timedWhileDrawing = 0
    this.drawn.models = null
    this.drawn.labels = null
    this.previousFrameEndTime = 0
    this.lastFrameInterval = 0
    this.frameTimes = []
    this.idleTimes = []
    this.blockedJsTimes = []
    this.longTaskStamps = []
    this.timers.clear()
    this.cesiumPreUpdateTime = 0
    this.cesiumPreRenderTime = 0
    this.previousFrameStartTime = 0
  }
}

// Singleton instance
export const performanceMonitor = new PerformanceMonitor()
