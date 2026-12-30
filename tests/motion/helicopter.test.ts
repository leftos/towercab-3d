// @vitest-environment node
/**
 * Helicopters and the other types that hover, drawn from the vNAS height above ground: on the terrain while they stand
 * on their gear, at their height over it while they hover, whatever their speed and whatever the reported altitude says.
 * Each row feeds 1 Hz samples to the timeline store as they are received and lets the interpolation loop draw the
 * aircraft at 60 Hz over flat terrain. A parked helicopter reads REST_FT. Times are scenario ms of display time unless
 * said.
 *
 * A helicopter whose source reports no height above ground, hovering high at 0 kt, has no row: it is still drawn on the
 * ground.
 */
import { describe, expect, it, vi } from 'vitest'
import { SOURCE_DISPLAY_DELAYS } from '@/constants'
import type { AircraftDataSource, AircraftObservation } from '@/types/aircraft-timeline'
import { hoverHeightShare } from '@/utils/aircraft/hoverContact'
import { isTerrainSampled, pairableSourceGround, pairedTerrainAfter } from '@/utils/aircraft/terrainSampling'

vi.mock('react', () => {
  const api = {
    useEffect: (fn: () => unknown) => {
      fn()
    },
    useState: <T>(v: T) => [v, () => {}],
  }
  return { ...api, default: api }
})

let rafCallback: ((t: number) => void) | null = null
;(globalThis as Record<string, unknown>).requestAnimationFrame = (cb: (t: number) => void) => {
  rafCallback = cb
  return 1
}
;(globalThis as Record<string, unknown>).cancelAnimationFrame = () => {}

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const FPS = 60
const FRAME_MS = 1000 / FPS
// The clock the loop reads counts whole milliseconds, so a frame is 16 or 17 ms after the last
const LONGEST_FRAME_MS = Math.ceil(FRAME_MS)
const FT = 0.3048
const LAT = 37.72
const LON = -122.22
const M_PER_DEG_LON = 111320 * Math.cos((LAT * Math.PI) / 180)
const MPS_PER_KT = 0.514444
const RECEIVE_LAG_MS = 80
const TERRAIN_M = 10
const REST_FT = 3
const ENTER_FT = REST_FT + 0.5
const LEAVE_FT = REST_FT + 1.5
// Takes the drawing's 0.1 m ground offset
const HEIGHT_TOLERANCE_FT = 0.4
// A contact change eases the drawn height over 1 s
const EASE_MS = 1000
const PARKED_S = 10
const CALLSIGN = 'HELI1'

/** A stretch of 1 Hz samples at one speed. */
interface Leg {
  n: number
  ft: number | ((i: number) => number)
  kt?: number
  type?: string
  /** Seconds from the sample before the leg to its first; the aircraft's period by default */
  afterS?: number
}

interface Sample {
  t: number
  ft: number
  kt: number
  eastM: number
  type?: string
}

/** One VATSIM report: where, how fast and how high it shows the aircraft */
interface Report {
  t: number
  eastM?: number
  kt?: number
  ft: number
}

interface Aircraft {
  callsign?: string
  type?: string
  legs: Leg[]
  /** How far the reported altitude reads over the terrain plus the height above ground (ft) */
  altitudeErrorFt?: number
  source?: AircraftDataSource
  /** Seconds between samples; 1 by default */
  periodS?: number
  /** Seconds drawn after the last sample; TAIL_S by default */
  tailS?: number
  /** The terrain's height (m, ellipsoidal) that far east; flat at TERRAIN_M by default */
  ground?: (eastM: number) => number
  /** Scenario second of the first sample; 0 by default */
  startS?: number
  /** Where the aircraft is one period before its first sample (m east of the origin); 0 by default */
  startEastM?: number
  /** What VATSIM reports beside the samples; it names no type */
  reports?: Report[]
  /** The types VATSIM names without a new position, and when (s); the samples then name none */
  names?: [atS: number, type: string][]
  /** Scenario second vNAS disconnects at, its samples dropped */
  vnasDropsS?: number
  /** How late each terrain sample arrives (ms), and between which seconds none is asked for; both need `ground` */
  terrainLagMs?: number
  terrainOutS?: [fromS: number, toS: number]
  /** How far the PC clock, which stamps the samples, is off the scenario's between two of its seconds */
  clockStep?: { fromS: number; toS: number; byS: number }
}

interface Frame {
  ms: number
  /** Scenario ms of the frame itself */
  frameMs: number
  ft: number | null
  inContact: boolean | null
  drawnFt: number
  /** Metres east of the origin */
  eastM: number
}

const flat = () => TERRAIN_M

/** The samples of the legs in turn. */
function track({ legs, periodS = 1, startS = 0, startEastM = 0 }: Aircraft): Sample[] {
  const samples: Sample[] = []
  let eastM = startEastM
  let t = startS - periodS
  for (const { n, ft, kt = 0, type, afterS = periodS } of legs) {
    for (let i = 0; i < n; i++) {
      const stepS = i === 0 ? afterS : periodS
      t += stepS
      eastM += kt * MPS_PER_KT * stepS
      samples.push({ t, ft: typeof ft === 'number' ? ft : ft(i), kt, eastM, type })
    }
  }
  return samples
}

/** How far the PC clock is off the scenario's at one of its instants (ms). */
function clockOffsetMs({ clockStep }: Aircraft, atMs: number): number {
  if (clockStep === undefined || atMs < clockStep.fromS * 1000 || atMs >= clockStep.toS * 1000) return 0
  return clockStep.byS * 1000
}

function observation(s: Sample, aircraft: Aircraft): AircraftObservation {
  const { source = 'vnas', altitudeErrorFt = 0, ground = flat } = aircraft
  const observedAt = T0 + s.t * 1000 + clockOffsetMs(aircraft, s.t * 1000)
  return {
    latitude: LAT,
    longitude: LON + s.eastM / M_PER_DEG_LON,
    altitude: ground(s.eastM) + (s.ft + altitudeErrorFt) * FT,
    heading: 90,
    groundspeed: s.kt,
    groundTrack: 90,
    headingIsTrue: true,
    onGround: null,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt,
    receivedAt: observedAt + RECEIVE_LAG_MS,
    source,
    displayDelay: SOURCE_DISPLAY_DELAYS[source],
    ...(source === 'vnas' ? { heightAboveGround: s.ft * FT } : {}),
  }
}

function runLoopFrame(): void {
  const cb = rafCallback
  rafCallback = null
  if (!cb) throw new Error('interpolation loop did not re-arm requestAnimationFrame')
  cb(0)
}

async function loadApp() {
  vi.resetModules()
  // vnasStore registers with the timeline store at module init: load it first, as the app does
  await import('@/stores/vnasStore')
  const { useAircraftTimelineStore: store } = await import('@/stores/aircraftTimelineStore')
  const hook = {
    ...(await import('@/hooks/useAircraftInterpolation')),
    ...(await import('@/hooks/interpolation/terrainHeight')),
  }
  const rest = await import('@/utils/aircraft/restingHeight')
  const { useReplayStore } = await import('@/stores/replayStore')
  const { useVatsimStore } = await import('@/stores/vatsimStore')
  useVatsimStore.setState({ referencePosition: { latitude: LAT, longitude: LON } })
  // biome-ignore lint/correctness/useHookAtTopLevel: this is the interpolation singleton, driven outside React
  const map = hook.useAircraftInterpolation()
  return { store, hook, rest, useReplayStore, map }
}

type App = Awaited<ReturnType<typeof loadApp>>

/** What the loop drew an aircraft at on the frame of this time, frameMs into the scenario, or null when it drew none. */
function frameOf(app: App, callsign: string, now: number, frameMs: number): Frame | null {
  const result = app.store.getState().getInterpolatedState(callsign, now)
  const entry = app.map.get(callsign)
  if (!result || !entry) return null
  return {
    ms: result.displayTime - T0,
    frameMs,
    ft: result.heightAboveGround === null ? null : result.heightAboveGround / FT,
    inContact: entry.inContact,
    drawnFt: (entry.interpolatedAltitude - TERRAIN_M) / FT,
    eastM: (entry.interpolatedLongitude - LON) * M_PER_DEG_LON,
  }
}

const TAIL_S = 5
// How often useGroundAircraftTerrain samples the terrain
const TERRAIN_SAMPLED_EVERY_FRAMES = 20

type Terrain = Parameters<App['hook']['setInterpolationTerrainData']>[0]
type TerrainSample = Terrain extends Map<string, infer S> ? S : never

/** A sample as it was asked for, with the source's ground then */
type Asked = Omit<TerrainSample, 'paired'> & { sourceGroundHeight: number | null }

/** The terrain samples the loop draws over, and per aircraft the one asked for that has not arrived yet */
interface TerrainStage {
  samples: Terrain
  asked: Map<string, { arrivesFrame: number; sample: Asked }>
}

const terrainStage = (): TerrainStage => ({ samples: new Map(), asked: new Map() })

/** Take a terrain sample in as useGroundAircraftTerrain does. */
function takeSample({ samples }: TerrainStage, callsign: string, sample: Asked): void {
  samples.set(callsign, { ...sample, paired: pairedTerrainAfter(samples.get(callsign)?.paired, sample) })
}

/** Whether the terrain under an aircraft is asked for on a frame: at 3 Hz where the app samples it, one at a time. */
function asksTerrain(app: App, stage: TerrainStage, aircraft: Aircraft, frame: number): boolean {
  const { callsign = CALLSIGN, terrainOutS: [outFromS, outToS] = [0, 0] } = aircraft
  const entry = app.map.get(callsign)
  if (!entry || frame % TERRAIN_SAMPLED_EVERY_FRAMES !== 0 || stage.asked.has(callsign)) return false
  if (frame >= outFromS * FPS && frame < outToS * FPS) return false
  return isTerrainSampled(entry, entry.interpolatedAltitude - TERRAIN_M)
}

/**
 * Sample the terrain under each aircraft as useGroundAircraftTerrain does, at 3 Hz where it samples it, keeping the last
 * sample where it does not. Flat terrain is there from the first frame.
 */
function sampleTerrain(app: App, stage: TerrainStage, aircraft: Aircraft[], frame: number): void {
  for (const a of aircraft) {
    const { callsign = CALLSIGN, ground, terrainLagMs = 0 } = a
    const entry = app.map.get(callsign)
    const latitude = entry?.interpolatedLatitude ?? LAT
    const longitude = entry?.interpolatedLongitude ?? LON
    const sourceGroundHeight = entry ? pairableSourceGround(entry) : null
    const height = (ground ?? flat)((longitude - LON) * M_PER_DEG_LON)
    const sample = { height, slopeDegrees: 0, latitude, longitude, sourceGroundHeight }
    if (ground === undefined) {
      takeSample(stage, callsign, sample)
    } else if (asksTerrain(app, stage, a, frame)) {
      stage.asked.set(callsign, { arrivesFrame: frame + Math.round(terrainLagMs / FRAME_MS), sample })
    }
    const asked = stage.asked.get(callsign)
    if (asked === undefined || frame < asked.arrivesFrame) continue
    takeSample(stage, callsign, asked.sample)
    stage.asked.delete(callsign)
  }
  app.hook.setInterpolationTerrainData(stage.samples, 0)
}

/** Something a source sends, and the scenario ms it arrives at */
interface Delivery {
  atMs: number
  send: (app: App) => void
}

const metadataOf = (aircraftType: string | null) => ({
  cid: 1,
  aircraftType,
  transponder: '',
  departure: null,
  arrival: null,
})

/** What the sources send of an aircraft, in the order it arrives. */
function deliveriesOf(aircraft: Aircraft): Delivery[] {
  const { callsign = CALLSIGN, names = [], reports = [], vnasDropsS } = aircraft
  const vatsim: Aircraft = { ...aircraft, source: 'vatsim' }
  const deliver = (atS: number, o: AircraftObservation, type: string | null): Delivery => ({
    atMs: atS * 1000 + RECEIVE_LAG_MS,
    send: (app) => app.store.getState().addObservation(callsign, o, metadataOf(type)),
  })
  let type = names.length > 0 ? null : (aircraft.type ?? 'R22')
  const deliveries = track(aircraft).map((s) => {
    type = s.type ?? type
    return deliver(s.t, observation(s, aircraft), type)
  })
  for (const { t, ft, kt = 0, eastM = 0 } of reports) {
    deliveries.push(deliver(t, observation({ t, ft, kt, eastM }, vatsim), null))
  }
  // A report from before the first sample brings its type and no position
  const stale = observation({ t: -1, ft: 0, kt: 0, eastM: 0 }, vatsim)
  for (const [atS, name] of names) deliveries.push(deliver(atS, stale, name))
  if (vnasDropsS !== undefined) {
    deliveries.push({ atMs: vnasDropsS * 1000, send: (app) => app.store.getState().dropSourceObservations('vnas') })
  }
  return deliveries.sort((a, b) => a.atMs - b.atMs)
}

