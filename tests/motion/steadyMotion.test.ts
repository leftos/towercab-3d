// @vitest-environment node
/**
 * An aircraft at a constant speed moves by the same distance on every frame: also on the frame whose display time passes
 * a report, and on the one on which a report's arrival prunes the oldest sample. Live and in an imported replay. After a
 * stall of the frame loop it goes on from where it was.
 */
import { expect, it, vi } from 'vitest'
import { MAX_OBSERVATION_AGE_MS, SOURCE_DISPLAY_DELAYS } from '@/constants/aircraft-timeline'
import type { AircraftDataSource, AircraftMetadata, AircraftObservation } from '@/types/aircraft-timeline'
import { knotsToMps } from '@/utils/coordinates'

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const FRAME_MS = 1000 / 60
const CS = 'AAL1'
const META: AircraftMetadata = { cid: 1, aircraftType: 'B738', transponder: '1200', departure: 'KOAK', arrival: 'KLAX' }
const LAT = 37.72
const LON = -122.22
const M_PER_DEG_LON = 111320 * Math.cos((LAT * Math.PI) / 180)
/** How far (m) a frame's step may be off: the display time's own rounding moves a cruise by under 0.1 mm */
const STEP_TOLERANCE_M = 0.001
/** How far (m) the first frame after a stall may be off its place in the table */
const STALL_TOLERANCE_M = 0.01
/** Frames looked at, each run: two VATSIM brackets and more */
const WATCHED_S = 35

// The store graph loads at the top level, where collection runs it with no timeout (tests/setup/hookBudget.ts).
// vnasStore first resolves the store import cycle in the order the app does (see harness.ts).
await import('@/stores/vnasStore')
const { useAircraftTimelineStore } = await import('@/stores/aircraftTimelineStore')
const { useReplayStore } = await import('@/stores/replayStore')
const { useVatsimStore } = await import('@/stores/vatsimStore')

interface Feed {
  source: AircraftDataSource
  periodS: number
  lagMs: number
  /** How much later (ms) than `lagMs` every second report is received */
  unevenMs: number
}
const VNAS: Feed = { source: 'vnas', periodS: 1, lagMs: 80, unevenMs: 0 }
const REALTRAFFIC: Feed = { source: 'realtraffic', periodS: 3, lagMs: 300, unevenMs: 0 }
const VATSIM: Feed = { source: 'vatsim', periodS: 15, lagMs: 900, unevenMs: 0 }

interface SteadyCase {
  name: string
  feed: Feed
  kts: number
  climbMps: number
  mode: 'live' | 'imported'
  /** Second from which the frames are looked at, once the display delay has settled */
  fromS: number
}

/** The reports of an eastbound aircraft at a constant speed and climb. */
function steadyReports({ feed, kts, climbMps }: SteadyCase, untilS: number): AircraftObservation[] {
  const { source, periodS, lagMs, unevenMs } = feed
  const airborne = kts >= 100 || climbMps > 0
  return Array.from({ length: Math.floor(untilS / periodS) + 1 }, (_, i) => {
    const s = i * periodS
    return {
      latitude: LAT,
      longitude: LON + (s * knotsToMps(kts)) / M_PER_DEG_LON,
      altitude: (airborne ? 1000 : 0) + s * climbMps,
      heading: 90,
      groundspeed: kts,
      groundTrack: source === 'vatsim' ? null : 90,
      headingIsTrue: true,
      onGround: source === 'vatsim' ? null : !airborne,
      pitch: null,
      roll: null,
      verticalRate: null,
      observedAt: T0 + s * 1000,
      receivedAt: T0 + s * 1000 + lagMs + (i % 2) * unevenMs,
      source,
      displayDelay: SOURCE_DISPLAY_DELAYS[source],
      ...(source === 'vnas' ? { heightAboveGround: airborne ? 1000 + s * climbMps : 0 } : {}),
    }
  })
}

/** How far (m) a watched frame moved the aircraft east and up, and between which display times (ms). */
interface Step {
  eastM: number
  upM: number
  fromMs: number
  toMs: number
}

