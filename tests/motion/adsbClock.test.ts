// @vitest-environment node
/**
 * The one clock of the ADS-B source: every aircraft is drawn 5 s behind the feed's own time, whatever this machine's
 * clock, the time an answer takes or the age of an aircraft's first position.
 *
 * Time here is the feed's, in seconds from T0. The answers go through the adapter and are received by a clock of this
 * machine that can be off.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { adsbObservations } from '@/services/adsbFeed'
import type { ReconciliationState } from '@/stores/timeline/drawState'
import type { AdsbFeedContext, AdsbRecord } from '@/types/adsb'
import type { DrawRange, TimelineInterpolationResult } from '@/types/aircraft-timeline'
import { ADSB_LATENCY_MS, runScenario } from './harness'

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
const flights = await runScenario({ fps: 5, useVnas: false, vnasFirst: false, durationS: 300, adsb: true })
// vnasStore loads first so the store import cycle resolves in the order the app resolves it.
await import('@/stores/vnasStore')
const { useAircraftTimelineStore } = await import('@/stores/aircraftTimelineStore')
const { useReplayStore } = await import('@/stores/replayStore')

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const FPS = 20
const LAT = 37.72
const LON = -122.22
const M_PER_DEG_LON = 111320 * Math.cos((LAT * Math.PI) / 180)
const FOOT = 0.3048
/** The speed every plane reports and flies (m/s): 140 kt */
const REPORTED_MPS = 140 * 0.514444
const DELAY_S = 5
const LATENCY_S = 0.15
/** Far more than the float noise of a time in ms since 1970, far less than anything seen */
const NOISE_S = 1e-5

interface Plane {
  name: string
  startEastM: number
  /** How old its position is in the answer of a second */
  ageS: (answerS: number) => number
  /** Turns 3 degrees and climbs 30 ft a second, on its way straight on */
  turnsAndClimbs?: boolean
}

interface Answer {
  /** The answer's own time (s) */
  atS: number
  latencyS: number
}

interface Flown {
  answers: Answer[]
  durationS: number
  planes?: Plane[]
  /** How far this machine's clock is ahead (ms) */
  clockErrorMs?: (s: number) => number
  range?: (s: number) => DrawRange | null
  /** Whether the observations carry the answer's time */
  carriesAnswerTime?: boolean
  /** The seconds from and to which a buffer replay is watched, when no live frame is drawn */
  replayS?: [number, number]
}

interface Frame {
  s: number
  states: Map<string, TimelineInterpolationResult>
}

/** One flying steadily that is first heard with a fresh position, and one first heard with a 40 s old one. */
const FRESH: Plane = { name: 'FRESH1', startEastM: 0, ageS: (answerS) => (answerS === 0 ? 0.2 : 1) }
const OLD: Plane = { name: 'OLD1', startEastM: 5000, ageS: (answerS) => (answerS === 0 ? 40 : 1) }

/** An answer every 2 s from one second to another, both included */
function answersEvery2S(fromS: number, toS: number, latencyS = LATENCY_S): Answer[] {
  return Array.from({ length: (toS - fromS) / 2 + 1 }, (_, i) => ({ atS: fromS + 2 * i, latencyS }))
}

/** The heading (degrees) and height (ft) a plane has at a second */
function attitudeAt({ turnsAndClimbs }: Plane, s: number): { heading: number; heightFt: number } {
  return turnsAndClimbs ? { heading: 90 + 3 * s, heightFt: 10_000 + 30 * s } : { heading: 90, heightFt: 10_000 }
}

function recordOf(plane: Plane, answerS: number): AdsbRecord {
  const { name, startEastM, ageS } = plane
  const age = ageS(answerS)
  const eastM = startEastM + REPORTED_MPS * (answerS - age)
  const { heading, heightFt } = attitudeAt(plane, answerS - age)
  return {
    hex: name,
    flight: name,
    lat: LAT,
    lon: LON + eastM / M_PER_DEG_LON,
    seen_pos: age,
    alt_geom: heightFt,
    alt_baro: heightFt,
    gs: 140,
    track: 90,
    true_heading: heading,
    baro_rate: plane.turnsAndClimbs ? 1800 : 0,
  }
}

