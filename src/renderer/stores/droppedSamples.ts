/**
 * What left the live timelines, kept for the files saved later and for an instant replay: what the live limits prune,
 * what a source drop strips, and every aircraft that is removed. A replay export, a diagnostic package and a buffer
 * replay show each aircraft's track from it over the whole replay buffer. No live frame reads it.
 *
 * The module imports no store, so the caller says which limit applies (`KeptLimit`), or null to leave everything as it
 * is, which holds outside live playback.
 */
import { joinedMetadata } from '@/stores/timeline/sourceMetadata'
import type { AircraftDataSource, AircraftObservation, AircraftTimeline } from '@/types/aircraft-timeline'
import { clearLags, type FrameSpan, moveLoggedDisplayTimes, trimLags } from './displayLagLog'
import { clearDrawnTracks, drawnTrackOf, trimDrawnTracks } from './drawnTrackLog'
import { inStretchOrder, stretchesOf } from './recordedObservations'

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
 * Of the samples past the limit, the ones to keep: the newest two of one stretch. Where ADS-B has samples of the aircraft,
 * the newest two of each source in that stretch, since each of its two aircraft can be drawn as the time kept begins.
 */
function oldToKeep(observations: AircraftObservation[], newestOld: number): AircraftObservation[] {
  const goneIndex = observations.findLastIndex(({ sourceEnd }, i) => i < newestOld && sourceEnd?.gone === true)
  const old = observations.slice(goneIndex + 1, newestOld + 1)
  if (!observations.some(({ source }) => source === 'adsb')) return old.slice(-2)
  const counts = new Map<AircraftDataSource, number>()
  const isOfNewestTwo = ({ source }: AircraftObservation) => {
    const count = (counts.get(source) ?? 0) + 1
    counts.set(source, count)
    return count <= 2
  }
  return old.toReversed().filter(isOfNewestTwo).reverse()
}

/**
 * Takes the samples past the limit from the front of an aircraft's but for the newest of them (`oldToKeep`): they say
 * where the aircraft was as the time kept begins, and that it had more than one report (`isLoneMovingReport`). An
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
  const left = oldToKeep(observations, newestOld)
  if (left.length > newestOld) return
  observations.splice(0, newestOld + 1, ...left)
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
  const observations = stretchesOf(aircraft.observations).flatMap(inStretchOrder)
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

/** A copy of a sample with its observed time, and the end of its run on that clock, moved. Its receipt stays. */
function movedBy(obs: AircraftObservation, stepMs: number): AircraftObservation {
  const moved = { ...obs, observedAt: obs.observedAt + stepMs }
  if (!obs.sourceEnd) return moved
  return { ...moved, sourceEnd: { ...obs.sourceEnd, at: obs.sourceEnd.at + stepMs } }
}

/**
 * The samples of a live timeline as a recording has them: a report from before a step of the host's clock is moved with
 * the samples around it (`moveRecordOnSteppedClock`), in a copy.
 */
export function asRecorded(samples: AircraftObservation[]): AircraftObservation[] {
  return samples.map((obs) => {
    const stepMs = stepsOfReports.get(obs)
    return stepMs === undefined ? obs : movedBy(obs, stepMs)
  })
}

/** The frames in which live drew a callsign's ADS-B aircraft, by what it wrote down. */
function adsbFrames(callsign: string): FrameSpan[] {
  const track = drawnTrackOf(callsign)
  return track.flatMap(({ at, source }, i) =>
    source === 'adsb' ? [{ from: at, until: track[i + 1]?.at ?? Number.POSITIVE_INFINITY }] : [],
  )
}

/**
 * Moves all that is recorded of an aircraft up to now onto the clock its live vNAS samples were moved to, as the host's
 * clock was set back: every kept sample but those of ADS-B, whatever its source, and each display time live drew with but
 * those of its ADS-B aircraft, which are on the feed's clock. So the samples of each of the two aircraft stay in the order
 * they were flown, and each frame still names the same place. Between the two the order by observed time can change, so the
 * sample a presence ended with is kept last in it by its mark (`inStretchOrder`). The samples moved are copies, since other
 * lists can hold them too.
 *
 * Args:
 *   callsign: The aircraft.
 *   live: The samples of its live timeline. Its other sources' reports keep their times there (`asRecorded`).
 *   stepMs: By how much the observed time of its live vNAS samples was moved.
 */
export function moveRecordOnSteppedClock(callsign: string, live: AircraftObservation[], stepMs: number): void {
  moveLoggedDisplayTimes(callsign, stepMs, adsbFrames(callsign))
  for (const obs of live) {
    if (obs.source !== 'vnas' && obs.source !== 'adsb') stepsOfReports.set(obs, (stepsOfReports.get(obs) ?? 0) + stepMs)
  }
  const kept = dropped.get(callsign)
  if (!kept) return
  const moved = (obs: AircraftObservation) => (obs.source === 'adsb' ? obs : movedBy(obs, stepMs))
  dropped.set(callsign, { ...kept, observations: kept.observations.map(moved) })
  revision++
}

/** Applies a limit to every aircraft, and to what live wrote down of its lag and of which aircraft it drew. */
export function trimDropped(limit: KeptLimit): void {
  for (const [callsign, aircraft] of dropped) trimAircraft(callsign, aircraft, limit)
  trimLags(limit)
  trimDrawnTracks(limit)
}

export function clearDropped(): void {
  dropped.clear()
  clearLags()
  clearDrawnTracks()
  revision++
}
