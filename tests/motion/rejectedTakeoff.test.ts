// @vitest-environment node
/**
 * The spoilers and reversers of an aircraft that takes off, lands or rejects its takeoff: they go out on a rejected
 * takeoff told above 50 kt and stow at 40 kt, and on a takeoff that goes on they stay stowed. Each flight is a line of
 * speeds reported at a feed's spacing; the drawn speed runs straight from report to report, as the app draws it.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import type { AircraftDataSource, AircraftObservation } from '@/types/aircraft-timeline'
import type { Runway } from '@/types/airport'
import { type RunwayAnswer, speedTrend } from '@/utils/aircraft/takeoffMotion'
import { takeoffSignalsFor } from '@/utils/aircraft/takeoffSignals'
import { clearAllSurfaceStates, type SurfacePose, updateSurfaceAnimation } from '@/utils/surfaceAnimationController'

const T0 = 1_000_000

/** A flight's speeds: straight lines between [second, knots] points. */
type Speeds = [s: number, kts: number][]

function speedAt(speeds: Speeds, s: number): number {
  const next = speeds.findIndex(([at]) => at > s)
  if (next === 0) return speeds[0][1]
  if (next < 0) return speeds[speeds.length - 1][1]
  const [[fromS, fromKts], [toS, toKts]] = [speeds[next - 1], speeds[next]]
  return fromKts + ((toKts - fromKts) * (s - fromS)) / (toS - fromS)
}

/** Reports of a flight every `periodS` seconds from `fromS` to `toS`. */
function reportsOf(speeds: Speeds, periodS: number, fromS = 0, toS = speeds[speeds.length - 1][0]) {
  const reports: AircraftObservation[] = []
  const source: AircraftDataSource = periodS === 15 ? 'vatsim' : 'vnas'
  for (let s = fromS; s <= toS; s += periodS) {
    reports.push({ observedAt: T0 + s * 1000, groundspeed: speedAt(speeds, s), source } as AircraftObservation)
  }
  return reports
}

interface Flight {
  reports: AircraftObservation[]
  inContact?: (s: number) => boolean
  /** Whether the source reports the aircraft airborne */
  sourceAirborne?: (s: number) => boolean
  onRunway?: (s: number) => RunwayAnswer
  isReplay?: boolean
}

interface Shown extends SurfacePose {
  s: number
  kts: number
}

/** Draws one frame of a flight at `s` seconds. */
function drawAt(flight: Flight, s: number): Shown {
  const speeds = flight.reports.map(({ observedAt, groundspeed }): Speeds[number] => [(observedAt - T0) / 1000, groundspeed])
  const kts = speedAt(speeds, s)
  const dataTime = T0 + Math.round(s * 1000)
  const pose = updateSurfaceAnimation('TEST1', {
    inContact: flight.inContact?.(s) ?? true,
    sourceAirborne: flight.sourceAirborne?.(s) ?? false,
    groundBlendWeight: null,
    groundBlendDescending: null,
    groundspeedKts: kts,
    headingDeg: 90,
    trackDeg: 90,
    dataTime,
    wheelRadiusM: 0.55,
    isReplay: flight.isReplay ?? false,
    trend: speedTrend(flight.reports, dataTime),
    onRunway: flight.onRunway?.(s) ?? 'yes',
    hovers: false,
  })
  return { ...pose, s, kts }
}

/** Draws a flight at 10 Hz from one second to another. */
function fly(flight: Flight, fromS: number, toS: number): Shown[] {
  const shown: Shown[] = []
  for (let i = 0; i <= Math.round((toS - fromS) * 10); i++) shown.push(drawAt(flight, fromS + i / 10))
  return shown
}

const isStowed = ({ spoiler, reverser }: SurfacePose) => spoiler === 0 && reverser === 0
const expectStowed = (shown: Shown[]) => expect(shown.filter((pose) => !isStowed(pose))).toEqual([])

