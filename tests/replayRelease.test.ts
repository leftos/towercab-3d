import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Tauri-shaped window before the store modules load, as in dropPlayback.test.ts
vi.hoisted(() => {
  const saved = new Map<string, string>()
  const localStorage = {
    getItem: (name: string) => saved.get(name) ?? null,
    setItem: (name: string, value: string) => saved.set(name, value),
    removeItem: (name: string) => saved.delete(name),
  }
  const tauri = { invoke: async () => null }
  globalThis.window = { __TAURI_INTERNALS__: tauri, localStorage } as unknown as Window & typeof globalThis
})

// Cuts the import cycle airportStore closes, as in dropPlayback.test.ts
vi.mock('../src/renderer/stores/airportStore', () => ({
  useAirportStore: { getState: () => ({ currentAirport: null }) },
}))

/** The latitude of each list pruned while counting is on: one for each update that goes through admission. */
const pruned = vi.hoisted(() => ({ counting: false, latitudes: [] as number[] }))

vi.mock('../src/renderer/stores/pruneObservations', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/renderer/stores/pruneObservations')>()
  return {
    ...original,
    pruneObservations: (observations: AircraftObservation[], now: number) => {
      if (pruned.counting) pruned.latitudes.push(observations[0].latitude)
      return original.pruneObservations(observations, now)
    },
  }
})

import { MAX_OBSERVATION_AGE_MS, MAX_OBSERVATIONS_PER_AIRCRAFT, SOURCE_DISPLAY_DELAYS } from '../src/renderer/constants/aircraft-timeline'
import { useAircraftTimelineStore } from '../src/renderer/stores/aircraftTimelineStore'
import { droppedCallsigns, droppedOf } from '../src/renderer/stores/droppedSamples'
import { type HeldUpdate, type SourceDrop, takeHeldRounds } from '../src/renderer/stores/heldUpdates'
import { pruneObservations } from '../src/renderer/stores/pruneObservations'
import { useReplayStore } from '../src/renderer/stores/replayStore'
import { useSettingsStore } from '../src/renderer/stores/settingsStore'
import type { AircraftDataSource, AircraftObservation } from '../src/renderer/types/aircraft-timeline'
import { resetRestingHeightsForTests, restingHeightSourceFor } from '../src/renderer/utils/aircraft/restingHeight'

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const M_PER_DEG_LON = 111320 * Math.cos((37.7 * Math.PI) / 180)
const MPS_TO_KT = 1 / 0.514444
const VNAS_LAG_MS = 80

/** What comes to the timeline store at one time of the PC's clock (ms). */
type SceneEvent = { at: number } & (
  | { kind: 'update'; update: HeldUpdate }
  | { kind: 'drop'; callsign: string; source: AircraftDataSource; seed: HeldUpdate | null }
  | { kind: 'removal'; callsign: string }
)

/** Live traffic, then more of it while a buffer replay is open, until LIVE is pressed. */
interface Scene {
  live: SceneEvent[]
  held: SceneEvent[]
  liveAgainAt: number
}

interface Sample {
  callsign: string
  source: AircraftDataSource
  /** ms after T0 on the clock of the source, and on the PC's */
  observedMs: number
  receivedMs: number
  eastM: number
  mps: number
  heightM?: number
  type?: string | null
}

/** One update. The latitude names the aircraft: it is a tenth of a degree for each number in the callsign. */
function updateOf(sample: Sample): HeldUpdate {
  const { callsign, source, observedMs, receivedMs, eastM, mps, heightM, type = 'B738' } = sample
  const observation: AircraftObservation = {
    latitude: 30 + Number(callsign.slice(1)) / 10,
    longitude: -122.2 + eastM / M_PER_DEG_LON,
    altitude: 900,
    heading: 90,
    groundspeed: mps * MPS_TO_KT,
    groundTrack: 90,
    headingIsTrue: true,
    onGround: heightM !== undefined && heightM < 5,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt: T0 + observedMs,
    receivedAt: T0 + receivedMs,
    source,
    displayDelay: SOURCE_DISPLAY_DELAYS[source],
    ...(heightM === undefined ? {} : { heightAboveGround: heightM }),
  }
  const metadata = { cid: 1234567, aircraftType: type, transponder: '1200', departure: null, arrival: null }
  return { callsign, observation, metadata }
}

const store = () => useAircraftTimelineStore.getState()
const replay = () => useReplayStore.getState()
const releaseHeldUpdates = store().releaseHeldUpdates

function play(events: SceneEvent[]): void {
  for (const event of events) {
    vi.setSystemTime(event.at)
    if (event.kind === 'update') store().addObservationBatch([event.update])
    else if (event.kind === 'removal') store().removeAircraft(event.callsign)
    else store().applySourceDrops([dropOf(event)])
  }
}

