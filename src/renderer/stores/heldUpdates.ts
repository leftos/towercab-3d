/**
 * The live updates that arrive while a buffer replay is watched, held until playback is back in live: a replay frame
 * draws from the timeline store, so its timelines stay as they are until then.
 *
 * The module imports no store.
 */
import { MAX_OBSERVATION_AGE_MS } from '@/constants/aircraft-timeline'
import type { AircraftMetadata, AircraftObservation } from '@/types/aircraft-timeline'

/** One live update, as `addObservationBatch` takes it. */
export interface HeldUpdate {
  callsign: string
  observation: AircraftObservation
  metadata: AircraftMetadata
}

/** Each aircraft's held updates, in the order received */
const held = new Map<string, HeldUpdate[]>()

/**
 * Whether an aircraft's first held update is past the timeline's age limit, `newest` having just been added. The count
 * limit is left to admission, which skips repeated deliveries of a sample before counting.
 */
function isFirstTooOld(updates: HeldUpdate[], newest: HeldUpdate): boolean {
  // Two stay whatever their age, as in a timeline: a parked aircraft is silent for minutes
  const ageMs = newest.observation.receivedAt - updates[0].observation.receivedAt
  return updates.length > 2 && ageMs > MAX_OBSERVATION_AGE_MS
}

/**
 * Holds live updates, keeping each aircraft's within the timeline's age limit.
 *
 * Args:
 *   batch: The updates, in the order received.
 */
export function holdUpdates(batch: HeldUpdate[]): void {
  for (const update of batch) {
    const updates = held.get(update.callsign) ?? []
    updates.push(update)
    while (isFirstTooOld(updates, update)) updates.shift()
    held.set(update.callsign, updates)
  }
}

/**
 * Returns:
 *   Every held update as one batch, each aircraft's in the order received. None is held afterwards.
 */
export function takeHeldUpdates(): HeldUpdate[] {
  const batch = [...held.values()].flat()
  held.clear()
  return batch
}

export function forgetHeldUpdates(callsign: string): void {
  held.delete(callsign)
}

export function clearHeldUpdates(): void {
  held.clear()
}
