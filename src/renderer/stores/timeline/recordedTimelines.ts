/**
 * What is kept of the samples that leave the live timelines, and the recorded timelines built from it for a buffer replay
 * and for saved files.
 */
import { MAX_OBSERVATION_AGE_MS } from '@/constants'
import { KEPT_SAMPLES_MARGIN_MS } from '@/constants/replay'
import { interruptLag, loggedLags } from '@/stores/displayLagLog'
import { lagTrackOf, type MeasureDelay } from '@/stores/displayOffsets'
import { drawnTrackOf, drawnTracksRevision, hasDrawnTrack, noteDrawn } from '@/stores/drawnTrackLog'
import {
  appendDropped,
  asRecorded,
  type DroppedAircraft,
  droppedCallsigns,
  droppedOf,
  droppedRevision,
  hadSourceDropWithin,
  type KeptLimit,
  keepDropped,
  type LatestData,
} from '@/stores/droppedSamples'
import type { PruneResult } from '@/stores/pruneObservations'
import { recordedObservations, withRunEnd } from '@/stores/recordedObservations'
import { useReplayStore } from '@/stores/replayStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { adsbSilenceMs, isStoppedAdsb } from '@/stores/timeline/adsbStillness'
import { measuredDelay } from '@/stores/timeline/displayDelay'
import { isLivePlayback } from '@/stores/timeline/drawnSamples'
import { trackedFrame } from '@/stores/timeline/drawnTrack'
import { isLeftOut } from '@/stores/timeline/loneReport'
import { joinedMetadata } from '@/stores/timeline/sourceMetadata'
import { isAdsb, isOther, noteTurnEnd } from '@/stores/timeline/sourceTurn'
import { isNewestStopped } from '@/stores/timeline/vnasStillness'
import type {
  AircraftDataSource,
  AircraftObservation,
  AircraftTimeline,
  TimelineInterpolationResult,
} from '@/types/aircraft-timeline'
import { isInsetContext } from '@/utils/tauriApi'

/** The replay buffer's duration (ms). */
export function bufferDurationMs(): number {
  return useSettingsStore.getState().memory.maxReplayDurationMinutes * 60_000
}

/**
 * The limit of what is kept of the samples that left the timelines: in live playback the replay buffer's duration and
 * KEPT_SAMPLES_MARGIN_MS, and in an inset, which opens no replay, the live timelines' own age limit. Never one outside
 * live playback (null).
 */
export function keptLimit(now: number): KeptLimit | null {
  if (!isLivePlayback()) return null
  const maxAgeMs = isInsetContext() ? MAX_OBSERVATION_AGE_MS : bufferDurationMs() + KEPT_SAMPLES_MARGIN_MS
  return { at: now, maxAgeMs }
}

/**
 * Keeps what the live limits took out of an aircraft's timeline (`pruneObservations`) as its latest data came, except in an
 * inset.
 */
export function keepPruned(callsign: string, { removed }: PruneResult, latest: LatestData): void {
  if (removed.length === 0 || isInsetContext()) return
  appendDropped(callsign, removed, latest)
}

/** Whether an aircraft stood at its newest sample, by the rule of that sample's source. */
function stoodAtNewest(observations: AircraftObservation[], { callsign, metadata }: AircraftTimeline): boolean {
  const newest = observations.at(-1)
  if (newest?.source === 'adsb') return isStoppedAdsb(newest)
  return isNewestStopped(observations, callsign, metadata.aircraftType)
}

/**
 * The samples of a run, at least one, with its end marked (`withRunEnd`). An ADS-B run ends on the source's clock, by which its
 * silence is judged: its last position was already some time old when it was received.
 */
function endedRun(
  run: AircraftObservation[],
  end: { stood: boolean; gone: boolean },
  now: number,
): AircraftObservation[] {
  const last = run[run.length - 1]
  const sinceMs = last.source === 'adsb' ? adsbSilenceMs(last, now) : now - last.receivedAt
  return withRunEnd(run, end, last.observedAt + sinceMs)
}

/**
 * Keeps the samples of one source that a drop is about to strip from a timeline, for the files saved later and for an
 * instant replay.
 */
export function keepDroppedRun(timeline: AircraftTimeline, source: AircraftDataSource, now: number): void {
  const { callsign, observations, lastSource, lastReceivedAt } = timeline
  noteTurnEnd(timeline, now)
  const ofAircraft = observations.filter(source === 'adsb' ? isAdsb : isOther)
  const stood = ofAircraft.at(-1)?.source === source && stoodAtNewest(ofAircraft, timeline)
  const run = asRecorded(observations.filter((obs) => obs.source === source))
  const limit = keptLimit(now)
  const kept = droppedOf(callsign, limit)
  const all = [...(kept?.observations ?? []), ...endedRun(run, { stood, gone: false }, now)]
  const sourceDroppedAt = run[run.length - 1].receivedAt
  const latest = { ...joinedMetadata(kept, timeline), lastSource, lastReceivedAt }
  keepDropped(callsign, { observations: all, ...latest, sourceDroppedAt }, limit)
}

/**
 * Keeps the recorded list of an aircraft about to be removed, for the files saved later and for an instant replay, its
 * last sample marked as the end the aircraft is gone after. In an inset only for one a source drop took samples from,
 * before or with this removal (`isDropped`). Called before the aircraft's resting height is forgotten, which tells
 * whether it stood.
 *
 * @returns The timeline to keep for diagnostic capture: the recorded one when a source drop took samples from the
 *   aircraft within MAX_OBSERVATION_AGE_MS, else the aircraft's own
 */