/** Feeds the answers to the store as they are received, and draws it at FPS. */
function fly({ planes = [FRESH, OLD], carriesAnswerTime = true, ...flown }: Flown): Frame[] {
  const store = useAircraftTimelineStore.getState()
  const hostMs = (s: number) => Math.round(T0 + s * 1000 + (flown.clockErrorMs?.(s) ?? 0))
  const context: AdsbFeedContext = { receivedAtMs: 0, fieldElevationM: 0, altimeterHpa: null, memory: new Map() }
  const waiting = [...flown.answers]
  const frames: Frame[] = []
  for (let f = 0; f <= flown.durationS * FPS; f++) {
    const s = f / FPS
    vi.setSystemTime(hostMs(s))
    if (s === flown.replayS?.[0]) useReplayStore.setState({ playbackMode: 'replay' })
    for (let next = waiting[0]; next && next.atS + next.latencyS <= s; next = waiting[0]) {
      waiting.shift()
      context.receivedAtMs = hostMs(next.atS + next.latencyS)
      const records = planes.map((plane) => recordOf(plane, next.atS))
      const batch = adsbObservations(records, T0 / 1000 + next.atS, context)
      if (!carriesAnswerTime) for (const { observation } of batch) delete observation.answeredAt
      store.addObservationBatch(batch)
    }
    if (s === flown.replayS?.[1]) {
      useReplayStore.setState({ playbackMode: 'live' })
      store.releaseHeldUpdates()
    }
    if (useReplayStore.getState().playbackMode !== 'live') continue
    const states = store.getInterpolatedStates(hostMs(s), flown.range?.(s) ?? null)
    if (states.size > 0) frames.push({ s, states })
  }
  return frames
}

/** The moment a frame draws an aircraft at (s) */
function shownS(frame: Frame, name: string): number {
  const state = frame.states.get(name)
  if (!state) throw new Error(`${name} is not drawn at ${frame.s} s`)
  return (state.displayTime - T0) / 1000
}

/** The lags of an aircraft behind the feed's time (s), least and most */
function lagsOf(frames: Frame[], name = FRESH.name): { least: number; most: number } {
  const lags = frames.map((frame) => frame.s - shownS(frame, name))
  return { least: Math.min(...lags), most: Math.max(...lags) }
}

function expectLag(frames: Frame[], lagS: number): void {
  expect(frames.length).toBeGreaterThan(0)
  const { least, most } = lagsOf(frames)
  expect(least).toBeGreaterThan(lagS - NOISE_S)
  expect(most).toBeLessThan(lagS + NOISE_S)
}

/** Every frame draws both aircraft at the same moment */
function expectOneMoment(frames: Frame[], other = OLD.name): void {
  expect(frames.length).toBeGreaterThan(0)
  const apart = frames.filter((frame) => shownS(frame, FRESH.name) !== shownS(frame, other))
  expect(apart.map(({ s }) => s)).toEqual([])
}

const since = (frames: Frame[], s: number) => frames.filter((frame) => frame.s >= s)

/** How fast display time goes from each frame to the next, 1 being the feed's own pace */
function ratesOf(frames: Frame[]): number[] {
  return frames
    .slice(1)
    .map((frame, i) => (shownS(frame, FRESH.name) - shownS(frames[i], FRESH.name)) / (frame.s - frames[i].s))
}

/** Where a frame draws an aircraft, east of the reference (m) */
function eastM(frame: Frame, name: string): number {
  return ((frame.states.get(name)?.longitude ?? Number.NaN) - LON) * M_PER_DEG_LON
}

/** The speed an aircraft is drawn moving at from each frame to the next, 1 being the reported one, either way */
function drawnSpeeds(frames: Frame[], name: string): number[] {
  return frames.slice(1).map((frame, i) => {
    const movedM = eastM(frame, name) - eastM(frames[i], name)
    return Math.abs(movedM) / (frame.s - frames[i].s) / REPORTED_MPS
  })
}

