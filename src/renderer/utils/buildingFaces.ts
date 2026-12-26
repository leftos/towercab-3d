/**
 * The wall faces of each building feature in a tile, chained into runs, for the facade shader's
 * per-face wall table.
 *
 * A face is a flat piece of one feature's wall, found from the tile's read-back triangles: wall
 * triangles are taken strong first, then largest first, and each joins the first face whose plane holds all three of
 * its vertices, or starts a face of its own when it is large enough. A face keeps its plane, its
 * extent along the wall and its bottom and top. A run is a chain of vertical faces meeting end to
 * end through turns of at most `RUN_TURN_DEG`, so windows can fit along a whole curved or kinked
 * wall; a link whose faces' tops differ by more than `FACE_TOP_JUMP_M` is kept only where one side's
 * run is narrower than `RUN_STEP_MIN_M` or the run with the higher top is narrower than
 * `RUN_STEP_HIGH_MIN_M`. A run that closes on itself is a closed loop. A chain left open may still
 * close through wider turns, up to `RUN_CLOSE_TURN_DEG`, when at most `RUN_CLOSE_SHARE_MAX` of its
 * joints are that wide, the building fits in `FACES_PER_FEATURE_MAX` faces, no face is longer than
 * `RUN_CLOSE_FACE_SHARE_MAX` of the loop, and every run joined keeps nearly the window band it had:
 * at most `RUN_CLOSE_BOTTOM_M` lost at its bottom and `RUN_CLOSE_TOP_M` at its top, and its height
 * on the same side of `TOWER_STRIP_MIN_M`.
 * Every coordinate is relative to the feature's lowest vertex (`baseMC`), along the feature's up, in
 * the tile's model coordinates. A run's faces stop at the lower of their two end tops, so the triangle
 * of a gable end holds no rows.
 *
 * The table lays three RGBA float texels per face (`faceTexels`): (normal, plane offset),
 * (start, end, position along the run, run length, negative for a closed loop), (its run's highest
 * bottom, its run's lowest top, the tile-wide index of its run's first face, 0).
 */
import {
  FACADE_ROOF_COS,
  FACE_BUILD_CHUNK_PLANE_TESTS,
  FACE_BUILD_CHUNK_TRIANGLES,
  FACE_GATE_COS,
  FACE_JOIN_GAP_M,
  FACE_LEAN_SLOPE,
  FACE_LINK_CHUNK_WORK,
  FACE_PLANE_MERGE_M,
  FACE_STRONG_ALTITUDE_M,
  FACE_TOP_JUMP_M,
  FACE_VERTICAL_COS,
  FACES_PER_FEATURE_MAX,
  FACES_PER_TILE_MAX,
  RUN_CLOSE_BOTTOM_M,
  RUN_CLOSE_FACE_SHARE_MAX,
  RUN_CLOSE_LINKS_PER_END,
  RUN_CLOSE_SHARE_MAX,
  RUN_CLOSE_TOP_M,
  RUN_CLOSE_TURN_DEG,
  RUN_LINK_M,
  RUN_STEP_HIGH_MIN_M,
  RUN_STEP_MIN_M,
  RUN_TURN_DEG,
  TOWER_STRIP_MIN_M,
} from '@/constants'

export type Vec3 = readonly [number, number, number]

/** A flat piece of one feature's wall, relative to the feature's lowest vertex. */
export interface Face {
  /** Outward unit normal, in model coordinates. */
  readonly normal: Vec3
  /** The plane's offset: `normal · (p - base)` for every point p on it. */
  readonly d: number
  /** Start and end along `cross(up, normal)`, start below end. */
  readonly s0: number
  readonly s1: number
  /**
   * Start and end along `cross(up, normal)` with the walls' lean taken out: the extent of all the face's
   * vertices, each moved along the ellipsoid normal to the base's height. Start below end.
   */
  readonly foot0: number
  readonly foot1: number
  /** Bottom and top along the feature's up. */
  readonly h0: number
  readonly h1: number
  /** The lower of its tops at its two ends along the wall: a gable end's eave, a skillion side's low end. */
  readonly endTop: number
  /** Whether the normal is within `FACE_VERTICAL_COS` of horizontal; only vertical faces join runs. */
  readonly vertical: boolean
}

/** Faces chained end to end, in walking order (along each face's `cross(up, normal)`). */
export interface Run {
  readonly faces: readonly Face[]
  /** The position along the run of each face's start. */
  readonly u0: readonly number[]
  /** The run's length: the sum of its faces' lengths. */
  readonly length: number
  /** Whether the run closes on itself; it then starts at its joint farthest north. */
  readonly closed: boolean
  /** The run's smallest (x, y) end point on the horizontal, relative to the feature's base: a tie-break. */
  readonly end: readonly [number, number]
}

/** A feature's up and north, unit vectors in model coordinates. */
export interface FeatureFrame {
  readonly up: Vec3
  readonly north: Vec3
}

/** The triangles of one tile primitive, as far as the faces read them. */
export interface FaceGeometry {
  readonly positions: ArrayLike<number>
  readonly featureIds: ArrayLike<number>
  readonly indices: ArrayLike<number>
}

/** The per-feature stats the faces read (`TileFeatureStats`). */
export interface FaceStats {
  readonly count: number
  readonly baseMC: Float64Array
  readonly up: Float64Array
  readonly north: Float64Array
  readonly lean: Float64Array
  readonly hasGeometry: Uint8Array
}

/** The face table of a tile: its texels and each feature's face range. */
export interface FaceTable {
  readonly texels: Float32Array
  readonly width: number
  readonly height: number
  readonly first: Uint32Array
  readonly count: Uint32Array
}

/** Texels per face in the table. */
export const FACE_TEXELS = 3

/** Largest texture width the table uses, whatever the context allows. */
const FACE_TABLE_WIDTH_MAX = 4096