/** Feed the aircraft's samples and draw them at 60 Hz until each one's tail after its last sample. */
async function fly(aircraft: Aircraft[]): Promise<{ app: App; frames: Map<string, Frame[]> }> {
  const app = await loadApp()
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(T0)
    const feeds = aircraft.map((a) => ({ deliveries: deliveriesOf(a), next: 0 }))
    const stage = terrainStage()
    const frames = new Map<string, Frame[]>(aircraft.map((a) => [a.callsign ?? CALLSIGN, []]))
    const endS = Math.max(...aircraft.map((a) => track(a)[track(a).length - 1].t + (a.tailS ?? TAIL_S)))
    for (let i = 0; i <= endS * FPS; i++) {
      const frameMs = i * FRAME_MS
      // One PC clock stamps every aircraft's samples
      const now = T0 + frameMs + clockOffsetMs(aircraft[0], frameMs)
      vi.setSystemTime(now)
      for (const feed of feeds) {
        const { deliveries } = feed
        while (feed.next < deliveries.length && deliveries[feed.next].atMs <= frameMs) deliveries[feed.next++].send(app)
      }
      sampleTerrain(app, stage, aircraft, i)
      runLoopFrame()
      for (const [callsign, list] of frames) {
        const frame = frameOf(app, callsign, now, frameMs)
        if (frame) list.push(frame)
      }
    }
    return { app, frames }
  } finally {
    vi.useRealTimers()
  }
}

const flyOne = async (aircraft: Aircraft) => (await fly([aircraft])).frames.get(CALLSIGN) ?? []

/** How long the replays are: over the longest flight one draws */
const LENGTH_MS = 120_000

/** Draw the buffered flight in replay over each stretch of scenario seconds in turn. */
function scrub(app: App, stretches: [number, number][]): Frame[][] {
  const snapshot = (timestamp: number) => ({
    timestamp,
    vatsimTimestamp: timestamp,
    aircraftStates: [],
    lastUpdateInterval: 15000,
  })
  app.useReplayStore.setState({
    playbackMode: 'replay',
    snapshots: [snapshot(T0), snapshot(T0 + LENGTH_MS)],
    currentIndex: 0,
    segmentProgress: 0,
  })
  return stretches.map(([fromS, toS]) => {
    const frames: Frame[] = []
    for (let i = fromS * FPS; i < toS * FPS; i++) {
      app.useReplayStore.setState({ segmentProgress: (i * FRAME_MS) / LENGTH_MS })
      runLoopFrame()
      const frame = frameOf(app, CALLSIGN, T0 + i * FRAME_MS, i * FRAME_MS)
      if (frame) frames.push(frame)
    }
    return frames
  })
}

/** Load an aircraft's samples as an imported replay and draw it over each stretch of scenario seconds in turn. */
function drawImported(app: App, aircraft: Aircraft, stretches: [number, number][]): Frame[][] {
  const observations = track(aircraft).map((s) => observation(s, aircraft))
  const metadata = metadataOf(aircraft.type ?? 'R22')
  const lastReceivedAt = observations[observations.length - 1].receivedAt
  app.store
    .getState()
    .loadImportedTimelines([{ callsign: CALLSIGN, observations, metadata, lastSource: 'vnas', lastReceivedAt }])
  app.useReplayStore.setState({
    playbackMode: 'imported',
    importedTimeRange: { start: T0, end: T0 + LENGTH_MS },
    segmentProgress: 0,
  })
  const stage = terrainStage()
  return stretches.map(([fromS, toS]) => {
    const frames: Frame[] = []
    for (let i = fromS * FPS; i < toS * FPS; i++) {
      app.useReplayStore.setState({ segmentProgress: (i * FRAME_MS) / LENGTH_MS })
      sampleTerrain(app, stage, [aircraft], i)
      runLoopFrame()
      const frame = frameOf(app, CALLSIGN, T0 + i * FRAME_MS, i * FRAME_MS)
      if (frame) frames.push(frame)
    }
    return frames
  })
}

const between = (frames: Frame[], fromS: number, toS: number) =>
  frames.filter((f) => f.ms >= fromS * 1000 && f.ms < toS * 1000)
const from = (frames: Frame[], fromS: number) => between(frames, fromS, Number.POSITIVE_INFINITY)

/** Every frame of a list (there are some) has this contact. */
function expectContact(frames: Frame[], inContact: boolean, what: string): void {
  expect(frames.length, what + ': frames').toBeGreaterThan(30)
  expect(frames.filter((f) => f.inContact !== inContact).slice(0, 1), what + ': frames with the other contact').toEqual(
    [],
  )
}

/** Every frame of a list (there are some) is drawn at a height over the terrain (ft). */
function expectDrawn(frames: Frame[], ft: number | ((f: Frame) => number), what: string): void {
  expect(frames.length, what + ': frames').toBeGreaterThan(30)
  const off = frames.filter(
    (f) => !(Math.abs(f.drawnFt - (typeof ft === 'number' ? ft : ft(f))) <= HEIGHT_TOLERANCE_FT),
  )
  expect(off.slice(0, 1), what + ': frames at another height').toEqual([])
}

/** The height over the terrain of a frame's reported height, its wheels or skids REST_FT below it */
const overRest = (f: Frame) => (f.ft ?? Number.NaN) - REST_FT

/** The frames contact changes on. */
const changes = (frames: Frame[]) => frames.slice(1).filter((f, i) => f.inContact !== frames[i].inContact)

/** The first frame out of contact, which only one change of contact leads to: up over the leaving height. */
function expectLeavesOnce(frames: Frame[], what: string): void {
  const changed = changes(frames)
  expect(changed.length, what + ': changes of contact').toBe(1)
  expect(changed[0].inContact, what).toBe(false)
  expect(changed[0].ft, what + ': height it leaves at').toBeGreaterThan(LEAVE_FT)
}

/**
 * No frame moves the drawn height more than the reported height moved plus the fastest part of a 1 s ease over
 * easeFt, whose smoothstep runs at 1.5 times its mean rate.
 */
function expectNoJump(frames: Frame[], easeFt: number): void {
  const allowed = (1.5 * easeFt * LONGEST_FRAME_MS) / EASE_MS + 0.01
  const jumps = frames.slice(1).filter((f, i) => {
    const reported = Math.abs((f.ft ?? 0) - (frames[i].ft ?? 0))
    return Math.abs(f.drawnFt - frames[i].drawnFt) > reported + allowed
  })
  expect(frames.length).toBeGreaterThan(30)
  expect(jumps.slice(0, 1), 'frames that jump').toEqual([])
}

const parked: Leg = { n: PARKED_S, ft: REST_FT }
/** Moving 1 ft: half a foot either side of ft from one sample to the next */
const bobbing = (ft: number) => (i: number) => ft + (i % 2 === 0 ? -0.5 : 0.5)
const CLIMB_S = 5
const climbTo40: Leg = { n: CLIMB_S, ft: (i) => REST_FT + (37 / CLIMB_S) * (i + 1) }
const HOVERS_S = PARKED_S + CLIMB_S
const hover40: Leg[] = [parked, climbTo40, { n: 20, ft: 40 }]
/** Down at 2 ft/s from 40 ft to a height, then standing there */
const DESCENT_FT_PER_S = 2
const descendTo = (ft: number): Leg => ({
  n: Math.ceil((40 - ft) / DESCENT_FT_PER_S),
  ft: (i) => Math.max(ft, 40 - DESCENT_FT_PER_S * (i + 1)),
})
const LANDED_S = (startS: number, ft: number) => startS + descendTo(ft).n - 1
/** 5 to 10 ft, moving 1 ft from one sample to the next */
const lowHover: Leg = { n: 20, ft: (i) => 7.5 + 2 * Math.sin(i / 3) + (i % 2 === 0 ? -0.5 : 0.5) }

// The scenarios run at the top level, where collection has no timeout (tests/setup/hookBudget.ts).
const h1 = await flyOne({ legs: [{ n: 1, ft: REST_FT }] })
const h2 = await flyOne({ legs: [{ n: 20, ft: REST_FT }] })
const h3 = await flyOne({ legs: [{ n: 20, ft: (i) => (i % 2 === 0 ? 3 : 3.4) }] })
const flight4 = await fly([{ legs: hover40 }])
const h4 = flight4.frames.get(CALLSIGN) ?? []
// Drawn before the next scenario loads another loop: parked and lifting to the 40 ft hover, back to the parked part and
// through the liftoff again, then back and straight to the hover
const REPLAY_PASS: [number, number] = [5, 25]
const [firstPass, secondPass, parkedAgain, hoverAgain] = scrub(flight4.app, [
  REPLAY_PASS,
  REPLAY_PASS,
  [5, 8],
  [20, 25],
])
// Restarted before a resting height is confirmed, then forward past every sample that confirms one and the liftoff
const [, beforeRest, pastUnread] = scrub(flight4.app, [
  [20, 21],
  [1, 3],
  [20, 25],
])
const h5 = await flyOne({ legs: hover40, altitudeErrorFt: 23 })
const h6 = await flyOne({ legs: hover40, altitudeErrorFt: -10 })
const h7 = await flyOne({ legs: [{ n: 15, ft: 40 }] })
const h8 = await flyOne({ legs: [parked, lowHover] })
const h9 = await flyOne({ legs: [parked, { n: 20, ft: (i) => (i % 2 === 0 ? 9 : 9.1) }] })
const h10 = await flyOne({ legs: [parked, { n: 20, ft: (i) => (i % 2 === 0 ? 4.85 : 5.15) }] })
const h11 = await flyOne({ legs: [{ n: 20, ft: bobbing(8) }] })
const h12 = await flyOne({ legs: [{ n: 20, ft: 8 }] })
const h13 = await flyOne({ legs: [parked, climbTo40, { n: 5, ft: 40 }, descendTo(REST_FT), { n: 12, ft: REST_FT }] })
const h14 = await flyOne({ legs: [{ n: 5, ft: 40 }, descendTo(REST_FT), { n: 12, ft: REST_FT }] })
const h15 = await flyOne({
  legs: [parked, { n: 10, ft: bobbing(8) }, { n: 3, ft: (i) => [3.4, 3.1, 3][i] }, { n: 12, ft: REST_FT }],
})
const SLOPE_FT = 4.2
const h16 = await flyOne({ legs: [parked, climbTo40, { n: 5, ft: 40 }, descendTo(SLOPE_FT), { n: 12, ft: SLOPE_FT }] })
const h17 = await flyOne({ legs: [{ n: 60, kt: 10, ft: bobbing(8) }] })
const h18 = await flyOne({ legs: [{ n: 20, kt: 12, ft: REST_FT }] })
const TAXI_S = 20
const h19 = await flyOne({
  legs: [
    { n: TAXI_S, kt: 10, ft: bobbing(8) },
    { n: 10, ft: bobbing(8) },
    { n: 3, ft: (i) => 6.5 - 1.5 * i },
    { n: 12, ft: REST_FT },
  ],
})
const uhel4 = await flyOne({ type: 'UHEL', legs: hover40 })
const flightUhel8 = await fly([{ type: 'UHEL', legs: [parked, lowHover] }])
const uhel8 = flightUhel8.frames.get(CALLSIGN) ?? []
const GYRO_LIFTS_S = PARKED_S + 6
const GYRO_LEVEL_S = GYRO_LIFTS_S + 10
const h21 = await flyOne({
  type: 'GYRO',
  legs: [
    parked,
    { n: 6, kt: 25, ft: REST_FT },
    { n: 10, kt: 25, ft: (i) => REST_FT + 4 * (i + 1) },
    { n: 10, kt: 20, ft: (i) => 43 - 4 * (i + 1) },
    { n: 12, kt: 20, ft: REST_FT },
  ],
})
const h22 = await flyOne({ type: 'UNKN', legs: [{ n: 15, ft: 40 }] })
const NAMED_S = HOVERS_S + 8
const h23 = await flyOne({
  type: 'UNKN',
  legs: [parked, climbTo40, { n: 8, ft: 40 }, { n: 12, ft: 40, type: 'R22' }],
})
const h24 = await flyOne({ source: 'vatsim', periodS: 15, altitudeErrorFt: 25, legs: [{ n: 4, ft: 0 }] })
const fixedStanding = await flyOne({ type: 'B738', legs: [{ n: 15, ft: 8.1 }] })
const fixedHigh = await flyOne({ type: 'B738', legs: [{ n: 15, ft: 40 }] })
const pair = (
  await fly([
    { callsign: 'STAND1', legs: [{ n: 25, ft: REST_FT }] },
    { callsign: 'HOVER1', legs: [{ n: 25, ft: 40 }] },
  ])
).frames

