import { describe, expect, it } from 'vitest'
import { KNOTS_TO_MS } from '@/constants'
import { BLOWING_SNOW } from '@/constants/weather'
import type { Precipitation, PrecipitationState, WindState } from '@/types'
import {
  createDropRamp,
  createDropWind,
  createSnowDrift,
  DROP_BUILD_UP_S,
  DROP_CLASSES,
  DROP_THIN_OUT_S,
  type DropRamp,
  type DropTarget,
  dropFrameSeconds,
  dropTargets,
  insetDropShare,
  MAX_DROPS,
  rainDropDiameterMm,
  rainFallSpeed,
  snowFallSpeed,
  stepDropRamp,
  stepDropWind,
  stepSnowDrift,
} from '@/utils/precipitationDrops'

const FRAME_S = 1 / 60

function report(...types: Array<[Precipitation['type'], Precipitation['intensity']]>): PrecipitationState {
  return {
    active: types.length > 0,
    types: types.map(([type, intensity]) => ({ type, intensity, code: '' })),
    hasThunderstorm: false,
    blowingSnow: null,
  }
}

const rainCount = (intensity: Precipitation['intensity'], slider = 1, share = 1) =>
  dropTargets(report(['rain', intensity]), slider, share).rain.count
const snowCount = (intensity: Precipitation['intensity'], slider = 1, share = 1) =>
  dropTargets(report(['snow', intensity]), slider, share).snow.count

