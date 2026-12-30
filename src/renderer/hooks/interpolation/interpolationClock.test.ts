import { describe, expect, it, vi } from 'vitest'
import { interpolationFrameMs, noteInterpolationFrame } from '@/hooks/interpolation/interpolationClock'

interface Frame {
  /** `performance.now()` when the frame's callback runs */
  now: number
  /** The source's time of the frame */
  time: number
  replaySpeed: number | null
}

/** Notes each frame and gives how far the clock went forward from the one before it */
function clockSteps(frames: Frame[]): number[] {
  const clocks = frames.map(({ now, time, replaySpeed }) => {
    vi.spyOn(performance, 'now').mockReturnValue(now)
    noteInterpolationFrame({ time, replaySpeed })
    return interpolationFrameMs()
  })
  return clocks.slice(1).map((clock, index) => clock - clocks[index])
}

function expectSteps(steps: number[], expected: number[]): void {
  expect(steps).toHaveLength(expected.length)
  for (const [index, step] of steps.entries()) expect(step).toBeCloseTo(expected[index], 6)
}

/** A replay's recorded time, far from the page's clock */
const RECORDED = 1_700_000_000_000

describe('the interpolation clock', () => {
  it('follows performance.now live, however uneven', () => {
    const frames = [1000, 1016, 1032, 1035, 1100].map((now) => ({ now, time: RECORDED + now + 7, replaySpeed: null }))

    expectSteps(clockSteps(frames), [16, 16, 3, 65])
  })

  it.each([1, 4])('steps evenly with a replay at %sx whose callbacks run late', (speed) => {
    const late = [0, 4, 0, 7, 1]
    const frames = late.map((by, frame) => ({
      now: 2000 + frame * 16 + by,
      time: RECORDED + frame * 16 * speed,
      replaySpeed: speed,
    }))

    expectSteps(clockSteps(frames), [16, 16, 16, 16])
  })

  it('follows performance.now while paused, so orbit drags catch up', () => {
    const frames = [3000, 3016, 3049].map((now) => ({ now, time: RECORDED, replaySpeed: null }))

    expectSteps(clockSteps(frames), [16, 33])
  })

  it.each([
    ['back', -10_000],
    ['forward by 10 s', 10_000],
  ])('takes a seek %s as the time that passed on the page', (_direction, jump) => {
    const frames = [
      { now: 4000, time: RECORDED, replaySpeed: 1 },
      { now: 4016, time: RECORDED + 16, replaySpeed: 1 },
      { now: 4036, time: RECORDED + 16 + jump, replaySpeed: 1 },
    ]

    expectSteps(clockSteps(frames).slice(1), [20])
  })

  it('takes the first frame at a new speed by performance.now, then goes by the replay', () => {
    const frames = [
      { now: 5000, time: RECORDED, replaySpeed: 1 },
      { now: 5016, time: RECORDED + 16, replaySpeed: 1 },
      { now: 5036, time: RECORDED + 80, replaySpeed: 4 },
      { now: 5059, time: RECORDED + 144, replaySpeed: 4 },
    ]

    expectSteps(clockSteps(frames).slice(1), [20, 16])
  })

  it('takes a frame with no replay progress by performance.now', () => {
    const frames = [
      { now: 6000, time: RECORDED, replaySpeed: 1 },
      { now: 6016, time: RECORDED + 16, replaySpeed: 1 },
      { now: 6036, time: RECORDED + 16, replaySpeed: 1 },
    ]

    expectSteps(clockSteps(frames).slice(1), [20])
  })
})
