import { beforeEach, describe, expect, it, vi } from 'vitest'

// Tauri-shaped window before the store modules load — see vnasStore.subscribe.test.ts.
vi.hoisted(() => {
  globalThis.window = { __TAURI_INTERNALS__: { invoke: async () => null } } as unknown as Window & typeof globalThis
})

/**
 * airportStore is the module that closes the aircraftTimelineStore → viewportStore →
 * airportStore → vnasStore import cycle. Node's async module loader drains microtasks
 * mid-graph, so vnasStore's module-scope removal-listener registration would otherwise
 * hit aircraftTimelineStore's not-yet-initialised listener set. Cut the cycle here.
 */
vi.mock('../src/renderer/stores/airportStore', () => ({
  useAirportStore: { getState: () => ({ currentAirport: null }) },
}))

import {
  AIRCRAFT_TIMEOUT,
  DROP_HOLD_RELEASE_MS,
  DYNAMIC_DELAY_MAX_MS,
  DYNAMIC_DELAY_MIN_MS,
  SOURCE_DISPLAY_DELAYS,
  VNAS_PREFERENCE_THRESHOLD_MS,
} from '../src/renderer/constants/aircraft-timeline'
import type {
  AircraftDataSource,
  AircraftMetadata,
  AircraftObservation,
  DropHold,
  TimelineInterpolationResult,
} from '../src/renderer/types/aircraft-timeline'
import type { SerializedTimeline } from '../src/renderer/types/diagnostic'
import type { ReplayExportDataV2 } from '../src/renderer/types/replay'
import type { PilotData } from '../src/renderer/types/vatsim'
import { STOPPED_SPEED_KTS } from '../src/renderer/constants/flightPhase'
import { exportDiagnostic } from '../src/renderer/services/DiagnosticService'
import { addAircraftRemovalListener } from '../src/renderer/stores/aircraftRemovalListeners'
import { registerBroadcastCallbacks, useAircraftTimelineStore } from '../src/renderer/stores/aircraftTimelineStore'
import { clearDropped } from '../src/renderer/stores/droppedSamples'
import { useReplayStore } from '../src/renderer/stores/replayStore'
import { useVatsimStore } from '../src/renderer/stores/vatsimStore'
import { useVnasStore } from '../src/renderer/stores/vnasStore'

const METADATA: AircraftMetadata = {
  cid: 1234567,
  aircraftType: 'B738',
  transponder: '1200',
  departure: null,
  arrival: null,
}

function observation(source: AircraftDataSource, observedAt: number, receivedAt: number): AircraftObservation {
  return {
    latitude: 37.7,
    longitude: -122.2,
    altitude: 900,
    heading: 300,
    groundspeed: 140,
    groundTrack: 300,
    headingIsTrue: true,
    onGround: false,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt,
    receivedAt,
    source,
    displayDelay: 0,
  }
}

function pilot(callsign: string): PilotData {
  return {
    cid: 1234567,
    name: 'Test Pilot',
    callsign,
    server: 'USA-WEST',
    pilot_rating: 0,
    latitude: 37.71,
    longitude: -122.21,
    altitude: 1000,
    groundspeed: 140,
    transponder: '1200',
    heading: 300,
    qnh_i_hg: 29.92,
    qnh_mb: 1013,
    flight_plan: null,
    logon_time: '2026-10-02T00:00:00Z',
    last_updated: '2026-10-02T00:00:00Z',
  }
}

/** Live playback, no VATSIM pilot list, no timelines, and a vNAS session subscribed to OAK. */
function resetStores(): void {
  useReplayStore.setState({ playbackMode: 'live' })
  useVatsimStore.setState({ allPilots: [], lastVatsimTimestamp: 0, isPolling: false, lastUpdate: null })
  useAircraftTimelineStore.getState().clear()
  useVnasStore.setState({
    aircraftStates: new Map(),
    sessionFacilities: [],
    status: {
      state: 'subscribed',
      environment: 'live',
      subscribedFacilities: ['OAK'],
      error: null,
      available: true,
      lastSessionEnd: null,
    },
  })
}

describe('vNAS session end', () => {
  beforeEach(resetStores)

  it('drops vNAS-only aircraft and strips vNAS observations without a seed when VATSIM lists neither, holding nothing (TC3D-6)', () => {
    const now = Date.now()
    const { addObservation } = useAircraftTimelineStore.getState()

    // vNAS-only aircraft
    addObservation('VNAS1', observation('vnas', now - 4000, now - 3900), METADATA)
    addObservation('VNAS1', observation('vnas', now - 1000, now - 900), METADATA)

    // Aircraft VATSIM also reports, where the vNAS observation is newest
    addObservation('BOTH1', observation('vatsim', now - 16000, now - 15900), METADATA)
    addObservation('BOTH1', observation('vnas', now - 1000, now - 900), METADATA)

    useAircraftTimelineStore.getState().dropSourceObservations('vnas')

    const { timelines } = useAircraftTimelineStore.getState()
    expect(timelines.has('VNAS1')).toBe(false)

    const both1 = timelines.get('BOTH1')
    expect(both1).toBeDefined()
    // No pilot record: every vNAS sample goes and nothing holds the aircraft, though its stored report is older
    expect(both1?.observations.map((obs) => obs.source)).toEqual(['vatsim'])
    expect(both1?.lastSource).toBe('vatsim')
    expect(both1?.lastReceivedAt).toBe(now - 15900)
    expect(useAircraftTimelineStore.getState().dynamicDelays.get('BOTH1')?.dropHold).toBeUndefined()
  })

  it('strips every vNAS observation when the pilot record is newer than the last vNAS sample', () => {
    const now = Date.now()
    const vatsimTimestamp = now - 500
    const batchReceivedAt = now - 200
    useVatsimStore.setState({
      allPilots: [pilot('BOTH1')],
      lastVatsimTimestamp: vatsimTimestamp,
      isPolling: true,
      lastUpdate: new Date(batchReceivedAt),
    })

    const { addObservation } = useAircraftTimelineStore.getState()
    addObservation('BOTH1', observation('vatsim', now - 16000, now - 15900), METADATA)
    addObservation('BOTH1', observation('vnas', now - 2000, now - 1900), METADATA)
    addObservation('BOTH1', observation('vnas', now - 1000, now - 900), METADATA)

    useAircraftTimelineStore.getState().dropSourceObservations('vnas')

    const both1 = useAircraftTimelineStore.getState().timelines.get('BOTH1')
    expect(both1?.observations.map((obs) => obs.source)).toEqual(['vatsim', 'vatsim'])
    expect(both1?.observations.map((obs) => obs.observedAt)).toEqual([now - 16000, vatsimTimestamp])
    expect(both1?.lastSource).toBe('vatsim')
    expect(both1?.lastReceivedAt).toBe(batchReceivedAt)
  })

  it('keeps an aircraft VATSIM lists even when its timeline holds only vNAS observations', () => {
    const now = Date.now()
    const batchReceivedAt = now - 2000
    useVatsimStore.setState({
      allPilots: [pilot('LISTED1')],
      lastVatsimTimestamp: now - 5000,
      isPolling: true,
      lastUpdate: new Date(batchReceivedAt),
    })

    // The VATSIM points were skipped or pruned during the vNAS stream; only stale vNAS ones remain.
    const { addObservation } = useAircraftTimelineStore.getState()
    addObservation('LISTED1', observation('vnas', now - 61000, now - 60900), METADATA)
    addObservation('LISTED1', observation('vnas', now - 60000, now - 59900), METADATA)

    useAircraftTimelineStore.getState().dropSourceObservations('vnas')
    useAircraftTimelineStore.getState().pruneStaleAircraft()

    const listed = useAircraftTimelineStore.getState().timelines.get('LISTED1')
    expect(listed).toBeDefined()
    expect(listed?.observations.map((obs) => obs.source)).toEqual(['vatsim'])
    expect(listed?.observations[0].receivedAt).toBe(batchReceivedAt)
    expect(listed?.lastSource).toBe('vatsim')
    expect(listed?.lastReceivedAt).toBe(batchReceivedAt)
  })

  it('does not seed from the pilot list while VATSIM is not polling', () => {
    const now = Date.now()
    useVatsimStore.setState({
      allPilots: [pilot('LISTED1')],
      lastVatsimTimestamp: now - 5000,
      isPolling: false,
      lastUpdate: new Date(now - 2000),
    })
    useAircraftTimelineStore.getState().addObservation('LISTED1', observation('vnas', now - 1000, now - 900), METADATA)

    useAircraftTimelineStore.getState().dropSourceObservations('vnas')

    expect(useAircraftTimelineStore.getState().timelines.has('LISTED1')).toBe(false)
  })

  it('does not seed from a pilot list older than the aircraft timeout', () => {
    const now = Date.now()
    useVatsimStore.setState({
      allPilots: [pilot('LISTED1')],
      lastVatsimTimestamp: now - AIRCRAFT_TIMEOUT - 5000,
      isPolling: true,
      lastUpdate: new Date(now - AIRCRAFT_TIMEOUT - 1000),
    })
    useAircraftTimelineStore.getState().addObservation('LISTED1', observation('vnas', now - 1000, now - 900), METADATA)

    useAircraftTimelineStore.getState().dropSourceObservations('vnas')

    expect(useAircraftTimelineStore.getState().timelines.has('LISTED1')).toBe(false)
  })

  it('replaces a stored VATSIM point at the seed time, keeps older ones, and holds at the newer last vNAS sample', () => {
    const now = Date.now()
    const vatsimTimestamp = now - 5000
    const batchReceivedAt = now - 4000
    useVatsimStore.setState({
      allPilots: [pilot('BOTH1')],
      lastVatsimTimestamp: vatsimTimestamp,
      isPolling: true,
      lastUpdate: new Date(batchReceivedAt),
    })

    const { addObservation } = useAircraftTimelineStore.getState()
    addObservation('BOTH1', { ...observation('vatsim', now - 20000, now - 19000), latitude: 10 }, METADATA)
    addObservation('BOTH1', { ...observation('vatsim', vatsimTimestamp, batchReceivedAt), latitude: 20 }, METADATA)
    addObservation('BOTH1', observation('vnas', now - 1000, now - 900), METADATA)

    useAircraftTimelineStore.getState().dropSourceObservations('vnas')

    const observations = useAircraftTimelineStore.getState().timelines.get('BOTH1')?.observations ?? []
    // The seed is older than the last vNAS sample: the aircraft holds there, a sample its timeline no longer stores
    expect(observations.map((obs) => obs.observedAt)).toEqual([now - 20000, vatsimTimestamp])
    const hold = useAircraftTimelineStore.getState().dynamicDelays.get('BOTH1')?.dropHold
    expect(hold?.point.source).toBe('vnas')
    expect(hold?.point.observedAt).toBe(now - 1000)
    expect(observations[0].latitude).toBe(10)
    expect(observations[1].latitude).toBe(pilot('BOTH1').latitude)
    expect(observations[1].receivedAt).toBe(batchReceivedAt)
  })

  it('holds at the newest observed vNAS sample when an older one arrived last', () => {
    const now = Date.now()
    useVatsimStore.setState({
      allPilots: [pilot('BOTH1')],
      lastVatsimTimestamp: now - 5000,
      isPolling: true,
      lastUpdate: new Date(now - 4000),
    })

    const { addObservation } = useAircraftTimelineStore.getState()
    addObservation('BOTH1', observation('vnas', now - 3000, now - 2900), METADATA)
    addObservation('BOTH1', { ...observation('vnas', now - 1000, now - 900), heading: 90 }, METADATA)
    addObservation('BOTH1', { ...observation('vnas', now - 2000, now - 500), heading: 40 }, METADATA)

    useAircraftTimelineStore.getState().dropSourceObservations('vnas')

    const hold = useAircraftTimelineStore.getState().dynamicDelays.get('BOTH1')?.dropHold
    expect(hold?.point.observedAt).toBe(now - 1000)
    expect(hold?.point.heading).toBe(90)
  })

  it("keeps a surviving timeline's delay state in dynamicDelays after dropping a source", () => {
    const now = Date.now()
    const { addObservation } = useAircraftTimelineStore.getState()
    const vatsimDelay = SOURCE_DISPLAY_DELAYS.vatsim
    addObservation('BOTH1', { ...observation('vatsim', now - 16000, now - 15900), displayDelay: vatsimDelay }, METADATA)
    addObservation('BOTH1', observation('vnas', now - 1000, now - 900), METADATA)
    const before = useAircraftTimelineStore.getState().dynamicDelays.get('BOTH1')
    expect(before).toBeDefined()

    useAircraftTimelineStore.getState().dropSourceObservations('vnas')

    // One surviving observation: no interval to measure, so the target falls back to its
    // display delay, while the eased fields carry over from the state it had. No pilot record, so no hold.
    const { timelines, dynamicDelays } = useAircraftTimelineStore.getState()
    expect(timelines.get('BOTH1')?.observations.map((obs) => obs.source)).toEqual(['vatsim'])
    expect(dynamicDelays.get('BOTH1')).toEqual({
      ...before,
      targetDelayMs: Math.max(DYNAMIC_DELAY_MIN_MS, Math.min(DYNAMIC_DELAY_MAX_MS, vatsimDelay)),
      intervalHistory: [],
    })
    expect(dynamicDelays.get('BOTH1')?.dropHold).toBeUndefined()
    expect(timelines.get('BOTH1')).not.toHaveProperty('dynamicDelay')
  })

  it("puts a dropped-out timeline's delay state in the graveyard", () => {
    const now = Date.now()
    const { addObservation } = useAircraftTimelineStore.getState()
    addObservation('VNAS1', observation('vnas', now - 2000, now - 1900), METADATA)
    addObservation('VNAS1', observation('vnas', now - 1000, now - 900), METADATA)
    const before = useAircraftTimelineStore.getState().dynamicDelays.get('VNAS1')
    expect(before).toBeDefined()

    useAircraftTimelineStore.getState().dropSourceObservations('vnas')

    const { recentlyRemoved, dynamicDelays } = useAircraftTimelineStore.getState()
    expect(recentlyRemoved.get('VNAS1')?.dynamicDelay).toBe(before)
    expect(dynamicDelays.has('VNAS1')).toBe(false)
  })

  it('leaves unlisted callsigns untouched when the drop is scoped', () => {
    const now = Date.now()
    const { addObservation } = useAircraftTimelineStore.getState()
    addObservation('A', observation('vnas', now - 1000, now - 900), METADATA)
    addObservation('B', observation('vnas', now - 1000, now - 900), METADATA)
    const timelineB = useAircraftTimelineStore.getState().timelines.get('B')

    useAircraftTimelineStore.getState().dropSourceObservations('vnas', ['A'])

    const { timelines } = useAircraftTimelineStore.getState()
    expect(timelines.has('A')).toBe(false)
    expect(timelines.get('B')).toBe(timelineB)
  })

  it('leaves timelines alone outside live playback', () => {
    const now = Date.now()
    useAircraftTimelineStore.getState().addObservation('VNAS1', observation('vnas', now - 1000, now - 900), METADATA)
    useReplayStore.setState({ playbackMode: 'replay' })

    useAircraftTimelineStore.getState().dropSourceObservations('vnas')

    expect(useAircraftTimelineStore.getState().timelines.get('VNAS1')?.observations).toHaveLength(1)
  })

  it('drops the callsign from the timeline when the hub reports it disconnected', () => {
    const now = Date.now()
    useAircraftTimelineStore.getState().addObservation('VNAS1', observation('vnas', now - 1000, now - 900), METADATA)

    useVnasStore.getState().removeAircraft('VNAS1')

    expect(useAircraftTimelineStore.getState().timelines.has('VNAS1')).toBe(false)
  })

  it('clears aircraft state and subscriptions when the session ends', () => {
    const now = Date.now()
    useAircraftTimelineStore.getState().addObservation('VNAS1', observation('vnas', now - 1000, now - 900), METADATA)
    useVnasStore.setState({ aircraftStates: new Map([['VNAS1', {} as never]]) })

    useVnasStore.getState().handleSessionEnded()

    expect(useAircraftTimelineStore.getState().timelines.has('VNAS1')).toBe(false)
    const state = useVnasStore.getState()
    expect(state.aircraftStates.size).toBe(0)
    expect(state.status.subscribedFacilities).toEqual([])
    expect(state.sessionFacilities).toEqual([])
  })
})

