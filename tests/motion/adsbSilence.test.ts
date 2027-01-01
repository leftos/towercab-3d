// @vitest-environment node
/**
 * An ADS-B aircraft that goes silent: a stopped one stands where it was last heard for 5 minutes, a taxi and a rollout
 * slow down, everything else carries on as reported, and all but the stopped go after 30 s.
 *
 * Time is in seconds from the last position's time, east in metres from the last position. Each position is 1 s old in
 * its answer, which takes no time, so display time is 5 s behind.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SOURCE_DISPLAY_DELAYS } from '@/constants/aircraft-timeline'
import { adsbObservations } from '@/services/adsbFeed'
import type { AdsbFeedContext, AdsbRecord } from '@/types/adsb'
import type { AircraftObservation, TimelineInterpolationResult } from '@/types/aircraft-timeline'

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

// The store graph loads cold at the top level, where collection runs it with no timeout (tests/setup/hookBudget.ts).
// vnasStore loads first so the store import cycle resolves in the order the app resolves it.
await import('@/stores/vnasStore')
const { useAircraftTimelineStore } = await import('@/stores/aircraftTimelineStore')
const { clearSourceClock } = await import('@/stores/timeline/sourceClock')
const { useReplayStore } = await import('@/stores/replayStore')
const { useVatsimStore } = await import('@/stores/vatsimStore')
const { useAircraftInterpolation } = await import('@/hooks/useAircraftInterpolation')
const { setInterpolationTerrainData } = await import('@/hooks/interpolation/terrainHeight')

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const FPS = 10
const LAT = 37.72
const LON = -122.22
const M_PER_DEG_LON = 111320 * Math.cos((LAT * Math.PI) / 180)
const FOOT = 0.3048
const MPS_PER_KT = 0.514444
const DELAY_S = 5
const TOLERANCE_M = 0.05
const TOLERANCE_KTS = 0.01
const PRUNE_EVERY_S = 10

interface Report {
  /** The position's time */
  t: number
  eastM: number
  ageS: number
  fields: Partial<AdsbRecord>
}

interface Plane {
  name: string
  type: string
  reports: Report[]
}

interface Frame {
  t: number
  states: Map<string, TimelineInterpolationResult>
}

interface Flown {
  toS: number
  source?: 'adsb' | 'realtraffic'
  /** Whether the prune runs every PRUNE_EVERY_S */
  prunes?: boolean
  onFrame?: (t: number, now: number) => void
}

/** An aircraft heard with these speeds (kt), one every `stepS`, the last of them at 0 s and 0 m, its nose to the east. */
function heard(speedsKts: number[], fields: (t: number) => Partial<AdsbRecord> = () => ({}), stepS = 2): Plane {
  const reports: Report[] = []
  let eastM = 0
  for (let i = speedsKts.length - 1; i >= 0; i--) {
    const t = (i - speedsKts.length + 1) * stepS
    const later = speedsKts[i + 1]
    if (later !== undefined) eastM -= ((speedsKts[i] + later) / 2) * MPS_PER_KT * stepS
    reports.unshift({ t, eastM, ageS: 1, fields: { gs: speedsKts[i], ...fields(t) } })
  }
  return { name: 'SILENT1', type: 'B738', reports }
}

/** The record of an airborne aircraft `heightFt` up at its last position, on its way at a vertical rate (ft/min) */
const airborne = (heightFt: number, rate: number) => (t: number) => {
  const height = heightFt + (rate * t) / 60
  return { alt_baro: height, alt_geom: height, baro_rate: rate }
}

function recordOf({ name, type }: Plane, { eastM, ageS, fields }: Report): AdsbRecord {
  const lon = LON + eastM / M_PER_DEG_LON
  const base = { hex: name, flight: name, t: type, lat: LAT, lon, seen_pos: ageS }
  return { ...base, alt_baro: 'ground', alt_geom: 0, track: 90, true_heading: 90, ...fields }
}

/** The answers the reports come in, by their times, each with its records. */
function answersOf(planes: Plane[]): [number, AdsbRecord[]][] {
  const answers = new Map<number, AdsbRecord[]>()
  for (const plane of planes) {
    for (const report of plane.reports) {
      const atS = report.t + report.ageS
      answers.set(atS, [...(answers.get(atS) ?? []), recordOf(plane, report)])
    }
  }
  return [...answers].sort(([a], [b]) => a - b)
}

