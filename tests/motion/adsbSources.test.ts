// @vitest-environment node
/**
 * What the interpolation loop draws of a callsign that ADS-B and another source both have, live, in a buffer replay and in
 * an opened file: the samples, the type, the heading and the flight phase of the one it is drawn from, never the other's. And
 * an ADS-B aircraft whose first position after a silence is older than the moment drawn.
 *
 * Time is in seconds, east in metres. ADS-B answers take no time, and its positions are 1 s old unless a row says otherwise.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SOURCE_DISPLAY_DELAYS } from '@/constants/aircraft-timeline'
import type {
  AircraftDataSource,
  AircraftMetadata,
  AircraftObservation,
  TimelineInterpolationResult,
} from '@/types/aircraft-timeline'
import type { SmartSortContext } from '@/utils/aircraft/types'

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
const { useReplayStore } = await import('@/stores/replayStore')
const { useVatsimStore } = await import('@/stores/vatsimStore')
const { samplesFrom } = await import('@/stores/recordedObservations')
const { useAircraftInterpolation } = await import('@/hooks/useAircraftInterpolation')
const { setInterpolationTerrainData } = await import('@/hooks/interpolation/terrainHeight')
const { geoidService } = await import('@/services/GeoidService')
const { detectFlightPhase } = await import('@/utils/aircraft/flightPhaseDetector')

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const FPS = 20
const LAT = 37.72
const LON = -122.22
const M_PER_DEG_LON = 111320 * Math.cos((LAT * Math.PI) / 180)
const MPS_PER_KT = 0.514444
const PRUNE_EVERY_S = 10
const NAME = 'BOTH1'

const ADSB_DATA: AircraftMetadata = { cid: 0, aircraftType: 'B77W', transponder: '7001', departure: null, arrival: null }
const OTHER_DATA: AircraftMetadata = {
  cid: 42,
  aircraftType: 'A320',
  transponder: '2000',
  departure: 'KLAX',
  arrival: 'KOAK',
}

interface Sample {
  /** The position's time */
  t: number
  eastM: number
  source?: AircraftDataSource
  /** How old the position is when it is received (s): 1 for ADS-B and 0 for another source when omitted */
  ageS?: number
  heading?: number
  headingIsTrue?: boolean
  kts?: number
  heightM?: number
  /** The height above ground a vNAS sample gives (m) */
  aboveGroundM?: number
}

interface Drawn {
  t: number
  eastM: number
  heading: number
  type: string | null
  cid: number
  transponder: string
  phase: string
  result: TimelineInterpolationResult
}

function observationOf(sample: Sample): AircraftObservation {
  const { t, eastM, source = 'adsb', heading = 90, headingIsTrue = true, kts = 0, heightM = 0, aboveGroundM } = sample
  const receivedAt = T0 + (t + (sample.ageS ?? (source === 'adsb' ? 1 : 0))) * 1000
  return {
    latitude: LAT,
    longitude: LON + eastM / M_PER_DEG_LON,
    altitude: heightM,
    heading,
    groundspeed: kts,
    groundTrack: source === 'vatsim' ? null : heading,
    headingIsTrue,
    onGround: source === 'adsb' ? heightM === 0 : null,
    ...(aboveGroundM === undefined ? {} : { heightAboveGround: aboveGroundM }),
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt: T0 + t * 1000,
    receivedAt,
    ...(source === 'adsb' ? { answeredAt: receivedAt } : {}),
    source,
    displayDelay: SOURCE_DISPLAY_DELAYS[source],
  }
}

/** Samples of an aircraft that moves east at a steady speed, one every `everyS` */
function run(from: Sample, toS: number, everyS: number): Sample[] {
  const samples: Sample[] = []
  for (let t = from.t; t <= toS; t += everyS) {
    samples.push({ ...from, t, eastM: from.eastM + (t - from.t) * (from.kts ?? 0) * MPS_PER_KT })
  }
  return samples
}

/** The height above sea level of the test's ground, which is 0 m above the ellipsoid */
const FIELD_FT = -geoidService.mslToEllipsoidal(LAT, LON, 0) / 0.3048