// The vNAS drop hold (TC3D-396). GHOST41's shape: a departure climbing out on vNAS, whose VATSIM reports reach the host
// 11.5 s after VATSIM observed them, every 15 s; the vNAS hub then disconnects it. Frames run on a fake host clock.
const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const CS = 'GHOST41'
const CLIMB_KTS = 150
const KT_TO_MPS = 0.514444
const M_PER_DEG_LON = 111320 * Math.cos((37.7 * Math.PI) / 180)
const VNAS_LAG_MS = 80
const LATE_VATSIM_MS = 11_500
const VATSIM_PERIOD_MS = 15_000
const FIRST_VATSIM_RECEIVED_MS = 7000
const DROP_AT_MS = 60_300
const DROP_FRAME_MS = 100
// The last vNAS sample before the drop, at scenario second 60
const LAST_VNAS_S = 60
// A session end with the host clock 20 s ahead of VATSIM's, whose reports are 10 s old when fetched
const HOST_AHEAD_MS = 20_000
const REPORT_AGE_MS = 10_000
const SESSION_AIRCRAFT = 50
// vNAS stalls here, 8 s before the hub disconnect, so the aircraft is drawn past its last vNAS position at the drop
const STALLED_LAST_VNAS_S = 52
const STALLED_UNTIL_MS = 110_000
const PARKED_VNAS_PERIOD_MS = 2000
const PARKED_HEIGHT_M = 0.5
// Reports 2 s old stamped 22 s before their receipt: the host clock runs 20 s ahead of VATSIM's, so none is observed
// after the last vNAS sample before the hold expires, and each places the aircraft 20 s past its observed time
const SKEWED_REPORT_RECEIVED_S = [7, 22, 37, 52, 67, 82]
const SKEWED_REPORT_AGE_MS = 2000
const SKEWED_STAMP_LAG_MS = 22_000
const POSITION_TOLERANCE_M = 1e-3
const DISPLAY_TIME_TOLERANCE_MS = 1e-3

/** A sample at scenario ms `atMs` of the aircraft flying east from the origin at CLIMB_KTS, received `lagMs` later. */
function flown(source: AircraftDataSource, atMs: number, lagMs: number): AircraftObservation {
  const eastM = CLIMB_KTS * KT_TO_MPS * (atMs / 1000)
  return {
    ...observation(source, T0 + atMs, T0 + atMs + lagMs),
    longitude: -122.2 + eastM / M_PER_DEG_LON,
    heading: 90,
    groundTrack: 90,
    groundspeed: CLIMB_KTS,
    displayDelay: SOURCE_DISPLAY_DELAYS[source],
  }
}

/** 1 Hz vNAS samples for scenario seconds `fromS` to `toS`. */
function vnasSeconds(fromS: number, toS: number): AircraftObservation[] {
  return Array.from({ length: toS - fromS + 1 }, (_, i) => flown('vnas', (fromS + i) * 1000, VNAS_LAG_MS))
}

/** VATSIM's reports, received every 15 s from FIRST_VATSIM_RECEIVED_MS up to `untilMs`, each observed 11.5 s before. */
function lateVatsim(untilMs: number): AircraftObservation[] {
  const reports: AircraftObservation[] = []
  for (let rcv = FIRST_VATSIM_RECEIVED_MS; rcv <= untilMs; rcv += VATSIM_PERIOD_MS) {
    reports.push(flown('vatsim', rcv - LATE_VATSIM_MS, LATE_VATSIM_MS))
  }
  return reports
}

/** A sample at scenario ms `atMs` of an aircraft parked at the origin, received `lagMs` later; vNAS's carry a height. */
function parked(source: AircraftDataSource, atMs: number, lagMs: number): AircraftObservation {
  return {
    ...observation(source, T0 + atMs, T0 + atMs + lagMs),
    heading: 90,
    groundTrack: 90,
    groundspeed: 0,
    onGround: true,
    displayDelay: SOURCE_DISPLAY_DELAYS[source],
    ...(source === 'vnas' ? { heightAboveGround: PARKED_HEIGHT_M } : {}),
  }
}

/** A VATSIM report received at scenario second `receivedS` by a host 20 s ahead of VATSIM's clock. */
function skewedReport(receivedS: number): AircraftObservation {
  const receivedMs = receivedS * 1000
  return {
    ...flown('vatsim', receivedMs - SKEWED_REPORT_AGE_MS, 0),
    observedAt: T0 + receivedMs - SKEWED_STAMP_LAG_MS,
    receivedAt: T0 + receivedMs,
  }
}

/** VATSIM's pilot list entry for a report. */
function pilotOf(callsign: string, report: AircraftObservation): PilotData {
  return {
    ...pilot(callsign),
    latitude: report.latitude,
    longitude: report.longitude,
    altitude: report.altitude / 0.3048,
    groundspeed: report.groundspeed,
    heading: report.heading,
  }
}

const eastOf = (state: { longitude: number }) => (state.longitude + 122.2) * M_PER_DEG_LON

interface DropFrame {
  now: number
  result: TimelineInterpolationResult | undefined
  /** The hold after the frame */
  hold: DropHold | undefined
  /** The display-delay statistics after the frame */
  intervals: number[]
  stored: AircraftObservation[]
}

interface DropScenario {
  vnas: AircraftObservation[]
  vatsim: AircraftObservation[]
  /** Scenario ms of the hub disconnect, with VATSIM's pilot list holding the newest report received; none by default */
  dropAtMs?: number
  untilMs: number
  /** Scenario ms [from, to] between which the frame loop draws nothing (exclusive); data still arrives */
  pausedMs?: [number, number]
  /** Whether the samples the drop took out are forgotten at once, so no later file has them */
  forgetsDropped?: boolean
  /** A buffer replay opened and left at scenario ms `atMs`, before its live frame, with frames at `framesMs` */
  replay?: { atMs: number; framesMs: number[] }
}

/** Opens a buffer replay, draws its frames at the scenario ms and goes back to live. */
function openAndLeaveReplay(framesMs: number[]): void {
  useReplayStore.setState({ playbackMode: 'replay' })
  useAircraftTimelineStore.getState().clearInterpolationState()
  for (const ms of framesMs) useAircraftTimelineStore.getState().getInterpolatedStates(T0 + ms, null)
  useReplayStore.getState().goLive()
}

/**
 * Feeds vNAS (one sample at a time) and VATSIM (by batch) as they are received, drops the aircraft's vNAS at
 * `dropAtMs`, prunes stale aircraft every second and interpolates a frame every DROP_FRAME_MS up to `untilMs`.
 */
function runDrop({ vnas, vatsim, dropAtMs, untilMs, pausedMs, forgetsDropped, replay }: DropScenario): DropFrame[] {
  const store = useAircraftTimelineStore
  const frames: DropFrame[] = []
  let nextVnas = 0
  let nextVatsim = 0
  let newestVatsim: AircraftObservation | null = null
  let dropped = dropAtMs === undefined
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    for (let ms = 0; ms <= untilMs; ms += DROP_FRAME_MS) {
      const now = T0 + ms
      vi.setSystemTime(now)
      if (!dropped && ms >= (dropAtMs ?? Number.POSITIVE_INFINITY)) {
        dropped = true
        if (newestVatsim) {
          useVatsimStore.setState({
            allPilots: [pilotOf(CS, newestVatsim)],
            lastVatsimTimestamp: newestVatsim.observedAt,
            isPolling: true,
            lastUpdate: new Date(newestVatsim.receivedAt),
          })
        }
        store.getState().dropSourceObservations('vnas', [CS])
        if (forgetsDropped) clearDropped()
      }
      while (nextVnas < vnas.length && vnas[nextVnas].receivedAt <= now) {
        store.getState().addObservation(CS, vnas[nextVnas++], METADATA)
      }
      const batch = []
      while (nextVatsim < vatsim.length && vatsim[nextVatsim].receivedAt <= now) {
        newestVatsim = vatsim[nextVatsim++]
        batch.push({ callsign: CS, observation: newestVatsim, metadata: METADATA })
      }
      if (batch.length > 0) store.getState().addObservationBatch(batch)
      if (ms % 1000 === 0) store.getState().pruneStaleAircraft()
      if (pausedMs && ms > pausedMs[0] && ms < pausedMs[1]) continue
      if (ms === replay?.atMs) openAndLeaveReplay(replay.framesMs)
      const result = store.getState().getInterpolatedStates(now, null).get(CS)
      const delay = store.getState().dynamicDelays.get(CS)
      frames.push({
        now,
        result,
        hold: delay?.dropHold,
        intervals: delay?.intervalHistory ?? [],
        stored: store.getState().timelines.get(CS)?.observations ?? [],
      })
    }
  } finally {
    vi.useRealTimers()
  }
  return frames
}

/**
 * Whether the visibility gate (`useAircraftInterpolation`) draws a frame's result: two drawn points, a stopped report, a
 * drop hold, or any report of an aircraft the frame before drew.
 */
function drawable(result: TimelineInterpolationResult | undefined, drawnBefore: boolean): boolean {
  if (!result || result.observationCount < 1) return false
  return (
    drawnBefore || result.observationCount >= 2 || result.reportedGroundspeed < STOPPED_SPEED_KTS || result.heldAtDrop
  )
}

/** The frames the visibility gate hides after the first one it draws. */
function hiddenOnceSeen(frames: DropFrame[]): DropFrame[] {
  let drawn = false
  let seen = false
  return frames.filter((f) => {
    drawn = drawable(f.result, drawn)
    seen ||= drawn
    return seen && !drawn
  })
}

/**
 * Every frame from the first the visibility gate draws on draws the aircraft, and its display time never moves back
 * from one frame to the next.
 */
