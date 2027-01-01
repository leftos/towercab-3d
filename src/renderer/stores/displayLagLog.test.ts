import { beforeEach, describe, expect, it } from 'vitest'
import { clearLags, interruptLag, loggedLags, moveLoggedDisplayTimes, noteLag, trimLags } from '@/stores/displayLagLog'

const CS = 'LAG1'
const FRAME_MS = 1000 / 60

/** Notes 60 frames a second from `fromMs` to `toMs`, each with the lag `lagAt` gives. */
function noteFrames(fromMs: number, toMs: number, lagAt: (at: number) => number): void {
  for (let i = 0; i <= Math.round((toMs - fromMs) / FRAME_MS); i++) {
    const at = fromMs + i * FRAME_MS
    noteLag(CS, at, lagAt(at))
  }
}

/** What is written down, as [at, lag] in whole ms, with 'gap' before a point nothing is known before. */
const written = () =>
  loggedLags(CS).map(({ at, lagMs, isAfterGap }) => [Math.round(at), Math.round(lagMs), ...(isAfterGap ? ['gap'] : [])])

/** The furthest a noted lag lies from the lines written down (ms). */
function furthestOff(fromMs: number, toMs: number, lagAt: (at: number) => number): number {
  const points = loggedLags(CS)
  let furthest = 0
  for (let i = 0; i < Math.round((toMs - fromMs) / FRAME_MS); i++) {
    const at = fromMs + i * FRAME_MS
    const after = Math.max(
      1,
      points.findIndex((point) => point.at >= at),
    )
    const [from, to] = [points[after - 1], points[after]]
    const lagMs = from.lagMs + ((to.lagMs - from.lagMs) * (at - from.at)) / (to.at - from.at)
    furthest = Math.max(furthest, Math.abs(lagMs - lagAt(at)))
  }
  return furthest
}

beforeEach(clearLags)

describe('what is written down of the lag live draws with', () => {
  it('is 2 points for a constant lag of 60 minutes', () => {
    noteFrames(0, 3_600_000, () => 1230)
    expect(written()).toEqual([
      [0, 1230, 'gap'],
      [3_600_000, 1230],
    ])
  })

  it('is a point at each end of a ramp', () => {
    const lagAt = (at: number) => 1000 + 0.5 * Math.min(Math.max(at - 10_000, 0), 20_000)
    noteFrames(0, 60_000, lagAt)
    expect(loggedLags(CS)).toHaveLength(4)
    expect(furthestOff(0, 60_000, lagAt)).toBeLessThanOrEqual(20)
  })

  it('is a point at both frames of a jump', () => {
    noteFrames(0, 10_000, (at) => (at < 5000 ? 36_000 : 2000))
    const [, before, after] = loggedLags(CS)
    expect([before.lagMs, after.lagMs]).toEqual([36_000, 2000])
    expect(after.at - before.at).toBeCloseTo(FRAME_MS)
    expect(after.at).toBeCloseTo(5000)
    expect(loggedLags(CS)).toHaveLength(4)
  })

  it('leaves noise under 20 ms out', () => {
    noteFrames(0, 60_000, (at) => 1000 + 9 * Math.sin(at))
    expect(loggedLags(CS)).toHaveLength(2)
  })

  it('stays within 20 ms of a lag that bends all the time', () => {
    const lagAt = (at: number) => 5000 + 4000 * Math.sin(at / 20_000)
    noteFrames(0, 120_000, lagAt)
    expect(furthestOff(0, 120_000, lagAt)).toBeLessThanOrEqual(20)
    expect(loggedLags(CS).length).toBeLessThan(60)
  })

  it.each([
    { gap: 'longer than 2 s', resumedMs: 8001, interrupt: () => {} },
    { gap: 'in which the aircraft was not drawn', resumedMs: 6100, interrupt: () => interruptLag(CS) },
  ])('says that nothing is known over a gap $gap', ({ resumedMs, interrupt }) => {
    noteLag(CS, 5000, 1000)
    noteLag(CS, 6000, 1000)
    interrupt()
    noteLag(CS, resumedMs, 1000)
    noteLag(CS, resumedMs + 1000, 1000)
    expect(written()).toEqual([
      [5000, 1000, 'gap'],
      [6000, 1000],
      [resumedMs, 1000, 'gap'],
      [resumedMs + 1000, 1000],
    ])
  })

  it('is cut at the time the clock is set back to, and goes on from there', () => {
    noteFrames(0, 10_000, (at) => 1000 + at / 10)
    noteLag(CS, 4000, 3000)
    noteLag(CS, 5000, 3000)
    expect(written()).toEqual([
      [0, 1000, 'gap'],
      [4000, 1400],
      [4000, 3000],
      [5000, 3000],
    ])
  })

  it.each([
    {
      to: 'a gap',
      at: 5000,
      before: [
        [0, 1000, 'gap'],
        [1000, 1000],
      ],
    },
    { to: 'before the first frame', at: -5000, before: [] },
  ])('has nothing known before a clock set back to $to', ({ at, before }) => {
    noteLag(CS, 0, 1000)
    noteLag(CS, 1000, 1000)
    noteLag(CS, 9000, 1000)
    noteLag(CS, at, 2000)
    expect(written()).toEqual([...before, [at, 2000, 'gap']])
  })

  it('takes the later one of two frames at one time', () => {
    noteLag(CS, 0, 1000)
    noteLag(CS, 1000, 1000)
    noteLag(CS, 1000, 5000)
    expect(written().at(-1)).toEqual([1000, 5000])
  })

  it('moves with the clock its display times are on, and goes on along its line', () => {
    noteFrames(0, 5000, () => 1000)
    moveLoggedDisplayTimes(CS, -60_000, [])
    noteFrames(5010, 10_000, () => 61_000)
    expect(written().map(([, lagMs]) => lagMs)).toEqual([61_000, 61_000])
  })

  it('stays over the frames that were on another clock, and moves on both sides of them', () => {
    noteFrames(0, 5000, () => 1000)
    moveLoggedDisplayTimes(CS, -60_000, [{ from: 1000, until: 3000 }])
    noteFrames(5010, 6000, () => 61_000)
    expect(written().slice(0, 6)).toEqual([
      [0, 61_000, 'gap'],
      [1000, 61_000],
      [1000, 1000],
      [3000, 1000],
      [3000, 61_000],
      [5000, 61_000],
    ])
    expect(written().at(-1)?.[1]).toBe(61_000)
  })

  it('stays over the same frames at a second step, and where they end at a point or at a gap', () => {
    noteLag(CS, 0, 1000)
    noteLag(CS, 1000, 1000)
    noteLag(CS, 9000, 2000)
    const kept = [{ from: 500, until: 9000 }]
    moveLoggedDisplayTimes(CS, -60_000, kept)
    moveLoggedDisplayTimes(CS, -60_000, kept)
    expect(written()).toEqual([
      [0, 121_000, 'gap'],
      [500, 121_000],
      [500, 1000],
      [1000, 1000],
      [9000, 122_000, 'gap'],
    ])
  })

  it('keeps the point before the limit, and nothing of an aircraft last drawn before it', () => {
    for (const at of [0, 1000, 1001, 2000, 2001, 3000]) noteLag(CS, at, at % 1000 === 1 ? at : at - 1)
    const all = written()
    trimLags({ at: 11_500, maxAgeMs: 10_000 })
    const kept = written()
    expect(kept).toEqual(all.slice(-kept.length))
    expect(kept.filter(([at]) => Number(at) < 1500)).toHaveLength(1)
    trimLags({ at: 13_001, maxAgeMs: 10_000 })
    expect(written()).toEqual([])
  })
})
