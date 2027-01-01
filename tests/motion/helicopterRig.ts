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

import { expect, vi } from 'vitest'
import { SOURCE_DISPLAY_DELAYS } from '@/constants'
import type { AircraftDataSource, AircraftObservation } from '@/types/aircraft-timeline'
import { isTerrainSampled, pairableSourceGround, pairedTerrainAfter } from '@/utils/aircraft/terrainSampling'

let rafCallback: ((t: number) => void) | null = null
;(globalThis as Record<string, unknown>).requestAnimationFrame = (cb: (t: number) => void) => {
  rafCallback = cb
  return 1
}
;(globalThis as Record<string, unknown>).cancelAnimationFrame = () => {}

export const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
export const FPS = 60
export const FRAME_MS = 1000 / FPS
// The clock the loop reads counts whole milliseconds, so a frame is 16 or 17 ms after the last
const LONGEST_FRAME_MS = Math.ceil(FRAME_MS)
export const FT = 0.3048
const LAT = 37.72
const LON = -122.22
const M_PER_DEG_LON = 111320 * Math.cos((LAT * Math.PI) / 180)
export const MPS_PER_KT = 0.514444
export const RECEIVE_LAG_MS = 80
export const TERRAIN_M = 10
export const REST_FT = 3
export const ENTER_FT = REST_FT + 0.5
export const LEAVE_FT = REST_FT + 1.5
// Takes the drawing's 0.1 m ground offset
export const HEIGHT_TOLERANCE_FT = 0.4
// A contact change eases the drawn height over 1 s
export const EASE_MS = 1000
export const PARKED_S = 10
export const CALLSIGN = 'HELI1'

