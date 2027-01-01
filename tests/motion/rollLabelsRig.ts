/**
 * The flight rig of the runway label tests: a scripted truth (sim.ts) reported by one source, stored in the timeline,
 * drawn by the interpolation hook and labelled by calculateSmartSort once a second.
 */
import { vi } from 'vitest'
import { PHASE_DWELL_TIMES, SOURCE_DISPLAY_DELAYS } from '@/constants'
import type { FlightPhase } from '@/utils/aircraft/types'
import { GROUND_MSL, LAT0, LON0, T0, toLatLon } from './harness'
import { angleDiff, type Segment, simulate, type TruthSample, truthAt } from './sim'

vi.mock('react', () => {
  const api = {
    useEffect: (fn: () => unknown) => {
      fn()
    },
    useState: <T,>(v: T) => [v, () => {}],
  }
  return { ...api, default: api }
})

// Deselecting an airport clears the page's address, and there is no page here
vi.mock('@/utils/urlParams', () => ({ updateUrlParams: () => {} }))

export const FT = 0.3048
/** The hook works out no rates for frames 100 ms apart or more */
export const FPS = 20
/** The acceleration window is 4 s long, so a change of acceleration takes up to half of it to show */
export const MEASURE_LAG_S = 2
/** The runway alignment tolerance of the detector (deg) */
export const ALIGNED_DEG = 25
/** Height (ft) under which an aircraft climbing off the runway may still read Rolling */
export const CLIMB_LABEL_FT = 100

let rafCallback: ((t: number) => void) | null = null
export const frameGlobals = globalThis as Record<string, unknown>
frameGlobals.requestAnimationFrame = (cb: (t: number) => void) => {
  rafCallback = cb
  return 1
}
frameGlobals.cancelAnimationFrame = () => {}

// The store graph loads at the top level, where collection runs it with no timeout (tests/setup/hookBudget.ts).
// vnasStore first resolves the store import cycle in the order the app does (see harness.ts).
await import('@/stores/vnasStore')
const tl = await import('@/stores/aircraftTimelineStore')
const vat = await import('@/stores/vatsimStore')
const replay = await import('@/stores/replayStore')
const interp = {
  ...(await import('@/hooks/useAircraftInterpolation')),
  ...(await import('@/hooks/interpolation/terrainHeight')),
}
const geo = await import('@/services/GeoidService')
export const smart = await import('@/utils/smartSort')
export const { useAirportStore } = await import('@/stores/airportStore')

export type SortContext = Parameters<typeof smart.calculateSmartSort>[1]
export type Source = 'vnas' | 'vatsim' | 'realtraffic' | 'adsb'
export type Plan = 'departure' | 'arrival' | 'none' | 'round trip'
export type Label = 'Taxi' | 'Lined Up' | 'Rolling' | 'Roll Out' | 'Climbing' | 'Go Around'
/** The label a truth sample should read, several when any of them will do, or null where none is checked */
export type Expected = Label | Label[] | null

export interface Leg extends Segment {
  label: Expected | ((s: TruthSample) => Expected)
  /** Seconds a label may take on top of its dwell and tick */
  extraLagS?: number
}

export interface Script {
  start: Parameters<typeof simulate>[0]
  legs: Leg[]
  /** Labels that may also show in the first 3 s */
  first3s?: Label[]
}

export interface Flown {
  callsign: string
  plan: Plan
  script: Script
  samples: TruthSample[]
  /** Scenario second at which the truth starts */
  offset: number
  source: Source
  /** Truth second at which vNAS is lost and VATSIM, reporting all along, goes on alone; never when omitted */
  vnasUntilS?: number
  /** Seconds between its reports; PERIOD_S of its source when omitted */
  periodS?: number
  /** The speed its first report carries (kt); the truth's when omitted */
  firstReportKts?: number
  /** B738 when omitted */
  aircraftType?: string
  /** Feet its reported altitude reads over the truth's; none when omitted */
  altitudeErrorFt?: (truth: TruthSample) => number
  /** Knots its reported speed reads over the truth's at a truth second; none when omitted */
  speedErrorKts?: (t: number) => number
}

/** One tick of the list: truth second at the displayed instant, the label of its phase, the truth there, the drawn height and speed */
export interface Tick {
  t: number
  drawnFt: number
  drawnKts: number
  label: string
  /** The runway end named with the label, null for none */
  runway: string | null
  truth: TruthSample
}