/** A triangle more than this narrow (twice its area, m²) is degenerate and dropped. */
const DEGENERATE_DOUBLE_AREA = 1e-4

/** y within this many metres counts as level when choosing a closed loop's seam. */
const SEAM_LEVEL_M = 0.01

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

function unit(v: Vec3): Vec3 {
  const length = Math.hypot(v[0], v[1], v[2])
  return [v[0] / length, v[1] / length, v[2] / length]
}

function vec3(array: ArrayLike<number>, i: number): Vec3 {
  return [array[i * 3], array[i * 3 + 1], array[i * 3 + 2]]
}

/** Feature `f`'s up and north from its stats. */
export function featureFrame(stats: FaceStats, f: number): FeatureFrame {
  return { up: vec3(stats.up, f), north: vec3(stats.north, f) }
}

// ---- Wall triangles ---------------------------------------------------------------------------

/** Floats per wall triangle: its three vertices relative to the feature's base, then its unit normal. */
const STRIDE = 12

/**
 * A tile's wall triangles in flat arrays, in the order they were collected, each feature's chained
 * from its first to its last so a feature's triangles can be taken without a sort of the whole tile.
 */
class WallTriangles {
  count = 0
  readonly feature: Int32Array
  readonly strong: Uint8Array
  readonly doubleArea: Float64Array
  readonly data: Float64Array
  /** The next wall triangle of the same feature, or -1. */
  private readonly nextInFeature: Int32Array
  /** Each feature's first and last wall triangle, or -1. */
  private readonly head: Int32Array
  private readonly tail: Int32Array
  /** Each feature's number of wall triangles, known before its sort. */
  private readonly counts: Uint32Array

  constructor(
    capacity: number,
    private readonly stats: FaceStats,
  ) {
    this.feature = new Int32Array(capacity)
    this.strong = new Uint8Array(capacity)
    this.doubleArea = new Float64Array(capacity)
    this.data = new Float64Array(capacity * STRIDE)
    this.nextInFeature = new Int32Array(capacity)
    this.head = new Int32Array(stats.count).fill(-1)
    this.tail = new Int32Array(stats.count).fill(-1)
    this.counts = new Uint32Array(stats.count)
  }

  /** Adds triangle `t` (the indices at t, t + 1, t + 2) of feature `f` when it is a wall and not degenerate. */
  add(positions: ArrayLike<number>, indices: ArrayLike<number>, t: number, f: number): void {
    const o = this.count * STRIDE
    const data = this.data
    for (let v = 0; v < 3; v++) {
      const p = indices[t + v] * 3
      for (let k = 0; k < 3; k++) data[o + v * 3 + k] = positions[p + k] - this.stats.baseMC[f * 3 + k]
    }
    const e1x = data[o + 3] - data[o]
    const e1y = data[o + 4] - data[o + 1]
    const e1z = data[o + 5] - data[o + 2]
    const e2x = data[o + 6] - data[o]
    const e2y = data[o + 7] - data[o + 1]
    const e2z = data[o + 8] - data[o + 2]
    const nx = e1y * e2z - e1z * e2y
    const ny = e1z * e2x - e1x * e2z
    const nz = e1x * e2y - e1y * e2x
    const doubleArea = Math.hypot(nx, ny, nz)
    if (!Number.isFinite(doubleArea) || doubleArea < DEGENERATE_DOUBLE_AREA) return
    const up = this.stats.up
    if (Math.abs(nx * up[f * 3] + ny * up[f * 3 + 1] + nz * up[f * 3 + 2]) / doubleArea > FACADE_ROOF_COS) return
    data[o + 9] = nx / doubleArea
    data[o + 10] = ny / doubleArea
    data[o + 11] = nz / doubleArea
    const longest = Math.max(
      Math.hypot(e1x, e1y, e1z),
      Math.hypot(e2x, e2y, e2z),
      Math.hypot(e2x - e1x, e2y - e1y, e2z - e1z),
    )
    this.append(f, doubleArea, doubleArea / longest >= FACE_STRONG_ALTITUDE_M)
  }

  private append(f: number, doubleArea: number, strong: boolean): void {
    const i = this.count++
    this.feature[i] = f
    this.doubleArea[i] = doubleArea
    this.strong[i] = strong ? 1 : 0
    this.nextInFeature[i] = -1
    if (this.head[f] === -1) this.head[f] = i
    else this.nextInFeature[this.tail[f]] = i
    this.tail[f] = i
    this.counts[f]++
  }

  /** How many wall triangles feature `f` has. */
  countOf(f: number): number {
    return this.counts[f]
  }

  /** Feature `f`'s wall triangles in grouping order (`compare`). */
  sortedOf(f: number): Uint32Array {
    const order = new Uint32Array(this.counts[f])
    let at = 0
    for (let i = this.head[f]; i !== -1; i = this.nextInFeature[i]) order[at++] = i
    return order.sort((a, b) => this.compare(a, b))
  }

  /**
   * Strong first, so a large sliver never comes before the strong triangle that starts its plane;
   * then larger first; then by centroid, so equal triangles take one order whatever the buffer's.
   */
  private compare(a: number, b: number): number {
    if (this.strong[a] !== this.strong[b]) return this.strong[b] - this.strong[a]
    if (this.doubleArea[a] !== this.doubleArea[b]) return this.doubleArea[b] - this.doubleArea[a]
    const data = this.data
    for (let k = 0; k < 3; k++) {
      const oa = a * STRIDE + k
      const ob = b * STRIDE + k
      const difference = data[oa] + data[oa + 3] + data[oa + 6] - (data[ob] + data[ob + 3] + data[ob + 6])
      if (difference !== 0) return difference
    }
    return 0
  }
}

// ---- Faces --------------------------------------------------------------------------------------

interface Plane {
  readonly normal: Vec3
  readonly d: number
  readonly members: number[]
}

