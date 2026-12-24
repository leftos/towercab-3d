import { afterEach, describe, expect, it, vi } from 'vitest'
import { type InsetRenderLoopViewer, startInsetRenderLoop } from '@/utils/insetRenderLoop'

vi.mock('@/hooks/useSharedWorkerConsumer', () => ({ insetLog: vi.fn() }))

type RenderErrorListener = (scene: unknown, error: unknown) => void

interface FakeViewerOptions {
  fireRenderErrorOnDraw?: number
  renderError?: Error
  throwOnRender?: Error
}

function createFakeViewer(options: FakeViewerOptions = {}) {
  const calls: string[] = []
  const listeners = new Set<RenderErrorListener>()
  let destroyed = false
  let draws = 0
  let sceneAccessedAfterDestroy = false

  const scene = {
    renderError: {
      addEventListener: (listener: RenderErrorListener) => {
        listeners.add(listener)
        return () => {
          listeners.delete(listener)
        }
      },
    },
  }

  const viewer: InsetRenderLoopViewer = {
    resize: () => {
      calls.push('resize')
    },
    render: () => {
      calls.push('render')
      draws++
      if (options.throwOnRender) throw options.throwOnRender
      if (options.fireRenderErrorOnDraw === draws) {
        for (const listener of [...listeners]) listener(scene, options.renderError)
      }
    },
    isDestroyed: () => destroyed,
    get scene() {
      if (destroyed) {
        sceneAccessedAfterDestroy = true
        throw new Error('viewer.scene was touched after the viewer was destroyed')
      }
      return scene
    },
  }

  return {
    viewer,
    calls,
    drawCount: () => draws,
    listenerCount: () => listeners.size,
    sceneAccessedAfterDestroy: () => sceneAccessedAfterDestroy,
    destroy: () => {
      destroyed = true
    },
  }
}

interface FrameQueue {
  pendingCount: () => number
  next: (timestamp: number) => void
}

function installFrameQueue(): FrameQueue {
  let nextId = 1
  const pending = new Map<number, (timestamp: number) => void>()

  vi.stubGlobal('requestAnimationFrame', (callback: (timestamp: number) => void) => {
    const id = nextId++
    pending.set(id, callback)
    return id
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    pending.delete(id)
  })

  return {
    pendingCount: () => pending.size,
    next: (timestamp: number) => {
      const entry = pending.entries().next()
      if (entry.done) throw new Error('no frame is pending')
      const [id, callback] = entry.value
      pending.delete(id)
      callback(timestamp)
    },
  }
}

