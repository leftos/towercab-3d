/**
 * What a new sample does to an aircraft's timeline: whether it is admitted, where it goes, and what it teaches about the
 * aircraft's type and resting height.
 */
import {
  CLOCK_STEP_OFFSET_TOLERANCE_MS,
  MIN_OBSERVATION_INTERVAL,
  REPEAT_DELIVERY_MAX_MS,
  STOPPED_SPEED_KTS,
} from '@/constants'
import { moveRecordOnSteppedClock } from '@/stores/droppedSamples'
import type { HeldUpdate } from '@/stores/heldUpdates'
import { onTimeGoingBack } from '@/stores/observationSearch'
import { type AdmissionRules, type AircraftState, takeOlderUpdates } from '@/stores/olderUpdates'
import { pruneObservations } from '@/stores/pruneObservations'
import { byObservedAt } from '@/stores/recordedObservations'
import { delayOnSteppedClock, updateDynamicDelayState } from '@/stores/timeline/displayDelay'
import { noteDrawnAircraft } from '@/stores/timeline/drawnSamples'
import { stepSpeedKts } from '@/stores/timeline/motionMath'
import { keepPruned } from '@/stores/timeline/recordedTimelines'
import {
  drawnMetadata,
  type HeldMetadata,
  metadataOfSamples,
  withMergedMetadata,
} from '@/stores/timeline/sourceMetadata'
import { noteTurnEnd } from '@/stores/timeline/sourceTurn'
import type { AircraftTimelineStore } from '@/stores/timeline/storeState'
import {
  forgetStopDecisionsAfter,
  stillRunStartCache,
  stillSampleCache,
  stoppedSampleCache,
} from '@/stores/timeline/vnasStillness'
import {
  type AircraftDataSource,
  type AircraftMetadata,
  type AircraftObservation,
  type AircraftTimeline,
  type DynamicDelayState,
  mergeAircraftMetadata,
} from '@/types/aircraft-timeline'
import { forgetCallsign, isRestingTypeChange, namesType, recordRestingSample } from '@/utils/aircraft/restingHeight'

/**
 * Offer a stored observation to its aircraft's resting height and to that of the type it is filed under. One whose
 * groundspeed is a seed teaches neither, since it can read as standing while the aircraft flies low.
 */
export function recordObservationRest(callsign: string, observation: AircraftObservation, type: string | null): void {
  if (observation.groundspeedIsSeed) return
  recordRestingSample(callsign, type, observation.heightAboveGround, observation.groundspeed, observation.source)
}

/**
 * The last real type each source named for an aircraft, by source, and the newest real type any non-vNAS source
 * (VATSIM, RealTraffic) named.
 */
interface ReportedTypes {
  bySource: Partial<Record<AircraftDataSource, string>>
  newestNonVnas: string | null
}

/**
 * What each source last named, per callsign, for as long as its timeline lives (`forgetAircraftRest`); never
 * serialized.
 */
const reportedTypesByCallsign = new Map<string, ReportedTypes>()

/** Forget an aircraft's own resting height and the types its sources named, as when its timeline is removed. */
export function forgetAircraftRest(callsign: string): void {
  forgetCallsign(callsign)
  reportedTypesByCallsign.delete(callsign)
}

/**
 * Remember the type a source names for an aircraft, and forget the aircraft's own resting height when the source names
 * a different type than it last did (`isRestingTypeChange`): vNAS (a simulator swap) always; another source (a refile)
 * only for an aircraft vNAS has never named, since vNAS reports the aircraft actually flown. Each source is compared
 * with its own last type only, so a source naming its first type is no change, and a missing or placeholder type never
 * replaces the one remembered.
 */
function rememberReportedType(callsign: string, source: AircraftDataSource, type: string | null): ReportedTypes {
  const reported = reportedTypesByCallsign.get(callsign) ?? { bySource: {}, newestNonVnas: null }
  if (!namesType(type)) return reported
  const fromVnas = source === 'vnas'
  const comparesHere = fromVnas || reported.bySource.vnas === undefined
  if (comparesHere && isRestingTypeChange(reported.bySource[source], type)) forgetCallsign(callsign)
  const next: ReportedTypes = {
    bySource: { ...reported.bySource, [source]: type },
    newestNonVnas: fromVnas ? reported.newestNonVnas : type,
  }
  reportedTypesByCallsign.set(callsign, next)
  return next
}

