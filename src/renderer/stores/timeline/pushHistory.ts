/**
 * The earlier samples of the aircraft being pushed back, which a window that opens in mid-push is sent, so that it finds
 * the same push as the window that has seen it all: which aircraft they are, and how a window takes them into its list.
 */
import { pruneObservations } from '@/stores/pruneObservations'
import { byObservedAt } from '@/stores/recordedObservations'
import { updateDynamicDelayState } from '@/stores/timeline/displayDelay'
import { noteDrawnAircraft } from '@/stores/timeline/drawnSamples'
import { keepPruned } from '@/stores/timeline/recordedTimelines'
import { isStaleVatsimReport, recordObservationRest, type TimelineMaps } from '@/stores/timeline/sampleAdmission'
import { type HeldMetadata, metadataOfSamples, withMergedMetadata } from '@/stores/timeline/sourceMetadata'
import { isOther, noteTurnEnd } from '@/stores/timeline/sourceTurn'
import { forgetStopDecisionsAfter } from '@/stores/timeline/vnasStillness'
import { type AircraftObservation, type AircraftTimeline, mergeAircraftMetadata } from '@/types/aircraft-timeline'
import { findPush, hasBackwardStep, isTugGone, type TugFacts } from '@/utils/aircraft/pushbackTug'

/** An aircraft's live list without ADS-B samples, and what its window knows of it */
export type AircraftHistory = Pick<
  AircraftTimeline,
  'callsign' | 'observations' | 'metadata' | 'metadataBySource' | 'lastListedAt'
>

/** What a new window is sent of the aircraft being pushed back */
export interface PushHistory {
  /** When it was read, on the clock of the window that sends it */
  sentAt: number
  aircraft: AircraftHistory[]
}

/** The window that gets the history knows the runways itself, and the live list has no dropped feed in it */
const SENDER_FACTS: TugFacts = { isOnRunwayAt: () => false, droppedAt: null }

/**
 * The histories of the aircraft whose tug is on screen or about to be.
 *
 * Args:
 *   timelines: The live timelines.
 *   drawnAt: The instant a frame drawn now shows an aircraft at, by callsign, or null when none shows it.
 *
 * Returns:
 *   One history for each such aircraft, empty when there is none.
 */
export function historiesOfPushes(
  timelines: Iterable<AircraftTimeline>,
  drawnAt: (callsign: string) => number | null,
): AircraftHistory[] {
  const histories: AircraftHistory[] = []
  for (const { callsign, observations, metadata, metadataBySource, lastListedAt } of timelines) {
    const push = hasBackwardStep(observations) ? findPush(observations, Number.POSITIVE_INFINITY, SENDER_FACTS) : null
    const time = push && drawnAt(callsign)
    if (!push || time === null || isTugGone(push, time)) continue
    histories.push({
      callsign,
      observations: observations.filter(isOther),
      metadata,
      metadataBySource,
      lastListedAt,
    })
  }
  return histories
}

/** What the window knows of the aircraft, with what the history tells, which was read after the window's own came */
function mergedMetadata(own: HeldMetadata | undefined, { metadata, metadataBySource }: AircraftHistory): HeldMetadata {
  const others = metadataBySource ? metadataBySource.others : metadata
  const adsb = metadataBySource?.adsb
  let merged = own
  if (others) merged = withMergedMetadata(merged, 'vnas', (existing) => mergeAircraftMetadata(existing, others))
  if (adsb) merged = withMergedMetadata(merged, 'adsb', (existing) => mergeAircraftMetadata(existing, adsb))
  return merged ?? { metadata, metadataBySource }
}

const newestOf = (times: (number | null)[]): number | null =>
  times.reduce((newest, time) => (newest === null || (time !== null && time > newest) ? time : newest), null)

const keyOf = ({ source, observedAt }: AircraftObservation) => `${source} ${observedAt}`

/**
 * An aircraft's timeline with a history put in. Each sample is there once, by source and observed time, and the window
 * keeps its own copy of one it holds. An own VATSIM report that the history lacks, and that is not newer than the
 * history's newest sample, was too old to store where the history was made: it is left out here too, and tells only that
 * VATSIM lists the aircraft.
 *
 * Args:
 *   own: The window's timeline of the aircraft, if it has one.
 *   history: The history, with its receipts on the window's clock.
 *
 * Returns:
 *   The new timeline, not pruned, and the samples the window did not have, by observed time.
 */
export function mergeHistory(
  own: AircraftTimeline | undefined,
  history: AircraftHistory,
): { timeline: AircraftTimeline; added: AircraftObservation[] } {
  const ownSamples = own?.observations ?? []
  const inHistory = new Set(history.observations.map(keyOf))
  const isLeftOut = (obs: AircraftObservation) =>
    !inHistory.has(keyOf(obs)) && isStaleVatsimReport(history.observations, obs)
  const kept = ownSamples.filter((obs) => !isLeftOut(obs))
  const held = new Set(kept.map(keyOf))
  const added = history.observations.filter((obs) => !held.has(keyOf(obs)))
  const observations = [...added, ...kept].sort(byObservedAt)
  const lastReceived = observations.reduce((last, obs) => (obs.receivedAt >= last.receivedAt ? obs : last))
  const listedAt = ownSamples.filter(isLeftOut).map(({ receivedAt }) => receivedAt)
  const timeline: AircraftTimeline = {
    callsign: history.callsign,
    observations,
    ...metadataOfSamples(mergedMetadata(own, history), observations),
    lastSource: lastReceived.source,
    lastReceivedAt: lastReceived.receivedAt,
    lastListedAt: newestOf([own?.lastListedAt ?? null, history.lastListedAt, ...listedAt]),
  }
  return { timeline, added }
}

/** Has the stops shown by the window's own samples decided again, now that there are older samples before them */
function forgetStopDecisions(own: AircraftTimeline | undefined, added: AircraftObservation[]): void {
  if (!own) return
  const firstOfVnas = added.find(({ source }) => source === 'vnas')
  for (const first of [added[0], firstOfVnas]) if (first) forgetStopDecisionsAfter(own.observations, first)
}

/**
 * Puts histories into the live timelines, past the admission of live reports, for which these are too old.
 *
 * The delay of an aircraft starts afresh from the whole list, unless a live frame has drawn it: it then goes on from there.
 *
 * Args:
 *   histories: The histories, with their receipts on the window's clock.
 *   maps: The timelines and delay states they are written to.
 */
export function admitHistories(histories: AircraftHistory[], { timelines, dynamicDelays }: TimelineMaps): void {
  for (const history of histories) {
    const { callsign } = history
    const own = timelines.get(callsign)
    const { timeline: merged, added } = mergeHistory(own, history)
    const now = merged.lastReceivedAt
    noteTurnEnd(own, now)
    forgetStopDecisions(own, added)
    for (const sample of added) recordObservationRest(callsign, sample, merged.metadata.aircraftType)

    const pruneResult = pruneObservations(merged.observations, now)
    keepPruned(callsign, pruneResult, merged)
    const observations = pruneResult.pruned
    const timeline = { ...merged, observations, ...metadataOfSamples(merged, observations) }
    timelines.set(callsign, timeline)

    let delay = dynamicDelays.get(callsign)
    if (!delay?.lastDrawnPosition) {
      const aircraft = { callsign, aircraftType: merged.metadata.aircraftType }
      delay = updateDynamicDelayState(undefined, observations, now, aircraft)
      dynamicDelays.set(callsign, delay)
    }
    noteDrawnAircraft(timeline, now, delay)
  }
}
