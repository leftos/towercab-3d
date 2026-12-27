import { describe, expect, it } from 'vitest'
import { THUNDERSTORM_CESSATION_DELAY, THUNDERSTORM_ONSET_DELAY, WEATHER_STAGE_PRESETS } from '@/constants'
import {
  cameraJumped,
  cloudForFlash,
  createFlash,
  flashBearing,
  flashSetting,
  flashStrength,
  flashStrokes,
  type LightningStepInput,
  type LightningTimeline,
  NO_LIGHTNING,
  nextFlashStart,
  nextStormState,
  type StormState,
  seededRandom,
  stepLightning,
} from '@/utils/lightning'

const CALM: StormState = { active: false, pendingSinceMs: null }
const STORM: StormState = { active: true, pendingSinceMs: null }
const ONSET_MS = THUNDERSTORM_ONSET_DELAY * 1000
const CESSATION_MS = THUNDERSTORM_CESSATION_DELAY * 1000

/** Smallest angle between two bearings, in degrees */
function angleBetween(a: number, b: number): number {
  return Math.abs(((a - b + 540) % 360) - 180)
}

describe('seededRandom', () => {
  it('repeats its draws for a seed and stays within 0 to 1', () => {
    const draws = (seed: number) => Array.from({ length: 50 }, seededRandom(seed))
    expect(draws(7)).toEqual(draws(7))
    expect(draws(7)).not.toEqual(draws(8))
    expect(draws(7).every((value) => value >= 0 && value < 1)).toBe(true)
  })
})

describe('nextFlashStart', () => {
  it('falls 4 to 12 seconds after the previous start, spread over the whole range', () => {
    const random = seededRandom(1)
    const gaps = Array.from({ length: 1000 }, () => nextFlashStart(5000, random) - 5000)
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(4000)
    expect(Math.max(...gaps)).toBeLessThanOrEqual(12000)
    expect(Math.min(...gaps)).toBeLessThan(4100)
    expect(Math.max(...gaps)).toBeGreaterThan(11900)
    expect(gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length).toBeCloseTo(8000, -3)
  })
})

describe('flashStrokes', () => {
  it('gives 1 to 3 strokes 180 ms apart, each further one with chance 0.3 and strength 0.6 to 1', () => {
    const random = seededRandom(2)
    const flashes = Array.from({ length: 10000 }, () => flashStrokes(random))
    for (const strokes of flashes) {
      expect(strokes.map((stroke) => stroke.atMs)).toEqual([0, 180, 360].slice(0, strokes.length))
      expect(strokes[0].strength).toBe(1)
      expect(strokes.every(({ strength }) => strength >= 0.6 && strength <= 1)).toBe(true)
    }
    const several = flashes.filter((strokes) => strokes.length > 1)
    expect(several.length / flashes.length).toBeCloseTo(0.3, 1)
    expect(several.filter((strokes) => strokes.length === 3).length / several.length).toBeCloseTo(0.3, 1)
  })
})

describe('flashBearing', () => {
  const inViewShare = (headingDeg: number) => {
    const random = seededRandom(3)
    const view = { headingDeg, horizontalFovDeg: 60 }
    const bearings = Array.from({ length: 10000 }, () => flashBearing(view, random))
    expect(bearings.every((bearing) => bearing >= 0 && bearing < 360)).toBe(true)
    return bearings.filter((bearing) => angleBetween(bearing, headingDeg) <= 30).length / bearings.length
  }

  it('falls in a 60 degree view for an even chance plus the share of the full circle', () => {
    const share = inViewShare(120)
    expect(share).toBeGreaterThan(0.55)
    expect(share).toBeLessThan(0.62)
  })

  it('wraps a view across north', () => {
    const share = inViewShare(350)
    expect(share).toBeGreaterThan(0.55)
    expect(share).toBeLessThan(0.62)
  })
})

describe('createFlash', () => {
  it('falls 2 to 20 km out, at the bearing asked for when there is one', () => {
    const random = seededRandom(4)
    const view = { headingDeg: 0, horizontalFovDeg: 60 }
    const flashes = Array.from({ length: 1000 }, () => createFlash({ startMs: 0, bearingDeg: -90, view, random }))
    expect(flashes.every(({ distanceM }) => distanceM >= 2000 && distanceM <= 20000)).toBe(true)
    expect(flashes.every(({ bearingDeg }) => bearingDeg === 270)).toBe(true)
  })
})

describe('flashStrength', () => {
  const flash = {
    startMs: 1000,
    bearingDeg: 0,
    distanceM: 5000,
    strokes: [
      { atMs: 0, strength: 1 },
      { atMs: 180, strength: 0.8 },
    ],
  }

  it('is 0 before the start and after the last stroke has died', () => {
    expect(flashStrength(flash, 999)).toBe(0)
    expect(flashStrength(flash, 3000)).toBe(0)
  })

  it("is dark while the clock stands before the flash's start", () => {
    expect(flashStrength(flash, 0)).toBe(0)
    expect(flashStrength(flash, flash.startMs - 0.001)).toBe(0)
  })

  it('jumps up at each stroke and falls to 1/e in 110 ms', () => {
    expect(flashStrength(flash, 1000)).toBe(1)
    expect(flashStrength(flash, 1110)).toBeCloseTo(Math.exp(-1), 6)
    expect(flashStrength(flash, 1180)).toBeCloseTo(0.8, 6)
  })
})

