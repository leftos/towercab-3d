/**
 * The facade shader's per-face window fit, as TypeScript twins of its GLSL (`facadeShader.ts`), line
 * for line, so tests can check what the shader draws.
 *
 * `matchFace` finds the face of a feature's table range that a wall point lies on, in the table's
 * frame (relative to the feature's base, along its up); `fitOpening` fits whole bays along the
 * face's run, between a pier at each end of an open run and none on a closed loop, and whole rows
 * between the face's base band and its parapet, the rows fixed first and the bands shrunk to fit
 * them, and says whether the point lies in an opening.
 */
import {
  FACADE_BASE_BAND_M,
  FACADE_PARAPET_M,
  FACADE_PIER_M,
  FACE_GATE_COS,
  FACE_PLANE_TOL_M,
  FACE_S_TOL_M,
  FACES_PER_FEATURE_MAX,
} from '@/constants'
import { FACE_TEXELS, type FaceTable } from '@/utils/buildingFaces'

type Vec2 = readonly [number, number]
type Vec3 = readonly [number, number, number]

/** Lowest row of windows the fit gives a wall with room for it; a lower wall keeps one row of what it has. */
export const STOREY_MIN_M = 2.4

/** Highest row of windows the fit allows, metres, and the storey height's cap against bad OSM tags. */
export const STOREY_MAX_M = 6.0

/** Thinnest base band or parapet, metres, when a short wall shrinks them to keep its row. */
export const BAND_MIN_M = 0.1

/** Lowest row of windows on the shortest wall that keeps one, metres. */
const ROW_MIN_M = 1.0

/** Slack, metres, every floor and round of the fit takes, so float32 fits the same rows as doubles at a tie. */
export const FIT_EPS_M = 1e-3

/** Wall height, metres, under which a face draws no openings: one lowest row between two thinnest bands. */
export const WALL_MIN_M = ROW_MIN_M + 2 * BAND_MIN_M

/**
 * Highest cosine between a run's outward normal and the longest run's for the run to face away from it: a run
 * this close to opposite the longest can carry a fire station's apparatus doors.
 */
export const DOOR_OPPOSITE_COS = -0.9

/** Shortest run, as a share of the longest run's length, that a run opposite the longest needs to carry doors. */
export const DOOR_OPPOSITE_SHARE = 0.5

/** The face a wall point lies on, as the shader's match returns it. */
export interface FaceMatch {
  /** Position along the face's run, metres from the run's start. */
  readonly u: number
  /** The run's length, negative for a closed loop. */
  readonly length: number
  /** The face's bottom and top along up. */
  readonly h0: number
  readonly h1: number
  /** The face's index in the table. */
  readonly face: number
  /** The index of the run's first face: the run's identity. */
  readonly run: number
}

/** What the fit needs of a facade grammar (`FacadeGrammar`). */
export interface FitGrammar {
  readonly bayM: number
  readonly floorM: number
  readonly storeysFromLevels: boolean
  readonly opening: 'glass' | 'gap' | 'none'
  readonly lo: Vec2
  readonly hi: Vec2
}

/** Where a wall point lies in the window grid fitted to its face. */
export interface FacadeFit {
  /** Whether it lies in a cell of the grid: between the end piers and between the bands. */
  readonly inside: boolean
  /** Its position in bays from the run's first pier and rows from the base band. */
  readonly cell: Vec2
  /** The fitted bay width and row pitch, metres; 0 where the face draws no openings. */
  readonly bay: number
  readonly pitch: number
  /** Whether it lies in an opening (the grammar's rectangle in its cell). */
  readonly opening: boolean
}

const NO_FIT: FacadeFit = { inside: false, cell: [0, 0], bay: 0, pitch: 0, opening: false }

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/** GLSL's `round` for the fit: half up, as `floor(x + 0.5)`, the same on every GPU. */
const roundHalfUp = (x: number) => Math.floor(x + 0.5)

/** GLSL's `mod`: the remainder with the sign of the divisor. */
const glslMod = (x: number, y: number) => x - y * Math.floor(x / y)

function texel(table: FaceTable, k: number): [number, number, number, number] {
  const column = k % table.width
  const row = Math.min(Math.floor(k / table.width), table.height - 1)
  const o = (row * table.width + column) * 4
  return [table.texels[o], table.texels[o + 1], table.texels[o + 2], table.texels[o + 3]]
}

