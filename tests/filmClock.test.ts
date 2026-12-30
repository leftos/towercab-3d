import { describe, expect, it } from 'vitest'
import { createStepClock } from '../scripts/dev/film/filmClock'
import type { ClockHost } from '../scripts/dev/film/filmClock'

/** A browser whose clock and queues the test moves by hand. */
function fakeHost() {
  const browser = { nowMs: 1000.25, timers: new Map<number, { run: () => void; at: number }>(), frames: new Map<number, (at: number) => void>() }
  let id = 0
  const host: ClockHost = {
    now: () => browser.nowMs,
    date: () => 1_800_000_000_000 + browser.nowMs,
    setTimeout: (run, ms) => {
      browser.timers.set(++id, { run, at: browser.nowMs + ms })
      return id
    },
    clearTimeout: (handle) => browser.timers.delete(handle),
    requestFrame: (run) => {
      browser.frames.set(++id, run)
      return id
    },
    cancelFrame: (handle) => browser.frames.delete(handle),
    turn: () => Promise.resolve(),
    report: (error) => {
      throw error
    },
  }
  const goTo = (ms: number): void => {
    browser.nowMs = ms
    for (const [handle, { run, at }] of [...browser.timers]) {
      if (at > ms) continue
      browser.timers.delete(handle)
      run()
    }
    for (const [handle, run] of [...browser.frames]) {
      browser.frames.delete(handle)
      run(ms)
    }
  }
  return { host, browser, goTo, clock: createStepClock(host) }
}

describe('film render clock', () => {
  const FRAME_MS = 1000 / 60

  it('runs in real time until it is held, and then only by steps', () => {
    const { clock, goTo } = fakeHost()
    goTo(1500.5)
    expect(clock.now()).toBe(1500.5)
    clock.hold()
    goTo(9000)
    expect(clock.now()).toBe(1501)
    clock.stepTo(FRAME_MS)
    expect(clock.now()).toBe(1501 + FRAME_MS)
    expect(() => clock.stepTo(0)).toThrow('back')
  })

  it('keeps the time of day and the page time together', () => {
    const { clock, goTo } = fakeHost()
    const start = clock.date() - Math.floor(clock.now())
    clock.hold()
    clock.stepTo(5000)
    expect(clock.date() - Math.floor(clock.now())).toBe(start)
    goTo(3000)
    clock.release()
    goTo(4000)
    expect(clock.date() - Math.floor(clock.now())).toBe(start)
  })

  it('runs a frame callback asked for inside a frame in the next one, at the time of that frame', async () => {
    const { clock } = fakeHost()
    const seen: [string, number][] = []
    clock.hold()
    clock.addFrame((at) => {
      seen.push(['first', at])
      clock.addFrame((later) => seen.push(['second', later]))
    })
    await clock.runFrames()
    expect(seen).toEqual([['first', 1001]])
    clock.stepTo(FRAME_MS)
    await clock.runFrames()
    expect(seen).toEqual([['first', 1001], ['second', 1001 + FRAME_MS]])
  })

  it('leaves out a frame callback that one before it cancels', async () => {
    const { clock } = fakeHost()
    const ran: string[] = []
    clock.hold()
    let second = 0
    clock.addFrame(() => clock.removeFrame(second))
    second = clock.addFrame(() => ran.push('second'))
    await clock.runFrames()
    expect(ran).toEqual([])
  })

  it('runs timers when they are due, in the order of their times', async () => {
    const { clock, goTo } = fakeHost()
    const ran: string[] = []
    clock.addTimer(() => ran.push('before the hold'), 40, false)
    clock.hold()
    clock.addTimer(() => ran.push('late'), 30, false)
    clock.addTimer(() => ran.push('early'), 20, false)
    const gone = clock.addTimer(() => ran.push('removed'), 10, false)
    clock.removeTimer(gone)
    goTo(9000)
    await clock.runTimers()
    expect(ran).toEqual([])
    clock.stepTo(30)
    await clock.runTimers()
    expect(ran).toEqual(['early', 'late'])
    clock.stepTo(40)
    await clock.runTimers()
    expect(ran).toEqual(['early', 'late', 'before the hold'])
  })

  it('runs a wait of 2 s on the 120th frame of a second of 60', async () => {
    const { clock } = fakeHost()
    let firedAt = 0
    clock.hold()
    clock.addTimer(() => {
      firedAt = clock.now()
    }, 2000, false)
    for (let frame = 1; frame <= 120; frame++) {
      expect(firedAt).toBe(0)
      clock.stepTo((frame * 1000) / 60)
      await clock.runTimers()
    }
    expect(firedAt).toBe(3001)
  })

  it('repeats an interval, once a step at most, and leaves a timer set by a timer to the next run', async () => {
    const { clock } = fakeHost()
    const ran: string[] = []
    clock.hold()
    clock.addTimer(() => ran.push('tick'), 10, true)
    clock.addTimer(() => {
      ran.push('outer')
      clock.addTimer(() => ran.push('inner'), 0, false)
    }, 5, false)
    clock.stepTo(25)
    await clock.runTimers()
    expect(ran).toEqual(['outer', 'tick'])
    await clock.runTimers()
    expect(ran).toEqual(['outer', 'tick', 'inner'])
    clock.stepTo(30)
    await clock.runTimers()
    expect(ran).toEqual(['outer', 'tick', 'inner', 'tick'])
  })

  it.each([
    ['slower', 60_000],
    ['faster', 1100],
  ])('goes back to real time without a jump when the drawing was %s than the take', (_, realMs) => {
    const { clock, goTo } = fakeHost()
    const ran: string[] = []
    clock.hold()
    clock.stepTo(6000)
    clock.addTimer(() => ran.push('timer'), 100, false)
    clock.addFrame((at) => ran.push(`frame ${at}`))
    goTo(realMs)
    clock.release()
    expect(clock.now()).toBe(7001)
    goTo(realMs + 50)
    expect(clock.now()).toBeCloseTo(7051, 6)
    expect(ran).toEqual(['frame 7051'])
    goTo(realMs + 100)
    expect(ran).toEqual(['frame 7051', 'timer'])
  })
})