/** Checks that both go out together, all the way, and begin to stow at 40 kt, and gives the speed they went out at. */
function expectOutTo40(shown: Shown[]): number {
  const out = shown.findIndex((pose) => !isStowed(pose))
  expect(out).toBeGreaterThan(0)
  expect(shown[out].spoiler).toBeCloseTo(0.1, 9)
  expect(shown[out].reverser).toBeCloseTo(0.05, 9)
  const held = shown.slice(out + 20).filter(({ kts }) => kts > 40)
  expect(held.length).toBeGreaterThan(0)
  expect(held.every(({ spoiler, reverser }) => spoiler === 1 && reverser === 1)).toBe(true)
  const stowing = shown.slice(out).filter(({ kts }) => kts <= 40)
  expect(stowing[0].spoiler).toBeLessThan(1)
  expect(stowing[0].reverser).toBeLessThan(1)
  expect(isStowed(shown[shown.length - 1])).toBe(true)
  return shown[out].kts
}

/** The feeds by their spacing: vNAS, RealTraffic, ADS-B and VATSIM. */
const FEEDS = [1, 3, 2, 15]
const DENSE = [1, 3, 2]

const TAKEOFF: Speeds = [[0, 0], [5, 0], [65, 150], [90, 170]]
const inTakeoffContact = (s: number) => s < 63
/** Rolls at 2.5 kt/s to 100 kt at 45 s, then brakes at 3 kt/s. */
const REJECTED: Speeds = [[0, 0], [5, 0], [45, 100], [75, 10], [90, 10]]

/** Rolls at 2.5 kt/s to `topKts`, then brakes. */
function rejectedFrom(topKts: number, brakingKtsPerS: number): Speeds {
  const topS = 5 + topKts / 2.5
  return [[0, 0], [5, 0], [topS, topKts], [topS + topKts / brakingKtsPerS, 0], [90, 0]]
}

beforeEach(() => clearAllSurfaceStates())

describe('a takeoff deploys nothing', () => {
  it.each(FEEDS)('from a standstill, with reports %i s apart', (periodS) => {
    expectStowed(fly({ reports: reportsOf(TAKEOFF, periodS), inContact: inTakeoffContact }, 0, 90))
  })

  it.each(FEEDS)('from a rolling start, with reports %i s apart', (periodS) => {
    const speeds: Speeds = [[0, 20], [10, 20], [60, 150], [90, 170]]
    expectStowed(fly({ reports: reportsOf(speeds, periodS), inContact: (s) => s < 58 }, 0, 90))
  })

  it.each(FEEDS)('first seen in mid-roll, with reports %i s apart', (periodS) => {
    const reports = reportsOf(TAKEOFF, periodS, 37, 90)
    expectStowed(fly({ reports, inContact: inTakeoffContact }, 37, 82))
  })

  it.each([1, 2])('whose reported speed dips at rotation, with reports %i s apart', (periodS) => {
    const roll: Speeds = [[0, 0], [5, 0], [50, 113]]
    const noisy: Speeds = [118, 122, 120, 129, 125, 146, 134, 139, 149, 154, 159].map((kts, i) => [52 + i, kts])
    const reports = reportsOf([...roll, ...noisy, [80, 170]], periodS)
    expectStowed(fly({ reports, inContact: (s) => s < 63 }, 0, 80))
  })

  it.each(DENSE)('through a silence of 5 s in mid-roll, with reports %i s apart', (periodS) => {
    const reports = reportsOf(TAKEOFF, periodS).filter(({ observedAt }) => observedAt <= T0 + 30_000 || observedAt > T0 + 34_900)
    expectStowed(fly({ reports, inContact: inTakeoffContact }, 0, 90))
  })

  it.each(FEEDS)('where no runway is known, with reports %i s apart', (periodS) => {
    const reports = reportsOf(TAKEOFF, periodS)
    expectStowed(fly({ reports, inContact: inTakeoffContact, onRunway: () => 'unknown' }, 0, 90))
  })

  it.each([
    ['ADS-B flickers in two reports of the roll', 2, 2],
    ['ADS-B flickers in two reports 2.3 s apart', 2, 2.3],
    ['ADS-B flickers in three reports of the roll', 2, 4],
    ['RealTraffic flickers in two reports 3 s apart', 3, 3],
  ])('while the ground flag of %s', (_label, periodS, forS) => {
    const flickers = (s: number) => s >= 42 && s < 42 + forS
    const reports = reportsOf(TAKEOFF, periodS)
    expectStowed(fly({ reports, inContact: inTakeoffContact, sourceAirborne: flickers }, 0, 90))
  })

  it('while the source changes from VATSIM to vNAS in mid-roll', () => {
    const reports = [...reportsOf(TAKEOFF, 15, 0, 30), ...reportsOf(TAKEOFF, 1, 38, 90)]
    expectStowed(fly({ reports, inContact: inTakeoffContact }, 0, 90))
  })
})

