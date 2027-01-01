// @vitest-environment node
/** Helicopters standing, hovering, landing and taxiing, beside other types, in replay and from few samples. */
import { describe, expect, it, vi } from 'vitest'
import {
  type Aircraft,
  between,
  bobbing,
  CALLSIGN,
  changes,
  CLIMB_S,
  climbTo40,
  descendTo,
  EASE_MS,
  ENTER_FT,
  expectContact,
  expectDrawn,
  expectLeavesOnce,
  expectNoJump,
  fly,
  flyOne,
  type Frame,
  from,
  HEIGHT_TOLERANCE_FT,
  hover40,
  HOVERS_S,
  LANDED_S,
  LEAVE_FT,
  type Leg,
  oneSample,
  overRest,
  parked,
  PARKED_S,
  REST_FT,
  scrub,
  SLOPE_FT,
} from './helicopterRig'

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
/** 5 to 10 ft, moving 1 ft from one sample to the next */
const lowHover: Leg = { n: 20, ft: (i) => 7.5 + 2 * Math.sin(i / 3) + (i % 2 === 0 ? -0.5 : 0.5) }

const h1 = await flyOne({ legs: [{ n: 1, ft: REST_FT }] })
const h2 = await flyOne({ legs: [{ n: 20, ft: REST_FT }] })
const h3 = await flyOne({ legs: [{ n: 20, ft: (i) => (i % 2 === 0 ? 3 : 3.4) }] })
const flight4 = await fly([{ legs: hover40 }])
const h4 = flight4.frames.get(CALLSIGN) ?? []
// Drawn before the next scenario loads another loop: parked and lifting to the 40 ft hover, back to the parked part and
// through the liftoff again, then back and straight to the hover
const REPLAY_PASS: [number, number] = [5, 25]
const [firstPass, secondPass, parkedAgain, hoverAgain] = scrub(flight4.app, [
  REPLAY_PASS,
  REPLAY_PASS,
  [5, 8],
  [20, 25],
])
// Restarted before a resting height is confirmed, then forward past every sample that confirms one and the liftoff
const [, beforeRest, pastUnread] = scrub(flight4.app, [
  [20, 21],
  [1, 3],
  [20, 25],
])
const h5 = await flyOne({ legs: hover40, altitudeErrorFt: 23 })
const h6 = await flyOne({ legs: hover40, altitudeErrorFt: -10 })
const h7 = await flyOne({ legs: [{ n: 15, ft: 40 }] })
const h8 = await flyOne({ legs: [parked, lowHover] })
const h9 = await flyOne({ legs: [parked, { n: 20, ft: (i) => (i % 2 === 0 ? 9 : 9.1) }] })
const h10 = await flyOne({ legs: [parked, { n: 20, ft: (i) => (i % 2 === 0 ? 4.85 : 5.15) }] })
const h11 = await flyOne({ legs: [{ n: 20, ft: bobbing(8) }] })
const h12 = await flyOne({ legs: [{ n: 20, ft: 8 }] })
const h13 = await flyOne({ legs: [parked, climbTo40, { n: 5, ft: 40 }, descendTo(REST_FT), { n: 12, ft: REST_FT }] })
const h14 = await flyOne({ legs: [{ n: 5, ft: 40 }, descendTo(REST_FT), { n: 12, ft: REST_FT }] })
const h15 = await flyOne({
  legs: [parked, { n: 10, ft: bobbing(8) }, { n: 3, ft: (i) => [3.4, 3.1, 3][i] }, { n: 12, ft: REST_FT }],
})