function expectDisplayTimeNeverBack(frames: DropFrame[]): void {
  const seen = frames.slice(frames.findIndex((f) => drawable(f.result, false)))
  expect(hiddenOnceSeen(frames).length, 'frames hiding the aircraft once seen').toBe(0)
  const times = seen.flatMap((f) => (f.result ? [f.result.displayTime] : []))
  const back = times.findIndex((t, i) => i > 0 && t < times[i - 1] - 1e-6)
  const step = back === -1 ? null : `${(times[back - 1] - T0).toFixed(0)} -> ${(times[back] - T0).toFixed(0)} ms`
  expect(step, 'display time stepping back').toBeNull()
}

/** No frame draws the aircraft behind the frame before it, along its eastbound track. */
function expectPositionNeverBack(frames: DropFrame[]): void {
  const east = frames.flatMap((f) => (f.result ? [eastOf(f.result)] : []))
  const back = east.findIndex((e, i) => i > 0 && e < east[i - 1] - POSITION_TOLERANCE_M)
  const step = back === -1 ? null : `${east[back - 1].toFixed(1)} -> ${east[back].toFixed(1)} m`
  expect(step, 'position stepping back').toBeNull()
}

/** The frames from the drop until display time first reaches `observedAt`. */
function fromDropUntil(frames: DropFrame[], observedAt: number): DropFrame[] {
  const afterDrop = frames.filter((f) => f.now >= T0 + DROP_AT_MS)
  const reached = afterDrop.findIndex((f) => (f.result?.displayTime ?? 0) >= observedAt)
  return reached === -1 ? afterDrop : afterDrop.slice(0, reached)
}

/** Runs `run` with the host clock at scenario ms `ms`. */
async function atHostTime<T>(ms: number, run: () => T | Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(T0 + ms)
    return await run()
  } finally {
    vi.useRealTimers()
  }
}

/** A sample as its source and the scenario second it was observed at. */
function outlineOf(sample: AircraftObservation): string {
  return `${sample.source} ${(sample.observedAt - T0) / 1000}`
}

/** The aircraft's exported samples in order, each end of a run after its last sample. */
function outline(timelines: SerializedTimeline[]): string[] {
  const samples = timelines.filter((t) => t.callsign === CS).flatMap((t) => t.observations)
  return samples.flatMap((o) => {
    if (!o.sourceEnd) return [outlineOf(o)]
    return [outlineOf(o), `end ${(o.sourceEnd.at - T0) / 1000} ${o.sourceEnd.gone ? 'gone' : 'stays'}`]
  })
}

/** The replay file exportReplay writes, read back from the blob it hands to the download link. */
async function exportedReplay(): Promise<ReplayExportDataV2> {
  const blobs: Blob[] = []
  const createUrl = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    blobs.push(blob as Blob)
    return 'blob:replay'
  })
  const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  // Vite defines the app version at build time
  vi.stubGlobal('APP_VERSION', 'test')
  vi.stubGlobal('document', {
    createElement: () => ({ click: () => {} }),
    body: { appendChild: () => {}, removeChild: () => {} },
  })
  try {
    useReplayStore.getState().exportReplay()
  } finally {
    vi.unstubAllGlobals()
    createUrl.mockRestore()
    revokeUrl.mockRestore()
  }
  expect(blobs, 'replay files written').toHaveLength(1)
  return JSON.parse(await blobs[0].text()) as ReplayExportDataV2
}

describe('vNAS drop hold (TC3D-396)', () => {
  beforeEach(resetStores)

  it('a vNAS departure dropped at a hub disconnect, with VATSIM reports 11.5 s late every 15 s for 6 min, never moves display time back through the hold, its release and the 5-min prune', () => {
    const untilMs = DROP_AT_MS + 6 * 60_000
    const frames = runDrop({
      vnas: vnasSeconds(0, LAST_VNAS_S),
      vatsim: lateVatsim(untilMs),
      dropAtMs: DROP_AT_MS,
      untilMs,
    })
    expect(frames.some((f) => f.hold !== undefined), 'frames holding').toBe(true)
    expect(frames[frames.length - 1].hold, 'the hold at the end').toBeUndefined()
    const oldestAtEnd = frames[frames.length - 1].stored[0]
    expect(oldestAtEnd.observedAt - T0, 'oldest stored report at the end (pruned)').toBeGreaterThan(DROP_AT_MS)
    expectDisplayTimeNeverBack(frames)
  })

  it('control: a buffer-replay seek still moves display time back', () => {
    const frames = runDrop({ vnas: vnasSeconds(0, 20), vatsim: [], untilMs: 20_000 })
    const live = frames[frames.length - 1].result?.displayTime ?? Number.NaN
    useReplayStore.setState({ playbackMode: 'replay' })
    const store = useAircraftTimelineStore.getState()
    const seek = store.getInterpolatedStates(T0 + 10_000, null).get(CS)?.displayTime ?? Number.NaN
    const further = store.getInterpolatedStates(T0 + 5000, null).get(CS)?.displayTime ?? Number.NaN
    expect(live - seek, 'display time moved back by the seek to 10 s').toBeGreaterThan(9000)
    expect(seek - further, 'display time moved back by the seek to 5 s').toBeCloseTo(5000, 3)
  })

  it('the 30 s preference flip of a moving vNAS aircraft never moves display time back', () => {
    // VATSIM saw it first; vNAS goes quiet at 60 s while it flies on, and VATSIM's reports from before vNAS anchor the
    // mixed list once vNAS has been silent 30 s. The lag behind now then grows at half speed to VATSIM's
    const untilMs = 160_000
    const frames = runDrop({ vnas: vnasSeconds(12, LAST_VNAS_S), vatsim: lateVatsim(untilMs), untilMs })
    const settled = frames.filter((f) => f.now >= T0 + 150_000)
    expect(settled.length, 'frames once the new lag is reached').toBeGreaterThan(0)
    const anchorOffsetMs = (r: TimelineInterpolationResult, now: number) => r.displayTime - now + r.displayDelay
    const vnasAnchored = settled.filter((f) => f.result && anchorOffsetMs(f.result, f.now) > -LATE_VATSIM_MS + 1)
    expect(vnasAnchored.length, 'frames not anchored to the VATSIM report').toBe(0)
    expectDisplayTimeNeverBack(frames)
  })

  it('an aircraft drawn past its last vNAS position at a hub disconnect stays where it was last drawn: display time and position never move back', () => {
    const frames = runDrop({
      vnas: vnasSeconds(0, STALLED_LAST_VNAS_S),
      vatsim: lateVatsim(STALLED_UNTIL_MS),
      dropAtMs: DROP_AT_MS,
      untilMs: STALLED_UNTIL_MS,
    })
    const lastDrawn = frames.filter((f) => f.now < T0 + DROP_AT_MS).pop()?.result as TimelineInterpolationResult
    expect(lastDrawn.displayTime - T0, 'display time at the drop, past the last vNAS sample').toBeGreaterThan(
      STALLED_LAST_VNAS_S * 1000 + 5000,
    )
    expectDisplayTimeNeverBack(frames)
    expectPositionNeverBack(frames)

    const firstNewer = lateVatsim(STALLED_UNTIL_MS).find((r) => r.observedAt > lastDrawn.displayTime)
    const held = frames.filter((f) => f.now >= T0 + DROP_AT_MS && f.now < (firstNewer?.receivedAt ?? 0))
    expect(held.length, 'frames until a newer report arrives').toBeGreaterThan(100)
    expect(held.filter((f) => f.hold === undefined).length, 'frames not holding').toBe(0)
    const movedTime = held.filter(
      (f) => Math.abs((f.result?.displayTime ?? 0) - lastDrawn.displayTime) > DISPLAY_TIME_TOLERANCE_MS,
    )
    expect(movedTime.length, 'held frames off the last drawn display time').toBe(0)
    const movedEast = held.filter((f) => !f.result || Math.abs(eastOf(f.result) - eastOf(lastDrawn)) > POSITION_TOLERANCE_M)
    expect(movedEast.length, 'held frames off the last drawn position').toBe(0)
  })

  it('a parked aircraft whose last vNAS sample is 8 s old at a hub disconnect never moves display time back', () => {
    const frames = runDrop({
      vnas: Array.from({ length: STALLED_LAST_VNAS_S / 2 + 1 }, (_, i) =>
        parked('vnas', i * PARKED_VNAS_PERIOD_MS, VNAS_LAG_MS),
      ),
      vatsim: lateVatsim(STALLED_UNTIL_MS).map((r) => parked('vatsim', r.observedAt - T0, LATE_VATSIM_MS)),
      dropAtMs: DROP_AT_MS,
      untilMs: STALLED_UNTIL_MS,
    })
    expect(frames.some((f) => f.hold !== undefined), 'frames holding').toBe(true)
    expectDisplayTimeNeverBack(frames)
    const moved = frames.filter((f) => f.result && Math.abs(eastOf(f.result)) > POSITION_TOLERANCE_M)
    expect(moved.length, 'frames off the stand').toBe(0)
  })

  it('a hold that expires with the host clock 20 s ahead of VATSIM eases to the reports: no frame moves over one frame of speed plus the release rate', () => {
    const reports = SKEWED_REPORT_RECEIVED_S.map(skewedReport)
    const expiresAt = T0 + DROP_AT_MS + VNAS_PREFERENCE_THRESHOLD_MS
    const frames = runDrop({
      vnas: vnasSeconds(0, LAST_VNAS_S),
      vatsim: reports,
      dropAtMs: DROP_AT_MS,
      untilMs: DROP_AT_MS + VNAS_PREFERENCE_THRESHOLD_MS + DROP_HOLD_RELEASE_MS + 2000,
    })
    const speedMps = CLIMB_KTS * KT_TO_MPS
    const newest = reports[reports.length - 1]
    /** Where the newest report, extrapolated to `displayTime`, puts the aircraft. */
    const onReports = (displayTime: number) => eastOf(newest) + (speedMps * (displayTime - newest.observedAt)) / 1000

    const expiry = frames.findIndex((f) => f.now >= expiresAt)
    const held = frames[expiry - 1].result as TimelineInterpolationResult
    const first = frames[expiry].result as TimelineInterpolationResult
    const gapM = Math.abs(onReports(first.displayTime) - eastOf(held))
    expect(gapM, 'the gap the expiry opens (20 s of flight)').toBeGreaterThan(1500)

    const released = frames.filter((f) => f.now >= expiresAt - 1000 && f.now <= expiresAt + DROP_HOLD_RELEASE_MS)
    expect(released.length, 'frames across the release').toBeGreaterThan(100)
    const excess = released.slice(1).map((f, i) => {
      const [a, b] = [released[i].result, f.result] as TimelineInterpolationResult[]
      const allowedM = (speedMps * (b.displayTime - a.displayTime)) / 1000 + (gapM * (f.now - released[i].now)) / DROP_HOLD_RELEASE_MS
      return Math.abs(eastOf(b) - eastOf(a)) - allowedM
    })
    expect(Math.max(...excess), 'worst frame step over the allowance (m)').toBeLessThanOrEqual(POSITION_TOLERANCE_M)

    const end = frames[frames.length - 1].result as TimelineInterpolationResult
    expect(Math.abs(eastOf(end) - onReports(end.displayTime)), 'off the reports once released (m)').toBeLessThan(1)
  })

  it('dropped, flown on VATSIM for 2 min, then reconnected: no bracket has the pre-drop sample on one side, and the drawn list goes vNAS-only only at the second post-reconnect sample', () => {
    const reconnectS = 180
    const vnas = [...vnasSeconds(0, LAST_VNAS_S), ...vnasSeconds(reconnectS, reconnectS + 20)]
    const frames = runDrop({ vnas, vatsim: lateVatsim(210_000), dropAtMs: DROP_AT_MS, untilMs: 210_000 })
    const afterDrop = frames.filter((f) => f.now >= T0 + DROP_AT_MS)
    const preDrop = afterDrop.flatMap((f) => f.stored).filter((o) => o.source === 'vnas' && o.observedAt <= T0 + 60_000)
    expect(preDrop.length, 'pre-drop vNAS samples stored after the drop').toBe(0)
    const holdOver = afterDrop.filter((f) => f.now >= T0 + DROP_AT_MS + 30_000)
    expect(holdOver.filter((f) => f.hold !== undefined).length, 'frames holding 30 s after the drop').toBe(0)

    const [first, second] = vnasSeconds(reconnectS, reconnectS + 1)
    const vnasStored = (f: DropFrame) => f.stored.filter((o) => o.source === 'vnas').length
    const oneSample = frames.filter((f) => f.now >= first.receivedAt && f.now < second.receivedAt)
    expect(oneSample.length, 'frames with one post-reconnect sample').toBeGreaterThan(0)
    expect(oneSample.filter((f) => (f.result?.observationCount ?? 0) <= vnasStored(f)).length, 'vNAS-only').toBe(0)
    const twoSamples = frames.filter((f) => f.now >= second.receivedAt)
    expect(twoSamples.filter((f) => f.result?.observationCount !== vnasStored(f)).length, 'mixed').toBe(0)
  })

  it('a reconnect inside the hold glides monotonically from the last vNAS position to the first new sample', () => {
    const vnas = [...vnasSeconds(0, LAST_VNAS_S), ...vnasSeconds(LAST_VNAS_S + 2, 80)]
    const frames = runDrop({ vnas, vatsim: lateVatsim(80_000), dropAtMs: DROP_AT_MS, untilMs: 80_000 })
    const firstNew = vnas.find((o) => o.observedAt > T0 + LAST_VNAS_S * 1000) as AircraftObservation
    const glide = fromDropUntil(frames, firstNew.observedAt)
    expect(glide.length, 'frames from the drop to the first new sample').toBeGreaterThan(10)
    const east = glide.map((f) => (f.result ? eastOf(f.result) : Number.NaN))
    const back = east.findIndex((e, i) => i > 0 && !(e >= east[i - 1] - 1e-6))
    expect(back, 'first frame moving back (or not drawn)').toBe(-1)
    expectDisplayTimeNeverBack(frames)
  })

  it('after a drop, the hold point is never in `observations`, `intervalHistory` or vNAS-only counting', () => {
    // Reconnected 14.4 s after the hold point, an interval no feed here has
    const reconnect = flown('vnas', 74_400, VNAS_LAG_MS)
    const vnas = [...vnasSeconds(0, LAST_VNAS_S), reconnect]
    const frames = runDrop({ vnas, vatsim: lateVatsim(100_000), dropAtMs: DROP_AT_MS, untilMs: 100_000 })
    const point = vnasSeconds(LAST_VNAS_S, LAST_VNAS_S)[0]
    const afterDrop = frames.filter((f) => f.now >= T0 + DROP_AT_MS)
    expect(afterDrop[0].hold?.point.observedAt, 'the hold point').toBe(point.observedAt)
    const stored = afterDrop.filter((f) => f.stored.some((o) => o.observedAt === point.observedAt))
    expect(stored.length, 'frames storing the hold point').toBe(0)
    const pointToReconnect = reconnect.receivedAt - point.receivedAt
    expect(afterDrop.filter((f) => f.intervals.includes(pointToReconnect)).length, 'counted as cadence').toBe(0)
    const released = afterDrop.filter((f) => f.now >= reconnect.receivedAt && f.hold === undefined)
    expect(released.length, 'frames after the release with the reconnect sample stored').toBeGreaterThan(0)
    const notMixed = released.filter((f) => f.result?.observationCount !== f.stored.length)
    expect(notMixed.length, 'frames whose drawn list is not the whole stored list').toBe(0)
  })

  it('a replay exported during a hold has the vNAS track up to the drop, no pilot record or hold state, and draws it when played', async () => {
    const vnas = vnasSeconds(12, LAST_VNAS_S)
    const untilMs = DROP_AT_MS + 2000
    const frames = runDrop({ vnas, vatsim: lateVatsim(DROP_AT_MS), dropAtMs: DROP_AT_MS, untilMs })
    expect(frames[frames.length - 1].hold, 'holding at the export').toBeDefined()
    const data = await atHostTime(untilMs, exportedReplay)
    const json = JSON.stringify(data)
    expect(json.includes('dropHold'), 'hold state in the replay').toBe(false)
    expect(json.includes('lastAnchorOffsetMs'), 'carried anchor offset in the replay').toBe(false)
    // The one report of before vNAS started, then vNAS; the pilot record, observed 40.5 s in, is not there
    expect(outline(data.timelines)).toEqual(['vatsim -4.5', ...vnas.map((o) => outlineOf(o)), 'end 60 stays'])

    useReplayStore.setState({ playbackMode: 'imported' })
    useAircraftTimelineStore.getState().loadImportedTimelines(data.timelines)
    const store = useAircraftTimelineStore.getState()
    const off = vnas.filter((o) => {
      const drawn = store.getInterpolatedState(CS, o.observedAt)
      return !drawn || Math.abs(eastOf(drawn) - eastOf(o)) >= 1
    })
    expect(off.map((o) => outlineOf(o)), 'vNAS samples the aircraft is not drawn at').toEqual([])
  })

  it('during a drop hold, the phase window holds the hold point, not only the pilot record (R9)', () => {
    const frames = runDrop({
      vnas: vnasSeconds(0, LAST_VNAS_S),
      vatsim: lateVatsim(DROP_AT_MS),
      dropAtMs: DROP_AT_MS,
      untilMs: DROP_AT_MS + 5000,
    })
    const last = frames[frames.length - 1]
    expect(last.hold, 'holding').toBeDefined()
    const point = vnasSeconds(LAST_VNAS_S, LAST_VNAS_S)[0]
    const displayTime = last.result?.displayTime ?? Number.NaN
    expect(displayTime, 'display time held at the point').toBe(point.observedAt)
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(last.now)
      // What smart sort hands the phase detector: the shown list, as the frame draws it
      const shown = useAircraftTimelineStore.getState().getShownObservations(CS) ?? []
      const window = shown.filter((o) => o.observedAt <= displayTime)
      expect(
        window.map((o) => o.observedAt - T0),
        'observations up to display time (the stored list has only VATSIM reports, the pilot record newest)',
      ).toEqual([point.observedAt - T0])
    } finally {
      vi.useRealTimers()
    }
  })

  it('a session end holding 50 aircraft, with the host clock 20 s ahead of VATSIM\'s: every batch observed after the pilot record is stored and no listed aircraft is pruned', () => {
    const callsigns = Array.from({ length: SESSION_AIRCRAFT }, (_, i) => `HOLD${i}`)
    const vatsimAt = (rcvMs: number) => observation('vatsim', T0 + rcvMs - HOST_AHEAD_MS - REPORT_AGE_MS, T0 + rcvMs)
    const store = useAircraftTimelineStore
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(T0)
      const pilotRecord = vatsimAt(-3000)
      store.getState().addObservationBatch(callsigns.map((callsign) => ({ callsign, observation: pilotRecord, metadata: METADATA })))
      for (const callsign of callsigns) {
        store.getState().addObservation(callsign, observation('vnas', T0 - 2000, T0 - 1920), METADATA)
        store.getState().addObservation(callsign, observation('vnas', T0 - 1000, T0 - 920), METADATA)
      }
      useVatsimStore.setState({
        allPilots: callsigns.map((callsign) => pilot(callsign)),
        lastVatsimTimestamp: pilotRecord.observedAt,
        isPolling: true,
        lastUpdate: new Date(pilotRecord.receivedAt),
      })
      useVnasStore.getState().handleSessionEnded()
      const held = callsigns.filter((callsign) => store.getState().dynamicDelays.get(callsign)?.dropHold !== undefined)
      expect(held.length, 'aircraft held at the session end').toBe(SESSION_AIRCRAFT)

      const unstored: string[] = []
      for (let ms = 0; ms <= 90_000; ms += 1000) {
        vi.setSystemTime(T0 + ms)
        // VATSIM batches 12 s after the session end, then every 15 s
        if (ms >= 12_000 && (ms - 12_000) % VATSIM_PERIOD_MS === 0) {
          const report = vatsimAt(ms)
          store.getState().addObservationBatch(callsigns.map((callsign) => ({ callsign, observation: report, metadata: METADATA })))
          for (const callsign of callsigns) {
            const observations = store.getState().timelines.get(callsign)?.observations ?? []
            if (observations[observations.length - 1]?.observedAt !== report.observedAt) unstored.push(`${callsign}@${ms}`)
          }
        }
        store.getState().pruneStaleAircraft()
      }
      expect(unstored, 'batches not stored').toEqual([])
      const pruned = callsigns.filter((callsign) => !store.getState().timelines.has(callsign))
      expect(pruned, 'listed aircraft pruned').toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })
})

