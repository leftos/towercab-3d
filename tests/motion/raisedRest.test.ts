// @vitest-environment node
/**
 * The raised rest: a named fixed-wing aircraft standing or taxiing with its reported height wrong by tens of feet
 * (CCA988, a B738 at rest at 8.1 ft, read 39 ft with no change of position, then taxied and took off at about 29 ft) is
 * kept on the pavement until it lifts off, and climbs away with no step. Each case feeds 1 Hz vNAS samples to the
 * timeline store as they are received and lets the interpolation loop draw the aircraft at 60 Hz over flat terrain; the
 * seek and mode-switch cases decide contact outside the loop (`updateContact`). The raised rest is read as the
 * resting height the parked tests and the flare take (`restingHeightFor`), the aircraft's own being REST_FT. Times
 * are scenario ms.
 */
import { expect, it, vi } from 'vitest'
import { CONTACT_HOLD_MS, RESTING_HEIGHT_EASE_MS, SOURCE_DISPLAY_DELAYS } from '@/constants'
import type { AircraftObservation } from '@/types/aircraft-timeline'
import type { InterpolatedAircraftState } from '@/types/vatsim'

vi.mock('react', () => {
  const api = {
    useEffect: (fn: () => unknown) => {
      fn()
    },
    useState: <T>(v: T) => [v, () => {}],
  }
  return { ...api, default: api }
})

// The interpolation loop re-arms itself through requestAnimationFrame; each loop frame runs the armed callback once
let rafCallback: ((t: number) => void) | null = null
;(globalThis as Record<string, unknown>).requestAnimationFrame = (cb: (t: number) => void) => {
  rafCallback = cb
  return 1
}
;(globalThis as Record<string, unknown>).cancelAnimationFrame = () => {}

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const FRAME_MS = 1000 / 60
const FT = 0.3048
const LAT = 37.72
const LON = -122.22
const M_PER_DEG_LON = 111320 * Math.cos((LAT * Math.PI) / 180)
const MPS_PER_KT = 0.514444
const VNAS_RECEIVE_LAG_MS = 80
// The flat terrain under every aircraft (m, ellipsoidal)
const TERRAIN_M = 10
const TYPE = 'B738'
const REST_FT = 8.1
// Frames are checked from here, once the resting height is learned and contact entered
const SETTLED_MS = 10_000
// The aircraft stands at rest for this long (s), then at the wrong height for RAISED_S before anything else happens
const PARKED_S = 20
const RAISED_S = 15
const EVENT_S = PARKED_S + RAISED_S
// On the terrain: within this of it (ft), which takes the drawing's 0.1 m ground offset
const ON_TERRAIN_FT = 0.4
const DRAWN_TOLERANCE_FT = 0.7
const SEEK_BACK_MS = 3000
// The frames the loop misses, as in a hidden window
const FRAME_GAP_MS = 2500
// The drawn height never moves more than this between frames beyond what the reported altitude does (m)
const MAX_STEP_M = 0.5
const SEEK_AT_S = EVENT_S + 5

/** A stretch of samples at one speed (or a speed per sample), by default 1 s apart. */
interface Leg {
  n: number
  kt: number | ((i: number) => number)
  ft: number | number[] | ((i: number) => number)
  /** Seconds from the sample before the leg to its first; 1 by default */
  afterS?: number
  noHeight?: true
  type?: string
  /** The reported groundspeed (kt); `kt` by default */
  gs?: number
  /** Metres the aircraft is moved before the leg without a reported speed */
  jumpM?: number
}

interface Sample {
  t: number
  ft: number
  eastM: number
  gs: number
  type?: string
  noHeight?: true
}

const heightOf = (ft: Leg['ft'], i: number) => (typeof ft === 'number' ? ft : Array.isArray(ft) ? ft[i] : ft(i))

/** The samples of the legs in turn, each moved on from the one before it at its own speed. */
function track(legs: Leg[]): Sample[] {
  const samples: Sample[] = []
  let t = -1
  let eastM = 0
  for (const leg of legs) {
    eastM += leg.jumpM ?? 0
    for (let i = 0; i < leg.n; i++) {
      const stepS = i === 0 ? (leg.afterS ?? 1) : 1
      const kt = typeof leg.kt === 'number' ? leg.kt : leg.kt(i)
      t += stepS
      eastM += kt * MPS_PER_KT * stepS
      const noHeight = leg.noHeight ? { noHeight: true as const } : {}
      samples.push({ t, ft: heightOf(leg.ft, i), eastM, gs: leg.gs ?? kt, type: leg.type, ...noHeight })
    }
  }
  return samples
}

/** The vNAS observation of a sample. */
function observation(s: Sample): AircraftObservation {
  const observedAt = T0 + s.t * 1000
  return {
    latitude: LAT,
    longitude: LON + s.eastM / M_PER_DEG_LON,
    altitude: TERRAIN_M + s.ft * FT,
    heading: 90,
    groundspeed: s.gs,
    groundTrack: 90,
    headingIsTrue: true,
    onGround: true,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt,
    receivedAt: observedAt + VNAS_RECEIVE_LAG_MS,
    source: 'vnas',
    displayDelay: SOURCE_DISPLAY_DELAYS.vnas,
    ...(s.noHeight ? {} : { heightAboveGround: s.ft * FT }),
  }
}

interface Frame {
  ms: number
  /** The reported height above ground (ft) */
  ft: number | null
  inContact: boolean | null
  /** The resting height the parked tests and the flare take: the raised one while there is one (ft) */
  restFt: number | null
  /** The height over it the flare takes (ft) */
  overRestFt: number | null
  /** The height over the terrain the loop draws the aircraft at (ft); NaN outside the loop */
  drawnFt: number
  /** The height over the terrain of the reported altitude (ft), whose curve between samples is not `ft`'s line */
  altitudeFt: number
  /** The raised rest itself (ft), or null while there is none */
  raisedFt: number | null
  /** Lane B's provisional resting height (ft), or null */
  provisionalFt: number | null
}

interface Scenario {
  type?: string
  samples: Sample[]
  /** Contact is decided outside the loop, which runs no aircraft */
  outsideLoop?: true
  /** Display time steps back by SEEK_BACK_MS at this scenario second, outside the loop */
  seekAtS?: number
  /** No frame runs for FRAME_GAP_MS from this scenario second */
  gapAtS?: number
  /** Out of the draw radius from the first of these scenario seconds to the second */
  awayS?: [number, number]
  /** The type frames name from a scenario second on, outside the loop, while the samples keep theirs */
  frameType?: { fromS: number; type: string }
  /** No terrain sample, so out of the under-5 kt clamp the reported height is drawn even in contact */
  noTerrain?: true
  /** The playback mode goes to replay and back at this scenario second */
  modeSwitchAtS?: number
  /** The aircraft is removed at this scenario second */
  removeAtS?: number
}

interface Run {
  frames: Frame[]
  /** Whether the newest stored sample is stopped, by each of the store's tests, once every sample is in */
  stoppedSample: boolean
  newestStopped: boolean
}

