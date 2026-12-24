import { describe, expect, it } from 'vitest'
import { NIGHT_BRIGHTNESS_MIN, SUN_ELEVATION_CIVIL_TWILIGHT, SUN_ELEVATION_DAY } from '@/constants'
import { cabNightFactor, facadeNightAt, nightBrightness, surfaceLight } from './nightBrightness'

const INTENSITY = 0.7
const NIGHT_FLOOR = NIGHT_BRIGHTNESS_MIN + (1 - INTENSITY) * (1 - NIGHT_BRIGHTNESS_MIN)

describe('cabNightFactor', () => {
  it('is 1 by day', () => {
    expect(cabNightFactor(20, INTENSITY, true)).toBe(1)
    expect(cabNightFactor(SUN_ELEVATION_DAY, INTENSITY, true)).toBe(1)
  })

  it('is the curve floor in deep night', () => {
    expect(cabNightFactor(-40, INTENSITY, true)).toBeCloseTo(NIGHT_FLOOR, 12)
    expect(cabNightFactor(-40, 1, true)).toBeCloseTo(NIGHT_BRIGHTNESS_MIN, 12)
  })

  it('falls through twilight between day and the floor', () => {
    const twilight = cabNightFactor(SUN_ELEVATION_CIVIL_TWILIGHT / 2, INTENSITY, true)
    expect(twilight).toBeLessThan(1)
    expect(twilight).toBeGreaterThan(NIGHT_FLOOR)
  })

  it('is 1 when night darkening is off, whatever the sun', () => {
    expect(cabNightFactor(-40, INTENSITY, false)).toBe(1)
    expect(cabNightFactor(-3, INTENSITY, false)).toBe(1)
  })

  it('is 1 before the sun elevation is known', () => {
    expect(cabNightFactor(null, INTENSITY, true)).toBe(1)
  })

  it('matches the imagery darkening curve', () => {
    for (const elevation of [5, -2, -7, -13, -25]) {
      expect(cabNightFactor(elevation, INTENSITY, true)).toBe(nightBrightness(elevation, INTENSITY))
    }
  })
})

describe('facadeNightAt', () => {
  it('is 0 by day and 1 at night', () => {
    expect(facadeNightAt(10)).toBe(0)
    expect(facadeNightAt(-20)).toBe(1)
  })

  it('is halfway where the sun elevation sine is halfway along the curve', () => {
    const elevation = (Math.asin(-0.035) * 180) / Math.PI

    expect(facadeNightAt(elevation)).toBeCloseTo(0.5, 12)
  })
})

describe('surfaceLight', () => {
  const base = {
    lightingEnabled: true,
    nightDarkeningEnabled: false,
    nightDarkeningIntensity: INTENSITY,
  }

  it('turns direct sun off at and below the horizon and fully on by day', () => {
    for (const elevation of [-60, -5, 0]) {
      expect(surfaceLight(elevation, base).direct).toBe(0)
    }
    expect(surfaceLight(10, base).direct).toBe(1)
    const rising = surfaceLight(1.5, base).direct
    expect(rising).toBeGreaterThan(0)
    expect(rising).toBeLessThan(1)
  })

  it('keeps ambient light full by day and at night with night darkening off', () => {
    expect(surfaceLight(10, base).ambient).toBe(1)
    expect(surfaceLight(-20, base).ambient).toBe(1)
  })

  it('dims ambient light by the night darkening factor when it is on', () => {
    const dark = { ...base, nightDarkeningEnabled: true }

    expect(surfaceLight(-20, dark).ambient).toBe(cabNightFactor(-20, INTENSITY, true))
  })

  it('leaves both factors at 1 when lighting is off or the sun elevation is not known', () => {
    const lightingOff = { ...base, lightingEnabled: false }

    expect(surfaceLight(-20, lightingOff)).toEqual({ direct: 1, ambient: 1 })
    expect(surfaceLight(null, base)).toEqual({ direct: 1, ambient: 1 })
    expect(surfaceLight(null, lightingOff)).toEqual({ direct: 1, ambient: 1 })
  })
})
