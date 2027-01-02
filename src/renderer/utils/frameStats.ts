/**
 * Fixed-capacity windows of per-frame timing samples and the summaries of them.
 *
 * They keep the raw values of the last 300 samples, so a caller can ask what a typical frame cost and what the
 * worst frames cost. The GPU results have a window of their own, because one poll can drain more than one of them.
 * Every build fills the windows in every frame, so they are typed arrays and adding a sample allocates nothing;
 * the sorting is left to the summaries, which are made only when asked for.
 */

import type { FrameRowSummary, FrameSample, PercentileStat, TimingFigure } from '@/types'

/** Samples kept — about 5 s at 60 fps. */
export const FRAME_WINDOW_CAPACITY = 300

/** Rank of the 95th percentile in nearest-rank form. */
const P95_RANK = 0.95

function p95Of(sorted: Float64Array): number {
  return sorted[Math.max(0, Math.ceil(P95_RANK * sorted.length) - 1)]
}

/**
 * Summarizes one series of millisecond samples.
 *
 * @param values - Samples
 * @returns Median (mean of the two middle values for an even count) and p95 by
 * nearest rank, or null when there are no samples
 */
export function summarizeSeries(values: ArrayLike<number>): PercentileStat | null {
  if (values.length === 0) return null
  const sorted = Float64Array.from(values).sort()
  const half = sorted.length / 2
  const median = sorted.length % 2 === 1 ? sorted[Math.floor(half)] : (sorted[half - 1] + sorted[half]) / 2
  return { median, p95: p95Of(sorted) }
}

/** The mean and the p95 (nearest rank) of a series, or null when it has no samples */
export function meanAndP95(values: ArrayLike<number>): TimingFigure | null {
  if (values.length === 0) return null
  const sorted = Float64Array.from(values).sort()
  return { mean: sorted.reduce((sum, value) => sum + value, 0) / sorted.length, p95: p95Of(sorted) }
}

/**
 * Ring buffer of single numeric samples that keeps only the newest ones.
 *
 * A real 0 ms result is a sample like any other; "no sample" is the absence of
 * one, never a sentinel value.
 */
export class NumberWindow {
  private readonly held: Float64Array
  private next = 0
  private count = 0

  /**
   * @param capacity - Samples to keep; the oldest are overwritten past it
   */
  constructor(capacity: number = FRAME_WINDOW_CAPACITY) {
    if (!Number.isInteger(capacity) || capacity <= 0) {
      throw new Error(`NumberWindow capacity must be a positive integer, got ${String(capacity)}`)
    }
    this.held = new Float64Array(capacity)
  }

  /** Samples held, at most the capacity */
  get size(): number {
    return this.count
  }

  /** Adds one sample, dropping the oldest once the window is full. */
  push(value: number): void {
    this.held[this.next] = value
    this.next = (this.next + 1) % this.held.length
    if (this.count < this.held.length) this.count++
  }

  /** Drops every sample. */
  clear(): void {
    this.next = 0
    this.count = 0
  }

  /** Median and p95 of the samples currently held, or null when there are none. */
  summarize(): PercentileStat | null {
    return summarizeSeries(this.held.subarray(0, this.count))
  }

  /** Mean and p95 of the samples currently held, or null when there are none. */
  figure(): TimingFigure | null {
    return meanAndP95(this.held.subarray(0, this.count))
  }
}

/** One window for each of a fixed set of series, which get their samples together. */
export class SeriesWindows<Key extends string> {
  private readonly keys: readonly Key[]
  private readonly windows: readonly NumberWindow[]

  /**
   * @param keys - The names of the series
   * @param capacity - Samples to keep of each; the oldest are overwritten past it
   */
  constructor(keys: readonly Key[], capacity: number = FRAME_WINDOW_CAPACITY) {
    this.keys = keys
    this.windows = keys.map(() => new NumberWindow(capacity))
  }

  /** Samples held of each series */
  get size(): number {
    return this.windows[0].size
  }

  /** Copies one sample of every series, so the caller can use the same row object again. */
  push(row: Readonly<Record<Key, number>>): void {
    for (let i = 0; i < this.keys.length; i++) this.windows[i].push(row[this.keys[i]])
  }

  /** Drops every sample. */
  clear(): void {
    for (const window of this.windows) window.clear()
  }

  /** What `read` gives of each series. */
  summarize<Summary>(read: (window: NumberWindow) => Summary): Record<Key, Summary> {
    return Object.fromEntries(this.keys.map((key, i) => [key, read(this.windows[i])])) as Record<Key, Summary>
  }
}

const FRAME_SAMPLE_KEYS = ['frameInterval', 'totalFrame', 'cesiumUpdate', 'cesiumDraw', 'tugUpdate'] as const

/**
 * Ring buffer of the per-frame samples behind `__tc3d.perf()`.
 *
 * @example
 * const window = new FrameWindow()
 * window.push(sample)
 * window.summarize().frameInterval?.p95
 */
export class FrameWindow {
  private readonly series: SeriesWindows<keyof FrameSample>

  /**
   * @param capacity - Samples to keep; the oldest are overwritten past it
   */
  constructor(capacity: number = FRAME_WINDOW_CAPACITY) {
    this.series = new SeriesWindows(FRAME_SAMPLE_KEYS, capacity)
  }

  /** Adds one frame's sample, dropping the oldest once the window is full. */
  push(sample: FrameSample): void {
    this.series.push(sample)
  }

  /** Drops every sample. */
  clear(): void {
    this.series.clear()
  }

  /** Median and p95 of each series over the frames currently held. */
  summarize(): FrameRowSummary {
    return { frames: this.series.size, ...this.series.summarize((window) => window.summarize()) }
  }
}
