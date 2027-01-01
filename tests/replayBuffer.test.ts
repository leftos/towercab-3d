import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'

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

import { registerBroadcastCallbacks, useAircraftTimelineStore } from '../src/renderer/stores/aircraftTimelineStore'
import { PRUNE_INTERVAL, SOURCE_DISPLAY_DELAYS } from '../src/renderer/constants/aircraft-timeline'
import { getAircraftDataSource } from '../src/renderer/hooks/useAircraftDataSource'
import { exportDiagnostic } from '../src/renderer/services/DiagnosticService'
import { addAircraftRemovalListener } from '../src/renderer/stores/aircraftRemovalListeners'
import { loggedLags } from '../src/renderer/stores/displayLagLog'
import { clearDropped } from '../src/renderer/stores/droppedSamples'
import { isLoneMovingReport } from '../src/renderer/stores/recordedObservations'
import { useReplayStore } from '../src/renderer/stores/replayStore'
import { useSettingsStore } from '../src/renderer/stores/settingsStore'
import type { AircraftDataSource, AircraftMetadata, AircraftObservation } from '../src/renderer/types/aircraft-timeline'
import type { DiagnosticPackage, SerializedTimeline } from '../src/renderer/types/diagnostic'
import type { ReplayExportDataV2 } from '../src/renderer/types/replay'

// Seconds from T0 and metres east of the origin
const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const FLOWN = 'FLOWN1'
const OTHER = 'OTHER1'
const M_PER_DEG_LON = 111320 * Math.cos((37.7 * Math.PI) / 180)
const MPS_TO_KT = 1 / 0.514444
const FLOWN_MPS = 75
const VNAS_LAG_MS = 80
const VATSIM_LAG_S = 5
const BUFFER_S = 15 * 60
const METADATA: AircraftMetadata = {
  cid: 1234567,
  aircraftType: 'B738',
  transponder: '1200',
  departure: null,
  arrival: null,
}

interface Update {
  callsign: string
  observation: AircraftObservation
  metadata: AircraftMetadata
}

/** An update of an aircraft at second `s`, `eastM` from the origin, moving east at `mps`, received `lagMs` later. */
function update(
  callsign: string,
  source: AircraftDataSource,
  s: number,
  { eastM, mps, lagMs }: { eastM: number; mps: number; lagMs: number },
): Update {
  const observation: AircraftObservation = {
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
    receivedAt: T0 + s * 1000 + lagMs,
    source,
    displayDelay: SOURCE_DISPLAY_DELAYS[source],
  }
  return { callsign, observation, metadata: METADATA }
}

/** The vNAS sample of second `s` of an aircraft that flies east at FLOWN_MPS from the origin. */
const vnasFlown = (callsign: string, s: number) =>
  update(callsign, 'vnas', s, { eastM: s * FLOWN_MPS, mps: FLOWN_MPS, lagMs: VNAS_LAG_MS })

/** The VATSIM report of the same flight received at second `s`, `lagS` after it was observed; none between polls. */
function vatsimFlown(callsign: string, s: number, lagS: number): Update[] {
  if (s % 15 !== 0) return []
  const observedS = s - lagS
  return [update(callsign, 'vatsim', observedS, { eastM: observedS * FLOWN_MPS, mps: FLOWN_MPS, lagMs: lagS * 1000 })]
}

/** The samples and reports of one flight whose place at each second is `eastAt`, on the ground where it stands. */
function flight(eastAt: (s: number) => number) {
  const at = (source: AircraftDataSource, s: number, lagMs: number): Update => {
    const mps = eastAt(s + 0.5) - eastAt(s - 0.5)
    const sample = update(FLOWN, source, s, { eastM: eastAt(s), mps, lagMs })
    const ground = source === 'vnas' && mps < 1 ? { heightAboveGround: 0, onGround: true } : {}
    return { ...sample, observation: { ...sample.observation, ...ground } }
  }
  return {
    vnas: (s: number) => at('vnas', s, VNAS_LAG_MS),
    /** The report received at second `s`, none between polls */
    vatsim: (s: number, lagS: number) => (s % 15 === 0 ? [at('vatsim', s - lagS, lagS * 1000)] : []),
  }
}

/** Metres covered `s` seconds after an aircraft starts from a stand at 2.5 m/s2 up to FLOWN_MPS. */
const takeoffRoll = (s: number) => {
  const rollS = Math.min(Math.max(s, 0), FLOWN_MPS / 2.5)
  return 1.25 * rollS ** 2 + Math.max(0, s - FLOWN_MPS / 2.5) * FLOWN_MPS
}

const seconds = (fromS: number, toS: number) => Array.from({ length: toS - fromS + 1 }, (_, i) => fromS + i)

const store = () => useAircraftTimelineStore.getState()
const replay = () => useReplayStore.getState()

const setBufferMinutes = (maxReplayDurationMinutes: number) =>
  useSettingsStore.setState((state) => ({ memory: { ...state.memory, maxReplayDurationMinutes } }))

/** Runs the app's second `s` for each from `fromS` to `toS`: its updates, a snapshot each 15 s and the prune timer. */
function run(fromS: number, toS: number, feed: (s: number) => Update[], afterSecond: (s: number) => void = () => {}): void {
  for (let s = fromS; s <= toS; s++) {
    vi.setSystemTime(T0 + s * 1000 + VNAS_LAG_MS)
    const updates = feed(s)
    if (updates.length > 0) store().addObservationBatch(updates)
    if (s % 15 === 0) replay().addSnapshot(new Map(), T0 + s * 1000, 15_000)
    if (s % (PRUNE_INTERVAL / 1000) === 0) store().pruneStaleAircraft()
    afterSecond(s)
  }
}

interface Drawn {
  east: number
  /** Display time in seconds */
  displayS: number
  /** Whether it is worked out from one moving report alone */
  isLone: boolean
}

/** What a frame at the playback position draws of an aircraft, or null when it is not drawn. */
function drawnNow(callsign: string): Drawn | null {
  const state = store().getInterpolatedStates(getAircraftDataSource().timestamp, null).get(callsign)
  if (!state) return null
  const isLone = isLoneMovingReport(state.observationCount, state.reportedGroundspeed)
  return { east: (state.longitude + 122.2) * M_PER_DEG_LON, displayS: (state.displayTime - T0) / 1000, isLone }
}