/** Groups one feature's wall triangles, in grouping order, into planes. */
class PlaneGrouper {
  readonly planes: Plane[] = []
  /** The next plane to test the triangle being added against: 0 unless its scan stopped at a step's end. */
  private nextPlane = 0

  constructor(
    readonly feature: number,
    private readonly walls: WallTriangles,
  ) {}

  /**
   * Adds wall triangle `i` to the first plane that holds it, or starts a plane with it when it is strong.
   * A scan that reaches `maxTests` first keeps its place: call again with the same `i` to go on. Planes
   * are only added when a scan ends, so a scan in pieces ends as an unbroken one does.
   *
   * @returns The planes tested in this call, and whether the triangle's scan has ended
   */
  add(i: number, maxTests: number): { tests: number; ended: boolean } {
    const from = this.nextPlane
    const end = Math.min(this.planes.length, from + maxTests)
    for (let p = from; p < end; p++) {
      if (!this.holds(this.planes[p], i)) continue
      this.planes[p].members.push(i)
      this.nextPlane = 0
      return { tests: p + 1 - from, ended: true }
    }
    const ended = end === this.planes.length
    this.nextPlane = ended ? 0 : end
    if (ended) this.startPlane(i)
    return { tests: end - from, ended }
  }

  /** Starts a plane with wall triangle `i` when it is strong. */
  private startPlane(i: number): void {
    if (this.walls.strong[i] === 1) {
      const data = this.walls.data
      const o = i * STRIDE
      const normal: Vec3 = [data[o + 9], data[o + 10], data[o + 11]]
      this.planes.push({
        normal,
        d: normal[0] * data[o] + normal[1] * data[o + 1] + normal[2] * data[o + 2],
        members: [i],
      })
    }
  }

  /** Whether `plane` holds all of wall triangle `i`, which when strong must also face its way. */
  private holds(plane: Plane, i: number): boolean {
    const data = this.walls.data
    const o = i * STRIDE
    const n = plane.normal
    const strong = this.walls.strong[i] === 1
    if (strong && data[o + 9] * n[0] + data[o + 10] * n[1] + data[o + 11] * n[2] < FACE_GATE_COS) return false
    return this.onPlane(o, plane)
  }

  private onPlane(o: number, plane: Plane): boolean {
    const data = this.walls.data
    const n = plane.normal
    for (let v = o; v < o + 9; v += 3) {
      if (Math.abs(data[v] * n[0] + data[v + 1] * n[1] + data[v + 2] * n[2] - plane.d) > FACE_PLANE_MERGE_M)
        return false
    }
    return true
  }
}

interface Piece {
  s0: number
  s1: number
  h0: number
  h1: number
  /** Its vertices along `t` and `up`. */
  sh: [number, number][]
}

/** A member triangle's extent along `t` and `up`, and its vertices there. */
function pieceOf(data: Float64Array, i: number, t: Vec3, up: Vec3): Piece {
  const piece: Piece = { s0: Infinity, s1: -Infinity, h0: Infinity, h1: -Infinity, sh: [] }
  for (let v = 0; v < 3; v++) {
    const p: Vec3 = [data[i * STRIDE + v * 3], data[i * STRIDE + v * 3 + 1], data[i * STRIDE + v * 3 + 2]]
    const s = dot(p, t)
    const h = dot(p, up)
    piece.sh.push([s, h])
    piece.s0 = Math.min(piece.s0, s)
    piece.s1 = Math.max(piece.s1, s)
    piece.h0 = Math.min(piece.h0, h)
    piece.h1 = Math.max(piece.h1, h)
  }
  return piece
}

/** Grows face piece `last` by `piece`, which starts within `FACE_JOIN_GAP_M` of its end, taking its vertices. */
function joinPiece(last: Piece, piece: Piece): void {
  last.s1 = Math.max(last.s1, piece.s1)
  last.h0 = Math.min(last.h0, piece.h0)
  last.h1 = Math.max(last.h1, piece.h1)
  last.sh.push(...piece.sh)
}

/**
 * A face's tops at its start and at its end along `t`: its highest vertex within `FACE_JOIN_GAP_M` of
 * each, the window growing with height above the face's bottom by `FACE_LEAN_SLOPE` so a leaning wall
 * edge's top counts at its end. Taken over all the face's vertices at once, so the tops do not depend on
 * how its wall is cut into triangles.
 *
 * @param sh - The face's vertices along `t` and `up`
 * @param s0 - The face's start along `t`
 * @param s1 - The face's end along `t`
 * @param h0 - The face's bottom along `up`
 */
function endTops(sh: readonly (readonly [number, number])[], s0: number, s1: number, h0: number): [number, number] {
  let top0 = -Infinity
  let top1 = -Infinity
  for (const [s, h] of sh) {
    const reach = FACE_JOIN_GAP_M + FACE_LEAN_SLOPE * (h - h0)
    if (s <= s0 + reach) top0 = Math.max(top0, h)
    if (s >= s1 - reach) top1 = Math.max(top1, h)
  }
  return [top0, top1]
}

/**
 * A face's ends at its foot: the smallest and largest of its vertices' positions along `t`, each taken
 * down its vertical edge to the horizontal plane through the feature's base.
 *
 * @param sh - The face's vertices along `t` and `up`
 * @param slope - Metres the walls lean along `t` per metre of height
 */
function footEnds(sh: readonly (readonly [number, number])[], slope: number): [number, number] {
  let foot0 = Infinity
  let foot1 = -Infinity
  for (const [s, h] of sh) {
    const foot = s - h * slope
    foot0 = Math.min(foot0, foot)
    foot1 = Math.max(foot1, foot)
  }
  return [foot0, foot1]
}

