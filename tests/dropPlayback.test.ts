import { beforeEach, describe, expect, it, vi } from 'vitest'

// Tauri-shaped window before the store modules load, as in vnasSessionEnd.test.ts
const loop = vi.hoisted(() => {
  globalThis.window = { __TAURI_INTERNALS__: { invoke: async () => null } } as unknown as Window & typeof globalThis
  // The interpolation loop re-arms itself through requestAnimationFrame; drawLoopFrameAt runs the armed callback once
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

// Cuts the import cycle airportStore closes, as in vnasSessionEnd.test.ts
vi.mock('../src/renderer/stores/airportStore', () => ({
  useAirportStore: { getState: () => ({ currentAirport: null }) },
}))

import { useAircraftTimelineStore } from '../src/renderer/stores/aircraftTimelineStore'
import {
  DYNAMIC_DELAY_JITTER_BUFFER_MS,
  SOURCE_DISPLAY_DELAYS,
  VNAS_CADENCE_MS,
} from '../src/renderer/constants/aircraft-timeline'
import { useAircraftInterpolation } from '../src/renderer/hooks/useAircraftInterpolation'
import { useReplayStore } from '../src/renderer/stores/replayStore'
import { useVatsimStore } from '../src/renderer/stores/vatsimStore'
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
/** Frames close enough together that the one a new bracket's glide starts from lies within NEAR_M. */
const FINE_STEP_S = 0.01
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

/** Runs `run` with the host clock at second `s`. */
function atSecond<T>(s: number, run: () => T): T {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(T0 + s * 1000)
    return run()
  } finally {
    vi.useRealTimers()
  }
}

/** Admits samples in live playback, each at its receipt and with its source's display delay. */
function receive(callsign: string, samples: AircraftObservation[]): void {
  for (const obs of samples) {
    const observation = { ...obs, displayDelay: SOURCE_DISPLAY_DELAYS[obs.source] }
    const { addObservation } = useAircraftTimelineStore.getState()
    atSecond((obs.receivedAt - T0) / 1000, () => addObservation(callsign, observation, METADATA))
  }
}

/** Ends the aircraft's vNAS run in live playback at second `s`, with `listed` as VATSIM's report of it, if any. */
function dropAt(s: number, listed: AircraftObservation | null): void {
  if (listed) {
    const pilot = {
      cid: METADATA.cid,
      name: 'Test Pilot',
      callsign: CS,
      server: 'USA-WEST',
      pilot_rating: 0,
      latitude: listed.latitude,
      longitude: listed.longitude,
      altitude: listed.altitude / 0.3048,
      groundspeed: listed.groundspeed,
      transponder: '1200',
      heading: listed.heading,
      qnh_i_hg: 29.92,
      qnh_mb: 1013,
      flight_plan: null,
      logon_time: '2026-01-01T00:00:00Z',
      last_updated: '2026-01-01T00:00:00Z',
    }
    useVatsimStore.setState({
      allPilots: [pilot],
      lastVatsimTimestamp: listed.observedAt,
      isPolling: true,
      lastUpdate: new Date(listed.receivedAt),
    })
  }
  atSecond(s, () => useAircraftTimelineStore.getState().dropSourceObservations('vnas', [CS]))
}

/** Opens a buffer replay, as a step back from live does. */
function openReplay(): void {
  useReplayStore.setState({ playbackMode: 'replay' })
  useAircraftTimelineStore.getState().clearInterpolationState()
}

/** Runs one frame of the interpolation loop at second `s`: live, or a buffer replay's without snapshots. */
function drawLoopFrameAt(s: number): void {
  const { frame } = loop
  loop.frame = null
  if (!frame) throw new Error('interpolation loop did not re-arm requestAnimationFrame')
  atSecond(s, () => frame(T0 + s * 1000))
}

/** Seconds a replay frame shows the aircraft behind its own time: the delay of vNAS's cadence, and the lag of its samples. */
function replayLagS(): number {
  return (VNAS_CADENCE_MS + DYNAMIC_DELAY_JITTER_BUFFER_MS + 80) / 1000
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

  it('a recording without a mark goes from its last vNAS sample straight on to its reports', () => {
    const reports = [30, 45, 60].map((s) => sample('vatsim', s, 1500 + (s - 20) * 20, 20))
    loadFile([...vnasRun(0, 20, 0, FLOWN_MPS), ...reports])
    const frames = scrub(0, 60, 5)
    expect(frames.map((f) => [f.s, Math.round(f.east ?? Number.NaN)])).toEqual([
      [0, 0],
      [5, 375],
      [10, 750],
      [15, 1125],
      [20, 1500],
      [25, 1600],
      [30, 1700],
      [35, 1800],
      [40, 1900],
      [45, 2000],
      [50, 2100],
      [55, 2200],
      [60, 2300],
    ])
    expect(frames.map((f) => f.displayS)).toEqual(frames.map((f) => f.s))
  })
})

