/**
 * Taking a source's samples, or whole aircraft, out of the live timelines, with the hold that keeps an aircraft where it
 * was drawn.
 */

import type { StoreApi } from 'zustand'
import { AIRCRAFT_TIMEOUT } from '@/constants'
import { type HeldRemoval, type HeldUpdate, heldCallsigns, type SourceDrop } from '@/stores/heldUpdates'
import { updateDynamicDelayState } from '@/stores/timeline/displayDelay'
import { noteDrawnAircraft } from '@/stores/timeline/drawnSamples'
import type { PriorFrameState } from '@/stores/timeline/drawState'
import { keepDroppedRun, keepRemoved } from '@/stores/timeline/recordedTimelines'
import {
  forgetAircraftRest,
  insertByObservedAt,
  lastObservationOfSource,
  mergeObservationMetadata,
} from '@/stores/timeline/sampleAdmission'
import { type HeldMetadata, metadataOfSamples, metadataWithoutAdsb } from '@/stores/timeline/sourceMetadata'
import { isAdsb } from '@/stores/timeline/sourceTurn'
import type { AircraftTimelineStore } from '@/stores/timeline/storeState'
import { pilotToTimelineEntry, useVatsimStore, type VatsimTimelineEntry } from '@/stores/vatsimStore'
import type {
  AircraftDataSource,
  AircraftObservation,
  AircraftTimeline,
  DynamicDelayState,
} from '@/types/aircraft-timeline'

/** The timeline store, as the functions here read and write it. */
type TimelineStore = Pick<StoreApi<AircraftTimelineStore>, 'getState' | 'setState'>

/**
 * A timeline with one source's observations removed, or null when nothing is left.
 *
 * Args:
 *   timeline: The timeline to strip.
 *   source: The data source whose observations go.
 *   vatsimEntry: The aircraft's entry from the latest VATSIM pilot list, when VATSIM lists it.
 *     It becomes the newest observation but for ADS-B's (replacing any other stored point at or
 *     after its observedAt), so the aircraft carries on from VATSIM's latest position with that
 *     batch's receive time instead of timing out on older points.
 *     Every observation of the dropped source goes; a hold at its newest sample lives in the delay state
 *     (`dropHoldPoint`), never in the timeline. A drop of ADS-B takes the entry only when no other source has
 *     samples left: those are of the aircraft that is drawn, and may be newer.
 *
 * Returns:
 *   The stripped timeline with lastSource and lastReceivedAt re-derived from its newest
 *   observation, or null when no observation remains.
 */
function withoutSource(
  timeline: AircraftTimeline,
  source: AircraftDataSource,
  vatsimEntry: HeldUpdate | null,
): AircraftTimeline | null {
  let observations = timeline.observations.filter((observation) => observation.source !== source)
  // The aircraft goes on without anything ADS-B told of its namesake
  let held: HeldMetadata | undefined = source === 'adsb' ? metadataWithoutAdsb(timeline) : timeline
  const isLeftToOthers = source === 'adsb' && observations.length > 0
  if (vatsimEntry && !isLeftToOthers) {
    const seed = vatsimEntry.observation
    const isLeft = (stored: AircraftObservation) => isAdsb(stored) || stored.observedAt < seed.observedAt
    observations = insertByObservedAt(observations.filter(isLeft), seed)
    // The seed is a VATSIM report like any other: an aircraft vNAS named keeps vNAS's type
    held = mergeObservationMetadata(timeline.callsign, held, seed, vatsimEntry.metadata)
  }
  if (observations.length === 0) return null

  const newest = observations[observations.length - 1]
  return {
    ...timeline,
    observations,
    ...metadataOfSamples(held ?? timeline, observations),
    lastSource: newest.source,
    lastReceivedAt: newest.receivedAt,
  }
}

/** Where and when the last live frame drew an aircraft, from its delay state. */
interface LastDrawnFrame {
  displayTime: number | undefined
  position: PriorFrameState['lastRenderedPos']
  heightAboveGround: number | undefined
  /** Whether it was drawn from ADS-B samples */
  isAdsb: boolean
}

/**
 * The point a source drop holds an aircraft at (`DropHold`), when its VATSIM pilot record (the seed) is older by
 * observed time than that point: the dropped source's newest sample, and for an aircraft the last frame drew past it,
 * that sample at the last live frame's display time and drawn position, so the hold freezes display time where it is
 * and neither moves back. Making the hold and releasing it use one threshold: the aircraft stays where it was last drawn until a VATSIM
 * report is newer. Null without a pilot record, where the drop strips the source and holds nothing, when the
 * record is at least as new as the point, and when the last frame drew from ADS-B: that aircraft is seldom the pilot's.
 */