/** The step of each watched 60 fps frame. */
function drawSteps(steady: SteadyCase): Step[] {
  const untilS = steady.fromS + WATCHED_S
  const reports = steadyReports(steady, untilS + steady.feed.periodS)
  const store = useAircraftTimelineStore.getState()
  store.clear()
  useReplayStore.setState({ playbackMode: steady.mode })
  if (steady.mode === 'imported') {
    const lastReceivedAt = reports[reports.length - 1].receivedAt
    store.loadImportedTimelines([
      { callsign: CS, observations: reports, metadata: META, lastSource: steady.feed.source, lastReceivedAt },
    ])
  }
  const steps: Step[] = []
  let next = 0
  let last: { longitude: number; altitude: number; displayTime: number } | undefined
  for (let f = 0; f * FRAME_MS <= untilS * 1000; f++) {
    const now = T0 + f * FRAME_MS
    while (steady.mode === 'live' && next < reports.length && reports[next].receivedAt <= now) {
      store.addObservation(CS, reports[next++], META)
    }
    const drawn = store.getInterpolatedStates(now, null).get(CS)
    if (drawn && last && f * FRAME_MS >= steady.fromS * 1000) {
      steps.push({
        eastM: (drawn.longitude - last.longitude) * M_PER_DEG_LON,
        upM: drawn.altitude - last.altitude,
        fromMs: last.displayTime,
        toMs: drawn.displayTime,
      })
    }
    last = drawn
  }
  useReplayStore.setState({ playbackMode: 'live' })
  return steps
}

const PRUNED_FROM_S = MAX_OBSERVATION_AGE_MS / 1000 + 10

const CASES: SteadyCase[] = [
  { name: 'a vNAS taxi at 15 kt', feed: VNAS, kts: 15, climbMps: 0, mode: 'live', fromS: 60 },
  { name: 'a pruned vNAS taxi at 15 kt', feed: VNAS, kts: 15, climbMps: 0, mode: 'live', fromS: PRUNED_FROM_S },
  { name: 'a vNAS climb at 250 kt', feed: VNAS, kts: 250, climbMps: 9, mode: 'live', fromS: 60 },
  { name: 'a vNAS climb straight up', feed: VNAS, kts: 0, climbMps: 9, mode: 'live', fromS: 60 },
  { name: 'a pruned vNAS climb straight up', feed: VNAS, kts: 0, climbMps: 9, mode: 'live', fromS: PRUNED_FROM_S },
  { name: 'a RealTraffic taxi at 15 kt', feed: REALTRAFFIC, kts: 15, climbMps: 0, mode: 'live', fromS: 60 },
  { name: 'a VATSIM taxi at 15 kt', feed: VATSIM, kts: 15, climbMps: 0, mode: 'live', fromS: 90 },
  { name: 'a VATSIM climb at 250 kt', feed: VATSIM, kts: 250, climbMps: 9, mode: 'live', fromS: 90 },
  { name: 'a replayed vNAS taxi at 15 kt', feed: VNAS, kts: 15, climbMps: 0, mode: 'imported', fromS: 5 },
  { name: 'a replayed vNAS climb at 250 kt', feed: VNAS, kts: 250, climbMps: 9, mode: 'imported', fromS: 5 },
  { name: 'a replayed VATSIM climb at 250 kt', feed: VATSIM, kts: 250, climbMps: 9, mode: 'imported', fromS: 5 },
]

const runs = CASES.map((steady) => ({ ...steady, steps: drawSteps(steady) }))

it.each(runs)('$name moves by the same distance on every frame (TC3D-588)', ({ kts, climbMps, steps }) => {
  const eastM = (knotsToMps(kts) * FRAME_MS) / 1000
  const upM = (climbMps * FRAME_MS) / 1000
  expect(steps.length, 'frames looked at').toBeGreaterThanOrEqual(WATCHED_S * 60 - 1)
  const standing = steps.filter((step) => step.eastM < eastM / 2).length
  expect.soft(standing, `frames that hardly move, of ${steps.length}`).toBe(0)
  const offM = Math.max(...steps.map((step) => Math.abs(step.eastM - eastM)))
  expect
    .soft(offM, `a frame moves ${eastM.toFixed(4)} m, one is ${offM.toFixed(4)} m off`)
    .toBeLessThanOrEqual(STEP_TOLERANCE_M)
  const offUpM = Math.max(...steps.map((step) => Math.abs(step.upM - upM)))
  expect
    .soft(offUpM, `a frame climbs ${upM.toFixed(4)} m, one is ${offUpM.toFixed(4)} m off`)
    .toBeLessThanOrEqual(STEP_TOLERANCE_M)
})

