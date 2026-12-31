// @vitest-environment node
/**
 * The pushback tug's rule: whether an aircraft is or was being pushed back at an instant, and which phase its tug is
 * in then, from the aircraft's stored samples alone.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { aircraftDimensionsService } from '@/services/AircraftDimensionsService'
import type { AircraftDataSource, AircraftObservation } from '@/types/aircraft-timeline'
import { findPush, phaseOf, type TugFacts, tugKindFor, tugStateAt } from '@/utils/aircraft/pushbackTug'
import { departureFlight } from './sim'

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const LAT = 37.72
const LON = -122.22
const M_PER_DEG_LAT = 111320
const M_PER_DEG_LON = 111320 * Math.cos((LAT * Math.PI) / 180)
const FACTS: TugFacts = { isOnRunwayAt: () => false, droppedAt: null }

const at = (s: number) => T0 + s * 1000

/** A sample at local metres east (x) and north (y), s seconds after T0 */
function sample(s: number, x: number, y: number, heading = 0, extra: Partial<AircraftObservation> = {}): AircraftObservation {
  return {
    latitude: LAT + y / M_PER_DEG_LAT,
    longitude: LON + x / M_PER_DEG_LON,
    altitude: 3,
    heading,
    groundspeed: 0,
    groundTrack: null,
    headingIsTrue: true,
    onGround: true,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt: at(s),
    receivedAt: at(s),
    source: 'vnas',
    displayDelay: 1000,
    ...extra,
  }
}

/** A stretch of movement: metres per second along the nose (negative is backward) and a turn rate, until a time */
interface Leg {
  until: number
  mps?: number
  turn?: number
}

interface PathOptions {
  every?: number
  heading?: number
  source?: AircraftDataSource
  extra?: Partial<AircraftObservation>
}

/** Samples from time 0 over the legs, one each `every` seconds */
function path(legs: Leg[], { every = 1, heading = 0, source = 'vnas', extra = {} }: PathOptions = {}) {
  let [x, y, h, t] = [0, 0, heading, 0]
  const out = [sample(0, x, y, h, { source, ...extra })]
  for (const { until, mps = 0, turn = 0 } of legs) {
    while (t < until) {
      t += every
      h = (h + turn * every + 360) % 360
      x += mps * every * Math.sin((h * Math.PI) / 180)
      y += mps * every * Math.cos((h * Math.PI) / 180)
      out.push(sample(t, x, y, h, { source, ...extra }))
    }
  }
  return out
}

const stateAt = (samples: AircraftObservation[], s: number, facts: TugFacts = FACTS) => tugStateAt(samples, at(s), facts)

/** Whether any instant of the list's push gets a tug */
const hasPush = (samples: AircraftObservation[], facts: TugFacts = FACTS) =>
  findPush(samples, samples[samples.length - 1].observedAt, facts) !== null

/** Stands 10 s, is pushed back at 1.39 m/s until 20 s, then stands */
const PUSH: Leg[] = [{ until: 10 }, { until: 20, mps: -1.39 }]
const pushThenStand = (standUntil = 100) => path([...PUSH, { until: standUntil }])

describe('the phases of a tug', () => {
  const samples = pushThenStand()

  it('has no tug before the sample that shows the push is within the look ahead', () => {
    expect(stateAt(samples, 9.4)).toBeNull()
    expect(stateAt(samples, 9.5)).toMatchObject({ phase: 'appearing', secondsIn: 0, opacity: 0, pushStartedAt: at(9.5) })
  })

  it.each([
    [10, 'appearing', 0.5, 0.5],
    [10.5, 'hitched', 0, 1],
    [30, 'hitched', 19.5, 1],
    [44.999, 'hitched', 34.499, 1],
    [45, 'lettingGo', 0, 1],
    [50.999, 'lettingGo', 5.999, 1],
    [51, 'leaving', 0, 1],
    [69.5, 'leaving', 18.5, 1],
    [70.25, 'leaving', 19.25, 0.5],
  ])('at %s s is %s', (s, phase, secondsIn, opacity) => {
    const state = stateAt(samples, s)
    expect(state?.phase).toBe(phase)
    expect(state?.secondsIn).toBeCloseTo(secondsIn, 3)
    expect(state?.opacity).toBeCloseTo(opacity, 3)
  })

  it('is gone once it has left', () => {
    expect(stateAt(samples, 71)).toBeNull()
    expect(stateAt(samples, 100)).toBeNull()
  })

  it('says when the aircraft stopped once the push has ended, and where it came from', () => {
    expect(stateAt(samples, 30)).toMatchObject({ stoppedAt: null, source: 'vnas', side: 'right' })
    expect(stateAt(samples, 47)).toMatchObject({ stoppedAt: at(20) })
  })

  it('follows the clock when first asked late, as after leaving the view', () => {
    expect(stateAt(samples, 55)).toMatchObject({ phase: 'leaving', secondsIn: 4 })
  })
})

