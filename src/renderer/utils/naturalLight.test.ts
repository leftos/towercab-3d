import { describe, expect, it } from 'vitest'
import { cabShare, groundShare, groundTint, lightFactors, lightOutside, sunShare } from '@/utils/naturalLight'

/** Every tenth of a degree from 25 degrees below the horizon to straight overhead. */
const HEIGHTS = Array.from({ length: 1151 }, (_, i) => -25 + i / 10)

/** Every row edge of the light table, and a little either side of it. */
const ROW_EDGES = [-18, -12, -5, -0.8, 5, 20]

describe('lightOutside', () => {
  it.each([
    [10, 11120],
    [0, 758.6],
    [-6, 3.412],
  ])('gives the published light at %s degrees', (height, lux) => {
    expect(lightOutside(height) / lux).toBeCloseTo(1, 2)
  })

  it('adds the night sky, and holds the light of -18 degrees below it', () => {
    expect(lightOutside(-18)).toBeCloseTo(0.001645, 5)
    expect(lightOutside(-60)).toBe(lightOutside(-18))
  })

  it.each(ROW_EDGES)('joins its rows at %s degrees within the table error', (edge) => {
    const step = Math.log10(lightOutside(edge + 1e-6) / lightOutside(edge - 1e-6))
    expect(Math.abs(step)).toBeLessThan(0.02)
  })
})

describe('groundShare', () => {
  it.each([
    [10, 0.94],
    [5, 0.78],
    [2, 0.66],
    [0, 0.56],
    [-3, 0.39],
    [-6, 0.26],
    [-9, 0.2],
    [-12, 0.18],
    [-18, 0.17],
  ])('at %s degrees keeps %s of the light of day', (height, share) => {
    expect(Math.abs(groundShare(height) - share)).toBeLessThan(0.01)
  })

  it('is whole by day', () => {
    expect(groundShare(30)).toBe(1)
    expect(groundShare(90)).toBe(1)
  })
})

describe.each([
  ['groundShare', groundShare],
  ['cabShare', cabShare],
  ['sunShare', sunShare],
])('%s', (_name, share) => {
  it('never falls as the sun rises, and never steps', () => {
    for (let i = 1; i < HEIGHTS.length; i++) {
      const rise = share(HEIGHTS[i]) - share(HEIGHTS[i - 1])
      expect(rise).toBeGreaterThanOrEqual(0)
      expect(rise).toBeLessThan(0.02)
    }
  })
})

describe('sunShare', () => {
  it.each([
    [60, 0.75],
    [30, 0.75],
    [10, 0.6],
    [5, 0.4],
    [2, 0.1],
    [0, 0],
    [-10, 0],
  ])('at %s degrees is %s', (height, share) => {
    expect(sunShare(height)).toBeCloseTo(share, 9)
  })
})

describe('cabShare', () => {
  it('follows the ground by day and dusk, and ends at its own night level', () => {
    expect(cabShare(30)).toBe(1)
    expect(cabShare(0)).toBeCloseTo(groundShare(0) ** 1.3, 9)
    expect(cabShare(-18)).toBeCloseTo(0.07, 9)
    expect(cabShare(-40)).toBeCloseTo(0.07, 9)
  })
})

describe('groundTint', () => {
  it('has the luminance of white at every height', () => {
    for (const height of HEIGHTS) {
      const [r, g, b] = groundTint(height)
      expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeCloseTo(1, 6)
    }
  })

  it('is none by day, warm at 5 degrees and cool after sunset', () => {
    for (const channel of groundTint(20)) expect(channel).toBeCloseTo(1, 9)
    const [warmRed, , warmBlue] = groundTint(5)
    expect(warmRed).toBeGreaterThan(warmBlue)
    const [coolRed, , coolBlue] = groundTint(-6)
    expect(coolBlue).toBeGreaterThan(coolRed)
  })
})

describe('lightFactors', () => {
  it('changes nothing with the sun high or unknown', () => {
    expect(lightFactors(45, groundShare, 0.9)).toEqual({ direct: 1, ambient: 1, tint: [1, 1, 1] })
    expect(lightFactors(null, groundShare, 0.9)).toEqual({ direct: 1, ambient: 1, tint: [1, 1, 1] })
  })

  it('takes the sun away at sunset and never asks for less than no light', () => {
    for (const height of HEIGHTS) {
      const { direct, ambient } = lightFactors(height, groundShare, 0.9)
      expect(ambient).toBeGreaterThan(0)
      if (height <= 0) expect(direct).toBe(0)
    }
  })
})
