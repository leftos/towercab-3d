/**
 * Roll Out of an aircraft seen only on VATSIM (15 s reports) against its drawn wheels: ARR1 with its reports moved
 * against the flight, and hand-made flights whose reports read too high, pass low, go around or take off.
 */
import { describe, expect, it, vi } from 'vitest'
import { SOURCE_DISPLAY_DELAYS } from '@/constants'
import type { TerrainData } from '@/hooks/useGroundAircraftTerrain'
import { buildFlights, GO_AROUND_FT, GROUND_MSL, LAT0, LON0, runScenario, T0, toLatLon, toXY } from './harness'

vi.mock('react', () => {
  const api = {
    useEffect: (fn: () => unknown) => {
      fn()
    },
    useState: <T>(v: T) => [v, () => {}],
  }
  return { ...api, default: api }
})

vi.mock('@/utils/urlParams', () => ({ updateUrlParams: () => {} }))

type TimelineModule = typeof import('@/stores/aircraftTimelineStore')
type InterpModule = typeof import('@/hooks/useAircraftInterpolation') &
  typeof import('@/hooks/interpolation/terrainHeight')
type SmartModule = typeof import('@/utils/smartSort')
type AircraftMap = ReturnType<InterpModule['useAircraftInterpolation']>
type SortContext = Parameters<SmartModule['calculateSmartSort']>[1]
type StoreObservation = Parameters<
  ReturnType<TimelineModule['useAircraftTimelineStore']['getState']>['addObservationBatch']
>[0][number]

const M_PER_FT = 0.3048
const MS_PER_KT = 0.514444
const GLIDE_TAN = Math.tan((3 * Math.PI) / 180)

/** Height over the ground (m) at or under which a frame counts as drawn with its wheels on */
const DRAWN_CONTACT_AGL_M = 0.16
/** Seconds a run of such frames lasts to count as a touch without Roll Out showing during it */
const LASTING_CONTACT_S = 3
/** Seconds after the drawn touch within which Roll Out appears */
const LABEL_LAG_MAX_S = 3
/** Seconds the drawn touchdown may lie from the true one, and the same for the median over the shifts */
const TOUCH_OFFSET_MAX_S = 7
const TOUCH_MEDIAN_MAX_S = 4
/** Seconds after the last airborne report within which Roll Out shows for an aircraft that reads 45 ft over */
const READS_HIGH_LABEL_MAX_S = 17
/** The second of the report that ends GAP's 30 s without one, after its last airborne report */
const GAP_END_REPORT_S = 45

/** A frame's instant (s) and drawn height over the ground (m) */
interface DrawnFrame {
  t: number
  agl: number
}

/**
 * The instant of the drawn touch: the start of the first unbroken run of frames with the wheels on that lasts
 * LASTING_CONTACT_S or is running when Roll Out appears (`labelT`, null to count lasting runs only); NaN without one.
 */
function drawnTouch(frames: DrawnFrame[], labelT: number | null): number {
  let start: number | null = null
  for (const frame of frames) {
    const isOn = frame.agl <= DRAWN_CONTACT_AGL_M
    if (isOn) start ??= frame.t
    if (start === null) continue
    const isLasting = frame.t - start >= LASTING_CONTACT_S
    const isLabelled = isOn && labelT !== null && labelT >= start && labelT <= frame.t
    if (isLasting || isLabelled) return start
    if (!isOn) start = null
  }
  return Number.NaN
}

// ---------------------------------------------------------------------------
// The sweep: ARR1 with its reports moved by 0 to 14 s
// ---------------------------------------------------------------------------

interface Shifted {
  shiftS: number
  /** Roll Out's first instant and the drawn touch, in seconds from the true touchdown; NaN when there is none */
  labelS: number
  touchS: number
}

const arrival = buildFlights(GO_AROUND_FT).flights.find((f) => f.callsign === 'ARR1')
if (!arrival) throw new Error('the harness builds no ARR1')
const rolloutS = arrival.events.rollout
// ARR1's local time 0 is at scenario second `offset`; the run ends 75 s after its touchdown
const sweepDurationS = Math.ceil(arrival.offset + rolloutS + 75)