function roundTimestamp(ms: number): number {
  return Math.round(ms * 10) / 10
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('startInsetRenderLoop', () => {
  it('draws a frame on each tick, resizing before rendering', () => {
    const queue = installFrameQueue()
    const fake = createFakeViewer()
    const stop = startInsetRenderLoop(fake.viewer, { maxFps: 60 })

    for (let tick = 0; tick < 5; tick++) queue.next(1000 + tick * 20)

    expect(fake.calls).toEqual([
      'resize',
      'render',
      'resize',
      'render',
      'resize',
      'render',
      'resize',
      'render',
      'resize',
      'render',
    ])
    stop()
  })

  it.each([
    {
      name: '1000/60 ms ticks with a cap of 60 draw every tick',
      tickMs: 1000 / 60,
      maxFps: 60,
      minDraws: 600,
      maxDraws: 600,
    },
    {
      name: '1000/60 ms ticks with a cap of 30 draw every second tick',
      tickMs: 1000 / 60,
      maxFps: 30,
      minDraws: 299,
      maxDraws: 301,
    },
    {
      name: '1000/144 ms ticks with a cap of 144 draw every tick',
      tickMs: 1000 / 144,
      maxFps: 144,
      minDraws: 600,
      maxDraws: 600,
    },
    {
      name: '1000/120 ms ticks with a cap of 60 draw every second tick',
      tickMs: 1000 / 120,
      maxFps: 60,
      minDraws: 299,
      maxDraws: 301,
    },
  ])('$name', ({ tickMs, maxFps, minDraws, maxDraws }) => {
    const queue = installFrameQueue()
    const fake = createFakeViewer()
    const stop = startInsetRenderLoop(fake.viewer, { maxFps })

    for (let tick = 0; tick < 600; tick++) queue.next(roundTimestamp(1000 + tick * tickMs))

    expect(fake.drawCount()).toBeGreaterThanOrEqual(minDraws)
    expect(fake.drawCount()).toBeLessThanOrEqual(maxDraws)
    stop()
  })

  it('draws one frame after a 500 ms gap and then resumes on time', () => {
    const queue = installFrameQueue()
    const fake = createFakeViewer()
    const stop = startInsetRenderLoop(fake.viewer, { maxFps: 60 })

    const interval = 1000 / 60
    let timestamp = 1000
    queue.next(roundTimestamp(timestamp))
    timestamp += interval
    queue.next(roundTimestamp(timestamp))
    timestamp += 500
    queue.next(roundTimestamp(timestamp))
    for (let tick = 0; tick < 3; tick++) {
      timestamp += interval
      queue.next(roundTimestamp(timestamp))
    }

    expect(fake.drawCount()).toBe(6)
    stop()
  })

  it('draws on every tick when maxFps is 0', () => {
    const queue = installFrameQueue()
    const fake = createFakeViewer()
    const stop = startInsetRenderLoop(fake.viewer, { maxFps: 0 })

    for (let timestamp = 0; timestamp < 5; timestamp++) queue.next(timestamp)

    expect(fake.drawCount()).toBe(5)
    stop()
  })

  it('stops for good on renderError, logs once, and remembers the viewer', () => {
    const queue = installFrameQueue()
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const renderError = new Error('rendering failed')
    const first = createFakeViewer({ fireRenderErrorOnDraw: 2, renderError })
    const firstStop = startInsetRenderLoop(first.viewer, { maxFps: 0 })

    queue.next(1000)
    queue.next(1016)

    expect(first.drawCount()).toBe(2)
    expect(queue.pendingCount()).toBe(0)
    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('Inset render loop'), renderError)

    const restartStop = startInsetRenderLoop(first.viewer, { maxFps: 0 })
    if (queue.pendingCount() > 0) queue.next(1032)
    restartStop()
    expect(first.drawCount()).toBe(2)

    const second = createFakeViewer()
    const secondStop = startInsetRenderLoop(second.viewer, { maxFps: 0 })
    queue.next(1048)
    expect(second.drawCount()).toBe(1)
    secondStop()
    firstStop()
  })

  it('lets a render exception escape the tick and asks for no further tick', () => {
    const queue = installFrameQueue()
    const boom = new Error('render exploded')
    const fake = createFakeViewer({ throwOnRender: boom })
    startInsetRenderLoop(fake.viewer, { maxFps: 0 })

    expect(() => queue.next(1000)).toThrow('render exploded')
    expect(fake.calls).toEqual(['resize', 'render'])
    expect(queue.pendingCount()).toBe(0)
  })

  it('cancels the pending tick and removes the listener when stopped', () => {
    const queue = installFrameQueue()
    const fake = createFakeViewer()
    const stop = startInsetRenderLoop(fake.viewer, { maxFps: 0 })

    expect(queue.pendingCount()).toBe(1)
    expect(fake.listenerCount()).toBe(1)

    stop()

    expect(queue.pendingCount()).toBe(0)
    expect(fake.listenerCount()).toBe(0)
  })

  it('stops without touching the scene when the viewer is destroyed between ticks', () => {
    const queue = installFrameQueue()
    const fake = createFakeViewer()
    const stop = startInsetRenderLoop(fake.viewer, { maxFps: 0 })

    queue.next(1000)
    expect(fake.drawCount()).toBe(1)
    fake.destroy()

    queue.next(1016)

    expect(fake.drawCount()).toBe(1)
    expect(queue.pendingCount()).toBe(0)
    expect(fake.sceneAccessedAfterDestroy()).toBe(false)

    expect(() => stop()).not.toThrow()
    expect(fake.sceneAccessedAfterDestroy()).toBe(false)
  })
})
