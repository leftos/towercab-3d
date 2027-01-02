/**
 * The pavement of an airport as a picture: how far each point lies inside the pavement or outside it, and whether it
 * is broad enough to be an apron. Laid out in metres east and north of the mask's origin, first row in the south.
 */

/** A closed outline in metres: east, north, east, north and so on */
export type RingM = Float32Array<ArrayBuffer>

/** A runway as its middle, its direction and its half sizes, metres */
export interface MaskRunway {
  readonly x: number
  readonly y: number
  /** Unit vector along the runway */
  readonly alongX: number
  readonly alongY: number
  readonly halfLengthM: number
  readonly halfWidthM: number
}

/** What a mask is built from */
export interface MaskRequest {
  /** Paved runways, which are never aprons */
  readonly runways: readonly MaskRunway[]
  /** Taxiways and aprons, each its outline and its holes */
  readonly pavements: readonly (readonly RingM[])[]
  /** The most cells the mask has a side */
  readonly capCells: number
}

export interface PavementMask {
  /** West and south edge, metres */
  readonly minX: number
  readonly minY: number
  readonly sizeM: number
  readonly cells: number
  /** Two half floats a cell: metres inside the pavement (negative outside), and 0 to 1 for an apron */
  readonly texels: Uint16Array<ArrayBuffer>
}

/** What the worker answers */
export interface MaskAnswer {
  readonly mask: PavementMask | null
  readonly workerMs: number
}

const FINEST_CELL_M = 1.5
const MARGIN_M = 80
/** Farthest distance kept, metres */
const REACH_M = 60
/** Pavement this far from every edge is an apron, as no taxiway is */
const APRON_CORE_M = 33
const APRON_FADE_M = 10
/** Half the width up to which a gap between two outlines is closed, metres */
const GAP_M = 5
/** Lines a row of cells is drawn in; their shares add up to 1 without rounding */
const LINES = 4
/** A cell covered by more than this is full, whatever rounding took off */
const FULL = 0.999
/** Squared cells to a seed that is not there */
const NO_SEED = 1e9
const FAR = 1e12

interface LineWork {
  readonly f: Float64Array
  readonly v: Uint32Array
  readonly z: Float64Array
}

/** Squared distance to the nearest seed along one line (Felzenszwalb and Huttenlocher) */
function transformLine(grid: Float32Array, offset: number, stride: number, { f, v, z }: LineWork): void {
  const length = f.length
  let k = 0
  v[0] = 0
  z[0] = -FAR
  z[1] = FAR
  for (let q = 0; q < length; q++) f[q] = grid[offset + q * stride]
  for (let q = 1; q < length; q++) {
    let s = 0
    do {
      const r = v[k]
      s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2
    } while (s <= z[k] && --k > -1)
    k++
    v[k] = q
    z[k] = s
    z[k + 1] = FAR
  }
  k = 0
  for (let q = 0; q < length; q++) {
    while (z[k + 1] < q) k++
    const r = v[k]
    grid[offset + q * stride] = f[r] + (q - r) * (q - r)
  }
}

/** Turns the seeds of a square grid into the squared distance to the nearest of them, in cells */
function transform(grid: Float32Array, cells: number): void {
  const work = { f: new Float64Array(cells), v: new Uint32Array(cells), z: new Float64Array(cells + 1) }
  for (let x = 0; x < cells; x++) transformLine(grid, x, cells, work)
  for (let y = 0; y < cells; y++) transformLine(grid, y * cells, 1, work)
}

const FLOAT = new Float32Array(1)
const BITS = new Uint32Array(FLOAT.buffer)

/** The half float nearest to 0 from a number of ordinary size; anything under 2^-14 becomes 0 */
function toHalf(value: number): number {
  FLOAT[0] = value
  const bits = BITS[0]
  const exponent = ((bits >>> 23) & 255) - 112
  if (exponent <= 0) return 0
  return ((bits >>> 16) & 0x8000) | (exponent << 10) | ((bits >>> 13) & 1023)
}

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high)