const SILENCE_S = 300
const oneSample: Leg = { n: 1, ft: REST_FT }
/** After one parked sample and a silence, up to 40 ft in 5 s */
const lateClimb: Leg = { ...climbTo40, afterS: SILENCE_S }
const nearNine = (i: number) => (i % 2 === 0 ? 9 : 9.1)
const lateHover: Leg = { n: 20, ft: nearNine, afterS: SILENCE_S }
const g1 = await flyOne({ legs: [oneSample, lateHover] })
const G2_LANDED_S = SILENCE_S + 19 + 3
const flightG2 = await fly([
  { legs: [oneSample, lateHover, { n: 2, ft: (i) => 7 - 2 * i }, { n: 12, ft: REST_FT }, { n: 6, ft: bobbing(8) }] },
])
const g2 = flightG2.frames.get(CALLSIGN) ?? []
const G3_LANDED_S = LANDED_S(SILENCE_S + CLIMB_S, SLOPE_FT)
const g3 = await flyOne({ legs: [oneSample, lateClimb, descendTo(SLOPE_FT), { n: 12, ft: SLOPE_FT }] })
const g4 = await flyOne({ legs: [oneSample, lateClimb, descendTo(12), { n: 20, ft: 12 }] })
const G4_STEADY_S = LANDED_S(SILENCE_S + CLIMB_S, 12)
const g5 = await flyOne({
  legs: [{ n: 5, ft: 40 }, descendTo(9), { n: 6, ft: 9 }, { n: 4, ft: (i) => 7.5 - 1.5 * i }, { n: 12, ft: REST_FT }],
})
const g6 = await flyOne({
  legs: [
    { n: 1, ft: 10 },
    { n: 41, ft: 15.5 },
  ],
})
const g7 = await flyOne({
  type: 'GYRO',
  legs: [oneSample, { n: 4, kt: 25, ft: REST_FT }, { n: 10, kt: 25, ft: (i) => REST_FT + 4 * (i + 1) }],
})
const SILENT_TAIL_S = 15
/** First seen at 40 ft, a landing whose last n samples stand, then silence */
const silentLanding = (n: number): Aircraft => ({
  tailS: SILENT_TAIL_S,
  legs: [{ n: 5, ft: 40 }, descendTo(REST_FT), ...(n > 1 ? [{ n: n - 1, ft: REST_FT }] : [])],
})
const s1 = await flyOne(silentLanding(1))
const s2 = await flyOne(silentLanding(3))
const s3 = await flyOne({ tailS: SILENT_TAIL_S, legs: [...hover40.slice(0, 2), { n: 5, ft: 40 }, descendTo(SLOPE_FT)] })
const s4 = await flyOne({ legs: [parked, { n: 10, ft: bobbing(9) }, { n: 10, ft: bobbing(9), afterS: 4 }] })
/** Up a ridge from 250 to 700 m over the field, 3 km long */
const ridge = (eastM: number) => TERRAIN_M + 250 + 450 * Math.min(1, Math.max(0, (eastM - 400) / 3000))
const overRidge = (ft: number): Aircraft => ({ ground: ridge, legs: [{ n: 90, kt: 80, ft }] })
const d1 = await flyOne(overRidge(90))
const d2 = await flyOne(overRidge(280))
const imported: Aircraft = { legs: [...hover40, descendTo(REST_FT), { n: 8, ft: REST_FT }] }
const IMPORT_SEEKS: [number, number][] = [
  [25, 27],
  [3, 6],
  [9, 13],
  [55, 58],
  [5, 7],
  [30, 33],
]
const afterLive = drawImported((await fly([{ type: 'C172', legs: [{ n: 15, ft: 5 }] }])).app, imported, IMPORT_SEEKS)
const alone = drawImported(await loadApp(), imported, IMPORT_SEEKS)
const f1 = await flyOne({
  type: 'H60',
  legs: [parked, { n: 10, ft: bobbing(8) }, { n: 10, ft: bobbing(8), type: 'H47' }],
})
const f2 = await flyOne({
  type: 'H60',
  legs: [
    parked,
    { n: 3, ft: REST_FT, type: 'H47' },
    { n: 5, ft: (i) => REST_FT + 1.5 * (i + 1) },
    { n: 8, ft: bobbing(10) },
  ],
})
const GAP_S = 20
const liftAfterGap = (type: string, ft: number): Aircraft => ({
  type,
  legs: [
    { n: PARKED_S, ft },
    { n: 1, ft: 12, afterS: GAP_S },
    { n: 5, ft: bobbing(12) },
  ],
})
const p1 = await flyOne(liftAfterGap('GYRO', 6))
const p2 = await flyOne(liftAfterGap('R22', 8))
const P3_STILL_S = PARKED_S + 6
const p3 = await flyOne({
  legs: [parked, { n: 7, ft: 9 }, { n: 1, ft: 12, afterS: GAP_S }, { n: 5, ft: bobbing(12) }],
})
const FADE_ERROR_FT = 20
const FADE_CLIMB_FT_PER_S = 8
const fade = await flyOne({
  altitudeErrorFt: FADE_ERROR_FT,
  legs: [parked, climbTo40, { n: 38, ft: (i) => 40 + FADE_CLIMB_FT_PER_S * (i + 1) }],
})
const fromFixedWing = await flyOne({
  type: 'B738',
  legs: [
    { n: PARKED_S, ft: 8.1 },
    { n: 15, ft: bobbing(8), type: 'R22' },
  ],
})

/** A VATSIM report every 15 s, showing the aircraft standing at one height where it is first seen */
const vatsimEvery15 = (fromS: number, toS: number, ft: number): Report[] =>
  Array.from({ length: Math.floor((toS - fromS) / 15) + 1 }, (_, i) => ({ t: fromS + 15 * i, ft }))

// Silence, and the sample that ends it
const l1 = await flyOne({
  startS: 1,
  // The 9 ft hover, still through the tail, ends under 30 s long
  tailS: 15,
  reports: vatsimEvery15(0, 45, REST_FT),
  legs: [oneSample, { n: 12, ft: 9, afterS: 59 }],
})
const L_REPORTS = vatsimEvery15(5.5, 65.5, REST_FT)
const parkedThen = (silenceS: number, ft: number): Aircraft => ({
  reports: L_REPORTS.filter((r) => r.t < PARKED_S + silenceS - 1),
  legs: [parked, { n: 8, ft, afterS: silenceS }],
})
const l2: [number, Frame[]][] = []
for (const silenceS of [5, 20, 60]) l2.push([silenceS, await flyOne(parkedThen(silenceS, 3.3))])
const l3In = await flyOne(parkedThen(60, 4.4))
const l3Low = await flyOne(parkedThen(60, 4.6))
const l3High = await flyOne(parkedThen(60, 9))
/** First seen at 40 ft, down onto the ground, one sample there, silence, then more samples */
const landThen = (silenceS: number, leg: Leg): Aircraft => ({
  legs: [{ n: 5, ft: 40 }, descendTo(REST_FT), { ...leg, afterS: silenceS }],
})
const flightL4 = await fly([landThen(25, { n: 12, ft: 3.3 })])
const l4: [number, Frame[]][] = [[25, flightL4.frames.get(CALLSIGN) ?? []]]
const SILENT_LANDED_S = LANDED_S(5, REST_FT)
// Into the silence, before the landing, past the end, and into the silence's first seconds
const scrubL4 = scrub(flightL4.app, [
  [0, 63],
  [35, 40],
  [12, 15],
  [55, 60],
  [26, 27],
])
l4.push([100, await flyOne(landThen(100, { n: 12, ft: 3.3 }))])
const l5 = await flyOne(landThen(25, { n: 12, ft: bobbing(9) }))
/** One parked sample, up to a steady 12 ft for 3 samples, silence, then steady at another height */
const L_STEADY_S = 3
const steadyTwelveThen = (silenceS: number, ft: number, n: number): Aircraft => ({
  reports: vatsimEvery15(10.5, silenceS, 12),
  legs: [oneSample, { n: 2, ft: (i) => 6 + 3 * i }, { n: 3, ft: 12 }, { n, ft, afterS: silenceS }],
})
const l6 = await flyOne(steadyTwelveThen(20, 12.1, 3))
const l7 = await flyOne(steadyTwelveThen(40, 12.4, 8))
const l8 = await flyOne(steadyTwelveThen(40, 13, 8))
const STILL_NINE: Leg = { n: 7, ft: 9 }
const STILL_NINE_S = PARKED_S + STILL_NINE.n - 1
const stillNineThen = (ft: number): Aircraft => ({
  reports: vatsimEvery15(20.5, 65.5, 9),
  legs: [parked, STILL_NINE, { n: 8, ft, afterS: 60 }],
})
const flightL9 = await fly([stillNineThen(9.1)])
const l9: [number, Frame[]][] = [[9.1, flightL9.frames.get(CALLSIGN) ?? []]]
const scrubL9 = scrub(flightL9.app, [
  [0, 88],
  [50, 55],
  [3, 6],
  [82, 86],
  [20, 25],
])
l9.push([10, await flyOne(stillNineThen(10))])
const l10 = await flyOne(stillNineThen(REST_FT))
const l11 = await flyOne({
  reports: vatsimEvery15(10.5, 55.5, 40),
  legs: [
    { n: 8, ft: 40 },
    { n: 8, ft: bobbing(40), afterS: 60 },
  ],
})
const l12 = await flyOne({ tailS: 55, reports: vatsimEvery15(5.5, 50.5, 40), legs: [{ n: 1, ft: 40 }] })
const l13 = await flyOne({
  legs: [...hover40.slice(0, 2), { n: 5, ft: 40 }, descendTo(SLOPE_FT), { n: 8, ft: 4.3, afterS: 40 }],
})
const L14_FIRST_NINE_S = 5 + 15
const L14_BACK_S = L14_FIRST_NINE_S + 8
const l14 = await flyOne({
  legs: [
    { n: 5, ft: 40 },
    { n: 15, ft: (i) => 40 - 2 * (i + 1) },
    { n: 2, ft: 9 },
    { n: 10, ft: bobbing(9.3), afterS: 7 },
  ],
})

// A landing that still moves on its last sample, then silence
const RUN_ON_KT = 5
const runOnTo = (ft: number): Leg => ({ ...descendTo(ft), kt: RUN_ON_KT })
const runOnLanding: Leg[] = [{ n: 5, kt: RUN_ON_KT, ft: 40 }, runOnTo(REST_FT)]
const flightN1 = await fly([{ tailS: 55, legs: runOnLanding }])
const n1 = flightN1.frames.get(CALLSIGN) ?? []
const scrubN1 = scrub(flightN1.app, [
  [0, 75],
  [40, 44],
  [12, 15],
  [26, 27],
])
/** After a silence one sample where it stands, then moving off */
const movesOff = (silenceS: number, ft: number): Leg[] => [
  { n: 1, ft, afterS: silenceS },
  { n: 7, ft, kt: RUN_ON_KT },
]
const n2 = await flyOne({ legs: [...runOnLanding, ...movesOff(60, 3.1)] })
const upTo40: Leg[] = [parked, climbTo40, { n: 5, ft: 40 }]
const n3 = await flyOne({ legs: [...upTo40, runOnTo(SLOPE_FT), ...movesOff(40, 4.3)] })
const n4 = await flyOne({ tailS: 20, legs: [...upTo40, runOnTo(REST_FT)] })
/** Up at half a foot a second to 9 ft, then hovering there */
const slowLift: Leg[] = [
  { n: 12, ft: (i) => REST_FT + 0.5 * (i + 1), afterS: 25 },
  { n: 12, ft: bobbing(9) },
]
const l15 = await flyOne({ legs: [...runOnLanding, ...slowLift] })
const N7_KT = 20
const N7_GAP_S = 6
const rollsOut = (ft: number): Aircraft => ({
  legs: [
    { n: 5, kt: N7_KT, ft: 40 },
    { ...descendTo(REST_FT), kt: N7_KT },
    { n: 1, ft, kt: 10 / N7_GAP_S / MPS_PER_KT, afterS: N7_GAP_S },
    { n: 7, ft },
  ],
})
const n7: [number, Frame[]][] = []
for (const ft of [REST_FT, 3.3]) n7.push([ft, await flyOne(rollsOut(ft))])
const N5_GAP_S = 8
const N5_LAST_S = 9
const n5 = await flyOne({
  legs: [
    { n: N5_LAST_S + 1, kt: 10, ft: bobbing(8) },
    { n: 15, kt: 10, ft: bobbing(8), afterS: N5_GAP_S },
  ],
})
const N6_LAST_S = PARKED_S + 9
const n6 = await flyOne({
  legs: [parked, { n: 10, kt: 10, ft: bobbing(8) }, { n: 10, kt: 10, ft: bobbing(8), afterS: 2 }],
})