/** Run one frame of the interpolation loop. */
function runLoopFrame(): void {
  const cb = rafCallback
  rafCallback = null
  if (!cb) throw new Error('interpolation loop did not re-arm requestAnimationFrame')
  cb(0)
}

/** Whether a frame's event, due at scenario second `atS`, happens on it and on no other. */
function once(atS: number | undefined) {
  let done = atS === undefined
  return (ms: number): boolean => {
    if (done || ms < (atS ?? 0) * 1000) return false
    done = true
    return true
  }
}

async function loadApp() {
  vi.resetModules()
  // vnasStore registers with the timeline store at module init: load it first, as the app does
  await import('@/stores/vnasStore')
  const timeline = {
    ...(await import('@/stores/aircraftTimelineStore')),
    ...(await import('@/stores/timeline/vnasStillness')),
  }
  const hook = {
    ...(await import('@/hooks/useAircraftInterpolation')),
    ...(await import('@/hooks/interpolation/groundContact')),
    ...(await import('@/hooks/interpolation/laneB')),
    ...(await import('@/hooks/interpolation/terrainHeight')),
  }
  const rest = await import('@/utils/aircraft/restingHeight')
  const { useReplayStore } = await import('@/stores/replayStore')
  const { useVatsimStore } = await import('@/stores/vatsimStore')
  return { timeline, hook, rest, useReplayStore, useVatsimStore }
}

type App = Awaited<ReturnType<typeof loadApp>>

/** Go to replay and back, with a loop frame in each mode. */
function switchModes(app: App, now: number): void {
  const snapshot = (timestamp: number) => ({
    timestamp,
    vatsimTimestamp: timestamp,
    aircraftStates: [],
    lastUpdateInterval: 15000,
  })
  app.useReplayStore.setState({
    playbackMode: 'replay',
    snapshots: [snapshot(now), snapshot(now + 1000)],
    currentIndex: 0,
    segmentProgress: 0,
  })
  runLoopFrame()
  app.useReplayStore.setState({ playbackMode: 'live', snapshots: [], currentIndex: 0, segmentProgress: 0 })
  runLoopFrame()
}

const CALLSIGN = 'TEST1'
const feet = (meters: number | null) => (meters === null ? null : meters / FT)

/** Feed a scenario's samples and decide or draw the aircraft at 60 Hz until display time passes the last sample. */
async function run(scenario: Scenario): Promise<Run> {
  const app = await loadApp()
  const store = app.timeline.useAircraftTimelineStore
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(T0)
    const reference = scenario.outsideLoop ? null : { latitude: LAT, longitude: LON }
    app.useVatsimStore.setState({ referencePosition: reference })
    // biome-ignore lint/correctness/useHookAtTopLevel: this is the interpolation singleton, driven outside React
    const map = app.hook.useAircraftInterpolation()
    const sample = { height: TERRAIN_M, slopeDegrees: 0, latitude: LAT, longitude: LON, paired: null }
    const terrain = scenario.noTerrain ? [] : [[CALLSIGN, sample] as const]
    app.hook.setInterpolationTerrainData(new Map(terrain), 0)
    const { samples } = scenario
    const endMs = samples[samples.length - 1].t * 1000
    const switchesMode = once(scenario.modeSwitchAtS)
    const removes = once(scenario.removeAtS)
    const missesFrames = once(scenario.gapAtS)
    const leaves = once(scenario.awayS?.[0])
    const returns = once(scenario.awayS?.[1])
    const frames: Frame[] = []
    let next = 0
    let type = scenario.type ?? TYPE
    for (let f = 0; f * FRAME_MS < endMs + 60_000; f++) {
      const now = T0 + f * FRAME_MS
      vi.setSystemTime(now)
      while (next < samples.length && T0 + samples[next].t * 1000 + VNAS_RECEIVE_LAG_MS <= now) {
        const sample = samples[next++]
        type = sample.type ?? type
        const metadata = { cid: 1, aircraftType: type, transponder: '', departure: null, arrival: null }
        store.getState().addObservation(CALLSIGN, observation(sample), metadata)
      }
      if (removes(now - T0)) store.getState().removeAircraft(CALLSIGN)
      if (!scenario.outsideLoop) runLoopFrame()
      const result = store.getState().getInterpolatedStates(now, null).get(CALLSIGN)
      if (!result) continue
      const ms = result.displayTime - T0
      if (ms > endMs) break
      if (switchesMode(ms)) switchModes(app, now)
      if (missesFrames(ms)) f += Math.round(FRAME_GAP_MS / FRAME_MS)
      if (leaves(ms)) app.useVatsimStore.setState({ referencePosition: { latitude: LAT - 60, longitude: LON } })
      if (returns(ms)) app.useVatsimStore.setState({ referencePosition: reference })
      const entry = map.get(CALLSIGN)
      const seekMs = scenario.seekAtS !== undefined && ms >= scenario.seekAtS * 1000 ? -SEEK_BACK_MS : 0
      const named = scenario.frameType
      const aircraftType = named !== undefined && ms >= named.fromS * 1000 ? named.type : result.aircraftType
      const inContact = scenario.outsideLoop
        ? app.hook.updateContact(CALLSIGN, { ...result, aircraftType, displayTime: result.displayTime + seekMs })
        : (entry?.inContact ?? null)
      const height = result.heightAboveGround
      frames.push({
        ms,
        ft: feet(height),
        inContact,
        restFt: feet(app.rest.restingHeightFor(CALLSIGN, type)),
        overRestFt: height === null ? null : feet(app.rest.heightOverRest(CALLSIGN, type, height)),
        drawnFt: entry ? (entry.interpolatedAltitude - TERRAIN_M) / FT : Number.NaN,
        altitudeFt: (result.altitude - TERRAIN_M) / FT,
        raisedFt: feet(app.rest.raisedRestFor(CALLSIGN)?.meters ?? null),
        provisionalFt: feet(app.hook.provisionalRestFor(CALLSIGN)),
      })
    }
    const stored = store.getState().timelines.get(CALLSIGN)?.observations ?? []
    return {
      frames,
      stoppedSample:
        stored.length > 0 && app.timeline.isStoppedVnasSample(stored, stored.length - 1, CALLSIGN, type),
      newestStopped: app.timeline.isNewestStopped(stored, CALLSIGN, type),
    }
  } finally {
    vi.useRealTimers()
  }
}

const between = (r: Run, fromS: number, toS: number) =>
  r.frames.filter((f) => f.ms >= fromS * 1000 && f.ms < toS * 1000)
const from = (r: Run, fromS: number) => between(r, fromS, Number.POSITIVE_INFINITY)
const last = (r: Run) => r.frames[r.frames.length - 1]
/** The frame nearest a scenario second */
const at = (r: Run, s: number) =>
  r.frames.reduce((best, f) => (Math.abs(f.ms - s * 1000) < Math.abs(best.ms - s * 1000) ? f : best))
