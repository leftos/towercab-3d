// @vitest-environment node
/**
 * An ADS-B aircraft heard again after a silence moves to its new place when that is near and is redrawn there when it is
 * far, and is never drawn between its place and that of another source's aircraft under the same callsign.
 *
 * Time is in seconds from the last position's time before the silence, east in metres from that position. Each position is
 * 1 s old in its answer, which takes no time, so display time is 5 s behind and a new position is received 4 s before
 * display time reaches it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SOURCE_DISPLAY_DELAYS } from '@/constants/aircraft-timeline'
import { adsbObservations } from '@/services/adsbFeed'
import type { AdsbFeedContext, AdsbRecord } from '@/types/adsb'
import type {
  AircraftDataSource,
  AircraftObservation,
  DrawRange,
  TimelineInterpolationResult,
} from '@/types/aircraft-timeline'
import type { PilotData } from '@/types/vatsim'
import { haversineDistanceFt } from '@/utils/aircraft/geoMath'
import { angleDifference } from '@/utils/geoMath'

vi.mock('react', () => {
  const api = {
    useEffect: (fn: () => unknown) => {
      fn()
    },
    useState: <T>(v: T) => [v, () => {}],
  }
  return { ...api, default: api }
})

// The store graph loads cold at the top level, where collection runs it with no timeout (tests/setup/hookBudget.ts).
// vnasStore loads first so the store import cycle resolves in the order the app resolves it.
await import('@/stores/vnasStore')
const { useAircraftTimelineStore } = await import('@/stores/aircraftTimelineStore')
const { useReplayStore } = await import('@/stores/replayStore')
const { useVatsimStore } = await import('@/stores/vatsimStore')
const { isFarReturn } = await import('@/stores/timeline/adsbReturn')

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const FPS = 10
/** One degree on the sphere distances are measured on */
const M_PER_DEG_HAVERSINE = haversineDistanceFt(0, 0, 1, 0) * 0.3048
const LAT = 37.72
const LON = -122.22
const M_PER_DEG_LON = 111320 * Math.cos((LAT * Math.PI) / 180)
const FOOT = 0.3048
const MPS_PER_KT = 0.514444
const DELAY_S = 5
const TOLERANCE_M = 0.05
const TOLERANCE_KTS = 0.1
const PRUNE_EVERY_S = 10
const NAME = 'BACK1'
const METADATA = { cid: 1, aircraftType: 'B738', transponder: '', departure: null, arrival: null }

interface Report {
  /** The position's time */
  t: number
  eastM: number
  fields: Partial<AdsbRecord>
}

interface Frame {
  t: number
  state: TimelineInterpolationResult
}

interface Flown {
  /** The first frame; as the first report is received when omitted */
  fromS?: number
  toS: number
  source?: 'adsb' | 'realtraffic'
  /** Samples of another source, by the time they are received */
  others?: AircraftObservation[]
  range?: DrawRange
  /** Whether a frame is drawn at a second; every one when omitted */
  isDrawn?: (t: number) => boolean
  onFrame?: (t: number) => void
}

/** A run of reports, one every 2 s from `fromS` to `toS`, that starts at a place and goes east at a speed. */
function run(
  { fromS, toS, eastM, kts }: { fromS: number; toS: number; eastM: number; kts: number },
  fields: Partial<AdsbRecord> = {},
): Report[] {
  const reports: Report[] = []
  for (let t = fromS; t <= toS; t += 2) {
    reports.push({ t, eastM: eastM + (t - fromS) * kts * MPS_PER_KT, fields: { gs: kts, ...fields } })
  }
  return reports
}

/** Last heard at 0 s and 0 m, standing */
const stopped = () => run({ fromS: -4, toS: 0, eastM: 0, kts: 0 })
/** Last heard at 0 s and 0 m, at a steady speed */
const moving = (kts: number, fields: Partial<AdsbRecord> = {}) =>
  run({ fromS: -6, toS: 0, eastM: -6 * kts * MPS_PER_KT, kts }, fields)
/** Heard again from `atS` on, for 10 s */
const back = (atS: number, eastM: number, kts: number, fields: Partial<AdsbRecord> = {}) =>
  run({ fromS: atS, toS: atS + 10, eastM, kts }, fields)

const inTheAir = (heightFt: number) => ({ alt_baro: heightFt, alt_geom: heightFt, baro_rate: 0 })

function recordOf({ eastM, fields }: Report): AdsbRecord {
  const lon = LON + eastM / M_PER_DEG_LON
  const base = { hex: NAME, flight: NAME, t: 'B738', lat: LAT, lon, seen_pos: 1 }
  return { ...base, alt_baro: 'ground', alt_geom: 0, track: 90, true_heading: 90, ...fields }
}