// A low hover that goes on after a few seconds without samples
const n8 = await flyOne({
  legs: [
    { n: 10, kt: 10, ft: bobbing(8) },
    { n: 1, kt: 15 / 6 / MPS_PER_KT, ft: 8.5, afterS: 6 },
    { n: 30, ft: bobbing(8) },
  ],
})
const n9 = await flyOne({
  legs: [
    { n: 10, ft: bobbing(8) },
    { n: 30, ft: bobbing(8), afterS: 6 },
  ],
})
const twoFootHover = (i: number) => 4.4 + (i % 2)
const n10 = await flyOne({
  legs: [parked, { n: 11, kt: 4, ft: twoFootHover }, { n: 1, ft: 5.4, afterS: 6 }, { n: 30, ft: twoFootHover }],
})
const n11 = await flyOne({
  legs: [
    { n: 10, ft: bobbing(8) },
    { n: 1, kt: 100 / 12 / MPS_PER_KT, ft: 8.5, afterS: 12 },
    { n: 15, kt: 10, ft: bobbing(8) },
  ],
})
const n12 = await flyOne({
  legs: [
    { n: 10, ft: bobbing(8) },
    { n: 1, ft: 8.4, afterS: 4 },
    { n: 1, ft: 8.5 },
    { n: 30, ft: bobbing(8) },
  ],
})
const N13_BACK_S = 3
const n13 = await flyOne({
  legs: [
    { n: 1, ft: REST_FT },
    { n: 1, kt: 30 / N13_BACK_S / MPS_PER_KT, ft: 4.2, afterS: N13_BACK_S },
    { n: 20, kt: 5, ft: (i) => (i % 2 === 0 ? 4 : 4.4) },
  ],
})

// Height moving with no speed, under 16 ft
const V1_DESCENDS_S = HOVERS_S + 5
const V1_TWELVE_S = LANDED_S(V1_DESCENDS_S, 12)
const v1 = await flyOne({
  legs: [...upTo40, descendTo(12), { n: 3, ft: (i) => 8 - 2 * i, afterS: 2 }, { n: 12, ft: REST_FT }],
})
const V2_FROM_S = 40
const V2_TOP_FT = 14
const v2 = await flyOne({
  startS: V2_FROM_S,
  reports: vatsimEvery15(5, 35, REST_FT),
  legs: [
    { n: V2_TOP_FT - REST_FT + 1, ft: (i) => REST_FT + i },
    { n: 12, ft: V2_TOP_FT },
  ],
})
const v3 = await flyOne({
  legs: [
    { n: 10, kt: 60, ft: 90 },
    { n: 3, kt: 60, ft: (i) => 90 - 8 * (i + 1) },
    { n: 5, kt: 60, ft: (i) => 58 - 8 * i, afterS: 2 },
  ],
})
const V4_TWELVE_S = LANDED_S(5, 12)
const v4 = await flyOne({
  legs: [{ n: 5, ft: 40 }, descendTo(12), { n: 3, ft: (i) => 8 - 2 * i, afterS: 7 }, { n: 12, ft: REST_FT }],
})

// Display time moved
const BACK_1S = { fromS: 20, toS: Number.POSITIVE_INFINITY, byS: -1 }
const m1One = await flyOne({ clockStep: BACK_1S, tailS: 30, legs: [oneSample] })
const m1Parked = await flyOne({ clockStep: BACK_1S, legs: [{ n: 30, ft: REST_FT }] })
const m1Hover = await flyOne({ clockStep: BACK_1S, legs: [parked, { n: 20, ft: bobbing(9) }] })
// Over the age the store keeps a sample for, so the parked ones are gone
const M3_S = 6 * 60
const m3 = await flyOne({
  clockStep: { ...BACK_1S, fromS: M3_S },
  legs: [parked, climbTo40, { n: M3_S, ft: bobbing(40) }],
})
const M5_NAMED_S = PARKED_S + 3
const m5 = await flyOne({
  type: 'B738',
  clockStep: { fromS: M5_NAMED_S, toS: Number.POSITIVE_INFINITY, byS: -3600 },
  legs: [
    { n: PARKED_S, ft: 8.1 },
    { n: 3, ft: REST_FT, type: 'R22' },
    { n: 12, ft: REST_FT },
  ],
})

const M6_LIFTS_S = M5_NAMED_S + 10
const m6 = await flyOne({
  type: 'H60',
  clockStep: { fromS: M5_NAMED_S, toS: Number.POSITIVE_INFINITY, byS: -3600 },
  legs: [
    { n: PARKED_S, ft: REST_FT },
    { n: 3, ft: REST_FT, type: 'H47' },
    { n: 10, ft: REST_FT },
    { n: 60, ft: 9 },
  ],
})

// Timelines loaded over an open import
const FIRST_IMPORT: [number, number][] = [[5, 12]]
const importedOver = async (first: Aircraft, second: Aircraft, stretch: [number, number]): Promise<Frame[]> => {
  const app = await loadApp()
  drawImported(app, first, FIRST_IMPORT)
  return drawImported(app, second, [stretch])[0]
}
const standingImport: Aircraft = { legs: [{ n: 20, ft: REST_FT }] }
const LATER_S = 30
const LATER: [number, number] = [LATER_S, LATER_S + 12]
const higherImport: Aircraft = { legs: [{ n: 20, ft: 6 }] }
const i1 = await importedOver(standingImport, { ...higherImport, startS: LATER_S }, LATER)
const i2 = await importedOver(
  { type: 'C172', legs: [{ n: 20, ft: 5 }] },
  { startS: LATER_S, legs: [{ n: 20, ft: 40 }] },
  LATER,
)
const i3 = await importedOver(standingImport, higherImport, [0, 12])
const [i3Alone] = drawImported(await loadApp(), higherImport, [[0, 12]])

// Type changes
const JET_STANDS_S = 5
const jetParked: Leg = { n: PARKED_S, ft: 8.1 }
const T1_LEVEL_S = PARKED_S + 6
const climbsRenamed: Aircraft = {
  type: 'B738',
  legs: [jetParked, { n: 6, ft: (i) => 5 + i, type: 'R22' }, { n: 12, ft: 8 }],
}
const t1 = await flyOne(climbsRenamed)
// The type comes on the frame at 10.08 s
const t1Back = await flyOne({ ...climbsRenamed, clockStep: { fromS: 10.09, toS: 10.14, byS: -0.05 } })
const t2 = await flyOne({ type: 'B738', legs: [jetParked, { n: 12, ft: REST_FT, type: 'R22' }] })
const RENAMED_S = PARKED_S + 9
const jetToHelicopter: [number, string][] = [
  [0, 'B738'],
  [RENAMED_S, 'H60'],
]
const t4 = await flyOne({ names: jetToHelicopter, tailS: 20, legs: [jetParked] })
const T5_LIFTS_S = PARKED_S + 19
const t5 = await flyOne({ names: jetToHelicopter, legs: [jetParked, { n: 8, ft: bobbing(14), afterS: 20 }] })
const T6_STEADY_S = 69
const t6 = await flyOne({
  names: [
    [0, 'B738'],
    [54, 'R22'],
  ],
  legs: [
    { n: PARKED_S, ft: 0.2 },
    { n: 45, ft: 3, afterS: T6_STEADY_S - PARKED_S + 1 },
  ],
})
/** The same with the jet still moving on its last sample, so no height is drawn when it is named */
const t6Moving = await flyOne({
  names: [
    [0, 'B738'],
    [54, 'R22'],
  ],
  legs: [
    { n: PARKED_S, kt: 5, ft: 0.2 },
    { n: 45, ft: 3, afterS: T6_STEADY_S - PARKED_S + 1 },
  ],
})
const TALLER_FT = 8
const t7 = await flyOne({ legs: [parked, { n: 50, ft: TALLER_FT, type: 'H60' }] })
const t8 = await flyOne({
  tailS: 50,
  reports: vatsimEvery15(15.5, 60.5, TALLER_FT),
  legs: [parked, { n: 1, ft: TALLER_FT, type: 'H60' }],
})
const helicopterToOther: [number, string][] = [
  [0, 'H60'],
  [RENAMED_S, 'H47'],
]
const t9 = await flyOne({ names: helicopterToOther, legs: [parked, { n: 10, ft: 9, afterS: 20 }] })
const t11 = await flyOne({
  names: [
    [0, 'H60'],
    [STILL_NINE_S + 10, 'H47'],
  ],
  tailS: 40,
  reports: vatsimEvery15(20.5, 50.5, 9),
  legs: [parked, STILL_NINE],
})
const t13 = await flyOne({
  names: [
    [0, 'UNKN'],
    [RENAMED_S, 'R22'],
  ],
  tailS: 20,
  legs: [parked],
})
const t14 = await flyOne({ legs: [parked, { n: 10, ft: REST_FT, type: 'C172' }] })
const T15_LEVEL_S = LANDED_S(5, REST_FT) + 20 + 12
const t15 = await flyOne({
  names: [
    [0, 'H60'],
    [33, 'H47'],
  ],
  legs: [{ n: 5, ft: 40 }, descendTo(REST_FT), { n: 1, ft: REST_FT, afterS: 20 }, { n: 50, ft: 10, afterS: 12 }],
})

// vNAS stale while VATSIM lists the aircraft
const W_AWAY_S = 47
const awayReports: Report[] = [
  ...vatsimEvery15(17, 32, 9),
  { t: W_AWAY_S, eastM: 1500, kt: 60, ft: 300 },
  { t: W_AWAY_S + 15, eastM: 1963, kt: 60, ft: 300 },
]
const w1 = await flyOne({ tailS: 50, reports: awayReports, legs: [parked, STILL_NINE] })
const W2_DROPS_S = 30
const w2 = await flyOne({
  tailS: 15,
  vnasDropsS: W2_DROPS_S,
  reports: vatsimEvery15(15.5, 45.5, 9),
  legs: [parked, { n: 20, ft: bobbing(9) }],
})
const W3_BACK_S = STILL_NINE_S + 49
const w3 = await flyOne({
  tailS: 25,
  reports: awayReports,
  legs: [parked, STILL_NINE, { n: 1, kt: 60, ft: 9, afterS: 49 }, { n: 20, ft: bobbing(9) }],
})

const nearReports = (last: Report): Report[] => [...vatsimEvery15(17, 32, 9), last]
const w1Away = await flyOne({
  tailS: 45,
  reports: nearReports({ t: W_AWAY_S, eastM: 200, ft: 9 }),
  legs: [parked, STILL_NINE],
})
const w1Moving = await flyOne({
  tailS: 45,
  reports: nearReports({ t: W_AWAY_S, eastM: 20, kt: 10, ft: 9 }),
  legs: [parked, STILL_NINE],
})
const W4_HIGH_S = 40.5
const w4 = await fly([
  {
    tailS: 50,
    reports: [...vatsimEvery15(10.5, 25.5, 40), ...vatsimEvery15(W4_HIGH_S, 55.5, 800)],
    legs: [{ n: 8, ft: 40 }],
  },
])
const w4Live = w4.frames.get(CALLSIGN) ?? []
const [w4Replayed] = scrub(w4.app, [[2, 57]])
const w5 = await flyOne({
  tailS: 60,
  reports: vatsimEvery15(20.5, 125.5, 9),
  legs: [parked, STILL_NINE, { n: 1, ft: 9.1, afterS: 60 }],
})
const W6_LIFTED_S = PARKED_S + 19
const w6 = await flyOne({
  tailS: 60,
  reports: [{ t: 15.5, ft: REST_FT }, ...vatsimEvery15(35.5, 80.5, 9)],
  legs: [parked, { n: 2, ft: 9, afterS: 20 }],
})
const CUT_S = PARKED_S + 9
const climbTo60: Leg = { n: 10, ft: (i) => REST_FT + 5.7 * (i + 1) }
/** Samples stop at 60 ft in a climb that ends at the height VATSIM reports */
const climbCutOff = (ft: number): Aircraft => ({
  tailS: 60,
  reports: vatsimEvery15(CUT_S + 3, CUT_S + 63, ft),
  legs: [parked, climbTo60],
})
const W7_FT = 150
const w7 = await flyOne(climbCutOff(W7_FT))
const w8 = await flyOne(climbCutOff(60))
const w9 = await flyOne({ tailS: 60, reports: vatsimEvery15(10, 70, REST_FT), legs: [{ n: 8, ft: 40 }] })
const w10 = await flyOne({ tailS: 60, reports: vatsimEvery15(12, 72, REST_FT + 18.4), legs: [parked] })
const w11 = await flyOne({
  tailS: 60,
  reports: vatsimEvery15(22, 82, 8.5).map((report) => ({ ...report, eastM: 60 })),
  legs: [parked, { n: 10, kt: 10, ft: bobbing(8) }],
})