/** ADS-B's metadata with an answer's merged in; a placeholder type never replaces a real one. */
function mergeAdsbMetadata(existing: AircraftMetadata | undefined, metadata: AircraftMetadata): AircraftMetadata {
  const merged = mergeAircraftMetadata(existing, metadata)
  return namesType(metadata.aircraftType) || !existing?.aircraftType
    ? merged
    : { ...merged, aircraftType: existing.aircraftType }
}

/**
 * Merge an observation's metadata into its timeline's (`mergeAircraftMetadata`) and set the type the aircraft is drawn
 * as, which also keys its resting height and files its vNAS samples: the last type vNAS named once vNAS has named one,
 * else the newest type a non-vNAS source named, else the merged one. ADS-B's is merged with its own alone, and neither
 * names the other sources' type nor forgets a resting height, which it never teaches.
 */
export function mergeObservationMetadata(
  callsign: string,
  existing: HeldMetadata | undefined,
  { source }: AircraftObservation,
  metadata: AircraftMetadata,
): HeldMetadata {
  return withMergedMetadata(existing, source, (own) => {
    if (source === 'adsb') return mergeAdsbMetadata(own, metadata)
    const merged = mergeAircraftMetadata(own, metadata)
    const reported = rememberReportedType(callsign, source, metadata.aircraftType)
    return { ...merged, aircraftType: reported.bySource.vnas ?? reported.newestNonVnas ?? merged.aircraftType }
  })
}

/**
 * The newest stored observation from the given source, or null when there is none.
 * The minimum-spacing check compares against this so a sample from one source never
 * causes a sample from another source to be dropped.
 */
export function lastObservationOfSource(
  observations: AircraftObservation[],
  source: AircraftObservation['source'],
): AircraftObservation | null {
  for (let i = observations.length - 1; i >= 0; i--) {
    if (observations[i].source === source) return observations[i]
  }
  return null
}

/** The stored vNAS sample received last, when it is late (`onTimeGoingBack`), else null. */
function lateVnasSampleReceivedLast(stored: AircraftObservation[]): AircraftObservation | null {
  let last: AircraftObservation | null = null
  let isLate = false
  const isOnTimeNext = onTimeGoingBack()
  for (let i = stored.length - 1; i >= 0; i--) {
    if (stored[i].source !== 'vnas') continue
    const isOnTime = isOnTimeNext(stored[i])
    if (last !== null && stored[i].receivedAt <= last.receivedAt) continue
    last = stored[i]
    isLate = !isOnTime
  }
  return isLate ? last : null
}

/**
 * The first vNAS sample observed after the host's clock was set back, when a new sample shows that it was, else null.
 * It was when the new sample and the vNAS sample received before it are both late, stand in time order, and have the
 * same `observedAt - receivedAt` within CLOCK_STEP_OFFSET_TOLERANCE_MS.
 */
function hostClockStepStart(
  stored: AircraftObservation[],
  observation: AircraftObservation,
  newestOfSource: AircraftObservation,
): AircraftObservation | null {
  if (observation.source !== 'vnas' || observation.observedAt >= newestOfSource.observedAt) return null
  const previous = lateVnasSampleReceivedLast(stored)
  if (!previous || previous.observedAt >= observation.observedAt) return null
  const previousOffsetMs = previous.observedAt - previous.receivedAt
  const offsetMs = observation.observedAt - observation.receivedAt
  return Math.abs(offsetMs - previousOffsetMs) <= CLOCK_STEP_OFFSET_TOLERANCE_MS ? previous : null
}

/** The stored samples a new one takes its place among, and by how much the host's clock stepped (ms; 0 for no step). */
interface Admission {
  stored: AircraftObservation[]
  clockStepMs: number
}

