// @vitest-environment node
/**
 * What an aircraft does when the report it is extrapolated from changes, as when it leaves vNAS coverage and VATSIM's
 * reports take over: it starts where it was drawn and closes the gap over 3 to 15 s on top of normal flight, or is
 * redrawn at the report when the gap is too long. One left with a single report after a vNAS drop is still drawn.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DROP_CONTACT_SEEK_MS, SOURCE_DISPLAY_DELAYS } from '@/constants/aircraft-timeline'
import type { AircraftDataSource, AircraftObservation, TimelineInterpolationResult } from '@/types/aircraft-timeline'
import type { PilotData } from '@/types/vatsim'
import {
  easeDurationMs,
  gapSize,
  headingClosingGap,
  heightAboveGroundClosingGap,
  isGapClosed,
  openGap,
  openLaterGap,
  openReportGap,
  positionClosingGap,
  turnLimitDegPerS,
} from '@/utils/aircraft/reportEase'
import { resetRestingHeightsForTests } from '@/utils/aircraft/restingHeight'
import { knotsToMps } from '@/utils/coordinates'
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

const LAT = 37.72
const LON = -122.22
const M_PER_DEG_LAT = 111320
const M_PER_DEG_LON = M_PER_DEG_LAT * Math.cos((LAT * Math.PI) / 180)

describe('the arithmetic of the ease', () => {
  const at = (eastM: number, northM: number) => ({
    latitude: LAT + northM / M_PER_DEG_LAT,
    longitude: LON + eastM / M_PER_DEG_LON,
    altitude: 1000,
  })
  const IN_FLIGHT = { turnDegPerS: 3, release: false }

  it.each([
    { name: '200 m at 250 kt', gapM: 200, kts: 250, seconds: 6.2 },
    { name: '10 m at 250 kt', gapM: 10, kts: 250, seconds: 3 },
    { name: '1,500 m at 290 kt', gapM: 1500, kts: 290, seconds: 15 },
    { name: '100 m at a standstill', gapM: 100, kts: 0, seconds: 15 },
  ])('$name abeam closes over $seconds s', ({ gapM, kts, seconds }) => {
    const duration = easeDurationMs(gapSize(at(0, 0), at(0, gapM), 90), kts)
    expect((duration ?? Number.NaN) / 1000).toBeCloseTo(seconds, 1)
  })

  it('a gap of 2,500 m abeam at 250 kt is redrawn', () => {
    expect(easeDurationMs(gapSize(at(0, 0), at(0, 2500), 90), 250)).toBeNull()
  })

  it('a report 1,200 m behind at 250 kt is redrawn, one 900 m behind closes over 15 s', () => {
    expect(easeDurationMs(gapSize(at(0, 0), at(-1200, 0), 90), 250)).toBeNull()
    expect(easeDurationMs(gapSize(at(0, 0), at(-900, 0), 90), 250)).toBe(15_000)
  })

  it('position and height close at a constant rate and stay closed', () => {
    const target = { ...at(0, 0), heading: 90 }
    const gap = openGap({ ...at(0, 300), altitude: 1060, heading: 90 }, target, 5000, 6000, IN_FLIGHT)
    const left = [5000, 7000, 11_000, 20_000].map((now) => positionClosingGap(target, gap, now))
    const northM = left.map((p) => (p.latitude - LAT) * M_PER_DEG_LAT)
    for (const [i, expected] of [300, 200, 0, 0].entries()) expect(northM[i]).toBeCloseTo(expected, 4)
    for (const [i, expected] of [1060, 1040, 1000, 1000].entries()) expect(left[i].altitude).toBeCloseTo(expected, 6)
  })

  it('a heading of 350 eases to 10 through 0', () => {
    const gap = openGap({ ...at(0, 0), heading: 350 }, { ...at(0, 0), heading: 10 }, 0, 10_000, IN_FLIGHT)
    const headings = [0, 2500, 5000, 7500, 10_000].map((now) => headingClosingGap(10, gap, now))
    for (const [i, expected] of [350, 355, 0, 5, 10].entries()) {
      expect(Math.abs(angleDifference(headings[i], expected)), `heading ${headings[i]}`).toBeLessThan(1e-6)
    }
  })

  it('21 degrees over a 3 s ease turn at 3 degrees a second', () => {
    const gap = openGap({ ...at(0, 0), heading: 90 }, { ...at(0, 0), heading: 111 }, 0, 3000, IN_FLIGHT)
    const headings = [0, 1000, 3000, 7000].map((now) => headingClosingGap(111, gap, now))
    for (const [i, expected] of [90, 93, 99, 111].entries()) expect(headings[i]).toBeCloseTo(expected, 6)
  })

  it('a height gap of 600 m closes in 29.5 s, never faster than 20.32 m/s, while the position closes in 3 s', () => {
    const target = { ...at(0, 0), heading: 90 }
    const gap = openGap({ ...at(0, 30), altitude: 1600, heading: 90 }, target, 0, 3000, IN_FLIGHT)
    const seconds = Array.from({ length: 32 }, (_, s) => positionClosingGap(target, gap, s * 1000))
    const rates = seconds.slice(1).map((p, s) => seconds[s].altitude - p.altitude)
    expect(Math.max(...rates), 'fastest closing (m/s)').toBeLessThanOrEqual(20.321)
    expect(positionClosingGap(target, gap, 29_400).altitude, 'height at 29.4 s').toBeGreaterThan(1001)
    expect(positionClosingGap(target, gap, 29_600).altitude, 'height at 29.6 s').toBe(1000)
    expect(seconds[3].latitude, 'position at 3 s').toBe(target.latitude)
  })

  it('a gap to a later sample closes height and heading on it, and is none over 150 m', () => {
    const terms = { startedAt: 0, speedKts: 0, least: { headingMs: 1000, heightMs: 1000 }, release: false }
    const later = { ...at(0, 0), heading: 120 }
    const gap = openLaterGap({ ...at(-149, 0), altitude: 1000 - 30.4, heading: 90 }, later, terms)
    expect(gap, '149 m away, 30.4 m up').toMatchObject({ toLater: 'closing', heading: -30, headingDurationMs: 2500 })
    expect(gap?.altitude, 'height to close (m)').toBeCloseTo(-30.4, 6)
    expect(openLaterGap({ ...at(-151, 0), heading: 90 }, later, terms), '151 m away').toBeUndefined()
    const high = openLaterGap({ ...at(0, 0), altitude: 1000 - 30.6, heading: 90 }, later, terms)
    expect(high?.altitude, '30.6 m up: no height left to close').toBe(0)
    expect(high?.heading, '30.6 m up: heading to close').toBe(-30)
  })

  it('a gap to a later sample closes the height above ground with the height, over a time long enough for both', () => {
    const terms = { startedAt: 0, speedKts: 0, least: { headingMs: 1000, heightMs: 1000 }, release: false }
    const later = { ...at(0, 0), heading: 90, heightAboveGround: 40 }
    const off = (altitudeM: number, aboveGroundM: number) => {
      const drawn = { ...later, altitude: later.altitude + altitudeM, heightAboveGround: 40 + aboveGroundM }
      const gap = openLaterGap(drawn, later, terms)
      if (!gap) throw new Error('no gap to a sample in place')
      return gap
    }
    const higher = off(-5, -30)
    expect(higher.heightDurationMs, '30 m above ground, 5 m of height (ms)').toBeCloseTo(30_000 / 20.32, 6)
    expect(heightAboveGroundClosingGap(40, higher, 0), 'at the start').toBe(10)
    expect(heightAboveGroundClosingGap(40, higher, 15_000 / 20.32), 'halfway').toBeCloseTo(25, 6)
    expect(heightAboveGroundClosingGap(40, off(-5, -30.6), 0), 'over 100 ft above ground').toBe(40)
    const redrawn = off(-30.6, -5)
    expect(redrawn.altitude, 'over 100 ft of height').toBe(0)
    expect(heightAboveGroundClosingGap(40, redrawn, 500), '5 m above ground after half a second').toBe(37.5)
    const { heightAboveGround: _none, ...withoutHeight } = later
    const none = openLaterGap({ ...later, altitude: 990 }, withoutHeight, terms)
    expect(none && heightAboveGroundClosingGap(40, none, 0), 'a sample without a height above ground').toBeNull()
  })

  it.each([
    { speedKts: 0, limit: 12 },
    { speedKts: 10, limit: 12 },
    { speedKts: 52, limit: 12 },
    { speedKts: 100, limit: 6.3 },
    { speedKts: 210, limit: 3 },
    { speedKts: 400, limit: 3 },
  ])('a heading closes at up to $limit degrees a second at $speedKts kt', ({ speedKts, limit }) => {
    expect(turnLimitDegPerS(speedKts)).toBeCloseTo(limit, 6)
  })

  it('a height gap of 950 m is redrawn, one of 900 m is not', () => {
    const up = (m: number) => easeDurationMs(gapSize(at(0, 0), { ...at(0, 0), altitude: 1000 + m }, 90), 250)
    expect(up(950)).toBeNull()
    expect(up(-950)).toBeNull()
    expect(up(900)).toBe(3000)
  })

  it.each([
    { name: '45 degrees at 250 kt', turnDeg: 45, speedKts: 250, seconds: 15 },
    { name: '90 degrees at 10 kt', turnDeg: 90, speedKts: 10, seconds: 7.5 },
    { name: '90 degrees at 100 kt', turnDeg: 90, speedKts: 100, seconds: 14.286 },
  ])('$name close over $seconds s when the position closes sooner', ({ turnDeg, speedKts, seconds }) => {
    const report = { trackDeg: 90, speedKts }
    const gap = openReportGap({ ...at(0, 1), heading: 90 - turnDeg }, { ...at(0, 0), heading: 90 }, report, 0, false)
    if (!gap) throw new Error('the gap is redrawn')
    expect(gap.durationMs, 'the position').toBe(3000)
    expect(isGapClosed(gap, seconds * 1000 - 50), 'just before').toBe(false)
    expect(isGapClosed(gap, seconds * 1000 + 1), 'at the end').toBe(true)
  })

  it.each([
    { name: 'abeam', eastM: 0, northM: 5000, upM: 0 },
    { name: 'behind', eastM: -3000, northM: 0, upM: 0 },
    { name: 'in height', eastM: 0, northM: 0, upM: 1200 },
  ])('a drop hold release too far off $name for an ease is closed over 15 s', ({ eastM, northM, upM }) => {
    const drawn = { ...at(0, 0), heading: 90 }
    const target = { ...at(eastM, northM), altitude: 1000 + upM, heading: 90 }
    const report = { trackDeg: 90, speedKts: 250 }
    expect(openReportGap(drawn, target, report, 0, false), 'an ease').toBeUndefined()
    expect(openReportGap(drawn, target, report, 0, true)?.durationMs, 'a release').toBe(15_000)
  })
})

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const FRAME_MS = 1000 / 60
const CS = 'SWA2386'
const METADATA = { cid: 1, aircraftType: 'B738', transponder: '1200', departure: null, arrival: null }
const AIR_ALTITUDE_M = 1000
const GROUND_ALTITUDE_M = 10
const VNAS_LAG_MS = 80
// vNAS samples run to this second; the drawn list turns to VATSIM's reports 30 s after the last one was received
const LAST_VNAS_S = 20
const SWITCH_MS = LAST_VNAS_S * 1000 + VNAS_LAG_MS + 30_000
// The displayed second about the switch, from which the gap of a case is laid out
const SWITCH_DISPLAY_S = 48.7
const ON_REPORT_M = 1
const TOLERANCE_M = 0.01
const TURN_TOLERANCE_DEG_PER_S = 1e-3

// The store and the hook load cold at the top level, where collection runs them with no timeout
// (tests/setup/hookBudget.ts). vnasStore loads first so the store import cycle resolves in the app's order.
let nextFrame: ((t: number) => void) | null = null
globalThis.requestAnimationFrame = (cb: (t: number) => void) => {
  nextFrame = cb
  return 1
}
await import('@/stores/vnasStore')
const { useAircraftTimelineStore } = await import('@/stores/aircraftTimelineStore')
const { useReplayStore } = await import('@/stores/replayStore')
const { useVatsimStore } = await import('@/stores/vatsimStore')
const { useAircraftInterpolation } = await import('@/hooks/useAircraftInterpolation')
const REFERENCE = { latitude: LAT, longitude: LON }
useVatsimStore.setState({ referencePosition: REFERENCE })
// biome-ignore lint/correctness/useHookAtTopLevel: this is the interpolation singleton, driven outside React
const drawnMap = useAircraftInterpolation()

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  useReplayStore.setState({ playbackMode: 'live' })
  useVatsimStore.setState({ referencePosition: REFERENCE, allPilots: [], lastVatsimTimestamp: 0, isPolling: false })
  useAircraftTimelineStore.getState().clear()
  resetRestingHeightsForTests()
})

afterEach(() => {
  vi.useRealTimers()
})

/** A position on the plane around the origin (m), with the altitude over a case's level. */
interface Spot {
  east: number
  north: number
  up?: number
}

