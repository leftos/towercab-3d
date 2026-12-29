/**
 * What source drops took out of the live timelines, kept for a while for the files saved later: a replay export and a
 * diagnostic package show an aircraft's track up to the drop. No live frame reads it.
 *
 * The module imports no store.
 */
import { MAX_OBSERVATION_AGE_MS, MAX_OBSERVATIONS_PER_AIRCRAFT } from '@/constants/aircraft-timeline'
import type { AircraftObservation, AircraftTimeline } from '@/types/aircraft-timeline'

/** The recorded samples of an aircraft's ended runs, and what a file needs of it once it is gone. */
export interface DroppedAircraft extends Pick<AircraftTimeline, 'metadata' | 'lastSource' | 'lastReceivedAt'> {
  /** By observed time, oldest first */
  observations: AircraftObservation[]
}

const dropped = new Map<string, DroppedAircraft>()

/**
 * Keeps an aircraft's samples within the timeline's limits: MAX_OBSERVATION_AGE_MS, by receive time, and the newest
 * MAX_OBSERVATIONS_PER_AIRCRAFT. An aircraft without a sample left is forgotten.
 */
function trimAircraft(callsign: string, aircraft: DroppedAircraft, now: number): void {
  const observations = aircraft.observations
    .filter((obs) => now - obs.receivedAt <= MAX_OBSERVATION_AGE_MS)
    .slice(-MAX_OBSERVATIONS_PER_AIRCRAFT)
  if (observations.length === 0) dropped.delete(callsign)
  else if (observations.length !== aircraft.observations.length) dropped.set(callsign, { ...aircraft, observations })
}

/**
 * Keeps what is known of an aircraft, in place of what was kept of it before.
 *
 * Args:
 *   callsign: The aircraft.
 *   aircraft: Its recorded samples, in any order, and its last known data.
 *   now: The host's time (ms), which the age limit is counted from.
 */
export function keepDropped(callsign: string, aircraft: DroppedAircraft, now: number): void {
  const observations = [...aircraft.observations].sort((a, b) => a.observedAt - b.observedAt)
  const sorted = { ...aircraft, observations }
  dropped.set(callsign, sorted)
  trimAircraft(callsign, sorted, now)
}

/**
 * Returns:
 *   What is kept of an aircraft within the limits at `now`, or undefined when nothing is.
 */
export function droppedOf(callsign: string, now: number): DroppedAircraft | undefined {
  const aircraft = dropped.get(callsign)
  if (aircraft) trimAircraft(callsign, aircraft, now)
  return dropped.get(callsign)
}

/**
 * Returns:
 *   The callsigns something is kept of within the limits at `now`.
 */
export function droppedCallsigns(now: number): string[] {
  trimDropped(now)
  return [...dropped.keys()]
}

/** Applies the limits at `now` to every aircraft. */
export function trimDropped(now: number): void {
  for (const [callsign, aircraft] of dropped) trimAircraft(callsign, aircraft, now)
}

export function clearDropped(): void {
  dropped.clear()
}