describe('how far a push must go', () => {
  it.each([
    [0.95, false],
    [1.05, true],
  ])('vNAS %s m back gives a tug: %s', (metres, found) => {
    expect(hasPush(path([{ until: 10 }, { until: 11, mps: -metres }, { until: 30 }]))).toBe(found)
  })

  it.each([
    [2, false],
    [3, true],
  ])('vNAS adds up short steps: %s of 0.35 m gives a tug: %s', (steps, found) => {
    expect(hasPush(path([{ until: 10 }, { until: 10 + steps, mps: -0.35 }, { until: 30 }]))).toBe(found)
  })

  it.each([
    [3.3, false],
    [3.4, true],
  ])('RealTraffic three steps of %s m back give a tug: %s', (metres, found) => {
    const legs = [{ until: 9 }, { until: 18, mps: -metres / 3 }, { until: 45 }]
    expect(hasPush(path(legs, { every: 3, source: 'realtraffic' }))).toBe(found)
  })

  it('RealTraffic needs three backward steps in a row', () => {
    const two = [{ until: 9 }, { until: 15, mps: -2 }, { until: 30 }]
    const broken = [{ until: 6, mps: -1 }, { until: 9 }, { until: 15, mps: -1 }, { until: 30 }]
    expect(hasPush(path(two, { every: 3, source: 'realtraffic' }))).toBe(false)
    expect(hasPush(path(broken, { every: 3, source: 'realtraffic' }))).toBe(false)
  })

  it('counts a step of 10 s and not one of 11 s', () => {
    expect(hasPush([sample(0, 0, 0), sample(10, 0, -5)])).toBe(true)
    expect(hasPush([sample(0, 0, 0), sample(11, 0, -5)])).toBe(false)
  })

  it.each([
    [0.45, false],
    [0.55, true],
    [7.9, true],
    [8.1, false],
  ])('a step back at %s kt is a push: %s', (kts, found) => {
    expect(hasPush(path([{ until: 8, mps: -kts * 0.514444 }]))).toBe(found)
  })

  it('needs no stand before it', () => {
    expect(hasPush(path([{ until: 5, mps: -1.39 }]))).toBe(true)
  })
})