describe('an instant replay after vNAS dropped the aircraft', () => {
  beforeEach(() => {
    useReplayStore.setState({ playbackMode: 'live' })
    useVatsimStore.setState({ allPilots: [], lastVatsimTimestamp: 0, isPolling: false, lastUpdate: null })
    useAircraftTimelineStore.getState().clear()
  })

  it('an aircraft still on VATSIM goes from its last vNAS sample straight on to the first report', () => {
    receive(CS, vnasRun(0, 20, 0, FLOWN_MPS))
    dropAt(20.3, sample('vatsim', 15, 15 * FLOWN_MPS, FLOWN_MPS))
    receive(CS, [sample('vatsim', 30, 1700, 20), sample('vatsim', 45, 1850, 10)])
    openReplay()
    // From the receipt of the second sample on, 80 ms after it was observed: one moving report alone is not drawn
    const drawn = scrub(1.09, 70, FINE_STEP_S)
    const frames = drawn.map((f) => ({ ...f, s: f.displayS ?? Number.NaN })).filter((f) => !(f.s < 0 || f.s > 45))
    expect(frames[0].s, 'display time of the first frame on the track').toBeLessThan(1)
    expect(frames[frames.length - 1].s, 'display time of the last frame on the track').toBeGreaterThan(44)
    const eastAt = (s: number) => {
      if (s <= 20) return s * FLOWN_MPS
      return s <= 30 ? 1500 + (s - 20) * 20 : 1700 + (s - 30) * 10
    }
    expect(misplaced(frames, eastAt).slice(0, 5)).toEqual([])
    const times = drawn.map((f) => f.displayS ?? Number.NaN)
    expect(times.filter((t, i) => i > 0 && !(t >= times[i - 1]))).toEqual([])
  })

  it('an aircraft removed with the drop is drawn along its track, absent after its end, and in no live frame', () => {
    receive(CS, vnasRun(0, 20, 0, FLOWN_MPS))
    dropAt(20.3, null)
    openReplay()
    const lagS = replayLagS()
    const store = useAircraftTimelineStore.getState()
    expect(
      misplaced(scrub(2.005, 60, FINE_STEP_S), (s) => (s - lagS <= 20 ? (s - lagS) * FLOWN_MPS : null)),
      'replay frames',
    ).toEqual([])
    expect(store.getInterpolatedState(CS, T0 + 20_000), 'its own state before the end').not.toBeNull()
    expect(store.getInterpolatedState(CS, T0 + 30_000), 'its own state past the end').toBeNull()
    expect(store.getShownObservations(CS)?.map((o) => (o.observedAt - T0) / 1000), 'the samples shown').toEqual(
      Array.from({ length: 21 }, (_, s) => s),
    )
    atSecond(61, () => useReplayStore.getState().goLive())
    const live = [61, 61.1, 10].map((s) => atSecond(s, () => scrub(s, s, 1)[0].east))
    expect(live, 'live frames').toEqual([null, null, null])
    expect(store.getInterpolatedState(CS, T0 + 10_000), 'its own state in live').toBeNull()
    expect(store.getShownObservations(CS), 'the samples shown in live').toBeUndefined()
  })

  it('an aircraft back after 2 minutes is absent between its runs, and stands at its first sample from its second on', () => {
    receive(CS, vnasRun(0, 20, 0, TAXI_MPS))
    dropAt(20.3, null)
    receive(CS, vnasRun(140, 160, 3000, TAXI_MPS))
    openReplay()
    const lagS = replayLagS()
    const eastAt = (s: number) => {
      const shown = s - lagS
      if (shown <= 20) return shown * TAXI_MPS
      // Its second sample was received 80 ms after second 141
      return s < 141.08 ? null : 3000 + Math.max(0, shown - 140) * TAXI_MPS
    }
    expect(misplaced(scrub(2.005, 161, FINE_STEP_S), eastAt)).toEqual([])
  })

  it('an aircraft without a drop is drawn on its vNAS track and then its reports, beside one with a drop', () => {
    const staying = 'STAY1'
    receive(CS, vnasRun(0, 20, 0, FLOWN_MPS))
    receive(staying, vnasRun(0, 20, 0, FLOWN_MPS))
    dropAt(20.3, null)
    receive(staying, [30, 45, 60].map((s) => sample('vatsim', s, 1500 + (s - 20) * 20, 20)))
    const { timelines, getRecordedTimelines } = useAircraftTimelineStore.getState()
    const recorded = getRecordedTimelines().get(staying)
    expect(recorded?.observations, 'its recorded samples').toEqual(timelines.get(staying)?.observations)
    expect(recorded?.drawnWhole, 'drawn whole').toBe(true)
    const frames = Array.from({ length: 13 }, (_, i) => {
      openReplay()
      const drawn = useAircraftTimelineStore.getState().getInterpolatedStates(T0 + i * 5000, null).get(staying)
      const east = ((drawn?.longitude ?? Number.NaN) + 122.2) * M_PER_DEG_LON
      return [i * 5, Math.round(east * 10) / 10, Math.round((drawn?.displayTime ?? Number.NaN) - T0)]
    })
    // Not there before its first sample was received, 80 ms after 0 s; display time in ms, slower from the
    // receipt of the first report on, as the lag rises to the reports'
    expect(frames).toEqual([
      [0, Number.NaN, Number.NaN],
      [5, 282.7, 3770],
      [10, 657.7, 8770],
      [15, 1032.7, 13770],
      [20, 1407.7, 18770],
      [25, 1575.4, 23770],
      [30, 1675.4, 28770],
      [35, 1726.2, 31310],
      [40, 1776.2, 33810],
      [45, 1826.2, 36310],
      [50, 1876.2, 38810],
      [55, 1926.2, 41310],
      [60, 1995.4, 44770],
    ])
  })

  it('one that came back during the replay with a single moving report is not drawn in live before its second', () => {
    const staying = 'STAY1'
    useVatsimStore.setState({ referencePosition: { latitude: 37.7, longitude: -122.2 } })
    const drawn = useAircraftInterpolation()
    receive(CS, vnasRun(0, 20, 0, TAXI_MPS))
    receive(staying, vnasRun(0, 20, 0, TAXI_MPS))
    drawLoopFrameAt(20.2)
    dropAt(20.3, null)
    drawLoopFrameAt(20.4)
    expect([...drawn.keys()], 'in live after the drop').toEqual([staying])
    openReplay()
    drawLoopFrameAt(15)
    expect([...drawn.keys()].sort(), 'in the replay').toEqual([CS, staying])
    const stayingEntry = drawn.get(staying)
    receive(CS, [sample('vatsim', 25, 25 * TAXI_MPS, TAXI_MPS)])
    receive(staying, vnasRun(21, 26, 21 * TAXI_MPS, TAXI_MPS))
    atSecond(27, () => useReplayStore.getState().goLive())
    drawLoopFrameAt(27)
    expect(drawn.get(staying), 'live all along, on the first live frame').toBe(stayingEntry)
    expect(drawn.has(CS), 'with one report, on the first live frame').toBe(false)
    drawLoopFrameAt(27.1)
    expect(drawn.has(CS), 'with one report, on the second live frame').toBe(false)
    receive(CS, [sample('vatsim', 40, 40 * TAXI_MPS, TAXI_MPS)])
    drawLoopFrameAt(40.2)
    expect(drawn.has(CS), 'with its second report').toBe(true)
  })
})
