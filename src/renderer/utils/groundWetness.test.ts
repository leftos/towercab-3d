import { describe, expect, it } from 'vitest'
import type { PrecipitationState } from '@/types'
import {
  type GroundWetness,
  groundRainRate,
  nextGroundWetness,
  steadyWetness,
  stepGroundWetness,
  type WetnessWeather,
} from '@/utils/groundWetness'

const HEAVY = 12
const LIGHT = 1

/** Steps for `seconds` in frames of `dtS`, collecting every value on the way */
function run(from: number, rateMmH: number, seconds: number, dtS = 0.5): number[] {
  const values = [from]
  for (let i = 0; i < seconds / dtS; i++) values.push(stepGroundWetness(values[i], rateMmH, dtS))
  return values
}

const falling = (type: PrecipitationState['types'][number]['type'], active = true): PrecipitationState => ({
  active,
  types: [{ type, intensity: 'heavy', code: 'X' }],
  hasThunderstorm: false,
})

describe('steadyWetness', () => {
  it.each([
    [0, 0],
    [1, 0.6],
    [4, 0.97],
    [12, 1],
  ])('gives %s mm/h a wetness of %s', (rate, wetness) => {
    expect(steadyWetness(rate)).toBeCloseTo(wetness, 2)
  })

  it('is exactly 0 without rain', () => {
    expect(steadyWetness(0)).toBe(0)
  })
})

describe('groundRainRate', () => {
  it('takes the rate the drops are drawn at', () => {
    expect(groundRainRate(falling('rain'))).toBe(12)
    expect(groundRainRate(falling('drizzle'))).toBe(12)
  })

  it.each(['snow', 'ice'] as const)('gives 0 for %s', (type) => {
    expect(groundRainRate(falling(type))).toBe(0)
  })

  it('counts the rain in a mix with snow, and nothing when no precipitation is active', () => {
    const mix = falling('snow')
    mix.types.push({ type: 'rain', intensity: 'light', code: '-RA' })
    expect(groundRainRate(mix)).toBe(1)
    expect(groundRainRate(falling('rain', false))).toBe(0)
  })
})

describe('stepGroundWetness', () => {
  it('goes from dry to full in 60 s of heavy rain, at a constant pace', () => {
    const values = run(0, HEAVY, 60)
    expect(values[60]).toBeCloseTo(0.5, 6)
    expect(values[118]).toBeLessThan(0.99)
    expect(values[120]).toBeCloseTo(1, 4)
  })

  it('goes from full to dry in 600 s, at a constant pace', () => {
    const values = run(1, 0, 600)
    expect(values[600]).toBeCloseTo(0.5, 6)
    expect(values[1190]).toBeGreaterThan(0)
    expect(values[1200]).toBeCloseTo(0, 6)
    expect(run(1, 0, 601).at(-1)).toBe(0)
  })

  it('never passes its target from either side', () => {
    expect(stepGroundWetness(0.59, LIGHT, 1)).toBe(steadyWetness(LIGHT))
    expect(stepGroundWetness(0.6035, LIGHT, 1)).toBeGreaterThanOrEqual(steadyWetness(LIGHT))
    expect(Math.max(...run(0, LIGHT, 120))).toBe(steadyWetness(LIGHT))
    expect(Math.min(...run(1, LIGHT, 600))).toBe(steadyWetness(LIGHT))
  })

  it('dries down to what light rain holds after heavy rain, and stops there', () => {
    const values = run(1, LIGHT, 400)
    expect(values.at(-1)).toBeCloseTo(0.6, 2)
    expect(values.at(-1)).toBe(values.at(-20))
  })

  it('counts all the time since the last frame, and none when it runs backwards', () => {
    expect(stepGroundWetness(0, HEAVY, 30)).toBeCloseTo(0.5, 9)
    expect(stepGroundWetness(1, 0, 300)).toBeCloseTo(0.5, 9)
    expect(stepGroundWetness(0.5, HEAVY, -30)).toBe(0.5)
    expect(stepGroundWetness(0.5, 0, -30)).toBe(0.5)
  })
})

