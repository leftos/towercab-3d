// @vitest-environment node
/** Spoilers, reversers and wheel spin of the vNAS arrival, departure and go-around. */
import { describe, expect, it, vi } from 'vitest'
import { type FrameRecord, runScenario, type ScenarioResult } from './harness'
import { between, liftoffAt, revPerSec, touchdownAt } from './surfaceScenarioRig'

vi.mock('react', () => {
  const api = {
    useEffect: (fn: () => unknown) => {
      fn()
    },
    useState: <T>(v: T) => [v, () => {}],
  }
  return { ...api, default: api }
})

// The scenarios run at the top level, where collection has no timeout (tests/setup/hookBudget.ts).
const result: ScenarioResult = await runScenario({ fps: 60, useVnas: true, vnasFirst: false, durationS: 720 })
const framesOf = (callsign: string): FrameRecord[] => result.frames.get(callsign) ?? []

describe('the arrival', () => {
  it('keeps everything stowed and the wheels still on final', () => {
    const recs = framesOf('ARR1')
    const final = between(recs, Number.NEGATIVE_INFINITY, touchdownAt(recs))
    expect(final.length).toBeGreaterThan(100)
    expect(final.every((r) => r.spoiler === 0 && r.reverser === 0 && r.wheelRevPerSec === 0)).toBe(true)
  })

  it('deploys the spoilers fully within 1 s of touchdown', () => {
    const recs = framesOf('ARR1')
    const td = touchdownAt(recs)
    expect(between(recs, td + 1.05, td + 1.2).every((r) => r.spoiler === 1)).toBe(true)
  })

  it('deploys the reversers from 1.5 s after touchdown, fully 2 s later', () => {
    const recs = framesOf('ARR1')
    const td = touchdownAt(recs)
    expect(between(recs, td, td + 1.45).every((r) => r.reverser === 0)).toBe(true)
    expect(between(recs, td + 3.6, td + 4).every((r) => r.reverser === 1)).toBe(true)
  })

  it('stows both at 60 kt: spoilers within 1.5 s and reversers within 2 s', () => {
    const recs = framesOf('ARR1')
    const td = touchdownAt(recs)
    const slow = recs.find((r) => r.tLocal > td && r.gs <= 60) as FrameRecord
    expect(slow).toBeDefined()
    const deployed = between(recs, td + 4, slow.tLocal)
    expect(deployed.length).toBeGreaterThan(100)
    expect(deployed.every((r) => r.spoiler === 1 && r.reverser === 1)).toBe(true)
    expect(between(recs, slow.tLocal + 1.55, slow.tLocal + 1.7).every((r) => r.spoiler === 0)).toBe(true)
    expect(between(recs, slow.tLocal + 2.05, Number.POSITIVE_INFINITY).every((r) => r.reverser === 0)).toBe(true)
  })

  it('rolls the wheels at groundspeed over the circumference in contact', () => {
    const rolling = framesOf('ARR1').filter((r) => r.inContact === true)
    expect(rolling.length).toBeGreaterThan(1000)
    for (const r of rolling) expect(r.wheelRevPerSec).toBeCloseTo(revPerSec(r.gs), 9)
  })
})

describe('the departure', () => {
  it('deploys neither spoilers nor reversers through the pushback, taxi and takeoff roll', () => {
    const recs = framesOf('DEP1')
    expect(recs.every((r) => r.spoiler === 0 && r.reverser === 0)).toBe(true)
  })

  it('turns its wheels backwards in the straight pushback', () => {
    const push = framesOf('DEP1').filter((r) => r.truth.segment === 'push_straight' && r.gs > 1)
    expect(push.length).toBeGreaterThan(100)
    expect(push.every((r) => r.wheelRevPerSec < 0)).toBe(true)
  })

  it('lets the wheels coast linearly from the liftoff spin to a stop 5 s after liftoff', () => {
    const recs = framesOf('DEP1')
    const lo = liftoffAt(recs)
    const atLiftoff = recs.find((r) => r.tLocal >= lo) as FrameRecord
    const lastRolling = recs[recs.indexOf(atLiftoff) - 1]
    const halfway = recs.find((r) => r.tLocal >= lo + 2.5) as FrameRecord
    expect(atLiftoff.wheelRevPerSec).toBeCloseTo(lastRolling.wheelRevPerSec, 9)
    // The coast counts on data time, which the truth instant tLocal follows to within a frame (1/60 s, 0.0033 here)
    const coastRatio = halfway.wheelRevPerSec / lastRolling.wheelRevPerSec
    expect(Math.abs(coastRatio - (1 - (halfway.tLocal - lo) / 5))).toBeLessThan(0.004)
    expect(between(recs, lo + 5, Number.POSITIVE_INFINITY).every((r) => r.wheelRevPerSec === 0)).toBe(true)
  })
})

describe('the go-around', () => {
  it('never touches down and deploys nothing', () => {
    const recs = framesOf('GA1')
    expect(recs.length).toBeGreaterThan(100)
    expect(recs.every((r) => r.spoiler === 0 && r.reverser === 0 && r.wheelRevPerSec === 0)).toBe(true)
  })
})
