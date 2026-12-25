import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getFlatteningTerrainProvider, getHeightAndSlopeFromPolygons } from '@/terrain/FlatteningTerrainProvider'
import type { FlatteningPolygon } from '@/types/terrain'

const RAW_HEIGHT = 100
const LEVEL = 14
const tilingScheme = new Cesium.GeographicTilingScheme()
const { x: X, y: Y } = tilingScheme.positionToTileXY(Cesium.Cartographic.fromDegrees(-118.4, 33.94), LEVEL)
const tileRect = tilingScheme.tileXYToRectangle(X, Y, LEVEL)
const center = Cesium.Rectangle.center(tileRect)

/** A flat two-triangle tile at the raw height. */
function rawTile(): Cesium.QuantizedMeshTerrainData {
  return new Cesium.QuantizedMeshTerrainData({
    minimumHeight: RAW_HEIGHT,
    maximumHeight: RAW_HEIGHT,
    quantizedVertices: new Uint16Array([0, 32767, 0, 32767, 0, 0, 32767, 32767, 0, 0, 0, 0]),
    indices: new Uint16Array([0, 1, 2, 2, 1, 3]),
    boundingSphere: Cesium.BoundingSphere.fromRectangle3D(tileRect, Cesium.Ellipsoid.WGS84, RAW_HEIGHT),
    horizonOcclusionPoint: Cesium.Cartesian3.fromRadians(center.longitude, center.latitude, RAW_HEIGHT),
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

/** A base provider whose tiles arrive when the test calls `resolve`, in request order. */
function createBase() {
  const waiting: Array<(tile: Cesium.TerrainData) => void> = []
  const requestTileGeometry = vi.fn(
    () =>
      new Promise<Cesium.TerrainData>((resolve) => {
        waiting.push(resolve)
      }),
  )
  const provider = Object.assign(Object.create(Cesium.CesiumTerrainProvider.prototype), {
    _tilingScheme: tilingScheme,
    requestTileGeometry,
  }) as Cesium.CesiumTerrainProvider
  return {
    provider,
    requestTileGeometry,
    resolve(tile: Cesium.TerrainData = rawTile()) {
      const next = waiting.shift()
      if (!next) throw new Error('no tile was requested')
      next(tile)
    },
  }
}

/** One apron at `elevation`, reaching past the tile on every side. */
function apronAt(elevation: number): FlatteningPolygon[] {
  const [west, south, east, north] = [tileRect.west, tileRect.south, tileRect.east, tileRect.north].map(
    Cesium.Math.toDegrees,
  )
  const margin = 0.01
  return [
    {
      id: 'apron',
      vertices: [
        [west - margin, south - margin],
        [east + margin, south - margin],
        [east + margin, north + margin],
        [west - margin, north + margin],
        [west - margin, south - margin],
      ],
      elevation,
      blendDistance: 50,
      source: 'apron',
    },
  ]
}

function request(provider: Cesium.CesiumTerrainProvider): Promise<Cesium.TerrainData> {
  const promise = provider.requestTileGeometry(X, Y, LEVEL)
  if (!promise) throw new Error('the request was throttled')
  return promise
}

function heightOf(tile: Cesium.TerrainData): number | undefined {
  return tile.interpolateHeight(tileRect, center.longitude, center.latitude)
}

function polygonHeight(provider: Cesium.TerrainProvider): number | undefined {
  const lon = Cesium.Math.toDegrees(center.longitude)
  const lat = Cesium.Math.toDegrees(center.latitude)
  return getHeightAndSlopeFromPolygons(provider, lon, lat, 0)?.height
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('a tile in flight across a polygon change', () => {
  it('is levelled when requested before the polygons were set', async () => {
    const base = createBase()
    const provider = getFlatteningTerrainProvider(base.provider)
    const tile = request(provider)

    provider.setFlatteningPolygons(apronAt(20))
    base.resolve()

    expect(heightOf(await tile)).toBeCloseTo(20, 3)
  })

  it('has the height of the polygons it resolves under, and so has the next request', async () => {
    const base = createBase()
    const provider = getFlatteningTerrainProvider(base.provider)
    provider.setFlatteningPolygons(apronAt(20))
    const first = request(provider)

    provider.setFlatteningPolygons(apronAt(60))
    base.resolve()
    expect(heightOf(await first)).toBeCloseTo(60, 3)

    const second = request(provider)
    expect(heightOf(await second)).toBeCloseTo(60, 3)
    expect(base.requestTileGeometry).toHaveBeenCalledTimes(1)
  })

  it.each([
    { name: 'a clear', change: 'clear' },
    { name: 'an empty set', change: 'empty' },
  ])('is returned as it came, and not cached, after $name', async ({ change }) => {
    const base = createBase()
    const provider = getFlatteningTerrainProvider(base.provider)
    provider.setFlatteningPolygons(apronAt(20))
    const first = request(provider)

    if (change === 'clear') provider.clearFlatteningPolygons()
    else provider.setFlatteningPolygons([])
    const raw = rawTile()
    base.resolve(raw)
    expect(await first).toBe(raw)

    const second = request(provider)
    base.resolve()
    expect(await second).not.toBe(raw)
    expect(base.requestTileGeometry).toHaveBeenCalledTimes(2)
  })
})

describe('a cached tile across a polygon change', () => {
  it('asks the base provider again after the polygons change, and has the new height', async () => {
    const base = createBase()
    const provider = getFlatteningTerrainProvider(base.provider)
    provider.setFlatteningPolygons(apronAt(20))
    const first = request(provider)
    base.resolve()
    expect(heightOf(await first)).toBeCloseTo(20, 3)

    provider.setFlatteningPolygons(apronAt(60))
    const second = request(provider)
    expect(base.requestTileGeometry).toHaveBeenCalledTimes(2)
    base.resolve()
    expect(heightOf(await second)).toBeCloseTo(60, 3)
  })

  it('asks the base provider again after the polygons are cleared, with the raw height', async () => {
    const base = createBase()
    const provider = getFlatteningTerrainProvider(base.provider)
    provider.setFlatteningPolygons(apronAt(20))
    const first = request(provider)
    base.resolve()
    expect(heightOf(await first)).toBeCloseTo(20, 3)

    provider.clearFlatteningPolygons()
    const second = request(provider)
    expect(base.requestTileGeometry).toHaveBeenCalledTimes(2)
    base.resolve()
    expect(heightOf(await second)).toBeCloseTo(RAW_HEIGHT, 3)
  })
})

describe('one wrapper per provider', () => {
  it('leaves the polygons of the other provider when one is wrapped or cleared', async () => {
    const mainBase = createBase()
    const main = getFlatteningTerrainProvider(mainBase.provider)
    main.setFlatteningPolygons(apronAt(20))
    const inset = getFlatteningTerrainProvider(createBase().provider)
    inset.setFlatteningPolygons(apronAt(60))
    expect(polygonHeight(main)).toBeCloseTo(20, 3)
    expect(polygonHeight(inset)).toBeCloseTo(60, 3)

    inset.clearFlatteningPolygons()

    const tile = request(main)
    mainBase.resolve()
    expect(heightOf(await tile)).toBeCloseTo(20, 3)
    expect(polygonHeight(main)).toBeCloseTo(20, 3)
    expect(polygonHeight(inset)).toBeUndefined()
  })

  it('levels once when the same provider is wrapped twice', async () => {
    const base = createBase()
    const provider = getFlatteningTerrainProvider(base.provider)
    const override = provider.requestTileGeometry
    provider.setFlatteningPolygons(apronAt(20))

    expect(getFlatteningTerrainProvider(base.provider)).toBe(provider)
    expect(provider.requestTileGeometry).toBe(override)

    const tile = request(provider)
    base.resolve()
    expect(heightOf(await tile)).toBeCloseTo(20, 3)
  })

  it('answers no polygon height for a provider that was never wrapped', () => {
    getFlatteningTerrainProvider(createBase().provider).setFlatteningPolygons(apronAt(20))
    expect(polygonHeight(createBase().provider)).toBeUndefined()
  })
})
