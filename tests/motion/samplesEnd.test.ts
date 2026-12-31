// @vitest-environment node
/**
 * vNAS sends nothing for an aircraft that stands still, and sometimes no still sample first. A taxiing aircraft whose
 * samples end moves on for 1 s at its last speed, slows over the next 3 s and stands; one whose last step was under
 * 2 kt is held at its last sample. A takeoff roll, an airborne aircraft and every other source extrapolate straight on.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FEET_TO_METERS, SAMPLES_END_GRACE_MS, SAMPLES_END_RAMP_MS } from '@/constants'
import { SOURCE_DISPLAY_DELAYS } from '@/constants/aircraft-timeline'
import type { AircraftDataSource, AircraftObservation, TimelineInterpolationResult } from '@/types/aircraft-timeline'
import { haversineDistanceFt } from '@/utils/aircraft/geoMath'
import { resetRestingHeightsForTests } from '@/utils/aircraft/restingHeight'
import { speedAtSamplesEnd, travelPastSamplesEnd } from '@/utils/aircraft/samplesEnd'
import { knotsToMps, mpsToKnots } from '@/utils/coordinates'

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const CS = 'AAL1'
const METADATA = { cid: 1, aircraftType: 'B738', transponder: '1200', departure: null, arrival: null }
const KTS = knotsToMps(1)
const LAT = 37.72
const LON = -122.22
const M_PER_DEG_LON = 111320 * Math.cos((LAT * Math.PI) / 180)
const FRAME_MS = 1000 / 60
const SILENCE_MS = 25_000
const POSITION_TOLERANCE_M = 0.05
/** Steps laid out here at 111,320 m per degree are measured by haversine at 111,195, so 15 kt reads 14.983 kt */
const MEASURED_SPEED_TOLERANCE_KTS = 0.03
/** Float noise in a position read back from degrees */
const EPSILON_M = 1e-6

// The store graph loads cold at the top level, where collection runs it with no timeout (tests/setup/hookBudget.ts).
// vnasStore loads first so the store import cycle resolves in the order the app resolves it.
const { useVnasStore } = await import('@/stores/vnasStore')
const tl = {
  ...(await import('@/stores/aircraftTimelineStore')),
  ...(await import('@/stores/timeline/vnasStillness')),
}

beforeEach(() => {
  tl.useAircraftTimelineStore.getState().clear()
  resetRestingHeightsForTests()
})

/** One eastbound sample `eastM` metres from the origin at scenario second `t`. */
function sample(source: AircraftDataSource, t: number, eastM: number, groundspeed: number): AircraftObservation {
  const observedAt = T0 + t * 1000
  return {
    latitude: LAT,
    longitude: LON + eastM / M_PER_DEG_LON,
    altitude: 10,
    heading: 90,
    groundspeed,
    groundTrack: source === 'vnas' ? 90 : null,
    headingIsTrue: true,
    onGround: true,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt,
    receivedAt: observedAt + (source === 'vnas' ? 80 : 500),
    source,
    displayDelay: SOURCE_DISPLAY_DELAYS[source],
    ...(source === 'vnas' ? { heightAboveGround: 0 } : {}),
  }
}

/** A vNAS stream at 1 Hz for seconds 0..lastT, moving east at a constant speed. */
function steadyVnas(lastT: number, speedKts: number): AircraftObservation[] {
  const out: AircraftObservation[] = []
  for (let t = 0; t <= lastT; t++) out.push(sample('vnas', t, speedKts * KTS * t, speedKts))
  return out
}

let deliveredAircraft = 0

/**
 * vNAS samples at the given [second, metres east], each with the groundspeed vnasStore stores for it: the positions go
 * through handleAircraftUpdate, as an aircraft of their own since the store keeps its speed records across a clear.
 */
