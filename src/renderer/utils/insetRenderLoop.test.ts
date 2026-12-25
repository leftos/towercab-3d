import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createInsetTurnsClient,
  type InsetRenderLoopViewer,
  type InsetTurnsClient,
  startInsetRenderLoop,
} from '@/utils/insetRenderLoop'
import { noteInterpolationWork } from '@/utils/interpolationWork'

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

/** Turns that are never taken: every ask is granted. */
function freeTurns(): InsetTurnsClient {
  return { request: () => true, drew: () => {}, leave: () => {} }
}

/** Turns that answer from a list and then yes, and note every call. */
function scriptedTurns(answers: boolean[]) {
  const drawTimes: number[] = []
  let asks = 0
  let leaves = 0
  const client: InsetTurnsClient = {
    request: () => answers[asks++] ?? true,
    drew: (workMs) => {
      drawTimes.push(workMs)
    },
    leave: () => {
      leaves++
    },
  }
  return { client, drawTimes, asks: () => asks, leaves: () => leaves }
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
    const stop = startInsetRenderLoop(fake.viewer, { readMaxFps: () => 60 }, freeTurns())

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
    const stop = startInsetRenderLoop(fake.viewer, { readMaxFps: () => maxFps }, freeTurns())

    for (let tick = 0; tick < 600; tick++) queue.next(roundTimestamp(1000 + tick * tickMs))

    expect(fake.drawCount()).toBeGreaterThanOrEqual(minDraws)
    expect(fake.drawCount()).toBeLessThanOrEqual(maxDraws)
    stop()
  })

  it('draws one frame after a 500 ms gap and then resumes on time', () => {
    const queue = installFrameQueue()
    const fake = createFakeViewer()
    const stop = startInsetRenderLoop(fake.viewer, { readMaxFps: () => 60 }, freeTurns())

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
    const stop = startInsetRenderLoop(fake.viewer, { readMaxFps: () => 0 }, freeTurns())

    for (let timestamp = 0; timestamp < 5; timestamp++) queue.next(timestamp)

    expect(fake.drawCount()).toBe(5)
    stop()
  })

  it('stops for good on renderError, logs once, and remembers the viewer', () => {
    const queue = installFrameQueue()
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const renderError = new Error('rendering failed')
    const first = createFakeViewer({ fireRenderErrorOnDraw: 2, renderError })
    const firstStop = startInsetRenderLoop(first.viewer, { readMaxFps: () => 0 }, freeTurns())

    queue.next(1000)
    queue.next(1016)

    expect(first.drawCount()).toBe(2)
    expect(queue.pendingCount()).toBe(0)
    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('Inset render loop'), renderError)

    const restartStop = startInsetRenderLoop(first.viewer, { readMaxFps: () => 0 }, freeTurns())
    if (queue.pendingCount() > 0) queue.next(1032)
    restartStop()
    expect(first.drawCount()).toBe(2)

    const second = createFakeViewer()
    const secondStop = startInsetRenderLoop(second.viewer, { readMaxFps: () => 0 }, freeTurns())
    queue.next(1048)
    expect(second.drawCount()).toBe(1)
    secondStop()
    firstStop()
  })

  it('lets a render exception escape the tick and asks for no further tick', () => {
    const queue = installFrameQueue()
    const boom = new Error('render exploded')
    const fake = createFakeViewer({ throwOnRender: boom })
    startInsetRenderLoop(fake.viewer, { readMaxFps: () => 0 }, freeTurns())

    expect(() => queue.next(1000)).toThrow('render exploded')
    expect(fake.calls).toEqual(['resize', 'render'])
    expect(queue.pendingCount()).toBe(0)
  })

  it('cancels the pending tick and removes the listener when stopped', () => {
    const queue = installFrameQueue()
    const fake = createFakeViewer()
    const stop = startInsetRenderLoop(fake.viewer, { readMaxFps: () => 0 }, freeTurns())

    expect(queue.pendingCount()).toBe(1)
    expect(fake.listenerCount()).toBe(1)

    stop()

    expect(queue.pendingCount()).toBe(0)
    expect(fake.listenerCount()).toBe(0)
  })

  it('stops without touching the scene when the viewer is destroyed between ticks', () => {
    const queue = installFrameQueue()
    const fake = createFakeViewer()
    const stop = startInsetRenderLoop(fake.viewer, { readMaxFps: () => 0 }, freeTurns())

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

describe('startInsetRenderLoop taking turns', () => {
  it('draws nothing on a refused tick, goes on asking and draws at the next yes', () => {
    const queue = installFrameQueue()
    const fake = createFakeViewer()
    const turns = scriptedTurns([true, false, false, true])
    const stop = startInsetRenderLoop(fake.viewer, { readMaxFps: () => 60 }, turns.client)

    const drawsAfterTick: number[] = []
    for (let tick = 0; tick < 5; tick++) {
      queue.next(roundTimestamp(1000 + (tick * 1000) / 60))
      drawsAfterTick.push(fake.drawCount())
    }

    expect(drawsAfterTick).toEqual([1, 1, 1, 2, 3])
    expect(fake.calls.filter((call) => call === 'resize')).toHaveLength(3)
    stop()
  })

  it('keeps the rhythm of a cap of 30 after a refusal, asking only when due', () => {
    const queue = installFrameQueue()
    const fake = createFakeViewer()
    const turns = scriptedTurns([true, false])
    const stop = startInsetRenderLoop(fake.viewer, { readMaxFps: () => 30 }, turns.client)

    const drawTicks: number[] = []
    for (let tick = 0; tick < 9; tick++) {
      const before = fake.drawCount()
      queue.next(roundTimestamp(1000 + (tick * 1000) / 60))
      if (fake.drawCount() > before) drawTicks.push(tick)
    }

    expect(drawTicks).toEqual([0, 3, 4, 6, 8])
    expect(turns.asks()).toBe(6)
    stop()
  })

  it('follows a new cap from the next tick, without leaving the turns', () => {
    const queue = installFrameQueue()
    const fake = createFakeViewer()
    const turns = scriptedTurns([])
    let cap = 60
    const stop = startInsetRenderLoop(fake.viewer, { readMaxFps: () => cap }, turns.client)

    const drawTicks: number[] = []
    for (let tick = 0; tick < 12; tick++) {
      if (tick === 4) cap = 30
      if (tick === 9) cap = 60
      const before = fake.drawCount()
      queue.next(roundTimestamp(1000 + (tick * 1000) / 60))
      if (fake.drawCount() > before) drawTicks.push(tick)
    }

    expect(drawTicks).toEqual([0, 1, 2, 3, 5, 7, 9, 10, 11])
    expect(turns.leaves()).toBe(0)
    stop()
  })

  it('reports the time resizing and rendering took', () => {
    const queue = installFrameQueue()
    let now = 5000
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    const fake = createFakeViewer()
    const viewer: InsetRenderLoopViewer = {
      ...fake.viewer,
      scene: fake.viewer.scene,
      resize: () => {
        now += 2
      },
      render: () => {
        now += 7
      },
    }
    const turns = scriptedTurns([true, false])
    const stop = startInsetRenderLoop(viewer, { readMaxFps: () => 0 }, turns.client)

    queue.next(1000)
    queue.next(1016)

    expect(turns.drawTimes).toEqual([9])
    stop()
  })

  it('leaves once when stopped', () => {
    installFrameQueue()
    const turns = scriptedTurns([])
    const stop = startInsetRenderLoop(createFakeViewer().viewer, { readMaxFps: () => 0 }, turns.client)

    expect(turns.leaves()).toBe(0)
    stop()
    stop()

    expect(turns.leaves()).toBe(1)
  })

  it('leaves once when the viewer is destroyed', () => {
    const queue = installFrameQueue()
    const fake = createFakeViewer()
    const turns = scriptedTurns([])
    const stop = startInsetRenderLoop(fake.viewer, { readMaxFps: () => 0 }, turns.client)

    fake.destroy()
    queue.next(1000)
    stop()

    expect(turns.leaves()).toBe(1)
    expect(turns.asks()).toBe(0)
  })

  it('leaves once on a render error and reports no draw after it', () => {
    const queue = installFrameQueue()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const fake = createFakeViewer({ fireRenderErrorOnDraw: 1, renderError: new Error('rendering failed') })
    const turns = scriptedTurns([])
    const stop = startInsetRenderLoop(fake.viewer, { readMaxFps: () => 0 }, turns.client)

    queue.next(1000)
    stop()

    expect(turns.leaves()).toBe(1)
    expect(turns.drawTimes).toEqual([])
  })

  it('leaves once when a render exception ends the loop', () => {
    const queue = installFrameQueue()
    const fake = createFakeViewer({ throwOnRender: new Error('render exploded') })
    const turns = scriptedTurns([])
    const stop = startInsetRenderLoop(fake.viewer, { readMaxFps: () => 0 }, turns.client)

    expect(() => queue.next(1000)).toThrow('render exploded')
    stop()

    expect(turns.leaves()).toBe(1)
  })
})

describe('createInsetTurnsClient', () => {
  function drawTicks(client: InsetTurnsClient): number {
    const queue = installFrameQueue()
    const fake = createFakeViewer()
    const stop = startInsetRenderLoop(fake.viewer, { readMaxFps: () => 0 }, client)
    for (let tick = 0; tick < 5; tick++) queue.next(1000 + tick * 16)
    stop()
    return fake.drawCount()
  }

  it('draws every tick without an arbiter, saying nothing', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(
      drawTicks(
        createInsetTurnsClient(
          'inset-1',
          () => 60,
          () => undefined,
        ),
      ),
    ).toBe(5)
    expect(warn).not.toHaveBeenCalled()
  })

  it.each([
    {
      name: 'the arbiter throws',
      read: () => {
        const fail = () => {
          throw new Error('arbiter broke')
        }
        return { request: fail, drew: fail, leave: fail }
      },
    },
    {
      name: 'the main window cannot be read',
      read: () => {
        throw new Error('blocked')
      },
    },
  ])('draws every tick when $name, with one warning', ({ read }) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(drawTicks(createInsetTurnsClient('inset-1', () => 60, read))).toBe(5)
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('passes its id, its cap and the latest loop time of its window to the arbiter there is at each call', () => {
    const calls: unknown[][] = []
    const arbiterNamed = (name: string) => ({
      request: (id: string) => {
        calls.push([name, 'request', id])
        return false
      },
      drew: (id: string, workMs: number, maxFps: number, tickMs: number) => {
        calls.push([name, 'drew', id, workMs, maxFps, tickMs])
      },
      leave: (id: string) => {
        calls.push([name, 'leave', id])
      },
    })
    let arbiter = arbiterNamed('first')
    let cap = 30
    const client = createInsetTurnsClient(
      'inset-1',
      () => cap,
      () => arbiter,
    )

    expect(client.request()).toBe(false)
    arbiter = arbiterNamed('second')
    noteInterpolationWork(2)
    client.drew(4)
    cap = 60
    noteInterpolationWork(3)
    client.drew(5)
    client.leave()

    expect(calls).toEqual([
      ['first', 'request', 'inset-1'],
      ['second', 'drew', 'inset-1', 4, 30, 2],
      ['second', 'drew', 'inset-1', 5, 60, 3],
      ['second', 'leave', 'inset-1'],
    ])
  })
})