/** Feeds the planes to the store as they are received, draws them at FPS up to `toS`. */
function fly(planes: Plane[], { toS, source = 'adsb', prunes = false, onFrame }: Flown): Frame[] {
  const store = useAircraftTimelineStore.getState()
  const context: AdsbFeedContext = { receivedAtMs: 0, fieldElevationM: null, altimeterHpa: null, memory: new Map() }
  const answers = answersOf(planes)
  const frames: Frame[] = []
  for (let f = Math.floor(answers[0][0]) * FPS; f <= toS * FPS; f++) {
    const t = f / FPS
    const now = T0 + Math.round(t * 1000)
    vi.setSystemTime(now)
    for (let next = answers[0]; next && next[0] <= t; next = answers[0]) {
      answers.shift()
      context.receivedAtMs = now
      const batch = adsbObservations(next[1], T0 / 1000 + next[0], context)
      if (source !== 'adsb') {
        for (const { observation } of batch) {
          Object.assign(observation, { source, displayDelay: SOURCE_DISPLAY_DELAYS[source], answeredAt: undefined })
        }
      }
      store.addObservationBatch(batch)
    }
    if (prunes && f % (PRUNE_EVERY_S * FPS) === 0) store.pruneStaleAircraft()
    onFrame?.(t, now)
    frames.push({ t, states: store.getInterpolatedStates(now, null) })
  }
  return frames
}

function stateAt(frames: Frame[], t: number, name = 'SILENT1'): TimelineInterpolationResult {
  const state = frames.find((frame) => frame.t === t)?.states.get(name)
  if (!state) throw new Error(`${name} is not drawn at ${t} s`)
  return state
}

const eastOf = ({ longitude }: { longitude: number }) => (longitude - LON) * M_PER_DEG_LON

/** The aircraft is drawn at a second so far east of its last position, at a speed. */
function expectAt(state: TimelineInterpolationResult, eastM: number, speedKts: number): void {
  expect(Math.abs(eastOf(state) - eastM), `${eastOf(state)} m east, not ${eastM}`).toBeLessThanOrEqual(TOLERANCE_M)
  expect(Math.abs(state.groundspeed - speedKts), `${state.groundspeed} kt`).toBeLessThanOrEqual(TOLERANCE_KTS)
}

/** Every frame from the moment display time passes the last position draws the aircraft standing there. */
function expectStands(frames: Frame[], name = 'SILENT1'): void {
  const silent = frames.filter(({ t }) => t > DELAY_S)
  expect(silent.length).toBeGreaterThan(0)
  for (const { t } of silent) expectAt(stateAt(frames, t, name), 0, 0)
}

function isKeptAt(silenceMs: number, name = 'SILENT1'): boolean {
  vi.setSystemTime(T0 + silenceMs)
  useAircraftTimelineStore.getState().pruneStaleAircraft()
  return useAircraftTimelineStore.getState().timelines.has(name)
}

/** The aircraft outlives a prune after exactly this silence, and none 1 ms later. */
function expectGoesAfter(silenceS: number): void {
  expect(isKeptAt(silenceS * 1000), `kept at ${silenceS} s`).toBe(true)
  expect(isKeptAt(silenceS * 1000 + 1), `kept 1 ms after ${silenceS} s`).toBe(false)
}

const stopped = () => heard([0, 0, 0])
const taxi = () => heard([15, 15, 15, 15])
const approach = () => heard([140, 140, 140], airborne(500, -700))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(T0)
  useAircraftTimelineStore.getState().clear()
})

afterEach(() => {
  useReplayStore.setState({ playbackMode: 'live' })
  vi.useRealTimers()
})