/**
 * The first face of a feature's range that a wall point lies on, as the shader's `facadeFace`: the
 * fragment's normal gates each face, the point must lie within `FACE_PLANE_TOL_M` of its plane and
 * within `FACE_S_TOL_M` of its ends along `cross(up, the face's stored normal)`.
 *
 * @param table - The tile's face table
 * @param first - The feature's first face (lookup row 1, z)
 * @param count - The feature's face count (lookup row 1, w)
 * @param p - The point relative to the feature's base
 * @param n - The fragment's normal
 * @param up - The feature's up
 * @returns The match, or undefined where no face matches
 */
export function matchFace(
  table: FaceTable,
  first: number,
  count: number,
  p: Vec3,
  n: Vec3,
  up: Vec3,
): FaceMatch | undefined {
  for (let i = 0; i < FACES_PER_FEATURE_MAX; i++) {
    if (i >= count) break
    const k = FACE_TEXELS * (first + i)
    const plane = texel(table, k)
    const normal: Vec3 = [plane[0], plane[1], plane[2]]
    if (dot(n, normal) < FACE_GATE_COS || Math.abs(dot(p, normal) - plane[3]) > FACE_PLANE_TOL_M) continue
    const ends = texel(table, k + 1)
    const across: Vec3 = [
      up[1] * normal[2] - up[2] * normal[1],
      up[2] * normal[0] - up[0] * normal[2],
      up[0] * normal[1] - up[1] * normal[0],
    ]
    const s = dot(p, across) / Math.hypot(...across)
    if (s < ends[0] - FACE_S_TOL_M || s > ends[1] + FACE_S_TOL_M) continue
    const span = texel(table, k + 2)
    const u = ends[2] + Math.min(Math.max(s, ends[0]), ends[1]) - ends[0]
    return { u, length: ends[3], h0: span[0], h1: span[1], face: first + i, run: span[2] }
  }
  return undefined
}

const fract = (x: number) => x - Math.floor(x)

/** The shader's `facadeHash12`: a hash of a 2D point into [0, 1). */
export function facadeHash12(p: Vec2): number {
  let x = fract(p[0] * 0.1031)
  let y = fract(p[1] * 0.1031)
  let z = fract(p[0] * 0.1031)
  const d = x * (y + 33.33) + y * (z + 33.33) + z * (x + 33.33)
  x += d
  y += d
  z += d
  return fract((x + y) * z)
}

/**
 * Seed numbers that place a window's glass, lit, group and bay picks at different points: the shader
 * reads the same constants in `facadeShader.ts`.
 */
export const LIT_SEED_SCALE = 1.37
export const LIT_SEED_OFFSET: Vec2 = [7, 3]
export const GROUP_SEED_OFFSET: Vec2 = [13, 5]
export const BAY_SEED_SCALE = 1.91
export const BAY_SEED_ROW = 7.5

/**
 * The hashes that pick a window's glass shade and whether it is lit, as the shader takes them from
 * the window's cell and its run's identity.
 *
 * @param cell - The point's place in the fitted grid (`FacadeFit.cell`)
 * @param run - The index of the run's first face (`FaceMatch.run`)
 */
export function windowHashes(cell: Vec2, run: number): { glass: number; lit: number } {
  const { glass, lit } = cellSeeds(cell)
  return {
    glass: facadeHash12([facadeHash12(glass), run]),
    lit: facadeHash12([facadeHash12(lit), run]),
  }
}

/**
 * The points a window's glass and lit picks hash before its run's identity, as the shader seeds them:
 * two different points for every cell. The row is clamped at 0, so the foot in the base band takes
 * the ground row's picks, as the shader's `pickId`.
 *
 * @param cell - The point's place in the fitted grid (`FacadeFit.cell`)
 */
export function cellSeeds(cell: Vec2): { glass: Vec2; lit: Vec2 } {
  const id: Vec2 = [Math.floor(cell[0]), Math.max(Math.floor(cell[1]), 0)]
  return {
    glass: id,
    lit: [id[0] * LIT_SEED_SCALE + LIT_SEED_OFFSET[0], id[1] * LIT_SEED_SCALE + LIT_SEED_OFFSET[1]],
  }
}

