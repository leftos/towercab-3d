// @vitest-environment node
/**
 * Both add paths keep taking samples after the PC clock steps back: `observedAt` and `receivedAt` are PC-clock times,
 * so a new sample then reads as older than the newest stored one of its source. The host's clock, which times
 * `observedAt`, can also step back alone.
 */
import { beforeEach, expect, it } from 'vitest'
import type { AircraftDataSource, AircraftMetadata, AircraftObservation } from '@/types/aircraft-timeline'
import { knotsToMps } from '@/utils/coordinates'

type TimelineModule = typeof import('@/stores/aircraftTimelineStore')

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const META: AircraftMetadata = { cid: 1, aircraftType: 'B738', transponder: '1200', departure: 'KOAK', arrival: 'KLAX' }
const CS = 'SPC1'
const LAG_MS = 80
const LON = -122.22
const M_PER_DEG_LON = 111320 * Math.cos((37.72 * Math.PI) / 180)
const TAXI_KTS = 15
const FRAME_MS = 1000 / 60

// The store graph loads at the top level, where collection runs it with no timeout (tests/setup/hookBudget.ts).
// vnasStore first resolves the store import cycle in the order the app does (see harness.ts).
await import('@/stores/vnasStore')
const tl: TimelineModule = await import('@/stores/aircraftTimelineStore')

beforeEach(() => {
  tl.useAircraftTimelineStore.getState().clear()
})

/** A sample observed `atMs` after T0 and received `LAG_MS` later. */
function observation(source: AircraftDataSource, atMs: number, eastM = 0): AircraftObservation {
  return {
    latitude: 37.72,
    longitude: LON + eastM / M_PER_DEG_LON,
    altitude: 100,
    heading: 90,
    groundspeed: TAXI_KTS,
    groundTrack: source === 'vnas' ? 90 : null,
    headingIsTrue: true,
    onGround: true,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt: T0 + atMs,
    receivedAt: T0 + atMs + LAG_MS,
    source,
    displayDelay: source === 'vnas' ? 1500 : 17000,
  }
}

function add(sample: AircraftObservation): void {
  tl.useAircraftTimelineStore.getState().addObservation(CS, sample, META)
}

function addAsBatch(sample: AircraftObservation): void {
  tl.useAircraftTimelineStore.getState().addObservationBatch([{ callsign: CS, observation: sample, metadata: META }])
}

const PATHS = [
  ['addObservation', add],
  ['addObservationBatch', addAsBatch],
] as const

function timeline() {
  return tl.useAircraftTimelineStore.getState().timelines.get(CS)
}

/** The kept samples of one source, by `observedAt` in ms after T0. */
function keptTimes(source: AircraftDataSource = 'vnas'): number[] {
  return (timeline()?.observations ?? []).filter((o) => o.source === source).map((o) => o.observedAt - T0)
}

it.each(PATHS)('%s takes vNAS samples after the clock steps back 10 s (TC3D-453)', (_name, path) => {
  for (const atMs of [0, 1000, 2000, -8000, -7000]) path(observation('vnas', atMs))
  expect(keptTimes()).toEqual([-8000, -7000])
})

it('drops the samples at or after a step that lands between them (TC3D-453)', () => {
  for (const atMs of [0, 1000, 2000, 500, 1500]) add(observation('vnas', atMs))
  expect(keptTimes()).toEqual([0, 500, 1500])
})

it.each(PATHS)('%s skips a vNAS sample 0 or 99 ms after the one before it (TC3D-453)', (_name, path) => {
  for (const dt of [0, 99]) {
    tl.useAircraftTimelineStore.getState().clear()
    path(observation('vnas', 0))
    path(observation('vnas', dt))
    expect(keptTimes(), `dt ${dt}`).toEqual([0])
    expect(timeline()?.lastReceivedAt, `dt ${dt}`).toBe(T0 + dt + LAG_MS)
  }
})

it.each(PATHS)('%s keeps a vNAS sample 100 ms after the one before it (TC3D-453)', (_name, path) => {
  path(observation('vnas', 0))
  path(observation('vnas', 100))
  expect(keptTimes()).toEqual([0, 100])
})

it('keeps a VATSIM sample stored before the step (TC3D-453)', () => {
  add(observation('vnas', 0))
  add(observation('vatsim', 500))
  for (const atMs of [1000, 2000, -8000]) add(observation('vnas', atMs))
  expect(keptTimes()).toEqual([-8000])
  expect(keptTimes('vatsim')).toEqual([500])
})

it('keeps a newer VATSIM report received 10 s earlier by the PC clock (TC3D-453)', () => {
  addAsBatch(observation('vatsim', 0))
  addAsBatch({ ...observation('vatsim', 15_000), receivedAt: T0 + LAG_MS - 10_000 })
  expect(keptTimes('vatsim')).toEqual([0, 15_000])
})

