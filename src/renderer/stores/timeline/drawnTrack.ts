/**
 * What an instant replay and a file read of the aircraft live drew under a callsign with ADS-B samples
 * (`drawnTrackLog.ts`): which one, in which of its presences, and when none.
 */
import { playedStretches, type Stretch } from '@/stores/recordedObservations'
import type { AircraftTimeline, DrawnAircraft, DrawnPoint } from '@/types/aircraft-timeline'

/** What live had of a callsign at a frame. */
export interface TrackedFrame {
  /** Whether live drew it */
  isDrawn: boolean
  /** The aircraft drawn, or where none was the one drawn last before, else first after; null when none ever was */
  source: DrawnAircraft | null
  /** The samples of that presence */
  stretch: Stretch
}

/** Whether a point is the end of a presence. */
const isEnd = ({ source }: DrawnPoint) => source === null

/** Whether live drew an aircraft from a point on. */
const isDrawnPoint = (point: DrawnPoint): point is DrawnPoint & { source: DrawnAircraft } =>
  point.source === 'adsb' || point.source === 'other'

/** The presence of a list that no longer has a sample of it: nothing is drawn. */
const LOST: Stretch = { samples: [], startAt: Number.NEGATIVE_INFINITY, drawnFrom: Number.POSITIVE_INFINITY }

/**
 * What live had of a timeline's callsign at `now`, or null when nothing is written down of that: it has no track, or
 * `now` is before its first point. The presences of the track, by their ends, and the stretches of the list are counted from
 * the last, since the oldest of either can have been trimmed.
 */
export function trackedFrame({ drawnTrack, observations }: AircraftTimeline, now: number): TrackedFrame | null {
  if (!drawnTrack) return null
  let index = drawnTrack.length - 1
  // The last presence of the list has no end while the callsign is there
  let laterPresences = drawnTrack[index].source === null ? -1 : 0
  for (; index >= 0 && drawnTrack[index].at > now; index--) if (isEnd(drawnTrack[index])) laterPresences++
  if (index < 0) return null
  const point = drawnTrack[index]
  if (isEnd(point)) laterPresences++
  const stretch = playedStretches(observations).at(-1 - laterPresences) ?? LOST
  if (isDrawnPoint(point)) return { isDrawn: true, source: point.source, stretch }
  const nearest = drawnTrack.slice(0, index).findLast(isDrawnPoint) ?? drawnTrack.slice(index).find(isDrawnPoint)
  return { isDrawn: false, source: nearest?.source ?? null, stretch }
}
