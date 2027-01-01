/**
 * Whose turn it is under a callsign that ADS-B and another source both have, seldom for one aircraft. Live draws by the rule
 * here and writes down what it drew (`drawnTrackLog.ts`), which is what a recording goes by; only one without that, or a time
 * from before it, is played by when its samples came (`isOthersTurnPlayed`).
 *
 * The module imports no store.
 */
import { VNAS_PREFERENCE_THRESHOLD_MS } from '@/constants/aircraft-timeline'
import { adsbSilenceMs, adsbTimeLeftMs } from '@/stores/timeline/adsbStillness'
import { othersKeptMs } from '@/stores/timeline/timelineSurvival'
import type { AircraftObservation, AircraftTimeline } from '@/types/aircraft-timeline'

export const isAdsb = ({ source }: AircraftObservation) => source === 'adsb'
export const isOther = ({ source }: AircraftObservation) => source !== 'adsb'

/** Whether samples are of ADS-B and of another source. */
export function isAdsbMix(observations: AircraftObservation[]): boolean {
  return observations.some(isAdsb) && observations.some(isOther)
}

const latest = (times: number[]) => times.reduce((last, time) => Math.max(last, time), Number.NEGATIVE_INFINITY)

/** The last ADS-B samples whose turn was over at a change of their timeline */
const endedTurns = new WeakSet<AircraftObservation>()

/**
 * Whether ADS-B has been silent too long for its aircraft to be kept, while the other source keeps the timeline by itself for
 * longer: `keptMs` is how much longer it does, negative once it no longer does.
 */
function isSilentTooLong(newestAdsb: AircraftObservation, now: number, keptMs: () => number): boolean {
  const leftMs = adsbTimeLeftMs(newestAdsb, adsbSilenceMs(newestAdsb, now))
  return leftMs < 0 && keptMs() > leftMs
}

/**
 * Whether a live timeline with both is drawn from the other source's samples: for VNAS_PREFERENCE_THRESHOLD_MS after that was
 * heard last, and again once ADS-B's turn is over (`isSilentTooLong`). A turn that is over stays so until ADS-B is heard
 * again, also when a drop leaves the other source older samples (`noteTurnEnd`).
 */
export function isOthersTurnLive(observations: AircraftObservation[], now: number, keptMs: () => number): boolean {
  const newestAdsb = observations.findLast(isAdsb)
  if (!newestAdsb) return true
  const others = observations.filter(isOther)
  if (others.length === 0) return false
  if (now - latest(others.map(({ receivedAt }) => receivedAt)) < VNAS_PREFERENCE_THRESHOLD_MS) return true
  return endedTurns.has(newestAdsb) || isSilentTooLong(newestAdsb, now, keptMs)
}

/**
 * Notes that ADS-B's turn in a live timeline is over at `now`. Called before each change of the timeline, so that what ends a
 * turn is known when it does.
 */
export function noteTurnEnd(timeline: AircraftTimeline | undefined, now: number): void {
  const newestAdsb = timeline?.observations.findLast(isAdsb)
  if (!timeline || !newestAdsb || !timeline.observations.some(isOther)) return
  if (isSilentTooLong(newestAdsb, now, () => othersKeptMs(timeline, now))) endedTurns.add(newestAdsb)
}

/**
 * Whether a frame of a recorded stretch with both is drawn from the other source's samples where nothing tells what live
 * drew: until ADS-B has a sample, and for VNAS_PREFERENCE_THRESHOLD_MS after each of the other source's.
 */
export function isOthersTurnPlayed(stretch: AircraftObservation[], now: number): boolean {
  const had = stretch.filter(({ receivedAt }) => receivedAt <= now)
  if (!had.some(isAdsb)) return true
  return now - latest(had.filter(isOther).map(({ receivedAt }) => receivedAt)) < VNAS_PREFERENCE_THRESHOLD_MS
}