function asStored(positions: [number, number][]): AircraftObservation[] {
  const callsign = `FED${deliveredAircraft++}`
  vi.useFakeTimers({ toFake: ['Date'] })
  const samples = positions.map(([t, eastM]) => {
    const unmeasured = sample('vnas', t, eastM, 0)
    vi.setSystemTime(unmeasured.receivedAt)
    useVnasStore.getState().handleAircraftUpdate({
      callsign,
      typeCode: METADATA.aircraftType,
      isHeavy: false,
      lat: unmeasured.latitude,
      lon: unmeasured.longitude,
      trueHeading: 90,
      trueGroundTrack: 90,
      altitudeTrue: 0,
      altitudeAgl: 0,
      voiceType: 1,
      timestamp: unmeasured.observedAt,
    })
    const stored = useVnasStore.getState().aircraftStates.get(callsign)
    if (!stored) throw new Error(`vnasStore stored nothing for ${callsign} at ${t} s`)
    return { ...unmeasured, groundspeed: stored.groundspeed }
  })
  vi.useRealTimers()
  tl.useAircraftTimelineStore.getState().clear()
  resetRestingHeightsForTests()
  return samples
}

/** Positions at 1 Hz from second 0: each step (kt) moves the aircraft on from the one before. */
function stepping(stepsKts: number[]): [number, number][] {
  const positions: [number, number][] = [[0, 0]]
  for (const kts of stepsKts) {
    const [t, eastM] = positions[positions.length - 1]
    positions.push([t + 1, eastM + kts * KTS])
  }
  return positions
}

function eastOf(position: { longitude: number }): number {
  return (position.longitude - LON) * M_PER_DEG_LON
}

describe('copies of one vNAS sample', () => {
  const newestStopped = (samples: AircraftObservation[]) =>
    tl.isStoppedVnasSample(samples, samples.length - 1, CS, METADATA.aircraftType)

  /** A 13 kt taxi to second 19 whose newest position is stored again at each delay (s) after it. */
  const withCopies = (...delays: number[]) => [
    ...steadyVnas(19, 13),
    ...delays.map((delay) => sample('vnas', 19 + delay, 13 * KTS * 19, 13)),
  ]

  it('a 13 kt taxi whose newest position is stored three times within 800 ms is not stopped (TC3D-650)', () => {
    expect(newestStopped(withCopies(0.4, 0.8))).toBe(false)
  })

  it('a 13 kt taxi whose newest position is stored twice within 400 ms is not stopped (TC3D-650)', () => {
    expect(newestStopped(withCopies(0.4))).toBe(false)
  })

  it('a real stop at 1 Hz, two still samples 1 s apart after a slow step, is stopped (TC3D-650)', () => {
    const moving = steadyVnas(16, 13)
    const rest = eastOf(moving[16]) + 3
    expect(newestStopped([...moving, ...[17, 18, 19].map((t) => sample('vnas', t, rest, 0))])).toBe(true)
  })
})

describe('the speed an aircraft carries past its last sample', () => {
  it.each([
    ['the last step when it is the slower one', { chordKts: 13, lastKts: 1.7, prevKts: 8.1 }, 1.7],
    ['the stored speed when the last step drops by over 10 kt', { chordKts: 13, lastKts: 0, prevKts: 13 }, 13],
    ['0 after a 9 kt drop to a still step', { chordKts: 9, lastKts: 0, prevKts: 9 }, 0],
    ['0 after a drop of exactly 10 kt', { chordKts: 13, lastKts: 0, prevKts: 10 }, 0],
    ['the stored speed with no step before the last', { chordKts: 13, lastKts: 5, prevKts: null }, 13],
    ['the stored speed with no last step', { chordKts: 13, lastKts: null, prevKts: null }, 13],
    ['the stored speed when it is the slower one', { chordKts: 5, lastKts: 7, prevKts: 6 }, 5],
  ])('is %s', (_name, speeds, expected) => {
    expect(speedAtSamplesEnd(speeds)).toBe(expected)
  })
})

