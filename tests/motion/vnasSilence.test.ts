// @vitest-environment node
/**
 * vNAS sends nothing for an aircraft that stands still. When its last sample is under 2 kt the silence is parking:
 * the aircraft is held where that sample put it, with no extrapolation, and the silent interval stays out of the
 * display delay. A moving aircraft that goes quiet, and every VATSIM aircraft, still extrapolate; a taxiing vNAS one slows
 * to a stand (`samplesEnd.test.ts`). A silent
 * aircraft VATSIM still lists with reports too old to store outlives the 30 s timeout: while listed when parked, up to
 * 60 s when moving. A sample that arrives late takes its place by observed time and moves nothing back.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DYNAMIC_DELAY_JITTER_BUFFER_MS, SOURCE_DISPLAY_DELAYS } from '@/constants/aircraft-timeline'
import type {
  AircraftDataSource,
  AircraftMetadata,
  AircraftObservation,
  DynamicDelayState,
  TimelineInterpolationResult,
} from '@/types/aircraft-timeline'
import { resetRestingHeightsForTests } from '@/utils/aircraft/restingHeight'
import { knotsToMps } from '@/utils/coordinates'

const T0= Date.UTC(2026, 0, 1, 12, 0, 0)
const FRAME_MS = 1000 / 60
const CS = 'AAL1'
const METADATA = { cid: 1, aircraftType: 'B738', transponder: '1200', departure: null, arrival: null }
const KTS = knotsToMps(1)
const LAT = 37.72
const LON = -122.22
const M_PER_DEG_LAT = 111320
const M_PER_DEG_LON = 111320 * Math.cos((LAT * Math.PI) / 180)
const VNAS_RECEIVE_LAG_MS = 80
const VATSIM_RECEIVE_LAG_MS = 500
const PARKED_SILENCE_MS = 25_000
const HOLD_TOLERANCE_M = 0.01
const EXTRAPOLATION_TOLERANCE_M = 0.05
// 15 kt moves 0.13 m per 60 fps frame; catching up the 7.7 m the repeated sample cost at about twice that is
// smooth. A hold at the repeated sample would stand still for the gap and then cover about 31 m in 1 s.
const RESUME_STEP_MAX_M = 0.3
// A 1 Hz stream received at a constant lag has every receive interval at exactly 1000 ms, so calculateTargetDelay
// (maximum interval plus the jitter buffer) gives 1150 ms. The 25 s silence counted as an interval would give
// min(20 s, 25.15 s) = 20 s.
const ONE_HZ_TARGET_MS = 1000 + DYNAMIC_DELAY_JITTER_BUFFER_MS

// The store graph loads cold at the top level, where collection runs it with no timeout (tests/setup/hookBudget.ts).
// vnasStore registers a removal listener at module init; loading it first resolves the store import cycle in the same
// order the app does.
const { useVnasStore } = await import('@/stores/vnasStore')
const tl = {
  ...(await import('@/stores/aircraftTimelineStore')),
  ...(await import('@/stores/timeline/vnasStillness')),
}
const { useReplayStore } = await import('@/stores/replayStore')
const { exportDiagnostic } = await import('@/services/DiagnosticService')

beforeEach(() => {
  tl.useAircraftTimelineStore.getState().clear()
  resetRestingHeightsForTests()
})

afterEach(() => {
  vi.useRealTimers()
})

/** One eastbound sample `eastM` metres from the origin at scenario second `t`. */
function sample(source: AircraftDataSource, t: number, eastM: number, groundspeed: number): AircraftObservation {
  const observedAt = T0 + t * 1000
  return {
    latitude: LAT,
    longitude: LON + eastM / M_PER_DEG_LON,
    altitude: 10,
    heading: 90,
    groundspeed,
    groundTrack: source === 'vnas' ? 90 : null,
    headingIsTrue: true,
    onGround: true,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt,
    receivedAt: observedAt + (source === 'vnas' ? VNAS_RECEIVE_LAG_MS : VATSIM_RECEIVE_LAG_MS),
    source,
    displayDelay: SOURCE_DISPLAY_DELAYS[source],
    ...(source === 'vnas' ? { heightAboveGround: 0 } : {}),
  }
}

/** A vNAS stream at 1 Hz for seconds 0..lastT, moving east at a constant speed. */
function steadyVnas(lastT: number, speedKts: number): AircraftObservation[] {
  const out: AircraftObservation[] = []
  for (let t = 0; t <= lastT; t++) out.push(sample('vnas', t, speedKts * KTS * t, speedKts))
  return out
}

interface Frame {
  now: number
  result: TimelineInterpolationResult
  delay: DynamicDelayState | undefined
}

/** Feeds each sample once its receive time has passed and interpolates a 60 fps frame, up to `untilMs` after T0. */
function run(samples: AircraftObservation[], untilMs: number): Frame[] {
  return runAs(METADATA, samples, untilMs)
}

/** `run` for an aircraft with the given metadata. */
function runAs(metadata: AircraftMetadata, samples: AircraftObservation[], untilMs: number): Frame[] {
  return drive((obs) => tl.useAircraftTimelineStore.getState().addObservation(CS, obs, metadata), samples, untilMs)
}

/** `run` with each sample stored through `add`. */
function drive(add: (obs: AircraftObservation) => void, samples: AircraftObservation[], untilMs: number): Frame[] {
  const store = tl.useAircraftTimelineStore
  const frames: Frame[] = []
  let next = 0
  for (let f = 0; f * FRAME_MS <= untilMs; f++) {
    const now = T0 + f * FRAME_MS
    while (next < samples.length && samples[next].receivedAt <= now) {
      add(samples[next])
      next++
    }
    const result = store.getState().getInterpolatedStates(now, null).get(CS)
    if (result) frames.push({ now, result, delay: store.getState().dynamicDelays.get(CS) })
  }
  return frames
}

function eastOf(position: { longitude: number }): number {
  return (position.longitude - LON) * M_PER_DEG_LON
}

function metresBetween(result: TimelineInterpolationResult, obs: AircraftObservation): number {
  const east = (result.longitude - obs.longitude) * M_PER_DEG_LON
  const north = (result.latitude - obs.latitude) * M_PER_DEG_LAT
  return Math.hypot(east, north)
}

/** Frames whose displayed instant is past the given sample, up to the end of the silence after it. */
function pastSample(frames: Frame[], last: AircraftObservation): Frame[] {
  return frames.filter((f) => f.result.displayTime > last.observedAt && f.now <= last.receivedAt + PARKED_SILENCE_MS)
}

function expectHeldAt(frames: Frame[], last: AircraftObservation): void {
  const held = pastSample(frames, last)
  expect(held.length, 'frames displayed past the last sample').toBeGreaterThan(60)
  const drift = held.reduce((m, f) => Math.max(m, metresBetween(f.result, last)), 0)
  expect(drift, `drawn up to ${drift.toFixed(2)} m from the last sample`).toBeLessThanOrEqual(HOLD_TOLERANCE_M)
  expect(held.filter((f) => f.result.groundspeed !== 0).length, 'held frames with a groundspeed').toBe(0)
  expect(held.filter((f) => f.result.groundTrack !== null).length, 'held frames with a ground track').toBe(0)
  expect(held.filter((f) => f.result.isExtrapolating).length, 'held frames marked as extrapolating').toBe(0)
}

