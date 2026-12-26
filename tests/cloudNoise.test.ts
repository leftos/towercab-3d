import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CLOUD_DETAIL_SIZE, CLOUD_SHAPE_SIZE, noiseMips } from '@/utils/cloudNoise'
import { cloudNoiseFiles } from '../scripts/dev/cloudNoise'

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')

const [shape, detail] = cloudNoiseFiles().map(({ path, bytes }) => ({ made: bytes, kept: new Uint8Array(readFileSync(path)) }))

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
