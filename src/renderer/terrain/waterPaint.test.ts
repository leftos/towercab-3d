import { describe, expect, it } from 'vitest'
import { LAKE_MASK, paintWater } from '@/terrain/waterPaint'
import type { WaterShape } from '@/utils/waterShapes'

const L = LAKE_MASK
/** A tile of 8 x 8 degrees, whose mask of 8 x 8 texels has its centres at half degrees */
const TILE = { minX: 0, minY: 0, maxX: 8, maxY: 8 }
const land = () => new Uint8Array(64)

function shape(...rings: number[][]): WaterShape {
  const xs = rings[0].filter((_, i) => i % 2 === 0)
  const ys = rings[0].filter((_, i) => i % 2 === 1)
  return {
    rings: rings.map((ring) => Float64Array.from(ring)),
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
  }
}

const box = (west: number, south: number, east: number, north: number) => [
  ...[west, south, east, south],
  ...[east, north, west, north],
]

/** The painted texels as 'column,row', or null when nothing was painted */
function painted(mask: Uint8Array | null): string[] | null {
  if (!mask) return null
  const size = Math.sqrt(mask.length)
  return [...mask].flatMap((value, i) => (value === L ? [`${i % size},${Math.floor(i / size)}`] : []))
}

describe('paintWater', () => {
  it('has the north in row 0 and the west in column 0', () => {
    expect(painted(paintWater(land(), TILE, [shape(box(1, 6, 3, 7))]))).toEqual(['1,1', '2,1'])
  })

  it('takes a texel by its centre', () => {
    expect(painted(paintWater(land(), TILE, [shape(box(1.6, 5.6, 3.4, 7.4))]))).toEqual(['2,1'])
  })

  it('paints a slanted shore', () => {
    const triangle = shape([0, 8, 0, 4, 4, 8])
    expect(painted(paintWater(land(), TILE, [triangle]))).toEqual(['0,0', '1,0', '2,0', '0,1', '1,1', '0,2'])
  })

  it('crosses a corner that lies on a row of centres once', () => {
    const diamond = shape([1, 6.5, 3, 4.5, 5, 6.5, 3, 7.9])
    const rows = painted(paintWater(land(), TILE, [diamond]))?.filter((texel) => texel.endsWith(',1'))
    expect(rows).toEqual(['1,1', '2,1', '3,1', '4,1'])
  })

  it('makes 256 x 256 texels of a tile that is all land, lake inside the shape and 0 elsewhere', () => {
    const mask = paintWater(new Uint8Array([0]), TILE, [shape(box(0, 4, 4, 8))])
    expect(mask).toHaveLength(256 * 256)
    expect([mask?.[0], mask?.[127], mask?.[128], mask?.[127 * 256], mask?.[128 * 256]]).toEqual([L, L, 0, L, 0])
    expect(mask?.filter((value) => value === L)).toHaveLength(128 * 128)
    expect(mask?.filter((value) => value !== L && value !== 0)).toHaveLength(0)
  })

  it('leaves a tile alone that is all sea', () => {
    expect(paintWater(new Uint8Array([1]), TILE, [shape(box(0, 0, 8, 8))])).toBeNull()
  })

  it('leaves a tile alone when no centre lies inside', () => {
    expect(paintWater(land(), TILE, [shape(box(1.6, 1.6, 2.4, 2.4))])).toBeNull()
    expect(paintWater(new Uint8Array([0]), TILE, [shape(box(1, 1, 1.01, 1.01))])).toBeNull()
  })

  it('keeps the larger value of each texel, in a copy', () => {
    const own = land().fill(40, 0, 8).fill(255, 8, 16)
    const before = own.slice()
    const mask = paintWater(own, TILE, [shape(box(0, 5, 2, 8))])
    expect(Array.from(mask?.slice(0, 24) ?? [])).toEqual([
      ...[L, L, 40, 40, 40, 40, 40, 40],
      ...[255, 255, 255, 255, 255, 255, 255, 255],
      ...[L, L, 0, 0, 0, 0, 0, 0],
    ])
    expect(own).toEqual(before)
  })

  it('keeps what the texels of an island had', () => {
    const own = land().fill(40)
    const mask = paintWater(own, TILE, [shape(box(0, 0, 8, 8), box(2, 2, 4, 4))])
    const kept = [...(mask ?? [])].flatMap((value, i) => (value === 40 ? [i] : []))
    expect(kept).toEqual([4 * 8 + 2, 4 * 8 + 3, 5 * 8 + 2, 5 * 8 + 3])
  })

  it('paints a pond on the island of another shape', () => {
    const lake = shape(box(0, 0, 8, 8), box(2, 2, 5, 5))
    const pond = shape(box(3, 3, 4, 4))
    expect(painted(paintWater(land(), TILE, [lake, pond]))).toHaveLength(64 - 9 + 1)
  })

  it('meets the next tile without a gap or a doubled column', () => {
    const lake = shape([5.2, 1, 11.3, 2, 12.1, 7, 4.4, 6])
    const wide = { minX: 0, minY: 0, maxX: 16, maxY: 16 }
    const whole = painted(paintWater(new Uint8Array(256), wide, [lake]))
    const tiles = [0, 8].flatMap((minX) => {
      const tile = { minX, minY: 0, maxX: minX + 8, maxY: 8 }
      return (painted(paintWater(land(), tile, [lake])) ?? []).map((texel) => {
        const [column, row] = texel.split(',').map(Number)
        return `${column + minX},${row + 8}`
      })
    })
    expect(whole?.length).toBeGreaterThan(20)
    expect(tiles.sort()).toEqual(whole?.sort())
  })
})
