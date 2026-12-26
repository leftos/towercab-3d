/**
 * The noise the clouds are shaped from: two cubes of bytes that repeat without a seam on all three axes, and a
 * map that does so on two. The shape cube is Perlin noise swollen by Worley noise, which gives round billows; the
 * detail cube is Worley noise alone, which frays their edges; the map places clouds that stand apart.
 *
 * Pure and deterministic: only arithmetic and square roots that every engine rounds alike, so
 * `scripts/dev/cloudNoise.ts` writes the same files on every machine. The app loads those files and calls
 * only `noiseMips`, `cellMapMips` and `nearestCloudCell`.
 */

/** Cells along a side of the shape cube */
export const CLOUD_SHAPE_SIZE = 128

/** Cells along a side of the detail cube */
export const CLOUD_DETAIL_SIZE = 32

/** Texels along a side of the cell map */
export const CLOUD_CELL_MAP_SIZE = 512

/** Clouds along a side of the cell map */
export const CLOUD_CELL_MAP_CELLS = 32

/** The files the noise is kept in, under the app's public folder */
export const CLOUD_NOISE_FILES = {
  cells: 'cloud-noise/cells-512.bin',
  shape: 'cloud-noise/shape-128.bin',
  detail: 'cloud-noise/detail-32.bin',
} as const

/** Noise at a point of the unit cube, repeating beyond it */
type Field = (x: number, y: number, z: number) => number

/** One octave: lattice cells along the cube's side, and its weight in the sum */
type Octave = readonly [cells: number, weight: number]

/** 32 well-mixed bits for a lattice point */
function latticeHash(x: number, y: number, z: number, seed: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(z, 0x9e3779b1) ^ seed
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return (h ^ (h >>> 16)) >>> 0
}

/** Component along (x, y, z) of one of the twelve directions to a cube's edges */
function gradientDot(hash: number, x: number, y: number, z: number): number {
  const edge = hash % 12
  const a = edge < 8 ? x : y
  const b = edge < 4 ? y : z
  return (edge & 1 ? -a : a) + (edge & 2 ? -b : b)
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10)
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** Perlin noise on a lattice of `cells` a side, about -1 to 1 */
function perlin(cells: number, seed: number): Field {
  return (x, y, z) => {
    const [px, py, pz] = [x * cells, y * cells, z * cells]
    const [ix, iy, iz] = [Math.floor(px), Math.floor(py), Math.floor(pz)]
    const [fx, fy, fz] = [px - ix, py - iy, pz - iz]
    const corner = (dx: number, dy: number, dz: number): number =>
      gradientDot(latticeHash((ix + dx) % cells, (iy + dy) % cells, (iz + dz) % cells, seed), fx - dx, fy - dy, fz - dz)
    const [u, v, w] = [fade(fx), fade(fy), fade(fz)]
    const floor = mix(mix(corner(0, 0, 0), corner(1, 0, 0), u), mix(corner(0, 1, 0), corner(1, 1, 0), u), v)
    const roof = mix(mix(corner(0, 0, 1), corner(1, 0, 1), u), mix(corner(0, 1, 1), corner(1, 1, 1), u), v)
    return mix(floor, roof, w)
  }
}

/** Feature points of a Worley lattice, one a cell, as x, y, z in cells from the cell's corner */
function featurePoints(cells: number, seed: number): Float64Array {
  const points = new Float64Array(cells * cells * cells * 3)
  let at = 0
  for (let z = 0; z < cells; z++) {
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        const hash = latticeHash(x, y, z, seed)
        points[at++] = (hash & 1023) / 1024
        points[at++] = ((hash >>> 10) & 1023) / 1024
        points[at++] = ((hash >>> 20) & 1023) / 1024
      }
    }
  }
  return points
}

/** Worley noise turned over: 1 at a feature point, falling to 0 a cell away from the nearest one */
function billows(cells: number, seed: number): Field {
  const points = featurePoints(cells, seed)
  return (x, y, z) => {
    const [px, py, pz] = [x * cells, y * cells, z * cells]
    const [ix, iy, iz] = [Math.floor(px), Math.floor(py), Math.floor(pz)]
    let nearest = 1
    for (let n = 0; n < 27; n++) {
      const cx = ix + (n % 3) - 1
      const cy = iy + (Math.floor(n / 3) % 3) - 1
      const cz = iz + Math.floor(n / 9) - 1
      const at = ((((cz + cells) % cells) * cells + ((cy + cells) % cells)) * cells + ((cx + cells) % cells)) * 3
      const dx = cx + points[at] - px
      const dy = cy + points[at + 1] - py
      const dz = cz + points[at + 2] - pz
      nearest = Math.min(nearest, dx * dx + dy * dy + dz * dz)
    }
    return 1 - Math.sqrt(nearest)
  }
}

/** Weighted sum of octaves of one kind of noise, each with a seed of its own */
function octaves(kind: (cells: number, seed: number) => Field, list: readonly Octave[], seed: number): Field {
  const fields = list.map(([cells], index) => kind(cells, seed + index * 101))
  return (x, y, z) => fields.reduce((sum, field, index) => sum + list[index][1] * field(x, y, z), 0)
}