describe('on the ground', () => {
  it('a stopped aircraft stands through its silence', () => {
    const frames = fly([stopped()], { toS: 300 })
    expectStands(frames)
    const silent = frames.filter(({ t }) => t > DELAY_S).map(({ t }) => stateAt(frames, t))
    expect(new Set(silent.map(({ groundTrack }) => groundTrack))).toEqual(new Set([null]))
    expect(new Set(silent.map(({ isExtrapolating }) => isExtrapolating))).toEqual(new Set([false]))
    expectGoesAfter(300)
  })

  it.each([
    [0.9, 300],
    [1, 30],
  ])('0.9 kt is stopped and 1.0 kt is not: %d kt goes after %d s', (speedKts, goesAfterS) => {
    expectStands(fly([heard([speedKts, speedKts, speedKts])], { toS: 30 }))
    expectGoesAfter(goesAfterS)
  })

  /** 15 kt for 3 s, then 5 s slowing */
  function expectSlowsToStand(frames: Frame[], name?: string): void {
    expectAt(stateAt(frames, 8, name), 23.15, 15)
    expectAt(stateAt(frames, 10.5, name), 37.62, 7.5)
    for (const t of [13, 20, 30]) expectAt(stateAt(frames, t, name), 42.44, 0)
  }

  it('a silent taxiing aircraft slows to a stand', () => {
    expectSlowsToStand(fly([taxi()], { toS: 30 }))
    expectGoesAfter(30)
  })

  it('a taxi whose flag flickered off still slows', () => {
    const flickers = (t: number) => (t === 0 ? { alt_baro: 0 } : {})
    expectSlowsToStand(fly([heard([15, 15, 15, 15], flickers)], { toS: 30 }))
    expectGoesAfter(30)
  })

  it('a helicopter whose flag says airborne does not slow', () => {
    const lifted = heard([15, 15, 15, 15], (t) => (t === 0 ? { alt_baro: 0 } : {}))
    expectAt(stateAt(fly([{ ...lifted, type: 'R44' }], { toS: 30 }), 30), 192.92, 15)
  })

  it.each([
    { earlierS: 10, eastM: 42.44, speedKts: 0 },
    { earlierS: 10.1, eastM: 192.92, speedKts: 15 },
  ])('a taxi flagged airborne was on the ground $earlierS s before', ({ earlierS, eastM, speedKts }) => {
    const plane = heard([15, 15], (t) => (t === 0 ? { alt_baro: 0 } : {}), earlierS)
    expectAt(stateAt(fly([plane], { toS: 30 }), 30), eastM, speedKts)
  })

  it.each([
    { groundS: 10, eastM: 42.44, speedKts: 0 },
    { groundS: 10.1, eastM: 192.92, speedKts: 15 },
  ])('a taxi flagged airborne twice was on the ground $groundS s before', ({ groundS, eastM, speedKts }) => {
    const plane = heard([15, 15, 15], (t) => (t === -4 ? {} : { alt_baro: 0 }))
    plane.reports[0].t = -groundS
    plane.reports[0].eastM = -groundS * 15 * MPS_PER_KT
    expectAt(stateAt(fly([plane], { toS: 30 }), 30), eastM, speedKts)
  })

  it('a silent takeoff roll under 30 kt is not braked', () => {
    const frames = fly([heard([5, 15, 25], undefined, 3)], { toS: 30 })
    expectAt(stateAt(frames, 30), 321.53, 25)
    expectGoesAfter(30)
  })

  it('a silent takeoff roll keeps its speed', () => {
    const frames = fly([heard([50, 60, 70, 80])], { toS: 30 })
    expectAt(stateAt(frames, 30), 1028.89, 80)
    expectGoesAfter(30)
  })

  it('a silent rollout slows by 3 kt a second', () => {
    const frames = fly([heard([104, 96, 88, 80])], { toS: 30 })
    expectAt(stateAt(frames, 16), 375.54, 50)
    expectAt(stateAt(frames, 30), 584.41, 8)
    expectGoesAfter(30)
  })

  it.each([
    { speedsKts: [42, 45], eastM: 578.75, drawnKts: 45 },
    { speedsKts: [80, 80], eastM: 1028.89, drawnKts: 80 },
    { speedsKts: [80, 78], eastM: 558.69, drawnKts: 6 },
  ])('a silent roll slows only after its speed fell: $speedsKts kt', ({ speedsKts, eastM, drawnKts }) => {
    expectAt(stateAt(fly([heard(speedsKts)], { toS: 30 }), 30), eastM, drawnKts)
  })

  it('an aircraft that crept 100 m in 240 s with no speed given is not held', () => {
    const plane = heard([0, 0], () => ({ gs: undefined }), 240)
    plane.reports[0].eastM = -100
    expectStands(fly([plane], { toS: 30 }))
    expectGoesAfter(30)
  })

  it('an aircraft with no speed ever given is not held', () => {
    expectStands(fly([heard([0], () => ({ gs: undefined }))], { toS: 30 }))
    expectGoesAfter(30)
  })

  it('a silent pushback goes on backwards', () => {
    const plane = heard([3, 3, 3])
    for (const report of plane.reports) report.eastM = -report.eastM
    const frames = fly([plane], { toS: 30 })
    expectAt(stateAt(frames, 30), -8.49, 0)
    expect(stateAt(frames, 30).heading).toBe(90)
    expectGoesAfter(30)
  })
})