/** One live frame at host time `now` (the clock set to it), its result for the aircraft. */
function liveFrameAt(now: number): TimelineInterpolationResult | undefined {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(now)
    useReplayStore.setState({ playbackMode: 'live' })
    return useAircraftTimelineStore.getState().getInterpolatedStates(now, null).get(CS)
  } finally {
    vi.useRealTimers()
  }
}

/**
 * A buffer-replay frame drawn at `replayAt` after the interpolation state is cleared (as a replay step does), then the
 * live frame at host time `liveAt`, whose result it returns.
 */
function replayThenLive(replayAt: number, liveAt: number): TimelineInterpolationResult | undefined {
  useReplayStore.setState({ playbackMode: 'replay' })
  useAircraftTimelineStore.getState().clearInterpolationState()
  useAircraftTimelineStore.getState().getInterpolatedStates(replayAt, null)
  return liveFrameAt(liveAt)
}

/** Buffer-replay frames at `replayAts`, drawn from where live left the aircraft: nothing is cleared before them. */
function replayWithoutClearing(replayAts: number[]): (TimelineInterpolationResult | undefined)[] {
  useReplayStore.setState({ playbackMode: 'replay' })
  return replayAts.map((at) => useAircraftTimelineStore.getState().getInterpolatedStates(at, null).get(CS))
}

describe('back in live from buffer replay without a drop hold', () => {
  beforeEach(resetStores)

  it('a taxiing vNAS aircraft is drawn on its bracket at its display time at once and does not slide', () => {
    const TAXI_KTS = 15
    const taxiMps = TAXI_KTS * KT_TO_MPS
    const vnas = Array.from({ length: 21 }, (_, s) => ({
      ...flown('vnas', s * 1000, VNAS_LAG_MS),
      longitude: -122.2 + (taxiMps * s) / M_PER_DEG_LON,
      groundspeed: TAXI_KTS,
    }))
    runDrop({ vnas, vatsim: [], untilMs: 20_100 })
    // Enough frames for the replay itself to slide from the live spot to its own
    const replayed = replayWithoutClearing(Array.from({ length: 30 }, (_, i) => T0 + 5000 + i * DROP_FRAME_MS)).pop()
    expect(eastOf(replayed as TimelineInterpolationResult), 'drawn in replay (m)').toBeLessThan(taxiMps * 8)
    for (const ms of [20_200, 20_300, 20_400, 20_500, 20_600]) {
      const live = liveFrameAt(T0 + ms) as TimelineInterpolationResult
      const onBracket = (taxiMps * (live.displayTime - T0)) / 1000
      expect(live.displayTime, `display time at ${ms} ms, before the newest sample`).toBeLessThan(T0 + 20_000)
      expect(Math.abs(eastOf(live) - onBracket), `off the bracket at ${ms} ms (m)`).toBeLessThan(1)
    }
  })

  it('a parked aircraft that a short replay drew at the same spot has its live heading at once after goLive', () => {
    const turned = { ...parked('vnas', 20_000, VNAS_LAG_MS), heading: 90 }
    const still = Array.from({ length: 11 }, (_, s) => ({ ...parked('vnas', s * 1000, VNAS_LAG_MS), heading: 40 }))
    const frames = runDrop({ vnas: still, vatsim: [], untilMs: 20_000 })
    expect(frames[frames.length - 1].result?.heading, 'heading before the replay').toBeCloseTo(40, 6)
    useAircraftTimelineStore.getState().addObservation(CS, turned, METADATA)
    const [replayed] = replayWithoutClearing([T0 + 5000])
    expect(replayed?.heading, 'heading in replay').toBeCloseTo(40, 6)
    expect(replayed?.latitude, 'latitude in replay').toBe(turned.latitude)
    expect(replayed?.longitude, 'longitude in replay').toBe(turned.longitude)
    goLiveAt(T0 + 20_100)
    // Within the 2 s after the last live frame in which a frame follows it, display time past the new sample
    const live = liveFrameAt(T0 + 21_800) as TimelineInterpolationResult
    expect(live.displayTime, 'display time back in live').toBeGreaterThanOrEqual(turned.observedAt)
    expect(live.heading, 'heading back in live').toBeCloseTo(90, 6)
  })

  it('goLive pressed in live leaves where the aircraft were drawn', () => {
    runDrop({ vnas: vnasSeconds(0, 20), vatsim: [], untilMs: 20_000 })
    const drawn = useAircraftTimelineStore.getState().lastRenderedPositions
    expect(drawn.has(CS), 'a drawn position').toBe(true)
    useReplayStore.getState().goLive()
    expect(useAircraftTimelineStore.getState().lastRenderedPositions, 'the drawn positions').toBe(drawn)
  })
})

