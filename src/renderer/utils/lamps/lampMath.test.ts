import { describe, expect, it } from 'vitest'
import {
  beamShare,
  eyeThresholdLux,
  flashShiftS,
  frameStepS,
  isFlashLit,
  LAMP_STRIDE,
  type LampLook,
  landingWidth,
  ownBodyToleranceM,
  packLamp,
  packThrownLight,
  viewGain,
} from '@/utils/lamps/lampMath'
import { LAMP_VS } from '@/utils/lamps/lampShader.glsl'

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

describe('viewGain', () => {
  it.each([
    [60, (16 / 9) ** 2],
    [30, ((16 / 9) * (Math.tan(Math.PI / 6) / Math.tan(Math.PI / 12))) ** 2],
    [120, 1],
  ])('at %d degrees is %d', (fovDeg, gain) => {
    expect(viewGain(fovDeg)).toBeCloseTo(gain, 9)
  })
})

describe('ownBodyToleranceM', () => {
  it.each([
    [100, 0.5],
    [300, 0.5],
    [650, 10.25],
    [1000, 20],
    [5000, 20],
  ])('at %d m lets %d m of a body 20 m deep stand before the lamp', (distanceM, toleranceM) => {
    expect(ownBodyToleranceM(distanceM, 20)).toBeCloseTo(toleranceM, 9)
  })
})

/** The shader's own share of a beam's light, for a lamp as `packLamp` writes it */
function beamInShader(look: LampLook, offAxisDeg: number): number {
  const [, body] = /float beamGain\(float along\) \{([\s\S]*?)\n\}/.exec(LAMP_VS) ?? []
  const clamp = (x: number) => Math.min(Math.max(x, 0), 1)
  const glsl = {
    abs: Math.abs,
    max: Math.max,
    exp: Math.exp,
    log: Math.log,
    mix: (a: number, b: number, share: number) => a + (b - a) * share,
    smoothstep: (from: number, to: number, x: number) => {
      const t = clamp((x - from) / (to - from))
      return t * t * (3 - 2 * t)
    },
  }
  const data = new Float32Array(LAMP_STRIDE)
  const ZERO = { x: 0, y: 0, z: 0 }
  packLamp(data, 0, { look, place: ZERO, axis: ZERO, shiftS: 0, toleranceM: 0, group: 0, width: 1, haloM: 0 }, ZERO)
  const run = new Function('along', 'axis', 'beam', ...Object.keys(glsl), body.replaceAll('float ', 'const '))
  return run(
    Math.cos((offAxisDeg * Math.PI) / 180),
    { w: data[11] },
    { x: data[12], y: data[13] },
    ...Object.values(glsl),
  )
}

describe('beamShare', () => {
  const beam = (innerDeg: number, outerDeg: number, side: number): LampLook => ({
    colour: [1, 1, 1],
    candela: 1,
    innerDeg,
    outerDeg,
    side,
  })
  const STROBE = beam(84, 93, 0)
  const WIDE = beam(100, 130, 0.02)
  const LANDING = beam(4, 45, 0.0006)

  it.each([
    ['a strobe ahead', STROBE, 0, 1],
    ['a strobe at its inner edge', STROBE, 84, 1],
    ['a strobe square to its beam', STROBE, 90, 0.000036],
    ['a strobe beyond its outer edge', STROBE, 95, 0.000001],
    ['a wide beam at its inner edge', WIDE, 100, 1],
    ['a wide beam behind it', WIDE, 180, 0.02],
    ['a landing light beside its beam', LANDING, 60, 0.0006],
    ['a landing light behind it', LANDING, 180, 0],
    ['a beam both ways behind it', { ...LANDING, bothWays: true }, 180, 1],
    ['a lamp that shines all round behind it', beam(180, 180, 1), 180, 1],
  ])('of %s, here and in the shader', (_name, look, offAxisDeg, share) => {
    expect(beamShare(look, offAxisDeg)).toBeCloseTo(share, 6)
    expect(beamInShader(look, offAxisDeg)).toBeCloseTo(share, 6)
  })
})

/** The shader's own rule for a flash, run on the numbers of a graphics card */
function flashInShader(): (time: number, shift: number, period: number, lit: number, step: number) => boolean {
  const [, given, rule] = /bool isFlashLit\(([^)]*)\) \{\s*return ([^;]+);/.exec(LAMP_VS) ?? []
  const names = given.split(',').map((one) => one.trim().split(' ')[1])
  const run = new Function('mod', ...names, `return ${rule}`)
  const mod = (x: number, y: number) => x - y * Math.floor(x / y)
  return (...numbers) => run(mod, ...numbers.map(Math.fround))
}

