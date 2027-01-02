import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getFlatteningTerrainProvider } from '@/terrain/FlatteningTerrainProvider'
import { COARSEST_PAINTED_LEVEL, getWaterPainter } from '@/terrain/paintedWaterProvider'
import { LAKE_MASK } from '@/terrain/waterPaint'
import type { WaterShape } from '@/utils/waterShapes'

const LEVEL = 14
const SIZE = 256
const tilingScheme = new Cesium.GeographicTilingScheme()
const { x: X, y: Y } = tilingScheme.positionToTileXY(Cesium.Cartographic.fromDegrees(-93.3, 44.9), LEVEL)

/** Bounds of a tile beside the one the tests ask for, degrees */
function degreesOf(x = X, level = LEVEL, y = Y) {
  const { west, south, east, north } = tilingScheme.tileXYToRectangle(x, y, level)
  const [minX, minY, maxX, maxY] = [west, south, east, north].map(Cesium.Math.toDegrees)
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY }
}
const TILE = degreesOf()

/** A box given in shares of the tile, x from its west and y from its north, with a hole in it if one is given */
function lake(box: number[], hole?: number[]): WaterShape {
  const ringOf = ([west, north, east, south]: number[]) => {
    const [x0, x1] = [west, east].map((share) => TILE.minX + share * TILE.width)
    const [y0, y1] = [north, south].map((share) => TILE.maxY - share * TILE.height)
    return { ring: Float64Array.of(x0, y0, x1, y0, x1, y1, x0, y1), minX: x0, maxX: x1, minY: y1, maxY: y0 }
  }
  const { ring, ...bounds } = ringOf(box)
  return { ...bounds, rings: hole ? [ring, ringOf(hole).ring] : [ring] }
}

/** The north-western quarter of the tile */
const QUARTER = lake([0, 0, 0.5, 0.5])
const ELSEWHERE = lake([5, 5, 6, 6])

function rawTile(waterMask?: Uint8Array): Cesium.QuantizedMeshTerrainData {
  return new Cesium.QuantizedMeshTerrainData({
    minimumHeight: 100,
    maximumHeight: 100,
    quantizedVertices: new Uint16Array([0, 32767, 0, 32767, 0, 0, 32767, 32767, 0, 0, 0, 0]),
    indices: new Uint16Array([0, 1, 2, 2, 1, 3]),
    boundingSphere: new Cesium.BoundingSphere(Cesium.Cartesian3.ZERO, 1),
    horizonOcclusionPoint: Cesium.Cartesian3.ZERO,
    waterMask,
    westIndices: [0, 2],
    southIndices: [0, 1],
    eastIndices: [1, 3],
    northIndices: [2, 3],
    westSkirtHeight: 1,
    southSkirtHeight: 1,
    eastSkirtHeight: 1,
    northSkirtHeight: 1,
  })
}

/** A base provider that answers every request with `answer` */
function createBase(answer: () => Promise<Cesium.TerrainData> | undefined): Cesium.CesiumTerrainProvider {
  return Object.assign(Object.create(Cesium.CesiumTerrainProvider.prototype), {
    _tilingScheme: tilingScheme,
    requestTileGeometry: answer,
  }) as Cesium.CesiumTerrainProvider
}

/** The tile as the wrapped provider hands it on, when its own mask is `mask` */
async function serve(tile: Cesium.TerrainData, shapes: WaterShape[], x = X): Promise<Cesium.TerrainData> {
  const provider = createBase(() => Promise.resolve(tile))
  getWaterPainter(provider).setShapes(shapes)
  const served = await provider.requestTileGeometry(x, Y, LEVEL)
  if (!served) throw new Error('the request was throttled')
  return served
}