/**
 * A plane's faces: its member triangles' extents along the wall, merged across gaps of `FACE_JOIN_GAP_M`.
 * The tiles extrude walls along the ellipsoid normal, so a vertex at height h stands `h * lean` off its
 * foot; the foot ends take that out of every vertex, whatever the shape of the face's bottom.
 *
 * @param plane - The plane and its member triangles
 * @param triangles - The tile's wall triangles
 * @param up - The feature's up
 * @param lean - The feature's lean: the level offset of its vertical edges per metre of height
 */
function planeFaces(plane: Plane, triangles: WallTriangles, up: Vec3, lean: Vec3): Face[] {
  const t = unit(cross(up, plane.normal))
  const vertical = Math.abs(dot(plane.normal, up)) <= FACE_VERTICAL_COS
  const pieces = plane.members.map((i) => pieceOf(triangles.data, i, t, up)).sort((a, b) => a.s0 - b.s0)
  const merged: Piece[] = []
  for (const piece of pieces) {
    const last = merged[merged.length - 1]
    if (last !== undefined && piece.s0 <= last.s1 + FACE_JOIN_GAP_M) joinPiece(last, piece)
    else merged.push(piece)
  }
  return merged.map(({ s0, s1, h0, h1, sh }) => {
    const [top0, top1] = endTops(sh, s0, s1, h0)
    const [foot0, foot1] = footEnds(sh, dot(lean, t))
    return { normal: plane.normal, d: plane.d, s0, s1, foot0, foot1, h0, h1, endTop: Math.min(top0, top1), vertical }
  })
}

// ---- Runs ---------------------------------------------------------------------------------------

/** Each face's two ends, free of the walls' lean, on the horizontal plane through the base: [start, end]. */
function faceEnds(faces: readonly Face[], up: Vec3): [Vec3, Vec3][] {
  return faces.map((face) => {
    const t = unit(cross(up, face.normal))
    const at = (s: number): Vec3 => {
      const p: Vec3 = [
        face.d * face.normal[0] + s * t[0],
        face.d * face.normal[1] + s * t[1],
        face.d * face.normal[2] + s * t[2],
      ]
      const h = dot(p, up)
      return [p[0] - h * up[0], p[1] - h * up[1], p[2] - h * up[2]]
    }
    return [at(face.foot0), at(face.foot1)]
  })
}

const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

interface Link {
  readonly from: number
  readonly to: number
  readonly turn: number
  readonly gap: number
  /** Whether the two faces' tops differ by more than `FACE_TOP_JUMP_M`. */
  readonly stepped: boolean
}

/** Side of a link cell: a millimetre over `RUN_LINK_M`, so rounding never puts a gap of exactly that two cells away. */
const LINK_CELL_M = RUN_LINK_M + 0.001

const linkCell = (metres: number) => Math.floor(metres / LINK_CELL_M)

/** One number per cell; the offset keeps a negative `iy` from reaching the next `ix`'s keys. */
const linkCellKey = (ix: number, iy: number) => ix * 2 ** 26 + iy + 2 ** 25

/** The vertical faces' starts by horizontal cell, so an end is compared with the starts near it only. */
class StartGrid {
  private readonly cells = new Map<number, number[]>()
  private readonly east: Vec3
  private readonly north: Vec3

  constructor(faces: readonly Face[], ends: readonly [Vec3, Vec3][], frame: FeatureFrame) {
    this.east = cross(frame.north, frame.up)
    this.north = frame.north
    faces.forEach((face, i) => {
      if (!face.vertical) return
      const [ix, iy] = this.cellOf(ends[i][0])
      const key = linkCellKey(ix, iy)
      const cell = this.cells.get(key)
      if (cell === undefined) this.cells.set(key, [i])
      else cell.push(i)
    })
  }

  private cellOf(p: Vec3): [number, number] {
    return [linkCell(dot(p, this.east)), linkCell(dot(p, this.north))]
  }

  /** The faces starting in the 9 cells round `p`: every start within `RUN_LINK_M` of it, and some farther. */
  near(p: Vec3): number[] {
    const [ix, iy] = this.cellOf(p)
    const found: number[] = []
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const i of this.cells.get(linkCellKey(ix + dx, iy + dy)) ?? []) found.push(i)
      }
    }
    return found
  }
}

/**
 * The link from one face's end to another's start, when their gap and turn allow it: a turn up to
 * `RUN_TURN_DEG`, stepped when the two tops differ by more than `FACE_TOP_JUMP_M`, or a wider turn up
 * to `RUN_CLOSE_TURN_DEG` only when the tops agree.
 */
function linkBetween(
  faces: readonly Face[],
  ends: readonly [Vec3, Vec3][],
  from: number,
  to: number,
): Link | undefined {
  const gap = distance(ends[from][1], ends[to][0])
  if (gap > RUN_LINK_M) return undefined
  const turn = Math.acos(Math.min(1, dot(faces[from].normal, faces[to].normal)))
  const stepped = Math.abs(faces[from].h1 - faces[to].h1) > FACE_TOP_JUMP_M
  const limit = stepped ? RUN_TURN_DEG : RUN_CLOSE_TURN_DEG
  return turn <= (limit * Math.PI) / 180 ? { from, to, turn, gap, stepped } : undefined
}

/** Ties end on the face indices, so the runs do not depend on the order the cells are probed in. */
const compareLinks = (a: Link, b: Link) => a.turn - b.turn || a.gap - b.gap || a.from - b.from || a.to - b.to

/** Takes the links in order, each end once: each of the `count` faces' next face, or -1. */
function takeLinks(links: readonly Link[], count: number): Int32Array {
  const next = new Int32Array(count).fill(-1)
  const taken = new Uint8Array(count)
  for (const { from, to } of links) {
    if (next[from] !== -1 || taken[to] === 1) continue
    next[from] = to
    taken[to] = 1
  }
  return next
}

/** Walks the chain from `start` until it ends, comes back or meets a face walked before, marking its faces walked. */
function walkChain(next: Int32Array, start: number, walked: Uint8Array): { chain: number[]; closed: boolean } {
  const chain: number[] = []
  let i = start
  while (i !== -1 && walked[i] === 0) {
    walked[i] = 1
    chain.push(i)
    i = next[i]
  }
  return { chain, closed: i === start }
}

