import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { performanceMonitor } from './performanceMonitor'

/** The page the monitor watches; it must be there before the monitor is made */
const page = vi.hoisted(() => {
  const target = new EventTarget()
  vi.stubGlobal('document', target)
  return target
})

/** Mocked clock, advanced by the frame phases below. */
let now = 0

/** Idle gap between the end of one frame and the start of the next (ms). */
const FRAME_IDLE_MS = 10

/**
 * Drives one frame of the monitor: 2 ms update, 3 ms draw, 1 ms of tail work,
 * then a 10 ms gap, so each frame interval is 16 ms.
 */
function runFrame(): void {
  performanceMonitor.startFrame()
  performanceMonitor.markCesiumPreUpdate()
  now += 2
  performanceMonitor.markCesiumPostUpdate()
  performanceMonitor.markCesiumPreRender()
  now += 3
  performanceMonitor.markCesiumPostRender(10, 1, 0)
  now += 1
  performanceMonitor.endFrame()
  now += FRAME_IDLE_MS
}

/** What one frame below takes, in milliseconds; interpolation runs in the idle time before it */
interface FrameTimes {
  update: number
  aircraft: number
  tugs: number
  draw: number
  labels: number
  rest: number
  idle: number
  interpolation: number
}

const FRAME: FrameTimes = { update: 2, aircraft: 1, tugs: 0, draw: 3, labels: 1, rest: 1, idle: 8, interpolation: 1 }

function timed(name: string, milliseconds: number, drawnCount?: number): void {
  performanceMonitor.startTimer(name)
  now += milliseconds
  performanceMonitor.endTimer(name, drawnCount)
}

/** Drives one frame in the order of the app's scene listeners: the labels are drawn before Cesium's drawing is marked over. */
function runTimedFrame(change: Partial<FrameTimes> = {}): void {
  const times = { ...FRAME, ...change }
  timed('interpolation', times.interpolation)
  now += times.idle - times.interpolation
  performanceMonitor.startFrame()
  performanceMonitor.markCesiumPreUpdate()
  now += times.update
  performanceMonitor.markCesiumPostUpdate()
  timed('aircraftUpdate', times.aircraft, 61)
  performanceMonitor.markCesiumPreRender()
  timed('tugUpdate', times.tugs)
  now += times.draw
  timed('labels', times.labels, 38)
  performanceMonitor.markCesiumPostRender(10, 1, 0)
  now += times.rest
  performanceMonitor.endFrame()
}

/** Starts one more frame, which completes the period of the last one */
function startNextFrame(idle = FRAME.idle): void {
  now += idle
  performanceMonitor.startFrame()
}

describe('the timing summary', () => {
  beforeEach(() => {
    now = 1000
    vi.stubGlobal('PerformanceObserver', { supportedEntryTypes: ['longtask'] })
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    performanceMonitor.reset()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    performanceMonitor.reset()
  })

  it('gives the mean and the slow 5% of 300 known frames, whose parts add up', () => {
    // An older frame that the window has dropped, then 280 quick frames and 20 slow ones
    runTimedFrame({ draw: 5000 })
    for (let frame = 0; frame < 280; frame++) runTimedFrame()
    for (let frame = 0; frame < 20; frame++) runTimedFrame({ draw: 73, labels: 11, tugs: 4 })
    startNextFrame()

    const summary = performanceMonitor.getTimingSummary()
    const mean = (series: keyof typeof summary) => summary[series]?.mean ?? Number.NaN
    expect(mean('frameInterval')).toBeCloseTo((280 * 16 + 20 * 100) / 300)
    expect(summary.frameInterval?.p95).toBe(100)
    expect(summary.fps?.mean).toBeCloseTo(1000 / mean('frameInterval'))
    expect(summary.fps?.p95).toBe(10)
    expect(summary.cesiumDraw?.p95).toBe(73)
    expect(summary.labels?.p95).toBe(11)
    expect(summary.tugs).toEqual({ mean: expect.closeTo(80 / 300), p95: 4 })
    expect(mean('cesium') + mean('aircraft') + mean('labels') + mean('tugs') + mean('other')).toBeCloseTo(mean('work'))
    expect(mean('work') + mean('idle')).toBeCloseTo(mean('frameInterval'))
    expect(mean('other')).toBeCloseTo(FRAME.rest)
  })

  it('leaves the interpolation out of the work, so that it does not lower "Other"', () => {
    runTimedFrame({ interpolation: 7 })
    expect(performanceMonitor.getMetrics().unaccountedTime).toBe(FRAME.rest)
    startNextFrame()

    const { interpolation, other } = performanceMonitor.getTimingSummary()
    expect(interpolation?.mean).toBe(7)
    expect(other?.mean).toBe(FRAME.rest)
  })

  it('leaves out the time the page was hidden', () => {
    for (let frame = 0; frame < 300; frame++) runFrame()
    page.dispatchEvent(new Event('visibilitychange'))
    now += 30_000
    page.dispatchEvent(new Event('visibilitychange'))
    for (let frame = 0; frame < 10; frame++) runFrame()

    const { frameInterval, fps } = performanceMonitor.getTimingSummary()
    expect(frameInterval).toEqual({ mean: 16, p95: 16 })
    expect(fps?.mean).toBe(62.5)
    expect(performanceMonitor.getMetrics().frameInterval).toBe(16)
    expect(performanceMonitor.getMetrics().fps).toBe(62.5)
    expect(performanceMonitor.getFrameWindow().frameInterval?.p95).toBe(16)
  })

  it.each([
    { entryTypes: ['longtask'], blocked: { mean: 0, p95: 0 }, present: { mean: 10, p95: 10 } },
    { entryTypes: ['mark'], blocked: null, present: null },
  ])('gives blocked JS only where the browser measures it: $entryTypes', ({ entryTypes, blocked, present }) => {
    vi.stubGlobal('PerformanceObserver', { supportedEntryTypes: entryTypes })
    runFrame()
    runFrame()

    const summary = performanceMonitor.getTimingSummary()
    expect(summary.blockedJs).toEqual(blocked)
    expect(summary.present).toEqual(present)
    expect(summary.idle).toEqual({ mean: 10, p95: 10 })
  })

  it('has no figure before the first frame is over', () => {
    expect(Object.values(performanceMonitor.getTimingSummary()).every((figure) => figure === null)).toBe(true)
    runTimedFrame()
    expect(Object.values(performanceMonitor.getTimingSummary()).every((figure) => figure === null)).toBe(true)
  })

  it('has only real numbers with fewer than 300 frames', () => {
    for (let frame = 0; frame < 3; frame++) runTimedFrame()
    startNextFrame()

    const { gpu, ...figures } = performanceMonitor.getTimingSummary()
    expect(gpu).toBeNull()
    for (const figure of Object.values(figures)) {
      expect(Number.isFinite(figure?.mean)).toBe(true)
      expect(Number.isFinite(figure?.p95)).toBe(true)
    }
    expect(figures.frameInterval).toEqual({ mean: 16, p95: 16 })
  })

  it('takes the GPU figures from the GPU results, and the counts from the timers', () => {
    expect(performanceMonitor.getDrawnCounts()).toEqual({ models: null, labels: null })
    performanceMonitor.pushGpuSamples([4, 6, 20])
    runTimedFrame()

    expect(performanceMonitor.getTimingSummary().gpu).toEqual({ mean: 10, p95: 20 })
    expect(performanceMonitor.getDrawnCounts()).toEqual({ models: 61, labels: 38 })
  })
})