const UNEVEN: SteadyCase = {
  name: 'uneven',
  feed: { ...VATSIM, unevenMs: 100 },
  kts: 15,
  climbMps: 0,
  mode: 'live',
  fromS: PRUNED_FROM_S,
}
const unevenSteps = drawSteps(UNEVEN)

it('an anchor shift that moves display time ahead is made up evenly by the next sample (TC3D-588)', () => {
  const { feed, kts } = UNEVEN
  const eastM = (knotsToMps(kts) * FRAME_MS) / 1000
  const periodMs = feed.periodS * 1000
  const shifts = unevenSteps.filter((step) => step.toMs - step.fromMs > FRAME_MS + feed.unevenMs / 2)
  expect(shifts.length, 'frames whose display time jumps ahead').toBeGreaterThan(0)
  // Time left on the shifted clock, from the frame before the jump: the frames that make the shift up fill it
  const leftMs = Math.min(...shifts.map((step) => periodMs - ((step.toMs - FRAME_MS - T0) % periodMs)))
  const evenM = eastM * (1 + feed.unevenMs / leftMs)
  const longestM = Math.max(...unevenSteps.map((step) => step.eastM))
  expect(longestM, `the longest step (m), with ${leftMs.toFixed(0)} ms left to the sample`).toBeLessThanOrEqual(
    evenM + STEP_TOLERANCE_M,
  )
})

/** A sample `eastM` metres east of the start at height `altitude`, received `lagMs` after scenario second `s`. */
function sampleAt(
  source: AircraftDataSource,
  s: number,
  lagMs: number,
  { eastM, altitude, kts }: { eastM: number; altitude: number; kts: number },
): AircraftObservation {
  const observedAt = T0 + s * 1000
  return {
    latitude: LAT,
    longitude: LON + eastM / M_PER_DEG_LON,
    altitude,
    heading: 90,
    groundspeed: kts,
    groundTrack: source === 'vatsim' ? null : 90,
    headingIsTrue: true,
    onGround: source === 'vatsim' ? null : true,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt,
    receivedAt: observedAt + lagMs,
    source,
    displayDelay: SOURCE_DISPLAY_DELAYS[source],
    ...(source === 'vnas' ? { heightAboveGround: 0 } : {}),
  }
}

/** Where a frame drew the aircraft and with what heading (degrees), and for which display time (ms). */
interface Drawn {
  eastM: number
  altitude: number
  heading: number
  displayTime: number
  /** Host time (ms) of the frame */
  now: number
}

/** What happens in a run besides its reports. */
interface Run {
  untilS: number
  /** Drawn from an imported replay */
  imported?: true
  /** The frame loop stalls for so many frames after the first one at or past this second, each in turn */
  stalls?: { atS: number; frames: number }[]
  /** Second at which the aircraft's vNAS ends, while VATSIM lists it */
  dropVnasAtS?: number
  /** VATSIM's report of it then: how old (s) and how far east (m); 5 s old and at the start when omitted */
  listed?: { ageS: number; eastM: number }
}

/** Ends the aircraft's vNAS at host time `now`, while VATSIM's list holds a report of it. */
function dropVnas(now: number, { ageS, eastM }: { ageS: number; eastM: number }): void {
  const listed = {
    cid: 1,
    name: 'Test Pilot',
    callsign: CS,
    server: 'USA-WEST',
    pilot_rating: 0,
    latitude: LAT,
    longitude: LON + eastM / M_PER_DEG_LON,
    altitude: 0,
    groundspeed: 15,
    transponder: '1200',
    heading: 90,
    qnh_i_hg: 29.92,
    qnh_mb: 1013,
    flight_plan: null,
    logon_time: '2026-01-01T00:00:00Z',
    last_updated: '2026-01-01T00:00:00Z',
  }
  vi.useFakeTimers({ toFake: ['Date'], now })
  try {
    const lastVatsimTimestamp = now - ageS * 1000
    useVatsimStore.setState({ allPilots: [listed], lastVatsimTimestamp, isPolling: true, lastUpdate: new Date(now) })
    useAircraftTimelineStore.getState().dropSourceObservations('vnas', [CS])
  } finally {
    vi.useRealTimers()
  }
}