it('a vNAS aircraft whose last sample is 1.5 kt is held there through 25 s of silence (TC3D-51)', () => {
  const samples = steadyVnas(19, 1.5)
  const last = samples[samples.length - 1]
  const frames = run(samples, last.receivedAt - T0 + PARKED_SILENCE_MS)
  expectHeldAt(frames, last)
})

it(`the silence after a stopped vNAS sample stays out of the display delay: target ${ONE_HZ_TARGET_MS} ms (TC3D-51)`, () => {
  const samples = steadyVnas(19, 1.5)
  const last = samples[samples.length - 1]
  const moving = sample('vnas', 19 + PARKED_SILENCE_MS / 1000, eastOf(last) + 2, 4)
  const frames = run([...samples, moving], moving.receivedAt - T0 + 100)

  const silent = frames.filter((f) => f.now > last.receivedAt && f.now < moving.receivedAt)
  expect(silent.length).toBeGreaterThan(1000)
  const maxDelay = silent.reduce((m, f) => Math.max(m, f.result.displayDelay), 0)
  expect(maxDelay, `display delay rose to ${maxDelay.toFixed(0)} ms during the silence`).toBeLessThanOrEqual(
    ONE_HZ_TARGET_MS + 1e-6,
  )

  const after = frames[frames.length - 1].delay
  expect(after).toBeDefined()
  expect(after?.targetDelayMs, 'target delay once the first sample after the silence arrives').toBeCloseTo(
    ONE_HZ_TARGET_MS,
    6,
  )
  expect(Math.max(...(after?.intervalHistory ?? [])), 'longest interval kept in the statistics').toBe(1000)
})

it('control: a vNAS aircraft whose last sample is 15 kt still extrapolates through a 3 s gap', () => {
  const samples = steadyVnas(19, 15)
  const last = samples[samples.length - 1]
  const frames = run(samples, last.receivedAt - T0 + 3000)
  const past = frames.filter((f) => f.result.displayTime > last.observedAt)
  expect(past.length, 'frames displayed past the last sample').toBeGreaterThan(60)
  expect(past.filter((f) => !f.result.isExtrapolating).length, 'frames past the last sample not extrapolating').toBe(0)
  for (const f of past) {
    // Straight on for 1 s, then slowing to a stand over the next 3 s
    const elapsedS = (f.result.displayTime - last.observedAt) / 1000
    const slowingS = Math.min(Math.max(elapsedS - 1, 0), 3)
    const travelS = Math.min(elapsedS, 1) + slowingS - slowingS ** 2 / 6
    const expected = eastOf(last) + 15 * KTS * travelS
    expect(Math.abs(eastOf(f.result) - expected)).toBeLessThanOrEqual(EXTRAPOLATION_TOLERANCE_M)
  }
})

/** `samples` followed by one vNAS sample per entry of `stepsM`, 1 s apart, each that many metres east of the one before. */
function thenSteps(samples: AircraftObservation[], stepsM: number[], groundspeeds: number[]): AircraftObservation[] {
  const out = [...samples]
  stepsM.forEach((step, i) => {
    const prev = out[out.length - 1]
    const t = (prev.observedAt - T0) / 1000 + 1
    out.push(sample('vnas', t, eastOf(prev) + step, groundspeeds[i]))
  })
  return out
}

it('a stopped vNAS aircraft whose windowed groundspeed still reads 3 kt is held after moving 1.5 m in its last 3 s (TC3D-51)', () => {
  const samples = thenSteps(steadyVnas(15, 3), [0.5, 0.5, 0.5], [3, 3, 3])
  const last = samples[samples.length - 1]
  const frames = run(samples, last.receivedAt - T0 + PARKED_SILENCE_MS)
  expectHeldAt(frames, last)
})

it('a 15 kt vNAS taxi repeating its last position extrapolates through a 3 s gap, with no jump on resuming (TC3D-51)', () => {
  const samples = thenSteps(steadyVnas(18, 15), [0], [15])
  const last = samples[samples.length - 1]
  const resumed = [22, 23, 24, 25].map((t) => sample('vnas', t, 15 * KTS * t, 15))
  const frames = run([...samples, ...resumed], resumed[resumed.length - 1].receivedAt - T0)

  const gap = frames.filter((f) => f.result.displayTime > last.observedAt && f.now < resumed[0].receivedAt)
  expect(gap.length, 'frames displayed past the repeated sample before samples resume').toBeGreaterThan(60)
  expect(gap.filter((f) => !f.result.isExtrapolating).length, 'gap frames not extrapolating').toBe(0)

  let maxStep = 0
  for (let i = 1; i < frames.length; i++) {
    if (frames[i].now < last.receivedAt) continue
    maxStep = Math.max(maxStep, Math.abs(eastOf(frames[i].result) - eastOf(frames[i - 1].result)))
  }
  expect(maxStep, `largest step between frames ${maxStep.toFixed(3)} m`).toBeLessThanOrEqual(RESUME_STEP_MAX_M)
})

/**
 * Decelerating from 8 kt to a stop with one stationary sample: the last step is 0 kt, the step before 2.9 kt, and the
 * last 3 s cover 4 m (2.6 kt), straddling the stop.
 */
function straddlingStop(): AircraftObservation[] {
  return thenSteps(steadyVnas(10, 8), [3, 2.5, 1.5, 0], [6, 3, 1, 0])
}

it('a vNAS aircraft with one stationary step after a 2.9 kt step and a 2.6 kt window is not held yet: it extrapolates', () => {
  const samples = straddlingStop()
  const last = samples[samples.length - 1]
  const past = pastSample(run(samples, last.receivedAt - T0 + PARKED_SILENCE_MS), last)
  expect(past.length, 'frames displayed past the last sample').toBeGreaterThan(60)
  expect(past.filter((f) => !f.result.isExtrapolating).length, 'frames past the last sample not extrapolating').toBe(0)
})

it('the same stop is held once a second stationary step follows (TC3D-51)', () => {
  const samples = thenSteps(straddlingStop(), [0], [0])
  const last = samples[samples.length - 1]
  expectHeldAt(run(samples, last.receivedAt - T0 + PARKED_SILENCE_MS), last)
})

it('control: a VATSIM aircraft whose last report is 1.5 kt still extrapolates; its 15 s intervals at 1.5 kt carry no cadence', () => {
  const samples = [0, 15, 30, 45].map((t) => sample('vatsim', t, 1.5 * KTS * t, 1.5))
  const last = samples[samples.length - 1]
  const frames = run(samples, last.receivedAt - T0 + PARKED_SILENCE_MS)
  const past = frames.filter((f) => f.result.displayTime > last.observedAt)
  expect(past.length, 'frames displayed past the last report').toBeGreaterThan(60)
  expect(past.filter((f) => !f.result.isExtrapolating).length, 'frames past the last report not extrapolating').toBe(0)
  const lastFrame = past[past.length - 1]
  expect(lastFrame.result.groundspeed).toBe(1.5)
  expect(metresBetween(lastFrame.result, last), 'distance extrapolated past the last report').toBeGreaterThan(1)
  expect(lastFrame.delay?.intervalHistory, 'intervals kept in the statistics').toEqual([])
})

