/**
 * Aircraft Timeline Store
 *
 * Central store for per-aircraft observation timelines.
 * Provides unified interpolation across all data sources (VATSIM, vNAS, RealTraffic).
 *
 * ## Key Concepts
 *
 * 1. **Observation Timeline**: Each aircraft maintains a buffer of recent
 *    position observations (up to 5 minutes), each tagged with when it was
 *    observed and from which source. What pruning takes out is kept apart for
 *    the replay buffer's duration (`droppedSamples.ts`), which no live frame reads.
 *
 * 2. **Display Delay**: Each source has a different delay (`SOURCE_DISPLAY_DELAYS`).
 *    The delay for an aircraft is determined by its most recent source.
 *
 * 3. **Interpolation**: At render time, we calculate displayTime = now - delay,
 *    find observations bracketing that time, and interpolate between them.
 *
 * 4. **Extrapolation**: If displayTime is beyond our newest observation, we
 *    extrapolate using groundspeed and track.
 *
 * @see types/aircraft-timeline.ts - Type definitions
 * @see constants/aircraft-timeline.ts - Configuration constants
 */

import { create } from 'zustand'
import { MAX_OBSERVATION_AGE_MS, PRUNE_INTERVAL, SOURCE_DISPLAY_DELAYS } from '@/constants'
import { KEPT_SAMPLES_MARGIN_MS } from '@/constants/replay'
import { getAircraftDataSource } from '@/hooks/useAircraftDataSource'
import {
  delayOnSteppedClock,
  isDelaySettled,
  settledDelay,
  updateDynamicDelayState,
} from '@/stores/timeline/displayDelay'
import {
  drawnList,
  isLivePlayback,
  noteDrawnAircraft,
  noteDrawnFrame,
  playedSamplesOfOneAircraft,
} from '@/stores/timeline/drawnSamples'
import { isAbsentFromRecording, isBeyondDrawRange } from '@/stores/timeline/frameClock'
import { lapsesBefore, lapsesBeforeEnds, lapsesBy } from '@/stores/timeline/heldLapses'
import { interpolateTimeline } from '@/stores/timeline/interpolateTimeline'
import { forgetReplayOnly } from '@/stores/timeline/loneReport'
import { admitHistories, type PushHistory } from '@/stores/timeline/pushHistory'
import {
  bufferDurationMs,
  drawnTimelines,
  forgetKeptRecording,
  keepPruned,
  keepRemoved,
  keptLimit,
  recordedTimelines,
} from '@/stores/timeline/recordedTimelines'
import {
  admitHeldUpdates,
  admitToTimeline,
  admitUpdates,
  carriedListedAt,
  forgetAircraftRest,
  insertByObservedAt,
  isStaleVatsimReport,
  logAdded,
  mergeObservationMetadata,
  recordObservationRest,
  type TimelineMaps,
} from '@/stores/timeline/sampleAdmission'
import { tracksOfFile } from '@/stores/timeline/savedTracks'
import { clearSourceClock, noteAnswers } from '@/stores/timeline/sourceClock'
import { applyDrops, findDrops, removeTimelines } from '@/stores/timeline/sourceDropRemoval'
import { drawnMetadata, metadataOfSamples } from '@/stores/timeline/sourceMetadata'
import { noteTurnEnd } from '@/stores/timeline/sourceTurn'
import type { AircraftTimelineStore, GraveyardEntry } from '@/stores/timeline/storeState'
import { survivesPrune } from '@/stores/timeline/timelineSurvival'
import { forgetStopDecisionsAfter } from '@/stores/timeline/vnasStillness'
import { isInsetContext } from '@/utils/tauriApi'
import type {
  AircraftMetadata,
  AircraftObservation,
  AircraftTimeline,
  TimelineInterpolationResult,
} from '../types/aircraft-timeline'
import { notifyAircraftRemoved } from './aircraftRemovalListeners'
import { interruptLag, interruptLags, noteLag } from './displayLagLog'
import { clearDropped, trimDropped } from './droppedSamples'
import {
  clearHeldUpdates,
  type HeldRemoval,
  type HeldUpdate,
  holdDrops,
  holdRemoval,
  holdUpdates,
  type SourceDrop,
  takeHeldRounds,
} from './heldUpdates'
import { pruneObservations } from './pruneObservations'
import { byObservedAt, byPlayedTime, importedPlayback, playedOnObservedTime, stretchAt } from './recordedObservations'
import { useReplayStore } from './replayStore'