async function runShift(shiftS: number): Promise<Shifted> {
  const res = await runScenario({
    fps: 60,
    useVnas: false,
    vnasFirst: false,
    durationS: sweepDurationS,
    vatsimShiftS: shiftS,
  })
  const since = rolloutS - 60
  const label = res.phases.get('ARR1')?.find((p) => p.phase === 'landing_roll' && p.tLocal > since)
  const frames = (res.frames.get('ARR1') ?? [])
    .filter((r) => r.tLocal > since)
    .map((r) => ({ t: r.tLocal, agl: r.agl }))
  const touch = drawnTouch(frames, label?.tLocal ?? null)
  return { shiftS, labelS: (label?.tLocal ?? Number.NaN) - rolloutS, touchS: touch - rolloutS }
}

const sweep: Shifted[] = []
for (let shiftS = 0; shiftS < 15; shiftS++) sweep.push(await runShift(shiftS))

// ---------------------------------------------------------------------------
// The cases: one hand-made flight each, second 0 being the last airborne report of a landing
// ---------------------------------------------------------------------------

/** A report: seconds, metres east along the runway, feet over the ground and knots */
interface Report {
  t: number
  x: number
  ft: number
  gs: number
}

interface Case {
  callsign: string
  reports: Report[]
  /** Feet the reported altitude reads over the true one; 0 when omitted */
  offsetFt?: number
  /** Rise of the runway per metre east; level when omitted */
  slope?: number
  /** Departure and arrival; KLAX and KOAK when omitted */
  plan?: [string, string]
}

/** Reports every 15 s on a 3 degree glide, down to the last airborne one at `h0` feet (t = 0) */
function glide(h0: number, gs = 140): Report[] {
  return [6, 5, 4, 3, 2, 1, 0].map((n) => {
    const back = n * 15 * gs * MS_PER_KT
    return { t: -15 * n, x: 300 - (h0 * M_PER_FT) / GLIDE_TAN - back, ft: h0 + (back * GLIDE_TAN) / M_PER_FT, gs }
  })
}

/** `from` followed by a report every `stepS` seconds of [feet over the ground, knots] */
function then(from: Report[], next: [ft: number, gs: number][], stepS = 15): Report[] {
  const out = [...from]
  for (const [ft, gs] of next) {
    const p = out[out.length - 1]
    out.push({ t: p.t + stepS, x: p.x + ((p.gs + gs) / 2) * MS_PER_KT * stepS, ft, gs })
  }
  return out
}

const STOP: [number, number][] = [
  [0, 100],
  [0, 50],
  [0, 20],
  [0, 20],
  [0, 20],
]

/** A level pass at `ft` feet, then a climb */
function levelPass(ft: number): Report[] {
  return then(glide(ft, 130), [
    [ft, 130],
    [ft, 130],
    [ft + 500, 145],
    [ft + 1000, 150],
  ])
}

const parked: Report[] = [-60, -45, -30, -15, 0].map((t) => ({ t, x: 100, ft: 0, gs: 0 }))