/** Feeds the reports to the store as they are received, prunes it as the app does, and draws the aircraft at FPS. */
function fly(reports: Report[], { fromS, toS, source = 'adsb', others = [], range, isDrawn, onFrame }: Flown): Frame[] {
  const store = useAircraftTimelineStore.getState()
  const context: AdsbFeedContext = { receivedAtMs: 0, fieldElevationM: null, altimeterHpa: null, memory: new Map() }
  const waiting = [...reports]
  const waitingOthers = [...others]
  const frames: Frame[] = []
  for (let f = Math.floor(fromS ?? reports[0].t + 1) * FPS; f <= toS * FPS; f++) {
    const t = f / FPS
    const now = T0 + Math.round(t * 1000)
    vi.setSystemTime(now)
    for (let next = waiting[0]; next && next.t + 1 <= t; next = waiting[0]) {
      waiting.shift()
      context.receivedAtMs = now
      const batch = adsbObservations([recordOf(next)], T0 / 1000 + next.t + 1, context)
      if (source !== 'adsb') {
        for (const { observation } of batch) {
          Object.assign(observation, { source, displayDelay: SOURCE_DISPLAY_DELAYS[source], answeredAt: undefined })
        }
      }
      store.addObservationBatch(batch)
    }
    for (let next = waitingOthers[0]; next && next.receivedAt <= now; next = waitingOthers[0]) {
      waitingOthers.shift()
      store.addObservation(NAME, next, METADATA)
    }
    if (source === 'adsb' && f % (PRUNE_EVERY_S * FPS) === 0) store.pruneStaleAircraft()
    onFrame?.(t)
    if (isDrawn && !isDrawn(t)) continue
    const state = store.getInterpolatedStates(now, range ?? null).get(NAME)
    if (state) frames.push({ t, state })
  }
  return frames
}

const eastOf = ({ state }: Frame) => (state.longitude - LON) * M_PER_DEG_LON

function frameAt(frames: Frame[], t: number): Frame {
  const frame = frames.find((one) => one.t === t)
  if (!frame) throw new Error(`not drawn at ${t} s`)
  return frame
}

function expectEast(frames: Frame[], t: number, eastM: number): void {
  const drawnM = eastOf(frameAt(frames, t))
  expect(Math.abs(drawnM - eastM), `${drawnM} m east at ${t} s, not ${eastM}`).toBeLessThanOrEqual(TOLERANCE_M)
}

const within = (frames: Frame[], fromS: number, toS: number) => frames.filter(({ t }) => t >= fromS && t <= toS)

/** The speed the aircraft moves at from each frame to the next (kt), none of them left out */
function speedsOf(frames: Frame[]): number[] {
  expect(frames.length).toBeGreaterThan(1)
  return frames.slice(1).map((frame, i) => {
    expect(frame.t - frames[i].t).toBeCloseTo(1 / FPS, 6)
    return ((eastOf(frame) - eastOf(frames[i])) * FPS) / MPS_PER_KT
  })
}

/** Every frame from one second to another moves the aircraft at this speed */
function expectSpeed(frames: Frame[], fromS: number, toS: number, kts: number): void {
  const off = speedsOf(within(frames, fromS, toS)).filter((speed) => Math.abs(speed - kts) > TOLERANCE_KTS)
  expect(off, `not ${kts} kt from ${fromS} to ${toS} s`).toEqual([])
}

function turnsOf(frames: Frame[]): number[] {
  return frames
    .slice(1)
    .map(({ state }, i) => Math.abs(angleDifference(frames[i].state.heading, state.heading)) * FPS)
}

/** Heard again at 120 s, 5 m away: it stands until 3 s before display time reaches that report, then moves there */
function expectMovesOver3S(frames: Frame[], atS: number, eastM: number): void {
  expectSpeed(frames, atS - 60, atS + 2, 0)
  expectEast(frames, atS + 2, 0)
  expectSpeed(frames, atS + 2, atS + 5, eastM / 3 / MPS_PER_KT)
  expectEast(frames, atS + 5, eastM)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(T0)
  useReplayStore.setState({ playbackMode: 'live' })
  useVatsimStore.setState({ allPilots: [], lastVatsimTimestamp: 0, isPolling: false, lastUpdate: null })
  useAircraftTimelineStore.getState().clear()
})

afterEach(() => {
  useReplayStore.setState({ playbackMode: 'live' })
  vi.useRealTimers()
})

/** Where a RealTraffic aircraft is drawn that is heard 200 m away after 120 s: it moves there in the 2 s it has */
const GLIDE = [
  [121, 8.16],
  [122, 97.96],
  [123, 187.76],
  [124, 197.71],
  [125, 199.7],
  [126, 199.94],
  [130, 200],
] as const