export function keepRemoved(timeline: AircraftTimeline, now: number, isDropped: boolean): AircraftTimeline {
  const { callsign, lastSource, lastReceivedAt } = timeline
  interruptLag(callsign)
  noteDrawn(callsign, now, null)
  const limit = keptLimit(now)
  const kept = droppedOf(callsign, limit)
  if (isInsetContext() && !kept && !isDropped) return timeline
  const hadDrop = isDropped || hadSourceDropWithin(callsign, now, MAX_OBSERVATION_AGE_MS)
  const recorded = recordedObservations(kept?.observations ?? [], asRecorded(timeline.observations))
  const observations = endedRun(recorded, { stood: stoodAtNewest(recorded, timeline), gone: true }, now)
  const sourceDroppedAt = hadDrop ? lastReceivedAt : null
  const metadata = joinedMetadata(kept, timeline)
  keepDropped(callsign, { observations, ...metadata, lastSource, lastReceivedAt, sourceDroppedAt }, limit)
  return hadDrop ? { ...timeline, ...metadata, observations, drawnWhole: true } : timeline
}

/**
 * The timelines as recorded (`getRecordedTimelines`), each with the lag live drew it with (`lagTrackOf`), and one with ADS-B
 * samples with which aircraft of its callsign live drew (`drawnTrackOf`). A recorded list
 * holds copies of the samples: what is decided once per sample (`stoppedSampleCache`, `stillSampleCache`) depends
 * on the samples before it, which are others in the live list.
 */
function buildRecordedTimelines(timelines: Map<string, AircraftTimeline>): Map<string, AircraftTimeline> {
  const recorded = new Map<string, AircraftTimeline>()
  const record = (timeline: AircraftTimeline, kept: DroppedAircraft | undefined) => {
    const live = asRecorded(timeline.observations)
    const observations = recordedObservations(kept?.observations ?? [], live).map((obs) => ({ ...obs }))
    const aircraft = { callsign: timeline.callsign, aircraftType: timeline.metadata.aircraftType }
    const measure: MeasureDelay = (samples, target) => measuredDelay(samples, target, aircraft).targetDelayMs
    const isTracked = hasDrawnTrack(timeline.callsign) && observations.some(isAdsb)
    // ADS-B samples break the other source's run into pieces, and a stop judged on a piece would stay with its samples
    const modelled = isTracked ? observations.map((obs) => ({ ...obs })) : observations
    const lagTrack = lagTrackOf(modelled, loggedLags(timeline.callsign), measure, isTracked)
    const metadata = joinedMetadata(kept, timeline)
    recorded.set(timeline.callsign, {
      ...timeline,
      ...metadata,
      observations,
      drawnWhole: true,
      lagTrack,
      ...(isTracked && { drawnTrack: drawnTrackOf(timeline.callsign) }),
    })
  }
  for (const [callsign, timeline] of timelines) {
    record(timeline, droppedOf(callsign, null))
  }
  for (const callsign of droppedCallsigns()) {
    const kept = droppedOf(callsign, null)
    if (!kept || timelines.has(callsign)) continue
    const { metadata, metadataBySource, lastSource, lastReceivedAt } = kept
    const latest = { metadata, metadataBySource, lastSource, lastReceivedAt }
    record({ callsign, observations: [], ...latest, lastListedAt: null }, kept)
  }
  return recorded
}

/** The recorded timelines last built, and what they were built from; null while none are kept. */
let keptRecording: {
  timelines: Map<string, AircraftTimeline>
  revision: number
  drawnRevision: number
  recorded: Map<string, AircraftTimeline>
} | null = null

/** Lets go of the recorded timelines last built. */
export function forgetKeptRecording(): void {
  keptRecording = null
}

/** The recorded timelines, built again only once the timelines map, or what is kept or written down beside it, is another. */
export function recordedTimelines(timelines: Map<string, AircraftTimeline>): Map<string, AircraftTimeline> {
  const revision = droppedRevision()
  const drawnRevision = drawnTracksRevision()
  const isSame = keptRecording?.revision === revision && keptRecording.drawnRevision === drawnRevision
  if (!isSame || keptRecording?.timelines !== timelines) {
    keptRecording = { timelines, revision, drawnRevision, recorded: buildRecordedTimelines(timelines) }
  }
  return keptRecording.recorded
}

/** The timelines a frame draws from: in buffer replay the recorded ones, else those given. */
export function drawnTimelines(timelines: Map<string, AircraftTimeline>): Map<string, AircraftTimeline> {
  return useReplayStore.getState().playbackMode === 'replay' ? recordedTimelines(timelines) : timelines
}

/**
 * Whether the window leaves an aircraft the store worked out for its frame at `now` undrawn (`isLeftOut`). In a recording what
 * live wrote down tells, where it did, and the store gives only what live drew.
 */
export function leavesOut(
  timelines: Map<string, AircraftTimeline>,
  { callsign, observationCount, reportedGroundspeed, heldAtDrop }: TimelineInterpolationResult,
  now: number,
): boolean {
  const reports = { count: observationCount, groundspeedKts: reportedGroundspeed, isHeldAtDrop: heldAtDrop }
  if (!isLeftOut(callsign, reports)) return false
  const timeline = drawnTimelines(timelines).get(callsign)
  return isLivePlayback() || !timeline || trackedFrame(timeline, now) === null
}