/** Runway 09 from 0 to 3000 m east */
const CONTEXT: SmartSortContext = {
  airportLat: LAT,
  airportLon: LON,
  airportElevationFt: FIELD_FT,
  icao: 'KOAK',
  runways: [
    {
      ident: '09/27',
      lowEnd: { ident: '09', lat: LAT, lon: LON, headingTrue: 90, elevationFt: FIELD_FT, displacedThresholdFt: 0 },
      highEnd: {
        ident: '27',
        lat: LAT,
        lon: LON + 3000 / M_PER_DEG_LON,
        headingTrue: 270,
        elevationFt: FIELD_FT,
        displacedThresholdFt: 0,
      },
      lengthFt: 3000 / 0.3048,
      widthFt: 150,
      surface: 'ASPH',
      lighted: true,
      closed: false,
    },
  ],
}

const drawnMap = useAircraftInterpolation()

/**
 * Runs the loop's frames from one second to another, over flat terrain at 0 m, feeding the samples as they are received,
 * pruning as the app does and labelling the aircraft in each frame.
 */
function draw(samples: Sample[], fromS: number, toS: number, onFrame?: (t: number) => void): Drawn[] {
  const waiting = samples.map(observationOf).sort((a, b) => a.receivedAt - b.receivedAt)
  const store = useAircraftTimelineStore.getState()
  const frames: Drawn[] = []
  for (let f = Math.round(fromS * FPS); f <= Math.round(toS * FPS); f++) {
    const t = f / FPS
    const now = T0 + Math.round(t * 1000)
    vi.setSystemTime(now)
    for (let next = waiting[0]; next && next.receivedAt <= now; next = waiting[0]) {
      waiting.shift()
      const metadata = next.source === 'adsb' ? ADSB_DATA : OTHER_DATA
      store.addObservationBatch([{ callsign: NAME, observation: next, metadata }])
    }
    if (f % (PRUNE_EVERY_S * FPS) === 0) store.pruneStaleAircraft()
    onFrame?.(t)
    const before = drawnMap.get(NAME)
    const place = { latitude: before?.interpolatedLatitude ?? LAT, longitude: before?.interpolatedLongitude ?? LON }
    setInterpolationTerrainData(new Map([[NAME, { height: 0, slopeDegrees: 0, ...place, paired: null }]]), 0)
    // The same frame, read without a change of the store
    const result = store.getInterpolatedState(NAME, now)
    const frame = rafCallback
    rafCallback = null
    if (!frame) throw new Error('interpolation loop did not re-arm requestAnimationFrame')
    frame(now)
    const entry = drawnMap.get(NAME)
    if (!entry || !result) continue
    frames.push({
      t,
      eastM: (entry.interpolatedLongitude - LON) * M_PER_DEG_LON,
      heading: entry.interpolatedHeading,
      type: entry.aircraftType,
      cid: entry.cid,
      transponder: entry.transponder,
      phase: detectFlightPhase(entry, CONTEXT, store.getShownObservations(NAME)).phase,
      result,
    })
  }
  return frames
}

const within = (frames: Drawn[], fromS: number, toS: number) => frames.filter(({ t }) => t >= fromS && t <= toS)

function drawnAt(frames: Drawn[], t: number): Drawn {
  const frame = frames.find((one) => one.t === t)
  if (!frame) throw new Error(`not drawn at ${t} s`)
  return frame
}

/** Every frame from one second to another is drawn, and fits */
function expectAll(frames: Drawn[], fromS: number, toS: number, fits: (frame: Drawn) => boolean): void {
  const inside = within(frames, fromS, toS)
  expect(inside.length, `drawn in every frame from ${fromS} to ${toS} s`).toBe(Math.round((toS - fromS) * FPS) + 1)
  expect(inside.filter((frame) => !fits(frame)).map(({ t, eastM, type }) => [t, eastM, type])).toEqual([])
}

const isAt = (eastM: number) => (frame: Drawn) => Math.abs(frame.eastM - eastM) < 0.05

function openReplay(): void {
  useReplayStore.setState({ playbackMode: 'replay' })
  useAircraftTimelineStore.getState().clearInterpolationState()
}