/** The highest bottom and lowest top of a run's faces: the band its window rows lie in. */
function bandOf(run: readonly number[], faces: readonly Face[]): [number, number] {
  let bottom = -Infinity
  let top = Infinity
  for (const i of run) {
    bottom = Math.max(bottom, faces[i].h0)
    top = Math.min(top, faces[i].h1)
  }
  return [bottom, top]
}

/**
 * Whether every open run between two wide joints keeps nearly its own band in the ring's: its bottom at
 * most `RUN_CLOSE_BOTTOM_M` below the ring's, its top at most `RUN_CLOSE_TOP_M` above, and both heights
 * on the same side of `TOWER_STRIP_MIN_M`. The chain starts at a face whose own joint is wide, so that
 * first face ends the last run.
 */
function runsKeepBand(
  chain: readonly number[],
  wide: Uint8Array,
  ring: readonly [number, number],
  faces: readonly Face[],
): boolean {
  const ringHasStrips = ring[1] - ring[0] >= TOWER_STRIP_MIN_M
  let run: number[] = []
  for (let m = 1; m <= chain.length; m++) {
    const face = chain[m % chain.length]
    run.push(face)
    if (wide[face] === 0) continue
    const [bottom, top] = bandOf(run, faces)
    if (ring[0] - bottom > RUN_CLOSE_BOTTOM_M || top - ring[1] > RUN_CLOSE_TOP_M) return false
    if (top - bottom >= TOWER_STRIP_MIN_M !== ringHasStrips) return false
    run = []
  }
  return true
}

/** The longest face's share of a chain's summed length. */
function longestFaceShare(chain: readonly number[], faces: readonly Face[]): number {
  let longest = 0
  let total = 0
  for (const i of chain) {
    const length = faces[i].s1 - faces[i].s0
    longest = Math.max(longest, length)
    total += length
  }
  return longest / total
}

/**
 * Whether a closed chain may close: the building fits in `FACES_PER_FEATURE_MAX` faces, at most
 * `RUN_CLOSE_SHARE_MAX` of its joints are wide, its longest face takes at most
 * `RUN_CLOSE_FACE_SHARE_MAX` of its length, and with two or more wide joints every open run the chain
 * joins keeps nearly its own band (`runsKeepBand`).
 */
function keepsLoop(chain: readonly number[], wide: Uint8Array, faces: readonly Face[]): boolean {
  if (faces.length > FACES_PER_FEATURE_MAX) return false
  const wideJoints = chain.reduce((sum, i) => sum + wide[i], 0)
  if (wideJoints > RUN_CLOSE_SHARE_MAX * chain.length) return false
  if (longestFaceShare(chain, faces) > RUN_CLOSE_FACE_SHARE_MAX) return false
  if (wideJoints < 2) return true
  return runsKeepBand(chain, wide, bandOf(chain, faces), faces)
}

/** Joins ends still open through `links`, smallest turn first, and marks the faces whose ends it joined. */
function joinOpen(next: Int32Array, links: readonly Link[]): Uint8Array {
  const taken = new Uint8Array(next.length)
  for (const to of next) if (to !== -1) taken[to] = 1
  const added = new Uint8Array(next.length)
  const open = links.filter(({ from, to }) => next[from] === -1 && taken[to] === 0)
  for (const { from, to } of open.sort(compareLinks)) {
    if (next[from] !== -1 || taken[to] === 1) continue
    next[from] = to
    taken[to] = 1
    added[from] = 1
  }
  return added
}

/**
 * Joins open ends through the `wide` links and keeps those joints only in chains they close and that
 * `keepsLoop` allows. Each chain is walked once.
 *
 * @returns The links looked at and the faces walked
 */
function closeLoops(next: Int32Array, wide: readonly Link[], faces: readonly Face[]): number {
  const added = joinOpen(next, wide)
  const walked = new Uint8Array(next.length)
  let work = wide.length
  for (let start = 0; start < next.length; start++) {
    if (added[start] === 0 || walked[start] === 1) continue
    const { chain, closed } = walkChain(next, start, walked)
    work += chain.length
    if (closed && keepsLoop(chain, added, faces)) continue
    for (const i of chain) if (added[i] === 1) next[i] = -1
  }
  return work
}

/** The length of each face's chain in `next`: the sum of `s1 - s0` over the faces it walks. */
function chainWidths(next: Int32Array, faces: readonly Face[]): Float64Array {
  const width = new Float64Array(faces.length)
  const hasPrevious = new Uint8Array(faces.length)
  for (const to of next) if (to !== -1) hasPrevious[to] = 1
  const walked = new Uint8Array(faces.length)
  const measure = (start: number): void => {
    const { chain } = walkChain(next, start, walked)
    let total = 0
    for (const face of chain) total += faces[face].s1 - faces[face].s0
    for (const face of chain) width[face] = total
  }
  for (let i = 0; i < faces.length; i++) if (hasPrevious[i] === 0) measure(i)
  for (let i = 0; i < faces.length; i++) if (walked[i] === 0) measure(i)
  return width
}

/**
 * Rejoins the stepped links with at least one side in a run narrower than `RUN_STEP_MIN_M`, or with the
 * face of the higher top in a run narrower than `RUN_STEP_HIGH_MIN_M`, so a narrow piece cut off by a top
 * jump, above all a tall one beside a low wall, keeps the run it had. Widths are measured
 * once, before any link is added.
 *
 * @returns The stepped links looked at and the faces walked
 */
function rejoinStepped(next: Int32Array, stepped: readonly Link[], faces: readonly Face[]): number {
  if (stepped.length === 0) return 0
  const width = chainWidths(next, faces)
  const kept = stepped.filter(({ from, to }) => {
    const higher = faces[from].h1 > faces[to].h1 ? from : to
    return Math.min(width[from], width[to]) < RUN_STEP_MIN_M || width[higher] < RUN_STEP_HIGH_MIN_M
  })
  joinOpen(next, kept)
  return stepped.length + faces.length
}

