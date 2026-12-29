import { beforeEach, describe, expect, it, vi } from 'vitest'

// Tauri-shaped window before the store modules load, as in vnasSessionEnd.test.ts
vi.hoisted(() => {
  globalThis.window = { __TAURI_INTERNALS__: { invoke: async () => null } } as unknown as Window & typeof globalThis
})

// Cuts the import cycle airportStore closes, as in vnasSessionEnd.test.ts
vi.mock('../src/renderer/stores/airportStore', () => ({
  useAirportStore: { getState: () => ({ currentAirport: null }) },
}))

import { useAircraftTimelineStore } from '../src/renderer/stores/aircraftTimelineStore'
import { useReplayStore } from '../src/renderer/stores/replayStore'
import type { AircraftDataSource, AircraftMetadata, AircraftObservation } from '../src/renderer/types/aircraft-timeline'

// A recorded file of one aircraft, made by hand: seconds from T0, and metres east of the origin
const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const CS = 'DROP1'
const M_PER_DEG_LON = 111320 * Math.cos((37.7 * Math.PI) / 180)
const MPS_TO_KT = 1 / 0.514444
const FLOWN_MPS = 75
const TAXI_MPS = 5
const PARKED_HEIGHT_M = 0.5
const NEAR_M = 1
const METADATA: AircraftMetadata = {
  cid: 1234567,
  aircraftType: 'B738',
  transponder: '1200',
  departure: null,
  arrival: null,
}

/** A recorded sample at second `s`, `eastM` from the origin, moving east at `mps`. */
function sample(source: AircraftDataSource, s: number, eastM: number, mps: number): AircraftObservation {
  return {
    latitude: 37.7,
    longitude: -122.2 + eastM / M_PER_DEG_LON,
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
    receivedAt: T0 + s * 1000 + 80,
    source,
    displayDelay: 0,
  }
}

/** 1 Hz vNAS samples from `fromS` to `toS`, the first at `eastM`, moving east at `mps`. */
function vnasRun(fromS: number, toS: number, eastM: number, mps: number): AircraftObservation[] {
  return Array.from({ length: toS - fromS + 1 }, (_, i) => sample('vnas', fromS + i, eastM + mps * i, mps))
}

/** The samples with the last one marked as the end of its run, at second `atS`. */
function ended(run: AircraftObservation[], atS: number, gone: boolean): AircraftObservation[] {
  return [...run.slice(0, -1), { ...run[run.length - 1], sourceEnd: { at: T0 + atS * 1000, gone } }]
}

function loadFile(observations: AircraftObservation[]): void {
  useReplayStore.setState({ playbackMode: 'imported' })
  const newest = observations[observations.length - 1]
  const { source: lastSource, receivedAt: lastReceivedAt } = newest
  useAircraftTimelineStore
    .getState()
    .loadImportedTimelines([{ callsign: CS, observations, metadata: METADATA, lastSource, lastReceivedAt }])
}

interface Scrubbed {
  s: number
  /** Metres east of the origin, or null when the aircraft is not drawn */
  east: number | null
  /** Display time in seconds, or null when the aircraft is not drawn */
  displayS: number | null
}

/** One frame each `stepS` seconds from `fromS` to `toS`, one after the other. */
function scrub(fromS: number, toS: number, stepS: number): Scrubbed[] {
  const frames: Scrubbed[] = []
  for (let i = 0; i <= Math.round((toS - fromS) / stepS); i++) {
    const s = fromS + i * stepS
    const drawn = useAircraftTimelineStore.getState().getInterpolatedStates(T0 + s * 1000, null).get(CS)
    frames.push({
      s,
      east: drawn ? (drawn.longitude + 122.2) * M_PER_DEG_LON : null,
      displayS: drawn ? (drawn.displayTime - T0) / 1000 : null,
    })
  }
  return frames
}

/** The seconds whose frame is not within NEAR_M of where `eastAt` has the aircraft (null: not drawn). */
function misplaced(frames: Scrubbed[], eastAt: (s: number) => number | null): string[] {
  return frames.flatMap(({ s, east }) => {
    const expected = eastAt(s)
    const matches = expected === null || east === null ? expected === east : Math.abs(east - expected) < NEAR_M
    return matches ? [] : [`${s} s: ${east?.toFixed(1)} instead of ${expected?.toFixed(1)}`]
  })
}

