/**
 * What left the live timelines, kept for the files saved later and for an instant replay: what the live limits prune,
 * what a source drop strips, and every aircraft that is removed. A replay export, a diagnostic package and a buffer
 * replay show each aircraft's track from it over the whole replay buffer. No live frame reads it.
 *
 * The module imports no store, so the caller says which limit applies (`KeptLimit`), or null to leave everything as it
 * is, which holds outside live playback.
 */
import { joinedMetadata } from '@/stores/timeline/sourceMetadata'
import { withNotedTurnEnds } from '@/stores/timeline/sourceTurn'
import type { AircraftObservation, AircraftTimeline } from '@/types/aircraft-timeline'
import { clearLags, moveLoggedDisplayTimes, trimLags } from './displayLagLog'
import { byObservedAt, stretchesOf } from './recordedObservations'

/** How long samples are kept, by receive time. */
export interface KeptLimit {
  /** The host's time the age is counted from (ms) */
  at: number
  maxAgeMs: number
}

/** The latest data of an aircraft beside its samples, which a file needs of it once it is gone. */
export type LatestData = Pick<AircraftTimeline, 'metadata' | 'metadataBySource' | 'lastSource' | 'lastReceivedAt'>

/** What is kept of an aircraft. */
export interface DroppedAircraft extends LatestData {
  /**
   * One stretch the aircraft was there in after another (`stretchesOf`), each nearly by observed time, oldest first: a
   * late sample stands where it was added, so a reader sorts each
   */
  observations: AircraftObservation[]
  /** When the newest sample kept as a source drop took it was received (ms), or null when no drop took any */
  sourceDroppedAt: number | null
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

function isTooOld(receivedAt: number, limit: KeptLimit): boolean {
  return limit.at - receivedAt > limit.maxAgeMs
}

/** Whether an aircraft was removed longer ago than the limit: its last sample carries the end it was gone after. */
function isGoneTooLong({ observations }: DroppedAircraft, limit: KeptLimit): boolean {
  const last = observations[observations.length - 1]
  if (!last.sourceEnd?.gone) return false
  // The end is on the clock of the samples' observed time
  return isTooOld(last.receivedAt + (last.sourceEnd.at - last.observedAt), limit)
}

/**
 * Takes the samples past the limit from the front of an aircraft's, up to the newest two of them of one stretch: they
 * say where the aircraft was as the time kept begins, and that it had more than one report (`isLoneMovingReport`). An
 * aircraft gone longer than the limit is forgotten.
 */
function trimAircraft(callsign: string, aircraft: DroppedAircraft, limit: KeptLimit): void {
  const { observations } = aircraft
  if (isGoneTooLong(aircraft, limit)) {
    dropped.delete(callsign)
    revision++
    return
  }
  if (!isTooOld(observations[0].receivedAt, limit)) return
  let newestOld = 0
  while (newestOld + 1 < observations.length && isTooOld(observations[newestOld + 1].receivedAt, limit)) newestOld++
  const hadOneBefore = newestOld > 0 && !observations[newestOld - 1].sourceEnd?.gone
  const first = hadOneBefore ? newestOld - 1 : newestOld
  if (first === 0) return
  observations.splice(0, first)
  revision++
}

/**
 * Keeps what is known of an aircraft, in place of what was kept of it before.
 *
 * Args:
 *   callsign: The aircraft.
 *   aircraft: Its samples, at least one, stretch by stretch (`stretchesOf`), and its latest data.
 *   limit: The limit that applies, or null for none.
 */
export function keepDropped(callsign: string, aircraft: DroppedAircraft, limit: KeptLimit | null): void {
  const observations = stretchesOf(aircraft.observations).flatMap((stretch) => [...stretch].sort(byObservedAt))
  const sorted = { ...aircraft, observations }
  dropped.set(callsign, sorted)
  revision++
  if (limit) trimAircraft(callsign, sorted, limit)
}

/**
 * Adds samples pruned from a live timeline to what is kept of the aircraft, after those already kept.
 *
 * Args:
 *   callsign: The aircraft.
 *   samples: The samples, oldest first.
 *   latest: The aircraft's latest data, in place of that kept before (`joinedMetadata`).
 */
export function appendDropped(callsign: string, samples: AircraftObservation[], latest: LatestData): void {
  if (samples.length === 0) return
  const { lastSource, lastReceivedAt } = latest
  const kept = dropped.get(callsign)
  const metadata = joinedMetadata(kept, latest)
  const added = asRecorded(samples)
  if (kept) {
    for (const sample of added) kept.observations.push(sample)
    Object.assign(kept, { ...metadata, lastSource, lastReceivedAt })
  } else {
    const aircraft = { ...metadata, lastSource, lastReceivedAt, observations: added }
    dropped.set(callsign, { ...aircraft, sourceDroppedAt: null })
  }
  revision++
}

/**
 * Returns:
 *   What is kept of an aircraft, within the limit unless it is null, or undefined when nothing is.
 */
export function droppedOf(callsign: string, limit: KeptLimit | null): DroppedAircraft | undefined {
  const aircraft = dropped.get(callsign)
  if (aircraft && limit) trimAircraft(callsign, aircraft, limit)
  return dropped.get(callsign)
}

/**
 * Returns:
 *   The callsigns something is kept of.
 */
export function droppedCallsigns(): string[] {
  return [...dropped.keys()]
}

/** Whether a source drop took a sample of the aircraft received at most `maxAgeMs` before `now`. */
export function hadSourceDropWithin(callsign: string, now: number, maxAgeMs: number): boolean {
  const droppedAt = dropped.get(callsign)?.sourceDroppedAt ?? null
  return droppedAt !== null && now - droppedAt <= maxAgeMs
}

/** By how much the host's clock stepped since a report still in a live timeline came, which keeps its time there (ms) */
const stepsOfReports = new WeakMap<AircraftObservation, number>()

/** A copy of a sample with its observed time, and the end of its run, moved. */
function movedBy(obs: AircraftObservation, stepMs: number): AircraftObservation {
  const moved = { ...obs, observedAt: obs.observedAt + stepMs }
  if (!obs.sourceEnd) return moved
  const { at, over, removedAt } = obs.sourceEnd
  const sourceEnd = { ...obs.sourceEnd, at: at + stepMs }
  if (over !== undefined) sourceEnd.over = over + stepMs
  if (removedAt !== undefined) sourceEnd.removedAt = removedAt + stepMs
  return { ...moved, sourceEnd }
}

/**
 * The samples of a live timeline as a recording has them: a report from before a step of the host's clock is moved with
 * the samples around it (`moveRecordOnSteppedClock`), in a copy, and the end of each turn of ADS-B's is marked
 * (`withNotedTurnEnds`).
 */
export function asRecorded(samples: AircraftObservation[]): AircraftObservation[] {
  return withNotedTurnEnds(samples).map((obs, i) => {
    const stepMs = stepsOfReports.get(samples[i])
    return stepMs === undefined ? obs : movedBy(obs, stepMs)
  })
}

/**
 * Moves all that is recorded of an aircraft up to now onto the clock its live vNAS samples were moved to, as the host's
 * clock was set back: every kept sample, whatever its source, and each display time live drew with. So the samples stay
 * in the order they were flown, none among those of a later run, and each frame still names the same place. The samples
 * moved are copies, since other lists can hold them too.
 *
 * Args:
 *   callsign: The aircraft.
 *   live: The samples of its live timeline. Its other sources' reports keep their times there (`asRecorded`).
 *   stepMs: By how much the observed time of its live vNAS samples was moved.
 */
export function moveRecordOnSteppedClock(callsign: string, live: AircraftObservation[], stepMs: number): void {
  moveLoggedDisplayTimes(callsign, stepMs)
  for (const obs of live) {
    if (obs.source !== 'vnas') stepsOfReports.set(obs, (stepsOfReports.get(obs) ?? 0) + stepMs)
  }
  const kept = dropped.get(callsign)
  if (!kept) return
  dropped.set(callsign, { ...kept, observations: kept.observations.map((obs) => movedBy(obs, stepMs)) })
  revision++
}

/** Applies a limit to every aircraft, and to what live wrote down of its lag. */
export function trimDropped(limit: KeptLimit): void {
  for (const [callsign, aircraft] of dropped) trimAircraft(callsign, aircraft, limit)
  trimLags(limit)
}

export function clearDropped(): void {
  dropped.clear()
  clearLags()
  revision++
}
