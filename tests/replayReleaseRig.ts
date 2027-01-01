/** Scenes of traffic held while a buffer replay is open, and what pressing LIVE leaves of them. */

import { vi } from 'vitest'
import { SOURCE_DISPLAY_DELAYS } from '@/constants/aircraft-timeline'
import { useAircraftTimelineStore } from '@/stores/aircraftTimelineStore'
import { droppedCallsigns, droppedOf } from '@/stores/droppedSamples'
import { type HeldUpdate, type SourceDrop, takeHeldRounds } from '@/stores/heldUpdates'
import { useReplayStore } from '@/stores/replayStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { survivesPrune } from '@/stores/timeline/timelineSurvival'
import type { AircraftDataSource, AircraftObservation } from '@/types/aircraft-timeline'
import { resetRestingHeightsForTests, restingHeightSourceFor } from '@/utils/aircraft/restingHeight'

export const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const M_PER_DEG_LON = 111320 * Math.cos((37.7 * Math.PI) / 180)
const MPS_TO_KT = 1 / 0.514444
export const VNAS_LAG_MS = 80

/** What comes to the timeline store at one time of the PC's clock (ms). */
export type SceneEvent = { at: number } & (
  | { kind: 'update'; update: HeldUpdate }
  | { kind: 'drop'; callsign: string; source: AircraftDataSource; seed: HeldUpdate | null }
  | { kind: 'removal'; callsign: string }
)

/** Live traffic, then more of it while a buffer replay is open, until LIVE is pressed. */
export interface Scene {
  live: SceneEvent[]
  held: SceneEvent[]
  liveAgainAt: number
}

export interface Sample {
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
export function updateOf(sample: Sample): HeldUpdate {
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

/** The state of the timeline store. */
export const store = () => useAircraftTimelineStore.getState()
/** The state of the replay store. */
export const replay = () => useReplayStore.getState()
export const releaseHeldUpdates = store().releaseHeldUpdates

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

/** Takes out an aircraft the prune would no longer have at `now`, as of the last millisecond it would have had it. */
function pruneSilent(callsign: string, now: number): void {
  const timeline = store().timelines.get(callsign)
  if (!timeline || survivesPrune(timeline, now)) return
  let kept = timeline.lastReceivedAt
  let gone = Math.ceil(now)
  while (gone - kept > 1) {
    const middle = Math.floor((kept + gone) / 2)
    if (survivesPrune(timeline, middle)) kept = middle
    else gone = middle
  }
  vi.setSystemTime(kept)
  store().removeAircraft(callsign)
}

/** Puts everything held through admission, as LIVE did before it was shortened. */
export function admitAllHeld(): void {
  const now = Date.now()
  for (const { updates, drops, removals } of takeHeldRounds()) {
    for (const [i, { callsign, observation }] of updates.entries()) {
      if (updates.findIndex((update) => update.callsign === callsign) === i) pruneSilent(callsign, observation.receivedAt)
    }
    vi.setSystemTime(now)
    if (updates.length > 0) store().addObservationBatch(updates)
    for (const { callsign, at } of [...drops, ...removals]) pruneSilent(callsign, at)
    vi.setSystemTime(now)
    store().applySourceDrops(drops)
    for (const { callsign, at } of removals) {
      vi.setSystemTime(at)
      store().removeAircraft(callsign)
    }
  }
  for (const callsign of store().timelines.keys()) pruneSilent(callsign, now)
  vi.setSystemTime(now)
  store().pruneStaleAircraft()
}

/** Plays a scene up to the moment before LIVE. */
export function playToLive({ live, held, liveAgainAt }: Scene): void {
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
export function outcomeOf(scene: Scene, release: () => void) {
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

/** The update a source sends of an aircraft flying east at 75 m/s. */
export const fly = (callsign: string, source: AircraftDataSource, observedMs: number, receivedMs: number): SceneEvent => {
  const eastM = (observedMs / 1000) * 75
  return { at: T0 + receivedMs, kind: 'update', update: updateOf({ callsign, source, observedMs, receivedMs, eastM, mps: 75 }) }
}

/** Numbers from 0 to under 1, the same for one seed (mulberry32). */
export function randomFrom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32
  }
}

/** One of the values, chosen by the next random number. */
export const pick = <T>(random: () => number, values: readonly T[]): T => values[Math.floor(random() * values.length)]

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

/** A scene of three aircraft whose traffic the seed decides. */
export function randomScene(seed: number): Scene {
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

/** Pins the clock at T0, quiets the console log and sets an hour of replay, before each test. */
export function pinClockAndSettings(): void {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(T0)
  vi.spyOn(console, 'log').mockImplementation(() => {})
  useSettingsStore.setState((state) => ({ memory: { ...state.memory, maxReplayDurationMinutes: 60 } }))
}