describe('playing a recording in which vNAS dropped the aircraft', () => {
  beforeEach(() => useAircraftTimelineStore.getState().clear())

  it('a moving aircraft that went with the drop is drawn up to the end of its run and absent after it', () => {
    loadFile(ended(vnasRun(0, 20, 0, FLOWN_MPS), 20, true))
    expect(misplaced(scrub(0, 60, 1), (s) => (s <= 20 ? s * FLOWN_MPS : null))).toEqual([])
  })

  it('an aircraft past its end is absent for a single aircraft\'s state and in a range that always keeps it', () => {
    loadFile(ended(vnasRun(0, 20, 0, FLOWN_MPS), 20, true))
    const range = { latitude: 37.7, longitude: -122.2, radiusNM: 50, keepCallsigns: new Set([CS]) }
    const { getInterpolatedState, getInterpolatedStates } = useAircraftTimelineStore.getState()
    expect(getInterpolatedState(CS, T0 + 20_000), 'at the end').not.toBeNull()
    expect(getInterpolatedStates(T0 + 20_000, range).has(CS), 'at the end, in range').toBe(true)
    expect(getInterpolatedState(CS, T0 + 20_001), 'past the end').toBeNull()
    expect(getInterpolatedStates(T0 + 20_001, range).has(CS), 'past the end, in range').toBe(false)
  })

  it('a parked aircraft silent for 3 minutes before the drop stands until the drop, then is absent', () => {
    const run = vnasRun(0, 20, 40, 0).map((o) => ({ ...o, onGround: true, heightAboveGround: PARKED_HEIGHT_M }))
    loadFile(ended(run, 200, true))
    expect(misplaced(scrub(0, 260, 1), (s) => (s <= 200 ? 40 : null))).toEqual([])
  })

  it('an aircraft that left and came back is absent between its runs and starts the second at its first sample', () => {
    const first = ended(vnasRun(0, 20, 0, TAXI_MPS), 20, true)
    loadFile([...first, ...vnasRun(140, 160, 3000, TAXI_MPS)])
    const eastAt = (s: number) => {
      if (s <= 20) return s * TAXI_MPS
      return s < 140 ? null : 3000 + (s - 140) * TAXI_MPS
    }
    expect(misplaced(scrub(0, 160, 1), eastAt)).toEqual([])
  })

  /** A parked aircraft's vNAS samples each `periodS` up to 60 s, 40 m east, the last marked gone at 85 s. */
  const parkedUntilGone = (periodS: number) => {
    const run = Array.from({ length: 60 / periodS + 1 }, (_, i) => sample('vnas', i * periodS, 40, 0))
    return ended(
      run.map((o) => ({ ...o, onGround: true, heightAboveGround: PARKED_HEIGHT_M })),
      85,
      true,
    )
  }
  const elsewhere = { heading: 200, altitude: 950 }
  it.each([
    { back: 'on VATSIM', periodS: 1, returned: [{ ...sample('vatsim', 100, 160, 0), ...elsewhere }] },
    {
      back: 'on vNAS, parked samples 4 s apart',
      periodS: 4,
      returned: vnasRun(100, 104, 160, 0).map((o) => ({ ...o, ...elsewhere, heightAboveGround: 5 })),
    },
  ])('a parked aircraft that went and came back elsewhere stands at its last sample until its end: $back', (row) => {
    loadFile([...parkedUntilGone(row.periodS), ...row.returned])
    const poses = Array.from({ length: 41 }, (_, i) => {
      const s = 60 + i
      const drawn = useAircraftTimelineStore.getState().getInterpolatedStates(T0 + s * 1000, null).get(CS)
      if (!drawn) return `${s} absent`
      const { heading, altitude, heightAboveGround, groundspeed } = drawn
      const east = (drawn.longitude + 122.2) * M_PER_DEG_LON
      const pose = [east, heading, altitude, groundspeed].map((v) => Math.round(v * 10) / 10)
      return `${s} ${pose.join(' ')}${s <= 85 ? ` height ${heightAboveGround}` : ''}`
    })
    const expected = Array.from({ length: 41 }, (_, i) => {
      const s = 60 + i
      if (s === 100) return '100 160 200 950 0'
      return s <= 85 ? `${s} 40 90 900 0 height ${PARKED_HEIGHT_M}` : `${s} absent`
    })
    expect(poses.filter((pose, i) => pose !== expected[i])).toEqual([])
  })

  it('a frame inside the hold after one drawn in the second run has the aircraft at its held sample', () => {
    loadFile([...parkedUntilGone(1), ...vnasRun(100, 104, 160, 0)])
    expect(misplaced([...scrub(102, 102, 1), ...scrub(70, 70, 1)], (s) => (s === 102 ? 160 : 40))).toEqual([])
  })

  it('an aircraft VATSIM went on reporting goes from its last vNAS sample straight on to the first report', () => {
    // Slowed after the drop, so that going on at the last vNAS speed is not where the reports have it
    const reports = [sample('vatsim', 30, 1700, 20), sample('vatsim', 45, 1850, 10)]
    loadFile([...ended(vnasRun(0, 20, 0, FLOWN_MPS), 20, false), ...reports])
    // Close enough together that the frame a new bracket's glide starts from lies within NEAR_M
    const frames = scrub(0, 45, 0.01)
    const eastAt = (s: number) => {
      if (s <= 20) return s * FLOWN_MPS
      return s <= 30 ? 1500 + (s - 20) * 20 : 1700 + (s - 30) * 10
    }
    expect(misplaced(frames, eastAt)).toEqual([])
    const times = frames.map((f) => f.displayS ?? Number.NaN)
    expect(times.filter((t, i) => i > 0 && !(t >= times[i - 1]))).toEqual([])
  })

  it('a recording without a mark plays with the preference for recent vNAS', () => {
    const reports = [30, 45, 60].map((s) => sample('vatsim', s, 1500 + (s - 20) * 20, 20))
    loadFile([...vnasRun(0, 20, 0, FLOWN_MPS), ...reports])
    // On at the last vNAS speed for 30 s past the last vNAS sample, then on the reports
    const frames = scrub(0, 60, 5)
    expect(frames.map((f) => [f.s, Math.round(f.east ?? Number.NaN)])).toEqual([
      [0, 0],
      [5, 375],
      [10, 750],
      [15, 1125],
      [20, 1500],
      [25, 1875],
      [30, 2250],
      [35, 2625],
      [40, 3000],
      [45, 3375],
      [50, 3375],
      [55, 2838],
      [60, 2300],
    ])
    expect(frames.map((f) => f.displayS)).toEqual(frames.map((f) => f.s))
  })
})
