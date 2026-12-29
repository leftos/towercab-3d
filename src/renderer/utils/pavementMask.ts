/**
 * The pavement of an airport as a texture: how far each point lies inside the pavement or outside it, and whether it
 * is broad enough to be an apron. Laid out in metres east and north of the mask's origin, first row in the south.
 */

/** A closed outline in metres, east then north */
export type RingM = readonly (readonly [number, number])[]

/** A runway as its middle, its direction and its half sizes, metres */
export interface MaskRunway {
  readonly x: number
  readonly y: number
  /** Unit vector along the runway */
  readonly alongX: number
  readonly alongY: number
  readonly halfLengthM: number
  readonly halfWidthM: number
  /** Heights of the two ends over the mask's origin, against the direction first, metres */
  readonly heightsM: readonly [number, number]
}

/** The outer ring and holes of a taxiway or an apron */
export interface MaskPavement {
  readonly rings: readonly RingM[]
}

export interface PavementMask {
  /** West and south edge, metres */
  readonly minX: number
  readonly minY: number
  readonly sizeM: number
  readonly cells: number
  /** Two half floats a cell: metres inside the pavement (negative outside), and 0 to 1 for an apron */
  readonly texels: Uint16Array
}

const MAX_CELLS = 4096
const FINEST_CELL_M = 1.5
const MARGIN_M = 80
/** Farthest distance kept, metres */
const REACH_M = 60
/** Pavement this far from every edge is an apron, as no taxiway is */
const APRON_CORE_M = 33
const APRON_FADE_M = 10
const GAP_M = 5
const FAR = 1e12

