import type * as Cesium from 'cesium'
import { describe, expect, it } from 'vitest'
import { createSkyColours, SKY_KNOTS, SKY_ROWS, type SkyColours, writeSkyColours } from '@/utils/naturalSkyColours'

type Lab = [number, number, number]

/** Knots of the table's 1, 5, 15 and 45 degrees; the last one is straight up */
const TABLE_KNOTS = [0, 1, 2, 4]
const HIGH_KNOT = 4
const ZENITH_KNOT = SKY_KNOTS - 1
const HIGHEST_SUN_TENTHS = 300
const LOWEST_SUN_TENTHS = -200

/** L*, a* and b* of a screen colour, by the published sRGB and CIE formulas */
function toLab({ x, y, z }: Cesium.Cartesian3): Lab {
  const [r, g, b] = [x, y, z].map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  const fx = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505)
  const fy = f(0.2126 * r + 0.7152 * g + 0.0722 * b)
  const fz = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089)
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
}

function skyAt(sunDeg: number): SkyColours {
  const sky = createSkyColours()
  writeSkyColours(sunDeg, sky)
  return sky
}

/** Every knot's colour, first toward the sun and then away from it, at each tenth of a degree of sun */
function labsBySun(): { sunDeg: number; labs: Lab[] }[] {
  const all = []
  for (let tenths = HIGHEST_SUN_TENTHS; tenths >= LOWEST_SUN_TENTHS; tenths--) {
    const sunDeg = tenths / 10
    all.push({ sunDeg, labs: skyAt(sunDeg).colours.map(toLab) })
  }
  return all
}

describe('writeSkyColours', () => {
  it.each(SKY_ROWS.map((row) => [row.sunDeg, row] as const))('gives the table colours at %s degrees', (sunDeg, row) => {
    const { colours } = skyAt(sunDeg)
    for (const [side, column] of [row.toward, row.away].entries()) {
      for (const [i, knot] of TABLE_KNOTS.entries()) {
        const seen = toLab(colours[side * SKY_KNOTS + knot])
        const distance = Math.hypot(...seen.map((value, channel) => value - column[i][channel]))
        expect(distance, `side ${side}, knot ${knot}: ${seen}`).toBeLessThan(0.5)
      }
    }
  })

  it('never steps by more than 1 L* for a tenth of a degree of sun', () => {
    const all = labsBySun()
    for (let i = 1; i < all.length; i++) {
      for (const [knot, [lightness]] of all[i].labs.entries()) {
        const step = Math.abs(lightness - all[i - 1].labs[knot][0])
        expect(step, `sun ${all[i].sunDeg}, knot ${knot}`).toBeLessThanOrEqual(1)
      }
    }
  })

  it('never turns green', () => {
    for (const { sunDeg, labs } of labsBySun()) {
      for (const [knot, [, a]] of labs.entries()) expect(a, `sun ${sunDeg}, knot ${knot}`).toBeGreaterThanOrEqual(-6)
    }
  })

  it('darkens evenly overhead as the sun climbs by day', () => {
    const high = (sunDeg: number, side: number) => toLab(skyAt(sunDeg).colours[side * SKY_KNOTS + HIGH_KNOT])[0]
    expect(high(10, 1) - high(33, 1)).toBeLessThanOrEqual(12)
    for (let tenths = 100; tenths <= 240; tenths++) {
      const fall = high(tenths / 10, 0) - high(tenths / 10 + 1, 0)
      expect(fall, `sun ${tenths / 10}`).toBeLessThanOrEqual(2)
    }
  })

  it('keeps every colour within what a screen shows', () => {
    for (let sunDeg = 90; sunDeg >= -90; sunDeg -= 0.5) {
      for (const { x, y, z } of skyAt(sunDeg).colours) {
        expect(Math.min(x, y, z)).toBeGreaterThanOrEqual(0)
        expect(Math.max(x, y, z)).toBeLessThanOrEqual(1)
      }
    }
  })

  it('has one colour straight up, whichever side it is reached from', () => {
    for (const sunDeg of [40, 25, 10, 2, 0, -4.5, -9, -18]) {
      const { colours } = skyAt(sunDeg)
      expect(colours[ZENITH_KNOT]).toEqual(colours[SKY_KNOTS + ZENITH_KNOT])
    }
  })

  it.each([-18, -30])('is the same all round at %s degrees', (sunDeg) => {
    const { colours, slopes } = skyAt(sunDeg)
    for (const vectors of [colours, slopes]) {
      for (let knot = 0; knot < SKY_KNOTS; knot++) {
        const { x, y, z } = vectors[knot]
        const away = vectors[SKY_KNOTS + knot]
        expect(x).toBeCloseTo(away.x, 6)
        expect(y).toBeCloseTo(away.y, 6)
        expect(z).toBeCloseTo(away.z, 6)
      }
    }
  })

  it('shows no star with the sun at -3 or above, and never more than all of them', () => {
    for (let sunDeg = 90; sunDeg >= -90; sunDeg -= 0.5) {
      const { stars } = skyAt(sunDeg)
      if (sunDeg >= -3) expect(stars).toBe(0)
      expect(stars).toBeGreaterThanOrEqual(0)
      expect(stars).toBeLessThanOrEqual(1)
    }
    expect(skyAt(-18).stars).toBe(1)
  })
})
