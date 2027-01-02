// @vitest-environment node
/**
 * How far behind the feed ADS-B aircraft are drawn when several airports take turns: the longer a round of the poller, the
 * older the newest position can be, so the one delay of the source grows with it, too slowly to be seen.
 *
 * Time here is the feed's, in seconds from T0. The answers go through the adapter.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { adsbObservations } from '@/services/adsbFeed'
import type { AdsbFeedContext, AdsbRecord } from '@/types/adsb'
import type { AircraftMetadata, AircraftObservation } from '@/types/aircraft-timeline'

vi.mock('react', () => {
  const api = {
    useEffect: (fn: () => unknown) => {
      fn()
    },
    useState: <T>(v: T) => [v, () => {}],
  }
  return { ...api, default: api }
})

// vnasStore loads first so the store import cycle resolves in the order the app resolves it.
await import('@/stores/vnasStore')
const { useAircraftTimelineStore } = await import('@/stores/aircraftTimelineStore')
const { useReplayStore } = await import('@/stores/replayStore')
const { toRemoteObservation } = await import('@/services/SettingsSharedWorkerService')
const { toTimelineObservation } = await import('@/hooks/useRemoteObservations')

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
/** As the app draws: a new way to a sample loses one frame's slide, which a slow frame rate makes more of */
const FPS = 60
const ANSWER_EVERY_S = 2
const LATENCY_MS = 150
const LAT = 37.72
const LON = -122.22
const M_PER_DEG_LON = 111320 * Math.cos((LAT * Math.PI) / 180)
/** The speed every plane reports and flies (m/s): 140 kt */
const REPORTED_MPS = 140 * 0.514444
/** More than the float noise of a time in ms since 1970 (ms) */
const NOISE_MS = 0.01

interface Plane {
  name: string
  startEastM: number
  /** The second of the last answer that has it */
  untilS: number
}

const ONE: Plane = { name: 'ONE1', startEastM: 0, untilS: Number.POSITIVE_INFINITY }
const TWO: Plane = { name: 'TWO1', startEastM: 5000, untilS: Number.POSITIVE_INFINITY }

interface Drawn {
  delayMs: number
  displayTime: number
  eastM: number
}

interface Frame {
  s: number
  planes: Map<string, Drawn>
}

interface Flown {
  durationS: number
  /** The round the answer of a second carries (ms) */
  roundMs: (answerS: number) => number | undefined
  planes?: Plane[]
  /** The second the first frame is drawn */
  drawnFromS?: number
  /** Takes each batch the window relays to others, and the second it does */
  relay?: (batch: Batch, atS: number) => void
  /** Changes an answer's batch before the window takes it */
  alter?: (batch: Batch, answerS: number) => void
}

type Batch = { callsign: string; observation: AircraftObservation; metadata: AircraftMetadata }[]

function recordOf({ name, startEastM }: Plane, answerS: number): AdsbRecord {
  const eastM = startEastM + REPORTED_MPS * (answerS - 1)
  return {
    hex: name,
    flight: name,
    lat: LAT,
    lon: LON + eastM / M_PER_DEG_LON,
    seen_pos: 1,
    alt_geom: 10_000,
    alt_baro: 10_000,
    gs: 140,
    track: 90,
    true_heading: 90,
    baro_rate: 0,
  }
}

const hostMs = (s: number) => Math.round(T0 + s * 1000)

/** What the store draws at a second, live or from the open replay */
function frameAt(s: number): Frame {
  const states = useAircraftTimelineStore.getState().getInterpolatedStates(hostMs(s), null)
  const planes = new Map<string, Drawn>()
  for (const [name, { displayDelay, displayTime, longitude }] of states) {
    planes.set(name, { delayMs: displayDelay, displayTime, eastM: (longitude - LON) * M_PER_DEG_LON })
  }
  return { s, planes }
}

/** Feeds an answer every 2 s to an empty store, and draws it at FPS. */
function fly({ durationS, roundMs, planes = [ONE, TWO], drawnFromS = 0, relay, alter }: Flown): Frame[] {
  useAircraftTimelineStore.getState().clear()
  const context: AdsbFeedContext = { receivedAtMs: 0, fieldElevationM: 0, altimeterHpa: null, memory: new Map() }
  const frames: Frame[] = []
  let answerS = 0
  for (let f = 0; f <= durationS * FPS; f++) {
    // The PC's clock has whole milliseconds
    const s = Math.round((f * 1000) / FPS) / 1000
    vi.setSystemTime(hostMs(s))
    if (answerS + LATENCY_MS / 1000 <= s) {
      context.receivedAtMs = hostMs(answerS) + LATENCY_MS
      context.roundMs = roundMs(answerS)
      const heard = planes.filter(({ untilS }) => answerS <= untilS)
      const records = heard.map((plane) => recordOf(plane, answerS))
      const batch = adsbObservations(records, T0 / 1000 + answerS, context)
      alter?.(batch, answerS)
      useAircraftTimelineStore.getState().addObservationBatch(batch)
      relay?.(structuredClone(batch), answerS + LATENCY_MS / 1000)
      answerS += ANSWER_EVERY_S
    }
    if (s < drawnFromS) continue
    const frame = frameAt(s)
    if (frame.planes.size > 0) frames.push(frame)
  }
  return frames
}

