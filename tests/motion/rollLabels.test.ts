// @vitest-environment node
/**
 * The flight phase labels of an aircraft on the runway, tick by tick as the aircraft list shows them.
 *
 * Every flight is a scripted truth (sim.ts) reported by one source, stored in the timeline, drawn by the interpolation
 * hook and labelled by calculateSmartSort once a second. A label may follow the truth by its dwell plus one tick, and a
 * label that waits for a change of acceleration by the time the acceleration window needs to read it as well.
 */
import { expect, it, vi } from 'vitest'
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

const FT = 0.3048
/** The hook works out no rates for frames 100 ms apart or more */
const FPS = 20
/** The acceleration window is 4 s long, so a change of acceleration takes up to half of it to show */
const MEASURE_LAG_S = 2
/** The runway alignment tolerance of the detector (deg) */
const ALIGNED_DEG = 25
/** Height (ft) under which an aircraft climbing off the runway may still read Rolling */
const CLIMB_LABEL_FT = 100

let rafCallback: ((t: number) => void) | null = null
const frameGlobals = globalThis as Record<string, unknown>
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
const smart = await import('@/utils/smartSort')
const { useAirportStore } = await import('@/stores/airportStore')

type SortContext = Parameters<typeof smart.calculateSmartSort>[1]
type Source = 'vnas' | 'vatsim' | 'realtraffic'
type Plan = 'departure' | 'arrival' | 'none' | 'round trip'
type Label = 'Taxi' | 'Lined Up' | 'Rolling' | 'Roll Out' | 'Climbing' | 'Go Around'
/** The label a truth sample should read, several when any of them will do, or null where none is checked */
type Expected = Label | Label[] | null

interface Leg extends Segment {
  label: Expected | ((s: TruthSample) => Expected)
  /** Seconds a label may take on top of its dwell and tick */
  extraLagS?: number
}

interface Script {
  start: Parameters<typeof simulate>[0]
  legs: Leg[]
  /** Labels that may also show in the first 3 s */
  first3s?: Label[]
}

interface Flown {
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
interface Tick {
  t: number
  drawnFt: number
  drawnKts: number
  label: string
  truth: TruthSample
}

const PLAN_ICAO: Record<Plan, { departure: string | null; arrival: string | null }> = {
  departure: { departure: 'KOAK', arrival: 'KLAX' },
  arrival: { departure: 'KLAX', arrival: 'KOAK' },
  none: { departure: null, arrival: null },
  'round trip': { departure: 'KOAK', arrival: 'KOAK' },
}

const LABEL_PHASE: Record<Label, FlightPhase> = {
  Taxi: 'active_taxi',
  'Lined Up': 'lined_up',
  Rolling: 'departure_roll',
  'Roll Out': 'landing_roll',
  Climbing: 'departing_climb',
  'Go Around': 'go_around',
}

const groundEllip = geo.geoidService.mslToEllipsoidal(LAT0, LON0, GROUND_MSL)

/** Runway 09/27, 3000 m long, its 09 threshold at the origin. */
function runwayContext(): SortContext {
  const far = toLatLon(3000, 0)
  const end = { elevationFt: GROUND_MSL / FT, displacedThresholdFt: 0 }
  return {
    airportLat: LAT0,
    airportLon: LON0,
    airportElevationFt: GROUND_MSL / FT,
    icao: 'KOAK',
    runways: [
      {
        ident: '09/27',
        lowEnd: { ident: '09', lat: LAT0, lon: LON0, headingTrue: 90, ...end },
        highEnd: { ident: '27', lat: far.lat, lon: far.lon, headingTrue: 270, ...end },
        lengthFt: 3000 / FT,
        widthFt: 150,
        surface: 'ASPH',
        lighted: true,
        closed: false,
      },
    ],
  }
}

interface Report {
  flight: Flown
  receivedAt: number
  observation: Parameters<ReturnType<typeof tl.useAircraftTimelineStore.getState>['addObservation']>[1]
}

const RECEIVE_LAG_MS: Record<Source, number> = { vnas: 80, realtraffic: 300, vatsim: 500 }
const PERIOD_S: Record<Source, number> = { vnas: 1, realtraffic: 1, vatsim: 15 }

function report(flight: Flown, source: Source, tLocal: number, startAt: number): Report {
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
      onGround: { vatsim: null, vnas: s.agl / FT < 50, realtraffic: s.onGround }[source],
      pitch: null,
      roll: null,
      verticalRate: source === 'realtraffic' ? s.vs : null,
      observedAt,
      receivedAt,
      source,
      displayDelay: SOURCE_DISPLAY_DELAYS[source],
      ...(source === 'vnas' ? { heightAboveGround: s.agl } : {}),
    },
  }
}