const PLAN_ICAO: Record<Plan, { departure: string | null; arrival: string | null }> = {
  departure: { departure: 'KOAK', arrival: 'KLAX' },
  arrival: { departure: 'KLAX', arrival: 'KOAK' },
  none: { departure: null, arrival: null },
  'round trip': { departure: 'KOAK', arrival: 'KOAK' },
}

export const LABEL_PHASE: Record<Label, FlightPhase> = {
  Taxi: 'active_taxi',
  'Lined Up': 'lined_up',
  Rolling: 'departure_roll',
  'Roll Out': 'landing_roll',
  Climbing: 'departing_climb',
  'Go Around': 'go_around',
}

export const groundEllip = geo.geoidService.mslToEllipsoidal(LAT0, LON0, GROUND_MSL)

/** A point of a scenario's local plane: metres east and north of the origin */
export type Point = [x: number, y: number]

/** A runway between two points of the plane, its ends' headings taken from them unless given. */
export function runwayBetween(
  idents: [low: string, high: string],
  ends: [low: Point, high: Point],
  headingTrue?: number,
): SortContext['runways'][number] {
  const [[lowX, lowY], [highX, highY]] = ends
  const courseDeg = headingTrue ?? (Math.atan2(highX - lowX, highY - lowY) * 180) / Math.PI
  const end = (ident: string, [x, y]: Point, heading: number) => {
    const { lat, lon } = toLatLon(x, y)
    const headingTrue = (heading + 360) % 360
    return { ident, lat, lon, headingTrue, elevationFt: GROUND_MSL / FT, displacedThresholdFt: 0 }
  }
  return {
    ident: idents.join('/'),
    lowEnd: end(idents[0], ends[0], courseDeg),
    highEnd: end(idents[1], ends[1], courseDeg + 180),
    lengthFt: Math.hypot(highX - lowX, highY - lowY) / FT,
    widthFt: 150,
    surface: 'ASPH',
    lighted: true,
    closed: false,
  }
}

/** Runway 09/27, 3000 m long, its 09 threshold at the origin. */
export const RUNWAY_09_27 = runwayBetween(['09', '27'], [[0, 0], [3000, 0]], 90)

/** The airport of the scenarios, with these runways. */
export function contextOf(runways: SortContext['runways']): SortContext {
  return { airportLat: LAT0, airportLon: LON0, airportElevationFt: GROUND_MSL / FT, icao: 'KOAK', runways }
}

/** The airport with runway 09/27 alone. */
export const runwayContext = (): SortContext => contextOf([RUNWAY_09_27])

export interface Report {
  flight: Flown
  receivedAt: number
  observation: Parameters<ReturnType<typeof tl.useAircraftTimelineStore.getState>['addObservation']>[1]
}

export const RECEIVE_LAG_MS: Record<Source, number> = { vnas: 80, realtraffic: 300, vatsim: 500, adsb: 1150 }
export const PERIOD_S: Record<Source, number> = { vnas: 1, realtraffic: 1, vatsim: 15, adsb: 2 }

export function report(flight: Flown, source: Source, tLocal: number, startAt: number): Report {
  const s = truthAt(flight.samples, tLocal) as TruthSample
  const { lat, lon } = toLatLon(s.x, s.y)
  const reportedKts = s.gs + (flight.speedErrorKts?.(tLocal) ?? 0)
  const observedAt = startAt + (flight.offset + tLocal) * 1000
  const receivedAt = observedAt + RECEIVE_LAG_MS[source]
  return {
    flight,
    receivedAt,
    observation: {
      latitude: lat,
      longitude: lon,
      altitude: groundEllip + s.agl + (flight.altitudeErrorFt?.(s) ?? 0) * FT,
      heading: s.heading,
      groundspeed: tLocal === flight.samples[0].t ? (flight.firstReportKts ?? reportedKts) : reportedKts,
      groundTrack: source === 'vatsim' ? null : s.course,
      headingIsTrue: true,
      onGround: { vatsim: null, vnas: s.agl / FT < 50, realtraffic: s.onGround, adsb: s.onGround }[source],
      pitch: null,
      roll: null,
      verticalRate: source === 'realtraffic' || (source === 'adsb' && !s.onGround) ? s.vs : null,
      observedAt,
      receivedAt,
      source,
      // An ADS-B answer gives positions a second old
      ...(source === 'adsb' ? { answeredAt: observedAt + 1000 } : {}),
      displayDelay: SOURCE_DISPLAY_DELAYS[source],
      ...(source === 'vnas' ? { heightAboveGround: s.agl } : {}),
    },
  }
}