// Terrain samples that arrive late, over a reported altitude 23 ft too high
const slope = (eastM: number) => TERRAIN_M + 250 + 0.15 * eastM
const late = (lagMs: number, ground: (eastM: number) => number): Aircraft => ({
  ground,
  terrainLagMs: lagMs,
  altitudeErrorFt: 23,
  legs: [{ n: 25, kt: 80, ft: 90 }],
})
const TERRAIN_LAGS_MS = [300, 900, 2000]
const k1: [number, Frame[]][] = []
const k2: [number, Frame[]][] = []
for (const lagMs of TERRAIN_LAGS_MS) {
  k1.push([lagMs, await flyOne(late(lagMs, flat))])
  k2.push([lagMs, await flyOne(late(lagMs, slope))])
}
// Samples stop for 5 s in a flight over a slope
const DROPOUT_FROM_S = 9
const DROPOUT_S = 5
const slopeDown = (eastM: number) => TERRAIN_M + 250 - 0.15 * eastM
const overDropout = (lagMs: number, ground: (eastM: number) => number, ft: number): Aircraft => ({
  ground,
  terrainLagMs: lagMs,
  altitudeErrorFt: 23,
  legs: [
    { n: DROPOUT_FROM_S + 1, kt: 60, ft },
    { n: 12, kt: 60, ft, afterS: DROPOUT_S },
  ],
})
const k5: [string, number, (eastM: number) => number, Frame[]][] = []
const k7: typeof k5 = []
for (const lagMs of [300, 900]) {
  k5.push(['up', lagMs, slope, await flyOne(overDropout(lagMs, slope, 90))])
  k5.push(['down', lagMs, slopeDown, await flyOne(overDropout(lagMs, slopeDown, 90))])
  k7.push(['up', lagMs, slope, await flyOne(overDropout(lagMs, slope, 40))])
  k7.push(['down', lagMs, slopeDown, await flyOne(overDropout(lagMs, slopeDown, 40))])
}
// Known from VATSIM alone, then vNAS samples while no terrain is sampled for 5 s
const K6_VNAS_S = 40
const K6_KT = 80
const K6_ERROR_FT = 23
const alongAt = (t: number) => t * K6_KT * MPS_PER_KT
const K6_OUT_S: [number, number] = [K6_VNAS_S, K6_VNAS_S + 5]
const k6 = await flyOne({
  names: [[0, 'R22']],
  startS: K6_VNAS_S,
  startEastM: alongAt(K6_VNAS_S - 1),
  reports: [0, 15, 30].map((t) => ({ t, eastM: alongAt(t), kt: K6_KT, ft: 90 })),
  ground: slope,
  altitudeErrorFt: K6_ERROR_FT,
  terrainOutS: K6_OUT_S,
  legs: [{ n: 20, kt: K6_KT, ft: 90 }],
})
// Samples stop for 6 s in a flight over a slope that slows to half its speed in them
const K8_BACK_S = 11 + 6
const tenPercentUp = (eastM: number) => TERRAIN_M + 250 + 0.1 * eastM
const tenPercentDown = (eastM: number) => TERRAIN_M + 250 - 0.1 * eastM
const slowsInDropout = (lagMs: number, ground: (eastM: number) => number): Aircraft => ({
  ground,
  terrainLagMs: lagMs,
  legs: [
    { n: 12, kt: 80, ft: 40 },
    { n: 1, kt: 52, ft: 40, afterS: 6 },
    { n: 12, kt: 40, ft: 40 },
  ],
})
const k8: [string, number, number, (eastM: number) => number, Frame[]][] = []
for (const [lagMs, mostFt] of [
  [300, 3.5],
  [900, 8],
]) {
  k8.push(['up', lagMs, mostFt, tenPercentUp, await flyOne(slowsInDropout(lagMs, tenPercentUp))])
  k8.push(['down', lagMs, mostFt, tenPercentDown, await flyOne(slowsInDropout(lagMs, tenPercentDown))])
}
const k3 = await flyOne({ ...late(900, flat), legs: [parked, { n: 20, kt: 10, ft: bobbing(8) }] })
const samplerStops = (ft: number): Aircraft => ({ ...overRidge(ft), terrainOutS: [30, 35] })
const k4Low = await flyOne(samplerStops(90))
const k4High = await flyOne(samplerStops(280))

describe('parked', () => {
  it('H1: one sample and then silence is on the ground from the first frame', () => {
    expectContact(h1, true, 'throughout')
    expectDrawn(h1, 0, 'throughout')
  })

  it('H2: 20 samples at one height never change contact or height', () => {
    expectContact(h2, true, 'throughout')
    expectDrawn(h2, 0, 'throughout')
  })

  it('H3: a height alternating between 3.0 and 3.4 ft stays in contact', () => {
    expectContact(h3, true, 'throughout')
    expectDrawn(h3, 0, 'throughout')
  })
})

describe('hovering', () => {
  it('H4: a climb from the stand leaves contact once and the 40 ft hover is drawn at 37 ft', () => {
    expectLeavesOnce(h4, 'the climb')
    expectDrawn(from(h4, HOVERS_S + 1), 37, 'the hover')
  })

  it.each([
    ['H5', '23 ft too high', h5],
    ['H6', '10 ft too low', h6],
  ])('%s: a reported altitude %s does not move the drawn height', (_row, _what, frames) => {
    expectLeavesOnce(frames, 'the climb')
    expectDrawn(from(frames, HOVERS_S + 1), 37, 'the hover')
    const off = frames.filter((f, i) => Math.abs(f.drawnFt - h4[i].drawnFt) > 0.05)
    expect(off.slice(0, 1), "frames off the true altitude's").toEqual([])
  })

  it('H7: first seen at 40 ft is out of contact and at 40 ft from the first frame', () => {
    expectContact(h7, false, 'throughout')
    expectDrawn(h7, 40, 'throughout')
  })

  it('H8: a 5 to 10 ft hover after parking leaves contact once and follows the height', () => {
    expectLeavesOnce(h8, 'the liftoff')
    expectDrawn(from(h8, PARKED_S + 2), overRest, 'the hover')
    expectNoJump(h8, 8)
  })

  it('H9: a hover steady to 0.1 ft at 9 ft after parking stays out of contact', () => {
    expectLeavesOnce(h9, 'the liftoff')
    expectDrawn(from(h9, PARKED_S + 2), overRest, 'the hover')
  })

  it('H10: a hover at 2 ft skid height after parking stays out of contact', () => {
    expectLeavesOnce(h10, 'the liftoff')
    expectDrawn(from(h10, PARKED_S + 2), overRest, 'the hover')
  })

  it('H11: first seen hovering at 8 ft leaves the ground within 5 s, eases up and stays out', () => {
    expect(h11[0].inContact).toBe(true)
    expect(Math.abs(h11[0].drawnFt)).toBeLessThanOrEqual(HEIGHT_TOLERANCE_FT)
    const changed = changes(h11)
    expect(changed.length).toBe(1)
    expect(changed[0].ms).toBeLessThanOrEqual(5000)
    expectDrawn(
      h11.filter((f) => f.ms > changed[0].ms + EASE_MS),
      (f) => f.ft ?? Number.NaN,
      'after the ease',
    )
    expectNoJump(h11, 9)
  })

  it('H12: first seen at a perfectly steady 8 ft is taken as parked', () => {
    expectContact(h12, true, 'throughout')
    expectDrawn(h12, 0, 'throughout')
  })
})

describe('landing', () => {
  it('H13: a vertical landing enters contact once, below half a foot over its resting height', () => {
    const changed = changes(h13)
    expect(changed.map((f) => f.inContact)).toEqual([false, true])
    expect(changed[1].ft).toBeLessThan(ENTER_FT)
    expectDrawn(
      h13.filter((f) => f.ms > changed[1].ms + EASE_MS),
      0,
      'landed',
    )
    expectNoJump(h13, 13)
  })

  it('H14: a vertical landing first seen in the air enters contact within 6 s of the last height change', () => {
    const changed = changes(h14)
    expect(changed.map((f) => f.inContact)).toEqual([true])
    expect(changed[0].ms).toBeLessThanOrEqual((LANDED_S(5, REST_FT) + 6) * 1000)
    expectDrawn(
      h14.filter((f) => f.ms > changed[0].ms + EASE_MS),
      0,
      'landed',
    )
    expectNoJump(h14, REST_FT)
  })

  it('H15: a skid landing that settles enters contact once and never leaves', () => {
    expect(changes(h15).map((f) => f.inContact)).toEqual([false, true])
  })

  it('H16: a landing on a slope, 1.2 ft over the resting height, is in contact within 6 s', () => {
    const changed = changes(h16)
    expect(changed.map((f) => f.inContact)).toEqual([false, true])
    const landedS = LANDED_S(HOVERS_S + 5, SLOPE_FT)
    expect(changed[1].ms).toBeLessThanOrEqual((landedS + 6) * 1000)
    expectDrawn(
      h16.filter((f) => f.ms > changed[1].ms + EASE_MS),
      0,
      'landed',
    )
  })
})

describe('taxiing', () => {
  it('H17: a hover taxi at 8 ft and 10 kt is out of contact for its 60 s', () => {
    expectContact(h17, false, 'throughout')
    expectDrawn(h17, (f) => f.ft ?? Number.NaN, 'throughout')
  })

  it('H18: a wheeled taxi first seen moving is in contact within 6 s and stays in', () => {
    expect(changes(h18).length).toBeLessThanOrEqual(1)
    expectContact(from(h18, 6), true, 'from 6 s')
    expectDrawn(from(h18, 7), 0, 'from 7 s')
  })

  it('H19: a hover taxi that slows to a hover is out until it lands, and enters contact once', () => {
    expectContact(between(h19, 0, TAXI_S + 10), false, 'before the landing')
    expect(changes(h19).map((f) => f.inContact)).toEqual([true])
  })
})

describe('other types', () => {
  it('H20: a UHEL is drawn as the listed types, in a 40 ft and in a low hover', () => {
    expectLeavesOnce(uhel4, 'the climb')
    expectDrawn(from(uhel4, HOVERS_S + 1), 37, 'the 40 ft hover')
    expectLeavesOnce(uhel8, 'the liftoff')
    expectDrawn(from(uhel8, PARKED_S + 2), overRest, 'the low hover')
  })

  it('H21: a GYRO leaves contact at its liftoff and enters it at its landing, with no hold', () => {
    const changed = changes(h21)
    expect(changed.map((f) => f.inContact)).toEqual([false, true])
    expect(changed[0].ft).toBeGreaterThan(LEAVE_FT)
    expect(changed[0].ms).toBeLessThan((GYRO_LIFTS_S + 1) * 1000)
    expect(changed[1].ft).toBeLessThan(ENTER_FT)
    expect(changed[1].ms).toBeGreaterThan(GYRO_LEVEL_S * 1000)
  })

  it('H22: an aircraft of no named type at 40 ft and 0 kt is drawn on the ground', () => {
    expectDrawn(from(h22, 1), 0, 'throughout')
  })

  it("H23: a helicopter's type arriving in its hover lifts it from the ground over 1 s", () => {
    const first = h23.findIndex((f) => f.ms > HOVERS_S * 1000 && f.drawnFt > HEIGHT_TOLERANCE_FT)
    expect(first).toBeGreaterThan(0)
    // The type comes with a sample display time has not reached yet
    expect(h23[first].ms).toBeGreaterThan((NAMED_S - 3) * 1000)
    expect(h23[first].inContact).toBe(false)
    expectDrawn(
      h23.filter((f) => f.ms > h23[first].ms + EASE_MS),
      37,
      'after the ease',
    )
    expectNoJump(from(h23, HOVERS_S), 37)
  })

  it('H24: a parked helicopter without a height above ground, its altitude 25 ft high, is on the ground', () => {
    expectDrawn(from(h24, 1), 0, 'throughout')
  })

  it('H26: a fixed-wing aircraft under 5 kt is drawn on the ground at any height', () => {
    expectDrawn(from(fixedStanding, 1), 0, 'standing')
    expectDrawn(from(fixedHigh, 1), 0, 'at 40 ft')
  })
})

