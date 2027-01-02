// @vitest-environment node
/** The change of speed told from reports, and when a takeoff begins, ends and is rejected. */
import { describe, expect, it } from 'vitest'
import type { AircraftDataSource, AircraftObservation } from '@/types/aircraft-timeline'
import {
  isTouchdownBarred,
  nextTakeoffState,
  type SpeedTrend,
  speedTrend,
  startTakeoffState,
  type TakeoffFrame,
  type TakeoffState,
} from '@/utils/aircraft/takeoffMotion'

/** A report at `s` seconds, with only what the change of speed reads. */
function report(s: number, groundspeed: number, more: Partial<AircraftObservation> = {}): AircraftObservation {
  return { observedAt: s * 1000, groundspeed, source: 'vnas', ...more } as AircraftObservation
}

/** Reports of these speeds, one every `periodS` seconds from 0. */
const every = (periodS: number, speeds: number[], source: AircraftDataSource = 'vnas') =>
  speeds.map((kts, i) => report(i * periodS, kts, { source }))

describe('speedTrend', () => {
  it('measures a dense feed from 3 s before the drawn moment to 2 s after it', () => {
    const reports = every(1, [0, 50, 53, 56, 59, 62, 65, 200])
    expect(speedTrend(reports, 4000)).toEqual({ ktsPerS: 3, isSparse: false, fromKts: 50, toKts: 65 })
  })

  it('reads a report ahead of the drawn moment by 2 s and none further on', () => {
    expect(speedTrend([report(0, 100), report(3, 94)], 1000)?.toKts).toBe(94)
    expect(speedTrend([report(0, 100), report(2, 98), report(4.5, 80)], 2000)?.toKts).toBe(98)
  })

  it('measures a pair up to 5 s apart as dense and a longer one as sparse', () => {
    expect(speedTrend(every(5, [50, 60]), 4000)).toEqual({ ktsPerS: 2, isSparse: false, fromKts: 50, toKts: 60 })
    expect(speedTrend(every(15, [20, 50]), 4000)).toEqual({ ktsPerS: 2, isSparse: true, fromKts: 20, toKts: 50 })
  })

  it('leaves out a speed that is a seed', () => {
    const reports = [report(0, 0, { groundspeedIsSeed: true }), report(1, 10), report(2, 12), report(3, 14)]
    expect(speedTrend(reports, 2000)).toMatchObject({ ktsPerS: 2, fromKts: 10 })
    expect(speedTrend([report(0, 0, { groundspeedIsSeed: true }), report(2, 10)], 1000)).toBeNull()
  })

  it('leaves out a first report whose speed is a stand-in', () => {
    expect(speedTrend(every(1, [0, 50, 52, 54]), 2000)).toMatchObject({ ktsPerS: 2, fromKts: 50 })
  })

  it('measures nothing between two sources', () => {
    expect(speedTrend([report(0, 50, { source: 'vatsim' }), report(10, 70)], 5000)).toBeNull()
  })

  it('measures the pair around the drawn moment when only the window holds two sources', () => {
    const reports = [report(0, 50, { source: 'vatsim' }), report(1.5, 70), report(3, 73)]
    expect(speedTrend(reports, 2000)).toEqual({ ktsPerS: 2, isSparse: false, fromKts: 70, toKts: 73 })
  })

  it.each([
    ['over 10 kt/s', every(2, [50, 71]), 1000],
    ['over 10 kt/s of slowing', every(2, [71, 50]), 1000],
    ['a pair over 20 s apart', every(20.1, [20, 90]), 5000],
    ['one report', [report(0, 50)], 1000],
    ['no report', [], 1000],
    ['two reports of one time', [report(0, 50), report(0, 60)], 0],
    ['a pair wholly in the past', every(10, [20, 60]), 14000],
  ])('measures nothing of %s', (_label, reports, at) => {
    expect(speedTrend(reports, at)).toBeNull()
  })

  it('measures 10 kt/s and a pair 20 s apart', () => {
    expect(speedTrend(every(2, [50, 70]), 1000)?.ktsPerS).toBe(10)
    expect(speedTrend(every(20, [20, 60]), 5000)?.ktsPerS).toBe(2)
  })
})