/**
 * The point a window's lit group hashes before its run's identity, as the shader's `facadeWindowLit`
 * seeds it: the group's place along its row and the row, scaled by `LIT_GROUP_SCALE` and offset.
 * The row is clamped at 0 like `cellSeeds`.
 *
 * @param cell - The point's place in the fitted grid (`FacadeFit.cell`)
 * @param groupBays - Bays a lit group spans along a row (`FacadeLight.groupBays`)
 */
export function groupSeed(cell: Vec2, groupBays: number): Vec2 {
  const id: Vec2 = [Math.floor(cell[0]), Math.max(Math.floor(cell[1]), 0)]
  return [
    Math.floor(id[0] / groupBays) * LIT_GROUP_SCALE + GROUP_SEED_OFFSET[0],
    id[1] * LIT_GROUP_SCALE + GROUP_SEED_OFFSET[1],
  ]
}

/** Share of a lit group's windows that glow, and of a dark group's. */
export const LIT_GROUP_RATE = 0.8
export const LIT_DARK_RATE = 0.08

/**
 * Scales a group's id before its hash (`groupSeed`); the offset added after it keeps the group's pick
 * apart from its first window's glass and lit picks.
 */
export const LIT_GROUP_SCALE = 2.11

/** A lit group this many bays long or longer runs along a floor: its light is a ribbon. */
export const RIBBON_BAYS = 24

/**
 * A ribbon's light: `RIBBON.litRate` of a lit stretch's windows glow and `RIBBON.darkRate` of a dark
 * one's, the dark rate never over `RIBBON.darkShare` of the class's share, so that nearly all of a small
 * share still lights whole stretches. A stretch's colour and level picks are hashes of their own, from its
 * seed moved by its run and by `RIBBON.colourSeed` or `RIBBON.levelSeed`, so neither follows whether it is
 * lit; each window moves the level `RIBBON.paneMix` of the way to its own pick.
 */
export const RIBBON = {
  litRate: 0.97,
  darkRate: 0.03,
  darkShare: 0.1,
  paneMix: 0.2,
  colourSeed: [29, 11],
  levelSeed: [47, 23],
} as const

/** Lit-window colours in linear light: 2700 K, 3500 K, 4500 K, and a warm curtain. */
export const LIT_WARM: Vec3 = [1.0, 0.7, 0.4]
export const LIT_NEUTRAL: Vec3 = [1.0, 0.84, 0.64]
export const LIT_COOL: Vec3 = [0.82, 0.88, 1.0]
export const LIT_CURTAIN: Vec3 = [1.0, 0.6, 0.3]

/** A lit window's intensity: the base times a class level times a pick between dim and bright. */
export const LIT_BASE = 0.8
export const LIT_DIM = 0.7
export const LIT_BRIGHT = 1.1

/** A curtained window's intensity, as a share of an open one's. */
export const LIT_CURTAIN_DIM = 0.3

/** Glow at a pane's sill as a share of its head, for ceiling light. */
export const LIT_SILL_SHADE = 0.65

/** Brightness multiplier on a lit pane's glow once the pane is smaller than a pixel (far away). */
export const LIT_DISTANT_BOOST = 1.6

/** The scales that turn a window's glass and lit hashes into its colour, intensity and curtain picks. */
export const LIT_PICKS = [7.31, 5.77, 3.17] as const

/** The scales of the two tint hashes, drawn from the lookup's hash by `fract`, and how far each tints a wall. */
export const TINT_JITTER_HASH: Vec2 = [251, 419]
export const TINT_JITTER_L = 0.12
export const TINT_JITTER_B: Vec3 = [0.015, 0.005, -0.045]

/** The local hours of a class's lit-share knots, evening to morning, in order. */
export const LIT_KNOT_HOURS = [18, 20, 22, 0, 2, 5, 7] as const

/** A class's lit-share knots, one share at each of `LIT_KNOT_HOURS`. */
export type LitShares = readonly [number, number, number, number, number, number, number]

/** The knots' offsets from the first knot hour: 0, 2, 4, 6, 8, 11, 13; 24 leads back to the first. */
export const LIT_KNOT_OFFSETS: readonly number[] = LIT_KNOT_HOURS.map((hour) => glslMod(hour - LIT_KNOT_HOURS[0], 24))

