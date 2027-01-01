/**
 * What lying snow looks like by its depth, read by the weather stage's snow (`hooks/useSnowCover.ts`) and by the shader
 * of the control tower (`utils/sceneryLight.ts`).
 */

/** Level snow by day, as a screen colour */
export const SNOW_WHITE: readonly [number, number, number] = [0.875, 0.885, 0.9]

/** Up part of the normal between which a face goes from bare to covered, under a thin cover */
export const SNOW_SLOPE: readonly [number, number] = [0.45, 0.75]

/** Millimetres over which the cover of open ground closes */
const CLOSING_MM = 14
/** Depths in millimetres between which snow goes from a thin cover to one that hides what lies under it */
const THIN_MM = 30
const DEEP_MM = 200

/** How a cover of some depth looks */
export interface SnowLook {
  /** Share of the imagery's light and dark that shows through a closed cover */
  keep: number
  /** Strength of the slow change of tone, as a share of the white */
  drift: number
  /** How much steeper than under a thin cover the ground may be, in the up part of its normal */
  steeper: number
}

const THIN: SnowLook = { keep: 0.22, drift: 0.07, steeper: 0 }
const DEEP: SnowLook = { keep: 0.06, drift: 0.16, steeper: 0.15 }

/**
 * The share of open, level ground that snow covers.
 *
 * @param depthMm - Snow depth in millimetres
 * @returns 0 without snow, near 1 from about 30 mm on
 */
export function snowShare(depthMm: number): number {
  return Math.tanh(depthMm / CLOSING_MM)
}

/**
 * How a cover looks: the same up to 30 mm, then changing by the ratio of the depths until 200 mm.
 *
 * @param depthMm - Snow depth in millimetres
 */
export function snowLook(depthMm: number): SnowLook {
  const deep = Math.log(Math.min(Math.max(depthMm, THIN_MM), DEEP_MM) / THIN_MM) / Math.log(DEEP_MM / THIN_MM)
  const between = (thin: number, end: number) => thin + (end - thin) * deep
  return {
    keep: between(THIN.keep, DEEP.keep),
    drift: between(THIN.drift, DEEP.drift),
    steeper: between(THIN.steeper, DEEP.steeper),
  }
}