/** The 60 fps frames of an aircraft whose reports come in receive order: live, or in an imported replay of them. */
function drawFrames(reports: AircraftObservation[], run: Run): Drawn[] {
  const { untilS, dropVnasAtS, listed = { ageS: 5, eastM: 0 } } = run
  const store = useAircraftTimelineStore.getState()
  store.clear()
  if (run.imported) {
    useReplayStore.setState({ playbackMode: 'imported' })
    const { source, receivedAt } = reports[reports.length - 1]
    store.loadImportedTimelines([
      { callsign: CS, observations: reports, metadata: META, lastSource: source, lastReceivedAt: receivedAt },
    ])
  }
  const frames: Drawn[] = []
  let dropLeftS = dropVnasAtS
  const stallsLeft = [...(run.stalls ?? [])]
  let next = 0
  for (let f = 0; f * FRAME_MS <= untilS * 1000; f++) {
    const now = T0 + f * FRAME_MS
    while (!run.imported && next < reports.length && reports[next].receivedAt <= now) {
      store.addObservation(CS, reports[next++], META)
    }
    if (dropLeftS !== undefined && now >= T0 + dropLeftS * 1000) {
      dropLeftS = undefined
      dropVnas(now, listed)
    }
    const drawn = store.getInterpolatedStates(now, null).get(CS)
    if (!drawn) continue
    const { longitude, altitude, heading, displayTime } = drawn
    frames.push({ eastM: (longitude - LON) * M_PER_DEG_LON, altitude, heading, displayTime, now })
    const [stall] = stallsLeft
    if (stall && now >= T0 + stall.atS * 1000) {
      f += stall.frames
      stallsLeft.shift()
    }
  }
  useReplayStore.setState({ playbackMode: 'live' })
  return frames
}

/** The last frame up to display time `atMs` and the first one past it. */
function framesAround(frames: Drawn[], atMs: number): [Drawn, Drawn] {
  const past = frames.findIndex((frame) => frame.displayTime > atMs)
  expect(past, 'a frame past the sample').toBeGreaterThan(0)
  return [frames[past - 1], frames[past]]
}

// Parked on vNAS, silent for a minute while VATSIM draws it 3 m too high, then moving on
const PARKED = { eastM: 0, altitude: 10, kts: 0 }
const VATSIM_HIGH_M = 3
const RESUMED_S = 79
const RESUMED_LATE_MS = 650
const resumedSample = sampleAt('vnas', RESUMED_S, RESUMED_LATE_MS, { eastM: 30, altitude: 10, kts: 60 })
const farSample = sampleAt('vnas', RESUMED_S + 1, VNAS.lagMs, { eastM: 190, altitude: 10, kts: 300 })
const resumedFrames = drawFrames(
  [
    ...Array.from({ length: 20 }, (_, s) => sampleAt('vnas', s, VNAS.lagMs, PARKED)),
    ...[3, 18, 33, 48, 63, 78].map((s) =>
      sampleAt('vatsim', s, 500, { ...PARKED, altitude: PARKED.altitude + VATSIM_HIGH_M }),
    ),
    resumedSample,
    farSample,
  ].sort((a, b) => a.receivedAt - b.receivedAt),
  { untilS: RESUMED_S + 3 },
)

it('a height still closing at a late sample goes on evenly to a next one over 150 m away (TC3D-588)', () => {
  const [last, first] = framesAround(resumedFrames, resumedSample.observedAt)
  const offM = last.altitude - farSample.altitude
  expect(offM, 'height still to close at the sample (m)').toBeGreaterThan(VATSIM_HIGH_M / 4)
  expect(farSample.longitude - resumedSample.longitude, 'the way on').toBeGreaterThan(150 / M_PER_DEG_LON)
  const evenM = (offM * (first.displayTime - last.displayTime)) / (farSample.observedAt - last.displayTime)
  const onward = resumedFrames.slice(resumedFrames.indexOf(last)).filter((f) => f.displayTime <= farSample.observedAt)
  const stepsM = onward.slice(1).map((frame, i) => Math.abs(frame.altitude - onward[i].altitude))
  expect(Math.max(...stepsM), 'the largest step in height (m)').toBeLessThanOrEqual(evenM + STEP_TOLERANCE_M)
})

