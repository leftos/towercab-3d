/**
 * The noise the clouds are shaped from: two cubes of bytes that repeat without a seam on all three axes.
 * The shape cube is Perlin noise swollen by Worley noise, which gives round billows; the detail cube is
 * Worley noise alone, which frays their edges.
 *
 * Pure and deterministic: only arithmetic and square roots that every engine rounds alike, so
 * `scripts/dev/cloudNoise.ts` writes the same files on every machine. The app loads those files and calls
 * only `noiseMips`.
 */

/** Cells along a side of the shape cube */
export const CLOUD_SHAPE_SIZE = 128

/** Cells along a side of the detail cube */
export const CLOUD_DETAIL_SIZE = 32

/** The files the noise is kept in, under the app's public folder */
export const CLOUD_NOISE_FILES = {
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