it('draws a taxiing aircraft from its new samples 3 s after the clock steps back 10 s (TC3D-453)', () => {
  const metresPerS = knotsToMps(TAXI_KTS)
  const stepBackMs = 10_000
  let drawnLongitude = Number.NaN
  /** Draws 60 fps frames from `fromMs` to `untilMs` after T0, adding each sample once its receive time has passed. */
  const run = (samples: AircraftObservation[], fromMs: number, untilMs: number) => {
    let next = 0
    for (let f = 0; fromMs + f * FRAME_MS <= untilMs; f++) {
      const now = T0 + fromMs + f * FRAME_MS
      while (next < samples.length && samples[next].receivedAt <= now) add(samples[next++])
      const drawn = tl.useAircraftTimelineStore.getState().getInterpolatedStates(now, null).get(CS)
      drawnLongitude = drawn?.longitude ?? Number.NaN
    }
  }
  const taxi = (firstS: number, lastS: number, clockBackMs: number) =>
    Array.from({ length: lastS - firstS + 1 }, (_, i) => {
      const t = firstS + i
      return observation('vnas', t * 1000 - clockBackMs, t * metresPerS)
    })

  run(taxi(0, 10, 0), 0, 10_999)
  // Seconds 11 to 14 of the taxi, stamped by a clock 10 s behind
  run(taxi(11, 14, stepBackMs), 11_000 - stepBackMs, 14_000 - stepBackMs + LAG_MS + FRAME_MS)
  const eastM = (drawnLongitude - LON) * M_PER_DEG_LON
  expect(eastM).toBeGreaterThanOrEqual(11 * metresPerS)
  expect(eastM).toBeLessThanOrEqual(14 * metresPerS)
})

it.each(PATHS)('%s stores two samples of one observed time in receive order', (_name, path) => {
  path(observation('realtraffic', 0, 1))
  path({ ...observation('realtraffic', 0, 2), receivedAt: T0 + LAG_MS + 150 })
  path(observation('realtraffic', 1000, 3))
  path({ ...observation('realtraffic', 0, 4), receivedAt: T0 + LAG_MS + 1150 })
  const eastM = (timeline()?.observations ?? []).map((o) => Math.round((o.longitude - LON) * M_PER_DEG_LON))
  expect(keptTimes('realtraffic')).toEqual([0, 0, 0, 1000])
  expect(eastM).toEqual([1, 2, 4, 3])
})

it('a late RealTraffic sample after the clock steps back 30 s deletes nothing newer', () => {
  const stepBackMs = 30_000
  /** RealTraffic's own clock times `atMs`; this PC's, 30 s behind from second 30 on, times its receipt. */
  const afterStep = (atMs: number, receivedMs: number) => ({
    ...observation('realtraffic', atMs),
    receivedAt: T0 + receivedMs - stepBackMs + LAG_MS,
  })
  for (let s = 0; s < 30; s++) add(observation('realtraffic', s * 1000))
  for (let s = 30; s <= 35; s++) add(afterStep(s * 1000, s * 1000))
  add(afterStep(32_500, 35_500))
  const seconds = Array.from({ length: 36 }, (_, s) => s * 1000)
  expect(keptTimes('realtraffic')).toEqual([...seconds.slice(0, 33), 32_500, ...seconds.slice(33)])
})

/** Whether each of the first vNAS samples, stamped by a PC clock 60 s behind VATSIM's, is stored and drawn. */
function runSlowClock() {
  tl.useAircraftTimelineStore.getState().clear()
  const behindMs = 60_000
  for (const atMs of [0, 15_000]) {
    add({ ...observation('vatsim', atMs, 500), receivedAt: T0 + atMs - behindMs + LAG_MS })
  }
  return [16_000, 17_000, 18_000].map((atMs) => {
    const vnas = observation('vnas', atMs - behindMs)
    add(vnas)
    const drawn = tl.useAircraftTimelineStore.getState().getInterpolatedStates(vnas.receivedAt, null).get(CS)
    return { stored: keptTimes().includes(atMs - behindMs), source: drawn?.source }
  })
}

const slowClock = runSlowClock()

it('with the clock 60 s behind VATSIM, vNAS samples are stored and drawn from the second one on', () => {
  expect(slowClock.map((s) => s.stored)).toEqual([true, true, true])
  expect(slowClock.slice(1).map((s) => s.source)).toEqual(['vnas', 'vnas'])
})

const STEP_AT_S = 21
const HOST_STEP_END_S = 70

/** What the host's clock does to a stream: how far it is set back at STEP_AT_S, and how fast the aircraft moves. */
interface HostStep {
  backMs: number
  kts: number
}