describe('nextStormState', () => {
  it('starts once a storm has been reported for the onset delay', () => {
    const pending = nextStormState(CALM, { hasThunderstorm: true, nowMs: 0, instantChange: false })
    expect(pending.active).toBe(false)
    const input = { hasThunderstorm: true, instantChange: false }
    expect(nextStormState(pending, { ...input, nowMs: ONSET_MS - 1 }).active).toBe(false)
    expect(nextStormState(pending, { ...input, nowMs: ONSET_MS })).toEqual(STORM)
  })

  it('ends once no storm has been reported for the cessation delay', () => {
    const input = { hasThunderstorm: false, instantChange: false }
    const ending = nextStormState(STORM, { ...input, nowMs: 0 })
    expect(nextStormState(ending, { ...input, nowMs: CESSATION_MS - 1 }).active).toBe(true)
    expect(nextStormState(ending, { ...input, nowMs: CESSATION_MS })).toEqual(CALM)
  })

  it('goes on when the storm returns within the cessation delay, and counts a later end afresh', () => {
    const ending = nextStormState(STORM, { hasThunderstorm: false, nowMs: 0, instantChange: false })
    const back = nextStormState(ending, { hasThunderstorm: true, nowMs: 7000, instantChange: false })
    expect(back).toEqual(STORM)
    const again = nextStormState(back, { hasThunderstorm: false, nowMs: 7500, instantChange: false })
    expect(nextStormState(again, { hasThunderstorm: false, nowMs: 9000, instantChange: false }).active).toBe(true)
  })

  it('takes the reported weather at once on an instant change', () => {
    expect(nextStormState(CALM, { hasThunderstorm: true, nowMs: 0, instantChange: true })).toEqual(STORM)
    expect(nextStormState(STORM, { hasThunderstorm: false, nowMs: 0, instantChange: true })).toEqual(CALM)
  })
})

describe('cameraJumped', () => {
  it('is true past about 5 NM, east-west distances shrunk by the latitude', () => {
    expect(cameraJumped({ lat: 60, lon: 0 }, { lat: 60.08, lon: 0 })).toBe(false)
    expect(cameraJumped({ lat: 60, lon: 0 }, { lat: 60.09, lon: 0 })).toBe(true)
    expect(cameraJumped({ lat: 60, lon: 0 }, { lat: 60, lon: 0.16 })).toBe(false)
    expect(cameraJumped({ lat: 60, lon: 0 }, { lat: 60, lon: 0.17 })).toBe(true)
  })
})

describe('cloudForFlash', () => {
  const HERE = { eastM: 0, northM: 0 }
  /** The place this far from the camera in this direction */
  function place(bearingDeg: number, distanceM: number) {
    const bearing = (bearingDeg * Math.PI) / 180
    return { eastM: Math.sin(bearing) * distanceM, northM: Math.cos(bearing) * distanceM }
  }
  const find = (flashDeg: number, clouds: ReturnType<typeof place>[]) =>
    cloudForFlash({ clouds, camera: HERE, flash: place(flashDeg, 9000), center: HERE, radiusM: 100000 })

  it('takes a cloud on the bearing at 15 km', () => {
    expect(find(0, [place(0, 15000)])).toEqual(place(0, 15000))
  })

  it('takes one ahead at 18 km over the nearest one, behind the camera', () => {
    expect(find(90, [place(270, 3000), place(95, 18000)])).toEqual(place(95, 18000))
  })

  it('takes no cloud nearer than 2 km, on top of the camera', () => {
    expect(find(0, [place(0, 1999)])).toBeNull()
    expect(find(0, [place(0, 2000)])).toEqual(place(0, 2000))
    expect(find(0, [place(0, 300), place(10, 8000)])).toEqual(place(10, 8000))
  })

  it('stays where only clouds past 20 km are', () => {
    expect(find(0, [place(0, 20100), place(10, 30000)])).toBeNull()
    expect(find(0, [place(0, 19900)])).toEqual(place(0, 19900))
  })

  it('stays where the only cloud is 31 degrees off, or there is none', () => {
    expect(find(0, [place(31, 9000)])).toBeNull()
    expect(find(0, [place(329, 9000)])).toBeNull()
    expect(find(0, [place(29, 9000)])).toEqual(place(29, 9000))
    expect(find(0, [])).toBeNull()
  })

  it('takes only clouds within the drawn radius, 40 km at Low', () => {
    const from = (radiusM: number) =>
      cloudForFlash({
        clouds: [{ eastM: 45000, northM: 0 }],
        camera: { eastM: 30000, northM: 0 },
        flash: { eastM: 39000, northM: 0 },
        center: HERE,
        radiusM,
      })
    expect(WEATHER_STAGE_PRESETS.low.radius).toBe(40000)
    expect(from(WEATHER_STAGE_PRESETS.low.radius)).toBeNull()
    expect(from(WEATHER_STAGE_PRESETS.high.radius)).toEqual({ eastM: 45000, northM: 0 })
  })

  it('takes the nearer of two on nearly the same bearing, else the one nearest the bearing', () => {
    expect(find(0, [place(5, 12000), place(5.5, 7000)])).toEqual(place(5.5, 7000))
    expect(find(0, [place(5, 12000), place(10, 7000)])).toEqual(place(5, 12000))
  })

  it('measures the bearing across north', () => {
    expect(find(359, [place(4, 8000), place(340, 8000)])).toEqual(place(4, 8000))
  })
})