/** The field at the middle of each cell of a cube, x fastest, then y, then z */
function sampleCube(size: number, field: Field): Float64Array {
  const values = new Float64Array(size ** 3)
  let at = 0
  for (let z = 0; z < size; z++) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        values[at++] = field((x + 0.5) / size, (y + 0.5) / size, (z + 0.5) / size)
      }
    }
  }
  return values
}

const RANK_BINS = 65536

/**
 * Bytes spread evenly over 0 to 255 in the order of the values, so that a share s of the cells lies below 256 s:
 * a threshold on the noise is then a share of the sky.
 */
function spreadEvenly(values: Float64Array): Uint8Array {
  let [low, high] = [Infinity, -Infinity]
  for (const value of values) {
    low = Math.min(low, value)
    high = Math.max(high, value)
  }
  const binOf = (value: number): number =>
    Math.min(RANK_BINS - 1, Math.floor(((value - low) / (high - low)) * RANK_BINS))
  const below = new Uint32Array(RANK_BINS + 1)
  for (const value of values) below[binOf(value) + 1]++
  for (let bin = 0; bin < RANK_BINS; bin++) below[bin + 1] += below[bin]
  return Uint8Array.from(values, (value) => {
    const bin = binOf(value)
    return Math.min(255, Math.floor(((below[bin] + below[bin + 1]) * 128) / values.length))
  })
}

/** The shape cube: `CLOUD_SHAPE_SIZE` cells a side, one byte each, x fastest */
export function cloudShapeNoise(): Uint8Array {
  const masses = octaves(
    perlin,
    [
      [4, 0.6],
      [8, 0.3],
      [16, 0.15],
    ],
    1009,
  )
  const swelling = octaves(
    billows,
    [
      [6, 0.55],
      [12, 0.3],
      [24, 0.15],
    ],
    2003,
  )
  return spreadEvenly(
    sampleCube(CLOUD_SHAPE_SIZE, (x, y, z) => {
      const mass = Math.min(1, Math.max(0, 0.5 + 0.8 * masses(x, y, z)))
      const swell = swelling(x, y, z)
      return swell + mass * (1 - swell)
    }),
  )
}

/** The detail cube: `CLOUD_DETAIL_SIZE` cells a side, one byte each, x fastest */
export function cloudDetailNoise(): Uint8Array {
  const fringe = octaves(
    billows,
    [
      [3, 0.55],
      [6, 0.3],
      [11, 0.15],
    ],
    3001,
  )
  return spreadEvenly(sampleCube(CLOUD_DETAIL_SIZE, fringe))
}

/** One cloud of the cell map, in cells from the map's corner */
interface Cell {
  readonly x: number
  readonly y: number
  readonly radius: number
  /** How early it shows as the cover grows: the clouds of a thin cover are the highest */
  readonly rise: number
  readonly tallness: number
}

/** Mixed bits of a lattice cell; the map repeats, so a cell beyond its edge is one from the other side */
function cellHash(ix: number, iy: number, draw: number): number {
  const n = CLOUD_CELL_MAP_CELLS
  return latticeHash(((ix % n) + n) % n, ((iy % n) + n) % n, draw, 4001)
}

/** Where in its lattice cell a cloud stands */
function cellMiddle(ix: number, iy: number): { x: number; y: number } {
  const hash = cellHash(ix, iy, 0)
  return { x: ix + 0.15 + (0.7 * (hash & 1023)) / 1024, y: iy + 0.15 + (0.7 * ((hash >>> 10) & 1023)) / 1024 }
}

/** The cloud of a lattice cell */
function cellAt(ix: number, iy: number): Cell {
  const hash = cellHash(ix, iy, 0)
  const more = cellHash(ix, iy, 1)
  return {
    ...cellMiddle(ix, iy),
    radius: 0.6 + (0.45 * ((hash >>> 20) & 1023)) / 1024,
    rise: (0.8 * (more & 1023)) / 1024,
    tallness: ((more >>> 10) & 1023) / 1024,
  }
}

/** How strongly the clouds near a point claim it, and how tall the ones that do are; x and y in cells */
function cellClaim(x: number, y: number): { claim: number; tallness: number } {
  let claim = -Infinity
  let [weights, tall] = [0, 0]
  for (let iy = Math.floor(y) - 2; iy <= Math.floor(y) + 2; iy++) {
    for (let ix = Math.floor(x) - 2; ix <= Math.floor(x) + 2; ix++) {
      const cell = cellAt(ix, iy)
      const value = cell.rise - ((x - cell.x) ** 2 + (y - cell.y) ** 2) / cell.radius ** 2
      claim = Math.max(claim, value)
      // A rational falloff blends neighbours without a cliff, and rounds alike everywhere, as an exponential need not.
      const weight = 1 / (0.02 + Math.max(0, 1 - value) ** 2) ** 3
      weights += weight
      tall += weight * cell.tallness
    }
  }
  return { claim, tallness: tall / weights }
}