function dropOf({ callsign, source, seed, at }: Extract<SceneEvent, { kind: 'drop' }>): SourceDrop {
  return { callsign, source, seed, at }
}

/** Puts everything held through admission, as LIVE did before it was shortened. */
function admitAllHeld(): void {
  const now = Date.now()
  for (const { updates, drops, removals } of takeHeldRounds()) {
    if (updates.length > 0) store().addObservationBatch(updates)
    store().applySourceDrops(drops)
    for (const { callsign, at } of removals) {
      vi.setSystemTime(at)
      store().removeAircraft(callsign)
    }
  }
  vi.setSystemTime(now)
  store().pruneStaleAircraft()
}

/** Plays a scene up to the moment before LIVE. */
function playToLive({ live, held, liveAgainAt }: Scene): void {
  resetRestingHeightsForTests()
  useReplayStore.setState({ playbackMode: 'live', isPlaying: false })
  replay().clearSnapshots()
  store().clear()
  play(live)
  store().getInterpolatedStates(Date.now(), null)
  store().getInterpolatedStates(Date.now() + 16, null)
  replay().addSnapshot(new Map(), Date.now(), 15_000)
  replay().seekTo(0)
  play(held)
  vi.setSystemTime(liveAgainAt)
}

const byTimes = (a: AircraftObservation, b: AircraftObservation) =>
  a.observedAt - b.observedAt || a.receivedAt - b.receivedAt || a.source.localeCompare(b.source)

/** Everything LIVE leaves behind, and the frames drawn after it. */
function outcomeOf(scene: Scene, release: () => void) {
  playToLive(scene)
  useAircraftTimelineStore.setState({ releaseHeldUpdates: release })
  let changes = 0
  const unsubscribe = useAircraftTimelineStore.subscribe(() => changes++)
  replay().goLive()
  unsubscribe()
  useAircraftTimelineStore.setState({ releaseHeldUpdates })
  const { timelines, dynamicDelays, recentlyRemoved } = store()
  const archive = droppedCallsigns()
    .sort()
    .map((callsign) => {
      const kept = droppedOf(callsign, null)
      return { callsign, ...kept, observations: [...(kept?.observations ?? [])].sort(byTimes) }
    })
  const callsigns = [...timelines.keys(), ...archive.map(({ callsign }) => callsign)]
  const rests = callsigns.map((callsign) => [callsign, restingHeightSourceFor(callsign, 'B738')])
  const recording = store().getRecordedTimelines()
  const frames = [0, 16, 500, 1000, 3000].map((ms) => store().getInterpolatedStates(scene.liveAgainAt + ms, null))
  return { changes, state: { timelines, dynamicDelays, recentlyRemoved, archive, rests, recording, frames } }
}

const fly = (callsign: string, source: AircraftDataSource, observedMs: number, receivedMs: number): SceneEvent => {
  const eastM = (observedMs / 1000) * 75
  return { at: T0 + receivedMs, kind: 'update', update: updateOf({ callsign, source, observedMs, receivedMs, eastM, mps: 75 }) }
}

const LIVE_S = 300
const HELD_S = 3600
const DROPPED = 'V1'
const REMOVED = 'V2'
const DROP_S = LIVE_S + 2400
const REMOVAL_S = LIVE_S + 3000
const CLOCK_STEP_S = LIVE_S + 1800

/** What second `s` brings of 5 aircraft on vNAS at 1 Hz, whose host's clock steps back by 60 s, and 5 on VATSIM. */
function hourSecond(s: number): SceneEvent[] {
  const events: SceneEvent[] = []
  const at = T0 + s * 1000 + VNAS_LAG_MS
  const observedMs = s * 1000 - (s >= CLOCK_STEP_S ? 60_000 : 0)
  for (const callsign of ['V1', 'V2', 'V3', 'V4', 'V5']) {
    const endS = { [DROPPED]: DROP_S, [REMOVED]: REMOVAL_S }[callsign] ?? Number.POSITIVE_INFINITY
    if (s <= endS) events.push(fly(callsign, 'vnas', observedMs, s * 1000 + VNAS_LAG_MS))
  }
  const onVatsim = ['P6', 'P7', 'P8', 'P9', 'P10', ...(s > DROP_S ? [DROPPED] : [])]
  if (s % 15 === 0) for (const callsign of onVatsim) events.push(fly(callsign, 'vatsim', s * 1000 - 5000, s * 1000))
  if (s === DROP_S) {
    const receivedMs = s * 1000
    const seed = updateOf({ callsign: DROPPED, source: 'vatsim', observedMs: receivedMs - 5000, receivedMs, eastM: s * 75, mps: 75 })
    events.push({ at, kind: 'drop', callsign: DROPPED, source: 'vnas', seed })
  }
  if (s === REMOVAL_S) events.push({ at, kind: 'removal', callsign: REMOVED })
  return events
}