/** The links out of one face's end: the narrow ones, the stepped ones, and the best few wider ones. */
interface EndLinks {
  readonly narrow: Link[]
  readonly stepped: Link[]
  readonly wide: Link[]
  readonly candidates: number
}

function linksFrom(faces: readonly Face[], ends: readonly [Vec3, Vec3][], starts: StartGrid, from: number): EndLinks {
  const narrow: Link[] = []
  const stepped: Link[] = []
  const wide: Link[] = []
  let candidates = 0
  for (const to of starts.near(ends[from][1])) {
    if (to === from) continue
    candidates++
    const link = linkBetween(faces, ends, from, to)
    if (link === undefined) continue
    if (link.stepped) stepped.push(link)
    else if (link.turn <= (RUN_TURN_DEG * Math.PI) / 180) narrow.push(link)
    else wide.push(link)
  }
  return { narrow, stepped, wide: wide.sort(compareLinks).slice(0, RUN_CLOSE_LINKS_PER_END), candidates }
}

/**
 * Links each vertical face's end to the next one's start, smallest turn first, each end once; rejoins
 * stepped links where a side's run is too narrow for windows of its own (`rejoinStepped`); then closes
 * chains through the wider turns of `RUN_CLOSE_TURN_DEG` where `keepsLoop` allows it.
 *
 * @returns Each face's next face, or -1, and the work: candidate pairs, stepped links looked at and faces
 * walked to rejoin them, wide links looked at again and faces walked to close loops
 */
function linkFaces(
  faces: readonly Face[],
  ends: readonly [Vec3, Vec3][],
  frame: FeatureFrame,
): { next: Int32Array; work: number } {
  const starts = new StartGrid(faces, ends, frame)
  const narrow: Link[] = []
  const stepped: Link[] = []
  const wide: Link[] = []
  let work = 0
  for (let from = 0; from < faces.length; from++) {
    if (!faces[from].vertical) continue
    const links = linksFrom(faces, ends, starts, from)
    narrow.push(...links.narrow)
    stepped.push(...links.stepped)
    wide.push(...links.wide)
    work += links.candidates
  }
  const next = takeLinks(narrow.sort(compareLinks), faces.length)
  const rejoined = rejoinStepped(next, stepped, faces)
  return { next, work: work + rejoined + closeLoops(next, wide, faces) }
}

function makeRun(
  faces: readonly Face[],
  ends: readonly [Vec3, Vec3][],
  order: readonly number[],
  closed: boolean,
): Run {
  const u0: number[] = []
  let length = 0
  let end: [number, number] = [Infinity, Infinity]
  for (const i of order) {
    u0.push(length)
    length += faces[i].s1 - faces[i].s0
    for (const p of ends[i]) {
      if (p[0] < end[0] || (p[0] === end[0] && p[1] < end[1])) end = [p[0], p[1]]
    }
  }
  return { faces: order.map((i) => faces[i]), u0, length, closed, end }
}

/** The loop rotated to start at its joint farthest north (smallest east on a level tie). */
function seamFirst(loop: readonly number[], ends: readonly [Vec3, Vec3][], frame: FeatureFrame): number[] {
  const east = cross(frame.north, frame.up)
  const joints = loop.map((face, m) => {
    const before = ends[loop[(m + loop.length - 1) % loop.length]][1]
    const start = ends[face][0]
    const joint: Vec3 = [(before[0] + start[0]) / 2, (before[1] + start[1]) / 2, (before[2] + start[2]) / 2]
    return { north: dot(joint, frame.north), east: dot(joint, east) }
  })
  const northmost = Math.max(...joints.map((joint) => joint.north))
  let seam = -1
  joints.forEach((joint, m) => {
    if (joint.north < northmost - SEAM_LEVEL_M) return
    if (seam === -1 || joint.east < joints[seam].east) seam = m
  })
  return [...loop.slice(seam), ...loop.slice(0, seam)]
}

/**
 * A face stopped at the lower of its two end tops, so a gable end stops at its eave and a skillion's
 * side wall at its low end, while a skillion's high wall and a wall flush with a higher roof part keep
 * their tops.
 */
function capAtEnds(face: Face): Face {
  return face.endTop < face.h1 ? { ...face, h1: Math.max(face.endTop, face.h0) } : face
}

/** `faceRuns`, with the work of its linking (`linkFaces`). */
function chainFaces(faces: readonly Face[], frame: FeatureFrame): { runs: Run[]; work: number } {
  const ends = faceEnds(faces, frame.up)
  const { next, work } = linkFaces(faces, ends, frame)
  const hasPrevious = new Uint8Array(faces.length)
  for (const to of next) if (to !== -1) hasPrevious[to] = 1
  const visited = new Uint8Array(faces.length)
  const walk = (start: number) => {
    const order: number[] = []
    for (let i = start; i !== -1 && visited[i] === 0; i = next[i]) {
      visited[i] = 1
      order.push(i)
    }
    return order
  }
  const runs: Run[] = []
  for (let i = 0; i < faces.length; i++) {
    if (hasPrevious[i] === 0) runs.push(makeRun(faces, ends, walk(i), false))
  }
  for (let i = 0; i < faces.length; i++) {
    if (visited[i] === 0) runs.push(makeRun(faces, ends, seamFirst(walk(i), ends, frame), true))
  }
  return { runs, work }
}

/**
 * Chains a feature's faces into runs: open runs from each unlinked start, then closed loops of
 * what is left. A face that is not vertical is a run of its own.
 *
 * @param faces - The feature's faces (`extractFaces`)
 * @param frame - The feature's up and north (`featureFrame`)
 */
