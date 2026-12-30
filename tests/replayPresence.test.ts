import { afterEach, beforeEach, expect, it, vi } from 'vitest'

// Tauri-shaped window before the store modules load, and the loop's armed frame, as in dropPlayback.test.ts
const loop = vi.hoisted(() => {
  globalThis.window = { __TAURI_INTERNALS__: { invoke: async () => null } } as unknown as Window & typeof globalThis
  const armed: { frame: ((t: number) => void) | null } = { frame: null }
  globalThis.requestAnimationFrame = (cb: (t: number) => void) => {
    armed.frame = cb
    return 1
  }
  return armed
})

// The interpolation hook runs outside React
vi.mock('react', () => {
  const api = {
    useEffect: (fn: () => unknown) => {
      fn()
    },
    useState: <T>(v: T) => [v, () => {}],
  }
  return { ...api, default: api }
})

// Cuts the import cycle airportStore closes, as in dropPlayback.test.ts
vi.mock('../src/renderer/stores/airportStore', () => ({
  useAirportStore: { getState: () => ({ currentAirport: null }) },
}))

import { SOURCE_DISPLAY_DELAYS } from '../src/renderer/constants/aircraft-timeline'
import { useAircraftInterpolation } from '../src/renderer/hooks/useAircraftInterpolation'
import { useAircraftTimelineStore } from '../src/renderer/stores/aircraftTimelineStore'
import type { HeldUpdate } from '../src/renderer/stores/heldUpdates'
import { useReplayStore } from '../src/renderer/stores/replayStore'
import { useVatsimStore } from '../src/renderer/stores/vatsimStore'
import type { AircraftDataSource } from '../src/renderer/types/aircraft-timeline'

// Seconds from T0 and metres east of the origin; 10 frames a second, each VNAS_LAG_MS after its tenth
const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const SEEN = 'SEEN1'
const M_PER_DEG_LON = 111320 * Math.cos((37.7 * Math.PI) / 180)
const MPS_TO_KT = 1 / 0.514444
const VNAS_LAG_MS = 80
const VATSIM_LAG_S = 20
const FLOWN_MPS = 75
const UNTIL_S = 240

const timeOfFrame = (frame: number) => T0 + frame * 100 + VNAS_LAG_MS

/** The update of an aircraft going east at `mps`, observed at second `s` and received `lagMs` later. */
function updateOf(source: AircraftDataSource, s: number, mps: number, lagMs: number): HeldUpdate {
  const observation = {
    latitude: 37.7,
    longitude: -122.2 + (s * mps) / M_PER_DEG_LON,
    altitude: 900,
    heading: 90,
    groundspeed: mps * MPS_TO_KT,
    groundTrack: 90,
    headingIsTrue: true,
    onGround: false,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt: T0 + s * 1000,
    receivedAt: T0 + s * 1000 + lagMs,
    source,
    displayDelay: SOURCE_DISPLAY_DELAYS[source],
  }
  const metadata = { cid: 1234567, aircraftType: 'B738', transponder: '1200', departure: null, arrival: null }
  return { callsign: SEEN, observation, metadata }
}

const vnas = (s: number) => [updateOf('vnas', s, FLOWN_MPS, VNAS_LAG_MS)]
/** The report received at second `s`; none between polls. */
const vatsim = (s: number, mps = FLOWN_MPS) =>
  s % 15 === 0 ? [updateOf('vatsim', s - VATSIM_LAG_S, mps, VATSIM_LAG_S * 1000)] : []

/** Runs one frame of the app's interpolation loop, and gives where it draws the aircraft, or null. */
function eastDrawn(): number | null {
  const { frame } = loop
  loop.frame = null
  if (!frame) throw new Error('interpolation loop did not re-arm requestAnimationFrame')
  frame(Date.now())
  const drawn = states.get(SEEN)
  return drawn ? (drawn.interpolatedLongitude + 122.2) * M_PER_DEG_LON : null
}

/** Draws every live frame up to UNTIL_S. */
function drawnLive(feed: (s: number) => HeldUpdate[], removedS: number | null): (number | null)[] {
  const easts: (number | null)[] = []
  let coming: HeldUpdate[] = []
  for (let frame = 0; frame <= UNTIL_S * 10; frame++) {
    vi.setSystemTime(timeOfFrame(frame))
    if (frame % 10 === 0) {
      const s = frame / 10
      coming.push(...feed(s))
      if (s % 15 === 0) useReplayStore.getState().addSnapshot(new Map(), T0 + s * 1000, 15_000)
      if (s === removedS) useAircraftTimelineStore.getState().removeAircraft(SEEN)
    }
    const received = coming.filter(({ observation }) => observation.receivedAt <= timeOfFrame(frame))
    received.sort((a, b) => a.observation.receivedAt - b.observation.receivedAt)
    if (received.length > 0) useAircraftTimelineStore.getState().addObservationBatch(received)
    coming = coming.filter((update) => !received.includes(update))
    easts.push(eastDrawn())
  }
  return easts
}