const CASES: Case[] = [
  { callsign: 'P60', reports: levelPass(60) },
  { callsign: 'P40', reports: levelPass(40) },
  {
    callsign: 'GA20',
    reports: then(glide(20), [
      [400, 145],
      [900, 150],
      [1400, 160],
    ]),
  },
  { callsign: 'L40', reports: then(glide(40), STOP) },
  { callsign: 'O45', offsetFt: 45, reports: then(glide(100), STOP) },
  {
    // The second report on the ground is missed, so the one after it comes 30 s after the first
    callsign: 'GAP',
    offsetFt: 45,
    reports: then(then(then(glide(100), [[0, 100]]), [[0, 50]], 30), [
      [0, 20],
      [0, 20],
      [0, 20],
    ]),
  },
  {
    callsign: 'O30K',
    offsetFt: 30,
    reports: then(glide(100), [
      [0, 100],
      [0, 70],
      [0, 70],
      [0, 30],
      [0, 20],
    ]),
  },
  { callsign: 'O20D', offsetFt: 20, slope: -0.01, reports: then(glide(100), STOP) },
  {
    callsign: 'TG',
    plan: ['KOAK', 'KOAK'],
    reports: then(glide(100), [
      [0, 100],
      [0, 120],
      [500, 140],
      [1000, 150],
    ]),
  },
  {
    callsign: 'TO0',
    plan: ['KOAK', 'KLAX'],
    reports: then(parked, [
      [0, 60],
      [0, 130],
      [700, 150],
      [1300, 160],
    ]),
  },
]

/** Scenario milliseconds of a case's second 0, and the run's length in seconds */
const CASE_BASE_MS = T0 + 100_000
const CASE_DURATION_S = 200
const CASE_FPS = 60
/** Frames 125 ms of data time apart, as at 4x replay drawn at 30 a second: the hook measures no rates over them */
const SLOW_CASE_FPS = 8

/** What one case showed: its phases in order with their instants, and its drawn frames */
interface CaseRun {
  phases: { t: number; phase: string }[]
  frames: DrawnFrame[]
}

function observationsOf(c: Case, groundEllip: number): StoreObservation[] {
  return c.reports.map((r) => {
    const { lat, lon } = toLatLon(r.x, 0)
    const observedAt = CASE_BASE_MS + r.t * 1000
    const receivedAt = observedAt + 700
    return {
      callsign: c.callsign,
      isVatsim: true,
      observation: {
        latitude: lat,
        longitude: lon,
        altitude: groundEllip + (r.ft + (c.offsetFt ?? 0)) * M_PER_FT + (c.slope ?? 0) * r.x,
        heading: 90,
        groundspeed: r.gs,
        groundTrack: null,
        headingIsTrue: true,
        onGround: null,
        pitch: null,
        roll: null,
        verticalRate: null,
        observedAt,
        receivedAt,
        source: 'vatsim',
        displayDelay: SOURCE_DISPLAY_DELAYS.vatsim,
      },
      metadata: {
        cid: 1,
        aircraftType: 'B738',
        transponder: '1200',
        departure: c.plan?.[0] ?? 'KLAX',
        arrival: c.plan?.[1] ?? 'KOAK',
      },
    }
  })
}

/** A runway 3000 m east of the site's origin */
function caseContext(): SortContext {
  const end = (ident: string, x: number, headingTrue: number) => ({
    ident,
    ...toLatLon(x, 0),
    headingTrue,
    elevationFt: 10,
    displacedThresholdFt: 0,
  })
  return {
    airportLat: LAT0,
    airportLon: LON0,
    airportElevationFt: GROUND_MSL / M_PER_FT,
    icao: 'KOAK',
    runways: [
      {
        ident: '09/27',
        lowEnd: end('09', 0, 90),
        highEnd: end('27', 3000, 270),
        lengthFt: 3000 / M_PER_FT,
        widthFt: 150,
        surface: 'ASPH',
        lighted: true,
        closed: false,
      },
    ],
  }
}

/** The ground under a case's aircraft (m), from its slope */
function groundAt(c: Case, groundEllip: number, lat: number, lon: number): number {
  return groundEllip + (c.slope ?? 0) * toXY(lat, lon).x
}

/** Terrain samples where the app would have them: slow or under 300 m over the field */
function caseTerrain(map: AircraftMap, groundEllip: number): Map<string, TerrainData> {
  const terrain = new Map<string, TerrainData>()
  for (const e of map.values()) {
    const c = CASES.find((x) => x.callsign === e.callsign)
    if (!c || (e.interpolatedGroundspeed >= 40 && e.interpolatedAltitude - groundEllip >= 300)) continue
    terrain.set(e.callsign, {
      height: groundAt(c, groundEllip, e.interpolatedLatitude, e.interpolatedLongitude),
      slopeDegrees: 0,
      latitude: e.interpolatedLatitude,
      longitude: e.interpolatedLongitude,
      paired: null,
    })
  }
  return terrain
}