function dropHoldPoint(
  timeline: AircraftTimeline,
  source: AircraftDataSource,
  vatsimEntry: HeldUpdate | null,
  lastFrame: LastDrawnFrame,
): AircraftObservation | null {
  if (!vatsimEntry || lastFrame.isAdsb) return null
  const newestDropped = lastObservationOfSource(timeline.observations, source)
  if (!newestDropped) return null
  const point = drawnHoldPoint(newestDropped, lastFrame)
  return vatsimEntry.observation.observedAt < point.observedAt ? point : null
}

/**
 * The instant a drop holds an aircraft at: the dropped source's newest sample, or for an aircraft the last frame drew
 * past it, that sample at the frame's display time and position, and at the height above ground it drew, if any.
 */
function drawnHoldPoint(newestDropped: AircraftObservation, lastFrame: LastDrawnFrame): AircraftObservation {
  const { displayTime, position } = lastFrame
  if (displayTime === undefined || !position || displayTime <= newestDropped.observedAt) return newestDropped
  const { latitude, longitude, altitude } = position
  const heightAboveGround = lastFrame.heightAboveGround ?? newestDropped.heightAboveGround
  return { ...newestDropped, latitude, longitude, altitude, heightAboveGround, observedAt: displayTime }
}

/**
 * Build a lookup from callsign to that aircraft's entry in the latest VATSIM pilot list,
 * timed as that batch was (its update timestamp, and the time this client received it).
 *
 * Finds nothing when the dropped source is VATSIM itself, or when the pilot list is not
 * current: VATSIM is not polling (a non-Live vNAS environment, the RealTraffic data
 * source) or its last successful fetch is older than AIRCRAFT_TIMEOUT (fetch backoff).
 * A stale list would keep aircraft alive that VATSIM no longer reports.
 */
function vatsimEntryLookup(droppedSource: AircraftDataSource): (callsign: string) => VatsimTimelineEntry | undefined {
  const { allPilots, lastVatsimTimestamp, isPolling, lastUpdate } = useVatsimStore.getState()
  if (droppedSource === 'vatsim' || !isPolling || !lastUpdate) return () => undefined

  const batchReceivedAt = lastUpdate.getTime()
  if (Date.now() - batchReceivedAt > AIRCRAFT_TIMEOUT) return () => undefined

  const pilots = new Map(allPilots.map((pilot) => [pilot.callsign, pilot]))
  return (callsign) => {
    const pilot = pilots.get(callsign)
    return pilot ? pilotToTimelineEntry(pilot, lastVatsimTimestamp || batchReceivedAt, batchReceivedAt) : undefined
  }
}

/**
 * The drops of a source that come now: of each listed aircraft, or of all when none are listed, that has samples of the
 * source in its timeline or held for it, with its entry in the latest VATSIM pilot list as the seed.
 */
export function findDrops(
  store: TimelineStore,
  source: AircraftDataSource,
  callsigns: string[] | undefined,
): SourceDrop[] {
  const { timelines } = store.getState()
  const findVatsimEntry = vatsimEntryLookup(source)
  const at = Date.now()
  const held = new Set(heldCallsigns(source))
  const hasSource = (callsign: string) =>
    held.has(callsign) || timelines.get(callsign)?.observations.some((observation) => observation.source === source)
  return [...new Set(callsigns ?? [...timelines.keys(), ...held])]
    .filter(hasSource)
    .map((callsign) => ({ callsign, source, seed: findVatsimEntry(callsign) ?? null, at }))
}

/**
 * The delay state of an aircraft a drop stripped to `stripped`, with the drop's hold if it makes one. A drop of ADS-B
 * makes none, and leaves an earlier drop's hold to an aircraft that was not drawn from ADS-B.
 */
