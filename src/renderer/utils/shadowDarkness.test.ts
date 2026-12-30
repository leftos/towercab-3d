import { describe, expect, it } from 'vitest'
import { sunShadowDarkness, toCesiumShadowDarkness } from '@/utils/shadowDarkness'

describe('toCesiumShadowDarkness', () => {
  it('turns an invisible shadow setting into no Cesium darkening', () => {
    expect(toCesiumShadowDarkness(0)).toBe(1)
  })

  it('turns a black shadow setting into full Cesium darkening', () => {
    expect(toCesiumShadowDarkness(1)).toBe(0)
  })

  it('inverts a setting between the two', () => {
    expect(toCesiumShadowDarkness(0.5)).toBeCloseTo(0.5)
    expect(toCesiumShadowDarkness(0.3)).toBeCloseTo(0.7)
  })

  it('clamps a setting below 0 to no darkening', () => {
    expect(toCesiumShadowDarkness(-0.5)).toBe(1)
  })

  it('clamps a setting above 1 to full darkening', () => {
    expect(toCesiumShadowDarkness(1.5)).toBe(0)
  })
})

/** Cesium's darkness at a sun height, with Globe Lighting on. */
function darknessAt(height: number, shadowDarkness: number, isHdr: boolean, cloudCover = 0): number {
  return sunShadowDarkness({
    sunElevationDeg: height,
    light: { sunHeight: height, cloudCover, nightFloor: 0.16 },
    shadowDarkness,
    isHdr,
  })
}

/** Every quarter of a degree from high day down to the horizon. */
const SINKING = Array.from({ length: 121 }, (_, i) => 30 - i / 4)

describe('sunShadowDarkness', () => {
  it.each([
    [30, 0.5],
    [10, 0.638],
    [5, 0.779],
    [2, 0.95],
    [1, 0.975],
    [0, 1],
  ])('at %s degrees under a clear sky is %s', (height, darkness) => {
    expect(Math.abs(darknessAt(height, 0.5, false) - darkness)).toBeLessThan(0.002)
  })

  it('draws no shadow at any height with the setting at 0', () => {
    for (const height of SINKING) expect(darknessAt(height, 0, false)).toBeCloseTo(1, 12)
  })

  it('draws black shadows by day with the setting at 1', () => {
    expect(darknessAt(30, 1, false)).toBe(0)
  })

  it.each([
    [10, 0.606],
    [5, 0.75],
  ])('at %s degrees in high dynamic range is %s', (height, darkness) => {
    expect(Math.abs(darknessAt(height, 0.5, true) - darkness)).toBeLessThan(0.002)
  })

  it.each([false, true])('is the setting by day and none at the horizon, HDR %s', (isHdr) => {
    expect(darknessAt(30, 0.5, isHdr)).toBeCloseTo(0.5, 9)
    expect(darknessAt(0, 0.5, isHdr)).toBeCloseTo(1, 9)
  })

  it.each([false, true])('softens steadily as the sun sinks, without a step, HDR %s', (isHdr) => {
    for (let i = 1; i < SINKING.length; i++) {
      const rise = darknessAt(SINKING[i], 0.5, isHdr) - darknessAt(SINKING[i - 1], 0.5, isHdr)
      expect(rise).toBeGreaterThanOrEqual(-1e-12)
      expect(rise).toBeLessThan(0.05)
    }
  })

  it('takes the setting as it is while the sun is unknown', () => {
    const light = { sunHeight: null, cloudCover: 0, nightFloor: 0.16 }
    expect(sunShadowDarkness({ sunElevationDeg: null, light, shadowDarkness: 0.5, isHdr: false })).toBe(0.5)
  })

  it('draws no shadow under a full overcast', () => {
    expect(darknessAt(30, 0.5, false, 1)).toBeCloseTo(1, 12)
  })
})
