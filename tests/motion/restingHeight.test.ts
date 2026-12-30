// @vitest-environment node
/**
 * vNAS reports the height above ground of a reference point, so an aircraft at rest reads its resting height, which
 * varies by type and by simulator (TC3D-316, TC3D-354): one A320 was measured live at 9.0 ft and another at -0.31 ft;
 * the scenarios here use A320 9.0 ft, B77L 13.6 ft, C17 5.9 ft and MD11 16.44 ft. Contact is decided on the height over
 * the aircraft's own resting height, once learned from slow vNAS samples, else its type's once two consecutive samples
 * of its own sit within 1 ft of it (TC3D-397); only then is it taken off the drawn height. Until then lane B
 * decides (`laneB.test.ts`): contact at or below 16 ft once a run of samples has settled after a descent, then over a
 * provisional resting height taken from the run, the drawn height easing over 1 s of display time.
 */
import { describe, expect, it, vi } from 'vitest'
import {
  DROP_CONTACT_EASE_MS,
  DROP_CONTACT_REST_DROP_HEIGHT_METERS,
  DROP_CONTACT_SEEK_MS,
  RESTING_HEIGHT_EASE_MS,
  RESTING_HEIGHT_MAX_SAMPLES_PER_CALLSIGN,
  RESTING_HEIGHT_SAMPLE_WINDOW,
} from '@/constants'
import type { AircraftDataSource, AircraftMetadata, AircraftObservation } from '@/types/aircraft-timeline'
import type { PilotData } from '@/types/vatsim'
import {
  buildFlights,
  type Flight,
  type FrameRecord,
  runScenario,
  type ScenarioOptions,
  type ScenarioResult,
} from './harness'

/** What `updateContact` reads of a frame with a height and nothing else, as these cases drive it. */
const heightOnly = (heightAboveGround: number, aircraftType: string | null, displayTime: number) => ({
  heightAboveGround,
  aircraftType,
  displayTime,
  settleRun: undefined,
  bracketStartStopped: false,
  displayAnchorOffsetMs: 0,
})

vi.mock('react', () => {
  const api = {
    useEffect: (fn: () => unknown) => {
      fn()
    },
    useState: <T>(v: T) => [v, () => {}],
  }
  return { ...api, default: api }
})

const RESTING_HEIGHTS_FT = { A320: 9.0, B77L: 13.6, C17: 5.9 }
const LOW_PASS_FT = 40
const LOW_PASS_CHECK_MAX_AGL_M = 100 * 0.3048
// The 3 ft entry is reached before touchdown: the sim's flare sinks at 2 ft/s below 4.8 ft (measured lead 1.53 s)
const LEARNED_TOUCHDOWN_LAG_MAX_S = 1.6
// An arrival whose type has no resting height enters contact within this long of its displayed touchdown (TC3D-246)
const LANE_B_TOUCHDOWN_LAG_MAX_S = 2.5
const FLARE_CHECK_MAX_AGL_M = 15 // FLARE_START_ALTITUDE_METERS
const FLARE_PITCH_DIFF_MAX_DEG = 0.01
const TAXI_SEGMENTS = ['taxi_straight1', 'taxi_turn_left', 'taxi_straight2', 'taxi_turn_right_lineup']

const BASE: ScenarioOptions = {
  fps: 60,
  useVnas: true,
  vnasFirst: false,
  durationS: 720,
  restingHeightsFt: RESTING_HEIGHTS_FT,
  goAroundFt: LOW_PASS_FT,
}

// DEP1's vNAS feed starts this far into its takeoff roll, past every sample under 5 kt (taxi start, line-up stop)
const LATE_FEED_ROLL_S = 3
const LEVEL_PASS = { ft: 18, seconds: 8 }

const dep = buildFlights(LOW_PASS_FT).flights.find((f) => f.callsign === 'DEP1') as Flight

// The scenarios run at the top level, where collection has no timeout (tests/setup/hookBudget.ts).
/** The departing A320 teaches its type during the pushback, before the arriving A320 lands. */
const learned: ScenarioResult = await runScenario({
  ...BASE,
  aircraftTypes: { DEP1: 'A320', ARR1: 'A320', GA1: 'C17' },
})
/** No A320 is on the ground before the arriving one lands; the departing B77L teaches its type. */
const unlearned: ScenarioResult = await runScenario({
  ...BASE,
  aircraftTypes: { DEP1: 'B77L', ARR1: 'A320', GA1: 'B77L' },
})
/** Every flight a B738 that reads 0 ft at rest. */
const zeroRest: ScenarioResult = await runScenario({ ...BASE, restingHeightsFt: {} })
/** GA1, an A320, is airborne when the arriving A320 stops and teaches the type. */
const learnedMidFlight: ScenarioResult = await runScenario({
  ...BASE,
  aircraftTypes: { DEP1: 'B77L', ARR1: 'A320', GA1: 'A320' },
})
/** DEP1, the only B77L, is first seen by vNAS on its takeoff roll, so its type is never learned. */
const lateFeed: ScenarioResult = await runScenario({
  ...BASE,
  aircraftTypes: { DEP1: 'B77L', ARR1: 'A320', GA1: 'C17' },
  vnasFromS: { DEP1: dep.offset + dep.events.takeoff_roll + LATE_FEED_ROLL_S },
})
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
/** GA1, an A320 reading 0 ft at rest whose type nothing teaches, holds a level pass at 18 ft before going around. */
const levelPass: ScenarioResult = await runScenario({
  ...BASE,
  aircraftTypes: { DEP1: 'B77L', ARR1: 'B77L', GA1: 'A320' },
  restingByCallsignFt: { GA1: 0 },
  levelPass: LEVEL_PASS,
})

function frames(result: ScenarioResult, callsign: string): FrameRecord[] {
  const recs = result.frames.get(callsign) ?? []
  expect(recs.length, `${callsign} frames`).toBeGreaterThan(1000)
  return recs
}

/** Seconds from the arrival's reported touchdown to its first frame in contact. */
function touchdownLag(result: ScenarioResult): number {
  const touchdown = result.flights.find((f) => f.callsign === 'ARR1')?.events.rollout ?? Number.NaN
  const first = frames(result, 'ARR1').find((r) => r.inContact === true)
  expect(first, 'a frame in contact').toBeDefined()
  return (first?.tLocal ?? Number.NaN) - touchdown
}

it('a taxiing B77L reporting 13.6 ft at rest is in contact', () => {
  const taxi = frames(unlearned, 'DEP1').filter((r) => TAXI_SEGMENTS.includes(r.truth.segment) && r.gs > 5)
  expect(taxi.length).toBeGreaterThan(1000)
  expect(taxi.filter((r) => r.inContact !== true).length, 'taxi frames out of contact').toBe(0)
})

const LEARNED_ROLLOUT_TITLE =
  'a learned A320 rollout enters contact on the frame a 0 ft aircraft does, ' +
  `within ${LEARNED_TOUCHDOWN_LAG_MAX_S} s of its reported touchdown`

it(LEARNED_ROLLOUT_TITLE, () => {
  const lag = touchdownLag(learned)
  expect(lag, 'contact entry against an aircraft that reads 0 ft at rest').toBe(touchdownLag(zeroRest))
  expect(Math.abs(lag), `contact ${lag.toFixed(2)} s after the reported touchdown`).toBeLessThanOrEqual(
    LEARNED_TOUCHDOWN_LAG_MAX_S,
  )
})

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

it(`an unlearned type's first arrival enters contact by lane B within ${LANE_B_TOUCHDOWN_LAG_MAX_S} s of touchdown`, () => {
  const lag = touchdownLag(unlearned)
  expect(lag, 'contact before the reported touchdown').toBeGreaterThanOrEqual(0)
  expect(lag, `contact ${lag.toFixed(2)} s after the reported touchdown`).toBeLessThanOrEqual(
    LANE_B_TOUCHDOWN_LAG_MAX_S,
  )
})

describe.each([
  ['an unlearned C17', () => learned],
  ['a learned B77L', () => unlearned],
])(`a low pass at ${LOW_PASS_FT} ft over the runway by %s`, (_name, result) => {
  it('never enters contact', () => {
    const low = frames(result(), 'GA1').filter((r) => r.truth.agl < LOW_PASS_CHECK_MAX_AGL_M)
    expect(low.length).toBeGreaterThan(100)
    expect(low.filter((r) => r.inContact === true).length, 'low-pass frames in contact').toBe(0)
  })
})

it("a learned A320's flare and its release at touchdown match an aircraft that reads 0 ft at rest", () => {
  const low = (result: ScenarioResult) =>
    frames(result, 'ARR1').filter(
      (r) => r.truth.segment === 'rollout' || (r.truth.segment === 'flare' && r.truth.agl < FLARE_CHECK_MAX_AGL_M),
    )
  const reference = new Map(low(zeroRest).map((r) => [r.frameTime, r.pitch]))
  const compared = low(learned).filter((r) => reference.has(r.frameTime))
  expect(compared.length).toBeGreaterThan(1000)
  const worst = compared.reduce((m, r) => Math.max(m, Math.abs(r.pitch - (reference.get(r.frameTime) ?? Number.NaN))), 0)
  expect(worst, `pitch differs by ${worst.toFixed(3)} deg`).toBeLessThanOrEqual(FLARE_PITCH_DIFF_MAX_DEG)
})