const maskOf = (tile: Cesium.TerrainData | undefined) => tile?.waterMask as unknown as Uint8Array
const texel = (mask: Uint8Array, column: number, row: number) => mask[row * SIZE + column]
const lakeTexels = (mask: Uint8Array) => mask.filter((value) => value === LAKE_MASK).length

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('a tile of a provider that paints water', () => {
  it.each([
    { name: 'land', mask: new Uint8Array([0]) },
    { name: 'sea', mask: new Uint8Array([1]) },
    { name: 'a shore', mask: new Uint8Array(SIZE * SIZE) },
  ])('is the same object with the same mask when no shape meets it: $name', async ({ mask }) => {
    const raw = rawTile(mask)
    const served = await serve(raw, [ELSEWHERE])
    expect(served).toBe(raw)
    expect(served.waterMask).toBe(mask)
  })

  it('is left alone when it is all sea', async () => {
    const mask = new Uint8Array([1])
    expect((await serve(rawTile(mask), [QUARTER])).waterMask).toBe(mask)
  })

  it('gets a mask of 256 x 256 texels when it is all land, the lake inside the shape and 0 elsewhere', async () => {
    const raw = rawTile(new Uint8Array([0]))
    const served = await serve(raw, [QUARTER])
    const mask = maskOf(served)
    expect(served).toBe(raw)
    expect(mask).toHaveLength(SIZE * SIZE)
    expect([texel(mask, 0, 0), texel(mask, 127, 127)]).toEqual([LAKE_MASK, LAKE_MASK])
    expect([texel(mask, 128, 0), texel(mask, 0, 128), texel(mask, 255, 255)]).toEqual([0, 0, 0])
    expect(lakeTexels(mask)).toBe(128 * 128)
  })

  it('is left alone when it is all land and no texel lies inside the shape', async () => {
    const mask = new Uint8Array([0])
    const puddle = lake([0.501, 0.501, 0.5011, 0.5011])
    expect((await serve(rawTile(mask), [puddle])).waterMask).toBe(mask)
  })

  it("gets a copy with the larger value of both on a shore, and CesiumJS's own array stays as it was", async () => {
    const own = new Uint8Array(SIZE * SIZE).fill(255, 0, SIZE).fill(40, SIZE, 2 * SIZE)
    const before = own.slice()
    const mask = maskOf(await serve(rawTile(own), [QUARTER]))
    expect(mask).not.toBe(own)
    expect([texel(mask, 0, 0), texel(mask, 0, 1), texel(mask, 200, 1)]).toEqual([255, LAKE_MASK, 40])
    expect(own).toEqual(before)
  })

  it('is left alone when it has no mask, so that it goes on borrowing that of the tile above it', async () => {
    expect((await serve(rawTile(), [QUARTER])).waterMask).toBeUndefined()
  })

  it('keeps what it had on an island', async () => {
    const own = new Uint8Array(SIZE * SIZE).fill(40)
    const mask = maskOf(await serve(rawTile(own), [lake([0, 0, 1, 1], [0.25, 0.25, 0.5, 0.5])]))
    expect([texel(mask, 64, 64), texel(mask, 127, 127)]).toEqual([40, 40])
    expect([texel(mask, 63, 64), texel(mask, 128, 127)]).toEqual([LAKE_MASK, LAKE_MASK])
  })

  it('meets its neighbour without a gap or a doubled column', async () => {
    const across = lake([0.9, 0, 1.1, 1])
    const west = maskOf(await serve(rawTile(new Uint8Array([0])), [across]))
    const east = maskOf(await serve(rawTile(new Uint8Array([0])), [across], X + 1))
    expect([texel(west, 229, 9), texel(west, 230, 9), texel(west, 255, 9)]).toEqual([0, LAKE_MASK, LAKE_MASK])
    expect([texel(east, 0, 9), texel(east, 25, 9), texel(east, 26, 9)]).toEqual([LAKE_MASK, LAKE_MASK, 0])
  })

  it('is left alone when it is coarser than any that is painted', async () => {
    const level = COARSEST_PAINTED_LEVEL - 1
    const { x, y } = tilingScheme.positionToTileXY(Cesium.Cartographic.fromDegrees(TILE.minX, TILE.minY), level)
    const { minX, minY, maxX, maxY } = degreesOf(x, level, y)
    const everywhere = {
      minX,
      minY,
      maxX,
      maxY,
      rings: [Float64Array.of(minX, minY, maxX, minY, maxX, maxY, minX, maxY)],
    }
    const mask = new Uint8Array([0])
    const provider = createBase(() => Promise.resolve(rawTile(mask)))
    getWaterPainter(provider).setShapes([everywhere])
    expect(maskOf(await provider.requestTileGeometry(x, y, level))).toBe(mask)
  })
})

