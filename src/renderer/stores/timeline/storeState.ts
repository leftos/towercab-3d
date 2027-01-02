/**
 * The shape of the aircraft timeline store: its state and its actions, as types only, so that code beside the store can
 * name them without loading it.
 */
import type { SourceDrop } from '@/stores/heldUpdates'
import type { ReconciliationState } from '@/stores/timeline/drawState'
import type { PushHistory } from '@/stores/timeline/pushHistory'
import type {
  AircraftDataSource,
  AircraftMetadata,
  AircraftObservation,
  AircraftTimeline,
  DrawRange,
  DynamicDelayState,
  TimelineInterpolationResult,
} from '@/types/aircraft-timeline'
import type { SerializedTimeline } from '@/types/diagnostic'
import type { VatsimSnapshot } from '@/types/replay'

/** A removed timeline kept for diagnostic export */
export interface GraveyardEntry {
  timeline: AircraftTimeline
  dynamicDelay: DynamicDelayState | undefined
  removedAt: number
}

export interface AircraftTimelineStore {
  // State
  timelines: Map<string, AircraftTimeline>

  // Recently removed timelines kept for diagnostic capture
  recentlyRemoved: Map<string, GraveyardEntry>

  // Per-aircraft last known good heading (for when current heading is unreliable)
  lastKnownHeadings: Map<string, number>

  // Per-aircraft last rendered position (for starting new reconciliations)
  lastRenderedPositions: Map<
    string,
    {
      latitude: number
      longitude: number
      altitude: number
    }
  >

  // Per-aircraft display delay, saved every frame. Kept apart from `timelines` so the per-frame save does not
  // replace the timelines map and wake its subscribers when no observation arrived.
  dynamicDelays: Map<string, DynamicDelayState>

  // Per-aircraft reconciliation state for smooth transitions.
  // Tracks what 'after' observation we're interpolating toward and where we started from.
  reconciliationStates: Map<string, ReconciliationState>

  // Prune timer
  pruneTimer: number | null

  // Actions - called by data sources
  addObservation: (callsign: string, observation: AircraftObservation, metadata: AircraftMetadata) => void

  addObservationBatch: (
    observations: Array<{
      callsign: string
      observation: AircraftObservation
      metadata: AircraftMetadata
    }>,
  ) => void

  /**
   * Put the earlier samples of aircraft being pushed back, which the main window sends a window that has just opened,
   * into the timelines, between the live reports that came before them. Outside live playback nothing happens.
   */
  addHistory: (history: PushHistory) => void

  /**
   * Apply the live updates, source drops and removals held during a buffer replay in the order they came, without broadcasting
   * the updates again, then prune the aircraft that are stale by now, so no frame draws one that left during the replay.
   * Removals are announced here, except of an aircraft that came back. For live playback.
   */
  releaseHeldUpdates: () => void

  /**
   * Remove an aircraft, and announce it. During a buffer replay the removal is held, and takes effect on the return to
   * live as if applied when it came; with an imported file open it is ignored.
   */
  removeAircraft: (callsign: string) => void

  /**
   * Drop every observation contributed by one data source, for the listed
   * callsigns or for all aircraft when none are listed. During a buffer replay the
   * drop is held, and takes effect on the return to live as if applied when it
   * came; with an imported file open it is ignored.
   * An aircraft the latest VATSIM pilot list reports keeps its timeline, seeded
   * with a fresh VATSIM observation. Otherwise a timeline left with no
   * observations is removed as removeAircraft removes it, and one that still
   * holds other sources keeps them and re-derives its newest-observation fields
   * from the newest survivor.
   */
  dropSourceObservations: (source: AircraftDataSource, callsigns?: string[]) => void

  /**
   * Take source drops whose aircraft and seeds are already found: here by `dropSourceObservations`, or by the main
   * window for an inset. They are sent on through the registered drop callback, then applied, with their removals
   * announced, or held during a buffer replay. With an imported file open, or no drops, nothing happens.
   */
  applySourceDrops: (drops: SourceDrop[]) => void

  pruneStaleAircraft: () => void
  startPruneTimer: () => void
  stopPruneTimer: () => void
  clear: () => void

  /** How many times timelines were loaded in place of what was there (`loadImportedTimelines`, `loadReplaySnapshots`) */
  loads: number

  // Getters - called by rendering
  getInterpolatedState: (callsign: string, now: number) => TimelineInterpolationResult | null
  /**
   * One frame's interpolated state of every aircraft that can be drawn in `range`; null works out every aircraft. An
   * aircraft beyond the range is left out before its position is worked out: its last rendered position and
   * reconciliation are dropped, and in live playback its display delay is settled at its target.
   */
  getInterpolatedStates: (now: number, range: DrawRange | null) => Map<string, TimelineInterpolationResult>
  getTimeline: (callsign: string) => AircraftTimeline | undefined
  /**
   * The timelines as a file saved now has them: every aircraft of the replay buffer's duration, also one no longer live,
   * with its recorded list, drawn whole: its live samples and those that left the timeline (pruned, dropped with their
   * source, or removed with the aircraft). An open file's are as they were loaded. The map is the same object while
   * neither the timelines nor the kept samples change, until the next prune. A buffer-replay frame draws from it; no
   * live frame reads it.
   */
  getRecordedTimelines: () => Map<string, AircraftTimeline>
  /**
   * The observations an aircraft is shown from now: in live playback its drawn list, a drop hold's point included;
   * in buffer replay its recorded list (`getRecordedTimelines`), and in imported playback its stored one.
   */
  getShownObservations: (callsign: string) => AircraftObservation[] | undefined

  /**
   * Get the data loading status for the overlay.
   * Returns whether we have aircraft in range and whether any are ready to render.
   */
  getDataLoadingStatus: () => {
    /** True if at least one aircraft is in range (has any observations) */
    hasAircraftInRange: boolean
    /** True if at least one aircraft has 2+ observations (ready to interpolate) */
    hasReadyAircraft: boolean
  }

  /**
   * Clear interpolation state (lastRenderedPositions and reconciliationStates).
   * Called when seeking/scrubbing to force aircraft to jump to the correct position
   * instead of smoothly transitioning from the old position.
   */
  clearInterpolationState: () => void

  // Replay support
  /**
   * Load serialized timelines into the store for imported replay playback.
   * Clears existing data and populates timelines from SerializedTimeline[].
   * Used for both v2 replay imports and diagnostic imports.
   */
  loadImportedTimelines: (serialized: SerializedTimeline[]) => void

  /**
   * Load legacy v1 replay snapshots into the timeline store.
   * Converts lossy VatsimSnapshot[] into observation timelines.
   * Used only for backward compatibility with v1 export files.
   */
  loadReplaySnapshots: (snapshots: VatsimSnapshot[]) => void

  /**
   * Get the time range of loaded replay data.
   * Returns null if no replay data is loaded.
   */
  getReplayTimeRange: () => { start: number; end: number } | null
}
