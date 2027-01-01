// @vitest-environment node
/**
 * The pushback tug of each aircraft from frame to frame: what it is placed by in each phase, and that a frame shows the
 * same tug however it was reached.
 */
import type * as Cesium from 'cesium'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { aircraftDimensionsService } from '@/services/AircraftDimensionsService'
import type { AircraftObservation } from '@/types/aircraft-timeline'
import type { TugNose, TugPose } from '@/utils/tugPlacement'
import { createTugTracker, type TrackedTug, type TugTracker, type TugTrackerInput } from '@/utils/tugTracker'

const fs = (await import(`node:${'fs'}`)) as { readFileSync(path: URL, encoding: 'utf8'): string }

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const LAT = 37.72
const LON = -122.22
const M_PER_DEG_LAT = 111320
const M_PER_DEG_LON = 111320 * Math.cos((LAT * Math.PI) / 180)
const RAD = Math.PI / 180
const SPEED = 1.39
const CS = 'AAL1'
const NOSE: TugNose = { aheadM: 15.6, rightM: 0, tipAheadM: 4.1, rule: 1 }
const OTHER_NOSE: TugNose = { aheadM: 12, rightM: 0.1, tipAheadM: 2.5, rule: 1 }

const at = (s: number) => T0 + s * 1000

