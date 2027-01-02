import { describe, expect, it } from 'vitest'
import { decodeWaterShapes } from '@/utils/waterShapes'

const SQUARE = [0, 0, 100, 0, 0, 100, -100, 0]
const FILE = {
  v: 1,
  icao: 'KXYZ',
  source: 'a map',
  licence: 'ODbL',
  origin: [-9_300_000, 4_500_000],
  polygons: [
    [
      [-1000, 500, 300, 0, 0, 200, -300, 0],
      [100, 50, 20, 0, 0, 20],
    ],
    [SQUARE],
  ],
}

/** What a file writes of a ring in degrees, the other way round from the decoder */
function encodeRing(points: ArrayLike<number>, origin: readonly number[]): number[] {
  const units = Array.from(points, (degrees) => Math.round(degrees * 1e5))
  return units.map((value, i) => value - (i < 2 ? origin[i] : units[i - 2]))
}

describe('decodeWaterShapes', () => {
  it('counts a ring from the origin, then from point to point, and bounds the shape by its outer ring', () => {
    const [lake, pond] = decodeWaterShapes('KXYZ', FILE)

    expect(Array.from(lake.rings[0])).toEqual([-93.01, 45.005, -93.007, 45.005, -93.007, 45.007, -93.01, 45.007])
    expect(Array.from(lake.rings[1])).toEqual([-92.999, 45.0005, -92.9988, 45.0005, -92.9988, 45.0007])
    expect(lake).toMatchObject({ minX: -93.01, minY: 45.005, maxX: -93.007, maxY: 45.007 })
    expect(pond.rings).toHaveLength(1)
    expect(pond).toMatchObject({ minX: -93, minY: 45, maxX: -92.999, maxY: 45.001 })
  })

  it('gives back every number of a file that is read and written again', () => {
    const shapes = decodeWaterShapes('KXYZ', JSON.parse(JSON.stringify(FILE)))
    const written = shapes.map(({ rings }) => rings.map((ring) => encodeRing(ring, FILE.origin)))
    expect(written).toEqual(FILE.polygons)
  })

  it('takes a file without water', () => {
    expect(decodeWaterShapes('KXYZ', { ...FILE, polygons: [] })).toEqual([])
  })

  it.each([
    { name: 'another version', file: { ...FILE, v: 2 } },
    { name: 'another airport', file: { ...FILE, icao: 'KABC' } },
    { name: 'no origin', file: { ...FILE, origin: undefined } },
    { name: 'no polygons', file: { ...FILE, polygons: undefined } },
    { name: 'a polygon without rings', file: { ...FILE, polygons: [[]] } },
    { name: 'a ring of two points', file: { ...FILE, polygons: [[[0, 0, 1, 1]]] } },
    { name: 'a ring with half a point', file: { ...FILE, polygons: [[[...SQUARE, 1]]] } },
    { name: 'a ring with a gap', file: { ...FILE, polygons: [[[0, 0, 1, null, 1, 1]]] } },
    { name: 'a hole that is no list', file: { ...FILE, polygons: [[SQUARE, 'hole']] } },
    { name: 'nothing at all', file: null },
  ])('refuses $name and names the airport', ({ file }) => {
    expect(() => decodeWaterShapes('KXYZ', file)).toThrow(/KXYZ/)
  })
})
