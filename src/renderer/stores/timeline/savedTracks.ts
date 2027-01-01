/**
 * What a file has of an aircraft ADS-B has samples of: the samples as an instant replay holds them, how far live's display
 * time lay behind now (`displayLagLog.ts`) and which aircraft of the callsign it drew (`drawnTrackLog.ts`), all of them
 * from the start of the file on.
 *
 * The module imports no store.
 */
import { displayLagAt } from '@/stores/displayOffsets'
import { samplesFrom, stretchesOf } from '@/stores/recordedObservations'
import type { AircraftTimeline, DrawnPoint, LagPoint } from '@/types/aircraft-timeline'

/** What live wrote down of an aircraft ADS-B has samples of. */
export interface SavedTracks {
  lagTrack: LagPoint[]
  drawnTrack: DrawnPoint[]
}

type Recording = Pick<AircraftTimeline, 'observations'> & Partial<SavedTracks>

const isFinitePoint = (point: unknown): point is { at: number } =>
  typeof point === 'object' && point !== null && Number.isFinite((point as { at?: unknown }).at)

/** Two points of a lag can share a time, where one presence ends and the next starts. */
function isLagTrack(track: unknown): track is LagPoint[] {
  if (!Array.isArray(track) || track.length === 0) return false
  return track.every(
    (point, i) =>
      isFinitePoint(point) &&
      Number.isFinite((point as Partial<LagPoint>).lagMs) &&
      (i === 0 || point.at >= track[i - 1].at),
  )
}

const DRAWN_VALUES: readonly unknown[] = ['adsb', 'other', 'undrawn', null] satisfies DrawnPoint['source'][]

function isDrawnTrack(track: unknown): track is DrawnPoint[] {
  if (!Array.isArray(track) || track.length === 0) return false
  return track.every(
    (point, i) =>
      isFinitePoint(point) &&
      DRAWN_VALUES.includes((point as Partial<DrawnPoint>).source) &&
      (i === 0 || point.at > track[i - 1].at),
  )
}

/**
 * The tracks of a file's aircraft, which can be damaged, or null when it has none that can be read: it is played without
 * them then.
 */
export function tracksOfFile(saved: {
  callsign: string
  lagTrack?: unknown
  drawnTrack?: unknown
}): SavedTracks | null {
  const { callsign, lagTrack, drawnTrack } = saved
  if (lagTrack === undefined && drawnTrack === undefined) return null
  if (isLagTrack(lagTrack) && isDrawnTrack(drawnTrack)) return { lagTrack, drawnTrack }
  console.warn(`[Replay] ${callsign} is played without what live wrote down of it: that is damaged in the file`)
  return null
}

/** A lag track from a time on (ms), which it has a point at unless it starts later. */
function lagFrom(track: LagPoint[], startAt: number): LagPoint[] {
  if (startAt <= track[0].at) return track
  return [{ at: startAt, lagMs: displayLagAt(track, startAt) }, ...track.filter(({ at }) => at > startAt)]
}

/** A drawn track from a time on (ms), which it has a point at unless it starts later. */
function drawnFrom(track: DrawnPoint[], startAt: number): DrawnPoint[] {
  const holding = track.findLast(({ at }) => at <= startAt)
  if (!holding) return track
  return [{ at: startAt, source: holding.source }, ...track.filter(({ at }) => at > startAt)]
}

/**
 * Args:
 *   timeline: A recorded timeline, or one of an open file.
 *   startAt: When the file starts (ms), a frame's now.
 *
 * Returns:
 *   What the file has of it. Without tracks the samples alone (`samplesFrom`). With them both tracks from the start on, and
 *   every sample of the presences since, as it is: whether an aircraft stands can hang on any earlier one of its presence.
 *   The last presence stays also when it ended before.
 */
export function recordingFrom({ observations, lagTrack, drawnTrack }: AircraftTimeline, startAt: number): Recording {
  if (!lagTrack || !drawnTrack) return { observations: samplesFrom(observations, startAt) }
  const tracks = { lagTrack: lagFrom(lagTrack, startAt), drawnTrack: drawnFrom(drawnTrack, startAt) }
  if (startAt < drawnTrack[0].at) return { observations, ...tracks }
  const ends = tracks.drawnTrack.filter(({ at, source }) => at > startAt && source === null).length
  const presences = ends + (tracks.drawnTrack.at(-1)?.source === null ? 0 : 1)
  return { observations: stretchesOf(observations).slice(-Math.max(1, presences)).flat(), ...tracks }
}

/** The times of this PC's clock a list with tracks is played over (ms): those live drew it at. */
export function playedRange({ lagTrack, drawnTrack }: SavedTracks): { start: number; end: number } {
  const start = Math.min(lagTrack[0].at, drawnTrack[0].at)
  return { start, end: Math.max(lagTrack[lagTrack.length - 1].at, drawnTrack[drawnTrack.length - 1].at) }
}