// ============================================================================
// BROADCAST CALLBACK FOR INSET SYNCHRONIZATION
// ============================================================================
// The main app registers a callback to broadcast observations to insets.
// Insets don't register a callback, so they receive but don't re-broadcast.

type ObservationBroadcastCallback = (
  observations: Array<{
    callsign: string
    observation: AircraftObservation
    metadata: AircraftMetadata
  }>,
) => void

type RemovalBroadcastCallback = (callsigns: string[]) => void

type DropBroadcastCallback = (drops: SourceDrop[]) => void

type HistoryBroadcastCallback = (history: PushHistory) => void

type ClearBroadcastCallback = () => void

let observationBroadcastCallback: ObservationBroadcastCallback | null = null
let removalBroadcastCallback: RemovalBroadcastCallback | null = null
let dropBroadcastCallback: DropBroadcastCallback | null = null
let historyBroadcastCallback: HistoryBroadcastCallback | null = null
let clearBroadcastCallback: ClearBroadcastCallback | null = null

/**
 * Register callbacks for broadcasting observations/removals to insets.
 * Called by SettingsSharedWorkerService in main app context only.
 */
export function registerBroadcastCallbacks(
  onObservations: ObservationBroadcastCallback,
  onRemovals: RemovalBroadcastCallback,
): void {
  observationBroadcastCallback = onObservations
  removalBroadcastCallback = onRemovals
}

/**
 * Register the callback that sends source drops on to insets and remote browsers; null to send none. It is called with each batch of drops
 * once, when the batch comes (`applySourceDrops`), also during a buffer replay. Insets register none.
 */
export function registerDropBroadcastCallback(onDrops: DropBroadcastCallback | null): void {
  dropBroadcastCallback = onDrops
}

/**
 * Register the callback that hands a history this window added (`addHistory`) on to its insets; null to tell none. Only a
 * browser's page is sent a history and has insets; insets register none.
 */
export function registerHistoryBroadcastCallback(onHistory: HistoryBroadcastCallback | null): void {
  historyBroadcastCallback = onHistory
}

/**
 * Register the callback that empties insets when this window's timelines are cleared; null to tell none. It is called
 * at every `clear`, in any playback mode and also with no aircraft here, before the timelines empty. Insets register none.
 */
export function registerClearBroadcastCallback(onClear: ClearBroadcastCallback | null): void {
  clearBroadcastCallback = onClear
}

/**
 * Whether live updates stay out of the timelines for now, which they do outside live playback. In buffer replay they
 * are held and broadcast as they arrive; while an imported file's timelines are loaded they are dropped.
 */
function keptForLater(batch: HeldUpdate[]): boolean {
  const { playbackMode } = useReplayStore.getState()
  if (playbackMode === 'live') return false
  if (playbackMode === 'replay' && batch.length > 0) {
    // As long as they are kept once back in live, and never less than the live timelines keep, so that frames there draw
    // as if no replay had been open
    holdUpdates(batch, Math.max(bufferDurationMs() + KEPT_SAMPLES_MARGIN_MS, MAX_OBSERVATION_AGE_MS))
    observationBroadcastCallback?.(batch)
  }
  return true
}

/** Announce removed aircraft to insets and in-process listeners in one batch. */
function announceRemovals(callsigns: string[]): void {
  if (callsigns.length === 0) return
  removalBroadcastCallback?.(callsigns)
  notifyAircraftRemoved(callsigns)
}

/** The per-aircraft maps one frame updates, and which of them it changed */
interface FrameUpdate {
  positions: AircraftTimelineStore['lastRenderedPositions']
  reconciliations: AircraftTimelineStore['reconciliationStates']
  delays: AircraftTimelineStore['dynamicDelays']
  positionsChanged: boolean
  reconciliationsChanged: boolean
  delaysChanged: boolean
}

/**
 * Leave a skipped aircraft so that it comes back at its true place: without a rendered position or a reconciliation to
 * glide from and, in live playback, with its delay settled. The delay entry itself stays, since only a report creates
 * it, and a replay frame leaves it untouched. Nothing is marked changed for an aircraft that already is so.
 */