/**
 * The share of a class's windows lit at a local hour, as the shader's `facadeLitShare` computes it:
 * linear between the knots at `LIT_KNOT_HOURS`, and from the last knot back to the first through
 * the day.
 *
 * @param shares - The class's lit-share knots, at `LIT_KNOT_HOURS`
 * @param hour - The local hour, 0 to 24
 * @returns The share of windows lit at that hour
 */
export function litShareAt(shares: LitShares, hour: number): number {
  const t = glslMod(hour - LIT_KNOT_HOURS[0], 24)
  for (let i = 0; i < LIT_KNOT_OFFSETS.length; i++) {
    const start = LIT_KNOT_OFFSETS[i]
    const end = i + 1 < LIT_KNOT_OFFSETS.length ? LIT_KNOT_OFFSETS[i + 1] : 24
    if (t >= end) continue
    const from = shares[i]
    const to = shares[(i + 1) % LIT_KNOT_HOURS.length]
    return from + ((to - from) * (t - start)) / (end - start)
  }
  return shares[0]
}

/** A class's night lights. */
export interface FacadeLight {
  /** Share of its windows lit at each of the seven `LIT_KNOT_HOURS`. */
  readonly shares: LitShares
  /** Share of lit windows in warm and in neutral colour; the rest are cool. */
  readonly warm: number
  readonly neutral: number
  /** Share of lit windows curtained. */
  readonly curtain: number
  /** Bays a lit group spans along a row. */
  readonly groupBays: number
  /** The class's intensity, as a share of `LIT_BASE`. */
  readonly level: number
  /** Whether the lowest row is always a lit stretch, whatever the share. */
  readonly groundRowLit: boolean
}

/**
 * Whether a window is lit, as the shader's `facadeWindowLit`: a group of bays in a row is picked
 * lit or dark, then `LIT_GROUP_RATE` of a lit group's windows glow and `LIT_DARK_RATE` of a dark
 * group's, with the groups' share set so the class's share at that hour holds on average. A ribbon
 * takes `RIBBON`'s two rates. Where `groundRowLit` holds, every stretch of the lowest row is lit.
 *
 * @param cell - The point's place in the fitted grid (`FacadeFit.cell`)
 * @param run - The index of the run's first face (`FaceMatch.run`)
 * @param light - The class's night lights
 * @param hour - The local hour, 0 to 24
 */
export function windowLit(cell: Vec2, run: number, light: FacadeLight, hour: number): boolean {
  const share = litShareAt(light.shares, hour)
  const ribbon = light.groupBays >= RIBBON_BAYS
  const rate = Math.max(ribbon ? RIBBON.litRate : LIT_GROUP_RATE, share)
  const dark = ribbon ? Math.min(RIBBON.darkRate, share * RIBBON.darkShare) : Math.min(LIT_DARK_RATE, share)
  const groups = (share - dark) / (rate - dark)
  const litStretch = (light.groundRowLit && cell[1] < 1) || litGroup(cell, run, light.groupBays) < groups
  return windowHashes(cell, run).lit < (litStretch ? rate : dark)
}

/**
 * The hash of a window's group of bays, as the shader's `facadeLitGroup`: it picks the group lit or
 * dark.
 *
 * @param cell - The point's place in the fitted grid (`FacadeFit.cell`)
 * @param run - The index of the run's first face (`FaceMatch.run`)
 * @param groupBays - Bays a group spans along a row (`FacadeLight.groupBays`)
 */
export function litGroup(cell: Vec2, run: number, groupBays: number): number {
  return facadeHash12([facadeHash12(groupSeed(cell, groupBays)), run])
}

/** A window's colour and level picks, a ribbon's from its stretch, as the shader's `facadeLitGlow`. */
function stretchPicks(own: Vec2, cell: Vec2, run: number, groupBays: number): Vec2 {
  if (groupBays < RIBBON_BAYS) return own
  const [x, y] = groupSeed(cell, groupBays)
  const stretch = ([dx, dy]: Vec2) => facadeHash12([x + run + dx, y + dy])
  const level = stretch(RIBBON.levelSeed)
  return [stretch(RIBBON.colourSeed), level + (own[1] - level) * RIBBON.paneMix]
}

