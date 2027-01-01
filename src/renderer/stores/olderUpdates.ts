/**
 * The older part of what was held for an aircraft while a buffer replay was watched. By the time live has admitted all of
 * it, its limits have taken that part out of the timeline again, so it goes to the kept samples (`droppedSamples.ts`)
 * without a pass through the timeline for each one. The aircraft has the same timeline, kept samples and display delay
 * after it as if each update had been admitted.
 *
 * The module imports no store: the timeline store hands in its rules.
 */
import { VNAS_PREFERENCE_THRESHOLD_MS } from '@/constants/aircraft-timeline'
import { drawnMetadata, type HeldMetadata, isMixedWith, metadataOfSamples } from '@/stores/timeline/sourceMetadata'
import type {
  AircraftDataSource,
  AircraftMetadata,
  AircraftObservation,
  AircraftTimeline,
  DynamicDelayState,
} from '@/types/aircraft-timeline'
import { isTrackedLive } from './drawnTrackLog'
import type { HeldUpdate } from './heldUpdates'
import { type PruneResult, pruneObservations } from './pruneObservations'
import { byObservedAt } from './recordedObservations'

/** What the timeline store has of an aircraft, each undefined while it has none. */
export interface AircraftState {
  timeline: AircraftTimeline | undefined
  dynamicDelay: DynamicDelayState | undefined
}

/** The timeline store's rules for a live update. */
export interface AdmissionRules {
  /** The aircraft after one update went through admission */
  admit: (state: AircraftState, update: HeldUpdate) => AircraftState
  /** Whether a timeline of these samples would refuse the new one */
  isRefused: (stored: AircraftObservation[], observation: AircraftObservation) => boolean
  lastOfSource: (stored: AircraftObservation[], source: AircraftDataSource) => AircraftObservation | null
  mergeMetadata: (
    callsign: string,
    existing: HeldMetadata | undefined,
    observation: AircraftObservation,
    metadata: AircraftMetadata,
  ) => HeldMetadata
  /** Offers a sample to the resting heights */
  recordRest: (callsign: string, observation: AircraftObservation, type: string | null) => void
  /** Whether a vNAS sample shows the aircraft moving from the one before it */
  movesOn: (previous: AircraftObservation, sample: AircraftObservation) => boolean
  /** The display delay after the last of a timeline's samples came at `now` */
  delayAfter: (
    delay: DynamicDelayState,
    stored: AircraftObservation[],
    now: number,
    aircraft: { callsign: string; aircraftType: string | null },
  ) => DynamicDelayState
  keepPruned: (callsign: string, result: PruneResult, timeline: AircraftTimeline) => void
  /** Writes down which aircraft of the callsign live would draw the timeline as from a time on (ms) */
  noteDrawn: (timeline: AircraftTimeline, now: number, delay: DynamicDelayState | undefined) => void
}

/** An aircraft on the way through its older updates. */
interface Passage {
  /** Its timeline, without the samples of `waiting` */
  timeline: AircraftTimeline
  dynamicDelay: DynamicDelayState
  /** Samples that follow the timeline's in order of receipt and of observation, not yet added to it */
  waiting: AircraftObservation[]
  /** The newest of `waiting` from each source */
  newestWaiting: Partial<Record<AircraftDataSource, AircraftObservation>>
}

/**
 * A timeline that live would draw as the one on its way: samples that wait are of the aircraft it already is, and tell only
 * that it has more than one report.
 */
function drawnFrom({ timeline, waiting }: Passage): AircraftTimeline {
  if (timeline.observations.length > 1 || waiting.length === 0) return timeline
  return { ...timeline, observations: [...timeline.observations, ...waiting] }
}

/** How many of an aircraft's updates come before the first one its timeline still holds after the last. */
function countOlder(updates: HeldUpdate[]): number {
  const samples = updates.map(({ observation }) => observation)
  const now = samples[samples.length - 1].receivedAt
  const held = new Set(pruneObservations([...samples].sort(byObservedAt), now).pruned)
  return samples.findIndex((sample) => held.has(sample))
}

function newestOf({ timeline, newestWaiting }: Passage, source: AircraftDataSource, rules: AdmissionRules) {
  return newestWaiting[source] ?? rules.lastOfSource(timeline.observations, source)
}

/** The newest sample of the aircraft, one that waits included. */
function newestSample({ timeline, waiting }: Passage): AircraftObservation {
  return waiting.at(-1) ?? timeline.observations[timeline.observations.length - 1]
}

/**
 * Whether the display delay after a sample can come from a stop: the sample is a vNAS one that does not move on, or live
 * still draws the vNAS samples before it. Such a stop depends on the resting height known at that moment, and ends a
 * longer delay at once.
 */
function canShowStop(observation: AircraftObservation, newestVnas: AircraftObservation | null, rules: AdmissionRules) {
  if (!newestVnas) return false
  if (observation.source === 'vnas') return !rules.movesOn(newestVnas, observation)
  return observation.receivedAt - newestVnas.receivedAt < VNAS_PREFERENCE_THRESHOLD_MS
}