/** Seeks the buffer replay to `minutes` before its newest snapshot and draws a frame. */
function drawnBack(callsign: string, minutes: number): Drawn | null {
  replay().seekTo(replay().snapshots.length - 1 - minutes * 4)
  return drawnNow(callsign)
}

/** Moves the buffer replay to when the host's clock was at second `s`, as a scrub does, and draws a frame. */
function drawnAtSecond(callsign: string, s: number): Drawn | null {
  const at = T0 + s * 1000 + VNAS_LAG_MS
  const { snapshots, seekTo } = replay()
  const index = snapshots.filter((snapshot) => snapshot.timestamp <= at).length - 1
  seekTo(index)
  const [from, to] = [snapshots[index].timestamp, snapshots[index + 1]?.timestamp]
  if (to !== undefined) useReplayStore.setState({ segmentProgress: (at - from) / (to - from) })
  return drawnNow(callsign)
}

/**
 * Draws 10 live frames in second `s`, and gives where the first has the aircraft: as in the app, null while it has one
 * moving report alone.
 */
function drawnLiveIn(callsign: string, s: number): number | null {
  // As a drawn position closes on its samples from frame to frame, one frame a second would fall behind
  const easts = Array.from({ length: 10 }, (_, i) => {
    vi.setSystemTime(T0 + s * 1000 + VNAS_LAG_MS + i * 100)
    const drawn = drawnNow(callsign)
    return drawn && !drawn.isLone ? drawn.east : null
  })
  return easts[0]
}

/** The seconds a replay frame does not have the aircraft within `nearM` metres of where live drew it. */
function offLive(callsign: string, live: Map<number, number | null>, nearM: (s: number) => number): string[] {
  return [...live].flatMap(([s, east]) => {
    const back = drawnAtSecond(callsign, s)?.east ?? null
    const matches = east === null || back === null ? east === back : Math.abs(back - east) < nearM(s)
    return matches ? [] : [`${s} s: ${back?.toFixed(0)} instead of ${east?.toFixed(0)}`]
  })
}

/** How far a flown aircraft is drawn from where it was at the frame's display time (m), and that time's lag (s). */
function offTrack(drawn: Drawn | null, nowS: number): { meters: number; lagS: number } {
  if (!drawn) return { meters: Number.NaN, lagS: Number.NaN }
  return { meters: Math.abs(drawn.east - drawn.displayS * FLOWN_MPS), lagS: nowS - drawn.displayS }
}

/** Plays 30 s at 10 frames a second from the playback position, and gives the metres moved in each frame. */
function playedSteps(callsign: string): number[] {
  replay().play()
  const steps: number[] = []
  let last = drawnNow(callsign)?.east ?? Number.NaN
  for (let i = 0; i < 300; i++) {
    replay().updatePlayback(100)
    const east = drawnNow(callsign)?.east ?? Number.NaN
    steps.push(east - last)
    last = east
  }
  return steps
}

/** The seconds from the oldest to the newest recorded sample of an aircraft. */
function recordedSpanS(callsign: string): number {
  const samples = store().getRecordedTimelines().get(callsign)?.observations ?? []
  return ((samples.at(-1)?.observedAt ?? Number.NaN) - samples[0]?.observedAt) / 1000
}

/** The parts exportReplay makes its file of. */
function exportedParts(): string[] {
  const made: string[][] = []
  vi.stubGlobal(
    'Blob',
    class {
      constructor(parts: string[]) {
        made.push(parts)
      }
    },
  )
  // Vite defines the app version at build time
  vi.stubGlobal('APP_VERSION', 'test')
  vi.stubGlobal('document', {
    createElement: () => ({ click: () => {} }),
    body: { appendChild: () => {}, removeChild: () => {} },
  })
  const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:replay')
  const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  try {
    replay().exportReplay()
  } finally {
    vi.unstubAllGlobals()
    createUrl.mockRestore()
    revokeUrl.mockRestore()
  }
  expect(made, 'replay files written').toHaveLength(1)
  return made[0]
}

const exported = () => JSON.parse(exportedParts().join('')) as ReplayExportDataV2

/** The diagnostic package saved now, as read back from its file. */
function packaged(): DiagnosticPackage {
  vi.stubGlobal('APP_VERSION', 'test')
  try {
    return JSON.parse(JSON.stringify(exportDiagnostic()))
  } finally {
    vi.unstubAllGlobals()
  }
}

