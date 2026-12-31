/**
 * The box of latitude and longitude that real-world traffic is asked for around an airport.
 */

import { NM_TO_DEGREES } from '@/constants/realtraffic'

export interface TrafficBox {
  latMin: number
  latMax: number
  lonMin: number
  lonMax: number
}

/** Half the height and half the width of a box at a latitude, in degrees */
function halfSize(lat: number, radiusNm: number): { lat: number; lon: number } {
  const half = radiusNm * NM_TO_DEGREES
  // A degree of longitude gets shorter towards the poles
  return { lat: half, lon: half / Math.cos((lat * Math.PI) / 180) }
}

/**
 * The box that reaches `radiusNm` each way from a place.
 *
 * @param lat - Latitude of its middle in degrees
 * @param lon - Longitude of its middle in degrees
 * @param radiusNm - How far it reaches, in nautical miles
 */
export function trafficBox(lat: number, lon: number, radiusNm: number): TrafficBox {
  const half = halfSize(lat, radiusNm)
  return { latMin: lat - half.lat, latMax: lat + half.lat, lonMin: lon - half.lon, lonMax: lon + half.lon }
}

/** Whether a position lies in the box around `middle`, also across the 180° meridian */
export function isInTrafficBox(
  position: { latitude: number; longitude: number },
  middle: { lat: number; lon: number },
  radiusNm: number,
): boolean {
  const half = halfSize(middle.lat, radiusNm)
  const east = ((position.longitude - middle.lon + 540) % 360) - 180
  return Math.abs(position.latitude - middle.lat) <= half.lat && Math.abs(east) <= half.lon
}
