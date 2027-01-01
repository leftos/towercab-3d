// @vitest-environment node
/** Helicopters drawn with help beside the vNAS height: terrain samples and VATSIM reports. */
import { describe, expect, it, vi } from 'vitest'
import { hoverHeightShare } from '@/utils/aircraft/hoverContact'
import {
  type Aircraft,
  between,
  bobbing,
  CALLSIGN,
  expectContact,
  expectDrawn,
  expectLeavesOnce,
  flat,
  fly,
  flyOne,
  type Frame,
  from,
  FT,
  HEIGHT_TOLERANCE_FT,
  largestStep,
  type Leg,
  MPS_PER_KT,
  overRest,
  ownHeight,
  parked,
  PARKED_S,
  RECEIVE_LAG_MS,
  type Report,
  REST_FT,
  scrub,
  STILL_NINE,
  STILL_NINE_S,
  TERRAIN_M,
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
/** Up a ridge from 250 to 700 m over the field, 3 km long */
const ridge = (eastM: number) => TERRAIN_M + 250 + 450 * Math.min(1, Math.max(0, (eastM - 400) / 3000))
const overRidge = (ft: number): Aircraft => ({ ground: ridge, legs: [{ n: 90, kt: 80, ft }] })
const d1 = await flyOne(overRidge(90))
const d2 = await flyOne(overRidge(280))

// vNAS stale while VATSIM lists the aircraft
const W_AWAY_S = 47
const awayReports: Report[] = [
  ...vatsimEvery15(17, 32, 9),
  { t: W_AWAY_S, eastM: 1500, kt: 60, ft: 300 },
  { t: W_AWAY_S + 15, eastM: 1963, kt: 60, ft: 300 },
]
const w1 = await flyOne({ tailS: 50, reports: awayReports, legs: [parked, STILL_NINE] })
const W2_DROPS_S = 30
const w2 = await flyOne({
  tailS: 15,
  vnasDropsS: W2_DROPS_S,
  reports: vatsimEvery15(15.5, 45.5, 9),
  legs: [parked, { n: 20, ft: bobbing(9) }],
})
const W3_BACK_S = STILL_NINE_S + 49
const w3 = await flyOne({
  tailS: 25,
  reports: awayReports,
  legs: [parked, STILL_NINE, { n: 1, kt: 60, ft: 9, afterS: 49 }, { n: 20, ft: bobbing(9) }],
})

const nearReports = (last: Report): Report[] => [...vatsimEvery15(17, 32, 9), last]
const w1Away = await flyOne({
  tailS: 45,
  reports: nearReports({ t: W_AWAY_S, eastM: 200, ft: 9 }),
  legs: [parked, STILL_NINE],
})
const w1Moving = await flyOne({
  tailS: 45,
  reports: nearReports({ t: W_AWAY_S, eastM: 20, kt: 10, ft: 9 }),
  legs: [parked, STILL_NINE],
})
const W4_HIGH_S = 40.5
const w4 = await fly([
  {
    tailS: 50,
    reports: [...vatsimEvery15(10.5, 25.5, 40), ...vatsimEvery15(W4_HIGH_S, 55.5, 800)],
    legs: [{ n: 8, ft: 40 }],
  },
])
const w4Live = w4.frames.get(CALLSIGN) ?? []
const [w4Replayed] = scrub(w4.app, [[2, 57]])
const w5 = await flyOne({
  tailS: 60,
  reports: vatsimEvery15(20.5, 125.5, 9),
  legs: [parked, STILL_NINE, { n: 1, ft: 9.1, afterS: 60 }],
})
const W6_LIFTED_S = PARKED_S + 19
const w6 = await flyOne({
  tailS: 60,
  reports: [{ t: 15.5, ft: REST_FT }, ...vatsimEvery15(35.5, 80.5, 9)],
  legs: [parked, { n: 2, ft: 9, afterS: 20 }],
})
const CUT_S = PARKED_S + 9
const climbTo60: Leg = { n: 10, ft: (i) => REST_FT + 5.7 * (i + 1) }
/** Samples stop at 60 ft in a climb that ends at the height VATSIM reports */
const climbCutOff = (ft: number): Aircraft => ({
  tailS: 60,
  reports: vatsimEvery15(CUT_S + 3, CUT_S + 63, ft),
  legs: [parked, climbTo60],
})
const W7_FT = 150
const w7 = await flyOne(climbCutOff(W7_FT))
const w8 = await flyOne(climbCutOff(60))
const w9 = await flyOne({ tailS: 60, reports: vatsimEvery15(10, 70, REST_FT), legs: [{ n: 8, ft: 40 }] })
const w10 = await flyOne({ tailS: 60, reports: vatsimEvery15(12, 72, REST_FT + 18.4), legs: [parked] })
const w11 = await flyOne({
  tailS: 60,
  reports: vatsimEvery15(22, 82, 8.5).map((report) => ({ ...report, eastM: 60 })),
  legs: [parked, { n: 10, kt: 10, ft: bobbing(8) }],
})

// Terrain samples that arrive late, over a reported altitude 23 ft too high
const slope = (eastM: number) => TERRAIN_M + 250 + 0.15 * eastM
const late = (lagMs: number, ground: (eastM: number) => number): Aircraft => ({
  ground,
  terrainLagMs: lagMs,
  altitudeErrorFt: 23,
  legs: [{ n: 25, kt: 80, ft: 90 }],
})
const TERRAIN_LAGS_MS = [300, 900, 2000]
const k1: [number, Frame[]][] = []
const k2: [number, Frame[]][] = []
for (const lagMs of TERRAIN_LAGS_MS) {
  k1.push([lagMs, await flyOne(late(lagMs, flat))])
  k2.push([lagMs, await flyOne(late(lagMs, slope))])
}
// Samples stop for 5 s in a flight over a slope
const DROPOUT_FROM_S = 9
const DROPOUT_S = 5
const slopeDown = (eastM: number) => TERRAIN_M + 250 - 0.15 * eastM
const overDropout = (lagMs: number, ground: (eastM: number) => number, ft: number): Aircraft => ({
  ground,
  terrainLagMs: lagMs,
  altitudeErrorFt: 23,
  legs: [
    { n: DROPOUT_FROM_S + 1, kt: 60, ft },
    { n: 12, kt: 60, ft, afterS: DROPOUT_S },
  ],
})
const k5: [string, number, (eastM: number) => number, Frame[]][] = []
const k7: typeof k5 = []
for (const lagMs of [300, 900]) {
  k5.push(['up', lagMs, slope, await flyOne(overDropout(lagMs, slope, 90))])
  k5.push(['down', lagMs, slopeDown, await flyOne(overDropout(lagMs, slopeDown, 90))])
  k7.push(['up', lagMs, slope, await flyOne(overDropout(lagMs, slope, 40))])
  k7.push(['down', lagMs, slopeDown, await flyOne(overDropout(lagMs, slopeDown, 40))])
}
// Known from VATSIM alone, then vNAS samples while no terrain is sampled for 5 s
const K6_VNAS_S = 40
const K6_KT = 80
const K6_ERROR_FT = 23
const alongAt = (t: number) => t * K6_KT * MPS_PER_KT
const K6_OUT_S: [number, number] = [K6_VNAS_S, K6_VNAS_S + 5]
const k6 = await flyOne({
  names: [[0, 'R22']],
  startS: K6_VNAS_S,
  startEastM: alongAt(K6_VNAS_S - 1),
  reports: [0, 15, 30].map((t) => ({ t, eastM: alongAt(t), kt: K6_KT, ft: 90 })),
  ground: slope,
  altitudeErrorFt: K6_ERROR_FT,
  terrainOutS: K6_OUT_S,
  legs: [{ n: 20, kt: K6_KT, ft: 90 }],
})
// Samples stop for 6 s in a flight over a slope that slows to half its speed in them
const K8_BACK_S = 11 + 6
const tenPercentUp = (eastM: number) => TERRAIN_M + 250 + 0.1 * eastM
const tenPercentDown = (eastM: number) => TERRAIN_M + 250 - 0.1 * eastM
const slowsInDropout = (lagMs: number, ground: (eastM: number) => number): Aircraft => ({
  ground,
  terrainLagMs: lagMs,
  legs: [
    { n: 12, kt: 80, ft: 40 },
    { n: 1, kt: 52, ft: 40, afterS: 6 },
    { n: 12, kt: 40, ft: 40 },
  ],
})
const k8: [string, number, number, (eastM: number) => number, Frame[]][] = []
for (const [lagMs, mostFt] of [
  [300, 3.5],
  [900, 8],
]) {
  k8.push(['up', lagMs, mostFt, tenPercentUp, await flyOne(slowsInDropout(lagMs, tenPercentUp))])
  k8.push(['down', lagMs, mostFt, tenPercentDown, await flyOne(slowsInDropout(lagMs, tenPercentDown))])
}
const k3 = await flyOne({ ...late(900, flat), legs: [parked, { n: 20, kt: 10, ft: bobbing(8) }] })
const samplerStops = (ft: number): Aircraft => ({ ...overRidge(ft), terrainOutS: [30, 35] })
const k4Low = await flyOne(samplerStops(90))
const k4High = await flyOne(samplerStops(280))

describe('over a ridge far above the field', () => {
  it.each([
    ['D1', 90, d1],
    ['D2', 280, d2],
  ])('%s: at 80 kt and %i ft over the ground it is drawn within 5 m of its true height', (_row, ft, frames) => {
    expect(frames.length).toBeGreaterThan(5000)
    const flown = between(frames, 0, 89)
    const off = flown.filter((f) => Math.abs(f.drawnFt * FT + TERRAIN_M - (ridge(f.eastM) + ft * FT)) > 5)
    expect(off.slice(0, 1), 'frames further off').toEqual([])
  })
})

/** A hover out of contact is drawn at a height until VATSIM's report of a scenario second is, and has none after it. */
function expectKeptUntil(hover: Frame[], reportS: number, drawnFt: number): void {
  const gone = hover.findIndex((f) => f.ft === null)
  expect(gone, 'the frame the height ends on').toBeGreaterThan(0)
  expect(hover[gone].frameMs).toBeGreaterThan(reportS * 1000)
  expectContact(hover.slice(0, gone), false, 'the hover')
  expectDrawn(hover.slice(0, gone), drawnFt, 'the hover')
  expect(hover.slice(gone).filter((f) => f.ft !== null)).toEqual([])
}

describe('vNAS silent while VATSIM lists the aircraft', () => {
  it('W1: a still hover stays up until VATSIM shows it flown away', () => {
    const hover = from(w1, PARKED_S + 1.5)
    const gone = hover.findIndex((f) => f.ft === null)
    expect(gone).toBeGreaterThan(0)
    expect(hover[gone].frameMs).toBeGreaterThan(W_AWAY_S * 1000)
    expectDrawn(hover.slice(0, gone), 6, 'the hover')
    expectContact(hover.slice(0, gone), false, 'the hover')
    expect(w1[w1.length - 1].drawnFt).toBeGreaterThan(200)
  })

  it.each([
    ['200 m away at 0 kt', w1Away],
    ['20 m away at 10 kt', w1Moving],
  ])('W1: a still hover keeps its height until VATSIM shows it %s', (_what, frames) => {
    expectKeptUntil(from(frames, PARKED_S + 1.5), W_AWAY_S, 6)
  })

  it.each([
    ['live', w4Live, 52],
    ['in a replay', w4Replayed, 43],
  ])('W4: a still hover at 40 ft is drawn at the 800 ft VATSIM shows, %s', (_what, frames, highS) => {
    expectContact(frames, false, 'throughout')
    expectDrawn(between(frames, 2, 25), 40, 'the hover')
    expectDrawn(from(frames, highS), 800, 'at 800 ft')
  })

  it('W5: a still hover through two silences with one sample between them stays up', () => {
    expectLeavesOnce(w5, 'the liftoff')
    expectDrawn(from(w5, PARKED_S + 2), overRest, 'the hover')
  })

  it('W6: a hover of two samples stays up through the silence after them', () => {
    expectLeavesOnce(w6, 'the liftoff')
    expectDrawn(from(w6, W6_LIFTED_S + 2), 6, 'the hover')
  })

  it('W7: a climb cut off at 60 ft is drawn at the height VATSIM shows', () => {
    const faded = (f: Frame) => ownHeight(f) - hoverHeightShare(ownHeight(f) * FT) * REST_FT
    expectContact(from(w7, PARKED_S), false, 'the climb')
    expectDrawn(
      w7.filter((f) => f.frameMs > (CUT_S + 38) * 1000),
      faded,
      'the height VATSIM shows',
    )
    expectDrawn(w7.slice(-60), 147.75, 'the end')
    expect(largestStep(w7.filter((f) => f.frameMs > (CUT_S + 3) * 1000))).toBeLessThanOrEqual(3)
  })

  it('W8: a climb that ends with its last sample stays there', () => {
    expectDrawn(from(w8, CUT_S + 1), 60 - REST_FT, 'the hover')
  })

  it('W9: a still hover that lands in a dropout is drawn down', () => {
    expectDrawn(between(w9, 0, 30), 40, 'the hover')
    expectDrawn(
      w9.filter((f) => f.frameMs > 41_000),
      REST_FT,
      'landed',
    )
    expect(largestStep(w9)).toBeLessThanOrEqual(1.5)
  })

  it('W10: a parked helicopter whose altitude steps 18.4 ft in a silence stays on the ground', () => {
    expectContact(w10, true, 'throughout')
    expectDrawn(w10, 0, 'throughout')
  })

  it('W11: a hover taxi that stops with no still sample keeps its height', () => {
    expectLeavesOnce(w11, 'the liftoff')
    expectDrawn(from(w11, PARKED_S + 2), overRest, 'the taxi and the silence')
    expectDrawn(w11.slice(-60), 5.5, 'the end')
  })

  it('W2: a hover known only from VATSIM after vNAS disconnects is on the ground', () => {
    expectDrawn(
      w2.filter((f) => f.frameMs > (W2_DROPS_S + 3) * 1000),
      0,
      'after it',
    )
  })

  it('W3: vNAS back in a hover draws it over the resting height from before', () => {
    const back = from(w3, W3_BACK_S + 1)
    expectContact(back, false, 'after it')
    expectDrawn(back, overRest, 'after it')
  })
})

describe('terrain samples that arrive late', () => {
  /** From the ease onto the first terrain sample to the last sample's instant */
  const over = (frames: Frame[], lagMs: number) => frames.filter((f) => f.frameMs > lagMs + 2500 && f.ms < 24_000)

  it.each(k1)('K1: %i ms late over flat ground, a flight at 90 ft is drawn there and does not bob', (lagMs, frames) => {
    expectDrawn(over(frames, lagMs), 90, 'the flight')
    expect(largestStep(over(frames, lagMs))).toBeLessThanOrEqual(0.1)
  })

  it.each(k2)('K2: %i ms late up a slope, a flight at 90 ft is drawn within 2 ft of it', (lagMs, frames) => {
    const flown = over(frames, lagMs)
    expect(flown.length).toBeGreaterThan(1000)
    const off = flown.filter((f) => !(Math.abs(f.drawnFt - (slope(f.eastM) - TERRAIN_M) / FT - 90) <= 2))
    expect(off.slice(0, 1), 'frames further off').toEqual([])
  })

  it.each(k5)(
    'K5: samples stop for 5 s %shill, %i ms late, and a flight is drawn within 3 ft of its height',
    (_way, _lagMs, ground, frames) => {
      const resumedS = DROPOUT_FROM_S + DROPOUT_S
      // Its first new sample is received RECEIVE_LAG_MS after it is taken
      const flown = between(frames, 0, resumedS + 11).filter((f) => f.frameMs > (resumedS + 1) * 1000 + RECEIVE_LAG_MS)
      expect(flown.length).toBeGreaterThan(500)
      const off = flown.filter((f) => !(Math.abs(f.drawnFt - (ground(f.eastM) - TERRAIN_M) / FT - 90) <= 3))
      expect(off.slice(0, 1), 'frames further off').toEqual([])
    },
  )

  /** The drawn height over the true ground (ft) */
  const overTrue = (f: Frame, ground: (eastM: number) => number) => f.drawnFt - (ground(f.eastM) - TERRAIN_M) / FT

  // The newest terrain sample lies where the aircraft was up to a tick and the load time ago, and each one is eased to
  it.todo('K5: while they are missing, it is drawn within 6 ft of its height from 1 s after the first fresh sample')

  it.each([
    ...k5.map(([way, lagMs, ground, frames]) => [90, way, lagMs, ground, frames] as const),
    ...k7.map(([way, lagMs, ground, frames]) => [40, way, lagMs, ground, frames] as const),
  ])(
    'K7: at %i ft %shill, %i ms late, no frame of the dropout jumps or is under the ground',
    (_ft, _way, lagMs, ground, frames) => {
      const flown = frames.filter((f) => f.frameMs > lagMs + 2500 && f.ms < 25_000)
      expect(Math.min(...flown.map((f) => overTrue(f, ground))), 'least height over the ground (ft)').toBeGreaterThan(0)
      const jumps = flown.slice(1).map((f, i) => {
        const climbedFt = Math.abs(ground(f.eastM) - ground(flown[i].eastM)) / FT
        return Math.abs(f.drawnFt - flown[i].drawnFt) - climbedFt
      })
      expect(Math.max(...jumps), 'largest move over the slope (ft)').toBeLessThanOrEqual(0.5)
    },
  )

  it.each(k8)(
    'K8: slowed to half its speed over a slope %s in a dropout, %i ms late, it is drawn within %f ft of its height',
    (_way, _lagMs, mostFt, ground, frames) => {
      const back = frames.filter((f) => f.frameMs > (K8_BACK_S + 1.1) * 1000 && f.ms < 27_000)
      expect(back.length).toBeGreaterThan(300)
      expect(Math.max(...back.map((f) => Math.abs(overTrue(f, ground) - 40)))).toBeLessThanOrEqual(mostFt)
    },
  )

  it('K6: a terrain sample from before the first height is not drawn over 2 m on', () => {
    const overGround = (f: Frame) => f.drawnFt - (slope(f.eastM) - TERRAIN_M) / FT
    const low = k6.filter((f) => f.ft !== null && f.frameMs > K6_OUT_S[0] * 1000)
    expect(low.length).toBeGreaterThan(500)
    expect(Math.min(...low.map(overGround)), 'least height over the true ground (ft)').toBeGreaterThan(0)
    // Held at its first sample until display time reaches it: with no terrain the reported altitude is drawn
    const without = low.filter((f) => f.frameMs > (K6_OUT_S[0] + 3) * 1000 && f.frameMs < K6_OUT_S[1] * 1000)
    expect(without.length).toBeGreaterThan(100)
    const off = without.filter((f) => !(Math.abs(overGround(f) - 90 - K6_ERROR_FT) <= HEIGHT_TOLERANCE_FT))
    expect(off.slice(0, 1), 'frames off the reported altitude').toEqual([])
  })

  it('K3: 900 ms late, a slow hover taxi is drawn at its height', () => {
    expectDrawn(from(k3, PARKED_S + 2), overRest, 'the taxi')
  })

  it.each([
    [90, k4Low],
    [280, k4High],
  ])('K4: none for 5 s up a ridge, a flight at %i ft is drawn within 5 m of it', (ft, frames) => {
    const flown = between(frames, 0, 89)
    expect(flown.length).toBeGreaterThan(5000)
    const off = flown.filter((f) => !(Math.abs(f.drawnFt * FT + TERRAIN_M - (ridge(f.eastM) + ft * FT)) <= 5))
    expect(off.slice(0, 1), 'frames further off').toEqual([])
  })
})