/** A stretch of 1 Hz samples at one speed. */
export interface Leg {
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
export interface Report {
  t: number
  eastM?: number
  kt?: number
  ft: number
}

export interface Aircraft {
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

export interface Frame {
  ms: number
  /** Scenario ms of the frame itself */
  frameMs: number
  ft: number | null
  inContact: boolean | null
  drawnFt: number
  /** Metres east of the origin */
  eastM: number
}

/** Flat terrain at TERRAIN_M (m). */
export const flat = () => TERRAIN_M

/** The samples of the legs in turn. */
export function track({ legs, periodS = 1, startS = 0, startEastM = 0 }: Aircraft): Sample[] {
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

/** The observation a sample of an aircraft reaches the timeline store as. */
export function observation(s: Sample, aircraft: Aircraft): AircraftObservation {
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

/** Run the one frame of the interpolation loop that is waiting. */
export function runLoopFrame(): void {
  const cb = rafCallback
  rafCallback = null
  if (!cb) throw new Error('interpolation loop did not re-arm requestAnimationFrame')
  cb(0)
}

/** Load the store graph and the interpolation loop afresh. */
export async function loadApp() {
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

export type App = Awaited<ReturnType<typeof loadApp>>

/** What the loop drew an aircraft at on the frame of this time, frameMs into the scenario, or null when it drew none. */
export function frameOf(app: App, callsign: string, now: number, frameMs: number): Frame | null {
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

/** A terrain stage with no samples. */
export const terrainStage = (): TerrainStage => ({ samples: new Map(), asked: new Map() })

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
export function sampleTerrain(app: App, stage: TerrainStage, aircraft: Aircraft[], frame: number): void {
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

/** The metadata a report of this type carries. */
export const metadataOf = (aircraftType: string | null) => ({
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
export async function fly(aircraft: Aircraft[]): Promise<{ app: App; frames: Map<string, Frame[]> }> {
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

/** Fly one aircraft and return its frames. */
export const flyOne = async (aircraft: Aircraft) => (await fly([aircraft])).frames.get(CALLSIGN) ?? []

/** How long the replays are: over the longest flight one draws */
export const LENGTH_MS = 120_000

/** Draw the buffered flight in replay over each stretch of scenario seconds in turn. */
export function scrub(app: App, stretches: [number, number][]): Frame[][] {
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

/** The frames from one scenario second up to another. */
export const between = (frames: Frame[], fromS: number, toS: number) =>
  frames.filter((f) => f.ms >= fromS * 1000 && f.ms < toS * 1000)
/** The frames from a scenario second on. */
export const from = (frames: Frame[], fromS: number) => between(frames, fromS, Number.POSITIVE_INFINITY)

/** Every frame of a list (there are some) has this contact. */
export function expectContact(frames: Frame[], inContact: boolean, what: string): void {
  expect(frames.length, what + ': frames').toBeGreaterThan(30)
  expect(frames.filter((f) => f.inContact !== inContact).slice(0, 1), what + ': frames with the other contact').toEqual(
    [],
  )
}

/** Every frame of a list (there are some) is drawn at a height over the terrain (ft). */
export function expectDrawn(frames: Frame[], ft: number | ((f: Frame) => number), what: string): void {
  expect(frames.length, what + ': frames').toBeGreaterThan(30)
  const off = frames.filter(
    (f) => !(Math.abs(f.drawnFt - (typeof ft === 'number' ? ft : ft(f))) <= HEIGHT_TOLERANCE_FT),
  )
  expect(off.slice(0, 1), what + ': frames at another height').toEqual([])
}

/** The height over the terrain of a frame's reported height, its wheels or skids REST_FT below it */
export const overRest = (f: Frame) => (f.ft ?? Number.NaN) - REST_FT

/** The frames contact changes on. */
export const changes = (frames: Frame[]) => frames.slice(1).filter((f, i) => f.inContact !== frames[i].inContact)

/** The first frame out of contact, which only one change of contact leads to: up over the leaving height. */
export function expectLeavesOnce(frames: Frame[], what: string): void {
  const changed = changes(frames)
  expect(changed.length, what + ': changes of contact').toBe(1)
  expect(changed[0].inContact, what).toBe(false)
  expect(changed[0].ft, what + ': height it leaves at').toBeGreaterThan(LEAVE_FT)
}

/**
 * No frame moves the drawn height more than the reported height moved plus the fastest part of a 1 s ease over
 * easeFt, whose smoothstep runs at 1.5 times its mean rate.
 */
export function expectNoJump(frames: Frame[], easeFt: number): void {
  const allowed = (1.5 * easeFt * LONGEST_FRAME_MS) / EASE_MS + 0.01
  const jumps = frames.slice(1).filter((f, i) => {
    const reported = Math.abs((f.ft ?? 0) - (frames[i].ft ?? 0))
    return Math.abs(f.drawnFt - frames[i].drawnFt) > reported + allowed
  })
  expect(frames.length).toBeGreaterThan(30)
  expect(jumps.slice(0, 1), 'frames that jump').toEqual([])
}

export const parked: Leg = { n: PARKED_S, ft: REST_FT }
/** Moving 1 ft: half a foot either side of ft from one sample to the next */
export const bobbing = (ft: number) => (i: number) => ft + (i % 2 === 0 ? -0.5 : 0.5)
export const CLIMB_S = 5
export const climbTo40: Leg = { n: CLIMB_S, ft: (i) => REST_FT + (37 / CLIMB_S) * (i + 1) }
export const HOVERS_S = PARKED_S + CLIMB_S
export const hover40: Leg[] = [parked, climbTo40, { n: 20, ft: 40 }]
/** Down at 2 ft/s from 40 ft to a height, then standing there */
const DESCENT_FT_PER_S = 2
/** The leg that comes down from 40 ft to a height. */
export const descendTo = (ft: number): Leg => ({
  n: Math.ceil((40 - ft) / DESCENT_FT_PER_S),
  ft: (i) => Math.max(ft, 40 - DESCENT_FT_PER_S * (i + 1)),
})
/** The scenario second a descent from a start reaches its height. */
export const LANDED_S = (startS: number, ft: number) => startS + descendTo(ft).n - 1

export const SLOPE_FT = 4.2

export const oneSample: Leg = { n: 1, ft: REST_FT }

/** A VATSIM report every 15 s, showing the aircraft standing at one height where it is first seen */
export const vatsimEvery15 = (fromS: number, toS: number, ft: number): Report[] =>
  Array.from({ length: Math.floor((toS - fromS) / 15) + 1 }, (_, i) => ({ t: fromS + 15 * i, ft }))

export const STILL_NINE: Leg = { n: 7, ft: 9 }
export const STILL_NINE_S = PARKED_S + STILL_NINE.n - 1

export const upTo40: Leg[] = [parked, climbTo40, { n: 5, ft: 40 }]

/** The contact each change of contact leads to. */
export const entries = (frames: Frame[]) => changes(frames).map((f) => f.inContact)
/** A frame's reported height above ground (ft). */
export const ownHeight = (f: Frame) => f.ft ?? Number.NaN
/** The frames of a list whose ease after its last change of contact is over */
export const settled = (frames: Frame[]) => {
  const changed = changes(frames)
  return from(frames, (changed[changed.length - 1].ms + EASE_MS) / 1000 + 0.1)
}
/** A change of contact falls between two scenario seconds. */
export const expectChangeAt = (frame: Frame, fromS: number, toS: number, what: string) => {
  expect(frame.ms, what + ': display time').toBeGreaterThanOrEqual(fromS * 1000)
  expect(frame.ms, what + ': display time').toBeLessThanOrEqual(toS * 1000)
}
/** The largest move of the drawn height from one frame to the next (ft) */
export const largestStep = (frames: Frame[]) =>
  Math.max(...frames.slice(1).map((f, i) => Math.abs(f.drawnFt - frames[i].drawnFt)))