it('a held vNAS-only aircraft is still there at 29 s of silence and pruned at 35 s, as before the hold', () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  const samples = steadyVnas(19, 1.5)
  const last = samples[samples.length - 1]
  const frames = run(samples, last.receivedAt - T0 + 29_000)
  expectHeldAt(frames, last)
  const store = tl.useAircraftTimelineStore

  vi.setSystemTime(last.receivedAt + 29_000)
  store.getState().pruneStaleAircraft()
  expect(store.getState().timelines.has(CS), 'present at 29 s of silence').toBe(true)

  vi.setSystemTime(last.receivedAt + 35_000)
  store.getState().pruneStaleAircraft()
  expect(store.getState().timelines.has(CS), 'present at 35 s of silence').toBe(false)
})

it('a vNAS aircraft that resumes taxiing at 15 kt after a 25 s stop and then goes quiet for 4 s extrapolates, and the 4 s counts (TC3D-51)', () => {
  const parked = steadyVnas(19, 0)
  const resumed = sample('vnas', 44, 4, 15)
  const next = sample('vnas', 48, 4 + 15 * KTS * 4, 15)
  const frames = run([...parked, resumed, next], next.receivedAt - T0 + 100)

  const gap = frames.filter((f) => f.result.displayTime > resumed.observedAt && f.now < next.receivedAt)
  expect(gap.length, 'frames displayed past the resumed sample before the next').toBeGreaterThan(60)
  expect(gap.filter((f) => !f.result.isExtrapolating).length, 'gap frames not extrapolating').toBe(0)
  const history = frames[frames.length - 1].delay?.intervalHistory ?? []
  expect(Math.max(...history), 'longest interval kept in the statistics').toBe(4000)
})

it('a slow vNAS aircraft climbing at 500 fpm is not held in the air through a 4 s gap (TC3D-51)', () => {
  const climbMps = (500 * 0.3048) / 60
  const samples: AircraftObservation[] = []
  for (let t = 0; t <= 9; t++) {
    const height = 30 + climbMps * t
    samples.push({ ...sample('vnas', t, KTS * t, 1), altitude: 10 + height, heightAboveGround: height, onGround: false })
  }
  const last = samples[samples.length - 1]
  const frames = run(samples, last.receivedAt - T0 + 4000)
  const past = frames.filter((f) => f.result.displayTime > last.observedAt)
  expect(past.length, 'frames displayed past the last sample').toBeGreaterThan(60)
  expect(past.filter((f) => !f.result.isExtrapolating).length, 'frames past the last sample not extrapolating').toBe(0)
  for (const f of past) {
    expect(f.result.groundspeed).toBe(1)
    expect(f.result.verticalRate).toBeCloseTo(500, 3)
  }
})

it('a vNAS aircraft 1.5 s into a 3.5 kt/s roll extrapolates through a 2 s dropout, though its 3 s window reads 1.3 kt (TC3D-51)', () => {
  const rollStartT = 20.5
  const rollEast = (t: number) => 0.5 * knotsToMps(3.5) * (t - rollStartT) ** 2
  const samples = [...steadyVnas(20, 0), sample('vnas', 21, rollEast(21), 1.75), sample('vnas', 22, rollEast(22), 5.25)]
  const last = samples[samples.length - 1]
  const frames = run(samples, last.receivedAt - T0 + 2000)
  const past = frames.filter((f) => f.result.displayTime > last.observedAt)
  expect(past.length, 'frames displayed past the last sample').toBeGreaterThan(30)
  expect(past.filter((f) => !f.result.isExtrapolating).length, 'frames past the last sample not extrapolating').toBe(0)
})

it('a vNAS aircraft that stops and sends two stationary samples is held, though its 3 s window straddles the stop (TC3D-51)', () => {
  const samples = thenSteps(steadyVnas(10, 15), [4, 0, 0], [8, 0, 0])
  const last = samples[samples.length - 1]
  expectHeldAt(run(samples, last.receivedAt - T0 + PARKED_SILENCE_MS), last)
})

it('a vNAS aircraft hovering at 40 ft with the ground flag set and no height above ground is not held (TC3D-51)', () => {
  const samples = steadyVnas(19, 0).map((s) => {
    const { heightAboveGround: _height, ...rest } = s
    return { ...rest, altitude: 10 + 40 * 0.3048, onGround: true }
  })
  const last = samples[samples.length - 1]
  const frames = run(samples, last.receivedAt - T0 + 5000)
  const past = frames.filter((f) => f.result.displayTime > last.observedAt)
  expect(past.length, 'frames displayed past the last sample').toBeGreaterThan(60)
  expect(past.filter((f) => !f.result.isExtrapolating).length, 'frames past the last sample not extrapolating').toBe(0)
})

it('a late vNAS packet received out of order does not decide whether the newest sample is stopped (TC3D-51)', () => {
  // Stopped at t = 10 after 15 kt; the stationary samples report a lagging 3 kt. The packet for t = 5 arrives between
  // those for t = 19 and t = 20, and is stored by observed time, before the one for t = 6.
  const stopEast = 15 * KTS * 10
  const samples = [...steadyVnas(10, 15)]
  for (let t = 11; t <= 19; t++) samples.push(sample('vnas', t, stopEast, 3))
  const late = { ...sample('vnas', 5, 15 * KTS * 5, 15), receivedAt: T0 + 19_500 }
  const last = sample('vnas', 20, stopEast, 3)
  samples.push(late, last)
  expectHeldAt(run(samples, last.receivedAt - T0 + PARKED_SILENCE_MS), last)
})

it('a stop decided while the sample before it was missing is decided again when that sample arrives late (TC3D-51)', () => {
  const store = tl.useAircraftTimelineStore
  const stopped = [6, 7, 8, 10].map((t) => sample('vnas', t, 0, 0))
  for (const s of stopped) store.getState().addObservation(CS, s, METADATA)
  const decide = () => {
    const observations = store.getState().timelines.get(CS)?.observations ?? []
    return tl.isStoppedVnasSample(observations, observations.indexOf(stopped[3]), CS, METADATA.aircraftType)
  }
  expect(decide(), 'stopped while t = 9 is missing').toBe(true)

  const fastStep = { ...sample('vnas', 9, 8, 15), receivedAt: stopped[3].receivedAt + 500 }
  store.getState().addObservation(CS, fastStep, METADATA)
  expect(decide(), 'stopped once t = 9 arrives 8 m away').toBe(false)
})

const A320_REST_M = 9 * 0.3048
const A320: AircraftMetadata = { ...METADATA, aircraftType: 'A320' }

/** `samples` as an A320 whose vNAS height reads its 9 ft resting height on the ground. */
function atA320Rest(samples: AircraftObservation[]): AircraftObservation[] {
  return samples.map((s) => ({ ...s, heightAboveGround: A320_REST_M }))
}

it('a stopped A320 reporting its 9 ft resting height is held through 25 s of silence (TC3D-316)', () => {
  const samples = atA320Rest(steadyVnas(19, 1.5))
  const last = samples[samples.length - 1]
  expectHeldAt(runAs(A320, samples, last.receivedAt - T0 + PARKED_SILENCE_MS), last)
})