const isAt = (ft: number | null, expected: number, tolerance = 0.05) =>
  ft !== null && Math.abs(ft - expected) <= tolerance

/** Every frame of a list (there are some) is in contact. */
function expectInContact(frames: Frame[], what: string): void {
  expect(frames.length, what + ': frames').toBeGreaterThan(30)
  expect(frames.filter((f) => f.inContact !== true).length, what + ': frames out of contact').toBe(0)
}

/** Every frame of a list (there are some) is out of contact. */
function expectOutOfContact(frames: Frame[], what: string): void {
  expect(frames.length, what + ': frames').toBeGreaterThan(30)
  expect(frames.filter((f) => f.inContact !== false).length, what + ': frames in contact').toBe(0)
}

/** Every frame of a list (there are some) reads the resting height `ft`, null for none. */
function expectRest(frames: Frame[], ft: number | null, what: string): void {
  expect(frames.length, what + ': frames').toBeGreaterThan(30)
  const off = frames.filter((f) => (ft === null ? f.restFt !== null : !isAt(f.restFt, ft)))
  expect(off.slice(0, 1), what + ': frames at another resting height').toEqual([])
}

/** The largest amount (ft) by which a frame's drawn height moves more than its reported one */
const worstExcessStep = (frames: Frame[]) =>
  frames.slice(1).reduce((worst, f, i) => {
    const drawn = Math.abs(f.drawnFt - frames[i].drawnFt)
    return Math.max(worst, drawn - Math.abs(f.altitudeFt - frames[i].altitudeFt))
  }, 0)

const contactSwitches = (frames: Frame[]) =>
  frames.slice(1).filter((f, i) => f.inContact !== frames[i].inContact).length

const parked: Leg = { n: PARKED_S, kt: 0, ft: REST_FT }
/** Standing at rest, then at `ft` until EVENT_S, so the raised rest is `ft` */
const raisedTo = (ft: number): Leg[] => [parked, { n: RAISED_S, kt: 0, ft }]
/** A roll to 160 kt in 20 s at one height */
const roll = (ft: number): Leg => ({ n: 20, kt: (i) => 8 * (i + 1), ft })
const LIFTOFF_FT = [31.8, 36.8, 48.0, 64.4]
/** The recorded liftoff, then 20 ft/s to 404.4 ft */
const climbOut: Leg[] = [
  { n: LIFTOFF_FT.length, kt: 160, ft: LIFTOFF_FT },
  { n: 17, kt: 160, ft: (i) => 64.4 + 20 * (i + 1) },
]
const ROLL_S = 20
const LIFTOFF_S = EVENT_S + ROLL_S
const TOP_S = LIFTOFF_S + LIFTOFF_FT.length + 17
/** An arrival down from 404.4 ft at 20 ft/s to `ft`, then a roll out from 140 kt to 15 kt at it */
function arrival(ft: number): { legs: Leg[]; touchdownS: number; slowS: number } {
  const steps = Math.ceil((404.4 - ft) / 20)
  const touchdownS = TOP_S + steps - 1
  const legs: Leg[] = [
    { n: steps, kt: 140, ft: (i) => Math.max(ft, 404.4 - 20 * (i + 1)) },
    { n: 25, kt: (i) => 135 - 5 * i, ft },
    { n: 14, kt: 15, ft },
  ]
  // 135 - 5i is under 25 kt from i = 23
  return { legs, touchdownS, slowS: touchdownS + 24 }
}

const TAXI_OFF_FT = [31.6, 31.3, 31.0, 31.3, 32.0, 31.3, 30.4, 30.4]
const SILENCE_S = 20
// The one sample after the jump, the silence, and the sample that ends it
const JUMP_S = PARKED_S
const SECOND_S = JUMP_S + SILENCE_S
const MOVES_S = SECOND_S + 3
const WOBBLE_FT = [29, 33.3]
const wobble = (i: number) => WOBBLE_FT[i % 2]

const lowTouchdown = arrival(REST_FT)
const highTouchdown = arrival(29.1)

// CCA988 (section 1 of its trace), seconds from its first sample here
const CCA_JUMP_S = 200
const CCA_MOVES_S = CCA_JUMP_S + 32
const CCA_STOPS_S = CCA_MOVES_S + 162
const CCA_RESUMES_S = CCA_STOPS_S + 106
const CCA_ROLL_S = CCA_RESUMES_S + 55
const CCA_LIFTOFF_S = CCA_ROLL_S + 32
const CCA_TAXI_FT = [30.4, 31.3, 30.4, 31.0, 32.0, 30.4, 33.3, 30.4, 29.0, 30.4]
const ccaTaxi = (i: number) => CCA_TAXI_FT[i % CCA_TAXI_FT.length]
const ccaRoll = (i: number) => [30.4, 29.0, 32.2, 31.0][i % 4]
const CCA988: Leg[] = [
  { n: 31, kt: 0, ft: REST_FT },
  { n: 1, kt: 0, ft: 39.2, afterS: CCA_JUMP_S - 30 },
  { n: 12, kt: 0, ft: 39.2, afterS: 20 },
  { n: 1, kt: 2, ft: 31.6 },
  { n: 161, kt: (i) => Math.min(22.9, 3 + i, 161 - i), ft: ccaTaxi },
  { n: 106, kt: 0, ft: 30.4 },
  { n: 55, kt: (i) => Math.min(22.9, 3 + i / 2), ft: ccaTaxi },
  { n: 32, kt: (i) => 42 + (122 / 31) * i, ft: ccaRoll },
  { n: 4, kt: 165, ft: LIFTOFF_FT },
  { n: 14, kt: 170, ft: (i) => 64.4 + 20 * (i + 1) },
]

