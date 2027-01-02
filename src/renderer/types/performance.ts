/**
 * Types for the performance monitor's per-frame measurements.
 *
 * These live apart from `utils/performanceMonitor` so the harness types can name
 * them without importing the monitor (which imports the types barrel).
 */

/**
 * The timed parts of a frame period. Work is cesium + aircraft + labels + tugs + other, and the interval is
 * work + idle. Interpolation runs in an animation loop of its own, outside the work of a frame.
 */
export type TimingSeries =
  | 'frameInterval'
  | 'work'
  | 'idle'
  /** The part of idle in which other scripts blocked the main thread */
  | 'blockedJs'
  /** The rest of idle: waiting for the graphics card or the display */
  | 'present'
  /** cesiumUpdate + cesiumDraw */
  | 'cesium'
  | 'cesiumUpdate'
  /** Cesium's drawing, without the aircraft, labels or tugs updated in the middle of it */
  | 'cesiumDraw'
  | 'interpolation'
  | 'aircraft'
  | 'labels'
  | 'tugs'
  | 'other'

/** One frame period's share of every series, in milliseconds */
export type FramePeriod = Record<TimingSeries, number>

/** The mean of a window of samples, and the value one in twenty goes over (the 95th percentile) */
export interface TimingFigure {
  mean: number
  p95: number
}

/** What the performance monitor shows of its window; a figure is null while it has no samples */
export type TimingSummary = Record<TimingSeries | 'gpu' | 'fps', TimingFigure | null>

/** Aircraft the last frame drew as models and with labels; null until a frame counted them */
export interface DrawnCounts {
  models: number | null
  labels: number | null
}

/** Timings of the last frame, and rates over the last 60, for the main viewport. */
export interface PerformanceMetrics {
  interpolation: number
  aircraftUpdate: number
  /** Total Cesium time (update + render) */
  cesiumRender: number
  /** Cesium scene update phase (animations, transforms, culling) */
  cesiumUpdate: number
  /** Cesium actual render phase (GPU draw calls) */
  cesiumDraw: number
  cesiumPrimitives: number
  cesiumTilesLoaded: number
  cesiumTilesLoading: number
  totalFrame: number
  fps: number
  frameInterval: number
  /** Time between our work ending and next frame starting (browser/GPU/VSync wait) */
  idleTime: number
  /** What is left of `totalFrame` after Cesium, the aircraft, the labels and the tugs */
  unaccountedTime: number
  /** Real GPU execution time of the Cesium scene draw (ms), via timer query. -1 if unsupported. */
  gpuCesiumMs: number
  /** Whether GPU timer queries are available on this hardware/context. */
  gpuSupported: boolean
  /** Main-thread blocking (longtasks) observed in the gap between frames (ms). */
  blockedJsMs: number
  /** Unmasked GPU/driver string for the main Cesium context (empty until known). */
  gpuRenderer: string
  /** Time the pushback tugs took in this frame (ms), 0 in a frame that runs none of them */
  tugUpdate: number
}