interface Sample extends Spot {
  source: AircraftDataSource
  observedS: number
  receivedS: number
  kts: number
  heading: number
  ground?: boolean
  /** The heading is only derived, so the timeline does not rely on it */
  derivedHeading?: boolean
}

function observation(s: Sample): AircraftObservation {
  const isVnas = s.source === 'vnas'
  return {
    latitude: LAT + s.north / M_PER_DEG_LAT,
    longitude: LON + s.east / M_PER_DEG_LON,
    altitude: (s.ground ? GROUND_ALTITUDE_M : AIR_ALTITUDE_M) + (s.up ?? 0),
    heading: s.heading,
    groundspeed: s.kts,
    groundTrack: isVnas ? s.heading : null,
    headingIsTrue: s.derivedHeading !== true,
    onGround: isVnas ? s.ground === true : null,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt: T0 + s.observedS * 1000,
    receivedAt: T0 + s.receivedS * 1000,
    source: s.source,
    displayDelay: SOURCE_DISPLAY_DELAYS[s.source],
    ...(isVnas ? { heightAboveGround: s.ground ? 0 : AIR_ALTITUDE_M } : {}),
  }
}

/** 1 Hz vNAS samples from second 0 to LAST_VNAS_S, eastbound from the origin. */
function eastbound(kts: number, ground = false): Sample[] {
  return Array.from({ length: LAST_VNAS_S + 1 }, (_, t) => ({
    source: 'vnas' as const,
    observedS: t,
    receivedS: t + VNAS_LAG_MS / 1000,
    east: knotsToMps(kts) * t,
    north: 0,
    kts,
    heading: 90,
    ground,
  }))
}

/** Where a sample puts the aircraft at a displayed second, flying on at its speed along its heading. */
function flownTo(s: Sample, displayS: number): Spot {
  const distanceM = knotsToMps(s.kts) * (displayS - s.observedS)
  const track = (s.heading * Math.PI) / 180
  return { east: s.east + distanceM * Math.sin(track), north: s.north + distanceM * Math.cos(track) }
}

/** A VATSIM report that puts the aircraft at `spot` when flown on to `displayS`. */
function reportReaching(spot: Spot, displayS: number, report: Omit<Sample, 'source' | 'east' | 'north'>): Sample {
  const back = flownTo({ ...report, source: 'vatsim', east: 0, north: 0 }, displayS)
  return { ...report, source: 'vatsim', east: spot.east - back.east, north: spot.north - back.north, up: spot.up }
}

/** A vNAS aircraft going silent at LAST_VNAS_S, and a report that puts it `gap` off its path at the switch. */
function leavingCoverage(kts: number, gap: Spot, heading = 90): Sample[] {
  const path = knotsToMps(kts) * SWITCH_DISPLAY_S
  const spot = { ...gap, east: path + gap.east }
  return [...eastbound(kts), reportReaching(spot, SWITCH_DISPLAY_S, { observedS: 40, receivedS: 45, kts, heading })]
}

interface Frame extends Spot {
  ms: number
  altitude: number
  heading: number
  displayS: number
}

interface Drive {
  untilMs: number
  /** Things done just before the first frame at or after a scenario ms */
  actions?: { atMs: number; run: () => void }[]
  /** No frame is drawn between these scenario ms (exclusive); data still arrives */
  pausedMs?: [number, number]
  /** The host clock is set back by `byMs` once a frame has displayed `afterS` */
  clockBack?: { afterS: number; byMs: number }
}

function toFrame(ms: number, r: TimelineInterpolationResult): Frame {
  return {
    ms,
    east: (r.longitude - LON) * M_PER_DEG_LON,
    north: (r.latitude - LAT) * M_PER_DEG_LAT,
    altitude: r.altitude,
    heading: r.heading,
    displayS: (r.displayTime - T0) / 1000,
  }
}

/** Delivers the samples as received and calls `draw` for each 60 fps frame. */
function drive(samples: Sample[], opts: Drive, draw: (now: number) => Frame | null): (Frame | null)[] {
  const pending = samples.map(observation)
  const actions = [...(opts.actions ?? [])]
  const frames: (Frame | null)[] = []
  let backMs = 0
  for (let f = 0; f * FRAME_MS <= opts.untilMs; f++) {
    const ms = f * FRAME_MS
    const last = frames[frames.length - 1]
    if (opts.clockBack && last && last.displayS > opts.clockBack.afterS) backMs = opts.clockBack.byMs
    const now = T0 + ms - backMs
    vi.setSystemTime(now)
    while (pending.length > 0 && pending[0].receivedAt <= T0 + ms) {
      const next = pending.shift() as AircraftObservation
      useAircraftTimelineStore.getState().addObservation(CS, next, METADATA)
    }
    while (actions.length > 0 && actions[0].atMs <= ms) actions.shift()?.run()
    if (opts.pausedMs && ms > opts.pausedMs[0] && ms < opts.pausedMs[1]) continue
    frames.push(draw(now))
  }
  return frames
}

/** The frames the store draws. */
function storeFrames(samples: Sample[], opts: Drive): Frame[] {
  const drawn = drive(samples, opts, (now) => {
    const result = useAircraftTimelineStore.getState().getInterpolatedStates(now, null).get(CS)
    return result ? toFrame(now - T0, result) : null
  })
  return drawn.filter((f) => f !== null)
}

/** The frames the interpolation loop draws; null for one that does not draw the aircraft. */
function loopFrames(samples: Sample[], opts: Drive): (Frame | null)[] {
  return drive(samples, opts, (now) => {
    const frame = nextFrame
    nextFrame = null
    if (!frame) throw new Error('interpolation loop did not re-arm requestAnimationFrame')
    frame(now)
    const state = drawnMap.get(CS)
    if (!state) return null
    return {
      ms: now - T0,
      east: (state.interpolatedLongitude - LON) * M_PER_DEG_LON,
      north: (state.interpolatedLatitude - LAT) * M_PER_DEG_LAT,
      altitude: state.interpolatedAltitude,
      heading: state.interpolatedHeading,
      displayS: (state.displayTime - T0) / 1000,
    }
  })
}

const metres = (a: Spot, b: Spot) => Math.hypot(a.east - b.east, a.north - b.north)
const offReport = (f: Frame, report: Sample) => metres(f, flownTo(report, f.displayS))
const from = (frames: Frame[], ms: number) => frames.filter((f) => f.ms >= ms)

/** Seconds from `sinceMs` until the aircraft is first drawn within ON_REPORT_M of where the report puts it. */
function closedAfterS(frames: Frame[], report: Sample, sinceMs: number): number {
  const closed = from(frames, sinceMs).find((f) => offReport(f, report) < ON_REPORT_M)
  return closed ? (closed.ms - sinceMs) / 1000 : Number.POSITIVE_INFINITY
}

/** The most any frame moves over `allowed` (m), the distance the case allows between two frames. */
function worstExcess(frames: Frame[], allowed: (a: Frame, b: Frame) => number): number {
  return Math.max(...frames.slice(1).map((f, i) => metres(f, frames[i]) - allowed(frames[i], f)))
}

/** No frame moves over its flight plus as much again, the fastest a gap that is not redrawn can close. */
function expectNoJump(frames: Frame[], kts: number): void {
  const excess = worstExcess(frames, (a, b) => (2 * knotsToMps(kts) * (b.ms - a.ms)) / 1000)
  expect(excess, 'worst frame step over the allowance (m)').toBeLessThanOrEqual(TOLERANCE_M)
}

function fastestTurn(frames: Frame[]): number {
  return Math.max(
    ...frames.slice(1).map((f, i) => (Math.abs(angleDifference(frames[i].heading, f.heading)) * 1000) / (f.ms - frames[i].ms)),
  )
}

/** The fastest height change over a frame (m/s). */
const fastestClimb = (frames: Frame[]) =>
  Math.max(...frames.slice(1).map((f, i) => (Math.abs(f.altitude - frames[i].altitude) * 1000) / (f.ms - frames[i].ms)))

/** The host second a drive of `samples` first displays `displayS`; the store is cleared after it. */
function secondDisplaying(samples: Sample[], displayS: number, actions: Drive['actions'] = []): number {
  const frame = storeFrames(samples, { untilMs: (displayS + 60) * 1000, actions }).find((f) => f.displayS >= displayS)
  useAircraftTimelineStore.getState().clear()
  if (!frame) throw new Error(`no frame displays second ${displayS}`)
  return frame.ms / 1000
}

/** The height (m) of the straight or eased line between two reports, held past the later one. */
function heightBetween(before: Sample, after: Sample, blend: number, displayS: number): number {
  const t = Math.min(1, Math.max(0, (displayS - before.observedS) / (after.observedS - before.observedS)))
  const eased = t + (t * t * (3 - 2 * t) - t) * blend
  return AIR_ALTITUDE_M + (before.up ?? 0) + eased * ((after.up ?? 0) - (before.up ?? 0))
}

/** The fastest a drawn value closes on `line` over a frame, in units a second. */
function fastestClosing(frames: Frame[], off: (f: Frame) => number): number {
  return Math.max(...frames.slice(1).map((f, i) => (Math.abs(off(f) - off(frames[i])) * 1000) / (f.ms - frames[i].ms)))
}

/** The frame the host clock went back on: the first drawn at an earlier host time than the one before. */
function clockBackFrame(frames: Frame[]): number {
  const back = frames.findIndex((f, i) => i > 0 && f.ms < frames[i - 1].ms)
  expect(back, 'the frame the clock went back on').toBeGreaterThan(0)
  return back
}

/** The fastest a height gap closes (m/s): 4,000 ft/min, rounded up. */
const HEIGHT_CLOSING_MPS = 20.33

/**
 * No frame moves in height by more than `own`, what the line the aircraft is drawn on gives from the frame before (m; none
 * by default), plus the fastest a height gap closes.
 */
