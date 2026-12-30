import * as Cesium from 'cesium'

/** L*, a* and b* of a colour as it is seen on screen */
type Lab = readonly [number, number, number]

/** The sky's colours at 1, 5, 15 and 45 degrees up */
type SkyColumn = readonly [Lab, Lab, Lab, Lab]

export interface SkyRow {
  /** Sun height the colours belong to, degrees */
  sunDeg: number
  toward: SkyColumn
  away: SkyColumn
  /** Share of the stars seen high up, 0 to 1 */
  stars: number
}

/** The sky of a high sun, the same all round: lighter overhead and less green low down than CesiumJS's own */
const DAY_COLUMN: SkyColumn = [
  [92, -3, -6],
  [84, -5, -20],
  [74, -3, -31],
  [60, 0, -36],
]

/**
 * The sky by the sun's height, from the highest sun to the lowest
 *
 * Each colour is one a screen can show: a brighter one would be cut off there and change its hue.
 */
export const SKY_ROWS: readonly SkyRow[] = [
  { sunDeg: 25, toward: DAY_COLUMN, away: DAY_COLUMN, stars: 0 },
  {
    sunDeg: 10,
    toward: [
      [86, 2, 14],
      [92, 0, 9],
      [92, -1, 0],
      [78, -1, -19],
    ],
    away: [
      [78, 0, 6],
      [86, -3, -9],
      [82, -3, -20],
      [70, 0, -29],
    ],
    stars: 0,
  },
  {
    sunDeg: 5,
    toward: [
      [83.8, 14, 33.3],
      [86.4, 11.3, 26.6],
      [89.8, 3.5, 7.5],
      [77, 0, -16],
    ],
    away: [
      [78, 1, 9],
      [80, -4, -5],
      [81, -2, -17],
      [71, 1, -25],
    ],
    stars: 0,
  },
  {
    sunDeg: 2,
    toward: [
      [74.3, 30.1, 45.8],
      [78.2, 23.8, 37.1],
      [87, 9.2, 14.2],
      [75, -1, -14],
    ],
    away: [
      [74, 2, 4],
      [80, -1, 1],
      [79, -3, -12],
      [69, -2, -20],
    ],
    stars: 0,
  },
  {
    sunDeg: 0,
    toward: [
      [69, 40.6, 52.1],
      [73.4, 32.2, 43.7],
      [83, 12, 18.8],
      [70, -2, -15],
    ],
    away: [
      [63, 2, -7],
      [71, 5, 3],
      [73, -2, -10],
      [65, -2, -19],
    ],
    stars: 0,
  },
  {
    sunDeg: -3,
    toward: [
      [68, 43, 55.2],
      [70.5, 35, 45.4],
      [75, 14.5, 18.3],
      [60, 2, -16],
    ],
    away: [
      [52, 2, -12],
      [56, 5, -7],
      [57, 4, -10],
      [52, 3, -20],
    ],
    stars: 0,
  },
  {
    sunDeg: -6,
    toward: [
      [57, 49, 52.9],
      [59, 41, 41.4],
      [61.5, 19.5, 15.1],
      [47, 4, -22],
    ],
    away: [
      [42, 3, -14],
      [44, 4, -15],
      [45, 4, -18],
      [41, 4, -25],
    ],
    stars: 0,
  },
  {
    sunDeg: -9,
    toward: [
      [43.2, 37.4, 34.7],
      [43.8, 29.6, 22.6],
      [42.4, 12.6, -0.2],
      [32, 4, -25],
    ],
    away: [
      [30, 4, -10],
      [31, 3, -14],
      [31, 4, -19],
      [27, 5, -24],
    ],
    stars: 0.35,
  },
  {
    sunDeg: -12,
    toward: [
      [30.6, 17.2, 17],
      [29, 12.4, 5.9],
      [24.2, 6.2, -9.3],
      [15, 4, -19],
    ],
    away: [
      [22, 3, 1],
      [20, 3, -5],
      [18, 3, -11],
      [12, 3, -15],
    ],
    stars: 0.75,
  },
  {
    sunDeg: -18,
    toward: [
      [20, 3, 6],
      [16, 2, 2],
      [12, 1, -4],
      [8, 1, -8],
    ],
    away: [
      [20, 3, 6],
      [16, 2, 2],
      [12, 1, -4],
      [8, 1, -8],
    ],
    stars: 1,
  },
]

/** Sun height that gives the day sky, degrees */
export const DAY_SKY_SUN_DEG = SKY_ROWS[0].sunDeg

/** Angles above the horizon the colours are given at, degrees; the last is straight up */
const KNOT_DEG = [1, 5, 15, 26, 45, 90] as const

/** Knots of one side of the sky, straight up included */
export const SKY_KNOTS = KNOT_DEG.length

/** Added to an angle before its logarithm is taken, degrees; the shader does the same */
export const HEIGHT_OFFSET_DEG = 2

/** The knots on the scale the shader blends along, which gives the lowest degrees most of its room */
export const SKY_KNOT_HEIGHTS = KNOT_DEG.map((deg) => Math.log2(deg + HEIGHT_OFFSET_DEG))

/** Brightness straight up as a share of the brightness at 45 degrees, in screen values */
const ZENITH_SHARE = 0.86

/** Knots a row gives colours for: the four of the table and the one `withMiddle` adds */
const TABLE_KNOTS = 5
const SIDES = 2
const CHANNELS = 3
const ROW_VALUES = SIDES * TABLE_KNOTS * CHANNELS

/** White of a screen (D65), CIE XYZ */
const WHITE = [0.9505, 1, 1.089] as const