describe('what is not a push', () => {
  it('a stopped aircraft whose heading jitters', () => {
    expect(hasPush(Array.from({ length: 60 }, (_, s) => sample(s, 0, 0, s % 2 ? 30 : 330)))).toBe(false)
  })

  it('a pull forward or a taxi', () => {
    expect(hasPush(path([{ until: 10 }, { until: 30, mps: 1.5 }, { until: 60, mps: 7 }]))).toBe(false)
  })

  it('backing up on a runway', () => {
    expect(hasPush(pushThenStand(), { ...FACTS, isOnRunwayAt: () => true })).toBe(false)
  })

  it('an aircraft not in ground contact', () => {
    expect(hasPush(path(PUSH, { extra: { onGround: false } }))).toBe(false)
    expect(hasPush(path(PUSH, { extra: { onGround: null } }))).toBe(true)
  })

  it('RealTraffic with a heading taken from its track', () => {
    const legs = [{ until: 30, mps: -1.5 }]
    expect(hasPush(path(legs, { every: 3, source: 'realtraffic', extra: { headingIsTrue: false } }))).toBe(false)
    const asTrack = path(legs, { every: 3, source: 'realtraffic' }).map((o) => ({ ...o, heading: 180 }))
    expect(hasPush(asTrack)).toBe(false)
  })

  it('a jump back when the feed changes', () => {
    const vatsim = [sample(0, 0, 0), sample(1, 0, -20, 0, { source: 'vatsim' }), sample(2, 0, 0)]
    const twoFeeds = Array.from({ length: 40 }, (_, s) =>
      sample(s, 0, s % 2 ? -20 : 0, 0, { source: s % 2 ? 'realtraffic' : 'vnas' }),
    )
    expect(hasPush(vatsim)).toBe(false)
    expect(hasPush(twoFeeds)).toBe(false)
  })

  it('skips the other sources between two samples of one', () => {
    const vatsim = sample(10.5, 0, 50, 0, { source: 'vatsim' })
    const samples = [sample(10, 0, 0), vatsim, sample(11, 0, -1.39)]
    expect(hasPush(samples)).toBe(true)
  })
})

