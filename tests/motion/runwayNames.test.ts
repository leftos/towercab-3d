// @vitest-environment node
/**
 * The runway end named with each label: that of the surface the aircraft is on, by the end its nose, or in the air over
 * it its track, points away from. Each case is flown by vNAS every second, RealTraffic every 3 s, ADS-B every 2 s and
 * VATSIM every 15 s unless it says otherwise.
 */
import { expect, it } from 'vitest'
import { shownRunway, stabilizePhase } from '@/utils/aircraft/phaseStabilization'
import type { FlightPhase } from '@/utils/aircraft/types'
import type { InterpolatedAircraftState } from '@/types/vatsim'
import {
  climbTo,
  contextOf,
  type Flown,
  flight,
  fly,
  from15,
  fromTaxi,
  FT,
  GLIDE_FPM,
  lastSecond,
  type Leg,
  liftOff,
  liveFor,
  LU,
  MEASURE_LAG_S,
  type Plan,
  type Point,
  R,
  RO,
  RUNWAY_09_27,
  runwayBetween,
  type Script,
  type SortContext,
  type Source,
  speedTo,
  steady,
  type Tick,
  turnTo,
  whenAligned,
} from './rollLabelsRig'

type Runways = SortContext['runways']

interface Feed {
  source: Source
  periodS: number
}

const VNAS: Feed = { source: 'vnas', periodS: 1 }
const REAL_TRAFFIC: Feed = { source: 'realtraffic', periodS: 3 }
const ADSB: Feed = { source: 'adsb', periodS: 2 }
const VATSIM: Feed = { source: 'vatsim', periodS: 15 }
const EVERY_FEED = [VNAS, REAL_TRAFFIC, ADSB, VATSIM]

interface Row {
  name: string
  flight: Flown
  ticks: Tick[]
}

interface Case {
  plan: Plan
  script: Script
  feeds?: Feed[]
  extra?: Partial<Flown>
}

/** Every case on these runways, by each of its feeds, all at once. */
function flyOn(runways: Runways, cases: Case[]): Row[] {
  const rows = cases.flatMap(({ plan, script, feeds = EVERY_FEED, extra }) =>
    feeds.map(({ source, periodS }) => ({
      name: source + ' every ' + periodS + ' s',
      flight: { ...flight(plan, script, source), periodS, ...extra },
    })),
  )
  const context = contextOf(runways)
  const ticks = fly(
    rows.map((row) => row.flight),
    liveFor(lastSecond(rows.map((row) => row.flight)) + 20),
    () => context,
  )
  return rows.map((row) => ({ ...row, ticks: ticks.get(row.flight.callsign) ?? [] }))
}

const nameOf = (tick: Tick) => (tick.runway === null ? tick.label : tick.label + ' ' + tick.runway)

/** The labels with their runways, each once per time it shows. */
const namesOf = (ticks: Tick[]) => ticks.map(nameOf).filter((name, i, all) => name !== all[i - 1])

/** The names in order, each with the truth second, speed and place it first showed at. */
const story = (ticks: Tick[]) =>
  ticks
    .filter((tick, i) => i === 0 || nameOf(ticks[i - 1]) !== nameOf(tick))
    .map((t) => nameOf(t) + ' @' + t.t.toFixed(0) + 's ' + t.truth.gs.toFixed(0) + 'kt x' + t.truth.x.toFixed(0))
    .join(' > ')

const from = (ticks: Tick[], label: string) => {
  const first = ticks.findIndex((tick) => tick.label === label)
  return first < 0 ? [] : ticks.slice(first)
}

const takeoff = (): Script => fromTaxi(16, [speedTo('roll', 145, 3, R, MEASURE_LAG_S), liftOff])