/**
 * A lit window's glow in linear light at the pane's head, as the shader's `facadeLitGlow`, from the
 * picks it takes off the window's hashes.
 *
 * @param cell - The point's place in the fitted grid (`FacadeFit.cell`)
 * @param run - The index of the run's first face (`FaceMatch.run`)
 * @param light - The class's night lights
 */
export function litGlow(cell: Vec2, run: number, light: FacadeLight): Vec3 {
  const { glass, lit } = windowHashes(cell, run)
  const own: Vec2 = [fract(glass * LIT_PICKS[0]), fract(lit * LIT_PICKS[1])]
  const [colourPick, levelPick] = stretchPicks(own, cell, run, light.groupBays)
  const curtainPick = fract((glass + lit) * LIT_PICKS[2])
  const open = colourPick < light.warm ? LIT_WARM : colourPick < light.warm + light.neutral ? LIT_NEUTRAL : LIT_COOL
  const curtained = curtainPick < light.curtain
  const scale = LIT_BASE * light.level * (LIT_DIM + (LIT_BRIGHT - LIT_DIM) * levelPick)
  const colour = curtained ? LIT_CURTAIN : open
  return [0, 1, 2].map((i) => colour[i] * scale * (curtained ? LIT_CURTAIN_DIM : 1)) as unknown as Vec3
}

/**
 * The mean a lit pane glows over its height and over a class's picks, in linear light: what the far
 * tint glows by. The near tier boosts panes under a pixel (`LIT_DISTANT_BOOST`) and the far tint
 * does not, so the mean is not kept across a tier change.
 *
 * @param light - The class's night lights
 */
export function litMeanLinear(light: FacadeLight): [number, number, number] {
  const cool = 1 - light.warm - light.neutral
  const open = 1 - light.curtain
  const gradient = (1 + LIT_SILL_SHADE) / 2
  const level = (LIT_BASE * light.level * (LIT_DIM + LIT_BRIGHT)) / 2
  const channel = (i: number) =>
    level *
    gradient *
    (open * (light.warm * LIT_WARM[i] + light.neutral * LIT_NEUTRAL[i] + cool * LIT_COOL[i]) +
      light.curtain * LIT_CURTAIN_DIM * LIT_CURTAIN[i])
  return [channel(0), channel(1), channel(2)]
}

/** Narrowest footprint, in metres, `paneCover` filters over: the shader's `look.m` is at least this. */
export const COVER_FOOTPRINT_MIN_M = 1e-4

/**
 * The share of a footprint `footprint` metres wide, centred on `q`, that the opening [lo, hi]
 * covers, as the shader's `facadePaneCover` computes it: the opening's integral over the footprint,
 * divided by its width. The opening repeats every cell when `lo` is at or above its cell's start,
 * and stands once, never repeating, when it starts below its cell.
 *
 * @param q - Position across the cells, metres
 * @param lo - Start of the opening in its cell, metres
 * @param hi - End of the opening in its cell, metres
 * @param cell - Width of one cell, metres
 * @param footprint - Width of the pixel footprint, metres
 * @returns The share of the footprint the opening covers
 */
export function paneCover(q: number, lo: number, hi: number, cell: number, footprint: number): number {
  const m = Math.max(footprint, COVER_FOOTPRINT_MIN_M)
  const w = hi - lo
  const repeat = lo < 0 ? 0 : 1
  const integral = (x: number) => {
    const k = repeat * Math.floor(x / cell)
    return k * w + Math.min(Math.max(x - k * cell - lo, 0), w)
  }
  return (integral(q + m / 2) - integral(q - m / 2)) / m
}

/**
 * The factor per channel a wall tint jitter of `light` and `warm`, each in [-1, 1), puts on a wall.
 *
 * @param light - The lightness jitter
 * @param warm - The warmth jitter
 */
export function jitterFactor(light: number, warm: number): Vec3 {
  return [0, 1, 2].map((i) => (1 + TINT_JITTER_L * light) * (1 + TINT_JITTER_B[i] * warm)) as unknown as Vec3
}

/**
 * A building's wall tint jitter, as the shader's: a second hash of its lookup hash, so it holds across
 * tile levels, shifts its lightness and warmth.
 *
 * @param hash - The building's lookup hash
 * @returns The factor per channel on the wall colour
 */