describe('vNAS drop hold, round 5 (TC3D-396)', () => {
  beforeEach(resetStores)

  it('F1: a pilot record newer than the last vNAS sample but older than where the aircraft was last drawn holds it there, drawn', () => {
    // vNAS stops at 52 s; the pilot list at the 68 s drop holds the report received at 67 s, observed at 55.5 s
    const dropAtMs = 68_000
    const untilMs = 82_000
    const frames = runDrop({ vnas: vnasSeconds(0, STALLED_LAST_VNAS_S), vatsim: lateVatsim(untilMs), dropAtMs, untilMs })
    const lastDrawn = frames.filter((f) => f.now < T0 + dropAtMs).pop()?.result as TimelineInterpolationResult
    expect(lastDrawn.displayTime - T0, 'display time at the drop, past the pilot record').toBeGreaterThan(55_500)
    const atDrop = frames.find((f) => f.now >= T0 + dropAtMs) as DropFrame
    expect(atDrop.hold, 'the hold at the drop').toBeDefined()
    expectDisplayTimeNeverBack(frames)
    const window = frames.filter((f) => f.now >= T0 + dropAtMs && f.now <= T0 + untilMs)
    expect(hiddenOnceSeen(frames).filter((f) => window.includes(f)).length, 'frames the visibility gate hides, 68-82 s').toBe(0)
  })

  it('F2: a buffer-replay frame at a past time during a hold leaves the hold; back in live the aircraft moves back neither in time nor along its track', () => {
    const frames = runDrop({ vnas: vnasSeconds(0, LAST_VNAS_S), vatsim: lateVatsim(63_100), dropAtMs: DROP_AT_MS, untilMs: 62_900 })
    const held = frames[frames.length - 1]
    expect(held.hold, 'the hold at 62.9 s').toBeDefined()
    const heldResult = held.result as TimelineInterpolationResult
    const back = replayThenLive(T0 + 45_000, T0 + 63_100)
    expect(useAircraftTimelineStore.getState().dynamicDelays.get(CS)?.dropHold, 'the hold back in live').toEqual(held.hold)
    expect(drawable(back, false), 'drawn back in live').toBe(true)
    const result = back as TimelineInterpolationResult
    expect(result.displayTime, 'display time back in live').toBeGreaterThanOrEqual(heldResult.displayTime - DISPLAY_TIME_TOLERANCE_MS)
    expect(eastOf(result), 'position back in live').toBeGreaterThanOrEqual(eastOf(heldResult) - POSITION_TOLERANCE_M)
  })

  it('a buffer-replay frame while the hold still eases toward its point: the first live frame after it draws the aircraft at the point, and it stays there', () => {
    const frames = runDrop({ vnas: vnasSeconds(0, LAST_VNAS_S), vatsim: lateVatsim(60_700), dropAtMs: DROP_AT_MS, untilMs: 60_500 })
    const hold = frames[frames.length - 1].hold as DropHold
    expect(hold, 'the hold at 60.5 s').toBeDefined()
    const easing = frames[frames.length - 1].result as TimelineInterpolationResult
    expect(Math.abs(eastOf(easing) - eastOf(hold.point)), 'still easing toward the point at 60.5 s (m)').toBeGreaterThan(1)
    const back = replayThenLive(T0 + 60_600, T0 + 60_700) as TimelineInterpolationResult
    expect(Math.abs(eastOf(back) - eastOf(hold.point)), 'off the hold point at 60.7 s (m)').toBeLessThan(POSITION_TOLERANCE_M)
    const next = liveFrameAt(T0 + 60_800) as TimelineInterpolationResult
    expect(Math.abs(eastOf(next) - eastOf(hold.point)), 'off the hold point at 60.8 s (m)').toBeLessThan(POSITION_TOLERANCE_M)
  })

  it('buffer replay outside a hold draws with the delay frozen at its live value, and live resumes on its own clock without a step', () => {
    const frames = runDrop({ vnas: vnasSeconds(0, 20), vatsim: [], untilMs: 20_000 })
    const lastLive = frames[frames.length - 1].result as TimelineInterpolationResult
    const store = useAircraftTimelineStore
    const frozen = structuredClone(store.getState().dynamicDelays.get(CS))
    expect(frozen, 'the live delay state').toBeDefined()
    useReplayStore.setState({ playbackMode: 'replay' })
    store.getState().clearInterpolationState()
    const replayed = [T0 + 10_000, T0 + 5000, T0 + 12_000].map((t) => store.getState().getInterpolatedStates(t, null).get(CS))
    for (const r of replayed) expect(r?.displayDelay, 'the delay a replay frame draws with').toBe(frozen?.currentDelayMs)
    expect(store.getState().dynamicDelays.get(CS), 'the delay state after replay').toEqual(frozen)
    const resumed = liveFrameAt(T0 + 20_100) as TimelineInterpolationResult
    const step = resumed.displayTime - lastLive.displayTime
    expect(step, 'display time step on resuming live (ms)').toBeGreaterThanOrEqual(0)
    expect(step, 'display time step on resuming live (ms)').toBeLessThanOrEqual(DROP_FRAME_MS + DISPLAY_TIME_TOLERANCE_MS)
  })

  it('F3: a hold that expires while the frame loop is paused snaps to the reports on the first frame back, with no slide', () => {
    const untilMs = 120_000
    const frames = runDrop({
      vnas: vnasSeconds(0, LAST_VNAS_S),
      vatsim: lateVatsim(untilMs),
      dropAtMs: DROP_AT_MS,
      untilMs,
      pausedMs: [50_000, untilMs],
    })
    expect(frames[frames.length - 2].now - T0, 'the last frame before the pause').toBe(50_000)
    const first = frames[frames.length - 1]
    expect(first.now - T0, 'the first frame back').toBe(untilMs)
    const result = first.result as TimelineInterpolationResult
    const onReports = (CLIMB_KTS * KT_TO_MPS * (result.displayTime - T0)) / 1000
    expect(Math.abs(eastOf(result) - onReports), 'off the reports at the first frame back (m)').toBeLessThan(1)
  })

  it('a reconnect inside the hold, back from buffer replay at a past time, starts from the bracket at its first point: display time and position do not move back', () => {
    const vnas = [...vnasSeconds(0, LAST_VNAS_S), ...vnasSeconds(62, 64)]
    const frames = runDrop({ vnas, vatsim: lateVatsim(63_100), dropAtMs: DROP_AT_MS, untilMs: 63_000 })
    const hold = frames[frames.length - 1].hold as DropHold
    expect(hold, 'the hold at 63.0 s').toBeDefined()
    const lastLive = frames[frames.length - 1].result as TimelineInterpolationResult
    // The 63 s sample the control received at 63.08 s, before its 63.1 s frame
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const sample = vnas.find((o) => o.observedAt === T0 + 63_000) as AircraftObservation
      vi.setSystemTime(sample.receivedAt)
      useAircraftTimelineStore.getState().addObservation(CS, sample, METADATA)
    } finally {
      vi.useRealTimers()
    }
    const back = replayThenLive(T0 + 45_000, T0 + 63_100) as TimelineInterpolationResult
    // The bracket: the hold's point or a later sample at or before the frame's display time, and the next sample
    const drawn = [hold.point, ...vnas.filter((o) => o.observedAt > hold.point.observedAt && o.receivedAt <= T0 + 63_100)]
    const after = drawn.find((o) => o.observedAt > back.displayTime) as AircraftObservation
    const before = drawn.filter((o) => o.observedAt <= back.displayTime).pop() as AircraftObservation
    const t = (back.displayTime - before.observedAt) / (after.observedAt - before.observedAt)
    const onBracket = eastOf(before) + t * (eastOf(after) - eastOf(before))
    expect(Math.abs(eastOf(back) - onBracket), 'off the bracket position at 63.1 s (m)').toBeLessThan(1)
    expect(eastOf(back), 'behind the last live position at 63.1 s').toBeGreaterThanOrEqual(eastOf(lastLive) - POSITION_TOLERANCE_M)
    expect(back.displayTime, 'display time back in live').toBeGreaterThanOrEqual(lastLive.displayTime - DISPLAY_TIME_TOLERANCE_MS)
  })

  it('a hold that expires during a 300 ms buffer replay snaps to the reports on the first live frame back, with no ease from the held point', () => {
    const reports = SKEWED_REPORT_RECEIVED_S.map(skewedReport)
    const expiresAt = DROP_AT_MS + VNAS_PREFERENCE_THRESHOLD_MS
    const frames = runDrop({ vnas: vnasSeconds(0, LAST_VNAS_S), vatsim: reports, dropAtMs: DROP_AT_MS, untilMs: expiresAt - 100 })
    expect(frames[frames.length - 1].hold, 'the hold before the replay').toBeDefined()
    const back = replayThenLive(T0 + expiresAt + 50, T0 + expiresAt + 200) as TimelineInterpolationResult
    expect(useAircraftTimelineStore.getState().dynamicDelays.get(CS)?.dropHold, 'the hold back in live').toBeUndefined()
    const speedMps = CLIMB_KTS * KT_TO_MPS
    const newest = reports.filter((rep) => rep.receivedAt <= T0 + expiresAt + 200).pop() as AircraftObservation
    const onReports = eastOf(newest) + (speedMps * (back.displayTime - newest.observedAt)) / 1000
    expect(Math.abs(eastOf(back) - onReports), 'off the reports on the first live frame back (m)').toBeLessThan(1)
  })

  it('a hold that expires during buffer replay, back in live between two reports, starts from the bracket: on the reports and not behind its last live position', () => {
    const reports = lateVatsim(95_000)
    const frames = runDrop({ vnas: vnasSeconds(0, LAST_VNAS_S), vatsim: reports, dropAtMs: DROP_AT_MS, untilMs: 89_000 })
    expect(frames[frames.length - 1].hold, 'the hold at 89 s').toBeDefined()
    const lastLive = frames[frames.length - 1].result as TimelineInterpolationResult
    const back = replayThenLive(T0 + 45_000, T0 + 90_500) as TimelineInterpolationResult
    expect(useAircraftTimelineStore.getState().dynamicDelays.get(CS)?.dropHold, 'the hold back in live').toBeUndefined()
    const received = reports.filter((rep) => rep.receivedAt <= T0 + 90_500)
    const after = received.find((rep) => rep.observedAt > back.displayTime)
    const before = received.filter((rep) => rep.observedAt <= back.displayTime).pop()
    expect(before !== undefined && after !== undefined, 'display time between two reports').toBe(true)
    const [b, a] = [before, after] as AircraftObservation[]
    const t = (back.displayTime - b.observedAt) / (a.observedAt - b.observedAt)
    const onReports = eastOf(b) + t * (eastOf(a) - eastOf(b))
    expect(Math.abs(eastOf(back) - onReports), 'off the reports at 90.5 s (m)').toBeLessThan(1)
    expect(eastOf(back), 'behind the last live position at 90.5 s').toBeGreaterThanOrEqual(eastOf(lastLive) - POSITION_TOLERANCE_M)
  })

  it('F4: a diagnostic package built during a hold carries none of the live-only delay fields', () => {
    const vnas = vnasSeconds(0, LAST_VNAS_S).map((o) => ({ ...o, heightAboveGround: o.altitude }))
    runDrop({ vnas, vatsim: lateVatsim(62_900), dropAtMs: DROP_AT_MS, untilMs: 62_900 })
    const live = useAircraftTimelineStore.getState().dynamicDelays.get(CS)
    expect(live?.dropHold, 'the hold').toBeDefined()
    expect(live?.lastDrawnHeightM, 'the drawn height above ground').toBeDefined()
    vi.stubGlobal('APP_VERSION', 'test')
    let pkg: ReturnType<typeof exportDiagnostic>
    try {
      pkg = exportDiagnostic()
    } finally {
      vi.unstubAllGlobals()
    }
    const delay = pkg.timelines.find((t) => t.callsign === CS)?.dynamicDelay
    expect(delay, 'the exported delay state').toBeDefined()
    const keys = Object.keys(delay ?? {})
    for (const field of ['dropHold', 'lastAnchorOffsetMs', 'lastDisplayTime', 'lastDrawnPosition', 'lastDrawnHeightM']) {
      expect(keys, `exported ${field}`).not.toContain(field)
    }
  })
})

const TAXIING_KTS = 15
const TAXIING_MPS = TAXIING_KTS * KT_TO_MPS
// A speed only the samples that arrive during the replay can tell, which no extrapolation of the earlier ones reaches
const SLOWED_KTS = 8
/** Where `taxiing`'s aircraft is after 10 s (m east of the origin). */
const PARKED_AT_EAST_M = TAXIING_MPS * 10

/** A 1 Hz vNAS sample at scenario second `s` of an aircraft taxiing east from the origin. */
function taxiing(s: number): AircraftObservation {
  return {
    ...flown('vnas', s * 1000, VNAS_LAG_MS),
    longitude: -122.2 + (TAXIING_MPS * s) / M_PER_DEG_LON,
    groundspeed: TAXIING_KTS,
  }
}

/** A 1 Hz vNAS sample at scenario second `s`, past 20 s, of `taxiing`'s aircraft slowed to SLOWED_KTS at 20 s. */
function slowed(s: number): AircraftObservation {
  const eastM = TAXIING_MPS * 20 + SLOWED_KTS * KT_TO_MPS * (s - 20)
  return { ...taxiing(s), longitude: -122.2 + eastM / M_PER_DEG_LON, groundspeed: SLOWED_KTS }
}

/** A 1 Hz vNAS sample at scenario second `s` of the aircraft parked where its taxi ended, after 10 s. */
function parkedAfterTaxi(s: number): AircraftObservation {
  return { ...parked('vnas', s * 1000, VNAS_LAG_MS), longitude: -122.2 + PARKED_AT_EAST_M / M_PER_DEG_LON }
}

/** The whole seconds from `fromS` to `toS`, both included, as samples. */
function eachSecond(fromS: number, toS: number, sampleAt: (s: number) => AircraftObservation): AircraftObservation[] {
  return Array.from({ length: toS - fromS + 1 }, (_, i) => sampleAt(fromS + i))
}