/** Opens what is recorded as a file saved with its start at a second, or with all of it */
function openFile(startS = Number.NEGATIVE_INFINITY): void {
  const store = useAircraftTimelineStore.getState()
  const saved = [...store.getRecordedTimelines().values()].map(({ lagTrack: _, drawnWhole: __, ...timeline }) => ({
    ...timeline,
    observations: samplesFrom(timeline.observations, T0 + startS * 1000),
  }))
  useReplayStore.setState({ playbackMode: 'imported' })
  store.loadImportedTimelines(JSON.parse(JSON.stringify(saved)))
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(T0)
  useReplayStore.setState({ playbackMode: 'live' })
  useVatsimStore.setState({ referencePosition: { latitude: LAT, longitude: LON } })
  useAircraftTimelineStore.getState().clear()
  // One frame with no aircraft lets go of what the test before left
  draw([], -30, -30)
})

afterEach(() => {
  useReplayStore.setState({ playbackMode: 'live' })
  vi.useRealTimers()
})

/** VATSIM lists the callsign every 15 s, always with a report older than any other sample */
const listed = (toS: number): Sample[] =>
  Array.from({ length: Math.floor(toS / 15) + 1 }, (_, i) => ({
    t: -60 + i,
    eastM: 300,
    source: 'vatsim',
    ageS: 60 + 14 * i,
  }))

describe('the other source once the silence of adsb has ended', () => {
  const OTHER_M = 300
  const adsb = run({ t: -4, eastM: -1000, kts: 15 }, 12, 2)
  const isAdsb = ({ result }: Drawn) => result.isFromAdsb
  const vnas = (sample: Partial<Sample> = {}) => run({ t: 0, eastM: OTHER_M, source: 'vnas', ...sample }, 5, 1)

  it('is drawn again while VATSIM lists its aircraft', () => {
    const frames = draw([...adsb, ...vnas(), ...listed(60)], 0, 80)
    expectAll(frames, 1, 34.95, isAt(OTHER_M))
    expectAll(frames, 35, 42, isAdsb)
    expectAll(frames, 42.05, 69.95, isAt(OTHER_M))
    expect(within(frames, 70, 80)).toEqual([])
  })

  it('is drawn again in a buffer replay and in an opened file', () => {
    draw([...adsb, ...vnas(), ...listed(60)], 0, 60)
    openReplay()
    const shown = draw([], 20, 60)
    expectAll(shown, 35, 41.95, isAdsb)
    expectAll(shown, 42.05, 60, isAt(OTHER_M))
    openFile()
    expectAll(draw([], 42, 60), 42.05, 60, isAt(OTHER_M))
  })

  it('is drawn in the recording of an aircraft that is gone, to the end of its stand', () => {
    draw([...adsb, ...vnas({ aboveGroundM: 0 }), ...listed(105)], 0, 160)
    expect(useAircraftTimelineStore.getState().timelines.has(NAME)).toBe(false)
    openReplay()
    expectAll(draw([], 50, 130), 50, 130, isAt(OTHER_M))
  })

  it('is not drawn again when nothing keeps its aircraft', () => {
    const stopped = run({ t: -4, eastM: 0 }, 12, 4)
    const frames = draw([...stopped, ...vnas()], 0, 330)
    expectAll(frames, 35, 319.95, isAt(0))
    expect(within(frames, 320, 330)).toEqual([])
    openReplay()
    expectAll(draw([], 300, 318), 300, 318, isAt(0))
  })
})