describe('a stopped aircraft', () => {
  it('back at the same spot after 120 s', () => {
    const frames = fly([...stopped(), ...back(120, 2, 0)], { toS: 135 })
    expect(Math.max(...speedsOf(within(frames, 10, 135)).map(Math.abs))).toBeLessThan(1.5)
    expectEast(frames, 130, 2)
  })

  it.each([5, -5, -45])('back %d m away after 120 s', (eastM) => {
    expectMovesOver3S(fly([...stopped(), ...back(120, eastM, 0)], { toS: 135 }), 120, eastM)
  })

  it.each([0, 5])('back turned by 90 degrees after 120 s, %d m away', (eastM) => {
    const frames = fly([...stopped(), ...back(120, eastM, 0, { true_heading: 180 })], { toS: 135 })
    expect(frameAt(frames, 122).state.heading).toBeCloseTo(90, 6)
    expect(Math.max(...turnsOf(within(frames, 10, 135)))).toBeLessThanOrEqual(12 + 1e-6)
    expect(frameAt(frames, 135).state.heading).toBeCloseTo(180, 6)
  })

  it('back turned by 30 degrees turns with the way there', () => {
    const frames = fly([...stopped(), ...back(120, 5, 0, { true_heading: 120 })], { toS: 135 })
    expect(frameAt(frames, 122).state.heading).toBeCloseTo(90, 6)
    expect(frameAt(frames, 125).state.heading).toBeCloseTo(120, 6)
  })

  it('back 200 m away after 120 s', () => {
    const frames = fly([...stopped(), ...back(120, 200, 0)], { toS: 135 })
    expectSpeed(frames, 10, 120.9, 0)
    expectEast(frames, 120.9, 0)
    expectEast(frames, 121, 193.33)
    expectSpeed(frames, 121, 125, 200 / 120 / MPS_PER_KT)
    expectEast(frames, 125, 200)
    expectSpeed(frames, 125, 135, 0)
  })

  it('back airborne after 120 s', () => {
    const frames = fly([...stopped(), ...back(120, 3000, 150, inTheAir(1000))], { toS: 134 })
    expectSpeed(frames, 10, 120.9, 0)
    expect(frameAt(frames, 120.9).state.altitude).toBeCloseTo(0, 6)
    expectEast(frames, 121, 2900)
    expect(frameAt(frames, 121).state.altitude).toBeGreaterThanOrEqual((1000 * FOOT * 116) / 120)
    expect(frameAt(frames, 121).state.altitude).toBeLessThanOrEqual(1000 * FOOT)
    expect(frameAt(frames, 121).state.onGround).toBe(false)
    expectSpeed(frames, 121, 125, 3000 / 120 / MPS_PER_KT)
    expectSpeed(frames, 125, 134, 150)
  })

  it('back airborne near by lifts on the way', () => {
    const frames = fly([...stopped(), ...back(120, 5, 0, inTheAir(120))], { toS: 135 })
    expectMovesOver3S(frames, 120, 5)
    expect(frameAt(frames, 122).state.altitude).toBeCloseTo(0, 6)
    const climbs = within(frames, 122, 125).map(({ state }) => state.altitude)
    const steps = climbs.slice(1).map((height, i) => height - climbs[i])
    expect(Math.max(...steps)).toBeLessThan(2.5)
    expect(climbs.at(-1)).toBeCloseTo(120 * FOOT, 3)
  })

  it('a stopped aircraft back at 299 s keeps its timeline and its name', () => {
    const reports = [...stopped(), ...back(299, 5, 0)]
    const frames = fly(reports, { toS: 314 })
    expect(frames.length, 'drawn in every frame').toBe((314 + 3) * FPS + 1)
    expectMovesOver3S(frames, 299, 5)
    expect([...useAircraftTimelineStore.getState().timelines.keys()]).toEqual([NAME])
  })

  it.each([
    { eastM: 49, isRedrawn: false },
    { eastM: 50, isRedrawn: false },
    { eastM: 51, isRedrawn: true },
  ])('back $eastM m away with no speed: redrawn $isRedrawn', ({ eastM, isRedrawn }) => {
    const frames = fly([...stopped(), ...back(120, eastM, 0)], { toS: 135 })
    if (!isRedrawn) return expectMovesOver3S(frames, 120, eastM)
    expectEast(frames, 120.9, 0)
    expectEast(frames, 121, (eastM * 116) / 120)
  })

  it('back far away with its speed missing is redrawn', () => {
    const frames = fly([...stopped(), ...back(120, 200, 0, { gs: undefined })], { toS: 125 })
    expectEast(frames, 120.9, 0)
    expectEast(frames, 121, 193.33)
  })

  it('heard again before display time reaches its first new report is not judged again', () => {
    const frames = fly([...stopped(), ...back(120, 75, 20)], { toS: 130 })
    expect(useAircraftTimelineStore.getState().timelines.get(NAME)?.observations.length).toBeGreaterThan(4)
    expectMovesOver3S(frames, 120, 75)
  })

  it.each([
    // What 3 s of its speed cover, and 50 m
    { eastM: 75, kts: 15, isRedrawn: true },
    { eastM: 73, kts: 15, isRedrawn: false },
    { eastM: 85, kts: 20, isRedrawn: true },
    // Twice what 3 s of its speed cover: 185.2 m
    { eastM: 187, kts: 60, isRedrawn: true },
    { eastM: 185, kts: 60, isRedrawn: false },
  ])('back $eastM m away at $kts kt: redrawn $isRedrawn', ({ eastM, kts, isRedrawn }) => {
    const frames = fly([...stopped(), ...back(120, eastM, kts)], { toS: 130 })
    if (!isRedrawn) return expectMovesOver3S(frames, 120, eastM)
    expectEast(frames, 120.9, 0)
    expectEast(frames, 121, (eastM * 116) / 120)
  })

  it.each([14, 16])('back on its takeoff roll after %d s', (atS) => {
    // 2 m/s2 from the last report on; the next report is 2 s after the first
    const roll = [atS, atS + 2].map((t) => ({ t, eastM: t * t, fields: { gs: (2 * t) / MPS_PER_KT } }))
    const frames = fly([...stopped(), ...roll], { toS: atS + 7 })
    expectEast(frames, atS + 0.9, 0)
    expectEast(frames, atS + 1, (atS * atS * (atS - 4)) / atS)
    expect(Math.max(...speedsOf(within(frames, atS + 1, atS + 7)))).toBeLessThan(66 + TOLERANCE_KTS)
  })

  it.each([
    { eastM: 200, kts: 60, heightFt: 800 },
    { eastM: 150, kts: 60, heightFt: 300 },
    { eastM: 30, kts: 10, heightFt: 201 },
  ])('back $heightFt ft up and $eastM m away is redrawn in the air', ({ eastM, kts, heightFt }) => {
    const frames = fly([...stopped(), ...back(120, eastM, kts, inTheAir(heightFt))], { toS: 125 })
    expectEast(frames, 120.9, 0)
    expectEast(frames, 121, (eastM * 116) / 120)
    expect(frameAt(frames, 120.9).state.altitude).toBeCloseTo(0, 6)
    expect(frameAt(frames, 121).state.altitude).toBeGreaterThanOrEqual((heightFt * FOOT * 116) / 120)
  })

  it.each([100, 199])('back %d ft up and 30 m away moves there, its height with it', (heightFt) => {
    const frames = fly([...stopped(), ...back(120, 30, 10, inTheAir(heightFt))], { toS: 125 })
    expectMovesOver3S(frames, 120, 30)
    expect(frameAt(frames, 122).state.altitude).toBeCloseTo(0, 6)
    const heights = within(frames, 122, 125).map(({ state }) => state.altitude)
    const steps = heights.slice(1).map((height, i) => (height - heights[i]) * FPS)
    expect(Math.max(...steps)).toBeLessThan(1.5 * ((heightFt * FOOT) / 3))
    expect(heights.at(-1)).toBeCloseTo(heightFt * FOOT, 3)
  })

  it('back 200 m away while no frame was drawn is redrawn on the first one', () => {
    const isDrawn = (t: number) => t <= 4.9 || t >= 121.9
    const frames = fly([...stopped(), ...back(120, 200, 0)], { toS: 135, isDrawn })
    expectEast(frames, 4.9, 0)
    expectEast(frames, 121.9, (200 * 116.9) / 120)
    expectSpeed(frames, 121.9, 125, 200 / 120 / MPS_PER_KT)
  })

  it('a short frame gap in the middle of its move does not end the move', () => {
    const isDrawn = (t: number) => t <= 123 || t >= 123.5
    const frames = fly([...stopped(), ...back(120, 45, 0)], { toS: 135, isDrawn })
    expectEast(frames, 123, 15)
    expectEast(frames, 123.5, 22.5)
    expectSpeed(frames, 123.5, 125, 15 / MPS_PER_KT)
    expectEast(frames, 125, 45)
  })

  it('a long frame gap after it was redrawn leaves it on its line', () => {
    const isDrawn = (t: number) => t <= 121 || t >= 123.5
    const frames = fly([...stopped(), ...back(120, 200, 0, { true_heading: 180 })], { toS: 135, isDrawn })
    expect(frameAt(frames, 120.9).state.heading).toBeCloseTo(90, 6)
    expect(within(frames, 121, 135).filter(({ state }) => Math.abs(state.heading - 180) > 1e-6)).toEqual([])
    expect(eastOf(frameAt(frames, 123.5))).toBeGreaterThan(193)
  })

  it('silent again right after its return is judged anew', () => {
    const once = (t: number, eastM: number) => run({ fromS: t, toS: t, eastM, kts: 0 })
    const frames = fly([...stopped(), ...once(120, 200), ...once(200, 205), ...once(280, 405)], { toS: 290 })
    expectEast(frames, 120.9, 0)
    expectEast(frames, 121, 193.33)
    expectSpeed(frames, 125, 202, 0)
    expectEast(frames, 205, 205)
    expectEast(frames, 280.9, 205)
    expectEast(frames, 281, 205 + (200 * 76) / 80)
  })

  it('redrawn while the camera follows it is drawn as any other', () => {
    const reports = () => [...stopped(), ...back(120, 200, 0)]
    const placesOf = (frames: Frame[]) => frames.map(({ t, state }) => [t, state.longitude, state.heading])
    const alone = placesOf(fly(reports(), { toS: 130 }))
    useAircraftTimelineStore.getState().clear()
    const range: DrawRange = { latitude: 0, longitude: 0, radiusNM: 5, keepCallsigns: new Set([NAME]) }
    expect(placesOf(fly(reports(), { toS: 130, range }))).toEqual(alone)
  })

  it('the same samples from RealTraffic glide as before', () => {
    const frames = fly([...stopped(), ...back(120, 200, 0)], { toS: 135, source: 'realtraffic' })
    expectSpeed(frames, 10, 120.9, 0)
    for (const [t, eastM] of GLIDE) expectEast(frames, t, eastM)
  })
})