/** The frames from the first one drawn on the right clock, from second `fromS` on */
function fromSnap(frames: Frame[], fromS: number): Frame[] {
  const isRight = (frame: Frame) => Math.abs(frame.s - shownS(frame, FRESH.name) - DELAY_S - LATENCY_S) < NOISE_S
  const first = frames.findIndex((frame) => frame.s >= fromS && isRight(frame))
  expect(first, 'a frame before the snap and one after it').toBeGreaterThan(0)
  expect(isRight(frames[first - 1]), 'the clock snaps').toBe(false)
  return frames.slice(first)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  useAircraftTimelineStore.getState().clear()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('the moment every aircraft is drawn at', () => {
  it.each([
    { given: "with the answer's time", carriesAnswerTime: true, lagS: DELAY_S + LATENCY_S },
    { given: "without it, by the answer's youngest position", carriesAnswerTime: false, lagS: DELAY_S + LATENCY_S + 0.2 },
  ])('two aircraft whose first positions are 0.2 s and 40 s old are drawn at one moment, $given', (row) => {
    const { carriesAnswerTime, lagS } = row
    const frames = fly({ answers: answersEvery2S(0, 20), durationS: 20, carriesAnswerTime })
    expectOneMoment(frames)
    expectLag(frames, lagS)
  })

  it('whole flights fed as ADS-B are drawn at one moment', () => {
    const lags = flights.flights.flatMap(({ callsign, offset }) =>
      (flights.frames.get(callsign) ?? []).map(({ frameTime, tLocal }) => frameTime - (tLocal + offset)),
    )
    expect(flights.frames.size).toBeGreaterThan(1)
    expect(Math.min(...lags)).toBeCloseTo(DELAY_S + ADSB_LATENCY_MS / 1000, 4)
    expect(Math.max(...lags)).toBeCloseTo(DELAY_S + ADSB_LATENCY_MS / 1000, 4)
  })

  it('a pruned oldest sample moves no display time', () => {
    const frames = fly({ answers: answersEvery2S(0, 360), durationS: 360 })
    const { observations } = useAircraftTimelineStore.getState().timelines.get(OLD.name) ?? { observations: [] }
    expect(observations[0].receivedAt, 'the first sample is pruned').toBeGreaterThan(T0 + 10_000)
    expectOneMoment(frames)
    expectLag(frames, DELAY_S + LATENCY_S)
  })

  it('an aircraft that comes into range has the display time of the others', () => {
    const far: Plane = { ...OLD, name: 'FAR1', startEastM: 60 * 1852 }
    const near: DrawRange = { latitude: LAT, longitude: LON, radiusNM: 5, keepCallsigns: new Set() }
    const range = (s: number) => (s < 60 ? near : null)
    const frames = fly({ answers: answersEvery2S(0, 80), durationS: 80, planes: [FRESH, far], range })
    expect(frames.filter(({ s, states }) => s < 60 && states.has(far.name))).toEqual([])
    expectOneMoment(since(frames, 60), far.name)
  })
})

describe('the display delay', () => {
  it('the delay stays 5,000 through irregular intervals and a gap', () => {
    const intervals = [2, 5, 12, 2, 2, 12, 5, 2]
    const answers: Answer[] = [{ atS: 0, latencyS: LATENCY_S }]
    for (const interval of intervals) answers.push({ atS: answers[answers.length - 1].atS + interval, latencyS: LATENCY_S })
    const bumps = new Set<number | undefined>()
    const range = () => {
      const delay = useAircraftTimelineStore.getState().dynamicDelays.get(FRESH.name)
      if (delay) bumps.add(delay.extrapolationBumpMs)
      return null
    }
    const frames = fly({ answers, durationS: 60, range })
    expect([...new Set(frames.map(({ states }) => states.get(FRESH.name)?.displayDelay))]).toEqual([5000])
    expect([...bumps]).toEqual([0])
  })
})

describe('the answers', () => {
  it('slower answers move the clock by at most 20 ms a second', () => {
    const answers = [...answersEvery2S(0, 70, 0.2), ...answersEvery2S(72, 198, 1.2)]
    const frames = fly({ answers, durationS: 200 })
    expect(Math.min(...ratesOf(frames))).toBeGreaterThan(0.98 - 1e-4)
    expectLag(frames.slice(-1), DELAY_S + 1.2)
  })

  it('one answer 8 s late moves nothing', () => {
    const answers = [...answersEvery2S(0, 28), { atS: 30, latencyS: 8 }, ...answersEvery2S(40, 60)]
    expectLag(fly({ answers, durationS: 60 }), DELAY_S + LATENCY_S)
  })

  it('a 40 s stall leaves the clock where it was', () => {
    const frames = fly({ answers: [...answersEvery2S(0, 30), ...answersEvery2S(70, 90)], durationS: 90 })
    expectLag(frames, DELAY_S + LATENCY_S)
  })

  it('answers held while a replay is watched move the clock as they do live', () => {
    const answers = [...answersEvery2S(0, 70, 0.2), ...answersEvery2S(72, 164, 1.2)]
    const live = fly({ answers, durationS: 165 }).slice(-1)
    const { least } = lagsOf(live)
    expect(least, 'the clock is on its way').toBeGreaterThan(DELAY_S + 0.3)
    expect(least, 'the clock is on its way').toBeLessThan(DELAY_S + 1.1)
    useAircraftTimelineStore.getState().clear()
    expectLag(fly({ answers, durationS: 165, replayS: [100, 160] }).slice(-1), least)
  })
})

describe("this machine's clock", () => {
  it.each([10_000, -10_000])('a PC clock %d ms off changes nothing drawn', (errorMs) => {
    const answers = answersEvery2S(0, 30)
    const right = fly({ answers, durationS: 30 })
    useAircraftTimelineStore.getState().clear()
    const off = fly({ answers, durationS: 30, clockErrorMs: () => errorMs })
    expect(off.length).toBe(right.length)
    const apartM = right.flatMap(({ states }, i) =>
      [...states].map(([name, state]) => {
        const other = off[i].states.get(name)
        return other ? Math.abs(other.longitude - state.longitude) * M_PER_DEG_LON : Number.POSITIVE_INFINITY
      }),
    )
    expect(Math.max(...apartM)).toBeLessThan(0.01)
  })

  it.each([
    { set: 'forward 10 s is followed after two answers', stepMs: 10_000, followedS: 34.2 },
    { set: 'back 10 s is followed after one answer', stepMs: -10_000, followedS: 32.2 },
  ])('a PC clock set $set', ({ stepMs, followedS }) => {
    const clockErrorMs = (s: number) => (s < 31 ? 0 : stepMs)
    const frames = fly({ answers: answersEvery2S(0, 60), durationS: 60, clockErrorMs })
    expectOneMoment(frames)
    expectLag(since(frames, followedS), DELAY_S + LATENCY_S)
  })
})

describe('the first frame after the clock snaps', () => {
  // Positions 1.4 s old, so that the first frame after a snap falls between two of them and not on one
  const STEADY: Plane = { ...FRESH, ageS: () => 1.4 }
  const HEARD_LATE: Plane = { ...OLD, name: 'LATE1', ageS: (answerS) => (answerS === 0 ? 20 : 1.4) }
  const stepped = (stepMs: number) => ({
    answers: answersEvery2S(0, 60),
    clockErrorMs: (s: number) => (s < 31 ? 0 : stepMs),
    fromS: 31,
  })
  const SNAPS = [
    { snap: 'a PC clock set forward 10 s', ...stepped(10_000) },
    { snap: 'a PC clock set back 10 s', ...stepped(-10_000) },
    {
      snap: "0.7 s in the source's first 5 s",
      answers: [{ atS: 0, latencyS: 0.85 }, ...answersEvery2S(2, 60)],
      clockErrorMs: () => 0,
      fromS: 0,
    },
  ]

  it.each(SNAPS)('draws every aircraft at its reports: $snap', ({ answers, clockErrorMs, fromS }) => {
    const planes = [STEADY, HEARD_LATE]
    const right = fly({ answers: answersEvery2S(0, 60), durationS: 60, planes })
    useAircraftTimelineStore.getState().clear()
    const after = fromSnap(fly({ answers, durationS: 60, planes, clockErrorMs }), fromS)
    const rightThen = right.find(({ s }) => s === after[0].s)
    if (!rightThen) throw new Error('no frame without a snap to compare with')
    for (const { name } of planes) {
      expect(Math.abs(eastM(after[0], name) - eastM(rightThen, name)), `${name} off (m)`).toBeLessThan(5)
      expect(Math.max(...drawnSpeeds(after, name)), `${name}, times its speed`).toBeLessThan(1.1)
    }
  })

  it.each(SNAPS)('draws a turning and climbing aircraft with its new heading and height: $snap', (row) => {
    const { answers, clockErrorMs, fromS } = row
    const turning: Plane = { ...HEARD_LATE, name: 'TURN1', turnsAndClimbs: true }
    const [first] = fromSnap(fly({ answers, durationS: 60, planes: [STEADY, turning], clockErrorMs }), fromS)
    const { heading, heightFt } = attitudeAt(turning, shownS(first, turning.name))
    expect(first.states.get(turning.name)?.heading).toBeCloseTo(heading, 1)
    expect(first.states.get(turning.name)?.altitude).toBeCloseTo(heightFt * FOOT, 1)
  })
})

it('a slide of the clock is no seek: the way to a sample goes on, at the reported speed', () => {
  const restarted: number[] = []
  let last: ReconciliationState | undefined
  const range = (s: number) => {
    const next = useAircraftTimelineStore.getState().reconciliationStates.get(FRESH.name)
    const isSameWay = last && next && !last.report && !next.report && last.targetObservedAt === next.targetObservedAt
    if (isSameWay && next !== last) restarted.push(s)
    last = next
    return null
  }
  const answers = [...answersEvery2S(0, 70, 0.2), ...answersEvery2S(72, 198, 1.2)]
  const speeds = drawnSpeeds(since(fly({ answers, durationS: 200, range }), 10), FRESH.name)
  expect(restarted).toEqual([])
  expect(Math.min(...speeds)).toBeGreaterThan(0.97)
  expect(Math.max(...speeds)).toBeLessThan(1.03)
})