export function tintFactor(hash: number): Vec3 {
  return jitterFactor(fract(hash * TINT_JITTER_HASH[0]) * 2 - 1, fract(hash * TINT_JITTER_HASH[1]) * 2 - 1)
}

/** Share of a house wall's bays that stand blank. */
export const HOUSE_BLANK_SHARE = 0.4

/** The most bays the shader looks across for the highest pick. */
export const HOUSE_BAYS_MAX = 64

/**
 * A bay's pick, as the shader's `facadeBayPick`: a hash of the bay's index and its run's identity.
 *
 * @param bay - The bay's index along its run
 * @param run - The index of the run's first face (`FaceMatch.run`)
 */
export function bayPick(bay: number, run: number): number {
  return facadeHash12([facadeHash12(bayPickSeed(bay)), run])
}

/**
 * The point a bay's pick hashes before its run's identity, as the shader's `facadeBayPick` seeds it: a
 * half-integer y, so it never meets the glass seed of a window in its bay, an integer cell.
 *
 * @param bay - The bay's index along its run
 */
export function bayPickSeed(bay: number): Vec2 {
  return [bay * BAY_SEED_SCALE, BAY_SEED_ROW]
}

/**
 * Whether a house bay stands blank, as the shader's `facadeHouseBlank`: its pick is under
 * `HOUSE_BLANK_SHARE` and another bay of its wall picks higher, so a wall of two or more bays keeps
 * at least one window bay and a one-bay wall never blanks.
 *
 * @param bay - The bay's index along its run
 * @param bays - The wall's fitted bays
 * @param run - The index of the run's first face (`FaceMatch.run`)
 */
export function houseBayBlank(bay: number, bays: number, run: number): boolean {
  const pick = bayPick(bay, run)
  if (bays < 1.5 || pick >= HOUSE_BLANK_SHARE) return false
  for (let i = 0; i < Math.min(bays, HOUSE_BAYS_MAX); i++) {
    if (i === bay) continue
    if (bayPick(i, run) > pick) return true
  }
  return false
}

/**
 * A wall's albedo, as the shader's `facadeAlbedo`: its tone times its jitter factor, scaled down
 * where a channel would pass 1 so no albedo does and the hue holds.
 *
 * @param tone - The wall tone in linear light
 * @param factor - Its jitter factor (`jitterFactor`)
 */
export function wallAlbedo(tone: Vec3, factor: Vec3): Vec3 {
  const jittered = [0, 1, 2].map((i) => tone[i] * factor[i])
  const peak = Math.max(1, ...jittered)
  return jittered.map((channel) => channel / peak) as unknown as Vec3
}

/** Float arithmetic: identity for doubles, `Math.fround` for the shader's float32. */
export type FitArithmetic = (x: number) => number

const doubles: FitArithmetic = (x) => x

/**
 * Rows of windows on a wall `wall` metres high, as the shader's `facadeRows`, fixed before its bands:
 * the packed level count where the grammar takes it, raised until no row is higher than
 * `STOREY_MAX_M`, else the wall over the grammar's storey, rounded; then at most the rows that fit
 * at `STOREY_MIN_M` between two `BAND_MIN_M` bands, and at least one. Every floor and round takes
 * `FIT_EPS_M`, so float32 gives the same rows as doubles at a wall that divides to a tie.
 *
 * @param wall - The wall's height, metres
 * @param grammar - The building class's facade grammar
 * @param levels - The packed storey count, 0 when unknown
 * @param f - Each operation's rounding: `Math.fround` to run the shader's float32 arithmetic
 */
export function fittedRows(wall: number, grammar: FitGrammar, levels: number, f: FitArithmetic = doubles): number {
  const eps = f(FIT_EPS_M)
  const fromLevels = grammar.storeysFromLevels && levels >= 1
  const wanted = fromLevels
    ? Math.max(levels, Math.ceil(f(f(wall - eps) / f(STOREY_MAX_M))))
    : Math.max(1, Math.floor(f(f(f(wall + eps) / f(grammar.floorM)) + 0.5)))
  const most = Math.floor(f(f(f(wall - f(2 * BAND_MIN_M)) + eps) / f(STOREY_MIN_M)))
  return Math.max(1, Math.min(wanted, most))
}

