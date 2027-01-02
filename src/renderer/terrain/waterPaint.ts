import type { BBox } from 'rbush'
import type { WaterShape } from '@/utils/waterShapes'

/**
 * What lakes and rivers are in a water mask, whose sea is 255 and whose land is 0
 *
 * It decides what `seaMirror.glsl.ts` makes of them: at the sea's value they mirror the sky and carry the snow's mark.
 */
export const LAKE_MASK = 255

/** Texels along a side of the mask made for a tile that came as all land, as many as the terrain's own shore tiles have */
const MASK_SIZE = 256

/** A tile's texels: column 0 is the westernmost, row 0 the northernmost */
interface Grid {
  texels: Uint8Array
  size: number
  tile: BBox
}

/** Adds the columns at which a ring's edges cross the middle of each row; texel centres lie at whole columns and rows */
function addCrossings(ring: Float64Array, { size, tile }: Grid, crossings: number[][]): void {
  const columnsPerDegree = size / (tile.maxX - tile.minX)
  const rowsPerDegree = size / (tile.maxY - tile.minY)
  const columnOf = (lon: number): number => (lon - tile.minX) * columnsPerDegree - 0.5
  const rowOf = (lat: number): number => (tile.maxY - lat) * rowsPerDegree - 0.5

  let fromX = columnOf(ring[ring.length - 2])
  let fromY = rowOf(ring[ring.length - 1])
  for (let i = 0; i < ring.length; i += 2) {
    const toX = columnOf(ring[i])
    const toY = rowOf(ring[i + 1])
    // An edge has its upper end and not its lower one, so that a row through a corner is crossed once
    const firstRow = Math.max(0, Math.ceil(Math.min(fromY, toY)))
    const endRow = Math.min(size, Math.ceil(Math.max(fromY, toY)))
    for (let row = firstRow; row < endRow; row++) {
      crossings[row] ??= []
      crossings[row].push(fromX + ((row - fromY) * (toX - fromX)) / (toY - fromY))
    }
    fromX = toX
    fromY = toY
  }
}

/** Raises the texels between each pair of crossings of a row to a lake's value; whether any was lower */
function fillRow({ texels, size }: Grid, row: number, columns: number[]): boolean {
  let changed = false
  columns.sort((a, b) => a - b)
  for (let pair = 0; pair < columns.length; pair += 2) {
    const first = row * size + Math.max(0, Math.ceil(columns[pair]))
    const end = row * size + Math.min(size, Math.ceil(columns[pair + 1]))
    for (let i = first; i < end; i++) {
      if (texels[i] >= LAKE_MASK) continue
      texels[i] = LAKE_MASK
      changed = true
    }
  }
  return changed
}

function fillShape(grid: Grid, shape: WaterShape): boolean {
  const crossings: number[][] = []
  for (const ring of shape.rings) addCrossings(ring, grid, crossings)
  let changed = false
  // Rows that no edge crosses are holes of the list, which forEach skips
  crossings.forEach((columns, row) => {
    changed = fillRow(grid, row, columns) || changed
  })
  return changed
}

/**
 * Paints lakes and rivers into a copy of a tile's water mask
 *
 * A texel belongs to a shape when its centre lies inside the outer ring and in none of the holes. It keeps the larger of
 * its own value and `LAKE_MASK`, so sea stays sea.
 *
 * @param mask - The tile's mask as CesiumJS has it: one value for the whole tile, or a square of texels; never written to
 * @param tile - Bounds of the tile, degrees
 * @param shapes - Shapes that may meet the tile
 * @returns The painted mask, or null when no texel would change
 */
export function paintWater(mask: Uint8Array, tile: BBox, shapes: readonly WaterShape[]): Uint8Array | null {
  const isOneValue = mask.length === 1
  if (isOneValue && mask[0] !== 0) return null

  const size = isOneValue ? MASK_SIZE : Math.sqrt(mask.length)
  const grid: Grid = { texels: isOneValue ? new Uint8Array(size * size) : mask.slice(), size, tile }
  let changed = false
  for (const shape of shapes) changed = fillShape(grid, shape) || changed
  return changed ? grid.texels : null
}