function expectHeightHeld(frames: Frame[], own: (a: Frame, b: Frame) => number = () => 0): void {
  const excess = frames.slice(1).map((f, i) => {
    const offLine = f.altitude - frames[i].altitude - own(frames[i], f)
    return Math.abs(offLine) - (HEIGHT_CLOSING_MPS * (f.ms - frames[i].ms)) / 1000
  })
  expect(Math.max(...excess), 'worst height step over the line and the closing rate (m)').toBeLessThanOrEqual(1e-6)
}

const largestClimb = (frames: Frame[]) => Math.max(...frames.slice(1).map((f, i) => Math.abs(f.altitude - frames[i].altitude)))

describe('leaving vNAS coverage (TC3D-455)', () => {
  it('at 290 kt, a report 1,500 m abeam, 175 m up and 21 degrees off is reached in 10 to 15 s without a jump', () => {
    const abeam = { east: 1500 * Math.sin((21 * Math.PI) / 180), north: 1500 * Math.cos((21 * Math.PI) / 180), up: 175 }
    const samples = leavingCoverage(290, abeam, 111)
    const report = samples[samples.length - 1]
    const frames = storeFrames(samples, { untilMs: 72_000 })
    const first = from(frames, SWITCH_MS)[0]
    const gapM = offReport(first, report)
    expect(gapM, 'the gap at the switch (m)').toBeGreaterThan(1400)
    expect(gapM, 'the gap at the switch (m)').toBeLessThan(1600)
    const eased = from(frames, SWITCH_MS - 100)
    const excess = worstExcess(
      eased,
      (a, b) => knotsToMps(290) * (b.displayS - a.displayS) + (gapM * (b.ms - a.ms)) / 15_000,
    )
    expect(excess, 'worst frame step over flight plus the closing rate (m)').toBeLessThanOrEqual(TOLERANCE_M)
    const closedS = closedAfterS(frames, report, SWITCH_MS)
    expect(closedS, 'seconds to close').toBeGreaterThan(10)
    expect(closedS, 'seconds to close').toBeLessThanOrEqual(15.1)
    expect(fastestTurn(eased), 'degrees a second').toBeLessThanOrEqual(3 + TURN_TOLERANCE_DEG_PER_S)
    expect(largestClimb(eased), 'height step (m)').toBeLessThan(0.25)
    const last = frames[frames.length - 1]
    expect(last.altitude, 'height once closed').toBeCloseTo(AIR_ALTITUDE_M + 175, 3)
    expect(last.heading, 'heading once closed').toBeCloseTo(111, 6)
  })

  it('at 250 kt, a gap of 200 m closes in about 6 s', () => {
    const samples = leavingCoverage(250, { east: 0, north: 200 })
    const frames = storeFrames(samples, { untilMs: 65_000 })
    expectNoJump(from(frames, SWITCH_MS - 100), 250)
    const closedS = closedAfterS(frames, samples[samples.length - 1], SWITCH_MS)
    expect(closedS, 'seconds to close').toBeGreaterThan(5.5)
    expect(closedS, 'seconds to close').toBeLessThan(6.5)
  })

  it.each([
    { name: '2,500 m abeam', gap: { east: 0, north: 2500 } },
    { name: '1,200 m directly behind', gap: { east: -1200, north: 0 } },
  ])('at 250 kt, a report $name is drawn at from the first frame', ({ gap }) => {
    const samples = leavingCoverage(250, gap)
    const frames = from(storeFrames(samples, { untilMs: 60_000 }), SWITCH_MS)
    const off = Math.max(...frames.map((f) => offReport(f, samples[samples.length - 1])))
    expect(off, 'furthest off the report (m)').toBeLessThan(ON_REPORT_M)
  })

  it('a second report during the ease starts a new one from the drawn point, with no jump in position, height or heading', () => {
    const kts = 250
    const secondAtMs = 55_500
    const samples = leavingCoverage(kts, { east: 0, north: 1000, up: 175 }, 111)
    const path = knotsToMps(kts) * 53
    const second = reportReaching({ east: path, north: -200, up: -60 }, 53, {
      observedS: 46,
      receivedS: secondAtMs / 1000,
      kts,
      heading: 70,
    })
    const frames = storeFrames([...samples, second], { untilMs: 75_000 })
    const midway = from(frames, secondAtMs - 50)[0]
    expect(offReport(midway, samples[samples.length - 1]), 'still off the first report (m)').toBeGreaterThan(100)
    const eased = from(frames, SWITCH_MS - 100)
    expectNoJump(eased, kts)
    expect(largestClimb(eased), 'height step (m)').toBeLessThan(1)
    expect(fastestTurn(eased), 'degrees a second').toBeLessThanOrEqual(3 + TURN_TOLERANCE_DEG_PER_S)
    expect(closedAfterS(frames, second, secondAtMs), 'seconds to close on the second report').toBeGreaterThan(3)
    expect(offReport(frames[frames.length - 1], second), 'off the second report at the end (m)').toBeLessThan(ON_REPORT_M)
  })

  it('a second report that puts display time between the two during the ease does not jump the position', () => {
    const kts = 250
    const second: Sample = {
      ...flownTo({ ...eastbound(kts)[0] }, 56),
      source: 'vatsim',
      observedS: 56,
      receivedS: 56,
      kts,
      heading: 90,
      up: 0,
    }
    const samples = leavingCoverage(kts, { east: 0, north: 1000 })
    const frames = storeFrames([...samples, second], { untilMs: 57_000 })
    const at = frames.findIndex((f) => f.ms >= 56_000)
    const before = frames[at - 1]
    expect(offReport(before, samples[samples.length - 1]), 'still off the first report (m)').toBeGreaterThan(100)
    expect(frames[at].displayS, 'display time, before the second report').toBeLessThan(56)
    const rate = metres(before, second) / (56 - frames[at].displayS)
    const bracket = frames.slice(at - 1).filter((f) => f.displayS < 56)
    const excess = worstExcess(bracket, (a, b) => rate * (b.displayS - a.displayS))
    expect(excess, 'worst frame step over the way to the second report (m)').toBeLessThanOrEqual(TOLERANCE_M)
  })

  /** A report 45 degrees off, then on the way to it a second that puts display time between the two, and `more`. */
  function headingOffInBracket(more: Sample[]): { frames: Frame[]; at: number } {
    const kts = 250
    const report = { source: 'vatsim' as const, kts, heading: 135 }
    const second: Sample = { ...flownTo(eastbound(kts)[0], 56), ...report, observedS: 56, receivedS: 56 }
    const samples = [...leavingCoverage(kts, { east: 0, north: 1000 }, 135), second, ...more]
    const frames = storeFrames(samples, { untilMs: 75_000 })
    const at = frames.findIndex((f) => f.ms >= 56_000)
    expect(frames[at].displayS, 'display time, before the second report').toBeLessThan(56)
    expect(135 - frames[at - 1].heading, 'heading left to close at the second report').toBeGreaterThan(20)
    return { frames, at }
  }

  it('a heading 45 degrees off goes on closing at 3 degrees a second in the bracket to a second report', () => {
    const { frames, at } = headingOffInBracket([])
    expect(fastestTurn(frames.slice(at - 1)), 'degrees a second').toBeLessThanOrEqual(3 + TURN_TOLERANCE_DEG_PER_S)
    expect(frames[frames.length - 1].heading, 'heading once closed').toBeCloseTo(135, 6)
  })

  it('a heading 45 degrees off goes on closing when a third report changes the bracket', () => {
    const third: Sample = {
      ...flownTo(eastbound(250)[0], 57.3),
      source: 'vatsim',
      observedS: 57.3,
      receivedS: 57.35,
      kts: 250,
      heading: 135,
    }
    const { frames, at } = headingOffInBracket([third])
    const change = frames.findIndex((f) => f.displayS > 56)
    expect(frames[change].ms, 'in the bracket to the third report from (ms)').toBeGreaterThan(57_350)
    expect(frames[change].displayS, 'display time, before the third report').toBeLessThan(57.3)
    expect(135 - frames[change - 1].heading, 'heading left to close there').toBeGreaterThan(10)
    expect(fastestTurn(frames.slice(at - 1)), 'degrees a second').toBeLessThanOrEqual(3 + TURN_TOLERANCE_DEG_PER_S)
  })

  it('at 250 kt, a report 50 m abeam and 600 m up is reached in 3 s and climbed to at 4,000 ft/min', () => {
    const samples = leavingCoverage(250, { east: 0, north: 50, up: 600 })
    const frames = storeFrames(samples, { untilMs: 85_000 })
    const eased = from(frames, SWITCH_MS - 100)
    expectNoJump(eased, 250)
    const closedS = closedAfterS(frames, samples[samples.length - 1], SWITCH_MS)
    expect(closedS, 'seconds to close the position').toBeGreaterThan(2.5)
    expect(closedS, 'seconds to close the position').toBeLessThan(3.1)
    expect(fastestClimb(eased), 'fastest climb (m/s)').toBeLessThanOrEqual(20.33)
    const level = eased.find((f) => f.altitude > AIR_ALTITUDE_M + 600 - TOLERANCE_M)
    const levelS = ((level?.ms ?? Number.NaN) - SWITCH_MS) / 1000
    expect(levelS, 'seconds to close the height').toBeGreaterThan(29)
    expect(levelS, 'seconds to close the height').toBeLessThan(30)
  })

  it('600 m of height still open goes on closing at 4,000 ft/min through two brackets to later reports', () => {
    const level = (observedS: number, receivedS: number): Sample => ({
      ...flownTo(eastbound(250)[0], observedS),
      source: 'vatsim',
      observedS,
      receivedS,
      kts: 250,
      heading: 90,
      up: 600,
    })
    const samples = [...leavingCoverage(250, { east: 0, north: 50, up: 600 }), level(56, 56), level(57.3, 57.35)]
    const frames = storeFrames(samples, { untilMs: 90_000 })
    const change = frames.findIndex((f) => f.displayS > 56)
    expect(frames[change].displayS, 'display time, before the third report').toBeLessThan(57.3)
    expect(AIR_ALTITUDE_M + 600 - frames[change].altitude, 'height left to close there (m)').toBeGreaterThan(400)
    expect(fastestClimb(from(frames, SWITCH_MS - 100)), 'fastest climb (m/s)').toBeLessThanOrEqual(20.4)
    const reached = frames.find((f) => f.altitude > AIR_ALTITUDE_M + 600 - TOLERANCE_M)
    const reachedS = ((reached?.ms ?? Number.NaN) - SWITCH_MS) / 1000
    expect(reachedS, 'seconds to close the height').toBeGreaterThan(29)
    expect(reachedS, 'seconds to close the height').toBeLessThan(30)
  })

  it('a heading gap of 9 degrees at 21 kt closes in 3 s at a constant rate over the brackets of 1 Hz samples', () => {
    const vnas = eastbound(21)
    const stood = { ...flownTo(vnas[0], SWITCH_DISPLAY_S), up: 0 }
    const report = reportReaching(stood, SWITCH_DISPLAY_S, { observedS: 40, receivedS: 45, kts: 21, heading: 99 })
    const back = Array.from({ length: 8 }, (_, i): Sample => {
      const observedS = 65 + i
      return { ...vnas[0], ...flownTo(vnas[0], observedS), observedS, receivedS: observedS + VNAS_LAG_MS / 1000 }
    })
    const startMs = 65_000 + VNAS_LAG_MS
    const frames = from(storeFrames([...vnas, report, ...back], { untilMs: 72_000 }), startMs - 1)
    expect(frames[0].heading, 'heading drawn as the samples come back').toBeCloseTo(99, 3)
    const closing = frames.filter((f) => f.ms < startMs + 2900)
    const last = closing[closing.length - 1]
    expect(last.displayS - closing[0].displayS, 'display seconds passed, over three brackets').toBeGreaterThan(2)
    expect(fastestTurn(closing), 'degrees a second').toBeLessThanOrEqual(3.2)
    expect(last.heading, 'heading after 2.9 s').toBeCloseTo(90.3, 0)
    expect(Math.max(...from(frames, startMs + 3100).map((f) => Math.abs(f.heading - 90))), 'left after 3.1 s').toBeLessThan(1e-6)
  })

  it('a heading gap of 78 degrees goes on closing at 12 degrees a second once the aircraft parks', () => {
    const standing = eastbound(0, true)
    const report: Sample = { ...standing[0], source: 'vatsim', observedS: 40, receivedS: 45, heading: 168 }
    const back = [65, 66, 67].map((observedS): Sample => ({ ...standing[0], observedS, receivedS: observedS + VNAS_LAG_MS / 1000 }))
    const frames = from(storeFrames([...standing, report, ...back], { untilMs: 80_000 }), 65_000)
    expect(frames[0].heading, 'heading drawn as the samples come back').toBeCloseTo(168, 6)
    const parked = frames.find((f) => f.displayS > 67)
    expect(parked?.heading, 'heading as it parks').toBeGreaterThan(105)
    expect(fastestTurn(frames), 'degrees a second').toBeLessThanOrEqual(12 + TURN_TOLERANCE_DEG_PER_S)
    const turned = frames.find((f) => Math.abs(f.heading - 90) < 0.01)
    // 6.5 s of turn, which waits for the ramp: the last second before the first sample back
    expect(((turned?.ms ?? Number.NaN) - 65_080) / 1000, 'seconds to close').toBeLessThan(6.9)
    expect(frames[frames.length - 1].heading, 'heading once closed').toBe(90)
  })

  describe('an aircraft that parks while a height gap closes', () => {
    const CLIMB_MPS = 20.33
    const BACK_MS = 65_000 + VNAS_LAG_MS
    const standing = eastbound(0, true)
    const reportUp = (up: number): Sample => ({ ...standing[0], source: 'vatsim', observedS: 40, receivedS: 45, heading: 168, up })
    const back = [65, 66, 67].map((observedS): Sample => ({ ...standing[0], observedS, receivedS: observedS + VNAS_LAG_MS / 1000 }))
    const over = (f: Frame) => f.altitude - GROUND_ALTITUDE_M
    const closedS = (frames: Frame[]) => {
      const closed = frames.find((f) => Math.abs(over(f)) < TOLERANCE_M)
      return ((closed?.ms ?? Number.NaN) - BACK_MS) / 1000
    }

    it('100 m of height goes on closing at 4,000 ft/min once it parks, and it reports no speed', () => {
      let drawn: TimelineInterpolationResult | null = null
      const look = () => {
        drawn = useAircraftTimelineStore.getState().getInterpolatedState(CS, Date.now())
      }
      const samples = [...standing, reportUp(100), ...back]
      const frames = from(storeFrames(samples, { untilMs: 80_000, actions: [{ atMs: 69_000, run: look }] }), 65_000)
      expect(over(frames[0]), 'height over the samples as they come back (m)').toBeCloseTo(100, 6)
      expect(from(frames, 69_000)[0].displayS, 'display time as it is looked at, parked').toBeGreaterThan(67)
      expect(over(from(frames, 69_000)[0]), 'height left to close there (m)').toBeGreaterThan(10)
      expect(drawn).toMatchObject({ groundspeed: 0, groundTrack: null, verticalRate: 0 })
      expect(fastestClimb(frames), 'fastest descent (m/s)').toBeLessThanOrEqual(CLIMB_MPS)
      expect(closedS(frames), 'seconds to close').toBeGreaterThan(4.8)
      expect(closedS(frames), 'seconds to close').toBeLessThan(5.1)
      expect(frames[frames.length - 1].altitude, 'height once closed').toBe(GROUND_ALTITUDE_M)
    })

    it('a newer sample that moves it leaves that height closing in the bracket, with no step', () => {
      const moving: Sample = { ...standing[0], east: 10, kts: 10, observedS: 70, receivedS: 70 + VNAS_LAG_MS / 1000 }
      const frames = from(storeFrames([...standing, reportUp(200), ...back, moving], { untilMs: 80_000 }), 65_000)
      const parked = frames.filter((f) => f.displayS > 67 && f.ms < 70_000)
      expect(parked.length, 'frames parked').toBeGreaterThan(30)
      expect(over(from(frames, 70_100)[0]), 'height left to close in the bracket (m)').toBeGreaterThan(80)
      expect(fastestClimb(frames), 'fastest descent (m/s)').toBeLessThanOrEqual(CLIMB_MPS)
      expect(closedS(frames), 'seconds to close').toBeGreaterThan(9.6)
      expect(closedS(frames), 'seconds to close').toBeLessThan(10.1)
    })

    it('the host clock going back 20 s draws it at the height of the sample at once', () => {
      const samples = [...standing, reportUp(200), ...back]
      const frames = storeFrames(samples, { untilMs: 80_000, clockBack: { afterS: 67.5, byMs: 20_000 } })
      const at = clockBackFrame(frames)
      expect(over(frames[at - 1]), 'height left to close before the step, parked (m)').toBeGreaterThan(50)
      expect(Math.max(...frames.slice(at).map((f) => Math.abs(over(f)))), 'furthest off after it (m)').toBeLessThan(1e-6)
    })
  })

  describe('an aircraft on a report that parks at samples display time has passed', () => {
    const standing = eastbound(0, true)[0]
    const LANDED_MS = 90_000
    const report = (up: number, observedS: number, receivedS: number): Sample => ({ ...standing, source: 'vatsim', up, observedS, receivedS })
    // No frame is drawn while they arrive, so none is drawn from the first, which alone does not show a stop
    const landed = [88.7, 89.35, 90].map((receivedS, i): Sample => ({ ...standing, observedS: 82 + i, receivedS }))
    const pausedMs: [number, number] = [88_650, LANDED_MS]
    const parkedFrom = (reports: Sample[]) => {
      const frames = storeFrames([...eastbound(0, true), ...reports, ...landed], { untilMs: LANDED_MS + 40_000, pausedMs })
      const at = frames.findIndex((f) => f.ms >= LANDED_MS)
      expect(frames[at].displayS, 'display time past the samples').toBeGreaterThan(84)
      return { frames, at, over: (f: Frame) => f.altitude - GROUND_ALTITUDE_M }
    }

    it('1,500 m lower, it is drawn at their height at once', () => {
      const { frames, at, over } = parkedFrom([report(1500, 40, 45), report(1700, 80, 86)])
      expect(over(frames[at - 1]), 'height over the samples before (m)').toBeGreaterThan(1500)
      expect(Math.max(...frames.slice(at).map((f) => Math.abs(over(f)))), 'furthest off their height (m)').toBeLessThan(1e-6)
    })

    it.each([
      { name: 'with a gap to its report still open', reports: [report(600, 40, 45), report(700, 80, 86)] },
      { name: 'with no gap to its report open', reports: [report(600, 40, 45)] },
    ])('600 m lower, $name, it descends to them at 4,000 ft/min', ({ reports }) => {
      const { frames, at, over } = parkedFrom(reports)
      expect(over(frames[at - 1]), 'height over the samples before (m)').toBeGreaterThan(590)
      expectHeightHeld(frames.slice(at - 1))
      expect(over(frames[frames.length - 1]), 'height over them once closed (m)').toBe(0)
    })
  })

  it('a parked aircraft whose height gap is open moves on to another report with no height step', () => {
    const standing = eastbound(0, true)[0]
    const report = (up: number, observedS: number, receivedS: number): Sample => ({ ...standing, source: 'vatsim', up, observedS, receivedS })
    const back = [65, 66, 67].map((observedS): Sample => ({ ...standing, observedS, receivedS: observedS + VNAS_LAG_MS / 1000 }))
    // The first report is too high to climb to, so the aircraft is at 880 m when the samples come back
    const reports = [report(1000, 40, 45), report(880, 50, 55)]
    const samples = [...eastbound(0, true), ...reports, ...back, report(100, 90, 92)]
    const frames = from(storeFrames(samples, { untilMs: 130_000 }), 64_900)
    const turned = 67_000 + VNAS_LAG_MS + 30_000
    const parked = from(frames, turned - 20)[0]
    expect(parked.altitude - GROUND_ALTITUDE_M, 'height left to close as it leaves its samples (m)').toBeGreaterThan(180)
    expectHeightHeld(frames)
    expect(frames[frames.length - 1].altitude, 'height at the end').toBeCloseTo(GROUND_ALTITUDE_M + 100, 6)
  })

  it('at 250 kt, a report 950 m up is drawn at from the first frame', () => {
    const samples = leavingCoverage(250, { east: 0, north: 0, up: 950 })
    const frames = from(storeFrames(samples, { untilMs: 60_000 }), SWITCH_MS)
    const off = Math.max(...frames.map((f) => Math.abs(f.altitude - (AIR_ALTITUDE_M + 950))))
    expect(off, 'furthest off the height of the report (m)').toBeLessThan(TOLERANCE_M)
  })

  it('at a taxi of 10 kt, a heading 90 degrees off closes no later than a gap of 50 m, at most 12 degrees a second', () => {
    const vnas = eastbound(10, true)
    const stood = from(storeFrames(vnas, { untilMs: 40_000 }), 39_900)[0]
    useAircraftTimelineStore.getState().clear()
    const taxi = { observedS: 43, receivedS: 45, kts: 10, heading: 0, ground: true }
    const report = reportReaching({ east: stood.east + 50, north: stood.north }, SWITCH_DISPLAY_S, taxi)
    const frames = from(storeFrames([...vnas, report], { untilMs: 75_000 }), SWITCH_MS - 100)
    const placed = frames.find((f) => offReport(f, report) < TOLERANCE_M)
    const turned = frames.find((f) => Math.abs(angleDifference(f.heading, 0)) < 0.01)
    expect(turned?.ms, 'heading closed (ms)').toBeLessThanOrEqual((placed?.ms ?? Number.NaN) + FRAME_MS)
    expect(fastestTurn(frames), 'degrees a second').toBeLessThanOrEqual(12 + TURN_TOLERANCE_DEG_PER_S)
  })

  it('the host clock going back 20 ms during the ease does not end it', () => {
    const samples = leavingCoverage(250, { east: 0, north: 1000 })
    const frames = storeFrames(samples, { untilMs: 60_000, clockBack: { afterS: 51, byMs: 20 } })
    const back = clockBackFrame(frames)
    const report = samples[samples.length - 1]
    expect(offReport(frames[back], report), 'still off the report (m)').toBeGreaterThan(500)
    expect(metres(frames[back], frames[back - 1]), 'moved in the frame of the step (m)').toBeLessThan(5)
    expectNoJump(frames.slice(back), 250)
  })

  it.each([
    { name: 'a frame loop paused over the switch', pausedMs: [48_000, 51_000] as [number, number], fromMs: 51_000 },
    { name: 'a frame loop paused during the ease', pausedMs: [53_000, 56_000] as [number, number], fromMs: 56_000 },
  ])('$name draws the aircraft at the report, with no ease', ({ pausedMs, fromMs }) => {
    expect(pausedMs[1] - pausedMs[0]).toBeGreaterThan(DROP_CONTACT_SEEK_MS)
    const samples = leavingCoverage(250, { east: 0, north: 1000 })
    const frames = from(storeFrames(samples, { untilMs: 60_000, pausedMs }), fromMs)
    const off = Math.max(...frames.map((f) => offReport(f, samples[samples.length - 1])))
    expect(off, 'furthest off the report (m)').toBeLessThan(ON_REPORT_M)
  })

  it('back from a buffer-replay seek during the ease, the aircraft is drawn at the report', () => {
    const samples = leavingCoverage(250, { east: 0, north: 1000 })
    const seek = () => {
      // As the replay store seeks: it clears where the aircraft was drawn
      useReplayStore.setState({ playbackMode: 'replay' })
      useAircraftTimelineStore.getState().clearInterpolationState()
      useAircraftTimelineStore.getState().getInterpolatedStates(T0 + 15_000, null)
      useReplayStore.setState({ playbackMode: 'live' })
    }
    const frames = storeFrames(samples, { untilMs: 60_000, actions: [{ atMs: 52_990, run: seek }] })
    const report = samples[samples.length - 1]
    expect(offReport(from(frames, 52_900)[0], report), 'off the report before the seek (m)').toBeGreaterThan(100)
    const off = Math.max(...from(frames, 53_000).map((f) => offReport(f, report)))
    expect(off, 'furthest off the report after it (m)').toBeLessThan(ON_REPORT_M)
  })

  it('a taxiing aircraft that stands since its samples ended stays there on a report at its spot, and eases 100 m to the next over 15 s', () => {
    // 1 s on at 15 kt and 3 s of slowing down cover what 2.5 s at 15 kt does
    const stand = { east: knotsToMps(15) * (LAST_VNAS_S + 2.5), north: 0 }
    const standing = { source: 'vatsim' as const, kts: 0, heading: 90, ground: true }
    const atSpot: Sample = { ...standing, ...stand, observedS: 43, receivedS: 45 }
    const further: Sample = { ...standing, east: stand.east + 100, north: 0, observedS: 52, receivedS: 60 }
    const frames = storeFrames([...eastbound(15, true), atSpot, further], { untilMs: 80_000 })
    const resting = from(frames, 45_000).filter((f) => f.ms < 60_000)
    expect(Math.max(...resting.map((f) => metres(f, stand))), 'moved while it stands (m)').toBeLessThan(0.1)
    const eased = from(frames, 59_900)
    const excess = worstExcess(eased, (a, b) => (100.1 * (b.ms - a.ms)) / 15_000)
    expect(excess, 'worst frame step over the closing rate (m)').toBeLessThanOrEqual(TOLERANCE_M)
    const arrived = eased.find((f) => metres(f, further) < TOLERANCE_M)
    expect(((arrived?.ms ?? Number.NaN) - 60_000) / 1000, 'seconds to the next spot').toBeCloseTo(15, 1)
  })
})