/** A flight's reports in the order they are received; vNAS sends nothing while the aircraft stands still. */
function reportsOf(flight: Flown, startAt: number): Report[] {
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
interface RunClock {
  durationS: number
  pcClockMs: (elapsedMs: number) => number
  replayMs: (elapsedMs: number) => number | null
}

const liveFor = (durationS: number): RunClock => ({ durationS, pcClockMs: (ms) => ms, replayMs: () => null })

let runs = 0
let lastReplayMs: number | null = null

/** Moves replay to the run's replay instant, or back to live; the timelines stay as they are. */
function setPlayback(startAt: number, endAt: number, replayMs: number | null): void {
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
function fly(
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
      for (const { callsign, phase } of smart.calculateSmartSort([...map.values()], context)) {
        const flight = byCallsign.get(callsign)
        const displayTime = map.get(callsign)?.displayTime
        if (!flight || displayTime === undefined) continue
        const t = (displayTime - startAt) / 1000 - flight.offset
        const truth = truthAt(flight.samples, Math.max(t, flight.samples[0].t))
        const drawnFt = ((map.get(callsign)?.interpolatedAltitude ?? 0) - groundEllip) / FT
        const drawnKts = map.get(callsign)?.interpolatedGroundspeed ?? 0
        const label = Object.entries(LABEL_PHASE).find(([, of]) => of === phase)?.[0] ?? phase
        if (truth) ticks.get(callsign)?.push({ t, drawnFt, drawnKts, label, truth })
      }
    }
    replay.useReplayStore.getState().goLive()
    return ticks
  } finally {
    vi.useRealTimers()
  }
}

const expectedAt = (script: Script, s: TruthSample): Expected => {
  const leg = script.legs.find((l) => l.name === s.segment) as Leg
  return typeof leg.label === 'function' ? leg.label(s) : leg.label
}

const asList = (expected: Expected): Label[] => (expected === null ? [] : [expected].flat())

