// @vitest-environment node
/**
 * Both add paths keep taking samples after the PC clock steps back: `observedAt` and `receivedAt` are PC-clock times,
 * so a new sample then reads as older than the newest stored one of its source.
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