function runwayRing(r: MaskRunway): RingM {
  const corner = (along: number, across: number) => [
    r.x + r.alongX * along * r.halfLengthM - r.alongY * across * r.halfWidthM,
    r.y + r.alongY * along * r.halfLengthM + r.alongX * across * r.halfWidthM,
  ]
  return new Float32Array([...corner(-1, -1), ...corner(1, -1), ...corner(1, 1), ...corner(-1, 1)])
}

/** Metres a point lies inside a runway, negative outside */
function insideRunway(r: MaskRunway, x: number, y: number): number {
  const along = Math.abs((x - r.x) * r.alongX + (y - r.y) * r.alongY)
  const across = Math.abs((y - r.y) * r.alongX - (x - r.x) * r.alongY)
  return Math.min(r.halfLengthM - along, r.halfWidthM - across)
}

interface Layout {
  readonly minX: number
  readonly minY: number
  readonly cells: number
  readonly cellM: number
}

function layoutOf(rings: readonly RingM[], capCells: number): Layout {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i += 2) {
      box.minX = Math.min(box.minX, ring[i])
      box.minY = Math.min(box.minY, ring[i + 1])
      box.maxX = Math.max(box.maxX, ring[i])
      box.maxY = Math.max(box.maxY, ring[i + 1])
    }
  }
  const sizeM = Math.max(box.maxX - box.minX, box.maxY - box.minY) + 2 * MARGIN_M
  if (!Number.isFinite(sizeM)) throw new Error('[PavementMask] An outline has a point without a place')
  const cells = Math.min(capCells, Math.ceil(sizeM / FINEST_CELL_M))
  const cellM = Math.max(FINEST_CELL_M, sizeM / cells)
  return { minX: box.minX - MARGIN_M, minY: box.minY - MARGIN_M, cells, cellM }
}

/** Notes where the edges of a ring cross the drawn lines, in cells from the west, by line */
function addCrossings(crossings: Map<number, number[]>, ring: RingM, { minX, minY, cellM }: Layout): void {
  for (let i = 0; i < ring.length; i += 2) {
    const next = (i + 2) % ring.length
    const [x0, y0] = [(ring[i] - minX) / cellM, ((ring[i + 1] - minY) / cellM) * LINES - 0.5]
    const [x1, y1] = [(ring[next] - minX) / cellM, ((ring[next + 1] - minY) / cellM) * LINES - 0.5]
    const end = Math.ceil(Math.max(y0, y1))
    for (let line = Math.ceil(Math.min(y0, y1)); line < end; line++) {
      const x = x0 + ((line - y0) * (x1 - x0)) / (y1 - y0)
      const known = crossings.get(line)
      if (known) known.push(x)
      else crossings.set(line, [x])
    }
  }
}

/** Adds one drawn line's part to the shares of the cells between two places of a row */
function addSpan(shares: Float32Array, row: number, from: number, to: number): void {
  const [first, last] = [Math.floor(from), Math.floor(to)]
  if (first === last) {
    shares[row + first] += (to - from) / LINES
    return
  }
  shares[row + first] += (first + 1 - from) / LINES
  for (let x = first + 1; x < last; x++) shares[row + x] += 1 / LINES
  shares[row + last] += (to - last) / LINES
}

/**
 * Share of each cell covered by pavement. The shares of shapes add up, so two that meet along an edge leave no seam; a
 * cell in both has more than 1.
 */
function rasterize(shapes: readonly (readonly RingM[])[], layout: Layout): Float32Array {
  const { cells } = layout
  const shares = new Float32Array(cells * cells)
  for (const rings of shapes) {
    const crossings = new Map<number, number[]>()
    for (const ring of rings) addCrossings(crossings, ring, layout)
    for (const [line, places] of crossings) {
      places.sort((a, b) => a - b)
      const row = Math.floor(line / LINES) * cells
      for (let i = 0; i + 1 < places.length; i += 2) addSpan(shares, row, places[i], places[i + 1])
    }
  }
  return shares
}