describe('taxiing deploys nothing', () => {
  it.each(FEEDS)('at 58 kt off the runway, with reports %i s apart', (periodS) => {
    const speeds: Speeds = [[0, 0], [25, 58], [40, 58], [60, 5], [75, 5]]
    expectStowed(fly({ reports: reportsOf(speeds, periodS), onRunway: () => 'no' }, 0, 75))
    clearAllSurfaceStates()
    expectStowed(fly({ reports: reportsOf(speeds, periodS), onRunway: () => 'unknown' }, 0, 75))
  })

  it.each(FEEDS)('onto the runway to line up and wait, with reports %i s apart', (periodS) => {
    const speeds: Speeds = [[0, 0], [7, 17], [12, 17], [18, 0], [60, 0]]
    expectStowed(fly({ reports: reportsOf(speeds, periodS) }, 0, 60))
  })
})

describe('a rejected takeoff', () => {
  it.each(FEEDS)('from 100 kt holds both out from when it is told to 40 kt, with reports %i s apart', (periodS) => {
    const outAt = expectOutTo40(fly({ reports: reportsOf(REJECTED, periodS) }, 0, 90))
    expect(outAt).toBeGreaterThan(75)
  })

  it.each(FEEDS)('from 65 kt at 3 kt/s has them out above 50 kt, with reports %i s apart', (periodS) => {
    const shown = fly({ reports: reportsOf(rejectedFrom(65, 3), periodS) }, 0, 90)
    const out = shown.find((pose) => !isStowed(pose))
    expect(out?.kts).toBeGreaterThan(50)
    expect(isStowed(shown[shown.length - 1])).toBe(true)
  })

  it('told at 50 kt or less has nothing go out', () => {
    expectStowed(fly({ reports: reportsOf(rejectedFrom(62, 7), 1) }, 0, 90))
  })

  it.each(FEEDS)('from under 60 kt has nothing go out, with reports %i s apart', (periodS) => {
    expectStowed(fly({ reports: reportsOf(rejectedFrom(57, 3), periodS) }, 0, 90))
  })

  it('told after a silence by a pair of reports has them out', () => {
    const reports = reportsOf(REJECTED, 1).filter(({ observedAt }) => observedAt <= T0 + 44_000 || observedAt >= T0 + 55_000)
    expectOutTo40(fly({ reports }, 0, 90))
  })

  it('where no runway is known is told from 60 kt on', () => {
    expectOutTo40(fly({ reports: reportsOf(REJECTED, 1), onRunway: () => 'unknown' }, 0, 90))
  })

  it('after a change from VATSIM to vNAS in mid-roll has them out', () => {
    const reports = [...reportsOf(REJECTED, 15, 0, 30), ...reportsOf(REJECTED, 1, 38, 90)]
    expectOutTo40(fly({ reports }, 0, 90))
  })

  it('after a flicker of the ground flag in mid-roll holds both out to 40 kt, not to the 60 kt of a landing', () => {
    const sourceAirborne = (s: number) => s >= 32 && s < 34.3
    expectOutTo40(fly({ reports: reportsOf(REJECTED, 2), sourceAirborne }, 0, 90))
  })

  it('holds them in a paused replay and goes on when it is stepped', () => {
    const flight: Flight = { reports: reportsOf(REJECTED, 1), isReplay: true }
    const rolled = fly(flight, 0, 90)
    const out = rolled.find((pose) => !isStowed(pose)) as Shown
    clearAllSurfaceStates()
    const before = fly(flight, 0, out.s + 0.5).at(-1) as Shown
    expect(before.reverser).toBeCloseTo(0.3, 9)
    for (let i = 0; i < 100; i++) expect(drawAt(flight, before.s).reverser).toBe(before.reverser)
    expect(drawAt(flight, before.s + 4)).toMatchObject({ spoiler: 1, reverser: 1 })
  })

  it('opens what the takeoff a replay was sought onto breaks off, at no less speed', () => {
    const flight: Flight = { reports: reportsOf(REJECTED, 1), isReplay: true }
    drawAt(flight, 0)
    // The gain is measured for under 2 s from here on, so only a takeoff taken up at once can be rejected
    const shown = fly(flight, 42.5, 90)
    expect(isStowed(shown[0])).toBe(true)
    expectOutTo40(shown)
  })

  it('a replay is sought onto shows nothing out', () => {
    const flight: Flight = { reports: reportsOf(REJECTED, 1), isReplay: true }
    drawAt(flight, 0)
    expectStowed(fly(flight, 48, 90))
  })
})