it('a stop decided before its type rests at a known height is decided again once it does (TC3D-316)', () => {
  const store = tl.useAircraftTimelineStore
  // Stationary, but reporting 5 kt: no resting-height sample, so A320's resting height stays unknown
  const stopped = atA320Rest([6, 7, 8, 10].map((t) => sample('vnas', t, 0, 5)))
  for (const s of stopped) store.getState().addObservation(CS, s, A320)
  const decide = () => {
    const observations = store.getState().timelines.get(CS)?.observations ?? []
    return tl.isStoppedVnasSample(observations, observations.indexOf(stopped[3]), CS, 'A320')
  }
  expect(decide(), 'stopped at 9 ft before the resting height is known').toBe(false)

  for (const s of atA320Rest([0, 1, 2].map((t) => sample('vnas', t, 0, 0)))) store.getState().addObservation('ACA4LG', s, A320)
  expect(decide(), 'stopped at 9 ft once another A320 has rested at 9 ft').toBe(true)
})

it('one slow 3 s step from the only sample in range is not enough to hold (TC3D-51)', () => {
  const samples = [...steadyVnas(16, 15), sample('vnas', 19, 15 * KTS * 16 + 1, 15)]
  const last = samples[samples.length - 1]
  const past = pastSample(run(samples, last.receivedAt - T0 + 5000), last)
  expect(past.length, 'frames displayed past the last sample').toBeGreaterThan(60)
  expect(past.filter((f) => !f.result.isExtrapolating).length, 'frames past the last sample not extrapolating').toBe(0)
})

it('an isolated vNAS sample reporting 1 kt, with no sample in the 6 s before it, is not held (TC3D-51)', () => {
  const samples = [...steadyVnas(5, 0), sample('vnas', 12, 0, 1)]
  const last = samples[samples.length - 1]
  const past = pastSample(run(samples, last.receivedAt - T0 + 5000), last)
  expect(past.length, 'frames displayed past the last sample').toBeGreaterThan(60)
  expect(past.filter((f) => !f.result.isExtrapolating).length, 'frames past the last sample not extrapolating').toBe(0)
})

it('in a list that mixes sources, the interval from a stopped vNAS sample to a VATSIM report does not count (TC3D-51)', () => {
  const vnasSample = sample('vnas', 20, 0, 0)
  const samples = [sample('vatsim', 0, 0, 0), sample('vatsim', 15, 0, 0), vnasSample, sample('vatsim', 30, 0, 0)]
  const last = samples[samples.length - 1]
  const frames = run(samples, last.receivedAt - T0 + 100)
  const history = frames[frames.length - 1].delay?.intervalHistory ?? []
  expect(history, 'intervals kept in the statistics').not.toContain(last.receivedAt - vnasSample.receivedAt)
})

/** Seconds between a parked aircraft's still samples once vNAS stops sending them at 1 Hz */
const PARKED_GAPS_S = [6, 13, 4, 9, 7, 11]
const LONE_GAP_S = 2.4
const HOVER_HEIGHT_M = 40 * 0.3048

/** vNAS samples standing at `eastM` at the given scenario seconds. */
function stillAt(seconds: number[], eastM = 0): AircraftObservation[] {
  return seconds.map((t) => sample('vnas', t, eastM, 0))
}

/** The whole seconds from `from` to `to`, both included. */
function secondsFrom(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i)
}

/** Whether each prefix of the samples, from the first one on, ends in a stopped sample. */
function stoppedAfterEach(samples: AircraftObservation[]): boolean[] {
  return samples.map((_, i) => tl.isNewestStopped(samples.slice(0, i + 1), CS, METADATA.aircraftType))
}

it('a parked aircraft whose still samples come 4-13 s apart keeps the vNAS delay target through a lone 2.4 s gap', () => {
  const taxi = steadyVnas(9, 15)
  const parkedEast = eastOf(taxi[taxi.length - 1])
  const parked = stillAt(secondsFrom(10, 15), parkedEast)
  let t = 15
  const sparse = [...PARKED_GAPS_S, LONE_GAP_S].map((gap) => {
    t += gap
    return sample('vnas', t, parkedEast, 0)
  })
  const last = sparse[sparse.length - 1]
  const frames = run([...taxi, ...parked, ...sparse], last.receivedAt - T0 + 1000)
  const parkedFrames = frames.filter((f) => f.now >= parked[parked.length - 1].receivedAt)
  expect(parkedFrames.length, 'frames once parked').toBeGreaterThan(60)
  const targets = parkedFrames.map((f) => f.delay?.targetDelayMs ?? Number.NaN)
  expect(Math.min(...targets), 'lowest target delay once parked').toBeCloseTo(ONE_HZ_TARGET_MS, 6)
  expect(Math.max(...targets), 'highest target delay once parked').toBeCloseTo(ONE_HZ_TARGET_MS, 6)
})

it('an aircraft first seen parked, its still samples 5 s apart, is stopped from its second sample', () => {
  expect(stoppedAfterEach(stillAt([0, 5, 10, 15]))).toEqual([false, true, true, true])
})

/**
 * Two vNAS samples `gapS` apart and `distanceM` apart, and whether the aircraft stood still across them: under 2 kt and
 * less than 3.09 m, the distance 2 kt covers in the stop window.
 */
const STILL_STEPS = [
  { gapS: 1, distanceM: 1.0, still: true },
  { gapS: 1, distanceM: 1.1, still: false },
  { gapS: 3, distanceM: 3.0, still: true },
  { gapS: 3, distanceM: 3.2, still: false },
  { gapS: 5, distanceM: 3.0, still: true },
  { gapS: 5, distanceM: 3.2, still: false },
  { gapS: 120, distanceM: 3.0, still: true },
  { gapS: 120, distanceM: 3.2, still: false },
  { gapS: 120, distanceM: 100, still: false },
]

it.each(STILL_STEPS)('a $distanceM m step over $gapS s between vNAS samples is a standstill: $still', ({ gapS, distanceM, still }) => {
  const samples = [sample('vnas', 0, 0, 0), sample('vnas', gapS, distanceM, 0)]
  const expected = still ? Number.NEGATIVE_INFINITY : samples[1].observedAt
  expect(tl.stillRunStartAt(samples, false)).toBe(expected)
})

it('a parked aircraft whose samples 5 s apart wander by at most 1 m stays stopped', () => {
  const samples = [0, 1, 0.2, 1, 0].map((eastM, i) => sample('vnas', i * 5, eastM, 0))
  expect(stoppedAfterEach(samples)).toEqual([false, true, true, true, true])
})

it('an aircraft with one vNAS sample is not stopped', () => {
  expect(stoppedAfterEach(stillAt([0]))).toEqual([false])
})

it('a single repeated position 1 s apart in a takeoff roll is not a stop', () => {
  const roll = secondsFrom(0, 8).map((t) => sample('vnas', t, 0.5 * knotsToMps(3.5) * (t + 5) ** 2, 3.5 * (t + 5)))
  const repeated = sample('vnas', 9, eastOf(roll[roll.length - 1]), 45)
  expect(stoppedAfterEach([...roll, repeated])).not.toContain(true)
})

it('an aircraft still for 10 s is not stopped at its next, moving sample', () => {
  const samples = [...stillAt(secondsFrom(0, 10)), sample('vnas', 11, 4, 8)]
  expect(stoppedAfterEach(samples).slice(-2)).toEqual([true, false])
})

it('a helicopter hovering still at 40 ft for 20 s is not stopped', () => {
  const samples = stillAt([0, 5, 10, 15, 20]).map((s) => ({ ...s, heightAboveGround: HOVER_HEIGHT_M, onGround: false }))
  expect(stoppedAfterEach(samples)).not.toContain(true)
})

