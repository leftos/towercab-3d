/**
 * Subscribers notified whenever aircraft are removed from the timeline (via
 * explicit removal or stale-prune). Used by upstream sources like vnasStore to
 * clean their per-aircraft state Maps so they don't leak across the session.
 *
 * The module imports nothing, so a store can register while the stores, which
 * import each other in a circle, are still loading.
 */
type AircraftRemovalListener = (callsigns: string[]) => void
const aircraftRemovalListeners = new Set<AircraftRemovalListener>()

export function addAircraftRemovalListener(listener: AircraftRemovalListener): () => void {
  aircraftRemovalListeners.add(listener)
  return () => aircraftRemovalListeners.delete(listener)
}

export function notifyAircraftRemoved(callsigns: string[]): void {
  if (callsigns.length === 0) return
  for (const listener of aircraftRemovalListeners) {
    try {
      listener(callsigns)
    } catch (error) {
      console.error('[Timeline] Aircraft removal listener threw:', error)
    }
  }
}
