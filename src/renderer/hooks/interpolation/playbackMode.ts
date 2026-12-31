/**
 * Owns what happens between the frames of two playback modes, restarting what the last mode built up, and the removal of
 * aircraft no longer in the data from every per-aircraft state.
 */

import { clearContactHolds, forgetContactHold } from '@/hooks/interpolation/contactHold'
import { forgetNosewheel } from '@/hooks/interpolation/flareAttitude'
import {
  sharedContactStateRef,
  sharedInterpolatedStates,
  sharedRestOffsetStateRef,
  sharedTerrainStateRef,
} from '@/hooks/interpolation/frameState'
import { forgetHoverState, noteOtherTraffic } from '@/hooks/interpolation/hoverState'
import { clearLaneB, forgetLaneB } from '@/hooks/interpolation/laneB'
import { clearTimelineRates, forgetTimelineRates } from '@/hooks/interpolation/timelineState'
import { clearTypeRests, forgetTypeRest } from '@/hooks/interpolation/typeRest'
import type { getAircraftDataSource } from '@/hooks/useAircraftDataSource'
import { useAircraftTimelineStore } from '@/stores/aircraftTimelineStore'
import type { TimelineInterpolationResult } from '@/types/aircraft-timeline'
import { forgetPhases } from '@/utils/aircraft/flightPhaseDetector'
import { clearRaisedRest, clearRaisedRests } from '@/utils/aircraft/restingHeight'

/** Track playback mode to detect mode changes */
const sharedLastPlaybackModeRef = { current: 'live' as string }

/** The live timelines as the last frame found them, when it was a buffer replay's; null after any other frame */
const sharedReplayTimelinesRef: { current: { has(callsign: string): boolean } | null } = { current: null }

/** The callsigns the last frame drew from ADS-B samples */
const callsignsFromAdsb = new Set<string>()

/** Forget how an aircraft was drawn up to now: its rates, attitude, contact, and what its drawn height is easing from. */
function forgetDrawing(callsign: string): void {
  sharedTerrainStateRef.current.delete(callsign)
  forgetNosewheel(callsign)
  forgetTimelineRates(callsign)
  sharedContactStateRef.current.delete(callsign)
  forgetLaneB(callsign)
  forgetTypeRest(callsign)
  sharedRestOffsetStateRef.current.delete(callsign)
  forgetContactHold(callsign)
  forgetHoverState(callsign)
  clearRaisedRest(callsign)
}

/** Remove the aircraft no longer in the data, with all their per-aircraft state. */
export function removeStaleEntries(activeCallsigns: { has(callsign: string): boolean }): void {
  for (const callsign of sharedInterpolatedStates.keys()) {
    if (!activeCallsigns.has(callsign)) {
      sharedInterpolatedStates.delete(callsign)
      callsignsFromAdsb.delete(callsign)
      forgetDrawing(callsign)
    }
  }
}

/**
 * Before an aircraft's frame is worked out: forget how it was drawn up to now when it is redrawn at another place, or when
 * its callsign goes over to or from ADS-B, where it is seldom the same aircraft: then its flight phase as well.
 */
export function restartWhenRedrawn({ callsign, isRedrawn, isFromAdsb }: TimelineInterpolationResult): void {
  const isTakenOver = sharedInterpolatedStates.has(callsign) && callsignsFromAdsb.has(callsign) !== isFromAdsb
  if (isRedrawn || isTakenOver) forgetDrawing(callsign)
  if (isTakenOver) forgetPhases(callsign)
  if (isFromAdsb) callsignsFromAdsb.add(callsign)
  else callsignsFromAdsb.delete(callsign)
}

/**
 * On the first frame after a buffer replay, take out the aircraft that had no live timeline during it: the replay drew
 * them from what is kept of a source drop, so one that is back with the updates held meanwhile starts as new.
 */
function removeReplayOnlyEntries(currentMode: ReturnType<typeof getAircraftDataSource>['playbackMode']): void {
  const replayTimelines = sharedReplayTimelinesRef.current
  sharedReplayTimelinesRef.current = currentMode === 'replay' ? useAircraftTimelineStore.getState().timelines : null
  if (replayTimelines && currentMode !== 'replay') removeStaleEntries(replayTimelines)
}

/** Entering or leaving a playback mode: restart what the last mode's frames built up. */
export function handlePlaybackModeChange(currentMode: ReturnType<typeof getAircraftDataSource>['playbackMode']): void {
  const previousMode = sharedLastPlaybackModeRef.current

  noteOtherTraffic(currentMode !== previousMode)
  removeReplayOnlyEntries(currentMode)

  if (currentMode !== previousMode) {
    sharedLastPlaybackModeRef.current = currentMode
    const timelineStore = useAircraftTimelineStore.getState()
    // Entering or leaving replay is a seek: contact and what is taken off the drawn height restart as at first sight,
    // not from the last live frame's
    for (const state of sharedInterpolatedStates.values()) state.inContact = null
    // A running ease belongs to the last mode's display time
    for (const state of sharedTerrainStateRef.current.values()) state.transition = null
    sharedContactStateRef.current.clear()
    clearLaneB()
    clearTypeRests()
    sharedRestOffsetStateRef.current.clear()
    clearContactHolds()
    clearRaisedRests()

    if (currentMode === 'imported') {
      // Entering imported replay mode - timelines are already loaded by
      // replayStore.importReplay() which calls loadImportedTimelines() or loadReplaySnapshots()
      clearTimelineRates()
    } else if (currentMode === 'replay') {
      // Entering buffer replay mode - scrub through existing timeline
      // The timeline already has live observations, no need to load anything
      // Just clear rate tracking for fresh orientation
      clearTimelineRates()
    } else if (currentMode === 'live' && previousMode === 'imported') {
      // Returning to live mode from imported replay - clear the data
      // Live observations will start populating the timeline again
      timelineStore.clear()
    }
    // Note: Returning to live from buffer replay doesn't need to clear -
    // the timeline still has valid live observations
  }
}