/** Whether a sample can wait: it only follows those before it, which takes a clock that did not step back, and shows no stop. */
function canWait(passage: Passage, observation: AircraftObservation, rules: AdmissionRules): boolean {
  const { observedAt, receivedAt, source } = observation
  // Each sample can end the turn of the other aircraft of the callsign (`stores/timeline/sourceTurn.ts`)
  if (isMixedWith(passage.timeline, source)) return false
  if (observedAt < newestSample(passage).observedAt || receivedAt < passage.timeline.lastReceivedAt) return false
  const newestOfSource = newestOf(passage, source, rules)
  if (newestOfSource && receivedAt < newestOfSource.receivedAt) return false
  return !canShowStop(observation, newestOf(passage, 'vnas', rules), rules)
}

/**
 * The display delay after the last waiting sample. A sample sets the target the delay aims at, or leaves it where its
 * samples carry no cadence, so the target is that of the newest one that sets it.
 */
function delayAfterWaiting({ timeline, dynamicDelay, waiting }: Passage, rules: AdmissionRules): DynamicDelayState {
  const aircraft = { callsign: timeline.callsign, aircraftType: timeline.metadata.aircraftType }
  // No number, so that a target left as it was shows
  const untargeted = { ...dynamicDelay, targetDelayMs: Number.NaN }
  let newest: DynamicDelayState | null = null
  for (let count = waiting.length; count > 0; count--) {
    const now = waiting[count - 1].receivedAt
    const stored = pruneObservations([...timeline.observations, ...waiting.slice(0, count)], now).pruned
    const measured = rules.delayAfter(untargeted, stored, now, aircraft)
    newest ??= measured
    if (!Number.isNaN(measured.targetDelayMs)) return { ...newest, targetDelayMs: measured.targetDelayMs }
  }
  return newest ? { ...newest, targetDelayMs: dynamicDelay.targetDelayMs } : dynamicDelay
}

/** The aircraft with its waiting samples added, and what the limits take out of its timeline then kept beside it. */
function withWaiting(passage: Passage, rules: AdmissionRules): Passage {
  const { timeline, waiting } = passage
  if (waiting.length === 0) return passage
  const dynamicDelay = delayAfterWaiting(passage, rules)
  const now = waiting[waiting.length - 1].receivedAt
  const result = pruneObservations([...timeline.observations, ...waiting], now)
  rules.keepPruned(timeline.callsign, result, timeline)
  const left = { ...timeline, observations: result.pruned, ...metadataOfSamples(timeline, result.pruned) }
  return { timeline: left, dynamicDelay, waiting: [], newestWaiting: {} }
}

/** The timeline after an update it refuses, or null when it does not. Refusal looks only at the newest samples. */
function refusedBy(passage: Passage, update: HeldUpdate, rules: AdmissionRules): AircraftTimeline | null {
  const { timeline, dynamicDelay } = passage
  const { observation } = update
  const newestOfSource = newestOf(passage, observation.source, rules)
  const newest = [...(newestOfSource ? [newestOfSource] : []), newestSample(passage)]
  if (!rules.isRefused(newest, observation)) return null
  const after = rules.admit({ timeline: { ...timeline, observations: newest }, dynamicDelay }, update).timeline
  return after ? { ...after, observations: timeline.observations } : null
}

/** Adds a sample to those that wait. */
function addWaiting(passage: Passage, { callsign, observation, metadata }: HeldUpdate, rules: AdmissionRules): void {
  const { timeline, waiting, newestWaiting } = passage
  const merged = rules.mergeMetadata(callsign, timeline, observation, metadata)
  rules.recordRest(callsign, observation, drawnMetadata(merged, observation.source).aircraftType)
  waiting.push(observation)
  newestWaiting[observation.source] = observation
  passage.timeline = {
    callsign,
    observations: timeline.observations,
    ...merged,
    lastSource: observation.source,
    lastReceivedAt: observation.receivedAt,
    lastListedAt: timeline.lastListedAt ?? null,
  }
}

/** The passage of an aircraft with nothing waiting, or null while it has no timeline or no delay to go on from. */
function passageOf({ timeline, dynamicDelay }: AircraftState): Passage | null {
  return timeline && dynamicDelay ? { timeline, dynamicDelay, waiting: [], newestWaiting: {} } : null
}

/**
 * Takes an aircraft through its older updates.
 *
 * Args:
 *   state: What the timeline store has of the aircraft.
 *   updates: Its updates in the order received, at least one, with no drop or removal between them.
 *   rules: The timeline store's rules.
 *
 * Returns:
 *   The aircraft after the older updates, and the newer ones, still to be admitted in the order given.
 */
export function takeOlderUpdates(
  state: AircraftState,
  updates: HeldUpdate[],
  rules: AdmissionRules,
): AircraftState & { newer: HeldUpdate[] } {
  const olderCount = countOlder(updates)
  let current = state
  let passage = passageOf(state)
  for (const update of updates.slice(0, olderCount)) {
    const refused = passage && refusedBy(passage, update, rules)
    if (passage && refused) {
      passage.timeline = refused
    } else if (passage && canWait(passage, update.observation, rules)) {
      addWaiting(passage, update, rules)
    } else {
      current = rules.admit(passage ? withWaiting(passage, rules) : current, update)
      passage = passageOf(current)
    }
    const after = passage?.timeline ?? current.timeline
    if (!after || !isTrackedLive(after)) continue
    rules.noteDrawn(
      passage ? drawnFrom(passage) : after,
      update.observation.receivedAt,
      (passage ?? current).dynamicDelay,
    )
  }
  const { timeline, dynamicDelay } = passage ? withWaiting(passage, rules) : current
  return { timeline, dynamicDelay, newer: updates.slice(olderCount) }
}