/** A flight's reports in the order they are received; vNAS sends nothing while the aircraft stands still. */
export function reportsOf(flight: Flown, startAt: number): Report[] {
  const { samples, vnasUntilS } = flight
  const endS = samples[samples.length - 1].t
  const every = (source: Source, fromS: number, toS: number) => {
    const out: Report[] = []
    for (let t = fromS; t <= toS; t += flight.periodS ?? PERIOD_S[source]) {
      const stands = (truthAt(samples, t)?.gs ?? 0) < 1 && (truthAt(samples, t - 2)?.gs ?? 1) < 1
      if (source !== 'vnas' || !stands) out.push(report(flight, source, t, startAt))
    }
    return out
  }
  if (vnasUntilS === undefined) return every(flight.source, samples[0].t, endS)
  // Half a second between two vNAS samples, so that no VATSIM report is older than what is stored
  return [...every('vnas', samples[0].t, vnasUntilS), ...every('vatsim', samples[0].t + 0.5, endS)]
}

/** What a run does to time: how the PC clock reads at a run millisecond, and where a replay stands, if in one */
export interface RunClock {
  durationS: number
  pcClockMs: (elapsedMs: number) => number
  replayMs: (elapsedMs: number) => number | null
}

export const liveFor = (durationS: number): RunClock => ({ durationS, pcClockMs: (ms) => ms, replayMs: () => null })

let runs = 0
let lastReplayMs: number | null = null

/** Moves replay to the run's replay instant, or back to live; the timelines stay as they are. */
export function setPlayback(startAt: number, endAt: number, replayMs: number | null): void {
  // A seek clears the interpolation state, as the replay controls do
  const isSeek = replayMs !== null && (lastReplayMs === null || Math.abs(replayMs - lastReplayMs) > 1000)
  lastReplayMs = replayMs
  if (replayMs === null) return
  if (isSeek) tl.useAircraftTimelineStore.getState().clearInterpolationState()
  replay.useReplayStore.setState({
    playbackMode: 'imported',
    importedTimeRange: { start: startAt, end: endAt },
    segmentProgress: replayMs / (endAt - startAt),
  })
}

/** Flies every flight at once and returns what the aircraft list read of each, once a second; no list, no context. */
export function fly(
  flights: Flown[],
  clock: RunClock,
  contextAt: (elapsedMs: number) => SortContext | null = runwayContext,
): Map<string, Tick[]> {
  const startAt = T0 + runs++ * 3_600_000
  const endAt = startAt + clock.durationS * 1000
  const ticks = new Map<string, Tick[]>(flights.map((f) => [f.callsign, []]))
  const byCallsign = new Map(flights.map((f) => [f.callsign, f]))
  const reports = flights.flatMap((f) => reportsOf(f, startAt)).sort((a, b) => a.receivedAt - b.receivedAt)
  const drops = flights.flatMap((f) =>
    f.vnasUntilS === undefined ? [] : [{ callsign: f.callsign, at: startAt + (f.offset + f.vnasUntilS + 0.3) * 1000 }],
  )
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(startAt)
    tl.useAircraftTimelineStore.getState().clear()
    replay.useReplayStore.getState().goLive()
    vat.useVatsimStore.setState({ referencePosition: { latitude: LAT0, longitude: LON0 } })
    if (rafCallback === null) interp.useAircraftInterpolation()
    const map = interp.useAircraftInterpolation()
    let next = 0
    for (let frame = 0; frame <= clock.durationS * FPS; frame++) {
      const elapsedMs = (frame * 1000) / FPS
      const now = startAt + clock.pcClockMs(elapsedMs)
      vi.setSystemTime(now)
      while (next < reports.length && reports[next].receivedAt <= now) {
        const { flight, observation } = reports[next++]
        const metadata = { cid: 1, aircraftType: flight.aircraftType ?? 'B738', transponder: '1200', ...PLAN_ICAO[flight.plan] }
        tl.useAircraftTimelineStore.getState().addObservation(flight.callsign, observation, metadata)
      }
      for (const drop of drops.filter((x) => x.at > now - 1000 / FPS && x.at <= now)) {
        tl.useAircraftTimelineStore.getState().dropSourceObservations('vnas', [drop.callsign])
      }
      setPlayback(startAt, endAt, clock.replayMs(elapsedMs))
      const terrain = new Map(
        [...map].map(([cs, { interpolatedLatitude: latitude, interpolatedLongitude: longitude }]) => [
          cs,
          { height: groundEllip, slopeDegrees: 0, latitude, longitude, paired: null },
        ]),
      )
      interp.setInterpolationTerrainData(terrain, GROUND_MSL)
      const cb = rafCallback as ((t: number) => void) | null
      if (!cb) throw new Error('interpolation loop did not re-arm requestAnimationFrame')
      cb(now)
      const context = frame % FPS === 0 ? contextAt(elapsedMs) : null
      if (!context) continue
      for (const { callsign, phase, runway } of smart.calculateSmartSort([...map.values()], context)) {
        const flight = byCallsign.get(callsign)
        const displayTime = map.get(callsign)?.displayTime
        if (!flight || displayTime === undefined) continue
        const t = (displayTime - startAt) / 1000 - flight.offset
        const truth = truthAt(flight.samples, Math.max(t, flight.samples[0].t))
        const drawnFt = ((map.get(callsign)?.interpolatedAltitude ?? 0) - groundEllip) / FT
        const drawnKts = map.get(callsign)?.interpolatedGroundspeed ?? 0
        const label = Object.entries(LABEL_PHASE).find(([, of]) => of === phase)?.[0] ?? phase
        if (truth) ticks.get(callsign)?.push({ t, drawnFt, drawnKts, label, runway, truth })
      }
    }
    replay.useReplayStore.getState().goLive()
    return ticks
  } finally {
    vi.useRealTimers()
  }
}