describe('replay', () => {
  it('a scrub back from the hover to the parked part and forward again draws the same heights', () => {
    expect(secondPass.length).toBeGreaterThan(1000)
    expect(secondPass.length).toBe(firstPass.length)
    const off = secondPass.filter(
      (f, i) => f.inContact !== firstPass[i].inContact || Math.abs(f.drawnFt - firstPass[i].drawnFt) > 0.01,
    )
    expect(off.slice(0, 1), 'frames off the first pass').toEqual([])
    expectLeavesOnce(secondPass, 'the climb')
    expectDrawn(parkedAgain, 0, 'the parked part')
    expectDrawn(hoverAgain, 37, 'the hover')
  })
})

describe('what a hovering type teaches', () => {
  it('a parked and a hovering helicopter of one type do not teach each other', () => {
    expectContact(pair.get('STAND1') ?? [], true, 'the parked one')
    expectDrawn(pair.get('STAND1') ?? [], 0, 'the parked one')
    expectContact(pair.get('HOVER1') ?? [], false, 'the hovering one')
    expectDrawn(pair.get('HOVER1') ?? [], 40, 'the hovering one')
  })

  it("no resting height reaches the type's table", () => {
    expect(flight4.app.rest.restingHeightFor('OTHER1', 'R22')).toBeNull()
    expect(flightUhel8.app.rest.restingHeightFor('OTHER1', 'UHEL')).toBeNull()
  })
})

/** The heights the aircraft holds through a silence, moving over its last second. */
function expectMovesInLastSecond(frames: Frame[], heldS: number, ft: number): void {
  const gap = between(frames, heldS, heldS + GAP_S - 1)
  expect(gap.length).toBeGreaterThan(30)
  expect(gap.filter((f) => Math.abs((f.ft ?? Number.NaN) - ft) > 0.01).slice(0, 1), 'frames that move early').toEqual(
    [],
  )
  const half = between(frames, heldS + GAP_S - 0.6, heldS + GAP_S - 0.4)
  expect(half.length).toBeGreaterThan(5)
  for (const f of half) expect(Math.abs((f.ft ?? Number.NaN) - (ft + 12) / 2)).toBeLessThan(0.15 * (12 - ft))
}

/** The one entry into contact, no later than a scenario second, and on the ground after its ease. */
function expectEntersBy(frames: Frame[], atS: number, before: (boolean | null)[]): void {
  const changed = changes(frames)
  expect(changed.map((f) => f.inContact)).toEqual([...before, true])
  const { ms } = changed[changed.length - 1]
  expect(ms).toBeLessThanOrEqual(atS * 1000)
  expectDrawn(
    frames.filter((f) => f.ms > ms + EASE_MS),
    0,
    'landed',
  )
}

describe('a resting height from few samples', () => {
  it('G1: one parked sample, a silence of 300 s, then a steady hover at 9 ft leaves contact once', () => {
    expectLeavesOnce(g1, 'the liftoff')
    expectDrawn(from(g1, SILENCE_S + 1), 9, 'the hover')
  })

  it('G2: the landing after it enters contact once and shows the resting height', () => {
    expectContact(between(g2, SILENCE_S, G2_LANDED_S - 1), false, 'the hover before it')
    // Its last sample on the ground is 11 s after its first
    const landing = between(g2, 0, G2_LANDED_S + 11)
    expect(changes(landing).map((f) => f.inContact)).toEqual([false, true])
    expect(changes(landing)[1].ms).toBeLessThanOrEqual((G2_LANDED_S + 6) * 1000)
    // The next hover is drawn over the resting height the landing confirmed
    expectDrawn(from(g2, G2_LANDED_S + 14), overRest, 'the next hover')
  })

  it('G3: a flight after one parked sample that lands on a slope is in contact within 6 s', () => {
    expectEntersBy(g3, G3_LANDED_S + 6, [false])
  })

  it('G4: a flight after one parked sample that hovers steady at 12 ft for 20 s stays out', () => {
    expectLeavesOnce(g4, 'the liftoff')
    expectDrawn(from(g4, G4_STEADY_S), 12, 'the hover')
  })

  it('G5: first seen in the air, a steady 9 ft is taken as the ground and followed down to the real one', () => {
    expect(changes(g5).map((f) => f.inContact)).toEqual([true])
    expectDrawn(from(g5, LANDED_S(5, 9) + 12), 0, 'landed')
  })

  it('G6: 10 ft on the first sample and 15.5 ft after it is in contact once 30 s steady', () => {
    const changed = changes(g6)
    expect(changed.map((f) => f.inContact)).toEqual([false, true])
    expect(changed[1].ms).toBeGreaterThan(30_000)
    expect(changed[1].ms).toBeLessThanOrEqual(32_000)
  })

  it('G7: a gyrocopter that rolls after one parked sample is in contact until it lifts off', () => {
    expectLeavesOnce(g7, 'the liftoff')
    expect(changes(g7)[0].ms).toBeGreaterThan(4000)
  })
})

describe('landing and then silence', () => {
  it.each([
    ['S1', 1, s1],
    ['S2', 3, s2],
  ])('%s: %i samples on the ground and then silence is in contact within 6 s', (_row, _n, frames) => {
    expectEntersBy(frames, LANDED_S(5, REST_FT) + 6, [])
  })

  it('S3: one sample on a pad 1.2 ft over the resting height and then silence is in contact within 6 s', () => {
    expectEntersBy(s3, LANDED_S(HOVERS_S + 5, SLOPE_FT) + 6, [false])
  })

  it('S4: a hover that is silent for 4 s and moves again stays out of contact', () => {
    expectLeavesOnce(s4, 'the liftoff')
  })
})

describe('over a ridge far above the field', () => {
  it.each([
    ['D1', 90, d1],
    ['D2', 280, d2],
  ])('%s: at 80 kt and %i ft over the ground it is drawn within 5 m of its true height', (_row, ft, frames) => {
    expect(frames.length).toBeGreaterThan(5000)
    const flown = between(frames, 0, 89)
    const off = flown.filter((f) => Math.abs(f.drawnFt * FT + TERRAIN_M - (ridge(f.eastM) + ft * FT)) > 5)
    expect(off.slice(0, 1), 'frames further off').toEqual([])
  })
})

it('E1: an imported replay after live traffic of another type draws as it does alone, at every seek', () => {
  expect(afterLive.map((frames) => frames.length)).toEqual(alone.map((frames) => frames.length))
  afterLive.forEach((frames, seek) => {
    expect(frames.length).toBeGreaterThan(100)
    const off = frames.filter(
      (f, i) => f.inContact !== alone[seek][i].inContact || Math.abs(f.drawnFt - alone[seek][i].drawnFt) > 0.01,
    )
    expect(off.slice(0, 1), 'frames off in stretch ' + seek).toEqual([])
  })
  expectDrawn(alone[0], 37, 'the hover')
  expectDrawn(alone[1], 0, 'parked')
  expectDrawn(alone[3], 0, 'landed')
})

describe('a type that changes', () => {
  it('F1: from one helicopter to another in a hover changes neither contact nor height', () => {
    expectLeavesOnce(f1, 'the liftoff')
    expectDrawn(from(f1, PARKED_S + 2), overRest, 'the hover')
  })

  it('F2: from one helicopter to another while parked keeps the resting height for the liftoff', () => {
    expectLeavesOnce(f2, 'the liftoff')
    expect(changes(f2)[0].ft).toBeLessThan(LEAVE_FT + 0.1)
    expectDrawn(from(f2, PARKED_S + 8), overRest, 'the hover')
  })

  it("from a fixed-wing type to a helicopter's leaves out the resting height of the first", () => {
    expectContact(from(fromFixedWing, PARKED_S + 5), false, 'the hover')
    expectDrawn(from(fromFixedWing, PARKED_S + 6), (f) => f.ft ?? Number.NaN, 'the hover')
  })
})

describe('through a silence', () => {
  it.each([
    ['P1', 'a gyrocopter parked at 6 ft', p1, 6],
    ['P2', 'a helicopter parked at 8 ft', p2, 8],
  ])('%s: %s lifts off in the last second of it', (_row, _what, frames, ft) => {
    expectMovesInLastSecond(frames, PARKED_S - 1, ft)
    expect(changes(frames).map((f) => f.inContact)).toEqual([false])
  })

  it('P3: a still hover moves in the last second of it and stays out of contact', () => {
    expectMovesInLastSecond(p3, P3_STILL_S, 9)
    expectLeavesOnce(p3, 'the liftoff')
  })
})

it('a climb from 100 to 300 ft fades from the height above ground to the reported altitude', () => {
  const climb = from(fade, HOVERS_S + 1)
  expect(climb.some((f) => (f.ft ?? 0) > 330)).toBe(true)
  expectDrawn(
    climb,
    (f) => {
      const ft = f.ft ?? Number.NaN
      const share = hoverHeightShare(ft * FT)
      return share * (ft - REST_FT) + (1 - share) * (ft + FADE_ERROR_FT)
    },
    'the climb',
  )
  expectNoJump(climb, 1)
})

it('a forward seek past unread samples draws the hover over the resting height they confirm', () => {
  expectDrawn(beforeRest, 0, 'before the seek')
  expectContact(pastUnread, false, 'after it')
  expectDrawn(pastUnread, 37, 'after it')
})

const entries = (frames: Frame[]) => changes(frames).map((f) => f.inContact)
const ownHeight = (f: Frame) => f.ft ?? Number.NaN
/** The frames of a list whose ease after its last change of contact is over */
const settled = (frames: Frame[]) => {
  const changed = changes(frames)
  return from(frames, (changed[changed.length - 1].ms + EASE_MS) / 1000 + 0.1)
}
const expectChangeAt = (frame: Frame, fromS: number, toS: number, what: string) => {
  expect(frame.ms, what + ': display time').toBeGreaterThanOrEqual(fromS * 1000)
  expect(frame.ms, what + ': display time').toBeLessThanOrEqual(toS * 1000)
}
/** The largest move of the drawn height from one frame to the next (ft) */
const largestStep = (frames: Frame[]) =>
  Math.max(...frames.slice(1).map((f, i) => Math.abs(f.drawnFt - frames[i].drawnFt)))

describe('silence and the sample that ends it', () => {
  it('L1: one sample among VATSIM reports is on the ground until a hover ends the silence', () => {
    expectDrawn(
      l1.filter((f) => f.frameMs > 1100 && f.frameMs < 60_000),
      0,
      'the silence',
    )
    expect(entries(l1)).toEqual([false])
    expectDrawn(from(l1, 61), 9, 'the hover')
  })

  it.each(l2)('L2: parked, %i s of silence and then 3.3 ft stays on the ground', (_silenceS, frames) => {
    expectContact(frames, true, 'throughout')
    expectDrawn(frames, 0, 'throughout')
  })

  it('L3: the sample after the silence leaves contact only over 1.5 ft above the resting height', () => {
    expectContact(l3In, true, 'at 4.4 ft')
    expectLeavesOnce(l3Low, 'at 4.6 ft')
    expectDrawn(settled(l3Low), 1.6, 'at 4.6 ft')
    expectLeavesOnce(l3High, 'at 9 ft')
    expectChangeAt(changes(l3High)[0], PARKED_S + 58, PARKED_S + 59, 'at 9 ft')
    expectDrawn(settled(l3High), 6, 'at 9 ft')
  })

  it.each(l4)('L4: landed, %i s of silence and then 0.3 ft higher stays on the ground', (_silenceS, frames) => {
    expect(entries(frames)).toEqual([true])
    expectChangeAt(changes(frames)[0], SILENT_LANDED_S + 5, SILENT_LANDED_S + 5.1, 'the entry')
    expectDrawn(settled(frames), 0, 'landed')
  })

  it('L5: landed, silence and then a hover is drawn over the resting height the silence confirmed', () => {
    expect(entries(l5)).toEqual([true, false])
    expectDrawn(settled(l5), overRest, 'the hover')
  })

  it('L6: steady at 12 ft, 20 s of silence and then 12.1 ft stays out of contact', () => {
    expectLeavesOnce(l6, 'the liftoff')
    expectDrawn(settled(l6), ownHeight, 'the hover')
  })

  it('L7: steady at 12 ft through 40 s of silence is on the ground after 30 s and stays there at 12.4 ft', () => {
    expect(entries(l7)).toEqual([false, true])
    expectChangeAt(changes(l7)[1], L_STEADY_S + 30, L_STEADY_S + 30.1, 'the entry')
    expectDrawn(settled(l7), 0, 'at 12.4 ft')
  })

  it('L8: the same and then 13 ft leaves again, with no resting height', () => {
    expect(entries(l8)).toEqual([false, true, false])
    expectDrawn(settled(l8), 13, 'at 13 ft')
  })

  it.each(l9)('L9: a still hover through 60 s of silence and then at %f ft stays in the air', (ft, frames) => {
    expectLeavesOnce(frames, 'the liftoff')
    expectDrawn(between(frames, PARKED_S + 2, STILL_NINE_S + 59), 6, 'the silence')
    expectDrawn(from(frames, STILL_NINE_S + 60), ft - REST_FT, 'after it')
  })

  it('L10: a still hover that lands in a silence enters contact in its last second', () => {
    expect(entries(l10)).toEqual([false, true])
    const [, entry] = changes(l10)
    expectChangeAt(entry, STILL_NINE_S + 59, STILL_NINE_S + 60, 'the entry')
    expect(entry.ft).toBeLessThan(ENTER_FT)
    expectDrawn(between(l10, PARKED_S + 2, STILL_NINE_S + 59), 6, 'the silence')
  })

  it('L11: a still hover at 40 ft stays there through 60 s of silence', () => {
    expectContact(l11, false, 'throughout')
    expectDrawn(between(l11, 0, 65), 40, 'the silence')
    expectDrawn(from(l11, 68), ownHeight, 'after it')
  })

  it('L12: one sample at 40 ft among VATSIM reports stays there', () => {
    expectContact(l12, false, 'throughout')
    expectDrawn(l12, 40, 'throughout')
  })

  it('L13: a pad re-based in the silence stays the resting height after it', () => {
    expect(entries(l13)).toEqual([false, true])
    expectDrawn(settled(l13), 0, 'landed')
  })

  it('L14: a pause at 9 ft with no resting height known is on the ground until 5 s of samples show a hover', () => {
    expect(entries(l14)).toEqual([true, false])
    const [entry, exit] = changes(l14)
    expectChangeAt(entry, L14_FIRST_NINE_S + 5, L14_FIRST_NINE_S + 5.1, 'the entry')
    expectChangeAt(exit, L14_BACK_S + 4, L14_BACK_S + 6, 'the exit')
    expectDrawn(settled(l14), ownHeight, 'after it')
  })

  it('L15: a slow lift after a run-on landing and a silence keeps the resting height', () => {
    expect(entries(l15)).toEqual([true, false])
    expectDrawn(settled(l15), overRest, 'the hover')
  })
})

