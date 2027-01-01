// @vitest-environment node
/**
 * Which aircraft with a single report that moves the window draws: one it drew in its last frame of the same traffic,
 * within its exact data radius. Distances are north of the reference.
 */
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { SOURCE_DISPLAY_DELAYS } from '@/constants/aircraft-timeline'
import type { AircraftMetadata, AircraftObservation } from '@/types/aircraft-timeline'

vi.mock('react', () => {
  const api = {
    useEffect: (fn: () => unknown) => {
      fn()
    },
    useState: <T>(v: T) => [v, () => {}],
  }
  return { ...api, default: api }
})

// The interpolation loop re-arms itself through requestAnimationFrame; each frame here runs the armed callback once
let nextFrame: (() => void) | null = null
vi.stubGlobal('requestAnimationFrame', (callback: () => void) => {
  nextFrame = callback
  return 1
})
vi.stubGlobal('cancelAnimationFrame', () => {})

// The store graph loads at the top level, where collection runs it with no timeout (tests/setup/hookBudget.ts).
await import('@/stores/vnasStore')
const { useAircraftTimelineStore } = await import('@/stores/aircraftTimelineStore')
const { useReplayStore } = await import('@/stores/replayStore')
const { useSettingsStore } = await import('@/stores/settingsStore')
const { useVatsimStore } = await import('@/stores/vatsimStore')
const { useAircraftInterpolation } = await import('@/hooks/useAircraftInterpolation')

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const NAME = 'LONE1'
const METADATA: AircraftMetadata = { cid: 1, aircraftType: 'B738', transponder: '1200', departure: null, arrival: null }
const REFERENCE = { latitude: 37.62, longitude: -122.38 }
const RADIUS_NM = 10
const NM_PER_DEG_LAT = 60.04
const KTS = 700

/** A sample of an aircraft that flies south from 18 NM at 0 s, received as it was observed */
function sampleAt(s: number, source: 'vnas' | 'vatsim' = 'vatsim'): AircraftObservation {
  const nm = 18 - (s * KTS) / 3600
  return {
    latitude: REFERENCE.latitude + nm / NM_PER_DEG_LAT,
    longitude: REFERENCE.longitude,
    altitude: 3000,
    heading: 180,
    groundspeed: KTS,
    groundTrack: 180,
    headingIsTrue: true,
    onGround: false,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt: T0 + s * 1000,
    receivedAt: T0 + s * 1000,
    source,
    displayDelay: SOURCE_DISPLAY_DELAYS[source],
  }
}

beforeAll(() => vi.useFakeTimers({ toFake: ['Date'] }))
afterAll(() => vi.useRealTimers())

const { memory } = useSettingsStore.getState()
useSettingsStore.setState({ memory: { ...memory, aircraftDataRadiusNM: RADIUS_NM } })
useVatsimStore.setState({ referencePosition: REFERENCE })
// biome-ignore lint/correctness/useHookAtTopLevel: this is the interpolation singleton, driven outside React
const shown = useAircraftInterpolation()
const store = () => useAircraftTimelineStore.getState()

/** Whether the window draws the aircraft in its frame at a second. */
function isDrawnAt(s: number): boolean {
  vi.setSystemTime(T0 + s * 1000)
  const frame = nextFrame
  if (!frame) throw new Error('the interpolation loop armed no frame')
  frame()
  return shown.has(NAME)
}

/** How far from the reference the store has the aircraft at a second (NM) */
function nmAt(s: number): number {
  const latitude = store().getInterpolatedState(NAME, T0 + s * 1000)?.latitude
  if (latitude === undefined) throw new Error(`not worked out at ${s} s`)
  return (latitude - REFERENCE.latitude) * NM_PER_DEG_LAT
}

it('an aircraft left with one moving report 5 NM outside the radius waits for its second as it enters', () => {
  const LAST_VNAS_S = 14
  for (let s = 0; s <= LAST_VNAS_S; s++) {
    vi.setSystemTime(T0 + s * 1000)
    store().addObservation(NAME, sampleAt(s, 'vnas'), METADATA)
    expect(isDrawnAt(s)).toBe(false)
  }
  expect(nmAt(LAST_VNAS_S)).toBeGreaterThan(RADIUS_NM + 5)
  vi.setSystemTime(T0 + 15_500)
  store().addObservation(NAME, sampleAt(15.5), METADATA)
  store().dropSourceObservations('vnas', [NAME])
  const seconds = Array.from({ length: 50 }, (_, i) => 16 + i)
  expect(seconds.filter(isDrawnAt)).toEqual([])
  expect(nmAt(65), 'inside the radius').toBeLessThan(RADIUS_NM)
  vi.setSystemTime(T0 + 66_000)
  store().addObservation(NAME, sampleAt(66), METADATA)
  expect(isDrawnAt(67)).toBe(true)
})

it('an aircraft just drawn stays drawn when a vNAS drop leaves it one moving report', () => {
  store().clear()
  for (let s = 70; s <= 75; s++) {
    vi.setSystemTime(T0 + s * 1000)
    store().addObservation(NAME, sampleAt(s, 'vnas'), METADATA)
  }
  expect(isDrawnAt(76)).toBe(true)
  vi.setSystemTime(T0 + 76_500)
  store().addObservation(NAME, sampleAt(76.5), METADATA)
  store().dropSourceObservations('vnas', [NAME])
  expect(store().getTimeline(NAME)?.observations).toHaveLength(1)
  expect(isDrawnAt(77)).toBe(true)
})

it('a file with one moving report of a callsign live had just drawn leaves it undrawn, as the file alone does', () => {
  store().clear()
  for (const s of [60, 75]) {
    vi.setSystemTime(T0 + s * 1000)
    store().addObservation(NAME, sampleAt(s), METADATA)
  }
  expect(isDrawnAt(80)).toBe(true)
  const lone = { callsign: NAME, observations: [sampleAt(60)], metadata: METADATA, lastSource: 'vatsim' as const, lastReceivedAt: T0 }
  expect(useReplayStore.getState().importReplay({ version: 2, exportDate: '', appVersion: '', timelines: [lone] })).toBe(true)
  expect(store().getTimeline(NAME)?.observations).toHaveLength(1)
  expect(isDrawnAt(81)).toBe(false)
})