const h16 = await flyOne({ legs: [parked, climbTo40, { n: 5, ft: 40 }, descendTo(SLOPE_FT), { n: 12, ft: SLOPE_FT }] })
const h17 = await flyOne({ legs: [{ n: 60, kt: 10, ft: bobbing(8) }] })
const h18 = await flyOne({ legs: [{ n: 20, kt: 12, ft: REST_FT }] })
const TAXI_S = 20
const h19 = await flyOne({
  legs: [
    { n: TAXI_S, kt: 10, ft: bobbing(8) },
    { n: 10, ft: bobbing(8) },
    { n: 3, ft: (i) => 6.5 - 1.5 * i },
    { n: 12, ft: REST_FT },
  ],
})
const uhel4 = await flyOne({ type: 'UHEL', legs: hover40 })
const flightUhel8 = await fly([{ type: 'UHEL', legs: [parked, lowHover] }])
const uhel8 = flightUhel8.frames.get(CALLSIGN) ?? []
const GYRO_LIFTS_S = PARKED_S + 6
const GYRO_LEVEL_S = GYRO_LIFTS_S + 10
const h21 = await flyOne({
  type: 'GYRO',
  legs: [
    parked,
    { n: 6, kt: 25, ft: REST_FT },
    { n: 10, kt: 25, ft: (i) => REST_FT + 4 * (i + 1) },
    { n: 10, kt: 20, ft: (i) => 43 - 4 * (i + 1) },
    { n: 12, kt: 20, ft: REST_FT },
  ],
})
const h22 = await flyOne({ type: 'UNKN', legs: [{ n: 15, ft: 40 }] })
const NAMED_S = HOVERS_S + 8
const h23 = await flyOne({
  type: 'UNKN',
  legs: [parked, climbTo40, { n: 8, ft: 40 }, { n: 12, ft: 40, type: 'R22' }],
})
const h24 = await flyOne({ source: 'vatsim', periodS: 15, altitudeErrorFt: 25, legs: [{ n: 4, ft: 0 }] })
const fixedStanding = await flyOne({ type: 'B738', legs: [{ n: 15, ft: 8.1 }] })
const fixedHigh = await flyOne({ type: 'B738', legs: [{ n: 15, ft: 40 }] })
const pair = (
  await fly([
    { callsign: 'STAND1', legs: [{ n: 25, ft: REST_FT }] },
    { callsign: 'HOVER1', legs: [{ n: 25, ft: 40 }] },
  ])
).frames

const SILENCE_S = 300

/** After one parked sample and a silence, up to 40 ft in 5 s */
const lateClimb: Leg = { ...climbTo40, afterS: SILENCE_S }
const nearNine = (i: number) => (i % 2 === 0 ? 9 : 9.1)
const lateHover: Leg = { n: 20, ft: nearNine, afterS: SILENCE_S }
const g1 = await flyOne({ legs: [oneSample, lateHover] })
const G2_LANDED_S = SILENCE_S + 19 + 3
const flightG2 = await fly([
  { legs: [oneSample, lateHover, { n: 2, ft: (i) => 7 - 2 * i }, { n: 12, ft: REST_FT }, { n: 6, ft: bobbing(8) }] },
])
const g2 = flightG2.frames.get(CALLSIGN) ?? []
const G3_LANDED_S = LANDED_S(SILENCE_S + CLIMB_S, SLOPE_FT)
const g3 = await flyOne({ legs: [oneSample, lateClimb, descendTo(SLOPE_FT), { n: 12, ft: SLOPE_FT }] })
const g4 = await flyOne({ legs: [oneSample, lateClimb, descendTo(12), { n: 20, ft: 12 }] })
const G4_STEADY_S = LANDED_S(SILENCE_S + CLIMB_S, 12)
const g5 = await flyOne({
  legs: [{ n: 5, ft: 40 }, descendTo(9), { n: 6, ft: 9 }, { n: 4, ft: (i) => 7.5 - 1.5 * i }, { n: 12, ft: REST_FT }],
})
const g6 = await flyOne({
  legs: [
    { n: 1, ft: 10 },
    { n: 41, ft: 15.5 },
  ],
})
const g7 = await flyOne({
  type: 'GYRO',
  legs: [oneSample, { n: 4, kt: 25, ft: REST_FT }, { n: 10, kt: 25, ft: (i) => REST_FT + 4 * (i + 1) }],
})
const SILENT_TAIL_S = 15
/** First seen at 40 ft, a landing whose last n samples stand, then silence */
const silentLanding = (n: number): Aircraft => ({
  tailS: SILENT_TAIL_S,
  legs: [{ n: 5, ft: 40 }, descendTo(REST_FT), ...(n > 1 ? [{ n: n - 1, ft: REST_FT }] : [])],
})
const s1 = await flyOne(silentLanding(1))
const s2 = await flyOne(silentLanding(3))
const s3 = await flyOne({ tailS: SILENT_TAIL_S, legs: [...hover40.slice(0, 2), { n: 5, ft: 40 }, descendTo(SLOPE_FT)] })
const s4 = await flyOne({ legs: [parked, { n: 10, ft: bobbing(9) }, { n: 10, ft: bobbing(9), afterS: 4 }] })

