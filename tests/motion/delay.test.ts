// @vitest-environment node
/**
 * The per-aircraft display delay: where it starts, how it eases, and that saving it every frame does not
 * replace the store's timelines.
 */
import { beforeEach, expect, it, vi } from 'vitest'
import {
  DYNAMIC_DELAY_JITTER_BUFFER_MS,
  DYNAMIC_DELAY_MAX_DECREASE_RATE,
  DYNAMIC_DELAY_MIN_MS,
  SOURCE_DISPLAY_DELAYS,
} from '@/constants/aircraft-timeline'
import type { AircraftDataSource, AircraftObservation, DynamicDelayState } from '@/types/aircraft-timeline'

type TimelineModule = typeof import('@/stores/aircraftTimelineStore') &
  typeof import('@/stores/timeline/vnasStillness') &
  typeof import('@/stores/timeline/displayDelay')

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const FRAME_MS = 1000 / 60
const METADATA = { cid: 1, aircraftType: 'B738', transponder: '1200', departure: null, arrival: null }

let tl: TimelineModule

// The store graph loads cold at the top level, where collection runs it with no timeout (tests/setup/hookBudget.ts).
// The beforeEach reassigns `tl` after resetModules, so these loads only warm the transform cache: the modules are
// evaluated again there, but not transformed again, which costs 4-5 ms.
await import('@/stores/vnasStore')
await import('@/stores/aircraftTimelineStore')

beforeEach(async () => {
  vi.resetModules()
  // vnasStore registers a removal listener at module init; loading it first resolves the store import cycle
  // in the same order the app does.
  await import('@/stores/vnasStore')
  tl = {
    ...(await import('@/stores/aircraftTimelineStore')),
    ...(await import('@/stores/timeline/vnasStillness')),
    ...(await import('@/stores/timeline/displayDelay')),
  }
})

function observation(source: AircraftDataSource): AircraftObservation {
  return {
    latitude: 37.72,
    longitude: -122.22,
    altitude: 10,
    heading: 90,
    groundspeed: 0,
    groundTrack: null,
    headingIsTrue: true,
    onGround: true,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt: T0,
    receivedAt: T0 + 500,
    source,
    displayDelay: SOURCE_DISPLAY_DELAYS[source],
  }
}

function delayState(currentDelayMs: number, targetDelayMs: number): DynamicDelayState {
  return { currentDelayMs, targetDelayMs, lastUpdateTime: T0, intervalHistory: [15000], extrapolationBumpMs: 0 }
}

/** The observations the still-run cache keeps alive from `sample`: each entry's object values, walked to the end. */
function retainedThroughStillRunCache(sample: AircraftObservation): unknown[] {
  const retained: unknown[] = []
  const pending = [sample]
  while (pending.length > 0) {
    const entry = tl.stillRunStartCache.get(pending.pop() as AircraftObservation)
    const values: unknown[] = Object.values(entry ?? {})
    for (const value of values) {
      if (typeof value !== 'object' || value === null) continue
      retained.push(value)
      pending.push(value as AircraftObservation)
    }
  }
  return retained
}

it('the still-run cache holds no observation, so a parked run keeps none of its pruned samples alive', () => {
  const parkedRun = [0, 1, 2, 3].map((s) => ({
    ...observation('vnas'),
    observedAt: T0 + s * 1000,
    receivedAt: T0 + s * 1000 + 80,
  }))
  tl.stillRunStartAt(parkedRun, false)
  expect(tl.stillRunStartCache.get(parkedRun[3]), 'the newest sample is cached').toBeDefined()
  expect(retainedThroughStillRunCache(parkedRun[3]), 'observations reachable from the newest sample').toEqual([])
})

it('1.1 saving the display delay every frame does not replace the timelines map (TC3D-49)', () => {
  const store = tl.useAircraftTimelineStore
  store.getState().addObservation('AAL1', observation('vatsim'), METADATA)
  let notified = 0
  const unsubscribe = store.subscribe((state, prev) => {
    if (state.timelines !== prev.timelines) notified++
  })
  for (let i = 1; i <= 10; i++) store.getState().getInterpolatedStates(T0 + 500 + i * FRAME_MS, null)
  unsubscribe()
  expect(notified, 'timelines notifications across 10 frames with no new observation').toBe(0)
})