describe('an aircraft that never left VATSIM (TC3D-455)', () => {
  const KTS = 250
  /** Reports of an eastbound flight observed every 15 s, received 1 s later. */
  const onTime = [0, 15, 30].map((observedS): Sample => {
    return { source: 'vatsim', observedS, receivedS: observedS + 1, east: knotsToMps(KTS) * observedS, north: 0, kts: KTS, heading: 90 }
  })

  it('a late report is eased to in the same way', () => {
    const late = { ...onTime[2], observedS: 45, receivedS: 65, east: knotsToMps(KTS) * 45, north: 200 }
    const frames = storeFrames([...onTime, late], { untilMs: 80_000 })
    const at = from(frames, 65_000)[0]
    expect(at.displayS, 'display time past the late report').toBeGreaterThan(45)
    expect(offReport(at, late), 'the gap (m)').toBeGreaterThan(150)
    expectNoJump(from(frames, 50_000), KTS)
    const closedS = closedAfterS(frames, late, 65_000)
    expect(closedS, 'seconds to close').toBeGreaterThan(5.5)
    expect(closedS, 'seconds to close').toBeLessThan(6.5)
  })

  it('the host clock going back 20 s during the ease draws the aircraft at the report', () => {
    const late = { ...onTime[2], observedS: 45, receivedS: 80, east: knotsToMps(KTS) * 45, north: 800 }
    const frames = storeFrames([...onTime, late], { untilMs: 100_000, clockBack: { afterS: 67, byMs: 20_000 } })
    const back = clockBackFrame(frames)
    expect(frames[back].displayS, 'display time after the step, past the report').toBeGreaterThan(45)
    expect(offReport(frames[back - 1], late), 'off the report before the step (m)').toBeGreaterThan(100)
    const off = Math.max(...frames.slice(back).map((f) => offReport(f, late)))
    expect(off, 'furthest off the report after it (m)').toBeLessThan(ON_REPORT_M)
  })

  it('the host clock going back 20 s in a bracket draws the heading of the bracket', () => {
    const next: Sample = { ...onTime[2], observedS: 110, receivedS: 111, east: knotsToMps(KTS) * 110, heading: 135 }
    const frames = storeFrames([...onTime, next], { untilMs: 118_000, clockBack: { afterS: 98, byMs: 20_000 } })
    const back = clockBackFrame(frames)
    const between = (f: Frame) => 90 + (45 * (f.displayS - 30)) / 80
    expect(frames[back].displayS, 'display time after the step, in the same bracket').toBeGreaterThan(30)
    expect(between(frames[back - 1]) - frames[back - 1].heading, 'heading left to close').toBeGreaterThan(5)
    const off = Math.max(...frames.slice(back).map((f) => Math.abs(f.heading - between(f))))
    expect(off, 'furthest off the heading of the bracket (degrees)').toBeLessThan(1e-6)
  })

  it('a light aircraft turning at 100 kt closes its heading at 6.3 degrees a second from each entry into a bracket', () => {
    const kts = 100
    const radiusM = knotsToMps(kts) / ((3 * Math.PI) / 180)
    const turning = (observedS: number, receivedS: number): Sample => {
      const angle = (3 * observedS * Math.PI) / 180
      const spot = { east: radiusM * Math.sin(angle), north: radiusM * (Math.cos(angle) - 1) }
      return { source: 'vatsim', observedS, receivedS, ...spot, kts, heading: 90 + 3 * observedS }
    }
    const reports = [0, 15, 30].map((observedS) => turning(observedS, observedS + 1))
    // Each arrives 10 s of display time after the one before was reached, 5 s before its own
    for (const observedS of [45, 60, 75]) reports.push(turning(observedS, secondDisplaying(reports, observedS - 5)))
    const entriesMs = reports.slice(3).map((r) => r.receivedS * 1000)
    const frames = from(storeFrames(reports, { untilMs: entriesMs[2] + 4000 }), entriesMs[0] - 50)
    const offTurn = (f: Frame) => angleDifference(90 + 3 * f.displayS, f.heading)
    for (const entryMs of entriesMs) {
      const closing = from(frames, entryMs - 1).filter((f) => f.ms < entryMs + 3500)
      expect(Math.abs(offTurn(closing[0])), 'heading left to close at the entry').toBeGreaterThan(25)
      expect(fastestClosing(closing, offTurn), 'closing (degrees a second)').toBeLessThanOrEqual(6.3 + 0.01)
      const closedDeg = Math.abs(offTurn(closing[0])) - Math.abs(offTurn(closing[closing.length - 1]))
      const seconds = (closing[closing.length - 1].ms - closing[0].ms) / 1000
      expect(closedDeg / seconds, 'closing on average (degrees a second)').toBeCloseTo(6.3, 1)
    }
    expect(fastestTurn(frames), 'drawn turn (degrees a second)').toBeLessThanOrEqual(9.3 + 0.01)
  })

  describe('height into a bracket from extrapolation', () => {
    const CLIMB_MPS = 20.33
    // A steady level flight turning into a descent of over 210 m a minute is drawn on a line eased by this much
    const EASED = 0.7

    /** The reports on time, then one `up` m higher, received with display time `leadS` before it. */
    const nextReport = (up: number, leadS: number, observedS = 45) => {
      const receivedS = secondDisplaying(onTime, observedS - leadS)
      const next: Sample = { ...onTime[2], observedS, receivedS, east: knotsToMps(KTS) * observedS, up }
      return { next, entryMs: receivedS * 1000, samples: [...onTime, next] }
    }

    it('a report 226 m lower, 0.2 s ahead, is descended to at 4,000 ft/min on top of the line between the reports', () => {
      const { next, entryMs, samples } = nextReport(-226, 0.2)
      const frames = from(storeFrames(samples, { untilMs: entryMs + 15_000 }), entryMs - 50)
      const off = (f: Frame) => f.altitude - (f.ms < entryMs - 1 ? f.altitude : heightBetween(onTime[2], next, EASED, f.displayS))
      const entered = from(frames, entryMs - 1)
      expect(entered[0].displayS, 'display time, before the report').toBeLessThan(45)
      expect(Math.abs(entered[0].altitude - frames[frames.indexOf(entered[0]) - 1].altitude), 'step at the entry (m)').toBeLessThan(0.4)
      expect(fastestClosing(entered, off), 'closing (m/s)').toBeLessThanOrEqual(CLIMB_MPS)
      const closed = entered.find((f) => Math.abs(off(f)) < TOLERANCE_M)
      const closedS = ((closed?.ms ?? Number.NaN) - entryMs) / 1000
      expect(closedS, 'seconds to close').toBeGreaterThan(10.5)
      expect(closedS, 'seconds to close').toBeLessThan(11.5)
      expect(frames[frames.length - 1].altitude, 'height at the end').toBeCloseTo(AIR_ALTITUDE_M - 226, 6)
    })

    it.each([
      { name: '0.2 s ahead', leadS: 0.2, observedS: 45 },
      { name: '10 s ahead', leadS: 10, observedS: 60 },
    ])('a report 3,000 m lower, $name, draws the height of the bracket at once, and the heading still eases', (c) => {
      const { next, entryMs, samples } = nextReport(-3000, c.leadS, c.observedS)
      next.heading = 135
      const frames = from(storeFrames(samples, { untilMs: entryMs + 20_000 }), entryMs - 50)
      const entered = from(frames, entryMs - 1)
      const before = frames[frames.indexOf(entered[0]) - 1]
      const own = (f: Frame) => heightBetween(onTime[2], next, EASED, f.displayS)
      expect(before.altitude - own(entered[0]), 'height gap at the entry (m)').toBeGreaterThan(915)
      expect(Math.max(...entered.map((f) => Math.abs(f.altitude - own(f)))), 'furthest off the bracket (m)').toBeLessThan(1e-6)
      expect(Math.abs(entered[0].heading - before.heading), 'heading step at the entry (degrees)').toBeLessThan(0.2)
      const past = entered.filter((f) => f.displayS > c.observedS)
      expect(fastestTurn(past), 'degrees a second past the report').toBeLessThanOrEqual(3 + TURN_TOLERANCE_DEG_PER_S)
      expect(frames[frames.length - 1].heading, 'heading once closed').toBeCloseTo(135, 6)
    })

    it('a report 900 m lower, 0.2 s ahead, is descended to at 4,000 ft/min', () => {
      const { next, entryMs, samples } = nextReport(-900, 0.2)
      const frames = from(storeFrames(samples, { untilMs: entryMs + 50_000 }), entryMs - 1)
      const off = (f: Frame) => f.altitude - heightBetween(onTime[2], next, EASED, f.displayS)
      expect(off(frames[0]), 'height gap at the entry (m)').toBeGreaterThan(850)
      expect(fastestClosing(frames, off), 'closing (m/s)').toBeLessThanOrEqual(CLIMB_MPS)
      const closed = frames.find((f) => Math.abs(off(f)) < TOLERANCE_M)
      const closedS = ((closed?.ms ?? Number.NaN) - entryMs) / 1000
      expect(closedS, 'seconds to close').toBeGreaterThan(42)
      expect(closedS, 'seconds to close').toBeLessThan(44.5)
    })

    it('that height goes on closing past the report, with no step as the aircraft passes it', () => {
      const { entryMs, samples } = nextReport(-226, 0.2)
      const frames = from(storeFrames(samples, { untilMs: entryMs + 5000 }), entryMs - 1)
      const past = frames.findIndex((f) => f.displayS > 45)
      expect(past, 'the first frame past the report').toBeGreaterThan(0)
      expect(frames[past].altitude - (AIR_ALTITUDE_M - 226), 'still over the report (m)').toBeGreaterThan(200)
      expect(Math.abs(frames[past].altitude - frames[past - 1].altitude), 'height step (m)').toBeLessThan(0.45)
      expect(fastestClimb(frames.slice(past)), 'descent past it (m/s)').toBeLessThanOrEqual(CLIMB_MPS)
    })

    it.each([
      { name: 'in the bracket', afterS: 109.9 },
      { name: 'past the report', afterS: 111 },
    ])('the host clock going back 20 s $name draws the height of the bracket at once', ({ afterS }) => {
      const { next, entryMs, samples } = nextReport(-226, 0.2, 110)
      const frames = storeFrames(samples, { untilMs: entryMs + 10_000, clockBack: { afterS, byMs: 20_000 } })
      const back = clockBackFrame(frames)
      const line = (f: Frame) => heightBetween(onTime[2], next, 226 / 80 / 5, f.displayS)
      expect(frames[back].displayS, 'display time after the step, before the report').toBeLessThan(95)
      expect(frames[back - 1].altitude - (AIR_ALTITUDE_M - 226), 'over the report before it (m)').toBeGreaterThan(150)
      const off = Math.max(...frames.slice(back).map((f) => Math.abs(f.altitude - line(f))))
      expect(off, 'furthest off the height of the bracket (m)').toBeLessThan(TOLERANCE_M)
    })

    it('a small gap in height 5 s before the report is closed by the time of the report', () => {
      const { entryMs, samples } = nextReport(-30, 5)
      const frames = from(storeFrames(samples, { untilMs: entryMs + 15_000 }), entryMs - 50)
      const past = frames.findIndex((f) => f.displayS > 45)
      expect(frames[past - 1].altitude, 'height just before the report').toBeLessThan(AIR_ALTITUDE_M - 29.7)
      expect(frames[past].altitude, 'height past the report').toBeCloseTo(AIR_ALTITUDE_M - 30, 1)
      expect(fastestClimb(frames), 'descent (m/s)').toBeLessThan(8)
    })
  })

  it('display time stepping back from past a report to before it starts anew from the drawn point', () => {
    const frames = storeFrames(onTime, { untilMs: 52_000, clockBack: { afterS: 30.8, byMs: 1600 } })
    const back = frames.findIndex((f, i) => i > 0 && f.displayS < frames[i - 1].displayS - 1)
    expect(frames[back - 1].displayS, 'display time before the step').toBeGreaterThan(30.7)
    expect(frames[back].displayS, 'display time after it, before the report').toBeLessThan(30)
    expect(metres(frames[back], frames[back - 1]), 'moved in the frame of the step (m)').toBeLessThan(5)
  })
})