it('still vNAS samples without a height are not stopped', () => {
  const samples = stillAt([0, 5, 10, 15, 20]).map((s) => {
    const { heightAboveGround: _height, ...rest } = s
    return rest
  })
  expect(stoppedAfterEach(samples)).not.toContain(true)
})

const AIRBORNE_HEIGHT_M = 300
const PARKED_MAX_DRIFT_M = 0.5

/** A VATSIM report received at one scenario second and observed at another, at the origin. */
function vatsimReport(receivedS: number, observedS: number): AircraftObservation {
  return { ...sample('vatsim', observedS, 0, 0), receivedAt: T0 + receivedS * 1000 }
}

/** VATSIM reports received at the given seconds, each observed 1 s before vNAS's last sample at second 0. */
function staleReports(receivedS: number[]): AircraftObservation[] {
  return receivedS.map((t) => vatsimReport(t, -1))
}

/** Hands over what has been received by `now`, as the app does: vNAS one at a time, VATSIM in a batch. */
function deliverUpTo(now: number, pending: AircraftObservation[]): void {
  while (pending.length > 0 && pending[0].receivedAt <= now) {
    const obs = pending.shift() as AircraftObservation
    const store = tl.useAircraftTimelineStore.getState()
    if (obs.source === 'vatsim') store.addObservationBatch([{ callsign: CS, observation: obs, metadata: METADATA }])
    else store.addObservation(CS, obs, METADATA)
  }
}

/** Prunes once a second from second 0 to `untilS`; the second whose prune removed the aircraft, or null when kept. */
function removedAtSecond(samples: AircraftObservation[], untilS: number): number | null {
  vi.useFakeTimers({ toFake: ['Date'] })
  const store = tl.useAircraftTimelineStore
  const pending = [...samples]
  for (let t = 1; t <= untilS; t++) {
    vi.setSystemTime(T0 + t * 1000)
    deliverUpTo(T0 + t * 1000, pending)
    store.getState().pruneStaleAircraft()
    if (!store.getState().timelines.has(CS)) return t
  }
  return null
}

/** 1 Hz vNAS for the 20 s up to second 0, moving east to the origin at a constant speed and height. */
function vnasUntilZero(speedKts: number, heightM: number): AircraftObservation[] {
  return secondsFrom(-19, 0).map((t) => ({
    ...sample('vnas', t, speedKts * KTS * t, speedKts),
    heightAboveGround: heightM,
    onGround: heightM === 0,
  }))
}

it('a parked aircraft VATSIM lists with stale reports is drawn in place until a newer report arrives', () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  const store = tl.useAircraftTimelineStore
  const parked = vnasUntilZero(0, 0)
  const pending = [...parked, vatsimReport(5, -20), vatsimReport(20, -5), vatsimReport(35, 10)]
  const prunes = [31, 40]
  let previousDisplayTime = Number.NEGATIVE_INFINITY
  let maxDrift = 0
  for (let f = 0; f * FRAME_MS <= 60_000; f++) {
    const now = T0 + f * FRAME_MS
    vi.setSystemTime(now)
    deliverUpTo(now, pending)
    if (prunes.length > 0 && now >= T0 + prunes[0] * 1000) {
      prunes.shift()
      store.getState().pruneStaleAircraft()
    }
    const at = `at +${(f * FRAME_MS) / 1000} s`
    const result = store.getState().getInterpolatedStates(now, null).get(CS)
    if (!result) throw new Error(`not drawn ${at}`)
    expect(result.displayTime, `drawn time ${at}`).toBeGreaterThanOrEqual(previousDisplayTime)
    previousDisplayTime = result.displayTime
    maxDrift = Math.max(maxDrift, metresBetween(result, parked[parked.length - 1]))
  }
  expect(prunes, 'prunes left to run').toEqual([])
  expect(maxDrift, 'metres drawn from the parked spot').toBeLessThanOrEqual(PARKED_MAX_DRIFT_M)
  const observations = store.getState().timelines.get(CS)?.observations ?? []
  expect(observations[0], 'the first sample, still in the timeline').toBe(parked[0])
  expect(observations[observations.length - 1].source, 'the newer report, stored').toBe('vatsim')
})

it('a parked aircraft VATSIM lists with stale reports every 15 s is kept for 3 minutes', () => {
  const reports = staleReports(secondsFrom(0, 11).map((i) => 5 + 15 * i))
  expect(removedAtSecond([...vnasUntilZero(0, 0), ...reports], 180)).toBeNull()
})

it('a parked aircraft with no report after its last vNAS sample is removed at the first prune after 30 s', () => {
  expect(removedAtSecond(vnasUntilZero(0, 0), 60)).toBe(31)
})

it('a parked aircraft VATSIM stops listing at 20 s is removed at the first prune after 50 s', () => {
  expect(removedAtSecond([...vnasUntilZero(0, 0), ...staleReports([5, 20])], 90)).toBe(51)
})

it('a taxiing aircraft with only stale reports after vNAS stops is removed at the first prune after 60 s', () => {
  expect(removedAtSecond([...vnasUntilZero(15, 0), ...staleReports([5, 20, 35, 50, 65])], 90)).toBe(61)
})

it('an airborne aircraft with only stale reports after vNAS stops is removed at the first prune after 60 s', () => {
  const airborne = vnasUntilZero(140, AIRBORNE_HEIGHT_M)
  expect(removedAtSecond([...airborne, ...staleReports([5, 20, 35, 50, 65])], 90)).toBe(61)
})

it('a stale VATSIM report changes only when the aircraft was last listed', () => {
  const store = tl.useAircraftTimelineStore
  deliverUpTo(T0 + 1000, vnasUntilZero(0, 0))
  const before = store.getState().timelines.get(CS)
  const delayBefore = store.getState().dynamicDelays.get(CS)
  if (!before || !delayBefore) throw new Error('no timeline before the stale report')
  expect(before.lastListedAt, 'last listed before any stale report').toBeNull()

  deliverUpTo(T0 + 5000, staleReports([5]))
  const after = store.getState().timelines.get(CS)
  expect(after?.lastListedAt, 'last listed').toBe(T0 + 5000)
  expect(after?.lastReceivedAt, 'last received').toBe(before.lastReceivedAt)
  expect(after?.observations, 'observations').toBe(before.observations)
  expect(store.getState().dynamicDelays.get(CS), 'delay state').toBe(delayBefore)
})

it('a replay export of a listed aircraft does not carry when it was last listed', async () => {
  deliverUpTo(T0 + 5000, [...vnasUntilZero(0, 0), ...staleReports([5])])
  expect(tl.useAircraftTimelineStore.getState().timelines.get(CS)?.lastListedAt, 'last listed').toBe(T0 + 5000)
  const blobs: Blob[] = []
  const createUrl = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    blobs.push(blob as Blob)
    return 'blob:replay'
  })
  const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  // Vite defines the app version at build time
  vi.stubGlobal('APP_VERSION', 'test')
  vi.stubGlobal('document', {
    createElement: () => ({ click: () => {} }),
    body: { appendChild: () => {}, removeChild: () => {} },
  })
  try {
    useReplayStore.getState().exportReplay()
  } finally {
    vi.unstubAllGlobals()
    createUrl.mockRestore()
    revokeUrl.mockRestore()
  }
  expect(blobs, 'replay files written').toHaveLength(1)
  const exported = JSON.parse(await blobs[0].text()) as { timelines: Record<string, unknown>[] }
  expect(exported.timelines.map((t) => t.callsign)).toEqual([CS])
  expect(Object.keys(exported.timelines[0])).not.toContain('lastListedAt')
})

