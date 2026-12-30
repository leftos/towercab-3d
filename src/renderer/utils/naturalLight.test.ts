import { describe, expect, it } from 'vitest'
import {
  cabShare,
  displayFactor,
  greatestCover,
  groundShare,
  groundShareIn,
  groundTint,
  hdrFactor,
  lightFactors,
  lightLevel,
  lightOutside,
  sunShare,
  undoDisplayFactor,
  undoHdrFactor,
} from '@/utils/naturalLight'

/** Every tenth of a degree from 25 degrees below the horizon to straight overhead. */
const HEIGHTS = Array.from({ length: 1151 }, (_, i) => -25 + i / 10)

/** Every row edge of the light table, and a little either side of it. */
const ROW_EDGES = [-18, -12, -5, -0.8, 5, 20]

/** Covers of a clear, a scattered, a broken and an overcast sky, as the app reads them from a METAR. */
const COVERS = [0, 0.4375, 0.6875, 1]

describe('lightOutside', () => {
  it.each([
    [10, 11120],
    [0, 758.6],
    [-6, 3.412],
  ])('gives the published light at %s degrees', (height, lux) => {
    expect(lightOutside(height, 0) / lux).toBeCloseTo(1, 2)
  })

  it('adds the night sky, and holds the light of -18 degrees below it', () => {
    expect(lightOutside(-18, 0)).toBeCloseTo(0.001645, 5)
    expect(lightOutside(-60, 0)).toBe(lightOutside(-18, 0))
  })

  it.each(ROW_EDGES)('joins its rows at %s degrees within the table error', (edge) => {
    const step = Math.log10(lightOutside(edge + 1e-6, 0) / lightOutside(edge - 1e-6, 0))
    expect(Math.abs(step)).toBeLessThan(0.02)
  })

  it.each([
    [-18, 0.3],
    [0, 0.3],
    [10, 0.3],
    [20, 0.25],
    [30, 0.2],
    [60, 0.2],
  ])('at %s degrees leaves %s of the clear light under a full overcast', (height, share) => {
    expect(lightOutside(height, 1) / lightOutside(height, 0)).toBeCloseTo(share, 9)
  })

  it.each([
    [10, 0.804194],
    [20, 0.790208],
    [30, 0.776222],
  ])('at %s degrees leaves %s of the clear light under broken clouds', (height, share) => {
    expect(lightOutside(height, 0.6875) / lightOutside(height, 0)).toBeCloseTo(share, 5)
  })
})

describe('greatestCover', () => {
  const layers = [{ coverage: 0.1875 }, { coverage: 0.6875 }, { coverage: 0.4375 }]

  it('takes the greatest layer and never adds them up', () => {
    expect(greatestCover(layers, true)).toBe(0.6875)
  })

  it('is a clear sky without layers, or with no clouds drawn', () => {
    expect(greatestCover([], true)).toBe(0)
    expect(greatestCover(layers, false)).toBe(0)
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
    expect(Math.abs(groundShare(height, 0) - share)).toBeLessThan(0.01)
  })

  it('is whole by day', () => {
    expect(groundShare(30, 0)).toBe(1)
    expect(groundShare(90, 0)).toBe(1)
    expect(groundShare(60, 1)).toBe(1)
  })

  it.each([
    [30, 0.904565],
    [10, 0.736864],
    [0, 0.454806],
    [-6, 0.23635],
    [-18, 0.171313],
  ])('at %s degrees keeps %s under a full overcast', (height, share) => {
    expect(groundShare(height, 1)).toBeCloseTo(share, 5)
  })

  it('is whole in the light of day, whatever the clouds', () => {
    expect(groundShareIn({ sunHeight: null, cloudCover: 1 })).toBe(1)
    expect(groundShareIn({ sunHeight: -6, cloudCover: 1 })).toBe(groundShare(-6, 1))
  })
})

