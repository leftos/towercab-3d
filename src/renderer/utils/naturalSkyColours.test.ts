import * as Cesium from 'cesium'
import { describe, expect, it } from 'vitest'
import {
  type CloudColours,
  createCloudColours,
  createSkyColours,
  decode,
  SKY_KNOTS,
  SKY_ROWS,
  type SkyColours,
  skyColourAt,
  writeCloudColours,
  writeSkyColours,
} from '@/utils/naturalSkyColours'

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

describe('skyColourAt', () => {
  const SIDE_NAMES = ['toward', 'away'] as const
  const at = (sunDeg: number, side: (typeof SIDE_NAMES)[number], deg: number) =>
    skyColourAt(skyAt(sunDeg), side, deg, new Cesium.Cartesian3())

  describe.each([0, -6])('with the sun at %s degrees', (sunDeg) => {
    it.each(SIDE_NAMES)("gives the table's colours on the side %s", (side) => {
      const row = SKY_ROWS.find((candidate) => candidate.sunDeg === sunDeg)
      if (!row) throw new Error(`no row for a sun at ${sunDeg}`)
      const [low, glow, middle, high] = row[side]
      const between: Lab = [
        (middle[0] + high[0]) / 2,
        Math.max(0, (middle[1] + high[1]) / 2),
        (middle[2] + high[2]) / 2,
      ]
      for (const [deg, expected] of [
        [1, low],
        [5, glow],
        [15, middle],
        [26, between],
        [45, high],
      ] as const) {
        for (const [i, value] of toLab(at(sunDeg, side, deg)).entries()) {
          expect(Math.abs(value - expected[i]), `${deg} degrees up, Lab ${i}`).toBeLessThan(0.5)
        }
      }
    })

    it.each(SIDE_NAMES)('lies between its neighbours at 7 degrees on the side %s', (side) => {
      const [below, between, above] = [5, 7, 15].map((deg) => at(sunDeg, side, deg))
      for (const key of ['x', 'y', 'z'] as const) {
        expect(between[key]).toBeGreaterThanOrEqual(Math.min(below[key], above[key]))
        expect(between[key]).toBeLessThanOrEqual(Math.max(below[key], above[key]))
      }
      expect(between).not.toEqual(below)
    })
  })

  it('holds the lowest colour below it and the highest straight up', () => {
    const { colours } = skyAt(0)
    expect(at(0, 'toward', -3)).toEqual(at(0, 'toward', 1))
    for (const key of ['x', 'y', 'z'] as const) expect(at(0, 'away', 90)[key]).toBeCloseTo(colours[ZENITH_KNOT][key], 9)
  })
})

describe('writeCloudColours', () => {
  const CLOUD_SIDES = ['litToward', 'litAway', 'shade'] as const

  function cloudsAt(sunDeg: number, lightShare = 1): CloudColours {
    const clouds = createCloudColours()
    writeCloudColours(sunDeg, lightShare, clouds)
    return clouds
  }

  function expectLab(colour: Cesium.Cartesian3, expected: readonly number[]): void {
    const seen = toLab(colour)
    // The red of the lit edge at 2 degrees is 2 percent more than a screen shows, which costs it just under 1.
    expect(Math.hypot(...seen.map((value, i) => value - expected[i])), `${seen}`).toBeLessThan(1)
  }

  // Away from the sun the lit edge is 15 L* darker down to -3 degrees, and from -6 it is as dark as the shadow side.
  it.each([
    [10, [95, 1, 5], [80, 1, 5], [72, 0, -5]],
    [5, [94, 3, 14], [79, 3, 14], [68, 0, -8]],
    [2, [90, 8, 22], [75, 8, 22], [64, 1, -9]],
    [0, [84, 16, 24], [69, 16, 24], [56, 2, -9]],
    [-3, [70, 16, 14], [55, 16, 14], [45, 4, -11]],
    [-6, [52, 14, 6], [35, 4, -12], [35, 4, -12]],
    [-9, [35, 6, -4], [24, 3, -10], [24, 3, -10]],
    [-12, [22, 3, 0], [15, 2, -6], [15, 2, -6]],
    [-18, [19, 3, 5], [10, 1, -2], [10, 1, -2]],
    [-40, [19, 3, 5], [10, 1, -2], [10, 1, -2]],
  ])('gives the design at %s degrees', (sunDeg, litToward, litAway, shade) => {
    const clouds = cloudsAt(sunDeg)
    expectLab(clouds.litToward, litToward)
    expectLab(clouds.litAway, litAway)
    expectLab(clouds.shade, shade)
  })

  it.each([25, 60])('keeps the look of noon at %s degrees, the same all round', (sunDeg) => {
    const { litToward, litAway, shade } = cloudsAt(sunDeg)
    const near = (colour: Cesium.Cartesian3, [x, y, z]: number[]) => {
      expect(Math.max(Math.abs(colour.x - x), Math.abs(colour.y - y), Math.abs(colour.z - z))).toBeLessThan(0.001)
    }
    near(litToward, [1, 0.98, 0.95])
    near(litAway, [1, 0.98, 0.95])
    near(shade, [0.58, 0.65, 0.73])
  })

  it('gives the mean light of two rows half way between them', () => {
    const [upper, middle, lower] = [cloudsAt(2), cloudsAt(1), cloudsAt(0)]
    for (const side of CLOUD_SIDES) {
      for (const key of ['x', 'y', 'z'] as const) {
        const mean = (decode(upper[side][key]) + decode(lower[side][key])) / 2
        expect(decode(middle[side][key])).toBeCloseTo(mean, 9)
      }
    }
  })

  it('never steps by more than 1 L* for a tenth of a degree of sun', () => {
    let before = cloudsAt(HIGHEST_SUN_TENTHS / 10)
    for (let tenths = HIGHEST_SUN_TENTHS - 1; tenths >= LOWEST_SUN_TENTHS; tenths--) {
      const now = cloudsAt(tenths / 10)
      for (const side of CLOUD_SIDES) {
        const step = Math.abs(toLab(now[side])[0] - toLab(before[side])[0])
        expect(step, `sun ${tenths / 10}, ${side}`).toBeLessThanOrEqual(1)
      }
      before = now
    }
  })

  it('takes the share of the light the clouds leave', () => {
    const [clear, covered] = [cloudsAt(0), cloudsAt(0, 0.8)]
    for (const side of CLOUD_SIDES) expect(decode(covered[side].y) / decode(clear[side].y)).toBeCloseTo(0.8, 9)
  })
})
