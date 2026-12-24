import type { DrawnFog } from '@/types'

/** Reads the fog this window's weather stage draws at this moment, or null when it draws none. */
type DrawnFogSource = () => DrawnFog | null

let source: DrawnFogSource | null = null

/**
 * Registers the source that reports the fog the weather stage draws now.
 *
 * A window has one Cesium viewer, so there is one source at a time: a later
 * registration replaces the earlier one, and the earlier registration's
 * release no longer clears it.
 *
 * Args:
 *   next: Returns the fog drawn now, or null when no fog is drawn.
 *
 * Returns:
 *   A release function that clears the source only while `next` is still the
 *   registered one.
 */
export function setDrawnFogSource(next: DrawnFogSource): () => void {
  source = next
  return () => {
    if (source === next) source = null
  }
}

/**
 * Reads the fog the weather stage draws at this moment.
 *
 * Returns:
 *   The registered source's value now, or null when no source is registered.
 */
export function drawnFog(): DrawnFog | null {
  return source ? source() : null
}