describe('parked', () => {
  it('H1: one sample and then silence is on the ground from the first frame', () => {
    expectContact(h1, true, 'throughout')
    expectDrawn(h1, 0, 'throughout')
  })

  it('H2: 20 samples at one height never change contact or height', () => {
    expectContact(h2, true, 'throughout')
    expectDrawn(h2, 0, 'throughout')
  })

  it('H3: a height alternating between 3.0 and 3.4 ft stays in contact', () => {
    expectContact(h3, true, 'throughout')
    expectDrawn(h3, 0, 'throughout')
  })
})

describe('hovering', () => {
  it('H4: a climb from the stand leaves contact once and the 40 ft hover is drawn at 37 ft', () => {
    expectLeavesOnce(h4, 'the climb')
    expectDrawn(from(h4, HOVERS_S + 1), 37, 'the hover')
  })

  it.each([
    ['H5', '23 ft too high', h5],
    ['H6', '10 ft too low', h6],
  ])('%s: a reported altitude %s does not move the drawn height', (_row, _what, frames) => {
    expectLeavesOnce(frames, 'the climb')
    expectDrawn(from(frames, HOVERS_S + 1), 37, 'the hover')
    const off = frames.filter((f, i) => Math.abs(f.drawnFt - h4[i].drawnFt) > 0.05)
    expect(off.slice(0, 1), "frames off the true altitude's").toEqual([])
  })

  it('H7: first seen at 40 ft is out of contact and at 40 ft from the first frame', () => {
    expectContact(h7, false, 'throughout')
    expectDrawn(h7, 40, 'throughout')
  })

  it('H8: a 5 to 10 ft hover after parking leaves contact once and follows the height', () => {
    expectLeavesOnce(h8, 'the liftoff')
    expectDrawn(from(h8, PARKED_S + 2), overRest, 'the hover')
    expectNoJump(h8, 8)
  })

  it('H9: a hover steady to 0.1 ft at 9 ft after parking stays out of contact', () => {
    expectLeavesOnce(h9, 'the liftoff')
    expectDrawn(from(h9, PARKED_S + 2), overRest, 'the hover')
  })

  it('H10: a hover at 2 ft skid height after parking stays out of contact', () => {
    expectLeavesOnce(h10, 'the liftoff')
    expectDrawn(from(h10, PARKED_S + 2), overRest, 'the hover')
  })

  it('H11: first seen hovering at 8 ft leaves the ground within 5 s, eases up and stays out', () => {
    expect(h11[0].inContact).toBe(true)
    expect(Math.abs(h11[0].drawnFt)).toBeLessThanOrEqual(HEIGHT_TOLERANCE_FT)
    const changed = changes(h11)
    expect(changed.length).toBe(1)
    expect(changed[0].ms).toBeLessThanOrEqual(5000)
    expectDrawn(
      h11.filter((f) => f.ms > changed[0].ms + EASE_MS),
      (f) => f.ft ?? Number.NaN,
      'after the ease',
    )
    expectNoJump(h11, 9)
  })

  it('H12: first seen at a perfectly steady 8 ft is taken as parked', () => {
    expectContact(h12, true, 'throughout')
    expectDrawn(h12, 0, 'throughout')
  })
})

describe('landing', () => {
  it('H13: a vertical landing enters contact once, below half a foot over its resting height', () => {
    const changed = changes(h13)
    expect(changed.map((f) => f.inContact)).toEqual([false, true])
    expect(changed[1].ft).toBeLessThan(ENTER_FT)
    expectDrawn(
      h13.filter((f) => f.ms > changed[1].ms + EASE_MS),
      0,
      'landed',
    )
    expectNoJump(h13, 13)
  })

  it('H14: a vertical landing first seen in the air enters contact within 6 s of the last height change', () => {
    const changed = changes(h14)
    expect(changed.map((f) => f.inContact)).toEqual([true])
    expect(changed[0].ms).toBeLessThanOrEqual((LANDED_S(5, REST_FT) + 6) * 1000)
    expectDrawn(
      h14.filter((f) => f.ms > changed[0].ms + EASE_MS),
      0,
      'landed',
    )
    expectNoJump(h14, REST_FT)
  })

  it('H15: a skid landing that settles enters contact once and never leaves', () => {
    expect(changes(h15).map((f) => f.inContact)).toEqual([false, true])
  })

  it('H16: a landing on a slope, 1.2 ft over the resting height, is in contact within 6 s', () => {
    const changed = changes(h16)
    expect(changed.map((f) => f.inContact)).toEqual([false, true])
    const landedS = LANDED_S(HOVERS_S + 5, SLOPE_FT)
    expect(changed[1].ms).toBeLessThanOrEqual((landedS + 6) * 1000)
    expectDrawn(
      h16.filter((f) => f.ms > changed[1].ms + EASE_MS),
      0,
      'landed',
    )
  })
})