function drawnAs(frame: Frame | undefined, { name }: Plane): Drawn {
  const drawn = frame?.planes.get(name)
  if (!drawn) throw new Error(`${name} is not drawn at ${frame?.s} s`)
  return drawn
}

/** The delay at a second (ms) */
const delayAtS = (frames: Frame[], s: number) => drawnAs(frames.find((frame) => frame.s === s), ONE).delayMs

/** How much a value changes from each frame to the next, per second */
function ratesOf(frames: Frame[], plane: Plane, valueOf: (drawn: Drawn) => number): number[] {
  return frames.slice(1).map((frame, i) => {
    const change = valueOf(drawnAs(frame, plane)) - valueOf(drawnAs(frames[i], plane))
    return change / (frame.s - frames[i].s)
  })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
})

afterEach(() => {
  useReplayStore.setState({ playbackMode: 'live' })
  vi.useRealTimers()
})

describe('the delay a source starts with', () => {
  it.each([
    { roundMs: undefined, delayMs: 5000 },
    { roundMs: 1500, delayMs: 5000 },
    { roundMs: 2300, delayMs: 5300 },
    { roundMs: 4600, delayMs: 7600 },
    { roundMs: 9200, delayMs: 12_200 },
    { roundMs: 16_100, delayMs: 19_100 },
    { roundMs: 32_200, delayMs: 20_000 },
  ])('is $delayMs ms with a round of $roundMs ms, from the first frame on', ({ roundMs, delayMs }) => {
    // Another round before, which the new start forgets
    fly({ durationS: 4, roundMs: () => 9200 })
    const frames = fly({ durationS: 10, roundMs: () => roundMs })
    expect(new Set(frames.map((frame) => drawnAs(frame, ONE).delayMs))).toEqual(new Set([delayMs]))
  })
})

it('the first round of a start is taken at once, as a seek, and later ones are slid to', () => {
  const roundMs = (answerS: number) => (answerS < 20 ? undefined : answerS < 40 ? 16_100 : 2300)
  const frames = fly({ durationS: 50, roundMs })
  const delays = frames.filter(({ s }) => s < 40).map((frame) => drawnAs(frame, ONE).delayMs)
  expect(delays.filter((delay, i) => delay !== delays[i - 1])).toEqual([5000, 19_100])
  expect(delayAtS(frames, 50)).toBeCloseTo(19_100 - 20 * 9.85, 5)
  for (const plane of [ONE, TWO]) {
    const offM = frames
      .filter(({ s }) => s >= 20.15)
      .map((frame) => drawnAs(frame, plane))
      .filter(({ displayTime }) => displayTime >= T0)
      .map(({ displayTime, eastM }) => eastM - plane.startEastM - (REPORTED_MPS * (displayTime - T0)) / 1000)
    expect(Math.max(...offM.map(Math.abs)), plane.name).toBeLessThan(1)
  }
})