// The scenarios run at the top level, where collection has no timeout (tests/setup/hookBudget.ts).
const jumped = await run({
  samples: track([
    parked,
    { n: 1, kt: 0, ft: 39.2 },
    { n: 3, kt: 0, ft: 39.2, afterS: SILENCE_S },
    { n: TAXI_OFF_FT.length, kt: 10, ft: TAXI_OFF_FT },
    { n: 6, kt: 10, ft: 30.4 },
  ]),
})
const taxiBump = await run({
  samples: track([...raisedTo(29), { n: 5, kt: 15, ft: 29 }, { n: 4, kt: 15, ft: [33.3, 35, 35, 35] }, { n: 8, kt: 15, ft: 29 }]),
})
const lowLanding = await run({ samples: track([...raisedTo(29), roll(29), ...climbOut, ...lowTouchdown.legs]) })
const highLanding = await run({ samples: track([...raisedTo(29), roll(29), ...climbOut, ...highTouchdown.legs]) })
const nullGap = await run({
  samples: track([...raisedTo(29), { n: 50, kt: 0, ft: 29, noHeight: true }, { n: 8, kt: 0, ft: 29.1 }]),
})
const seenStanding = await run({ samples: track([{ n: 15, kt: 0, ft: 39.2 }]) })
const seenTaxiing = await run({ samples: track([{ n: 15, kt: 15, ft: 30.4 }]) })
const seenRolling = await run({ samples: track([{ n: 15, kt: (i) => 45 + 6 * i, ft: 31.7 }]) })
const fdx772 = await run({
  type: 'B77L',
  samples: track([
    { ...parked, ft: 13.58 },
    { n: 4, kt: 0, ft: [24.5, 21.4, 21.1, 15.1] },
    { n: 10, kt: 0, ft: 13.58 },
  ]),
})
const tooHigh = await run({ samples: track([parked, { n: 14, kt: 0, ft: 124 }]) })
const repositioned = await run({ samples: track([parked, { n: 10, kt: 0, ft: 1000, jumpM: 2000 }]) })
const fastBurst = await run({ samples: track([parked, { n: 12, kt: 39, ft: 24.5 }]) })
const slewed = await run({ samples: track([parked, { n: 15, kt: 0, ft: 60 }]) })
// Departs, flies an approach down to 20 ft and goes around, then a touch-and-go of 8 s
const circuit = await run({
  samples: track([
    parked,
    { n: 18, kt: (i) => 8 * (i + 1), ft: REST_FT },
    { n: 15, kt: 140, ft: (i) => REST_FT + 20 * (i + 1) },
    { n: 29, kt: 140, ft: (i) => 300 - 10 * i },
    { n: 14, kt: 140, ft: (i) => 20 + 20 * (i + 1) },
    { n: 30, kt: 130, ft: (i) => Math.max(REST_FT, 300 - 10 * i) },
    { n: 8, kt: 120, ft: REST_FT },
    { n: 12, kt: 140, ft: (i) => REST_FT + 15 * (i + 1) },
  ]),
})
const GO_AROUND_FROM_S = 20 + 18 + 15
const GO_AROUND_TO_S = GO_AROUND_FROM_S + 29 + 14
const TOUCH_FROM_S = GO_AROUND_TO_S + 30
const helicopter = await run({
  type: 'R22',
  samples: track([{ ...parked, ft: 3 }, { n: 5, kt: 0, ft: (i) => 3 + 7.4 * (i + 1) }, { n: 15, kt: 0, ft: 40 }]),
})
const unnamed = await run({ type: 'UNKN', samples: track([parked, { n: 15, kt: 0, ft: 40 }]) })
const TYPE_CHANGE_S = EVENT_S + 8
const typeChange = await run({
  samples: track([...raisedTo(29), { n: 8, kt: 10, ft: wobble }, { n: 10, kt: 10, ft: wobble, type: 'A320' }]),
})
// MD11, no resting height: lands at 140 kt, rolls out to 11 kt at 16.4 ft
const MD11_SLOW_S = 9 + 24
const md11 = await run({
  type: 'MD11',
  samples: track([
    { n: 10, kt: 140, ft: (i) => Math.max(16.4, 200 - 21 * i) },
    { n: 26, kt: (i) => Math.max(11, 135 - 5 * i), ft: 16.4 },
    { n: 12, kt: 11, ft: 16.4 },
  ]),
})
const raisedAgain = await run({
  samples: track([...raisedTo(31), { n: 5, kt: 10, ft: 31 }, { n: 15, kt: 10, ft: 60 }]),
})
const oneHigh = await run({
  samples: track([...raisedTo(31), { n: 5, kt: 10, ft: 31 }, { n: 1, kt: 10, ft: 60 }, { n: 10, kt: 10, ft: 31 }]),
})
const laneB = await run({ samples: track([{ n: 12, kt: 10, ft: 14 }, { n: 14, kt: 10, ft: 18 }]) })
const fallsBack = await run({ samples: track([{ n: 14, kt: 10, ft: 39 }, { n: 14, kt: 10, ft: 8 }]) })
const clearing: Leg[] = [...raisedTo(29), { n: 12, kt: 10, ft: wobble }, { n: 12, kt: 10, ft: 29 }]
const STEADY_S = EVENT_S + 12
const seek = await run({ samples: track(clearing), outsideLoop: true, seekAtS: SEEK_AT_S })
const modeSwitch = await run({ samples: track(clearing), outsideLoop: true, modeSwitchAtS: SEEK_AT_S })
const steadySeek = await run({
  samples: track([...raisedTo(29), { n: 15, kt: 10, ft: 29 }]),
  outsideLoop: true,
  seekAtS: SEEK_AT_S,
})
const REMOVED_S = EVENT_S + 3
const removed = await run({
  samples: track([...raisedTo(29), { n: 10, kt: 0, ft: REST_FT, afterS: 10 }]),
  removeAtS: REMOVED_S,
})
const standing = await run({ samples: track([...raisedTo(29), { n: 6, kt: 0, ft: 29.1 }]) })
const movedFar = await run({
  samples: track([parked, { n: 1, kt: 0, ft: 40 }, { n: 1, kt: 0, ft: 40, afterS: 6, jumpM: 2000 }]),
})
const cca988 = await run({ samples: track(CCA988) })
// A taxi at 10 kt at 29 ft for 5 s, then one or more samples at another height
const TAXI_S = 5
const BLIP_S = EVENT_S + TAXI_S
const taxiThen = (...legs: Leg[]) => track([...raisedTo(29), { n: TAXI_S, kt: 10, ft: 29 }, ...legs])
const oneAtRest = await run({ samples: taxiThen({ n: 1, kt: 10, ft: REST_FT }, { n: 8, kt: 10, ft: 29 }) })
const backAtRest = await run({ samples: taxiThen({ n: 10, kt: 10, ft: REST_FT }) })
const GAP_AT_S = EVENT_S + 7
const rollGap = await run({ samples: track([...raisedTo(29), roll(29), ...climbOut]), gapAtS: GAP_AT_S })
// Leaves contact at 34.6 ft and 63 kt, then slows at 33 ft: 58 - 5i is under 25 kt from i = 7
const REJECT_S = EVENT_S + 8
const REJECT_SLOW_S = REJECT_S + 3 + 7
const rejected = await run({
  samples: track([
    ...raisedTo(29),
    { n: 8, kt: (i) => Math.min(63, 8 * (i + 1)), ft: 29 },
    { n: 3, kt: 63, ft: 34.6 },
    { n: 20, kt: (i) => Math.max(10, 58 - 5 * i), ft: 33 },
  ]),
})
const generic = []
for (const type of ['UHEL', 'BALL', 'SHIP', 'GYRO']) {
  generic.push(await run({ type, samples: track([{ n: 15, kt: 10, ft: 40 }]) }))
}
const lowOutlier = await run({
  samples: track([parked, { n: RAISED_S, kt: 0, ft: (i) => (i === 2 ? 28 : 29.2) }, roll(29.2 + 4.9), ...climbOut]),
})
// A type resting at 12 ft, then about 5 ft over that, its second-lowest sample just under it, then a roll 3 ft higher.
// All of it is over the 16 ft a sample may teach a resting height at, so the aircraft's own stays 12 ft.
const justOver = await run({
  samples: track([
    { ...parked, ft: 12 },
    { n: RAISED_S, kt: 0, ft: (i) => (i % 3 === 0 ? 16.9 : 17.2) },
    roll(19.8),
    ...climbOut,
  ]),
})
const oneLower = await run({ samples: taxiThen({ n: 1, kt: 10, ft: 24 }, { n: 8, kt: 10, ft: 29 }) })
const CLIMB_39_S = 10 + ROLL_S
const noRestClimb = await run({
  samples: track([{ n: 10, kt: 0, ft: 39 }, roll(39), { n: 14, kt: 160, ft: (i) => 39 + 20 * (i + 1) }]),
})
const above100 = await run({ samples: taxiThen({ n: 10, kt: 10, ft: 101 }) })
const seenAt99 = await run({ samples: track([{ n: 12, kt: 10, ft: 99 }]) })
const seenAt101 = await run({ samples: track([{ n: 12, kt: 10, ft: 101 }]) })
const sinksBack = await run({
  samples: track([...raisedTo(29), roll(29), { n: 3, kt: 160, ft: [36.8, 58, 80] }, { n: 2, kt: 160, ft: 80 }, { n: 8, kt: 160, ft: 40 }]),
})
const AWAY_S: [number, number] = [EVENT_S + 4, EVENT_S + 7]
const leavesRadius = await run({ samples: track([...raisedTo(29), { n: 16, kt: 10, ft: wobble }]), awayS: AWAY_S })
const frameRotorcraft = await run({
  samples: taxiThen({ n: 10, kt: 10, ft: 29 }),
  outsideLoop: true,
  frameType: { fromS: BLIP_S, type: 'R22' },
})
// No resting height: lane B's contact at 14 ft, then the jump to 39 ft, a circuit and a low pass at 16.5 ft
const LANE_B_JUMP_S = 12
const LANE_B_ROLL_S = LANE_B_JUMP_S + 12
const LANE_B_CLIMB_S = LANE_B_ROLL_S + ROLL_S
const LANE_B_PASS_S = LANE_B_CLIMB_S + 14 + 31
const laneBThenRaised = await run({
  samples: track([
    { n: LANE_B_JUMP_S, kt: 10, ft: 14 },
    { n: 12, kt: 10, ft: 39 },
    roll(39),
    { n: 14, kt: 160, ft: (i) => 39 + 20 * (i + 1) },
    { n: 31, kt: 140, ft: (i) => Math.max(16.5, 319 - 10 * (i + 1)) },
    { n: 6, kt: 140, ft: 16.5 },
  ]),
})
// Fast, then slow from the 5th second; the slow samples report 10 kt and cover the ground at 12
const SLOWS_S = 5
const oldestFast = await run({
  samples: track([{ n: SLOWS_S, kt: 40, ft: 30.4 }, { n: 12, kt: 12, gs: 10, ft: 30.4 }]),
})
// At 60 ft on the roll it is out of contact over a raised rest of 29 ft; slow again, it takes one of 60 ft
const raisedFromAir = await run({
  samples: track([
    ...raisedTo(29),
    { n: 8, kt: (i) => 8 * (i + 1), ft: 29 },
    { n: 25, kt: (i) => Math.max(10, 60 - 5 * i), ft: 60 },
  ]),
})
const raisedUnsampled = await run({ samples: taxiThen({ n: 12, kt: 10, ft: 60 }), noTerrain: true })