/** Squared distance to the nearest seed along one line (Felzenszwalb and Huttenlocher) */
function transformLine(grid: Float32Array, offset: number, stride: number, length: number, work: LineWork): void {
  const { f, v, z } = work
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

interface LineWork {
  f: Float64Array
  v: Uint32Array
  z: Float64Array
}

function transform(grid: Float32Array, cells: number): void {
  const work = { f: new Float64Array(cells), v: new Uint32Array(cells), z: new Float64Array(cells + 1) }
  for (let x = 0; x < cells; x++) transformLine(grid, x, cells, cells, work)
  for (let y = 0; y < cells; y++) transformLine(grid, y * cells, 1, cells, work)
}

const FLOAT = new Float32Array(1)
const BITS = new Uint32Array(FLOAT.buffer)

/** The half float nearest below a number of ordinary size; anything under 2^-14 becomes 0 */
function toHalf(value: number): number {
  FLOAT[0] = value
  const bits = BITS[0]
  const exponent = ((bits >>> 23) & 255) - 112
  if (exponent <= 0) return 0
  return ((bits >>> 16) & 0x8000) | (exponent << 10) | ((bits >>> 13) & 1023)
}

function runwayRing(r: MaskRunway): RingM {
  const corner = (along: number, across: number): [number, number] => [
    r.x + r.alongX * along * r.halfLengthM - r.alongY * across * r.halfWidthM,
    r.y + r.alongY * along * r.halfLengthM + r.alongX * across * r.halfWidthM,
  ]
  return [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]
}

/** Metres a point lies inside a runway, negative outside */
function insideRunway(r: MaskRunway, x: number, y: number): number {
  const along = Math.abs((x - r.x) * r.alongX + (y - r.y) * r.alongY)
  const across = Math.abs((y - r.y) * r.alongX - (x - r.x) * r.alongY)
  return Math.min(r.halfLengthM - along, r.halfWidthM - across)
}

interface Layout {
  minX: number
  minY: number
  sizeM: number
  cells: number
}

function layoutOf(rings: readonly RingM[]): Layout {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  for (const [x, y] of rings.flat()) {
    box.minX = Math.min(box.minX, x)
    box.minY = Math.min(box.minY, y)
    box.maxX = Math.max(box.maxX, x)
    box.maxY = Math.max(box.maxY, y)
  }
  const sizeM = Math.max(box.maxX - box.minX, box.maxY - box.minY) + 2 * MARGIN_M
  const cells = Math.min(MAX_CELLS, Math.ceil(sizeM / FINEST_CELL_M))
  return { minX: box.minX - MARGIN_M, minY: box.minY - MARGIN_M, sizeM, cells }
}

/** Share of each cell covered by pavement, 0 to 255, every fourth byte; outlines are drawn half a cell too wide */
function rasterize(shapes: readonly (readonly RingM[])[], { minX, minY, sizeM, cells }: Layout): Uint8ClampedArray {
  const context = new OffscreenCanvas(cells, cells).getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('[PavementMask] No 2D canvas to draw the pavement on')
  const scale = cells / sizeM
  context.fillStyle = '#fff'
  context.strokeStyle = '#fff'
  context.lineWidth = 1
  for (const rings of shapes) {
    context.beginPath()
    for (const ring of rings) {
      ring.forEach(([x, y], i) => {
        const at: [number, number] = [(x - minX) * scale, (y - minY) * scale]
        if (i === 0) context.moveTo(...at)
        else context.lineTo(...at)
      })
      context.closePath()
    }
    context.fill('evenodd')
    // Closes the seams between outlines that share an edge; taken off the distance again.
    context.stroke()
  }
  return context.getImageData(0, 0, cells, cells).data
}

/** Metres inside the pavement, negative outside, to a part of a cell from the cells' covered shares */
function signedDistance(pixels: Uint8ClampedArray, cells: number, cellM: number): Float32Array {
  const outer = new Float32Array(cells * cells)
  const inner = new Float32Array(cells * cells)
  for (let i = 0; i < outer.length; i++) {
    const share = pixels[i * 4 + 3] / 255
    outer[i] = share === 0 ? 1e9 : Math.max(0, 0.5 - share) ** 2
    inner[i] = share === 1 ? 1e9 : Math.max(0, share - 0.5) ** 2
  }
  transform(outer, cells)
  transform(inner, cells)
  for (let i = 0; i < outer.length; i++) outer[i] = (Math.sqrt(inner[i]) - Math.sqrt(outer[i]) - 0.5) * cellM
  return outer
}

/** Fills gaps narrower than twice `GAP_M` between outlines, which are slips of the data, not grass */
function closeGaps(distance: Float32Array, cells: number, cellM: number): void {
  const wide = new Float32Array(cells * cells)
  for (let i = 0; i < wide.length; i++) wide[i] = distance[i] > -GAP_M ? 1e9 : 0
  transform(wide, cells)
  for (let i = 0; i < wide.length; i++) {
    const closed = Math.sqrt(wide[i]) * cellM - GAP_M
    // Elsewhere the two agree to a cell, and the outline's own distance is the smoother.
    if (closed > distance[i] + 1.5 * cellM) distance[i] = closed
  }
}

/** Squared cells to the nearest core of an apron */
function apronDistance(distance: Float32Array, layout: Layout, runways: readonly MaskRunway[]): Float32Array {
  const { cells, sizeM, minX, minY } = layout
  const cellM = sizeM / cells
  const apron = new Float32Array(cells * cells)
  for (let i = 0; i < apron.length; i++) {
    const x = minX + ((i % cells) + 0.5) * cellM
    const y = minY + (Math.floor(i / cells) + 0.5) * cellM
    const isCore = distance[i] > APRON_CORE_M && runways.every((r) => insideRunway(r, x, y) < -10)
    apron[i] = isCore ? 0 : 1e9
  }
  transform(apron, cells)
  return apron
}

/**
 * Draws an airport's pavement into a mask.
 *
 * @param runways - Runways, which are never aprons
 * @param pavements - Taxiways and aprons
 * @returns The mask, or null without any pavement
 */
export function buildPavementMask(
  runways: readonly MaskRunway[],
  pavements: readonly MaskPavement[],
): PavementMask | null {
  const shapes = [...pavements.map(({ rings }) => rings), ...runways.map((r) => [runwayRing(r)])]
  if (shapes.length === 0) return null
  const layout = layoutOf(shapes.flat())
  const { cells, sizeM } = layout
  const cellM = sizeM / cells
  const distance = signedDistance(rasterize(shapes, layout), cells, cellM)
  closeGaps(distance, cells, cellM)
  const apron = apronDistance(distance, layout, runways)
  const texels = new Uint16Array(cells * cells * 2)
  for (let i = 0; i < distance.length; i++) {
    const fromCoreM = Math.sqrt(apron[i]) * cellM
    texels[i * 2] = toHalf(Math.min(REACH_M, Math.max(-REACH_M, distance[i])))
    texels[i * 2 + 1] = toHalf(Math.min(1, Math.max(0, (APRON_CORE_M + APRON_FADE_M - fromCoreM) / APRON_FADE_M)))
  }
  return { minX: layout.minX, minY: layout.minY, sizeM, cells, texels }
}