describe('what is told of the aircraft', () => {
  const isOther = ({ type, cid, transponder }: Drawn) => type === 'A320' && cid === 42 && transponder === '2000'
  const isAdsb = ({ type, cid, transponder }: Drawn) => type === 'B77W' && cid === 0 && transponder === '7001'
  const adsb = (toS: number) => run({ t: -5, eastM: 0, kts: 15 }, toS, 2)
  const vatsim = (toS: number) => run({ t: -5, eastM: 3000, source: 'vatsim', ageS: 5 }, toS, 15)

  it('is that of VATSIM in every frame while it lists the callsign', () => {
    const frames = draw([...vatsim(60), ...adsb(60)], 0, 60)
    expectAll(frames, 0, 60, isOther)
  })

  it('is that of each source while it is drawn, live, in a buffer replay and in an opened file', () => {
    // VATSIM's last list is received at 15 s
    const frames = draw([...vatsim(10), ...adsb(70)], 0, 70)
    expectAll(frames, 0, 44.95, isOther)
    expectAll(frames, 45, 70, isAdsb)
    openReplay()
    const shown = draw([], 20, 70)
    expectAll(shown, 20, 44.95, isOther)
    expectAll(shown, 45, 70, isAdsb)
    openFile()
    const opened = draw([], 0, 65)
    expect(opened.filter((frame) => !(frame.result.isFromAdsb ? isAdsb(frame) : isOther(frame)))).toEqual([])
    expect(new Set(opened.map(({ type }) => type))).toEqual(new Set(['A320', 'B77W']))
  })

  it('has nothing left of adsb once that is dropped', () => {
    const drop = (t: number) => {
      if (t === 20) useAircraftTimelineStore.getState().dropSourceObservations('adsb', [NAME])
    }
    const frames = draw([...vatsim(30), ...adsb(19)], 0, 40, drop)
    expectAll(frames, 0, 40, isOther)
    const timeline = useAircraftTimelineStore.getState().timelines.get(NAME)
    expect(timeline?.metadata).toEqual({ ...OTHER_DATA, isParked: undefined })
    expect(JSON.stringify(timeline)).not.toContain('B77W')
    openReplay()
    expectAll(draw([], 5, 40), 5, 40, isOther)
  })

  it('has nothing left of adsb once its samples are pruned', () => {
    draw([...vatsim(330), ...adsb(10)], 0, 330)
    expect(JSON.stringify(useAircraftTimelineStore.getState().timelines.get(NAME))).not.toContain('B77W')
  })

  it('is that of adsb once the other source is dropped', () => {
    const drop = (t: number) => {
      if (t === 20) useAircraftTimelineStore.getState().dropSourceObservations('vnas', [NAME])
    }
    const vnas = run({ t: 0, eastM: 3000, source: 'vnas' }, 19, 1)
    const frames = draw([...vnas, ...adsb(40)], 0, 40, drop)
    expectAll(frames, 1, 19.95, isOther)
    expectAll(frames, 20, 40, isAdsb)
  })
})