describe('when something is cut short', () => {
  it.each([
    [0.95, 1],
    [1.05, 0],
  ])('a move of %s m forward leaves opacity %s after 0.5 s', (metres, opacity) => {
    const samples = path([...PUSH, { until: 30 }, { until: 31, mps: metres }, { until: 80 }])
    expect(stateAt(samples, 31.5)?.opacity ?? 0).toBe(opacity)
  })

  it.each([
    [30, 'hitched'],
    [47, 'lettingGo'],
    [55, 'leaving'],
  ])('fades in 0.5 s when the aircraft moves off at %s s, while %s', (s, phase) => {
    const samples = path([...PUSH, { until: s }, { until: s + 10, mps: 1.2 }])
    expect(stateAt(samples, s + 1.25)).toMatchObject({ phase, opacity: 0.5, stoppedAt: at(20) })
    expect(stateAt(samples, s + 1.5)).toBeNull()
  })

  it.each([
    [24, 'hitched', at(9.5)],
    [26, 'appearing', at(46)],
  ])('after a pause of %s s the push is %s', (pause, phase, startedAt) => {
    const resume = 20 + pause
    const samples = path([...PUSH, { until: resume }, { until: resume + 10, mps: -1.39 }])
    expect(stateAt(samples, resume + 0.5)).toMatchObject({ phase, pushStartedAt: startedAt })
  })

  it.each([
    [47, 'lettingGo'],
    [60, 'leaving'],
  ])('a second push at %s s fades the %s tug and then shows a new one', (s, phase) => {
    const samples = path([...PUSH, { until: s }, { until: s + 10, mps: -1.39 }])
    expect(stateAt(samples, s - 0.25)).toMatchObject({ phase, opacity: 0.5, pushStartedAt: at(9.5) })
    expect(stateAt(samples, s)).toMatchObject({ phase: 'appearing', secondsIn: 0, pushStartedAt: at(s) })
    expect(stateAt(samples, s + 2)).toMatchObject({ phase: 'hitched' })
  })

  it('a second push after the first tug has gone starts at once', () => {
    const samples = path([...PUSH, { until: 90 }, { until: 100, mps: -1.39 }])
    expect(stateAt(samples, 89.5)).toMatchObject({ phase: 'appearing', secondsIn: 0, pushStartedAt: at(89.5) })
  })

  it('stands with an aircraft whose samples stop, then leaves', () => {
    const samples = path(PUSH)
    expect(stateAt(samples, 44)).toMatchObject({ phase: 'hitched' })
    expect(stateAt(samples, 46)).toMatchObject({ phase: 'lettingGo' })
  })

  const ended = (atS: number, gone: boolean) => {
    const samples = path(PUSH)
    samples[samples.length - 1].sourceEnd = { at: at(atS), gone }
    return samples
  }

  it.each([30, 55])('goes at once with an aircraft removed at %s s', (s) => {
    expect(stateAt(ended(s, true), s - 0.1)).not.toBeNull()
    expect(stateAt(ended(s, true), s)).toBeNull()
  })

  it('fades a hitched tug in 1 s when a recording drops the source', () => {
    expect(stateAt(ended(30, false), 30.5)).toMatchObject({ phase: 'hitched', opacity: 0.5 })
    expect(stateAt(ended(30, false), 31)).toBeNull()
  })

  it('lets a leaving tug go on when a recording drops the source', () => {
    expect(stateAt(ended(55, false), 57)).toMatchObject({ phase: 'leaving', opacity: 1 })
  })

  it('takes no step across the end of a run', () => {
    const samples = [sample(0, 0, 0, 0, { sourceEnd: { at: at(0), gone: true } }), sample(5, 0, -20)]
    expect(hasPush(samples)).toBe(false)
  })

  const droppedAt = (s: number): TugFacts => ({ ...FACTS, droppedAt: at(s) })

  it('lets a leaving tug go on when the feed is dropped in live', () => {
    expect(stateAt(path(PUSH), 55, droppedAt(55))).toMatchObject({ phase: 'leaving', opacity: 1 })
  })

  it('fades a hitched tug from the instant the feed is dropped in live', () => {
    for (const s of [20.5, 25, 30]) expect(stateAt(path(PUSH), s, droppedAt(30))).toMatchObject({ phase: 'hitched', opacity: 1 })
    expect(stateAt(path(PUSH), 30.5, droppedAt(30))).toMatchObject({ phase: 'hitched', opacity: 0.5 })
    expect(stateAt(path(PUSH), 31, droppedAt(30))).toBeNull()
  })

  it('changes nothing before the drop of a RealTraffic push', () => {
    const samples = path([{ until: 60, mps: -1.39 }], { every: 3, source: 'realtraffic' })
    const instants = Array.from({ length: 121 }, (_, i) => i / 2)
    const whole = instants.map((s) => stateAt(samples, s))
    expect(instants.map((s) => stateAt(samples, s, droppedAt(60)))).toEqual(whole)
    expect(whole.some((state) => state !== null)).toBe(true)
  })

  it('takes a late copy of a vNAS sample for no step', () => {
    const samples = path([{ until: 20, mps: -1.39 }])
    const copy = { ...samples[9], observedAt: at(10.3), receivedAt: at(10.3) }
    const withCopy = [...samples.slice(0, 11), copy, ...samples.slice(11)]
    for (let s = 2; s <= 40; s++) {
      expect(stateAt(withCopy, s)).toMatchObject({ phase: 'hitched', opacity: 1, pushStartedAt: at(-0.5) })
    }
  })

  it('leaves the stop rule to a run end that does not say when the drop came', () => {
    const vatsim = [30, 45].map((s) => sample(s, 0, -13.9, 0, { source: 'vatsim' }))
    const samples = [...ended(20, false), ...vatsim]
    expect(stateAt(samples, 40)).toMatchObject({ phase: 'hitched', opacity: 1 })
    expect(stateAt(samples, 55)).toMatchObject({ phase: 'leaving', opacity: 1 })
  })

  it('counts a step over pushback speed for nothing', () => {
    expect(hasPush([sample(0, 0, 0), sample(1, 0, -5), sample(2, 0, -5.3), sample(10, 0, -5.3)])).toBe(false)
  })

  /** A metre as the rule measures it, in the metres this file builds positions from */
  const MEASURED_M = M_PER_DEG_LAT / ((Math.PI / 180) * 6371000)

  /** The push, and then one sample at 31 s that far along a bearing from where the aircraft stands */
  const movedAfterPush = (metres: number, bearing: number) => {
    const samples = pushThenStand(30)
    const end = samples[samples.length - 1]
    const rad = (bearing * Math.PI) / 180
    const next = { ...end, observedAt: at(31), receivedAt: at(31) }
    next.latitude += (metres * Math.cos(rad)) / M_PER_DEG_LAT
    next.longitude += (metres * Math.sin(rad)) / M_PER_DEG_LON
    return [...samples, next]
  }

  it.each([
    ['a jump of 4.5 m back in 1 s', 4.5, 180, 1],
    ['1.1 m along a track 88 degrees off the heading', 1.1, 88, 1],
    ['1 m straight forward', MEASURED_M * 1.0001, 0, 0],
  ])('after %s the tug has the right opacity', (_name, metres, bearing, opacity) => {
    expect(stateAt(movedAfterPush(metres, bearing), 32)?.opacity ?? 0).toBe(opacity)
  })

  it('fades a tug the push is over for when the other source sees the aircraft taxi off', () => {
    const taxi = [
      [47, -13.9],
      [50, -12.7],
      [53, -8],
    ].map(([s, y]) => sample(s, 0, y, 0, { source: 'realtraffic' }))
    const samples = [...path(PUSH), ...taxi]
    expect(stateAt(samples, 49.9)).toMatchObject({ phase: 'lettingGo', opacity: 1 })
    expect(stateAt(samples, 50.25)).toMatchObject({ phase: 'lettingGo', opacity: 0.5 })
    expect(stateAt(samples, 50.5)).toBeNull()
  })

  it('carries on a push that goes on while its tug is still hitched', () => {
    const samples = path([...PUSH, { until: 45 }, { until: 46, mps: -1.39 }])
    for (let s = 11; s <= 60; s += 0.5) {
      expect(stateAt(samples, s)).toMatchObject({ phase: 'hitched', pushStartedAt: at(9.5) })
    }
  })
})