function admit(samples: AircraftObservation[]): void {
  for (const sample of samples) useAircraftTimelineStore.getState().addObservation(CS, sample, METADATA)
}

/** What a buffer-replay frame at `at` draws of the aircraft, with nothing left of earlier frames. */
function replayFrameAt(at: number) {
  useReplayStore.setState({ playbackMode: 'replay' })
  useAircraftTimelineStore.getState().clearInterpolationState()
  const state = useAircraftTimelineStore.getState().getInterpolatedStates(at, null).get(CS)
  if (!state) return null
  const { latitude, longitude, altitude, displayTime, displayDelay } = state
  return { latitude, longitude, altitude, displayTime, displayDelay }
}

/** What a replay frame at `at` draws, before and after `samples` arrive during the replay. */
function replayFramesAround(at: number, samples: AircraftObservation[]) {
  const before = replayFrameAt(at)
  admit(samples)
  return { before, after: replayFrameAt(at) }
}

/** A VATSIM report at scenario second `s` of `taxiing`'s aircraft, received `lagMs` after it. */
function vatsimTaxiing(s: number, lagMs: number): AircraftObservation {
  return { ...taxiing(s), ...flown('vatsim', s * 1000, lagMs), longitude: taxiing(s).longitude, groundspeed: TAXIING_KTS }
}

/** Returns to live with the host clock at `now`. */
function goLiveAt(now: number): void {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(now)
    useReplayStore.getState().goLive()
  } finally {
    vi.useRealTimers()
  }
}

/** The stored (callsign, source) pairs. */
function storedPairs(): [string, AircraftDataSource][] {
  return [...useAircraftTimelineStore.getState().timelines].flatMap(([callsign, timeline]) =>
    timeline.observations.map((obs): [string, AircraftDataSource] => [callsign, obs.source]),
  )
}

/**
 * Admits a vNAS and a VATSIM update singly and one of each in a batch while playback is in `mode`, then returns to
 * live: the store's maps before and after the admissions, and what was stored and broadcast after the return.
 */
function admitBothWays(mode: 'replay' | 'imported') {
  const sent: [string, AircraftDataSource][] = []
  registerBroadcastCallbacks(
    (batch) => sent.push(...batch.map((b): [string, AircraftDataSource] => [b.callsign, b.observation.source])),
    () => {},
  )
  const maps = () => {
    const { timelines, dynamicDelays } = useAircraftTimelineStore.getState()
    return { timelines, dynamicDelays }
  }
  try {
    useReplayStore.setState({ playbackMode: mode })
    const now = Date.now()
    const vnas = observation('vnas', now - 1000, now - 900)
    const vatsim = observation('vatsim', now - 16_000, now - 15_900)
    const before = maps()
    const store = useAircraftTimelineStore.getState()
    store.addObservation('ONE', vnas, METADATA)
    store.addObservation('TWO', vatsim, METADATA)
    store.addObservationBatch([
      { callsign: 'THREE', observation: vnas, metadata: METADATA },
      { callsign: 'FOUR', observation: vatsim, metadata: METADATA },
    ])
    const during = maps()
    const sentOnArrival = [...sent]
    useReplayStore.getState().goLive()
    return { before, during, sentOnArrival, sent, stored: storedPairs() }
  } finally {
    registerBroadcastCallbacks(
      () => {},
      () => {},
    )
  }
}

const ADMITTED: [string, AircraftDataSource][] = [
  ['ONE', 'vnas'],
  ['TWO', 'vatsim'],
  ['THREE', 'vnas'],
  ['FOUR', 'vatsim'],
]

describe('live updates that arrive during buffer replay', () => {
  beforeEach(resetStores)

  it('single and batched updates of vNAS and VATSIM leave the timelines alone and are there back in live', () => {
    const { before, during, stored } = admitBothWays('replay')
    expect(during.timelines).toBe(before.timelines)
    expect(during.dynamicDelays).toBe(before.dynamicDelays)
    expect(stored).toEqual(ADMITTED)
  })

  it('an imported file takes no live update, broadcasts none and holds none', () => {
    const { stored, sent } = admitBothWays('imported')
    expect({ stored, sent }).toEqual({ stored: [], sent: [] })
  })

  it('updates that arrive during a replay are broadcast once, as they arrive', () => {
    const { sentOnArrival, sent } = admitBothWays('replay')
    expect(sentOnArrival).toEqual(ADMITTED)
    expect(sent).toEqual(ADMITTED)
  })

  it('back in live, a taxiing vNAS aircraft is drawn on the samples that arrived during the replay', () => {
    runDrop({ vnas: eachSecond(0, 20, taxiing), vatsim: [], untilMs: 20_100 })
    replayFrameAt(T0 + 10_000)
    admit(eachSecond(21, 30, slowed))
    goLiveAt(T0 + 30_100)
    for (const ms of [30_100, 30_200, 30_300, 30_400, 30_500]) {
      const live = liveFrameAt(T0 + ms) as TimelineInterpolationResult
      const onBracket = TAXIING_MPS * 20 + SLOWED_KTS * KT_TO_MPS * ((live.displayTime - T0) / 1000 - 20)
      expect(live.displayTime, `display time at ${ms} ms`).toBeGreaterThan(T0 + 25_000)
      expect(Math.abs(eastOf(live) - onBracket), `off the bracket at ${ms} ms (m)`).toBeLessThan(1)
    }
  })

  it('a replay frame of a VATSIM-only aircraft is the same after its first vNAS samples arrive', () => {
    admit([0, 15, 30].map((s) => vatsimTaxiing(s, 4000)))
    const { before, after } = replayFramesAround(T0 + 20_000, eachSecond(31, 32, taxiing))
    expect(before).not.toBeNull()
    expect(after).toEqual(before)
  })

  it('a replay frame does not show an aircraft first seen during the replay', () => {
    const { before, after } = replayFramesAround(T0 + 10_000, eachSecond(21, 22, taxiing))
    expect(before).toBeNull()
    expect(after).toEqual(before)
  })

  it('a replay frame is the same after a report arrives that prunes the oldest of 5 minutes of history', () => {
    // The oldest report arrived 4 s after it was observed and the next one 14 s after
    admit(Array.from({ length: 20 }, (_, i) => vatsimTaxiing(i * 15, i === 1 ? 14_000 : 4000)))
    const { before, after } = replayFramesAround(T0 + 200_000, [vatsimTaxiing(300, 4000)])
    expect(before).not.toBeNull()
    expect(after).toEqual(before)
  })

  it('a replay keeps the delay of an aircraft that parked while still at VATSIM\'s, and live then snaps it to its target', () => {
    // VATSIM's first report puts a new aircraft at its source's display delay
    admit([parked('vatsim', 0, VNAS_LAG_MS), ...eachSecond(1, 10, taxiing), ...eachSecond(11, 20, parkedAfterTaxi)])
    const delay = () => useAircraftTimelineStore.getState().dynamicDelays.get(CS)
    expect(delay()?.currentDelayMs, 'the delay as the replay starts').toBe(SOURCE_DISPLAY_DELAYS.vatsim)
    const { before, after } = replayFramesAround(T0 + 20_000, eachSecond(21, 35, parkedAfterTaxi))
    expect(after).toEqual(before)
    expect(delay()?.currentDelayMs, 'the delay during the replay').toBe(SOURCE_DISPLAY_DELAYS.vatsim)
    goLiveAt(T0 + 35_100)
    expect(delay()?.targetDelayMs, 'the target delay').toBeLessThan(SOURCE_DISPLAY_DELAYS.vatsim)
    expect(delay()?.currentDelayMs, 'the delay back in live').toBe(delay()?.targetDelayMs)
  })

  it('an aircraft removed during a replay is not back in live, with a timeline or without', () => {
    admit(eachSecond(0, 5, taxiing))
    useReplayStore.setState({ playbackMode: 'replay' })
    const store = useAircraftTimelineStore.getState()
    admit([taxiing(6)])
    store.addObservation('NEW', taxiing(6), METADATA)
    store.removeAircraft(CS)
    store.removeAircraft('NEW')
    goLiveAt(T0 + 7000)
    expect(storedPairs()).toEqual([])
  })

  it('a store cleared during a replay takes nothing back in live', () => {
    useReplayStore.setState({ playbackMode: 'replay' })
    admit([taxiing(0)])
    useAircraftTimelineStore.getState().clear()
    goLiveAt(T0 + 1000)
    expect(storedPairs()).toEqual([])
  })

  it('an aircraft that reported for a while during a long replay and then left is not there back in live', () => {
    useAircraftTimelineStore.getState().addObservation('STAYS', taxiing(0), METADATA)
    useReplayStore.setState({ playbackMode: 'replay' })
    for (let s = 10; s <= 40 * 60; s += 10) {
      const store = useAircraftTimelineStore.getState()
      store.addObservation('STAYS', taxiing(s), METADATA)
      if (s >= 5 * 60 && s <= 10 * 60) store.addObservation('LEFT', taxiing(s), METADATA)
    }
    goLiveAt(T0 + 40 * 60_000 + 1000)
    expect([...useAircraftTimelineStore.getState().timelines.keys()]).toEqual(['STAYS'])
  })

  it('an aircraft of before the replay that reported nothing during it is not there back in live', () => {
    admit(eachSecond(0, 5, taxiing))
    useReplayStore.setState({ playbackMode: 'replay' })
    goLiveAt(T0 + 40 * 60_000)
    expect([...useAircraftTimelineStore.getState().timelines.keys()]).toEqual([])
  })

  it('a sample delivered three times within 100 ms keeps 5 minutes of a replay', () => {
    useReplayStore.setState({ playbackMode: 'replay' })
    for (let s = 0; s <= 300; s++) {
      const delivered = taxiing(s)
      admit([0, 30, 60].map((laterMs) => ({ ...delivered, receivedAt: delivered.receivedAt + laterMs })))
    }
    goLiveAt(T0 + 301_000)
    const observations = useAircraftTimelineStore.getState().timelines.get(CS)?.observations ?? []
    const spanMs = (observations.at(-1)?.observedAt ?? 0) - (observations[0]?.observedAt ?? 0)
    expect(spanMs).toBeGreaterThanOrEqual(290_000)
  })

  it('leaving an imported file for live announces no removal and leaves its timelines to the mode change', () => {
    admit(eachSecond(0, 5, taxiing))
    const { timelines } = useAircraftTimelineStore.getState()
    const removed = vi.fn()
    registerBroadcastCallbacks(() => {}, removed)
    try {
      useReplayStore.setState({ playbackMode: 'imported' })
      goLiveAt(T0 + 40 * 60_000)
    } finally {
      registerBroadcastCallbacks(
        () => {},
        () => {},
      )
    }
    expect(removed).not.toHaveBeenCalled()
    expect(useAircraftTimelineStore.getState().timelines).toBe(timelines)
  })
})

/** Puts VATSIM's records in its pilot list, as a poll received at the newest record's receive time does. */
function listPilots(records: { callsign: string; report: AircraftObservation }[]): void {
  const newest = records.map(({ report }) => report).sort((a, b) => b.receivedAt - a.receivedAt)[0]
  useVatsimStore.setState({
    allPilots: records.map(({ callsign, report }) => pilotOf(callsign, report)),
    lastVatsimTimestamp: newest.observedAt,
    isPolling: true,
    lastUpdate: new Date(newest.receivedAt),
  })
}

/** Drops the vNAS of the callsigns, or of all aircraft, with the host clock at scenario ms `ms`. */
function dropVnasAt(ms: number, callsigns?: string[]): Promise<void> {
  return atHostTime(ms, () => useAircraftTimelineStore.getState().dropSourceObservations('vnas', callsigns))
}

/** The aircraft's stored samples, by source and scenario second. */
function storedOutline(callsign: string): string[] {
  return (useAircraftTimelineStore.getState().timelines.get(callsign)?.observations ?? []).map(outlineOf)
}

/** What insets, remote browsers and the stores in this window are told from now on, until `stop`. */
function listenIn() {
  const sent: string[] = []
  const removals: string[][] = []
  const notified: string[][] = []
  registerBroadcastCallbacks(
    (batch) => sent.push(...batch.map((b) => outlineOf(b.observation))),
    (callsigns) => removals.push(callsigns),
  )
  const stopListening = addAircraftRemovalListener((callsigns) => notified.push(callsigns))
  const stop = () => {
    stopListening()
    registerBroadcastCallbacks(
      () => {},
      () => {},
    )
  }
  return { sent, removals, notified, stop }
}

// VATSIM's track of `flown`'s aircraft lies this far ahead of vNAS's, so a frame shows which of the two it draws
const REPORTS_AHEAD_M = 200
const REPLAY_DROP_MS = 30_300

/** `flown`'s VATSIM report at scenario ms `atMs`, received 11.5 s later, REPORTS_AHEAD_M ahead of the vNAS track. */
function reportAhead(atMs: number): AircraftObservation {
  const report = flown('vatsim', atMs, LATE_VATSIM_MS)
  return { ...report, longitude: report.longitude + REPORTS_AHEAD_M / M_PER_DEG_LON }
}

