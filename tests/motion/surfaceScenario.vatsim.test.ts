// @vitest-environment node
/** Spoilers, reversers and wheel spin of flights known from VATSIM alone, and of an arrival drawn at long frame steps. */
import { describe, expect, it, vi } from 'vitest'
import { type FrameRecord, runScenario, type ScenarioResult } from './harness'
import { between, flightOf, ON_TERRAIN_M, reportAtOrAfter, shortFinalReport, TERRAIN_OFFSET_M } from './surfaceScenarioRig'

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
const vatsim: ScenarioResult = await runScenario({ fps: 60, useVnas: false, vnasFirst: false, durationS: 720 })

const high: ScenarioResult = await runScenario({
  fps: 60,
  useVnas: false,
  vnasFirst: false,
  durationS: 720,
  terrainOffsetM: TERRAIN_OFFSET_M,
})

const taxiing: ScenarioResult = await runScenario({
  fps: 60,
  useVnas: false,
  vnasFirst: false,
  durationS: 420,
  terrainOffsetM: TERRAIN_OFFSET_M,
  vatsimFromS: { ARR1: reportAtOrAfter(arrFlight.offset + arrFlight.events.taxi_in + 5) },
})

const rolling: ScenarioResult = await runScenario({
  fps: 60,
  useVnas: false,
  vnasFirst: false,
  durationS: 300,
  terrainOffsetM: TERRAIN_OFFSET_M,
  vatsimFromS: { DEP1: reportAtOrAfter(depFlight.offset + depFlight.events.takeoff_roll + 18) },
})

const late: ScenarioResult = await runScenario({
  fps: 60,
  useVnas: false,
  vnasFirst: false,
  durationS: 420,
  vatsimFromS: { ARR1: shortFinalReport(arrFlight) },
})

const slow: ScenarioResult = await runScenario({ fps: 1000 / 150, useVnas: true, vnasFirst: false, durationS: 720 })

describe('a VATSIM arrival (no height above ground)', () => {
  it('keeps the spoilers stowed while the drawn aircraft is above the terrain and deploys them after the drawn touchdown', () => {
    const recs = vatsim.frames.get('ARR1') ?? []
    const drawnTouchdown = recs.findIndex((r) => r.agl <= ON_TERRAIN_M)
    expect(drawnTouchdown).toBeGreaterThan(0)
    expect(recs.slice(0, drawnTouchdown).every((r) => r.spoiler === 0)).toBe(true)
    expect(recs.slice(drawnTouchdown).some((r) => r.spoiler === 1)).toBe(true)
  })
})

describe('a VATSIM arrival reported 8 m above the drawn terrain', () => {
  it('deploys the spoilers fully within 2 s of the drawn touchdown and keeps them out through the rollout to 60 kt', () => {
    const recs = high.frames.get('ARR1') ?? []
    const drawnTouchdown = recs.find((r) => r.agl - TERRAIN_OFFSET_M <= ON_TERRAIN_M) as FrameRecord
    expect(drawnTouchdown).toBeDefined()
    // Contact for the surfaces begins at a 0.99 blend weight, a few tenths of a second after the drawn 0.5 m
    const deployed = recs.find((r) => r.spoiler === 1) as FrameRecord
    expect(deployed).toBeDefined()
    expect(deployed.tLocal - drawnTouchdown.tLocal).toBeLessThan(2)
    const slow = recs.find((r) => r.tLocal > deployed.tLocal && r.gs <= 60) as FrameRecord
    expect(slow).toBeDefined()
    const rollout = between(recs, deployed.tLocal, slow.tLocal)
    expect(rollout.length).toBeGreaterThan(100)
    expect(rollout.every((r) => r.spoiler === 1)).toBe(true)
  })

  it('turns the wheels through the taxi in', () => {
    const taxi = (high.frames.get('ARR1') ?? []).filter((r) => r.truth.segment === 'taxi_in' && r.gs > 1)
    expect(taxi.length).toBeGreaterThan(100)
    expect(taxi.every((r) => r.wheelRevPerSec > 0)).toBe(true)
  })
})

describe('a VATSIM aircraft first seen 8 m above the drawn terrain', () => {
  describe('taxiing in', () => {
    it('spins its wheels on every taxi frame', () => {
      const recs = taxiing.frames.get('ARR1') ?? []
      expect(recs.every((r) => r.truth.segment === 'taxi_in' || r.truth.segment === 'taxi_in_stop')).toBe(true)
      const taxi = recs.filter((r) => r.truth.segment === 'taxi_in' && r.gs > 1)
      expect(taxi.length).toBeGreaterThan(100)
      expect(taxi.every((r) => r.wheelRevPerSec > 0)).toBe(true)
    })
  })

  describe('on a takeoff roll above 60 kt', () => {
    it('deploys nothing through liftoff', () => {
      const recs = rolling.frames.get('DEP1') ?? []
      expect(recs[0]?.truth.segment).toBe('takeoff_roll')
      expect(recs.some((r) => r.truth.segment === 'initial_climb')).toBe(true)
      expect(recs.every((r) => r.spoiler === 0 && r.reverser === 0)).toBe(true)
    })
  })
})

describe('a VATSIM arrival first seen on short final below 30 m', () => {
  it('deploys the spoilers after the drawn touchdown', () => {
    const recs = late.frames.get('ARR1') ?? []
    expect(recs[0]?.truth.segment).toBe('glide')
    const drawnTouchdown = recs.findIndex((r) => r.gs > 5 && r.agl <= ON_TERRAIN_M)
    expect(drawnTouchdown).toBeGreaterThan(0)
    expect(recs.slice(0, drawnTouchdown).every((r) => r.spoiler === 0)).toBe(true)
    expect(recs.slice(drawnTouchdown).some((r) => r.spoiler === 1)).toBe(true)
  })
})

describe('an arrival drawn at 150 ms frame steps', () => {
  it('deploys the reversers on the rollout', () => {
    const recs = slow.frames.get('ARR1') ?? []
    expect(recs.some((r) => r.reverser === 1)).toBe(true)
  })
})