describe('one report left after a vNAS drop (TC3D-408)', () => {
  const DROP_MS = 21_000
  const SEED_S = 20.9

  /** Drops the aircraft's vNAS with VATSIM's pilot list holding one report, by default newer than the last vNAS sample. */
  const dropWith = (seed: Omit<Sample, 'source' | 'observedS' | 'receivedS'>, observedS = SEED_S, atMs = DROP_MS) => () => {
    const pilot: PilotData = {
      cid: 1,
      name: 'Test Pilot',
      callsign: CS,
      server: 'USA-WEST',
      pilot_rating: 0,
      latitude: LAT + seed.north / M_PER_DEG_LAT,
      longitude: LON + seed.east / M_PER_DEG_LON,
      altitude: (seed.ground ? GROUND_ALTITUDE_M : AIR_ALTITUDE_M) / 0.3048,
      groundspeed: seed.kts,
      transponder: '1200',
      heading: seed.heading,
      qnh_i_hg: 29.92,
      qnh_mb: 1013,
      flight_plan: null,
      logon_time: '2026-01-01T00:00:00Z',
      last_updated: '2026-01-01T00:00:00Z',
    }
    useVatsimStore.setState({
      allPilots: [pilot],
      lastVatsimTimestamp: T0 + observedS * 1000,
      isPolling: true,
      lastUpdate: new Date(T0 + atMs - 50),
    })
    useAircraftTimelineStore.getState().dropSourceObservations('vnas', [CS])
    expect(useAircraftTimelineStore.getState().timelines.get(CS)?.observations, 'reports left').toHaveLength(1)
  }

  it('at 250 kt it is drawn in every frame and keeps moving, with no hop', () => {
    const seed = { east: knotsToMps(250) * SEED_S, north: 100, kts: 250, heading: 90 }
    const all = loopFrames(eastbound(250), { untilMs: 45_000, actions: [{ atMs: DROP_MS, run: dropWith(seed) }] })
    const last = all.filter((f) => f !== null)
    const frames = from(last, DROP_MS - 100)
    expect(all.slice(all.indexOf(frames[0])).filter((f) => f === null).length, 'frames not drawn').toBe(0)
    expectNoJump(frames, 250)
    const perSecond = frames.slice(60).map((f, i) => metres(f, frames[i]))
    expect(Math.min(...perSecond), 'least distance flown in a second (m)').toBeGreaterThan(50)
    const report: Sample = { ...seed, source: 'vatsim', observedS: SEED_S, receivedS: SEED_S }
    expect(offReport(frames[frames.length - 1], report), 'off the report at the end (m)').toBeLessThan(ON_REPORT_M)
  })

  it('at 15 kt on the ground it eases to the report, stands there and moves on with the second one', () => {
    const seed = { east: knotsToMps(15) * SEED_S + 20, north: 0, kts: 15, heading: 90, ground: true }
    const second: Sample = { ...seed, source: 'vatsim', east: seed.east + 100, observedS: 39, receivedS: 40 }
    let standing: TimelineInterpolationResult | null = null
    const look = () => {
      standing = useAircraftTimelineStore.getState().getInterpolatedState(CS, T0 + 38_000)
    }
    const actions = [
      { atMs: DROP_MS, run: dropWith(seed) },
      { atMs: 38_000, run: look },
    ]
    const all = loopFrames([...eastbound(15, true), second], { untilMs: 70_000, actions })
    const last = all.filter((f) => f !== null)
    const frames = from(last, DROP_MS - 100)
    expect(all.slice(all.indexOf(frames[0])).filter((f) => f === null).length, 'frames not drawn').toBe(0)
    expectNoJump(frames, 20)
    const waiting = from(frames, 37_000).filter((f) => f.ms < 40_000)
    expect(Math.max(...waiting.map((f) => metres(f, seed))), 'off the report while it waits (m)').toBeLessThan(TOLERANCE_M)
    expect(standing).toMatchObject({ groundspeed: 0, groundTrack: null, verticalRate: 0 })
    expect(metres(frames[frames.length - 1], seed), 'moved on from the first report (m)').toBeGreaterThan(50)
  })

  it('at 28 kt a report 180 m ahead is eased to over 15 s, not redrawn', () => {
    const vnas = eastbound(28, true)
    const before = storeFrames(vnas, { untilMs: DROP_MS })
    const drawnEast = before[before.length - 1].east
    useAircraftTimelineStore.getState().clear()
    const seed = { east: drawnEast + 180, north: 0, kts: 28, heading: 90, ground: true }
    const frames = storeFrames(vnas, { untilMs: 45_000, actions: [{ atMs: DROP_MS, run: dropWith(seed) }] })
    expectNoJump(from(frames, DROP_MS - 100), 28)
    const arrived = frames.find((f) => metres(f, seed) < TOLERANCE_M)
    expect(((arrived?.ms ?? Number.NaN) - DROP_MS) / 1000, 'seconds to the report').toBeCloseTo(15, 1)
  })

  it('an aircraft whose heading is only derived starts to turn from the heading it was drawn with', () => {
    const turning = eastbound(0, true).map((s) => ({ ...s, heading: 90 + 3 * s.observedS, derivedHeading: true }))
    const seed = { east: 0, north: 0, kts: 0, heading: 170, ground: true }
    const frames = storeFrames(turning, { untilMs: 35_000, actions: [{ atMs: DROP_MS, run: dropWith(seed) }] })
    const at = frames.findIndex((f) => f.ms >= DROP_MS)
    expect(frames[at - 1].heading, 'drawn heading before the drop').toBeGreaterThan(140)
    expect(Math.abs(frames[at].heading - frames[at - 1].heading), 'heading step at the drop').toBeLessThan(0.3)
    expect(frames[frames.length - 1].heading, 'heading once closed').toBeCloseTo(170, 6)
  })

  it('a hold that starts while a height gap closes in a bracket does not step the height', () => {
    const lower: Sample = { ...eastbound(250)[0], ...flownTo(eastbound(250)[0], 30), up: -226, observedS: 30, receivedS: 30.08 }
    const seed = { east: knotsToMps(250) * 25, north: 0, kts: 250, heading: 90 }
    const dropMs = 30_600
    const actions = [{ atMs: dropMs, run: dropWith(seed, 25, dropMs) }]
    const frames = storeFrames([...eastbound(250), lower], { untilMs: 33_000, actions })
    const at = frames.findIndex((f) => f.ms >= dropMs)
    expect(frames[at].displayS, 'display time as the hold starts, before its point').toBeLessThan(30)
    expect(frames[at - 1].altitude - (AIR_ALTITUDE_M - 226), 'height left to close there (m)').toBeGreaterThan(150)
    const step = Math.abs(frames[at].altitude - frames[at - 1].altitude)
    expect(step, 'height step as the hold starts (m)').toBeLessThanOrEqual((20.33 * FRAME_MS) / 1000)
  })

  describe('a hold that starts on the way to its point', () => {
    const CLIMB_MPS = 20.33
    const path = eastbound(250)
    /** A vNAS sample on the flight's path, received as its display time is still some way before it. */
    const onPath = (observedS: number, receivedS: number, more: Partial<Sample> = {}): Sample => ({
      ...path[0],
      ...flownTo(path[0], observedS),
      observedS,
      receivedS,
      ...more,
    })
    const point = onPath(30, 30.08, { up: -270 })

    interface AfterDrop {
      reports?: (dropS: number) => Sample[]
      /** Buffer replay this long after the drop */
      seekS?: number
      /** VATSIM's record of the aircraft has it on the ground */
      groundSeed?: boolean
      /** How long after the drop the frames end (15 s by default) */
      untilS?: number
    }

    /** The frames of a flight whose vNAS drops as display time is `leadS` before its newest sample. */
    const heldFrom = (samples: Sample[], leadS: number, after: AfterDrop = {}) => {
      const target = samples[samples.length - 1]
      const dropS = secondDisplaying(samples, target.observedS - leadS)
      const dropMs = dropS * 1000
      const seedS = target.observedS - 5
      const seed = { ...flownTo(path[0], seedS), kts: 250, heading: 90, ground: after.groundSeed }
      const seek = () => {
        useReplayStore.setState({ playbackMode: 'replay' })
        useAircraftTimelineStore.getState().clearInterpolationState()
        useAircraftTimelineStore.getState().getInterpolatedStates(T0 + 10_000, null)
        useReplayStore.setState({ playbackMode: 'live' })
      }
      const actions = [{ atMs: dropMs, run: dropWith(seed, seedS, dropMs) }]
      if (after.seekS !== undefined) actions.push({ atMs: dropMs + after.seekS * 1000, run: seek })
      const frames = storeFrames([...samples, ...(after.reports?.(dropS) ?? [])], { untilMs: dropMs + (after.untilS ?? 15) * 1000, actions })
      const at = frames.findIndex((f) => f.ms >= dropMs)
      const left = (f: Frame) => f.altitude - (AIR_ALTITUDE_M + (target.up ?? 0))
      // The store turns the height VATSIM gives into one over the ellipsoid
      const stored = useAircraftTimelineStore.getState().timelines.get(CS)?.observations ?? []
      const seedUp = (stored.find((o) => o.observedAt === T0 + seedS * 1000)?.altitude ?? Number.NaN) - AIR_ALTITUDE_M
      return { frames, at, dropMs, left, held: frames.slice(at - 1), seedUp }
    }

    it.each([
      { name: '0.1 s before its point', leadS: 0.1 },
      { name: 'at the time of its point', leadS: 0 },
    ])('$name, 200 m of height goes on closing at 4,000 ft/min', ({ leadS }) => {
      const { frames, at, dropMs, left, held } = heldFrom([...path, point], leadS)
      expect(30 - frames[at].displayS, 'display time left to the point (s)').toBeCloseTo(leadS, 1)
      expect(left(frames[at - 1]), 'height left as the hold starts (m)').toBeGreaterThan(175)
      expect(fastestClimb(held), 'fastest descent (m/s)').toBeLessThanOrEqual(CLIMB_MPS)
      const reached = held.find((f) => Math.abs(left(f)) < TOLERANCE_M)
      const reachedS = ((reached?.ms ?? Number.NaN) - dropMs) / 1000
      expect(reachedS, 'seconds to the height of the point').toBeGreaterThan(8.5)
      expect(reachedS, 'seconds to the height of the point').toBeLessThan(10.5)
    })

    it('5 s before its point, 30 m of height is closed by the time of the point', () => {
      const { frames, at, left, held } = heldFrom([...path, onPath(36, 30.08, { up: -64 })], 5)
      expect(left(frames[at - 1]), 'height left as the hold starts (m)').toBeGreaterThan(25)
      expect(left(frames[at - 1]), 'height left as the hold starts (m)').toBeLessThan(35)
      expect(fastestClimb(held), 'fastest descent (m/s)').toBeLessThanOrEqual(CLIMB_MPS)
      const later = from(held, held[1].ms + 2000)[0]
      expect(left(later), 'height left 2 s into the hold (m)').toBeGreaterThan(15)
      const reached = held.find((f) => f.displayS >= 36)
      expect(Math.abs(left(reached as Frame)), 'height left at the point (m)').toBeLessThan(0.2)
    })

    it('a newer report that ends the hold while the height closes does not step it', () => {
      const reports = (dropS: number) => [onPath(32, dropS + 3, { source: 'vatsim', up: -270 })]
      const { frames, dropMs, left, held } = heldFrom([...path, point], 0.1, { reports })
      const moved = frames.findIndex((f) => f.ms > dropMs + 1000 && f.displayS > 30)
      expect(frames[moved].ms, 'held until the report (ms)').toBeGreaterThanOrEqual(dropMs + 3000 - 1)
      const released = frames.find((f) => f.displayS > 32)
      expect(left(released as Frame), 'height left as the hold is released (m)').toBeGreaterThan(40)
      expect(fastestClimb(held), 'fastest descent (m/s)').toBeLessThanOrEqual(CLIMB_MPS)
      expect(left(frames[frames.length - 1]), 'height left at the end (m)').toBeCloseTo(0, 6)
    })

    describe('that expires on the way to a newer report', () => {
      it.each([
        { name: 'its height part open', up: -800, reportS: 49, groundSeed: false, leftM: [40, 240], offLineM: 0 },
        { name: 'its height part closed', up: -500, reportS: 49, groundSeed: false, leftM: [0, 0.01], offLineM: 100 },
        { name: 'over 914 m off the new line', up: 850, reportS: 120, groundSeed: true, leftM: [80, 290], offLineM: 915 },
      ])('with $name, it does not step the height', (c) => {
        const target = onPath(30, 30.08, { up: c.up })
        const report = onPath(c.reportS, 0, { source: 'vatsim', up: c.up })
        const reports = (dropS: number) => [{ ...report, receivedS: dropS + 20 }]
        const { frames, dropMs, left, held, seedUp } = heldFrom([...path, target], 0.1, { reports, groundSeed: c.groundSeed, untilS: 130 })
        const seed = onPath(25, 0, { up: seedUp })
        const expired = frames.findIndex((f) => f.ms >= dropMs + 30_000)
        const last = frames[expired - 1]
        const lineAt = (before: Sample, displayS: number) => heightBetween(before, report, 0, displayS)
        expect(last.displayS, 'display time past the point').toBeGreaterThan(30)
        expect(frames[expired].displayS, 'display time at the expiry, before the report').toBeLessThan(c.reportS)
        expect(Math.abs(left(last)), 'height left at the expiry (m)').toBeGreaterThanOrEqual(c.leftM[0])
        expect(Math.abs(left(last)), 'height left at the expiry (m)').toBeLessThanOrEqual(c.leftM[1])
        expect(Math.abs(last.altitude - lineAt(seed, frames[expired].displayS)), 'off the new line (m)').toBeGreaterThan(c.offLineM)
        // The frame of the expiry opens the gap to the new line, at the height of the frame before
        expectHeightHeld(held, (a, b) => {
          if (b === frames[expired]) return 0
          const before = b.ms < frames[expired].ms ? target : seed
          return lineAt(before, b.displayS) - lineAt(before, a.displayS)
        })
        expect(left(frames[frames.length - 1]), 'height left at the end (m)').toBeCloseTo(0, 6)
      })
    })

    it('that expires with over 914 m to its report climbs to it at 4,000 ft/min, not redrawn', () => {
      const { frames, dropMs, held, seedUp } = heldFrom([...path, onPath(30, 30.08, { up: -1200 })], 0.1, { untilS: 100 })
      const last = from(frames, dropMs + 29_900)[0]
      expect(last.altitude, 'height before the expiry').toBeCloseTo(AIR_ALTITUDE_M - 1200, 6)
      expectHeightHeld(held)
      expect(seedUp + 1200, 'height to its report (m)').toBeGreaterThan(915)
      expect(frames[frames.length - 1].altitude, 'height at the end').toBeCloseTo(AIR_ALTITUDE_M + seedUp, 6)
    })

    it.each([
      { name: 'open', againS: 3 },
      { name: 'closed', againS: 15 },
    ])('a second drop at another point, the height part $name, closes on that point with no step', ({ againS }) => {
      const dropS = secondDisplaying([...path, point], 29.9)
      const atS = dropS + againS
      const newer = onPath(31, atS, { up: -500 })
      const seed = { ...flownTo(path[0], 25), kts: 250, heading: 90 }
      const actions = [dropS, atS].map((s) => ({ atMs: s * 1000, run: dropWith(seed, 25, s * 1000) }))
      const frames = from(storeFrames([...path, point, newer], { untilMs: atS * 1000 + 25_000, actions }), dropS * 1000 - 20)
      const last = from(frames, atS * 1000 - 20)[0]
      const left = last.altitude - (AIR_ALTITUDE_M - 270)
      expect(left > TOLERANCE_M, 'height still open at the second drop').toBe(againS === 3)
      expectHeightHeld(frames)
      expect(frames[frames.length - 1].altitude, 'height at the end').toBeCloseTo(AIR_ALTITUDE_M - 500, 6)
    })

    it('back from buffer replay during the hold, the aircraft is drawn at the height of the point', () => {
      const { frames, dropMs, left } = heldFrom([...path, point], 0.1, { seekS: 2 })
      const back = frames.findIndex((f) => f.ms >= dropMs + 2000)
      expect(left(frames[back - 1]), 'height left before the seek (m)').toBeGreaterThan(100)
      expect(Math.max(...frames.slice(back).map((f) => Math.abs(left(f)))), 'furthest off after it (m)').toBeLessThan(1e-6)
    })

    it('a gap with only a heading part is dropped, and the position does not stop', () => {
      const turned = [30, 31, 32, 33].map((s) => onPath(s, s + 0.08, { heading: 135 }))
      const { frames, at, held } = heldFrom([...path, ...turned], 0.5)
      expect(frames[at - 1].heading, 'heading before the hold').toBeLessThan(125)
      expect(frames[at].heading, 'heading as the hold starts').toBe(135)
      const steps = held.slice(1).filter((f) => f.displayS < 33)
      expect(Math.min(...steps.map((f) => metres(f, frames[frames.indexOf(f) - 1]))), 'least step (m)').toBeGreaterThan(1)
      expect(Math.max(...held.map((f) => Math.abs(f.altitude - AIR_ALTITUDE_M))), 'off its height (m)').toBeLessThan(1e-6)
    })

    it('without a gap the aircraft climbs and flies on to its point', () => {
      const climbing = path.slice(0, 16).map((s) => ({ ...s, up: 8 * s.observedS }))
      const { frames, held } = heldFrom(climbing, 0.5)
      const steps = held.slice(1).filter((f) => f.displayS < 15)
      expect(Math.min(...steps.map((f) => metres(f, frames[frames.indexOf(f) - 1]))), 'least step (m)').toBeGreaterThan(1)
      expect(fastestClimb(held), 'fastest climb (m/s)').toBeLessThan(8.8)
      expect(frames[frames.length - 1].altitude, 'height at the point').toBeCloseTo(AIR_ALTITUDE_M + 120, 6)
    })
  })

  describe('a newer vNAS sample and the drop between two frames', () => {
    /** The frames around a drop at `dropS`, as `newer` arrives, and the height of the last one before it off `newer`'s. */
    const droppedAt = (samples: Sample[], newer: Sample, dropS: number) => {
      const seed = { ...samples[0], ...flownTo(samples[0], 40) }
      const actions = [{ atMs: dropS * 1000, run: dropWith(seed, 40, dropS * 1000) }]
      const frames = storeFrames([...samples, { ...newer, receivedS: dropS }], { untilMs: (dropS + 29) * 1000, actions })
      const at = frames.findIndex((f) => f.ms >= dropS * 1000)
      expect(frames[at - 1].displayS, 'display time before the drop, before the sample').toBeLessThan(newer.observedS)
      const off = (f: Frame) => f.altitude - ((newer.ground ? GROUND_ALTITUDE_M : AIR_ALTITUDE_M) + (newer.up ?? 0))
      return { off, held: frames.slice(at - 1) }
    }

    it('a parked aircraft with height still to close goes on closing it at 4,000 ft/min', () => {
      const standing = eastbound(0, true)
      const high: Sample = { ...standing[0], source: 'vatsim', observedS: 40, receivedS: 45, up: 200 }
      const back = [65, 66, 67].map((observedS): Sample => ({ ...standing[0], observedS, receivedS: observedS + VNAS_LAG_MS / 1000 }))
      const { off, held } = droppedAt([...standing, high, ...back], { ...standing[0], observedS: 70 }, 70.08)
      expect(off(held[0]), 'height left at the drop (m)').toBeGreaterThan(80)
      expectHeightHeld(held)
      expect(off(held[held.length - 1]), 'height left at the end (m)').toBe(0)
    })

    const flight = (up: number, observedS: number): Sample => ({ ...eastbound(250)[0], ...flownTo(eastbound(250)[0], observedS), observedS, up })

    it.each([
      { name: 'with a gap to it still open', gapM: 300, observedS: 52 },
      { name: 'with no gap to it open', gapM: 0, observedS: 60 },
    ])('an aircraft flown on from a report, $name, closes on the height of the sample at 4,000 ft/min', ({ gapM, observedS }) => {
      const samples = leavingCoverage(250, { east: 0, north: 0, up: gapM })
      const { off, held } = droppedAt(samples, flight(-200, observedS), observedS + 0.08)
      expect(off(held[0]), 'height left at the drop (m)').toBeGreaterThan(190)
      expectHeightHeld(held)
      expect(off(held[held.length - 1]), 'height left at the end (m)').toBeCloseTo(0, 6)
    })

    it('an aircraft flown on from a report 1,500 m over the sample is drawn at its height at once', () => {
      const samples = leavingCoverage(250, { east: 0, north: 0, up: 300 })
      const { off, held } = droppedAt(samples, flight(-1500, 52), 52.08)
      expect(off(held[0]), 'height left at the drop (m)').toBeGreaterThan(1500)
      expect(Math.max(...held.slice(1).map((f) => Math.abs(off(f)))), 'furthest off its height after it (m)').toBeLessThan(1e-6)
    })
  })

  it('an aircraft that waits at its report enters the bracket to a higher one with no height step', () => {
    const seed = { east: 0, north: 0, kts: 0, heading: 90, ground: true }
    const first: Sample = { ...seed, source: 'vatsim', observedS: SEED_S, receivedS: SEED_S }
    const second: Sample = { ...first, up: 200, observedS: 39, receivedS: 40 }
    const actions = [{ atMs: DROP_MS, run: dropWith(seed) }]
    const frames = from(storeFrames([...eastbound(0, true), second], { untilMs: 70_000, actions }), 39_900)
    const line = (f: Frame) => heightBetween(first, second, 0, f.displayS)
    const entered = from(frames, 40_000)
    expect(entered[0].displayS, 'display time, before the second report').toBeLessThan(39)
    expect(line(entered[0]) - AIR_ALTITUDE_M, 'height of the line over the first report (m)').toBeGreaterThan(20)
    expectHeightHeld(frames, (a, b) => (b.ms < 40_000 ? 0 : line(b) - line(a)))
    expect(frames[frames.length - 1].altitude, 'height at the end').toBeCloseTo(GROUND_ALTITUDE_M + 200, 6)
  })

  describe('a drop hold released to reports far ahead', () => {
    const KTS = 250
    // Held 30 s from the drop, then released to reports of a flight this far ahead of the vNAS one
    const AHEAD_M = 2800
    const EXPIRY_MS = DROP_MS + 30_000
    const SECOND_MS = EXPIRY_MS + 6500
    const THIRD_MS = SECOND_MS + 5000
    const onPath = (observedS: number, receivedMs: number, north: number): Sample => {
      const east = AHEAD_M + knotsToMps(KTS) * observedS
      return { source: 'vatsim', observedS, receivedS: receivedMs / 1000, east, north, kts: KTS, heading: 90 }
    }
    const release = (reports: Sample[]) => {
      const seed = { east: AHEAD_M + knotsToMps(KTS) * 15, north: 0, kts: KTS, heading: 90 }
      const actions = [{ atMs: DROP_MS, run: dropWith(seed, 15) }]
      const frames = storeFrames([...eastbound(KTS), ...reports], { untilMs: 85_000, actions })
      const released = from(frames, EXPIRY_MS - 100)
      const closing = (a: Frame, b: Frame) => ((knotsToMps(KTS) + 4500 / 15) * (b.ms - a.ms)) / 1000
      expect(worstExcess(released, closing), 'worst frame step over flight and release (m)').toBeLessThanOrEqual(TOLERANCE_M)
      return frames
    }

    it('the next report, 2,200 m off, is closed on over 15 s', () => {
      const second = onPath(30, SECOND_MS, 0)
      const frames = release([second])
      const last = from(frames, SECOND_MS - 20)[0]
      expect(offReport(last, second), 'left at the next report (m)').toBeGreaterThan(1950)
      const closedS = closedAfterS(frames, second, SECOND_MS)
      expect(closedS, 'seconds to close').toBeGreaterThan(14.5)
      expect(closedS, 'seconds to close').toBeLessThanOrEqual(15.1)
    })

    it('once its heading gap has closed over 1 Hz reports, a report 10 km away is redrawn', () => {
      const seed = { east: knotsToMps(KTS) * 15, north: 0, kts: KTS, heading: 99 }
      const actions = [{ atMs: DROP_MS, run: dropWith(seed, 15) }]
      const probe = storeFrames(eastbound(KTS), { untilMs: 60_000, actions })
      useAircraftTimelineStore.getState().clear()
      const { ms: entryMs, displayS } = probe[probe.length - 1]
      const path = { ...seed, source: 'vatsim' as const, observedS: 15, receivedS: 21 }
      const reports = Array.from({ length: 9 }, (_, i): Sample => {
        const observedS = displayS + 2 + i
        return { ...path, ...flownTo(path, observedS), heading: 90, observedS, receivedS: entryMs / 1000 + i }
      })
      // The last comes 10 km off, once display time has passed it and the one before was drawn from alone
      const far = reports[8]
      far.north += 10_000
      far.receivedS = entryMs / 1000 + 8 + 1.41
      const again = [{ atMs: DROP_MS, run: dropWith(seed, 15) }]
      const frames = storeFrames([...eastbound(KTS), ...reports], { untilMs: 75_000, actions: again })
      expect(from(frames, entryMs - 1)[0].heading, 'heading off as the reports start').toBeGreaterThan(93)
      const at = from(frames, far.receivedS * 1000)
      expect(at[0].displayS, 'display time past the far report').toBeGreaterThan(far.observedS)
      expect(Math.max(...at.map((f) => offReport(f, far))), 'furthest off the far report (m)').toBeLessThan(ON_REPORT_M)
    })

    it('a report 3,000 m lower, 0.2 s ahead during that ease, is descended to at 4,000 ft/min, not redrawn at', () => {
      const seed: Sample = { ...eastbound(KTS)[15], source: 'vatsim', up: 0 }
      const released = (reports: Sample[]) => {
        const actions = [{ atMs: DROP_MS, run: dropWith(seed, 15) }]
        return storeFrames([...eastbound(KTS), ...reports], { untilMs: 75_000, actions })
      }
      const probe = from(released([]), EXPIRY_MS + 3000)[0]
      useAircraftTimelineStore.getState().clear()
      const observedS = probe.displayS + 0.2
      const lower: Sample = { ...seed, ...flownTo(seed, observedS), observedS, receivedS: probe.ms / 1000, up: -3000 }
      const frames = from(released([lower]), probe.ms - 20)
      const entered = from(frames, probe.ms - 1)
      const off = (f: Frame) => f.altitude - heightBetween(seed, lower, 0, f.displayS)
      expect(entered[0].displayS, 'display time, before the report').toBeLessThan(lower.observedS)
      expect(off(entered[0]), 'height gap at the entry (m)').toBeGreaterThan(2900)
      expect(Math.abs(entered[0].altitude - frames[0].altitude), 'height step at the entry (m)').toBeLessThan(0.7)
      expect(fastestClosing(entered, off), 'closing (m/s)').toBeLessThanOrEqual(20.33)
    })

    it('a stop and a later sample of vNAS that come back during it close the heading at once, also before the ramp', () => {
      const standing = eastbound(0, true)
      const seed: Sample = { ...standing[0], source: 'vatsim', heading: 120 }
      const released = (back: Sample[], pausedMs?: [number, number]) => {
        const actions = [{ atMs: DROP_MS, run: dropWith(seed, 15) }]
        return storeFrames([...standing, ...back], { untilMs: 70_000, actions, pausedMs })
      }
      const probe = from(released([]), EXPIRY_MS + 3000)[0]
      useAircraftTimelineStore.getState().clear()
      // Received far enough apart to be stored, with no frame between them, so the next one draws the bracket; the stop ends
      // the long display delay, so that frame is 16 s on
      const back = [-2.2, -1.2, -0.2, 19.2].map((s, i): Sample => {
        return { ...standing[0], observedS: probe.displayS + s, receivedS: probe.ms / 1000 + 0.11 * (i + 1) }
      })
      const frames = from(released(back, [probe.ms, probe.ms + 450]), probe.ms)
      const rampFromS = back[3].observedS - 1
      const held = frames.slice(1).filter((f) => f.displayS < rampFromS)
      expect(frames[0].heading, 'heading drawn as the samples come back').toBeGreaterThan(95)
      expect(held.length, 'frames before the ramp').toBeGreaterThan(60)
      expect(held[60].heading, 'heading a second later').toBeLessThan(frames[0].heading - 1)
    })

    it('one more report during that ease is not redrawn at either', () => {
      const third = onPath(33, THIRD_MS, 2000)
      const frames = release([onPath(30, SECOND_MS, 0), third])
      const last = from(frames, THIRD_MS - 20)[0]
      expect(offReport(last, third), 'left at the third report (m)').toBeGreaterThan(1950)
      const closedS = closedAfterS(frames, third, THIRD_MS)
      expect(closedS, 'seconds to close').toBeGreaterThan(14.5)
      expect(closedS, 'seconds to close').toBeLessThanOrEqual(15.1)
    })
  })

  it('an aircraft first seen with one moving report is not drawn', () => {
    const lone: Sample = { source: 'vatsim', observedS: 0, receivedS: 1, east: 0, north: 0, kts: 250, heading: 90 }
    const frames = loopFrames([lone], { untilMs: 25_000 })
    expect(frames.filter((f) => f !== null).length, 'frames drawn').toBe(0)
  })

  it('an aircraft out of range in the frame before is not drawn with one moving report', () => {
    const seed = { east: knotsToMps(250) * SEED_S, north: 100, kts: 250, heading: 90 }
    const watch = (latitude: number) => () => useVatsimStore.setState({ referencePosition: { latitude, longitude: LON } })
    const actions = [
      { atMs: 20_500, run: watch(LAT + 40) },
      { atMs: DROP_MS, run: dropWith(seed) },
      { atMs: 21_500, run: watch(LAT) },
    ]
    const frames = loopFrames(eastbound(250), { untilMs: 30_000, actions })
    const seen = frames.findIndex((f) => f !== null)
    const lost = frames.findIndex((f, i) => i > seen && f === null)
    expect(seen, 'the first frame drawn').toBeGreaterThan(-1)
    expect(lost, 'the first frame out of range').toBeGreaterThan(seen)
    expect(frames.slice(lost).filter((f) => f !== null).length, 'frames drawn once out of range').toBe(0)
  })
})