function delayAfterDrop(
  timeline: AircraftTimeline,
  stripped: AircraftTimeline,
  drop: SourceDrop,
  lastDelay: DynamicDelayState | undefined,
): DynamicDelayState {
  const newest = stripped.observations[stripped.observations.length - 1]
  const delay = updateDynamicDelayState(lastDelay, stripped.observations, newest.receivedAt, {
    callsign: drop.callsign,
    aircraftType: stripped.metadata.aircraftType,
  })
  const isAdsbDrawn = lastDelay?.lastClockOffsetMs !== undefined
  if (drop.source === 'adsb') return { ...delay, dropHold: isAdsbDrawn ? undefined : lastDelay?.dropHold }
  const holdPoint = dropHoldPoint(timeline, drop.source, drop.seed, {
    displayTime: lastDelay?.lastDisplayTime,
    position: lastDelay?.lastDrawnPosition,
    heightAboveGround: lastDelay?.lastDrawnHeightM,
    isAdsb: isAdsbDrawn,
  })
  return { ...delay, dropHold: holdPoint ? { point: holdPoint, since: drop.at } : undefined }
}

/**
 * Strips the dropped sources from the timelines as of each drop's own time, for live playback: an aircraft with a seed
 * or another source left keeps its timeline, and any other is removed. Everything it needs is in the drops.
 *
 * @returns The callsigns removed, which the caller announces
 */
export function applyDrops(store: TimelineStore, drops: SourceDrop[]): string[] {
  const state = store.getState()
  const { dynamicDelays } = state
  const timelines = new Map(state.timelines)
  const recentlyRemoved = new Map(state.recentlyRemoved)
  const lastKnownHeadings = new Map(state.lastKnownHeadings)
  const lastRenderedPositions = new Map(state.lastRenderedPositions)
  const updatedDelays = new Map(dynamicDelays)
  const reconciliationStates = new Map(state.reconciliationStates)
  const removedCallsigns: string[] = []
  let changed = false

  for (const drop of drops) {
    const { callsign, source, seed, at } = drop
    const timeline = timelines.get(callsign)
    if (!timeline?.observations.some((observation) => observation.source === source)) continue
    changed = true

    const stripped = withoutSource(timeline, source, seed)
    if (stripped) {
      keepDroppedRun(timeline, source, at)
      timelines.set(callsign, stripped)
      const delay = delayAfterDrop(timeline, stripped, drop, dynamicDelays.get(callsign))
      updatedDelays.set(callsign, delay)
      noteDrawnAircraft(stripped, at, delay)
      continue
    }

    const recorded = keepRemoved(timeline, at, true)
    forgetAircraftRest(callsign)
    timelines.delete(callsign)
    recentlyRemoved.set(callsign, { timeline: recorded, dynamicDelay: dynamicDelays.get(callsign), removedAt: at })
    lastKnownHeadings.delete(callsign)
    lastRenderedPositions.delete(callsign)
    updatedDelays.delete(callsign)
    reconciliationStates.delete(callsign)
    removedCallsigns.push(callsign)
  }

  // A hub disconnect for an aircraft with no vNAS observations changes nothing;
  // skip the store update so subscribers do not see fresh map identities.
  if (changed) {
    store.setState({
      timelines,
      recentlyRemoved,
      lastKnownHeadings,
      lastRenderedPositions,
      dynamicDelays: updatedDelays,
      reconciliationStates,
    })
  }
  return removedCallsigns
}

/**
 * Takes aircraft out of the timelines, each as of its own time, for live playback, and keeps what was recorded of them.
 *
 * @returns The callsigns that had a timeline, which the caller announces
 */
export function removeTimelines(store: TimelineStore, removals: HeldRemoval[]): string[] {
  const state = store.getState()
  const listed = removals.filter(({ callsign }) => state.timelines.has(callsign))
  if (listed.length === 0) return []
  const timelines = new Map(state.timelines)
  const recentlyRemoved = new Map(state.recentlyRemoved)
  const lastKnownHeadings = new Map(state.lastKnownHeadings)
  const lastRenderedPositions = new Map(state.lastRenderedPositions)
  const dynamicDelays = new Map(state.dynamicDelays)
  const reconciliationStates = new Map(state.reconciliationStates)
  for (const { callsign, at } of listed) {
    const timeline = timelines.get(callsign)
    if (!timeline) continue
    const recorded = keepRemoved(timeline, at, false)
    forgetAircraftRest(callsign)
    timelines.delete(callsign)
    recentlyRemoved.set(callsign, { timeline: recorded, dynamicDelay: dynamicDelays.get(callsign), removedAt: at })
    lastKnownHeadings.delete(callsign)
    lastRenderedPositions.delete(callsign)
    dynamicDelays.delete(callsign)
    reconciliationStates.delete(callsign)
  }
  store.setState({
    timelines,
    recentlyRemoved,
    lastKnownHeadings,
    lastRenderedPositions,
    dynamicDelays,
    reconciliationStates,
  })
  return listed.map(({ callsign }) => callsign)
}