/**
 * The stored samples with those observed before the host's clock was set back moved onto the clock `stepStart` was the
 * first to be observed on. The step is how much its `observedAt - receivedAt` differs from that of `newestBefore`, the
 * newest sample observed before it. The moved vNAS samples are copies, so all that was decided for them is decided
 * again, as it is for `stepStart`; other sources' samples keep their times.
 */
function onSteppedClock(
  stored: AircraftObservation[],
  stepStart: AircraftObservation,
  newestBefore: AircraftObservation,
): Admission {
  const clockStepMs = stepStart.observedAt - stepStart.receivedAt - (newestBefore.observedAt - newestBefore.receivedAt)
  const moved = stored.map((obs) =>
    obs.source !== 'vnas' || obs === stepStart ? obs : { ...obs, observedAt: obs.observedAt + clockStepMs },
  )
  stillRunStartCache.delete(stepStart)
  stoppedSampleCache.delete(stepStart)
  stillSampleCache.delete(stepStart)
  return { stored: moved.sort(byObservedAt), clockStepMs }
}

/** Whether a sample was received within MIN_OBSERVATION_INTERVAL after the newest one of its source, `lastObs`. */
function comesTooSoon(lastObs: AircraftObservation, observation: AircraftObservation): boolean {
  const sinceLast = observation.receivedAt - lastObs.receivedAt
  return sinceLast >= 0 && sinceLast < MIN_OBSERVATION_INTERVAL
}

/**
 * The stored samples a new one takes its place among (`insertByObservedAt`), or null when it arrives within
 * MIN_OBSERVATION_INTERVAL after the newest sample of its source and is skipped.
 *
 * `receivedAt` is a PC-clock time, so it steps back when the clock is set back (a time sync, a manual change). The new
 * sample's source then loses its stored samples observed at or after it, which keeps its samples in time order.
 *
 * vNAS's `observedAt` is the host's clock, which can step back alone: the page's clock follows up to a minute later,
 * and a remote browser's never does. The second new sample shows that step (`hostClockStepStart`), and the vNAS samples
 * observed before it shift by it, as the display time does (`delayOnSteppedClock`), so the aircraft is drawn on without
 * a stand or a jump: left where they are, they would stay the newest until the clock passes them again. A lone late
 * sample takes its place by observed time.
 */
function admitObservation(stored: AircraftObservation[], observation: AircraftObservation): Admission | null {
  const lastObs = lastObservationOfSource(stored, observation.source)
  if (!lastObs) return { stored, clockStepMs: 0 }
  if (comesTooSoon(lastObs, observation)) return null
  if (observation.receivedAt >= lastObs.receivedAt) {
    const stepStart = hostClockStepStart(stored, observation, lastObs)
    return stepStart ? onSteppedClock(stored, stepStart, lastObs) : { stored, clockStepMs: 0 }
  }
  const kept = stored.filter((o) => o.source !== observation.source || o.observedAt < observation.observedAt)
  return { stored: kept, clockStepMs: 0 }
}

/**
 * `admitObservation` for an aircraft's live timeline: a step of the host's clock also moves what is recorded of it.
 */
export function admitToTimeline(existing: AircraftTimeline, observation: AircraftObservation): Admission | null {
  const admitted = admitObservation(existing.observations, observation)
  if (admitted?.clockStepMs) moveRecordOnSteppedClock(existing.callsign, existing.observations, admitted.clockStepMs)
  return admitted
}

/**
 * The stored samples with a new one in its place by observed time: after the last one observed at or before it, so
 * samples of one observed time keep the order they were received in.
 */
export function insertByObservedAt(
  stored: AircraftObservation[],
  observation: AircraftObservation,
): AircraftObservation[] {
  let end = stored.length
  while (end > 0 && stored[end - 1].observedAt > observation.observedAt) end--
  return [...stored.slice(0, end), observation, ...stored.slice(end)]
}

/**
 * Whether a VATSIM report is not newer (by observedAt) than the newest stored observation, so storing it would put
 * stale data into the middle of the timeline. ADS-B samples do not count: they are never drawn with a VATSIM report
 * (`filterObservationsForSource`), and nearly always newer than one.
 */