it('row 1: a parked aircraft stays in contact through one high sample and 20 s of silence', () => {
  expectInContact(between(jumped, SETTLED_MS / 1000, SECOND_S), 'to the second sample')
  expect(between(jumped, JUMP_S + 6, SECOND_S).some((f) => (f.ft ?? 0) > 39)).toBe(true)
})

it('row 2: a second high sample 20 s after the first raises the rest to it', () => {
  const first = jumped.frames.findIndex((f) => isAt(f.restFt, 39.2))
  expect(first, 'a frame with the raised rest').toBeGreaterThanOrEqual(0)
  expect(jumped.frames[first].ms, 'the first such frame').toBeLessThanOrEqual((SECOND_S + 1) * 1000)
  const standingFrames = jumped.frames.slice(first).filter((f) => f.ms < (MOVES_S - 1) * 1000)
  expectRest(standingFrames, 39.2, 'standing')
  expectInContact(standingFrames, 'standing')
})

it('row 3: taxiing off lower, the raised rest falls with it and the aircraft is drawn on the terrain', () => {
  const taxi = from(jumped, MOVES_S)
  expectInContact(taxi, 'taxi')
  expect(taxi.filter((f) => Math.abs(f.drawnFt) > ON_TERRAIN_FT).length, 'frames off the terrain').toBe(0)
  const rises = taxi.slice(1).filter((f, i) => (f.restFt ?? 0) > (taxi[i].restFt ?? 0))
  expect(rises.length, 'frames the raised rest rises on').toBe(0)
  expect(last(jumped).restFt).toBeCloseTo(30.4, 3)
})

it('row 4: 6 ft over the raised rest at 15 kt is still contact', () => {
  const taxi = from(taxiBump, EVENT_S)
  expect(taxi.some((f) => isAt(f.ft, 35))).toBe(true)
  expectInContact(taxi, 'taxi')
  expectRest(taxi, 29, 'taxi')
})

it('row 5: the takeoff leaves contact at liftoff and is drawn by its height over the raised rest', () => {
  const out = lowLanding.frames.find((f) => f.ms > EVENT_S * 1000 && f.inContact === false)
  expectInContact(between(lowLanding, SETTLED_MS / 1000, LIFTOFF_S), 'to liftoff')
  expect(out?.ms, 'the first frame out').toBeGreaterThan(LIFTOFF_S * 1000)
  expect(out?.ms, 'the first frame out').toBeLessThan((LIFTOFF_S + 1) * 1000)
  const drawn = [7.8, 19.0, 35.4].map((ft, i) => at(lowLanding, LIFTOFF_S + 1 + i).drawnFt - ft)
  expect(Math.max(...drawn.map(Math.abs)), 'off 7.8, 19.0 and 35.4 ft').toBeLessThanOrEqual(DRAWN_TOLERANCE_FT)
})

it('row 6: 200 ft over the raised rest it ends, and the drawn height has no step over the fade', () => {
  const climb = between(lowLanding, LIFTOFF_S + 2, TOP_S - 1)
  const above = climb.filter((f) => (f.ft ?? 0) > 229.5)
  expectRest(above, REST_FT, 'above 229 ft')
  const off = above.filter((f) => Math.abs(f.drawnFt - (f.altitudeFt - REST_FT)) > 0.05)
  expect(off.length, 'frames above 229 ft off the reported height less the resting height').toBe(0)
  // 20 ft/s is a third of a foot a frame, and the fade adds 14 % to it
  expect(worstExcessStep(climb), 'drawn step beyond the climb (ft)').toBeLessThan(0.08)
  expectRest(climb.filter((f) => (f.ft ?? 0) < 228), 29, 'below 229 ft')
})

