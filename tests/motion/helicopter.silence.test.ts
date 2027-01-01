// @vitest-environment node
/** Helicopters through a silence in the samples and through display time that moves. */
import { describe, expect, it, vi } from 'vitest'
import {
  type Aircraft,
  between,
  bobbing,
  CALLSIGN,
  changes,
  climbTo40,
  descendTo,
  ENTER_FT,
  entries,
  expectChangeAt,
  expectContact,
  expectDrawn,
  expectLeavesOnce,
  fly,
  flyOne,
  type Frame,
  from,
  hover40,
  HOVERS_S,
  LANDED_S,
  type Leg,
  MPS_PER_KT,
  oneSample,
  overRest,
  ownHeight,
  parked,
  PARKED_S,
  REST_FT,
  scrub,
  settled,
  SLOPE_FT,
  STILL_NINE,
  STILL_NINE_S,
  upTo40,
  vatsimEvery15,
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
// Silence, and the sample that ends it
const l1 = await flyOne({
  startS: 1,
  // The 9 ft hover, still through the tail, ends under 30 s long
  tailS: 15,
  reports: vatsimEvery15(0, 45, REST_FT),
  legs: [oneSample, { n: 12, ft: 9, afterS: 59 }],
})
const L_REPORTS = vatsimEvery15(5.5, 65.5, REST_FT)
const parkedThen = (silenceS: number, ft: number): Aircraft => ({
  reports: L_REPORTS.filter((r) => r.t < PARKED_S + silenceS - 1),
  legs: [parked, { n: 8, ft, afterS: silenceS }],
})
const l2: [number, Frame[]][] = []
for (const silenceS of [5, 20, 60]) l2.push([silenceS, await flyOne(parkedThen(silenceS, 3.3))])
const l3In = await flyOne(parkedThen(60, 4.4))
const l3Low = await flyOne(parkedThen(60, 4.6))
const l3High = await flyOne(parkedThen(60, 9))
/** First seen at 40 ft, down onto the ground, one sample there, silence, then more samples */
const landThen = (silenceS: number, leg: Leg): Aircraft => ({
  legs: [{ n: 5, ft: 40 }, descendTo(REST_FT), { ...leg, afterS: silenceS }],
})
const flightL4 = await fly([landThen(25, { n: 12, ft: 3.3 })])
const l4: [number, Frame[]][] = [[25, flightL4.frames.get(CALLSIGN) ?? []]]
const SILENT_LANDED_S = LANDED_S(5, REST_FT)
// Into the silence, before the landing, past the end, and into the silence's first seconds
const scrubL4 = scrub(flightL4.app, [
  [0, 63],
  [35, 40],
  [12, 15],
  [55, 60],
  [26, 27],
])
l4.push([100, await flyOne(landThen(100, { n: 12, ft: 3.3 }))])
const l5 = await flyOne(landThen(25, { n: 12, ft: bobbing(9) }))
/** One parked sample, up to a steady 12 ft for 3 samples, silence, then steady at another height */
const L_STEADY_S = 3
const steadyTwelveThen = (silenceS: number, ft: number, n: number): Aircraft => ({
  reports: vatsimEvery15(10.5, silenceS, 12),
  legs: [oneSample, { n: 2, ft: (i) => 6 + 3 * i }, { n: 3, ft: 12 }, { n, ft, afterS: silenceS }],
})
const l6 = await flyOne(steadyTwelveThen(20, 12.1, 3))
const l7 = await flyOne(steadyTwelveThen(40, 12.4, 8))
const l8 = await flyOne(steadyTwelveThen(40, 13, 8))

const stillNineThen = (ft: number): Aircraft => ({
  reports: vatsimEvery15(20.5, 65.5, 9),
  legs: [parked, STILL_NINE, { n: 8, ft, afterS: 60 }],
})
const flightL9 = await fly([stillNineThen(9.1)])
const l9: [number, Frame[]][] = [[9.1, flightL9.frames.get(CALLSIGN) ?? []]]
const scrubL9 = scrub(flightL9.app, [
  [0, 88],
  [50, 55],
  [3, 6],
  [82, 86],
  [20, 25],
])
l9.push([10, await flyOne(stillNineThen(10))])
const l10 = await flyOne(stillNineThen(REST_FT))
const l11 = await flyOne({
  reports: vatsimEvery15(10.5, 55.5, 40),
  legs: [
    { n: 8, ft: 40 },
    { n: 8, ft: bobbing(40), afterS: 60 },
  ],
})
const l12 = await flyOne({ tailS: 55, reports: vatsimEvery15(5.5, 50.5, 40), legs: [{ n: 1, ft: 40 }] })
const l13 = await flyOne({
  legs: [...hover40.slice(0, 2), { n: 5, ft: 40 }, descendTo(SLOPE_FT), { n: 8, ft: 4.3, afterS: 40 }],
})
const L14_FIRST_NINE_S = 5 + 15
const L14_BACK_S = L14_FIRST_NINE_S + 8
const l14 = await flyOne({
  legs: [
    { n: 5, ft: 40 },
    { n: 15, ft: (i) => 40 - 2 * (i + 1) },
    { n: 2, ft: 9 },
    { n: 10, ft: bobbing(9.3), afterS: 7 },
  ],
})

// A landing that still moves on its last sample, then silence
const RUN_ON_KT = 5
const runOnTo = (ft: number): Leg => ({ ...descendTo(ft), kt: RUN_ON_KT })
const runOnLanding: Leg[] = [{ n: 5, kt: RUN_ON_KT, ft: 40 }, runOnTo(REST_FT)]
const flightN1 = await fly([{ tailS: 55, legs: runOnLanding }])
const n1 = flightN1.frames.get(CALLSIGN) ?? []
const scrubN1 = scrub(flightN1.app, [
  [0, 75],
  [40, 44],
  [12, 15],
  [26, 27],
])
/** After a silence one sample where it stands, then moving off */
const movesOff = (silenceS: number, ft: number): Leg[] => [
  { n: 1, ft, afterS: silenceS },
  { n: 7, ft, kt: RUN_ON_KT },
]
const n2 = await flyOne({ legs: [...runOnLanding, ...movesOff(60, 3.1)] })

const n3 = await flyOne({ legs: [...upTo40, runOnTo(SLOPE_FT), ...movesOff(40, 4.3)] })
const n4 = await flyOne({ tailS: 20, legs: [...upTo40, runOnTo(REST_FT)] })
/** Up at half a foot a second to 9 ft, then hovering there */
const slowLift: Leg[] = [
  { n: 12, ft: (i) => REST_FT + 0.5 * (i + 1), afterS: 25 },
  { n: 12, ft: bobbing(9) },
]
const l15 = await flyOne({ legs: [...runOnLanding, ...slowLift] })
const N7_KT = 20
const N7_GAP_S = 6
const rollsOut = (ft: number): Aircraft => ({
  legs: [
    { n: 5, kt: N7_KT, ft: 40 },
    { ...descendTo(REST_FT), kt: N7_KT },
    { n: 1, ft, kt: 10 / N7_GAP_S / MPS_PER_KT, afterS: N7_GAP_S },
    { n: 7, ft },
  ],
})
const n7: [number, Frame[]][] = []
for (const ft of [REST_FT, 3.3]) n7.push([ft, await flyOne(rollsOut(ft))])
const N5_GAP_S = 8
const N5_LAST_S = 9
const n5 = await flyOne({
  legs: [
    { n: N5_LAST_S + 1, kt: 10, ft: bobbing(8) },
    { n: 15, kt: 10, ft: bobbing(8), afterS: N5_GAP_S },
  ],
})
const N6_LAST_S = PARKED_S + 9
const n6 = await flyOne({
  legs: [parked, { n: 10, kt: 10, ft: bobbing(8) }, { n: 10, kt: 10, ft: bobbing(8), afterS: 2 }],
})

// Display time moved
const BACK_1S = { fromS: 20, toS: Number.POSITIVE_INFINITY, byS: -1 }
const m1One = await flyOne({ clockStep: BACK_1S, tailS: 30, legs: [oneSample] })
const m1Parked = await flyOne({ clockStep: BACK_1S, legs: [{ n: 30, ft: REST_FT }] })
const m1Hover = await flyOne({ clockStep: BACK_1S, legs: [parked, { n: 20, ft: bobbing(9) }] })
// Over the age the store keeps a sample for, so the parked ones are gone
const M3_S = 6 * 60
const m3 = await flyOne({
  clockStep: { ...BACK_1S, fromS: M3_S },
  legs: [parked, climbTo40, { n: M3_S, ft: bobbing(40) }],
})
const M5_NAMED_S = PARKED_S + 3
const m5 = await flyOne({
  type: 'B738',
  clockStep: { fromS: M5_NAMED_S, toS: Number.POSITIVE_INFINITY, byS: -3600 },
  legs: [
    { n: PARKED_S, ft: 8.1 },
    { n: 3, ft: REST_FT, type: 'R22' },
    { n: 12, ft: REST_FT },
  ],
})

const M6_LIFTS_S = M5_NAMED_S + 10
const m6 = await flyOne({
  type: 'H60',
  clockStep: { fromS: M5_NAMED_S, toS: Number.POSITIVE_INFINITY, byS: -3600 },
  legs: [
    { n: PARKED_S, ft: REST_FT },
    { n: 3, ft: REST_FT, type: 'H47' },
    { n: 10, ft: REST_FT },
    { n: 60, ft: 9 },
  ],
})

describe('silence and the sample that ends it', () => {
  it('L1: one sample among VATSIM reports is on the ground until a hover ends the silence', () => {
    expectDrawn(
      l1.filter((f) => f.frameMs > 1100 && f.frameMs < 60_000),
      0,
      'the silence',
    )
    expect(entries(l1)).toEqual([false])
    expectDrawn(from(l1, 61), 9, 'the hover')
  })

  it.each(l2)('L2: parked, %i s of silence and then 3.3 ft stays on the ground', (_silenceS, frames) => {
    expectContact(frames, true, 'throughout')
    expectDrawn(frames, 0, 'throughout')
  })

  it('L3: the sample after the silence leaves contact only over 1.5 ft above the resting height', () => {
    expectContact(l3In, true, 'at 4.4 ft')
    expectLeavesOnce(l3Low, 'at 4.6 ft')
    expectDrawn(settled(l3Low), 1.6, 'at 4.6 ft')
    expectLeavesOnce(l3High, 'at 9 ft')
    expectChangeAt(changes(l3High)[0], PARKED_S + 58, PARKED_S + 59, 'at 9 ft')
    expectDrawn(settled(l3High), 6, 'at 9 ft')
  })

  it.each(l4)('L4: landed, %i s of silence and then 0.3 ft higher stays on the ground', (_silenceS, frames) => {
    expect(entries(frames)).toEqual([true])
    expectChangeAt(changes(frames)[0], SILENT_LANDED_S + 5, SILENT_LANDED_S + 5.1, 'the entry')
    expectDrawn(settled(frames), 0, 'landed')
  })

  it('L5: landed, silence and then a hover is drawn over the resting height the silence confirmed', () => {
    expect(entries(l5)).toEqual([true, false])
    expectDrawn(settled(l5), overRest, 'the hover')
  })

  it('L6: steady at 12 ft, 20 s of silence and then 12.1 ft stays out of contact', () => {
    expectLeavesOnce(l6, 'the liftoff')
    expectDrawn(settled(l6), ownHeight, 'the hover')
  })

  it('L7: steady at 12 ft through 40 s of silence is on the ground after 30 s and stays there at 12.4 ft', () => {
    expect(entries(l7)).toEqual([false, true])
    expectChangeAt(changes(l7)[1], L_STEADY_S + 30, L_STEADY_S + 30.1, 'the entry')
    expectDrawn(settled(l7), 0, 'at 12.4 ft')
  })

  it('L8: the same and then 13 ft leaves again, with no resting height', () => {
    expect(entries(l8)).toEqual([false, true, false])
    expectDrawn(settled(l8), 13, 'at 13 ft')
  })

  it.each(l9)('L9: a still hover through 60 s of silence and then at %f ft stays in the air', (ft, frames) => {
    expectLeavesOnce(frames, 'the liftoff')
    expectDrawn(between(frames, PARKED_S + 2, STILL_NINE_S + 59), 6, 'the silence')
    expectDrawn(from(frames, STILL_NINE_S + 60), ft - REST_FT, 'after it')
  })

  it('L10: a still hover that lands in a silence enters contact in its last second', () => {
    expect(entries(l10)).toEqual([false, true])
    const [, entry] = changes(l10)
    expectChangeAt(entry, STILL_NINE_S + 59, STILL_NINE_S + 60, 'the entry')
    expect(entry.ft).toBeLessThan(ENTER_FT)
    expectDrawn(between(l10, PARKED_S + 2, STILL_NINE_S + 59), 6, 'the silence')
  })

  it('L11: a still hover at 40 ft stays there through 60 s of silence', () => {
    expectContact(l11, false, 'throughout')
    expectDrawn(between(l11, 0, 65), 40, 'the silence')
    expectDrawn(from(l11, 68), ownHeight, 'after it')
  })

  it('L12: one sample at 40 ft among VATSIM reports stays there', () => {
    expectContact(l12, false, 'throughout')
    expectDrawn(l12, 40, 'throughout')
  })

  it('L13: a pad re-based in the silence stays the resting height after it', () => {
    expect(entries(l13)).toEqual([false, true])
    expectDrawn(settled(l13), 0, 'landed')
  })

  it('L14: a pause at 9 ft with no resting height known is on the ground until 5 s of samples show a hover', () => {
    expect(entries(l14)).toEqual([true, false])
    const [entry, exit] = changes(l14)
    expectChangeAt(entry, L14_FIRST_NINE_S + 5, L14_FIRST_NINE_S + 5.1, 'the entry')
    expectChangeAt(exit, L14_BACK_S + 4, L14_BACK_S + 6, 'the exit')
    expectDrawn(settled(l14), ownHeight, 'after it')
  })

  it('L15: a slow lift after a run-on landing and a silence keeps the resting height', () => {
    expect(entries(l15)).toEqual([true, false])
    expectDrawn(settled(l15), overRest, 'the hover')
  })
})

describe('a landing that rolls on and then silence', () => {
  it('N1: is in contact 5 s after its last sample and stays in', () => {
    expect(entries(n1)).toEqual([true])
    expectChangeAt(changes(n1)[0], SILENT_LANDED_S + 5, SILENT_LANDED_S + 5.1, 'the entry')
    expectDrawn(settled(n1), 0, 'landed')
  })

  it('N2: moving off after 60 s stays in contact', () => {
    expect(entries(n2)).toEqual([true])
    expectDrawn(settled(n2), 0, 'landed')
  })

  it('N3: on a pad 1.2 ft over the resting height is re-based and stays in contact moving off', () => {
    const landedS = LANDED_S(HOVERS_S + 5, SLOPE_FT)
    expect(entries(n3)).toEqual([false, true])
    expectChangeAt(changes(n3)[1], landedS + 5, landedS + 5.1, 'the entry')
    expectDrawn(settled(n3), 0, 'landed')
  })

  it('N4: at the resting height enters contact by its sample', () => {
    expect(entries(n4)).toEqual([false, true])
    expect(changes(n4)[1].ft).toBeLessThan(ENTER_FT)
  })

  it.each(n7)(
    'N7: one at 20 kt that rolls 10 m through 6 s of silence and stands at %f ft stays in contact',
    (_ft, frames) => {
      expect(entries(frames)).toEqual([true])
      expectChangeAt(changes(frames)[0], SILENT_LANDED_S + 5, SILENT_LANDED_S + 5.1, 'the entry')
      expectDrawn(settled(frames), 0, 'landed')
    },
  )

  it('N5: a hover taxi with no resting height known, 8 s without samples, is out again on the next one', () => {
    expect(entries(n5)).toEqual([true, false])
    const [entry, exit] = changes(n5)
    expectChangeAt(entry, N5_LAST_S + 5, N5_LAST_S + 5.1, 'the entry')
    expectChangeAt(exit, N5_LAST_S + 5.1, N5_LAST_S + N5_GAP_S + 1, 'the exit')
    expectDrawn(settled(n5), ownHeight, 'after it')
  })

  it('N6: a hover taxi over a known resting height stays out through 2 s without samples', () => {
    expectLeavesOnce(n6, 'the liftoff')
    expectDrawn(between(n6, PARKED_S + 2, N6_LAST_S), overRest, 'before the gap')
    expectDrawn(from(n6, N6_LAST_S + 3), overRest, 'after it')
  })
})

/** A replay's stretches after its first, which plays from the start, each draw what the first drew at those instants. */
function expectScrubs([played, ...seeks]: Frame[][]): void {
  const playedAt = new Map(played.map((f) => [f.frameMs, f]))
  seeks.forEach((frames, seek) => {
    expect(frames.length, 'frames of seek ' + seek).toBeGreaterThan(30)
    const off = frames.filter((f) => {
      const same = playedAt.get(f.frameMs)
      return !same || same.inContact !== f.inContact || !(Math.abs(same.drawnFt - f.drawnFt) <= 0.01)
    })
    expect(off.slice(0, 1), 'frames off in seek ' + seek).toEqual([])
  })
}

describe('display time that moves', () => {
  it('M1: the clock 1 s back changes no contact and no hover height', () => {
    expectContact(m1One, true, 'one sample')
    expectContact(m1Parked, true, 'parked')
    expectLeavesOnce(m1Hover, 'the hover')
    expectDrawn(settled(m1Hover), overRest, 'the hover')
  })

  it.each([
    ['L4', scrubL4, SILENT_LANDED_S + 6],
    ['L9', scrubL9, null],
    ['N1', scrubN1, SILENT_LANDED_S + 6],
  ])('M2: seeks in %s as a buffered replay draw what playing it does', (_row, stretches, landedS) => {
    expectScrubs(stretches)
    if (landedS === null) expectDrawn(stretches[1], 6, 'in the silence')
    else expectDrawn(from(stretches[0], landedS + 0.2), 0, 'landed')
  })

  // It comes down from where the frame before the seek drew it, since no height is there to restart the drawing on
  it.todo('M2: a seek to 30 s or more after the last sample of N1 is on the ground from its first frame')

  it('M3: the clock 1 s back in a flight whose parked samples are gone keeps the resting height', () => {
    expectLeavesOnce(m3, 'the liftoff')
    expectDrawn(from(m3, M3_S - 60), overRest, 'the hover')
  })

  it('M5: the clock 1 h back after a change of type is on the ground on the new samples', () => {
    const back = m5.filter((f) => f.frameMs > (M5_NAMED_S + 6) * 1000)
    expectContact(back, true, 'after it')
    expectDrawn(back, 0, 'after it')
  })
})

it('M6: the clock 1 h back after a change of helicopter keeps the resting height through a still hover', () => {
  const since = m6.filter((f) => f.frameMs > (M5_NAMED_S + 6) * 1000)
  expectLeavesOnce(since, 'the liftoff')
  expectDrawn(
    since.filter((f) => f.frameMs > (M6_LIFTS_S + 4) * 1000),
    6,
    'the hover',
  )
})