describe('dropTargets', () => {
  it.each([
    { intensity: 'light', rateMmH: 1, rain: 16_800, snow: 22_400 },
    { intensity: 'moderate', rateMmH: 4, rain: 63_400, snow: 84_500 },
    { intensity: 'heavy', rateMmH: 12, rain: 150_000, snow: 200_000 },
  ] as const)('draws $rain drops of $intensity rain and $snow flakes of snow', ({ intensity, rateMmH, rain, snow }) => {
    expect(Math.abs(rainCount(intensity) - rain)).toBeLessThan(100)
    expect(Math.abs(snowCount(intensity) - snow)).toBeLessThan(100)
    expect(dropTargets(report(['rain', intensity]), 1, 1).rain.rateMmH).toBe(rateMmH)
  })

  it.each([
    { kind: 'rain', count: rainCount },
    { kind: 'snow', count: snowCount },
  ])('keeps $kind at 1 to 4 to 9', ({ count }) => {
    expect(count('moderate') / count('light')).toBeCloseTo(3.77, 1)
    expect(count('heavy') / count('light')).toBeCloseTo(8.93, 1)
  })

  it.each([0.5, 1, 2])('multiplies the count by the slider at %s', (slider) => {
    expect(rainCount('moderate', slider)).toBeCloseTo(rainCount('moderate') * slider, 6)
    expect(snowCount('light', slider)).toBeCloseTo(snowCount('light') * slider, 6)
  })

  it('never asks for more than MAX_DROPS', () => {
    expect(rainCount('heavy', 2, 1)).toBe(MAX_DROPS)
    expect(snowCount('heavy', 2, 1)).toBe(MAX_DROPS)

    const both = dropTargets(report(['rain', 'heavy'], ['snow', 'heavy']), 2, 1)
    expect(both.rain.count + both.snow.count).toBeCloseTo(MAX_DROPS, 6)
    expect(both.snow.count / both.rain.count).toBeCloseTo(200 / 150, 6)
  })

  it.each([0.75, 0.45])('draws exactly %s of the share 1 rain and snow counts', (share) => {
    for (const intensity of ['light', 'moderate', 'heavy'] as const) {
      for (const slider of [0.5, 1, 2]) {
        expect(rainCount(intensity, slider, share)).toBeCloseTo(rainCount(intensity, slider, 1) * share, 6)
        expect(snowCount(intensity, slider, share)).toBeCloseTo(snowCount(intensity, slider, 1) * share, 6)
      }
    }
  })

  it.each([0.75, 0.45])('scales both kinds by %s after the cut at MAX_DROPS', (share) => {
    const both = report(['rain', 'heavy'], ['snow', 'heavy'])
    const high = dropTargets(both, 2, 1)
    const scaled = dropTargets(both, 2, share)
    expect(high.rain.count + high.snow.count).toBeCloseTo(MAX_DROPS, 6)
    expect(scaled.rain.count).toBeCloseTo(high.rain.count * share, 6)
    expect(scaled.snow.count).toBeCloseTo(high.snow.count * share, 6)
    expect(scaled.rain.count + scaled.snow.count).toBeCloseTo(MAX_DROPS * share, 6)
  })

  it('draws more heavy than moderate rain and snow at share 0.45', () => {
    expect(rainCount('heavy', 1, 0.45)).toBeGreaterThan(rainCount('moderate', 1, 0.45))
    expect(snowCount('heavy', 1, 0.45)).toBeGreaterThan(snowCount('moderate', 1, 0.45))
  })

  it.each([0.75, 0.45])('leaves rateMmH the same at share %s as at share 1', (share) => {
    for (const intensity of ['light', 'moderate', 'heavy'] as const) {
      expect(dropTargets(report(['rain', intensity]), 1, share).rain.rateMmH).toBe(
        dropTargets(report(['rain', intensity]), 1, 1).rain.rateMmH,
      )
      expect(dropTargets(report(['snow', intensity]), 1, share).snow.rateMmH).toBe(
        dropTargets(report(['snow', intensity]), 1, 1).snow.rateMmH,
      )
    }
  })

  it.each([
    { type: 'rain', kind: 'rain' },
    { type: 'drizzle', kind: 'rain' },
    { type: 'hail', kind: 'rain' },
    { type: 'unknown', kind: 'rain' },
    { type: 'snow', kind: 'snow' },
    { type: 'ice', kind: 'snow' },
  ] as const)('draws $type as $kind', ({ type, kind }) => {
    const targets = dropTargets(report([type, 'heavy']), 1, 1)
    expect(targets.rain.count > 0).toBe(kind === 'rain')
    expect(targets.snow.count > 0).toBe(kind === 'snow')
  })

  it('draws rain and snow together, each by its own intensity', () => {
    const { rain, snow } = dropTargets(report(['rain', 'light'], ['snow', 'moderate']), 1, 1)
    expect(rain.count).toBe(rainCount('light'))
    expect(snow.count).toBe(snowCount('moderate'))
  })

  it.each([
    { metar: '+RA', types: [['rain', 'heavy']] },
    {
      metar: '+RA -DZ',
      types: [
        ['rain', 'heavy'],
        ['drizzle', 'light'],
      ],
    },
    {
      metar: '-DZ +RA',
      types: [
        ['drizzle', 'light'],
        ['rain', 'heavy'],
      ],
    },
    {
      metar: '+TSRA GR',
      types: [
        ['rain', 'heavy'],
        ['hail', 'moderate'],
      ],
    },
    {
      metar: '-SN +RA',
      types: [
        ['snow', 'light'],
        ['rain', 'heavy'],
      ],
    },
  ] as Array<{ metar: string; types: Array<[Precipitation['type'], Precipitation['intensity']]> }>)(
    'draws heavy rain for $metar',
    ({ types }) => {
      const { rain } = dropTargets(report(...types), 1, 1)
      expect(rain).toEqual({ count: rainCount('heavy'), rateMmH: 12 })
    },
  )

  it('draws the heavier of two kinds of snow, in either order', () => {
    const heavy = snowCount('heavy')
    expect(dropTargets(report(['snow', 'heavy'], ['ice', 'light']), 1, 1).snow.count).toBe(heavy)
    expect(dropTargets(report(['ice', 'light'], ['snow', 'heavy']), 1, 1).snow.count).toBe(heavy)
  })

  it('asks for nothing while the report is inactive', () => {
    const { rain, snow } = dropTargets({ ...report(['rain', 'heavy']), active: false }, 1, 1)
    expect([rain.count, snow.count]).toEqual([0, 0])
  })
})

describe('insetDropShare', () => {
  it.each([
    { areaShare: null, share: 1 },
    { areaShare: Number.NaN, share: 1 },
    { areaShare: 0, share: 1 },
    { areaShare: -1, share: 1 },
    { areaShare: 1, share: 1 },
    { areaShare: 0.5, share: 1 },
    { areaShare: 0.4999, share: 0.5 },
    { areaShare: 0.15, share: 0.5 },
    { areaShare: 0.1499, share: 0.25 },
    { areaShare: 0.01, share: 0.25 },
  ])('draws $share of the drops at an area share of $areaShare', ({ areaShare, share }) => {
    expect(insetDropShare(areaShare)).toBe(share)
  })
})