it('row 7: the next landing at the true height is an arrival like any other', () => {
  const descent = from(lowLanding, TOP_S)
  const first = descent.findIndex((f) => f.inContact === true)
  expect(first).toBeGreaterThan(0)
  expect(descent[first].ft).toBeLessThan(REST_FT + 3)
  expect(descent[first - 1].ft).toBeGreaterThanOrEqual(REST_FT + 3 - 0.4)
  expectRest(descent.slice(first), REST_FT, 'rolled out')
  expectInContact(descent.slice(first), 'rolled out')
})

it('row 8: the next landing still reading 29 ft is out of contact until slow for the whole run, then eases for 1 s', () => {
  const rollout = from(highLanding, highTouchdown.touchdownS)
  const first = rollout.findIndex((f) => f.inContact === true)
  expect(first, 'a frame in contact').toBeGreaterThan(0)
  const contactMs = rollout[first].ms
  expect(contactMs).toBeGreaterThanOrEqual((highTouchdown.slowS + 3) * 1000)
  expect(contactMs).toBeLessThanOrEqual((highTouchdown.slowS + 6) * 1000)
  expectInContact(rollout.slice(first), 'after the ease starts')
  const drawnAt = (ms: number) => at(highLanding, (contactMs + ms) / 1000).drawnFt
  expect(rollout[first - 1].drawnFt, 'before the ease').toBeGreaterThan(20)
  expect(drawnAt(500), 'half way').toBeGreaterThan(5)
  expect(drawnAt(500), 'half way').toBeLessThan(16)
  expect(Math.abs(drawnAt(1100)), 'after it').toBeLessThanOrEqual(ON_TERRAIN_FT)
})

it('row 9: a gap of 50 s without a height keeps the raised rest', () => {
  const gap = between(nullGap, EVENT_S + 1, EVENT_S + 49)
  expect(gap.length).toBeGreaterThan(30)
  expect(gap.every((f) => f.ft === null)).toBe(true)
  const back = from(nullGap, EVENT_S + 48).filter((f) => f.ft !== null)
  expectInContact(back, 'back with a height')
  expectRest(back, 29, 'back with a height')
})

it('row 10: first seen standing at the wrong height, it is in contact once its samples span 5 s', () => {
  const first = seenStanding.frames.find((f) => f.inContact === true)?.ms ?? Number.NaN
  expect(first).toBeGreaterThanOrEqual(4000)
  expect(first).toBeLessThanOrEqual(5100)
  expectInContact(from(seenStanding, 5.1), 'from 5.1 s')
  expectRest(from(seenStanding, 5.1), 39.2, 'from 5.1 s')
})

it('row 11: first seen taxiing at the wrong height, it is in contact after 5 to 6 s', () => {
  expect(seenTaxiing.frames.find((f) => f.inContact === true)?.ms ?? Number.NaN).toBeLessThanOrEqual(6000)
  expectInContact(from(seenTaxiing, 6), 'from 6 s')
  expect(from(seenTaxiing, 6).filter((f) => Math.abs(f.drawnFt) > ON_TERRAIN_FT && f.ms > 7000).length).toBe(0)
})

it('row 12: first seen on its takeoff roll at the wrong height, it is not in contact', () => {
  // Until its second sample arrives a moving aircraft is not drawn
  const drawn = from(seenRolling, 1)
  expectOutOfContact(drawn, 'roll')
  expectRest(seenRolling.frames, null, 'roll')
})

it('row 13: a burst that comes back to rest is held and leaves no raised rest', () => {
  expectInContact(between(fdx772, SETTLED_MS / 1000, PARKED_S + 14), 'through the burst')
  expectRest(from(fdx772, PARKED_S + 4), 13.58, 'back at rest')
})

it('row 14: standing at 124 ft it leaves contact 5 s after the exit first held', () => {
  const out = tooHigh.frames.find((f) => f.ms >= SETTLED_MS && f.inContact === false)?.ms ?? Number.NaN
  const exit = tooHigh.frames.find((f) => f.ms >= SETTLED_MS && (f.ft ?? 0) > REST_FT + 5)?.ms ?? Number.NaN
  expect(out - exit).toBeGreaterThanOrEqual(CONTACT_HOLD_MS)
  expect(out - exit).toBeLessThanOrEqual(CONTACT_HOLD_MS + FRAME_MS + 1)
  expectOutOfContact(from(tooHigh, out / 1000), 'after the hold')
  expectRest(from(tooHigh, SETTLED_MS / 1000), REST_FT, 'throughout')
})

it('row 15: repositioned 2 km away at 1000 ft it leaves contact at once', () => {
  const exit = repositioned.frames.findIndex((f) => f.ms >= SETTLED_MS && (f.ft ?? 0) > REST_FT + 5)
  expect(repositioned.frames[exit + 1].inContact).toBe(false)
  expectRest(from(repositioned, SETTLED_MS / 1000), REST_FT, 'throughout')
})

it('row 16: a burst moving at 39 kt leaves contact at 5 s', () => {
  const out = fastBurst.frames.find((f) => f.ms >= SETTLED_MS && f.inContact === false)?.ms ?? Number.NaN
  const exit = fastBurst.frames.find((f) => f.ms >= SETTLED_MS && (f.ft ?? 0) > REST_FT + 5)?.ms ?? Number.NaN
  expect(out - exit).toBeGreaterThanOrEqual(CONTACT_HOLD_MS)
  expect(out - exit).toBeLessThanOrEqual(CONTACT_HOLD_MS + FRAME_MS + 1)
  expectRest(from(fastBurst, SETTLED_MS / 1000), REST_FT, 'throughout')
})

it('row 17: slewed straight up to 60 ft it stays in contact, its rest raised to it', () => {
  expectInContact(from(slewed, SETTLED_MS / 1000), 'throughout')
  expectRest(from(slewed, PARKED_S + 6), 60, 'steady at 60 ft')
})

it('row 18: an approach down to 20 ft that climbs away is never in contact', () => {
  const approach = between(circuit, GO_AROUND_FROM_S, GO_AROUND_TO_S)
  expect(Math.min(...approach.map((f) => f.ft ?? Number.NaN))).toBeLessThan(21)
  expectOutOfContact(approach, 'approach')
  expectRest(approach, REST_FT, 'approach')
})

it('row 19: a touch-and-go is in contact by its own resting height and never raised', () => {
  expectInContact(between(circuit, TOUCH_FROM_S, TOUCH_FROM_S + 7), 'on the runway')
  expectOutOfContact(from(circuit, TOUCH_FROM_S + 9), 'climbing away')
  expectRest(from(circuit, SETTLED_MS / 1000), REST_FT, 'throughout')
})

it('row 20: a helicopter in a 40 ft hover is out of contact', () => {
  expectOutOfContact(from(helicopter, PARKED_S + 1), 'lifting and hovering')
  expectRest(helicopter.frames, null, 'throughout')
})