const TWICE: SteadyCase = { name: 'twice', feed: REALTRAFFIC, kts: 15, climbMps: 0, mode: 'live', fromS: 0 }
const TWICE_AT = 10
const onceReported = steadyReports(TWICE, 45)
const sampledTwice = onceReported[TWICE_AT]
const secondSamples = [
  { name: '10 m on and 5 m up', onM: 10, upM: 5 },
  { name: '10 m on', onM: 10, upM: 0 },
  { name: '5 m up', onM: 0, upM: 5 },
].map(({ name, onM, upM }) => {
  const second: AircraftObservation = {
    ...sampledTwice,
    longitude: sampledTwice.longitude + onM / M_PER_DEG_LON,
    altitude: sampledTwice.altitude + upM,
    receivedAt: sampledTwice.receivedAt + 500,
  }
  return { name, frames: drawFrames(onceReported.toSpliced(TWICE_AT + 1, 0, second), { untilS: 45, imported: true }) }
})

it.each(secondSamples)(
  'a second sample of one observed time, $name, shows as no jump in a replay (TC3D-588)',
  ({ frames }) => {
    const [last, first] = framesAround(frames, sampledTwice.observedAt)
    const eastM = (knotsToMps(TWICE.kts) * (first.displayTime - last.displayTime)) / 1000
    expect(Math.abs(first.eastM - last.eastM), 'at most a normal step (m)').toBeLessThanOrEqual(
      eastM + STEP_TOLERANCE_M,
    )
    expect(Math.abs(first.altitude - last.altitude), 'step in height (m)').toBeLessThanOrEqual(STEP_TOLERANCE_M)
  },
)

// The sample at 31 s repeats the place of the one before it
const PAUSE_KTS = 15
const repeatedPlace = Array.from({ length: 40 }, (_, s) => {
  const eastM = knotsToMps(PAUSE_KTS) * (s === 31 ? 30 : s)
  return sampleAt('realtraffic', s, REALTRAFFIC.lagMs, { eastM, altitude: 0, kts: PAUSE_KTS })
})

// Parked heading east, silent for a minute, then moving on east with its nose to the south, its first sample late, and
// north from the third on
const PARKED_SAMPLES = 21
const TURNED_S = PARKED_SAMPLES + 60
const CORNER_M = 30
const turnedSamples = [0, 1, 2, 3].map((i) => {
  const eastM = Math.min(CORNER_M, 10 * (i + 1))
  const moved = sampleAt('vnas', TURNED_S + i, i === 0 ? RESUMED_LATE_MS : 85, { eastM, altitude: 10, kts: 20 })
  return { ...moved, latitude: LAT + (i === 3 ? 10 / 111320 : 0), heading: 180 }
})
const cornerFrames = drawFrames(
  [...Array.from({ length: PARKED_SAMPLES }, (_, s) => sampleAt('vnas', s, 85, PARKED)), ...turnedSamples],
  { untilS: TURNED_S + 5 },
)

it('an aircraft turns its path within a frame of the sample at the corner (TC3D-588)', () => {
  const [, first] = framesAround(cornerFrames, turnedSamples[2].observedAt)
  expect(first.heading, 'the nose still turning (degrees)').toBeLessThan(170)
  const stepM = (10 * FRAME_MS) / 1000
  expect(Math.abs(first.eastM - CORNER_M), 'off the way from the sample to the next one (m)').toBeLessThan(stepM)
})

// The third report came 200 ms sooner than the others. It becomes the oldest one as the report at 315 s prunes the
// second, which moves display time from just before the sample at 300 s to just past it
const SOONER = 2
const SOONER_MS = 200
const CROSSED_S = MAX_OBSERVATION_AGE_MS / 1000
const taxiing: SteadyCase = { name: 'taxi', feed: VATSIM, kts: 15, climbMps: 0, mode: 'live', fromS: 0 }
const soonerReports = steadyReports(taxiing, CROSSED_S + 30).map((report, i) =>
  i === SOONER ? { ...report, receivedAt: report.receivedAt - SOONER_MS } : report,
)
const crossedFrames = drawFrames(soonerReports, { untilS: CROSSED_S + 20 })

it('an anchor shift that moves display time past a sample shows as no jump (TC3D-588)', () => {
  const [last, first] = framesAround(crossedFrames, T0 + CROSSED_S * 1000)
  expect(first.displayTime - last.displayTime, 'display time jumps ahead (ms)').toBeGreaterThan(SOONER_MS)
  const next = T0 + (CROSSED_S + VATSIM.periodS) * 1000
  const nextM = knotsToMps(taxiing.kts) * (CROSSED_S + VATSIM.periodS)
  const evenM = ((nextM - last.eastM) * FRAME_MS) / (next - first.displayTime + FRAME_MS)
  expect(Math.abs(first.eastM - last.eastM - evenM), 'off the even way (m)').toBeLessThanOrEqual(STEP_TOLERANCE_M)
})