export const expectedAt = (script: Script, s: TruthSample): Expected => {
  const leg = script.legs.find((l) => l.name === s.segment) as Leg
  return typeof leg.label === 'function' ? leg.label(s) : leg.label
}

export const asList = (expected: Expected): Label[] => (expected === null ? [] : [expected].flat())

/** Every label a truth sample may read: its own, and the ones of the moments its label may lag behind. */
export function allowedAt(flight: Flown, t: number): Label[] | null {
  const { samples, script } = flight
  const now = truthAt(samples, Math.max(t, samples[0].t)) as TruthSample
  const expected = expectedAt(script, now)
  if (expected === null) return null
  const own = asList(expected)
  const dwellS = Math.max(...own.map((l) => Math.ceil(PHASE_DWELL_TIMES[LABEL_PHASE[l]] / 1000)))
  const lagS = dwellS + 1 + (script.legs.find((l) => l.name === now.segment)?.extraLagS ?? 0)
  const allowed = new Set(own)
  for (let back = 0; back <= lagS; back += 0.1) {
    const before = truthAt(samples, t - back)
    const label = before ? expectedAt(script, before) : expected
    if (label === null) return null
    for (const l of asList(label)) allowed.add(l)
  }
  if (t - samples[0].t <= 3) for (const l of script.first3s ?? []) allowed.add(l)
  return [...allowed]
}

/** The labels in order, each with the truth second and speed it first showed at. */
export function sequence(ticks: Tick[]): string {
  return ticks
    .filter((tick, i) => i === 0 || ticks[i - 1].label !== tick.label)
    .map((tick) => tick.label + ' @' + tick.t.toFixed(1) + 's ' + tick.truth.gs.toFixed(0) + 'kt')
    .join(' > ')
}

/** The ticks whose label is none of those allowed there. */
export function wrongTicks(flight: Flown, ticks: Tick[]): string[] {
  return ticks.flatMap((tick) => {
    const allowed = allowedAt(flight, tick.t)
    if (allowed === null || (allowed as string[]).includes(tick.label)) return []
    return [tick.t.toFixed(1) + 's ' + tick.truth.gs.toFixed(0) + 'kt ' + tick.label + ', not ' + allowed.join(' or ')]
  })
}

export const isAligned = (s: TruthSample) =>
  Math.min(Math.abs(angleDiff(s.heading, 90)), Math.abs(angleDiff(s.heading, 270))) <= ALIGNED_DEG
/** What an aircraft on the runway reads, or Taxi while it points elsewhere */
export const whenAligned = (label: Label) => (s: TruthSample) => (isAligned(s) ? label : 'Taxi')
/** One label at 15 kt and over, another under it */
export const from15 = (above: Label, below: Label) => (s: TruthSample) => (s.gs >= 15 ? above : below)

/** Speed changes at a steady rate (kt/s) to a target. */
export function speedTo(name: string, gs: number, rate: number, label: Leg['label'], extraLagS = 0): Leg {
  return {
    name,
    until: (s) => Math.abs(s.gs - gs) < 0.01,
    ctl: () => ({ gsTarget: gs, accel: rate, vsTarget: 0, turnRate: 0 }),
    label,
    extraLagS,
  }
}

/** The speed stays as it is for a time. */
export function steady(name: string, seconds: number, label: Leg['label']): Leg {
  return { name, until: (_s, t) => t >= seconds, ctl: () => ({ vsTarget: 0, turnRate: 0 }), label }
}

