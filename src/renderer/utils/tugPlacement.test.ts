/**
 * Where the pushback tug stands and points and how its parts are posed, at one drawn instant: on the nose wheel's path
 * while hitched, and driving off afterwards.
 */
import { describe, expect, it } from 'vitest'
import type { AircraftObservation } from '@/types/aircraft-timeline'
import {
  findPush,
  type Push,
  phaseOf,
  pushShownAt,
  type TugKind,
  type TugPhase,
  type TugSide,
  type TugState,
} from '@/utils/aircraft/pushbackTug'
import {
  placeTug,
  type TugNose,
  type TugPlacement,
  type TugPoint,
  type TugPose,
  type TugWay,
  tugWay,
} from '@/utils/tugPlacement'

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const LAT = 37.72
const LON = -122.22
const M_PER_DEG_LAT = 111320
const M_PER_DEG_LON = 111320 * Math.cos((LAT * Math.PI) / 180)
const RAD = Math.PI / 180
const NOSE: TugNose = { aheadM: 15.6, rightM: 0, tipAheadM: 4.1, rule: 1 }
const SPEED = 1.39

const at = (s: number) => T0 + s * 1000

/** A sample at local metres east (x) and north (y), s seconds after T0 */
function sample(
  s: number,
  x: number,
  y: number,
  heading: number,
  extra: Partial<AircraftObservation> = {},
): AircraftObservation {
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

/** Samples from time 0 over the legs, one each `every` seconds */
function path(legs: Leg[], { every = 1, heading = 0, extra = {} as Partial<AircraftObservation> } = {}) {
  let [x, y, h, t] = [0, 0, heading, 0]
  const out = [sample(0, x, y, h, extra)]
  for (const { until, mps = 0, turn = 0 } of legs) {
    while (t < until - 1e-9) {
      t += every
      h = (h + turn * every + 360) % 360
      x += mps * every * Math.sin(h * RAD)
      y += mps * every * Math.cos(h * RAD)
      out.push(sample(t, x, y, h, extra))
    }
  }
  return out
}

const signed = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180

/** The aircraft as the samples of its source draw it at s */
function poseAt(samples: AircraftObservation[], s: number): TugPose {
  const own = samples.filter((p) => p.source === samples[0].source)
  const next = own.findIndex((p) => p.observedAt >= at(s))
  const to = own[next < 0 ? own.length - 1 : next]
  const from = own[Math.max(0, (next < 0 ? own.length : next) - 1)]
  const span = to.observedAt - from.observedAt
  const u = span > 0 ? Math.min(1, Math.max(0, (at(s) - from.observedAt) / span)) : 1
  return {
    latitude: from.latitude + (to.latitude - from.latitude) * u,
    longitude: from.longitude + (to.longitude - from.longitude) * u,
    heading: (from.heading + signed(to.heading - from.heading) * u + 360) % 360,
  }
}

interface Shot {
  samples: AircraftObservation[]
  s: number
  kind?: TugKind
  phase?: TugPhase
  secondsIn?: number
  side?: TugSide
  opacity?: number
  /** When the aircraft last moved backward, in seconds; its last sample's time when left out */
  end?: number
  nose?: TugNose
}

function place(shot: Shot): TugPlacement {
  const {
    samples,
    s,
    kind = 'towbarless',
    phase = 'hitched',
    secondsIn = 0,
    side = 'right',
    opacity = 1,
    end,
    nose = NOSE,
  } = shot
  const own = samples.filter((p) => p.source === 'vnas')
  const lastBackwardAt = end === undefined ? own[own.length - 1].observedAt : at(end)
  const state: TugState = { phase, secondsIn, opacity, side, source: 'vnas', pushStartedAt: T0, stoppedAt: null }
  const push: Push = {
    source: 'vnas',
    startedAt: T0,
    lastBackwardAt,
    origin: own[0],
    side,
    movedOffAt: null,
    cut: null,
    replaced: null,
  }
  const pose = poseAt(samples, Math.min(s, (lastBackwardAt - T0) / 1000))
  const result = placeTug({ kind, state, way: tugWay(push, samples, nose, null), pose, time: at(s) })
  expectFinite(result)
  return result
}

function expectFinite(result: TugPlacement) {
  const numbers = Object.values(result).flatMap((v) => (v !== null && typeof v === 'object' ? Object.values(v) : [v]))
  for (const value of numbers) if (value !== null) expect(Number.isFinite(value)).toBe(true)
}

/** The angle of the low tug against the aircraft's heading */
const angleAt = (samples: AircraftObservation[], s: number, shot: Partial<Shot> = {}) =>
  signed(place({ samples, s, ...shot }).tugHeading - poseAt(samples, s).heading)

/** A point as metres ahead of and to the right of the pose's reference point */
function inAircraftFrame({ eastM, northM }: TugPoint, heading: number) {
  const [sin, cos] = [Math.sin(heading * RAD), Math.cos(heading * RAD)]
  return { aheadM: eastM * sin + northM * cos, rightM: eastM * cos - northM * sin }
}

const straight = path([{ until: 20, mps: -SPEED }])
const turning = (turn: number, options = {}) => path([{ until: 30, mps: -SPEED, turn }], options)

describe('the nose wheel path', () => {
  it('points straight ahead of the nose when pushed straight', () => {
    const tug = place({ samples: straight, s: 10 })
    expect(signed(tug.tugHeading)).toBeCloseTo(0, 6)
    expect(tug.origin.eastM).toBeCloseTo(0, 6)
    expect(tug.origin.northM).toBeCloseTo(NOSE.aheadM, 6)
  })

  it('is 25 to 35 degrees off in a turn of 3 degrees a second, mirrored each way', () => {
    const right = angleAt(turning(3), 15)
    const left = angleAt(turning(-3), 15)
    expect(right).toBeLessThan(-25)
    expect(right).toBeGreaterThan(-35)
    expect(left).toBeCloseTo(-right, 6)
  })

  it('never passes 60 degrees when the aircraft turns nearly on the spot', () => {
    const spot = path([{ until: 20, mps: -0.3, turn: 20 }])
    for (let s = 0; s <= 20; s += 0.1) expect(Math.abs(angleAt(spot, s))).toBeLessThanOrEqual(60 + 1e-9)
    expect(Math.abs(angleAt(spot, 10))).toBeCloseTo(60, 6)
  })

  it('blends from 0 over the first metre', () => {
    const samples = path([{ until: 10, mps: -0.5, turn: 3 }])
    expect(angleAt(samples, 0)).toBeCloseTo(0, 6)
    const share = angleAt(samples, 0.5) / angleAt(samples, 1.2)
    expect(share).toBeGreaterThan(0.4)
    expect(share).toBeLessThan(0.55)
  })

  it('holds the angle through a pause of 10 s and does not jump when the push goes on', () => {
    const samples = path([{ until: 8, mps: -SPEED, turn: 3 }, { until: 18 }, { until: 28, mps: -SPEED, turn: 3 }])
    expect(angleAt(samples, 12)).toBeCloseTo(angleAt(samples, 17), 6)
    for (let s = 7; s < 22; s += 0.05) {
      const before = place({ samples, s }).tugHeading
      expect(Math.abs(signed(place({ samples, s: s + 0.05 }).tugHeading - before))).toBeLessThan(3)
    }
  })

  it('works from samples 2.5 s apart', () => {
    const samples = turning(3, { every: 2.5 })
    expect(angleAt(samples, 16)).toBeLessThan(-20)
    expect(angleAt(samples, 16)).toBeGreaterThan(-40)
  })

  it('points straight with only one sample of the source', () => {
    expect(angleAt([sample(0, 0, 0, 90)], 5, { end: 0 })).toBeCloseTo(0, 6)
  })

  it('leaves out samples of another source', () => {
    const samples = turning(3)
    const other = samples.flatMap((p, i) => [p, sample(i + 0.5, 300, -200, 170, { source: 'vatsim' })])
    for (const s of [0.7, 5, 12.3]) expect(place({ samples: other, s })).toEqual(place({ samples, s }))
  })

  it('is the same for a heading across north as anywhere else', () => {
    const north = path([{ until: 20, mps: -SPEED, turn: 0.5 }], { heading: 355 })
    const east = path([{ until: 20, mps: -SPEED, turn: 0.5 }], { heading: 85 })
    for (let s = 0; s <= 20; s += 0.5) expect(angleAt(north, s)).toBeCloseTo(angleAt(east, s), 3)
  })

  it('holds the last known angle when the samples end in mid-push', () => {
    const samples = path([{ until: 10, mps: -SPEED, turn: 3 }])
    expect(angleAt(samples, 12, { end: 20 })).toBeCloseTo(angleAt(samples, 20, { end: 20 }), 9)
    expect(Math.abs(angleAt(samples, 20, { end: 20 }) - angleAt(samples, 10, { end: 20 }))).toBeLessThan(3)
  })
})

describe('hitched', () => {
  it('stands the tow-bar tug north of the nose, pointing north, clear of the tip, when pushed south', () => {
    const tug = place({ samples: straight, s: 10, kind: 'towBar' })
    expect(signed(tug.tugHeading)).toBeCloseTo(0, 6)
    expect(signed(tug.barHeading ?? Number.NaN)).toBeCloseTo(0, 6)
    expect(tug.barLengthM).toBeCloseTo(NOSE.tipAheadM + 0.4, 9)
    expect(tug.origin.northM).toBeCloseTo(NOSE.aheadM, 6)
    expect(tug.pin.northM - (NOSE.aheadM + NOSE.tipAheadM)).toBeGreaterThanOrEqual(0.4 - 1e-9)
    expect(tug.pin.eastM).toBeCloseTo(0, 6)
    expect(tug.gateOpenDeg).toBe(0)
  })

  it('holds the bar between 2.6 and 6.3 m', () => {
    const lengthFor = (tipAheadM: number) =>
      place({ samples: straight, s: 10, kind: 'towBar', nose: { ...NOSE, tipAheadM } }).barLengthM
    expect(lengthFor(1)).toBe(2.6)
    expect(lengthFor(8)).toBe(6.3)
  })

  it('has no bar and closed gates on the low tug', () => {
    const tug = place({ samples: straight, s: 10 })
    expect(tug).toMatchObject({ barHeading: null, barLengthM: null, gateOpenDeg: 0 })
    expect(tug.pin).toEqual(tug.origin)
  })

  it('bends bar and tug to the same side in a turn, mirrored each way', () => {
    const shot = (turn: number) => {
      const samples = turning(turn)
      const tug = place({ samples, s: 15, kind: 'towBar' })
      const { heading } = poseAt(samples, 15)
      const bar = signed((tug.barHeading ?? Number.NaN) - heading)
      return { bar, tug: signed(tug.tugHeading - heading), pin: inAircraftFrame(tug.pin, heading) }
    }
    const [right, left] = [shot(3), shot(-3)]
    expect(right.bar).toBeLessThan(-25)
    expect(right.tug).toBeLessThan(right.bar - 3)
    expect(right.pin.rightM).toBeLessThan(0)
    expect(left.bar).toBeCloseTo(-right.bar, 6)
    expect(left.tug).toBeCloseTo(-right.tug, 6)
    expect(left.pin.rightM).toBeCloseTo(-right.pin.rightM, 3)
    expect(left.pin.aheadM).toBeCloseTo(right.pin.aheadM, 3)
  })

  it('never passes 60 degrees with the tow-bar tug on the spot', () => {
    const spot = path([{ until: 20, mps: -0.3, turn: 20 }])
    for (let s = 0; s <= 20; s += 0.5) {
      const tug = place({ samples: spot, s, kind: 'towBar' })
      const { heading } = poseAt(spot, s)
      expect(Math.abs(signed(tug.tugHeading - heading))).toBeLessThanOrEqual(60 + 1e-9)
    }
  })

  /** A heading this wild, 60 degrees a second, is no push's: it takes one for the chain or the pin to travel straight back */
  const wild = path([
    { until: 4, mps: -0.3, turn: 60 },
    { until: 7, mps: -0.3, turn: -3 },
  ])
  /** The largest step of an angle of the tow-bar tug between instants 50 ms apart, over the wild flight */
  const largestStep = (angle: (tug: TugPlacement, heading: number) => number) => {
    const angles = instants(2, 7, 0.05).map((s) => {
      const tug = place({ samples: wild, s, kind: 'towBar', nose: { ...NOSE, aheadM: 25 } })
      return angle(tug, poseAt(wild, s).heading)
    })
    return Math.max(...angles.slice(1).map((now, i) => Math.abs(now - angles[i])))
  }

  it('closes the tug onto its bar, with no jump across it, where the pin path points straight back', () => {
    expect(largestStep((tug) => signed(tug.tugHeading - (tug.barHeading ?? Number.NaN)))).toBeLessThan(13)
  })

  it('brings the bar round through straight, with no jump across, where the nose wheel travels straight back', () => {
    expect(largestStep((tug, heading) => signed((tug.barHeading ?? Number.NaN) - heading))).toBeLessThan(30)
  })

  it('turns the nose wheel to the bar or the low tug, grown in with the opacity', () => {
    const samples = turning(3)
    const { heading } = poseAt(samples, 15)
    const towBar = place({ samples, s: 15, kind: 'towBar' })
    const low = place({ samples, s: 15 })
    expect(towBar.noseWheelDeg).toBeCloseTo(signed((towBar.barHeading ?? Number.NaN) - heading), 9)
    expect(low.noseWheelDeg).toBeCloseTo(signed(low.tugHeading - heading), 9)
    expect(place({ samples, s: 15, opacity: 0.5, phase: 'appearing' }).noseWheelDeg).toBeCloseTo(
      low.noseWheelDeg / 2,
      9,
    )
    expect(place({ samples, s: 15, opacity: 0 }).noseWheelDeg).toBeCloseTo(0, 12)
  })

  it('rolls back by the distance pushed', () => {
    for (const kind of ['towBar', 'towbarless'] as const) {
      expect(place({ samples: straight, s: 0, kind }).rolledM).toBeCloseTo(0, 9)
      expect(place({ samples: straight, s: 10, kind }).rolledM).toBeCloseTo(-10 * SPEED, 6)
    }
  })
})

const STOP = 20

/** A placement `elapsed` seconds after a straight or turning push's tug began to let go */
function drive(elapsed: number, shot: Partial<Shot> = {}) {
  const leaving = elapsed >= 6
  const samples = shot.samples ?? straight
  return place({
    s: STOP + 25 + elapsed,
    phase: leaving ? 'leaving' : 'lettingGo',
    secondsIn: leaving ? elapsed - 6 : elapsed,
    ...shot,
    samples,
  })
}

/** The seconds after letting go at which a tug has moved a share of its first 6 m */
function secondsToShare(share: number, radiusM: number, waitS: number) {
  const speed = ((radiusM * Math.PI) / 2 + 30) / 20
  const movingS = 6 - waitS
  return waitS + movingS * share ** (6 / (speed * movingS))
}

const KINDS = [
  { kind: 'towBar', radiusM: 7.7 },
  { kind: 'towbarless', radiusM: 10.5 },
] as const

describe('driving off', () => {
  it('starts where the hitched tug stood', () => {
    const samples = turning(3)
    for (const { kind } of KINDS) {
      const hitched = place({ samples, s: 30, kind })
      const start = drive(0, { samples, kind, s: 55 })
      expect(start.pin).toEqual(hitched.pin)
      expect(start.origin.eastM).toBeCloseTo(hitched.origin.eastM, 9)
      expect(start.origin.northM).toBeCloseTo(hitched.origin.northM, 9)
      expect(start.tugHeading).toBeCloseTo(hitched.tugHeading, 9)
      expect(start.rolledM).toBeCloseTo(hitched.rolledM, 9)
    }
  })

  it.each(KINDS)('drives the $kind tug 6 m straight, turns to the stand side and goes on 30 m', ({ kind, radiusM }) => {
    const from = place({ samples: straight, s: STOP, kind }).pin
    const letGo = drive(6, { kind })
    expect(letGo.pin.northM - from.northM).toBeCloseTo(6, 9)
    expect(letGo.pin.eastM).toBeCloseTo(0, 9)
    for (const [side, sign, heading] of [
      ['right', 1, 90],
      ['left', -1, 270],
    ] as const) {
      const gone = drive(26, { kind, side })
      expect(gone.pin.northM - from.northM).toBeCloseTo(6 + radiusM, 6)
      expect(gone.pin.eastM).toBeCloseTo(sign * (radiusM + 30), 6)
      expect(gone.tugHeading).toBeCloseTo(heading, 6)
      expect(gone.rolledM - drive(0, { kind }).rolledM).toBeCloseTo(6 + (radiusM * Math.PI) / 2 + 30, 6)
    }
  })

  it.each(KINDS)('keeps the $kind tug at one speed from letting go into leaving', ({ kind }) => {
    const rolled = (elapsed: number) => drive(elapsed, { kind }).rolledM
    expect(rolled(6) - rolled(5.99)).toBeCloseTo(rolled(6.01) - rolled(6), 3)
  })

  it('opens the low tug gates in a second before it moves', () => {
    expect(drive(0).gateOpenDeg).toBe(0)
    expect(drive(0.5).gateOpenDeg).toBeCloseTo(45, 9)
    expect(drive(1).gateOpenDeg).toBeCloseTo(90, 9)
    expect(drive(1).rolledM).toBeCloseTo(drive(0).rolledM, 9)
    expect(drive(1.5).rolledM).toBeGreaterThan(drive(0).rolledM)
    expect(drive(3, { kind: 'towBar' }).gateOpenDeg).toBe(0)
  })

  it('closes the gates in a second once the nose wheel is 3 m behind, before the fade', () => {
    const clear = secondsToShare(0.5, 10.5, 1)
    expect(drive(clear).rolledM - drive(0).rolledM).toBeCloseTo(3, 6)
    expect(drive(clear).gateOpenDeg).toBeCloseTo(90, 6)
    expect(drive(clear + 0.5).gateOpenDeg).toBeCloseTo(45, 6)
    expect(drive(clear + 1).gateOpenDeg).toBeCloseTo(0, 6)
    expect(drive(24.5).gateOpenDeg).toBe(0)
  })

  it('swings the bar into line with the tug over the first 6 m', () => {
    const samples = turning(3)
    const bar = (elapsed: number) => {
      const tug = drive(elapsed, { samples, kind: 'towBar', s: 55 + elapsed, end: 30 })
      const apart = Math.hypot(tug.pin.eastM - tug.origin.eastM, tug.pin.northM - tug.origin.northM)
      expect(apart).toBeCloseTo(tug.barLengthM ?? Number.NaN, 9)
      return signed((tug.barHeading ?? Number.NaN) - tug.tugHeading)
    }
    expect(Math.abs(bar(0))).toBeGreaterThan(3)
    expect(bar(secondsToShare(0.5, 7.7, 0))).toBeCloseTo(bar(0) / 2, 6)
    expect(bar(6)).toBeCloseTo(0, 9)
  })

  it('holds the nose wheel where the push left it, and straight once the tug is gone', () => {
    const samples = turning(3)
    const held = place({ samples, s: 30, kind: 'towBar' }).noseWheelDeg
    const shot = { samples, kind: 'towBar', s: 65, end: 30 } as const
    expect(drive(10, shot).noseWheelDeg).toBeCloseTo(held, 9)
    expect(drive(25, { ...shot, opacity: 0.4 }).noseWheelDeg).toBeCloseTo(held * 0.4, 9)
    expect(drive(26, { ...shot, opacity: 0 }).noseWheelDeg).toBeCloseTo(0, 12)
  })
})

describe('a whole push and exit', () => {
  const samples = turning(3)
  const frame = (kind: TugKind, tenths: number) => {
    const s = tenths / 10
    return s < 55 ? place({ samples, s, kind, end: 30 }) : drive(s - 55, { samples, kind, s, end: 30 })
  }
  const instants = Array.from({ length: 810 }, (_, i) => i)

  it.each(KINDS)('has no memory and no jump for the $kind tug', ({ kind }) => {
    const forwards = instants.map((i) => frame(kind, i))
    const backwards = [...instants].reverse().map((i) => frame(kind, i))
    expect(backwards.reverse()).toEqual(forwards)
    for (const i of [0, 7, 299, 550, 611, 809]) expect(frame(kind, i)).toEqual(forwards[i])
    for (let i = 1; i < forwards.length; i++) {
      const [before, now] = [forwards[i - 1], forwards[i]]
      // The bar swinging out as the push begins carries the hitch pin faster than the aircraft moves
      expect(Math.abs(now.rolledM - before.rolledM)).toBeLessThan(0.4)
      expect(Math.hypot(now.origin.eastM - before.origin.eastM, now.origin.northM - before.origin.northM)).toBeLessThan(
        0.4,
      )
    }
  })
})

const FACTS = { isOnRunwayAt: () => false, droppedAt: null }

interface Frame {
  tug: TugPlacement
  state: TugState
  push: Push
  /** Bar and tug against the aircraft's nose */
  bar: number
  angle: number
}

interface FrameOptions {
  kind?: TugKind
  /** The samples the aircraft is drawn from, when they are not the ones the tug reads */
  drawn?: AircraftObservation[]
}

/** The frame at s as the app works it out, from the push found then; null while there is no tug */
function frame(
  samples: AircraftObservation[],
  s: number,
  { kind = 'towBar', drawn = samples }: FrameOptions = {},
): Frame | null {
  const found = findPush(samples, at(s) + 1500, FACTS)
  const state = phaseOf(found, at(s))
  if (!found || !state) return null
  const push = pushShownAt(found, at(s))
  const letGo = state.phase === 'lettingGo' || state.phase === 'leaving'
  const pose = poseAt(drawn, letGo ? (push.lastBackwardAt + 25_000 - T0) / 1000 : s)
  const tug = placeTug({ kind, state, way: tugWay(push, samples, NOSE, null), pose, time: at(s) })
  expectFinite(tug)
  const bar = signed((tug.barHeading ?? tug.tugHeading) - pose.heading)
  return { tug, state, push, bar, angle: signed(tug.tugHeading - pose.heading) }
}

function frameAt(samples: AircraftObservation[], s: number, options?: FrameOptions): Frame {
  const result = frame(samples, s, options)
  if (!result) throw new Error(`no tug at ${s} s`)
  return result
}

/** The instants from `from` to `to`, `step` apart */
const instants = (from: number, to: number, step: number) =>
  Array.from({ length: Math.floor((to - from) / step + 1e-9) + 1 }, (_, i) => from + i * step)

const moved = (p: AircraftObservation, eastM: number, northM: number) => ({
  ...p,
  latitude: p.latitude + northM / M_PER_DEG_LAT,
  longitude: p.longitude + eastM / M_PER_DEG_LON,
})

const NOISE = [
  [0.1, 0],
  [-0.05, 0.08],
  [-0.05, -0.08],
]

const BACK = { mps: -SPEED, turn: 3 }
const paused = path([{ until: 10, ...BACK }, { until: 25 }, { until: 40, ...BACK }]).map((p, i) =>
  i > 10 && i <= 25 ? moved(p, NOISE[i % 3][0], NOISE[i % 3][1]) : p,
)
/** Brakes over 3 s in a turn of 3 degrees a second, stands 10 s, then goes on turning as given */
const brakedThenOn = (turn: number) =>
  path([
    { until: 10, ...BACK },
    { until: 11, mps: -1.04, turn: 3 },
    { until: 12, mps: -0.69, turn: 3 },
    { until: 13, mps: -0.35, turn: 3 },
    { until: 23 },
    { until: 36, mps: -SPEED, turn },
  ])
const braked = brakedThenOn(1)
const straightened = brakedThenOn(0)
/** A turn reversed across a stop, which no push flies: bar and tug swing hard, but stay whole */
const reversed = path([
  { until: 10, ...BACK },
  { until: 12, mps: -1, turn: 1 },
  { until: 14, mps: -0.6, turn: -2 },
  { until: 16, mps: -0.3, turn: -3 },
  { until: 18, mps: -0.1 },
  { until: 28 },
  { until: 30, mps: -0.5, turn: 3 },
  { until: 40, ...BACK },
])
const steady = path([{ until: 25, ...BACK }])
const crept = path([
  { until: 10, ...BACK },
  { until: 11, mps: 0.6 },
  { until: 25, ...BACK },
])
const stood = path([{ until: 10, ...BACK }, { until: 11 }, { until: 25, ...BACK }])
const jumped = steady.map((p, i) => (i >= 10 ? moved(p, 20, 0) : p))
const copied = [
  ...steady.slice(0, 13),
  { ...steady[11], observedAt: at(12.3), receivedAt: at(12.3) },
  ...steady.slice(13),
]
const sparse = path([{ until: 30, mps: -SPEED }], { every: 2.5, extra: { source: 'realtraffic' } })
const curved = path([{ until: 30, ...BACK }])
const inAndOut = path([
  { until: 10, mps: -SPEED },
  { until: 25, ...BACK },
  { until: 40, mps: -SPEED },
])
const again = path([{ until: 20, ...BACK }, { until: 55 }, { until: 70, ...BACK }])

/** The samples with more after them: each a time, and the speed and turn rate since the one before */
function goOn(samples: AircraftObservation[], steps: [until: number, mps: number, turn: number][]) {
  const out = [...samples]
  for (const [until, mps, turn] of steps) {
    const last = out[out.length - 1]
    const span = until - (last.observedAt - T0) / 1000
    const heading = (last.heading + turn * span + 360) % 360
    const to = moved(last, mps * span * Math.sin(heading * RAD), mps * span * Math.cos(heading * RAD))
    out.push({ ...to, heading, observedAt: at(until), receivedAt: at(until), sourceEnd: undefined })
  }
  return out
}

const unbroken = path([{ until: 40, ...BACK }])
const gapped = unbroken.filter((p) => p.observedAt <= at(10) || p.observedAt >= at(22))
const turnedInPause = path([
  { until: 10, ...BACK },
  { until: 20, turn: 2 },
  { until: 30, ...BACK },
])

const rest = (times: number[]) => times.map((until): [number, number, number] => [until, 0, 0])
const back = (times: number[]) => times.map((until): [number, number, number] => [until, -SPEED, 3])

/** A recording whose run ends 2 s after the last backward step, and a new run that is pushed 8 s after that step */
const rerun = goOn(
  goOn(
    path([{ until: 20, ...BACK }, { until: 22 }]).map((p) =>
      p.observedAt === at(22) ? { ...p, sourceEnd: { at: at(22), gone: true } } : p,
    ),
    rest([27, 28]),
  ),
  back([29, 30, 31, 32, 33, 34, 35]),
)
const pushedFor100 = path([{ until: 100, ...BACK }], { every: 2.5, extra: { source: 'realtraffic' } })
const stoodTo124 = goOn(pushedFor100, rest([102.5, 105, 107.5, 110, 112.5, 115, 117.5, 120, 122.5, 124]))
const restarted = goOn(stoodTo124, back([126.5, 129, 131.5, 134, 136.5]))
const oneStepMore = goOn(goOn(stoodTo124, back([126.5])), rest([129, 131.5]))

/** The way as the app has it after the last sample: made anew at each, with the one before passed in */
function wayThrough(samples: AircraftObservation[]): TugWay {
  let way: TugWay | null = null
  for (let k = 1; k < samples.length; k++) {
    const kept = samples.slice(0, k + 1)
    const time = samples[k].observedAt
    const found = findPush(kept, time, FACTS)
    if (found) way = tugWay(pushShownAt(found, time), kept, NOSE, way)
  }
  if (!way) throw new Error('no way')
  return way
}

describe('a way that starts anew or lets go', () => {
  it.each([
    ['a new run of a recording', rerun, 28],
    ['a second push on RealTraffic', restarted, 124],
  ])('starts the roll at 0 and grows the angles in after %s', (_, samples, origin) => {
    const way = wayThrough(samples)
    expect(way.push.origin.observedAt).toBe(at(origin))
    const state: TugState = {
      phase: 'hitched',
      secondsIn: 0,
      opacity: 1,
      side: 'right',
      source: way.push.source,
      pushStartedAt: T0,
      stoppedAt: null,
    }
    const tug = (s: number) => placeTug({ kind: 'towBar', state, way, pose: poseAt(samples, s), time: at(s) })
    const bar = (s: number) => Math.abs(signed((tug(s).barHeading ?? Number.NaN) - poseAt(samples, s).heading))
    expect(tug(origin).rolledM).toBeCloseTo(0, 9)
    expect(bar(origin + 0.3)).toBeLessThan(0.8 * bar(origin + 4))
  })

  it('does not jump as it lets go with a step back begun before that instant', () => {
    let before = frameAt(oneStepMore, 124.5)
    for (const s of instants(124.55, 125.5, 0.05)) {
      const now = frameAt(oneStepMore, s)
      expect(Math.abs(now.tug.rolledM - before.tug.rolledM)).toBeLessThan(0.1)
      expect(Math.abs(signed(now.bar - before.bar))).toBeLessThan(3.5)
      expect(Math.abs(signed(now.angle - before.angle))).toBeLessThan(3.5)
      before = now
    }
    expect(before.state.phase).toBe('lettingGo')
  })

  it('takes the turn of a stretch without reports out of the chain', () => {
    for (const s of instants(10, 35, 0.1)) {
      const off = Math.abs(signed(frameAt(gapped, s, { drawn: unbroken }).bar - frameAt(unbroken, s).bar))
      expect(off).toBeLessThan(s < 23 ? 10 : 3)
    }
  })

  it('holds the angle against the nose through an aircraft turned on the spot in a pause', () => {
    const held = frameAt(turnedInPause, 10).bar
    for (const s of instants(10, 25, 0.1)) expect(Math.abs(frameAt(turnedInPause, s).bar - held)).toBeLessThan(3)
    expectNoJump(turnedInPause, instants(18, 25, 0.05))
  })
})

describe('the way, frame by frame', () => {
  it('holds angle and roll through a noisy pause of 15 s and goes on without a jump', () => {
    const held = frameAt(paused, 10)
    for (const s of instants(10, 25, 0.5)) {
      const now = frameAt(paused, s)
      expect(Math.abs(now.angle - held.angle)).toBeLessThan(0.5)
      expect(Math.abs(now.bar - held.bar)).toBeLessThan(0.5)
      expect(Math.abs(now.tug.rolledM - held.tug.rolledM)).toBeLessThan(0.001)
    }
    expectNoJump(paused, instants(24, 35, 0.05))
  })

  it.each([
    ['turning the same way', braked],
    ['straight', straightened],
  ])('does not jump through braking to a stop and going on %s', (_, samples) => {
    expectNoJump(samples, instants(8, 35, 0.05))
  })

  it('stays whole through a turn reversed across a stop', () => {
    let before: Frame | null = null
    for (const s of instants(8, 38, 0.05)) {
      const now = frameAt(reversed, s)
      expect(Math.abs(now.bar)).toBeLessThanOrEqual(60 + 1e-9)
      expect(Math.abs(now.angle)).toBeLessThanOrEqual(60 + 1e-9)
      if (before) {
        expect(Math.abs(signed(now.bar - before.bar))).toBeLessThanOrEqual(15)
        expect(Math.abs(signed(now.angle - before.angle))).toBeLessThanOrEqual(15)
      }
      before = now
    }
  })

  it.each([
    ['a creep forward', crept, stood],
    ['a late vNAS copy', copied, steady],
  ])('is not disturbed by %s', (_, disturbed, clean) => {
    for (const s of instants(5, 22, 0.1)) {
      const [now, without] = [frameAt(disturbed, s, { drawn: clean }), frameAt(clean, s)]
      expect(Math.abs(now.angle - without.angle)).toBeLessThan(5)
      expect(Math.abs(now.tug.rolledM - without.tug.rolledM)).toBeLessThan(0.1)
    }
  })

  it('misses only the step of a 20 m jump', () => {
    const missed = frameAt(steady, 9).tug.rolledM - frameAt(steady, 10).tug.rolledM
    for (const s of instants(10, 22, 0.1)) {
      const [now, without] = [frameAt(jumped, s, { drawn: steady }), frameAt(steady, s)]
      expect(Math.abs(now.bar - without.bar)).toBeLessThan(5)
      expect(Math.abs(now.angle - without.angle)).toBeLessThan(7)
      expect(Math.abs(now.tug.rolledM - without.tug.rolledM - missed)).toBeLessThan(0.1)
    }
  })

  it('rolls without stopping or jumping between reports 2.5 s apart', () => {
    const rolled = instants(10, 27, 0.05).map((s) => frameAt(sparse, s).tug.rolledM)
    for (let i = 1; i < rolled.length; i++) expect(Math.abs(rolled[i] - rolled[i - 1])).toBeLessThan(0.1)
    for (let i = 4; i < rolled.length; i++) expect(Math.abs(rolled[i] - rolled[i - 4])).toBeGreaterThan(0.01)
  })

  it.each([
    ['turning from its first moment', curved, 30],
    ['entering and leaving a curve', inAndOut, 40],
  ])('never folds or whips bar and tug in a push %s', (_, samples, until) => {
    let before: Frame | null = null
    for (const s of instants(3, until, 0.05)) {
      const now = frameAt(samples, s)
      expect(Math.abs(now.angle - now.bar)).toBeLessThanOrEqual(15 + 1e-9)
      if (before) expectSlowTurn(before, now, SLOW_TURN_DEG)
      before = now
    }
  })

  it('lets the old tug go on along its way until the new one of a second push starts', () => {
    let before: Frame | null = null
    let replacedFrames = 0
    for (const s of instants(45, 65, 0.1)) {
      const found = findPush(again, at(s) + 1500, FACTS)
      if (found?.replaced && at(s) >= found.startedAt) break
      const now = frameAt(again, s)
      if (found?.replaced) replacedFrames++
      if (before) {
        expect(Math.abs(now.tug.rolledM - before.tug.rolledM)).toBeLessThan(0.4)
        expect(
          Math.hypot(now.tug.origin.eastM - before.tug.origin.eastM, now.tug.origin.northM - before.tug.origin.northM),
        ).toBeLessThan(0.4)
      }
      before = now
    }
    expect(replacedFrames).toBeGreaterThan(0)
  })
})

/** 70 degrees a second, as a step of 50 ms */
const SLOW_TURN_DEG = 70 * 0.05

/** Between instants 50 ms apart neither bar nor tug turns faster than 70 degrees a second, which guards against jumps */
function expectSlowTurn(before: Frame, now: Frame, mostDeg: number) {
  expect(Math.abs(signed(now.tug.tugHeading - before.tug.tugHeading))).toBeLessThanOrEqual(mostDeg)
  expect(Math.abs(signed((now.tug.barHeading ?? 0) - (before.tug.barHeading ?? 0)))).toBeLessThanOrEqual(mostDeg)
}

function expectNoJump(samples: AircraftObservation[], times: number[]) {
  const frames = times.map((s) => frameAt(samples, s))
  for (let i = 1; i < frames.length; i++) expectSlowTurn(frames[i - 1], frames[i], SLOW_TURN_DEG)
}

/** The flight turned about its start by `deg` */
const turned = (samples: AircraftObservation[], deg: number) =>
  samples.map((p) => {
    const [east, north] = [(p.longitude - LON) * M_PER_DEG_LON, (p.latitude - LAT) * M_PER_DEG_LAT]
    const [sin, cos] = [Math.sin(deg * RAD), Math.cos(deg * RAD)]
    const at = moved({ ...p, latitude: LAT, longitude: LON }, east * cos + north * sin, north * cos - east * sin)
    return { ...at, heading: (p.heading + deg + 360) % 360 }
  })

const mirrored = (samples: AircraftObservation[]) =>
  samples.map((p) => ({ ...p, longitude: 2 * LON - p.longitude, heading: (360 - p.heading) % 360 }))

const FLIGHTS = {
  paused,
  braked,
  straightened,
  reversed,
  crept,
  jumped,
  copied,
  sparse,
  curved,
  inAndOut,
  again,
  gapped,
  turnedInPause,
}

describe.each(Object.entries(FLIGHTS))('the %s flight', (_, samples) => {
  const times = instants(0, 80, 0.7)

  it('turns bar and tug no faster than they can', () => {
    // The reversed turn has its own, wider bound of 15 degrees a step
    const mostDeg = samples === reversed ? 15 : SLOW_TURN_DEG
    let before: Frame | null = null
    for (const s of instants(0, 45, 0.05)) {
      const now = frame(samples, s)
      // The tug of a second push is another one, and appears where it stands
      if (before && now && before.push.origin === now.push.origin) expectSlowTurn(before, now, mostDeg)
      before = now
    }
  })

  it('has no memory', () => {
    const forwards = times.map((s) => frame(samples, s))
    const backwards = [...times].reverse().map((s) => frame(samples, s))
    expect(backwards.reverse()).toEqual(forwards)
    for (const i of [3, 17, 40]) expect(frame(samples, times[i])).toEqual(forwards[i])
  })

  it('is the same mirrored and across north', () => {
    const [mirror, north] = [mirrored(samples), turned(samples, 355)]
    for (const s of times) {
      const now = frame(samples, s)
      // A straight push drives off to the right both ways, so only the hitched tug mirrors
      if (!now || now.state.phase === 'lettingGo' || now.state.phase === 'leaving') continue
      expect(frameAt(mirror, s).bar).toBeCloseTo(-now.bar, 1)
      expect(frameAt(mirror, s).angle).toBeCloseTo(-now.angle, 1)
      expect(frameAt(north, s).bar).toBeCloseTo(now.bar, 1)
      expect(frameAt(north, s).angle).toBeCloseTo(now.angle, 1)
      expect(frameAt(north, s).tug.rolledM).toBeCloseTo(now.tug.rolledM, 1)
    }
  })
})

describe('a push longer than the stored samples', () => {
  it('rolls on evenly with the earlier way passed in', () => {
    const samples = path([{ until: 420, mps: -SPEED, turn: 0.3 }])
    let before: number | null = null
    let way: TugWay | null = null
    for (let s = 380; s <= 420; s++) {
      const kept = samples.slice(Math.max(0, s - 399), s + 1)
      const push = findPush(kept, at(s) + 1500, FACTS)
      if (!push) throw new Error('no push')
      const state: TugState = {
        phase: 'hitched',
        secondsIn: 0,
        opacity: 1,
        side: push.side,
        source: 'vnas',
        pushStartedAt: T0,
        stoppedAt: null,
      }
      const pose = poseAt(kept, s)
      way = tugWay(push, kept, NOSE, way)
      const { rolledM } = placeTug({ kind: 'towBar', state, way, pose, time: at(s) })
      if (before !== null) expect(before - rolledM).toBeCloseTo(SPEED, 1)
      before = rolledM
    }
  })

  /** The way of the push the samples show, made with the one before passed in */
  const wayOf = (samples: AircraftObservation[], earlier: TugWay | null) => {
    const time = samples[samples.length - 1].observedAt
    const push = findPush(samples, time, FACTS)
    if (!push) throw new Error('no push')
    return tugWay(pushShownAt(push, time), samples, NOSE, earlier)
  }

  it('keeps the roll through a trim after a move forward has cut the push', () => {
    const samples = path([
      { until: 420, mps: -SPEED, turn: 0.3 },
      { until: 430, mps: SPEED },
    ])
    const before = wayOf(samples, null)
    expect(before.push.movedOffAt).not.toBeNull()
    const after = wayOf(samples.slice(31), before)
    const state: TugState = {
      phase: 'hitched',
      secondsIn: 0,
      opacity: 1,
      side: before.push.side,
      source: 'vnas',
      pushStartedAt: T0,
      stoppedAt: null,
    }
    const rolled = (way: TugWay) =>
      placeTug({ kind: 'towBar', state, way, pose: poseAt(samples, 420), time: at(420) }).rolledM
    expect(Math.abs(rolled(after) - rolled(before))).toBeLessThanOrEqual(0.01)
  })

  it('starts a new push after a cut one at 0', () => {
    const samples = path([{ until: 20, ...BACK }, { until: 30, mps: SPEED }, { until: 40 }, { until: 60, ...BACK }])
    const way = wayThrough(samples)
    expect(way.push.origin.observedAt).toBeGreaterThan(at(20))
    expect(way.beforeM).toBe(0)
  })
})