export function isStaleVatsimReport(stored: AircraftObservation[], observation: AircraftObservation): boolean {
  if (observation.source !== 'vatsim') return false
  const newest = stored.findLast(({ source }) => source !== 'adsb')
  return newest !== undefined && observation.observedAt <= newest.observedAt
}

/** Whether a sample would be refused: a stale VATSIM report, or one within MIN_OBSERVATION_INTERVAL of its source's newest. */
function isRefused(stored: AircraftObservation[], observation: AircraftObservation): boolean {
  if (isStaleVatsimReport(stored, observation)) return true
  const lastObs = lastObservationOfSource(stored, observation.source)
  return lastObs !== null && comesTooSoon(lastObs, observation)
}

/** When a stale VATSIM report last named the aircraft, carried to its next timeline; null for a new aircraft. */
export function carriedListedAt(existing: AircraftTimeline | undefined): number | null {
  return existing?.lastListedAt ?? null
}

/** Logs a sample added to the aircraft `__interpDebugCallsign` names, in a development build. */
export function logAdded(
  { callsign, observation }: HeldUpdate,
  existing: AircraftTimeline | undefined,
  after: { observations: AircraftObservation[]; pruned: boolean; dynamicDelay: DynamicDelayState },
): void {
  if (!import.meta.env.DEV) return
  if (callsign !== (globalThis as Record<string, unknown>).__interpDebugCallsign) return
  const { observations, pruned, dynamicDelay } = after
  const ts = new Date().toISOString().slice(11, 23)
  const oldestBefore = existing?.observations[0]?.observedAt ?? null
  const oldestAfter = observations[0]?.observedAt ?? null
  const anchorShift =
    oldestBefore !== null && oldestBefore !== oldestAfter ? ` ANCHOR_SHIFT(${oldestBefore}→${oldestAfter})` : ''
  const intervalInfo =
    dynamicDelay.intervalHistory.length > 0
      ? ` intervals=[${dynamicDelay.intervalHistory.map((i) => i.toFixed(0)).join(',')}]ms target=${dynamicDelay.targetDelayMs.toFixed(0)}ms`
      : ''
  console.log(
    `[Interp] ${ts} ${callsign} +OBS obsAt=${observation.observedAt} rcvAt=${observation.receivedAt} ` +
      `total=${observations.length}${pruned ? ' PRUNED' : ''}${anchorShift}${intervalInfo}`,
  )
}

/** What an aircraft has after one more update, which its timeline may refuse. */
function admitUpdate(state: AircraftState, update: HeldUpdate): AircraftState {
  const { timeline: existing, dynamicDelay: lastDelay } = state
  const { callsign, observation, metadata } = update
  noteTurnEnd(existing, observation.receivedAt)
  // Merge metadata to preserve VATSIM flight plan data when vNAS provides positions
  const mergedMetadata = mergeObservationMetadata(callsign, existing, observation, metadata)

  // Always add VATSIM observations to keep the timeline alive, even when vNAS
  // is active. This ensures we have fallback data when vNAS goes quiet for
  // idle/parked aircraft. The interpolation logic will prefer vNAS observations
  // when they're recent (within VNAS_PREFERENCE_THRESHOLD_MS).
  //
  // However, don't insert VATSIM observations that are older than our newest
  // observation - that would insert stale data into the middle of the timeline.
  if (existing && isStaleVatsimReport(existing.observations, observation)) {
    // Older than what we have: skip the position, keep the metadata. lastReceivedAt stays, since no data was
    // accepted, so the prune still sees how old the position is; lastListedAt records that VATSIM names the
    // aircraft, which keeps a stopped one while it is listed and a moving one up to LISTED_AIRCRAFT_TIMEOUT_MS
    // (`survivesPrune`). The first newer report refreshes lastReceivedAt.
    return { ...state, timeline: { ...existing, ...mergedMetadata, lastListedAt: observation.receivedAt } }
  }

  const latest = {
    ...mergedMetadata,
    lastSource: observation.source,
    lastReceivedAt: observation.receivedAt,
  }
  let observations = [observation]
  let pruned = false
  let clockStepMs = 0
  if (existing) {
    // Check if this observation is too close to the last one from the same source
    const admitted = admitToTimeline(existing, observation)
    // Too close, skip but update metadata. Preserve existing lastSource —
    // the dropped observation's position wasn't kept, so the source of the
    // actual newest stored observation is unchanged.
    if (!admitted) return { ...state, timeline: { ...existing, ...latest, lastSource: existing.lastSource } }

    clockStepMs = admitted.clockStepMs
    forgetStopDecisionsAfter(admitted.stored, observation)
    // Prune old observations by age (and hard cap)
    const pruneResult = pruneObservations(insertByObservedAt(admitted.stored, observation), observation.receivedAt)
    observations = pruneResult.pruned
    pruned = pruneResult.removed.length > 0
    keepPruned(callsign, pruneResult, latest)
  }
  recordObservationRest(callsign, observation, drawnMetadata(mergedMetadata, observation.source).aircraftType)

  const dynamicDelay = updateDynamicDelayState(
    delayOnSteppedClock(lastDelay, clockStepMs),
    observations,
    observation.receivedAt,
    { callsign, aircraftType: mergedMetadata.metadata.aircraftType },
  )
  logAdded(update, existing, { observations, pruned, dynamicDelay })
  const held = { ...latest, ...metadataOfSamples(mergedMetadata, observations) }
  return { timeline: { callsign, observations, ...held, lastListedAt: carriedListedAt(existing) }, dynamicDelay }
}