describe('drop classes', () => {
  const classes = Array.from({ length: DROP_CLASSES }, (_, k) => k)

  it('falls at 4 to 7 m/s in heavy rain, larger drops faster', () => {
    const speeds = classes.map((k) => rainFallSpeed(rainDropDiameterMm(12, k)))
    expect(DROP_CLASSES).toBe(8)
    expect(speeds[0]).toBeCloseTo(4.1, 1)
    expect(speeds[7]).toBeCloseTo(6.8, 1)
    expect([...speeds].sort((a, b) => a - b)).toEqual(speeds)
  })

  it('has larger drops in heavier rain', () => {
    for (const k of classes) expect(rainDropDiameterMm(12, k)).toBeGreaterThan(rainDropDiameterMm(1, k))
  })

  it('lets snow fall at 0.9 to 1.5 m/s', () => {
    expect(snowFallSpeed(0)).toBeCloseTo(0.9)
    expect(snowFallSpeed(7)).toBeCloseTo(1.46)
  })
})

describe('dropFrameSeconds', () => {
  it.each([
    { ms: 16, expected: 0.016 },
    { ms: 250, expected: 0.25 },
    { ms: 60_000, expected: 0.25 },
    { ms: -5, expected: 0 },
  ])('counts a frame of $ms ms as $expected s', ({ ms, expected }) => {
    expect(dropFrameSeconds(ms)).toBe(expected)
  })
})

describe('stepDropRamp', () => {
  const NONE: DropTarget = { count: 0, rateMmH: 0 }
  const HEAVY: DropTarget = { count: 150_000, rateMmH: 12 }
  const LIGHT: DropTarget = { count: 16_800, rateMmH: 1 }

  /** Steps in frames of 1/64 s, which add up without rounding, and returns the count after each */
  function run(ramp: DropRamp, target: DropTarget, seconds: number): number[] {
    return Array.from({ length: seconds * 64 }, () => {
      stepDropRamp(ramp, target, 1 / 64)
      return ramp.count
    })
  }
  const largestStep = (counts: number[]) => Math.max(...counts.slice(1).map((count, i) => Math.abs(count - counts[i])))

  it('starts at nothing and builds up over 4 s', () => {
    const ramp = createDropRamp()
    expect(ramp.count).toBe(0)

    run(ramp, HEAVY, DROP_BUILD_UP_S / 2)
    expect(ramp.count).toBeCloseTo(HEAVY.count / 2)
    run(ramp, HEAVY, DROP_BUILD_UP_S / 2)

    expect(DROP_BUILD_UP_S).toBe(4)
    expect(ramp.count).toBe(HEAVY.count)
    run(ramp, HEAVY, 1)
    expect(ramp.count).toBe(HEAVY.count)
  })

  it('thins out over 5 s, the drops left keeping their size', () => {
    const ramp = createDropRamp()
    run(ramp, HEAVY, DROP_BUILD_UP_S)

    run(ramp, NONE, DROP_THIN_OUT_S - 1)
    expect(ramp.count).toBeCloseTo(HEAVY.count / 5)
    expect(ramp.rateMmH).toBe(HEAVY.rateMmH)
    run(ramp, NONE, 1)

    expect(DROP_THIN_OUT_S).toBe(5)
    expect(ramp.count).toBe(0)
  })

  it('turns round from where it stands when the rain stops halfway up, and again when it returns', () => {
    const ramp = createDropRamp()
    const counts = [...run(ramp, HEAVY, 2), ...run(ramp, NONE, 2), ...run(ramp, HEAVY, 4)]

    expect(counts[2 * 64]).toBeLessThan(counts[2 * 64 - 1])
    expect(counts[4 * 64]).toBeGreaterThan(counts[4 * 64 - 1])
    expect(largestStep(counts)).toBeLessThan(HEAVY.count / 200)
    expect(ramp.count).toBe(HEAVY.count)
  })

  it('moves from one intensity to another without a jump in count or rain rate', () => {
    const ramp = createDropRamp()
    run(ramp, LIGHT, DROP_BUILD_UP_S)
    expect(ramp.rateMmH).toBe(1)

    const counts = [ramp.count, ...run(ramp, HEAVY, 1)]
    expect(largestStep(counts)).toBeLessThan(HEAVY.count / 200)
    expect(ramp.rateMmH).toBeCloseTo(1 + 11 / 4)

    run(ramp, HEAVY, 3)
    expect([ramp.count, ramp.rateMmH]).toEqual([HEAVY.count, 12])
    run(ramp, LIGHT, DROP_THIN_OUT_S)
    expect([ramp.count, ramp.rateMmH]).toEqual([LIGHT.count, 1])
  })
})