const isOpened = ({ spoiler, reverser }: SurfacePose) => spoiler > 0 && reverser > 0

describe("a rejected takeoff on VATSIM's 15 s feed", () => {
  const OFFSETS = Array.from({ length: 15 }, (_, offset) => offset)
  const cases = [80, 100, 120, 140].flatMap((topKts) => OFFSETS.map((offset) => [topKts, offset]))

  it.each(cases)('from %i kt, with a report %i s after the top speed, opens both', (topKts, offset) => {
    const topS = 5 + topKts / 2.5
    const fromS = ((topS + offset) % 15) - 15
    const reports = reportsOf(rejectedFrom(topKts, 3), 15, fromS, fromS + 150)
    expect(fly({ reports }, fromS, 120).some(isOpened)).toBe(true)
  })

  it('that never comes, at a steady 45 kt for a minute before a taxi, opens nothing', () => {
    const speeds: Speeds = [[0, 0], [5, 0], [23, 45], [83, 45], [93, 15], [135, 15]]
    expectStowed(fly({ reports: reportsOf(speeds, 15) }, 0, 135))
  })

  it('a minute after the takeoff stalled at 100 kt opens nothing', () => {
    const speeds: Speeds = [[0, 0], [5, 0], [45, 100], [105, 100], [135, 10], [150, 10]]
    expectStowed(fly({ reports: reportsOf(speeds, 15) }, 0, 150))
  })
})

describe("a rejected takeoff 9 NM from the selected airport's runways", () => {
  const runways: Runway[] = [
    {
      ident: '10L/28R',
      lowEnd: { ident: '10L', lat: 37.628, lon: -122.393, headingTrue: 117, elevationFt: 13, displacedThresholdFt: 0 },
      highEnd: { ident: '28R', lat: 37.613, lon: -122.357, headingTrue: 297, elevationFt: 13, displacedThresholdFt: 0 },
      lengthFt: 11_870,
      widthFt: 200,
      surface: 'ASPH',
      lighted: true,
      closed: false,
    },
  ]
  const away = takeoffSignalsFor(
    {
      callsign: 'TEST1',
      inContact: true,
      interpolatedLatitude: 37.628 + 9 / 60,
      interpolatedLongitude: -122.393,
      interpolatedHeading: 90,
      interpolatedGroundspeed: 60,
      track: 90,
      displayTime: T0,
    },
    { reportsOf: () => undefined, runways: () => runways },
  ).onRunway
  const flown = (speeds: Speeds) => fly({ reports: reportsOf(speeds, 1), onRunway: () => away }, 0, 90)

  it('from 100 kt opens both', () => {
    expectOutTo40(flown(REJECTED))
  })

  it('from 55 kt opens nothing', () => {
    expectStowed(flown(rejectedFrom(55, 3)))
  })
})