describe('a landing that rolls on and then silence', () => {
  it('N1: is in contact 5 s after its last sample and stays in', () => {
    expect(entries(n1)).toEqual([true])
    expectChangeAt(changes(n1)[0], SILENT_LANDED_S + 5, SILENT_LANDED_S + 5.1, 'the entry')
    expectDrawn(settled(n1), 0, 'landed')
  })

  it('N2: moving off after 60 s stays in contact', () => {
    expect(entries(n2)).toEqual([true])
    expectDrawn(settled(n2), 0, 'landed')
  })

  it('N3: on a pad 1.2 ft over the resting height is re-based and stays in contact moving off', () => {
    const landedS = LANDED_S(HOVERS_S + 5, SLOPE_FT)
    expect(entries(n3)).toEqual([false, true])
    expectChangeAt(changes(n3)[1], landedS + 5, landedS + 5.1, 'the entry')
    expectDrawn(settled(n3), 0, 'landed')
  })

  it('N4: at the resting height enters contact by its sample', () => {
    expect(entries(n4)).toEqual([false, true])
    expect(changes(n4)[1].ft).toBeLessThan(ENTER_FT)
  })

  it.each(n7)(
    'N7: one at 20 kt that rolls 10 m through 6 s of silence and stands at %f ft stays in contact',
    (_ft, frames) => {
      expect(entries(frames)).toEqual([true])
      expectChangeAt(changes(frames)[0], SILENT_LANDED_S + 5, SILENT_LANDED_S + 5.1, 'the entry')
      expectDrawn(settled(frames), 0, 'landed')
    },
  )

  it('N5: a hover taxi with no resting height known, 8 s without samples, is out again on the next one', () => {
    expect(entries(n5)).toEqual([true, false])
    const [entry, exit] = changes(n5)
    expectChangeAt(entry, N5_LAST_S + 5, N5_LAST_S + 5.1, 'the entry')
    expectChangeAt(exit, N5_LAST_S + 5.1, N5_LAST_S + N5_GAP_S + 1, 'the exit')
    expectDrawn(settled(n5), ownHeight, 'after it')
  })

  it('N6: a hover taxi over a known resting height stays out through 2 s without samples', () => {
    expectLeavesOnce(n6, 'the liftoff')
    expectDrawn(between(n6, PARKED_S + 2, N6_LAST_S), overRest, 'before the gap')
    expectDrawn(from(n6, N6_LAST_S + 3), overRest, 'after it')
  })
})

describe('a low hover that goes on after a few seconds without samples', () => {
  it('N8: a hover taxi with no resting height known, 15 m on after 6 s, is out again within 6 s', () => {
    expect(entries(n8)).toEqual([true, false])
    expectChangeAt(changes(n8)[1], 19, 21.1, 'the exit')
    expectDrawn(settled(n8), ownHeight, 'after it')
  })

  it('N9: a hover at 0 kt with no resting height known, after 6 s, is out again within 6 s', () => {
    expect(entries(n9)).toEqual([false, true, false])
    expectChangeAt(changes(n9)[2], 19, 21.1, 'the exit')
    expectDrawn(settled(n9), ownHeight, 'after it')
  })

  it('N10: a 2 ft hover over a known resting height, after 6 s, is out again over that height', () => {
    expect(entries(n10)).toEqual([false, true, false])
    expectChangeAt(changes(n10)[2], 31, 33.1, 'the exit')
    expectDrawn(settled(n10), overRest, 'after it')
  })

  it('N11: a hover with no resting height known, 100 m on after 12 s, is out again on its next samples', () => {
    expect(entries(n11)).toEqual([false, true, false])
    expectChangeAt(changes(n11)[2], 20, 21.1, 'the exit')
    expectDrawn(settled(n11), ownHeight, 'after it')
  })

  it('N12: a hover back level by chance after 4 s is out again once it moves', () => {
    expect(entries(n12)).toEqual([false, true, false])
    expectDrawn(settled(n12), ownHeight, 'after it')
  })

  it('N13: one sample on the ground, then 30 m on and 1.2 ft higher after 3 s, is in the air from there on', () => {
    expect(entries(n13)).toEqual([false])
    expectChangeAt(changes(n13)[0], N13_BACK_S, N13_BACK_S + 0.1, 'the exit')
    expectDrawn(settled(n13), ownHeight, 'the hover taxi')
  })
})

describe('a height that moves with no speed', () => {
  it('V1: a lost packet in a descent holds the height until its last second and moves it with no jump', () => {
    const descent = between(v1, V1_DESCENDS_S, V1_TWELVE_S + 5)
    expect(largestStep(descent)).toBeLessThanOrEqual(0.1)
    expectDrawn(between(v1, V1_TWELVE_S, V1_TWELVE_S + 0.99), 9, 'held')
    expect(entries(v1)).toEqual([false, true])
  })

  it('V2: a climb first seen at the long VATSIM delay is drawn through every foot', () => {
    const topS = V2_FROM_S + V2_TOP_FT - REST_FT
    const climb = v2.filter((f) => f.ms < topS * 1000)
    const steps = climb.slice(1).map((f, i) => f.ms - climb[i].ms)
    expect(Math.max(...steps), 'ms display time moves in a frame').toBeLessThanOrEqual(2000)
    for (let ft = REST_FT; ft < V2_TOP_FT; ft++) {
      const drawn = climb.filter((f) => f.ft !== null && f.ft >= ft && f.ft < ft + 1)
      expect(drawn.length, 'frames from ' + ft + ' ft').toBeGreaterThan(0)
    }
  })

  it('V3: a lost packet in a descent at 60 kt moves the drawn height with no jump', () => {
    expect(largestStep(from(v3, 1))).toBeLessThanOrEqual(0.3)
  })

  it('V4: a pause at 12 ft with no resting height known is taken as the ground and followed down', () => {
    expect(entries(v4)).toEqual([true])
    expectChangeAt(changes(v4)[0], V4_TWELVE_S + 5, V4_TWELVE_S + 5.1, 'the entry')
    expectDrawn(settled(v4), 0, 'after it')
  })
})

/** A replay's stretches after its first, which plays from the start, each draw what the first drew at those instants. */
function expectScrubs([played, ...seeks]: Frame[][]): void {
  const playedAt = new Map(played.map((f) => [f.frameMs, f]))
  seeks.forEach((frames, seek) => {
    expect(frames.length, 'frames of seek ' + seek).toBeGreaterThan(30)
    const off = frames.filter((f) => {
      const same = playedAt.get(f.frameMs)
      return !same || same.inContact !== f.inContact || !(Math.abs(same.drawnFt - f.drawnFt) <= 0.01)
    })
    expect(off.slice(0, 1), 'frames off in seek ' + seek).toEqual([])
  })
}

describe('display time that moves', () => {
  it('M1: the clock 1 s back changes no contact and no hover height', () => {
    expectContact(m1One, true, 'one sample')
    expectContact(m1Parked, true, 'parked')
    expectLeavesOnce(m1Hover, 'the hover')
    expectDrawn(settled(m1Hover), overRest, 'the hover')
  })

  it.each([
    ['L4', scrubL4, SILENT_LANDED_S + 6],
    ['L9', scrubL9, null],
    ['N1', scrubN1, SILENT_LANDED_S + 6],
  ])('M2: seeks in %s as a buffered replay draw what playing it does', (_row, stretches, landedS) => {
    expectScrubs(stretches)
    if (landedS === null) expectDrawn(stretches[1], 6, 'in the silence')
    else expectDrawn(from(stretches[0], landedS + 0.2), 0, 'landed')
  })

  // It comes down from where the frame before the seek drew it, since no height is there to restart the drawing on
  it.todo('M2: a seek to 30 s or more after the last sample of N1 is on the ground from its first frame')

  it('M3: the clock 1 s back in a flight whose parked samples are gone keeps the resting height', () => {
    expectLeavesOnce(m3, 'the liftoff')
    expectDrawn(from(m3, M3_S - 60), overRest, 'the hover')
  })

  it('M5: the clock 1 h back after a change of type is on the ground on the new samples', () => {
    const back = m5.filter((f) => f.frameMs > (M5_NAMED_S + 6) * 1000)
    expectContact(back, true, 'after it')
    expectDrawn(back, 0, 'after it')
  })
})

it('M6: the clock 1 h back after a change of helicopter keeps the resting height through a still hover', () => {
  const since = m6.filter((f) => f.frameMs > (M5_NAMED_S + 6) * 1000)
  expectLeavesOnce(since, 'the liftoff')
  expectDrawn(
    since.filter((f) => f.frameMs > (M6_LIFTS_S + 4) * 1000),
    6,
    'the hover',
  )
})

describe('a replay imported over another', () => {
  it('I1: a helicopter at another resting height is on the ground from its first frame', () => {
    expectContact(i1, true, 'throughout')
    expectDrawn(i1, 0, 'throughout')
  })

  it('I2: a helicopter in the air under the callsign of an aircraft on the ground is up from its first frame', () => {
    expectContact(i2, false, 'throughout')
    expectDrawn(i2, 40, 'throughout')
  })

  it('I3: one over the same times draws as it does alone', () => {
    expectDrawn(i3, 0, 'throughout')
    expect(i3).toEqual(i3Alone)
  })
})