// A taxi flown on past its last vNAS sample when vNAS ends, held there until VATSIM's next report
const LAST_VNAS_S = 60
const DROP_S = LAST_VNAS_S + 3
const HELD_KTS = 15
const taxiAt = (source: AircraftDataSource, s: number, lagMs: number) =>
  sampleAt(source, s, lagMs, { eastM: knotsToMps(HELD_KTS) * s, altitude: 0, kts: HELD_KTS })
const reportAfterDrop = taxiAt('vatsim', DROP_S + 12, VATSIM.lagMs)
const releasedFrames = drawFrames(
  [...Array.from({ length: LAST_VNAS_S + 1 }, (_, s) => taxiAt('vnas', s, VNAS.lagMs)), reportAfterDrop],
  { untilS: DROP_S + 14, dropVnasAtS: DROP_S },
)

it('an aircraft held at a source drop moves on from where it stood, however late the next report (TC3D-588)', () => {
  const released = releasedFrames.findIndex((f, i) => i > 0 && f.displayTime - releasedFrames[i - 1].displayTime > 1000)
  expect(released, 'the frame display time leaves the hold on').toBeGreaterThan(0)
  const [last, first] = releasedFrames.slice(released - 1)
  const nextM = knotsToMps(HELD_KTS) * (DROP_S + 12)
  const evenM = ((nextM - last.eastM) * FRAME_MS) / (reportAfterDrop.observedAt - first.displayTime + FRAME_MS)
  expect(Math.abs(first.eastM - last.eastM - evenM), 'off the even way (m)').toBeLessThanOrEqual(STEP_TOLERANCE_M)
})

/** 1.9 s from the last frame before a stall of the frame loop to the first one after it: the next still follows the last */
const STALL_FRAMES = 113

const vnasTaxi = Array.from({ length: LAST_VNAS_S + 1 }, (_, s) => taxiAt('vnas', s, VNAS.lagMs))
// Where the taxi is drawn when vNAS ends. VATSIM reports it there at that very moment: it waits at that report
const LISTED_EAST_M = drawFrames(vnasTaxi, { untilS: DROP_S }).slice(-1)[0].eastM
const afterListed = sampleAt('vatsim', DROP_S + 2.5, 500, {
  eastM: LISTED_EAST_M + knotsToMps(HELD_KTS) * 2.5,
  altitude: 0,
  kts: HELD_KTS,
})
const waitingAt = (eastM: number): Run => ({
  untilS: DROP_S + 4,
  dropVnasAtS: DROP_S,
  listed: { ageS: 0, eastM },
  stalls: [{ atS: DROP_S + 1.15, frames: STALL_FRAMES }],
})

const LEAVES_S = 30
const standsThenTaxis = Array.from({ length: 40 }, (_, s) => {
  const eastM = knotsToMps(PAUSE_KTS) * Math.max(0, s - LEAVES_S)
  return sampleAt('realtraffic', s, REALTRAFFIC.lagMs, { eastM, altitude: 0, kts: PAUSE_KTS })
})
/** Display time passes the samples at 30 s and 31 s in the stall */
const skipsTwoSamples: Run = { untilS: 38, stalls: [{ atS: LEAVES_S + 2.25, frames: STALL_FRAMES }] }

/** Parked on vNAS, drawn `highM` too high from VATSIM in its silence, then the vNAS samples `next`. */
function parkedThen(highM: number, next: AircraftObservation[]): AircraftObservation[] {
  const vatsim = { ...PARKED, altitude: PARKED.altitude + highM }
  return [
    ...Array.from({ length: 20 }, (_, s) => sampleAt('vnas', s, VNAS.lagMs, PARKED)),
    ...[3, 18, 33, 48, 63, 77].map((s) => sampleAt('vatsim', s, 500, vatsim)),
    ...next,
  ].sort((a, b) => a.receivedAt - b.receivedAt)
}