/** Puts the open file's playback at second `s` and draws a frame. */
function drawnInFile(callsign: string, s: number): Drawn | null {
  const range = replay().importedTimeRange
  if (!range) throw new Error('no file is open')
  store().clearInterpolationState()
  useReplayStore.setState({ segmentProgress: (T0 + s * 1000 - range.start) / (range.end - range.start) })
  return drawnNow(callsign)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(T0)
  vi.spyOn(console, 'log').mockImplementation(() => {})
  replay().clearImportedReplay()
  useReplayStore.setState({ playbackMode: 'live', isPlaying: false })
  replay().clearSnapshots()
  store().clear()
  setBufferMinutes(15)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('a buffer replay of 15 minutes of a flown vNAS aircraft', () => {
  beforeEach(() => run(0, BUFFER_S, (s) => [vnasFlown(FLOWN, s)]))

  it.each([10, 14])('draws it where it was, %i minutes back', (minutes) => {
    const { meters, lagS } = offTrack(drawnBack(FLOWN, minutes), BUFFER_S - minutes * 60)
    expect(meters, 'off its track (m)').toBeLessThan(200)
    expect(lagS, 'display time behind the frame (s)').toBeLessThan(3)
  })

  it.each([10, 14])('played for 30 s from %i minutes back moves it on, never back', (minutes) => {
    drawnBack(FLOWN, minutes)
    const steps = playedSteps(FLOWN)
    const moved = steps.reduce((sum, step) => sum + step, 0)
    expect(Math.abs(moved - 30 * FLOWN_MPS), 'off the metres flown').toBeLessThan(100)
    expect(steps.filter((step) => !(step >= 0))).toEqual([])
  })

  it('has the whole buffer recorded, and no more than the buffer and its margin after 40 minutes', () => {
    expect(recordedSpanS(FLOWN)).toBeGreaterThanOrEqual(890)
    run(BUFFER_S + 1, 40 * 60, (s) => [vnasFlown(FLOWN, s)])
    expect(recordedSpanS(FLOWN)).toBeGreaterThanOrEqual(890)
    expect(recordedSpanS(FLOWN)).toBeLessThanOrEqual(17 * 60 + 2)
  })

  it('is shortened by a lower duration: the recording at the next prune, the bar at the next snapshot', () => {
    setBufferMinutes(2)
    store().pruneStaleAircraft()
    // The live timeline keeps its own 5 minutes
    expect(recordedSpanS(FLOWN)).toBeLessThanOrEqual(5 * 60 + 1)
    replay().addSnapshot(new Map(), T0 + BUFFER_S * 1000, 15_000)
    expect(replay().snapshots).toHaveLength(8)
  })

  it('exports in parts that parse to the whole recording, which plays the same once imported', () => {
    const parts = exportedParts()
    expect(parts.length, 'parts').toBeGreaterThan(1)
    const file = JSON.parse(parts.join('')) as ReplayExportDataV2
    const { dynamicDelays } = store()
    const timelines = [...store().getRecordedTimelines()].map(([callsign, timeline]) => {
      const { currentDelayMs, targetDelayMs, lastUpdateTime, intervalHistory, extrapolationBumpMs } =
        dynamicDelays.get(callsign) ?? {}
      return {
        callsign,
        observations: timeline.observations,
        metadata: timeline.metadata,
        lastSource: timeline.lastSource,
        lastReceivedAt: timeline.lastReceivedAt,
        dynamicDelay: { currentDelayMs, targetDelayMs, lastUpdateTime, intervalHistory, extrapolationBumpMs },
      }
    })
    expect(file).toEqual({ version: 2, exportDate: new Date().toISOString(), appVersion: 'test', timelines })

    expect(replay().importReplay(file)).toBe(true)
    for (const minutes of [10, 14]) {
      const s = BUFFER_S - minutes * 60
      expect(offTrack(drawnInFile(FLOWN, s), s).meters, `off its track ${minutes} minutes back (m)`).toBeLessThan(200)
      expect(drawnInFile(FLOWN, s)?.displayS, 'display time').toBeCloseTo(s, 1)
    }
  })
})

describe('a buffer replay shows who was there', () => {
  it('an aircraft that left 8 minutes ago is drawn before it left, not after, and is in the export', () => {
    const leftS = BUFFER_S - 8 * 60
    run(0, BUFFER_S, (s) => [vnasFlown(OTHER, s), ...(s <= leftS ? vatsimFlown(FLOWN, s, VATSIM_LAG_S) : [])])
    expect(store().timelines.has(FLOWN), 'still live').toBe(false)
    expect(offTrack(drawnBack(FLOWN, 9), 0).meters, 'off its track 9 minutes back (m)').toBeLessThan(200)
    expect(drawnBack(FLOWN, 7), '7 minutes back').toBeNull()
    expect(exported().timelines.map((t) => t.callsign).sort()).toEqual([FLOWN, OTHER])
  })

  it('an aircraft that came 5 minutes ago is not drawn before it came', () => {
    const cameS = BUFFER_S - 5 * 60
    run(0, BUFFER_S, (s) => [vnasFlown(OTHER, s), ...(s >= cameS ? [vnasFlown(FLOWN, s)] : [])])
    expect(drawnBack(FLOWN, 8), '8 minutes back').toBeNull()
    expect(offTrack(drawnBack(FLOWN, 4), 0).meters, 'off its track 4 minutes back (m)').toBeLessThan(200)
  })

  it('an aircraft on VATSIM until vNAS took it over 6 minutes ago moves along its reports before that', () => {
    const vnasS = BUFFER_S - 6 * 60
    run(0, BUFFER_S, (s) => (s < vnasS ? vatsimFlown(FLOWN, s, VATSIM_LAG_S) : [vnasFlown(FLOWN, s)]))
    expect(offTrack(drawnBack(FLOWN, 10), 0).meters, 'off its track 10 minutes back (m)').toBeLessThan(200)
    const moved = playedSteps(FLOWN).reduce((sum, step) => sum + step, 0)
    expect(Math.abs(moved - 30 * FLOWN_MPS), 'off the metres flown').toBeLessThan(100)
  })

  it('a parked aircraft vNAS has sent nothing of for 10 minutes stands at its stand over the whole buffer', () => {
    const stand = { eastM: 40, mps: 0 }
    const silentS = BUFFER_S - 10 * 60
    run(0, BUFFER_S, (s) => [
      ...(s <= silentS ? [update(FLOWN, 'vnas', s, { ...stand, lagMs: VNAS_LAG_MS })] : []),
      ...(s % 15 === 0 ? [update(FLOWN, 'vatsim', s - VATSIM_LAG_S, { ...stand, lagMs: VATSIM_LAG_S * 1000 })] : []),
    ])
    const away = replay().snapshots.flatMap((_, index) => {
      replay().seekTo(index)
      const east = drawnNow(FLOWN)?.east ?? Number.NaN
      return Math.abs(east - stand.eastM) < 1 ? [] : [`${index * 15} s: ${east}`]
    })
    expect(away).toEqual([])
  })

  it('a vNAS aircraft that VATSIM reported 20 s late 14 minutes ago is drawn where live drew it', () => {
    const drawnLive = new Map<number, number>()
    const feed = (s: number) => [vnasFlown(FLOWN, s), ...(s === 60 ? vatsimFlown(FLOWN, s, 20) : [])]
    // VATSIM's report comes first, as one observed before the newest vNAS sample is not stored
    run(60, BUFFER_S, (s) => feed(s).reverse(), (s) => {
      // As a drawn position closes on its samples from frame to frame, one frame a second would fall behind
      for (let i = 0; i < 10; i++) {
        vi.setSystemTime(T0 + s * 1000 + VNAS_LAG_MS + i * 100)
        const east = drawnNow(FLOWN)?.east ?? Number.NaN
        if (i === 0) drawnLive.set(s, east)
      }
    })
    const back = drawnBack(FLOWN, 1)
    expect(Math.abs((back?.east ?? Number.NaN) - (drawnLive.get(BUFFER_S - 60) ?? Number.NaN))).toBeLessThan(100)
  })
})

describe('a buffer replay plays each source at the lag live had with it', () => {
  it('a landing on vNAS is drawn where live drew it after 6 minutes on VATSIM alone', () => {
    // Touchdown speed held for 60 s, then braked to a stand at 90 s; on vNAS up to 120 s
    const end = takeoffRoll(90)
    const { vnas, vatsim } = flight((s) => end - takeoffRoll(90 - s))
    const live = new Map<number, number | null>()
    run(0, 120, (s) => [vnas(s)], (s) => live.set(s, drawnLiveIn(FLOWN, s)))
    run(121, 480, (s) => [...vatsim(s, 20), vnasFlown(OTHER, s)], (s) => drawnLiveIn(FLOWN, s))
    expect(store().timelines.get(FLOWN)?.observations.filter((o) => o.source === 'vnas'), 'live vNAS samples').toEqual([])
    expect(offLive(FLOWN, live, () => 100)).toEqual([])
  })

  it.each([
    { left: 'with the hub connection', drops: true },
    { left: 'and timed out', drops: false },
  ])('an aircraft on VATSIM, then 3 minutes on vNAS, that left $left is drawn where live drew it, then gone', ({ drops }) => {
    const { vnas, vatsim } = flight((s) => takeoffRoll(s - 360))
    const live = new Map<number, number | null>()
    const feed = (s: number) => (s < 300 ? vatsim(s, 20) : [vnas(s)])
    run(0, 480, (s) => [...feed(s), vnasFlown(OTHER, s)], (s) => live.set(s, drawnLiveIn(FLOWN, s)))
    if (drops) store().dropSourceObservations('vnas', [FLOWN])
    run(481, 700, (s) => [vnasFlown(OTHER, s)])
    expect(store().timelines.has(FLOWN), 'still live').toBe(false)
    expect(offLive(FLOWN, live, () => 100)).toEqual([])
    expect(drawnAtSecond(FLOWN, 482), '2 s after its last sample').toBeNull()
  })

  // Flown at 75 m/s throughout, each source with a lag and a cadence of its own. `turnsAt` is when live's delay or offset
  // turned (s). In the seconds of `liveStood` live had no sample to move it by, and the recording has: it stood at the
  // first vNAS sample until display time came to it, and at the end of what it draws past a report for want of the next.
  // They go on while the replay makes up for live's lag, which fell by 20 s at once: at the first vNAS sample (302, 182),
  // and as a report left live's list (465)
  const CHANGES = [
    { change: 'vNAS to VATSIM', isVnas: (s: number) => s <= 300, turnsAt: [345, 615], liveStood: [344] },
    { change: 'VATSIM to vNAS', isVnas: (s: number) => s > 300, turnsAt: [301], liveStood: seconds(302, 321) },
    {
      change: 'VATSIM to 2 minutes of vNAS and back',
      isVnas: (s: number) => s > 180 && s <= 300,
      turnsAt: [181, 330, 465, 615],
      liveStood: [...seconds(182, 201), ...seconds(465, 482)],
    },
  ]
  const feedOf = (isVnas: (s: number) => boolean) => (s: number) =>
    isVnas(s) ? [vnasFlown(FLOWN, s)] : vatsimFlown(FLOWN, s, 20)

  it.each(CHANGES)('an aircraft that flies on over a change from $change is drawn where live drew it', (row) => {
    const live = new Map<number, number | null>()
    run(0, 660, feedOf(row.isVnas), (s) => live.set(s, drawnLiveIn(FLOWN, s)))
    const isAfterTurn = (s: number) => row.turnsAt.some((at) => s >= at && s < at + 10)
    const off = offLive(FLOWN, live, (s) => (isAfterTurn(s) ? 300 : 150))
    expect(off.map((line) => Number.parseInt(line, 10)), off.join('\n')).toEqual(row.liveStood)
  })

  it.each(CHANGES)('played over the change from $change it never goes back, and a scrub finds it where playing has it', ({ isVnas }) => {
    run(0, 660, feedOf(isVnas))
    const frames: (Drawn | null)[] = [drawnAtSecond(FLOWN, 170)]
    useReplayStore.setState({ isPlaying: true })
    for (let i = 0; i < 4800; i++) {
      replay().updatePlayback(100)
      frames.push(drawnNow(FLOWN))
    }
    const easts = frames.map((frame) => frame?.east ?? Number.NaN)
    expect(easts.flatMap((east, i) => (i === 0 || east >= easts[i - 1] ? [] : [170 + i / 10]))).toEqual([])
    const apart = Array.from({ length: 96 }, (_, i) => i * 5).filter(
      (s) => !(Math.abs((drawnAtSecond(FLOWN, 170 + s)?.east ?? Number.NaN) - easts[s * 10]) < 10),
    )
    expect(apart, 'seconds after 170 a scrub has it elsewhere').toEqual([])
  })

  it('goes on evenly over a host clock set back by 60 s after 15 minutes', () => {
    const steppedBack = (s: number): Update => {
      const { observation, ...rest } = vnasFlown(FLOWN, s)
      return { ...rest, observation: { ...observation, observedAt: observation.observedAt - 60_000 } }
    }
    run(0, 960, (s) => [s <= BUFFER_S ? vnasFlown(FLOWN, s) : steppedBack(s)])
    const easts = Array.from({ length: 880 }, (_, i) => drawnAtSecond(FLOWN, 75 + i)?.east ?? Number.NaN)
    const uneven = easts.flatMap((east, i) => {
      const step = i === 0 ? FLOWN_MPS : east - easts[i - 1]
      return step >= 0 && step <= 1.5 * FLOWN_MPS ? [] : [`${75 + i} s: ${step.toFixed(0)} m`]
    })
    expect(uneven).toEqual([])
  })
})

describe('an aircraft that braked onto its stand and fell silent with 4 kt on its last sample, for 30 minutes', () => {
  const PARKED = 'PARKED1'
  const [LAST_S, REMOVED_S, BACK_S, END_S] = [37, 1837, 1897, 1920]
  // At 5 m/s until it brakes at 30 s to a stand at 34 s
  const brakedS = (s: number) => Math.min(Math.max(s - 30, 0), 4)
  const eastAt = (s: number) => 5 * Math.min(s, 30) + 5 * brakedS(s) - 0.625 * brakedS(s) ** 2
  const STAND_M = eastAt(LAST_S)
  const onGround = ({ observation, ...rest }: Update, speedKts: number): Update => ({
    ...rest,
    observation: { ...observation, onGround: true, heightAboveGround: 0, groundspeed: speedKts },
  })
  const sampleAt = (source: AircraftDataSource, s: number, lagMs: number) =>
    onGround(update(PARKED, source, s, { eastM: eastAt(s), mps: 0, lagMs }), Math.max(4, 10 - 1.5 * brakedS(s)))
  const isThere = (s: number, isRemoved: boolean) => !isRemoved || s <= REMOVED_S
  const feed = (isRemoved: boolean) => (s: number) => [
    vnasFlown(OTHER, s),
    ...(s <= LAST_S ? [sampleAt('vnas', s, VNAS_LAG_MS)] : []),
    // VATSIM goes on listing it, with a report older than its last vNAS sample
    ...(s > LAST_S && s % 15 === 0 && isThere(s, isRemoved) ? [sampleAt('vatsim', 20, (s - 20) * 1000)] : []),
    // Back in the row beside
    ...(isRemoved && s >= BACK_S
      ? [onGround(update(PARKED, 'vnas', s, { eastM: STAND_M + 100, mps: 0, lagMs: VNAS_LAG_MS }), 0)]
      : []),
  ]
  /** The seconds a playback has it elsewhere than it was: on its stand, then away for a minute, then in the row beside. */
  const wrongIn = (atSecond: (callsign: string, s: number) => Drawn | null, fromS: number, isRemoved: boolean) =>
    seconds(Math.ceil(fromS), END_S - 5).filter((s) => {
      const drawn = atSecond(PARKED, s)
      const east = drawn && !drawn.isLone ? drawn.east : null
      // A replay's display time comes to the removal, and to the return, a second or two later than live
      if (isRemoved && Math.min(Math.abs(s - REMOVED_S), Math.abs(s - BACK_S)) <= 3) return false
      if (isRemoved && s > REMOVED_S && s < BACK_S) return east !== null
      const placeM = isRemoved && s >= BACK_S ? STAND_M + 100 : STAND_M
      return east === null || Math.abs(east - placeM) >= 1
    })

  it.each([
    { fate: 'was removed, and came back a minute later', isRemoved: true },
    { fate: 'is still there', isRemoved: false },
  ])('and $fate, stands there live, in an instant replay and in the saved file', ({ isRemoved }) => {
    const live = new Map<number, number | null>()
    run(0, END_S, feed(isRemoved), (s) => {
      if (isRemoved && s === REMOVED_S) {
        store().removeAircraft(PARKED)
        const kept = store().getRecordedTimelines().get(PARKED)?.observations
        expect.soft(kept?.length, 'samples kept once removed').toBe(2)
      }
      if (s % 60 === 45 && s < REMOVED_S) live.set(s, drawnLiveIn(PARKED, s))
    })
    expect([...live.values()].filter((east) => east === null || Math.abs(east - STAND_M) >= 1), 'live').toEqual([])
    const file = exported()
    replay().seekTo(0)
    const barFromS = (replay().snapshots[0].timestamp - T0) / 1000
    expect(barFromS, 'the start of the bar').toBeLessThan(REMOVED_S - 600)
    expect.soft(wrongIn(drawnAtSecond, barFromS, isRemoved).length, 'seconds wrong in the instant replay').toBe(0)
    expect(replay().importReplay(file)).toBe(true)
    const fileFromS = ((replay().importedTimeRange?.start ?? Number.NaN) - T0) / 1000
    expect(replay().getTotalDuration(), 'the file (s)').toBeLessThanOrEqual(17 * 60)
    expect.soft(wrongIn(drawnInFile, fileFromS, isRemoved).length, 'seconds wrong in the file').toBe(0)
  })
})

describe('an aircraft removed while a buffer replay is open', () => {
  /** What other windows and this one's stores are told of removals, from now on. */
  const heardRemovals = () => {
    const heard: string[][] = []
    onTestFinished(addAircraftRemovalListener((callsigns) => heard.push(callsigns)))
    registerBroadcastCallbacks(
      () => {},
      (callsigns) => heard.push(callsigns),
    )
    onTestFinished(() =>
      registerBroadcastCallbacks(
        () => {},
        () => {},
      ),
    )
    return heard
  }
  const both = (s: number) => [vnasFlown(FLOWN, s), vnasFlown(OTHER, s)]
  const secondsOf = (samples: AircraftObservation[] | undefined) => samples?.map((o) => (o.observedAt - T0) / 1000)

  beforeEach(() => {
    run(0, 300, both)
    replay().seekTo(0)
  })

  it('leaves the recording as it is, and is gone back in live with its minutes recorded, told once', () => {
    const heard = heardRemovals()
    const { timelines, getRecordedTimelines } = store()
    const recording = getRecordedTimelines()
    run(301, 420, both)
    store().removeAircraft(FLOWN)
    run(421, 430, (s) => [vnasFlown(OTHER, s)])
    expect(getRecordedTimelines(), 'the recording').toBe(recording)
    expect(store().timelines, 'the timelines').toBe(timelines)
    expect(heard, 'told during the replay').toEqual([])
    replay().goLive()
    expect([...store().timelines.keys()]).toEqual([OTHER])
    const recorded = store().getRecordedTimelines().get(FLOWN)?.observations
    expect(secondsOf(recorded)).toEqual(seconds(0, 420))
    expect(recorded?.at(-1)?.sourceEnd).toEqual({ at: T0 + 420_000, gone: true })
    expect(heard, 'told back in live').toEqual([[FLOWN], [FLOWN]])
  })

  it('and seen again is there back in live from its return on, and no removal is told', () => {
    const heard = heardRemovals()
    run(301, 320, both)
    store().removeAircraft(FLOWN)
    run(321, 330, (s) => [vnasFlown(OTHER, s)])
    run(331, 340, both)
    replay().goLive()
    expect(secondsOf(store().timelines.get(FLOWN)?.observations)).toEqual(seconds(331, 340))
    const recorded = store().getRecordedTimelines().get(FLOWN)?.observations
    expect(secondsOf(recorded)).toEqual([...seconds(0, 320), ...seconds(331, 340)])
    expect(heard).toEqual([])
  })

  it('or while a file is open, leaves the file as it is', () => {
    expect(replay().importReplay(exported())).toBe(true)
    const { timelines } = store()
    store().removeAircraft(FLOWN)
    expect(store().timelines).toBe(timelines)
  })
})

it('the bar holds no snapshot older than the buffer after the feed paused for 20 minutes', () => {
  run(0, 300, (s) => [vnasFlown(FLOWN, s)])
  const resumedS = 300 + 20 * 60
  run(resumedS, resumedS + 15, (s) => [vnasFlown(FLOWN, s)])
  expect(replay().snapshots.map((snapshot) => Math.round((snapshot.timestamp - T0) / 1000))).toEqual([resumedS, resumedS + 15])
})

it('a replay open at the end of the bar stays on it when a paused feed comes back', () => {
  run(0, 300, (s) => [vnasFlown(FLOWN, s)])
  replay().seekTo(replay().snapshots.length - 1)
  const resumedS = 300 + 20 * 60
  run(resumedS, resumedS, (s) => [vnasFlown(FLOWN, s)])
  const { snapshots, currentIndex, getCurrentSnapshot } = replay()
  expect([snapshots.length, currentIndex]).toEqual([1, 0])
  expect(getCurrentSnapshot(), 'the snapshot shown').toBe(snapshots[0])
})

describe('a buffer replay open while the bar is full', () => {
  const feed = (s: number) => [vnasFlown(FLOWN, s)]
  const shownAt = () => Math.round((getAircraftDataSource().timestamp - T0) / 100)

  beforeEach(() => run(0, BUFFER_S, feed))

  it('stays at the moment on view as snapshots go off the front', () => {
    replay().seekTo(20)
    replay().play()
    replay().updatePlayback(6000)
    const [shown, index] = [shownAt(), replay().currentIndex]
    run(BUFFER_S + 1, BUFFER_S + 60, feed)
    expect(replay().currentIndex, 'snapshots gone from before it').toBe(index - 4)
    expect(replay().playbackStartIndex).toBe(index - 4)
    expect(shownAt()).toBe(shown)
  })

  it('goes to the oldest snapshot once the moment on view is gone', () => {
    replay().seekTo(2)
    useReplayStore.setState({ segmentProgress: 0.5 })
    run(BUFFER_S + 1, BUFFER_S + 60, feed)
    const { currentIndex, segmentProgress, playbackStartIndex, snapshots } = replay()
    expect({ currentIndex, segmentProgress, playbackStartIndex }).toEqual({
      currentIndex: 0,
      segmentProgress: 0,
      playbackStartIndex: 0,
    })
    expect(shownAt()).toBe(Math.round((snapshots[0].timestamp - T0) / 100))
  })
})

it('a diagnostic package has the late reports of a live aircraft, and those inside its vNAS run', () => {
  const inRun = update(FLOWN, 'vatsim', 30.5, { eastM: 0, mps: 0, lagMs: 100 })
  const late = update(FLOWN, 'realtraffic', 40.5, { eastM: 0, mps: 0, lagMs: 5000 })
  const reports = new Map([
    [31, inRun],
    [46, late],
  ])
  // Each report comes just before the vNAS sample of its second
  run(0, 60, (s) => [...(reports.has(s) ? [reports.get(s) as Update] : []), vnasFlown(FLOWN, s)])
  vi.stubGlobal('APP_VERSION', 'test')
  const { timelines } = exportDiagnostic()
  vi.unstubAllGlobals()
  expect(timelines.map((t) => t.callsign)).toEqual([FLOWN])
  expect(timelines[0].observations).toEqual(store().timelines.get(FLOWN)?.observations)
  expect(timelines[0].observations).toEqual(expect.arrayContaining([inRun.observation, late.observation]))
})

it('a diagnostic package saved 5 minutes into a replay has the vNAS samples a drop took a minute before it opened', () => {
  // The first report is newer than the last vNAS sample, so that it is stored
  run(0, 300, (s) => [vnasFlown(FLOWN, s)])
  const [seed] = vatsimFlown(FLOWN, 300, VATSIM_LAG_S)
  store().applySourceDrops([{ callsign: FLOWN, source: 'vnas', seed, at: Date.now() }])
  run(301, 360, (s) => vatsimFlown(FLOWN, s, VATSIM_LAG_S))
  replay().seekTo(0)
  run(361, 665, (s) => vatsimFlown(FLOWN, s, VATSIM_LAG_S))
  const { timelines } = packaged()
  expect(timelines.map((t) => t.callsign)).toEqual([FLOWN])
  const saved = timelines[0].observations.filter((obs) => obs.source === 'vnas')
  expect(saved.at(-1)?.observedAt, 'the newest vNAS sample').toBe(T0 + 300_000)
  expect(saved.length, 'vNAS samples').toBeGreaterThan(200)
})

describe('the recording beside live traffic', () => {
  it('holds the minutes watched over in a replay once back in live', () => {
    const feed = (s: number) => [vnasFlown(FLOWN, s)]
    run(0, 300, feed)
    replay().seekTo(0)
    run(301, 780, feed)
    replay().goLive()
    const seconds = store().getRecordedTimelines().get(FLOWN)?.observations.map((o) => (o.observedAt - T0) / 1000)
    expect(seconds).toEqual(Array.from({ length: 781 }, (_, s) => s))
  })

  it('is read by no live frame: each is the same with it emptied after every update', () => {
    const feed = (s: number) => [
      vnasFlown(FLOWN, s),
      ...vatsimFlown(FLOWN, s, VATSIM_LAG_S),
      ...vatsimFlown(OTHER, s, 20),
      ...(s <= 400 ? [update('PARKED1', 'vnas', s, { eastM: 40, mps: 0, lagMs: VNAS_LAG_MS })] : []),
    ]
    const liveFrames = (afterUpdate: () => void) => {
      store().clear()
      const frames: string[] = []
      run(0, BUFFER_S, feed, (s) => {
        afterUpdate()
        for (let ms = VNAS_LAG_MS; ms < 1000; ms += 250) {
          frames.push(JSON.stringify([...store().getInterpolatedStates(T0 + s * 1000 + ms, null)]))
        }
      })
      return frames
    }
    const kept = liveFrames(() => {})
    const emptied = liveFrames(clearDropped)
    expect(kept.flatMap((frame, i) => (frame === emptied[i] ? [] : [i]))).toEqual([])
    expect(kept.at(-1), 'the last frame').toContain(FLOWN)
  })

  it('stays at the live 5 minutes in an inset', () => {
    vi.stubGlobal('window', { ...window, location: { search: '?viewportId=1&parentOrigin=here' } })
    try {
      run(0, BUFFER_S, (s) => [vnasFlown(FLOWN, s), ...(s <= 60 ? [vnasFlown(OTHER, s)] : [])])
      expect(recordedSpanS(FLOWN)).toBeLessThanOrEqual(5 * 60 + 1)
      expect([...store().getRecordedTimelines().keys()]).toEqual([FLOWN])
      expect(drawnNow(FLOWN), 'drawn').not.toBeNull()
      expect(loggedLags(FLOWN), 'its lag written down').toEqual([])
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('the first 20 s of a saved file that starts between two reports', () => {
  // The newest sample is received 80 ms after second 1200, so the file starts at 180.08 s, between the reports of 175 s
  // and 190 s
  const END_S = 1200
  const LAG_S = 20
  const [BEFORE_S, NEXT_S] = [175, 190]
  const inFileFrom = (feed: (s: number) => Update[]) => {
    run(0, END_S, (s) => [vnasFlown(OTHER, s), ...feed(s)])
    expect(replay().importReplay(exported())).toBe(true)
    expect(((replay().importedTimeRange?.start ?? Number.NaN) - T0) / 1000, 'the start (s)').toBeCloseTo(180.08, 2)
  }
  const movedInSecond = (s: number) =>
    (drawnInFile(FLOWN, s + 1)?.east ?? Number.NaN) - (drawnInFile(FLOWN, s)?.east ?? Number.NaN)
  const FIRST_S = seconds(0, 19).map((i) => 180.08 + i)

  it('has an aircraft in flight at the speed it flew', () => {
    inFileFrom((s) => vatsimFlown(FLOWN, s, LAG_S))
    expect(FIRST_S.map(movedInSecond).filter((mps) => !(Math.abs(mps - FLOWN_MPS) <= 0.05 * FLOWN_MPS))).toEqual([])
    expect(offTrack(drawnInFile(FLOWN, 180.08), 0).meters, 'off its track at the start (m)').toBeLessThan(10)
  })

  it('has one that turns across north on its heading and height between the two reports', () => {
    const climbed = (s: number) => 900 + 5 * s
    inFileFrom((s) =>
      vatsimFlown(FLOWN, s, LAG_S).map(({ observation, ...rest }) => {
        const observedS = s - LAG_S
        const pose = { heading: observedS <= BEFORE_S ? 350 : 10, altitude: climbed(observedS), groundTrack: null }
        return { ...rest, observation: { ...observation, ...pose } }
      }),
    )
    const off = seconds(181, NEXT_S).flatMap((s) => {
      drawnInFile(FLOWN, s)
      const state = store().getInterpolatedState(FLOWN, getAircraftDataSource().timestamp)
      const heading = (((state?.heading ?? Number.NaN) + 180) % 360) - 180
      const altitude = state?.altitude ?? Number.NaN
      const between = -10 + (20 * (s - BEFORE_S)) / (NEXT_S - BEFORE_S)
      const isOn = Math.abs(heading - between) < 0.5 && Math.abs(altitude - climbed(s)) < 25
      return isOn ? [] : [`${s} s: heading ${heading}, altitude ${altitude}`]
    })
    expect(off).toEqual([])
  })

  it('has one that stood silent where it stood', () => {
    // On vNAS up to 10 s, and listed by VATSIM with an older report since
    const stand = { eastM: 40, mps: 0 }
    inFileFrom((s) => {
      const samples = s <= 10 ? [update(FLOWN, 'vnas', s, { ...stand, lagMs: VNAS_LAG_MS })] : []
      const listed = s > 10 && s % 15 === 0 ? [update(FLOWN, 'vatsim', 5, { ...stand, lagMs: (s - 5) * 1000 })] : []
      return [...samples, ...listed].map(({ observation, ...rest }) => {
        return { ...rest, observation: { ...observation, onGround: true, heightAboveGround: 0 } }
      })
    })
    expect(FIRST_S.map(movedInSecond)).toEqual(FIRST_S.map(() => 0))
    expect(drawnInFile(FLOWN, 180.08)?.east).toBeCloseTo(stand.eastM, 3)
  })
})

describe('an imported replay', () => {
  it('of an aircraft on vNAS, VATSIM and vNAS again plays as the instant replay did', () => {
    // It stands while on VATSIM and between, so that its reports are not on the line from one vNAS run to the other
    const { vnas, vatsim } = flight((s) => takeoffRoll(s) - takeoffRoll(s - 150) + takeoffRoll(s - 250))
    run(0, 420, (s) => (s > 120 && s < 300 ? vatsim(s, VATSIM_LAG_S) : [vnas(s)]))
    const instant = [30, 80, 118, 160, 200, 240, 290, 330, 380, 415].map((s) => drawnAtSecond(FLOWN, s))
    expect(replay().importReplay(exported())).toBe(true)
    const apart = instant.map((drawn) => {
      const inFile = drawnInFile(FLOWN, drawn?.displayS ?? Number.NaN)
      return Math.abs((inFile?.east ?? Number.NaN) - (drawn?.east ?? Number.NaN))
    })
    expect(apart.filter((meters) => !(meters < 20))).toEqual([])
  })

  it('of an aircraft on VATSIM before vNAS moves it along its reports, and leaves those inside the vNAS run out', () => {
    const reports = Array.from({ length: 13 }, (_, i) => vatsimFlown(FLOWN, i * 15, 0)).flat()
    // A report during the vNAS run, 2 km off the track
    const inRun = update(FLOWN, 'vatsim', 220.5, { eastM: 220.5 * FLOWN_MPS + 2000, mps: FLOWN_MPS, lagMs: 200 })
    const vnas = Array.from({ length: 60 }, (_, i) => vnasFlown(FLOWN, 190 + i))
    const observations = [...reports, ...vnas, inRun].map((u) => u.observation)
    const timeline: SerializedTimeline = {
      callsign: FLOWN,
      observations,
      metadata: METADATA,
      lastSource: 'vnas',
      lastReceivedAt: observations[observations.length - 1].receivedAt,
    }
    const file = { version: 2, exportDate: '', appVersion: 'test', timelines: [timeline] } as ReplayExportDataV2
    expect(replay().importReplay(file)).toBe(true)
    for (const s of [20, 100, 170, 200, 220.4, 220.6, 240]) {
      expect(offTrack(drawnInFile(FLOWN, s), s).meters, `off its track at ${s} s (m)`).toBeLessThan(200)
    }
  })

  describe.each([
    { file: 'a replay file', saved: exported },
    { file: 'a diagnostic package', saved: packaged },
  ])('from $file of an aircraft that left at 300 s and came back 15 s later with a report observed before that', (row) => {
    const LAG_S = 20
    const save = (untilS: number) => {
      run(0, 300, (s) => [vnasFlown(FLOWN, s), vnasFlown(OTHER, s)])
      store().applySourceDrops([{ callsign: FLOWN, source: 'vnas', seed: null, at: Date.now() }])
      run(301, untilS, (s) => [vnasFlown(OTHER, s), ...(s >= 315 ? vatsimFlown(FLOWN, s, LAG_S) : [])])
      const file = row.saved()
      const observedS = file.timelines
        .find((t) => t.callsign === FLOWN)
        ?.observations.map((obs) => (obs.observedAt - T0) / 1000)
      expect(observedS?.[observedS.indexOf(300) + 1], 'the first report of its return').toBe(295)
      expect(replay().importReplay(file)).toBe(true)
    }
    const barSeconds = () => {
      const { start, end } = replay().importedTimeRange ?? { start: Number.NaN, end: Number.NaN }
      return seconds(Math.ceil((start - T0) / 1000), Math.floor((end - T0) / 1000))
    }

    it('has it on its track up to there, and from the first report of a time after it left', () => {
      save(420)
      const off = barSeconds().filter((s) => {
        const east = drawnInFile(FLOWN, s)?.east ?? null
        // The first report of the return was of 295 s, the next one of 310 s
        if (s > 300 && s < 310) return east !== null
        return east === null || !(Math.abs(east - s * FLOWN_MPS) < 10)
      })
      expect(off.filter((s) => s <= 400)).toEqual([])
    })

    it('has it there after its return when that one report is all there is', () => {
      save(320)
      const missing = barSeconds().filter((s) => drawnInFile(FLOWN, s) === null)
      expect(missing).toEqual([])
      expect(store().getShownObservations(FLOWN), 'the samples shown at the end').toHaveLength(1)
    })
  })

  describe('of an aircraft that stood silent on vNAS for 3 hours beside 10 minutes of traffic', () => {
    const PARKED = 'PARKED1'
    const STAND_M = 40
    const savedS = 3 * 3600
    const removedS = savedS - 5 * 60
    const parked = (source: AircraftDataSource, s: number, lagMs: number): Update => {
      const sample = update(PARKED, source, s, { eastM: STAND_M, mps: 0, lagMs })
      return { ...sample, observation: { ...sample.observation, onGround: true, heightAboveGround: 0 } }
    }
    const feed = (s: number) => [
      // VATSIM goes on listing it, with a report older than its last vNAS sample
      ...(s <= 10 ? [parked('vnas', s, VNAS_LAG_MS)] : s % 15 === 0 ? [parked('vatsim', 5, (s - 5) * 1000)] : []),
      ...(s >= savedS - 600 ? [vnasFlown(OTHER, s)] : []),
    ]
    /** The seconds, out of every tenth of the bar, the file has the aircraft elsewhere than on its stand until `untilS`. */
    const offStand = (untilS: number) => {
      const range = replay().importedTimeRange
      if (!range) throw new Error('no file is open')
      const [startS, endS] = [(range.start - T0) / 1000, (range.end - T0) / 1000]
      return seconds(Math.ceil(startS), Math.floor(endS)).filter((s) => {
        if (s % 10 !== 0) return false
        const east = drawnInFile(PARKED, s)?.east ?? null
        return s <= untilS ? !(east !== null && Math.abs(east - STAND_M) < 1) : east !== null
      })
    }
    const barS = () => replay().getTotalDuration()

    it('has a bar no longer than the buffer and its margin, with the aircraft on its stand from start to end', () => {
      run(0, savedS, feed)
      expect(replay().importReplay(exported())).toBe(true)
      expect(barS()).toBeLessThanOrEqual(17 * 60)
      expect(barS()).toBeGreaterThanOrEqual(600)
      expect(offStand(savedS)).toEqual([])
    })

    it('has it on its stand until it was removed, and gone after that', () => {
      run(0, removedS, feed)
      store().removeAircraft(PARKED)
      run(removedS + 1, savedS, (s) => [vnasFlown(OTHER, s)])
      expect(replay().importReplay(exported())).toBe(true)
      expect(barS()).toBeLessThanOrEqual(17 * 60)
      expect(offStand(removedS)).toEqual([])
    })

    it('is saved the same from an open replay, however long it has been open', () => {
      run(0, savedS, feed)
      const live = exported().timelines
      replay().seekTo(0)
      vi.setSystemTime(T0 + (savedS + 40 * 60) * 1000)
      expect(exported().timelines).toEqual(live)
    })

    it('is saved again from an open file as it was loaded', () => {
      run(0, savedS, feed)
      expect(replay().importReplay(exported())).toBe(true)
      const loaded = new Map([...store().timelines].map(([callsign, { observations }]) => [callsign, [...observations]]))
      setBufferMinutes(1)
      const saved = new Map(exported().timelines.map(({ callsign, observations }) => [callsign, observations]))
      expect(saved).toEqual(loaded)
    })
  })
})
