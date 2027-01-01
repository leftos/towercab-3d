// @vitest-environment node
/**
 * How long an aircraft is kept after its last report, by the round of the poller that gave it: one that several airports
 * take turns in does not lose its aircraft between two turns, nor for one failed answer.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AircraftDataSource, AircraftObservation, AircraftTimeline } from '@/types/aircraft-timeline'

vi.mock('react', () => {
  const api = {
    useEffect: (fn: () => unknown) => {
      fn()
    },
    useState: <T>(v: T) => [v, () => {}],
  }
  return { ...api, default: api }
})

// vnasStore loads first so the store import cycle resolves in the order the app resolves it.
await import('@/stores/vnasStore')
const { useAircraftTimelineStore } = await import('@/stores/aircraftTimelineStore')
const { keptUntil } = await import('@/stores/timeline/timelineSurvival')

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const CALLSIGN = 'DAL1'
const METADATA = { cid: 1, aircraftType: 'B738', transponder: '1200', departure: null, arrival: null }

/** A report received `atMs` after T0, of an aircraft in flight unless it is stopped */
function report(source: AircraftDataSource, atMs: number, roundMs?: number, isStopped = false): AircraftObservation {
  return {
    latitude: 37.72,
    longitude: -122.22,
    altitude: 900,
    heading: 90,
    groundspeed: isStopped ? 0 : 140,
    groundTrack: 90,
    headingIsTrue: true,
    onGround: isStopped,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt: T0 + atMs,
    receivedAt: T0 + atMs,
    roundMs,
    source,
    displayDelay: 0,
  }
}

/** How long the prune keeps an aircraft with these reports after the last one (s) */
function keptS(...observations: AircraftObservation[]): number {
  const { source: lastSource, receivedAt: lastReceivedAt } = observations[observations.length - 1]
  const timeline: AircraftTimeline = {
    callsign: CALLSIGN,
    observations,
    metadata: METADATA,
    lastSource,
    lastReceivedAt,
    lastListedAt: null,
  }
  return (keptUntil(timeline, lastReceivedAt) - lastReceivedAt) / 1000
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(T0)
  useAircraftTimelineStore.getState().clear()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('how long an aircraft is kept after its last report', () => {
  it.each([
    { roundMs: undefined, limitS: 30 },
    { roundMs: 2300, limitS: 30 },
    { roundMs: 4600, limitS: 30 },
    { roundMs: 9200, limitS: 30 },
    { roundMs: 16_100, limitS: 37.2 },
    { roundMs: 32_200, limitS: 69.4 },
  ])('with a round of $roundMs ms', ({ roundMs, limitS }) => {
    const before = report('realtraffic', -1000, roundMs)
    expect({
      realTraffic: keptS(report('realtraffic', 0, roundMs)),
      adsbMoving: keptS(report('adsb', 0, roundMs)),
      adsbStopped: keptS(report('adsb', 0, roundMs, true)),
      vatsimAfterIt: keptS(before, report('vatsim', 0)),
      vnasAfterIt: keptS(before, report('vnas', 0)),
    }).toEqual({ realTraffic: limitS, adsbMoving: limitS, adsbStopped: 300, vatsimAfterIt: 30, vnasAfterIt: 30 })
  })

  it('goes by the newest of its reports when rounds change', () => {
    expect(keptS(report('realtraffic', -1000, 32_200), report('realtraffic', 0, 2300))).toBe(30)
    expect(keptS(report('realtraffic', -1000, 2300), report('realtraffic', 0, 32_200))).toBe(69.4)
  })
})

it.each(['realtraffic', 'adsb'] as const)('one failed answer in a round of 16.1 s loses no %s aircraft', (source) => {
  const ROUND_MS = 16_100
  const answersAt = [0, 1, 2, 4, 5].map((turn) => turn * ROUND_MS)
  const isThere = () => useAircraftTimelineStore.getState().timelines.has(CALLSIGN)
  const goneAt: number[] = []
  for (let atMs = 0; atMs <= 7 * ROUND_MS; atMs += 100) {
    vi.setSystemTime(T0 + atMs)
    if (answersAt.includes(atMs)) {
      const observation = report(source, atMs, ROUND_MS)
      useAircraftTimelineStore.getState().addObservationBatch([{ callsign: CALLSIGN, observation, metadata: METADATA }])
    }
    useAircraftTimelineStore.getState().pruneStaleAircraft()
    if (!isThere()) goneAt.push(atMs)
  }
  expect(goneAt).toEqual([])
})
