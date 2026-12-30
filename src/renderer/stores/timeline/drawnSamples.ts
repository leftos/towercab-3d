/**
 * Which of an aircraft's samples a frame draws from, given the sources it has and the playback mode.
 */
import { VNAS_PREFERENCE_THRESHOLD_MS } from '@/constants'
import { stretchAt, withoutLateReports } from '@/stores/recordedObservations'
import { useReplayStore } from '@/stores/replayStore'
import type { AircraftObservation, AircraftTimeline, DropHold, DynamicDelayState } from '@/types/aircraft-timeline'

export function isLivePlayback(): boolean {
  return useReplayStore.getState().playbackMode === 'live'
}

/**
 * Filter observations to prefer vNAS when recent.
 * This is the same logic used in interpolateTimeline for consistency.
 *
 * Requires at least two vNAS samples before excluding VATSIM. With a single
 * vNAS observation we have no movement to interpolate against — `findBracketingObservations`
 * would return [obs, null] and extrapolate from a stationary point, freezing the
 * aircraft until the second vNAS observation arrives. Mixing in VATSIM until then
 * gives us a valid bracketing pair and continuous motion.
 *
 * A mixed list leaves out every other source's late report (`withoutLateReports`), so display time never moves back on
 * one. A report received before vNAS started for the aircraft is drawn.
 */
export function filterObservationsForSource(observations: AircraftObservation[], now: number): AircraftObservation[] {
  const vnasOnly = vnasSamplesOf(observations)
  if (vnasOnly.length === 0) return observations
  return isVnasPreferred(vnasOnly, now) ? vnasOnly : withoutLateReports(observations)
}

function vnasSamplesOf(observations: AircraftObservation[]): AircraftObservation[] {
  return observations.filter((o) => o.source === 'vnas')
}

/** Whether vNAS samples are enough, and recent enough at `now`, to draw from them alone. */
function isVnasPreferred(vnasOnly: AircraftObservation[], now: number): boolean {
  return vnasOnly.length >= 2 && now - vnasOnly[vnasOnly.length - 1].receivedAt < VNAS_PREFERENCE_THRESHOLD_MS
}

type PerList<T> = WeakMap<AircraftObservation[], T>
const playedVnasSamples: PerList<AircraftObservation[]> = new WeakMap()
const playedWithoutLate: PerList<AircraftObservation[]> = new WeakMap()
export const playedAnchors: PerList<AircraftObservation> = new WeakMap()

/** What `make` gives for a list that no longer changes, worked out once for it. */
export function oncePerList<T>(
  cache: PerList<T>,
  list: AircraftObservation[],
  make: (list: AircraftObservation[]) => T,
): T {
  const known = cache.get(list)
  if (known !== undefined) return known
  const made = make(list)
  cache.set(list, made)
  return made
}

/** `filterObservationsForSource` for a list played outside live, long but unchanged from frame to frame. */
function filterPlayedList(observations: AircraftObservation[], now: number): AircraftObservation[] {
  const vnasOnly = oncePerList(playedVnasSamples, observations, vnasSamplesOf)
  if (vnasOnly.length === 0) return observations
  return isVnasPreferred(vnasOnly, now) ? vnasOnly : oncePerList(playedWithoutLate, observations, withoutLateReports)
}

/**
 * The drop hold a live frame draws with: the state's, until VNAS_PREFERENCE_THRESHOLD_MS has passed since the drop.
 * Null outside live playback.
 */
function activeDropHold(liveState: DynamicDelayState | null, now: number): DropHold | null {
  const hold = liveState?.dropHold
  if (!hold || now - hold.since >= VNAS_PREFERENCE_THRESHOLD_MS) return null
  return hold
}

/**
 * The list a frame draws an aircraft from: the stored observations `filterObservationsForSource` picks, or all of a
 * recorded timeline's that is `drawnWhole` (in an instant replay, of its stretch by `now`), and in front of those
 * observed after it, a live drop hold's point.
 */
export function drawnList(
  timeline: AircraftTimeline,
  now: number,
  liveState: DynamicDelayState | null,
): { stored: AircraftObservation[]; hold: DropHold | null; observations: AircraftObservation[] } {
  const filter = isLivePlayback() ? filterObservationsForSource : filterPlayedList
  const whole = timeline.lagTrack ? stretchAt(timeline.observations, now).samples : timeline.observations
  const stored = timeline.drawnWhole ? whole : filter(whole, now)
  const hold = activeDropHold(liveState, now)
  const observations = hold ? [hold.point, ...stored.filter((o) => o.observedAt > hold.point.observedAt)] : stored
  return { stored, hold, observations }
}