/**
 * A vNAS aircraft watched in a buffer replay from 20 s on, whose vNAS goes on to 30 s and is dropped at REPLAY_DROP_MS
 * with a pilot record of 14.5 s, and whose `later` reports then come: what a replay frame draws and the timelines map,
 * before the vNAS samples and after the reports.
 */
async function droppedDuringReplay(later: AircraftObservation[]) {
  admit(vnasSeconds(0, 20))
  const seen = () => ({
    frame: replayFrameAt(T0 + 10_000),
    timelines: useAircraftTimelineStore.getState().timelines,
  })
  const before = seen()
  admit(vnasSeconds(21, 30))
  listPilots([{ callsign: CS, report: reportAhead(14_500) }])
  await dropVnasAt(REPLAY_DROP_MS, [CS])
  admit(later)
  return { before, after: seen() }
}

/** Both runs of an equality test: what is stored, recorded and held at the end. */
interface EndState {
  stored: [string, AircraftObservation[]][]
  recorded: [string, AircraftObservation[]][]
  holds: [string, DropHold | undefined][]
}

/**
 * One stream of two vNAS aircraft, of which the first is dropped at 30.3 s with a pilot record and returns at 40 s, each
 * event at its own host time, with a buffer replay open from 20.5 s to 46 s or without one.
 */
async function endOfStream(hasReplay: boolean): Promise<EndState> {
  resetStores()
  const store = useAircraftTimelineStore.getState()
  const both = (s: number) => (s <= 30 || s >= 40 ? [CS, 'OTHER'] : ['OTHER'])
  for (let s = 0; s <= 45; s++) {
    await atHostTime(s * 1000 + VNAS_LAG_MS, () => {
      for (const callsign of both(s)) store.addObservation(callsign, flown('vnas', s * 1000, VNAS_LAG_MS), METADATA)
      if (s === 26 || s === 41) store.addObservation(CS, flown('vatsim', s * 1000 - LATE_VATSIM_MS, LATE_VATSIM_MS), METADATA)
    })
    if (s === 20 && hasReplay) useReplayStore.setState({ playbackMode: 'replay' })
    if (s === 30) {
      listPilots([{ callsign: CS, report: flown('vatsim', 14_500, LATE_VATSIM_MS) }])
      await dropVnasAt(REPLAY_DROP_MS, [CS])
    }
  }
  return atHostTime(46_000, () => {
    if (hasReplay) useReplayStore.getState().goLive()
    else store.pruneStaleAircraft()
    const { timelines, dynamicDelays } = useAircraftTimelineStore.getState()
    const samplesOf = (from: typeof timelines): [string, AircraftObservation[]][] =>
      [...from].map(([callsign, timeline]) => [callsign, timeline.observations])
    return {
      stored: samplesOf(timelines),
      recorded: samplesOf(store.getRecordedTimelines()),
      holds: [...dynamicDelays].map(([callsign, delay]) => [callsign, delay.dropHold]),
    }
  })
}

describe('a vNAS drop that comes during a buffer replay', () => {
  beforeEach(resetStores)

  it('leaves the replay as it is, and back in live within 30 s holds the aircraft until 30 s after the drop', async () => {
    const { before, after } = await droppedDuringReplay([reportAhead(29_500)])
    expect(before.frame, 'a replay frame').not.toBeNull()
    expect(after.frame, 'the replay frame after the drop').toEqual(before.frame)
    expect(after.timelines, 'the timelines during the replay').toBe(before.timelines)

    goLiveAt(T0 + 45_000)
    expect(storedOutline(CS)).toEqual(['vatsim 14.5', 'vatsim 29.5'])
    const lastVnasEastM = CLIMB_KTS * KT_TO_MPS * 30
    for (const ms of [45_000, 50_000, REPLAY_DROP_MS + VNAS_PREFERENCE_THRESHOLD_MS - 100]) {
      const live = liveFrameAt(T0 + ms) as TimelineInterpolationResult
      expect(live.heldAtDrop, `held at ${ms} ms`).toBe(true)
      expect(Math.abs(eastOf(live) - lastVnasEastM), `off the last vNAS sample at ${ms} ms (m)`).toBeLessThan(1)
    }
    const released = liveFrameAt(T0 + REPLAY_DROP_MS + VNAS_PREFERENCE_THRESHOLD_MS + 100)
    expect(released?.heldAtDrop, 'held 30.1 s after the drop').toBe(false)
  })

  it('back in live more than 30 s after it, the aircraft is on the reports at once and does not slide', async () => {
    await droppedDuringReplay([29_500, 44_500].map(reportAhead))
    goLiveAt(T0 + 61_000)
    expect(storedOutline(CS)).toEqual(['vatsim 14.5', 'vatsim 29.5', 'vatsim 44.5'])
    for (const ms of [61_000, 61_100, 61_200, 61_300, 61_400]) {
      const live = liveFrameAt(T0 + ms) as TimelineInterpolationResult
      const onReports = REPORTS_AHEAD_M + (CLIMB_KTS * KT_TO_MPS * (live.displayTime - T0)) / 1000
      expect(live.heldAtDrop, `held at ${ms} ms`).toBe(false)
      expect(Math.abs(eastOf(live) - onReports), `off the reports at ${ms} ms (m)`).toBeLessThan(1)
    }
  })

  it('an aircraft VATSIM does not list stays in the replay and is gone back in live, its removal announced once', async () => {
    admit(vnasSeconds(0, 20))
    const heard = listenIn()
    try {
      const before = replayFrameAt(T0 + 10_000)
      admit(vnasSeconds(21, 30))
      await dropVnasAt(REPLAY_DROP_MS, [CS])
      expect(before, 'a replay frame').not.toBeNull()
      expect(replayFrameAt(T0 + 10_000), 'the replay frame after the drop').toEqual(before)
      expect([heard.removals, heard.notified], 'announced during the replay').toEqual([[], []])
      goLiveAt(T0 + 35_000)
      expect(storedOutline(CS)).toEqual([])
      expect([heard.removals, heard.notified], 'announced on the return').toEqual([[[CS]], [[CS]]])
    } finally {
      heard.stop()
    }
  })

  it('an aircraft back on vNAS during the same replay has only its new samples in live, and no removal is announced', async () => {
    admit(vnasSeconds(0, 20))
    const heard = listenIn()
    try {
      useReplayStore.setState({ playbackMode: 'replay' })
      const [first, second] = [vnasSeconds(21, 30), vnasSeconds(40, 45)]
      admit(first)
      await dropVnasAt(REPLAY_DROP_MS, [CS])
      admit(second)
      goLiveAt(T0 + 45_100)
      expect(storedOutline(CS)).toEqual(second.map(outlineOf))
      expect([heard.removals, heard.notified], 'announced').toEqual([[], []])
      expect(heard.sent, 'broadcast').toEqual([...first, ...second].map(outlineOf))
    } finally {
      heard.stop()
    }
  })

  it('a session that ends after bringing new aircraft leaves those VATSIM lists on its record, and no other', async () => {
    useReplayStore.setState({ playbackMode: 'replay' })
    for (const sample of vnasSeconds(21, 30)) {
      for (const callsign of ['LISTED', 'UNLISTED']) {
        useAircraftTimelineStore.getState().addObservation(callsign, sample, METADATA)
      }
    }
    listPilots([{ callsign: 'LISTED', report: flown('vatsim', 14_500, LATE_VATSIM_MS) }])
    await atHostTime(REPLAY_DROP_MS, () => useVnasStore.getState().handleSessionEnded())
    const drawn = useAircraftTimelineStore.getState().getInterpolatedStates(T0 + 28_000, null)
    expect([...drawn.keys()], 'drawn in the replay').toEqual([])
    goLiveAt(T0 + 35_000)
    expect([...useAircraftTimelineStore.getState().timelines.keys()]).toEqual(['LISTED'])
    expect(storedOutline('LISTED')).toEqual(['vatsim 14.5'])
  })

  it('an aircraft dropped, back and dropped again has both runs recorded, each ended at its own drop', async () => {
    const parkedSeconds = (fromS: number, toS: number) => eachSecond(fromS, toS, (s) => parked('vnas', s * 1000, VNAS_LAG_MS))
    admit(parkedSeconds(0, 20))
    useReplayStore.setState({ playbackMode: 'replay' })
    admit(parkedSeconds(21, 30))
    await dropVnasAt(32_000, [CS])
    admit(parkedSeconds(40, 50))
    await dropVnasAt(52_000, [CS])
    goLiveAt(T0 + 55_000)
    expect(storedOutline(CS)).toEqual([])
    const recorded = await atHostTime(55_000, () => [
      ...useAircraftTimelineStore.getState().getRecordedTimelines().values(),
    ])
    // On the clock of the samples, which are received VNAS_LAG_MS after they are observed
    const endOf = (dropMs: number) => `end ${(dropMs - VNAS_LAG_MS) / 1000} gone`
    expect(outline(recorded)).toEqual([
      ...parkedSeconds(0, 30).map(outlineOf),
      endOf(32_000),
      ...parkedSeconds(40, 50).map(outlineOf),
      endOf(52_000),
    ])
    expect(drawnAt(recorded, [31, 33, 39, 40, 51, 53])).toEqual([true, false, false, true, true, false])
  })

  it('with live frames drawn before the replay, back in live within 30 s neither display time nor position goes back', async () => {
    const frames: DropFrame[] = []
    const draw = async (fromMs: number, toMs: number) => {
      for (let ms = fromMs; ms <= toMs; ms += DROP_FRAME_MS) {
        const result = await atHostTime(ms, () => useAircraftTimelineStore.getState().getInterpolatedStates(T0 + ms, null).get(CS))
        frames.push({ now: T0 + ms, result, hold: undefined, intervals: [], stored: [] })
      }
    }
    admit(vnasSeconds(0, 20))
    await draw(20_100, 21_000)
    for (let s = 21; s <= 30; s++) {
      admit(vnasSeconds(s, s))
      await draw(s * 1000 + 100, Math.min((s + 1) * 1000, REPLAY_DROP_MS - 100))
    }
    listPilots([{ callsign: CS, report: flown('vatsim', 14_500, LATE_VATSIM_MS) }])
    useReplayStore.setState({ playbackMode: 'replay' })
    useAircraftTimelineStore.getState().clearInterpolationState()
    await dropVnasAt(REPLAY_DROP_MS, [CS])
    await atHostTime(40_000, () => useReplayStore.getState().goLive())
    await draw(40_000, REPLAY_DROP_MS + VNAS_PREFERENCE_THRESHOLD_MS - DROP_FRAME_MS)

    expectDisplayTimeNeverBack(frames)
    expectPositionNeverBack(frames)
  })

  it('an aircraft a held drop removed has the drop time as its removal time', async () => {
    admit(vnasSeconds(0, 30))
    useReplayStore.setState({ playbackMode: 'replay' })
    await dropVnasAt(REPLAY_DROP_MS, [CS])
    await atHostTime(40_000, () => useReplayStore.getState().goLive())

    expect(useAircraftTimelineStore.getState().recentlyRemoved.get(CS)?.removedAt).toBe(T0 + REPLAY_DROP_MS)
  })

  it('ends as the same stream does without a replay', async () => {
    const never = await endOfStream(false)
    const watched = await endOfStream(true)
    expect(never.holds.filter(([, hold]) => hold).map(([callsign]) => callsign), 'held').toEqual([CS])
    expect(never.recorded.find(([callsign]) => callsign === CS)?.[1].filter((o) => o.sourceEnd)).toHaveLength(1)
    expect(watched).toEqual(never)
  })

  it('is ignored while an imported file is open, and nothing is held for later', async () => {
    admit(vnasSeconds(0, 20))
    const { timelines } = useAircraftTimelineStore.getState()
    useReplayStore.setState({ playbackMode: 'imported' })
    await dropVnasAt(20_300)
    expect(useAircraftTimelineStore.getState().timelines).toBe(timelines)
    // Leaving a buffer replay applies whatever is held
    useReplayStore.setState({ playbackMode: 'replay' })
    goLiveAt(T0 + 21_000)
    expect(storedOutline(CS)).toEqual(vnasSeconds(0, 20).map(outlineOf))
  })
})

/** What the files saved at the end of a scenario hold, and what the store holds then. */
interface Saved {
  replay: SerializedTimeline[]
  diagnostic: SerializedTimeline[]
  isLive: boolean
  /** Callsigns of the recorded timelines, before and after the store is cleared */
  recorded: string[]
  recordedOnceCleared: string[]
}

/** Saves both files at scenario ms `ms` from the store as it is, then clears it. */
function savedAt(ms: number): Promise<Saved> {
  return atHostTime(ms, async () => {
    const store = useAircraftTimelineStore.getState()
    const recorded = [...store.getRecordedTimelines().keys()]
    const isLive = store.timelines.has(CS)
    // With nothing to save there is no replay file
    const replay = recorded.length > 0 ? (await exportedReplay()).timelines : []
    vi.stubGlobal('APP_VERSION', 'test')
    const diagnostic = exportDiagnostic().timelines
    vi.unstubAllGlobals()
    store.clear()
    return { replay, diagnostic, isLive, recorded, recordedOnceCleared: [...store.getRecordedTimelines().keys()] }
  })
}

