/**
 * Which of an aircraft's samples a frame draws from, given the sources it has and the playback mode.
 */
import { VNAS_PREFERENCE_THRESHOLD_MS } from '@/constants'
import { stretchAt, withoutLateReports } from '@/stores/recordedObservations'
import { useReplayStore } from '@/stores/replayStore'
import {
  isAdsb,
  isAdsbMix,
  isOther,
  isOthersTurnLive,
  isOthersTurnPlayed,
  type PlayedTurns,
  playedTurnsOf,
} from '@/stores/timeline/sourceTurn'
import { othersKeptMs } from '@/stores/timeline/timelineSurvival'
import type { AircraftObservation, AircraftTimeline, DropHold, DynamicDelayState } from '@/types/aircraft-timeline'

export function isLivePlayback(): boolean {
  return useReplayStore.getState().playbackMode === 'live'
}

const adsbSamplesOf = (observations: AircraftObservation[]) => observations.filter(isAdsb)
const otherSamplesOf = (observations: AircraftObservation[]) => observations.filter(isOther)

/** Whether a sample was received in the VNAS_PREFERENCE_THRESHOLD_MS up to `now`. */
function isRecent({ receivedAt }: AircraftObservation, now: number): boolean {
  return now - receivedAt < VNAS_PREFERENCE_THRESHOLD_MS
}

/**
 * The samples a live frame may draw together: ADS-B ones are never mixed with another source's, since the same callsign
 * is seldom the same aircraft there. The one of the two whose turn it is (`isOthersTurnLive`), `keptMs` telling how much
 * longer the other source keeps the timeline by itself.
 */
function pickedSamples(observations: AircraftObservation[], now: number, keptMs: () => number): AircraftObservation[] {
  if (!isAdsbMix(observations)) return observations
  return isOthersTurnLive(observations, now, keptMs) ? otherSamplesOf(observations) : adsbSamplesOf(observations)
}

/** The samples of a live timeline that a frame may draw together (`pickedSamples`). */
export function samplesOfOneAircraft(timeline: AircraftTimeline, now: number): AircraftObservation[] {
  return pickedSamples(timeline.observations, now, () => othersKeptMs(timeline, now))
}

/**
 * Filter observations as a sample arrives to those of one aircraft (`pickedSamples`), and to vNAS alone when recent.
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
export function filterObservationsForSource(stored: AircraftObservation[], now: number): AircraftObservation[] {
  // The source that sent the sample is the one that keeps the timeline
  return preferringVnas(
    pickedSamples(stored, now, () => Number.NEGATIVE_INFINITY),
    now,
  )
}

/** The samples of one aircraft, those of vNAS alone when they are enough and recent (`filterObservationsForSource`). */
function preferringVnas(observations: AircraftObservation[], now: number): AircraftObservation[] {
  const vnasOnly = vnasSamplesOf(observations)
  if (vnasOnly.length === 0) return observations
  return isVnasPreferred(vnasOnly, now) ? vnasOnly : withoutLateReports(observations)
}

function vnasSamplesOf(observations: AircraftObservation[]): AircraftObservation[] {
  return observations.filter((o) => o.source === 'vnas')
}

/** Whether vNAS samples are enough, and recent enough at `now`, to draw from them alone. */
function isVnasPreferred(vnasOnly: AircraftObservation[], now: number): boolean {
  return vnasOnly.length >= 2 && isRecent(vnasOnly[vnasOnly.length - 1], now)
}

type PerList<T> = WeakMap<AircraftObservation[], T>
const playedVnasSamples: PerList<AircraftObservation[]> = new WeakMap()
const playedWithoutLate: PerList<AircraftObservation[]> = new WeakMap()
const playedAdsbSamples: PerList<AircraftObservation[]> = new WeakMap()
const playedOtherSamples: PerList<AircraftObservation[]> = new WeakMap()
const turnsByStretch: PerList<PlayedTurns> = new WeakMap()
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

/** Whether a list played outside live has samples of ADS-B and of another source. */
export function isPlayedAdsbMix(observations: AircraftObservation[]): boolean {
  const others = oncePerList(playedOtherSamples, observations, otherSamplesOf)
  return others.length > 0 && others.length < observations.length
}

/**
 * Whether a timeline is played presence by presence (`stretchAt`): in an instant replay, and where ADS-B and another
 * source both have samples, since whose turn it is starts anew with each.
 */
function isPlayedByStretch({ lagTrack, observations }: AircraftTimeline): boolean {
  return lagTrack !== undefined || isPlayedAdsbMix(observations)
}

/** The samples a frame outside live plays from: those of the presence live had by `now`, or all (`isPlayedByStretch`). */
export function playedStretch(timeline: AircraftTimeline, now: number): AircraftObservation[] {
  const { observations } = timeline
  return isPlayedByStretch(timeline) ? stretchAt(observations, now).samples : observations
}

/** When a frame outside live at `now` first has the aircraft (ms): as live could draw it, or from the first sample on. */
export function playedFrom(timeline: AircraftTimeline, now: number): number {
  const { observations } = timeline
  return isPlayedByStretch(timeline) ? stretchAt(observations, now).drawnFrom : observations[0]?.receivedAt
}

/** Whose turn it was when in a played stretch, or null when it has no ADS-B samples beside another source's. */
export function playedTurns(stretch: AircraftObservation[]): PlayedTurns | null {
  return isPlayedAdsbMix(stretch) ? oncePerList(turnsByStretch, stretch, playedTurnsOf) : null
}

/**
 * `samplesOfOneAircraft` for a stretch played outside live (`playedStretch`), which has its later samples already: what
 * live had received by `now` decides, and the marks at the end of each run (`isOthersTurnPlayed`).
 */
export function playedSamplesOfOneAircraft(stretch: AircraftObservation[], now: number): AircraftObservation[] {
  const turns = playedTurns(stretch)
  if (!turns) return stretch
  return isOthersTurnPlayed(turns, now)
    ? oncePerList(playedOtherSamples, stretch, otherSamplesOf)
    : oncePerList(playedAdsbSamples, stretch, adsbSamplesOf)
}

/** `preferringVnas` for a list played outside live, long but unchanged from frame to frame. */
function preferringPlayedVnas(observations: AircraftObservation[], now: number): AircraftObservation[] {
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
 * The stored samples a frame draws an aircraft from: those of one aircraft (`samplesOfOneAircraft`), of them vNAS's alone
 * when recent, or all of a recorded timeline's that is `drawnWhole` (in an instant replay, of its stretch by `now`).
 */
function storedSamples(timeline: AircraftTimeline, now: number): AircraftObservation[] {
  const { drawnWhole } = timeline
  if (isLivePlayback() && !drawnWhole) return preferringVnas(samplesOfOneAircraft(timeline, now), now)
  const played = playedSamplesOfOneAircraft(playedStretch(timeline, now), now)
  return drawnWhole ? played : preferringPlayedVnas(played, now)
}

/**
 * The list a frame draws an aircraft from: its `storedSamples`, and in front of those observed after it, a live drop
 * hold's point. ADS-B samples end the hold: it is of another source.
 */
export function drawnList(
  timeline: AircraftTimeline,
  now: number,
  liveState: DynamicDelayState | null,
): { stored: AircraftObservation[]; hold: DropHold | null; observations: AircraftObservation[] } {
  const stored = storedSamples(timeline, now)
  const hold = stored[0]?.source === 'adsb' ? null : activeDropHold(liveState, now)
  const observations = hold ? [hold.point, ...stored.filter((o) => o.observedAt > hold.point.observedAt)] : stored
  return { stored, hold, observations }
}
