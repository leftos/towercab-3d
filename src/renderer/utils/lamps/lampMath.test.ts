import { describe, expect, it } from 'vitest'
import { airportLightSetting, eyeThresholdLux, flashShiftS, isFlashLit, landingWidth } from './lampMath'

describe('eyeThresholdLux', () => {
  it('asks for more light the higher the sun is, without a step', () => {
    const heights = Array.from({ length: 200 }, (_, i) => -20 + i * 0.2)
    const needed = heights.map(eyeThresholdLux)
    for (let i = 1; i < needed.length; i++) {
      expect(needed[i]).toBeGreaterThanOrEqual(needed[i - 1])
      expect(needed[i] / needed[i - 1]).toBeLessThan(1.1)
    }
  })
  it('stays the same below deep night and above full day', () => {
    expect(eyeThresholdLux(-40)).toBe(eyeThresholdLux(-12))
    expect(eyeThresholdLux(60)).toBe(eyeThresholdLux(8))
  })
})

describe('landingWidth', () => {
  const NM = 1852
  it('has a far landing light smaller at night, and one within a mile in full size', () => {
    const widths = [0.2, 1, 3, 10, 30].map((miles) => landingWidth(miles * NM, -30))
    for (const [i, width] of [1, 1, 0.7, 0.5, 0.5].entries()) expect(widths[i]).toBeCloseTo(width, 5)
  })
  it('takes less off at dusk and nothing by day', () => {
    expect(landingWidth(10 * NM, -4)).toBeCloseTo(0.8, 5)
    expect(landingWidth(10 * NM, 20)).toBe(1)
  })
  it('grows without a step as the aircraft comes nearer', () => {
    for (let m = 300; m < 30_000; m += 70) {
      const ratio = landingWidth(m, -30) / landingWidth(m + 70, -30)
      expect(ratio).toBeGreaterThanOrEqual(1)
      expect(ratio).toBeLessThan(1.03)
    }
  })
})

describe('flashes', () => {
  const flash = { periodS: 1.2, litS: 0.1 }
  it('are lit for their share of the time, whatever the shift', () => {
    const shift = flashShiftS('UAL12 strobe', flash.periodS)
    const lit = Array.from({ length: 12_000 }, (_, i) => isFlashLit(1.8e12 + i, flash, shift)).filter(Boolean)
    expect(lit.length / 12_000).toBeCloseTo(0.1 / 1.2, 2)
  })
  it('are shifted alike for one callsign and apart for others', () => {
    const shifts = ['UAL12', 'UAL13', 'SWA4'].map((name) => flashShiftS(name, 1.2))
    expect(flashShiftS('UAL12', 1.2)).toBe(shifts[0])
    expect(new Set(shifts).size).toBe(3)
    for (const shift of shifts) expect(shift >= 0 && shift < 1.2).toBe(true)
  })
})

describe('airportLightSetting', () => {
  it('has the lights off by day in clear air and on in haze', () => {
    expect(airportLightSetting(30, 10).isOn).toBe(false)
    expect(airportLightSetting(30, 1)).toEqual({ isOn: true, step: 1, hasStopBars: false, dayGain: 3 })
  })
  it('turns them down on a clear night and lights stop bars only in low visibility', () => {
    expect(airportLightSetting(-30, 10).step).toBeLessThan(1)
    expect(airportLightSetting(-30, 10).hasStopBars).toBe(false)
    expect(airportLightSetting(-30, 0.5)).toEqual({ isOn: true, step: 1, hasStopBars: true, dayGain: 1 })
  })
})