it.each([
  { northM: 49.99, kts: 0, ramps: true, isFar: false },
  { northM: 50.01, kts: 0, ramps: true, isFar: true },
  // 100 kt covers 154.33 m in 3 s and 205.78 m in 4 s
  { northM: 308.6, kts: 100, ramps: true, isFar: false },
  { northM: 308.7, kts: 100, ramps: true, isFar: true },
  { northM: 411.5, kts: 100, ramps: false, isFar: false },
  { northM: 411.6, kts: 100, ramps: false, isFar: true },
  // 4,000 ft/min climbs 200 ft in 3 s
  { upFt: 199.99, kts: 0, ramps: true, isFar: false },
  { upFt: 200.01, kts: 0, ramps: true, isFar: true },
  { upFt: -199.99, kts: 0, ramps: true, isFar: false },
  { upFt: -200.01, kts: 0, ramps: true, isFar: true },
  { upFt: 1500, kts: 0, ramps: false, isFar: false },
  // With 1 s left it has only that
  { northM: 60, kts: 20, leftMs: 1000, ramps: true, isFar: false },
  { northM: 61, kts: 20, leftMs: 1000, ramps: true, isFar: true },
  { upFt: 66, kts: 0, leftMs: 1000, ramps: true, isFar: false },
  { upFt: 67, kts: 0, leftMs: 1000, ramps: true, isFar: true },
])('the far limit: %o', ({ northM = 0, upFt = 0, kts, leftMs = 4000, ramps, isFar }) => {
  const latitude = LAT + northM / M_PER_DEG_HAVERSINE
  const report = { ...sampleOf('adsb', 0, 1, 0), latitude, altitude: upFt * FOOT, groundspeed: kts }
  expect(isFarReturn(sampleOf('adsb', 0, 1, 0), report, { leftMs, ramps, wasMoving: false })).toBe(isFar)
})