describe('a landing is as before', () => {
  const LANDING: Speeds = [[0, 140], [5, 130], [30, 55], [60, 15]]
  const landed = (s: number) => s >= 5

  it.each(FEEDS)('spoilers at the touchdown, reversers 1.5 s later, both to 60 kt, with reports %i s apart', (periodS) => {
    const flight = { reports: reportsOf(LANDING, periodS), inContact: landed }
    const shown = fly(flight, 0, 60)
    expect(shown.find(({ spoiler }) => spoiler > 0)?.s).toBe(5)
    expect(shown.find(({ reverser }) => reverser > 0)?.s).toBe(6.5)
    expect(shown.filter(({ s, kts }) => s >= 9 && kts > 60).every((pose) => pose.spoiler === 1 && pose.reverser === 1)).toBe(true)
    expect(shown.filter(({ s, kts }) => s >= 9 && kts <= 60)[0].spoiler).toBeLessThan(1)
    expectStowed(shown.filter(({ s }) => s >= 45))
  })

  it('at a steady speed has the spoilers out alone', () => {
    const shown = fly({ reports: reportsOf([[0, 130], [20, 130]], 1), inContact: landed }, 0, 20)
    expect(shown.at(-1)).toMatchObject({ spoiler: 1, reverser: 0 })
  })

  it('by a high-speed exit changes nothing', () => {
    const reports = reportsOf(LANDING, 1)
    const straight = fly({ reports, inContact: landed }, 0, 60)
    clearAllSurfaceStates()
    expect(fly({ reports, inContact: landed, onRunway: (s) => (s < 22 ? 'yes' : 'no') }, 0, 60)).toEqual(straight)
  })

  it.each(DENSE)('with a takeoff from it stows both for good, with reports %i s apart', (periodS) => {
    const speeds: Speeds = [[0, 140], [5, 130], [15, 100], [35, 150], [50, 165]]
    const shown = fly({ reports: reportsOf(speeds, periodS), inContact: (s) => s >= 5 && s < 35 }, 0, 50)
    expect(shown.some(({ spoiler, reverser }) => spoiler === 1 && reverser === 1)).toBe(true)
    expectStowed(shown.filter(({ s }) => s >= 23))
  })

  it('by a bounce of over 2 s is a second touchdown', () => {
    const inContact = (s: number) => (s >= 5 && s < 7) || s >= 9.5
    const shown = fly({ reports: reportsOf(LANDING, 1), inContact }, 0, 60)
    expect(shown.find(({ s }) => s === 9.4)).toMatchObject({ spoiler: 0, reverser: 0 })
    expect(shown.find(({ s }) => s === 10.5)).toMatchObject({ spoiler: 1, reverser: 0 })
    expect(shown.find(({ s }) => s === 13)).toMatchObject({ spoiler: 1, reverser: 1 })
  })

  /** Lifts off at 59 s and holds 140 kt from 61 s to `brakesAtS`, then slows by 3 kt/s. */
  const liftsOff = (brakesAtS: number): Speeds => [[0, 0], [5, 0], [61, 140], [brakesAtS, 140], [brakesAtS + 41, 17]]
  const backAt = (s: number) => (at: number) => at < 59 || at >= s

  it.each(FEEDS)('back on the runway 11 s after a lift-off, slowing, is a touchdown, with reports %i s apart', (periodS) => {
    const shown = fly({ reports: reportsOf(liftsOff(64), periodS), inContact: backAt(70) }, 0, 105)
    expect(shown.find(({ spoiler }) => spoiler > 0)?.s).toBe(70)
    expect(shown.find(({ reverser }) => reverser > 0)?.s).toBe(71.5)
    expect(shown.filter(({ s, kts }) => s >= 75 && kts <= 60)[0].spoiler).toBeLessThan(1)
  })

  it.each([
    [1, 72.1],
    [15, 75],
  ])('back 10 s after a lift-off and slowing from 72 s on has the spoilers out once that shows, with reports %i s apart', (periodS, outAtS) => {
    const shown = fly({ reports: reportsOf(liftsOff(72), periodS), inContact: backAt(69) }, 0, 113)
    expect(shown.find(({ spoiler }) => spoiler > 0)?.s).toBe(outAtS)
    expect(shown.some(({ reverser }) => reverser === 1)).toBe(true)
  })

  it('back soon after a lift-off at a steady speed has the spoilers out once the takeoff has stalled', () => {
    const shown = fly({ reports: reportsOf(liftsOff(100), 1), inContact: backAt(69) }, 0, 99)
    expect(shown.find(({ spoiler }) => spoiler > 0)?.s).toBeGreaterThan(69)
    expect(shown.at(-1)).toMatchObject({ spoiler: 1, reverser: 0 })
  })

  it.each(FEEDS)('after a circuit of over 30 s has the spoilers out at the touchdown, with reports %i s apart', (periodS) => {
    const shown = fly({ reports: reportsOf(liftsOff(120), periodS), inContact: backAt(100) }, 0, 105)
    expect(shown.find(({ spoiler }) => spoiler > 0)?.s).toBe(100)
  })

  it('by a replay sought onto its rollout shows nothing out', () => {
    const flight: Flight = { reports: reportsOf(LANDING, 1), inContact: landed, isReplay: true }
    drawAt(flight, 0)
    expectStowed(fly(flight, 10, 60))
  })
})