/** Draws the same frames in a buffer replay. */
function drawnBack(): (number | null)[] {
  useReplayStore.getState().seekTo(0)
  return Array.from({ length: UNTIL_S * 10 + 1 }, (_, frame) => {
    useReplayStore.setState({ currentIndex: Math.floor(frame / 150), segmentProgress: (frame % 150) / 150 })
    return eastDrawn()
  })
}

/** The frames the aircraft appears in. */
const appearances = (easts: (number | null)[]) =>
  easts.flatMap((east, frame) => (east !== null && (easts[frame - 1] ?? null) === null ? [frame] : []))

// The interpolation singleton: its loop is run frame by frame
const states = useAircraftInterpolation()

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(T0)
  useReplayStore.setState({ playbackMode: 'live', isPlaying: false })
  useReplayStore.getState().clearSnapshots()
  useAircraftTimelineStore.getState().clear()
  useVatsimStore.setState({ referencePosition: { latitude: 37.7, longitude: -122.2 } })
  // Lets go of what the test before drew
  eastDrawn()
})

afterEach(() => {
  vi.useRealTimers()
})

it.each([
  {
    who: 'an airliner first seen in flight on VATSIM, from its second report',
    feed: (s: number) => (s >= 45 ? vatsim(s) : []),
    removedS: null,
    appearsS: [60],
  },
  {
    who: 'an airliner first seen in flight on vNAS, from its second sample',
    feed: (s: number) => (s >= 45 ? vnas(s) : []),
    removedS: null,
    appearsS: [46],
  },
  {
    who: 'a parked aircraft, from its first report',
    feed: (s: number) => (s >= 45 ? vatsim(s, 0) : []),
    removedS: null,
    appearsS: [45],
  },
  {
    who: 'one that left and came back in flight, from its second report again',
    feed: (s: number) => (s <= 100 ? vnas(s) : s >= 165 ? vatsim(s) : []),
    removedS: 101,
    appearsS: [1, 180],
  },
  {
    who: 'one that left and came back parked, from its first report',
    feed: (s: number) => (s <= 100 || s >= 165 ? vatsim(s, 0) : []),
    removedS: 101,
    appearsS: [0, 165],
  },
])('a buffer replay draws from the same frame as live $who', ({ feed, removedS, appearsS }) => {
  const live = drawnLive(feed, removedS)
  expect(appearances(live), 'live').toEqual(appearsS.map((s) => s * 10))
  const back = drawnBack()
  const apart = appearances(back).map((frame, i) => Math.abs(frame - appearances(live)[i]))
  expect(apart.length, 'times it appears').toBe(appearsS.length)
  expect(Math.max(...apart), `frames apart, in replay from ${appearances(back)}`).toBeLessThanOrEqual(1)
  const elsewhere = appearances(live).flatMap((from) =>
    [1, 2, 3, 4, 5, 6, 7, 8, 9]
      .map((i) => from + i)
      .filter((frame) => !(Math.abs((back[frame] ?? Number.NaN) - (live[frame] ?? Number.NaN)) < 10)),
  )
  expect(elsewhere, 'frames of the first second it is elsewhere').toEqual([])
})

it.each([
  { late: 'the first sample', lagsMs: { 100: 3300 }, appearsS: 102 },
  { late: 'the second sample', lagsMs: { 101: 1600 }, appearsS: 102 },
  { late: 'the first two samples', lagsMs: { 100: 3300, 101: 3200 }, appearsS: 103 },
])('a return in flight on vNAS is drawn from the same frame as live with $late received late', ({ lagsMs, appearsS }) => {
  const lateMs = new Map(Object.entries(lagsMs).map(([s, lagMs]) => [Number(s), lagMs]))
  const live = drawnLive((s) => {
    if (s > 60 && s < 100) return []
    return [updateOf('vnas', s, FLOWN_MPS, lateMs.get(s) ?? VNAS_LAG_MS)]
  }, 61)
  expect(appearances(live), 'live').toEqual([10, appearsS * 10])
  expect(appearances(drawnBack()), 'in replay').toEqual(appearances(live))
})