/** A sample at local metres east (x) and north (y), s seconds after T0 */
function sample(
  s: number,
  x: number,
  y: number,
  heading: number,
  extra: Partial<AircraftObservation>,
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
    receivedAt: at(s) + 200,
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
function path(legs: Leg[], { every = 1, extra = {} as Partial<AircraftObservation> } = {}) {
  let [x, y, h, t] = [0, 0, 40, 0]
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

const byTime = (samples: AircraftObservation[]) => [...samples].sort((a, b) => a.observedAt - b.observedAt)

/** The run as a recording has it, its last sample marked as its end */
const ended = (run: AircraftObservation[], end: { at: number; gone: boolean }) =>
  run.map((p, i) => (i < run.length - 1 ? p : { ...p, sourceEnd: end }))

const signed = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180

/** Where the samples put the aircraft at s */
function poseOf(samples: AircraftObservation[], s: number): TugPose {
  const next = samples.findIndex((p) => p.observedAt > at(s))
  const to = samples[next < 0 ? samples.length - 1 : next]
  const from = next < 0 ? to : samples[Math.max(0, next - 1)]
  const u = to === from ? 0 : (at(s) - from.observedAt) / (to.observedAt - from.observedAt)
  return {
    latitude: from.latitude + (to.latitude - from.latitude) * u,
    longitude: from.longitude + (to.longitude - from.longitude) * u,
    heading: (from.heading + signed(to.heading - from.heading) * u + 360) % 360,
  }
}

interface Frame extends Partial<Omit<TugTrackerInput, 'aircraft'>> {
  /** Where the aircraft is drawn; where the samples put it when left out */
  drawn?: TugPose
  isStandIn?: boolean
}

/** One frame at s */
function show(tracker: TugTracker, samples: AircraftObservation[], s: number, frame: Frame = {}): TrackedTug | null {
  const { drawn, isStandIn = false, ...rest } = frame
  return tracker.update({
    callsign: CS,
    aircraft: {
      model: {} as Cesium.Model,
      url: './b738.glb',
      placement: { rotationOffset: 0, scale: { x: 1, y: 1, z: 1 } },
      altitudeM: 3,
      displayTime: at(s),
      isStandIn,
      ...(drawn ?? poseOf(samples.length > 0 ? samples : [sample(0, 0, 0, 0, {})], s)),
    },
    typeCode: 'B738',
    samples,
    samplesKey: samples,
    droppedAt: null,
    isOnRunwayAt: () => false,
    runwayKey: null,
    nose: NOSE,
    ...rest,
  })
}

const fresh = (samples: AircraftObservation[], s: number, frame: Frame = {}) =>
  show(createTugTracker(), samples, s, frame)

const shown = (tug: TrackedTug | null): TrackedTug => tug ?? expect.fail('no tug is drawn')

/** The instants from one time to another, both included */
const instants = (from: number, to: number, every: number) =>
  Array.from({ length: Math.round((to - from) / every) + 1 }, (_, i) => from + i * every)

/** Stands 10 s, is pushed back in a turn until 30 s, then stands: hitched to 55 s, letting go to 61 s, gone at 81 s */
const PUSH: Leg[] = [{ until: 10 }, { until: 30, mps: -SPEED, turn: 2 }]
const pushed = path([...PUSH, { until: 100 }])

beforeAll(async () => {
  const json = fs.readFileSync(new URL('../public/aircraft-dimensions.json', import.meta.url), 'utf8')
  vi.stubGlobal('fetch', async () => new Response(json))
  await aircraftDimensionsService.load()
  vi.unstubAllGlobals()
})

describe('a hitched tug', () => {
  it('hangs on the pose the aircraft is drawn at while it moves', () => {
    const tracker = createTugTracker()
    for (const s of [15, 15.02, 20.5]) {
      const drawn = { latitude: LAT + s * 1e-5, longitude: LON, heading: 41 + s }
      const tug = shown(show(tracker, pushed, s, { drawn }))
      expect(tug).toMatchObject({ kind: 'towBar', phase: 'hitched', pose: drawn })
      const { eastM, northM } = tug.placement.origin
      expect(eastM).toBeCloseTo(NOSE.aheadM * Math.sin(drawn.heading * RAD), 9)
      expect(northM).toBeCloseTo(NOSE.aheadM * Math.cos(drawn.heading * RAD), 9)
    }
  })

  it('stands unchanged while the playback is paused', () => {
    const tracker = createTugTracker()
    const first = show(tracker, pushed, 20)
    expect(shown(first).phase).toBe('hitched')
    expect(show(tracker, pushed, 20)).toEqual(first)
  })

  it('goes on when the aircraft is pushed again within 25 s', () => {
    const samples = path([
      { until: 10 },
      { until: 30, mps: -SPEED },
      { until: 50 },
      { until: 60, mps: -SPEED },
      { until: 80 },
    ])
    const tracker = createTugTracker()
    for (const s of instants(12, 80, 0.5)) {
      expect(shown(show(tracker, samples, s)), `${s}`).toMatchObject({ phase: 'hitched', placement: { opacity: 1 } })
    }
    expect(shown(show(tracker, samples, 80)).placement.rolledM).toBeCloseTo(-30 * SPEED, 2)
  })

  it('fades where the aircraft is drawn when that moves off forward', () => {
    const samples = path([...PUSH, { until: 40 }, { until: 60, mps: 3 }])
    const tug = shown(show(createTugTracker(), samples, 41.25))
    expect(tug).toMatchObject({ phase: 'hitched', pose: poseOf(samples, 41.25) })
    expect(tug.placement.opacity).toBeCloseTo(0.5, 6)
    expect(fresh(samples, 41.6)).toBeNull()
  })
})

describe('a tug that has let go', () => {
  it('is placed by the samples at the instant it let go, and not by the aircraft as drawn', () => {
    const tracker = createTugTracker()
    const drawn = { latitude: LAT + 1, longitude: LON + 1, heading: 300 }
    show(tracker, pushed, 54.9, { drawn })
    for (const [s, phase] of [
      [55, 'lettingGo'],
      [58, 'lettingGo'],
      [70, 'leaving'],
    ] as const) {
      const tug = shown(show(tracker, pushed, s, { drawn }))
      expect(tug.phase).toBe(phase)
      expect(tug.pose).toEqual(poseOf(pushed, 55))
    }
  })

  it('is placed between the two samples round that instant', () => {
    // Creeps on so slowly that it counts as standing, with samples at 54 and 56.5 s
    const samples = path([{ until: 30, mps: -SPEED }], { every: 2.5 }).concat(
      sample(54, -100, -40, 50, {}),
      sample(56.5, -100.1, -40.2, 52, {}),
    )
    const tug = shown(fresh(samples, 57))
    expect(tug.pose).toEqual(poseOf(samples, 55))
    expect(tug.pose.heading).toBeCloseTo(50.8, 9)
  })

  it.each([5, 10])('is placed between two samples %s s apart', (gap) => {
    const samples = path([{ until: 30, mps: -SPEED }], { every: 2.5 }).concat(
      sample(55 - gap / 2, -100, -40, 50, {}),
      sample(55 + gap / 2, -100.1, -40.2, 52, {}),
    )
    const tug = shown(fresh(samples, 57))
    expect(tug.pose).toEqual(poseOf(samples, 55))
    expect(tug.pose.heading).toBeCloseTo(51, 9)
  })

  it('does not move when a report 10 m further on ends a silence of 35 s', () => {
    const quiet = path(PUSH)
    const { latitude, longitude, heading } = poseOf(quiet, 30)
    const onward = { latitude: latitude + 10 / M_PER_DEG_LAT, longitude, heading }
    const samples = [...quiet, { ...sample(65, 0, 0, heading, {}), ...onward }]
    const tracker = createTugTracker()
    const before = shown(show(tracker, quiet, 62))
    const after = shown(show(tracker, samples, 62))
    expect(after).toEqual(before)
    expect(after.pose).toEqual({ latitude, longitude, heading })
    for (const s of [62, 64, 66, 70]) expect(shown(show(tracker, samples, s)), `${s}`).toEqual(fresh(samples, s))
  })

  it('is placed by the last sample when none comes after that instant', () => {
    const quiet = path(PUSH)
    expect(shown(fresh(quiet, 65)).pose).toEqual(poseOf(quiet, 30))
  })

  it('leaves out the other sources samples', () => {
    const others = path([{ until: 100, mps: 2 }], { every: 3, extra: { source: 'vatsim' } })
    const quiet = path(PUSH)
    const mixed = [...quiet, ...others].sort((a, b) => a.observedAt - b.observedAt)
    expect(shown(fresh(mixed, 65)).pose).toEqual(poseOf(quiet, 30))
  })

  it.each([57, 65])('fades on its own way at %s s when the aircraft moves off forward', (s) => {
    const samples = path([...PUSH, { until: s }, { until: s + 20, mps: 3 }])
    const tracker = createTugTracker()
    show(tracker, samples, s)
    const tug = shown(show(tracker, samples, s + 1.25))
    expect(tug.pose).toEqual(poseOf(samples, 55))
    expect(tug.placement.opacity).toBeCloseTo(0.5, 6)
    expect(show(tracker, samples, s + 1.6)).toBeNull()
  })

  it('fades on its own way when the aircraft is pushed again, and then a new one appears from 0', () => {
    const samples = path([...PUSH, { until: 65 }, { until: 75, mps: -SPEED }, { until: 90 }])
    const tracker = createTugTracker()
    // The push is known at 66 s less the look ahead of 1.5 s
    const before = shown(show(tracker, samples, 64.5))
    const fading = shown(show(tracker, samples, 64.75))
    expect(fading).toMatchObject({ phase: 'leaving', pose: poseOf(samples, 55) })
    expect(fading.placement.opacity).toBeCloseTo(0.5, 6)
    expect(fading.placement.rolledM).toBeGreaterThan(before.placement.rolledM)
    const anew = shown(show(tracker, samples, 65.25))
    expect(anew).toMatchObject({ phase: 'appearing', pose: poseOf(samples, 65.25) })
    expect(anew.placement.opacity).toBeCloseTo(0.25, 6)
    expect(anew.placement.rolledM).toBeCloseTo(-0.25 * SPEED, 3)
  })
})

describe('a dropped feed', () => {
  const seed = (s: number) => sample(s, 0, 0, 40, { source: 'vatsim' })
  /** The samples until s, the drop that takes them, and the VATSIM report left in their place */
  function dropAt(s: number) {
    const known = pushed.filter((p) => p.observedAt <= at(s))
    return { known, left: [seed(s)], droppedAt: known[known.length - 1].receivedAt }
  }

  it('fades a hitched tug over a second although the samples are gone', () => {
    const { known, left, droppedAt } = dropAt(20)
    const tracker = createTugTracker()
    const drawn = poseOf(known, 20)
    expect(shown(show(tracker, known, 19.5)).placement.opacity).toBe(1)
    const fading = shown(show(tracker, left, 20.7, { droppedAt, drawn }))
    expect(fading).toMatchObject({ phase: 'hitched', pose: drawn })
    expect(fading.placement.opacity).toBeCloseTo(0.5, 6)
    expect(show(tracker, left, 21.3, { droppedAt, drawn })).toBeNull()
  })

  it('lets a leaving tug go on as if nothing had happened', () => {
    const { known, left, droppedAt } = dropAt(63)
    const [tracker, undropped] = [createTugTracker(), createTugTracker()]
    show(tracker, known, 62)
    for (const s of instants(63, 82, 0.5)) {
      expect(show(tracker, left, s, { droppedAt }), `${s}`).toEqual(show(undropped, pushed, s))
    }
  })

  it('lets a leaving tug go on when the feed is back', () => {
    const { known, left, droppedAt } = dropAt(63)
    const [tracker, undropped] = [createTugTracker(), createTugTracker()]
    show(tracker, known, 62)
    show(tracker, left, 64, { droppedAt })
    for (const s of instants(66, 82, 0.5)) {
      const back = [...left, ...pushed.filter((p) => p.observedAt >= at(66) && p.observedAt <= at(s + 1))]
      expect(show(tracker, back, s, { droppedAt }), `${s}`).toEqual(show(undropped, pushed, s))
    }
  })

  it('begins a tug anew when the feed is back in mid-push', () => {
    const { known, left, droppedAt } = dropAt(20)
    const tracker = createTugTracker()
    show(tracker, known, 19.5)
    show(tracker, left, 20.5, { droppedAt })
    const back = [...left, ...pushed.filter((p) => p.observedAt >= at(24))]
    expect(show(tracker, back, 23, { droppedAt })).toBeNull()
    // Known at 25 s less the look ahead
    const anew = shown(show(tracker, back, 24, { droppedAt }))
    expect(anew.phase).toBe('appearing')
    expect(anew.placement.opacity).toBeCloseTo(0.5, 6)
    expect(Math.abs(anew.placement.rolledM)).toBeLessThan(SPEED)
  })

  it('leaves the samples to the store where that has the dropped run itself', () => {
    const { known, left, droppedAt } = dropAt(20)
    const tracker = createTugTracker()
    show(tracker, known, 19.5)
    show(tracker, left, 20.5, { droppedAt })
    const recorded = known.map((p, i) =>
      i === known.length - 1 ? { ...p, sourceEnd: { at: droppedAt + 2000, gone: false } } : p,
    )
    for (const s of [15, 20, 20.7, 22.7]) expect(show(tracker, recorded, s)).toEqual(fresh(recorded, s))
  })
})

describe('a feed dropped beside another', () => {
  const OTHERS = ['vatsim', 'adsb', 'realtraffic'] as const
  const standing = (source: AircraftObservation['source'], until: number) =>
    path([{ until }], { every: 5, extra: { source } })

  /** Hitched and whole until 25 s after the last backward step, then letting go */
  function expectUncut(tracker: TugTracker, samples: AircraftObservation[], droppedAt: number) {
    for (const s of instants(41, 54.5, 0.5)) {
      const tug = shown(show(tracker, samples, s, { droppedAt }))
      expect(tug, `${s}`).toMatchObject({ phase: 'hitched', placement: { opacity: 1 } })
    }
    expect(shown(show(tracker, samples, 56, { droppedAt })).phase).toBe('lettingGo')
  }

  it.each(OTHERS)('leaves the tug of the vNAS feed hitched when %s is dropped', (source) => {
    const tracker = createTugTracker()
    show(tracker, byTime([...pushed, ...standing(source, 40)]), 40)
    expectUncut(tracker, pushed, at(40.2))
  })

  it.each(OTHERS)('leaves it hitched in a recording of the drop of %s', (source) => {
    const run = standing(source, 40)
    const ended = run.map((p, i) => (i < run.length - 1 ? p : { ...p, sourceEnd: { at: at(40.5), gone: false } }))
    const recorded = byTime([...pushed, ...ended])
    expectUncut(createTugTracker(), recorded, at(40.2))
  })

  it('fades the tug when its own feed and another are dropped at once, whichever gave the time of the drop', () => {
    const known = pushed.filter((p) => p.observedAt <= at(20))
    const left = [sample(20, 0, 0, 40, { source: 'adsb' })]
    const drawn = poseOf(known, 20)
    for (const droppedAt of [at(15.2), at(20.2), at(20.9)]) {
      const tracker = createTugTracker()
      show(tracker, byTime([...known, ...standing('vatsim', 15)]), 19.5)
      const fading = shown(show(tracker, left, 20.7, { droppedAt, drawn }))
      expect(fading.placement.opacity).toBeCloseTo(0.5, 6)
      expect(show(tracker, left, 21.3, { droppedAt, drawn })).toBeNull()
    }
  })
})

describe('a recording shown between two live frames', () => {
  const seed = (s: number) => sample(s, 0, 0, 40, { source: 'vatsim' })
  /** The samples until s as a recording has them: an aircraft that moved ends at its last sample, one that stood later */
  function recordedRun(s: number, stood: boolean) {
    const known = pushed.filter((p) => p.observedAt <= at(s))
    const last = known[known.length - 1]
    const end = { at: stood ? last.observedAt + 800 : last.observedAt, gone: false }
    return { known, droppedAt: last.receivedAt, run: [...known.slice(0, -1), { ...last, sourceEnd: end }] }
  }

  it.each([63, 66])(
    'lets a leaving tug go on after a drop, with the feed back from 66 s, seen from %s s on',
    (from) => {
      const { known, droppedAt, run } = recordedRun(63, true)
      const [tracker, undropped] = [createTugTracker(), createTugTracker()]
      show(tracker, known, 62)
      for (const s of instants(from, 82, 0.5)) {
        const back = pushed.filter((p) => p.observedAt >= at(66) && p.observedAt <= at(s + 1))
        const expected = show(undropped, pushed, s)
        expect(show(tracker, [seed(63), ...back], s, { droppedAt }), `live ${s}`).toEqual(expected)
        expect(show(tracker, [...run, seed(63), ...back], s, { droppedAt }), `recorded ${s}`).toEqual(expected)
      }
    },
  )

  it('lets a leaving tug go on without a drop', () => {
    const [tracker, steady] = [createTugTracker(), createTugTracker()]
    for (const s of instants(56, 82, 0.5)) {
      const live = pushed.filter((p) => p.observedAt <= at(s + 1))
      const expected = show(steady, live, s)
      expect(show(tracker, live, s), `live ${s}`).toEqual(expected)
      expect(show(tracker, [...live], s), `recorded ${s}`).toEqual(expected)
    }
  })

  it.each([false, true])('fades a hitched tug as live does after a drop, an aircraft that stood: %s', (stood) => {
    const { known, droppedAt, run } = recordedRun(20, stood)
    const tracker = createTugTracker()
    show(tracker, known, 19.5)
    for (const s of [20, 20.5, 20.7, 21.1, 21.5]) {
      const drawn = poseOf(known, 20)
      const live = show(tracker, [seed(20)], s, { droppedAt, drawn })
      expect(show(tracker, [...run, seed(20)], s, { droppedAt, drawn }), `${s}`).toEqual(live)
      expect(live?.placement.opacity ?? 0).toBeCloseTo(Math.min(1, Math.max(0, 21.2 - s)), 6)
    }
  })
})

describe('a recording of several drops', () => {
  const seed = (s: number) => sample(s, 0, 0, 40, { source: 'vatsim' })

  it.each([
    { order: 'before ADS-B', stood: false, otherAt: 21.8 },
    { order: 'before ADS-B', stood: true, otherAt: 21.8 },
    { order: 'after ADS-B', stood: false, otherAt: 17.8 },
    { order: 'after ADS-B', stood: true, otherAt: 17.8 },
  ])('fades the tug as live does when its feed drops $order, an aircraft that stood: $stood', ({ stood, otherAt }) => {
    const known = pushed.filter((p) => p.observedAt <= at(20))
    const other = [0, 5, 10, 15, otherAt].map((s) => sample(s, 0, 0, 40, { source: 'adsb' }))
    const [ownDrop, otherDrop] = [at(20.2), at(otherAt) + 200]
    const droppedAt = Math.max(ownDrop, otherDrop)
    const drawn = poseOf(known, 20)
    const live = [seed(22)]
    const recorded = byTime([
      ...ended(known, { at: at(stood ? 20.8 : 20), gone: false }),
      ...ended(other, { at: at(otherAt), gone: false }),
      ...live,
    ])
    const tracker = createTugTracker()
    show(tracker, byTime([...known, ...other]), 19.5)
    show(tracker, ownDrop < otherDrop ? other : known, 19.8, { droppedAt: Math.min(ownDrop, otherDrop), drawn })
    for (const s of [20, 20.5, 20.7, 21.1, 21.5, 30]) {
      const expected = show(tracker, live, s, { droppedAt, drawn })
      expect(expected?.placement.opacity ?? 0, `live ${s}`).toBeCloseTo(Math.min(1, Math.max(0, 21.2 - s)), 6)
      expect(show(tracker, recorded, s, { droppedAt, drawn }), `recorded ${s}`).toEqual(expected)
      expect(show(tracker, live, s, { droppedAt, drawn }), `live again ${s}`).toEqual(expected)
      expect(fresh(recorded, s, { droppedAt, drawn }), `only recorded ${s}`).toEqual(expected)
    }
  })

  it('shows each tug as live did when the feed of the push drops twice', () => {
    const all = path([{ until: 10 }, { until: 60, mps: -SPEED }])
    const first = all.filter((p) => p.observedAt <= at(20))
    const second = all.filter((p) => p.observedAt >= at(24) && p.observedAt <= at(45))
    const readAt = (samples: AircraftObservation[], s: number) => samples.filter((p) => p.observedAt <= at(s + 1.5))
    /** What the store has as s is drawn */
    const liveAt = (s: number) => {
      if (s < 20) return { samples: readAt(first, s), droppedAt: null }
      if (s < 45) return { samples: [seed(20), ...readAt(second, s)], droppedAt: at(20.2) }
      return { samples: [seed(45)], droppedAt: at(45.2) }
    }
    const droppedAt = at(45.2)
    const recorded = [
      ...ended(first, { at: at(20), gone: false }),
      seed(20),
      ...ended(second, { at: at(45), gone: false }),
      seed(45),
    ]
    const tracker = createTugTracker()
    const frames = instants(12, 47, 0.5).map((s) => {
      const { samples, droppedAt: lastDrop } = liveAt(s)
      const drawn = poseOf(all, s)
      return { s, drawn, tug: show(tracker, samples, s, { droppedAt: lastDrop, drawn }) }
    })
    const opacityAt = (time: number) => frames.find(({ s }) => s === time)?.tug?.placement.opacity ?? 0
    for (const [s, opacity] of [
      [19.5, 1],
      [20.5, 0.7],
      [21.5, 0],
      [23, 0],
      [30, 1],
      [45.5, 0.7],
      [46.5, 0],
    ]) {
      expect(opacityAt(s), `live ${s}`).toBeCloseTo(opacity, 6)
    }
    for (const { s, drawn, tug } of frames) {
      expect(show(tracker, recorded, s, { droppedAt, drawn }), `recorded ${s}`).toEqual(tug)
      expect(fresh(recorded, s, { droppedAt, drawn }), `only recorded ${s}`).toEqual(tug)
    }
    const drawn = poseOf(all, 45.7)
    const again = shown(show(tracker, [seed(45)], 45.7, { droppedAt, drawn }))
    expect(again.placement.opacity).toBeCloseTo(0.5, 6)
    expect(again).toEqual(fresh(recorded, 45.7, { droppedAt, drawn }))
  })
})

describe('a drop on a clock that is not the one of the samples', () => {
  const known = pushed.filter((p) => p.observedAt <= at(20))
  const seed = sample(20, 0, 0, 40, { source: 'vatsim' })
  const drawn = poseOf(known, 20)

  /** Fades from `from` on: half gone half a second later, and gone after a second */
  function expectFade(tracker: TugTracker, samples: AircraftObservation[], from: number, droppedAt: number) {
    const fading = shown(show(tracker, samples, from + 0.5, { droppedAt, drawn }))
    expect(fading.phase).toBe('hitched')
    expect(fading.placement.opacity).toBeCloseTo(0.5, 2)
    expect(show(tracker, samples, from + 1.1, { droppedAt, drawn })).toBeNull()
  }

  it.each([
    { stepS: 30, stood: false, from: -10 },
    { stepS: 30, stood: true, from: -10 },
    { stepS: 5, stood: true, from: 15.8 },
  ])(
    'fades a recorded tug from $from s when the host clock was set back $stepS s, an aircraft that stood: $stood',
    ({ stepS, stood, from }) => {
      const moved = known.map((p) => ({ ...p, observedAt: p.observedAt - stepS * 1000 }))
      const end = { at: at((stood ? 20.8 : 20) - stepS), gone: false }
      expectFade(createTugTracker(), ended(moved, end), from, at(20.2))
    },
  )

  it.each([
    { clock: '30 s ahead', receiptS: 30.2 },
    { clock: '5 s behind', receiptS: -4.8 },
  ])('fades a tug at once in a browser whose clock is $clock, live and recorded', ({ receiptS }) => {
    const received = known.map((p) => ({ ...p, receivedAt: p.observedAt + receiptS * 1000 }))
    const droppedAt = at(20 + receiptS)
    const tracker = createTugTracker()
    show(tracker, received, 19.5)
    expectFade(tracker, [seed], 20, droppedAt)
    for (const markAt of [20, 20.8]) {
      const recorded = [...ended(received, { at: at(markAt), gone: false }), seed]
      expectFade(createTugTracker(), recorded, 20, droppedAt)
      for (const s of [20, 20.5, 21.1]) {
        const live = show(tracker, [seed], s, { droppedAt, drawn })
        expect(show(tracker, recorded, s, { droppedAt, drawn }), `${s}`).toEqual(live)
      }
    }
  })
})

describe('a recorded run that keeps the time of its mark', () => {
  const known = pushed.filter((p) => p.observedAt <= at(20))
  /** As a file is played: each sample received when it was observed */
  const played = known.map((p) => ({ ...p, receivedAt: p.observedAt, displayDelay: 0 }))

  it('leaves the tug of a file hitched when it ends at its last sample', () => {
    const samples = ended(played, { at: at(20), gone: false })
    const tracker = createTugTracker()
    for (const s of [19.5, 20.5, 21.5, 30, 44.5]) {
      expect(shown(show(tracker, samples, s)), `${s}`).toMatchObject({ phase: 'hitched', placement: { opacity: 1 } })
    }
    expect(shown(show(tracker, samples, 46)).phase).toBe('lettingGo')
  })

  it('fades the tug of a file from an end after its last sample', () => {
    const samples = ended(played, { at: at(22), gone: false })
    const tracker = createTugTracker()
    expect(shown(show(tracker, samples, 21.9)).placement.opacity).toBe(1)
    expect(shown(show(tracker, samples, 22.5)).placement.opacity).toBeCloseTo(0.5, 6)
    expect(show(tracker, samples, 23.1)).toBeNull()
  })

  it('takes the tug away at once when the aircraft was gone', () => {
    const samples = ended(known, { at: at(20.8), gone: true })
    const tracker = createTugTracker()
    expect(shown(show(tracker, samples, 20.7)).placement.opacity).toBe(1)
    expect(show(tracker, samples, 20.8)).toBeNull()
  })
})

describe('the runways', () => {
  const onRunway = { isOnRunwayAt: () => true, runwayKey: 'KOAK' }

  it('take the tug away when they are known only after the push was found', () => {
    const tracker = createTugTracker()
    expect(show(tracker, pushed, 20)).not.toBeNull()
    expect(show(tracker, pushed, 20, onRunway)).toBeNull()
  })

  it('give the tug back when the push was on none after all', () => {
    const tracker = createTugTracker()
    expect(show(tracker, pushed, 20, onRunway)).toBeNull()
    expect(show(tracker, pushed, 20, { runwayKey: 'KSFO' })).toEqual(fresh(pushed, 20))
  })
})

describe('the same tug however a frame is reached', () => {
  it('rolls its wheels on when the first samples of a long push are gone', () => {
    const samples = path([{ until: 120, mps: -SPEED, turn: 0.5 }])
    const tracker = createTugTracker()
    for (const s of instants(5, 115, 1)) {
      const stored = samples.filter((p) => p.observedAt > at(s - 40) && p.observedAt <= at(s + 1))
      const { rolledM } = shown(show(tracker, stored, s)).placement
      expect(rolledM, `${s}`).toBeCloseTo(shown(fresh(samples, s)).placement.rolledM, 1)
    }
  })

  it('shows after a scrub what a fresh tracker shows, into the push, before it and past its end', () => {
    const samples = path([...PUSH, { until: 65 }, { until: 75, mps: -SPEED }, { until: 140 }])
    const tracker = createTugTracker()
    for (const s of [70, 20, 5, 20, 64.75, 12, 58, 9, 135, 64.75, 65.25, 110, 30, 62]) {
      expect(show(tracker, samples, s), `${s}`).toEqual(fresh(samples, s))
    }
    expect(show(tracker, samples, 5)).toBeNull()
    expect(show(tracker, samples, 135)).toBeNull()
  })

  it('shows in every frame played what a fresh tracker shows, first seen in mid-push or not', () => {
    const tracker = createTugTracker()
    for (const s of instants(8, 82, 0.5)) expect(show(tracker, pushed, s), `${s}`).toEqual(fresh(pushed, s))
    expect(shown(fresh(pushed, 20))).toMatchObject({ phase: 'hitched', placement: { opacity: 1 } })
  })

  it('finds the push when a sample is added under another key', () => {
    const samples = pushed.filter((p) => p.observedAt <= at(10))
    const tracker = createTugTracker()
    expect(show(tracker, samples, 10, { samplesKey: 1 })).toBeNull()
    samples.push(...pushed.filter((p) => p.observedAt > at(10) && p.observedAt <= at(11)))
    expect(show(tracker, samples, 10, { samplesKey: 2 })).toEqual(fresh(samples, 10))
    expect(show(tracker, samples, 10, { samplesKey: 2 })).not.toBeNull()
  })
})

describe('the model on screen', () => {
  it('moves a hitched tug to another nose at once', () => {
    const tracker = createTugTracker()
    const nose = { ...NOSE }
    show(tracker, pushed, 20, { nose })
    // The caller writes the next model's nose into the same object
    Object.assign(nose, OTHER_NOSE)
    expect(show(tracker, pushed, 20, { nose })).toEqual(fresh(pushed, 20, { nose: OTHER_NOSE }))
  })

  it('does not move a leaving tug when it is swapped', () => {
    const tracker = createTugTracker()
    show(tracker, pushed, 54)
    for (const s of [56, 62.3, 70]) {
      expect(show(tracker, pushed, s, { nose: OTHER_NOSE })).toEqual(fresh(pushed, s))
    }
  })

  it('leaves out a hitched tug while it stands in for another or its nose is unknown', () => {
    const tracker = createTugTracker()
    expect(show(tracker, pushed, 20, { isStandIn: true })).toBeNull()
    expect(show(tracker, pushed, 20, { nose: null })).toBeNull()
    expect(show(tracker, pushed, 20)).toEqual(fresh(pushed, 20))
  })

  it('lets a leaving tug go on while it stands in for another or its nose is unknown', () => {
    const tracker = createTugTracker()
    show(tracker, pushed, 54)
    expect(show(tracker, pushed, 56, { isStandIn: true, nose: OTHER_NOSE })).toEqual(fresh(pushed, 56))
    expect(show(tracker, pushed, 66, { nose: null })).toEqual(fresh(pushed, 66))
    expect(fresh(pushed, 66, { isStandIn: true })).toBeNull()
  })
})

describe('the kind of tug', () => {
  it('stays through a push, and is asked for anew at the next one', () => {
    const samples = path([...PUSH, { until: 100 }, { until: 110, mps: -SPEED }])
    const tracker = createTugTracker()
    expect(shown(show(tracker, samples, 20)).kind).toBe('towBar')
    expect(shown(show(tracker, samples, 25, { typeCode: 'B77W' })).kind).toBe('towBar')
    expect(shown(show(tracker, samples, 70, { typeCode: 'B77W' })).kind).toBe('towBar')
    expect(shown(show(tracker, samples, 105, { typeCode: 'B77W' })).kind).toBe('towbarless')
  })

  it('is none for a type that gets no tug, until another type is known', () => {
    const tracker = createTugTracker()
    expect(show(tracker, pushed, 20, { typeCode: 'C172' })).toBeNull()
    expect(show(tracker, pushed, 20, { typeCode: null })).toBeNull()
    expect(shown(show(tracker, pushed, 20)).kind).toBe('towBar')
  })
})

describe('what is forgotten', () => {
  /** A leaving tug that only the memory can show: its feed is dropped and the samples are gone */
  function remembered(callsigns: string[]) {
    const tracker = createTugTracker()
    for (const callsign of callsigns) show(tracker, pushed, 62, { callsign })
    const isLeft = (callsign: string) => show(tracker, [], 63, { callsign, droppedAt: at(100.2) }) !== null
    return { tracker, isLeft }
  }

  it('is nothing by itself', () => {
    const { isLeft } = remembered(['AAL1', 'DAL2'])
    expect([isLeft('AAL1'), isLeft('DAL2')]).toEqual([true, true])
  })

  it('is one aircraft that is gone', () => {
    const { tracker, isLeft } = remembered(['AAL1', 'DAL2'])
    tracker.forget('AAL1')
    expect([isLeft('AAL1'), isLeft('DAL2')]).toEqual([false, true])
  })

  it('is every aircraft but those still there', () => {
    const { tracker, isLeft } = remembered(['AAL1', 'DAL2', 'UAL3'])
    tracker.keepOnly(new Set(['DAL2']))
    expect([isLeft('AAL1'), isLeft('DAL2'), isLeft('UAL3')]).toEqual([false, true, false])
  })

  it('is everything on clear', () => {
    const { tracker, isLeft } = remembered(['AAL1', 'DAL2'])
    tracker.clear()
    expect([isLeft('AAL1'), isLeft('DAL2')]).toEqual([false, false])
  })
})