function labToLinear([lightness, a, b]: Lab): [number, number, number] {
  const fy = (lightness + 16) / 116
  const inverse = (f: number) => (f ** 3 > 0.008856 ? f ** 3 : (f - 16 / 116) / 7.787)
  const x = WHITE[0] * inverse(fy + a / 500)
  const y = WHITE[1] * inverse(fy)
  const z = WHITE[2] * inverse(fy - b / 200)
  return [
    3.2406 * x - 1.5372 * y - 0.4986 * z,
    -0.9689 * x + 1.8758 * y + 0.0415 * z,
    0.0557 * x - 0.204 * y + 1.057 * z,
  ]
}

/** Screen value of a channel of linear light (sRGB), both 0 to 1 */
export function encode(linear: number): number {
  const value = Math.min(1, Math.max(0, linear))
  return value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055
}

/** Linear light of a channel's screen value (sRGB), both 0 to 1 */
export function decode(screen: number): number {
  return screen <= 0.04045 ? screen / 12.92 : ((screen + 0.055) / 1.055) ** 2.4
}

/**
 * A column with the colour half way between 15 and 45 degrees put in, where the sky turns from warm to blue
 *
 * It is taken in L*a*b* and never leans to green, as a blend of the screen's own channels would there.
 */
function withMiddle([low, glow, middle, high]: SkyColumn): Lab[] {
  const between: Lab = [(middle[0] + high[0]) / 2, Math.max(0, (middle[1] + high[1]) / 2), (middle[2] + high[2]) / 2]
  return [low, glow, middle, between, high]
}

/** Each row's colours in linear light: side, knot, channel */
const LINEAR_ROWS = SKY_ROWS.map((row) =>
  Float64Array.from([...withMiddle(row.toward), ...withMiddle(row.away)].flatMap(labToLinear)),
)
/** The sky at one sun height, as the shader reads it */
export interface SkyColours {
  /** Screen colours, 0 to 1: the side toward the sun from low to straight up, then the side away from it */
  readonly colours: Cesium.Cartesian3[]
  /** How fast each colour changes along `SKY_KNOT_HEIGHTS` */
  readonly slopes: Cesium.Cartesian3[]
  /** Share of the stars seen high up, 0 to 1 */
  stars: number
}

export function createSkyColours(): SkyColours {
  const vectors = () => Array.from({ length: SIDES * SKY_KNOTS }, () => new Cesium.Cartesian3())
  return { colours: vectors(), slopes: vectors(), stars: 0 }
}

/** Slope at a knot between two others that never overshoots the colours on either side (Fritsch and Carlson) */
function innerSlope(before: number, after: number, widthBefore: number, widthAfter: number): number {
  if (before * after <= 0) return 0
  const weightBefore = 2 * widthAfter + widthBefore
  const weightAfter = widthAfter + 2 * widthBefore
  return (weightBefore + weightAfter) / (weightBefore / before + weightAfter / after)
}

function writeSlopes(values: Float64Array, slopes: Float64Array): void {
  slopes.fill(0)
  for (let knot = 1; knot < SKY_KNOTS - 1; knot++) {
    const widthBefore = SKY_KNOT_HEIGHTS[knot] - SKY_KNOT_HEIGHTS[knot - 1]
    const widthAfter = SKY_KNOT_HEIGHTS[knot + 1] - SKY_KNOT_HEIGHTS[knot]
    const before = (values[knot] - values[knot - 1]) / widthBefore
    const after = (values[knot + 1] - values[knot]) / widthAfter
    slopes[knot] = innerSlope(before, after, widthBefore, widthAfter)
  }
}

const mixed = new Float64Array(ROW_VALUES)
const knotValues = new Float64Array(SKY_KNOTS)
const knotSlopes = new Float64Array(SKY_KNOTS)
const CHANNEL_KEYS = ['x', 'y', 'z'] as const

function writeChannel(channel: number, result: SkyColours): void {
  const key = CHANNEL_KEYS[channel]
  const at = (side: number, knot: number) => mixed[(side * TABLE_KNOTS + knot) * CHANNELS + channel]
  // Both sides end in one colour, since straight up has no direction round the sun.
  const top = TABLE_KNOTS - 1
  const zenith = ZENITH_SHARE * encode((at(0, top) + at(1, top)) / 2)
  for (let side = 0; side < SIDES; side++) {
    for (let knot = 0; knot < TABLE_KNOTS; knot++) knotValues[knot] = encode(at(side, knot))
    knotValues[TABLE_KNOTS] = zenith
    writeSlopes(knotValues, knotSlopes)
    for (let knot = 0; knot < SKY_KNOTS; knot++) {
      result.colours[side * SKY_KNOTS + knot][key] = knotValues[knot]
      result.slopes[side * SKY_KNOTS + knot][key] = knotSlopes[knot]
    }
  }
}

/**
 * Writes the clear sky's colours for a sun height, its table rows blended in linear light
 *
 * @param sunDeg - Sun height, degrees
 * @param result - Written in place
 */
export function writeSkyColours(sunDeg: number, result: SkyColours): void {
  const last = SKY_ROWS.length - 1
  let lower = 1
  while (lower < last && sunDeg < SKY_ROWS[lower].sunDeg) lower++
  const above = SKY_ROWS[lower - 1]
  const below = SKY_ROWS[lower]
  const share = Cesium.Math.clamp((above.sunDeg - sunDeg) / (above.sunDeg - below.sunDeg), 0, 1)
  const from = LINEAR_ROWS[lower - 1]
  const to = LINEAR_ROWS[lower]
  for (let i = 0; i < ROW_VALUES; i++) mixed[i] = from[i] + (to[i] - from[i]) * share
  for (let channel = 0; channel < CHANNELS; channel++) writeChannel(channel, result)
  result.stars = above.stars + (below.stars - above.stars) * share
}
