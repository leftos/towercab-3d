import type { BBox } from 'rbush'

/** A lake or a stretch of river with its islands; its bounds are in degrees, x east and y north */
export interface WaterShape extends BBox {
  /** The outer ring, then a hole per island: each a flat list [lon0, lat0, lon1, lat1, ...] in degrees, unclosed */
  rings: Float64Array[]
}

/** The one version of the water files this decoder reads */
const FILE_VERSION = 1
const UNITS_PER_DEGREE = 1e5
/** A triangle, two numbers a point */
const SHORTEST_RING = 6

/** The origin of an airport's file, in the file's units */
type Origin = readonly [lon: number, lat: number]

function isNumberList(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((entry) => Number.isFinite(entry))
}

function decodeRing(ring: unknown, origin: Origin): Float64Array {
  if (!isNumberList(ring) || ring.length < SHORTEST_RING || ring.length % 2 !== 0) {
    throw new Error('a ring is not a flat list of three or more points')
  }
  const points = new Float64Array(ring.length)
  let [x, y] = origin
  for (let i = 0; i < ring.length; i += 2) {
    x += ring[i]
    y += ring[i + 1]
    points[i] = x / UNITS_PER_DEGREE
    points[i + 1] = y / UNITS_PER_DEGREE
  }
  return points
}

function decodePolygon(polygon: unknown, origin: Origin): WaterShape {
  if (!Array.isArray(polygon) || polygon.length === 0) throw new Error('a polygon has no rings')
  const shape: WaterShape = {
    rings: polygon.map((ring) => decodeRing(ring, origin)),
    minX: Number.POSITIVE_INFINITY,
    minY: Number.POSITIVE_INFINITY,
    maxX: Number.NEGATIVE_INFINITY,
    maxY: Number.NEGATIVE_INFINITY,
  }
  const [outer] = shape.rings
  for (let i = 0; i < outer.length; i += 2) {
    shape.minX = Math.min(shape.minX, outer[i])
    shape.maxX = Math.max(shape.maxX, outer[i])
    shape.minY = Math.min(shape.minY, outer[i + 1])
    shape.maxY = Math.max(shape.maxY, outer[i + 1])
  }
  return shape
}

function decodeFile(icao: string, file: unknown): WaterShape[] {
  if (typeof file !== 'object' || file === null) throw new Error('not a JSON object')
  const { v, icao: fileIcao, origin, polygons } = file as Record<string, unknown>
  if (v !== FILE_VERSION) throw new Error(`version ${String(v)}, expected ${FILE_VERSION}`)
  if (fileIcao !== icao) throw new Error(`the file is for ${String(fileIcao)}`)
  if (!isNumberList(origin) || origin.length !== 2) throw new Error('the origin is not [lon, lat]')
  if (!Array.isArray(polygons)) throw new Error('there is no list of polygons')
  const [lon, lat] = origin
  return polygons.map((polygon) => decodePolygon(polygon, [lon, lat]))
}

/**
 * Reads the lakes and rivers round an airport from the JSON of its water file
 *
 * The file counts in 1e-5 degrees. The first point of a ring is given from the file's origin, each later one from the
 * point before it.
 *
 * @param icao - Airport the file was asked for
 * @param file - The file's JSON, parsed
 * @returns The shapes in degrees; none when the airport has no water near it
 * @throws Error that names the airport, when the file is for another one, of another version or malformed
 */
export function decodeWaterShapes(icao: string, file: unknown): WaterShape[] {
  try {
    return decodeFile(icao, file)
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    throw new Error(`The water file of ${icao} cannot be read: ${reason}`, { cause: error })
  }
}