/** Seen 2.2 km out on a 700 fpm approach along a course, the threshold at the origin or at `at`. */
function approach(gs: number, legs: Leg[], at: Point = [0, 0], course = 90): Script {
  const east = Math.sin((course * Math.PI) / 180)
  const north = Math.cos((course * Math.PI) / 180)
  return {
    start: {
      x: at[0] - 2000 * east,
      y: at[1] - 2000 * north,
      course,
      gs,
      agl: 400 * FT,
      vs: -GLIDE_FPM,
      onGround: false,
    },
    legs: [climbTo('glide', -GLIDE_FPM, (s) => s.agl <= 25 * FT), climbTo('flare', -200, (s) => s.agl <= 0), ...legs],
  }
}

const turnOff = (): Leg[] => [
  speedTo('slow', 18, 4, RO),
  steady('on', 8, RO),
  turnTo('off', 180, 8, whenAligned(RO)),
  steady('away', 6, null),
]

/** A landing that rolls past the middle of 3000 m. */
const longRollout = (): Leg[] => [speedTo('slow', 18, 2, RO), steady('on', 8, RO)]

/** A runway north and south, its 36 end at `y`, crossing or ending near 09/27 at `x`. */
const northSouth = (x: number, y: number) => runwayBetween(['36', '18'], [[x, y], [x, 1500]], 0)

const departsPast = flyOn([RUNWAY_09_27, northSouth(1800, -100)], [{ plan: 'departure', script: takeoff() }])

it.each(departsPast)('a takeoff past a crossing threshold reads Rolling 09 from the roll to the climb, $name', ({ ticks }) => {
  expect(namesOf(from(ticks, R)), story(ticks)).toEqual(['Rolling 09', 'Climbing 09'])
})

const landsPast = flyOn([RUNWAY_09_27, northSouth(900, -100)], [{ plan: 'arrival', script: approach(125, turnOff()) }])

it.each(landsPast)('a landing past a crossing threshold reads Rollout 09 to the turn-off, $name', ({ ticks }) => {
  const onTheRunway = from(ticks, RO).filter((tick) => ['flare', 'slow', 'on'].includes(tick.truth.segment))
  expect(onTheRunway.length, story(ticks)).toBeGreaterThan(20)
  expect(namesOf(onTheRunway), story(ticks)).toEqual(['Roll Out 09'])
})

const fromIntersection: Script = {
  start: { x: 1400, y: -100, course: 0, gs: 10 },
  legs: [
    steady('taxi', 15, 'Taxi'),
    turnTo('turn_on', 90, 12, null),
    speedTo('slow', 0, 1, LU),
    steady('stand', 10, LU),
    speedTo('roll', 145, 4, from15(R, LU)),
    liftOff,
  ],
}

const intersection = flyOn([RUNWAY_09_27, northSouth(1500, -120)], [{ plan: 'departure', script: fromIntersection }])

it.each(intersection)('a line-up and takeoff from an intersection beside a crossing threshold reads Lined up 09, then Rolling 09, $name', ({
  ticks,
}) => {
  expect(namesOf(from(ticks, LU)), story(ticks)).toEqual(['Lined Up 09', 'Rolling 09', 'Climbing 09'])
})

const crossingOnly: Script = { start: { x: 1500, y: -250, course: 0, gs: 20 }, legs: [steady('across', 45, null)] }

const crosses = flyOn([RUNWAY_09_27, northSouth(1500, 150)], [{ plan: 'departure', script: crossingOnly }])

it.each(crosses)('an aircraft that only crosses near a crossing threshold reads Taxi with no runway, $name', ({ ticks }) => {
  const across = ticks.filter((tick) => Math.abs(tick.truth.y) <= 65)
  expect(across.length, story(ticks)).toBeGreaterThan(8)
  expect(namesOf(across), story(ticks)).toEqual(['Taxi'])
})

const parallels = [
  runwayBetween(['09R', '27L'], [[0, 0], [3000, 0]], 90),
  runwayBetween(['09L', '27R'], [[900, 200], [2100, 200]], 90),
]
const betweenParallels = flyOn(parallels, [{ plan: 'departure', script: takeoff() }])

