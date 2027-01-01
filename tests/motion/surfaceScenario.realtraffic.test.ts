// @vitest-environment node
/** Spoilers, reversers and wheel spin of flights known from RealTraffic. */
import { describe, expect, it, vi } from 'vitest'
import { type FrameRecord, runScenario, type ScenarioResult } from './harness'
import { truthAt } from './sim'
import { flightOf, LEVEL_PASS_M, nearestSampleTime, REALTRAFFIC_PERIOD_S, revPerSec } from './surfaceScenarioRig'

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
const arrFlight = flightOf('ARR1')
const depFlight = flightOf('DEP1')
const depWrongAirborneAt = nearestSampleTime(depFlight, REALTRAFFIC_PERIOD_S, 'takeoff_roll', 83)
const arrWrongAirborneAt = nearestSampleTime(arrFlight, REALTRAFFIC_PERIOD_S, 'rollout', 100)
const depWrongTruth = truthAt(depFlight.samples, depWrongAirborneAt - depFlight.offset)
const arrWrongTruth = truthAt(arrFlight.samples, arrWrongAirborneAt - arrFlight.offset)

/** GA1 holds its level pass at 15 m AGL, where the departure blend's weight is over 0.5, at 128 kt. */
const realtraffic: ScenarioResult = await runScenario({
  fps: 60,
  useVnas: false,
  vnasFirst: false,
  durationS: 720,
  realtraffic: true,
  levelPass: { ft: LEVEL_PASS_M / 0.3048, seconds: 8 },
})

/** RealTraffic at its 3 s poll: the normal arrival, departure and go-around. */
const realtraffic3: ScenarioResult = await runScenario({
  fps: 60,
  useVnas: false,
  vnasFirst: false,
  durationS: 720,
  realtraffic: true,
  realtrafficPeriodS: REALTRAFFIC_PERIOD_S,
})

/** RealTraffic at its 3 s poll with GA1 holding a 15 m level pass over the runway. */
const realtrafficLowPass: ScenarioResult = await runScenario({
  fps: 60,
  useVnas: false,
  vnasFirst: false,
  durationS: 720,
  realtraffic: true,
  realtrafficPeriodS: REALTRAFFIC_PERIOD_S,
  levelPass: { ft: LEVEL_PASS_M / 0.3048, seconds: 8 },
})

/** RealTraffic at its 3 s poll with one wrong airborne sample on DEP1's takeoff roll and one on ARR1's rollout. */
const realtrafficWrongFlag: ScenarioResult = await runScenario({
  fps: 60,
  useVnas: false,
  vnasFirst: false,
  durationS: 720,
  realtraffic: true,
  realtrafficPeriodS: REALTRAFFIC_PERIOD_S,
  realtrafficOnGround: (callsign, tg, truth) => {
    if (callsign === 'DEP1' && Math.abs(tg - depWrongAirborneAt) < 1e-6) return false
    if (callsign === 'ARR1' && Math.abs(tg - arrWrongAirborneAt) < 1e-6) return false
    return truth.onGround
  },
})

describe('a RealTraffic low pass at 15 m over the runway', () => {
  it('is drawn in the shared contact above 60 kt on the level pass', () => {
    const recs = realtraffic.frames.get('GA1') ?? []
    const inContact = recs.filter((r) => r.truth.segment === 'level_pass' && r.inContact === true && r.gs > 60)
    expect(inContact.length).toBeGreaterThan(100)
  })

  it('never spins the wheels or deploys the spoilers or reversers', () => {
    const recs = realtraffic.frames.get('GA1') ?? []
    expect(recs.length).toBeGreaterThan(100)
    expect(recs.every((r) => r.wheelRevPerSec === 0 && r.spoiler === 0 && r.reverser === 0)).toBe(true)
  })

  it('deploys the spoilers on a RealTraffic arrival only after its ground flag turns true', () => {
    const recs = realtraffic.frames.get('ARR1') ?? []
    const flaggedOn = recs.findIndex((r) => r.isOnGroundEntry === true)
    expect(flaggedOn).toBeGreaterThan(0)
    const before = recs.slice(0, flaggedOn)
    expect(before.every((r) => r.spoiler === 0 && r.reverser === 0 && r.wheelRevPerSec === 0)).toBe(true)
    expect(recs.slice(flaggedOn).some((r) => r.spoiler === 1)).toBe(true)
  })
})

