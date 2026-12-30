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
  /** The clouds: their lit edge on the side toward the sun, and their shadow side */
  clouds: readonly [lit: Lab, shade: Lab]
  /** How far the stars have come out, 0 (none) to 1 (all the app draws) */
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
  {
    sunDeg: 25,
    toward: DAY_COLUMN,
    away: DAY_COLUMN,
    clouds: [
      [98.43, 0.39, 4.26],
      [67.29, -1.79, -12.57],
    ],
    stars: 0,
  },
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
    clouds: [
      [95, 1, 5],
      [72, 0, -5],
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
    clouds: [
      [94, 3, 14],
      [68, 0, -8],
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
    clouds: [
      [90, 8, 22],
      [64, 1, -9],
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
    clouds: [
      [84, 16, 24],
      [56, 2, -9],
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
    clouds: [
      [70, 16, 14],
      [45, 4, -11],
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
    clouds: [
      [52, 14, 6],
      [35, 4, -12],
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
    clouds: [
      [35, 6, -4],
      [24, 3, -10],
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
    clouds: [
      [22, 3, 0],
      [15, 2, -6],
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
    clouds: [
      [19, 3, 5],
      [10, 1, -2],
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

/** Sun height down to which the clouds' lit edge away from the sun still stands out, degrees */
const LAST_LIT_SUN_DEG = -3

/** How much darker the lit edge is away from the sun than toward it, L* */
const AWAY_DARKER = 15

/** The lit edge away from the sun: by day as light as toward it, and as dark as the shadow side once the sun is gone */
function litAway({ sunDeg, clouds: [lit, shade] }: SkyRow): Lab {
  if (sunDeg === DAY_SKY_SUN_DEG) return lit
  return sunDeg < LAST_LIT_SUN_DEG ? shade : [lit[0] - AWAY_DARKER, lit[1], lit[2]]
}

/**
 * Each row's cloud colours in linear light, held to what a screen shows: lit toward the sun, lit away from it and shadow
 * side, channel by channel
 */
const LINEAR_CLOUDS = SKY_ROWS.map((row) =>
  [row.clouds[0], litAway(row), row.clouds[1]].flatMap(labToLinear).map((light) => Math.min(1, light)),
)

/** The sky at one sun height, as the shader reads it */
export interface SkyColours {
  /** Screen colours, 0 to 1: the side toward the sun from low to straight up, then the side away from it */
  readonly colours: Cesium.Cartesian3[]
  /** How fast each colour changes along `SKY_KNOT_HEIGHTS` */
  readonly slopes: Cesium.Cartesian3[]
  /** How far the stars have come out, 0 (none) to 1 (all the app draws) */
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

/** The rows a sun height lies between, the lower one's index, and how far down it lies toward that one, 0 to 1 */
function rowsAt(sunDeg: number): { lower: number; share: number } {
  const last = SKY_ROWS.length - 1
  let lower = 1
  while (lower < last && sunDeg < SKY_ROWS[lower].sunDeg) lower++
  const above = SKY_ROWS[lower - 1].sunDeg
  return { lower, share: Cesium.Math.clamp((above - sunDeg) / (above - SKY_ROWS[lower].sunDeg), 0, 1) }
}

/**
 * Writes the clear sky's colours for a sun height, its table rows blended in linear light
 *
 * @param sunDeg - Sun height, degrees
 * @param result - Written in place
 */
export function writeSkyColours(sunDeg: number, result: SkyColours): void {
  const { lower, share } = rowsAt(sunDeg)
  const from = LINEAR_ROWS[lower - 1]
  const to = LINEAR_ROWS[lower]
  for (let i = 0; i < ROW_VALUES; i++) mixed[i] = from[i] + (to[i] - from[i]) * share
  for (let channel = 0; channel < CHANNELS; channel++) writeChannel(channel, result)
  result.stars = Cesium.Math.lerp(SKY_ROWS[lower - 1].stars, SKY_ROWS[lower].stars, share)
}

/**
 * The sky's colour at a height on one side, worked out between the knots as the sky's shader does
 *
 * @param sky - From `writeSkyColours`
 * @param side - The side toward the sun or the one away from it
 * @param deg - Degrees above the horizon; below the lowest knot the colour stays that of the lowest
 * @param result - Screen colour, 0 to 1, written in place
 * @returns `result`
 */
export function skyColourAt(
  { colours, slopes }: SkyColours,
  side: 'toward' | 'away',
  deg: number,
  result: Cesium.Cartesian3,
): Cesium.Cartesian3 {
  const height = Math.log2(Math.max(deg, KNOT_DEG[0]) + HEIGHT_OFFSET_DEG)
  let span = 0
  while (span < SKY_KNOTS - 2 && height >= SKY_KNOT_HEIGHTS[span + 1]) span++
  const width = SKY_KNOT_HEIGHTS[span + 1] - SKY_KNOT_HEIGHTS[span]
  const t = Math.min(1, (height - SKY_KNOT_HEIGHTS[span]) / width)
  const next = t * t * (3 - 2 * t)
  const slopeHere = width * t * (1 - t) ** 2
  const slopeNext = width * t * t * (t - 1)
  const at = (side === 'toward' ? 0 : SKY_KNOTS) + span
  for (const key of CHANNEL_KEYS) {
    result[key] =
      colours[at][key] * (1 - next) +
      slopes[at][key] * slopeHere +
      colours[at + 1][key] * next +
      slopes[at + 1][key] * slopeNext
  }
  return result
}

/** The clouds' screen colours at one sun height, 0 to 1 */
export interface CloudColours {
  /** The lit edge on the side toward the sun */
  readonly litToward: Cesium.Cartesian3
  /** The lit edge on the side away from it */
  readonly litAway: Cesium.Cartesian3
  /** The shadow side, the same all round */
  readonly shade: Cesium.Cartesian3
}

export function createCloudColours(): CloudColours {
  return { litToward: new Cesium.Cartesian3(), litAway: new Cesium.Cartesian3(), shade: new Cesium.Cartesian3() }
}

/**
 * Writes the clouds' colours for a sun height, their table rows blended in linear light
 *
 * @param sunDeg - Sun height, degrees
 * @param lightShare - The part of a clear sky's light the clouds leave, 0 to 1
 * @param result - Written in place
 */
export function writeCloudColours(sunDeg: number, lightShare: number, result: CloudColours): void {
  const { lower, share } = rowsAt(sunDeg)
  for (const [i, colour] of [result.litToward, result.litAway, result.shade].entries()) {
    for (const [channel, key] of CHANNEL_KEYS.entries()) {
      const at = i * CHANNELS + channel
      const light = Cesium.Math.lerp(LINEAR_CLOUDS[lower - 1][at], LINEAR_CLOUDS[lower][at], share)
      colour[key] = encode(lightShare * light)
    }
  }
}