export function faceRuns(faces: readonly Face[], frame: FeatureFrame): Run[] {
  return chainFaces(faces, frame).runs
}

// ---- Caps and the table -------------------------------------------------------------------------

/** Longer first; on a tie, the run with the smaller (x, y) end point. */
function compareRuns(a: Run, b: Run): number {
  return b.length - a.length || a.end[0] - b.end[0] || a.end[1] - b.end[1]
}

/**
 * A feature's runs in table order, longest first, keeping whole runs while their faces fit in
 * `FACES_PER_FEATURE_MAX`; a run that does not fit is dropped whole and shorter ones still tried.
 */
export function capFeatureRuns(runs: readonly Run[]): Run[] {
  const kept: Run[] = []
  let faces = 0
  for (const run of [...runs].sort(compareRuns)) {
    if (faces + run.faces.length > FACES_PER_FEATURE_MAX) continue
    kept.push(run)
    faces += run.faces.length
  }
  return kept
}

const facesIn = (runs: readonly Run[]) => runs.reduce((sum, run) => sum + run.faces.length, 0)

/**
 * Keeps features' runs in feature order until the next feature would pass `FACES_PER_TILE_MAX`;
 * that feature and every later one keep none.
 *
 * @returns The kept runs per feature, and how many features with faces were cut
 */
export function capTileRuns(runs: readonly (readonly Run[])[]): { runs: (readonly Run[])[]; cut: number } {
  const kept: (readonly Run[])[] = []
  let faces = 0
  let cut = 0
  for (const featureRuns of runs) {
    const count = facesIn(featureRuns)
    if (cut > 0 || faces + count > FACES_PER_TILE_MAX) {
      kept.push([])
      if (count > 0) cut++
      continue
    }
    kept.push(featureRuns)
    faces += count
  }
  return { runs: kept, cut }
}

/** The table's width: the largest multiple of three within the texture limit and the faces, at least 3. */
function tableWidth(faces: number, maxTextureSize: number): number {
  const limit = Math.floor(Math.min(maxTextureSize, FACE_TABLE_WIDTH_MAX) / FACE_TEXELS) * FACE_TEXELS
  return Math.max(FACE_TEXELS, Math.min(limit, FACE_TEXELS * faces))
}

/**
 * Lays each feature's faces, run by run in the given order, three texels per face, in rows of a
 * width divisible by three so a face's texels share a row: face i's texels are k = 3i, 3i+1, 3i+2
 * at (k mod width, k div width). Every face of a run carries the index of the run's first face,
 * the run's identity, and the run's band: the highest of its faces' bottoms and the lowest of
 * their tops, so rows fit whole across every joint of the run.
 *
 * @param runs - Each feature's runs, in feature order (capped)
 * @param maxTextureSize - The context's texture limit
 */
export function faceTexels(runs: readonly (readonly Run[])[], maxTextureSize: number): FaceTable {
  const total = runs.reduce((sum, featureRuns) => sum + facesIn(featureRuns), 0)
  const width = tableWidth(total, maxTextureSize)
  const height = Math.max(1, Math.ceil((FACE_TEXELS * total) / width))
  const texels = new Float32Array(width * height * 4)
  const first = new Uint32Array(runs.length)
  const count = new Uint32Array(runs.length)
  let face = 0
  runs.forEach((featureRuns, f) => {
    first[f] = face
    for (const run of featureRuns) {
      const signedLength = run.closed ? -run.length : run.length
      const runFirst = face
      const bottom = Math.max(...run.faces.map((entry) => entry.h0))
      const top = Math.min(...run.faces.map((entry) => entry.h1))
      run.faces.forEach((entry, i) => {
        const o = face * FACE_TEXELS * 4
        const plane = [...entry.normal, entry.d]
        texels.set([...plane, entry.s0, entry.s1, run.u0[i], signedLength, bottom, top, runFirst, 0], o)
        face++
      })
    }
    count[f] = face - first[f]
  })
  return { texels, width, height, first, count }
}

// ---- The stepped build --------------------------------------------------------------------------

/** The work one `FaceBuilder.step` did, so tests can bound it. */
export interface FaceStepWork {
  /** Source triangles read while collecting wall triangles. */
  sourceTriangles: number
  /** Wall triangles put in grouping order, whole features at a time. */
  sortedTriangles: number
  /** Wall triangles grouped into planes. */
  wallTriangles: number
  /** Tests of a wall triangle against a plane while grouping. */
  planeTests: number
  /**
   * Work of linking runs: wall triangles read, faces linked, candidate pairs examined, and the links
   * looked at and faces walked to rejoin stepped runs and close loops.
   */
  linkWork: number
  /** The same for the step's last linked feature, the one that may take it past `FACE_LINK_CHUNK_WORK`. */
  lastFeatureLinkWork: number
}

/** The most work one `FaceBuilder.step` does, each at least 1. */
export interface FaceStepLimits {
  /** Source triangles to collect, or wall triangles to group. */
  readonly triangles: number
  /** Tests of a wall triangle against a plane while grouping. */
  readonly planeTests: number
}

type Phase = 'collect' | 'group' | 'link' | 'done'

/**
 * Builds a tile's faces and runs a bounded piece at a time, so the work can spread over frames.
 * Each `step` does one of:
 * - collect the wall triangles of the next `limits.triangles` source triangles;
 * - sort features' wall triangles and group the next `limits.triangles` of them into planes, ending at
 *   `limits.planeTests` plane tests, a feature past the limit sorted in a step of its own;
 * - link and cap the runs of the next features, ending after the feature that passes
 *   `FACE_LINK_CHUNK_WORK` wall triangles, faces, candidate pairs and linking work.
 */