describe('a position older than the moment drawn, after a silence', () => {
  const stopped = run({ t: -4, eastM: 0 }, 0, 2)
  const back = (sample: Partial<Sample>) => run({ t: 60, eastM: 700, ageS: 6, ...sample }, 70, 2)
  const redrawnAt = (frames: Drawn[]) => frames.filter(({ result }) => result.isRedrawn).map(({ t }) => t)
  const fastest = (frames: Drawn[]) =>
    Math.max(...frames.slice(1).map(({ eastM }, i) => (Math.abs(eastM - frames[i].eastM) * FPS) / MPS_PER_KT))

  it('redraws an aircraft that is far off', () => {
    const frames = draw([...stopped, ...back({ kts: 150, heading: 180, heightM: 100 }).slice(0, 1)], 0, 76)
    expect(redrawnAt(frames)).toEqual([66])
    expect(drawnAt(frames, 65.95).eastM).toBeCloseTo(0, 6)
    expect(drawnAt(frames, 66).result.isExtrapolating).toBe(true)
    expect(within(frames, 66, 76).filter(({ heading }) => Math.abs(heading - 180) > 1e-6)).toEqual([])
  })

  it.each([true, false])('puts it where its report has it by then, its heading measured: %s', (headingIsTrue) => {
    const east = back({ kts: 150, headingIsTrue })
    const frames = draw([...stopped, ...east], 0, 76)
    expect(redrawnAt(frames)).toEqual([66])
    // Each new report starts from where the last frame drew it, one frame of its speed back, and closes that over seconds
    expectAll(frames, 66, 76, ({ t, eastM }) => Math.abs(eastM - 700 - (t - 65) * 150 * MPS_PER_KT) < 8)
  })

  it('has the heading of its track at once, not that of the way there', () => {
    const north = back({ kts: 150, heading: 0, headingIsTrue: false }).map((sample) => ({ ...sample, eastM: 700 }))
    const frames = draw([...stopped, ...north.slice(0, 1)], 0, 70)
    expect(within(frames, 66, 70).filter(({ heading }) => Math.min(heading, 360 - heading) > 1e-6)).toEqual([])
  })

  it.each([0, 10])('moves it there when that is near, at %d kt', (kts) => {
    const frames = draw([...stopped, ...back({ eastM: 5, kts })], 0, 76)
    expect(redrawnAt(frames)).toEqual([])
    expect(drawnAt(frames, 65.95).eastM).toBeCloseTo(0, 6)
    expect(fastest(within(frames, 65, 76))).toBeLessThan(kts + 10)
    expect(drawnAt(frames, 75).eastM).toBeCloseTo(5 + 10 * kts * MPS_PER_KT, 0)
  })

  it.each([
    { behindM: 9, isRedrawn: false },
    { behindM: 11, isRedrawn: true },
  ])('judges a taxi $behindM m behind as with a newer position: redrawn $isRedrawn', ({ behindM, isRedrawn }) => {
    // It stands 42.44 m past its last report
    const taxi = run({ t: -6, eastM: -6 * 15 * MPS_PER_KT, kts: 15 }, 0, 2)
    const frames = draw([...taxi, { t: 15, eastM: 42.44 - behindM, ageS: 6 }], 0, 30)
    expect(redrawnAt(frames)).toEqual(isRedrawn ? [21] : [])
  })

  it('never redraws a steady flight whose positions are always old', () => {
    const flight = run({ t: 0, eastM: 0, kts: 140, ageS: 7, heightM: 500 }, 40, 2)
    const frames = draw(flight, 9, 45)
    expect(redrawnAt(frames)).toEqual([])
    expect(fastest(within(frames, 14, 45))).toBeLessThan(145)
  })

  it('never redraws a rollout whose positions are always old', () => {
    const SLOWING_MPS2 = 2.5
    const startMps = 126 * MPS_PER_KT
    const rollout = Array.from({ length: 13 }, (_, i): Sample => {
      const t = i * 2
      const kts = (startMps - SLOWING_MPS2 * t) / MPS_PER_KT
      return { t, eastM: startMps * t - (SLOWING_MPS2 * t * t) / 2, kts, ageS: 7 }
    })
    const shown: { pitch: number; inContact: boolean | null }[] = []
    const frames = draw(rollout, 9, 33, () => {
      const entry = drawnMap.get(NAME)
      if (entry) shown.push({ pitch: entry.interpolatedPitch, inContact: entry.inContact })
    })
    expect(frames.length).toBeGreaterThan(20 * FPS)
    expect(redrawnAt(frames)).toEqual([])
    const backM = frames.slice(1).map(({ eastM }, i) => frames[i].eastM - eastM)
    expect(Math.max(...backM)).toBeLessThan(1)
    const settled = shown.slice(2 * FPS)
    expect(new Set(settled.map(({ inContact }) => inContact)).size).toBe(1)
    const turns = settled.slice(1).map(({ pitch }, i) => Math.abs(pitch - settled[i].pitch))
    expect(Math.max(...turns)).toBeLessThan(0.5)
  })

  it('does not take a slow frame for a jump', () => {
    const flight = run({ t: 0, eastM: 0, kts: 140, ageS: 7, heightM: 500 }, 40, 2)
    const frames: Drawn[] = []
    for (let t = 7; t <= 45; t += 0.25) {
      const received = flight.filter((one) => one.t + 7 > t - 0.25 && one.t + 7 <= t)
      frames.push(...draw(received, t, t))
    }
    expect(frames.length).toBeGreaterThan(30)
    expect(redrawnAt(frames)).toEqual([])
  })

  it.each([
    { heightM: 60, isRedrawn: false },
    { heightM: 62, isRedrawn: true },
  ])('30 m away and $heightM m up: redrawn $isRedrawn', ({ heightM, isRedrawn }) => {
    const frames = draw([...stopped, ...back({ eastM: 30, heightM })], 0, 76)
    expect(redrawnAt(frames)).toEqual(isRedrawn ? [66] : [])
  })

  it('is told in an opened file too', () => {
    draw([...stopped, ...back({ kts: 150, heading: 180, heightM: 100 }).slice(0, 1)], 0, 76)
    openFile()
    const shown = draw([], 40, 62)
    expect(redrawnAt(shown).length).toBe(1)
    const [at] = redrawnAt(shown)
    expectAll(shown, 40, at - 0.05, ({ eastM, heading }) => Math.abs(eastM) < 0.05 && Math.abs(heading - 90) < 1e-6)
    expectAll(shown, at, 62, ({ eastM, heading }) => eastM > 699 && Math.abs(heading - 180) < 1e-6)
  })

  it('is told in a buffer replay too, and near is not', () => {
    draw([...stopped, ...back({ kts: 150, heading: 180, heightM: 100 }).slice(0, 1)], 0, 76)
    openReplay()
    const shown = draw([], 40, 76)
    expect(redrawnAt(shown).length).toBe(1)
    const [at] = redrawnAt(shown)
    expectAll(shown, 40, at - 0.05, ({ eastM, heading }) => Math.abs(eastM) < 0.05 && Math.abs(heading - 90) < 1e-6)
    expectAll(shown, at, 75, ({ eastM, heading }) => eastM > 699 && Math.abs(heading - 180) < 1e-6)
  })

  it('moves there in a buffer replay when that is near', () => {
    draw([...stopped, ...back({ eastM: 5 })], 0, 76)
    openReplay()
    const shown = draw([], 40, 76)
    expect(redrawnAt(shown)).toEqual([])
    expect(fastest(shown)).toBeLessThan(10)
    expect(drawnAt(shown, 75).eastM).toBeCloseTo(5, 3)
  })
})

