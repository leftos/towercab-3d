import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createFlatteningTerrainProvider } from '@/terrain/FlatteningTerrainProvider'

type Point = [number, number]
type MeshableData = Cesium.TerrainData & { createMesh: (options: object) => Promise<unknown> }

const tilingScheme = new Cesium.GeographicTilingScheme()
const LEVEL = 10
const { x, y } = tilingScheme.positionToTileXY(Cesium.Cartographic.fromDegrees(-122.2, 37.7), LEVEL)
const RECTANGLE = tilingScheme.tileXYToRectangle(x, y, LEVEL)
const CENTER = Cesium.Rectangle.center(RECTANGLE)

/** A flat two-triangle tile at height 0, a new object on every call, as CesiumTerrainProvider returns */
function serverTile(): Cesium.QuantizedMeshTerrainData {
  return new Cesium.QuantizedMeshTerrainData({
    minimumHeight: 0,
    maximumHeight: 100,
    quantizedVertices: new Uint16Array([0, 0, 32767, 32767, 0, 32767, 0, 32767, 0, 0, 0, 0]),
    indices: new Uint16Array([0, 3, 1, 0, 2, 3]),
    boundingSphere: new Cesium.BoundingSphere(new Cesium.Cartesian3(1, 2, 3), 10000),
    horizonOcclusionPoint: new Cesium.Cartesian3(3, 2, 1),
    westIndices: [0, 1],
    southIndices: [0, 2],
    eastIndices: [2, 3],
    northIndices: [1, 3],
    westSkirtHeight: 1,
    southSkirtHeight: 1,
    eastSkirtHeight: 1,
    northSkirtHeight: 1,
  } as unknown as ConstructorParameters<typeof Cesium.QuantizedMeshTerrainData>[0])
}

/** Stands in for Cesium's mesh worker, which reads the vertex buffer's length first */
async function meshWorker({ quantizedVertices }: { quantizedVertices?: Uint16Array }): Promise<object> {
  if (!quantizedVertices) throw new TypeError("Cannot read properties of undefined (reading 'length')")
  return { indices: new Uint16Array(6).buffer, vertices: new Float32Array(24).buffer, center: {}, encoding: {} }
}

/** A square of ground at 50 m around the tile's center, its half side given in tile widths */
function square(halfSide: number, eastOffset = 0) {
  const half = Cesium.Math.toDegrees(RECTANGLE.width) * halfSide
  const lon = Cesium.Math.toDegrees(CENTER.longitude) + eastOffset
  const lat = Cesium.Math.toDegrees(CENTER.latitude)
  const vertices: Point[] = [
    [lon - half, lat - half],
    [lon + half, lat - half],
    [lon + half, lat + half],
    [lon - half, lat + half],
    [lon - half, lat - half],
  ]
  return { id: 'apron', vertices, elevation: 50, blendDistance: 0, source: 'apron' as const }
}

describe('createFlatteningTerrainProvider', () => {
  beforeEach(() => {
    const { TaskProcessor } = Cesium as unknown as { TaskProcessor: { prototype: { scheduleTask: typeof meshWorker } } }
    vi.spyOn(TaskProcessor.prototype, 'scheduleTask').mockImplementation(meshWorker)
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each([
    { tile: 'it flattened', polygon: square(1), height: 50 },
    { tile: 'a polygon touches without holding a vertex', polygon: square(0.1), height: 0 },
    { tile: 'no polygon touches', polygon: square(0.1, 5), height: 0 },
  ])('gives the globe a meshable tile each time it asks: a tile $tile', async ({ polygon, height }) => {
    const base = { tilingScheme, requestTileGeometry: async () => serverTile() }
    const provider = createFlatteningTerrainProvider(base as unknown as Cesium.CesiumTerrainProvider)
    provider.setFlatteningPolygons([polygon])

    for (const _request of ['first load', 'after the globe dropped its tiles']) {
      const data = (await provider.requestTileGeometry(x, y, LEVEL)) as MeshableData
      expect(data.interpolateHeight(RECTANGLE, CENTER.longitude, CENTER.latitude)).toBeCloseTo(height, 1)
      await expect(data.createMesh({ tilingScheme, x, y, level: LEVEL })).resolves.toBeDefined()
    }
  })
})
