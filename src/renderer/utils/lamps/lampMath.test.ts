import { describe, expect, it } from 'vitest'
import { airportLightSetting, eyeThresholdLux, flashShiftS, isFlashLit } from './lampMath'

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
    expect(airportLightSetting(30, 1)).toEqual({ isOn: true, step: 1, hasStopBars: false })
  })
  it('turns them down on a clear night and lights stop bars only in low visibility', () => {
    expect(airportLightSetting(-30, 10).step).toBeLessThan(1)
    expect(airportLightSetting(-30, 10).hasStopBars).toBe(false)
    expect(airportLightSetting(-30, 0.5)).toEqual({ isOn: true, step: 1, hasStopBars: true })
  })
})