/** Runs a drop from empty stores and saves both files at its end. */
function savedAfter(scenario: DropScenario): Promise<Saved> {
  resetStores()
  runDrop(scenario)
  return savedAt(scenario.untilMs)
}

/** Whether the replay draws the aircraft at each of the scenario seconds, one frame after the other. */
function drawnAt(replay: SerializedTimeline[], seconds: number[]): boolean[] {
  useReplayStore.setState({ playbackMode: 'imported' })
  const store = useAircraftTimelineStore.getState()
  store.loadImportedTimelines(replay)
  return seconds.map((s) => store.getInterpolatedStates(T0 + s * 1000, null).has(CS))
}

const outlined = (samples: AircraftObservation[]) => samples.map((o) => outlineOf(o))

const FLOWN_RUN = vnasSeconds(0, LAST_VNAS_S)
const SECOND_RUN = vnasSeconds(100, 120)
const SILENT_SINCE_S = 60
const SILENT_DROP_MS = 240_000

// Received before the next vNAS sample, so they are stored during the run and are not late
const REPORTS_IN_RUN = [15.5, 30.5].map((s) => flown('vatsim', s * 1000, 400))
const twoReportsLater = await savedAfter({
  vnas: FLOWN_RUN,
  vatsim: [...REPORTS_IN_RUN, ...lateVatsim(98_000).filter((o) => o.receivedAt > T0 + 40_000)],
  dropAtMs: DROP_AT_MS,
  untilMs: 98_000,
})
const unlisted = await savedAfter({ vnas: FLOWN_RUN, vatsim: [], dropAtMs: DROP_AT_MS, untilMs: DROP_AT_MS + 2000 })
const reconnected = await savedAfter({
  vnas: [...FLOWN_RUN, ...SECOND_RUN],
  vatsim: lateVatsim(121_000),
  dropAtMs: DROP_AT_MS,
  untilMs: 121_000,
})
const unlistedReconnected = await savedAfter({
  vnas: [...FLOWN_RUN, ...SECOND_RUN],
  vatsim: [],
  dropAtMs: DROP_AT_MS,
  untilMs: 121_000,
})
// VATSIM's last report is the one received at 97 s, so the prune removes the aircraft 30 s later
const pruned = await savedAfter({
  vnas: FLOWN_RUN,
  vatsim: lateVatsim(98_000),
  dropAtMs: DROP_AT_MS,
  untilMs: 130_000,
})
const sixMinutesLater = await savedAfter({
  vnas: FLOWN_RUN,
  vatsim: lateVatsim(DROP_AT_MS + 360_000),
  dropAtMs: DROP_AT_MS,
  untilMs: DROP_AT_MS + 360_000,
})

/** A parked aircraft vNAS last sent at SILENT_SINCE_S, dropped 3 minutes later without a pilot record. */
async function savedAfterSilence(): Promise<Saved> {
  resetStores()
  admit(eachSecond(0, SILENT_SINCE_S, (s) => parked('vnas', s * 1000, VNAS_LAG_MS)))
  await atHostTime(SILENT_DROP_MS, () => useAircraftTimelineStore.getState().dropSourceObservations('vnas'))
  return savedAt(SILENT_DROP_MS + 2000)
}
const silent = await savedAfterSilence()

const LIVE_DROP: DropScenario = {
  vnas: [...FLOWN_RUN, ...SECOND_RUN],
  vatsim: lateVatsim(121_000),
  dropAtMs: DROP_AT_MS,
  untilMs: 121_000,
}
resetStores()
const framesWithDropped = runDrop(LIVE_DROP)
resetStores()
const framesWithoutDropped = runDrop({ ...LIVE_DROP, forgetsDropped: true })

describe('files saved after a vNAS drop', () => {
  beforeEach(resetStores)

  it('two reports after the drop, the replay has the vNAS track, then those reports', () => {
    expect(outline(twoReportsLater.replay)).toEqual([...outlined(FLOWN_RUN), 'end 60 stays', 'vatsim 70.5', 'vatsim 85.5'])
    expect(twoReportsLater.replay[0].dynamicDelay, 'the delay of a live aircraft').toBeDefined()
  })

  it('an aircraft VATSIM does not list is in the replay with its track, and gone at its end when played', () => {
    expect(unlisted.isLive, 'live at the export').toBe(false)
    expect(outline(unlisted.replay)).toEqual([...outlined(FLOWN_RUN), 'end 60 gone'])
    expect(unlisted.replay[0].dynamicDelay, 'the delay of an aircraft no longer live').toBeUndefined()
    expect(drawnAt(unlisted.replay, [0, 30, 60, 61, 90])).toEqual([true, true, true, false, false])
  })

  it('a parked aircraft silent for 3 minutes before the drop ends at the drop, not at its last sample', () => {
    // On the clock of the samples, which are received VNAS_LAG_MS after they are observed
    const dropS = (SILENT_DROP_MS - VNAS_LAG_MS) / 1000
    expect(outline(silent.replay).slice(-2)).toEqual([`vnas ${SILENT_SINCE_S}`, `end ${dropS} gone`])
    expect(drawnAt(silent.replay, [60, 150, 239, 241])).toEqual([true, true, true, false])
  })

  it('an aircraft that reconnected has both runs in the replay, with the reports between them', () => {
    expect(outline(reconnected.replay)).toEqual([
      ...outlined(FLOWN_RUN),
      'end 60 stays',
      'vatsim 70.5',
      'vatsim 85.5',
      ...outlined(SECOND_RUN),
    ])
  })

  it('an aircraft removed with the drop that reconnected has both runs in the replay, and is absent between them', () => {
    expect(outline(unlistedReconnected.replay)).toEqual([
      ...outlined(FLOWN_RUN),
      'end 60 gone',
      ...outlined(SECOND_RUN),
    ])
    expect(drawnAt(unlistedReconnected.replay, [60, 61, 99, 100])).toEqual([true, false, false, true])
  })

  it('an aircraft dropped, then pruned has its vNAS track and its later reports, and is gone after the last', () => {
    expect(pruned.isLive, 'live at the export').toBe(false)
    const reports = ['vatsim 70.5', 'vatsim 85.5', 'end 85.5 gone']
    expect(outline(pruned.replay)).toEqual([...outlined(FLOWN_RUN), 'end 60 stays', ...reports])
    expect(drawnAt(pruned.replay, [85, 86])).toEqual([true, false])
  })

  it('6 minutes after the drop, the replay has VATSIM reports only', () => {
    const samples = sixMinutesLater.replay.flatMap((t) => t.observations)
    expect(samples.length, 'exported samples').toBeGreaterThan(10)
    expect(samples.filter((o) => o.source !== 'vatsim' || o.sourceEnd)).toEqual([])
  })

  it('a cleared store has nothing left to save', () => {
    expect(unlisted.recorded).toEqual([CS])
    expect(unlisted.recordedOnceCleared).toEqual([])
  })

  it('a diagnostic package has each callsign once: with its removal time when it is gone, else as the replay has it', () => {
    for (const { diagnostic } of [unlisted, pruned, twoReportsLater, unlistedReconnected]) {
      expect(diagnostic.map((t) => t.callsign)).toEqual([CS])
    }
    expect(unlisted.diagnostic[0].removedAt).toBe(T0 + DROP_AT_MS)
    expect(outline(unlisted.diagnostic)).toEqual(outline(unlisted.replay))
    expect(outline(pruned.diagnostic)).toEqual(outline(pruned.replay))
    expect(twoReportsLater.diagnostic[0].removedAt).toBeUndefined()
    expect(outline(twoReportsLater.diagnostic)).toEqual(outline(twoReportsLater.replay))
    expect(JSON.stringify([unlisted, twoReportsLater]), 'worked out on import').not.toContain('drawnWhole')
  })

  it('live frames are the same with the dropped samples kept and with them forgotten', () => {
    expect(framesWithDropped.length).toBe(framesWithoutDropped.length)
    const differing = framesWithDropped.filter(
      (frame, i) => JSON.stringify(frame) !== JSON.stringify(framesWithoutDropped[i]),
    )
    expect(differing.map((f) => f.now - T0)).toEqual([])
  })
})

/** Every 500 ms from `fromMs` to `toMs`. */
const everyHalfSecond = (fromMs: number, toMs: number) =>
  Array.from({ length: Math.floor((toMs - fromMs) / 500) + 1 }, (_, i) => fromMs + i * 500)

/** Parked on vNAS up to a drop at 60.3 s, back at the same spot at 63 s, with no frame drawn for its return. */
const PARKED_RETURN: DropScenario = {
  vnas: [...eachSecond(0, 60, parkedAfterTaxi), ...eachSecond(63, 75, parkedAfterTaxi)],
  vatsim: [],
  dropAtMs: DROP_AT_MS,
  untilMs: 75_000,
  pausedMs: [62_000, 65_000],
}

describe('an instant replay opened after a vNAS drop', () => {
  beforeEach(resetStores)

  it('the recorded timelines are the same object over replay frames, and new after an update, a drop or a trim in live', async () => {
    runDrop({ vnas: FLOWN_RUN, vatsim: lateVatsim(66_000), dropAtMs: DROP_AT_MS, untilMs: 66_000 })
    const store = useAircraftTimelineStore.getState()
    useReplayStore.setState({ playbackMode: 'replay' })
    const kept = store.getRecordedTimelines()
    const others = everyHalfSecond(0, 66_000).filter((ms) => {
      store.getInterpolatedStates(T0 + ms, null)
      const isDrawnFrom = store.getShownObservations(CS) === kept.get(CS)?.observations
      return !isDrawnFrom || store.getRecordedTimelines() !== kept
    })
    expect(others, 'replay frames (ms) with another object').toEqual([])
    goLiveAt(T0 + 66_000)
    await atHostTime(67_000, () => {
      const atReturn = store.getRecordedTimelines()
      expect(atReturn, 'back in live').not.toBe(kept)
      expect(store.getRecordedTimelines(), 'asked again in live').toBe(atReturn)
      admit([flown('vnas', 66_900, VNAS_LAG_MS)])
      const updated = store.getRecordedTimelines()
      expect(updated, 'after an update').not.toBe(atReturn)
      useVatsimStore.setState({ allPilots: [], isPolling: false })
      store.dropSourceObservations('vnas')
      const dropped = store.getRecordedTimelines()
      expect(dropped, 'after a drop').not.toBe(updated)
      expect(dropped.get(CS)?.observations.at(-1)?.observedAt, 'the newest sample after the drop').toBe(T0 + 66_900)
    })
    await atHostTime(67_000, () => {
      store.removeAircraft(CS)
      expect([...store.getRecordedTimelines().keys()], 'after the removal').toEqual([CS])
    })
    await atHostTime(66_900 + 6 * 60_000, () => {
      expect([...store.getRecordedTimelines().keys()], '6 minutes after the last sample').toEqual([])
    })
  })

  it('a replay open for 6 minutes after the drop still shows the track, and so does a file saved from it', async () => {
    runDrop({ vnas: FLOWN_RUN, vatsim: [], dropAtMs: DROP_AT_MS, untilMs: 61_000 })
    useReplayStore.setState({ playbackMode: 'replay' })
    const track = [...outlined(FLOWN_RUN), 'end 60 gone']
    await atHostTime(DROP_AT_MS + 360_000, async () => {
      const store = useAircraftTimelineStore.getState()
      const isDrawnAt = (ms: number) => store.getInterpolatedStates(T0 + ms, null).has(CS)
      expect([30_000, 50_000, 70_000].map(isDrawnAt), 'before the export').toEqual([true, true, false])
      expect(outline((await exportedReplay()).timelines), 'the replay file').toEqual(track)
      vi.stubGlobal('APP_VERSION', 'test')
      const diagnostic = exportDiagnostic().timelines
      vi.unstubAllGlobals()
      expect(outline(diagnostic), 'the diagnostic package').toEqual(track)
      expect([30_000, 50_000, 70_000].map(isDrawnAt), 'after the exports').toEqual([true, true, false])
    })
  })

  it.each([
    { stream: 'flown on VATSIM, then back on vNAS', scenario: LIVE_DROP, atMs: 110_000 },
    { stream: 'removed while parked, then back on vNAS', scenario: PARKED_RETURN, atMs: 65_000 },
  ])('live frames after a replay equal those of a run that never opened it: $stream', ({ scenario, atMs }) => {
    // Each run has its own samples: what is decided once per sample is not carried from one run to the other
    const never = runDrop(structuredClone(scenario))
    resetStores()
    const opened = runDrop({ ...structuredClone(scenario), replay: { atMs, framesMs: everyHalfSecond(0, atMs) } })
    expect(opened.length).toBe(never.length)
    // The first live frame after a replay is a seek
    const differing = opened.filter(
      (frame, i) => frame.now !== T0 + atMs && JSON.stringify(frame) !== JSON.stringify(never[i]),
    )
    expect(differing.map((f) => f.now - T0)).toEqual([])
    expect(opened.filter((f) => f.now > T0 + atMs && f.result).length, 'live frames after it').toBeGreaterThan(50)
  })
})