describe('travel past the last sample', () => {
  const metres = (speedKts: number, elapsedS: number) =>
    knotsToMps(speedKts) *
    (travelPastSamplesEnd(speedKts, elapsedS * 1000, SAMPLES_END_GRACE_MS, SAMPLES_END_RAMP_MS).travelMs / 1000)
  const speed = (speedKts: number, elapsedS: number) =>
    travelPastSamplesEnd(speedKts, elapsedS * 1000, SAMPLES_END_GRACE_MS, SAMPLES_END_RAMP_MS).drawnSpeedKts

  it.each([
    [0, 0, 15],
    [1, 7.72, 15],
    [2.5, 16.4, 7.5],
    [4, 19.29, 0],
    [25, 19.29, 0],
  ])('at 15 kt, %d s on, is %d m at %d kt', (elapsedS, expectedM, expectedKts) => {
    expect(Math.abs(metres(15, elapsedS) - expectedM)).toBeLessThanOrEqual(0.01)
    expect(Math.abs(speed(15, elapsedS) - expectedKts)).toBeLessThanOrEqual(0.01)
  })

  it.each([1, 4])('has no step in distance or speed at %d s', (elapsedS) => {
    const step = 1e-5
    expect(Math.abs(metres(15, elapsedS + step) - metres(15, elapsedS - step))).toBeLessThan(0.001)
    expect(Math.abs(speed(15, elapsedS + step) - speed(15, elapsedS - step))).toBeLessThan(0.001)
  })

  it('is none under 2 kt, and at 2 kt covers 2.5 s of travel', () => {
    expect(travelPastSamplesEnd(1.99, 500, SAMPLES_END_GRACE_MS, SAMPLES_END_RAMP_MS)).toEqual({
      travelMs: 0,
      drawnSpeedKts: 0,
    })
    expect(travelPastSamplesEnd(2, 10_000, SAMPLES_END_GRACE_MS, SAMPLES_END_RAMP_MS)).toEqual({
      travelMs: 2500,
      drawnSpeedKts: 0,
    })
  })
})

