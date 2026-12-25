/**
 * An inset's share of the main viewport: measured from the drawn sizes of the
 * inset's container and the main viewport's, and carried to the inset by the
 * iframe URL and by the parent's `set-area-share` message. Kept free of React
 * and the DOM so it can be unit tested.
 */

/** A drawn size in CSS pixels */
export interface AreaSize {
  width: number
  height: number
}

/** A usable area share: a finite number above 0, else null */
function usableAreaShare(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

/** Drawn area of a size, or null when either side is not a finite number above 0 */
function drawnArea({ width, height }: AreaSize): number | null {
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) return null
  const area = width * height
  return Number.isFinite(area) ? area : null
}

/**
 * An inset's area as a fraction of the main viewport's, from their drawn sizes.
 *
 * @param inset - The inset container's drawn size in CSS pixels
 * @param main - The main viewport's drawn size in CSS pixels
 * @returns The share, at most 1; or null when either size has no positive finite area
 */
export function insetAreaShare(inset: AreaSize, main: AreaSize): number | null {
  const insetArea = drawnArea(inset)
  const mainArea = drawnArea(main)
  if (insetArea === null || mainArea === null) return null
  return Math.min(insetArea / mainArea, 1)
}

/**
 * The area share a `set-area-share` message payload carries: a finite number above 0, else null.
 *
 * @param payload - The message payload as received
 * @returns The share, or null when the payload has no usable one
 */
export function readAreaShare(payload: unknown): number | null {
  if (typeof payload !== 'object' || payload === null || !('areaShare' in payload)) return null
  return usableAreaShare((payload as { areaShare: unknown }).areaShare)
}

/**
 * The area share an inset URL's `areaShare` parameter carries: a finite number above 0, else null.
 *
 * @param value - The parameter's value, or null when it is absent
 * @returns The share, or null when the value is not a usable one
 */
export function readAreaShareParam(value: string | null): number | null {
  if (value === null || value.trim() === '') return null
  return usableAreaShare(Number(value))
}

/**
 * The URL of an inset's iframe: its viewport id, parent origin and first measured
 * area share (left out when null). Once built the URL is fixed for the life of the
 * component; a later share is sent by message and never changes it, since that
 * would reload the inset.
 *
 * @param previous - The URL already built for this inset, or null before the first measurement
 * @param base - The inset page URL
 * @param viewportId - The inset's viewport id
 * @param parentOrigin - Origin of the parent window for postMessage security
 * @param areaShare - The first measured share of the main viewport, or null
 * @returns The iframe URL
 */
export function insetIframeUrl(
  previous: string | null,
  base: string,
  viewportId: string,
  parentOrigin: string,
  areaShare: number | null,
): string {
  if (previous !== null) return previous
  const params = new URLSearchParams({ viewportId, parentOrigin })
  if (areaShare !== null) params.set('areaShare', String(areaShare))
  return `${base}?${params.toString()}`
}
