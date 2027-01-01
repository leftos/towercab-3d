import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ADSB_STOPPED_TIMEOUT_MS } from '@/constants/adsb'
import { AIRCRAFT_TIMEOUT, LISTED_AIRCRAFT_TIMEOUT_MS } from '@/constants/aircraft-timeline'
import { useReplayStore } from '@/stores/replayStore'
import { useSettingsStore } from '@/stores/settingsStore'
import type { AircraftDataSource } from '@/types/aircraft-timeline'
import { fly, pinClockAndSettings, playToLive, replay, type SceneEvent, store, T0, updateOf, VNAS_LAG_MS } from './replayReleaseRig'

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

const CALLSIGN = 'V1'

/** A VATSIM report of the aircraft in flight at each 15 s from one second to another. */
const reports = (fromS: number, toS: number): SceneEvent[] =>
  Array.from({ length: Math.floor((toS - fromS) / 15) + 1 }, (_, i) => {
    const receivedMs = (fromS + i * 15) * 1000
    return fly(CALLSIGN, 'vatsim', receivedMs - 5000, receivedMs)
  })

/** A sample of the aircraft on its stand, from vNAS unless said otherwise, at each second from one to another. */
const parked = (fromS: number, toS: number, source: AircraftDataSource = 'vnas'): SceneEvent[] =>
  Array.from({ length: toS - fromS + 1 }, (_, i) => {
    const observedMs = (fromS + i) * 1000
    const receivedMs = observedMs + VNAS_LAG_MS
    const update = updateOf({ callsign: CALLSIGN, source, observedMs, receivedMs, eastM: 0, mps: 0, heightM: 1 })
    return { at: T0 + receivedMs, kind: 'update', update }
  })

/** The vNAS drop of the aircraft at a second. */
const dropAt = (s: number): SceneEvent => ({ at: T0 + s * 1000, kind: 'drop', callsign: CALLSIGN, source: 'vnas', seed: null })

/** The removal of the aircraft at a second. */
const removalAt = (s: number): SceneEvent => ({ at: T0 + s * 1000, kind: 'removal', callsign: CALLSIGN })

/** VATSIM naming the aircraft at each 15 s from one second to another with the report it sent at an earlier one. */
const listed = (fromS: number, toS: number, reportS: number): SceneEvent[] =>
  Array.from({ length: Math.floor((toS - fromS) / 15) + 1 }, (_, i) =>
    fly(CALLSIGN, 'vatsim', reportS * 1000 - 5000, (fromS + i * 15) * 1000),
  )

/** Plays traffic, the part from `heldFromS` on held by an open replay, and presses LIVE at a second. */
function returnToLive(live: SceneEvent[], held: SceneEvent[], liveAgainS: number): void {
  playToLive({ live, held, liveAgainAt: T0 + liveAgainS * 1000 })
  replay().goLive()
}

/** What the recording has of the aircraft, sample by sample. */
const recorded = () => store().getRecordedTimelines().get(CALLSIGN)?.observations ?? []

/** The ends after which the aircraft was gone, each as the second it was there until. */
const goneAtS = () =>
  recorded().flatMap(({ sourceEnd }) => (sourceEnd?.gone ? [(sourceEnd.at - T0) / 1000] : []))

/** Whether a second replay draws the aircraft at each of the seconds. */
function isDrawnInReplay(seconds: number[]): boolean[] {
  useReplayStore.setState({ playbackMode: 'replay' })
  return seconds.map((s) => store().getInterpolatedStates(T0 + s * 1000, null).has(CALLSIGN))
}

beforeEach(pinClockAndSettings)

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('an aircraft that left and came back during a replay is absent in between in a second replay', () => {
  returnToLive(reports(0, 120), [...reports(135, 150), ...reports(450, 600)], 601)
  expect(goneAtS()).toEqual([145])
  expect(isDrawnInReplay([140, 300, 590])).toEqual([true, false, true])
})

it('one that left before the first held update is absent until it is back', () => {
  returnToLive(reports(0, 120), reports(450, 600), 601)
  expect(goneAtS()).toEqual([115])
  expect(isDrawnInReplay([110, 300, 590])).toEqual([true, false, true])
})

it('a parked one that left for good is recorded until it left, not until LIVE', () => {
  returnToLive(parked(0, 60), parked(61, 120), 600)
  expect(goneAtS()).toEqual([120 + AIRCRAFT_TIMEOUT / 1000])
  expect(store().timelines.has(CALLSIGN)).toBe(false)
  expect(isDrawnInReplay([100, 300])).toEqual([true, false])
})

it('updates trimmed from a long replay end no run', () => {
  useSettingsStore.setState((state) => ({ memory: { ...state.memory, maxReplayDurationMinutes: 5 } }))
  returnToLive(parked(0, 60), parked(61, 2400), 2400.5)
  expect(recorded().some(({ observedAt }) => observedAt === T0 + 100_000), 'kept from the start of the replay').toBe(false)
  expect(goneAtS()).toEqual([])
  expect(store().dynamicDelays.get(CALLSIGN)?.lastDisplayTime, 'goes on from its last live frame').toBeDefined()
})

it.each([
  ['a vNAS drop comes after held updates', parked(0, 60), [...parked(61, 120), dropAt(500)]],
  ['a vNAS drop comes with nothing else held', parked(0, 120), [dropAt(500)]],
  ['a removal comes after held updates', parked(0, 60), [...parked(61, 120), removalAt(500)]],
])('a silent one that %s later is there until it left', (_, live, held) => {
  returnToLive(live, held, 600)
  expect(goneAtS()).toEqual([120 + AIRCRAFT_TIMEOUT / 1000])
  expect(store().timelines.has(CALLSIGN)).toBe(false)
  expect(isDrawnInReplay([100, 300])).toEqual([true, false])
})

it('a stopped ADS-B one is there for as long as its silence is allowed', () => {
  returnToLive(parked(0, 30, 'adsb'), parked(31, 60, 'adsb'), 400)
  expect(goneAtS()).toEqual([60 + ADSB_STOPPED_TIMEOUT_MS / 1000])
  expect(isDrawnInReplay([300, 380])).toEqual([true, false])
})

it('a moving one VATSIM still lists is there for as long as the listing allows', () => {
  returnToLive(reports(0, 120), listed(135, 165, 120), 200)
  // A moving one's recording ends at its last sample, so the allowance shows in when it was taken out
  expect(store().recentlyRemoved.get(CALLSIGN)?.removedAt).toBe(T0 + 120_000 + LISTED_AIRCRAFT_TIMEOUT_MS)
})
