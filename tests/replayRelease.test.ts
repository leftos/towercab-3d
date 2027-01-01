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
vi.mock('@/stores/airportStore', () => ({
  useAirportStore: { getState: () => ({ currentAirport: null }) },
}))

/** The latitude of each list pruned while counting is on: one for each update that goes through admission. */
const pruned = vi.hoisted(() => ({ counting: false, latitudes: [] as number[] }))

vi.mock('@/stores/pruneObservations', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/stores/pruneObservations')>()
  return {
    ...original,
    pruneObservations: (observations: AircraftObservation[], now: number) => {
      if (pruned.counting) pruned.latitudes.push(observations[0].latitude)
      return original.pruneObservations(observations, now)
    },
  }
})

import { MAX_OBSERVATION_AGE_MS, MAX_OBSERVATIONS_PER_AIRCRAFT } from '@/constants/aircraft-timeline'
import { pruneObservations } from '@/stores/pruneObservations'
import type { AircraftObservation } from '@/types/aircraft-timeline'
import {
  admitAllHeld,
  fly,
  outcomeOf,
  pick,
  pinClockAndSettings,
  playToLive,
  randomFrom,
  releaseHeldUpdates,
  replay,
  type Scene,
  type SceneEvent,
  T0,
  updateOf,
  VNAS_LAG_MS,
} from './replayReleaseRig'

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

beforeEach(pinClockAndSettings)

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