/** Metres inside the pavement, negative outside, to a part of a cell from the cells' covered shares, which it overwrites */
function signedDistance(shares: Float32Array, { cells, cellM }: Layout): Float32Array {
  const outer = shares
  const inner = new Float32Array(shares.length)
  for (let i = 0; i < shares.length; i++) {
    const share = shares[i]
    inner[i] = share >= FULL ? NO_SEED : Math.max(0, share - 0.5) ** 2
    outer[i] = share <= 1 - FULL ? NO_SEED : Math.max(0, 0.5 - share) ** 2
  }
  transform(outer, cells)
  transform(inner, cells)
  for (let i = 0; i < outer.length; i++) outer[i] = (Math.sqrt(inner[i]) - Math.sqrt(outer[i])) * cellM
  return outer
}

/** Fills gaps narrower than twice `GAP_M` between outlines, which are slips of the data, not grass */
function closeGaps(distance: Float32Array, { cells, cellM }: Layout): void {
  const wide = new Float32Array(distance.length)
  for (let i = 0; i < wide.length; i++) wide[i] = distance[i] > -GAP_M ? NO_SEED : 0
  transform(wide, cells)
  for (let i = 0; i < wide.length; i++) {
    const closed = Math.sqrt(wide[i]) * cellM - GAP_M
    // Where the two agree to a cell, the outline's own distance is the smoother; outside it is the only one.
    if (closed > 0 && closed > distance[i] + 1.5 * cellM) distance[i] = closed
  }
}

/** How surely each cell is part of an apron, 0 to 1: near pavement far from every edge, and on no runway */
function apronShares(distance: Float32Array, layout: Layout, runways: readonly MaskRunway[]): Float32Array {
  const { cells, cellM, minX, minY } = layout
  const nearestRunway = (i: number) => {
    const x = minX + ((i % cells) + 0.5) * cellM
    const y = minY + (Math.floor(i / cells) + 0.5) * cellM
    return runways.reduce((most, runway) => Math.max(most, insideRunway(runway, x, y)), -Infinity)
  }
  const apron = new Float32Array(distance.length)
  for (let i = 0; i < apron.length; i++) {
    apron[i] = distance[i] > APRON_CORE_M && nearestRunway(i) < -APRON_FADE_M ? 0 : NO_SEED
  }
  transform(apron, cells)
  for (let i = 0; i < apron.length; i++) {
    const share = clamp((APRON_CORE_M + APRON_FADE_M - Math.sqrt(apron[i]) * cellM) / APRON_FADE_M, 0, 1)
    apron[i] = share > 0 && nearestRunway(i) > 0 ? 0 : share
  }
  return apron
}

/**
 * Draws an airport's pavement into a mask. It takes up to seconds for a large field, so it runs in a worker.
 *
 * @returns The mask, or null without any pavement
 * @throws Error when an outline has a point without a place
 */
export function buildPavementMask({ runways, pavements, capCells }: MaskRequest): PavementMask | null {
  const shapes = [...pavements, ...runways.map((runway) => [runwayRing(runway)])]
  if (shapes.length === 0) return null
  const layout = layoutOf(shapes.flat(), capCells)
  const { minX, minY, cells, cellM } = layout
  const distance = signedDistance(rasterize(shapes, layout), layout)
  closeGaps(distance, layout)
  const apron = apronShares(distance, layout, runways)
  const texels = new Uint16Array(cells * cells * 2)
  for (let i = 0; i < distance.length; i++) {
    texels[i * 2] = toHalf(clamp(distance[i], -REACH_M, REACH_M))
    texels[i * 2 + 1] = toHalf(apron[i])
  }
  return { minX, minY, sizeM: cells * cellM, cells, texels }
}