describe('flashes', () => {
  const flash = { periodS: 1.2, litS: 0.1 }
  const START_MS = 1.8e12

  it('are lit for their share of the time, whatever the shift', () => {
    const shift = flashShiftS('UAL12 strobe', flash.periodS)
    const lit = Array.from({ length: 12_000 }, (_, i) => isFlashLit(START_MS + i, flash, shift, 0)).filter(Boolean)
    expect(lit.length / 12_000).toBeCloseTo(0.1 / 1.2, 2)
  })

  it('are shifted alike for one callsign and apart for others', () => {
    const shifts = ['UAL12', 'UAL13', 'SWA4'].map((name) => flashShiftS(name, 1.2))
    expect(flashShiftS('UAL12', 1.2)).toBe(shifts[0])
    expect(new Set(shifts).size).toBe(3)
    for (const shift of shifts) expect(shift >= 0 && shift < 1.2).toBe(true)
  })

  it.each([15, 30, 60])('are each drawn at %d frames a second, in the shader as here', (perSecond) => {
    const short = { periodS: 1.2, litS: 0.01 }
    const inShader = flashInShader()
    const stepMs = 1000 / perSecond
    for (const name of ['UAL12', 'UAL13', 'SWA4']) {
      const shiftS = flashShiftS(name, short.periodS)
      const flashes = { here: new Set<number>(), inShader: new Set<number>() }
      for (let i = 1; i <= 120 * perSecond; i++) {
        const nowMs = START_MS + i * stepMs
        const stepS = frameStepS(nowMs, nowMs - stepMs)
        const atS = (nowMs - START_MS) / 1000 + shiftS
        const number = Math.floor(atS / short.periodS + 1e-6)
        if (isFlashLit(nowMs, short, shiftS, stepS)) flashes.here.add(number)
        if (inShader((nowMs / 1000) % 3600, shiftS, short.periodS, short.litS, stepS)) flashes.inShader.add(number)
      }
      for (let number = 1; number < 100; number++) {
        expect(flashes.here.has(number)).toBe(true)
        expect(flashes.inShader.has(number)).toBe(true)
      }
    }
  })

  it.each([
    ['the first frame', null, 0],
    ['a clock that stands', 1000, 0],
    ['a clock that jumps back', 5000, 0],
    ['a frame of 40 ms', 960, 0.04],
    ['a clock that jumps ahead', -9000, 0.1],
  ])('last no longer than their time by %s', (_name, lastMs, stepS) => {
    expect(frameStepS(1000, lastMs)).toBeCloseTo(stepS, 9)
  })
})

describe('packing', () => {
  const ORIGIN = { x: 1000, y: 2000, z: 3000 }
  const PLACE = { x: 1001, y: 2002, z: 3003 }
  const look: LampLook = {
    colour: [0.25, 0.5, 1],
    candela: 400,
    innerDeg: 60,
    outerDeg: 90,
    side: 0.5,
    isPure: true,
    flash: { periodS: 1, litS: 0.125 },
  }
  const placed = {
    look,
    place: PLACE,
    axis: { x: 0, y: 0, z: 1 },
    shiftS: 0.75,
    toleranceM: 2,
    group: 3,
    width: 0.5,
  } as const

  it('writes a lamp at its place, from the origin, and touches no other', () => {
    const data = new Float32Array(LAMP_STRIDE * 3)
    packLamp(data, 1, { ...placed, haloM: 4 }, ORIGIN)
    const written = Array.from(data.subarray(LAMP_STRIDE, LAMP_STRIDE * 2), (value) => Number(value.toFixed(6)))
    expect(written).toEqual([1, 2, 3, 2, 0.25, 0.5, 1, 400, 0, 0, 1, 0.5, 0, 0.5, 1, 0.75, 0.125, 3, 0.5, 4, 1])
    expect(data.subarray(0, LAMP_STRIDE).every((value) => value === 0)).toBe(true)
    expect(data.subarray(LAMP_STRIDE * 2).every((value) => value === 0)).toBe(true)
  })

  it('marks a beam both ways and a lamp that shines all round', () => {
    const data = new Float32Array(LAMP_STRIDE)
    packLamp(data, 0, { ...placed, look: { ...look, bothWays: true, outerDeg: 180 }, haloM: 0 }, ORIGIN)
    expect([data[11], data[12], data[13]]).toEqual([-0.5, -3, -2])
  })

  it('writes thrown light with its radius, strength, group and flash over what the place held before', () => {
    const data = new Float32Array(LAMP_STRIDE).fill(9)
    const thrown = {
      place: PLACE,
      radiusM: 5,
      strength: 0.5,
      colour: look.colour,
      group: 2,
      flash: look.flash,
      shiftS: 0.25,
    } as const
    packThrownLight(data, 0, thrown, ORIGIN)
    expect(Array.from(data)).toEqual([1, 2, 3, 0, 0.25, 0.5, 1, 0.5, 0, 0, 0, 0, 0, 0, 1, 0.25, 0.125, 2, 1, 5, 2])
  })
})