const dense = (ktsPerS: number, toKts: number): SpeedTrend => ({
  ktsPerS,
  isSparse: false,
  fromKts: toKts - 5 * ktsPerS,
  toKts,
})
const sparse = (fromKts: number, toKts: number, seconds = 15): SpeedTrend => ({
  ktsPerS: (toKts - fromKts) / seconds,
  isSparse: true,
  fromKts,
  toKts,
})

/** One frame in contact on a runway; its drawn speed is the newest report's unless given. */
const frameAt = (s: number, trend: SpeedTrend | null, more: Partial<TakeoffFrame> = {}): TakeoffFrame => ({
  inContact: true,
  groundspeedKts: trend?.toKts ?? 0,
  trend,
  onRunway: 'yes',
  secondsSinceTouchdown: null,
  lowestSinceTouchdownKts: 0,
  hovers: false,
  dataTime: Math.round(s * 1000),
  isSeek: false,
  ...more,
})

/** Steps a state through `seconds` of frames at 10 Hz from where it stands, all alike but for their time. */
function hold(from: TakeoffState, seconds: number, trend: SpeedTrend | null, more: Partial<TakeoffFrame> = {}) {
  let state = from
  const startS = from.dataTime / 1000
  for (let i = 1; i <= Math.round(seconds * 10); i++) state = nextTakeoffState(state, frameAt(startS + i / 10, trend, more))
  return state
}

const idle = () => startTakeoffState(0)
const takingOff = (toKts = 80) => hold(idle(), 2.1, dense(3, toKts))

describe('a takeoff begins', () => {
  it('once a gain of 2 kt/s has held for 2 s', () => {
    expect(hold(idle(), 2, dense(2, 20)).phase).toBe('idle')
    expect(hold(idle(), 2.1, dense(2, 20)).phase).toBe('takingOff')
    expect(hold(idle(), 10, dense(1.9, 20)).phase).toBe('idle')
  })

  it('anew from the start of a gain that was broken off, and on through a missing measurement', () => {
    const broken = hold(hold(idle(), 1.5, dense(2, 20)), 0.1, dense(1, 20))
    expect(hold(broken, 1.5, dense(2, 20)).phase).toBe('idle')
    const silent = hold(hold(idle(), 1.5, dense(2, 20)), 30, null)
    expect(silent.phase).toBe('idle')
    expect(hold(silent, 0.4, dense(2, 20)).phase).toBe('idle')
    expect(hold(silent, 0.8, dense(2, 20)).phase).toBe('takingOff')
  })

  it.each([
    ['at once on a sparse pair that ends at 40 kt and gains 15', sparse(25, 40), 'takingOff'],
    ['not on one that ends under 40 kt', sparse(10, 39), 'idle'],
    ['not on one that gains under 15 kt', sparse(36, 50, 10), 'idle'],
    ['not on one that gains under 1 kt/s', sparse(40, 56, 17), 'idle'],
  ])('%s', (_label, trend, phase) => {
    expect(nextTakeoffState(idle(), frameAt(0.1, trend)).phase).toBe(phase)
  })

  it('not off the runway, not out of contact and not for a hovering type', () => {
    expect(hold(idle(), 5, dense(3, 80), { onRunway: 'no' }).phase).toBe('idle')
    expect(hold(idle(), 5, dense(3, 80), { inContact: false }).phase).toBe('idle')
    expect(hold(idle(), 5, dense(3, 80), { hovers: true }).phase).toBe('idle')
  })

  it('from 60 kt where the runways are not known, which a sparse pair has at its first report', () => {
    expect(hold(idle(), 5, dense(3, 59), { onRunway: 'unknown' }).phase).toBe('idle')
    expect(hold(idle(), 5, dense(3, 60), { onRunway: 'unknown' }).phase).toBe('takingOff')
    expect(hold(idle(), 1, sparse(59, 90), { onRunway: 'unknown' }).phase).toBe('idle')
    expect(hold(idle(), 1, sparse(60, 90), { onRunway: 'unknown' }).phase).toBe('takingOff')
  })

  it.each([
    ['at 40 kt, 10 kt over the lowest and 3 s after the touchdown', 40, 30, 3, 'takingOff'],
    ['not under 40 kt', 39, 20, 3, 'idle'],
    ['not under 10 kt over the lowest', 80, 71, 3, 'idle'],
    ['not in the first 3 s', 80, 60, 2.9, 'idle'],
  ])('after a landing %s', (_label, toKts, lowestSinceTouchdownKts, secondsSinceTouchdown, phase) => {
    const landed = { lowestSinceTouchdownKts, secondsSinceTouchdown }
    expect(hold(idle(), 3, dense(3, toKts), landed).phase).toBe(phase)
  })
})

