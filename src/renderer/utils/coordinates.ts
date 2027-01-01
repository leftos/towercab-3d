// Unit conversions for distances and speeds

/**
 * Convert nautical miles to meters
 */
export function nmToMeters(nm: number): number {
  return nm * 1852
}

/**
 * Convert knots to meters per second
 */
export function knotsToMps(knots: number): number {
  return knots * 0.514444
}

/**
 * Convert meters per second to knots
 */
export function mpsToKnots(mps: number): number {
  return mps / 0.514444
}
