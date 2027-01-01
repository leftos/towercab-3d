// @vitest-environment node
/** Plays the flights `lateFeed` and `levelPass`. */
import { expect, it, vi } from 'vitest'
import { buildFlights, type Flight, type FrameRecord, runScenario, type ScenarioResult } from './harness'
import {
  AIRBORNE_CHECK_MIN_AGL_M,
  B77L_REST_M,
  BASE,
  DRAWN_HEIGHT_DIFF_MAX_M,
  FT,
  LOW_PASS_CHECK_MAX_AGL_M,
  LOW_PASS_FT,
  frames,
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

// DEP1's vNAS feed starts this far into its takeoff roll, past every sample under 5 kt (taxi start, line-up stop)
const LATE_FEED_ROLL_S = 3
const LEVEL_PASS = { ft: 18, seconds: 8 }

const dep = buildFlights(LOW_PASS_FT).flights.find((f) => f.callsign === 'DEP1') as Flight

// The scenarios run at the top level, where collection has no timeout (tests/setup/hookBudget.ts).
/** DEP1, the only B77L, is first seen by vNAS on its takeoff roll, so its type is never learned. */
const lateFeed: ScenarioResult = await runScenario({
  ...BASE,
  aircraftTypes: { DEP1: 'B77L', ARR1: 'A320', GA1: 'C17' },
  vnasFromS: { DEP1: dep.offset + dep.events.takeoff_roll + LATE_FEED_ROLL_S },
})
/** GA1, an A320 reading 0 ft at rest whose type nothing teaches, holds a level pass at 18 ft before going around. */
const levelPass: ScenarioResult = await runScenario({
  ...BASE,
  aircraftTypes: { DEP1: 'B77L', ARR1: 'B77L', GA1: 'A320' },
  restingByCallsignFt: { GA1: 0 },
  levelPass: LEVEL_PASS,
})

it(`an unlearned A320 on a level pass at ${LEVEL_PASS.ft} ft never enters contact`, () => {
  const low = frames(levelPass, 'GA1').filter((r) => r.truth.agl < LOW_PASS_CHECK_MAX_AGL_M)
  expect(low.filter((r) => r.truth.segment === 'level_pass').length, 'level-pass frames').toBeGreaterThan(400)
  expect(low.filter((r) => r.inContact === true).length, 'low-pass frames in contact').toBe(0)
})

const LIFTOFF_EXIT_LAG_MAX_S = 1.1

it(`an unlearned B77L first seen by vNAS on its takeoff roll leaves contact by lane B within ${LIFTOFF_EXIT_LAG_MAX_S} s of liftoff`, () => {
  const recs = frames(lateFeed, 'DEP1')
  const airborne = recs.filter((r) => r.truth.agl > AIRBORNE_CHECK_MIN_AGL_M && r.inContact === false)
  expect(airborne.length).toBeGreaterThan(1000)
  const learnedOff = airborne.reduce((m, r) => Math.max(m, Math.abs(r.reportedAgl - r.agl)), 0)
  expect(learnedOff, 'drawn at its reported height, so its type is not learned').toBeLessThanOrEqual(
    DRAWN_HEIGHT_DIFF_MAX_M,
  )
  const liftoff = lateFeed.flights.find((f) => f.callsign === 'DEP1')?.events.initial_climb ?? Number.NaN
  expect(recs.find((r) => r.tLocal >= liftoff)?.inContact, 'in contact at liftoff').toBe(true)
  const leave = recs.find((r) => r.tLocal >= liftoff && r.inContact === false)
  expect(leave, 'a frame out of contact after liftoff').toBeDefined()
  const lag = (leave?.tLocal ?? Number.NaN) - liftoff
  expect(lag, `contact left ${lag.toFixed(2)} s after liftoff`).toBeLessThanOrEqual(LIFTOFF_EXIT_LAG_MAX_S)
})

// Out of contact, the full provisional resting height is taken off the drawn height up to this raw height
// (DROP_CONTACT_EXIT_HEIGHT_METERS), fading to none at the raw height it is dropped above (100 ft)
const PROVISIONAL_REST_DROP_M = 25 * FT
const PROVISIONAL_REST_FADE_TOP_M = 100 * FT
// The flying offset the drawn height carries near the ground (GROUND_AIRCRAFT_TERRAIN_OFFSET)
const FLYING_OFFSET_MAX_M = 0.1
// The 1 s contact-change smoothstep from the clamped ground adds at most 1.5 x 17 ms / 1 s of its gap to the target
// (under 5 m on this climb-out) to one frame's step: 0.13 m
const EXIT_EASE_STEP_MAX_M = 0.15

it('an unlearned B77L climbing out by lane B rises no faster than its climb plus the fade, and is drawn at its raw height above 100 ft', () => {
  const recs = frames(lateFeed, 'DEP1')
  const liftoff = lateFeed.flights.find((f) => f.callsign === 'DEP1')?.events.initial_climb ?? Number.NaN
  const leave = recs.findIndex((r) => r.tLocal >= liftoff && r.inContact === false)
  expect(leave, 'a frame out of contact after liftoff').toBeGreaterThan(0)
  const rawOf = (r: FrameRecord) => r.truth.agl + B77L_REST_M
  const top = recs.findIndex((r, i) => i >= leave && rawOf(r) > PROVISIONAL_REST_FADE_TOP_M)
  expect(top, 'a frame above 100 ft raw').toBeGreaterThan(leave)
  // Drawn height is the raw height less 13.6 ft x the fade, so it climbs (1 + 13.6 ft / 75 ft) times as fast as raw
  const fadeSlope = 1 + B77L_REST_M / (PROVISIONAL_REST_FADE_TOP_M - PROVISIONAL_REST_DROP_M)
  let worst = Number.NEGATIVE_INFINITY
  for (let i = leave + 1; i <= top; i++) {
    const allowed = Math.max(0, rawOf(recs[i]) - rawOf(recs[i - 1])) * fadeSlope + EXIT_EASE_STEP_MAX_M
    worst = Math.max(worst, recs[i].agl - recs[i - 1].agl - allowed)
  }
  expect(worst, `a frame rose ${worst.toFixed(3)} m past its climb and the fade`).toBeLessThanOrEqual(0)
  const above = recs.slice(top).filter((r) => r.inContact === false && r.truth.agl < AIRBORNE_CHECK_MIN_AGL_M * 3)
  expect(above.length, 'frames above 100 ft raw').toBeGreaterThan(30)
  // The shown altitude adds back what is taken off the drawn height, so the two agree once nothing is taken off
  const off = above.reduce((m, r) => Math.max(m, Math.abs(r.agl - r.reportedAgl)), 0)
  expect(off, `drawn ${off.toFixed(3)} m under its raw height above 100 ft`).toBeLessThanOrEqual(DRAWN_HEIGHT_DIFF_MAX_M)
})

it('an unlearned B77L leaving contact by lane B is drawn its provisional resting height lower, not lifted by it', () => {
  const recs = frames(lateFeed, 'DEP1')
  const liftoff = lateFeed.flights.find((f) => f.callsign === 'DEP1')?.events.initial_climb ?? Number.NaN
  const leave = recs.findIndex((r) => r.tLocal >= liftoff && r.inContact === false)
  expect(leave, 'a frame out of contact after liftoff').toBeGreaterThan(0)
  // vNAS reports the truth's height plus the type's 13.6 ft; the roll read 13.6 ft, the provisional resting height
  const rawOf = (r: FrameRecord) => r.truth.agl + B77L_REST_M
  const end = recs.findIndex((r, i) => i >= leave && rawOf(r) > PROVISIONAL_REST_DROP_M)
  const out = recs.slice(leave, end < 0 ? recs.length : end)
  expect(out.length, 'frames out of contact below the drop height').toBeGreaterThan(5)
  // The exit eases up toward the raw height less the provisional resting height, the truth's height
  const worst = out.reduce((m, r) => Math.max(m, r.agl - r.truth.agl), Number.NEGATIVE_INFINITY)
  expect(worst, `drawn ${worst.toFixed(3)} m over the reported height less 13.6 ft`).toBeLessThanOrEqual(
    FLYING_OFFSET_MAX_M + DRAWN_HEIGHT_DIFF_MAX_M,
  )
})