describe('taxiing', () => {
  it('H17: a hover taxi at 8 ft and 10 kt is out of contact for its 60 s', () => {
    expectContact(h17, false, 'throughout')
    expectDrawn(h17, (f) => f.ft ?? Number.NaN, 'throughout')
  })

  it('H18: a wheeled taxi first seen moving is in contact within 6 s and stays in', () => {
    expect(changes(h18).length).toBeLessThanOrEqual(1)
    expectContact(from(h18, 6), true, 'from 6 s')
    expectDrawn(from(h18, 7), 0, 'from 7 s')
  })

  it('H19: a hover taxi that slows to a hover is out until it lands, and enters contact once', () => {
    expectContact(between(h19, 0, TAXI_S + 10), false, 'before the landing')
    expect(changes(h19).map((f) => f.inContact)).toEqual([true])
  })
})

describe('other types', () => {
  it('H20: a UHEL is drawn as the listed types, in a 40 ft and in a low hover', () => {
    expectLeavesOnce(uhel4, 'the climb')
    expectDrawn(from(uhel4, HOVERS_S + 1), 37, 'the 40 ft hover')
    expectLeavesOnce(uhel8, 'the liftoff')
    expectDrawn(from(uhel8, PARKED_S + 2), overRest, 'the low hover')
  })

  it('H21: a GYRO leaves contact at its liftoff and enters it at its landing, with no hold', () => {
    const changed = changes(h21)
    expect(changed.map((f) => f.inContact)).toEqual([false, true])
    expect(changed[0].ft).toBeGreaterThan(LEAVE_FT)
    expect(changed[0].ms).toBeLessThan((GYRO_LIFTS_S + 1) * 1000)
    expect(changed[1].ft).toBeLessThan(ENTER_FT)
    expect(changed[1].ms).toBeGreaterThan(GYRO_LEVEL_S * 1000)
  })

  it('H22: an aircraft of no named type at 40 ft and 0 kt is drawn on the ground', () => {
    expectDrawn(from(h22, 1), 0, 'throughout')
  })

  it("H23: a helicopter's type arriving in its hover lifts it from the ground over 1 s", () => {
    const first = h23.findIndex((f) => f.ms > HOVERS_S * 1000 && f.drawnFt > HEIGHT_TOLERANCE_FT)
    expect(first).toBeGreaterThan(0)
    // The type comes with a sample display time has not reached yet
    expect(h23[first].ms).toBeGreaterThan((NAMED_S - 3) * 1000)
    expect(h23[first].inContact).toBe(false)
    expectDrawn(
      h23.filter((f) => f.ms > h23[first].ms + EASE_MS),
      37,
      'after the ease',
    )
    expectNoJump(from(h23, HOVERS_S), 37)
  })

  it('H24: a parked helicopter without a height above ground, its altitude 25 ft high, is on the ground', () => {
    expectDrawn(from(h24, 1), 0, 'throughout')
  })

  it('H26: a fixed-wing aircraft under 5 kt is drawn on the ground at any height', () => {
    expectDrawn(from(fixedStanding, 1), 0, 'standing')
    expectDrawn(from(fixedHigh, 1), 0, 'at 40 ft')
  })
})

describe('replay', () => {
  it('a scrub back from the hover to the parked part and forward again draws the same heights', () => {
    expect(secondPass.length).toBeGreaterThan(1000)
    expect(secondPass.length).toBe(firstPass.length)
    const off = secondPass.filter(
      (f, i) => f.inContact !== firstPass[i].inContact || Math.abs(f.drawnFt - firstPass[i].drawnFt) > 0.01,
    )
    expect(off.slice(0, 1), 'frames off the first pass').toEqual([])
    expectLeavesOnce(secondPass, 'the climb')
    expectDrawn(parkedAgain, 0, 'the parked part')
    expectDrawn(hoverAgain, 37, 'the hover')
  })
})