describe('in the air', () => {
  function expectLowerBy(state: TimelineInterpolationResult, feet: number): void {
    expect(Math.abs(state.altitude - (500 - feet) * FOOT)).toBeLessThanOrEqual(TOLERANCE_M)
  }

  it('a silent approach flies on down', () => {
    const frames = fly([approach()], { toS: 30 })
    expectAt(stateAt(frames, 15), 720.22, 140)
    expectLowerBy(stateAt(frames, 15), 116.67)
    expectAt(stateAt(frames, 30), 1800.55, 140)
    expectLowerBy(stateAt(frames, 30), 291.67)
    expectGoesAfter(30)
  })

  it('a silent flare ends on the runway', () => {
    useVatsimStore.setState({ referencePosition: { latitude: LAT, longitude: LON } })
    const drawn = useAircraftInterpolation()
    const heights: { t: number; heightM: number; speedKts: number }[] = []
    const onFrame = (t: number, now: number) => {
      const before = drawn.get('SILENT1')
      const place = { latitude: before?.interpolatedLatitude ?? LAT, longitude: before?.interpolatedLongitude ?? LON }
      setInterpolationTerrainData(new Map([['SILENT1', { height: 0, slopeDegrees: 0, ...place, paired: null }]]), 0)
      const frame = rafCallback
      rafCallback = null
      if (!frame) throw new Error('interpolation loop did not re-arm requestAnimationFrame')
      frame(now)
      const entry = drawn.get('SILENT1')
      if (entry) heights.push({ t, heightM: entry.interpolatedAltitude, speedKts: entry.interpolatedGroundspeed })
    }
    fly([heard([130, 130, 130], airborne(20, -200))], { toS: 30, onFrame })
    const landed = heights.filter(({ t }) => t >= DELAY_S + 6)
    expect(landed.length).toBe(191)
    // On the terrain is within the 0.1 m the drawing keeps aircraft over it
    expect(landed.filter(({ heightM }) => Math.abs(heightM) > 0.12)).toEqual([])
    expect(landed.filter(({ speedKts }) => Math.abs(speedKts - 130) > TOLERANCE_KTS)).toEqual([])
    expectGoesAfter(30)
  })

  it('a silent hover stays put and is not held', () => {
    const frames = fly([{ ...heard([0, 0, 0], airborne(500, 0)), type: 'R44' }], { toS: 30 })
    expectStands(frames)
    expectLowerBy(stateAt(frames, 30), 0)
    expectGoesAfter(30)
  })
})

