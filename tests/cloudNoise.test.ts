import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  CLOUD_CELL_MAP_CELLS,
  CLOUD_CELL_MAP_SIZE,
  CLOUD_DETAIL_SIZE,
  CLOUD_SHAPE_SIZE,
  cellMapMips,
  noiseMips,
  STORM_MAP_REACH,
  stormsWithin,
} from '@/utils/cloudNoise'
import { cloudNoiseFiles } from '../scripts/dev/cloudNoise'

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')

const [shape, detail, cells, storms] = cloudNoiseFiles().map(({ path, bytes }) => ({ made: bytes, kept: new Uint8Array(readFileSync(path)) }))

/** Mean difference between the cells of slice `from` and slice `to` across an axis given by its stride */
function sliceStep(cells: Uint8Array, size: number, stride: number, slices: { from: number; to: number }): number {
  let sum = 0
  for (let at = 0; at < cells.length; at++) {
    if (Math.floor(at / stride) % size !== slices.from) continue
    sum += Math.abs(cells[at] - cells[at + (slices.to - slices.from) * stride])
  }
  return sum / size ** 2
}

describe.each([
  ['shape', shape, CLOUD_SHAPE_SIZE, 128],
  ['detail', detail, CLOUD_DETAIL_SIZE, 32],
] as const)('%s noise', (_name, { made, kept }, size, side) => {
  it('is a cube of one byte a cell', () => {
    expect(size).toBe(side)
    expect(kept).toHaveLength(side ** 3)
  })

  it('is kept as the generator writes it', () => {
    expect(sha256(kept)).toBe(sha256(made))
  })

  it.each([
    ['x', 1],
    ['y', side],
    ['z', side * side],
  ])('joins its opposite faces across %s as smoothly as its middle', (_axis, stride) => {
    const inside = [0, 1, 2, 3].map((n) => {
      const from = Math.floor(((n + 0.5) * side) / 4)
      return sliceStep(kept, side, stride, { from, to: from + 1 })
    })
    const seam = sliceStep(kept, side, stride, { from: side - 1, to: 0 })
    expect(seam).toBeGreaterThan(0)
    expect(seam).toBeLessThan(Math.max(...inside) * 1.25)
  })

  it('spreads its values evenly, so a threshold is a share of the cells', () => {
    for (const quarter of [64, 128, 192]) {
      const below = kept.reduce((count, cell) => count + (cell < quarter ? 1 : 0), 0)
      expect(below / kept.length).toBeCloseTo(quarter / 256, 2)
    }
  })
})

describe('cell map', () => {
  const { made, kept } = cells
  const rank = (at: number) => 1 - (1 - kept[at * 2] / 255) ** 2

  it('is kept as the generator writes it, two bytes a texel', () => {
    expect(kept).toHaveLength(CLOUD_CELL_MAP_SIZE ** 2 * 2)
    expect(sha256(kept)).toBe(sha256(made))
  })

  it.each([0.1, 0.4, 0.75])('has clouds filling a share of %f where its first byte says so', (share) => {
    let filled = 0
    for (let at = 0; at < kept.length / 2; at++) if (1 - rank(at) < share) filled++
    expect(filled / (kept.length / 2)).toBeCloseTo(share, 2)
  })

  it('joins its opposite sides as smoothly as its middle', () => {
    const size = CLOUD_CELL_MAP_SIZE
    const step = (from: number, to: number, stride: number, across: number) => {
      let sum = 0
      for (let n = 0; n < size; n++) {
        sum += Math.abs(kept[(from * stride + n * across) * 2] - kept[(to * stride + n * across) * 2])
      }
      return sum / size
    }
    for (const [stride, across] of [
      [1, size],
      [size, 1],
    ]) {
      const inside = [60, 190, 320, 450].map((from) => step(from, from + 1, stride, across))
      expect(step(size - 1, 0, stride, across)).toBeLessThan(Math.max(...inside) * 1.5)
    }
  })

  it('halves down to one texel, each the mean of the four under it', () => {
    const mips = cellMapMips(Uint8Array.from({ length: 32 }, (_, at) => at), 4)
    expect(mips.map((mip) => mip.length)).toEqual([8, 2])
    expect([...mips[0].slice(0, 2)]).toEqual([5, 6])
    expect([...mips[0].slice(6, 8)]).toEqual([25, 26])
  })
})

describe('storm map', () => {
  const { made, kept } = storms
  const size = CLOUD_CELL_MAP_SIZE
  /** What the map says of a place in cells: its distance from the storm's middle, against the storm's size, and its strength */
  const read = (x: number, y: number) => {
    const texel = (v: number) => Math.floor((((v / CLOUD_CELL_MAP_CELLS) % 1) + 1) * size) % size
    const at = (texel(y) * size + texel(x)) * 2
    return { away: (1 - kept[at] / 255) * STORM_MAP_REACH, strength: kept[at + 1] / 255 }
  }

  it('is kept as the generator writes it, two bytes a texel', () => {
    expect(kept).toHaveLength(size ** 2 * 2)
    expect(sha256(kept)).toBe(sha256(made))
  })

  it('finds the storms near a place, each at its middle and strong enough, across the seam too', () => {
    for (const at of [
      { x: 0.1, y: 31.9 },
      { x: 12.4, y: 7.7 },
      { x: -40.2, y: 75.3 },
    ]) {
      const found = stormsWithin(kept, at, 0.6, 4)
      expect(found.length).toBeGreaterThan(0)
      for (const storm of found) {
        expect(Math.hypot(storm.x - at.x, storm.y - at.y)).toBeLessThanOrEqual(4)
        const { away, strength } = read(storm.x, storm.y)
        expect(away).toBeLessThan(0.16)
        expect(strength).toBeGreaterThan(0.6)
      }
      expect(stormsWithin(kept, at, 0.9, 4).length).toBeLessThan(found.length)
    }
  })

  it('tells a point off the middle of a storm the strength of that storm', () => {
    const strong = stormsWithin(kept, { x: 16, y: 16 }, 0.9, 16)
    expect(strong.length).toBeGreaterThan(10)
    const differences = strong.map(({ x, y }) => Math.abs(read(x + 0.2, y).strength - read(x, y).strength))
    expect(Math.max(...differences)).toBeLessThan(0.1)
  })

  it('finds none where none is strong enough', () => {
    expect(stormsWithin(kept, { x: 3, y: 3 }, 1, 3)).toEqual([])
  })
})

describe('noiseMips', () => {
  it('halves the cube down to one cell, each the mean of the eight under it', () => {
    const cells = Uint8Array.from({ length: 64 }, (_, at) => at)
    const mips = noiseMips(cells, 4)
    expect(mips.map((mip) => mip.length)).toEqual([8, 1])
    // Cells 0, 1, 4, 5 and the four one slice (16) further.
    expect(mips[0][0]).toBe(Math.round((0 + 1 + 4 + 5 + 16 + 17 + 20 + 21) / 8))
    expect(mips[0][7]).toBe(Math.round((42 + 43 + 46 + 47 + 58 + 59 + 62 + 63) / 8))
    expect(mips[1][0]).toBeGreaterThanOrEqual(31)
    expect(mips[1][0]).toBeLessThanOrEqual(33)
  })
})