function recordCaseFrames(map: AircraftMap, groundEllip: number, runs: Map<string, CaseRun>): void {
  for (const e of map.values()) {
    const c = CASES.find((x) => x.callsign === e.callsign)
    if (!c) continue
    const ground = groundAt(c, groundEllip, e.interpolatedLatitude, e.interpolatedLongitude)
    runs.get(c.callsign)?.frames.push({
      t: (e.displayTime - CASE_BASE_MS) / 1000,
      agl: e.interpolatedAltitude - ground,
    })
  }
}

function recordCasePhases(smart: SmartModule, map: AircraftMap, runs: Map<string, CaseRun>): void {
  for (const r of smart.calculateSmartSort(Array.from(map.values()), caseContext())) {
    const run = runs.get(r.callsign)
    const frame = run?.frames.at(-1)
    if (!run || !frame || run.phases.at(-1)?.phase === r.phase) continue
    run.phases.push({ t: frame.t, phase: r.phase })
  }
}

/** Feeds every case at once through fresh stores, the interpolation loop at `fps` frames and the phase detector */
async function runCases(fps: number): Promise<Map<string, CaseRun>> {
  let frameCallback: ((t: number) => void) | null = null
  vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => {
    frameCallback = cb
    return 1
  })
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(T0)
    vi.resetModules()
    // The store graph resolves in the app's order only with vnasStore loaded first
    await import('@/stores/vnasStore')
    const tl = await import('@/stores/aircraftTimelineStore')
    const vat = await import('@/stores/vatsimStore')
    const interp = {
      ...(await import('@/hooks/useAircraftInterpolation')),
      ...(await import('@/hooks/interpolation/terrainHeight')),
    }
    const geo = await import('@/services/GeoidService')
    const smart = await import('@/utils/smartSort')

    const groundEllip = geo.geoidService.mslToEllipsoidal(LAT0, LON0, GROUND_MSL)
    const pending = CASES.flatMap((c) => observationsOf(c, groundEllip)).sort(
      (a, b) => a.observation.receivedAt - b.observation.receivedAt,
    )
    const runs = new Map<string, CaseRun>(CASES.map((c) => [c.callsign, { phases: [], frames: [] }]))
    vat.useVatsimStore.setState({ referencePosition: { latitude: LAT0, longitude: LON0 } })
    // biome-ignore lint/correctness/useHookAtTopLevel: this is the interpolation singleton, driven outside React
    const map = interp.useAircraftInterpolation()
    let next = 0
    for (let f = 0; f < CASE_DURATION_S * fps; f++) {
      const now = T0 + (f * 1000) / fps
      vi.setSystemTime(now)
      const due = pending.findIndex((o) => o.observation.receivedAt > now)
      const batch = pending.splice(0, due < 0 ? pending.length : due)
      if (batch.length > 0) tl.useAircraftTimelineStore.getState().addObservationBatch(batch)
      interp.setInterpolationTerrainData(caseTerrain(map, groundEllip), GROUND_MSL)
      const cb = frameCallback as ((t: number) => void) | null
      frameCallback = null
      if (!cb) throw new Error('interpolation loop did not re-arm requestAnimationFrame')
      cb(now)
      recordCaseFrames(map, groundEllip, runs)
      if (f % fps === 0) recordCasePhases(smart, map, runs)
    }
    return runs
  } finally {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
}

type CaseRuns = Map<string, CaseRun>

const fullRate = await runCases(CASE_FPS)
const slowRate = await runCases(SLOW_CASE_FPS)

function caseOf(runs: CaseRuns, callsign: string): CaseRun {
  const run = runs.get(callsign)
  if (!run) throw new Error(`no case ${callsign}`)
  return run
}