function skipAircraft(callsign: string, update: FrameUpdate): void {
  if (update.positions.delete(callsign)) update.positionsChanged = true
  if (update.reconciliations.delete(callsign)) update.reconciliationsChanged = true
  if (useReplayStore.getState().playbackMode !== 'live') return
  const delay = update.delays.get(callsign)
  if (!delay || isDelaySettled(delay)) return
  interruptLag(callsign)
  update.delays.set(callsign, settledDelay(delay))
  update.delaysChanged = true
}

/** Adds updates or histories to the timelines as `admit` does, in one change of the store. */
function storeUpdates<T extends { callsign: string }>(
  batch: T[],
  admit: (batch: T[], maps: TimelineMaps) => void,
): void {
  const { timelines, dynamicDelays, recentlyRemoved } = useAircraftTimelineStore.getState()
  const updated = { timelines: new Map(timelines), dynamicDelays: new Map(dynamicDelays) }
  admit(batch, updated)

  // Remove reappeared aircraft from graveyard
  let updatedGraveyard: Map<string, GraveyardEntry> | null = null
  for (const { callsign } of batch) {
    if (!recentlyRemoved.has(callsign)) continue
    updatedGraveyard ??= new Map(recentlyRemoved)
    updatedGraveyard.delete(callsign)
  }
  useAircraftTimelineStore.setState(updatedGraveyard ? { ...updated, recentlyRemoved: updatedGraveyard } : updated)
}

/**
 * Broadcasts an added observation to insets and remote browsers, with the type the source named, as the batch path relays
 * its batch: receivers remember it as that source's.
 */
function broadcastAdded(
  {
    callsign,
    observation,
    metadata,
  }: { callsign: string; observation: AircraftObservation; metadata: AircraftMetadata },
  ownMetadata: AircraftMetadata,
): void {
  observationBroadcastCallback?.([
    { callsign, observation, metadata: { ...ownMetadata, aircraftType: metadata.aircraftType } },
  ])
}