it.each(betweenParallels)('a takeoff between parallels 200 m apart keeps 09R, $name', ({ ticks }) => {
  expect(namesOf(from(ticks, R)), story(ticks)).toEqual(['Rolling 09R', 'Climbing 09R'])
})

const longLandings = flyOn(
  [RUNWAY_09_27],
  [
    { plan: 'arrival', script: approach(125, longRollout()) },
    { plan: 'arrival', script: approach(125, longRollout(), [3000, 0], 270) },
  ],
).map((row, i) => ({ ...row, end: i < EVERY_FEED.length ? '09' : '27' }))

it.each(longLandings)('a landing past mid-runway keeps the end it landed on, $end, $name', ({ ticks, end }) => {
  const rolled = from(ticks, RO)
  expect(rolled.length, story(ticks)).toBeGreaterThan(30)
  expect(namesOf(rolled), story(ticks)).toEqual(['Roll Out ' + end])
})

const turnsBack = (): Leg[] => [
  speedTo('slow', 15, 2, RO),
  turnTo('around', 270, 15, whenAligned(RO)),
  speedTo('back', 30, 1, RO),
  steady('on', 10, RO),
]
const backtracks = flyOn(
  [RUNWAY_09_27],
  [{ plan: 'arrival', script: approach(125, turnsBack()), feeds: [VNAS, REAL_TRAFFIC, ADSB] }],
)

it.each(backtracks)('a landing that turns round and backtracks still reads Rollout 09, $name', ({ ticks }) => {
  const rolled = from(ticks, RO)
  expect(namesOf(rolled.filter((tick) => tick.label === RO)), story(ticks)).toEqual(['Roll Out 09'])
  expect(namesOf(rolled).at(-1), story(ticks)).toBe('Roll Out 09')
})

const longFloat: Script = {
  start: { x: -2000, y: 0, course: 90, gs: 125, agl: 400 * FT, vs: -GLIDE_FPM, onGround: false },
  legs: [
    climbTo('glide', -GLIDE_FPM, (s) => s.agl <= 60 * FT),
    climbTo('float', 0, (_s, t) => t >= 30),
    climbTo('flare', -300, (s) => s.agl <= 0),
    speedTo('slow', 60, 4, RO),
  ],
}
const floats = flyOn([RUNWAY_09_27], [{ plan: 'arrival', script: longFloat }])

it.each(floats)('a long float past mid-runway reads Short final 09, $name', ({ ticks }) => {
  const past = ticks.filter((tick) => tick.truth.segment === 'float' && tick.truth.x > 1600)
  expect(past.length, story(ticks)).toBeGreaterThan(0)
  expect(namesOf(past), story(ticks)).toEqual(['short_final 09'])
})

const touchesAndGoes: Script = approach(110, [
  speedTo('slow', 105, 4, RO),
  speedTo('roll', 118, 2.5, RO),
  {
    name: 'climb',
    until: (s) => s.agl >= 700 * FT,
    ctl: () => ({ vsTarget: 700, vsRate: 80 }),
    label: ['Roll Out', 'Climbing'],
  },
])
const touchAndGo = flyOn([RUNWAY_09_27], [{ plan: 'none', script: touchesAndGoes, feeds: [REAL_TRAFFIC, ADSB] }])

it.each(touchAndGo)('a touch and go that gains 13 kt reads Rollout, then Climbing, never Short final, $name', ({ ticks }) => {
  expect(namesOf(from(ticks, RO)), story(ticks)).toEqual(['Roll Out 09', 'Climbing 09'])
})

