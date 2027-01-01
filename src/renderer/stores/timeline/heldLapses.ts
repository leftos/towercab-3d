/**
 * The aircraft that left while a buffer replay was open, when nothing was pruned: found on the return to live, each as of
 * when it was no longer heard.
 */
import type { HeldRemoval, HeldRound } from '@/stores/heldUpdates'
import { keptUntil } from '@/stores/timeline/timelineSurvival'
import type { AircraftObservation, AircraftTimeline } from '@/types/aircraft-timeline'

/** A timeline with a sample the age limit took out of the held updates, when that came after all it has. */
function heardWith(timeline: AircraftTimeline, trimmed: AircraftObservation | undefined): AircraftTimeline {
  if (!trimmed || trimmed.receivedAt <= timeline.lastReceivedAt) return timeline
  return { ...timeline, observations: [...timeline.observations, trimmed], lastReceivedAt: trimmed.receivedAt }
}

/** The removal the prune would have made of an aircraft by `now`, or null for one it would have kept. */
function lapseOf(timeline: AircraftTimeline, now: number): HeldRemoval | null {
  const until = keptUntil(timeline, now)
  return until >= now ? null : { callsign: timeline.callsign, at: until }
}

/**
 * Args:
 *   timelines: The timelines before the round's updates are admitted.
 *   round: The held updates to admit next.
 *
 * Returns:
 *   The removal of each aircraft that had left by the first of its updates in the round (`survivesPrune`), so that the
 *   update starts a presence of its own. What the age limit took out of the held updates is no silence.
 */
export function lapsesBefore(
  timelines: Map<string, AircraftTimeline>,
  { updates, trimmed }: Pick<HeldRound, 'updates' | 'trimmed'>,
): HeldRemoval[] {
  const firsts = new Map<string, number>()
  for (const { callsign, observation } of updates) {
    if (!firsts.has(callsign)) firsts.set(callsign, observation.receivedAt)
  }
  return [...firsts].flatMap(([callsign, receivedAt]) => {
    const timeline = timelines.get(callsign)
    return timeline ? (lapseOf(heardWith(timeline, trimmed.get(callsign)), receivedAt) ?? []) : []
  })
}

/**
 * Args:
 *   timelines: The timelines with the round's updates admitted.
 *   round: The held drops and removals to apply next.
 *
 * Returns:
 *   The removal of each dropped or removed aircraft that had left by the time of its drop or removal, which then finds
 *   nothing of it.
 */
export function lapsesBeforeEnds(
  timelines: Map<string, AircraftTimeline>,
  { drops, removals, trimmed }: Pick<HeldRound, 'drops' | 'removals' | 'trimmed'>,
): HeldRemoval[] {
  return [...drops, ...removals].flatMap(({ callsign, at }) => {
    const timeline = timelines.get(callsign)
    return timeline ? (lapseOf(heardWith(timeline, trimmed.get(callsign)), at) ?? []) : []
  })
}

/**
 * Args:
 *   timelines: The timelines with everything held admitted.
 *   now: The return to live (ms).
 *
 * Returns:
 *   The removal of each aircraft that has left by then (`survivesPrune`).
 */
export function lapsesBy(timelines: Map<string, AircraftTimeline>, now: number): HeldRemoval[] {
  return [...timelines.values()].flatMap((timeline) => lapseOf(timeline, now) ?? [])
}