/** The timelines and delay states that updates are written to. */
export type TimelineMaps = Pick<AircraftTimelineStore, 'timelines' | 'dynamicDelays'>

/** Admits updates one by one. */
export function admitUpdates(batch: HeldUpdate[], { timelines, dynamicDelays }: TimelineMaps): void {
  for (const update of batch) {
    const { callsign } = update
    const state = { timeline: timelines.get(callsign), dynamicDelay: dynamicDelays.get(callsign) }
    const { timeline, dynamicDelay } = admitUpdate(state, update)
    if (timeline) {
      timelines.set(callsign, timeline)
      noteDrawnAircraft(timeline, update.observation.receivedAt, dynamicDelay ?? state.dynamicDelay)
    }
    if (dynamicDelay) dynamicDelays.set(callsign, dynamicDelay)
  }
}

/** Whether a vNAS sample shows the aircraft moving from the one before it, so that no rule can take it as stopped. */
function movesOn(previous: AircraftObservation, sample: AircraftObservation): boolean {
  const isOneStep = sample.observedAt - previous.observedAt >= REPEAT_DELIVERY_MAX_MS
  return isOneStep && stepSpeedKts(previous, sample) >= STOPPED_SPEED_KTS
}

const ADMISSION_RULES: AdmissionRules = {
  admit: admitUpdate,
  isRefused,
  lastOfSource: lastObservationOfSource,
  mergeMetadata: mergeObservationMetadata,
  recordRest: recordObservationRest,
  movesOn,
  delayAfter: updateDynamicDelayState,
  keepPruned,
  noteDrawn: noteDrawnAircraft,
}

/**
 * Admits what was held of each aircraft, which stands together in the batch: what live's limits would take out by the end
 * goes past the timeline (`takeOlderUpdates`). One aircraft after the other, since each can teach its type's resting height.
 */
export function admitHeldUpdates(batch: HeldUpdate[], maps: TimelineMaps): void {
  const { timelines, dynamicDelays } = maps
  for (let start = 0, end = 0; start < batch.length; start = end) {
    const { callsign } = batch[start]
    while (end < batch.length && batch[end].callsign === callsign) end++
    const state = { timeline: timelines.get(callsign), dynamicDelay: dynamicDelays.get(callsign) }
    const { timeline, dynamicDelay, newer } = takeOlderUpdates(state, batch.slice(start, end), ADMISSION_RULES)
    if (timeline) timelines.set(callsign, timeline)
    if (dynamicDelay) dynamicDelays.set(callsign, dynamicDelay)
    admitUpdates(newer, maps)
  }
}