it('row 21: an aircraft of no named type is held for 5 s only and never raised', () => {
  expectOutOfContact(from(unnamed, PARKED_S + 6), 'steady at 40 ft')
  expectRest(from(unnamed, PARKED_S + 6), REST_FT, 'steady at 40 ft')
})

it('row 22: a new type named by vNAS forgets the raised rest and its own', () => {
  expectRest(between(typeChange, EVENT_S - 2, TYPE_CHANGE_S - 2), 29, 'before the change')
  expectRest(from(typeChange, TYPE_CHANGE_S), null, 'after it')
})

it('row 23: an MD11 rolling out at 16.4 ft is in contact once its slow run spans 5 s', () => {
  const first = md11.frames.find((f) => f.inContact === true)?.ms ?? Number.NaN
  expect(first).toBeGreaterThanOrEqual((MD11_SLOW_S + 3) * 1000)
  expect(first).toBeLessThanOrEqual((MD11_SLOW_S + 6) * 1000)
  expectInContact(from(md11, MD11_SLOW_S + 6), 'taxi')
})

it('row 24: steady 29 ft higher for 5 s, the raised rest rises again', () => {
  expectInContact(from(raisedAgain, EVENT_S), 'throughout')
  expectRest(between(raisedAgain, EVENT_S, EVENT_S + 5), 31, 'before')
  expectRest(from(raisedAgain, EVENT_S + 11), 60, 'after 5 s at 60 ft')
})

it('row 25: one high sample does not raise the raised rest', () => {
  expect(oneHigh.frames.some((f) => (f.ft ?? 0) > 59)).toBe(true)
  expectInContact(from(oneHigh, EVENT_S), 'throughout')
  expectRest(from(oneHigh, EVENT_S), 31, 'throughout')
})

it("row 26: 4 ft over lane B's provisional resting height, contact stays lane B's", () => {
  expectInContact(from(laneB, 5), 'throughout')
  expectRest(laneB.frames, null, 'throughout')
})

it('row 27: with no resting height of its own, the raised rest follows down to the true height', () => {
  expectRest(between(fallsBack, 6, 12), 39, 'before')
  expectInContact(from(fallsBack, 6), 'throughout')
  expect(last(fallsBack).restFt).toBeCloseTo(8, 3)
})

it('rows 28 and 38: display time stepping back over 2 s clears the raised rest until a run qualifies', () => {
  expectRest(between(seek, EVENT_S - 2, SEEK_AT_S), 29, 'before the seek')
  expectRest(between(seek, SEEK_AT_S, STEADY_S + 3), REST_FT, 'after the seek')
  expectOutOfContact(between(seek, SEEK_AT_S, STEADY_S + 3), 'after the seek')
  expectRest(from(seek, STEADY_S + 6), 29, 'once steady')
  expectInContact(from(seek, STEADY_S + 6), 'once steady')
  // A run that qualifies on the seek's own frame takes it again there
  expectInContact(from(steadySeek, SETTLED_MS / 1000), 'steady through the seek')
  expectRest(from(steadySeek, SEEK_AT_S), 29, 'steady through the seek')
})

it('row 29: a playback mode change clears the raised rest until a run qualifies', () => {
  expectRest(between(modeSwitch, EVENT_S - 2, SEEK_AT_S), 29, 'before the change')
  expectRest(between(modeSwitch, SEEK_AT_S, STEADY_S + 3), REST_FT, 'after the change')
  expectRest(from(modeSwitch, STEADY_S + 6), 29, 'once steady')
})

it('row 30: removed and seen again at its true height, it has no raised rest', () => {
  expectRest(between(removed, EVENT_S - 5, EVENT_S - 2), 29, 'before the removal')
  expectRest(from(removed, REMOVED_S + 5), REST_FT, 'seen again')
})

it('row 31: standing at the raised rest it is parked', () => {
  expectRest(from(standing, EVENT_S), 29, 'standing')
  expect(standing.stoppedSample, 'isStoppedVnasSample').toBe(true)
  expect(standing.newestStopped, 'isNewestStopped').toBe(true)
})

it('row 32: out of contact at 60 ft the flare takes 31 ft', () => {
  const frame = between(lowLanding, LIFTOFF_S, TOP_S).find((f) => (f.ft ?? 0) >= 60)
  expect(frame?.inContact).toBe(false)
  expect((frame?.ft ?? 0) - (frame?.overRestFt ?? 0)).toBeCloseTo(29, 3)
})

it('row 33: from the jump to 300 ft contact switches once and the drawn height never steps', () => {
  const flight = from(lowLanding, SETTLED_MS / 1000).filter((f) => f.ms < TOP_S * 1000 && (f.ft ?? 0) <= 300)
  expect(contactSwitches(flight)).toBe(1)
  expect(flight.find((f) => f.inContact === false)?.ms, 'the frame it switches on').toBeGreaterThan(LIFTOFF_S * 1000)
  expect(worstExcessStep(flight) * FT, 'drawn step beyond the climb (m)').toBeLessThanOrEqual(0.5)
})

it('row 34: a second high sample 2 km away with a seeded groundspeed of 0 does not raise the rest', () => {
  expect(movedFar.frames.some((f) => (f.ft ?? 0) > 39)).toBe(true)
  expectRest(from(movedFar, SETTLED_MS / 1000), REST_FT, 'throughout')
})

it('row 35: one sample back at its resting height while taxiing leaves the raised rest', () => {
  expect(from(oneAtRest, BLIP_S - 1).some((f) => (f.ft ?? 99) < REST_FT + 0.5)).toBe(true)
  expectInContact(from(oneAtRest, EVENT_S), 'throughout')
  expectRest(from(oneAtRest, EVENT_S), 29, 'throughout')
})

it('row 36: back at its resting height for two samples, the raised rest is gone', () => {
  const taxi = from(backAtRest, EVENT_S)
  expectInContact(taxi, 'throughout')
  expectRest(between(backAtRest, EVENT_S, BLIP_S - 0.05), 29, 'to the first sample back')
  const back = from(backAtRest, BLIP_S + 0.05)
  expectRest(back, REST_FT, 'from the second')
  expect(back.filter((f) => f.raisedFt !== null).length, 'frames with a raised rest from the second').toBe(0)
  const steps = taxi.slice(1).map((f, i) => Math.abs(f.drawnFt - taxi[i].drawnFt) * FT)
  expect(Math.max(...steps), 'largest drawn step (m)').toBeLessThanOrEqual(MAX_STEP_M)
})

it('row 37: 2.5 s without a frame on the takeoff roll keeps the raised rest and contact', () => {
  const steps = rollGap.frames.slice(1).map((f, i) => f.ms - rollGap.frames[i].ms)
  expect(Math.max(...steps), 'the longest step of display time').toBeGreaterThan(2000)
  expectInContact(between(rollGap, SETTLED_MS / 1000, LIFTOFF_S), 'to liftoff')
  expectRest(between(rollGap, EVENT_S, LIFTOFF_S), 29, 'to liftoff')
  expectOutOfContact(from(rollGap, LIFTOFF_S + 1), 'after it')
})

