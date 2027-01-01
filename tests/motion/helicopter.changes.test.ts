// @vitest-environment node
/** Helicopters across a change of type, callsign use or replay, and across gaps and heights that move with no speed. */
import { describe, expect, it, vi } from 'vitest'
import { hoverHeightShare } from '@/utils/aircraft/hoverContact'
import {
  type Aircraft,
  type App,
  between,
  bobbing,
  CALLSIGN,
  changes,
  climbTo40,
  descendTo,
  entries,
  expectChangeAt,
  expectContact,
  expectDrawn,
  expectLeavesOnce,
  expectNoJump,
  fly,
  flyOne,
  FPS,
  type Frame,
  FRAME_MS,
  frameOf,
  from,
  FT,
  hover40,
  HOVERS_S,
  LANDED_S,
  largestStep,
  LEAVE_FT,
  type Leg,
  LENGTH_MS,
  loadApp,
  metadataOf,
  MPS_PER_KT,
  observation,
  overRest,
  ownHeight,
  parked,
  PARKED_S,
  REST_FT,
  runLoopFrame,
  sampleTerrain,
  settled,
  STILL_NINE,
  STILL_NINE_S,
  T0,
  terrainStage,
  track,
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
/** Load an aircraft's samples as an imported replay and draw it over each stretch of scenario seconds in turn. */
function drawImported(app: App, aircraft: Aircraft, stretches: [number, number][]): Frame[][] {
  const observations = track(aircraft).map((s) => observation(s, aircraft))
  const metadata = metadataOf(aircraft.type ?? 'R22')
  const lastReceivedAt = observations[observations.length - 1].receivedAt
  app.store
    .getState()
    .loadImportedTimelines([{ callsign: CALLSIGN, observations, metadata, lastSource: 'vnas', lastReceivedAt }])
  app.useReplayStore.setState({
    playbackMode: 'imported',
    importedTimeRange: { start: T0, end: T0 + LENGTH_MS },
    segmentProgress: 0,
  })
  const stage = terrainStage()
  return stretches.map(([fromS, toS]) => {
    const frames: Frame[] = []
    for (let i = fromS * FPS; i < toS * FPS; i++) {
      app.useReplayStore.setState({ segmentProgress: (i * FRAME_MS) / LENGTH_MS })
      sampleTerrain(app, stage, [aircraft], i)
      runLoopFrame()
      const frame = frameOf(app, CALLSIGN, T0 + i * FRAME_MS, i * FRAME_MS)
      if (frame) frames.push(frame)
    }
    return frames
  })
}

const imported: Aircraft = { legs: [...hover40, descendTo(REST_FT), { n: 8, ft: REST_FT }] }
const IMPORT_SEEKS: [number, number][] = [
  [25, 27],
  [3, 6],
  [9, 13],
  [55, 58],
  [5, 7],
  [30, 33],
]
const afterLive = drawImported((await fly([{ type: 'C172', legs: [{ n: 15, ft: 5 }] }])).app, imported, IMPORT_SEEKS)
const alone = drawImported(await loadApp(), imported, IMPORT_SEEKS)
const f1 = await flyOne({
  type: 'H60',
  legs: [parked, { n: 10, ft: bobbing(8) }, { n: 10, ft: bobbing(8), type: 'H47' }],
})
const f2 = await flyOne({
  type: 'H60',
  legs: [
    parked,
    { n: 3, ft: REST_FT, type: 'H47' },
    { n: 5, ft: (i) => REST_FT + 1.5 * (i + 1) },
    { n: 8, ft: bobbing(10) },
  ],
})
const GAP_S = 20
const liftAfterGap = (type: string, ft: number): Aircraft => ({
  type,
  legs: [
    { n: PARKED_S, ft },
    { n: 1, ft: 12, afterS: GAP_S },
    { n: 5, ft: bobbing(12) },
  ],
})
const p1 = await flyOne(liftAfterGap('GYRO', 6))
const p2 = await flyOne(liftAfterGap('R22', 8))
const P3_STILL_S = PARKED_S + 6
const p3 = await flyOne({
  legs: [parked, { n: 7, ft: 9 }, { n: 1, ft: 12, afterS: GAP_S }, { n: 5, ft: bobbing(12) }],
})
const FADE_ERROR_FT = 20
const FADE_CLIMB_FT_PER_S = 8
const fade = await flyOne({
  altitudeErrorFt: FADE_ERROR_FT,
  legs: [parked, climbTo40, { n: 38, ft: (i) => 40 + FADE_CLIMB_FT_PER_S * (i + 1) }],
})
const fromFixedWing = await flyOne({
  type: 'B738',
  legs: [
    { n: PARKED_S, ft: 8.1 },
    { n: 15, ft: bobbing(8), type: 'R22' },
  ],
})

// A low hover that goes on after a few seconds without samples
const n8 = await flyOne({
  legs: [
    { n: 10, kt: 10, ft: bobbing(8) },
    { n: 1, kt: 15 / 6 / MPS_PER_KT, ft: 8.5, afterS: 6 },
    { n: 30, ft: bobbing(8) },
  ],
})
const n9 = await flyOne({
  legs: [
    { n: 10, ft: bobbing(8) },
    { n: 30, ft: bobbing(8), afterS: 6 },
  ],
})
const twoFootHover = (i: number) => 4.4 + (i % 2)
const n10 = await flyOne({
  legs: [parked, { n: 11, kt: 4, ft: twoFootHover }, { n: 1, ft: 5.4, afterS: 6 }, { n: 30, ft: twoFootHover }],
})
const n11 = await flyOne({
  legs: [
    { n: 10, ft: bobbing(8) },
    { n: 1, kt: 100 / 12 / MPS_PER_KT, ft: 8.5, afterS: 12 },
    { n: 15, kt: 10, ft: bobbing(8) },
  ],
})
const n12 = await flyOne({
  legs: [
    { n: 10, ft: bobbing(8) },
    { n: 1, ft: 8.4, afterS: 4 },
    { n: 1, ft: 8.5 },
    { n: 30, ft: bobbing(8) },
  ],
})
const N13_BACK_S = 3
const n13 = await flyOne({
  legs: [
    { n: 1, ft: REST_FT },
    { n: 1, kt: 30 / N13_BACK_S / MPS_PER_KT, ft: 4.2, afterS: N13_BACK_S },
    { n: 20, kt: 5, ft: (i) => (i % 2 === 0 ? 4 : 4.4) },
  ],
})

// Height moving with no speed, under 16 ft
const V1_DESCENDS_S = HOVERS_S + 5
const V1_TWELVE_S = LANDED_S(V1_DESCENDS_S, 12)
const v1 = await flyOne({
  legs: [...upTo40, descendTo(12), { n: 3, ft: (i) => 8 - 2 * i, afterS: 2 }, { n: 12, ft: REST_FT }],
})
const V2_FROM_S = 40
const V2_TOP_FT = 14
const v2 = await flyOne({
  startS: V2_FROM_S,
  reports: vatsimEvery15(5, 35, REST_FT),
  legs: [
    { n: V2_TOP_FT - REST_FT + 1, ft: (i) => REST_FT + i },
    { n: 12, ft: V2_TOP_FT },
  ],
})
const v3 = await flyOne({
  legs: [
    { n: 10, kt: 60, ft: 90 },
    { n: 3, kt: 60, ft: (i) => 90 - 8 * (i + 1) },
    { n: 5, kt: 60, ft: (i) => 58 - 8 * i, afterS: 2 },
  ],
})
const V4_TWELVE_S = LANDED_S(5, 12)
const v4 = await flyOne({
  legs: [{ n: 5, ft: 40 }, descendTo(12), { n: 3, ft: (i) => 8 - 2 * i, afterS: 7 }, { n: 12, ft: REST_FT }],
})

// Timelines loaded over an open import
const FIRST_IMPORT: [number, number][] = [[5, 12]]
const importedOver = async (first: Aircraft, second: Aircraft, stretch: [number, number]): Promise<Frame[]> => {
  const app = await loadApp()
  drawImported(app, first, FIRST_IMPORT)
  return drawImported(app, second, [stretch])[0]
}
const standingImport: Aircraft = { legs: [{ n: 20, ft: REST_FT }] }
const LATER_S = 30
const LATER: [number, number] = [LATER_S, LATER_S + 12]
const higherImport: Aircraft = { legs: [{ n: 20, ft: 6 }] }
const i1 = await importedOver(standingImport, { ...higherImport, startS: LATER_S }, LATER)
const i2 = await importedOver(
  { type: 'C172', legs: [{ n: 20, ft: 5 }] },
  { startS: LATER_S, legs: [{ n: 20, ft: 40 }] },
  LATER,
)
const i3 = await importedOver(standingImport, higherImport, [0, 12])
const [i3Alone] = drawImported(await loadApp(), higherImport, [[0, 12]])

// Type changes
const JET_STANDS_S = 5
const jetParked: Leg = { n: PARKED_S, ft: 8.1 }
const T1_LEVEL_S = PARKED_S + 6
const climbsRenamed: Aircraft = {
  type: 'B738',
  legs: [jetParked, { n: 6, ft: (i) => 5 + i, type: 'R22' }, { n: 12, ft: 8 }],
}
const t1 = await flyOne(climbsRenamed)
// The type comes on the frame at 10.08 s
const t1Back = await flyOne({ ...climbsRenamed, clockStep: { fromS: 10.09, toS: 10.14, byS: -0.05 } })
const t2 = await flyOne({ type: 'B738', legs: [jetParked, { n: 12, ft: REST_FT, type: 'R22' }] })
const RENAMED_S = PARKED_S + 9
const jetToHelicopter: [number, string][] = [
  [0, 'B738'],
  [RENAMED_S, 'H60'],
]
const t4 = await flyOne({ names: jetToHelicopter, tailS: 20, legs: [jetParked] })
const T5_LIFTS_S = PARKED_S + 19
const t5 = await flyOne({ names: jetToHelicopter, legs: [jetParked, { n: 8, ft: bobbing(14), afterS: 20 }] })
const T6_STEADY_S = 69
const t6 = await flyOne({
  names: [
    [0, 'B738'],
    [54, 'R22'],
  ],
  legs: [
    { n: PARKED_S, ft: 0.2 },
    { n: 45, ft: 3, afterS: T6_STEADY_S - PARKED_S + 1 },
  ],
})
/** The same with the jet still moving on its last sample, so no height is drawn when it is named */
const t6Moving = await flyOne({
  names: [
    [0, 'B738'],
    [54, 'R22'],
  ],
  legs: [
    { n: PARKED_S, kt: 5, ft: 0.2 },
    { n: 45, ft: 3, afterS: T6_STEADY_S - PARKED_S + 1 },
  ],
})
const TALLER_FT = 8
const t7 = await flyOne({ legs: [parked, { n: 50, ft: TALLER_FT, type: 'H60' }] })
const t8 = await flyOne({
  tailS: 50,
  reports: vatsimEvery15(15.5, 60.5, TALLER_FT),
  legs: [parked, { n: 1, ft: TALLER_FT, type: 'H60' }],
})
const helicopterToOther: [number, string][] = [
  [0, 'H60'],
  [RENAMED_S, 'H47'],
]
const t9 = await flyOne({ names: helicopterToOther, legs: [parked, { n: 10, ft: 9, afterS: 20 }] })
const t11 = await flyOne({
  names: [
    [0, 'H60'],
    [STILL_NINE_S + 10, 'H47'],
  ],
  tailS: 40,
  reports: vatsimEvery15(20.5, 50.5, 9),
  legs: [parked, STILL_NINE],
})
const t13 = await flyOne({
  names: [
    [0, 'UNKN'],
    [RENAMED_S, 'R22'],
  ],
  tailS: 20,
  legs: [parked],
})
const t14 = await flyOne({ legs: [parked, { n: 10, ft: REST_FT, type: 'C172' }] })
const T15_LEVEL_S = LANDED_S(5, REST_FT) + 20 + 12
const t15 = await flyOne({
  names: [
    [0, 'H60'],
    [33, 'H47'],
  ],
  legs: [{ n: 5, ft: 40 }, descendTo(REST_FT), { n: 1, ft: REST_FT, afterS: 20 }, { n: 50, ft: 10, afterS: 12 }],
})

/** The heights the aircraft holds through a silence, moving over its last second. */
function expectMovesInLastSecond(frames: Frame[], heldS: number, ft: number): void {
  const gap = between(frames, heldS, heldS + GAP_S - 1)
  expect(gap.length).toBeGreaterThan(30)
  expect(gap.filter((f) => Math.abs((f.ft ?? Number.NaN) - ft) > 0.01).slice(0, 1), 'frames that move early').toEqual(
    [],
  )
  const half = between(frames, heldS + GAP_S - 0.6, heldS + GAP_S - 0.4)
  expect(half.length).toBeGreaterThan(5)
  for (const f of half) expect(Math.abs((f.ft ?? Number.NaN) - (ft + 12) / 2)).toBeLessThan(0.15 * (12 - ft))
}

it('E1: an imported replay after live traffic of another type draws as it does alone, at every seek', () => {
  expect(afterLive.map((frames) => frames.length)).toEqual(alone.map((frames) => frames.length))
  afterLive.forEach((frames, seek) => {
    expect(frames.length).toBeGreaterThan(100)
    const off = frames.filter(
      (f, i) => f.inContact !== alone[seek][i].inContact || Math.abs(f.drawnFt - alone[seek][i].drawnFt) > 0.01,
    )
    expect(off.slice(0, 1), 'frames off in stretch ' + seek).toEqual([])
  })
  expectDrawn(alone[0], 37, 'the hover')
  expectDrawn(alone[1], 0, 'parked')
  expectDrawn(alone[3], 0, 'landed')
})

describe('a type that changes', () => {
  it('F1: from one helicopter to another in a hover changes neither contact nor height', () => {
    expectLeavesOnce(f1, 'the liftoff')
    expectDrawn(from(f1, PARKED_S + 2), overRest, 'the hover')
  })

  it('F2: from one helicopter to another while parked keeps the resting height for the liftoff', () => {
    expectLeavesOnce(f2, 'the liftoff')
    expect(changes(f2)[0].ft).toBeLessThan(LEAVE_FT + 0.1)
    expectDrawn(from(f2, PARKED_S + 8), overRest, 'the hover')
  })

  it("from a fixed-wing type to a helicopter's leaves out the resting height of the first", () => {
    expectContact(from(fromFixedWing, PARKED_S + 5), false, 'the hover')
    expectDrawn(from(fromFixedWing, PARKED_S + 6), (f) => f.ft ?? Number.NaN, 'the hover')
  })
})

describe('through a silence', () => {
  it.each([
    ['P1', 'a gyrocopter parked at 6 ft', p1, 6],
    ['P2', 'a helicopter parked at 8 ft', p2, 8],
  ])('%s: %s lifts off in the last second of it', (_row, _what, frames, ft) => {
    expectMovesInLastSecond(frames, PARKED_S - 1, ft)
    expect(changes(frames).map((f) => f.inContact)).toEqual([false])
  })

  it('P3: a still hover moves in the last second of it and stays out of contact', () => {
    expectMovesInLastSecond(p3, P3_STILL_S, 9)
    expectLeavesOnce(p3, 'the liftoff')
  })
})

it('a climb from 100 to 300 ft fades from the height above ground to the reported altitude', () => {
  const climb = from(fade, HOVERS_S + 1)
  expect(climb.some((f) => (f.ft ?? 0) > 330)).toBe(true)
  expectDrawn(
    climb,
    (f) => {
      const ft = f.ft ?? Number.NaN
      const share = hoverHeightShare(ft * FT)
      return share * (ft - REST_FT) + (1 - share) * (ft + FADE_ERROR_FT)
    },
    'the climb',
  )
  expectNoJump(climb, 1)
})

describe('a low hover that goes on after a few seconds without samples', () => {
  it('N8: a hover taxi with no resting height known, 15 m on after 6 s, is out again within 6 s', () => {
    expect(entries(n8)).toEqual([true, false])
    expectChangeAt(changes(n8)[1], 19, 21.1, 'the exit')
    expectDrawn(settled(n8), ownHeight, 'after it')
  })

  it('N9: a hover at 0 kt with no resting height known, after 6 s, is out again within 6 s', () => {
    expect(entries(n9)).toEqual([false, true, false])
    expectChangeAt(changes(n9)[2], 19, 21.1, 'the exit')
    expectDrawn(settled(n9), ownHeight, 'after it')
  })

  it('N10: a 2 ft hover over a known resting height, after 6 s, is out again over that height', () => {
    expect(entries(n10)).toEqual([false, true, false])
    expectChangeAt(changes(n10)[2], 31, 33.1, 'the exit')
    expectDrawn(settled(n10), overRest, 'after it')
  })

  it('N11: a hover with no resting height known, 100 m on after 12 s, is out again on its next samples', () => {
    expect(entries(n11)).toEqual([false, true, false])
    expectChangeAt(changes(n11)[2], 20, 21.1, 'the exit')
    expectDrawn(settled(n11), ownHeight, 'after it')
  })

  it('N12: a hover back level by chance after 4 s is out again once it moves', () => {
    expect(entries(n12)).toEqual([false, true, false])
    expectDrawn(settled(n12), ownHeight, 'after it')
  })

  it('N13: one sample on the ground, then 30 m on and 1.2 ft higher after 3 s, is in the air from there on', () => {
    expect(entries(n13)).toEqual([false])
    expectChangeAt(changes(n13)[0], N13_BACK_S, N13_BACK_S + 0.1, 'the exit')
    expectDrawn(settled(n13), ownHeight, 'the hover taxi')
  })
})

describe('a height that moves with no speed', () => {
  it('V1: a lost packet in a descent holds the height until its last second and moves it with no jump', () => {
    const descent = between(v1, V1_DESCENDS_S, V1_TWELVE_S + 5)
    expect(largestStep(descent)).toBeLessThanOrEqual(0.1)
    expectDrawn(between(v1, V1_TWELVE_S, V1_TWELVE_S + 0.99), 9, 'held')
    expect(entries(v1)).toEqual([false, true])
  })

  it('V2: a climb first seen at the long VATSIM delay is drawn through every foot', () => {
    const topS = V2_FROM_S + V2_TOP_FT - REST_FT
    const climb = v2.filter((f) => f.ms < topS * 1000)
    const steps = climb.slice(1).map((f, i) => f.ms - climb[i].ms)
    expect(Math.max(...steps), 'ms display time moves in a frame').toBeLessThanOrEqual(2000)
    for (let ft = REST_FT; ft < V2_TOP_FT; ft++) {
      const drawn = climb.filter((f) => f.ft !== null && f.ft >= ft && f.ft < ft + 1)
      expect(drawn.length, 'frames from ' + ft + ' ft').toBeGreaterThan(0)
    }
  })

  it('V3: a lost packet in a descent at 60 kt moves the drawn height with no jump', () => {
    expect(largestStep(from(v3, 1))).toBeLessThanOrEqual(0.3)
  })

  it('V4: a pause at 12 ft with no resting height known is taken as the ground and followed down', () => {
    expect(entries(v4)).toEqual([true])
    expectChangeAt(changes(v4)[0], V4_TWELVE_S + 5, V4_TWELVE_S + 5.1, 'the entry')
    expectDrawn(settled(v4), 0, 'after it')
  })
})

describe('a replay imported over another', () => {
  it('I1: a helicopter at another resting height is on the ground from its first frame', () => {
    expectContact(i1, true, 'throughout')
    expectDrawn(i1, 0, 'throughout')
  })

  it('I2: a helicopter in the air under the callsign of an aircraft on the ground is up from its first frame', () => {
    expectContact(i2, false, 'throughout')
    expectDrawn(i2, 40, 'throughout')
  })

  it('I3: one over the same times draws as it does alone', () => {
    expectDrawn(i3, 0, 'throughout')
    expect(i3).toEqual(i3Alone)
  })
})

describe('another type under the same callsign', () => {
  it.each([
    ['with display time going on', t1],
    ['with display time 50 ms back in the next 3 frames', t1Back],
  ])("T1: a jet's callsign as a climbing helicopter, %s, leaves once and hovers at 8 ft", (_what, frames) => {
    const standing = from(frames, JET_STANDS_S)
    expect(entries(standing)).toEqual([false])
    expect(changes(standing)[0].ms).toBeLessThanOrEqual(11_100)
    expectDrawn(from(frames, T1_LEVEL_S + 1), 8, 'the hover')
  })

  // A jet with no resting height known is in contact only after its first few samples
  it("T2: a jet's callsign as a parked helicopter stays on the ground", () => {
    expectContact(from(t2, JET_STANDS_S), true, 'throughout')
    expectDrawn(from(t2, JET_STANDS_S), 0, 'throughout')
  })

  it('T4: a silent parked jet named a helicopter stays on the ground on every frame', () => {
    expectContact(from(t4, JET_STANDS_S), true, 'throughout')
    expectDrawn(from(t4, JET_STANDS_S), 0, 'throughout')
  })

  it('T5: and leaves once when it lifts, drawn over the height it stood at', () => {
    expectLeavesOnce(from(t5, JET_STANDS_S), 'the liftoff')
    expectDrawn(from(t5, T5_LIFTS_S + 1.5), (f) => ownHeight(f) - 8.1, 'the hover')
  })

  it('T6: a jet silent for over 30 s named a helicopter takes the new resting height after 30 s', () => {
    const later = from(t6, T6_STEADY_S)
    expect(entries(later)).toEqual([true])
    expectChangeAt(changes(later)[0], T6_STEADY_S + 30, T6_STEADY_S + 30.1, 'the entry')
    expectDrawn(between(later, T6_STEADY_S + 1, T6_STEADY_S + 30), 2.8, 'before it')
    expectDrawn(settled(later), 0, 'after it')
  })

  it('T6: a jet last seen moving, silent for over 30 s and then named a helicopter, does the same', () => {
    const later = from(t6Moving, T6_STEADY_S)
    expect(entries(later)).toEqual([true])
    expectChangeAt(changes(later)[0], T6_STEADY_S + 30, T6_STEADY_S + 30.1, 'the entry')
    expectDrawn(settled(later), 0, 'after it')
  })

  it.each([
    ['T7', 'sending', t7],
    ['T8', 'silent', t8],
  ])('%s: a taller helicopter in place of a parked one, %s, is on the ground after 30 s', (_row, _what, frames) => {
    expect(entries(frames)).toEqual([false, true])
    expectChangeAt(changes(frames)[1], PARKED_S + 30, PARKED_S + 30.1, 'the entry')
    expectDrawn(between(frames, PARKED_S + 1.5, PARKED_S + 30), 5, 'before it')
    expectDrawn(settled(frames), 0, 'after it')
  })

  it('T9: a silent parked helicopter named another keeps its resting height for the liftoff', () => {
    expectLeavesOnce(t9, 'the liftoff')
    expectDrawn(settled(t9), 6, 'the hover')
  })

  it('T11: a silent still hover named another helicopter is on the ground 30 s after its last movement', () => {
    expect(entries(t11)).toEqual([false, true])
    expectChangeAt(changes(t11)[1], PARKED_S + 30, PARKED_S + 30.1, 'the entry')
    expectDrawn(between(t11, PARKED_S + 1.5, PARKED_S + 30), 6, 'before it')
    expectDrawn(settled(t11), 0, 'after it')
  })

  it('T13: a silent parked aircraft of no named type named a helicopter stays on the ground', () => {
    expectContact(from(t13, 1), true, 'throughout')
    expectDrawn(from(t13, 1), 0, 'throughout')
  })

  it("T14: a helicopter's callsign as a parked light aircraft stays on the ground", () => {
    expectContact(t14, true, 'throughout')
    expectDrawn(t14, 0, 'throughout')
  })

  it("T15: a resting height a second silence confirms after a change of helicopter is the new type's", () => {
    expect(entries(t15)).toEqual([true, false])
    expectDrawn(from(t15, T15_LEVEL_S + 1), 10 - REST_FT, 'the hover')
  })
})