/** A groundspeed (kt) a still aircraft's newest observation can carry */
const LEFTOVER_KTS = 4.7
const TAXI_IN_KTS = 5
const STILL_REPEATS_S = [-12, -8, -4, 0]

/** Still vNAS samples at the origin, the newest one reporting a leftover groundspeed. */
function sparseStill(seconds: number[]): AircraftObservation[] {
  return seconds.map((t, i) => sample('vnas', t, 0, i === seconds.length - 1 ? LEFTOVER_KTS : 0))
}

/**
 * Hands the vNAS store, at each receipt, an aircraft that taxis east to the origin at 1 Hz, stops there and repeats that
 * position every 4 s up to second 0; the store measures its groundspeed. Leaves the clock at the last receipt.
 */
function taxiInAndPark(): void {
  vi.useFakeTimers({ toFake: ['Date'] })
  const stopS = STILL_REPEATS_S[0] - 4
  const eastAt = (t: number) => TAXI_IN_KTS * KTS * Math.min(0, t - stopS)
  for (const t of [...secondsFrom(stopS - 20, stopS), ...STILL_REPEATS_S]) {
    const timestamp = T0 + t * 1000
    vi.setSystemTime(timestamp + VNAS_RECEIVE_LAG_MS)
    useVnasStore.getState().handleAircraftUpdate({
      callsign: CS,
      typeCode: METADATA.aircraftType,
      isHeavy: false,
      lat: LAT,
      lon: LON + eastAt(t) / M_PER_DEG_LON,
      trueHeading: 90,
      trueGroundTrack: 90,
      altitudeTrue: 10,
      altitudeAgl: 0,
      voiceType: 1,
      timestamp,
    })
  }
}

/** Delivers the reports as received, prunes once a second and draws each 60 fps frame; throws when one is missing. */
function drawnWithPrunes(reports: AircraftObservation[], untilMs: number): TimelineInterpolationResult[] {
  const store = tl.useAircraftTimelineStore
  const pending = [...reports]
  const results: TimelineInterpolationResult[] = []
  let nextPruneMs = 0
  for (let f = Math.ceil(VNAS_RECEIVE_LAG_MS / FRAME_MS); f * FRAME_MS <= untilMs; f++) {
    const now = T0 + f * FRAME_MS
    vi.setSystemTime(now)
    deliverUpTo(now, pending)
    if (now - T0 >= nextPruneMs) {
      nextPruneMs += 1000
      store.getState().pruneStaleAircraft()
    }
    const result = store.getState().getInterpolatedStates(now, null).get(CS)
    if (!result) throw new Error(`not drawn at +${(f * FRAME_MS) / 1000} s`)
    results.push(result)
  }
  return results
}

function maxDriftFrom(results: TimelineInterpolationResult[], spot: AircraftObservation): number {
  return results.reduce((m, r) => Math.max(m, metresBetween(r, spot)), 0)
}

/** Every frame drawn past the last sample, over the next `forMs`, extrapolates it. */
function expectExtrapolatedPast(samples: AircraftObservation[], forMs: number): void {
  const last = samples[samples.length - 1]
  const past = pastSample(run(samples, last.receivedAt - T0 + forMs), last)
  expect(past.length, 'frames displayed past the last sample').toBeGreaterThan(60)
  expect(past.filter((f) => !f.result.isExtrapolating).length, 'frames past the last sample not extrapolating').toBe(0)
}

it('an aircraft that taxis in and then repeats its position every 4 s is drawn in place for 3 minutes of stale reports', () => {
  taxiInAndPark()
  const reports = staleReports(secondsFrom(0, 11).map((i) => 5 + 15 * i))
  const drift = maxDriftFrom(drawnWithPrunes(reports, 180_000), sample('vnas', 0, 0, 0))
  expect(drift, 'metres drawn from the last sample').toBeLessThanOrEqual(PARKED_MAX_DRIFT_M)
})

it('the same aircraft does not move when a newer VATSIM report at its spot arrives at 36 s', () => {
  taxiInAndPark()
  const results = drawnWithPrunes([...staleReports([5, 20, 35]), vatsimReport(36, 11)], 60_000)
  const steps = results.slice(1).map((r, i) => Math.abs(eastOf(r) - eastOf(results[i])))
  expect(Math.max(...steps), 'largest step between frames (m)').toBeLessThanOrEqual(PARKED_MAX_DRIFT_M)
  const drift = maxDriftFrom(results, sample('vnas', 0, 0, 0))
  expect(drift, 'metres drawn from the last sample').toBeLessThanOrEqual(PARKED_MAX_DRIFT_M)
})

it('a taxiing vNAS aircraft that repeats its position 2.5 s later is extrapolated: the still run is under 3 s', () => {
  expectExtrapolatedPast([...steadyVnas(18, 15), sample('vnas', 20.5, 15 * KTS * 18, 15)], 5000)
})

it('a helicopter hovering at 40 ft with still samples 4 s apart is extrapolated, not held', () => {
  const hover = sparseStill([0, 4, 8, 12, 16]).map((s) => ({
    ...s,
    heightAboveGround: HOVER_HEIGHT_M,
    onGround: false,
  }))
  expectExtrapolatedPast(hover, 5000)
})

it('an aircraft with sparse still samples whose last step is moving is extrapolated', () => {
  expectExtrapolatedPast([...stillAt([0, 4, 8, 12]), sample('vnas', 16, 20, 10)], 5000)
})

it('an aircraft whose newest observation is a VATSIM report after sparse still vNAS samples is extrapolated', () => {
  expectExtrapolatedPast([...stillAt([0, 4, 8]), sample('vatsim', 45, 0, LEFTOVER_KTS)], PARKED_SILENCE_MS)
})

it('observations stored after a stale report keep when the aircraft was last listed', () => {
  const store = tl.useAircraftTimelineStore
  const lastListedAt = () => store.getState().timelines.get(CS)?.lastListedAt
  deliverUpTo(T0 + 35_000, [...vnasUntilZero(0, 0), ...staleReports([5]), vatsimReport(35, 10)])
  expect(store.getState().timelines.get(CS)?.lastReceivedAt, 'the newer report, stored').toBe(T0 + 35_000)
  expect(lastListedAt(), 'after a stored VATSIM report').toBe(T0 + 5000)
  store.getState().addObservation(CS, sample('vnas', 40, 0, 0), METADATA)
  expect(store.getState().timelines.get(CS)?.lastSource, 'the vNAS sample, stored').toBe('vnas')
  expect(lastListedAt(), 'after a stored vNAS sample').toBe(T0 + 5000)
})

it('dropping vNAS keeps when the aircraft was last listed', () => {
  const store = tl.useAircraftTimelineStore
  deliverUpTo(T0 + 5000, [sample('vatsim', -25, 0, 0), ...vnasUntilZero(0, 0), ...staleReports([5])])
  store.getState().dropSourceObservations('vnas')
  const stripped = store.getState().timelines.get(CS)
  expect(stripped?.observations.map((o) => o.source)).toEqual(['vatsim'])
  expect(stripped?.lastListedAt, 'last listed').toBe(T0 + 5000)
})