const FT = 0.3048
const A320_REST_M = RESTING_HEIGHTS_FT.A320 * FT
const B77L_REST_M = RESTING_HEIGHTS_FT.B77L * FT
const AIRBORNE_CHECK_MIN_AGL_M = 30 // above the 30 m over which the ground offset fades
const DRAWN_HEIGHT_DIFF_MAX_M = 1e-6
// Leaving contact 5 ft over rest, the clamp transition eases the 5 ft catch-up by 7% a frame, with the climb on top
const LIFTOFF_STEP_MAX_M = 5 * FT * 0.07 + 0.1
const HEIGHTLESS_ERR_MAX_M = 0.05
// vNAS has taken over from VATSIM once two of its samples are in and the display time has passed them
const VNAS_TAKEOVER_S = 5

/** Scenario second at which the harness starts a flight's vNAS feed: 20 s after its first VATSIM report. */
function vnasStartS(result: ScenarioResult, callsign: string): number {
  const flight = result.flights.find((f) => f.callsign === callsign)
  expect(flight, callsign).toBeDefined()
  return 3 + 15 * Math.ceil(((flight?.offset ?? 0) - 3) / 15) + 20
}

/** Frames once the vNAS feed, with its height, has taken over from VATSIM (two samples and the display delay). */
function vnasFrames(result: ScenarioResult, callsign: string): FrameRecord[] {
  const start = vnasStartS(result, callsign) + VNAS_TAKEOVER_S
  return frames(result, callsign).filter((r) => r.frameTime >= start)
}

/** Drawn height minus the same flight's drawn height in the 0 ft scenario, per frame both drew. */
function drawnOverZeroRest(result: ScenarioResult, callsign: string): { rec: FrameRecord; diff: number }[] {
  const reference = new Map(frames(zeroRest, callsign).map((r) => [r.frameTime, r.agl]))
  return vnasFrames(result, callsign)
    .filter((r) => reference.has(r.frameTime))
    .map((rec) => ({ rec, diff: rec.agl - (reference.get(rec.frameTime) ?? Number.NaN) }))
}

describe('lane C: drawn at the reported height less the resting height', () => {
  it("an airborne vNAS A320 with only its type's resting height, unconfirmed by its own samples, is drawn at its raw height", () => {
    // The 0 ft aircraft reads its raw height too, so the A320 is drawn its 9 ft resting height over it
    const airborne = drawnOverZeroRest(learned, 'ARR1').filter(
      ({ rec }) => rec.truth.agl > AIRBORNE_CHECK_MIN_AGL_M && rec.inContact === false,
    )
    expect(airborne.length).toBeGreaterThan(1000)
    const worst = airborne.reduce((m, { diff }) => Math.max(m, Math.abs(diff - A320_REST_M)), 0)
    expect(worst, `drawn ${worst.toFixed(3)} m off its raw height`).toBeLessThanOrEqual(DRAWN_HEIGHT_DIFF_MAX_M)
  })

  it('leaving contact, the A320 catches up no more than an aircraft reading 0 ft at rest, eased', () => {
    const recs = vnasFrames(learned, 'DEP1')
    const leave = recs.findIndex((r, i) => i > 0 && recs[i - 1].inContact === true && r.inContact === false)
    expect(leave, 'a frame leaving contact').toBeGreaterThan(0)
    const leaveAt = recs[leave].frameTime
    const around = drawnOverZeroRest(learned, 'DEP1').filter(({ rec }) => Math.abs(rec.frameTime - leaveAt) <= 1)
    expect(around.length).toBeGreaterThan(100)
    const worst = around.reduce((m, { diff }) => Math.max(m, Math.abs(diff)), 0)
    expect(worst, `drawn ${worst.toFixed(3)} m off the 0 ft aircraft`).toBeLessThanOrEqual(DRAWN_HEIGHT_DIFF_MAX_M)
    let maxStep = 0
    for (let i = 1; i < around.length; i++) maxStep = Math.max(maxStep, Math.abs(around[i].rec.agl - around[i - 1].rec.agl))
    expect(maxStep, `largest step between frames ${maxStep.toFixed(3)} m`).toBeLessThanOrEqual(LIFTOFF_STEP_MAX_M)
  })

  it('an airborne A320 is not drawn lower when another A320 teaches its type', () => {
    const airborne = drawnOverZeroRest(learnedMidFlight, 'GA1').filter(
      ({ rec }) => rec.truth.agl > AIRBORNE_CHECK_MIN_AGL_M && rec.inContact === false,
    )
    expect(airborne.length).toBeGreaterThan(1000)
    const worst = airborne.reduce((m, { diff }) => Math.max(m, Math.abs(diff - A320_REST_M)), 0)
    expect(worst, `drawn ${worst.toFixed(3)} m off its raw height`).toBeLessThanOrEqual(DRAWN_HEIGHT_DIFF_MAX_M)
  })

  it('a climbing B77L whose resting height is learned shows its reported altitude and is drawn the resting height lower', () => {
    const reported = new Map(frames(zeroRest, 'DEP1').map((r) => [r.frameTime, r.agl]))
    const airborne = vnasFrames(unlearned, 'DEP1').filter(
      (r) => r.truth.agl > AIRBORNE_CHECK_MIN_AGL_M && r.inContact === false && reported.has(r.frameTime),
    )
    expect(airborne.length).toBeGreaterThan(1000)
    const shownOff = airborne.reduce(
      (m, r) => Math.max(m, Math.abs(r.reportedAgl - ((reported.get(r.frameTime) ?? Number.NaN) + B77L_REST_M))),
      0,
    )
    expect(shownOff, `shown ${shownOff.toFixed(3)} m off the reported altitude`).toBeLessThanOrEqual(
      DRAWN_HEIGHT_DIFF_MAX_M,
    )
    const drawnOff = airborne.reduce((m, r) => Math.max(m, Math.abs(r.agl - (r.reportedAgl - B77L_REST_M))), 0)
    expect(drawnOff, `drawn ${drawnOff.toFixed(3)} m off the reported altitude less the resting height`).toBeLessThanOrEqual(
      DRAWN_HEIGHT_DIFF_MAX_M,
    )
  })

  it('a learned A320 seen only by VATSIM, without a height, is drawn at its reported height as before', () => {
    const heightless = frames(learned, 'ARR1').filter((r) => r.frameTime < vnasStartS(learned, 'ARR1'))
    expect(heightless.length).toBeGreaterThan(100)
    const worst = heightless.reduce((m, r) => Math.max(m, Math.abs(r.agl - (r.truth.agl + A320_REST_M))), 0)
    expect(worst, `drawn ${worst.toFixed(3)} m off its reported height`).toBeLessThanOrEqual(HEIGHTLESS_ERR_MAX_M)
  })
})

it(`an unlearned A320 on a level pass at ${LEVEL_PASS.ft} ft never enters contact`, () => {
  const low = frames(levelPass, 'GA1').filter((r) => r.truth.agl < LOW_PASS_CHECK_MAX_AGL_M)
  expect(low.filter((r) => r.truth.segment === 'level_pass').length, 'level-pass frames').toBeGreaterThan(400)
  expect(low.filter((r) => r.inContact === true).length, 'low-pass frames in contact').toBe(0)
})

// The terrain clamp draws an aircraft in contact this far over the ground (GROUND_AIRCRAFT_TERRAIN_OFFSET)
const CLAMPED_GROUND_M = 0.1
const EASE_QUARTER_S = 0.25
const EASE_QUARTER_LEFT_MIN = 0.5
const EASE_END_S = 1.0
const EASED_ERR_MAX_M = 0.05