describe('how long it stays', () => {
  it.each([
    { positionAgeS: 50, isKept: false },
    { positionAgeS: 1, isKept: true },
  ])('an old first position counts as silence: one $positionAgeS s old on arrival', ({ positionAgeS, isKept }) => {
    const plane = heard([140], airborne(500, 0))
    plane.reports[0].ageS = positionAgeS
    fly([plane], { toS: positionAgeS })
    expect(isKeptAt(positionAgeS * 1000)).toBe(isKept)
  })

  it.each([
    { what: 'stopped', plane: stopped, silenceS: 300 },
    { what: 'taxiing', plane: taxi, silenceS: 30 },
  ])('silence counts from the receipt while the clock is not known: $what', ({ plane, silenceS }) => {
    fly([plane()], { toS: 2 })
    clearSourceClock()
    expectGoesAfter(silenceS + 1)
  })

  it.each([
    { what: 'stopped', plane: stopped, endS: 60 },
    { what: 'taxiing', plane: taxi, endS: 0 },
  ])('a drop of adsb ends the record of a $what aircraft at $endS s', ({ plane, endS }) => {
    const store = useAircraftTimelineStore.getState()
    const other: AircraftObservation = {
      latitude: LAT,
      longitude: LON,
      altitude: 0,
      heading: 90,
      groundspeed: 0,
      groundTrack: null,
      headingIsTrue: true,
      onGround: null,
      pitch: null,
      roll: null,
      verticalRate: null,
      observedAt: T0 - 20_000,
      receivedAt: T0 - 19_000,
      source: 'vatsim',
      displayDelay: SOURCE_DISPLAY_DELAYS.vatsim,
    }
    store.addObservation('SILENT1', other, {
      cid: 1,
      aircraftType: 'B738',
      transponder: '',
      departure: null,
      arrival: null,
    })
    fly([plane()], { toS: 60 })
    store.dropSourceObservations('adsb', ['SILENT1'])
    const recorded = store.getRecordedTimelines().get('SILENT1')?.observations.filter(({ source }) => source === 'adsb')
    expect(recorded?.at(-1)?.sourceEnd).toEqual({ at: T0 + endS * 1000, gone: false })
  })

  it('a stall takes the moving aircraft and leaves the stopped', () => {
    const planes = [
      { ...stopped(), name: 'STOP1' },
      { ...taxi(), name: 'TAXI1' },
      { ...approach(), name: 'FINAL1' },
    ]
    const frames = fly(planes, { toS: 60, prunes: true })
    expectStands(frames, 'STOP1')
    expectAt(stateAt(frames, 10.5, 'TAXI1'), 37.62, 7.5)
    expectAt(stateAt(frames, 30, 'TAXI1'), 42.44, 0)
    expectAt(stateAt(frames, 30, 'FINAL1'), 1800.55, 140)
    const after = frames.filter(({ t }) => t >= 40)
    expect(new Set(after.flatMap(({ states }) => [...states.keys()]))).toEqual(new Set(['STOP1']))
  })

  it('a parked aircraft below the ellipsoid is held at its height', () => {
    const frames = fly([heard([0, 0, 0], () => ({ alt_geom: -28.5 / FOOT }))], { toS: 200 })
    expectStands(frames)
    expect(stateAt(frames, 200).altitude).toBeCloseTo(-28.5, 6)
    expect(isKeptAt(200_000)).toBe(true)
  })

  it('a replay stands a stopped adsb aircraft until the prune took it from live', () => {
    const live = fly([stopped()], { toS: 300 })
    const drawnAt = (t: number) =>
      useAircraftTimelineStore
        .getState()
        .getInterpolatedStates(T0 + t * 1000, null)
        .get('SILENT1')
    expectGoesAfter(300)
    const afterPruneS = 300.001
    expect(drawnAt(afterPruneS)).toBeUndefined()
    useReplayStore.setState({ playbackMode: 'replay' })
    for (const t of [10, 100, 200, 300]) {
      const state = drawnAt(t)
      if (!state) throw new Error(`not drawn at ${t} s`)
      const shownLive = stateAt(live, t)
      expect(state.displayTime).toBeCloseTo(shownLive.displayTime, 3)
      expect(shownLive.displayTime).toBeCloseTo(T0 + (t - DELAY_S) * 1000, 3)
      expectAt(shownLive, 0, 0)
      expectAt(state, 0, 0)
    }
    expect(drawnAt(afterPruneS)).toBeUndefined()
  })
})

describe('the same samples from RealTraffic', () => {
  /** Kept for 30 s from the receipt, 1 s after the position's time */
  const GOES_AFTER_S = 31

  it('a stopped aircraft is extrapolated in place and goes after 30 s', () => {
    const frames = fly([stopped()], { toS: GOES_AFTER_S, source: 'realtraffic' })
    expectStands(frames)
    expect(stateAt(frames, 30).isExtrapolating).toBe(true)
    expectGoesAfter(GOES_AFTER_S)
  })

  it('a taxiing aircraft keeps its speed and goes after 30 s', () => {
    const frames = fly([taxi()], { toS: GOES_AFTER_S, source: 'realtraffic' })
    for (const t of [8, 10.5, 13, 30]) {
      const state = stateAt(frames, t)
      expectAt(state, (15 * MPS_PER_KT * (state.displayTime - T0)) / 1000, 15)
    }
    expectGoesAfter(GOES_AFTER_S)
  })
})