const helicopterFrom = (legs: Leg[]): Script => ({
  start: { x: -700, y: 0, course: 90, gs: 60, agl: 400 * FT, vs: -GLIDE_FPM, onGround: false },
  legs,
})
const landsAndHovers = helicopterFrom([
  climbTo('glide', -GLIDE_FPM, (s) => s.agl <= 25 * FT),
  climbTo('flare', -200, (s) => s.agl <= 0),
  speedTo('slow', 0, 5, null),
  steady('down', 6, null),
  climbTo('lift', 200, (s) => s.agl >= 12 * FT),
  climbTo('hover', 0, (_s, t) => t >= 30),
])
const hovers = flyOn([RUNWAY_09_27], [{ plan: 'none', script: landsAndHovers, extra: { aircraftType: 'EC35' } }])

it.each(hovers)('a helicopter that lands and hovers never reads Short final again, $name', ({ ticks }) => {
  const landed = from(ticks, RO)
  expect(landed.length, story(ticks)).toBeGreaterThan(20)
  expect(namesOf(landed), story(ticks)).toEqual(['Roll Out 09'])
})

const toAHover = helicopterFrom([
  climbTo('glide', -GLIDE_FPM, (s) => s.agl <= 60 * FT),
  {
    name: 'slow',
    until: (s) => s.gs < 0.1 && s.agl <= 12.5 * FT,
    ctl: (s) => ({ gsTarget: 0, accel: 2, vsTarget: s.agl > 12 * FT ? -200 : 0 }),
    label: null,
  },
  climbTo('hover', 0, (_s, t) => t >= 40),
])
const approachesToAHover = flyOn(
  [RUNWAY_09_27],
  [{ plan: 'none', script: toAHover, extra: { aircraftType: 'EC35' } }],
)

it.each(approachesToAHover)('an approach to a hover reads Rollout under 15 kt, $name', ({ ticks }) => {
  const hovering = ticks.filter((tick) => tick.truth.segment === 'hover')
  const settled = hovering.filter((tick) => tick.t >= hovering[0].t + 20)
  expect(settled.length, story(ticks)).toBeGreaterThan(5)
  expect(namesOf(settled), story(ticks)).toEqual(['Roll Out 09'])
})

const turnsOff = flyOn(
  [RUNWAY_09_27],
  [
    { plan: 'arrival', script: approach(125, turnOff()) },
    { plan: 'departure', script: takeoff() },
  ],
)

it.each(turnsOff)('the name follows the phase shown: no Taxi with a runway, no Rollout without one, $name', ({ ticks }) => {
  const wrong = ticks.filter(
    (tick) => (tick.label === 'Taxi' && tick.runway !== null) || (tick.label === RO && tick.runway === null),
  )
  expect(wrong.map(nameOf), story(ticks)).toEqual([])
})

const atThirty = flyOn(
  [RUNWAY_09_27, runwayBetween(['06', '24'], [[807, -400], [2193, 400]])],
  [{ plan: 'departure', script: takeoff() }],
)

it.each(atThirty)('runways crossing at 30 degrees: Rolling 09 through the crossing, $name', ({ ticks }) => {
  expect(namesOf(from(ticks, R)), story(ticks)).toEqual(['Rolling 09', 'Climbing 09'])
})

const lost = [
  ...flyOn([RUNWAY_09_27], [{ plan: 'departure', script: takeoff(), feeds: [VNAS], extra: { vnasUntilS: 35 } }]).map(
    (row) => ({ ...row, where: 'roll', label: R }),
  ),
  ...flyOn(
    [RUNWAY_09_27],
    [{ plan: 'arrival', script: approach(125, longRollout()), feeds: [VNAS], extra: { vnasUntilS: 50 } }],
  ).map((row) => ({ ...row, where: 'rollout', label: RO })),
]

it.each(lost)('vNAS lost in the $where keeps the name', ({ ticks, label }) => {
  const named = from(ticks, label).filter((tick) => tick.label === label)
  expect(named.length, story(ticks)).toBeGreaterThan(15)
  expect(namesOf(named), story(ticks)).toEqual([label + ' 09'])
})