export const useAircraftTimelineStore = create<AircraftTimelineStore>((set, get) => ({
  timelines: new Map(),
  recentlyRemoved: new Map(),
  lastKnownHeadings: new Map(),
  lastRenderedPositions: new Map(),
  dynamicDelays: new Map(),
  reconciliationStates: new Map(),
  pruneTimer: null,
  loads: 0,

  /**
   * Add a single observation for an aircraft
   */
  addObservation: (callsign, observation, metadata) => {
    if (keptForLater([{ callsign, observation, metadata }])) return
    noteAnswers([{ observation }])

    const { timelines, dynamicDelays } = get()
    const existing = timelines.get(callsign)
    noteTurnEnd(existing, observation.receivedAt)

    // Merge metadata to preserve VATSIM flight plan data when vNAS provides positions
    const mergedMetadata = mergeObservationMetadata(callsign, existing, observation, metadata)

    let observations: AircraftObservation[]
    let pruned = false
    let clockStepMs = 0

    if (existing) {
      // A VATSIM report not newer than the newest stored observation: keep the metadata only (the batch path also
      // records it in lastListedAt)
      if (isStaleVatsimReport(existing.observations, observation)) {
        const updated = new Map(timelines)
        updated.set(callsign, { ...existing, ...mergedMetadata })
        noteDrawnAircraft(existing, observation.receivedAt, dynamicDelays.get(callsign))
        set({ timelines: updated })
        return
      }

      // Check if this observation is too close to the last one from the same source
      const admitted = admitToTimeline(existing, observation)
      if (!admitted) {
        // Too close, skip this observation but update metadata.
        // Preserve existing lastSource — the dropped observation didn't actually
        // contribute a position, so its source shouldn't be propagated. Matches
        // the batch path's behavior at the equivalent skip site.
        const updated = new Map(timelines)
        updated.set(callsign, { ...existing, ...mergedMetadata, lastReceivedAt: observation.receivedAt })
        noteDrawnAircraft(existing, observation.receivedAt, dynamicDelays.get(callsign))
        set({ timelines: updated })
        return
      }

      // Add to existing timeline
      clockStepMs = admitted.clockStepMs
      forgetStopDecisionsAfter(admitted.stored, observation)
      observations = insertByObservedAt(admitted.stored, observation)

      // Prune old observations by age (and hard cap)
      const pruneResult = pruneObservations(observations, observation.receivedAt)
      observations = pruneResult.pruned
      pruned = pruneResult.removed.length > 0
      keepPruned(callsign, pruneResult, {
        ...mergedMetadata,
        lastSource: observation.source,
        lastReceivedAt: observation.receivedAt,
      })
    } else {
      // New aircraft
      observations = [observation]
    }
    const ownMetadata = drawnMetadata(mergedMetadata, observation.source)
    recordObservationRest(callsign, observation, ownMetadata.aircraftType)

    // Update dynamic delay state
    const dynamicDelay = updateDynamicDelayState(
      delayOnSteppedClock(dynamicDelays.get(callsign), clockStepMs),
      observations,
      observation.receivedAt,
      {
        callsign,
        aircraftType: mergedMetadata.metadata.aircraftType,
      },
    )

    logAdded({ callsign, observation, metadata }, existing, { observations, pruned, dynamicDelay })

    const added: AircraftTimeline = {
      callsign,
      observations,
      ...metadataOfSamples(mergedMetadata, observations),
      lastSource: observation.source,
      lastReceivedAt: observation.receivedAt,
      lastListedAt: carriedListedAt(existing),
    }
    const updated = new Map(timelines).set(callsign, added)
    noteDrawnAircraft(added, observation.receivedAt, dynamicDelay)
    const updatedDelays = new Map(dynamicDelays)
    updatedDelays.set(callsign, dynamicDelay)

    // Remove from graveyard if aircraft reappeared
    const { recentlyRemoved } = get()
    if (recentlyRemoved.has(callsign)) {
      const updatedGraveyard = new Map(recentlyRemoved)
      updatedGraveyard.delete(callsign)
      set({ timelines: updated, dynamicDelays: updatedDelays, recentlyRemoved: updatedGraveyard })
    } else {
      set({ timelines: updated, dynamicDelays: updatedDelays })
    }

    broadcastAdded({ callsign, observation, metadata }, ownMetadata)
  },

  /**
   * Add a batch of observations (more efficient for snapshots)
   */
  addObservationBatch: (batch) => {
    if (keptForLater(batch)) return
    noteAnswers(batch)
    storeUpdates(batch, admitUpdates)

    // Broadcast observations to insets (if callback registered by main app)
    if (observationBroadcastCallback && batch.length > 0) {
      observationBroadcastCallback(batch)
    }
  },

  addHistory: (history) => {
    if (!isLivePlayback()) return
    storeUpdates(history.aircraft, admitHistories)
    historyBroadcastCallback?.(history)
  },

  releaseHeldUpdates: () => {
    forgetKeptRecording()
    forgetReplayOnly(get().timelines)
    interruptLags()
    const removed = new Set<string>()
    const remove = (removals: HeldRemoval[]) => {
      for (const callsign of removeTimelines(useAircraftTimelineStore, removals)) removed.add(callsign)
    }
    const rounds = takeHeldRounds()
    // All before the first round: later rounds hold earlier answers
    noteAnswers(rounds.flatMap(({ updates }) => updates))
    // The updates were broadcast when they arrived
    for (const round of rounds) {
      // Nothing was pruned while the replay was open, so what left then goes now
      remove(lapsesBefore(get().timelines, round))
      if (round.updates.length > 0) storeUpdates(round.updates, admitHeldUpdates)
      remove(lapsesBeforeEnds(get().timelines, round))
      for (const callsign of applyDrops(useAircraftTimelineStore, round.drops)) removed.add(callsign)
      remove(round.removals)
    }
    remove(lapsesBy(get().timelines, Date.now()))
    // One that came back is not announced: other screens would remove it, and vnasStore would forget its speeds
    const { timelines } = get()
    announceRemovals([...removed].filter((callsign) => !timelines.has(callsign)))
    get().pruneStaleAircraft()
  },

  removeAircraft: (callsign) => {
    const { playbackMode } = useReplayStore.getState()
    if (playbackMode === 'imported') return
    const removal = { callsign, at: Date.now() }
    if (playbackMode === 'replay') holdRemoval(removal)
    else announceRemovals(removeTimelines(useAircraftTimelineStore, [removal]))
  },

  /**
   * Drop every observation contributed by one source.
   *
   * Whether VATSIM also reports an aircraft is decided from the latest VATSIM pilot
   * list, not from the stored observations: during a long vNAS stream the VATSIM
   * points are skipped or pruned. An aircraft VATSIM lists keeps its timeline,
   * stripped of the source and seeded with an observation from the latest VATSIM
   * batch, provided VATSIM is polling and that batch is younger than AIRCRAFT_TIMEOUT.
   * Otherwise a timeline left with no observations is removed exactly as
   * removeAircraft removes it, and one that still holds other sources keeps them,
   * with lastSource/lastReceivedAt and its dynamicDelays entry re-derived from the newest survivor.
   * What is stripped is kept with the aircraft's pruned samples, for the files saved later and for an instant replay
   * (`getRecordedTimelines`).
   * Removals are announced to insets and listeners in one batch. During a buffer replay the timelines stay as they are:
   * the drop, with who it takes and their VATSIM entries found now, is held for `releaseHeldUpdates`. An imported
   * file's timelines keep their recorded sources, and the drop is ignored.
   */
  dropSourceObservations: (source, callsigns) => {
    get().applySourceDrops(findDrops(useAircraftTimelineStore, source, callsigns))
  },

  applySourceDrops: (drops) => {
    const { playbackMode } = useReplayStore.getState()
    if (playbackMode === 'imported' || drops.length === 0) return
    dropBroadcastCallback?.(drops)
    if (playbackMode === 'replay') holdDrops(drops)
    else announceRemovals(applyDrops(useAircraftTimelineStore, drops))
  },

  /**
   * Remove aircraft that haven't received updates recently (`survivesPrune`)
   */
  pruneStaleAircraft: () => {
    // Skip pruning in replay/imported modes — all data is historical
    const playbackMode = useReplayStore.getState().playbackMode
    if (playbackMode !== 'live') return

    const {
      timelines,
      recentlyRemoved,
      lastKnownHeadings,
      lastRenderedPositions,
      dynamicDelays,
      reconciliationStates,
    } = get()
    const now = Date.now()
    const limit = keptLimit(now)
    if (limit) trimDropped(limit)
    // A recording built for a file is not held on to: it is a copy of every sample
    forgetKeptRecording()
    const removedCallsigns: string[] = []

    const updatedTimelines = new Map(timelines)
    const updatedGraveyard = new Map(recentlyRemoved)
    const updatedHeadings = new Map(lastKnownHeadings)
    const updatedPositions = new Map(lastRenderedPositions)
    const updatedDelays = new Map(dynamicDelays)
    const updatedReconciliations = new Map(reconciliationStates)

    // Move timed-out aircraft to graveyard
    for (const [callsign, timeline] of timelines) {
      if (survivesPrune(timeline, now)) {
        noteDrawnAircraft(timeline, now, dynamicDelays.get(callsign))
      } else {
        const recorded = keepRemoved(timeline, now, false)
        forgetAircraftRest(callsign)
        updatedTimelines.delete(callsign)
        updatedGraveyard.set(callsign, {
          timeline: recorded,
          dynamicDelay: dynamicDelays.get(callsign),
          removedAt: now,
        })
        updatedHeadings.delete(callsign)
        updatedPositions.delete(callsign)
        updatedDelays.delete(callsign)
        updatedReconciliations.delete(callsign)
        removedCallsigns.push(callsign)
      }
    }

    // Purge graveyard entries older than MAX_OBSERVATION_AGE_MS
    for (const [callsign, entry] of recentlyRemoved) {
      if (now - entry.removedAt > MAX_OBSERVATION_AGE_MS) {
        updatedGraveyard.delete(callsign)
      }
    }

    const graveyardChanged = updatedGraveyard.size !== recentlyRemoved.size

    if (removedCallsigns.length > 0 || graveyardChanged) {
      set({
        timelines: updatedTimelines,
        recentlyRemoved: updatedGraveyard,
        lastKnownHeadings: updatedHeadings,
        lastRenderedPositions: updatedPositions,
        dynamicDelays: updatedDelays,
        reconciliationStates: updatedReconciliations,
      })

      // Broadcast removals to insets (if callback registered by main app)
      if (removedCallsigns.length > 0 && removalBroadcastCallback) {
        removalBroadcastCallback(removedCallsigns)
      }

      // Notify in-process subscribers (e.g., vnasStore) so they can clean up
      // their per-aircraft state.
      notifyAircraftRemoved(removedCallsigns)
    }
  },

  /**
   * Start the periodic prune timer
   */
  startPruneTimer: () => {
    const { pruneTimer } = get()
    if (pruneTimer) return

    const timer = setInterval(() => {
      get().pruneStaleAircraft()
    }, PRUNE_INTERVAL)

    set({ pruneTimer: timer })
  },

  /**
   * Stop the periodic prune timer
   */
  stopPruneTimer: () => {
    const { pruneTimer } = get()
    if (pruneTimer) {
      clearInterval(pruneTimer)
      set({ pruneTimer: null })
    }
  },

  /**
   * Clear all timelines, here and in the insets
   */
  clear: () => {
    clearBroadcastCallback?.()
    clearHeldUpdates()
    clearDropped()
    clearSourceClock()
    forgetKeptRecording()
    for (const callsign of get().timelines.keys()) forgetAircraftRest(callsign)
    set({
      timelines: new Map(),
      recentlyRemoved: new Map(),
      lastKnownHeadings: new Map(),
      lastRenderedPositions: new Map(),
      dynamicDelays: new Map(),
      reconciliationStates: new Map(),
    })
  },

  clearInterpolationState: () => {
    set({
      lastRenderedPositions: new Map(),
      reconciliationStates: new Map(),
    })
  },

  /**
   * Get interpolated state for a single aircraft
   *
   * NOTE: This is a pure getter - it does NOT update lastKnownHeadings.
   * Use getInterpolatedStates() for the main rendering loop, which
   * batches heading updates efficiently.
   */
  getInterpolatedState: (callsign, now) => {
    const { timelines, lastKnownHeadings, reconciliationStates, lastRenderedPositions, dynamicDelays } = get()
    const timeline = drawnTimelines(timelines).get(callsign)
    if (!timeline || isAbsentFromRecording(timeline, now, dynamicDelays.get(callsign))) return null

    const result = interpolateTimeline(timeline, now, {
      lastKnownHeading: lastKnownHeadings.get(callsign) ?? null,
      reconciliation: reconciliationStates.get(callsign),
      lastRenderedPos: lastRenderedPositions.get(callsign),
      dynamicDelay: dynamicDelays.get(callsign),
    })

    // Return result without mutating store state
    // Heading/reconciliation/dynamicDelay updates are only applied by getInterpolatedStates() batch operation
    return result?.result ?? null
  },

  /**
   * Get interpolated states for the aircraft that can be drawn in the range, or for all of them when it is null.
   *
   * An aircraft beyond the range (`isBeyondDrawRange`), or gone from a recording (`isAbsentFromRecording`), costs only
   * the test. Its timeline, last known heading and learned resting height stay; what a later frame would glide from
   * does not (`skipAircraft`). One with a single report that moves is given: the window leaves it out (`leavesOut`).
   */
  getInterpolatedStates: (now, range) => {
    const { timelines, lastKnownHeadings, lastRenderedPositions, dynamicDelays, reconciliationStates } = get()
    const results = new Map<string, TimelineInterpolationResult>()
    const updatedHeadings = new Map(lastKnownHeadings)
    const update: FrameUpdate = {
      positions: new Map(lastRenderedPositions),
      reconciliations: new Map(reconciliationStates),
      delays: new Map(dynamicDelays),
      positionsChanged: false,
      reconciliationsChanged: false,
      delaysChanged: false,
    }
    let headingsChanged = false
    const isRecordingLag = isLivePlayback() && !isInsetContext()
    if (isRecordingLag) noteDrawnFrame(timelines, dynamicDelays, now)

    for (const [callsign, timeline] of drawnTimelines(timelines)) {
      const dynamicDelay = dynamicDelays.get(callsign)
      const isAbsent = isAbsentFromRecording(timeline, now, dynamicDelay)
      if (isAbsent || (range && isBeyondDrawRange(timeline, now, range, dynamicDelay))) {
        skipAircraft(callsign, update)
        continue
      }
      const lastKnownHeading = lastKnownHeadings.get(callsign) ?? null
      const reconciliation = reconciliationStates.get(callsign)
      const interpolation = interpolateTimeline(timeline, now, {
        lastKnownHeading,
        reconciliation,
        lastRenderedPos: lastRenderedPositions.get(callsign),
        dynamicDelay,
      })

      if (interpolation) {
        results.set(callsign, interpolation.result)

        // Track heading updates
        if (interpolation.newLastKnownHeading !== lastKnownHeading) {
          updatedHeadings.set(callsign, interpolation.newLastKnownHeading)
          headingsChanged = true
        }

        // Update last rendered position for next frame
        const { latitude, longitude, altitude } = interpolation.result
        const prevPos = lastRenderedPositions.get(callsign)
        if (
          !prevPos ||
          prevPos.latitude !== latitude ||
          prevPos.longitude !== longitude ||
          prevPos.altitude !== altitude
        ) {
          update.positions.set(callsign, { latitude, longitude, altitude })
          update.positionsChanged = true
        }

        // Update reconciliation state
        if (interpolation.newReconciliation !== reconciliation) {
          if (interpolation.newReconciliation) {
            update.reconciliations.set(callsign, interpolation.newReconciliation)
          } else {
            update.reconciliations.delete(callsign)
          }
          update.reconciliationsChanged = true
        }

        // Save the dynamic delay state every frame, even when the delay itself is steady:
        // applyDelayTransition rate-limits by the time since lastUpdateTime, so a stale
        // lastUpdateTime would let the first change after a steady period jump in one frame.
        if (interpolation.newDynamicDelay) {
          update.delays.set(callsign, interpolation.newDynamicDelay)
          update.delaysChanged = true
          if (isRecordingLag) noteLag(callsign, now, now - interpolation.result.displayTime)
        }
      }
    }

    // Batch update state if anything changed
    if (headingsChanged || update.positionsChanged || update.reconciliationsChanged || update.delaysChanged) {
      set({
        lastKnownHeadings: headingsChanged ? updatedHeadings : lastKnownHeadings,
        lastRenderedPositions: update.positionsChanged ? update.positions : lastRenderedPositions,
        reconciliationStates: update.reconciliationsChanged ? update.reconciliations : reconciliationStates,
        dynamicDelays: update.delaysChanged ? update.delays : dynamicDelays,
      })
    }

    return results
  },

  /**
   * Get the raw timeline for an aircraft (for debugging)
   */
  getTimeline: (callsign) => {
    return get().timelines.get(callsign)
  },

  getRecordedTimelines: () => {
    const { timelines } = get()
    // An open file's timelines are its recording
    if (useReplayStore.getState().playbackMode === 'imported') return timelines
    const limit = keptLimit(Date.now())
    if (limit) trimDropped(limit)
    return recordedTimelines(timelines)
  },

  getShownObservations: (callsign) => {
    const timeline = drawnTimelines(get().timelines).get(callsign)
    if (!timeline) return undefined
    const { timestamp, playbackMode } = getAircraftDataSource()
    if (playbackMode !== 'live') {
      return playedSamplesOfOneAircraft(timeline, stretchAt(timeline.observations, timestamp).samples, timestamp)
    }
    return drawnList(timeline, Date.now(), get().dynamicDelays.get(callsign) ?? null).observations
  },

  /**
   * Get the data loading status for the overlay.
   * Returns whether we have aircraft in range and whether any are ready to render.
   */
  getDataLoadingStatus: () => {
    const { timelines } = get()
    let hasAircraftInRange = false
    let hasReadyAircraft = false

    for (const timeline of timelines.values()) {
      if (timeline.observations.length >= 1) {
        hasAircraftInRange = true
      }
      if (timeline.observations.length >= 2) {
        hasReadyAircraft = true
        break // Found a ready aircraft, no need to continue
      }
    }

    return { hasAircraftInRange, hasReadyAircraft }
  },

  /**
   * Load all replay snapshots into the timeline store.
   * Converts each snapshot into observations for all aircraft.
   */
  loadReplaySnapshots: (snapshots) => {
    // Clear existing data
    get().clear()
    set({ loads: get().loads + 1 })

    if (snapshots.length === 0) return

    // Build timelines from all snapshots
    const timelines = new Map<string, AircraftTimeline>()

    for (const snapshot of snapshots) {
      const snapshotTime = snapshot.timestamp

      for (const state of snapshot.aircraftStates) {
        const callsign = state.callsign

        // Create observation from serialized state
        // Use extended fields if available (newer exports include these)
        const observation: AircraftObservation = {
          latitude: state.latitude,
          longitude: state.longitude,
          altitude: state.altitude,
          heading: state.heading,
          groundspeed: state.groundspeed,
          groundTrack: state.groundTrack ?? null,
          headingIsTrue: false, // Assume not true heading for VATSIM data
          onGround: state.onGround === 1 ? true : state.onGround === 0 ? false : null,
          pitch: null, // Not available in replay data
          roll: state.roll ?? null,
          verticalRate: state.baroRate ?? null,
          source: 'replay',
          observedAt: snapshotTime,
          receivedAt: snapshotTime,
          displayDelay: SOURCE_DISPLAY_DELAYS.replay, // No delay for replay - we're scrubbing through historical data
        }

        const metadata: AircraftMetadata = {
          cid: state.cid,
          aircraftType: state.aircraftType,
          transponder: state.transponder,
          departure: state.departure,
          arrival: state.arrival,
        }

        const existing = timelines.get(callsign)
        if (existing) {
          // Add to existing timeline
          existing.observations.push(observation)
          existing.metadata = metadata
          existing.lastSource = 'replay'
          existing.lastReceivedAt = snapshotTime
        } else {
          // Create new timeline
          timelines.set(callsign, {
            callsign,
            observations: [observation],
            metadata,
            lastSource: 'replay',
            lastReceivedAt: snapshotTime,
            lastListedAt: null,
          })
        }
      }
    }

    // Order by observed time, as every reader takes a timeline
    for (const timeline of timelines.values()) timeline.observations.sort(byObservedAt)

    set({ timelines, lastKnownHeadings: new Map() })
  },

  loadImportedTimelines: (serialized) => {
    get().clear()
    set({ loads: get().loads + 1 })

    if (serialized.length === 0) return

    const timelines = new Map<string, AircraftTimeline>()

    for (const entry of serialized) {
      const tracks = tracksOfFile(entry)
      // Normalize observations for imported playback, but for an aircraft played by what live wrote down of it, whose
      // samples stand as an instant replay has them:
      // - Set receivedAt = observedAt so the interpolation anchor math works
      //   (interpolateTimeline computes: displayTime = oldest.observedAt + (now - oldest.receivedAt) - delay)
      //   With receivedAt = observedAt and delay = 0, displayTime = now, which is what we want.
      // - Set displayDelay = 0 (no delay for scrubbing historical data)
      // - Order by observed time (`byPlayedTime`): older builds recorded a late sample where it arrived
      const normalizedObs = tracks ? entry.observations : playedOnObservedTime(byPlayedTime(entry.observations))
      for (const obs of normalizedObs) recordObservationRest(entry.callsign, obs, entry.metadata.aircraftType)

      timelines.set(entry.callsign, {
        callsign: entry.callsign,
        ...(tracks ? { observations: normalizedObs, drawnWhole: true, ...tracks } : importedPlayback(normalizedObs)),
        metadata: { ...entry.metadata },
        metadataBySource: entry.metadataBySource,
        lastSource: entry.lastSource,
        lastReceivedAt: entry.lastReceivedAt,
        lastListedAt: null,
      })
    }

    set({ timelines, lastKnownHeadings: new Map() })
  },

  /**
   * Get the time range of loaded replay data.
   */
  getReplayTimeRange: () => {
    const { timelines } = get()
    if (timelines.size === 0) return null

    let minTime = Infinity
    let maxTime = -Infinity

    for (const timeline of timelines.values()) {
      for (const obs of timeline.observations) {
        if (obs.observedAt < minTime) minTime = obs.observedAt
        if (obs.observedAt > maxTime) maxTime = obs.observedAt
      }
    }

    if (minTime === Infinity || maxTime === -Infinity) return null

    return { start: minTime, end: maxTime }
  },
}))