describe('a moving aircraft', () => {
  it('a taxi back 85 m on at 20 kt catches up in the 4 s it has', () => {
    // It has slowed to a stand 5.5 s of its speed on
    const standsM = 5.5 * 20 * MPS_PER_KT
    const frames = fly([...moving(20), ...back(20, standsM + 85, 20)], { toS: 27 })
    expectEast(frames, 20.9, standsM)
    expectSpeed(frames, 20.9, 25, 85 / 4.1 / MPS_PER_KT)
    expectEast(frames, 25, standsM + 85)
  })

  it('back behind the place it was flown to is redrawn, never moved backwards', () => {
    // It braked at 3 kt a second from its last report on, 25 s ago, but its flag still said airborne
    const last = moving(140, inTheAir(0))
    const frames = fly([...last, ...back(25, 1318, 65)], { toS: 36 })
    expectEast(frames, 25.9, 140 * MPS_PER_KT * 20.9)
    expectEast(frames, 26, (1318 * 21) / 25)
    expect(Math.min(...speedsOf(within(frames, 26, 36)))).toBeGreaterThan(0)
  })

  it('a taxi that stopped behind the place it was drawn at is redrawn there', () => {
    const frames = fly([...moving(15), ...back(20, 5, 0)], { toS: 32 })
    expectEast(frames, 20.9, 42.44)
    expectEast(frames, 21, 4)
    expect(Math.min(...speedsOf(within(frames, 21, 32)))).toBeGreaterThanOrEqual(-TOLERANCE_KTS)
    expectEast(frames, 32, 5)
  })

  it('a taxi back round a bend is redrawn on the heading it has there', () => {
    const frames = fly([...moving(15), ...back(20, 154, 15, { true_heading: 180, track: 90 })], { toS: 30 })
    expect(frameAt(frames, 20.9).state.heading).toBeCloseTo(90, 6)
    expect(within(frames, 21, 30).filter(({ state }) => Math.abs(state.heading - 180) > 1e-6)).toEqual([])
  })

  it.each([
    { behindM: 9, isRedrawn: false },
    { behindM: 11, isRedrawn: true },
  ])('a taxi back $behindM m behind: redrawn $isRedrawn', ({ behindM, isRedrawn }) => {
    const reportM = 42.44 - behindM
    const frames = fly([...moving(15), ...back(20, reportM, 0)], { toS: 32 })
    if (isRedrawn) return expectEast(frames, 21, (reportM * 16) / 20)
    expectSpeed(frames, 20.9, 25, -behindM / 4.1 / MPS_PER_KT)
    expectEast(frames, 25, reportM)
  })

  it('a go-around during the silence climbs to its height, not redrawn there', () => {
    const last = moving(140, inTheAir(500))
    const frames = fly([...last, ...back(20, 20 * 140 * MPS_PER_KT, 140, inTheAir(2000))], { toS: 34 })
    expectSpeed(frames, 5, 34, 140)
    const heights = within(frames, 20, 26).map(({ state }) => state.altitude)
    const climbs = heights.slice(1).map((height, i) => (height - heights[i]) * FPS)
    expect(Math.max(...climbs)).toBeLessThan((1500 * FOOT) / 4 + 1)
  })

  it('a taxi back after 12 s catches up', () => {
    const frames = fly([...moving(15), ...back(12, 12 * 15 * MPS_PER_KT, 15)], { toS: 27 })
    // It leaves from where the last frame before the report drew it
    expectEast(frames, 12.9, 42.44)
    expectEast(frames, 17, 92.6)
    expectSpeed(frames, 12.9, 17, (92.6 - 42.44) / 4.1 / MPS_PER_KT)
    expectSpeed(frames, 17, 26, 15)
  })

  it.each([15, undefined])('a taxi back after 20 s is redrawn, its speed given as %s', (gs) => {
    const frames = fly([...moving(15), ...back(20, 20 * 15 * MPS_PER_KT, 15, { gs })], { toS: 34 })
    expectEast(frames, 20.9, 42.44)
    expectEast(frames, 21, 123.47)
    expectSpeed(frames, 21, 34, 15)
  })

  it('an approach back after 20 s on its line', () => {
    const air = inTheAir(3000)
    const frames = fly([...moving(140, air), ...back(20, 20 * 140 * MPS_PER_KT, 140, air)], { toS: 34 })
    expectSpeed(frames, 5, 34, 140)
  })
})