/** Whether the aircraft is still there after a prune `silentMs` after its last vNAS sample was received. */
function keptAfterPruneAt(silentMs: number): boolean {
  vi.setSystemTime(T0 + VNAS_RECEIVE_LAG_MS + silentMs)
  const store = tl.useAircraftTimelineStore
  store.getState().pruneStaleAircraft()
  return store.getState().timelines.has(CS)
}

it('an unlisted aircraft is kept at exactly 30 s without data and removed 1 ms later', () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  deliverUpTo(T0 + 1000, vnasUntilZero(0, 0))
  expect([keptAfterPruneAt(30_000), keptAfterPruneAt(30_001)]).toEqual([true, false])
})

it('a listed taxiing aircraft is kept at exactly 60 s without data and removed 1 ms later', () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  deliverUpTo(T0 + 50_000, [...vnasUntilZero(15, 0), ...staleReports([5, 20, 35, 50])])
  expect([keptAfterPruneAt(60_000), keptAfterPruneAt(60_001)]).toEqual([true, false])
})

it('a diagnostic export of a listed aircraft does not carry when it was last listed', () => {
  deliverUpTo(T0 + 5000, [...vnasUntilZero(0, 0), ...staleReports([5])])
  expect(tl.useAircraftTimelineStore.getState().timelines.get(CS)?.lastListedAt, 'last listed').toBe(T0 + 5000)
  // Vite defines the app version at build time
  vi.stubGlobal('APP_VERSION', 'test')
  try {
    const exported = exportDiagnostic().timelines
    expect(exported.map((t) => t.callsign)).toEqual([CS])
    expect(Object.keys(exported[0])).not.toContain('lastListedAt')
  } finally {
    vi.unstubAllGlobals()
  }
})

/** The two ways a sample enters the store. */
const ADD_PATHS: [string, (obs: AircraftObservation) => void][] = [
  ['addObservation', (obs) => tl.useAircraftTimelineStore.getState().addObservation(CS, obs, METADATA)],
  [
    'addObservationBatch',
    (obs) =>
      tl.useAircraftTimelineStore
        .getState()
        .addObservationBatch([{ callsign: CS, observation: obs, metadata: METADATA }]),
  ],
]

/** `obs` received at scenario second `receivedS`. */
function receivedAtS(obs: AircraftObservation, receivedS: number): AircraftObservation {
  return { ...obs, receivedAt: T0 + receivedS * 1000 }
}

function storedSamples(): AircraftObservation[] {
  return tl.useAircraftTimelineStore.getState().timelines.get(CS)?.observations ?? []
}

/** The stored samples' observed times, in scenario seconds. */
function storedSeconds(): number[] {
  return storedSamples().map((o) => (o.observedAt - T0) / 1000)
}

/** Frames of `samples`, sorted by receive time, from an empty store. */
function lateScenario(samples: AircraftObservation[], untilS: number, add = ADD_PATHS[0][1]): Frame[] {
  tl.useAircraftTimelineStore.getState().clear()
  resetRestingHeightsForTests()
  const received = [...samples].sort((a, b) => a.receivedAt - b.receivedAt)
  return drive(add, received, untilS * 1000)
}

/** A 15 kt eastbound vNAS taxi sample at second `t`. */
function taxiing(t: number): AircraftObservation {
  return sample('vnas', t, 15 * KTS * t, 15)
}

/** 15 kt vNAS taxi samples for each second from `firstS` to `lastS`. */
function taxi(firstS: number, lastS: number): AircraftObservation[] {
  return Array.from({ length: lastS - firstS + 1 }, (_, i) => taxiing(firstS + i))
}

/** The eastward metres each frame moved from the one before, for the frames from second `fromS` on. */
function eastSteps(frames: Frame[], fromS = 0): number[] {
  const steps: number[] = []
  for (let i = 1; i < frames.length; i++) {
    if (frames[i].now >= T0 + fromS * 1000) steps.push(eastOf(frames[i].result) - eastOf(frames[i - 1].result))
  }
  return steps
}

/** The largest difference in display time (ms) between the frames of two runs from second `fromS` on. */
function displayTimeGapMs(frames: Frame[], other: Frame[], fromS: number): number {
  const displayTimes = new Map(other.map((f) => [f.now, f.result.displayTime]))
  let gap = 0
  for (const f of frames) {
    if (f.now < T0 + fromS * 1000) continue
    gap = Math.max(gap, Math.abs(f.result.displayTime - (displayTimes.get(f.now) ?? Number.POSITIVE_INFINITY)))
  }
  return gap
}

// The scenarios run at the top level, where collection has no timeout (tests/setup/hookBudget.ts).
const lateAcrossGap = ADD_PATHS.map(([path, add]) => ({
  path,
  frames: lateScenario([...taxi(0, 19), taxiing(79), receivedAtS(taxiing(59), 79.5)], 84, add),
}))

it.each(lateAcrossGap)('samples for 19, 79, then 59 s: no frame moves back, past 79 s too ($path)', ({ frames }) => {
  const past = frames.filter((f) => f.now > T0 + 79_500 && f.result.displayTime > T0 + 79_000)
  expect(past.length, 'frames displayed past 79 s once the sample for 59 s is stored').toBeGreaterThan(60)
  const back = Math.min(...eastSteps(frames))
  expect(back, `largest step back ${back.toFixed(1)} m`).toBeGreaterThanOrEqual(-1e-6)
})

const REALTRAFFIC_STOP_S = 20
const REALTRAFFIC_STOP_EAST_M = 15 * KTS * REALTRAFFIC_STOP_S

/** A RealTraffic sample of a 15 kt taxi that stops at REALTRAFFIC_STOP_S. */
function realTrafficTaxi(t: number): AircraftObservation {
  const moving = t < REALTRAFFIC_STOP_S
  return sample('realtraffic', t, 15 * KTS * Math.min(t, REALTRAFFIC_STOP_S), moving ? 15 : 0)
}

const realTrafficStop = lateScenario(
  [...Array.from({ length: 31 }, (_, t) => realTrafficTaxi(t)), receivedAtS(realTrafficTaxi(15), 31.5)],
  45,
)

it('a RealTraffic aircraft stays at its stop when a poll carries an older time', () => {
  const after = realTrafficStop.filter((f) => f.result.displayTime > T0 + (REALTRAFFIC_STOP_S + 2) * 1000)
  const past = after.filter((f) => f.result.displayTime > T0 + 30_000)
  expect(past.length, 'frames displayed past the last sample').toBeGreaterThan(60)
  const off = Math.max(...after.map((f) => Math.abs(eastOf(f.result) - REALTRAFFIC_STOP_EAST_M)))
  expect(off, `drawn up to ${off.toFixed(2)} m from the stop`).toBeLessThanOrEqual(HOLD_TOLERANCE_M)
})

it.each(ADD_PATHS)('%s stores a sample that arrives after a later one between the two around it', (_path, add) => {
  for (const obs of [taxiing(17), taxiing(18), taxiing(20), receivedAtS(taxiing(19), 20.5)]) add(obs)
  expect(storedSeconds()).toEqual([17, 18, 19, 20])
})

const OLDEST_LATE_RECEIVED_S = 20.5
const oldestLate = lateScenario([...taxi(10, 40), receivedAtS(taxiing(5), OLDEST_LATE_RECEIVED_S)], 40)
const withoutOldestLate = lateScenario(taxi(10, 40), 40)