// Parks with its nose still turning, then moves on with a sample that comes 600 ms late
const parksTurning = [0, 1, 2, 3].map((i) => {
  const lagMs = i === 0 ? RESUMED_LATE_MS : i === 3 ? 600 : 85
  const place = { eastM: i === 3 ? 20 : 10, altitude: 10, kts: i === 3 ? 20 : 0 }
  return { ...sampleAt('vnas', TURNED_S + i, lagMs, place), heading: 180 }
})

// The report at 315 s comes 1.5 s sooner than the others and prunes the second one, so the third, 1 s sooner, sets the
// clock: display time jumps 1 s ahead just before the sample at 300 s, in a stall of its own
const JUMPS_AT = 21
const jumpingReports = steadyReports({ ...taxiing, kts: 10 }, CROSSED_S + 30).map((report, i) => {
  const lagMs = i === JUMPS_AT ? 600 : i === SOONER ? 1100 : 2100
  return { ...report, receivedAt: report.observedAt + lagMs }
})

/** A run whose frame loop stalls, and where the first frame after the (last) stall draws the aircraft: where it was. */
interface StallCase {
  name: string
  reports: AircraftObservation[]
  run: Run
  eastM: number
  altitude: number
}

const STALL_CASES: StallCase[] = [
  {
    name: 'held at its first report',
    reports: Array.from({ length: 5 }, (_, s) =>
      sampleAt('vnas', s, VNAS.lagMs, { eastM: knotsToMps(140) * s, altitude: 300, kts: 140 }),
    ),
    run: { untilS: 3, stalls: [{ atS: 0.1, frames: STALL_FRAMES }] },
    eastM: 0,
    altitude: 300,
  },
  {
    name: 'waiting at a report',
    reports: [...vnasTaxi, afterListed],
    run: waitingAt(LISTED_EAST_M),
    eastM: 474.57935,
    altitude: -12.27316,
  },
  {
    name: 'nearing a report it waits at',
    reports: [...vnasTaxi, afterListed],
    run: waitingAt(LISTED_EAST_M + 5),
    eastM: 476.49602,
    altitude: -12.27314,
  },
  {
    name: 'held at a hold point',
    reports: [...vnasTaxi, reportAfterDrop],
    run: { untilS: DROP_S + 14.5, dropVnasAtS: DROP_S, stalls: [{ atS: DROP_S + 11.5, frames: STALL_FRAMES }] },
    eastM: 474.57935,
    altitude: 0,
  },
  {
    name: 'standing until a sample the stall skips',
    reports: standsThenTaxis,
    run: skipsTwoSamples,
    eastM: 0,
    altitude: 0,
  },
  {
    name: 'whose skipped samples repeat a place',
    reports: repeatedPlace,
    run: skipsTwoSamples,
    eastM: 231.06746,
    altitude: 0,
  },
  {
    name: 'parked until the second before it moves',
    reports: parkedThen(0, [sampleAt('vnas', RESUMED_S, VNAS.lagMs, { eastM: 30, altitude: 10, kts: 60 })]),
    run: { untilS: RESUMED_S + 3, stalls: [{ atS: RESUMED_S - 1, frames: STALL_FRAMES }] },
    eastM: 0,
    altitude: 10,
  },
  {
    name: 'parked with its nose still turning',
    reports: [...Array.from({ length: PARKED_SAMPLES }, (_, s) => sampleAt('vnas', s, 85, PARKED)), ...parksTurning],
    run: { untilS: TURNED_S + 6, stalls: [{ atS: TURNED_S + 3.35, frames: 29 }] },
    eastM: 10,
    altitude: 10,
  },
  {
    name: 'behind its line after a jump in time',
    reports: jumpingReports,
    run: {
      untilS: CROSSED_S + 20,
      stalls: [
        { atS: CROSSED_S + 15.55, frames: 18 },
        { atS: CROSSED_S + 16.05, frames: STALL_FRAMES },
      ],
    },
    eastM: 1538.76403,
    altitude: 0,
  },
  {
    name: 'drawn too high over its next sample',
    reports: parkedThen(VATSIM_HIGH_M, [
      sampleAt('vnas', RESUMED_S, RESUMED_LATE_MS, PARKED),
      sampleAt('vnas', RESUMED_S + 1, VNAS.lagMs, { eastM: 10, altitude: 10, kts: 20 }),
    ]),
    run: { untilS: RESUMED_S + 3, stalls: [{ atS: RESUMED_S + 0.7, frames: 53 }] },
    eastM: 0,
    altitude: 12.85,
  },
  {
    name: 'creeping before it speeds up',
    reports: [0, 5, 150].map((eastM, i) => sampleAt('vatsim', 15 * i, VATSIM.lagMs, { eastM, altitude: 0, kts: 15 })),
    run: { untilS: 34, stalls: [{ atS: 31.05, frames: STALL_FRAMES }] },
    eastM: 4.38833,
    altitude: 0,
  },
  {
    name: 'level before a climb',
    reports: [0, 0.6, 1.7].map((s, i) =>
      sampleAt('realtraffic', s, REALTRAFFIC.lagMs, {
        eastM: knotsToMps(15) * s,
        altitude: i === 2 ? 300 : 0,
        kts: 15,
      }),
    ),
    run: { untilS: 8, stalls: [{ atS: 5.53, frames: 60 }] },
    eastM: 4.52711,
    altitude: 0,
  },
]

