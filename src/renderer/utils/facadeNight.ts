/**
 * The facade shader's night curve, for the lights that come on with the windows of the OSM buildings.
 */

import { FACADE_NIGHT_END_SIN, FACADE_NIGHT_START_SIN } from '@/constants'

/** 0 at or below `from`, 1 at or above `to`, smooth in between. */
function smoothstep(from: number, to: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/**
 * The facade shader's night curve: 0 by day, rising to 1 where the sun drops below the night start.
 *
 * Mirrors `facadeNight` in `facadeShader.ts`, with the edges reversed because the `smoothstep` here
 * takes the lower edge first while the GLSL one takes the higher first.
 *
 * @param sunElevationDeg - Sun elevation in degrees
 * @returns 0 by day, 1 at full night, smooth in between
 */
export function facadeNightAt(sunElevationDeg: number): number {
  const sunUp = Math.sin((sunElevationDeg * Math.PI) / 180)
  return 1 - smoothstep(FACADE_NIGHT_END_SIN, FACADE_NIGHT_START_SIN, sunUp)
}