const onePoint = runwayBetween(['09', '27'], [[0, 0], [0, 0]], 90)
const climbsOut: Script = {
  start: { x: 100, y: 0, course: 90, gs: 150, agl: 120 * FT, vs: 1500, onGround: false },
  legs: [climbTo('climb', 1500, (s) => s.agl >= 700 * FT)],
}
const fromOnePoint = flyOn([onePoint], [{ plan: 'departure', script: climbsOut }])

it.each(fromOnePoint)('a climb from a runway with both ends at one point is named by its heading, $name', ({ ticks }) => {
  const climbing = ticks.filter((tick) => tick.label === 'Climbing')
  expect(climbing.length, story(ticks)).toBeGreaterThan(5)
  expect(namesOf(climbing), story(ticks)).toEqual(['Climbing 09'])
})

const shortOfTheEnd: Script = { start: { x: -46, y: 0, course: 0, gs: 0 }, legs: [steady('stand', 40, null)] }
const holds = flyOn([RUNWAY_09_27], [{ plan: 'departure', script: shortOfTheEnd }])

it.each(holds)('an aircraft standing across 150 ft short of a runway holds short of it, $name', ({ ticks }) => {
  expect(namesOf(ticks), story(ticks)).toEqual(['holding_short 09'])
})

const offToTheSide = runwayBetween(['07', '25'], [[2910, 513], [3850, 855]])
const floatOffCentre: Script = { ...longFloat, start: { ...longFloat.start, y: 10 } }
const floatsPast = flyOn([RUNWAY_09_27, offToTheSide], [{ plan: 'arrival', script: floatOffCentre }])

it.each(floatsPast)('a float over a runway never takes the name of one whose line crosses it, $name', ({ ticks }) => {
  const over = ticks.filter((tick) => tick.label === 'short_final' && tick.truth.x > 0)
  expect(over.length, story(ticks)).toBeGreaterThan(10)
  expect(namesOf(over), story(ticks)).toEqual(['short_final 09'])
})

const landedHelicopter = (): Leg[] => [
  climbTo('glide', -GLIDE_FPM, (s) => s.agl <= 25 * FT),
  climbTo('flare', -200, (s) => s.agl <= 0),
  speedTo('slow', 0, 5, null),
  steady('down', 6, null),
  climbTo('lift', 200, (s) => s.agl >= 12 * FT),
  climbTo('hover', 0, (_s, t) => t >= 8),
]
const taxisBack = helicopterFrom([
  ...landedHelicopter(),
  turnTo('around', 270, 15, null),
  speedTo('back', 20, 2, null),
  steady('on', 20, null),
])
const hoverTaxis = flyOn([RUNWAY_09_27], [{ plan: 'none', script: taxisBack, extra: { aircraftType: 'EC35' } }])

it.each(hoverTaxis)('a helicopter that landed keeps its end while it hover-taxis back at 20 kt, $name', ({ name, ticks }) => {
  // VATSIM classifies a hover-taxi as a roll of its own, Rolling by the end it starts from, as it does a backtrack
  const isVatsimRoll = (tick: Tick) => tick.label === R && name.startsWith('vatsim')
  const landed = from(ticks, RO).filter((tick) => tick.label !== 'Taxi' && !isVatsimRoll(tick))
  expect(landed.length, story(ticks)).toBeGreaterThan(20)
  expect(namesOf(landed), story(ticks)).toEqual(['Roll Out 09'])
})

// Slowing to a hover at 70 ft, above what vNAS takes for contact
const movesOff = helicopterFrom([
  climbTo('glide', -GLIDE_FPM, (s) => s.agl <= 120 * FT),
  {
    name: 'slow',
    until: (s) => s.gs < 0.1 && s.agl <= 70.5 * FT,
    ctl: (s) => ({ gsTarget: 0, accel: 2, vsTarget: s.agl > 70 * FT ? -200 : 0 }),
    label: null,
  },
  climbTo('hover', 0, (_s, t) => t >= 40),
  speedTo('forward', 20, 2, null),
  steady('slowly', 15, null),
  speedTo('faster', 35, 2, null),
  steady('fast', 15, null),
])
// VATSIM reads a hover this high Lined Up, and its move off Rolling
const movingOff = flyOn(
  [RUNWAY_09_27],
  [{ plan: 'none', script: movesOff, feeds: [VNAS, REAL_TRAFFIC, ADSB], extra: { aircraftType: 'EC35' } }],
)