function phasesOf(runs: CaseRuns, callsign: string): string[] {
  return caseOf(runs, callsign).phases.map((p) => p.phase)
}

function rollOutAt(runs: CaseRuns, callsign: string): number {
  return caseOf(runs, callsign).phases.find((p) => p.phase === 'landing_roll')?.t ?? Number.NaN
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('VATSIM Roll Out against the drawn wheels, ARR1 with its reports moved', () => {
  it.each(sweep)('reports moved $shiftS s: Roll Out 0 to 3 s after the drawn touch', ({ shiftS, labelS, touchS }) => {
    const message = `shift ${shiftS}: label ${labelS.toFixed(2)} s, touch ${touchS.toFixed(2)} s`
    expect(labelS - touchS, message).toBeGreaterThanOrEqual(0)
    expect(labelS - touchS, message).toBeLessThanOrEqual(LABEL_LAG_MAX_S)
    expect(Math.abs(touchS), message).toBeLessThanOrEqual(TOUCH_OFFSET_MAX_S)
  })

  it('draws the touch within 4 s of the true touchdown in the median', () => {
    const offsets = sweep.map((s) => s.touchS).sort((a, b) => a - b)
    expect(Math.abs(offsets[Math.floor(offsets.length / 2)])).toBeLessThanOrEqual(TOUCH_MEDIAN_MAX_S)
  })
})

describe.each([
  [CASE_FPS, fullRate],
  [SLOW_CASE_FPS, slowRate],
])('VATSIM Roll Out when the reports mislead, drawn at %i frames a second', (_fps, runs) => {
  it.each(['P60', 'P40'])('%s: a level pass never reads Roll Out', (callsign) => {
    expect(phasesOf(runs, callsign)).not.toContain('landing_roll')
  })

  it('a landing last airborne at 40 ft shows Roll Out 0 to 3 s after the wheels stay down', () => {
    const lagS = rollOutAt(runs, 'L40') - drawnTouch(caseOf(runs, 'L40').frames, null)
    expect(lagS).toBeGreaterThanOrEqual(0)
    expect(lagS).toBeLessThanOrEqual(LABEL_LAG_MAX_S)
  })

  it('a landing that reads 45 ft over still reads Roll Out', () => {
    expect(rollOutAt(runs, 'O45')).toBeLessThanOrEqual(READS_HIGH_LABEL_MAX_S)
  })

  it('a landing that reads high with a report missed reads Roll Out before the next report is reached', () => {
    expect(rollOutAt(runs, 'GAP')).toBeLessThan(GAP_END_REPORT_S)
  })

  it.each(['O30K', 'O20D'])('%s: a landing that reads high does not fall back to Short Final', (callsign) => {
    const phases = phasesOf(runs, callsign)
    const rollOut = phases.indexOf('landing_roll')
    expect(rollOut).toBeGreaterThanOrEqual(0)
    expect(phases.slice(rollOut)).not.toContain('short_final')
  })
})

describe('VATSIM phases of a go-around, a touch and go and a take-off', () => {
  it('a go-around whose lowest report is 20 ft reads Go Around and never Roll Out', () => {
    expect(phasesOf(fullRate, 'GA20')).not.toContain('landing_roll')
    expect(phasesOf(fullRate, 'GA20')).toContain('go_around')
  })

  it('a touch and go reads Roll Out, then climbs away', () => {
    const phases = phasesOf(fullRate, 'TG')
    const rollOut = phases.indexOf('landing_roll')
    expect(rollOut).toBeGreaterThanOrEqual(0)
    const after = phases.slice(rollOut + 1)
    expect(after.some((p) => p === 'departing_climb' || p === 'go_around')).toBe(true)
  })

  it('a take-off reads Rolling and never Roll Out', () => {
    expect(phasesOf(fullRate, 'TO0')).toContain('departure_roll')
    expect(phasesOf(fullRate, 'TO0')).not.toContain('landing_roll')
  })
})