describe('the delay while the first told round may be of one slow request', () => {
  /** The round of each answer in turn, the last one for all later ones */
  const inTurn =
    (...rounds: (number | undefined)[]) =>
    (answerS: number) =>
      rounds[Math.min(answerS / ANSWER_EVERY_S, rounds.length - 1)]
  /** So many answers that tell no round */
  const untold = (count: number) => Array<undefined>(count).fill(undefined)
  /** What a slide has covered a second after an answer, which came in LATENCY_MS after its own second (ms) */
  const SLID_MS = 20 * (1 - LATENCY_MS / 1000)

  // Each delay is read a second after the second of its answer
  it.each([
    { told: '9 s, then 2.3 s twice', rounds: [9000, 2300, 2300], delays: { 1: 12_000, 3: 5300, 5: 5300 } },
    { told: '9 s three times, then 2.3 s', rounds: [9000, 9000, 9000, 2300], delays: { 1: 12_000, 3: 12_000, 5: 12_000, 7: 5300 } },
    { told: '9 s, then 2.3 s 20 s later', rounds: [9000, ...untold(9), 2300], delays: { 1: 12_000, 21: 12_000 - SLID_MS } },
    { told: '2 s, then 16.1 s 20 s later', rounds: [2000, ...untold(9), 16_100], delays: { 1: 5000, 19: 5000, 21: 5000 + SLID_MS } },
    { told: 'none, then 9 s, none and 2.3 s', rounds: [undefined, 9000, undefined, 2300], delays: { 1: 5000, 3: 12_000, 5: 12_000, 7: 5300 } },
    { told: '8 s, then 2.3 s as its time ends', rounds: [8000, ...untold(4), 2300], delays: { 9: 11_000, 11: 5300 } },
    { told: '7.999 s, then 2.3 s just after its time', rounds: [7999, ...untold(4), 2300], delays: { 9: 10_999, 11: 10_999 - SLID_MS } },
  ])('follows $told', ({ rounds, delays }) => {
    const atS = Object.keys(delays).map(Number)
    const frames = fly({ durationS: Math.max(...atS), roundMs: inTurn(...rounds) })
    for (const [s, delayMs] of Object.entries(delays)) {
      expect(delayAtS(frames, Number(s)), `at ${s} s`).toBeCloseTo(delayMs, 5)
    }
  })

  it('stays within 0.1 s through one slow request after a quick one', () => {
    const frames = fly({ durationS: 10, roundMs: inTurn(2300, 9000, 2300) })
    expect(delayAtS(frames, 3)).toBeCloseTo(5300 + SLID_MS, 5)
    expect(delayAtS(frames, 10)).toBe(5300)
    const offMs = frames.map((frame) => Math.abs(drawnAs(frame, ONE).delayMs - 5300))
    expect(Math.max(...offMs)).toBeLessThan(100)
  })

  it.each([
    { first: 'nothing', untold: 0 },
    { first: '9 s', untold: 1 },
  ])('count one answer whose samples tell 9 s and nothing as one, $first first', ({ untold }) => {
    const alter = (batch: Batch, answerS: number) => {
      if (answerS === 0) batch[untold].observation.roundMs = undefined
    }
    const frames = fly({ durationS: 4, roundMs: inTurn(9000, 2300), alter })
    expect(delayAtS(frames, 1)).toBe(12_000)
    expect(delayAtS(frames, 3)).toBe(5300)
  })

  it('starts the time anew after the source was cleared and started again', () => {
    fly({ durationS: 6, roundMs: inTurn(2300) })
    const frames = fly({ durationS: 8, roundMs: inTurn(9000, ...untold(2), 2300) })
    expect(delayAtS(frames, 1)).toBe(12_000)
    expect(delayAtS(frames, 7)).toBe(5300)
  })

  it('give a relayed window the delay of the sending window, at once when it is far from its own', () => {
    const relayed: Batch[] = []
    const hosts = fly({ durationS: 4, roundMs: inTurn(9000, 2300), relay: (batch) => relayed.push(batch) })
    useAircraftTimelineStore.getState().clear()
    const own: number[] = []
    for (const { s } of hosts) {
      vi.setSystemTime(hostMs(s))
      if (s >= own.length * ANSWER_EVERY_S + LATENCY_MS / 1000) {
        const batch = relayed.shift()
        if (batch) {
          useAircraftTimelineStore.getState().addObservationBatch(batch)
          own.push(drawnAs(frameAt(s), ONE).delayMs)
        }
      }
    }
    expect(own).toEqual([12_000, 5300])
  })
})

