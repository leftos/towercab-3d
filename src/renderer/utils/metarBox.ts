/** The latitude and longitude boxes that METAR stations are asked for by */

import { normalizeAngle } from '@/utils/geoMath'

/** A box in degrees that does not cross the 180th meridian */
export interface GeoBox {
  south: number
  west: number
  north: number
  east: number
}

const NM_PER_DEGREE = 60
const RADIANS_PER_DEGREE = Math.PI / 180

/**
 * The boxes that hold the whole circle around a place
 *
 * @returns One box; two where the circle crosses the 180th meridian. A circle that reaches a pole takes every longitude
 */
export function metarBoxes(lat: number, lon: number, radiusNM: number): GeoBox[] {
  const radius = radiusNM / NM_PER_DEGREE
  const south = Math.max(-90, lat - radius)
  const north = Math.min(90, lat + radius)
  if (south === -90 || north === 90) return [{ south, west: -180, north, east: 180 }]

  const widest = Math.sin(radius * RADIANS_PER_DEGREE) / Math.cos(lat * RADIANS_PER_DEGREE)
  const halfWidth = Math.asin(Math.min(1, widest)) / RADIANS_PER_DEGREE
  const centre = normalizeAngle(lon + 180) - 180
  const west = centre - halfWidth
  const east = centre + halfWidth
  if (west < -180) {
    return [
      { south, west: west + 360, north, east: 180 },
      { south, west: -180, north, east },
    ]
  }
  if (east > 180) {
    return [
      { south, west, north, east: 180 },
      { south, west: -180, north, east: east - 360 },
    ]
  }
  return [{ south, west, north, east }]
}

/** Whether the whole of the inner box lies in the outer one */
export function boxContains(outer: GeoBox, inner: GeoBox): boolean {
  return (
    outer.south <= inner.south && outer.west <= inner.west && outer.north >= inner.north && outer.east >= inner.east
  )
}
