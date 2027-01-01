import { METERS_TO_FEET } from '@/constants'

/**
 * The height above ground shown for the top-down view.
 *
 * @param altitudeMeters - Top-down camera height above ground, in metres
 * @returns The height with thousands separators and its unit
 */
export function formatTopdownHeight(altitudeMeters: number): string {
  return `${Math.round(altitudeMeters * METERS_TO_FEET).toLocaleString()} ft`
}