describe('a vNAS aircraft whose samples end', () => {
  interface Frame {
    now: number
    result: TimelineInterpolationResult
  }

  function drawAt(now: number): Frame[] {
    const result = tl.useAircraftTimelineStore.getState().getInterpolatedStates(now, null).get(CS)
    return result ? [{ now, result }] : []
  }

  /** Feeds each sample once its receive time has passed and draws a 60 fps frame, up to `untilMs` after T0. */
  function run(samples: AircraftObservation[], untilMs: number): Frame[] {
    const frames: Frame[] = []
    let next = 0
    for (let f = 0; f * FRAME_MS <= untilMs; f++) {
      const now = T0 + f * FRAME_MS
      while (next < samples.length && samples[next].receivedAt <= now) {
        tl.useAircraftTimelineStore.getState().addObservation(CS, samples[next], METADATA)
        next++
      }
      frames.push(...drawAt(now))
    }
    return frames
  }

  const newestOf = (samples: AircraftObservation[]) => samples[samples.length - 1]
  const elapsedS = (f: Frame, last: AircraftObservation) => (f.result.displayTime - last.observedAt) / 1000
  const metresPast = (f: Frame, last: AircraftObservation) => eastOf(f.result) - eastOf(last)

  /** The frames drawn past the last sample while nothing follows it for `silenceMs`. */
  function silenceAfter(samples: AircraftObservation[], silenceMs: number): Frame[] {
    const last = newestOf(samples)
    const past = run(samples, last.receivedAt - T0 + silenceMs).filter((f) => f.result.displayTime > last.observedAt)
    expect(past.length, 'frames displayed past the last sample').toBeGreaterThan(60)
    expect(past.filter((f) => !f.result.isExtrapolating).length, 'frames not extrapolating').toBe(0)
    return past
  }

  const farthest = (frames: Frame[], last: AircraftObservation) => Math.max(...frames.map((f) => metresPast(f, last)))

  /** `samples` followed by one vNAS sample 1 s apart per [step speed, stored groundspeed] (kt). */
  function thenSteps(samples: AircraftObservation[], steps: [number, number][]): AircraftObservation[] {
    const out = [...samples]
    for (const [stepKts, groundspeed] of steps) {
      const prev = newestOf(out)
      out.push(sample('vnas', (prev.observedAt - T0) / 1000 + 1, eastOf(prev) + stepKts * KTS, groundspeed))
    }
    return out
  }

  /** Every frame is drawn on the straight extrapolation at the last sample's stored speed. */
  function expectStraight(frames: Frame[], last: AircraftObservation): void {
    for (const f of frames) {
      const expected = last.groundspeed * KTS * elapsedS(f, last)
      expect(Math.abs(metresPast(f, last) - expected)).toBeLessThanOrEqual(POSITION_TOLERANCE_M)
    }
  }

  /** Every frame is drawn on the straight extrapolation and reports the stored speed itself. */
  function expectAsStored(frames: Frame[], last: AircraftObservation): void {
    expectStraight(frames, last)
    expect(frames.filter((f) => f.result.groundspeed !== last.groundspeed).length, 'frames at another speed').toBe(0)
  }

  /** Every frame is drawn moving on at `speedKts` for 1 s, then slowing to a stand over 3 s. */
  function expectRamp(frames: Frame[], last: AircraftObservation, speedKts: number): void {
    for (const f of frames) {
      const x = Math.min(Math.max(elapsedS(f, last) - 1, 0), 3)
      const travelS = Math.min(elapsedS(f, last), 1) + x - (x * x) / 6
      expect(Math.abs(metresPast(f, last) - speedKts * KTS * travelS)).toBeLessThanOrEqual(POSITION_TOLERANCE_M)
      expect(Math.abs(f.result.groundspeed - speedKts * (1 - x / 3))).toBeLessThanOrEqual(
        MEASURED_SPEED_TOLERANCE_KTS,
      )
    }
  }

  /** The largest move back and the largest move between two frames, over the frames from the last sample's receipt on. */
  function frameSteps(frames: Frame[], last: AircraftObservation): { back: number; largest: number } {
    const drawn = frames.filter((f) => f.now >= last.receivedAt).map((f) => eastOf(f.result))
    const steps = drawn.slice(1).map((east, i) => east - drawn[i])
    return { back: Math.max(...steps.map((s) => -s)), largest: Math.max(...steps) }
  }

  it('row 1: a 15 kt taxi slows and stands within 19.5 m, still from 4 s on (TC3D-456)', () => {
    const samples = steadyVnas(19, 15)
    const last = newestOf(samples)
    const past = silenceAfter(samples, SILENCE_MS)
    expect(farthest(past, last)).toBeLessThanOrEqual(19.5)
    expectRamp(past, last, 15)

    const standing = past.filter((f) => elapsedS(f, last) >= 4)
    expect(standing.length).toBeGreaterThan(60)
    expect(new Set(standing.map((f) => f.result.longitude)).size, 'places it stands at').toBe(1)
    for (const { result } of standing) {
      expect(result).toMatchObject({ groundspeed: 0, groundTrack: null, verticalRate: 0, heading: 90 })
    }
    const moving = past.filter((f) => elapsedS(f, last) < 3.9)
    expect(moving.filter((f) => f.result.groundTrack !== 90).length, 'moving frames without the track').toBe(0)
  })

  it('row 2: a 15 kt taxi through a 2 s gap is drawn straight on for 1 s and never moves back (TC3D-456)', () => {
    const samples = steadyVnas(19, 15)
    const last = newestOf(samples)
    const resumed = [21, 22, 23].map((t) => sample('vnas', t, 15 * KTS * t, 15))
    const frames = run([...samples, ...resumed], newestOf(resumed).receivedAt - T0)
    const early = frames.filter(
      (f) => f.now < resumed[0].receivedAt && elapsedS(f, last) > 0 && elapsedS(f, last) <= 1,
    )
    expect(early.length).toBeGreaterThan(20)
    expectStraight(early, last)
    expect(frameSteps(frames, last).back).toBeLessThanOrEqual(EPSILON_M)
  })

  it('row 3: a 15 kt taxi through a 4 s gap never stops, moves back or jumps (TC3D-456)', () => {
    const samples = steadyVnas(19, 15)
    const last = newestOf(samples)
    const resumed = [23, 24, 25, 26].map((t) => sample('vnas', t, 15 * KTS * t, 15))
    const frames = run([...samples, ...resumed], newestOf(resumed).receivedAt - T0)
    const drawn = frames.filter((f) => f.now >= last.receivedAt)
    expect(Math.min(...drawn.map((f) => f.result.groundspeed)), 'slowest drawn speed').toBeGreaterThan(2)
    const steps = frameSteps(frames, last)
    expect(steps.back).toBeLessThanOrEqual(EPSILON_M)
    expect(steps.largest).toBeLessThanOrEqual(0.3)
  })

  it('row 4: a 29 kt taxi stands within 38 m (TC3D-456)', () => {
    const samples = steadyVnas(19, 29)
    expect(farthest(silenceAfter(samples, SILENCE_MS), newestOf(samples))).toBeLessThanOrEqual(38)
  })

  it.each([31, 140])('row 5: an aircraft steady at %d kt extrapolates straight on (TC3D-456)', (speedKts) => {
    const samples = steadyVnas(19, speedKts)
    expectAsStored(silenceAfter(samples, SILENCE_MS), newestOf(samples))
  })

  it('row 6: a takeoff roll at 20 kt gaining 3.5 kt/s never slows through a 3 s gap (TC3D-456)', () => {
    const accel = 3.5
    const start = 19 - 20 / accel
    const samples = asStored(
      Array.from({ length: 20 }, (_, t) => [t, 0.5 * accel * KTS * Math.max(0, t - start) ** 2]),
    )
    expectAsStored(silenceAfter(samples, 3000), newestOf(samples))
  })

  it('row 7: a firm stop with a 1.7 kt last step after 8.1 kt is held at its last sample (TC3D-378)', () => {
    const samples = thenSteps(steadyVnas(17, 8.1), [
      [8.1, 8.1],
      [1.7, 7.2],
    ])
    const last = newestOf(samples)
    for (const f of silenceAfter(samples, SILENCE_MS)) {
      expect(Math.abs(metresPast(f, last))).toBeLessThanOrEqual(EPSILON_M)
      expect(f.result).toMatchObject({ groundspeed: 0, groundTrack: null, verticalRate: 0, heading: 90 })
    }
  })

  it('row 8: a stop with a 2.1 kt last step after 4.4 kt stands within 2.8 m (TC3D-378)', () => {
    const samples = thenSteps(steadyVnas(17, 6), [
      [4.4, 5.5],
      [2.1, 5],
    ])
    expect(farthest(silenceAfter(samples, SILENCE_MS), newestOf(samples))).toBeLessThanOrEqual(2.8)
  })

  it('row 9: a 13 kt taxi whose newest position repeats 0.95 s later moves on at 13 kt, then slows (TC3D-456)', () => {
    const samples = [...steadyVnas(19, 13), sample('vnas', 19.95, 13 * KTS * 19, 13)]
    expectRamp(silenceAfter(samples, 3000), newestOf(samples), 13)
  })

  it('row 10: a 13 kt taxi whose older position arrives last, 1.2 s late, carries on at 13 kt (TC3D-456)', () => {
    const samples = [...steadyVnas(19, 13), sample('vnas', 19.2, 13 * KTS * 18, 13)]
    const last = newestOf(samples)
    const past = silenceAfter(samples, 3000)
    const early = past.filter((f) => elapsedS(f, last) <= 1)
    expect(early.length).toBeGreaterThan(30)
    for (const f of early) expect(Math.abs(f.result.groundspeed - 13)).toBeLessThanOrEqual(1)
    expectRamp(past, last, 13)
  })

  it('row 11: one copy of the newest position within 900 ms is not the last step (TC3D-456)', () => {
    const samples = [...steadyVnas(19, 13), sample('vnas', 19.4, 13 * KTS * 19, 13)]
    // Measured from the sample at 18 s: 1 s of travel over 1.4 s
    expectRamp(silenceAfter(samples, 3000), newestOf(samples), 13 / 1.4)
  })

  it('row 12: a 12.5 kt taxi that stopped 4.5 m on is drawn at most 12 m past there after 8 s (TC3D-456)', () => {
    const samples = steadyVnas(19, 12.5)
    const last = newestOf(samples)
    const next = sample('vnas', 27, eastOf(last) + 4.5, 0)
    const frames = run([...samples, next], next.receivedAt - T0 + 2000)
    expect(farthest(frames, next)).toBeLessThanOrEqual(12)
  })

  it('row 13: a 15 kt aircraft 40 ft above ground extrapolates straight on (TC3D-456)', () => {
    const samples = steadyVnas(19, 15).map((s) => ({ ...s, heightAboveGround: 40 * 0.3048 }))
    expectAsStored(silenceAfter(samples, SILENCE_MS), newestOf(samples))
  })

  it('row 13: a 15 kt aircraft with no height extrapolates straight on (TC3D-456)', () => {
    const samples = steadyVnas(19, 15).map(({ heightAboveGround: _height, ...rest }) => rest)
    expectAsStored(silenceAfter(samples, SILENCE_MS), newestOf(samples))
  })

  it('row 14: a 15 kt taxi with no vNAS sample 3 s earlier extrapolates straight on (TC3D-456)', () => {
    const samples = steadyVnas(2, 15)
    expectAsStored(silenceAfter(samples, SILENCE_MS), newestOf(samples))
  })

  it('row 15: a VATSIM aircraft at 15 kt extrapolates straight on (TC3D-456)', () => {
    const samples = [0, 15, 30, 45].map((t) => sample('vatsim', t, 15 * KTS * t, 15))
    expectAsStored(silenceAfter(samples, SILENCE_MS), newestOf(samples))
  })

  it('row 16: display time stepped back mid-ramp draws what it drew going forward (TC3D-456)', () => {
    const samples = steadyVnas(19, 15)
    const last = newestOf(samples)
    const forward = silenceAfter(samples, 4500)
    const end = forward[forward.length - 1]
    const back = Array.from({ length: 60 }, (_, i) => drawAt(end.now - 1500 + i * FRAME_MS)).flat()
    expect(back.length).toBe(60)
    expect(back[0].result.displayTime).toBeLessThan(end.result.displayTime - 1000)
    expect(elapsedS(back[0], last)).toBeGreaterThan(1)
    expect(elapsedS(back[0], last)).toBeLessThan(4)
    for (const f of back) {
      const i = forward.findIndex((g) => g.result.displayTime >= f.result.displayTime)
      const [a, b] = [forward[i - 1], forward[i]]
      const share =
        (f.result.displayTime - a.result.displayTime) / (b.result.displayTime - a.result.displayTime)
      const drawnBefore = eastOf(a.result) + share * (eastOf(b.result) - eastOf(a.result))
      expect(Math.abs(eastOf(f.result) - drawnBefore)).toBeLessThanOrEqual(0.01)
    }
  })

  it('row 17: a parked aircraft that creeps 1.1 m after 11 s of silence stands within 2.9 m (TC3D-456)', () => {
    const samples = asStored([
      [0, 0],
      [1, 0],
      [2, 0],
      [13, 0],
      [14, 1.1],
    ])
    const last = newestOf(samples)
    expect(last.groundspeed).toBeCloseTo(2.14, 1)
    const past = silenceAfter(samples, 21_000)
    expect(farthest(past, last)).toBeLessThanOrEqual(2.9)
    expect(past[past.length - 1].result.groundspeed).toBe(0)
  })

  it('row 18: a start and stop of 2, 8, 8 and 3 kt steps stands within 4 m (TC3D-456)', () => {
    const samples = asStored(stepping([0, 0, 0, 0, 0, 0, 2, 8, 8, 3]))
    const last = newestOf(samples)
    expect(last.groundspeed).toBeCloseTo(6.33, 1)
    const past = silenceAfter(samples, SILENCE_MS)
    expect(farthest(past, last)).toBeLessThanOrEqual(4)
    expect(past[past.length - 1].result.groundspeed).toBe(0)
  })

  it('row 19: an aircraft braking at 4 kt/s, stored at 31 kt with a 27 kt last step, stands within 35 m (TC3D-456)', () => {
    const samples = asStored(stepping([47, 47, 47, 47, 47, 43, 39, 35, 31, 27]))
    const last = newestOf(samples)
    expect(last.groundspeed).toBeGreaterThan(30)
    expect(farthest(silenceAfter(samples, SILENCE_MS), last)).toBeLessThanOrEqual(35)
  })

  it('row 20: a takeoff roll after an 8 s stop with no still sample never slows (TC3D-456)', () => {
    const taxi = stepping(Array.from({ length: 19 }, () => 12))
    const rest = taxi[19][1] + 3
    const roll = [0, 1, 2, 3].map((s): [number, number] => [27 + s, rest + 0.5 * 3.5 * KTS * s ** 2])
    const samples = asStored([...taxi, ...roll])
    expect(samples[20].groundspeed, 'the seeded speed of the first sample after the silence').toBeCloseTo(12, 1)
    expectAsStored(silenceAfter(samples, SILENCE_MS), newestOf(samples))
  })

  /** A 5 kt taxi that speeds up to a 10 kt stored speed over a last step of `lastStepKts`. */
  const gaining = (lastStepKts: number) =>
    thenSteps(steadyVnas(16, 5), [
      [7, 6],
      [9, 7],
      [lastStepKts, 10],
    ])

  it('row 21: a 5 kt gain with the last step faster than the stored speed is a roll (TC3D-456)', () => {
    const samples = gaining(12)
    expectAsStored(silenceAfter(samples, SILENCE_MS), newestOf(samples))
  })

  it('row 21: a 5 kt gain with the last step equal to the stored speed is no roll (TC3D-456)', () => {
    const samples = gaining(10)
    const last = samples[19]
    const previous = samples[18]
    const stepFt = haversineDistanceFt(previous.latitude, previous.longitude, last.latitude, last.longitude)
    last.groundspeed = mpsToKnots(stepFt * FEET_TO_METERS)
    expectRamp(silenceAfter(samples, SILENCE_MS), last, 10)
  })

  /** A taxi to second 10, silence, then samples at 18 and 19 s, the last stored at 15 kt. */
  const afterSilence = (lastStepKts: number) => {
    const taxi = steadyVnas(10, 15)
    return thenSteps([...taxi, sample('vnas', 18, eastOf(taxi[10]) + 3, 15)], [[lastStepKts, 15]])
  }

  it('row 22: with only older samples, 15 kt with a 16 kt last step is a roll from 0 (TC3D-456)', () => {
    const samples = afterSilence(16)
    expectAsStored(silenceAfter(samples, SILENCE_MS), newestOf(samples))
  })

  it('row 22: with only older samples, 15 kt with a 14 kt last step is taxiing (TC3D-456)', () => {
    const samples = afterSilence(14)
    expectRamp(silenceAfter(samples, SILENCE_MS), newestOf(samples), 15)
  })

  it('row 21: a 10 kt taxi from rest, its last step equal to the speed vnasStore stores, is no roll (TC3D-456)', () => {
    const samples = asStored(stepping([0, 0, 0, 0, 0, 0, 10, 10, 10, 10]))
    expectRamp(silenceAfter(samples, SILENCE_MS), newestOf(samples), 10)
  })

  it('row 23: a parked aircraft that creeps 2.2 m after 11 s of silence stands within 5.6 m (TC3D-456)', () => {
    const samples = asStored([
      [0, 0],
      [1, 0],
      [2, 0],
      [13, 0],
      [14, 2.2],
    ])
    const last = newestOf(samples)
    expect(last.groundspeed).toBeGreaterThan(4)
    const past = silenceAfter(samples, 21_000)
    expect(farthest(past, last)).toBeLessThanOrEqual(5.6)
    expect(past[past.length - 1].result.groundspeed).toBe(0)
  })

  it('row 24: a takeoff roll after a silent stop never slows with every sample delivered twice (TC3D-456)', () => {
    const taxi = stepping(Array.from({ length: 19 }, () => 12))
    const rest = taxi[19][1] + 3
    const roll = [0, 1, 2, 3].map((s): [number, number] => [27 + s, rest + 0.5 * 3.5 * KTS * s ** 2])
    const twice = [...taxi, ...roll].flatMap(([t, eastM]): [number, number][] => [
      [t, eastM],
      [t + 0.4, eastM],
    ])
    const samples = asStored(twice)
    expect(samples[41].groundspeed, 'the copy of the first sample after the silence').toBeCloseTo(12, 1)
    expectAsStored(silenceAfter(samples, SILENCE_MS), newestOf(samples))
  })

  /** A 5 kt taxi that speeds up to `storedKts`, its last step an 11 kt one. */
  const gainingTo = (storedKts: number) =>
    thenSteps(steadyVnas(16, 5), [
      [6, 6],
      [8, 7],
      [11, storedKts],
    ])

  it('row 25: a gain of exactly 4 kt with a faster last step is a roll (TC3D-456)', () => {
    const samples = gainingTo(9)
    expectAsStored(silenceAfter(samples, SILENCE_MS), newestOf(samples))
  })

  it('row 25: a gain of 3.9 kt with a faster last step slows and stands (TC3D-456)', () => {
    const samples = gainingTo(8.9)
    expectRamp(silenceAfter(samples, SILENCE_MS), newestOf(samples), 8.9)
  })

  it('row 26: a 7 kt gain across a 4 s gap, with no last step, is no roll (TC3D-456)', () => {
    const taxi = stepping(Array.from({ length: 10 }, () => 5))
    const samples = asStored([...taxi, [14, taxi[10][1] + 4 * 12 * KTS]])
    expect(newestOf(samples).groundspeed - samples[10].groundspeed).toBeGreaterThan(4)
    expectRamp(silenceAfter(samples, SILENCE_MS), newestOf(samples), 12)
  })

  const secondsTo = (lastT: number) => Array.from({ length: lastT + 1 }, (_, t) => t)

  /**
   * A 12 kt taxi sampled at the given seconds, then a sample at 19 s stored at 15 kt after a 17 kt step: taxiing while
   * the earlier speed is 12 kt, a roll once it is 0.
   */
  const endingAt19 = (seconds: number[]) => {
    const taxi = seconds.map((t) => sample('vnas', t, 12 * KTS * t, 12))
    return [...taxi, sample('vnas', 19, 12 * KTS * 18 + 17 * KTS, 15)]
  }

  it.each([
    ['row 27: an earlier sample exactly 3 s before', [...secondsTo(12), 16, 18]],
    ['row 27: an earlier sample exactly 6 s before', [...secondsTo(13), 18]],
    ['row 28: an earlier sample after 4.9 s of silence', [...secondsTo(8), 9.1, 14, 18]],
  ])('%s gives the earlier speed (TC3D-456)', (_name, seconds) => {
    const samples = endingAt19(seconds)
    expectRamp(silenceAfter(samples, SILENCE_MS), newestOf(samples), 15)
  })

  it.each([
    ['row 27: an earlier sample 6.1 s before', [...secondsTo(11), 12.9, 18]],
    ['row 28: an earlier sample after 5 s of silence', [...secondsTo(9), 14, 18]],
  ])('%s leaves the earlier speed 0 (TC3D-456)', (_name, seconds) => {
    const samples = endingAt19(seconds)
    expectAsStored(silenceAfter(samples, SILENCE_MS), newestOf(samples))
  })

  it('row 29: an aircraft that would be drawn at exactly 30 kt extrapolates straight on (TC3D-456)', () => {
    const samples = thenSteps(steadyVnas(18, 31), [[31, 30]])
    expectAsStored(silenceAfter(samples, SILENCE_MS), newestOf(samples))
  })

  it('row 29: an aircraft that would be drawn at 29.9 kt slows and stands (TC3D-456)', () => {
    const samples = thenSteps(steadyVnas(18, 31), [[31, 29.9]])
    expectRamp(silenceAfter(samples, SILENCE_MS), newestOf(samples), 29.9)
  })
})