it('a late sample older than everything stored is stored first and leaves display time alone', () => {
  for (const obs of taxi(10, 20)) ADD_PATHS[0][1](obs)
  ADD_PATHS[0][1](receivedAtS(taxiing(5), OLDEST_LATE_RECEIVED_S))
  expect(storedSeconds().slice(0, 2)).toEqual([5, 10])
  expect(tl.useAircraftTimelineStore.getState().timelines.get(CS)?.lastReceivedAt).toBe(
    T0 + OLDEST_LATE_RECEIVED_S * 1000,
  )
  expect(displayTimeGapMs(oldestLate, withoutOldestLate, 10.5)).toBeLessThanOrEqual(1e-6)
})

const overOldReport = [sample('vatsim', 0, 0, 15), ...taxi(20, 40)]
const lateFirstVnas = lateScenario([...overOldReport, receivedAtS(taxiing(10), 24.5)], 40)
const withoutLateFirstVnas = lateScenario(overOldReport, 40)

it('a late first vNAS sample over an old VATSIM report leaves the display lag as it is without it', () => {
  expect(displayTimeGapMs(lateFirstVnas, withoutLateFirstVnas, 20.5)).toBeLessThanOrEqual(1e-6)
})

// Samples 10 s apart to 340 s, the one for 20 s received 15 s late: the 5-minute prune makes it the oldest at 320 s.
const PRUNE_SETTLED_S = 200
const pruneReachesLate = lateScenario(
  Array.from({ length: 35 }, (_, i) => (i === 2 ? receivedAtS(taxiing(20), 35) : taxiing(i * 10))),
  345,
)

it('a late sample the 5-minute prune reaches neither grows the display lag nor makes display time jump', () => {
  const settled = pruneReachesLate.filter((f) => f.now >= T0 + PRUNE_SETTLED_S * 1000)
  const lags = settled.map((f) => f.now - f.result.displayTime)
  const growth = Math.max(...lags) - lags[0]
  expect(growth, `display lag grew by ${growth.toFixed(0)} ms`).toBeLessThanOrEqual(1)
  const jump = Math.max(...settled.slice(1).map((f, i) => f.result.displayTime - settled[i].result.displayTime))
  expect(jump, `display time moved ${jump.toFixed(0)} ms in one frame`).toBeLessThanOrEqual(1.5 * FRAME_MS)
})

it.each(ADD_PATHS)('%s refuses a VATSIM report between a late vNAS sample and the newest one', (_path, add) => {
  for (const obs of [taxiing(20), taxiing(30), receivedAtS(taxiing(25), 30.5)]) add(obs)
  add(receivedAtS(sample('vatsim', 27, 0, 15), 31))
  expect(storedSamples().map((o) => o.source)).toEqual(['vnas', 'vnas', 'vnas'])
})

const REPORT_NORTH_M = 50

/**
 * How far north (m) an aircraft is drawn at second 8 from RealTraffic reports for 5 and 8 s and one vNAS sample for
 * 10 s, when only the report for 8 s, received at `receivedS`, is REPORT_NORTH_M north of the track.
 */
function northAtReport(receivedS: number): number {
  const { latitude } = sample('realtraffic', 8, 0, 15)
  const report = { ...sample('realtraffic', 8, 15 * KTS * 8, 15), latitude: latitude + REPORT_NORTH_M / M_PER_DEG_LAT }
  const samples = [sample('realtraffic', 5, 15 * KTS * 5, 15), taxiing(10), receivedAtS(report, receivedS)]
  tl.useAircraftTimelineStore.getState().clear()
  for (const obs of samples.sort((a, b) => a.receivedAt - b.receivedAt)) ADD_PATHS[0][1](obs)
  useReplayStore.setState({ playbackMode: 'replay' })
  try {
    const drawnAt = (now: number) => tl.useAircraftTimelineStore.getState().getInterpolatedStates(now, null).get(CS)
    let now = T0 + 12_000 // Closes in on the frame at second 8: the lag changes with the source, slower than time goes on
    for (let i = 0; i < 60; i++) now = T0 + 8000 + (now - (drawnAt(now)?.displayTime ?? Number.NaN))
    return ((drawnAt(now)?.latitude ?? Number.NaN) - LAT) * M_PER_DEG_LAT
  } finally {
    useReplayStore.setState({ playbackMode: 'live' })
  }
}

const northOfReport = { late: northAtReport(11), onTime: northAtReport(9) }

it('a RealTraffic report is drawn only when no later vNAS sample was received before it', () => {
  expect(northOfReport.late, 'received after the vNAS sample for 10 s').toBeCloseTo(0, 3)
  expect(northOfReport.onTime, 'received before the vNAS sample for 10 s').toBeCloseTo(REPORT_NORTH_M, 3)
})

const BRACKET_LATE_RECEIVED_S = 22.6
const BRACKET_STEP_MAX_M = 0.5
const offTrackLate = receivedAtS(sample('vnas', 21, 15 * KTS * 21 + 3, 15), BRACKET_LATE_RECEIVED_S)
const lateInBracket = lateScenario([...taxi(0, 20), ...taxi(22, 26), offTrackLate], 28)

it('a late sample 3 m off inside the drawn bracket does not step the aircraft', () => {
  const arrival = lateInBracket.find((f) => f.now >= T0 + BRACKET_LATE_RECEIVED_S * 1000)
  const drawnS = ((arrival?.result.displayTime ?? Number.NaN) - T0) / 1000
  expect(drawnS, 'second drawn when the sample arrives').toBeGreaterThan(20)
  expect(drawnS, 'second drawn when the sample arrives').toBeLessThan(22)
  const step = Math.max(...eastSteps(lateInBracket, 1).map(Math.abs))
  expect(step, `largest step between frames ${step.toFixed(3)} m`).toBeLessThanOrEqual(BRACKET_STEP_MAX_M)
})

const LAST_ACTIVE_S = 20
const POLLED_OBSERVED_S = -3600
const POLLED_EAST_M = 400

// Active at 10 kt up to LAST_ACTIVE_S, then a poll every 5 s for 6 minutes with one record observed an hour before
const olderPolls = lateScenario(
  [
    ...Array.from({ length: LAST_ACTIVE_S + 1 }, (_, t) => sample('realtraffic', t, 10 * KTS * t, 10)),
    ...Array.from({ length: 72 }, (_, i) =>
      receivedAtS(sample('realtraffic', POLLED_OBSERVED_S, POLLED_EAST_M, 0), LAST_ACTIVE_S + 5 * (i + 1)),
    ),
  ],
  LAST_ACTIVE_S + 360,
)

it('an aircraft whose polls go on carrying an older time is drawn from that record after 5 minutes', () => {
  const after = olderPolls.filter((f) => f.now >= T0 + (LAST_ACTIVE_S + 330) * 1000)
  expect(after.length, 'frames drawn').toBeGreaterThan(60)
  expect(Math.max(...after.map((f) => f.result.reportedGroundspeed)), 'reported groundspeed').toBe(0)
  const off = Math.max(...after.map((f) => Math.abs(eastOf(f.result) - POLLED_EAST_M)))
  expect(off, `drawn up to ${off.toFixed(1)} m from the polled record`).toBeLessThanOrEqual(HOLD_TOLERANCE_M)
})