describe('a callsign that goes over to adsb', () => {
  it('does not keep the heading of the other aircraft', () => {
    const vatsim: Sample[] = [{ t: 0, eastM: 3000, source: 'vatsim', heading: 270 }]
    const adsb = run({ t: 0, eastM: 0, headingIsTrue: false }, 60, 5)
    const is090 = ({ heading }: Drawn) => Math.abs(heading - 90) < 1e-6
    const frames = draw([...vatsim, ...adsb], 0, 60)
    expect(drawnAt(frames, 29.95).heading).toBeCloseTo(270, 6)
    expectAll(frames, 30, 60, is090)
    openReplay()
    const shown = draw([], 20, 59)
    expect(drawnAt(shown, 29).heading).toBeCloseTo(270, 6)
    expectAll(shown, 30, 59, is090)
  })

  it('does not keep the flight phase of the other aircraft', () => {
    const vnas = Array.from({ length: 41 }, (_, t) => {
      const eastM = -4000 + t * 90
      const heightM = -eastM * Math.tan((3 * Math.PI) / 180) + 10
      return { t, eastM, source: 'vnas' as const, kts: 90 / MPS_PER_KT, heightM, aboveGroundM: heightM }
    })
    const adsb = run({ t: 0, eastM: 300 }, 100, 5)
    const frames = draw([...vnas, ...adsb], 0, 100)
    expect(within(frames, 30, 40).map(({ phase }) => phase)).toContain('short_final')
    expect(drawnAt(frames, 70).result.isFromAdsb).toBe(true)
    expect([...new Set(within(frames, 70, 100).map(({ phase }) => phase))]).toEqual(['lined_up'])
  })
})

describe('a file that starts 200 s after the last report of a stopped adsb aircraft', () => {
  const stopped = run({ t: -4, eastM: 0 }, 0, 2)

  it('has it gone when its 5 minutes are over', () => {
    draw(stopped, 0, 320)
    openFile(200)
    const shown = draw([], 200, 320)
    expectAll(shown, 200, 300, isAt(0))
    expect(within(shown, 311, 320)).toEqual([])
  })

  it('has it there after another source of its callsign has ended, and then gone', () => {
    draw([...stopped, ...run({ t: 5, eastM: 300, source: 'vnas' }, 20, 1)], 0, 320)
    openFile(200)
    const shown = draw([], 200, 320)
    expectAll(shown, 200, 300, isAt(0))
    expect(within(shown, 311, 320)).toEqual([])
  })

  it('has the other aircraft back when its 5 minutes are over', () => {
    const vnas = run({ t: 205, eastM: 300, source: 'vnas', aboveGroundM: 0 }, 215, 1)
    const vatsim = listed(400)
    const live = draw([...stopped, ...vnas, ...vatsim.slice(14)], 0, 400)
    expectAll(live, 246, 300, isAt(0))
    expectAll(live, 301, 400, isAt(300))
    openFile(200)
    const shown = draw([], 200, 400)
    expectAll(shown, 246, 298, isAt(0))
    expectAll(shown, 301, 400, isAt(300))
  })
})