function hourScene(): Scene {
  const seconds = Array.from({ length: LIVE_S + HELD_S + 1 }, (_, s) => hourSecond(s))
  return {
    live: seconds.slice(0, LIVE_S).flat(),
    held: seconds.slice(LIVE_S).flat(),
    liveAgainAt: T0 + (LIVE_S + HELD_S) * 1000 + 500,
  }
}

/** Numbers from 0 to under 1, the same for one seed (mulberry32). */
function randomFrom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32
  }
}

const pick = <T>(random: () => number, values: readonly T[]): T => values[Math.floor(random() * values.length)]

/** Which sources report an aircraft for a while, and how it moves (m/s) and stands over the ground (m) then. */
const PHASES: { sources: AircraftDataSource[]; mps: number; heightM?: number }[] = [
  { sources: ['vnas'], mps: 75, heightM: 400 },
  { sources: ['vnas', 'vatsim'], mps: 75, heightM: 400 },
  { sources: ['vnas'], mps: 5, heightM: 1 },
  { sources: ['vnas', 'vatsim'], mps: 0.7, heightM: 1 },
  { sources: ['vnas'], mps: 0, heightM: 1 },
  { sources: ['vnas', 'vatsim'], mps: 0, heightM: 1 },
  { sources: ['vatsim'], mps: 75 },
  { sources: ['vatsim'], mps: 0 },
  { sources: ['realtraffic', 'vatsim'], mps: 40 },
  { sources: [], mps: 0 },
  { sources: [], mps: 75 },
]

/** An aircraft's traffic of up to `lengthS` seconds, with late, repeated and tied samples, drops and removals. */
function randomTraffic(random: () => number, callsign: string, lengthS: number): SceneEvent[] {
  const events: SceneEvent[] = []
  const type = pick(random, ['B738', 'EC35', null])
  const clockStepS = random() < 0.4 ? random() * lengthS : Number.POSITIVE_INFINITY
  const clockStepMs = pick(random, [-60_000, -5000, 30_000])
  let eastM = 0
  let phase = pick(random, PHASES)
  let phaseEndS = random() * 200
  const periodS = pick(random, [1, 1, 2, 4])
  const add = (sample: Omit<Sample, 'callsign' | 'eastM' | 'mps' | 'type'>) => {
    const update = updateOf({ ...sample, callsign, eastM, mps: phase.mps, type })
    events.push({ at: T0 + sample.receivedMs, kind: 'update', update })
    return update
  }
  for (let s = 0; s <= lengthS; s += periodS) {
    if (s > phaseEndS) {
      phase = pick(random, PHASES)
      phaseEndS = s + (random() < 0.15 ? 500 : random() * 200)
    }
    eastM += phase.mps * periodS
    const hostMs = s * 1000 + (s >= clockStepS ? clockStepMs : 0)
    for (const source of phase.sources) {
      const receivedMs = s * 1000 + VNAS_LAG_MS
      if (source === 'vatsim') {
        if (s % 15 < periodS) add({ source, observedMs: s * 1000 - pick(random, [500, 5000, 20_000]), receivedMs })
        continue
      }
      const chance = random()
      const lateMs = chance < 0.03 ? random() * 8000 : 0
      const tiedMs = chance > 0.97 ? periodS * 1000 : 0
      const { heightM } = phase
      add({ source, observedMs: hostMs - lateMs - tiedMs, receivedMs, heightM })
      if (random() < 0.03) add({ source, observedMs: hostMs, receivedMs: receivedMs + pick(random, [0, 20, 99, 100, 300]), heightM })
    }
    const at = T0 + s * 1000 + 500
    if (random() < 0.002 * periodS) {
      const source = pick(random, ['vnas', 'vnas', 'vatsim'] as const)
      const receivedMs = s * 1000
      const report = { callsign, source: 'vatsim', observedMs: receivedMs - 5000, receivedMs, eastM, mps: phase.mps } as const
      events.push({ at, kind: 'drop', callsign, source, seed: source === 'vnas' && random() < 0.6 ? updateOf(report) : null })
    }
    if (random() < 0.001 * periodS) events.push({ at, kind: 'removal', callsign })
  }
  return events
}

/** The events with the PC's clock set back by `backMs` from the one at `from` on. */
function withClockSetBack(events: SceneEvent[], from: number, backMs: number): SceneEvent[] {
  return events.map((event, i) => {
    if (i < from) return event
    const at = event.at - backMs
    if (event.kind !== 'update') return { ...event, at }
    const { observation } = event.update
    return { ...event, at, update: { ...event.update, observation: { ...observation, receivedAt: observation.receivedAt - backMs } } }
  })
}