it.each(movingOff)('a hovering arrival reads Rollout up to 20 kt and Short final again at 35 kt, $name', ({ ticks }) => {
  const slow = from(ticks, RO).filter((tick) => ['hover', 'forward', 'slowly'].includes(tick.truth.segment))
  expect(slow.length, story(ticks)).toBeGreaterThan(15)
  expect(namesOf(slow), story(ticks)).toEqual(['Roll Out 09'])
  expect(namesOf(ticks).at(-1), story(ticks)).toBe('short_final 09')
})

const rejectsBack: Leg[] = [
  speedTo('slow', 0, 2, RO),
  steady('stand', 16, RO),
  turnTo('around', 270, 15, null),
  steady('turned', 16, null),
  speedTo('roll', 90, 2.5, null),
  speedTo('reject', 0, 2.5, null),
  steady('stopped', 40, null),
]
const rejects = flyOn([RUNWAY_09_27], [{ plan: 'none', script: approach(125, rejectsBack) }])

it.each(rejects)('a takeoff rejected after a landing reads the end it ran from, $name', ({ ticks }) => {
  const after = ticks.filter((tick) => ['reject', 'stopped'].includes(tick.truth.segment))
  expect(after.length, story(ticks)).toBeGreaterThan(15)
  expect(after.at(-1)?.runway, story(ticks)).toBe('27')
  expect(namesOf(from(after, RO)).filter((name) => name.endsWith(' 09')), story(ticks)).toEqual([])
})

const backtracksAndStops: Leg[] = [...turnsBack(), speedTo('stop', 0, 2, RO), steady('stopped', 30, RO)]
const vatsimBacktrack = flyOn([RUNWAY_09_27], [{ plan: 'none', script: approach(125, backtracksAndStops), feeds: [VATSIM] }])

it.each(vatsimBacktrack)('a backtrack VATSIM reads Rolling names no rollout after the other end, $name', ({ ticks }) => {
  expect(namesOf(ticks), story(ticks)).not.toContain('Roll Out 27')
})

/** 09/27 with pavement past its ends' coordinates, `overFt` more length than lies between them */
const longerBy = (overFt: number) => ({ ...RUNWAY_09_27, lengthFt: RUNWAY_09_27.lengthFt + overFt })

const fromBeforeTheEnd: Script = {
  start: { x: -1350 * FT, y: 0, course: 90, gs: 0 },
  legs: [steady('stand', 6, LU), speedTo('roll', 145, 3, from15(R, LU)), liftOff],
}
const departsBeforeTheEnd = flyOn(
  [longerBy(1500)],
  [{ plan: 'departure', script: fromBeforeTheEnd, feeds: [VNAS, REAL_TRAFFIC] }],
)

it.each(departsBeforeTheEnd)('a departure from 1,350 ft before the coordinate reads Lined up, then Rolling, $name', ({ ticks }) => {
  expect(namesOf(ticks), story(ticks)).toEqual(['Lined Up 09', 'Rolling 09', 'Climbing 09'])
})

const departsBeforeTheEndOnVatsim = flyOn([longerBy(1500)], [{ plan: 'departure', script: fromBeforeTheEnd, feeds: [VATSIM] }])

it.each(departsBeforeTheEndOnVatsim)('a departure from 1,350 ft before the coordinate never reads Short final, $name', ({ ticks }) => {
  expect(ticks.filter((tick) => tick.label === 'short_final').map(nameOf), story(ticks)).toEqual([])
})

/** 09/27 with 1,000 ft of displaced pavement past the coordinate of one end */
function displacedAt(end: 'lowEnd' | 'highEnd') {
  const runway = longerBy(1000)
  return { ...runway, [end]: { ...runway[end], displacedThresholdFt: 1000 } }
}