describe('the height of an aircraft past its last sample', () => {
  /** The altitude (m) drawn `pastS` seconds past one 140 kt sample. */
  function altitudePast(source: AircraftDataSource, pastS: number, fields: Partial<AircraftObservation>): number {
    const last = { ...sample(source, 0, 0, 140), onGround: false, ...fields }
    const { addObservation, getInterpolatedState } = tl.useAircraftTimelineStore.getState()
    addObservation(CS, last, METADATA)
    const drawn = getInterpolatedState(CS, last.receivedAt + SOURCE_DISPLAY_DELAYS[source] + pastS * 1000)
    if (!drawn) throw new Error('the aircraft is not drawn')
    expect(drawn.displayTime).toBe(last.observedAt + pastS * 1000)
    return drawn.altitude
  }

  it.each<AircraftDataSource>(['adsb', 'realtraffic'])(
    'an extrapolated descent goes below the ellipsoid: %s',
    (source) => {
      // An answer that came as it was sent, so that display time is the delay behind now
      const answeredAt = sample(source, 0, 0, 0).receivedAt
      const observedAt = answeredAt
      const drawn = altitudePast(source, 5, { altitude: 1.5, verticalRate: -700, observedAt, answeredAt })
      expect(drawn).toBeCloseTo(-16.3, 1)
    },
  )

  it('the same descent at a high field is unchanged', () => {
    expect(altitudePast('realtraffic', 5, { altitude: 1670, verticalRate: -700 })).toBeCloseTo(1652.2, 1)
  })

  it('a vertical rate on the ground moves no height', () => {
    const rolling = { altitude: 3, verticalRate: -600, onGround: true }
    expect(altitudePast('realtraffic', 10, rolling)).toBe(3)
  })

  it.each<AircraftDataSource>(['vatsim', 'vnas'])('a source without a vertical rate keeps its height: %s', (source) => {
    expect(altitudePast(source, 5, { altitude: -20, heightAboveGround: undefined })).toBe(-20)
  })
})