/** Every label a truth sample may read: its own, and the ones of the moments its label may lag behind. */
function allowedAt(flight: Flown, t: number): Label[] | null {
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
function sequence(ticks: Tick[]): string {
  return ticks
    .filter((tick, i) => i === 0 || ticks[i - 1].label !== tick.label)
    .map((tick) => tick.label + ' @' + tick.t.toFixed(1) + 's ' + tick.truth.gs.toFixed(0) + 'kt')
    .join(' > ')
}

/** The ticks whose label is none of those allowed there. */
function wrongTicks(flight: Flown, ticks: Tick[]): string[] {
  return ticks.flatMap((tick) => {
    const allowed = allowedAt(flight, tick.t)
    if (allowed === null || (allowed as string[]).includes(tick.label)) return []
    return [tick.t.toFixed(1) + 's ' + tick.truth.gs.toFixed(0) + 'kt ' + tick.label + ', not ' + allowed.join(' or ')]
  })
}

const isAligned = (s: TruthSample) =>
  Math.min(Math.abs(angleDiff(s.heading, 90)), Math.abs(angleDiff(s.heading, 270))) <= ALIGNED_DEG
/** What an aircraft on the runway reads, or Taxi while it points elsewhere */
const whenAligned = (label: Label) => (s: TruthSample) => (isAligned(s) ? label : 'Taxi')
/** One label at 15 kt and over, another under it */
const from15 = (above: Label, below: Label) => (s: TruthSample) => (s.gs >= 15 ? above : below)

/** Speed changes at a steady rate (kt/s) to a target. */
function speedTo(name: string, gs: number, rate: number, label: Leg['label'], extraLagS = 0): Leg {
  return {
    name,
    until: (s) => Math.abs(s.gs - gs) < 0.01,
    ctl: () => ({ gsTarget: gs, accel: rate, vsTarget: 0, turnRate: 0 }),
    label,
    extraLagS,
  }
}

/** The speed stays as it is for a time. */
function steady(name: string, seconds: number, label: Leg['label']): Leg {
  return { name, until: (_s, t) => t >= seconds, ctl: () => ({ vsTarget: 0, turnRate: 0 }), label }
}

/** Turns to a course at a steady rate (deg/s, signed). */
function turnTo(name: string, course: number, rate: number, label: Leg['label']): Leg {
  return {
    name,
    until: (s) => Math.abs(angleDiff(s.course, course)) < Math.abs(rate) * 0.06,
    ctl: () => ({ turnRate: rate }),
    label,
  }
}

/** Seen taxiing toward the runway first, then turning onto it at a speed. */
function fromTaxi(gs: number, legs: Leg[]): Script {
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
function firstSeenAt(gs: number, legs: Leg[], first3s: Label[] = []): Script {
  return { start: { x: 900, y: 0, course: 90, gs }, legs, first3s }
}

const GLIDE_FPM = 700

/** Seen from 2.2 km out on a 700 fpm approach, landing at a speed. */
function landingAt(gs: number, legs: Leg[]): Script {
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
const liftOff: Leg = {
  name: 'climb',
  until: (s) => s.agl >= 700 * FT,
  ctl: () => ({ gsTarget: 160, accel: 1, vsTarget: 2000, vsRate: 600 }),
  label: (s) => (s.agl >= CLIMB_LABEL_FT * FT ? 'Climbing' : ['Rolling', 'Climbing']),
}

const LU: Label = 'Lined Up'
const R: Label = 'Rolling'
const RO: Label = 'Roll Out'

/** Case table: the id and what happens, and the flight for each plan. */
const CASES: Array<[string, (plan: Plan) => Script]> = [
  ['L1 line-up slowing under 15 kt', () => fromTaxi(12, [speedTo('slow', 0, 1, LU), steady('stand', 6, LU)])],
  ['L2 line-up slowing from 28 to 16 kt', () => fromTaxi(28, [speedTo('slow', 16, 1.5, LU), steady('on', 4, LU)])],
  ['L3 line-up slowing from 39 to 31 kt', () => fromTaxi(39, [speedTo('slow', 31, 1, LU)])],
  ['L4 line-up slowing gently, 38 to 16 kt', () => fromTaxi(38, [speedTo('slow', 16, 0.4, LU)])],
  [
    'L5 rolling takeoff, no stop',
    () => fromTaxi(16, [speedTo('roll', 145, 3, R, MEASURE_LAG_S), liftOff]),
  ],
  [
    'L6 rolling takeoff that slows first',
    () => fromTaxi(30, [speedTo('slow', 18, 1.5, LU), speedTo('roll', 145, 3, R, MEASURE_LAG_S), liftOff]),
  ],
  [
    'L7 takeoff from a stop',
    () =>
      fromTaxi(12, [
        speedTo('slow', 0, 1, LU),
        steady('stand', 10, LU),
        speedTo('roll', 145, 3, from15(R, LU)),
        liftOff,
      ]),
  ],
  [
    'L8 takeoff with a gentle start, 0.4 kt/s to 45 kt',
    () => fromTaxi(16, [speedTo('gentle', 45, 0.4, (s) => (s.gs >= 40 ? R : LU)), speedTo('roll', 100, 3, R)]),
  ],
  ['L9 stop and go, slowing and stopped', () => landingAt(125, [speedTo('slow', 0, 4, RO), steady('stand', 10, RO)])],
  [
    'L10 stop and go, accelerating from the stop',
    () =>
      landingAt(110, [
        speedTo('slow', 0, 5, RO),
        steady('stand', 6, RO),
        speedTo('roll', 135, 3.5, from15(R, RO)),
        liftOff,
      ]),
  ],
  [
    'L11 touch and go',
    () =>
      landingAt(125, [
        speedTo('slow', 110, 4, RO),
        speedTo('roll', 145, 2.5, (s) => (s.gs >= 130 ? R : RO)),
        liftOff,
      ]),
  ],
  ['L12 landing slowing to 42 kt', () => landingAt(135, [speedTo('slow', 42, 4, RO)])],
  [
    'L13 landing with no slowing at touchdown',
    () => landingAt(130, [steady('float', 9, RO), speedTo('slow', 60, 4, RO)]),
  ],
  [
    'L14 landing to the turn-off',
    () => landingAt(125, [speedTo('slow', 18, 4, RO), steady('on', 8, RO), turnTo('off', 180, 8, whenAligned(RO))]),
  ],
  [
    'L15 landing whose speed rises 18 kt in the rollout',
    () => landingAt(125, [speedTo('slow', 42, 4, RO), speedTo('rise', 60, 1.5, RO), speedTo('again', 20, 3, RO)]),
  ],
  [
    'L16 landing first seen in the rollout at 100 kt, steady',
    (plan) => firstSeenAt(100, [steady('on', 10, RO)], plan === 'arrival' ? [] : [R]),
  ],
  [
    'L17 landing first seen in the rollout, slowing from 110 kt',
    (plan) => firstSeenAt(110, [speedTo('slow', 42, 3, RO)], plan === 'arrival' ? [] : [R]),
  ],
  [
    'L18 rollout first seen at 36 kt',
    (plan) => firstSeenAt(36, [speedTo('slow', 16, 1.5, plan === 'departure' ? LU : RO)]),
  ],
  [
    'L19 rollout first seen at 30 kt, slowing under 15 kt',
    (plan) => {
      const label = plan === 'departure' ? LU : RO
      return firstSeenAt(30, [speedTo('slow', 5, 1.5, label), steady('on', 5, label)])
    },
  ],
  ['L20 first seen on the runway at 12 kt', () => firstSeenAt(12, [speedTo('slow', 0, 1, LU), steady('stand', 5, LU)])],
  [
    'L21 L22 takeoff from a stop, rejected at 80 kt',
    () =>
      fromTaxi(12, [
        speedTo('slow', 0, 1, LU),
        steady('stand', 8, LU),
        speedTo('roll', 80, 3, from15(R, LU)),
        speedTo('reject', 0, 4, from15(R, LU)),
        steady('stopped', 6, LU),
      ]),
  ],
  [
    'L23 L24 rolling takeoff, rejected at 70 kt',
    () =>
      fromTaxi(18, [
        speedTo('roll', 70, 3, R, MEASURE_LAG_S),
        speedTo('reject', 5, 4, from15(R, LU)),
        steady('stopped', 6, LU),
      ]),
  ],
  ['L25 takeoff first seen mid-roll at 60 kt', () => firstSeenAt(60, [speedTo('roll', 145, 3, R), liftOff])],
  [
    'L26 takeoff first seen mid-roll, then rejected',
    () =>
      firstSeenAt(60, [
        speedTo('roll', 85, 3, R),
        speedTo('reject', 5, 4, from15(R, LU)),
        steady('stopped', 6, LU),
      ]),
  ],
  [
    'L27 rejected takeoff first seen slowing at 80 kt',
    (plan) => firstSeenAt(80, [speedTo('reject', 42, 4, RO)], plan === 'arrival' ? [] : [R]),
  ],
  ['L28 taxi along the runway at 25 kt', () => fromTaxi(25, [steady('along', 25, LU)])],
  [
    'L29 taxi along the runway, accelerating to 35 kt',
    () => fromTaxi(16, [speedTo('faster', 35, 2, R, MEASURE_LAG_S)]),
  ],
  [
    'L29b the same at 0.8 kt/s, no more than speed noise',
    () => fromTaxi(16, [speedTo('faster', 35, 0.8, LU)]),
  ],
  [
    'L30 the same, slowing again to 5 kt',
    () =>
      fromTaxi(16, [
        speedTo('faster', 35, 2, R, MEASURE_LAG_S),
        speedTo('slow', 5, 1.5, from15(R, LU)),
        steady('on', 5, LU),
      ]),
  ],
  [
    'L31 backtrack after its own landing, 15 to 30 kt',
    () =>
      landingAt(125, [
        speedTo('slow', 15, 4, RO),
        turnTo('around', 270, 15, whenAligned(RO)),
        speedTo('back', 30, 1, RO),
        steady('on', 10, RO),
      ]),
  ],
  [
    'L32 turn-off after a landing',
    () =>
      landingAt(125, [
        speedTo('slow', 25, 4, RO),
        turnTo('off', 180, 10, whenAligned(RO)),
        speedTo('taxi_in', 15, 1, 'Taxi'),
        steady('taxi_on', 15, 'Taxi'),
      ]),
  ],
  [
    'L33 balked landing over the runway',
    () => {
      const script = landingAt(130, [])
      const climb: Leg = {
        name: 'balked',
        until: (s) => s.agl >= 250 * FT,
        ctl: () => ({ gsTarget: 150, accel: 1.5, vsTarget: 2000, vsRate: 400 }),
        label: (s) => (s.vs > 500 ? 'Go Around' : null),
        // The 100 ft it must gain first
        extraLagS: 4,
      }
      const balked = { ...script.legs[1], until: (s: { agl: number }) => s.agl <= 15 * FT }
      return { ...script, legs: [script.legs[0], balked, climb] }
    },
  ],
]

const PLANS: Plan[] = ['departure', 'arrival', 'none']
let flown = 0

function flight(plan: Plan, script: Script, source: Source, vnasUntilS?: number): Flown {
  const { samples } = simulate(script.start, script.legs)
  const n = flown++
  return { callsign: 'ROLL' + n, plan, script, samples, offset: 2 + (n % 10) / 10, source, vnasUntilS }
}

const lastSecond = (flights: Flown[]) => Math.ceil(Math.max(...flights.map((f) => (f.samples.at(-1)?.t ?? 0) + f.offset)))

const table = CASES.flatMap(([name, build]) =>
  PLANS.map((plan) => ({ name: name + ', plan: ' + plan, flight: flight(plan, build(plan), 'vnas') })),
)
const vnasTicks = fly(
  table.map((row) => row.flight),
  liveFor(lastSecond(table.map((row) => row.flight)) + 3),
)

/** Fails with the label sequence and every tick whose label is not one the truth allows. */
function expectLabels(f: Flown, ticks: Tick[]): void {
  expect(ticks.length).toBeGreaterThan(5)
  expect(wrongTicks(f, ticks), sequence(ticks)).toEqual([])
}

it.each(table)('$name', ({ flight: f }) => {
  expectLabels(f, vnasTicks.get(f.callsign) ?? [])
})

/** The flight of the case whose name starts with an id, for a plan. */
function flightOf(id: string, plan: Plan, source: Source, vnasUntilS?: number): Flown {
  const [, build] = CASES.find(([name]) => name.startsWith(id + ' ')) as (typeof CASES)[number]
  return flight(plan, build(plan), source, vnasUntilS)
}

const roundTrips = ['L2', 'L18', 'L19'].map((id) => ({ id, flight: flightOf(id, 'round trip', 'vnas') }))
const roundTripTicks = fly(
  roundTrips.map((row) => row.flight),
  liveFor(60),
)

it.each(roundTrips)('$id with a round trip filed reads as with no plan', ({ flight: f }) => {
  expectLabels(f, roundTripTicks.get(f.callsign) ?? [])
})

const realTraffic = ['L6', 'L7', 'L14'].flatMap((id) =>
  PLANS.map((plan) => ({ name: id + ', plan: ' + plan, flight: flightOf(id, plan, 'realtraffic') })),
)
const realTrafficTicks = fly(
  realTraffic.map((row) => row.flight),
  liveFor(lastSecond(realTraffic.map((row) => row.flight)) + 7),
)

it.each(realTraffic)('RealTraffic: $name', ({ flight: f }) => {
  expectLabels(f, realTrafficTicks.get(f.callsign) ?? [])
})

/** How far the PC clock steps back, and the run second it does so at, in the middle of the rolls */
const CLOCK_STEP_MS = 200
const CLOCK_STEP_AT_S = 25
const stepped = ['L5', 'L6', 'L17', 'L25'].flatMap((id) =>
  PLANS.map((plan) => ({ name: id + ', plan: ' + plan, flight: flightOf(id, plan, 'vnas') })),
)
const steppedTicks = fly(
  stepped.map((row) => row.flight),
  { ...liveFor(75), pcClockMs: (ms) => (ms < CLOCK_STEP_AT_S * 1000 ? ms : ms - CLOCK_STEP_MS) },
)

it.each(stepped)('a clock stepping back 200 ms: $name', ({ flight: f }) => {
  expectLabels(f, steppedTicks.get(f.callsign) ?? [])
})

/** A landing watched to the turn-off, then replayed from 60 kt in the rollout for 6 s, then from 25 kt to its end. */
const scrubbed = PLANS.map((plan) => ({ plan, flight: flightOf('L14', plan, 'vnas') }))
const SCRUB_LIVE_S = lastSecond(scrubbed.map((row) => row.flight)) + 3
const secondAt = (gs: number) => {
  const { samples, offset } = scrubbed[0].flight
  return offset + (samples.find((s) => s.segment === 'slow' && s.gs <= gs)?.t ?? 0)
}
const SCRUB_BACK_S = 6
const scrubReplayMs = (ms: number) => {
  const replayed = ms / 1000 - SCRUB_LIVE_S
  if (replayed < 0) return null
  return 1000 * (replayed < SCRUB_BACK_S ? secondAt(60) + replayed : secondAt(25) + replayed - SCRUB_BACK_S)
}
const scrubbedTicks = fly(
  scrubbed.map((row) => row.flight),
  { durationS: SCRUB_LIVE_S + SCRUB_BACK_S + 10, pcClockMs: (ms) => ms, replayMs: scrubReplayMs },
)

it.each(scrubbed)('a replay scrubbed back into a rollout and forward again, plan: $plan', ({ flight: f }) => {
  const ticks = scrubbedTicks.get(f.callsign) ?? []
  const backAt = ticks.findIndex((tick, i) => i > 0 && tick.t < ticks[i - 1].t - 5)
  expect(backAt, sequence(ticks)).toBeGreaterThan(0)
  expect(ticks[backAt].truth.gs).toBeGreaterThan(50)
  expect(ticks.length - backAt).toBeGreaterThan(10)
  expectLabels(f, ticks)
})

/** vNAS is lost about 70 kt into the rollout. */
const lost = PLANS.map((plan) => ({ plan, flight: flightOf('L14', plan, 'vnas', 52) }))
const lostTicks = fly(
  lost.map((row) => row.flight),
  liveFor(lastSecond(lost.map((row) => row.flight)) + 20),
)

it.each(lost)('vNAS lost in the rollout with VATSIM going on, plan: $plan', ({ flight: f }) => {
  const ticks = lostTicks.get(f.callsign) ?? []
  const onTheRunway = ticks.filter((tick) => tick.truth.segment === 'slow' || tick.truth.segment === 'on')
  expect(onTheRunway.length).toBeGreaterThan(20)
  expect(wrongTicks(f, onTheRunway), sequence(ticks)).toEqual([])
})

const vatsimTable = CASES.flatMap(([name, build]) =>
  PLANS.map((plan) => ({ name: name + ', plan: ' + plan, flight: flight(plan, build(plan), 'vatsim') })),
)
const vatsimTicks = fly(
  vatsimTable.map((row) => row.flight),
  liveFor(lastSecond(vatsimTable.map((row) => row.flight)) + 20),
)

/** Drawn height (ft) under which a VATSIM aircraft is on the ground, and how long a label from the air may linger */
const VATSIM_GROUND_FT = 10
const LINGER_TICKS = 3

it.each(vatsimTable)('L34 VATSIM on the ground never reads Climbing or Go Around: $name', ({ flight: f }) => {
  const ticks = vatsimTicks.get(f.callsign) ?? []
  const isGrounded = (tick: Tick | undefined) => tick === undefined || tick.drawnFt < VATSIM_GROUND_FT
  const wrong = ticks.filter(
    (tick, i) =>
      (tick.label === 'Climbing' || tick.label === 'Go Around') &&
      ticks.slice(Math.max(0, i - LINGER_TICKS), i + 1).every(isGrounded),
  )
  expect(wrong.length, sequence(ticks)).toBe(0)
})

/** A case flown by one source at one spacing of its reports */
interface Feed {
  source: Source
  periodS: number
}

const VNAS: Feed = { source: 'vnas', periodS: 1 }
const REAL_TRAFFIC: Feed[] = [1, 3, 10].map((periodS) => ({ source: 'realtraffic', periodS }))
const EVERY_FEED = [VNAS, ...REAL_TRAFFIC]
const feedName = ({ source, periodS }: Feed) => source + ' every ' + periodS + ' s'

/** A script flown by each feed for each plan, all at once, with the ticks of each. */
function flyFeeds(feeds: Feed[], build: (plan: Plan) => Script, extra: Partial<Flown> = {}) {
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
const labelsOf = (ticks: Tick[]) => ticks.map((t) => t.label).filter((label, i, all) => label !== all[i - 1])

const buildOf = (id: string) => (CASES.find(([name]) => name.startsWith(id + ' ')) as (typeof CASES)[number])[1]

const rejectedFirstSeen = flyFeeds(REAL_TRAFFIC, () =>
  firstSeenAt(60, [speedTo('roll', 85, 3, R), speedTo('reject', 5, 4, R), steady('stopped', 20, LU)]),
)

it.each(rejectedFirstSeen)('takeoff first seen at 60 kt, rejected at 85 kt, $name', ({ ticks }) => {
  expect(labelsOf(ticks), sequence(ticks)).toEqual([R, LU])
  const lined = ticks.find((tick) => tick.label === LU) as Tick
  expect(lined.drawnKts, sequence(ticks)).toBeLessThan(15)
})

const landingFirstSeen = flyFeeds(REAL_TRAFFIC, () => firstSeenAt(100, [speedTo('slow', 20, 3, RO), steady('on', 15, RO)]))

it.each(landingFirstSeen)('landing first seen at 100 kt, slowing, $name', ({ ticks }) => {
  expect(ticks.length).toBeGreaterThan(10)
  expect(labelsOf(ticks), sequence(ticks)).toEqual([RO])
})

/** Until its second report an aircraft vNAS reports first is drawn standing, so it may read Lined Up for 3 s */
const standInFirst = ['L16', 'L17', 'L25'].flatMap((id) =>
  flyFeeds([VNAS], (plan) => ({ ...buildOf(id)(plan), first3s: [LU, R] }), { firstReportKts: 0 }).map((row) => ({
    ...row,
    id,
  })),
)

it.each(standInFirst)('$id with a first report of 0 kt, $name', ({ flight: f, ticks }) => {
  expectLabels(f, ticks)
})

const climbingFrom = (ft: number): Script => ({
  start: { x: 1500, y: 0, course: 90, gs: 150, agl: ft * FT, vs: 1500, onGround: false },
  legs: [{ name: 'climb', until: (s) => s.agl >= 700 * FT, ctl: () => ({ vsTarget: 1500 }), label: null }],
})
const firstSeenClimbing = [20, 40].flatMap((ft) =>
  flyFeeds([VNAS, ...REAL_TRAFFIC.slice(0, 2)], () => climbingFrom(ft)).map((row) => ({ ...row, ft })),
)

it.each(firstSeenClimbing)('first seen climbing at $ft ft over the runway, never Roll Out, $name', ({ ticks }) => {
  expect(ticks.length).toBeGreaterThan(10)
  expect(labelsOf(ticks), sequence(ticks)).not.toContain(RO)
})

const slowBacktrack = flyFeeds([VNAS, REAL_TRAFFIC[1]], () =>
  landingAt(125, [
    speedTo('slow', 7, 4, RO),
    turnTo('around', 270, 15, whenAligned(RO)),
    speedTo('back', 28, 1, RO),
    steady('on', 25, RO),
  ]),
)

it.each(slowBacktrack)('landed, turned at 7 kt, backtracking at 28 kt, $name', ({ ticks }) => {
  const landed = ticks.slice(ticks.findIndex((tick) => tick.label === RO))
  expect(landed.length).toBeGreaterThan(40)
  expect(labelsOf(landed.filter((tick) => isAligned(tick.truth) && tick.label !== 'Taxi')), sequence(ticks)).toEqual([RO])
  expect(labelsOf(landed).at(-1), sequence(ticks)).toBe(RO)
})

const expedited = flyFeeds([VNAS, REAL_TRAFFIC[1]], () =>
  landingAt(125, [
    speedTo('slow', 8, 4, RO),
    speedTo('expedite', 30, 1, RO),
    speedTo('again', 10, 1.5, RO),
    steady('on', 5, RO),
  ]),
)

it.each(expedited)('landed, 8 kt, expediting to 30 kt, slowing, $name', ({ ticks }) => {
  const landed = ticks.slice(ticks.findIndex((tick) => tick.label === RO))
  expect(landed.length).toBeGreaterThan(40)
  expect(labelsOf(landed), sequence(ticks)).toEqual([RO])
})

const climbTo = (name: string, vs: number, until: Leg['until'], label: Leg['label'] = null): Leg => ({
  name,
  until,
  ctl: () => ({ vsTarget: vs, vsRate: 600 }),
  label,
})

const gustOnFinal = flyFeeds(EVERY_FEED, () => ({
  start: { x: -4200, y: 0, course: 90, gs: 130, agl: 750 * FT, vs: -GLIDE_FPM, onGround: false },
  legs: [
    climbTo('glide', -GLIDE_FPM, (s) => s.agl <= 450 * FT),
    climbTo('gust', 800, (_s, t) => t >= 4 + (GLIDE_FPM + 800) / 600),
    climbTo('down', -900, (s) => s.agl <= 60 * FT),
  ],
}))

it.each(gustOnFinal)('4 s of 800 fpm on final at 450 ft reads as the approach, $name', ({ ticks }) => {
  expect(ticks.length).toBeGreaterThan(20)
  expect(labelsOf(ticks), sequence(ticks)).not.toContain('Go Around')
  expect(labelsOf(ticks), sequence(ticks)).not.toContain('Climbing')
})

/** Climb rate (fpm) from which a go-around is climbing, the one the detector asks for */
const GO_AROUND_FPM = 500
const GO_AROUND_WITHIN_S = 6

const goingAroundAt = (ft: number): Script => ({
  start: landingAt(130, []).start,
  legs: [
    climbTo('glide', -GLIDE_FPM, (s) => s.agl <= ft * FT),
    climbTo('around', 2000, (s) => s.agl >= 600 * FT),
  ],
})
const goArounds = [100, 15].flatMap((ft) =>
  flyFeeds([VNAS, ...REAL_TRAFFIC.slice(0, 2)], () => goingAroundAt(ft)).map((row) => ({ ...row, ft })),
)

it.each(goArounds)('a go-around from $ft ft reads Go Around within 6 s of its climb, $name', ({ flight: f, ticks }) => {
  const climbs = f.samples.find((s) => s.segment === 'around' && s.vs >= GO_AROUND_FPM) as TruthSample
  const shown = ticks.find((tick) => tick.label === 'Go Around')
  expect(shown, sequence(ticks)).toBeDefined()
  expect((shown as Tick).t - climbs.t, sequence(ticks)).toBeLessThanOrEqual(GO_AROUND_WITHIN_S)
})

const bounced = flyFeeds([VNAS, ...REAL_TRAFFIC.slice(0, 2)], () =>
  landingAt(125, [steady('touch', 1, null), climbTo('climb', 2000, (s) => s.agl >= 500 * FT)]),
)

it.each(bounced)('a bounce, then a go-around, never Roll Out in the air, $name', ({ ticks }) => {
  const inTheAir = ticks.filter((tick) => tick.truth.segment === 'climb' && tick.drawnFt > 10)
  expect(inTheAir.length).toBeGreaterThan(5)
  expect(labelsOf(inTheAir), sequence(ticks)).not.toContain(RO)
  expect(['Go Around', 'Climbing'], sequence(ticks)).toContain(labelsOf(ticks).at(-1))
})

const skipping = flyFeeds([VNAS, ...REAL_TRAFFIC.slice(0, 2)], () =>
  landingAt(110, [
    speedTo('slow', 95, 4, RO),
    speedTo('roll', 130, 2.5, null),
    climbTo('skip', 500, (_s, t) => t >= 1.2),
    climbTo('drop', -500, (s) => s.agl <= 0),
    speedTo('on', 150, 2.5, R),
    liftOff,
  ]),
)

it.each(skipping)('a touch and go that skips at 130 kt stays Rolling, then Climbing, $name', ({ ticks }) => {
  const rolling = ticks.slice(ticks.findIndex((tick) => tick.label === R))
  expect(labelsOf(rolling), sequence(ticks)).toEqual([R, 'Climbing'])
})

const hovering = ['realtraffic', 'vnas'].flatMap((source) =>
  flyFeeds(
    [{ source: source as Source, periodS: 1 }],
    () => ({
      start: { x: -700, y: 0, course: 90, gs: 60, agl: 400 * FT, vs: -GLIDE_FPM, onGround: false },
      legs: [
        climbTo('glide', -GLIDE_FPM, (s) => s.agl <= 25 * FT),
        climbTo('flare', -200, (s) => s.agl <= 0),
        speedTo('slow', 0, 5, null),
        climbTo('lift', 200, (s) => s.agl >= 12 * FT),
        climbTo('hover', 0, (_s, t) => t >= 10),
        {
          name: 'depart',
          until: (s) => s.agl >= 600 * FT,
          ctl: () => ({ gsTarget: 70, accel: 3, vsTarget: 550, vsRate: 300 }),
          label: null,
        },
      ],
    }),
    { aircraftType: 'EC35' },
  ),
)

it.each(hovering)('a helicopter that lands, hovers and departs never reads Go Around, $name', ({ ticks }) => {
  expect(ticks.length).toBeGreaterThan(60)
  expect(labelsOf(ticks), sequence(ticks)).not.toContain('Go Around')
})

/** An airport 0.5 deg north, whose runways the flights are nowhere near. */
function elsewhereContext(): SortContext {
  const here = runwayContext()
  const north = <T extends { lat: number }>(end: T): T => ({ ...end, lat: end.lat + 0.5 })
  const runways = here.runways.map((r) => ({ ...r, lowEnd: north(r.lowEnd), highEnd: north(r.highEnd) }))
  return { ...here, icao: 'KSFO', airportLat: here.airportLat + 0.5, runways }
}

/** Flies a case selected at another airport until its aircraft is at a speed in a leg, then at its own. */
function switched(id: string, leg: string, reached: (gs: number) => boolean, expected: Label) {
  return PLANS.map((plan) => {
    const f = flightOf(id, plan, 'vnas')
    const at = f.samples.find((s) => s.segment === leg && reached(s.gs)) as TruthSample
    const switchMs = 1000 * (f.offset + at.t + 1.5)
    const contextAt = (ms: number) => (ms < switchMs ? elsewhereContext() : runwayContext())
    const ticks = fly([f], liveFor(at.t + 18), contextAt).get(f.callsign) ?? []
    return { name: id + ' ' + expected + ', plan: ' + plan, expected, at, ticks }
  })
}

const airportSwitches = [
  ...switched('L14', 'slow', (gs) => gs <= 100, RO),
  ...switched('L5', 'roll', (gs) => gs >= 80, R),
]

it.each(airportSwitches)('an airport switch mid-roll reads right within 3 s: $name', ({ expected, at, ticks }) => {
  const after = ticks.filter((tick) => tick.t >= at.t + 3)
  expect(after.length).toBeGreaterThan(4)
  expect(labelsOf(after), sequence(ticks)).toEqual([expected])
})

/** Height (ft) the reports after the first read over it, though the aircraft stays on the runway */
const ALTITUDE_STEP_FT = 25
const UPHILL_SLOPE = 0.025
const raisedReports: Array<[string, (truth: TruthSample) => number]> = [
  ['an altitude 25 ft higher from the next report', (s) => (s.t > 0.5 ? ALTITUDE_STEP_FT : 0)],
  ['up a 2.5 percent runway', (s) => ((s.x - 900) * UPHILL_SLOPE) / FT],
]
const raisedLandings = raisedReports.flatMap(([how, altitudeErrorFt]) =>
  flyFeeds(
    [VNAS, ...REAL_TRAFFIC.slice(0, 2)],
    () => firstSeenAt(100, [speedTo('slow', 20, 3, RO), steady('on', 8, RO)]),
    { altitudeErrorFt },
  ).map((row) => ({ ...row, how })),
)

it.each(raisedLandings)('landing first seen at 100 kt, $how, $name', ({ ticks }) => {
  expect(ticks.length).toBeGreaterThan(20)
  expect(labelsOf(ticks), sequence(ticks)).toEqual([RO])
})

/** Speed errors (kt) of successive reports, a fixed draw with a spread of 1 kt */
const SPEED_NOISE_KTS = [0.4, -1.1, 0.9, -0.6, 1.2, -0.9, 0.3, 1.1, -1.2, 0.8, -0.2, 1.3, -1, 0.5, 0.1, -0.8, 1.4, -0.7]
const noisyTaxi = flyFeeds([REAL_TRAFFIC[1]], () => fromTaxi(25, [steady('along', 54, LU)]), {
  speedErrorKts: (t) => SPEED_NOISE_KTS[Math.round(t / 3) % SPEED_NOISE_KTS.length],
})

it.each(noisyTaxi)('a steady 25 kt taxi along the runway with 1 kt of speed noise, never Rolling, $name', ({ ticks }) => {
  expect(ticks.length).toBeGreaterThan(40)
  expect(labelsOf(ticks), sequence(ticks)).toEqual(['Taxi', LU])
})

/** Seen on short final, then standing on the runway once its airport, deselected meanwhile, is selected again. */
function reselected(plan: Plan) {
  const f = flight(
    plan,
    landingAt(100, [speedTo('slow', 0, 8, null), steady('stand', 15, null)]),
    'vnas',
  )
  const touchdown = f.samples.find((s) => s.segment === 'slow') as TruthSample
  const stopped = f.samples.find((s) => s.segment === 'stand') as TruthSample
  const deselectMs = 1000 * (f.offset + touchdown.t - 2)
  const selectMs = 1000 * (f.offset + stopped.t + 4)
  let isDeselected = false
  const contextAt = (ms: number) => {
    if (ms >= selectMs || ms < deselectMs) return runwayContext()
    if (!isDeselected) useAirportStore.getState().deselectAirport()
    isDeselected = true
    return null
  }
  const ticks = fly([f], liveFor(stopped.t + 16), contextAt).get(f.callsign) ?? []
  return { plan, stopped, ticks }
}

it.each(PLANS.map(reselected))('the same airport selected again starts afresh, plan: $plan', ({ stopped, ticks }) => {
  const before = ticks.filter((tick) => tick.t < stopped.t)
  const after = ticks.filter((tick) => tick.t >= stopped.t)
  expect(labelsOf(before), sequence(ticks)).toContain('short_final')
  expect(after.length).toBeGreaterThan(5)
  expect(labelsOf(after), sequence(ticks)).toEqual([LU])
})