/**
 * vNAS samples at 1 Hz for the seconds up to `untilS`, their receive lag jittering by 20 ms: a taxi, or in flight at
 * 100 kt and over. From STEP_AT_S on the host's clock, which times `observedAt`, is `backMs` behind; this page's clock,
 * which times `receivedAt`, is not.
 */
function hostStepSamples({ backMs, kts }: HostStep, untilS: number): AircraftObservation[] {
  const airborne = kts >= 100
  return Array.from({ length: untilS + 1 }, (_, s) => {
    const behindMs = s >= STEP_AT_S ? backMs : 0
    const jitterMs = (((s * 7) % 5) - 2) * 10
    return {
      ...observation('vnas', s * 1000 - behindMs, s * knotsToMps(kts)),
      groundspeed: kts,
      heightAboveGround: airborne ? 300 : 0,
      onGround: !airborne,
      receivedAt: T0 + s * 1000 + LAG_MS + jitterMs,
    }
  })
}

/** How far `observedAt - receivedAt` moves over the step, by the samples on both sides of it. */
function clockStepOf(samples: AircraftObservation[]): number {
  const [before, after] = [samples[STEP_AT_S - 1], samples[STEP_AT_S]].map((s) => s.observedAt - s.receivedAt)
  return after - before
}

/**
 * The eastward metres each 60 fps frame from second `fromS` on moved an aircraft, its samples stored through `path`,
 * and the times stored right after the first sample past the step.
 */
function drawSteps(path: (sample: AircraftObservation) => void, samples: AircraftObservation[], fromS: number) {
  tl.useAircraftTimelineStore.getState().clear()
  const steps: number[] = []
  let secondStored: number[] = []
  let next = 0
  let lastEastM: number | null = null
  for (let f = 0; f * FRAME_MS <= HOST_STEP_END_S * 1000; f++) {
    const now = T0 + f * FRAME_MS
    while (next < samples.length && samples[next].receivedAt <= now) {
      path(samples[next])
      if (next === STEP_AT_S + 1) secondStored = keptTimes()
      next++
    }
    const drawn = tl.useAircraftTimelineStore.getState().getInterpolatedStates(now, null).get(CS)
    if (!drawn || f * FRAME_MS < fromS * 1000) continue
    const eastM = (drawn.longitude - LON) * M_PER_DEG_LON
    if (lastEastM !== null) steps.push(eastM - lastEastM)
    lastEastM = eastM
  }
  return { steps, secondStored }
}

/** The longest run of frames that hardly move, in seconds. */
function longestStandS(steps: number[]): number {
  let run = 0
  let longest = 0
  for (const step of steps) {
    run = Math.abs(step) < 0.01 ? run + 1 : 0
    longest = Math.max(longest, run)
  }
  return (longest * FRAME_MS) / 1000
}

function runHostStep(path: (sample: AircraftObservation) => void, step: HostStep) {
  const samples = hostStepSamples(step, HOST_STEP_END_S)
  const { steps, secondStored } = drawSteps(path, samples, STEP_AT_S - 5)
  return {
    samples,
    secondStored,
    standS: longestStandS(steps),
    furthestM: Math.max(...steps.map(Math.abs)),
    backM: -Math.min(...steps),
  }
}

const hostSteps = [2350, 10_450, 30_350].flatMap((backMs) =>
  PATHS.map(([path, addSample]) => ({ backMs, path, ...runHostStep(addSample, { backMs, kts: TAXI_KTS }) })),
)

it.each(hostSteps)('$path: the host clock alone $backMs ms back shifts what was observed before', (step) => {
  const shiftMs = clockStepOf(step.samples)
  const times = step.samples.slice(0, STEP_AT_S + 2).map((s) => s.observedAt - T0)
  expect(step.secondStored).toEqual(times.map((ms, s) => (s < STEP_AT_S ? ms + shiftMs : ms)))
})

it.each(hostSteps)('$path: the host clock alone $backMs ms back neither stops nor throws a taxi', (step) => {
  expect.soft(step.standS, `stood ${step.standS.toFixed(1)} s`).toBeLessThanOrEqual(1)
  expect.soft(step.furthestM, `moved ${step.furthestM.toFixed(2)} m in one frame`).toBeLessThanOrEqual(0.5)
})

const flownStep = runHostStep(add, { backMs: 10_450, kts: 140 })

it('the host clock alone 10.45 s back neither turns back nor throws an aircraft at 140 kt', () => {
  expect.soft(flownStep.backM, `moved back ${flownStep.backM.toFixed(2)} m`).toBeLessThanOrEqual(1e-6)
  expect.soft(flownStep.furthestM, `moved ${flownStep.furthestM.toFixed(2)} m in one frame`).toBeLessThanOrEqual(5)
})

const smallHostStep = runHostStep(add, { backMs: 900, kts: TAXI_KTS })