describe('a takeoff ends without a rejection', () => {
  it('when contact is lost for 30 s, not before', () => {
    const lost = hold(takingOff(), 30, null, { inContact: false })
    expect(lost.phase).toBe('takingOff')
    expect(hold(lost, 0.1, null, { inContact: false }).phase).toBe('idle')
    expect(hold(hold(lost, 0.1, null), 30, null, { inContact: false }).phase).toBe('takingOff')
  })

  it('under 40 kt after 2 s of gaining less than 0.5 kt/s', () => {
    expect(hold(takingOff(20), 2, dense(0.4, 39)).phase).toBe('takingOff')
    expect(hold(takingOff(20), 2.1, dense(0.4, 39)).phase).toBe('idle')
    expect(hold(takingOff(20), 10, dense(0.5, 39)).phase).toBe('takingOff')
  })

  it('at 40 kt or more after 10 s of it', () => {
    expect(hold(takingOff(), 10, dense(0.4, 80)).phase).toBe('takingOff')
    expect(hold(takingOff(), 10.1, dense(0.4, 80)).phase).toBe('idle')
  })

  it('when it slows with no report of 60 kt', () => {
    expect(hold(takingOff(59), 2.1, { ...dense(-1.5, 54), fromKts: 59 }).phase).toBe('idle')
    expect(nextTakeoffState(takingOff(50), frameAt(3, sparse(59, 40))).phase).toBe('idle')
  })

  it('at a touchdown', () => {
    expect(nextTakeoffState(takingOff(), frameAt(3, dense(-2, 75), { secondsSinceTouchdown: 0 })).phase).toBe('idle')
  })

  it('not in a silence', () => {
    expect(hold(takingOff(), 60, null).phase).toBe('takingOff')
  })
})

describe('a takeoff is rejected', () => {
  it('once slowing by 1.5 kt/s has held for 2 s, 5 kt under the highest report of 60 kt or more', () => {
    expect(hold(takingOff(60), 2, dense(-1.5, 52.5)).phase).toBe('takingOff')
    expect(hold(takingOff(60), 2.1, dense(-1.5, 52.5)).phase).toBe('rejected')
    expect(hold(takingOff(80), 2.1, { ...dense(-1.5, 76), fromKts: 80 }).phase).toBe('takingOff')
    expect(hold(takingOff(80), 2.1, { ...dense(-1.5, 75), fromKts: 80 }).phase).toBe('rejected')
    expect(hold(takingOff(80), 9, dense(-1.4, 60)).phase).toBe('takingOff')
  })

  it.each([
    ['at once on a sparse pair that loses 15 kt', sparse(80, 65), 'rejected'],
    ['not on one that loses under 15 kt', sparse(80, 66, 10), 'takingOff'],
    ['not on one that loses under 1 kt/s', sparse(80, 64, 17), 'takingOff'],
  ])('%s', (_label, trend, phase) => {
    expect(nextTakeoffState(takingOff(), frameAt(3, trend)).phase).toBe(phase)
  })

  it('from a takeoff alone', () => {
    expect(hold(idle(), 10, dense(-3, 80)).phase).toBe('idle')
  })

  it('not out of contact', () => {
    expect(hold(takingOff(), 29, dense(-3, 60), { inContact: false }).phase).toBe('takingOff')
  })

  /** UAL581's last 12 s before lift-off, recorded from vNAS at KSFO. */
  const UAL581 = [118, 122, 120, 129, 125, 146, 134, 139, 149, 154, 159]

  it.each([1, 2])('never by the noise of a real takeoff with reports known %i s ahead', (aheadS) => {
    const reports = every(1, UAL581)
    let state = { ...takingOff(118), dataTime: 0 }
    for (let ms = 100; ms <= 12_000; ms += 100) {
      const known = reports.filter(({ observedAt }) => observedAt <= ms + aheadS * 1000)
      state = nextTakeoffState(state, frameAt(ms / 1000, speedTrend(known, ms)))
      expect(state.phase, `at ${ms} ms`).toBe('takingOff')
    }
  })
})