const stalledRuns = STALL_CASES.map((stalled) => ({ ...stalled, frames: drawFrames(stalled.reports, stalled.run) }))

it.each(stalledRuns)(
  'an aircraft $name goes on from where it was after a stall (TC3D-588)',
  ({ frames, eastM, altitude }) => {
    const back = frames.findLastIndex((f, i) => i > 0 && f.now - frames[i - 1].now > 2 * FRAME_MS)
    expect(back, 'the frame after the stall').toBeGreaterThan(0)
    expect.soft(Math.abs(frames[back].eastM - eastM), `off ${eastM} m east (m)`).toBeLessThanOrEqual(STALL_TOLERANCE_M)
    expect
      .soft(Math.abs(frames[back].altitude - altitude), `off ${altitude} m high (m)`)
      .toBeLessThanOrEqual(STALL_TOLERANCE_M)
  },
)

// VATSIM alone draws the aircraft 17 s behind; two vNAS samples take over, and it stands at the first, 16 s ahead of
// display time, until vNAS ends and VATSIM's two reports are around display time again
const TAKEN_OVER_S = 16
const TAKEN_BACK_S = 18
const takenBack = drawFrames(
  [taxiAt('vatsim', 0, 900), taxiAt('vnas', TAKEN_OVER_S, VNAS.lagMs), taxiAt('vnas', TAKEN_OVER_S + 1, VNAS.lagMs)],
  { untilS: TAKEN_BACK_S + 1, dropVnasAtS: TAKEN_BACK_S, listed: { ageS: 0.5, eastM: 200 } },
)

it('an aircraft that stood at a sample display time is far short of is not drawn back from it (TC3D-588)', () => {
  const dropped = takenBack.findIndex((f) => f.now >= T0 + TAKEN_BACK_S * 1000)
  const [last, first] = takenBack.slice(dropped - 1)
  expect(last.eastM, 'at the first vNAS sample (m)').toBeCloseTo(knotsToMps(HELD_KTS) * TAKEN_OVER_S, 6)
  expect(first.displayTime, 'short of that sample').toBeLessThan(T0 + TAKEN_OVER_S * 1000)
  const stepM = (knotsToMps(HELD_KTS) * FRAME_MS) / 1000
  expect(Math.abs(first.eastM - last.eastM), 'the step as vNAS ends (m)').toBeLessThanOrEqual(stepM)
})

// An imported replay whose vNAS ends without a mark: 30 s later VATSIM's next report, at 100 s, is drawn toward
const SWITCH_S = LAST_VNAS_S + 30
const switchedFrames = drawFrames([...vnasTaxi, taxiAt('vatsim', 100, VATSIM.lagMs)], { untilS: 95, imported: true })

it('a replayed aircraft drawn past its last sample moves on from there to the next source (TC3D-588)', () => {
  const around = switchedFrames.filter((f) => Math.abs(f.now - T0 - SWITCH_S * 1000) < 1000)
  const stepsM = around.slice(1).map((f, i) => Math.abs(f.eastM - around[i].eastM))
  const lastM = around[0].eastM
  const next = T0 + 100_000
  const left = around.find((f) => f.eastM !== lastM)
  expect(left, 'it moves on after the switch').toBeDefined()
  const evenM = ((knotsToMps(HELD_KTS) * 100 - lastM) * FRAME_MS) / (next - around[around.length - 1].displayTime)
  expect(Math.max(...stepsM), 'the longest step (m)').toBeLessThanOrEqual(evenM + STEP_TOLERANCE_M)
})