describe('recorded', () => {
  /** What a replay draws of the recording from one second to another */
  function replayed(fromS: number, toS: number): Frame[] {
    const store = useAircraftTimelineStore.getState()
    const frames: Frame[] = []
    for (let f = fromS * FPS; f <= toS * FPS; f++) {
      const t = f / FPS
      const state = store.getInterpolatedStates(T0 + Math.round(t * 1000), null).get(NAME)
      if (state) frames.push({ t, state })
    }
    return frames
  }

  function importRecording(): void {
    const store = useAircraftTimelineStore.getState()
    const recorded = [...store.getRecordedTimelines().values()]
    useReplayStore.setState({ playbackMode: 'imported' })
    store.loadImportedTimelines(recorded.map((timeline) => ({ ...timeline })))
  }

  it('a buffer replay draws a redrawn aircraft where live drew it', () => {
    const live = fly([...stopped(), ...back(120, 200, 0)], { toS: 135 })
    useReplayStore.setState({ playbackMode: 'replay' })
    useAircraftTimelineStore.getState().clearInterpolationState()
    const shown = replayed(100, 135)
    expect(shown.length).toBe(35 * FPS + 1)
    const apart = shown.filter((frame) => Math.abs(eastOf(frame) - eastOf(frameAt(live, frame.t))) > TOLERANCE_M)
    expect(apart.map(({ t }) => t)).toEqual([])
  })

  it('an opened file draws a redrawn aircraft with no glide', () => {
    fly([...stopped(), ...back(120, 200, 0, { true_heading: 180 })], { toS: 135 })
    importRecording()
    const shown = replayed(100, 134)
    const heardM = eastOf(frameAt(shown, 121.1))
    expectSpeed(shown, 100, 120.9, 0)
    expect(heardM).toBeGreaterThan(193)
    expect(frameAt(shown, 120.9).state.heading).toBeCloseTo(90, 6)
    expect(within(shown, 121.1, 134).filter(({ state }) => Math.abs(state.heading - 180) > 1e-6)).toEqual([])
    expectSpeed(shown, 121.1, 125, 200 / 120 / MPS_PER_KT)
    expectSpeed(shown, 125, 134, 0)
  })

  it.each([
    { what: 'on its takeoff roll', atS: 16, eastM: 256, kts: 62.2, fields: {} },
    { what: 'in the air', atS: 120, eastM: 150, kts: 60, fields: inTheAir(300) },
    { what: 'near', atS: 120, eastM: 45, kts: 0, fields: {} },
  ])('a buffer replay draws an aircraft back $what where live drew it', ({ atS, eastM, kts, fields }) => {
    const live = fly([...stopped(), ...back(atS, eastM, kts, fields)], { toS: atS + 6 })
    useReplayStore.setState({ playbackMode: 'replay' })
    useAircraftTimelineStore.getState().clearInterpolationState()
    const shown = replayed(atS - 5, atS + 5)
    expect(shown.length).toBe(10 * FPS + 1)
    const apart = shown.filter((frame) => Math.abs(eastOf(frame) - eastOf(frameAt(live, frame.t))) > TOLERANCE_M)
    expect(apart.map(({ t }) => t)).toEqual([])
  })

  it.each(['replay', 'imported'] as const)('nothing is drawn between two sources: %s', (playbackMode) => {
    const others = run1HzOf('vnas', 10, 20, FAR_OFF_M)
    fly(run({ fromS: -4, toS: 70, eastM: 0, kts: 15 }), { toS: 70, others })
    if (playbackMode === 'imported') importRecording()
    else useReplayStore.setState({ playbackMode })
    useAircraftTimelineStore.getState().clearInterpolationState()
    const places = replayed(0, 69).map(eastOf)
    expect(places.filter((eastM) => eastM > FAR_OFF_M - 1).length, 'at the other').toBeGreaterThan(300)
    expect(places.filter((eastM) => eastM < 600).length, 'at adsb').toBeGreaterThan(200)
    expect(places.filter((eastM) => eastM >= 600 && eastM <= FAR_OFF_M - 1)).toEqual([])
  })
})

const FAR_OFF_M = 5_000_000

function sampleOf(source: AircraftDataSource, observedS: number, receivedS: number, eastM: number): AircraftObservation {
  return {
    latitude: LAT,
    longitude: LON + eastM / M_PER_DEG_LON,
    altitude: 0,
    heading: 0,
    groundspeed: 0,
    groundTrack: null,
    headingIsTrue: true,
    onGround: null,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt: T0 + observedS * 1000,
    receivedAt: T0 + receivedS * 1000,
    source,
    displayDelay: SOURCE_DISPLAY_DELAYS[source],
  }
}