describe('performanceMonitor frame window', () => {
  beforeEach(() => {
    now = 1000
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    performanceMonitor.reset()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    performanceMonitor.reset()
  })

  it('holds one sample per frame with its phase and total times', () => {
    for (let frame = 0; frame < 5; frame++) {
      runFrame()
    }

    const summary = performanceMonitor.getFrameWindow()
    expect(summary.frames).toBe(5)
    expect(summary.frameInterval?.median).toBe(16)
    expect(summary.cesiumUpdate).toEqual({ median: 2, p95: 2 })
    expect(summary.cesiumDraw).toEqual({ median: 3, p95: 3 })
    expect(summary.totalFrame).toEqual({ median: 6, p95: 6 })
    expect(summary.gpuCesiumMs).toBeNull()
  })

  it('records a real 0 ms GPU result as a 0, not as no result', () => {
    for (let frame = 0; frame < 4; frame++) {
      performanceMonitor.pushGpuSamples([0])
      runFrame()
    }

    const summary = performanceMonitor.getFrameWindow()
    expect(summary.gpuCesiumMs).toEqual({ median: 0, p95: 0 })
  })

  it('adds no GPU sample for a frame with no new result', () => {
    performanceMonitor.pushGpuSamples([4])
    runFrame()
    performanceMonitor.pushGpuSamples([])
    runFrame()

    const summary = performanceMonitor.getFrameWindow()
    expect(summary.frames).toBe(2)
    expect(summary.gpuCesiumMs).toEqual({ median: 4, p95: 4 })
  })

  it('keeps only real results in the GPU series once the timer breaks', () => {
    performanceMonitor.pushGpuSamples([6])
    runFrame()
    // A broken timer reports no results at all, not -1.
    performanceMonitor.pushGpuSamples([])
    runFrame()

    const summary = performanceMonitor.getFrameWindow()
    expect(summary.gpuCesiumMs).toEqual({ median: 6, p95: 6 })
  })

  it('records the time of the tugs, and 0 in a frame that has none', () => {
    performanceMonitor.startFrame()
    performanceMonitor.startTimer('tugUpdate')
    now += 4
    performanceMonitor.endTimer('tugUpdate')
    performanceMonitor.endFrame()
    expect(performanceMonitor.getMetrics().tugUpdate).toBe(4)

    runFrame()
    expect(performanceMonitor.getMetrics().tugUpdate).toBe(0)
  })

  it('gives the median and p95 of the tugs over the frames held', () => {
    for (const tugMs of [1, 2, 9]) {
      performanceMonitor.startFrame()
      performanceMonitor.startTimer('tugUpdate')
      now += tugMs
      performanceMonitor.endTimer('tugUpdate')
      performanceMonitor.endFrame()
    }

    expect(performanceMonitor.getFrameWindow().tugUpdate).toEqual({ median: 2, p95: 9 })
  })

  it('leaves the HUD metrics exactly as the caller reports them', () => {
    performanceMonitor.setGpuTimings(-1, false)
    expect(performanceMonitor.getMetrics().gpuCesiumMs).toBe(-1)

    performanceMonitor.setGpuTimings(2.5, true)
    const metrics = performanceMonitor.getMetrics()
    expect(metrics.gpuCesiumMs).toBe(2.5)
    expect(metrics.gpuSupported).toBe(true)
  })
})