/**
 * The cell map: `CLOUD_CELL_MAP_SIZE` texels a side, two bytes each, x fastest. The first byte is 1 - r, r being
 * the square root of the share of the map that a cloud claims more strongly than this point: clouds that fill a
 * share s of the sky stand where r squared is below s. The root keeps the steps fine where a thin cover needs them.
 * The second byte is how tall the cloud there is among its like.
 */
export function cloudCellMap(): Uint8Array {
  const texels = CLOUD_CELL_MAP_SIZE ** 2
  const claims = new Float64Array(texels)
  const out = new Uint8Array(texels * 2)
  const scale = CLOUD_CELL_MAP_CELLS / CLOUD_CELL_MAP_SIZE
  for (let at = 0; at < texels; at++) {
    const x = ((at % CLOUD_CELL_MAP_SIZE) + 0.5) * scale
    const y = (Math.floor(at / CLOUD_CELL_MAP_SIZE) + 0.5) * scale
    const { claim, tallness } = cellClaim(x, y)
    claims[at] = claim
    out[at * 2 + 1] = Math.round(tallness * 255)
  }
  const order = Uint32Array.from(claims.keys()).sort((a, b) => claims[b] - claims[a] || a - b)
  for (let rank = 0; rank < texels; rank++) {
    out[order[rank] * 2] = Math.round(255 * (1 - Math.sqrt((rank + 0.5) / texels)))
  }
  return out
}

/** The next smaller cube, each cell the mean of the eight it covers */
function halved(cells: Uint8Array, size: number): Uint8Array {
  const half = size / 2
  const out = new Uint8Array(half ** 3)
  for (let z = 0; z < half; z++) {
    for (let y = 0; y < half; y++) {
      for (let x = 0; x < half; x++) {
        const at = ((z * size + y) * size + x) * 2
        const [up, deep] = [size, size * size]
        const front = cells[at] + cells[at + 1] + cells[at + up] + cells[at + up + 1]
        const back = cells[at + deep] + cells[at + deep + 1] + cells[at + deep + up] + cells[at + deep + up + 1]
        out[(z * half + y) * half + x] = Math.round((front + back) / 8)
      }
    }
  }
  return out
}

/**
 * The smaller copies of a cube for sampling it from afar, from half its side down to one cell.
 *
 * @param cells - The cube, x fastest
 * @param size - Its side in cells, a power of two
 */
export function noiseMips(cells: Uint8Array, size: number): Uint8Array[] {
  const mips: Uint8Array[] = []
  let current = cells
  for (let side = size; side > 1; side /= 2) {
    current = halved(current, side)
    mips.push(current)
  }
  return mips
}

/**
 * The smaller copies of the cell map for sampling it from afar, from half its side down to one texel.
 *
 * @param texels - The map, two bytes a texel, x fastest
 * @param size - Its side in texels, a power of two
 */
export function cellMapMips(texels: Uint8Array, size: number): Uint8Array[] {
  const mips: Uint8Array[] = []
  let current = texels
  for (let side = size; side > 1; side /= 2) {
    const [from, half] = [current, side / 2]
    current = Uint8Array.from({ length: half * half * 2 }, (_, at) => {
      const texel = at >> 1
      const corner = (Math.floor(texel / half) * side + (texel % half)) * 4 + (at & 1)
      return Math.round((from[corner] + from[corner + 2] + from[corner + side * 2] + from[corner + side * 2 + 2]) / 4)
    })
    mips.push(current)
  }
  return mips
}

/** Cells each way that `nearestCloudCell` looks */
const CELL_SEARCH = 2

function texelAt(cells: number): number {
  const wrapped = ((cells % CLOUD_CELL_MAP_CELLS) + CLOUD_CELL_MAP_CELLS) % CLOUD_CELL_MAP_CELLS
  return Math.floor((wrapped / CLOUD_CELL_MAP_CELLS) * CLOUD_CELL_MAP_SIZE) % CLOUD_CELL_MAP_SIZE
}

/**
 * The middle of the nearest cloud that stands where clouds fill a share of the sky.
 *
 * @param map - The cell map
 * @param at - Where to look from, in cells; any distance from the map's corner, since it repeats
 * @param share - Share of the sky the clouds fill, 0..1
 * @returns Its place in cells, or null when no cloud within two cells is there at that share
 */
export function nearestCloudCell(
  map: Uint8Array,
  at: { x: number; y: number },
  share: number,
): { x: number; y: number } | null {
  let nearest: { x: number; y: number } | null = null
  let best = Infinity
  for (let iy = Math.floor(at.y) - CELL_SEARCH; iy <= Math.floor(at.y) + CELL_SEARCH; iy++) {
    for (let ix = Math.floor(at.x) - CELL_SEARCH; ix <= Math.floor(at.x) + CELL_SEARCH; ix++) {
      const { x, y } = cellMiddle(ix, iy)
      const outside = 1 - map[(texelAt(y) * CLOUD_CELL_MAP_SIZE + texelAt(x)) * 2] / 255
      const distance = Math.hypot(x - at.x, y - at.y)
      if (outside * outside < share && distance < best) {
        nearest = { x, y }
        best = distance
      }
    }
  }
  return nearest
}