describe('RealTraffic sampled every 3 s', () => {
  it('a takeoff roll with one wrong airborne sample at 83 kt keeps the wheels turning and deploys nothing', () => {
    expect(depWrongTruth?.onGround).toBe(true)
    expect(depWrongTruth?.gs).toBeGreaterThan(60)
    const recs = realtrafficWrongFlag.frames.get('DEP1') ?? []
    const roll = recs.filter((r) => r.truth.segment === 'takeoff_roll' && r.gs > 1)
    expect(roll.length).toBeGreaterThan(100)
    expect(roll.some((r) => r.isOnGroundEntry === false)).toBe(true)
    for (const r of roll) {
      expect(r.reportedAirborne).toBe(false)
      expect(r.wheelRevPerSec).toBeCloseTo(revPerSec(r.gs), 9)
    }
    expect(recs.every((r) => r.spoiler === 0 && r.reverser === 0)).toBe(true)
  })

  it('a landing rollout with one wrong airborne sample at 100 kt keeps the spoilers out and counts no second touchdown', () => {
    expect(arrWrongTruth?.onGround).toBe(true)
    expect(arrWrongTruth?.gs).toBeGreaterThan(60)
    const recs = realtrafficWrongFlag.frames.get('ARR1') ?? []
    const touchdown = recs.findIndex((r) => r.isOnGroundEntry === true)
    expect(touchdown).toBeGreaterThan(0)
    const td = recs[touchdown].tLocal
    const rollout = recs.filter((r) => r.tLocal >= td && r.gs > 60)
    expect(rollout.length).toBeGreaterThan(100)
    expect(rollout.some((r) => r.isOnGroundEntry === false)).toBe(true)
    for (const r of rollout) {
      expect(r.reportedAirborne).toBe(false)
      expect(r.wheelRevPerSec).toBeCloseTo(revPerSec(r.gs), 9)
    }
    const spoilersOut = recs.findIndex((r) => r.spoiler === 1)
    expect(spoilersOut).toBeGreaterThan(touchdown)
    expect(recs.slice(spoilersOut).filter((r) => r.gs > 60).every((r) => r.spoiler === 1)).toBe(true)
    const reversersOut = recs.findIndex((r) => r.reverser === 1)
    expect(reversersOut).toBeGreaterThan(spoilersOut)
    expect(recs.slice(reversersOut).filter((r) => r.gs > 60).every((r) => r.reverser === 1)).toBe(true)
  })

  it('a low pass at 3 s sampling never spins the wheels or deploys the spoilers or reversers', () => {
    const recs = realtrafficLowPass.frames.get('GA1') ?? []
    const inContact = recs.filter((r) => r.truth.segment === 'level_pass' && r.inContact === true && r.gs > 60)
    expect(inContact.length).toBeGreaterThan(100)
    expect(recs.every((r) => r.wheelRevPerSec === 0 && r.spoiler === 0 && r.reverser === 0)).toBe(true)
  })

  it('a landing deploys the spoilers only after the first on-ground sample', () => {
    const recs = realtraffic3.frames.get('ARR1') ?? []
    const flaggedOn = recs.findIndex((r) => r.isOnGroundEntry === true)
    expect(flaggedOn).toBeGreaterThan(0)
    const before = recs.slice(0, flaggedOn)
    expect(before.length).toBeGreaterThan(100)
    expect(before.every((r) => r.reportedAirborne === true && r.spoiler === 0 && r.reverser === 0)).toBe(true)
    expect(before.every((r) => r.wheelRevPerSec === 0)).toBe(true)
    const td = recs[flaggedOn].tLocal
    const deployed = recs.filter((r) => r.tLocal >= td + 1.05 && r.tLocal < td + 2)
    expect(deployed.length).toBeGreaterThan(0)
    expect(deployed.every((r) => r.spoiler === 1)).toBe(true)
  })

  it('a real liftoff at 3 s sampling coasts the wheels to zero in 5 s with nothing deployed', () => {
    const recs = realtraffic3.frames.get('DEP1') ?? []
    expect(recs.every((r) => r.spoiler === 0 && r.reverser === 0)).toBe(true)
    const singleAirborne = recs.filter(
      (r) => r.inContact === true && r.isOnGroundEntry === false && r.reportedAirborne === false,
    )
    expect(singleAirborne.length).toBeGreaterThan(20)
    for (const r of singleAirborne) expect(r.wheelRevPerSec).toBeCloseTo(revPerSec(r.gs), 9)
    const liftoff = recs.findIndex((r) => r.reportedAirborne === true)
    expect(liftoff).toBeGreaterThan(0)
    const first = recs[liftoff]
    const lastRolling = recs[liftoff - 1]
    expect(first.wheelRevPerSec).toBeCloseTo(lastRolling.wheelRevPerSec, 9)
    const lo = first.tLocal
    const halfway = recs.find((r) => r.tLocal >= lo + 2.5) as FrameRecord
    const coastRatio = halfway.wheelRevPerSec / lastRolling.wheelRevPerSec
    expect(Math.abs(coastRatio - (1 - (halfway.tLocal - lo) / 5))).toBeLessThan(0.02)
    expect(recs.filter((r) => r.tLocal >= lo + 5).every((r) => r.wheelRevPerSec === 0)).toBe(true)
  })
})