it('an unlearned arrival eases down over 1 s once in contact', () => {
  const recs = frames(unlearned, 'ARR1')
  const entry = recs.findIndex((r) => r.inContact === true)
  expect(entry, 'a frame in contact').toBeGreaterThan(0)
  const contactAt = recs[entry].frameTime
  const d0 = recs[entry].agl
  const quarter = recs.find((r) => r.frameTime >= contactAt + EASE_QUARTER_S)
  expect(quarter?.agl, `drawn ${d0.toFixed(2)} m up on the contact frame`).toBeGreaterThan(EASE_QUARTER_LEFT_MIN * d0)
  const leave = recs.findIndex((r, i) => i > entry && r.inContact !== true)
  const settled = recs.slice(entry, leave < 0 ? recs.length : leave).filter((r) => r.frameTime >= contactAt + EASE_END_S)
  expect(settled.length).toBeGreaterThan(100)
  const worst = settled.reduce((m, r) => Math.max(m, Math.abs(r.agl - CLAMPED_GROUND_M)), 0)
  expect(worst, `drawn ${worst.toFixed(3)} m off the clamped ground`).toBeLessThanOrEqual(EASED_ERR_MAX_M)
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

it.each([
  [0.5, 0.5],
  [1, 1],
])('the ease without a resting height is at the same progress %s of its time at 20 fps and at 40 fps', async (part, expected) => {
  const { transitionProgress } = await import('@/hooks/interpolation/clampTransition')
  const progressAt = (frameMs: number) => {
    const transition = { progress: 0, easeStartedAt: 0 }
    for (let t = frameMs; t <= part * DROP_CONTACT_EASE_MS; t += frameMs) {
      transition.progress = transitionProgress(transition, t)
    }
    return transition.progress
  }
  expect(progressAt(50), 'at 20 fps').toBeCloseTo(expected, 9)
  expect(progressAt(25), 'at 40 fps').toBeCloseTo(expected, 9)
})

/** A stationary vNAS sample at second `t` reporting `heightFt`, as the timeline store takes it. */
function stoppedVnasSample(t: number, heightFt: number): AircraftObservation {
  const observedAt = Date.UTC(2026, 0, 1, 12, 0, 0) + t * 1000
  return {
    latitude: 37.72,
    longitude: -122.22,
    altitude: 10,
    heading: 90,
    groundspeed: 0,
    groundTrack: 90,
    headingIsTrue: true,
    onGround: true,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt,
    receivedAt: observedAt + 80,
    source: 'vnas',
    displayDelay: 1500,
    heightAboveGround: heightFt * FT,
  }
}

it("an aircraft decides contact by its own resting height, not its type's", async () => {
  // No scenario flies this type, so the two aircraft below are the only ones to teach it
  const type = 'A20N'
  const metadata: AircraftMetadata = { cid: 1, aircraftType: type, transponder: '1200', departure: null, arrival: null }
  const store = (await import('@/stores/aircraftTimelineStore')).useAircraftTimelineStore.getState()
  for (let t = 0; t < 9; t++) store.addObservation('REST9', stoppedVnasSample(t, 9), metadata)
  for (let t = 0; t < 3; t++) store.addObservation('REST0', stoppedVnasSample(t, 0), metadata)
  const updateContact = (await import('@/hooks/interpolation/groundContact')).updateContact
  // 6 ft over its own 0 ft is out of contact; over the type's 9 ft (in force beside three 9s and three 0s) it is -3 ft, in it
  expect(updateContact('REST0', heightOnly(6 * FT, type, 0)), 'REST0 at a raw 6 ft').toBe(false)
  expect(updateContact('REST9', heightOnly(6 * FT, type, 0)), 'REST9 at a raw 6 ft').toBe(true)
})

/** A stationary sample at second `t` from `source`, reporting `heightFt`; only a vNAS sample reports a height. */
function stoppedSample(source: AircraftDataSource, t: number, heightFt = 0): AircraftObservation {
  const observation: AircraftObservation = { ...stoppedVnasSample(t, heightFt), source }
  if (source !== 'vnas') delete observation.heightAboveGround
  return observation
}

/** A vNAS sample at second `t` of an aircraft rolling too fast to be a resting-height sample. */
const rollingVnasSample = (t: number): AircraftObservation => ({ ...stoppedVnasSample(t, 0), groundspeed: 10 })

const typed = (aircraftType: string | null): AircraftMetadata => ({
  cid: 1,
  aircraftType,
  transponder: '1200',
  departure: null,
  arrival: null,
})

const timelineStore = async () => (await import('@/stores/aircraftTimelineStore')).useAircraftTimelineStore
const restOf = async (callsign: string, type: string | null) =>
  (await import('@/utils/aircraft/restingHeight')).restingHeightFor(callsign, type)
// NaN while none is learned, so a closeness check cannot pass on null
const learnedRestOf = async (callsign: string, type: string | null) => (await restOf(callsign, type)) ?? Number.NaN

/**
 * Teach a type 9 ft through its own callsign, so an aircraft of that type that forgets its own 0 ft reads 9 ft: three
 * 0 ft samples of the aircraft beside the teacher's three leave the type at 9 ft, the one of the two middle in force.
 */
async function teachType(type: string): Promise<void> {
  const store = await timelineStore()
  for (let t = 0; t < 9; t++) store.getState().addObservation(`TEACH${type}`, stoppedSample('vnas', t, 9), typed(type))
}

// 115 kt east along the 37.72 degree parallel, in degrees of longitude a second
const LANDING_LONGITUDE_DEG_PER_S = (115 * 1852) / 3600 / (111_320 * Math.cos((37.72 * Math.PI) / 180))

/**
 * A vNAS sample at second `t` of an aircraft landing east at 115 kt, too fast to be a resting-height sample and moving,
 * so no bracket starts stopped.
 */
const landingVnasSample = (t: number, heightFt: number): AircraftObservation => ({
  ...stoppedVnasSample(t, heightFt),
  longitude: -122.22 + t * LANDING_LONGITUDE_DEG_PER_S,
  groundspeed: 115,
})

/**
 * Teach `type` a resting height of `ft` through parked samples that fill its sample window: enough aircraft named after
 * `teacher`, each giving the share of the window one callsign may hold.
 */
async function teachTypeAt(teacher: string, type: string, ft: number): Promise<void> {
  const store = await timelineStore()
  for (let i = 0; i < RESTING_HEIGHT_SAMPLE_WINDOW; i++) {
    const callsign = `${teacher}${Math.floor(i / RESTING_HEIGHT_MAX_SAMPLES_PER_CALLSIGN) + 1}`
    const t = i % RESTING_HEIGHT_MAX_SAMPLES_PER_CALLSIGN
    store.getState().addObservation(callsign, stoppedSample('vnas', t, ft), typed(type))
  }
}

/**
 * Land `callsign` of `type` on 1 Hz vNAS samples from second `fromS`, driving `updateContact` once per sample with the
 * frame the timeline store draws at its instant (`getInterpolatedState`): the settle run and the last two heights
 * ending at the sample.
 *
 * @returns Per sample, whether it is in contact and what is taken off its drawn height before any ease (m)
 */
async function landOnSamples(
  callsign: string,
  type: string,
  heightsFt: number[],
  fromS: number,
): Promise<{ inContact: boolean; offset: number }[]> {
  const store = await timelineStore()
  const { restOffsetTarget } = await import('@/hooks/interpolation/restOffset')
  const { updateContact } = await import('@/hooks/interpolation/groundContact')
  const drawnAt = (now: number) => store.getState().getInterpolatedState(callsign, now)
  return heightsFt.map((ft, i) => {
    const observation = landingVnasSample(fromS + i, ft)
    store.getState().addObservation(callsign, observation, typed(type))
    // Display time trails the clock by the display delay, which a frame drawn at the sample's instant measures
    const lag = observation.observedAt - (drawnAt(observation.observedAt)?.displayTime ?? Number.NaN)
    const frame = drawnAt(observation.observedAt + lag)
    if (frame === null || frame.displayTime !== observation.observedAt) {
      throw new Error(`${callsign} is not drawn at its sample ${fromS + i} s in (display time ${frame?.displayTime})`)
    }
    const inContact = updateContact(callsign, frame) === true
    const target = restOffsetTarget(callsign, frame)
    return { inContact, offset: target.rest * target.share }
  })
}

// QXE504's landing (tc3d246 live round 4): an E75L whose own simulator rests at 0.24 ft, while other E75Ls taught
// 6.78 ft
const QXE504_FT = [14.96, 8.5, 5.43, 2.87, 1.07, 0.77, 0.54]
const E75L_TYPE_REST_FT = 6.78
// An A320 resting at 9.1 ft lands, touching down on the 9.1 ft sample 3 s in
const A320_LANDING_FT = [20, 15, 11, 9.1, 9.2, 9.1]

describe("a resting height learned only from the aircraft's type (TC3D-397)", () => {
  it('lets an aircraft resting elsewhere enter contact only once it settles, and is not taken off its drawn height', async () => {
    const store = await timelineStore()
    for (let t = 0; t < 9; t++) {
      store.getState().addObservation('TEACHE75L', stoppedSample('vnas', t, E75L_TYPE_REST_FT), typed('E75L'))
    }
    const samples = await landOnSamples('QXE504', 'E75L', QXE504_FT, 0)
    // 8.5 and 5.43 ft are under the type's 6.78 ft plus the 3 ft entry
    expect(samples[1].inContact, 'in contact at 8.5 ft').toBe(false)
    expect(samples[2].inContact, 'in contact at 5.43 ft').toBe(false)
    // 0.77 and 0.54 ft are 0.23 ft apart but not within 1 ft of 6.78 ft, so lane B's settle on 2.87-0.54 ft enters
    expect(samples[samples.length - 1].inContact, 'in contact at the last sample, 0.54 ft').toBe(true)
    expect(samples[1].offset, 'taken off the drawn height at 8.5 ft (m)').toBe(0)
    expect(samples[2].offset, 'taken off the drawn height at 5.43 ft (m)').toBe(0)
  })

  it(`lets an aircraft resting at it enter contact within ${LEARNED_TOUCHDOWN_LAG_MAX_S} s of touchdown`, async () => {
    await teachType('A320')
    // Touchdown on the 9.1 ft sample, 3 s in
    const samples = await landOnSamples('ROLL397', 'A320', A320_LANDING_FT, 0)
    const first = samples.findIndex((s) => s.inContact)
    expect(first, 'a sample in contact').toBeGreaterThanOrEqual(0)
    expect(first - 3, 'seconds from touchdown to contact').toBeLessThanOrEqual(LEARNED_TOUCHDOWN_LAG_MAX_S)
    expect(samples[samples.length - 1].offset / FT, 'taken off the drawn height once settled (ft)').toBeCloseTo(9, 9)
  })

  it('drops a confirmation when the type changes, until two of its own samples confirm the new type', async () => {
    await teachTypeAt('SWAPTEACHA', 'A320', 9)
    await teachTypeAt('SWAPTEACHB', 'B77L', 13.6)
    const landed = await landOnSamples('SWAP397', 'A320', A320_LANDING_FT, 0)
    expect(landed[landed.length - 1].offset / FT, 'taken off as a confirmed A320 (ft)').toBeCloseTo(9, 9)
    // The simulator swaps to a B77L on the runway, still resting at 9.1 ft, then lifts off past 15 ft
    const swapped = await landOnSamples('SWAP397', 'B77L', [9.1, 15, 13.5, 13.6], A320_LANDING_FT.length)
    expect(swapped[0].offset / FT, 'taken off at 9.1 ft as a B77L (ft)').toBeLessThanOrEqual(9.1 + 1e-6)
    // 15 ft is 1.4 ft over the B77L's 13.6 ft but 5.9 ft over the 9.1 ft it rested at
    expect(swapped[1].inContact, 'in contact at 15 ft as a B77L').toBe(false)
    expect(swapped[1].offset / FT, 'taken off at 15 ft as a B77L (ft)').toBeLessThanOrEqual(9.1 + 1e-6)
    expect(swapped[3].offset / FT, 'taken off once 13.5 and 13.6 ft confirm the B77L (ft)').toBeCloseTo(13.6, 9)
  })

  it("drops a confirmation when other aircraft of the type move the type's resting height over 1 ft", async () => {
    await teachTypeAt('MOVETEACHA', 'A320', 9)
    const landed = await landOnSamples('MOVE397', 'A320', A320_LANDING_FT, 0)
    expect(landed[landed.length - 1].offset / FT, 'taken off as a confirmed A320 (ft)').toBeCloseTo(9, 9)
    await teachTypeAt('MOVETEACHB', 'A320', 11)
    expect(await learnedRestOf('NONE397', 'A320'), "the A320's resting height after the move (m)").toBeCloseTo(11 * FT, 9)
    const rolling = await landOnSamples('MOVE397', 'A320', [9.1, 9.1], A320_LANDING_FT.length)
    // Its own 9.1 ft samples are 1.9 ft under the A320's 11 ft, so they confirm nothing
    for (const [i, s] of rolling.entries()) {
      expect(s.offset / FT, `taken off at its ${i + 1}th 9.1 ft sample after the move (ft)`).toBeLessThanOrEqual(9.1 + 1e-6)
    }
  })

  it("drops a confirmation when the type changes to one whose resting height is within 1 ft of the confirmed one", async () => {
    await teachTypeAt('KEYTEACHA', 'A320', 9)
    await teachTypeAt('KEYTEACHB', 'A21N', 9.8)
    const landed = await landOnSamples('KEY397', 'A320', A320_LANDING_FT, 0)
    expect(landed[landed.length - 1].offset / FT, 'taken off as a confirmed A320 (ft)').toBeCloseTo(9, 9)
    // The A21N's 9.8 ft is 0.8 ft over the A320's confirmed 9 ft; its own 8.6 ft samples are 1.2 ft under it
    const swapped = await landOnSamples('KEY397', 'A21N', [8.6, 8.6], A320_LANDING_FT.length)
    for (const [i, s] of swapped.entries()) {
      expect(s.offset / FT, `taken off at its ${i + 1}th 8.6 ft sample as an A21N (ft)`).toBeLessThanOrEqual(9.2 + 1e-6)
    }
  })
})

/** A frame as `updateContact` reads it, its last two heights (ft) the pair a type resting height settles on. */
const typeFrame = (
  heightFt: number,
  aircraftType: string,
  displayTime: number,
  lastTwoFt: [number, number],
  anchorOffsetMs = 0,
) => ({
  heightAboveGround: heightFt * FT,
  aircraftType,
  displayTime,
  settleRun: undefined,
  bracketStartStopped: false,
  displayAnchorOffsetMs: anchorOffsetMs,
  lastTwoHeights: { previous: lastTwoFt[0] * FT, newest: lastTwoFt[1] * FT },
})

/** What is taken off an aircraft's drawn reported height before any ease (m): `restOffsetTarget`. */
async function restOffsetFor(callsign: string, type: string, heightFt: number): Promise<number> {
  const { restOffsetTarget } = await import('@/hooks/interpolation/restOffset')
  const target = restOffsetTarget(callsign, { heightAboveGround: heightFt * FT, aircraftType: type })
  return target.rest * target.share
}

describe('a confirmed type resting height and a seek', () => {
  it('keeps it on a frame whose display time and anchor offset move together by 3 s', async () => {
    const type = 'A325'
    await teachTypeAt('ANCHORTEACH', type, 9)
    const { updateContact } = await import('@/hooks/interpolation/groundContact')
    const callsign = 'ANCHOR397'
    expect(updateContact(callsign, typeFrame(9.1, type, 0, [9.1, 9.1])), 'in contact at rest').toBe(true)
    expect(await restOffsetFor(callsign, type, 9.1), 'confirmed at rest: the type resting height (m)').toBeCloseTo(
      9 * FT,
      9,
    )
    // One frame 3 s on: display time and its anchor offset moved together, so it is no seek; the pair settles on nothing
    expect(updateContact(callsign, typeFrame(12, type, 3000, [15, 16], 3000)), 'in contact at 12 ft').toBe(true)
    expect(await restOffsetFor(callsign, type, 12), 'kept through the anchor-corrected move (m)').toBeCloseTo(9 * FT, 9)
    // One ordinary step after the anchor move: the kept confirmation holds the moved anchor offset
    expect(updateContact(callsign, typeFrame(12, type, 3100, [15, 16], 3000)), 'in contact a step on').toBe(true)
    expect(await restOffsetFor(callsign, type, 12), 'kept a step after the move (m)').toBeCloseTo(9 * FT, 9)
  })

  it('drops it on a frame whose display time alone moves by 3 s', async () => {
    const type = 'A326'
    await teachTypeAt('SEEKTEACH', type, 9)
    const { updateContact } = await import('@/hooks/interpolation/groundContact')
    const callsign = 'SEEK397'
    expect(updateContact(callsign, typeFrame(9.1, type, 0, [9.1, 9.1])), 'in contact at rest').toBe(true)
    expect(await restOffsetFor(callsign, type, 9.1), 'confirmed at rest: the type resting height (m)').toBeCloseTo(
      9 * FT,
      9,
    )
    // Display time alone moves 3 s on with the anchor offset unmoved: a seek. At 60 ft raw out of contact, under the
    // 100 ft drop height, nothing is taken off only if the seek dropped the confirmation
    expect(updateContact(callsign, typeFrame(60, type, 3000, [60, 60])), 'out of contact at 60 ft raw').toBe(false)
    expect(await restOffsetFor(callsign, type, 60), 'dropped by the seek (m)').toBe(0)
  })
})

// Rest at 9.1 ft, a 10 ft/s climb through 100 ft to 139 ft and back down, then rest at 9.1 ft again (1 Hz samples, ft)
const TYPE_REST_SAMPLES_FT = [9.1, 9.1, 9.1, 9.1]
const TYPE_CLIMB_UP_FT = [19, 29, 39, 49, 59, 69, 79, 89, 99, 109, 119, 129, 139]
const TYPE_CLIMB_DOWN_FT = TYPE_CLIMB_UP_FT.slice(0, -1).reverse()
const TYPE_CLIMB_FT = [...TYPE_REST_SAMPLES_FT, ...TYPE_CLIMB_UP_FT, ...TYPE_CLIMB_DOWN_FT, ...TYPE_REST_SAMPLES_FT]
// Sample index of the first and the second rest sample after the descent, whose pair confirms the type's height again
const TYPE_REST_AGAIN_INDEX = TYPE_REST_SAMPLES_FT.length + TYPE_CLIMB_UP_FT.length + TYPE_CLIMB_DOWN_FT.length

// 140 kt east along the 37.72 degree parallel, in degrees of longitude a second, so no bracket starts stopped
const MOVING_LONGITUDE_DEG_PER_S = (140 * 1852) / 3600 / (111_320 * Math.cos((37.72 * Math.PI) / 180))

/** A moving vNAS sample at second `t` reporting `heightFt` above ground, at 1000 m up so no ground blend applies. */
function movingSample(t: number, heightFt: number): AircraftObservation {
  return {
    ...stoppedVnasSample(t, heightFt),
    longitude: -122.22 + t * MOVING_LONGITUDE_DEG_PER_S,
    groundspeed: 140,
    altitude: 1000 + heightFt * FT,
  }
}

// Drawn frames come at least this far apart (ms)
const LOOP_FRAME_MS = Math.ceil(1000 / 60)

/** A frame of the interpolation loop: its drawn time, raw height (ft), what is taken off the reported height (m). */
interface DrawnRestFrame {
  time: number
  rawFt: number
  offsetM: number
  inContact: boolean | null
}

/**
 * Draw an aircraft live at 60 Hz over 1 Hz moving vNAS samples `heightsFt`, its type taught 9 ft first, to 3 s past
 * the last sample. Returns the frames the loop draws.
 */
async function drawTypeClimb(callsign: string, type: string, heightsFt: number[]): Promise<DrawnRestFrame[]> {
  vi.resetModules()
  const { recordRestingSample } = await import('@/utils/aircraft/restingHeight')
  for (let i = 0; i < 3; i++) recordRestingSample(`${type}TEACH`, type, 9 * FT, 0, 'vnas')
  await import('@/stores/vnasStore')
  const { useAircraftTimelineStore } = await import('@/stores/aircraftTimelineStore')
  const { useVatsimStore } = await import('@/stores/vatsimStore')
  const { useAircraftInterpolation } = await import('@/hooks/useAircraftInterpolation')
  const previousRaf = globalThis.requestAnimationFrame
  let armed: ((t: number) => void) | null = null
  ;(globalThis as Record<string, unknown>).requestAnimationFrame = (cb: (t: number) => void) => {
    armed = cb
    return 1
  }
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    useVatsimStore.setState({ referencePosition: { latitude: 37.72, longitude: -122.22 } })
    // biome-ignore lint/correctness/useHookAtTopLevel: this is the interpolation singleton, driven outside React
    const map = useAircraftInterpolation()
    const samples = heightsFt.map((ft, i) => movingSample(i, ft))
    const metadata = typed(type)
    const store = useAircraftTimelineStore.getState()
    const base = Date.UTC(2026, 0, 1, 12, 0, 0)
    const end = base + samples.length * 1000 + 3000
    const recs: DrawnRestFrame[] = []
    let fed = 0
    for (let i = 0; base + Math.round((i * 1000) / 60) <= end; i++) {
      const now = base + Math.round((i * 1000) / 60)
      vi.setSystemTime(now)
      while (fed < samples.length && samples[fed].receivedAt <= now) {
        store.addObservation(callsign, samples[fed++], metadata)
      }
      const cb = armed
      armed = null
      if (!cb) throw new Error('interpolation loop did not re-arm requestAnimationFrame')
      cb(0)
      const entry = map.get(callsign)
      if (entry === undefined) continue
      const raw = entry.heightAboveGround
      recs.push({
        time: entry.displayTime - base,
        rawFt: raw === null ? Number.NaN : raw / FT,
        offsetM: entry.reportedAltitude - entry.interpolatedAltitude,
        inContact: entry.inContact,
      })
    }
    return recs
  } finally {
    globalThis.requestAnimationFrame = previousRaf
    vi.useRealTimers()
  }
}

describe('a confirmed type resting height on a climb and a contact hold', () => {
  it('keeps it out of contact at 60 ft raw', async () => {
    const type = 'A328'
    await teachTypeAt('SIXTYTEACH', type, 9)
    const { updateContact } = await import('@/hooks/interpolation/groundContact')
    const callsign = 'SIXTY397'
    expect(updateContact(callsign, typeFrame(9.1, type, 0, [9.1, 9.1])), 'in contact at rest').toBe(true)
    expect(updateContact(callsign, typeFrame(60, type, 1000, [9.1, 60])), 'out of contact at 60 ft raw').toBe(false)
    expect(await restOffsetFor(callsign, type, 60), 'taken off at 60 ft raw: the whole type height (m)').toBeCloseTo(
      9 * FT,
      9,
    )
  })

  it('keeps it while a contact hold holds the aircraft in contact at 150 ft', async () => {
    const type = 'A329'
    await teachTypeAt('HOLDTEACH', type, 9)
    const { updateContact } = await import('@/hooks/interpolation/groundContact')
    const callsign = 'HOLD397'
    expect(updateContact(callsign, typeFrame(9.1, type, 0, [9.1, 9.1])), 'in contact at rest').toBe(true)
    // A stopped bracket's exit starts a contact hold, which keeps it in contact past 100 ft
    const burst = { ...typeFrame(150, type, 1000, [9.1, 150]), bracketStartStopped: true }
    expect(updateContact(callsign, burst), 'held in contact at 150 ft').toBe(true)
    expect(await restOffsetFor(callsign, type, 150), 'kept through the hold: the whole type height (m)').toBeCloseTo(
      9 * FT,
      9,
    )
    const held = { ...typeFrame(150, type, 1166, [150, 150]), bracketStartStopped: true }
    expect(updateContact(callsign, held), 'still held a frame on').toBe(true)
    expect(await restOffsetFor(callsign, type, 150), 'still kept a frame on (m)').toBeCloseTo(9 * FT, 9)
  })

  it('drops it above 100 ft out of contact, easing it out over 0.25 s, and confirms it again at rest', async () => {
    const recs = await drawTypeClimb('CLIMB397', 'A327', TYPE_CLIMB_FT)
    const restM = 9 * FT
    const drop = recs.findIndex((r) => r.rawFt > DROP_CONTACT_REST_DROP_HEIGHT_METERS / FT)
    expect(drop, 'a frame above 100 ft raw').toBeGreaterThan(0)
    const sixty = recs.slice(0, drop).filter((r) => r.rawFt >= 55 && r.rawFt <= 65)
    expect(sixty.length, 'frames climbing through 60 ft raw').toBeGreaterThan(30)
    for (const r of sixty) {
      expect(r.inContact, `in contact at ${r.rawFt.toFixed(1)} ft raw`).toBe(false)
      expect(r.offsetM, `taken off at ${r.rawFt.toFixed(1)} ft raw: the confirmed height (m)`).toBeCloseTo(restM, 6)
    }
    // The frame above 100 ft out of contact drops it: that frame still takes off all of it, then it eases out
    const dropped = recs[drop]
    expect(dropped.inContact, 'in contact above 100 ft raw').toBe(false)
    expect(dropped.offsetM, 'taken off on the drop frame: still the confirmed height (m)').toBeCloseTo(restM, 6)
    const during = recs.slice(drop).filter((r) => r.time - dropped.time <= RESTING_HEIGHT_EASE_MS)
    let largestStep = 0
    for (let i = 1; i < during.length; i++) {
      largestStep = Math.max(largestStep, Math.abs(during[i].offsetM - during[i - 1].offsetM))
    }
    expect(largestStep, `largest step ${largestStep.toFixed(4)} m while easing out`).toBeLessThanOrEqual(
      (restM * LOOP_FRAME_MS) / RESTING_HEIGHT_EASE_MS + 1e-6,
    )
    const eased = recs.filter(
      (r) => r.time - dropped.time >= RESTING_HEIGHT_EASE_MS && r.time < TYPE_REST_AGAIN_INDEX * 1000,
    )
    expect(eased.length, 'frames once eased and before the aircraft is back at rest').toBeGreaterThan(120)
    const off = eased.reduce((m, r) => Math.max(m, Math.abs(r.offsetM)), 0)
    expect(off, `taken off once eased: ${off.toFixed(6)} m`).toBeLessThanOrEqual(1e-6)
    // Two samples back at rest confirm the type resting height again
    const from = (TYPE_REST_AGAIN_INDEX + 1) * 1000 + RESTING_HEIGHT_EASE_MS
    const again = recs.filter((r) => r.time >= from)
    expect(again.length, 'frames after the two rest samples and the ease').toBeGreaterThan(120)
    const gone = again.reduce((m, r) => Math.max(m, Math.abs(r.offsetM - restM)), 0)
    expect(gone, `taken off again at rest: ${gone.toFixed(6)} m off the type height`).toBeLessThanOrEqual(1e-6)
    expect(again.filter((r) => r.inContact === true).length, 'frames in contact again at rest').toBe(again.length)
  })
})

/** Each case below flies its own callsign and types, which no scenario teaches. */
describe("a vNAS aircraft's type while VATSIM files another", () => {
  it('a vNAS/VATSIM type flip keeps the vNAS type and its own resting height', async () => {
    const store = await timelineStore()
    const typeOf = () => store.getState().timelines.get('WAT2918')?.metadata.aircraftType ?? null
    for (let t = 0; t < 9; t++) store.getState().addObservation('B77LREST', stoppedSample('vnas', t, 13.6), typed('B77L'))
    await teachType('B77W')
    for (let t = 0; t < 3; t++) store.getState().addObservation('WAT2918', stoppedSample('vnas', t, 0), typed('B77W'))
    for (let t = 3; t <= 60; t++) {
      if (t % 15 === 0) {
        const observation = stoppedSample('vatsim', t + 0.5)
        store.getState().addObservationBatch([{ callsign: 'WAT2918', observation, metadata: typed('B77L') }])
      } else {
        store.getState().addObservation('WAT2918', rollingVnasSample(t), typed('B77W'))
      }
      expect(typeOf(), `the type at ${t} s`).toBe('B77W')
      expect(await learnedRestOf('WAT2918', typeOf()), `its resting height at ${t} s`).toBeCloseTo(0, 9)
    }
    const { updateContact } = await import('@/hooks/interpolation/groundContact')
    // Over its own 0 ft, 6 ft is out of contact; over B77W's 9 ft it would be -3 ft, in contact
    expect(updateContact('WAT2918', heightOnly(6 * FT, typeOf(), 0)), 'WAT2918 at a raw 6 ft').toBe(false)
  })

  it("vNAS samples feed the vNAS type's pool while VATSIM reports another type", async () => {
    const store = await timelineStore()
    store.getState().addObservation('POOL370', stoppedSample('vnas', 0, 7), typed('B744'))
    const observation = stoppedSample('vatsim', 0.5)
    store.getState().addObservationBatch([{ callsign: 'POOL370', observation, metadata: typed('B748') }])
    for (let t = 1; t < 3; t++) store.getState().addObservation('POOL370', stoppedSample('vnas', t, 7), typed(null))
    expect(await restOf('NONE370', 'B744'), "the vNAS type's").toBeCloseTo(7 * FT, 9)
    expect(await restOf('NONE370', 'B748'), "the flight-plan type's").toBeNull()
  })

  it('a vNAS sim swap forgets the resting height', async () => {
    const store = await timelineStore()
    const fileB762 = (t: number) => {
      const observation = stoppedSample('vatsim', t)
      store.getState().addObservationBatch([{ callsign: 'SWAP370', observation, metadata: typed('B762') }])
    }
    fileB762(0)
    for (let t = 1; t < 4; t++) store.getState().addObservation('SWAP370', stoppedSample('vnas', t, 0), typed('B762'))
    expect(await learnedRestOf('SWAP370', 'B762'), 'before the swap').toBeCloseTo(0, 9)
    store.getState().addObservation('SWAP370', stoppedSample('vnas', 4, 0), typed('B763'))
    expect(await restOf('SWAP370', 'B763'), 'after the swap').toBeNull()
    fileB762(4.5)
    expect(store.getState().timelines.get('SWAP370')?.metadata.aircraftType, 'the drawn type').toBe('B763')
    expect(await restOf('SWAP370', 'B763'), 'after the next flight plan').toBeNull()
  })

  it('a VATSIM refile while vNAS reports forgets nothing and keeps the drawn type', async () => {
    const store = await timelineStore()
    const file = (t: number, type: string) => {
      const observation = stoppedSample('vatsim', t)
      store.getState().addObservationBatch([{ callsign: 'REFILE370', observation, metadata: typed(type) }])
    }
    await teachType('A332')
    file(0, 'A332')
    for (let t = 1; t < 4; t++) store.getState().addObservation('REFILE370', stoppedSample('vnas', t, 0), typed('A332'))
    file(4, 'A333')
    expect(store.getState().timelines.get('REFILE370')?.metadata.aircraftType, 'the drawn type').toBe('A332')
    expect(await learnedRestOf('REFILE370', 'A332'), 'its resting height').toBeCloseTo(0, 9)
  })

  it('a VATSIM refile after vNAS has gone silent forgets nothing and keeps the vNAS type', async () => {
    const store = await timelineStore()
    const file = (t: number, type: string) => {
      const observation = stoppedSample('vatsim', t)
      store.getState().addObservationBatch([{ callsign: 'STALE370', observation, metadata: typed(type) }])
    }
    await teachType('A342')
    file(0, 'A342')
    for (let t = 1; t < 4; t++) store.getState().addObservation('STALE370', stoppedSample('vnas', t, 0), typed('A342'))
    file(15, 'A342')
    file(40, 'A343')
    expect(store.getState().timelines.get('STALE370')?.metadata.aircraftType, 'the drawn type').toBe('A342')
    expect(await learnedRestOf('STALE370', 'A342'), 'its resting height').toBeCloseTo(0, 9)
  })

  it('a VATSIM refile of an aircraft vNAS never named forgets and draws the new type', async () => {
    const store = await timelineStore()
    const file = (t: number, type: string) => {
      const observation = stoppedSample('vatsim', t)
      store.getState().addObservationBatch([{ callsign: 'UNNAMED370', observation, metadata: typed(type) }])
    }
    await teachType('A346')
    file(0, 'A346')
    for (let t = 1; t < 4; t++) store.getState().addObservation('UNNAMED370', stoppedSample('vnas', t, 0), typed(null))
    expect(await learnedRestOf('UNNAMED370', 'A346'), 'before the refile').toBeCloseTo(0, 9)
    file(4, 'A345')
    expect(store.getState().timelines.get('UNNAMED370')?.metadata.aircraftType, 'the drawn type').toBe('A345')
    expect(await restOf('UNNAMED370', 'A345'), 'after the refile').toBeNull()
  })

  it('vNAS going silent keeps the vNAS type and its resting height while VATSIM files another', async () => {
    const store = await timelineStore()
    const typeOf = () => store.getState().timelines.get('QUIET370')?.metadata.aircraftType ?? null
    const file = (t: number) => {
      const observation = stoppedSample('vatsim', t)
      store.getState().addObservationBatch([{ callsign: 'QUIET370', observation, metadata: typed('A359') }])
    }
    await teachType('A35K')
    file(0)
    for (let t = 1; t < 4; t++) store.getState().addObservation('QUIET370', stoppedSample('vnas', t, 0), typed('A35K'))
    // The last vNAS sample is at 3 s, so the last batch arrives after 62 s of vNAS silence
    for (let t = 15; t <= 65; t += 10) {
      file(t)
      expect(typeOf(), `the drawn type at ${t} s`).toBe('A35K')
      expect(await learnedRestOf('QUIET370', typeOf()), `its resting height at ${t} s`).toBeCloseTo(0, 9)
    }
  })

  it("the second source's first appearance with another type is not a change", async () => {
    const store = await timelineStore()
    await teachType('B39M')
    for (let t = 0; t < 3; t++) store.getState().addObservation('FIRST370', stoppedSample('vnas', t, 0), typed('B39M'))
    const observation = stoppedSample('vatsim', 3)
    store.getState().addObservationBatch([{ callsign: 'FIRST370', observation, metadata: typed('B38M') }])
    expect(store.getState().timelines.get('FIRST370')?.metadata.aircraftType, 'the drawn type').toBe('B39M')
    expect(await learnedRestOf('FIRST370', 'B39M'), 'its resting height').toBeCloseTo(0, 9)
  })

  it('a placeholder between two vNAS types keeps the drawn type through it', async () => {
    const store = await timelineStore()
    await teachType('E170')
    for (let t = 0; t < 3; t++) store.getState().addObservation('UNKN370', stoppedSample('vnas', t, 0), typed('E170'))
    store.getState().addObservation('UNKN370', stoppedSample('vnas', 3, 0), typed('UNKN'))
    expect(store.getState().timelines.get('UNKN370')?.metadata.aircraftType, 'the drawn type').toBe('E170')
    expect(await learnedRestOf('UNKN370', 'E170'), 'its resting height').toBeCloseTo(0, 9)
  })

  it('a placeholder between two vNAS types forgets the resting height at the second type', async () => {
    const store = await timelineStore()
    for (let t = 0; t < 3; t++) store.getState().addObservation('SWAP2370', stoppedSample('vnas', t, 0), typed('E190'))
    store.getState().addObservation('SWAP2370', stoppedSample('vnas', 3, 0), typed('UNKN'))
    store.getState().addObservation('SWAP2370', stoppedSample('vnas', 4, 0), typed('E195'))
    expect(store.getState().timelines.get('SWAP2370')?.metadata.aircraftType, 'the drawn type').toBe('E195')
    expect(await restOf('SWAP2370', 'E195'), 'its resting height').toBeNull()
  })

  it('VATSIM and RealTraffic types alternating on an aircraft vNAS never named forget nothing', async () => {
    const store = await timelineStore()
    const typeOf = () => store.getState().timelines.get('MIXED370')?.metadata.aircraftType ?? null
    const report = (source: AircraftDataSource, t: number, type: string) => {
      const observation = stoppedSample(source, t)
      store.getState().addObservationBatch([{ callsign: 'MIXED370', observation, metadata: typed(type) }])
    }
    await teachType('B37M')
    await teachType('B3XM')
    report('vatsim', 0, 'B37M')
    for (let t = 1; t < 4; t++) store.getState().addObservation('MIXED370', stoppedSample('vnas', t, 0), typed(null))
    // vNAS never names a type here, so each source's report is compared with that source's own last type only
    for (let t = 40; t < 46; t++) {
      if (t % 2 === 0) report('realtraffic', t, 'B3XM')
      else report('vatsim', t, 'B37M')
      expect(typeOf(), `the drawn type at ${t} s`).toBe(t % 2 === 0 ? 'B3XM' : 'B37M')
      expect(await learnedRestOf('MIXED370', typeOf()), `its resting height at ${t} s`).toBeCloseTo(0, 9)
    }
  })

  it("vNAS naming its first type after VATSIM's is not a change", async () => {
    const store = await timelineStore()
    await teachType('CRJ9')
    const observation = stoppedSample('vatsim', 0)
    store.getState().addObservationBatch([{ callsign: 'LATE370', observation, metadata: typed('CRJ7') }])
    for (let t = 1; t < 4; t++) store.getState().addObservation('LATE370', stoppedSample('vnas', t, 0), typed(null))
    store.getState().addObservation('LATE370', rollingVnasSample(4), typed('CRJ9'))
    expect(store.getState().timelines.get('LATE370')?.metadata.aircraftType, 'the drawn type').toBe('CRJ9')
    expect(await learnedRestOf('LATE370', 'CRJ9'), 'its resting height').toBeCloseTo(0, 9)
  })

  it('a vNAS drop of an aircraft VATSIM still lists keeps the vNAS type and its resting height', async () => {
    const store = await timelineStore()
    const { useVatsimStore } = await import('@/stores/vatsimStore')
    await teachType('B78X')
    for (let t = 0; t < 3; t++) store.getState().addObservation('KEEP370', stoppedSample('vnas', t, 0), typed('B78X'))
    const flightPlan = { aircraft_short: 'B789' } as PilotData['flight_plan']
    const pilot = { callsign: 'KEEP370', cid: 1, latitude: 37.72, longitude: -122.22, altitude: 30, heading: 90 }
    useVatsimStore.setState({
      allPilots: [{ ...pilot, groundspeed: 0, transponder: '1200', flight_plan: flightPlan } as PilotData],
      lastVatsimTimestamp: stoppedVnasSample(10, 0).observedAt,
      isPolling: true,
      lastUpdate: new Date(),
    })
    try {
      store.getState().dropSourceObservations('vnas', ['KEEP370'])
      const kept = store.getState().timelines.get('KEEP370')
      expect(kept?.observations.map((o) => o.source), 'the kept timeline').toEqual(['vatsim'])
      expect(kept?.metadata.aircraftType, 'the drawn type').toBe('B78X')
      expect(await learnedRestOf('KEEP370', 'B78X'), 'its resting height').toBeCloseTo(0, 9)
    } finally {
      useVatsimStore.setState({ allPilots: [], lastVatsimTimestamp: 0, isPolling: false, lastUpdate: null })
    }
  })

  it('a callsign dropped with its vNAS feed and seen again forgets the type vNAS named', async () => {
    const store = await timelineStore()
    for (let t = 0; t < 3; t++) store.getState().addObservation('DROP370', stoppedSample('vnas', t, 0), typed('B788'))
    store.getState().dropSourceObservations('vnas', ['DROP370'])
    expect(store.getState().timelines.has('DROP370'), 'its timeline').toBe(false)
    expect(await restOf('DROP370', null), 'its resting height').toBeNull()
    store.getState().addObservation('DROP370', stoppedSample('vnas', 10, 0), typed(null))
    expect(store.getState().timelines.get('DROP370')?.metadata.aircraftType, 'the drawn type').toBeNull()
  })

  it('a single vNAS sample is relayed with the type vNAS named, not the drawn one', async () => {
    const { registerBroadcastCallbacks } = await import('@/stores/aircraftTimelineStore')
    const store = await timelineStore()
    const relayed: (string | null)[] = []
    registerBroadcastCallbacks(
      (observations) => {
        for (const o of observations) if (o.callsign === 'RELAY370') relayed.push(o.metadata.aircraftType)
      },
      () => {},
    )
    try {
      const observation = stoppedSample('vatsim', 0)
      store.getState().addObservationBatch([{ callsign: 'RELAY370', observation, metadata: typed('B752') }])
      store.getState().addObservation('RELAY370', stoppedSample('vnas', 1, 0), typed(null))
      expect(store.getState().timelines.get('RELAY370')?.metadata.aircraftType, 'the drawn type').toBe('B752')
      expect(relayed, 'the relayed types').toEqual(['B752', null])
    } finally {
      registerBroadcastCallbacks(
        () => {},
        () => {},
      )
    }
  })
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

// The drawn-height ease against display time that goes back (TC3D-362). Each scenario draws an unlearned type on 1 Hz
// moving vNAS samples through the interpolation loop, in buffer replay so that the display time is the test's to set.
const EASE_TYPE = 'C5M'
const EASE_T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const EASE_FRAME_MS = 1000 / 60
const EASE_REPLAY_SPAN_MS = 600_000
const EASE_HELD_MAX_M = 0.01
const EASE_JOIN_MAX_M = 0.001
// Frames into an ease, 0.5 s of its 1 s
const EASE_MID_FRAMES = 30
// Ground that rises this much a frame from contact on, so that the clamped target moves during the ease
const EASE_RISE_M = 0.05
// An arrival that comes to rest at 12 ft
const EASE_ARRIVAL_FT = [60, 45, 32, 22, 14, 12, 12, 12, 12, 12, 12, 12, 12, 12]
// As `EASE_ARRIVAL_FT`, climbing away as soon as it is in contact
const EASE_BOUNCE_FT = [60, 45, 32, 22, 14, 12, 12, 12, 90, 130, 160, 190]
// Airborne at 60 ft for 150 s, then as `EASE_BOUNCE_FT`
const EASE_LONG_FT = [...Array.from({ length: 150 }, () => 60), ...EASE_BOUNCE_FT]

interface EaseFrame {
  /** Display time (ms after EASE_T0) */
  time: number
  height: number
  inContact: boolean | null
  /** Whether the drawn height heads for the ground more than the reported height (`groundBlendWeight` over 0.5) */
  clamped: boolean
}

/** A loaded app drawing one aircraft. */
interface EaseApp {
  /** Draw a frame at the clock `now` over flat terrain at `groundM` */
  frame: (now: number, groundM?: number) => EaseFrame | undefined
  /** Feed the samples received by `now` */
  feed: (now: number) => void
  /** Enter buffer replay, the clock at display time 0 */
  enterReplay: () => void
  /** Draw a replay frame at display time `ms` */
  replayAt: (ms: number, groundM?: number) => EaseFrame
}

/** Samples 1 s apart from second 0, one per height. */
const oneHz = (heightsFt: number[]) => heightsFt.map((ft, i) => landingVnasSample(i, ft))

/** Run `script` against a fresh app that has `callsign`'s `samples` to feed. */
async function easeApp<T>(callsign: string, samples: AircraftObservation[], script: (app: EaseApp) => T): Promise<T> {
  vi.resetModules()
  await import('@/stores/vnasStore')
  const { useAircraftTimelineStore } = await import('@/stores/aircraftTimelineStore')
  const { useVatsimStore } = await import('@/stores/vatsimStore')
  const { useReplayStore } = await import('@/stores/replayStore')
  const hook = {
    ...(await import('@/hooks/useAircraftInterpolation')),
    ...(await import('@/hooks/interpolation/terrainHeight')),
  }
  const previousRaf = globalThis.requestAnimationFrame
  let armed: ((t: number) => void) | null = null
  ;(globalThis as Record<string, unknown>).requestAnimationFrame = (cb: (t: number) => void) => {
    armed = cb
    return 1
  }
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(EASE_T0)
    useVatsimStore.setState({ referencePosition: { latitude: 37.72, longitude: -122.22 } })
    // biome-ignore lint/correctness/useHookAtTopLevel: this is the interpolation singleton, driven outside React
    const map = hook.useAircraftInterpolation()
    let fed = 0
    let start = Number.NaN
    const feed = (now: number) => {
      while (fed < samples.length && samples[fed].receivedAt <= now) {
        useAircraftTimelineStore.getState().addObservation(callsign, samples[fed++], typed(EASE_TYPE))
      }
    }
    const frame = (now: number, groundM = 0): EaseFrame | undefined => {
      vi.setSystemTime(now)
      const flat = { height: groundM, slopeDegrees: 0, latitude: 37.72, longitude: -122.22, paired: null }
      hook.setInterpolationTerrainData(new Map([[callsign, flat]]), 0)
      const cb = armed
      armed = null
      if (!cb) throw new Error('interpolation loop did not re-arm requestAnimationFrame')
      cb(0)
      const entry = map.get(callsign)
      if (entry === undefined) return undefined
      const { interpolatedAltitude: height, inContact, groundBlendWeight } = entry
      return { time: entry.displayTime - EASE_T0, height, inContact, clamped: groundBlendWeight > 0.5 }
    }
    const enterReplay = () => {
      const now = Math.max(Date.now(), samples[samples.length - 1].receivedAt)
      vi.setSystemTime(now)
      feed(now)
      useReplayStore.setState({ playbackMode: 'replay' }) // Drawn time trails the source's clock by the replay's fixed lag
      const probe = useAircraftTimelineStore.getState().getInterpolatedStates(now, null).get(callsign)
      start = EASE_T0 + (now - (probe?.displayTime ?? Number.NaN))
      const snapshot = (timestamp: number) => ({ ...replaySnapshotBase, timestamp, vatsimTimestamp: timestamp })
      useReplayStore.setState({
        playbackMode: 'replay',
        snapshots: [snapshot(start), snapshot(start + EASE_REPLAY_SPAN_MS)],
        currentIndex: 0,
      })
    }
    const replayAt = (ms: number, groundM = 0) => {
      useReplayStore.setState({ segmentProgress: ms / EASE_REPLAY_SPAN_MS })
      const drawn = frame(Date.now(), groundM)
      if (drawn === undefined) throw new Error(`${callsign} is not drawn at ${ms} ms`)
      return drawn
    }
    return script({ frame, feed, enterReplay, replayAt })
  } finally {
    useReplayStore.setState({ playbackMode: 'live', snapshots: [], currentIndex: 0, segmentProgress: 0 })
    globalThis.requestAnimationFrame = previousRaf
    vi.useRealTimers()
  }
}

const replaySnapshotBase = { aircraftStates: [], lastUpdateInterval: 15000 }
// Replay frames start while the arrival is still airborne
const EASE_FROM_MS = 2000

/**
 * Draw replay frames a frame apart until contact is `inContact`.
 *
 * @returns The frames, the last the first in that contact
 */
function drawUntil(app: EaseApp, inContact: boolean, fromMs: number): EaseFrame[] {
  const drawn: EaseFrame[] = []
  for (let i = 0; drawn[drawn.length - 1]?.inContact !== inContact; i++) {
    if (i > 3000) throw new Error(`contact was never ${inContact}`)
    drawn.push(app.replayAt(fromMs + i * EASE_FRAME_MS))
  }
  return drawn
}

/** Draw `count` replay frames a frame apart after display time `afterMs`. */
const drawOn = (app: EaseApp, afterMs: number, count: number) =>
  Array.from({ length: count }, (_, i) => app.replayAt(afterMs + (i + 1) * EASE_FRAME_MS))

/**
 * Draw the arrival to mid-way through its ease into contact.
 *
 * @returns The frame the ease starts on and the last one drawn
 */
function midEase(app: EaseApp) {
  app.enterReplay()
  const startFrame = drawUntil(app, true, EASE_FROM_MS).at(-1) as EaseFrame
  const mid = drawOn(app, startFrame.time, EASE_MID_FRAMES).at(-1) as EaseFrame
  return { startFrame, mid }
}

const rewoundInside = await easeApp('BACK1', oneHz(EASE_ARRIVAL_FT), (app) => {
  const { startFrame, mid } = midEase(app)
  const backMs = startFrame.time - 500
  const back = app.replayAt(backMs)
  const after = drawOn(app, backMs, 90)
  return { startFrame, mid, back, after }
})

const EASE_SEEK_BACK_MS = 5000
const exitSeek = await easeApp('BACK2', oneHz(EASE_BOUNCE_FT), (app) => {
  app.enterReplay()
  const entry = drawUntil(app, true, EASE_FROM_MS).at(-1) as EaseFrame
  const startFrame = drawUntil(app, false, entry.time + EASE_FRAME_MS).at(-1) as EaseFrame
  const mid = drawOn(app, startFrame.time, EASE_MID_FRAMES).at(-1) as EaseFrame
  const backMs = startFrame.time - EASE_SEEK_BACK_MS
  return { mid, back: app.replayAt(backMs), backMs }
})
// The same instant at first sight, which draws the target
const exitTarget = await easeApp('BACK2', oneHz(EASE_BOUNCE_FT), (app) => {
  app.enterReplay()
  return app.replayAt(exitSeek.backMs)
})

const EASE_REPLAY_ENTRY_MS = 10_000
const enteredReplay = await easeApp('BACK3', oneHz(EASE_LONG_FT), (app) => {
  const drawn: EaseFrame[] = []
  let contactAt = Number.NaN
  for (let now = EASE_T0; !(drawn.at(-1)?.time! >= contactAt + 500); now += EASE_FRAME_MS) {
    if (now - EASE_T0 > EASE_LONG_FT.length * 1000 + 30_000) throw new Error('never left contact')
    app.feed(now)
    const frame = app.frame(now)
    if (frame === undefined) continue
    if (Number.isNaN(contactAt) && drawn.at(-1)?.inContact === true && frame.inContact === false) contactAt = frame.time
    drawn.push(frame)
  }
  const mid = drawn.at(-1) as EaseFrame
  app.enterReplay()
  return { mid, replay: app.replayAt(EASE_REPLAY_ENTRY_MS) }
})
const replayTarget = await easeApp('BACK3', oneHz(EASE_LONG_FT), (app) => {
  app.enterReplay()
  return app.replayAt(EASE_REPLAY_ENTRY_MS)
})

const paused = await easeApp('BACK4', oneHz(EASE_ARRIVAL_FT), (app) => {
  const { mid } = midEase(app)
  const held = Array.from({ length: 5 }, () => {
    vi.setSystemTime(Date.now() + 2000)
    return app.replayAt(mid.time)
  })
  return { mid, held }
})

// The last sample at rest comes 0.5 s after the one before, so the climb away starts inside the ease into contact
const EASE_FLIP = [
  ...oneHz([60, 45, 32, 22, 14, 12, 12]),
  landingVnasSample(6.5, 12),
  ...[90, 130, 160, 190].map((ft, i) => landingVnasSample(7.5 + i, ft)),
]

const flippedBack = await easeApp('BACK5', EASE_FLIP, (app) => {
  app.enterReplay()
  const into = drawUntil(app, true, EASE_FROM_MS)
  const contactAt = (into.at(-1) as EaseFrame).time
  const drawn = [into.at(-1) as EaseFrame]
  for (let i = 1; drawn.at(-1)?.clamped === true; i++) {
    if (i > 3000) throw new Error('the clamp to the ground was never left')
    drawn.push(app.replayAt(contactAt + i * EASE_FRAME_MS, i * EASE_RISE_M))
  }
  return { contactAt, before: drawn.at(-2) as EaseFrame, first: drawn.at(-1) as EaseFrame }
})

// An arrival at rest just over the 16 ft of an entry, then under it: once in contact, it stays so over either height
const EASE_STEP_DOWN_FT = [...Array.from({ length: 10 }, () => 18), ...Array.from({ length: 8 }, () => 14.5)]
// The same heights at one position, which keeps the drawn position out of the case
const EASE_STEP_DOWN = oneHz(EASE_STEP_DOWN_FT).map((sample) => ({ ...sample, longitude: -122.22 }))
// Frames into the ease before the first step back
const EASE_EARLY_FRAMES = 20
const EASE_STEP_BACK_MS = 500
// The first step back lands this far before the start, so no step lands on the limit itself
const EASE_STEP_PAST_MS = 100

const steppedBack = await easeApp('BACK6', EASE_STEP_DOWN, (app) => {
  app.enterReplay()
  const startFrame = drawUntil(app, true, EASE_FROM_MS).at(-1) as EaseFrame
  const mid = drawOn(app, startFrame.time, EASE_EARLY_FRAMES).at(-1) as EaseFrame
  const steps = Array.from({ length: 13 }, (_, i) => {
    const beforeStartMs = EASE_STEP_PAST_MS + i * EASE_STEP_BACK_MS
    return { beforeStartMs, frame: app.replayAt(startFrame.time - beforeStartMs) }
  })
  return { mid, steps }
})
// The same ease run to its end, on the target it headed for
const steppedTarget = await easeApp('BACK6', EASE_STEP_DOWN, (app) => {
  app.enterReplay()
  const startFrame = drawUntil(app, true, EASE_FROM_MS).at(-1) as EaseFrame
  return drawOn(app, startFrame.time, 90).at(-1) as EaseFrame
})

describe('the ease when display time goes back inside it (TC3D-362)', () => {
  it('in steps of 500 ms: holds up to 2 s before its first start, then draws the target', () => {
    const { mid, steps } = steppedBack
    const target = steppedTarget
    expect(Math.abs(mid.height - target.height), 'mid-ease, off the target (m)').toBeGreaterThan(EASED_ERR_MAX_M)
    for (const { beforeStartMs, frame } of steps) {
      expect(frame.inContact, `in contact ${beforeStartMs} ms before the start`).toBe(true)
      const expected = beforeStartMs <= DROP_CONTACT_SEEK_MS ? mid.height : target.height
      const off = Math.abs(frame.height - expected)
      expect(off, `off ${beforeStartMs} ms before the start (m)`).toBeLessThanOrEqual(EASE_HELD_MAX_M)
    }
  })

  it('by 500 ms before its start: holds the drawn height on that frame and eases anew over 1 s', () => {
    const { startFrame, mid, back, after } = rewoundInside
    const target = (after.at(-1) as EaseFrame).height
    expect(Math.abs(mid.height - target), 'mid-ease, still off the target (m)').toBeGreaterThan(EASED_ERR_MAX_M)
    expect(Math.abs(back.height - mid.height), 'moved on the step back (m)').toBeLessThanOrEqual(EASE_HELD_MAX_M)
    expect(back.time, 'stepped back before the start').toBeLessThan(startFrame.time)
    const soon = after[9]
    expect(Math.abs(soon.height - target), 'off the target 10 frames on (m)').toBeLessThan(Math.abs(back.height - target))
    const done = after.find((f) => f.time >= back.time + DROP_CONTACT_EASE_MS) as EaseFrame
    expect(Math.abs(done.height - target), 'off the target 1 s on (m)').toBeLessThanOrEqual(EASED_ERR_MAX_M)
  })

  it('by 5 s before its start: draws the target on that frame', () => {
    const { mid, back } = exitSeek
    expect(Math.abs(mid.height - exitTarget.height), 'mid-ease, off the target (m)').toBeGreaterThan(EASED_ERR_MAX_M)
    expect(back.inContact, 'out of contact on either side of the seek').toBe(false)
    expect(Math.abs(back.height - exitTarget.height), 'off the target (m)').toBeLessThanOrEqual(EASE_HELD_MAX_M)
  })

  it('by entering buffer replay minutes back: draws the target on the first replay frame', () => {
    const { mid, replay } = enteredReplay
    expect(mid.time - replay.time, 'display time gone back (ms)').toBeGreaterThan(120_000)
    expect(Math.abs(mid.height - replayTarget.height), 'mid-ease, off the target (m)').toBeGreaterThan(EASED_ERR_MAX_M)
    expect(Math.abs(replay.height - replayTarget.height), 'off the target (m)').toBeLessThanOrEqual(EASE_HELD_MAX_M)
  })

  it('runs on display time: the height holds while it is paused and the clock goes on', () => {
    const { mid, held } = paused
    expect(Math.max(...held.map((f) => Math.abs(f.height - mid.height))), 'moved while paused (m)').toBeLessThan(1e-9)
  })

  it('restarted by contact flipping back, starts from the height drawn on the frame before', () => {
    const { contactAt, before, first } = flippedBack
    expect(first.time - contactAt, 'clamp left inside the ease (ms)').toBeLessThan(DROP_CONTACT_EASE_MS)
    expect(Math.abs(first.height - before.height), 'jump at the restart (m)').toBeLessThanOrEqual(EASE_JOIN_MAX_M)
  })
})

/** A stopped vNAS sample at second `t` and 9 ft whose groundspeed is a seed. */
const seededSample = (t: number): AircraftObservation => ({ ...stoppedSample('vnas', t, 9), groundspeedIsSeed: true })

describe('a sample whose groundspeed is only a seed', () => {
  /** Neither the aircraft nor another of its type has learned a resting height. */
  async function expectNothingLearned(callsign: string, type: string): Promise<void> {
    expect(await restOf(callsign, type), 'the aircraft').toBeNull()
    expect(await restOf('NONE753', type), 'its type').toBeNull()
  }

  async function expectNineFeetLearned(callsign: string, type: string): Promise<void> {
    expect(await learnedRestOf(callsign, type), 'the aircraft').toBeCloseTo(9 * FT, 9)
    expect(await learnedRestOf('NONE753', type), 'its type').toBeCloseTo(9 * FT, 9)
  }

  it('teaches nothing through addObservation', async () => {
    const store = await timelineStore()
    for (let t = 0; t < 3; t++) store.getState().addObservation('SEED753', seededSample(t), typed('BE20'))
    await expectNothingLearned('SEED753', 'BE20')

    for (let t = 3; t < 6; t++) store.getState().addObservation('SEED753', stoppedSample('vnas', t, 9), typed('BE20'))
    await expectNineFeetLearned('SEED753', 'BE20')
  })

  it('teaches nothing through addObservationBatch', async () => {
    const store = await timelineStore()
    const file753 = (observation: AircraftObservation) => {
      store.getState().addObservationBatch([{ callsign: 'BATCH753', observation, metadata: typed('GLF6') }])
    }
    for (let t = 0; t < 3; t++) file753(seededSample(t))
    await expectNothingLearned('BATCH753', 'GLF6')

    for (let t = 3; t < 6; t++) file753(stoppedSample('vnas', t, 9))
    await expectNineFeetLearned('BATCH753', 'GLF6')
  })

  it('teaches nothing through loadImportedTimelines', async () => {
    const store = await timelineStore()
    const load = (observations: AircraftObservation[]) => {
      const lastReceivedAt = observations[observations.length - 1].receivedAt
      const entry = { callsign: 'LOAD753', observations, metadata: typed('CL60'), lastSource: 'vnas' as const }
      store.getState().loadImportedTimelines([{ ...entry, lastReceivedAt }])
    }
    load([0, 1, 2].map(seededSample))
    await expectNothingLearned('LOAD753', 'CL60')

    load([3, 4, 5].map((t) => stoppedSample('vnas', t, 9)))
    await expectNineFeetLearned('LOAD753', 'CL60')
  })
})
