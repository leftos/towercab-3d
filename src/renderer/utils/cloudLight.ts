/**
 * The colours the sun and the sky give the clouds, by the sun's height.
 *
 * `useCesiumWeatherStages` hands them to the cloud pass each frame; the shader dims them toward night.
 */

import { CLOUD_LIGHT_COLORS } from '@/constants/weather'

/** A colour laid out as a shader's vec3 takes it: x is red, y green and z blue */
interface ColorTarget {
  x: number
  y: number
  z: number
}

/** Colour of the clouds' sunlit side, and of the side only the sky lights */
export interface CloudLight {
  sun: ColorTarget
  sky: ColorTarget
}

function mixInto(target: ColorTarget, from: readonly number[], to: readonly number[], share: number): void {
  target.x = from[0] + share * (to[0] - from[0])
  target.y = from[1] + share * (to[1] - from[1])
  target.z = from[2] + share * (to[2] - from[2])
}

/**
 * Colours of the clouds' light at a sun elevation, linear between the rows of `CLOUD_LIGHT_COLORS` and held beyond
 * its ends.
 *
 * @param elevationDeg - Sun elevation in degrees
 * @param target - Written to, so a caller that asks every frame makes no objects
 * @returns `target`
 */
export function cloudLightAt<T extends CloudLight>(elevationDeg: number, target: T): T {
  const rows = CLOUD_LIGHT_COLORS
  const above = rows.findIndex(([rowDeg]) => rowDeg > elevationDeg)
  const to = above < 0 ? rows.length - 1 : above
  const from = above < 0 ? to : Math.max(above - 1, 0)
  const spanDeg = rows[to][0] - rows[from][0]
  const share = spanDeg > 0 ? (elevationDeg - rows[from][0]) / spanDeg : 0
  mixInto(target.sun, rows[from][1], rows[to][1], share)
  mixInto(target.sky, rows[from][2], rows[to][2], share)
  return target
}