export class FaceBuilder {
  /** Each feature's faces, filled as features are linked. */
  readonly faces: Face[][]
  /** Each feature's runs in table order, capped per feature, filled as features are linked. */
  readonly runs: Run[][]
  private readonly walls: WallTriangles
  /** Each feature's planes, kept from grouping until its runs are linked. */
  private readonly planes: Plane[][]
  private phase: Phase = 'collect'
  private primitive = 0
  private triangle = 0
  /** The next feature to group, then the next to link. */
  private feature = 0
  private grouper: PlaneGrouper | undefined
  private order: Uint32Array = new Uint32Array(0)
  private position = 0

  constructor(
    private readonly primitives: readonly FaceGeometry[],
    private readonly stats: FaceStats,
  ) {
    const capacity = primitives.reduce((sum, primitive) => sum + Math.floor(primitive.indices.length / 3), 0)
    this.walls = new WallTriangles(capacity, stats)
    this.faces = Array.from({ length: stats.count }, () => [])
    this.runs = Array.from({ length: stats.count }, () => [])
    this.planes = Array.from({ length: stats.count }, () => [])
  }

  /** Whether every feature's runs are linked and capped. */
  get done(): boolean {
    return this.phase === 'done'
  }

  /**
   * Takes the next step of the build.
   *
   * @param limits - The most work the step does
   * @returns The work the step did
   */
  step(limits: FaceStepLimits): FaceStepWork {
    const work: FaceStepWork = {
      sourceTriangles: 0,
      sortedTriangles: 0,
      wallTriangles: 0,
      planeTests: 0,
      linkWork: 0,
      lastFeatureLinkWork: 0,
    }
    if (this.phase === 'collect') this.collect(limits.triangles, work)
    else if (this.phase === 'group') this.group(limits, work)
    else if (this.phase === 'link') this.link(work)
    return work
  }

  private collect(limit: number, work: FaceStepWork): void {
    while (work.sourceTriangles < limit && this.primitive < this.primitives.length) {
      const { positions, featureIds, indices } = this.primitives[this.primitive]
      if (this.triangle + 2 < indices.length) {
        const f = featureIds[indices[this.triangle]]
        if (this.hasWalls(f)) this.walls.add(positions, indices, this.triangle, f)
        this.triangle += 3
        work.sourceTriangles++
      }
      if (this.triangle + 2 >= indices.length) {
        this.primitive++
        this.triangle = 0
      }
    }
    if (this.primitive >= this.primitives.length) this.phase = 'group'
  }

  /** Whether `f` is a feature id of the tile with vertices of its own. */
  private hasWalls(f: number): boolean {
    return f >= 0 && f < this.stats.count && this.stats.hasGeometry[f] !== 0
  }

  private group(limits: FaceStepLimits, work: FaceStepWork): void {
    while (
      work.wallTriangles < limits.triangles &&
      work.planeTests < limits.planeTests &&
      this.nextTriangle(limits, work)
    ) {
      const grouper = this.grouper as PlaneGrouper
      const { tests, ended } = grouper.add(this.order[this.position], limits.planeTests - work.planeTests)
      work.planeTests += tests
      if (!ended) return
      this.position++
      work.wallTriangles++
    }
  }

  /**
   * Whether this step has a wall triangle to group: keeps the planes of a feature whose triangles are
   * all grouped and starts the next feature with any, and moves on to linking when none is left.
   */
  private nextTriangle(limits: FaceStepLimits, work: FaceStepWork): boolean {
    if (this.grouper !== undefined) {
      if (this.position < this.order.length) return true
      this.planes[this.grouper.feature] = this.grouper.planes
      this.grouper = undefined
    }
    while (this.feature < this.stats.count && this.walls.countOf(this.feature) === 0) this.feature++
    if (this.feature < this.stats.count) return this.startFeature(limits, work)
    this.phase = 'link'
    this.feature = 0
    return false
  }

  /**
   * Sorts the next feature's wall triangles, unless the step's work so far leaves no room for them.
   * A sort is never split, so one past the limit has a step to itself.
   *
   * @returns Whether the step may go on to group them
   */
  private startFeature(limits: FaceStepLimits, work: FaceStepWork): boolean {
    const count = this.walls.countOf(this.feature)
    const before = work.sortedTriangles + work.wallTriangles
    if (before > 0 && before + count > limits.triangles) return false
    this.grouper = new PlaneGrouper(this.feature, this.walls)
    this.order = this.walls.sortedOf(this.feature++)
    this.position = 0
    work.sortedTriangles += count
    return count <= limits.triangles
  }

  private link(work: FaceStepWork): void {
    while (this.feature < this.stats.count && work.linkWork <= FACE_LINK_CHUNK_WORK) {
      const f = this.feature++
      if (this.planes[f].length === 0) continue
      const up = vec3(this.stats.up, f)
      const lean = vec3(this.stats.lean, f)
      this.faces[f] = this.planes[f].flatMap((plane) => planeFaces(plane, this.walls, up, lean))
      const walls = this.faces[f].map(capAtEnds)
      const { runs, work: linked } = chainFaces(walls, featureFrame(this.stats, f))
      this.runs[f] = capFeatureRuns(runs)
      this.planes[f] = []
      work.lastFeatureLinkWork = this.walls.countOf(f) + walls.length + linked
      work.linkWork += work.lastFeatureLinkWork
    }
    if (this.feature >= this.stats.count) this.phase = 'done'
  }
}

/**
 * Every feature's wall faces in a tile, in one go.
 *
 * @param primitives - The tile's triangle-list primitives
 * @param stats - The tile's stats (`computeFeatureStats`): base, up, north and lean per feature
 * @returns Faces per feature id; a feature without wall triangles has none
 */
export function extractFaces(primitives: readonly FaceGeometry[], stats: FaceStats): Face[][] {
  const builder = new FaceBuilder(primitives, stats)
  const limits = { triangles: FACE_BUILD_CHUNK_TRIANGLES, planeTests: FACE_BUILD_CHUNK_PLANE_TESTS }
  while (!builder.done) builder.step(limits)
  return builder.faces
}