const turnsOnDisplaced: Leg[] = [
  speedTo('slow', 15, 2, RO),
  { name: 'on', until: (s) => s.x >= 3000 + 500 * FT, ctl: () => ({ vsTarget: 0, turnRate: 0 }), label: RO },
  turnTo('around', 270, 15, whenAligned(RO)),
  speedTo('back', 30, 1, RO),
  steady('returning', 15, RO),
]
const turnsRoundThere = flyOn(
  [displacedAt('highEnd')],
  [{ plan: 'arrival', script: approach(125, turnsOnDisplaced), feeds: [VNAS, REAL_TRAFFIC, ADSB] }],
)

it.each(turnsRoundThere)('a landing that turns round on a displaced stretch keeps Roll Out 09, $name', ({ ticks }) => {
  const rolled = from(ticks, RO)
  expect(namesOf(rolled.filter((tick) => tick.label === RO)), story(ticks)).toEqual(['Roll Out 09'])
  expect(namesOf(rolled).at(-1), story(ticks)).toBe('Roll Out 09')
})

const acrossDisplaced: Script = { start: { x: -400 * FT, y: 0, course: 0, gs: 0 }, legs: [steady('stand', 40, null)] }
const standsAcross = flyOn([displacedAt('lowEnd')], [{ plan: 'departure', script: acrossDisplaced }])

it.each(standsAcross)('an aircraft stopped across a displaced stretch does not hold short, $name', ({ ticks }) => {
  expect(ticks.length, story(ticks)).toBeGreaterThan(10)
  expect(ticks.filter((tick) => tick.label === 'holding_short').map(nameOf), story(ticks)).toEqual([])
})

/** A place in degrees, and the true heading the data gives the low end of its runway */
type Geo = [lat: number, lon: number]
type RealRunway = [idents: [string, string], low: Geo, high: Geo, headingTrue: number]

const SFO: RealRunway[] = [
  [['01L', '19R'], [37.609001, -122.382004], [37.627201, -122.370003], 28],
  [['01R', '19L'], [37.6068, -122.380997], [37.6278, -122.366997], 28],
  [['10L', '28R'], [37.6287, -122.392998], [37.613499, -122.357002], 118],
  [['10R', '28L'], [37.625301, -122.390999], [37.611698, -122.358002], 118],
]
const LAX: RealRunway[] = [
  [['06L', '24R'], [33.9491, -118.430999], [33.952099, -118.402], 83],
  [['06R', '24L'], [33.946701, -118.434998], [33.9502, -118.402], 83],
  [['07L', '25R'], [33.935799, -118.418999], [33.9399, -118.379997], 83],
  [['07R', '25L'], [33.9338, -118.418999], [33.9375, -118.383003], 83],
]

/** An airport's runways with the low end of the first one named at the origin, and each one's ends in the plane. */
function laidOut(airport: RealRunway[], at: string) {
  const [, [lat0, lon0]] = airport.find(([idents]) => idents[0] === at) as RealRunway
  const plane = ([lat, lon]: Geo): Point => [
    (lon - lon0) * 111320 * Math.cos((lat0 * Math.PI) / 180),
    (lat - lat0) * 111320,
  ]
  const runways = airport.map(([idents, low, high, heading]) => runwayBetween(idents, [plane(low), plane(high)], heading))
  const endsOf = (ident: string): [from: Point, to: Point] => {
    const [idents, low, high] = airport.find(([pair]) => pair.includes(ident)) as RealRunway
    return ident === idents[0] ? [plane(low), plane(high)] : [plane(high), plane(low)]
  }
  return { runways, endsOf }
}

const courseOf = ([[x0, y0], [x1, y1]]: [Point, Point]) => ((Math.atan2(x1 - x0, y1 - y0) * 180) / Math.PI + 360) % 360