/**
 * The base band and parapet of a wall, as the shader's `facadeBands`: their full heights, shrunk in
 * proportion where the wall is too short for those and its rows at `STOREY_MIN_M`, each at least
 * `BAND_MIN_M`.
 *
 * @param wall - The wall's height, metres
 * @param rows - The wall's rows (`fittedRows`)
 * @returns The two bands' heights, metres
 */
export function fittedBands(wall: number, rows: number): { base: number; parapet: number } {
  const room = (wall - rows * STOREY_MIN_M) / (FACADE_BASE_BAND_M + FACADE_PARAPET_M)
  const scale = Math.min(Math.max(room, 0), 1)
  return {
    base: Math.max(FACADE_BASE_BAND_M * scale, BAND_MIN_M),
    parapet: Math.max(FACADE_PARAPET_M * scale, BAND_MIN_M),
  }
}

/**
 * The row pitch of a wall `wall` metres high, as the shader's `facadePitch`: the height between its
 * bands over its rows, the pitch `fitOpening` fits on a matched face of that wall.
 *
 * @param wall - The wall's height, metres
 * @param grammar - The building class's facade grammar
 * @param levels - The packed storey count, 0 when unknown
 * @returns The row pitch, metres
 */
export function fittedPitch(wall: number, grammar: FitGrammar, levels: number): number {
  const rows = fittedRows(wall, grammar, levels)
  const bands = fittedBands(wall, rows)
  return (wall - bands.base - bands.parapet) / rows
}

/**
 * Whether a run carries a fire station's apparatus doors, mirroring the shader's `facadeOppositeRun`: the
 * longest run does, and so does an open run facing away from an open longest run (its normal within
 * `DOOR_OPPOSITE_COS` of opposite) that is at least `DOOR_OPPOSITE_SHARE` of its length.
 *
 * @param run - The run's outward normal and length, negative for a closed loop
 * @param longest - The feature's longest run's outward normal and length, negative for a closed loop
 * @param isLongest - Whether the run is the longest run
 * @returns True where the run draws doors
 */
export function doorRun(
  run: { normal: Vec3; length: number },
  longest: { normal: Vec3; length: number },
  isLongest: boolean,
): boolean {
  return (
    isLongest ||
    (longest.length >= 0 &&
      run.length >= 0 &&
      dot(run.normal, longest.normal) <= DOOR_OPPOSITE_COS &&
      run.length >= DOOR_OPPOSITE_SHARE * longest.length)
  )
}

/**
 * Fits whole bays along a matched face's run and whole rows between its bands, as the shader's
 * `facadeFit`, and places a point in that grid.
 *
 * @param match - The face the point lies on (`matchFace`), or undefined: no openings
 * @param h - The point's height along up, relative to the feature's base (the table's frame)
 * @param grammar - The building class's facade grammar
 * @param levels - The packed storey count, 0 when unknown
 * @returns The point's place in the fitted grid
 */
export function fitOpening(match: FaceMatch | undefined, h: number, grammar: FitGrammar, levels: number): FacadeFit {
  if (match === undefined) return NO_FIT
  const closed = match.length < 0
  const length = Math.abs(match.length)
  const pier = closed ? 0 : FACADE_PIER_M
  const span = length - 2 * pier
  const wall = match.h1 - match.h0
  const rows = fittedRows(wall, grammar, levels)
  const bands = fittedBands(wall, rows)
  const bottom = match.h0 + bands.base
  const usable = match.h1 - bands.parapet - bottom
  if (span <= 0 || wall < WALL_MIN_M - FIT_EPS_M) return NO_FIT
  const bays = Math.max(1, roundHalfUp((span + FIT_EPS_M) / grammar.bayM))
  const bay = span / bays
  const pitch = usable / rows
  const along = closed ? glslMod(match.u, length) : match.u - pier
  const cell: Vec2 = [along / bay, (h - bottom) / pitch]
  const i = Math.floor(cell[0])
  const j = Math.floor(cell[1])
  const inside = i >= 0 && i < bays && j >= 0 && j < rows
  const fx = cell[0] - i
  const fy = cell[1] - j
  const inRect = fx >= grammar.lo[0] && fx <= grammar.hi[0] && fy >= grammar.lo[1] && fy <= grammar.hi[1]
  return { inside, cell, bay, pitch, opening: inside && grammar.opening !== 'none' && inRect }
}