describe('stepDropWind', () => {
  const wind = (patch: Partial<WindState> = {}): WindState => ({
    direction: 270,
    speed: 10,
    gustSpeed: null,
    isVariable: false,
    ...patch,
  })
  const half = () => 0.5

  it('leaves the drops where they are in a calm', () => {
    const state = createDropWind()
    for (let i = 0; i < 60; i++) stepDropWind(state, wind({ speed: 0 }), FRAME_S, half)
    expect(Math.hypot(state.offsetEastM, state.offsetNorthM)).toBe(0)
  })

  it.each([
    { from: 270, east: 1, north: 0 },
    { from: 0, east: 0, north: -1 },
    { from: 90, east: -1, north: 0 },
  ])('carries the drops away from a steady wind out of $from', ({ from, east, north }) => {
    const state = createDropWind()
    for (let i = 0; i < 60; i++) stepDropWind(state, wind({ direction: from }), FRAME_S, half)
    expect(state.offsetEastM).toBeCloseTo(east * 10 * KNOTS_TO_MS)
    expect(state.offsetNorthM).toBeCloseTo(north * 10 * KNOTS_TO_MS)
  })

  it('ramps a gust up and down and never moves the drops at once', () => {
    const state = createDropWind()
    const gusty = wind({ gustSpeed: 30 })
    const speeds: number[] = []
    for (let i = 0; i < 60 * 30; i++) {
      const before = state.offsetEastM
      stepDropWind(state, gusty, FRAME_S, half)
      speeds.push(state.eastMs)
      expect(state.offsetEastM - before).toBeCloseTo(state.eastMs * FRAME_S, 9)
    }

    expect(Math.min(...speeds)).toBeCloseTo(10 * KNOTS_TO_MS)
    expect(Math.max(...speeds)).toBeCloseTo(30 * KNOTS_TO_MS)
    // A gust of 2 s ramps over 0.6 s, so 20 kt take at least 36 frames.
    const steepest = Math.max(...speeds.slice(1).map((speed, i) => Math.abs(speed - speeds[i])))
    expect(steepest).toBeLessThan((20 * KNOTS_TO_MS) / 30)
  })

  it('returns to the base wind between gusts of 1 to 3 s, 2 to 8 s apart', () => {
    const state = createDropWind()
    const gusty = wind({ gustSpeed: 30 })
    const calmRuns: number[] = []
    const gustRuns: number[] = []
    let length = 0
    let gusting = true
    for (let i = 0; i < 60 * 60; i++) {
      stepDropWind(state, gusty, FRAME_S, half)
      const now = state.eastMs > 10 * KNOTS_TO_MS + 1e-9
      if (now === gusting) length++
      else {
        ;(gusting ? gustRuns : calmRuns).push(length / 60)
        gusting = now
        length = 1
      }
    }
    expect(gustRuns.length).toBeGreaterThan(3)
    for (const seconds of gustRuns.slice(1)) expect(Math.abs(seconds - 2)).toBeLessThan(0.1)
    for (const seconds of calmRuns.slice(1)) expect(Math.abs(seconds - 5)).toBeLessThan(0.1)
  })

  it('swings a variable wind smoothly within 30 degrees of its direction', () => {
    const state = createDropWind()
    // The bearing and the time of each swing are drawn in turn: 30 degrees to one side, then to the other.
    const draws = [1, 0, 0, 0]
    let drawn = 0
    const extremes = () => draws[drawn++ % draws.length]
    const bearings: number[] = []
    for (let i = 0; i < 60 * 60; i++) {
      stepDropWind(state, wind({ isVariable: true }), FRAME_S, extremes)
      expect(Math.hypot(state.eastMs, state.northMs)).toBeCloseTo(10 * KNOTS_TO_MS)
      bearings.push((Math.atan2(state.northMs, state.eastMs) * 180) / Math.PI)
    }
    expect(Math.max(...bearings)).toBeGreaterThan(20)
    expect(Math.min(...bearings)).toBeLessThan(-20)
    expect(Math.max(...bearings.map(Math.abs))).toBeLessThanOrEqual(30 + 1e-9)
    const steepest = Math.max(...bearings.slice(1).map((bearing, i) => Math.abs(bearing - bearings[i])))
    expect(steepest).toBeLessThan(1)
  })
})