describe('nextGroundWetness', () => {
  const SFO = { lat: 37.62, lon: -122.38 }
  const LAX = { lat: 33.94, lon: -118.4 }
  const rain: WetnessWeather = {
    airportIcao: 'KSFO',
    cameraPosition: SFO,
    fetchTimeMs: 1000,
    hasWeather: true,
    rainRateMmH: HEAVY,
  }
  const cleared = { ...rain, cameraPosition: null, fetchTimeMs: 0, hasWeather: false, rainRateMmH: 0 }
  const full = steadyWetness(HEAVY)
  const wetKsfo = (): GroundWetness => nextGroundWetness(null, rain, 0)

  it('starts at the steady wetness when the weather is already there', () => {
    expect(wetKsfo()).toMatchObject({ wetness: full, airportIcao: 'KSFO', settled: true })
  })

  it('starts dry and waits when no weather has come yet, then jumps to the first', () => {
    const none = { ...rain, fetchTimeMs: 0, hasWeather: false, rainRateMmH: 0 }
    const waiting = nextGroundWetness(null, none, 0)
    expect(waiting).toMatchObject({ wetness: 0, settled: false })
    expect(nextGroundWetness(nextGroundWetness(waiting, none, 1), rain, 0.016)).toMatchObject({
      wetness: full,
      settled: true,
    })
  })

  it('is dry after a switch until the new airport has weather, then jumps to its rain', () => {
    const switched = nextGroundWetness(wetKsfo(), { ...rain, airportIcao: 'KOAK' }, 1)
    expect(switched).toMatchObject({ wetness: 0, airportIcao: 'KOAK', settled: false })
    const waited = nextGroundWetness(switched, { ...rain, airportIcao: 'KOAK' }, 1)
    expect(waited).toMatchObject({ wetness: 0, settled: false })
    const here = { ...rain, airportIcao: 'KOAK', fetchTimeMs: 2000, rainRateMmH: LIGHT }
    expect(nextGroundWetness(waited, here, 0.016)).toMatchObject({ wetness: steadyWetness(LIGHT), settled: true })
  })

  it('settles at once when the switch and its first weather come together', () => {
    const here = { ...rain, airportIcao: 'KOAK', fetchTimeMs: 2000 }
    expect(nextGroundWetness(wetKsfo(), here, 0.016)).toMatchObject({ wetness: full, settled: true })
  })

  it('stays dry after a switch to an airport whose weather is dry, and ramps from then on', () => {
    const switched = nextGroundWetness(wetKsfo(), { ...rain, airportIcao: 'KOAK' }, 1)
    const dry = { ...rain, airportIcao: 'KOAK', fetchTimeMs: 2000, rainRateMmH: 0 }
    const settled = nextGroundWetness(switched, dry, 1)
    expect(settled).toMatchObject({ wetness: 0, settled: true })
    expect(nextGroundWetness(settled, { ...dry, fetchTimeMs: 3000, rainRateMmH: HEAVY }, 1).wetness).toBeCloseTo(1 / 60)
  })

  it.each(['KOAK', null])('goes dry on a switch from %s to another airport, until its own weather comes', (from) => {
    const before = nextGroundWetness(null, { ...rain, airportIcao: from }, 0)
    const switched = nextGroundWetness(before, { ...rain, cameraPosition: LAX }, 1)
    expect(switched).toMatchObject({ wetness: 0, settled: false })
    expect(nextGroundWetness(switched, { ...rain, fetchTimeMs: 2000 }, 1)).toMatchObject({
      wetness: full,
      settled: true,
    })
  })

  it('stays wet when the airport is let go where the camera is, and ramps on with the rain', () => {
    const free = nextGroundWetness(wetKsfo(), { ...rain, airportIcao: null, rainRateMmH: 0 }, 60)
    expect(free).toMatchObject({ airportIcao: null, settled: true })
    expect(free.wetness).toBeCloseTo(full - 0.1, 9)
    const next = nextGroundWetness(free, { ...rain, airportIcao: null, fetchTimeMs: 2000 }, 3)
    expect(next.wetness).toBeCloseTo(full - 0.05, 9)
  })

  it.each(['KSFO', null])('holds its wetness on a camera jump from %s to no airport until the next weather', (from) => {
    const before = nextGroundWetness(null, { ...rain, airportIcao: from }, 0)
    const away = { ...rain, airportIcao: null, cameraPosition: LAX, rainRateMmH: 0 }
    const jumped = nextGroundWetness(before, away, 60)
    expect(jumped).toMatchObject({ wetness: full, settled: false })
    const waited = nextGroundWetness(jumped, away, 60)
    expect(waited).toMatchObject({ wetness: full, settled: false })
    expect(nextGroundWetness(waited, { ...away, fetchTimeMs: 2000 }, 0.016)).toMatchObject({
      wetness: 0,
      settled: true,
    })
  })

  it('takes no notice of a camera jump with an airport selected', () => {
    const jumped = nextGroundWetness(wetKsfo(), { ...rain, cameraPosition: LAX, rainRateMmH: 0 }, 60)
    expect(jumped.settled).toBe(true)
    expect(jumped.wetness).toBeCloseTo(full - 0.1, 9)
  })

  it('goes on drying once the store is cleared, and takes the next weather at once', () => {
    const drying = nextGroundWetness(wetKsfo(), cleared, 60)
    expect(drying.settled).toBe(false)
    expect(drying.wetness).toBeCloseTo(full - 0.1, 9)
    const later = nextGroundWetness(drying, cleared, 60)
    expect(later.wetness).toBeCloseTo(full - 0.2, 9)
    expect(nextGroundWetness(later, { ...rain, fetchTimeMs: 2000 }, 0.016)).toMatchObject({
      wetness: full,
      settled: true,
    })
  })

  it('counts half an hour without frames: dry if the rain stopped, soaked if it rains', () => {
    const dry = nextGroundWetness(wetKsfo(), { ...rain, fetchTimeMs: 2000, rainRateMmH: 0 }, 1800)
    expect(dry.wetness).toBe(0)
    expect(nextGroundWetness(dry, { ...rain, fetchTimeMs: 3000 }, 1800).wetness).toBe(full)
  })

  it('sees no jump while a camera position is unknown, and none lost by it', () => {
    const free = { ...rain, airportIcao: null }
    const placeless = nextGroundWetness(null, { ...free, cameraPosition: null }, 0)
    expect(nextGroundWetness(placeless, { ...free, cameraPosition: LAX }, 1).settled).toBe(true)
    const unknown = nextGroundWetness(nextGroundWetness(null, free, 0), { ...free, cameraPosition: null }, 1)
    expect(unknown.settled).toBe(true)
    expect(nextGroundWetness(unknown, { ...free, cameraPosition: LAX }, 1).settled).toBe(false)
  })

  it('does not take a cleared store for the weather of a new airport', () => {
    const waiting = nextGroundWetness(wetKsfo(), { ...cleared, airportIcao: 'KOAK' }, 1)
    expect(waiting.settled).toBe(false)
    expect(nextGroundWetness(waiting, { ...rain, airportIcao: 'KOAK', fetchTimeMs: 5000 }, 1).wetness).toBe(full)
  })

  it('ramps and never jumps on another write for the same airport', () => {
    const next = nextGroundWetness(wetKsfo(), { ...rain, fetchTimeMs: 2000, rainRateMmH: 0 }, 1)
    expect(next.wetness).toBeCloseTo(full - 1 / 600, 9)
    const again = nextGroundWetness(next, { ...rain, fetchTimeMs: 3000 }, 0)
    expect(again.wetness).toBe(next.wetness)
  })
})