describe('the side a push came from', () => {
  it.each([
    [3, 'left'],
    [-3, 'right'],
  ])('after a curve of 90 degrees turning %s degrees a second is %s', (turn, side) => {
    const samples = path([{ until: 10 }, { until: 30, mps: -1.39 }, { until: 60, mps: -1.39, turn }])
    expect(stateAt(samples, 70)?.side).toBe(side)
  })

  it.each([
    [4.9, 'right'],
    [5.3, 'left'],
    [-5.3, 'right'],
  ])('with the aircraft ending %s m to the east of a straight line is %s', (east, side) => {
    const samples = Array.from({ length: 41 }, (_, s) => sample(s, (east * s) / 40, -s))
    expect(stateAt(samples, 50)?.side).toBe(side)
  })

  it('is read through north', () => {
    const samples = path([{ until: 30, mps: -1.39 }]).map((o, i) => ({ ...o, heading: i % 2 ? 359.5 : 0.5 }))
    expect(stateAt(samples, 30)).toMatchObject({ phase: 'hitched', side: 'right' })
  })
})

/** The sim's A320 departure as vNAS samples, one a second */
function departure(): AircraftObservation[] {
  const truth = departureFlight().samples.filter((t) => Number.isInteger(t.t) && t.t <= 100)
  return truth.map((t) => sample(t.t, t.x, t.y, t.heading))
}

describe('the A320 of the motion suite', () => {
  const samples = departure()

  it('is hitched through its curved push, and the stand is to its left', () => {
    for (let s = 5; s <= 55; s++) expect(stateAt(samples, s)).toMatchObject({ phase: 'hitched' })
    expect(stateAt(samples, 55)?.side).toBe('left')
  })

  it('loses its tug as it taxies off', () => {
    expect(stateAt(samples, 75)).toBeNull()
  })
})

/** Mulberry32, a small seeded generator of numbers in [0, 1) */
function random(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The samples with 5 cm of position noise (standard deviation) */
function noisy(samples: AircraftObservation[], next: () => number): AircraftObservation[] {
  const gauss = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next()) * 0.05
  return samples.map((o) => ({
    ...o,
    latitude: o.latitude + gauss() / M_PER_DEG_LAT,
    longitude: o.longitude + gauss() / M_PER_DEG_LON,
  }))
}

function randomPush(seed: number): AircraftObservation[] {
  const next = random(seed)
  const legs: Leg[] = []
  let until = 0
  for (let i = 0; i < 6; i++) {
    until += 3 + Math.floor(next() * 35)
    // The first leg is backward, so every seed has a push
    const mps = i === 0 ? -1.4 : [0, -1.4, -1.4, 1.2][Math.floor(next() * 4)]
    legs.push({ until, mps, turn: mps === 0 ? 0 : next() * 6 - 3 })
  }
  return noisy(path(legs, { heading: next() * 360 }), next)
}

