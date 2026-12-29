/**
 * What source drops took out of the live timelines, kept for a while for the files saved later and for an instant
 * replay: a replay export, a diagnostic package and a buffer replay show an aircraft's track up to the drop. No live
 * frame reads it.
 *
 * The module imports no store, so the caller says whether the limits apply: `trimAt` is the host's time (ms) the age
 * limit is counted from, or null to leave everything as it is, which holds outside live playback.
 */
import { MAX_OBSERVATION_AGE_MS, MAX_OBSERVATIONS_PER_AIRCRAFT } from '@/constants/aircraft-timeline'
import type { AircraftObservation, AircraftTimeline } from '@/types/aircraft-timeline'

/** The recorded samples of an aircraft's ended runs, and what a file needs of it once it is gone. */
export interface DroppedAircraft extends Pick<AircraftTimeline, 'metadata' | 'lastSource' | 'lastReceivedAt'> {
  /** By observed time, oldest first */
  observations: AircraftObservation[]
}

const dropped = new Map<string, DroppedAircraft>()
let revision = 0

/**
 * Returns:
 *   A number that is another one after each change of what is kept.
 */
export function droppedRevision(): number {
  return revision
}

/**
 * Keeps an aircraft's samples within the timeline's limits: MAX_OBSERVATION_AGE_MS, by receive time, and the newest
 * MAX_OBSERVATIONS_PER_AIRCRAFT. An aircraft without a sample left is forgotten.
 */
function trimAircraft(callsign: string, aircraft: DroppedAircraft, trimAt: number): void {
  const observations = aircraft.observations
    .filter((obs) => trimAt - obs.receivedAt <= MAX_OBSERVATION_AGE_MS)
    .slice(-MAX_OBSERVATIONS_PER_AIRCRAFT)
  if (observations.length === aircraft.observations.length && observations.length > 0) return
  if (observations.length === 0) dropped.delete(callsign)
  else dropped.set(callsign, { ...aircraft, observations })
  revision++
}

/**
 * Keeps what is known of an aircraft, in place of what was kept of it before.
 *
 * Args:
 *   callsign: The aircraft.
 *   aircraft: Its recorded samples, in any order, and its last known data.
 *   trimAt: When the limits apply, or null for no limit.
 */
export function keepDropped(callsign: string, aircraft: DroppedAircraft, trimAt: number | null): void {
  const observations = [...aircraft.observations].sort((a, b) => a.observedAt - b.observedAt)
  const sorted = { ...aircraft, observations }
  dropped.set(callsign, sorted)
  revision++
  if (trimAt !== null) trimAircraft(callsign, sorted, trimAt)
}

/**
 * Returns:
 *   What is kept of an aircraft, within the limits at `trimAt` unless it is null, or undefined when nothing is.
 */
export function droppedOf(callsign: string, trimAt: number | null): DroppedAircraft | undefined {
  const aircraft = dropped.get(callsign)
  if (aircraft && trimAt !== null) trimAircraft(callsign, aircraft, trimAt)
  return dropped.get(callsign)
}

/**
 * Returns:
 *   The callsigns something is kept of.
 */
export function droppedCallsigns(): string[] {
  return [...dropped.keys()]
}

/** Applies the limits at `trimAt` to every aircraft. */
export function trimDropped(trimAt: number): void {
  for (const [callsign, aircraft] of dropped) trimAircraft(callsign, aircraft, trimAt)
}

export function clearDropped(): void {
  dropped.clear()
  revision++
}