describe('lightLevel', () => {
  // The fourth root of the light over 15,000 lux: 758.6 lux at 0 degrees, 3.412 at -6 and 0.001645 at -18.
  it.each([
    [30, 0, 1],
    [0, 0, 0.474219],
    [0, 1, 0.350959],
    [-6, 0, 0.122806],
    [-18, 0, 0.018198],
  ])('at %s degrees under a cover of %s is %s', (sunHeight, cloudCover, level) => {
    expect(lightLevel({ sunHeight, cloudCover })).toBeCloseTo(level, 4)
  })

  it('is full in the light of day, whatever the clouds', () => {
    expect(lightLevel({ sunHeight: null, cloudCover: 1 })).toBe(1)
  })
})

describe.each([
  ['groundShare', groundShare],
  ['cabShare', cabShare],
  ['sunShare', sunShare],
])('%s', (_name, share) => {
  it.each(COVERS)('never falls as the sun rises, and never steps, under a cover of %s', (cover) => {
    for (let i = 1; i < HEIGHTS.length; i++) {
      const rise = share(HEIGHTS[i], cover) - share(HEIGHTS[i - 1], cover)
      expect(rise).toBeGreaterThanOrEqual(0)
      expect(rise).toBeLessThan(0.02)
    }
  })

  it('never rises as clouds come', () => {
    for (const height of HEIGHTS) {
      for (let i = 1; i < COVERS.length; i++) {
        expect(share(height, COVERS[i])).toBeLessThanOrEqual(share(height, COVERS[i - 1]))
      }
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
    expect(sunShare(height, 0)).toBeCloseTo(share, 9)
  })

  it.each([60, 10, 2])('at %s degrees loses the sun’s part to clouds as the light falls', (height) => {
    expect(sunShare(height, 1)).toBe(0)
    expect(sunShare(height, 0.75) / sunShare(height, 0)).toBeCloseTo(0.624, 3)
  })
})

describe.each([
  ['undoDisplayFactor', displayFactor, undoDisplayFactor],
  ['undoHdrFactor', hdrFactor, undoHdrFactor],
])('%s', (_name, factor, undo) => {
  it('gives back the share its factor was made from', () => {
    for (let step = 0; step <= 100; step++) {
      expect(Math.abs(undo(factor(step / 100)) - step / 100)).toBeLessThan(1e-9)
    }
  })
})

describe('cabShare', () => {
  it('follows the ground by day and dusk, and ends at its own night level', () => {
    expect(cabShare(30, 0)).toBe(1)
    expect(cabShare(0, 0)).toBeCloseTo(groundShare(0, 0) ** 1.3, 9)
    expect(cabShare(-18, 0)).toBeCloseTo(0.07, 9)
    expect(cabShare(-40, 1)).toBeCloseTo(0.07, 9)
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
    expect(lightFactors({ sunHeight: 45, cloudCover: 0 }, groundShare, 0.9)).toEqual({
      direct: 1,
      ambient: 1,
      tint: [1, 1, 1],
    })
    expect(lightFactors({ sunHeight: null, cloudCover: 1 }, groundShare, 0.9)).toEqual({
      direct: 1,
      ambient: 1,
      tint: [1, 1, 1],
    })
  })

  it('takes the sun away at sunset and never asks for less than no light', () => {
    for (const height of HEIGHTS) {
      const { direct, ambient } = lightFactors({ sunHeight: height, cloudCover: 0 }, groundShare, 0.9)
      expect(ambient).toBeGreaterThan(0)
      if (height <= 0) expect(direct).toBe(0)
    }
  })
})

describe('hdrFactor', () => {
  it('changes nothing in full light', () => {
    expect(hdrFactor(1)).toBeCloseTo(1, 12)
  })

  it.each([
    [0, 0.662262],
    [-6, 0.435209],
  ])('at %s degrees is %s, which the tone mapping turns into the ground’s share', (height, factor) => {
    expect(hdrFactor(groundShare(height, 0))).toBeCloseTo(factor, 4)
  })

  it('rises steadily with the share, without a step', () => {
    for (let share = 0.001; share <= 1; share += 0.001) {
      const rise = hdrFactor(share) - hdrFactor(share - 0.001)
      expect(rise).toBeGreaterThan(0)
      if (share > 0.1) expect(rise).toBeLessThan(0.002)
    }
  })
})