/** A takeoff from a stop 60 m along a runway end. */
function departureFrom(ends: [Point, Point]): Script {
  const course = courseOf(ends)
  const [x, y] = ends[0]
  return {
    start: { x: x + 60 * Math.sin((course * Math.PI) / 180), y: y + 60 * Math.cos((course * Math.PI) / 180), course },
    legs: [steady('stand', 6, LU), speedTo('roll', 145, 3, from15(R, LU)), liftOff],
  }
}

const sfo = laidOut(SFO, '01R')
const lax = laidOut(LAX, '07L')
const realEnds = [
  ...flyOn(sfo.runways, [{ plan: 'departure', script: departureFrom(sfo.endsOf('01R')) }]).map((row) => ({
    ...row,
    end: '01R',
    names: ['Rolling 01R', 'Climbing 01R'],
  })),
  ...flyOn(lax.runways, [{ plan: 'departure', script: departureFrom(lax.endsOf('25R')) }]).map((row) => ({
    ...row,
    end: '25R',
    names: ['Rolling 25R', 'Climbing 25R'],
  })),
  ...flyOn(sfo.runways, [
    {
      plan: 'arrival',
      script: approach(135, [speedTo('slow', 20, 3, RO)], sfo.endsOf('19L')[0], courseOf(sfo.endsOf('19L'))),
    },
  ]).map((row) => ({ ...row, end: '19L', names: ['Roll Out 19L'] })),
]

it.each(realEnds)('San Francisco and Los Angeles ends: $end keeps its name, $name', ({ ticks, names }) => {
  expect(namesOf(from(ticks, names[0].startsWith(RO) ? RO : R)), story(ticks)).toEqual(names)
})

/** The stabilizer alone, fed raw phases a second apart for a source with no stay labels, as VATSIM is */
function stabilized(callsign: string, steps: Array<[FlightPhase, runway: string | null, kts: number, seconds: number]>) {
  const context = contextOf([RUNWAY_09_27])
  let displayTime = 0
  let phase: FlightPhase = 'unknown'
  for (const [raw, runway, kts, seconds] of steps) {
    for (let i = 0; i < seconds; i++) {
      displayTime += 1000
      const aircraft = {
        callsign,
        displayTime,
        interpolatedGroundspeed: kts,
        reportedAltitude: 3,
        interpolatedAltitude: 3,
        verticalRate: 0,
        acceleration: 0,
        arrival: raw === 'departure_roll' ? null : 'KOAK',
        departure: raw === 'departure_roll' ? 'KOAK' : null,
      } as InterpolatedAircraftState
      const runwaySurface = raw === 'short_final' || runway === null ? null : { aligned: true, onGround: true }
      const result = { phase: raw, runway, runwayDistance: null, runwaySurface }
      phase = stabilizePhase(callsign, result, aircraft, context, undefined, null)
    }
  }
  return [phase, shownRunway(callsign)]
}

it('a rollout after a takeoff that followed a landing names the end the takeoff ran from', () => {
  const landed: Parameters<typeof stabilized>[1] = [
    ['short_final', '09', 125, 12],
    ['landing_roll', '09', 60, 10],
  ]
  expect(stabilized('LAND1', landed)).toEqual(['landing_roll', '09'])
  expect(stabilized('TOFF1', [...landed, ['departure_roll', '27', 110, 15]])).toEqual(['departure_roll', '27'])
  expect(stabilized('REJ1', [...landed, ['departure_roll', '27', 110, 15], ['landing_roll', '27', 45, 15]])).toEqual([
    'landing_roll',
    '27',
  ])
})

it('a roll too slow to be a takeoff leaves the end landed on', () => {
  expect(
    stabilized('BACK1', [
      ['short_final', '09', 125, 12],
      ['landing_roll', '09', 60, 10],
      ['departure_roll', '27', 30, 15],
      ['landing_roll', '27', 12, 15],
    ]),
  ).toEqual(['landing_roll', '09'])
})