/** Samples of a source at a place, one a second, received as they are observed */
function run1HzOf(source: AircraftDataSource, fromS: number, toS: number, eastM: number): AircraftObservation[] {
  return Array.from({ length: toS - fromS + 1 }, (_, i) => sampleOf(source, fromS + i, fromS + i, eastM))
}

/** VATSIM lists the callsign at a place, in a list observed and received at these times */
function listOnVatsim(eastM: number, observedS: number, receivedS: number): void {
  const pilot = {
    cid: 1,
    callsign: NAME,
    latitude: LAT,
    longitude: LON + eastM / M_PER_DEG_LON,
    altitude: 0,
    groundspeed: 0,
    transponder: '1200',
    heading: 0,
    flight_plan: null,
  } as unknown as PilotData
  useVatsimStore.setState({
    allPilots: [pilot],
    lastVatsimTimestamp: T0 + observedS * 1000,
    isPolling: true,
    lastUpdate: new Date(T0 + receivedS * 1000),
  })
}

describe('another source under the same callsign', () => {
  /** An ADS-B taxi that is heard all the time, and where it is drawn */
  const taxi = (toS: number) => run({ fromS: -4, toS, eastM: -4 * 15 * MPS_PER_KT, kts: 15 })
  const taxiEastM = (t: number) => (t - DELAY_S) * 15 * MPS_PER_KT

  const drop = (atS: number, source: AircraftDataSource) => (t: number) => {
    if (t === atS) useAircraftTimelineStore.getState().dropSourceObservations(source, [NAME])
  }

  function expectAlong(frames: Frame[], eastAt: (t: number) => number): void {
    expect(frames.length).toBeGreaterThan(0)
    const off = frames.filter((frame) => Math.abs(eastOf(frame) - eastAt(frame.t)) > TOLERANCE_M)
    expect(off.map(({ t }) => t)).toEqual([])
  }

  it.each([FAR_OFF_M, 100])('vNAS wins over adsb under one callsign, with no streak: %d m away', (eastM) => {
    const frames = fly(taxi(30), { toS: 30, others: run1HzOf('vnas', 10, 30, eastM) })
    expectAlong(within(frames, 2, 9.9), taxiEastM)
    expectAlong(within(frames, 10, 30), () => eastM)
  })

  it.each([
    { source: 'vnas' as const, eastM: FAR_OFF_M },
    { source: 'vnas' as const, eastM: 100 },
    { source: 'realtraffic' as const, eastM: 100 },
  ])("adsb returns 30 s after the other source's last sample: $source, $eastM m away", ({ source, eastM }) => {
    const frames = fly(taxi(60), { toS: 60, others: run1HzOf(source, 10, 20, eastM) })
    expectAlong(within(frames, 10, 49.9), () => eastM)
    expectAlong(within(frames, 50, 60), taxiEastM)
  })

  /** VATSIM's reports of a pilot 300 m off at 20 m/s, one every 15 s from `fromS` on, observed `lagS` before their receipt */
  const vatsimReports = (fromS: number, toS: number, lagS: number): AircraftObservation[] => {
    const reports: AircraftObservation[] = []
    for (let t = fromS; t <= toS; t += 15) {
      const east = 300 + 20 * (t - lagS)
      reports.push({ ...sampleOf('vatsim', t - lagS, t, east), groundspeed: 20 / MPS_PER_KT, heading: 90 })
    }
    return reports
  }

  it.each([
    { what: 'reports all the time', adsbToS: 120 },
    // Its last position, at 58 s, is still newer than VATSIM's newest one when it is pruned at 90 s
    { what: 'goes silent', adsbToS: 58 },
  ])('VATSIM is drawn throughout while it lists the callsign and adsb $what', ({ adsbToS }) => {
    const others = vatsimReports(-10, 120, 25)
    const alone = fly([], { fromS: -10, toS: 120, others })
    useAircraftTimelineStore.getState().clear()
    const frames = fly(taxi(adsbToS), { fromS: -10, toS: 120, others })
    expect(frames.length, 'drawn in every frame').toBe(130 * FPS + 1)
    const apart = frames.filter((frame, i) => Math.abs(eastOf(frame) - eastOf(alone[i])) > TOLERANCE_M)
    expect(apart.map(({ t }) => t)).toEqual([])
    expect(Math.max(...speedsOf(frames)), 'no jump').toBeLessThan(100)
  })

  it.each(['vnas', 'realtraffic'] as const)('a VATSIM report older than the newest %s sample is refused', (source) => {
    const stale = sampleOf('vatsim', 15, 21, 100)
    fly(taxi(30), { toS: 30, others: [...run1HzOf(source, 10, 20, 300), stale] })
    const stored = useAircraftTimelineStore.getState().timelines.get(NAME)?.observations ?? []
    expect(stored.filter((sample) => sample.source === 'vatsim')).toEqual([])
    expect(stored.filter((sample) => sample.source === source).length).toBe(11)
  })

  it('a stopped adsb aircraft keeps its 5 minutes when another source ends', () => {
    const frames = fly(stopped(), { toS: 330, others: run1HzOf('vnas', 5, 20, 300) })
    expectAlong(within(frames, 5, 49.9), () => 300)
    expectAlong(within(frames, 50, 309.9), () => 0)
    expect(within(frames, 50, 300).length).toBe(250 * FPS + 1)
    expect(within(frames, 310, 330)).toEqual([])
    useReplayStore.setState({ playbackMode: 'replay' })
    const store = useAircraftTimelineStore.getState()
    const isShownAt = (t: number) => store.getInterpolatedStates(T0 + t * 1000, null).has(NAME)
    const placeAt = (t: number) => store.getInterpolatedStates(T0 + t * 1000, null).get(NAME)?.longitude
    expect([60, 100, 200, 300, 305, 309].map(placeAt)).toEqual(Array(6).fill(LON))
    expect([320, 400].filter(isShownAt)).toEqual([])
  })

  it('an aircraft at the gate is drawn throughout while adsb hears its callsign 500 NM away', () => {
    const others = [-3, 7, 17, 27, 37, 47, 57].map((t) => sampleOf('vnas', t, t, 0))
    const far = run({ fromS: -4, toS: 60, eastM: 926_000, kts: 140 })
    const range: DrawRange = { latitude: LAT, longitude: LON, radiusNM: 50, keepCallsigns: new Set() }
    const frames = fly(far, { toS: 60, others, range })
    expect(frames.length, 'drawn in every frame').toBe(63 * FPS + 1)
    expectAlong(frames, () => 0)
  })

  it('dropping adsb leaves the samples of the source that is drawn', () => {
    listOnVatsim(100, 5, 19)
    const frames = fly(taxi(19), { toS: 30, others: run1HzOf('vnas', 10, 30, 300), onFrame: drop(20, 'adsb') })
    expectAlong(within(frames, 10, 30), () => 300)
    const stored = useAircraftTimelineStore.getState().timelines.get(NAME)?.observations ?? []
    expect(stored.map(({ source }) => source)).toEqual(Array(21).fill('vnas'))
  })

  it('dropping adsb keeps the drop hold of an earlier vNAS drop', () => {
    listOnVatsim(100, -5, 15)
    const drops = (t: number) => {
      drop(20, 'vnas')(t)
      drop(22, 'adsb')(t)
    }
    const frames = fly(taxi(21), { toS: 40, others: run1HzOf('vnas', 10, 20, 300), onFrame: drops })
    expectAlong(within(frames, 20, 40), () => 300)
    expect(within(frames, 20, 40).filter(({ state }) => !state.heldAtDrop)).toEqual([])
  })

  it('adsb silent for 2 minutes does not come back as another source ends', () => {
    const earlier = moving(15)
    const frames = fly(earlier, { toS: 158, others: run1HzOf('vnas', 5, 120, 300) })
    expectAlong(within(frames, 5, 158), () => 300)
    useReplayStore.setState({ playbackMode: 'replay' })
    const store = useAircraftTimelineStore.getState()
    const shown = [100, 149, 150, 151, 155, 158].map((t) => store.getInterpolatedStates(T0 + t * 1000, null).get(NAME))
    expect(shown.map((state) => state && Math.round((state.longitude - LON) * M_PER_DEG_LON))).toEqual(Array(6).fill(300))
  })

  it('an aircraft removed after two sources is gone in the replay from then on', () => {
    fly(taxi(5), { toS: 110, others: run1HzOf('vnas', 5, 60, 300) })
    expect(useAircraftTimelineStore.getState().timelines.has(NAME)).toBe(false)
    useReplayStore.setState({ playbackMode: 'replay' })
    const store = useAircraftTimelineStore.getState()
    const isShownAt = (t: number) => store.getInterpolatedStates(T0 + t * 1000, null).has(NAME)
    expect([10, 40, 60].filter((t) => !isShownAt(t))).toEqual([])
    expect([100, 101, 120, 200].filter(isShownAt)).toEqual([])
  })

  it('dropping adsb makes no drop hold', () => {
    listOnVatsim(100, -5, 10)
    const frames = fly(taxi(30), { toS: 40, onFrame: drop(20, 'adsb') })
    expectAlong(within(frames, 2, 19.9), taxiEastM)
    // The ADS-B reports go on after the drop, but VATSIM's was received within 30 s
    expectAlong(within(frames, 20, 39.9), () => 100)
    expect(frames.filter(({ state }) => state.heldAtDrop)).toEqual([])
  })

  it('dropping another source while adsb is drawn makes no drop hold', () => {
    listOnVatsim(100, 30, 50)
    const frames = fly(taxi(60), { toS: 65, others: run1HzOf('vnas', 10, 20, 300), onFrame: drop(55, 'vnas') })
    expectAlong(within(frames, 50, 54.9), taxiEastM)
    expectAlong(within(frames, 55, 65), () => 100)
    expect(frames.filter(({ state }) => state.heldAtDrop)).toEqual([])
  })

  it('adsb takes over from a drop hold with no glide', () => {
    listOnVatsim(100, -5, 15)
    const frames = fly(taxi(60), { toS: 60, others: run1HzOf('vnas', 10, 40, 300), onFrame: drop(40, 'vnas') })
    expectAlong(within(frames, 40, 44.9), () => 300)
    expect(frameAt(frames, 44.9).state.heldAtDrop).toBe(true)
    expectAlong(within(frames, 45, 60), taxiEastM)
    expect(within(frames, 45, 60).filter(({ state }) => state.heldAtDrop)).toEqual([])
  })
})
