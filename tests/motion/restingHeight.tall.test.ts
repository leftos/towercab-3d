// @vitest-environment node
/** Plays the flights `learnedLowTerrain`, `tallVatsimFirst` and `tall`. */
import { describe, expect, it, vi } from 'vitest'
import { runScenario, type ScenarioOptions, type ScenarioResult } from './harness'
import {
  BASE,
  CLAMPED_GROUND_M,
  EASED_ERR_MAX_M,
  LEARNED_TOUCHDOWN_LAG_MAX_S,
  TAXI_SEGMENTS,
  frames,
  touchdownLag,
  vnasFrames,
} from './restingHeightRig'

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
/** As `learned`, over drawn terrain 1.5 m below the simulator's ground: a change of contact moves the drawn height. */
const learnedLowTerrain: ScenarioResult = await runScenario({
  ...BASE,
  aircraftTypes: { DEP1: 'A320', ARR1: 'A320', GA1: 'C17' },
  terrainOffsetM: -1.5,
})
/** DEP1 and ARR1 are MD11s resting at 16.44 ft, over 16 ft, each first seen by VATSIM. */
const TALL: ScenarioOptions = { ...BASE, aircraftTypes: { DEP1: 'MD11', ARR1: 'MD11' }, restingHeightsFt: { MD11: 16.44 } }
const tallVatsimFirst: ScenarioResult = await runScenario(TALL)
/** As `TALL`, each first seen by vNAS, as the live MD11s were: DEP1 teaches the type on its pushback. */
const tall: ScenarioResult = await runScenario({ ...TALL, vnasFirst: true })
/** DEP1's own resting height at the end of `tall` (metres), its type not consulted. */
const tallDepOwnRest = (await import('@/utils/aircraft/restingHeight')).restingHeightFor('DEP1', null)

describe('an MD11 resting at 16.44 ft (TC3D-395)', () => {
  it(`its arrival enters contact within ${LEARNED_TOUCHDOWN_LAG_MAX_S} s of its reported touchdown`, () => {
    const lag = touchdownLag(tall)
    expect(Math.abs(lag), `contact ${lag.toFixed(2)} s after the reported touchdown`).toBeLessThanOrEqual(
      LEARNED_TOUCHDOWN_LAG_MAX_S,
    )
  })

  it.each([
    ['first seen by vNAS on its pushback', () => tall],
    ['first seen by VATSIM at the gate', () => tallVatsimFirst],
  ])('%s, it stays in contact while taxiing', (_name, result) => {
    const taxi = frames(result(), 'DEP1').filter((r) => TAXI_SEGMENTS.includes(r.truth.segment) && r.gs > 5)
    expect(taxi.length).toBeGreaterThan(1000)
    expect(taxi.filter((r) => r.inContact !== true).length, 'taxi frames out of contact').toBe(0)
  })

  it('parked, it learns its own resting height and is in contact', () => {
    expect((tallDepOwnRest ?? Number.NaN) / 0.3048, 'its own resting height (ft)').toBeCloseTo(16.44, 6)
    const parked = vnasFrames(tall, 'DEP1').filter((r) => r.truth.segment === 'lined_up' && r.truth.gs === 0)
    expect(parked.length).toBeGreaterThan(300)
    expect(parked.filter((r) => r.inContact !== true).length, 'parked frames out of contact').toBe(0)
  })
})

// The fast ease, HEIGHT_TRANSITION_LERP_FACTOR a frame, is done in about 15 frames; the 1 s smoothstep is 22% in here
const FAST_EASE_DONE_S = 0.3
const LOW_TERRAIN_GROUND_M = -1.5 + CLAMPED_GROUND_M

const CONFIRMED_EASE_TITLE =
  `an arrival whose own samples confirm its type's resting height eases onto the drawn runway within ` +
  `${FAST_EASE_DONE_S} s of contact, as one with its own does`

it(CONFIRMED_EASE_TITLE, () => {
  const recs = frames(learnedLowTerrain, 'ARR1')
  const entry = recs.findIndex((r) => r.inContact === true)
  expect(entry, 'a frame in contact').toBeGreaterThan(0)
  const contactAt = recs[entry].frameTime
  const leave = recs.findIndex((r, i) => i > entry && r.inContact !== true)
  const settled = recs
    .slice(entry, leave < 0 ? recs.length : leave)
    .filter((r) => r.frameTime >= contactAt + FAST_EASE_DONE_S)
  expect(settled.length).toBeGreaterThan(100)
  const worst = settled.reduce((m, r) => Math.max(m, Math.abs(r.agl - LOW_TERRAIN_GROUND_M)), 0)
  expect(worst, `drawn ${worst.toFixed(3)} m off the drawn runway`).toBeLessThanOrEqual(EASED_ERR_MAX_M)
})