describe('the surfaces after a rejection', () => {
  const rejected = (drawnKts: number) => hold(takingOff(), 2.1, dense(-3, 60), { groundspeedKts: drawnKts })

  it('are out when it is told above 50 kt, and not when it is told at 50 kt', () => {
    expect(rejected(50.1)).toMatchObject({ phase: 'rejected', holdsSurfacesOut: true })
    expect(rejected(50)).toMatchObject({ phase: 'rejected', holdsSurfacesOut: false })
  })

  it('stow at 40 kt and stay stowed', () => {
    const at41 = hold(rejected(70), 1, null, { groundspeedKts: 40.1 })
    expect(at41.holdsSurfacesOut).toBe(true)
    const at40 = hold(at41, 0.1, null, { groundspeedKts: 40 })
    expect(at40.holdsSurfacesOut).toBe(false)
    expect(hold(at40, 1, null, { groundspeedKts: 45 }).holdsSurfacesOut).toBe(false)
  })

  it('stow when the speed has risen 10 kt over its lowest since', () => {
    const at60 = hold(rejected(70), 1, null, { groundspeedKts: 60 })
    expect(hold(at60, 1, null, { groundspeedKts: 69.9 }).holdsSurfacesOut).toBe(true)
    expect(hold(at60, 1, null, { groundspeedKts: 70 }).holdsSurfacesOut).toBe(false)
  })

  it('stow when contact is lost for 2 s, not before', () => {
    const air = { inContact: false, groundspeedKts: 70 }
    expect(hold(rejected(70), 2, null, air).holdsSurfacesOut).toBe(true)
    expect(hold(rejected(70), 2.1, null, air)).toMatchObject({ phase: 'idle', holdsSurfacesOut: false })
  })

  it('belong to a rejection that is over under 25 kt', () => {
    expect(hold(rejected(70), 1, null, { groundspeedKts: 25 }).phase).toBe('rejected')
    expect(hold(rejected(70), 1, null, { groundspeedKts: 24.9 }).phase).toBe('idle')
  })
})

describe('a seek', () => {
  const sought = (trend: SpeedTrend | null, more: Partial<TakeoffFrame> = {}) =>
    nextTakeoffState(takingOff(), frameAt(500, trend, { isSeek: true, ...more }))

  it('onto a takeoff at 40 kt or more on a runway takes it up at once', () => {
    expect(sought(dense(2, 40)).phase).toBe('takingOff')
    expect(sought(sparse(25, 40)).phase).toBe('takingOff')
  })

  it.each([
    ['under 40 kt', dense(2, 39), {}],
    ['gaining too little', dense(1.9, 80), {}],
    ['slowing', dense(-3, 80), {}],
    ['without a measurement', null, {}],
    ['off the runway', dense(3, 80), { onRunway: 'no' as const }],
    ['with no runway known', dense(3, 80), { onRunway: 'unknown' as const }],
    ['in the air', dense(3, 80), { inContact: false }],
  ])('onto an aircraft %s leaves it idle', (_label, trend, more) => {
    expect(sought(trend, more)).toMatchObject({ phase: 'idle', holdsSurfacesOut: false })
  })
})

describe('isTouchdownBarred', () => {
  it('bars a touchdown in a takeoff that is not seen to slow', () => {
    expect(isTouchdownBarred(takingOff(), dense(2, 80))).toBe(true)
    expect(isTouchdownBarred(takingOff(), null)).toBe(true)
    expect(isTouchdownBarred(takingOff(), dense(-1.5, 80))).toBe(false)
    expect(isTouchdownBarred(takingOff(), sparse(80, 65))).toBe(false)
    expect(isTouchdownBarred(idle(), dense(2, 80))).toBe(false)
  })
})