describe('another type under the same callsign', () => {
  it.each([
    ['with display time going on', t1],
    ['with display time 50 ms back in the next 3 frames', t1Back],
  ])("T1: a jet's callsign as a climbing helicopter, %s, leaves once and hovers at 8 ft", (_what, frames) => {
    const standing = from(frames, JET_STANDS_S)
    expect(entries(standing)).toEqual([false])
    expect(changes(standing)[0].ms).toBeLessThanOrEqual(11_100)
    expectDrawn(from(frames, T1_LEVEL_S + 1), 8, 'the hover')
  })

  // A jet with no resting height known is in contact only after its first few samples
  it("T2: a jet's callsign as a parked helicopter stays on the ground", () => {
    expectContact(from(t2, JET_STANDS_S), true, 'throughout')
    expectDrawn(from(t2, JET_STANDS_S), 0, 'throughout')
  })

  it('T4: a silent parked jet named a helicopter stays on the ground on every frame', () => {
    expectContact(from(t4, JET_STANDS_S), true, 'throughout')
    expectDrawn(from(t4, JET_STANDS_S), 0, 'throughout')
  })

  it('T5: and leaves once when it lifts, drawn over the height it stood at', () => {
    expectLeavesOnce(from(t5, JET_STANDS_S), 'the liftoff')
    expectDrawn(from(t5, T5_LIFTS_S + 1.5), (f) => ownHeight(f) - 8.1, 'the hover')
  })

  it('T6: a jet silent for over 30 s named a helicopter takes the new resting height after 30 s', () => {
    const later = from(t6, T6_STEADY_S)
    expect(entries(later)).toEqual([true])
    expectChangeAt(changes(later)[0], T6_STEADY_S + 30, T6_STEADY_S + 30.1, 'the entry')
    expectDrawn(between(later, T6_STEADY_S + 1, T6_STEADY_S + 30), 2.8, 'before it')
    expectDrawn(settled(later), 0, 'after it')
  })

  it('T6: a jet last seen moving, silent for over 30 s and then named a helicopter, does the same', () => {
    const later = from(t6Moving, T6_STEADY_S)
    expect(entries(later)).toEqual([true])
    expectChangeAt(changes(later)[0], T6_STEADY_S + 30, T6_STEADY_S + 30.1, 'the entry')
    expectDrawn(settled(later), 0, 'after it')
  })

  it.each([
    ['T7', 'sending', t7],
    ['T8', 'silent', t8],
  ])('%s: a taller helicopter in place of a parked one, %s, is on the ground after 30 s', (_row, _what, frames) => {
    expect(entries(frames)).toEqual([false, true])
    expectChangeAt(changes(frames)[1], PARKED_S + 30, PARKED_S + 30.1, 'the entry')
    expectDrawn(between(frames, PARKED_S + 1.5, PARKED_S + 30), 5, 'before it')
    expectDrawn(settled(frames), 0, 'after it')
  })

  it('T9: a silent parked helicopter named another keeps its resting height for the liftoff', () => {
    expectLeavesOnce(t9, 'the liftoff')
    expectDrawn(settled(t9), 6, 'the hover')
  })

  it('T11: a silent still hover named another helicopter is on the ground 30 s after its last movement', () => {
    expect(entries(t11)).toEqual([false, true])
    expectChangeAt(changes(t11)[1], PARKED_S + 30, PARKED_S + 30.1, 'the entry')
    expectDrawn(between(t11, PARKED_S + 1.5, PARKED_S + 30), 6, 'before it')
    expectDrawn(settled(t11), 0, 'after it')
  })

  it('T13: a silent parked aircraft of no named type named a helicopter stays on the ground', () => {
    expectContact(from(t13, 1), true, 'throughout')
    expectDrawn(from(t13, 1), 0, 'throughout')
  })

  it("T14: a helicopter's callsign as a parked light aircraft stays on the ground", () => {
    expectContact(t14, true, 'throughout')
    expectDrawn(t14, 0, 'throughout')
  })

  it("T15: a resting height a second silence confirms after a change of helicopter is the new type's", () => {
    expect(entries(t15)).toEqual([true, false])
    expectDrawn(from(t15, T15_LEVEL_S + 1), 10 - REST_FT, 'the hover')
  })
})

/** A hover out of contact is drawn at a height until VATSIM's report of a scenario second is, and has none after it. */
function expectKeptUntil(hover: Frame[], reportS: number, drawnFt: number): void {
  const gone = hover.findIndex((f) => f.ft === null)
  expect(gone, 'the frame the height ends on').toBeGreaterThan(0)
  expect(hover[gone].frameMs).toBeGreaterThan(reportS * 1000)
  expectContact(hover.slice(0, gone), false, 'the hover')
  expectDrawn(hover.slice(0, gone), drawnFt, 'the hover')
  expect(hover.slice(gone).filter((f) => f.ft !== null)).toEqual([])
}

describe('vNAS silent while VATSIM lists the aircraft', () => {
  it('W1: a still hover stays up until VATSIM shows it flown away', () => {
    const hover = from(w1, PARKED_S + 1.5)
    const gone = hover.findIndex((f) => f.ft === null)
    expect(gone).toBeGreaterThan(0)
    expect(hover[gone].frameMs).toBeGreaterThan(W_AWAY_S * 1000)
    expectDrawn(hover.slice(0, gone), 6, 'the hover')
    expectContact(hover.slice(0, gone), false, 'the hover')
    expect(w1[w1.length - 1].drawnFt).toBeGreaterThan(200)
  })

  it.each([
    ['200 m away at 0 kt', w1Away],
    ['20 m away at 10 kt', w1Moving],
  ])('W1: a still hover keeps its height until VATSIM shows it %s', (_what, frames) => {
    expectKeptUntil(from(frames, PARKED_S + 1.5), W_AWAY_S, 6)
  })

  it.each([
    ['live', w4Live, 52],
    ['in a replay', w4Replayed, 43],
  ])('W4: a still hover at 40 ft is drawn at the 800 ft VATSIM shows, %s', (_what, frames, highS) => {
    expectContact(frames, false, 'throughout')
    expectDrawn(between(frames, 2, 25), 40, 'the hover')
    expectDrawn(from(frames, highS), 800, 'at 800 ft')
  })

  it('W5: a still hover through two silences with one sample between them stays up', () => {
    expectLeavesOnce(w5, 'the liftoff')
    expectDrawn(from(w5, PARKED_S + 2), overRest, 'the hover')
  })

  it('W6: a hover of two samples stays up through the silence after them', () => {
    expectLeavesOnce(w6, 'the liftoff')
    expectDrawn(from(w6, W6_LIFTED_S + 2), 6, 'the hover')
  })

  it('W7: a climb cut off at 60 ft is drawn at the height VATSIM shows', () => {
    const faded = (f: Frame) => ownHeight(f) - hoverHeightShare(ownHeight(f) * FT) * REST_FT
    expectContact(from(w7, PARKED_S), false, 'the climb')
    expectDrawn(
      w7.filter((f) => f.frameMs > (CUT_S + 38) * 1000),
      faded,
      'the height VATSIM shows',
    )
    expectDrawn(w7.slice(-60), 147.75, 'the end')
    expect(largestStep(w7.filter((f) => f.frameMs > (CUT_S + 3) * 1000))).toBeLessThanOrEqual(3)
  })

  it('W8: a climb that ends with its last sample stays there', () => {
    expectDrawn(from(w8, CUT_S + 1), 60 - REST_FT, 'the hover')
  })

  it('W9: a still hover that lands in a dropout is drawn down', () => {
    expectDrawn(between(w9, 0, 30), 40, 'the hover')
    expectDrawn(
      w9.filter((f) => f.frameMs > 41_000),
      REST_FT,
      'landed',
    )
    expect(largestStep(w9)).toBeLessThanOrEqual(1.5)
  })

  it('W10: a parked helicopter whose altitude steps 18.4 ft in a silence stays on the ground', () => {
    expectContact(w10, true, 'throughout')
    expectDrawn(w10, 0, 'throughout')
  })

  it('W11: a hover taxi that stops with no still sample keeps its height', () => {
    expectLeavesOnce(w11, 'the liftoff')
    expectDrawn(from(w11, PARKED_S + 2), overRest, 'the taxi and the silence')
    expectDrawn(w11.slice(-60), 5.5, 'the end')
  })

  it('W2: a hover known only from VATSIM after vNAS disconnects is on the ground', () => {
    expectDrawn(
      w2.filter((f) => f.frameMs > (W2_DROPS_S + 3) * 1000),
      0,
      'after it',
    )
  })

  it('W3: vNAS back in a hover draws it over the resting height from before', () => {
    const back = from(w3, W3_BACK_S + 1)
    expectContact(back, false, 'after it')
    expectDrawn(back, overRest, 'after it')
  })
})

describe('terrain samples that arrive late', () => {
  /** From the ease onto the first terrain sample to the last sample's instant */
  const over = (frames: Frame[], lagMs: number) => frames.filter((f) => f.frameMs > lagMs + 2500 && f.ms < 24_000)

  it.each(k1)('K1: %i ms late over flat ground, a flight at 90 ft is drawn there and does not bob', (lagMs, frames) => {
    expectDrawn(over(frames, lagMs), 90, 'the flight')
    expect(largestStep(over(frames, lagMs))).toBeLessThanOrEqual(0.1)
  })

  it.each(k2)('K2: %i ms late up a slope, a flight at 90 ft is drawn within 2 ft of it', (lagMs, frames) => {
    const flown = over(frames, lagMs)
    expect(flown.length).toBeGreaterThan(1000)
    const off = flown.filter((f) => !(Math.abs(f.drawnFt - (slope(f.eastM) - TERRAIN_M) / FT - 90) <= 2))
    expect(off.slice(0, 1), 'frames further off').toEqual([])
  })

  it.each(k5)(
    'K5: samples stop for 5 s %shill, %i ms late, and a flight is drawn within 3 ft of its height',
    (_way, _lagMs, ground, frames) => {
      const resumedS = DROPOUT_FROM_S + DROPOUT_S
      // Its first new sample is received RECEIVE_LAG_MS after it is taken
      const flown = between(frames, 0, resumedS + 11).filter((f) => f.frameMs > (resumedS + 1) * 1000 + RECEIVE_LAG_MS)
      expect(flown.length).toBeGreaterThan(500)
      const off = flown.filter((f) => !(Math.abs(f.drawnFt - (ground(f.eastM) - TERRAIN_M) / FT - 90) <= 3))
      expect(off.slice(0, 1), 'frames further off').toEqual([])
    },
  )

  /** The drawn height over the true ground (ft) */
  const overTrue = (f: Frame, ground: (eastM: number) => number) => f.drawnFt - (ground(f.eastM) - TERRAIN_M) / FT

  // The newest terrain sample lies where the aircraft was up to a tick and the load time ago, and each one is eased to
  it.todo('K5: while they are missing, it is drawn within 6 ft of its height from 1 s after the first fresh sample')

  it.each([
    ...k5.map(([way, lagMs, ground, frames]) => [90, way, lagMs, ground, frames] as const),
    ...k7.map(([way, lagMs, ground, frames]) => [40, way, lagMs, ground, frames] as const),
  ])(
    'K7: at %i ft %shill, %i ms late, no frame of the dropout jumps or is under the ground',
    (_ft, _way, lagMs, ground, frames) => {
      const flown = frames.filter((f) => f.frameMs > lagMs + 2500 && f.ms < 25_000)
      expect(Math.min(...flown.map((f) => overTrue(f, ground))), 'least height over the ground (ft)').toBeGreaterThan(0)
      const jumps = flown.slice(1).map((f, i) => {
        const climbedFt = Math.abs(ground(f.eastM) - ground(flown[i].eastM)) / FT
        return Math.abs(f.drawnFt - flown[i].drawnFt) - climbedFt
      })
      expect(Math.max(...jumps), 'largest move over the slope (ft)').toBeLessThanOrEqual(0.5)
    },
  )

  it.each(k8)(
    'K8: slowed to half its speed over a slope %s in a dropout, %i ms late, it is drawn within %f ft of its height',
    (_way, _lagMs, mostFt, ground, frames) => {
      const back = frames.filter((f) => f.frameMs > (K8_BACK_S + 1.1) * 1000 && f.ms < 27_000)
      expect(back.length).toBeGreaterThan(300)
      expect(Math.max(...back.map((f) => Math.abs(overTrue(f, ground) - 40)))).toBeLessThanOrEqual(mostFt)
    },
  )

  it('K6: a terrain sample from before the first height is not drawn over 2 m on', () => {
    const overGround = (f: Frame) => f.drawnFt - (slope(f.eastM) - TERRAIN_M) / FT
    const low = k6.filter((f) => f.ft !== null && f.frameMs > K6_OUT_S[0] * 1000)
    expect(low.length).toBeGreaterThan(500)
    expect(Math.min(...low.map(overGround)), 'least height over the true ground (ft)').toBeGreaterThan(0)
    // Held at its first sample until display time reaches it: with no terrain the reported altitude is drawn
    const without = low.filter((f) => f.frameMs > (K6_OUT_S[0] + 3) * 1000 && f.frameMs < K6_OUT_S[1] * 1000)
    expect(without.length).toBeGreaterThan(100)
    const off = without.filter((f) => !(Math.abs(overGround(f) - 90 - K6_ERROR_FT) <= HEIGHT_TOLERANCE_FT))
    expect(off.slice(0, 1), 'frames off the reported altitude').toEqual([])
  })

  it('K3: 900 ms late, a slow hover taxi is drawn at its height', () => {
    expectDrawn(from(k3, PARKED_S + 2), overRest, 'the taxi')
  })

  it.each([
    [90, k4Low],
    [280, k4High],
  ])('K4: none for 5 s up a ridge, a flight at %i ft is drawn within 5 m of it', (ft, frames) => {
    const flown = between(frames, 0, 89)
    expect(flown.length).toBeGreaterThan(5000)
    const off = flown.filter((f) => !(Math.abs(f.drawnFt * FT + TERRAIN_M - (ridge(f.eastM) + ft * FT)) <= 5))
    expect(off.slice(0, 1), 'frames further off').toEqual([])
  })
})