describe('a window opened while the delay of the host moves', () => {
  /** What an inset and a browser make of a relayed batch, and how long it takes to get there (s) */
  const WINDOWS = {
    inset: { lagS: 0, received: (batch: Batch) => batch },
    browser: {
      lagS: 0.3,
      received: (batch: Batch) =>
        batch.map((item) => toTimelineObservation(JSON.parse(JSON.stringify(toRemoteObservation(item))), Date.now())),
    },
  }
  const HOSTS = {
    'slides up': (answerS: number) => (answerS < 20 ? 2000 : 16_100),
    'slides down': (answerS: number) => (answerS < 20 ? 16_100 : 2300),
    'slides up and no longer tells its round': (answerS: number) =>
      answerS < 20 ? 2000 : answerS === 20 ? 16_100 : undefined,
  }
  const rows = (['inset', 'browser'] as const).flatMap((window) =>
    (Object.keys(HOSTS) as (keyof typeof HOSTS)[]).map((host) => ({ window, host })),
  )

  it.each(rows)('has its delay, at once and from then on: $window, the host $host', ({ window, host }) => {
    const OPENED_S = 41
    const relayed: { batch: Batch; atS: number }[] = []
    const relay = (batch: Batch, atS: number) => relayed.push({ batch, atS })
    const hosts = fly({ durationS: 102, roundMs: HOSTS[host], relay })
    useAircraftTimelineStore.getState().clear()
    const { lagS, received } = WINDOWS[window]
    const waiting = relayed.filter(({ atS }) => atS >= OPENED_S)
    const own: Frame[] = []
    for (const { s } of hosts.filter((frame) => frame.s >= OPENED_S)) {
      vi.setSystemTime(hostMs(s))
      if (waiting[0] && waiting[0].atS + lagS <= s) {
        useAircraftTimelineStore.getState().addObservationBatch(received(waiting[0].batch))
        waiting.shift()
      }
      const frame = frameAt(s)
      if (frame.planes.size > 0) own.push(frame)
    }
    const hostsOwn = hosts.slice(-own.length)
    const apart = own.map((frame, i) => drawnAs(frame, ONE).delayMs - drawnAs(hostsOwn[i], ONE).delayMs)
    expect(own[0].s).toBeLessThan(43)
    expect(Math.max(...apart.map(Math.abs))).toBeLessThan(50)
    const rates = ratesOf(own, ONE, ({ delayMs }) => delayMs)
    expect(Math.max(...rates.map(Math.abs)), 'it slides and does not jump').toBeLessThan(20 + NOISE_MS)
  })
})

describe('the delay after the round changed', () => {
  /** Rounds of 2 s, of 16.1 s from 20 s on and of 2.3 s from 60 s on */
  const changing = (answerS: number) => (answerS < 20 ? 2000 : answerS < 60 ? 16_100 : 2300)

  it('moves up and down by 20 ms a second, for all aircraft alike', () => {
    const frames = fly({ durationS: 100, roundMs: changing })
    expect(delayAtS(frames, 20)).toBe(5000)
    expect(delayAtS(frames, 50)).toBeCloseTo(5000 + 20 * 29.85, 5)
    expect(delayAtS(frames, 70)).toBeCloseTo(5800 - 20 * 9.85, 5)
    expect(delayAtS(frames, 100)).toBeCloseTo(5300, 5)
    const rates = ratesOf(frames, ONE, ({ delayMs }) => delayMs)
    expect(Math.max(...rates.map(Math.abs))).toBeLessThan(20 + NOISE_MS)
    const apart = frames.filter((frame) => drawnAs(frame, ONE).displayTime !== drawnAs(frame, TWO).displayTime)
    expect(apart).toEqual([])
  })

  it('changes no drawn speed by more than 2 percent', () => {
    const frames = fly({ durationS: 100, roundMs: changing }).filter(({ s }) => s >= 10)
    for (const plane of [ONE, TWO]) {
      const speeds = ratesOf(frames, plane, ({ eastM }) => eastM / REPORTED_MPS)
      expect(Math.min(...speeds), plane.name).toBeGreaterThan(0.98 - 1e-3)
      expect(Math.max(...speeds), plane.name).toBeLessThan(1.02 + 1e-3)
    }
  })

  it('is the same with answers between that carry no round', () => {
    const all = fly({ durationS: 100, roundMs: changing })
    const some = fly({ durationS: 100, roundMs: (s) => (s % 20 === 0 ? changing(s) : undefined) })
    for (const s of [10, 30, 50, 70, 100]) expect(delayAtS(some, s)).toBeCloseTo(delayAtS(all, s), 5)
  })
})

describe('a past run from the buffer', () => {
  it('is drawn with the delay live drew it with', () => {
    const roundMs = (answerS: number) => (answerS < 20 ? 2000 : 16_100)
    const live = fly({ durationS: 120, roundMs }).filter(({ s }) => Number.isInteger(s) && s >= 5)
    useReplayStore.setState({ playbackMode: 'replay' })
    const offBy = live.map((frame) => drawnAs(frameAt(frame.s), ONE).displayTime - drawnAs(frame, ONE).displayTime)
    expect(Math.max(...offBy.map(Math.abs))).toBeLessThan(20)
  })

  it('that no frame was drawn of has the delay of its own time', () => {
    const early: Plane = { ...TWO, untilS: 30 }
    const roundMs = (answerS: number) => (answerS < 40 ? undefined : 16_100)
    fly({ durationS: 200, roundMs, planes: [ONE, early], drawnFromS: 150 })
    useReplayStore.setState({ playbackMode: 'replay' })
    expect(hostMs(20) - drawnAs(frameAt(20), early).displayTime).toBeCloseTo(5000 + LATENCY_MS, 1)
  })
})