describe('stepSnowDrift', () => {
  const { speeds } = BLOWING_SNOW.blowing
  const wind = (patch: Partial<WindState> = {}): WindState => ({
    direction: 270,
    speed: 20,
    gustSpeed: null,
    isVariable: false,
    ...patch,
  })
  /** Steps the drift for some seconds; the way the groups went along their axis in each frame, past the tile's end too */
  function run(drift: ReturnType<typeof createSnowDrift>, blowing: WindState, seconds: number): number[] {
    const tileM = BLOWING_SNOW.groupTileM[0]
    return Array.from({ length: Math.round(seconds / FRAME_S) }, () => {
      const before = drift.pattern.groupsM[0]
      stepSnowDrift(drift, blowing, speeds, FRAME_S)
      return (((drift.pattern.groupsM[0] - before) % tileM) + tileM) % tileM
    })
  }
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

  it.each([
    { from: 270, east: 1, north: 0 },
    { from: 0, east: 0, north: -1 },
    { from: 135, east: -Math.SQRT1_2, north: Math.SQRT1_2 },
  ])('lies along a wind out of $from and goes with it by its share', ({ from, east, north }) => {
    const drift = createSnowDrift(1)
    const gone = sum(run(drift, wind({ direction: from }), 1))
    expect(drift.pattern.axis[0]).toBeCloseTo(east, 9)
    expect(drift.pattern.axis[1]).toBeCloseTo(north, 9)
    expect(gone).toBeCloseTo(20 * KNOTS_TO_MS * speeds.groups, 6)
    expect(drift.pattern.gustsM[0]).toBeCloseTo(20 * KNOTS_TO_MS * speeds.gusts, 6)
    expect(drift.pattern.gustsM[1]).toBeCloseTo(0, 6)
  })

  it('moves no pattern at once when the wind changes, and fades to one along the new wind', () => {
    const drift = createSnowDrift(1)
    run(drift, wind(), 5)
    const shown = drift.pattern
    const before = [...shown.groupsM]
    stepSnowDrift(drift, wind({ direction: 350, speed: 35 }), speeds, FRAME_S)
    expect(drift.turned).toBe(0)
    expect(drift.before).toBe(shown)
    const frameM = 35 * KNOTS_TO_MS * FRAME_S
    // Past a tile's end an offset starts again, which shows the same place of the picture.
    const moved = (i: 0 | 1) => {
      const way = Math.abs(shown.groupsM[i] - before[i])
      return Math.min(way, BLOWING_SNOW.groupTileM[i] - way)
    }
    expect(Math.hypot(moved(0), moved(1))).toBeLessThanOrEqual(frameM)
    run(drift, wind({ direction: 350, speed: 35 }), BLOWING_SNOW.turnS + 1)
    expect(drift.turned).toBe(1)
    expect(drift.pattern.axis[1]).toBeCloseTo(-Math.cos((350 * Math.PI) / 180), 9)
  })

  it('keeps its axis in a small change, in a calm and while a variable wind swings', () => {
    const drift = createSnowDrift(1)
    run(drift, wind({ isVariable: true }), 20)
    const { pattern } = drift
    expect(Math.abs(pattern.groupsM[1])).toBeGreaterThan(0)
    run(drift, wind({ direction: 278 }), 1)
    run(drift, wind({ direction: 0, speed: 0 }), 1)
    expect(drift.pattern).toBe(pattern)
  })

  it('stands still in a calm', () => {
    const drift = createSnowDrift(1)
    expect(sum(run(drift, wind({ direction: 0, speed: 0 }), 2))).toBe(0)
  })

  it('goes faster in the gusts, the same ones for the same seed', () => {
    const gusty = wind({ gustSpeed: 35 })
    const gone = run(createSnowDrift(5), gusty, 30)
    expect(Math.min(...gone)).toBeCloseTo(20 * KNOTS_TO_MS * speeds.groups * FRAME_S, 6)
    expect(Math.max(...gone)).toBeCloseTo(35 * KNOTS_TO_MS * speeds.groups * FRAME_S, 6)
    expect(run(createSnowDrift(5), gusty, 30)).toEqual(gone)
  })

  it('keeps the offsets within a tile however long it blows', () => {
    const drift = createSnowDrift(1)
    for (let i = 0; i < 5000; i++) stepSnowDrift(drift, wind({ isVariable: true }), speeds, 1)
    const { gustsM, groupsM } = drift.pattern
    for (const [gone, tileM] of [
      [gustsM, BLOWING_SNOW.gustTileM],
      [groupsM, BLOWING_SNOW.groupTileM],
    ]) {
      expect(gone.every((value, i) => value >= 0 && value < tileM[i])).toBe(true)
    }
  })
})