describe('flashSetting', () => {
  it('puts the flash inside the top layer, with no sky glow', () => {
    const layers = [
      { base: 762, thickness: 450, coverage: 0.6875, form: 'stratocumulus' as const, capped: false },
      { base: 1371.6, thickness: 600, coverage: 1, form: 'stratocumulus' as const, capped: false },
    ]
    expect(flashSetting(layers)).toEqual({ flashHeightM: 1371.6 + 0.45 * 600, skyGlowPeak: 0 })
  })

  it('puts the flash inside the cumulonimbus, under a higher layer', () => {
    const cb = { base: 762, thickness: 1700, coverage: 0.4375, form: 'cumulonimbus' as const, capped: true }
    const tcu = { base: 600, thickness: 3000, coverage: 0.1875, form: 'toweringCumulus' as const, capped: false }
    const above = { base: 2700, thickness: 450, coverage: 0.6875, form: 'stratocumulus' as const, capped: false }
    expect(flashSetting([tcu, cb, above]).flashHeightM).toBeCloseTo(762 + 0.45 * 1700, 6)
    expect(flashSetting([tcu, above]).flashHeightM).toBeCloseTo(2700 + 0.45 * 450, 6)
  })

  it('puts it at 1,800 m with the sky glow when no layer is drawn', () => {
    expect(flashSetting([])).toEqual({ flashHeightM: 1800, skyGlowPeak: 0.35 })
  })

  const few = { base: 600, thickness: 250, coverage: 0.1875, form: 'cumulus' as const, capped: false }
  const sct = { base: 914, thickness: 350, coverage: 0.4375, form: 'cumulus' as const, capped: false }
  const bkn = { base: 1500, thickness: 450, coverage: 0.6875, form: 'stratocumulus' as const, capped: false }
  it.each([
    ['FEW only', [few], 0.35, 600 + 0.45 * 250],
    ['SCT only', [sct], 0.35, 914 + 0.45 * 350],
    ['SCT under BKN', [sct, bkn], 0, 1500 + 0.45 * 450],
  ])('adds the sky glow unless a layer is broken or more: %s', (_name, layers, skyGlowPeak, flashHeightM) => {
    expect(flashSetting(layers)).toEqual({ flashHeightM, skyGlowPeak })
  })
})

describe('stepLightning', () => {
  const random = seededRandom(5)
  const step = (previous: LightningTimeline, change: Partial<LightningStepInput>) =>
    stepLightning(previous, {
      nowMs: 0,
      hasThunderstorm: true,
      instantChange: false,
      enabled: true,
      request: null,
      view: () => ({ headingDeg: 0, horizontalFovDeg: 60 }),
      random,
      ...change,
    })
  const started = step(NO_LIGHTNING, { instantChange: true })
  const lit = step(started, { nowMs: 12000 })

  it('plans the first flash when the storm starts, and starts it when it is due', () => {
    expect(started.flash).toBeNull()
    expect(started.nextStartMs).toBeGreaterThanOrEqual(4000)
    expect(step(started, { nowMs: (started.nextStartMs ?? 0) - 1 }).flash).toBeNull()
    expect(lit.flash?.startMs).toBe(12000)
    expect(lit.nextStartMs).toBeGreaterThanOrEqual(16000)
    expect(lit.nextStartMs).toBeLessThanOrEqual(24000)
  })

  it('keeps the same flash until it has died, then drops it', () => {
    expect(step(lit, { nowMs: 12100 }).flash).toBe(lit.flash)
    expect(step(lit, { nowMs: 14000 }).flash).toBeNull()
  })

  it.each([
    ['lightning is off', { enabled: false }],
    ['the change is instant', { instantChange: true }],
    ['the change is instant and ends the storm', { instantChange: true, hasThunderstorm: false }],
  ])('drops the flash in progress when %s', (_reason, change) => {
    expect(step(lit, { nowMs: 12050, ...change }).flash).toBeNull()
  })

  it('keeps no plan while off or without a storm', () => {
    expect(step(lit, { nowMs: 12050, enabled: false }).nextStartMs).toBeNull()
    expect(step(lit, { nowMs: 12050, instantChange: true, hasThunderstorm: false }).nextStartMs).toBeNull()
  })

  it('starts a requested flash at once, at its bearing', () => {
    const requested = step(started, { nowMs: 100, request: { bearingDeg: 290 } })
    expect(requested.flash).toMatchObject({ startMs: 100, bearingDeg: 290 })
  })
})