it('row 39: a rejected takeoff 4 ft over the raised rest is in contact from its first slow frame', () => {
  expectOutOfContact(between(rejected, REJECT_S + 1, REJECT_SLOW_S - 1.05), 'while fast')
  expectInContact(from(rejected, REJECT_SLOW_S - 0.95), 'once slow')
  expectRest(from(rejected, EVENT_S), 29, 'throughout')
})

it('row 40: the generic designators of craft that hover are never raised', () => {
  for (const r of generic) {
    expectOutOfContact(from(r, 1), 'steady at 40 ft')
    expectRest(from(r, 1), null, 'steady at 40 ft')
  }
})

it('row 41: one low outlier in the run does not lower the raised rest', () => {
  expectRest(between(lowOutlier, PARKED_S + 6, EVENT_S), 29.2, 'standing')
  expectInContact(between(lowOutlier, SETTLED_MS / 1000, LIFTOFF_S), 'through the roll')
})

it('a raised rest just within 5 ft of the resting height is kept, and with it contact through the roll', () => {
  expect(between(justOver, PARKED_S + 7, LIFTOFF_S).filter((f) => f.raisedFt === null).length, 'frames without one').toBe(0)
  // The last second of the roll already climbs to the first liftoff sample
  expectInContact(between(justOver, SETTLED_MS / 1000, LIFTOFF_S - 1), 'through the roll')
})

it('row 42: one lower sample does not lower the raised rest', () => {
  expect(oneLower.frames.some((f) => f.ms > EVENT_S * 1000 && (f.ft ?? 99) < 24.5)).toBe(true)
  expectRest(from(oneLower, EVENT_S), 29, 'throughout')
})

it('row 43: with no resting height of its own, all of the raised rest fades out of the drawn height', () => {
  const climb = from(noRestClimb, CLIMB_39_S + 1)
  const offBy = (fromFt: number, toFt: number, expected: number) => {
    const band = climb.filter((f) => (f.ft ?? 0) >= fromFt && (f.ft ?? 0) <= toFt)
    expect(band.length, 'frames in the band').toBeGreaterThan(3)
    return Math.max(...band.map((f) => Math.abs(f.altitudeFt - f.drawnFt - expected)))
  }
  expect(offBy(70, 88, 39), 'off 39 ft taken off to 50 ft over it').toBeLessThanOrEqual(0.4)
  expect(offBy(163, 165, 19.5), 'off half of it 125 ft over it').toBeLessThanOrEqual(0.4)
  expect(offBy(240, 300, 0), 'off none from 200 ft over it').toBeLessThanOrEqual(0.05)
})

it('row 44: above 100 ft it leaves contact, however slow', () => {
  expectOutOfContact(from(above100, BLIP_S + 0.05), 'at 101 ft')
  expectRest(from(above100, EVENT_S), 29, 'throughout')
})

it('row 45: steady at 99 ft it has a raised rest, at 101 ft none', () => {
  expectInContact(from(seenAt99, 6), 'at 99 ft')
  expectRest(from(seenAt99, 6), 99, 'at 99 ft')
  expectOutOfContact(from(seenAt101, 1), 'at 101 ft')
  expectRest(from(seenAt101, 1), null, 'at 101 ft')
})

it('row 46: out of contact the raised rest does not follow the samples', () => {
  const air = from(sinksBack, LIFTOFF_S + 1)
  expect(air.some((f) => isAt(f.ft, 80)) && isAt(last(sinksBack).ft, 40)).toBe(true)
  expectOutOfContact(air, 'airborne')
  expectRest(air, 29, 'airborne')
})

it('row 47: out of the draw radius and back, the raised rest is cleared', () => {
  expectRest(between(leavesRadius, EVENT_S, AWAY_S[0]), 29, 'before')
  expect(between(leavesRadius, AWAY_S[0] + 0.1, AWAY_S[1]).every((f) => Number.isNaN(f.drawnFt))).toBe(true)
  expectRest(from(leavesRadius, AWAY_S[0] + 0.1), REST_FT, 'away and back')
})

it("row 48: a frame naming a rotorcraft's type ends the raised rest", () => {
  expectRest(between(frameRotorcraft, EVENT_S, BLIP_S), 29, 'before')
  expectRest(from(frameRotorcraft, BLIP_S), REST_FT, 'after')
})

it("row 49: a raised rest ends lane B's memory, which decides nothing once it is over", () => {
  expect(between(laneBThenRaised, 6, LANE_B_JUMP_S - 1).every((f) => isAt(f.provisionalFt, 14))).toBe(true)
  const raised = between(laneBThenRaised, LANE_B_ROLL_S - 5, LANE_B_CLIMB_S + 9)
  expectRest(raised, 39, 'raised')
  expect(raised.filter((f) => f.provisionalFt !== null).length, "frames with lane B's resting height").toBe(0)
  const pass = from(laneBThenRaised, LANE_B_PASS_S)
  expectOutOfContact(pass, 'low pass')
  expectRest(pass, null, 'low pass')
})

it("row 50: the oldest sample's own speed does not count against the run", () => {
  const first = oldestFast.frames.find((f) => f.inContact === true)?.ms ?? Number.NaN
  expect(first).toBeGreaterThanOrEqual((SLOWS_S + 3) * 1000)
  expect(first).toBeLessThanOrEqual((SLOWS_S + 3) * 1000 + 2 * FRAME_MS)
})

it('row 51: the drawn height eases when the raised rest changes from 29 to 60 ft', () => {
  for (const r of [raisedAgain, raisedFromAir, raisedUnsampled]) {
    expect(last(r).restFt).toBeCloseTo(60, 3)
  }
  expect(worstExcessStep(from(raisedAgain, EVENT_S)) * FT, 'taxiing (m)').toBeLessThanOrEqual(MAX_STEP_M)
  expect(worstExcessStep(from(raisedFromAir, EVENT_S)) * FT, 'from the air (m)').toBeLessThanOrEqual(MAX_STEP_M)
  // Without a terrain sample the whole 31 ft shows, eased evenly over RESTING_HEIGHT_EASE_MS
  const evenStepM = ((60 - 29) * FT * FRAME_MS) / RESTING_HEIGHT_EASE_MS
  expect(worstExcessStep(from(raisedUnsampled, EVENT_S)) * FT, 'without terrain (m)').toBeLessThan(evenStepM + 0.05)
})

it('CCA988 is in contact from its jump to its liftoff and leaves it once', () => {
  const onGround = between(cca988, CCA_JUMP_S, CCA_LIFTOFF_S)
  expectInContact(onGround, 'from the jump to liftoff')
  const airborne = from(cca988, CCA_JUMP_S)
  expect(contactSwitches(airborne)).toBe(1)
  expect(last(cca988).inContact).toBe(false)
  const out = airborne.find((f) => f.inContact === false)?.ms ?? Number.NaN
  expect(out, 'the frame it leaves contact on').toBeLessThanOrEqual((CCA_LIFTOFF_S + 1.5) * 1000)
})