it('the host clock alone 0.9 s back shifts nothing and neither stops nor throws a taxi', () => {
  const times = smallHostStep.samples.slice(0, STEP_AT_S + 2).map((s) => s.observedAt - T0)
  expect(smallHostStep.secondStored).toEqual(times)
  expect(smallHostStep.standS).toBeLessThanOrEqual(2)
  expect(smallHostStep.furthestM).toBeLessThanOrEqual(5)
})

it.each(PATHS)('%s loses nothing when this page follows the host clock back 60 s later', (_name, path) => {
  const backMs = 10_450
  const samples = hostStepSamples({ backMs, kts: TAXI_KTS }, STEP_AT_S + 70)
  const shiftMs = clockStepOf(samples)
  samples.forEach((s, i) => {
    path(i < STEP_AT_S + 60 ? s : { ...s, receivedAt: s.receivedAt - backMs })
  })
  const times = samples.map((s) => s.observedAt - T0)
  expect(keptTimes()).toEqual(times.map((ms, s) => (s < STEP_AT_S ? ms + shiftMs : ms)))
})

it.each(PATHS)('%s shifts again when the host clock steps back a second time', (_name, path) => {
  const secondStepS = 30
  const samples = hostStepSamples({ backMs: 2350, kts: TAXI_KTS }, 40).map((s, i) => ({
    ...s,
    observedAt: s.observedAt - (i >= secondStepS ? 10_450 : 0),
    groundspeed: i,
  }))
  for (const s of samples) path(s)
  const stored = timeline()?.observations ?? []
  expect(stored.map((o) => o.groundspeed), 'in the order flown').toEqual(samples.map((_, i) => i))
  const times = keptTimes()
  expect(times, 'in time order').toEqual([...times].sort((a, b) => a - b))
})

it.each(PATHS)('%s leaves a VATSIM report at its time when the host clock steps back', (_name, path) => {
  const samples = hostStepSamples({ backMs: 10_450, kts: TAXI_KTS }, STEP_AT_S + 1)
  for (const s of samples.slice(0, STEP_AT_S)) path(s)
  path(observation('vatsim', 20_500))
  for (const s of samples.slice(STEP_AT_S)) path(s)
  expect(keptTimes('vatsim')).toEqual([20_500])
  expect(keptTimes()).toHaveLength(STEP_AT_S + 2)
  const times = (timeline()?.observations ?? []).map((o) => o.observedAt)
  expect(times).toEqual([...times].sort((a, b) => a - b))
})

/** A 15 kt taxi at 1 Hz with two more samples, each received `lateMs` late and both before the next one on time. */
function twoAlikeLate(lateMs: number): AircraftObservation[] {
  const taxiAt = (ms: number, late: number) => ({
    ...observation('vnas', ms, (ms / 1000) * knotsToMps(TAXI_KTS)),
    heightAboveGround: 0,
    receivedAt: T0 + ms + LAG_MS + late,
  })
  const onTime = Array.from({ length: 41 }, (_, s) => taxiAt(s * 1000, 0))
  const lateOnes = [20_100, 20_950].map((ms) => taxiAt(ms - (lateMs - 1000), lateMs))
  return [...onTime, ...lateOnes].sort((a, b) => a.receivedAt - b.receivedAt)
}

const alikeLate = drawSteps(add, twoAlikeLate(1000), 10)

it('accepted cost: two samples both 1 s late read as a clock step, and a taxi moves back at most 1.5 m a frame', () => {
  const backM = -Math.min(...alikeLate.steps)
  expect(backM, `moved back ${backM.toFixed(2)} m in one frame`).toBeLessThanOrEqual(1.5)
})

it.each(PATHS)('%s drops nothing for one late vNAS sample, or for two received together', (_name, path) => {
  for (const s of [17, 18, 21]) path(observation('vnas', s * 1000))
  path({ ...observation('vnas', 19_000), receivedAt: T0 + 21_500 })
  expect(keptTimes(), 'one late').toEqual([17_000, 18_000, 19_000, 21_000])
  path({ ...observation('vnas', 20_000), receivedAt: T0 + 21_510 })
  expect(keptTimes(), 'two late').toEqual([17_000, 18_000, 19_000, 20_000, 21_000])
})

it.each(PATHS)('%s never takes RealTraffic polls that carry older times for a clock step', (_name, path) => {
  for (const s of [17, 18, 30]) path(observation('realtraffic', s * 1000))
  for (const s of [19, 20, 21]) {
    path({ ...observation('realtraffic', s * 1000), receivedAt: T0 + (s + 12) * 1000 + LAG_MS })
  }
  expect(keptTimes('realtraffic')).toEqual([17_000, 18_000, 19_000, 20_000, 21_000, 30_000])
})