describe('a request to a provider that paints water', () => {
  it('is undefined when the provider puts it off', () => {
    const provider = createBase(() => undefined)
    getWaterPainter(provider).setShapes([QUARTER])
    expect(provider.requestTileGeometry(X, Y, LEVEL)).toBeUndefined()
  })

  it('fails as the provider fails', async () => {
    const failure = new Error('no such tile')
    const provider = createBase(() => Promise.reject(failure))
    getWaterPainter(provider).setShapes([QUARTER])
    await expect(provider.requestTileGeometry(X, Y, LEVEL)).rejects.toBe(failure)
  })

  it('uses the shapes that are set while the tile is in flight, and none once they are forgotten', async () => {
    const waiting: Array<(tile: Cesium.TerrainData) => void> = []
    const provider = createBase(() => new Promise((resolve) => waiting.push(resolve)))
    const painter = getWaterPainter(provider)
    const first = provider.requestTileGeometry(X, Y, LEVEL)
    painter.setShapes([QUARTER])
    waiting[0](rawTile(new Uint8Array([0])))
    expect(lakeTexels(maskOf(await first))).toBe(128 * 128)

    const second = provider.requestTileGeometry(X, Y, LEVEL)
    painter.setShapes(null)
    waiting[1](rawTile(new Uint8Array([0])))
    expect(maskOf(await second)).toHaveLength(1)
  })

  it('is painted once however often the painter is asked for', async () => {
    const answer = vi.fn(() => Promise.resolve(rawTile(new Uint8Array([0]))))
    const provider = createBase(answer)
    expect(getWaterPainter(provider)).toBe(getWaterPainter(provider))
    const wrapped = provider.requestTileGeometry
    getWaterPainter(provider)
    expect(provider.requestTileGeometry).toBe(wrapped)
  })

  it("keeps each viewer's shapes apart", async () => {
    const land = () => Promise.resolve(rawTile(new Uint8Array([0])))
    const [one, other] = [createBase(land), createBase(land)]
    getWaterPainter(one).setShapes([QUARTER])
    getWaterPainter(other).setShapes([lake([0, 0, 1, 1])])
    expect(lakeTexels(maskOf(await one.requestTileGeometry(X, Y, LEVEL)))).toBe(128 * 128)
    expect(lakeTexels(maskOf(await other.requestTileGeometry(X, Y, LEVEL)))).toBe(SIZE * SIZE)
  })
})

describe('a provider that levels the ground and paints water', () => {
  it.each([
    { name: 'levelling first', order: [getFlatteningTerrainProvider, getWaterPainter] },
    { name: 'painting first', order: [getWaterPainter, getFlatteningTerrainProvider] },
  ])('does both, wrapped $name', async ({ order }) => {
    const provider = createBase(() => Promise.resolve(rawTile(new Uint8Array([0]))))
    for (const wrap of order) wrap(provider)
    getWaterPainter(provider).setShapes([QUARTER])
    const { minX, minY, maxX, maxY } = lake([-0.5, -0.5, 1.5, 1.5])
    getFlatteningTerrainProvider(provider).setFlatteningPolygons([
      {
        id: 'apron',
        vertices: [
          [minX, minY],
          [maxX, minY],
          [maxX, maxY],
          [minX, maxY],
          [minX, minY],
        ],
        elevation: 20,
        blendDistance: 50,
        source: 'apron',
      },
    ])
    const tile = await provider.requestTileGeometry(X, Y, LEVEL)
    const rectangle = tilingScheme.tileXYToRectangle(X, Y, LEVEL)
    const { longitude, latitude } = Cesium.Rectangle.center(rectangle)
    expect(tile?.interpolateHeight(rectangle, longitude, latitude)).toBeCloseTo(20, 3)
    expect(lakeTexels(maskOf(tile))).toBe(128 * 128)
  })
})