/**
 * A random push with a leg over pushback speed, a RealTraffic sample every third second and late copies of vNAS samples
 */
function mixed(seed: number): AircraftObservation[] {
  const next = random(seed)
  const vnas = randomPush(seed)
  const last = vnas[vnas.length - 1]
  const jumped = vnas.map((o, i) => (i > 0 && next() < 0.03 ? { ...o, latitude: o.latitude + 8 / M_PER_DEG_LAT } : o))
  const others = vnas
    .filter((_, i) => i % 3 === 0 && i > 0)
    .map((o) => ({ ...o, source: 'realtraffic' as const, observedAt: o.observedAt + 100 }))
  const copies = jumped
    .filter((o, i) => i > 2 && o !== last && next() < 0.1)
    .map((o) => ({ ...o, observedAt: o.observedAt + 1300, receivedAt: o.observedAt + 1300 }))
  return [...jumped, ...others, ...copies].sort((a, b) => a.observedAt - b.observedAt)
}

describe('no memory', () => {
  it.each([1, 2, 3, 4, 5, 6])('gives the same state however an instant is reached (seed %s)', (seed) => {
    const samples = randomPush(seed)
    const end = samples.length + 60
    const instants = Array.from({ length: end * 2 }, (_, i) => i / 2)
    const forwards = instants.map((s) => stateAt(samples, s))
    const backwards = [...instants].reverse().map((s) => stateAt(samples, s))
    const alone = instants.map((s) => stateAt(samples.filter((o) => o.observedAt <= at(s) + 1500), s))
    const kept = instants.map((s) => phaseOf(findPush(samples, at(s) + 1500, FACTS), at(s)))
    expect(backwards.reverse()).toEqual(forwards)
    expect(alone).toEqual(forwards)
    expect(kept).toEqual(forwards)
    expect(forwards.some((state) => state !== null)).toBe(true)
  })

  it.each([11, 12, 13, 14, 15, 16])('holds with copies, a second source and jumps mixed in (seed %s)', (seed) => {
    const samples = mixed(seed)
    const instants = Array.from({ length: (samples[samples.length - 1].observedAt - T0) / 500 + 120 }, (_, i) => i / 2)
    const forwards = instants.map((s) => stateAt(samples, s))
    const alone = instants.map((s) => stateAt(samples.filter((o) => o.observedAt <= at(s) + 1500), s))
    expect(alone).toEqual(forwards)
    const drop = Math.floor(random(seed + 100)() * instants.length) / 2
    const before = instants.filter((s) => s < drop)
    expect(before.map((s) => stateAt(samples, s, { ...FACTS, droppedAt: at(drop) }))).toEqual(forwards.slice(0, before.length))
    expect(forwards.some((state) => state !== null)).toBe(true)
  })

  it('gives a parked aircraft with 5 cm of noise no tug in an hour', () => {
    const parked = Array.from({ length: 3600 }, (_, s) => sample(s, 0, 0))
    expect(hasPush(noisy(parked, random(7)))).toBe(false)
  })
})

describe('which tug', () => {
  beforeAll(async () => {
    const json = readFileSync(resolve(__dirname, '../../src/renderer/public/aircraft-dimensions.json'), 'utf8')
    vi.stubGlobal('fetch', async () => new Response(json))
    await aircraftDimensionsService.load()
    vi.unstubAllGlobals()
  })

  it.each([
    ['C680', null],
    ['SF34', 'towBar'],
    ['B738', 'towBar'],
    ['B752', 'towBar'],
    ['B77W', 'towbarless'],
    ['A388', 'towbarless'],
    ['R44', null],
    ['H47', null],
    ['DC3', null],
    ['c47', null],
    ['DC3T', null],
    ['DC3S', null],
    ['ZZZZ', null],
    [null, null],
  ])('for %s is %s', (type, kind) => {
    expect(tugKindFor(type)).toBe(kind)
  })
})