function randomScene(seed: number): Scene {
  const random = randomFrom(seed)
  const lengthS = 500 + random() * 1200
  const traffic = ['R1', 'R2', 'R3'].flatMap((callsign) => randomTraffic(random, callsign, lengthS))
  const sorted = traffic.sort((a, b) => a.at - b.at)
  const backMs = pick(random, [20_000, 240_000])
  const events = random() < 0.4 ? withClockSetBack(sorted, Math.floor(random() * sorted.length), backMs) : sorted
  const opened = Math.floor(events.length * random() * 0.5)
  const last = events.at(-1)?.at ?? T0
  return { live: events.slice(0, opened), held: events.slice(opened), liveAgainAt: last + random() * 20_000 }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(T0)
  vi.spyOn(console, 'log').mockImplementation(() => {})
  useSettingsStore.setState((state) => ({ memory: { ...state.memory, maxReplayDurationMinutes: 60 } }))
})

afterEach(() => {
  pruned.counting = false
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('LIVE after a replay held open for an hour', () => {
  it('admits at most 10 minutes of samples of each aircraft', () => {
    playToLive(hourScene())
    pruned.latitudes = []
    pruned.counting = true
    replay().goLive()
    pruned.counting = false
    const counts = new Map<string, number>()
    for (const latitude of pruned.latitudes) {
      const aircraft = `aircraft ${Math.round((latitude - 30) * 10)}`
      counts.set(aircraft, (counts.get(aircraft) ?? 0) + 1)
    }
    const most = (aircraft: string) => (Number(aircraft.split(' ')[1]) <= 5 ? 600 : 40)
    expect(counts.size, 'aircraft').toBe(10)
    expect([...counts].filter(([aircraft, count]) => count > most(aircraft))).toEqual([])
  })

  it('leaves what admitting every sample leaves, and tells the listeners as often', () => {
    const { changes, state } = outcomeOf(hourScene(), releaseHeldUpdates)
    const all = outcomeOf(hourScene(), admitAllHeld)
    expect(state.recording.size, 'recorded aircraft').toBe(10)
    expect(state).toEqual(all.state)
    expect(changes, 'changes of the store').toBe(all.changes)
  })
})

it('LIVE leaves what admitting every held sample leaves, in 200 random scenes', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const { state } = outcomeOf(randomScene(seed), releaseHeldUpdates)
    expect(state, `scene ${seed}`).toEqual(outcomeOf(randomScene(seed), admitAllHeld).state)
  }
}, 300_000)

/** What pruning keeps and takes out, found in two passes. */
function prunedInTwoPasses(observations: AircraftObservation[], now: number) {
  let result = observations.filter((obs) => obs.observedAt >= now - MAX_OBSERVATION_AGE_MS)
  if (result.length < 2 && observations.length >= 2) {
    const byReceivedAt = [...observations].sort((a, b) => a.receivedAt - b.receivedAt)
    result = byReceivedAt.slice(-2).sort((a, b) => a.observedAt - b.observedAt)
  } else if (result.length < 1 && observations.length >= 1) {
    result = observations.slice(-1)
  }
  if (result.length > MAX_OBSERVATIONS_PER_AIRCRAFT) result = result.slice(-MAX_OBSERVATIONS_PER_AIRCRAFT)
  const stays = new Set(result)
  return { pruned: result, removed: observations.filter((obs) => !stays.has(obs)) }
}

it('pruning keeps and takes out what two passes do, in 2,000 random lists', () => {
  const differing: number[] = []
  for (let seed = 1; seed <= 2000; seed++) {
    const random = randomFrom(seed)
    const length = Math.floor(random() * pick(random, [4, 40, 900]))
    const spanMs = pick(random, [1, 2, 20]) * MAX_OBSERVATION_AGE_MS
    const now = T0 + spanMs + pick(random, [0, 0, MAX_OBSERVATION_AGE_MS])
    // Whole tenths of the span, so that samples share times and some lie on the limit
    const observations = Array.from({ length }, (_, id) => {
      const observedAt = T0 + (random() < 0.5 ? Math.floor(random() * 11) / 10 : random()) * spanMs
      return { id, observedAt, receivedAt: observedAt + Math.floor(random() * 3) * 60_000 } as unknown as AircraftObservation
    }).sort((a, b) => a.observedAt - b.observedAt)
    const found = pruneObservations(observations, now)
    const expected = prunedInTwoPasses(observations, now)
    const isSame = (a: AircraftObservation[], b: AircraftObservation[]) => a.length === b.length && a.every((obs, i) => obs === b[i])
    if (!isSame(found.pruned, expected.pruned) || !isSame(found.removed, expected.removed)) differing.push(seed)
  }
  expect(differing).toEqual([])
})