describe('what a hovering type teaches', () => {
  it('a parked and a hovering helicopter of one type do not teach each other', () => {
    expectContact(pair.get('STAND1') ?? [], true, 'the parked one')
    expectDrawn(pair.get('STAND1') ?? [], 0, 'the parked one')
    expectContact(pair.get('HOVER1') ?? [], false, 'the hovering one')
    expectDrawn(pair.get('HOVER1') ?? [], 40, 'the hovering one')
  })

  it("no resting height reaches the type's table", () => {
    expect(flight4.app.rest.restingHeightFor('OTHER1', 'R22')).toBeNull()
    expect(flightUhel8.app.rest.restingHeightFor('OTHER1', 'UHEL')).toBeNull()
  })
})

/** The one entry into contact, no later than a scenario second, and on the ground after its ease. */
function expectEntersBy(frames: Frame[], atS: number, before: (boolean | null)[]): void {
  const changed = changes(frames)
  expect(changed.map((f) => f.inContact)).toEqual([...before, true])
  const { ms } = changed[changed.length - 1]
  expect(ms).toBeLessThanOrEqual(atS * 1000)
  expectDrawn(
    frames.filter((f) => f.ms > ms + EASE_MS),
    0,
    'landed',
  )
}

describe('a resting height from few samples', () => {
  it('G1: one parked sample, a silence of 300 s, then a steady hover at 9 ft leaves contact once', () => {
    expectLeavesOnce(g1, 'the liftoff')
    expectDrawn(from(g1, SILENCE_S + 1), 9, 'the hover')
  })

  it('G2: the landing after it enters contact once and shows the resting height', () => {
    expectContact(between(g2, SILENCE_S, G2_LANDED_S - 1), false, 'the hover before it')
    // Its last sample on the ground is 11 s after its first
    const landing = between(g2, 0, G2_LANDED_S + 11)
    expect(changes(landing).map((f) => f.inContact)).toEqual([false, true])
    expect(changes(landing)[1].ms).toBeLessThanOrEqual((G2_LANDED_S + 6) * 1000)
    // The next hover is drawn over the resting height the landing confirmed
    expectDrawn(from(g2, G2_LANDED_S + 14), overRest, 'the next hover')
  })

  it('G3: a flight after one parked sample that lands on a slope is in contact within 6 s', () => {
    expectEntersBy(g3, G3_LANDED_S + 6, [false])
  })

  it('G4: a flight after one parked sample that hovers steady at 12 ft for 20 s stays out', () => {
    expectLeavesOnce(g4, 'the liftoff')
    expectDrawn(from(g4, G4_STEADY_S), 12, 'the hover')
  })

  it('G5: first seen in the air, a steady 9 ft is taken as the ground and followed down to the real one', () => {
    expect(changes(g5).map((f) => f.inContact)).toEqual([true])
    expectDrawn(from(g5, LANDED_S(5, 9) + 12), 0, 'landed')
  })

  it('G6: 10 ft on the first sample and 15.5 ft after it is in contact once 30 s steady', () => {
    const changed = changes(g6)
    expect(changed.map((f) => f.inContact)).toEqual([false, true])
    expect(changed[1].ms).toBeGreaterThan(30_000)
    expect(changed[1].ms).toBeLessThanOrEqual(32_000)
  })

  it('G7: a gyrocopter that rolls after one parked sample is in contact until it lifts off', () => {
    expectLeavesOnce(g7, 'the liftoff')
    expect(changes(g7)[0].ms).toBeGreaterThan(4000)
  })
})

describe('landing and then silence', () => {
  it.each([
    ['S1', 1, s1],
    ['S2', 3, s2],
  ])('%s: %i samples on the ground and then silence is in contact within 6 s', (_row, _n, frames) => {
    expectEntersBy(frames, LANDED_S(5, REST_FT) + 6, [])
  })

  it('S3: one sample on a pad 1.2 ft over the resting height and then silence is in contact within 6 s', () => {
    expectEntersBy(s3, LANDED_S(HOVERS_S + 5, SLOPE_FT) + 6, [false])
  })

  it('S4: a hover that is silent for 4 s and moves again stays out of contact', () => {
    expectLeavesOnce(s4, 'the liftoff')
  })
})

it('a forward seek past unread samples draws the hover over the resting height they confirm', () => {
  expectDrawn(beforeRest, 0, 'before the seek')
  expectContact(pastUnread, false, 'after it')
  expectDrawn(pastUnread, 37, 'after it')
})