it('1.1 an aircraft held before its first report keeps its source delay, with no extrapolation bump (TC3D-49)', () => {
  const store = tl.useAircraftTimelineStore
  store.getState().addObservation('AAL1', observation('vatsim'), METADATA)
  const delays = new Set<number>()
  for (let t = T0 + 500; t <= T0 + 5500; t += FRAME_MS) {
    const result = store.getState().getInterpolatedStates(t, null).get('AAL1')
    if (result) delays.add(result.displayDelay)
  }
  expect([...delays]).toEqual([SOURCE_DISPLAY_DELAYS.vatsim])
})

it('1.1 a time step backward leaves the delay where it is (TC3D-49)', () => {
  const { delayMs, updatedState } = tl.applyDelayTransition(delayState(17000, 15150), T0 - 5000, false, false)
  expect(delayMs).toBe(17000)
  expect(updatedState.extrapolationBumpMs).toBe(0)
})

it('1.1 a long gap between frames moves the delay by at most 1 s worth of the rate limit (TC3D-49)', () => {
  const { delayMs } = tl.applyDelayTransition(delayState(17000, 15150), T0 + 60_000, false, false)
  expect(delayMs).toBeLessThan(17000)
  expect(17000 - delayMs).toBeLessThanOrEqual(1.0 * DYNAMIC_DELAY_MAX_DECREASE_RATE)
})

it('1.1 a 200 ms frame (5 fps) moves the delay by the full rate limit for that frame (TC3D-49)', () => {
  const { delayMs } = tl.applyDelayTransition(delayState(17000, 15150), T0 + 200, false, false)
  expect(17000 - delayMs).toBeCloseTo(0.2 * DYNAMIC_DELAY_MAX_DECREASE_RATE, 6)
})

it('1.1 a source whose delay is under the minimum starts at the minimum delay (TC3D-49)', () => {
  const store = tl.useAircraftTimelineStore
  store.getState().addObservation('AAL1', observation('broadcast'), METADATA)
  expect(store.getState().getInterpolatedState('AAL1', T0 + 500)?.displayDelay).toBe(DYNAMIC_DELAY_MIN_MS)
})

const KTS = 0.514444
const M_PER_DEG_LON = 111320 * Math.cos((37.72 * Math.PI) / 180)
const VNAS_LOST_S = 60
const SPEED_CHANGE_S = 70

/**
 * Eastbound cruise for the vNAS→VATSIM flip: 250 kt, accelerating to 290 kt at 70 s, so a 15 s gap
 * interpolated or extrapolated at the old speed drifts and the guessing is observable.
 */
function cruiseObservation(t: number, source: AircraftDataSource): AircraftObservation {
  const x = 250 * KTS * Math.min(t, SPEED_CHANGE_S) + 290 * KTS * Math.max(0, t - SPEED_CHANGE_S)
  return {
    latitude: 37.72,
    longitude: -122.22 + x / M_PER_DEG_LON,
    altitude: 3000,
    heading: 90,
    groundspeed: t < SPEED_CHANGE_S ? 250 : 290,
    groundTrack: source === 'vnas' ? 90 : null,
    headingIsTrue: true,
    onGround: false,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt: T0 + t * 1000,
    receivedAt: T0 + t * 1000 + (source === 'vnas' ? 80 : 500),
    source,
    displayDelay: SOURCE_DISPLAY_DELAYS[source],
  }
}

interface DelayFrame {
  /** Seconds from T0 */
  t: number
  delay: number
  target: number
  extrapolating: boolean
}

/** Draws the cruise at 60 frames a second for 200 s, with vNAS lost after VNAS_LOST_S. */
function drawnOverVnasLoss(module: TimelineModule): DelayFrame[] {
  const store = module.useAircraftTimelineStore
  const feeds: { at: number; observation: AircraftObservation }[] = []
  for (let t = 0; t <= VNAS_LOST_S; t++) feeds.push({ at: t * 1000 + 80, observation: cruiseObservation(t, 'vnas') })
  for (let t = 3; t <= 200; t += 15) feeds.push({ at: t * 1000 + 500, observation: cruiseObservation(t, 'vatsim') })
  feeds.sort((a, b) => a.at - b.at)

  const frames: DelayFrame[] = []
  let next = 0
  for (let f = 0; f <= 200 * 60; f++) {
    const now = T0 + f * FRAME_MS
    while (next < feeds.length && T0 + feeds[next].at <= now) {
      store.getState().addObservation('AAL1', feeds[next].observation, METADATA)
      next++
    }
    const result = store.getState().getInterpolatedStates(now, null).get('AAL1')
    const delayState = store.getState().dynamicDelays.get('AAL1')
    if (!result || !delayState) continue
    frames.push({
      t: (now - T0) / 1000,
      delay: result.displayDelay,
      target: delayState.targetDelayMs,
      extrapolating: result.isExtrapolating,
    })
  }
  return frames
}

