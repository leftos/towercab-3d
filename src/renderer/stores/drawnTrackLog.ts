/**
 * Which of two aircraft of one callsign live drew when, the ADS-B one or that of the other sources, written down as it is
 * drawn, so that a recording shows the one live showed. Kept only for a callsign that has or had ADS-B samples. No live
 * frame reads it.
 *
 * The module imports no store.
 */
import type { AircraftTimeline, DrawnPoint } from '@/types/aircraft-timeline'
import type { KeptLimit } from './droppedSamples'

/**
 * The points of each callsign: strictly increasing times, each of another aircraft than the point before it, but for ends of
 * presences, which may stand side by side. There is one end for each time the callsign was removed, so that the presences
 * are those of the recorded list, and the last point is an end exactly while the callsign is gone.
 */
const tracks = new Map<string, DrawnPoint[]>()
let revision = 0

/**
 * Returns:
 *   A number that is another one after each change of what is written down.
 */
export function drawnTracksRevision(): number {
  return revision
}

/** Whether anything is written down of a callsign. */
export function hasDrawnTrack(callsign: string): boolean {
  return tracks.has(callsign)
}

/** Whether it is written down which aircraft live draws a timeline as: one of a callsign that has ADS-B samples, or had some. */
export function isTrackedLive(timeline: Pick<AircraftTimeline, 'callsign' | 'metadataBySource'>): boolean {
  return hasDrawnTrack(timeline.callsign) || timeline.metadataBySource !== undefined
}

/** The callsigns something is written down of. */
export function drawnTrackCallsigns(): Iterable<string> {
  return tracks.keys()
}

/**
 * Takes out the points at or after `now`, as the clock was set back to it.
 *
 * Returns:
 *   How many of them were ends of a presence.
 */
function takeOutFrom(track: DrawnPoint[], now: number): number {
  let ends = 0
  while (track.length > 0 && track[track.length - 1].at >= now) if (track.pop()?.source === null) ends++
  return ends
}

/** Adds ends of presences just before `now`, in their order and each at a time of its own. */
function addEndsBefore(track: DrawnPoint[], ends: number, now: number): void {
  const before = track.at(-1)?.at ?? Number.NEGATIVE_INFINITY
  const stepMs = Math.min(1, (now - before) / (ends + 1))
  for (let left = ends; left > 0; left--) track.push({ at: now - left * stepMs, source: null })
}

/**
 * Writes down which aircraft of a callsign live draws from `now` on. Only a change makes a point. A time not after the
 * last point takes out the points at or after it: this PC's clock was set back, and the later pass counts. Each end of a
 * presence among them then stands just before `now`, since the recorded list has every one of these presences. An end is
 * added where the callsign was there, also right after another end. A frame that finds it still gone adds none, but puts back
 * every end it takes out, the last of them at `now`.
 *
 * Args:
 *   callsign: The callsign.
 *   now: The time of the frame or of the change of the timelines (ms, on this PC's clock).
 *   source: Whose samples the aircraft is drawn from, `undrawn` while it is left out, or null once it is not there.
 */
export function noteDrawn(callsign: string, now: number, source: DrawnPoint['source']): void {
  const track = tracks.get(callsign)
  if (!track) {
    if (source === null) return
    tracks.set(callsign, [{ at: now, source }])
    revision++
    return
  }
  const last = track.at(-1)
  if (last && last.at < now && last.source === source) return
  const taken = takeOutFrom(track, now)
  // Of a callsign still gone, the last end taken out is the one written at `now`
  const ends = source === null && last?.source === null ? taken - 1 : taken
  addEndsBefore(track, ends, now)
  if (source === null || ends > 0 || track.at(-1)?.source !== source) track.push({ at: now, source })
  revision++
}

/**
 * Returns:
 *   The points written down of a callsign by time, copied; none when it had no ADS-B samples.
 */
export function drawnTrackOf(callsign: string): DrawnPoint[] {
  return (tracks.get(callsign) ?? []).map((point) => ({ ...point }))
}

/** Takes the points past the limit out, up to the one that still holds then, and forgets a callsign gone since before it. */
export function trimDrawnTracks(limit: KeptLimit): void {
  const isTooOld = ({ at }: DrawnPoint) => limit.at - at > limit.maxAgeMs
  for (const [callsign, track] of tracks) {
    const holding = track.findLastIndex(isTooOld)
    if (holding > 0) track.splice(0, holding)
    if (holding >= 0 && track.length === 1 && track[0].source === null) tracks.delete(callsign)
  }
}

export function clearDrawnTracks(): void {
  tracks.clear()
  revision++
}