/** Turns to a course at a steady rate (deg/s, signed). */
export function turnTo(name: string, course: number, rate: number, label: Leg['label']): Leg {
  return {
    name,
    until: (s) => Math.abs(angleDiff(s.course, course)) < Math.abs(rate) * 0.06,
    ctl: () => ({ turnRate: rate }),
    label,
  }
}

/** Seen taxiing toward the runway first, then turning onto it at a speed. */
export function fromTaxi(gs: number, legs: Leg[]): Script {
  return {
    start: { x: 60, y: -30, course: 50, gs },
    legs: [
      steady('taxi', 4, 'Taxi'),
      turnTo('turn_on', 90, 12, (s) => (isAligned(s) ? ['Lined Up', 'Taxi'] : 'Taxi')),
      ...legs,
    ],
  }
}

/** Seen first on the runway, at a speed. */
export function firstSeenAt(gs: number, legs: Leg[], first3s: Label[] = []): Script {
  return { start: { x: 900, y: 0, course: 90, gs }, legs, first3s }
}

export const GLIDE_FPM = 700

/** Seen from 2.2 km out on a 700 fpm approach, landing at a speed. */
export function landingAt(gs: number, legs: Leg[]): Script {
  return {
    start: { x: -2000, y: 0, course: 90, gs, agl: 400 * FT, vs: -GLIDE_FPM, onGround: false },
    legs: [
      { name: 'glide', until: (s) => s.agl <= 25 * FT, ctl: () => ({ vsTarget: -GLIDE_FPM }), label: null },
      { name: 'flare', until: (s) => s.agl <= 0, ctl: () => ({ vsTarget: -200, vsRate: 200 }), label: null },
      ...legs,
    ],
  }
}

/** Lifts off and climbs, reading Climbing at the latest above CLIMB_LABEL_FT. */
export const liftOff: Leg = {
  name: 'climb',
  until: (s) => s.agl >= 700 * FT,
  ctl: () => ({ gsTarget: 160, accel: 1, vsTarget: 2000, vsRate: 600 }),
  label: (s) => (s.agl >= CLIMB_LABEL_FT * FT ? 'Climbing' : ['Rolling', 'Climbing']),
}

export const LU: Label = 'Lined Up'
export const R: Label = 'Rolling'
export const RO: Label = 'Roll Out'

export const PLANS: Plan[] = ['departure', 'arrival', 'none']
let flown = 0

export function flight(plan: Plan, script: Script, source: Source, vnasUntilS?: number): Flown {
  const { samples } = simulate(script.start, script.legs)
  const n = flown++
  return { callsign: 'ROLL' + n, plan, script, samples, offset: 2 + (n % 10) / 10, source, vnasUntilS }
}

export const lastSecond = (flights: Flown[]) => Math.ceil(Math.max(...flights.map((f) => (f.samples.at(-1)?.t ?? 0) + f.offset)))

/** A case flown by one source at one spacing of its reports */
export interface Feed {
  source: Source
  periodS: number
}

export const VNAS: Feed = { source: 'vnas', periodS: 1 }
export const REAL_TRAFFIC: Feed[] = [1, 3, 10].map((periodS) => ({ source: 'realtraffic', periodS }))
export const EVERY_FEED = [VNAS, ...REAL_TRAFFIC]
export const feedName = ({ source, periodS }: Feed) => source + ' every ' + periodS + ' s'

/** A script flown by each feed for each plan, all at once, with the ticks of each. */
export function flyFeeds(feeds: Feed[], build: (plan: Plan) => Script, extra: Partial<Flown> = {}) {
  const rows = feeds.flatMap((feed) =>
    PLANS.map((plan) => ({
      name: feedName(feed) + ', plan: ' + plan,
      flight: { ...flight(plan, build(plan), feed.source), periodS: feed.periodS, ...extra },
    })),
  )
  const ticks = fly(
    rows.map((row) => row.flight),
    liveFor(lastSecond(rows.map((row) => row.flight)) + 12),
  )
  return rows.map((row) => ({ ...row, ticks: ticks.get(row.flight.callsign) ?? [] }))
}

/** The labels in order, each once per time it shows. */
export const labelsOf = (ticks: Tick[]) => ticks.map((t) => t.label).filter((label, i, all) => label !== all[i - 1])

export const climbTo = (name: string, vs: number, until: Leg['until'], label: Leg['label'] = null): Leg => ({
  name,
  until,
  ctl: () => ({ vsTarget: vs, vsRate: 600 }),
  label,
})

