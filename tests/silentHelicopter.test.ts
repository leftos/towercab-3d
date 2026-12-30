import { afterEach, beforeEach, expect, it, vi } from 'vitest'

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


vi.mock('react', () => {
  const api = { useEffect: () => {}, useState: <T>(value: T) => [value, () => {}] }
  return { ...api, default: api }
})

import { MAX_OBSERVATION_AGE_MS, SOURCE_DISPLAY_DELAYS } from '../src/renderer/constants/aircraft-timeline'
import { updateContact } from '../src/renderer/hooks/interpolation/groundContact'
import { useAircraftTimelineStore } from '../src/renderer/stores/aircraftTimelineStore'
import { useReplayStore } from '../src/renderer/stores/replayStore'
import type { AircraftObservation } from '../src/renderer/types/aircraft-timeline'

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const FT = 0.3048
const HELICOPTER = 'HELI1'
const SILENT_S = (2 * MAX_OBSERVATION_AGE_MS) / 1000

/** Stands at 3 ft, hovers at 9 ft, comes down to 4.2 ft on a slope and stands there. */
const HEIGHTS_FT = [3, 3, 3, 3, 3, 3, 3, 9, 9.5, 9, 9.5, 7, 5, 4.2, 4.2, 4.2]

function sampleAt(s: number, heightFt: number): AircraftObservation {
  return {
    latitude: 37.7,
    longitude: -122.2,
    altitude: heightFt * FT,
    heading: 90,
    groundspeed: 0,
    groundTrack: 90,
    headingIsTrue: true,
    onGround: true,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt: T0 + s * 1000,
    receivedAt: T0 + s * 1000 + 80,
    source: 'vnas',
    displayDelay: SOURCE_DISPLAY_DELAYS.vnas,
    heightAboveGround: heightFt * FT,
  }
}

const store = () => useAircraftTimelineStore.getState()

/** Whether the helicopter is on the ground in the frame drawn at second `s`, or null without a contact. */
function contactAt(s: number): boolean | null {
  const state = store().getInterpolatedState(HELICOPTER, T0 + s * 1000)
  if (!state) throw new Error(`no helicopter is drawn at second ${s}`)
  return updateContact(HELICOPTER, state)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(T0)
  const metadata = { cid: 1, aircraftType: 'EC35', transponder: null, departure: null, arrival: null }
  // What ends the silence is off the ground, and is not to be read before its time
  const samples = [...HEIGHTS_FT.map((ft, s) => sampleAt(s, ft)), sampleAt(HEIGHTS_FT.length + SILENT_S, 40)]
  for (const observation of samples) {
    vi.setSystemTime(observation.receivedAt)
    store().addObservation(HELICOPTER, observation, metadata)
  }
  store().getRecordedTimelines()
  useReplayStore.setState({ playbackMode: 'replay' })
})

afterEach(() => {
  useReplayStore.setState({ playbackMode: 'live' })
  store().clear()
  vi.useRealTimers()
})

it('a helicopter that stands silent for longer than live keeps samples stays on the ground in a replay', () => {
  const landedS = HEIGHTS_FT.length
  const flyingS = landedS + SILENT_S + 5
  const wrong: string[] = []
  // Each time is come to by a seek back from after the silence, which has the samples read again
  for (const s of [10, 100, 290, 320, 500, SILENT_S - 20].map((silentS) => landedS + silentS)) {
    if (contactAt(flyingS) !== false) wrong.push('on the ground in the air')
    if (contactAt(s) !== true) wrong.push(`off the ground at second ${s}`)
  }
  expect(wrong).toEqual([])
})