// 12,001 frames, drawn at the top level, where collection has no timeout (tests/setup/hookBudget.ts)
const vnasLoss = drawnOverVnasLoss(await import('@/stores/aircraftTimelineStore'))

it('1.6 after vNAS is lost the display delay rises at 500 ms/s and stops guessing within a minute (TC3D-188)', () => {
  const frames = vnasLoss
  let maxRate = 0
  for (let i = 1; i < frames.length; i++) {
    const dt = frames[i].t - frames[i - 1].t
    if (dt <= 0) continue
    maxRate = Math.max(maxRate, (frames[i].delay - frames[i - 1].delay) / dt)
  }
  expect(maxRate, `display delay rose at ${maxRate.toFixed(1)} ms/s`).toBeLessThanOrEqual(500 * 1.01)

  const raised = frames.findIndex((f) => f.target > 5000)
  expect(raised, 'the VATSIM target was never raised after the loss').toBeGreaterThan(-1)
  const target = frames[raised].target
  const settled = frames.findIndex((f, i) => i >= raised && Math.abs(f.delay - target) <= 500)
  expect(settled, 'the delay never reached the VATSIM target').toBeGreaterThan(-1)
  const settledS = frames[settled].t - frames[raised].t
  expect(settledS, `delay took ${settledS.toFixed(1)} s to reach the ${target} ms target`).toBeLessThanOrEqual(40)

  const guessS = frames.filter((f) => f.t > VNAS_LOST_S && f.extrapolating).length * (FRAME_MS / 1000)
  expect(guessS, `display time stayed ahead of the newest report for ${guessS.toFixed(1)} s after the loss`).toBeLessThan(60)
})

/** A 15 kt eastbound vNAS taxi sample at second `t`, received at second `receivedS` plus 80 ms. */
function taxiSample(t: number, receivedS = t): AircraftObservation {
  return {
    ...observation('vnas'),
    longitude: -122.22 + (15 * KTS * t) / M_PER_DEG_LON,
    groundspeed: 15,
    observedAt: T0 + t * 1000,
    receivedAt: T0 + receivedS * 1000 + 80,
  }
}

it.each([
  { name: 'one late sample', late: [12], intervals: [1000, 1000, 1000, 2000, 1000] },
  { name: 'two late samples in a row', late: [11, 12], intervals: [1000, 1000, 1000, 3000, 1000] },
])('the cadence is the gaps between the on-time samples: $name in a 1 Hz stream', ({ late, intervals }) => {
  const store = tl.useAircraftTimelineStore
  const onTime = Array.from({ length: 15 }, (_, t) => t).filter((t) => !late.includes(t))
  const samples = [...onTime.map((t) => taxiSample(t)), ...late.map((t, i) => taxiSample(t, 13.2 + 0.2 * i))]
  samples.sort((a, b) => a.receivedAt - b.receivedAt)
  for (const s of samples) store.getState().addObservation('AAL1', s, METADATA)
  const delay = store.getState().dynamicDelays.get('AAL1')
  expect(delay?.intervalHistory).toEqual(intervals)
  expect(delay?.targetDelayMs).toBe(Math.max(...intervals) + DYNAMIC_DELAY_JITTER_BUFFER_MS)
})

it('a late sample 8 m away inside a still run already measured moves where the run starts', () => {
  const store = tl.useAircraftTimelineStore
  const stillSample = (t: number) => ({ ...taxiSample(t), longitude: -122.22, groundspeed: 0 })
  const observations = () => store.getState().timelines.get('AAL1')?.observations ?? []
  for (const t of [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11]) store.getState().addObservation('AAL1', stillSample(t), METADATA)
  expect(tl.stillRunStartAt(observations(), false), 'before the late sample').toBe(Number.NEGATIVE_INFINITY)

  const late = { ...stillSample(9), longitude: -122.22 + 8 / M_PER_DEG_LON, receivedAt: T0 + 11_500 }
  store.getState().addObservation('AAL1', late, METADATA)
  const uncached = observations().map((o) => ({ ...o }))
  expect(tl.stillRunStartAt(uncached, false), 'computed afresh').toBe(T0 + 10_000)
  expect(tl.stillRunStartAt(observations(), false), 'from the cache').toBe(T0 + 10_000)
})
