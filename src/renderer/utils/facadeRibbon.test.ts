import { describe, expect, it } from 'vitest'
import { FacadeClass } from '@/utils/buildingStyle'
import {
  LIT_BASE,
  LIT_BRIGHT,
  LIT_COOL,
  LIT_DIM,
  LIT_NEUTRAL,
  LIT_SILL_SHADE,
  LIT_WARM,
  litGlow,
  litGroup,
  litMeanLinear,
  litShareAt,
  RIBBON,
  windowLit,
} from '@/utils/facadeFit'
import { FACADE_LIGHTS } from '@/utils/facadeShader'

/** Runs, rows and bays sampled per class: an office needs many floors, a floor being one stretch. */
const SAMPLES = [
  { name: 'office', code: FacadeClass.OFFICE, runs: 1500, rows: 20, bays: 4 },
  { name: 'terminal', code: FacadeClass.TERMINAL, runs: 300, rows: 10, bays: 48 },
  { name: 'bridge', code: FacadeClass.BRIDGE, runs: 300, rows: 10, bays: 48 },
] as const
const HOURS = [20, 22, 0, 2, 5] as const
const CASES = SAMPLES.flatMap((sample) => HOURS.map((hour) => ({ ...sample, hour })))

/** The rates a ribbon's stretches are lit and dark at, and the share of stretches that are lit. */
function stretchShare(share: number): number {
  const rate = Math.max(RIBBON.litRate, share)
  const dark = Math.min(RIBBON.darkRate, share * 0.1)
  return (share - dark) / (rate - dark)
}

/** What the lit windows of a sample add up to. */
function tally({ code, runs, rows, bays, hour }: (typeof CASES)[number]) {
  const light = FACADE_LIGHTS[code]
  const groups = stretchShare(litShareAt(light.shares, hour))
  const colours = [LIT_WARM, LIT_NEUTRAL, LIT_COOL]
  const sum = { all: 0, lit: 0, inLitStretch: 0, level: 0, colour: [0, 0, 0], glow: [0, 0, 0] }
  for (let run = 0; run < runs; run++) {
    for (let row = 1; row <= rows; row++) {
      for (let i = 0; i < bays; i++) {
        const cell = [i + 0.5, row + 0.5] as const
        sum.all++
        if (!windowLit(cell, run * 7, light, hour)) continue
        const glow = litGlow(cell, run * 7, light)
        const colour = colours.findIndex((c) => Math.abs(glow[2] / glow[0] - c[2] / c[0]) < 1e-9)
        const scale = glow[0] / colours[colour][0] / (LIT_BASE * light.level)
        sum.lit++
        if (litGroup(cell, run * 7, light.groupBays) < groups) sum.inLitStretch++
        sum.level += (scale - LIT_DIM) / (LIT_BRIGHT - LIT_DIM)
        sum.colour[colour]++
        for (let k = 0; k < 3; k++) sum.glow[k] += glow[k]
      }
    }
  }
  return sum
}

describe('ribbon light at low and high shares', () => {
  it.each(CASES)('$name at $hour h: whole stretches, mixed tones, the share and the mean kept', (sample) => {
    const light = FACADE_LIGHTS[sample.code]
    const sum = tally(sample)
    const mean = litMeanLinear(light)

    expect(Math.abs(sum.lit / sum.all / litShareAt(light.shares, sample.hour) - 1), 'share').toBeLessThan(0.1)
    expect(sum.inLitStretch / sum.lit, 'lit windows in lit stretches').toBeGreaterThanOrEqual(0.85)
    expect(Math.abs(sum.colour[0] / sum.lit - light.warm), 'warm').toBeLessThan(0.05)
    expect(Math.abs(sum.colour[1] / sum.lit - light.neutral), 'neutral').toBeLessThan(0.05)
    expect(Math.abs(sum.colour[2] / sum.lit - (1 - light.warm - light.neutral)), 'cool').toBeLessThan(0.05)
    expect(Math.abs(sum.level / sum.lit - 0.5), 'level pick').toBeLessThan(0.05)
    for (let k = 0; k < 3; k++) {
      const glow = (sum.glow[k] / sum.lit) * ((1 + LIT_SILL_SHADE) / 2)
      expect(Math.abs(glow / mean[k] - 1), `glow channel ${k}`).toBeLessThan(0.05)
    }
  })

  it('lights nothing at a share of zero', () => {
    for (const { code, rows } of SAMPLES) {
      const dark = { ...FACADE_LIGHTS[code], shares: [0, 0, 0, 0, 0, 0, 0] as const }
      for (let run = 0; run < 100; run++) {
        for (let row = 1; row <= rows; row++) {
          for (let i = 0; i < 48; i++) expect(windowLit([i + 0.5, row + 0.5], run * 7, dark, 0)).toBe(false)
        }
      }
    }
  })
})

describe("a terminal's ground row", () => {
  const terminal = FACADE_LIGHTS[FacadeClass.TERMINAL]
  const bays = terminal.groupBays

  /** The share of the windows of one row, one stretch long, lit on a run. */
  const litShare = (run: number, row: number) => {
    let lit = 0
    for (let i = 0; i < bays; i++) if (windowLit([i + 0.5, row + 0.5], run * 7, terminal, 20)) lit++
    return lit / bays
  }

  it('leaves no one-row terminal wall dark', () => {
    const dark = Array.from({ length: 200 }, (_, run) => run).filter((run) => litShare(run, 0) <= 0.5)

    expect(dark).toEqual([])
  })

  it('lights the ground row of a taller wall throughout, and the rows above it by the share', () => {
    let ground = 0
    let above = 0
    for (let run = 0; run < 2000; run++) {
      ground += litShare(run, 0) / 2000
      for (let row = 1; row < 5; row++) above += litShare(run, row) / 8000
    }

    expect(Math.abs(ground - RIBBON.litRate)).toBeLessThan(0.005)
    expect(Math.abs(above - 0.6)).toBeLessThan(0.02)
  })
})
