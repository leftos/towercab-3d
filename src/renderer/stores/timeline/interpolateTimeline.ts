/**
 * One aircraft's interpolated state for one frame, from its timeline and what earlier frames left.
 */

import { FEET_TO_METERS } from '@/constants'
import { findBracketingObservations, indexOfObservation } from '@/stores/observationSearch'
import { stoodUntilEnd } from '@/stores/recordedObservations'
import { useReplayStore } from '@/stores/replayStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { bracketAltitude, bracketPriorFrame, withBracketGap } from '@/stores/timeline/bracketGaps'
import { delayAfterFrame, displayDelayFor } from '@/stores/timeline/displayDelay'
import {
  drawingGroundFlag,
  drawnHeightAboveGround,
  isSourceGroundCurrent,
  reportedAirborneOf,
  sourceGroundHeightAt,
} from '@/stores/timeline/drawnHeight'
import { drawnList } from '@/stores/timeline/drawnSamples'
import {
  lastDrawnDisplayTime,
  type PriorFrameState,
  priorOnClock,
  type ReconciliationState,
} from '@/stores/timeline/drawState'
import { frameBracket } from '@/stores/timeline/frameBracket'
import {
  anchorSampleOf,
  bracketGroundTrack,
  bracketRates,
  frameDisplayTime,
  frameTiming,
  rampStartDisplayTime,
  reconciliationFraction,
} from '@/stores/timeline/frameClock'
import {
  heldAtDropPosition,
  holdEaseFrom,
  isParkedAdsb,
  movesFromStop,
  parkedAltitude,
  parkedReconciliation,
} from '@/stores/timeline/heldPointDrawing'
import { lerp } from '@/stores/timeline/motionMath'
import { ratesPastSample } from '@/stores/timeline/motionPastSamples'
import {
  arrivesAtBefore,
  deriveHeading,
  drawBeforeFirstReport,
  drawFromReport,
  drawnHeading,
  expiredHoldEases,
  reconciliationRestarts,
  restartReason,
} from '@/stores/timeline/reportDrawing'
import { lastTwoHeightsEndingAt, raisedRestInputEndingAt, settleRunEndingAt } from '@/stores/timeline/settleRuns'
import { drawnMetadata } from '@/stores/timeline/sourceMetadata'
import {
  heldBracketMs,
  isLastBeforeGone,
  isNewestStill,
  isStoppedVnasSample,
  stillRunStartAt,
} from '@/stores/timeline/vnasStillness'
import { useViewportStore } from '@/stores/viewportStore'
import type {
  AircraftObservation,
  AircraftTimeline,
  DynamicDelayState,
  TimelineInterpolationResult,
} from '@/types/aircraft-timeline'
import { calculateBearing, haversineDistanceFt } from '@/utils/aircraft/geoMath'
import { isHoveringType, restingHeightSourceFor } from '@/utils/aircraft/restingHeight'

/** A change of climb rate (m/min) between two brackets that marks a change of phase */
const RATE_CHANGE_THRESHOLD = 100

/** The climb rate (m/min) from one report to the next; null without either or when they are not in order of time. */
function climbRateBetween(from: AircraftObservation | undefined, to: AircraftObservation | undefined): number | null {
  if (from === undefined || to === undefined) return null
  const intervalMs = to.observedAt - from.observedAt
  return intervalMs > 0 ? (to.altitude - from.altitude) / (intervalMs / 60000) : null
}

/**
 * How far a bracket's height moves by a smoothstep rather than a straight line (0 = straight, at most 0.7): the more, the
 * more the climb rate changes at either end of the bracket, so a level-off or a climb's start in a VATSIM bracket
 * matches the limited pitch rate. Always 0 between two vNAS samples: 1 s apart, they carry the change themselves, and an
 * eased bracket would hold the climb back at each of them.
 */
function phaseChangeBlend(
  observations: AircraftObservation[],
  before: AircraftObservation,
  after: AircraftObservation,
): number {
  if (before.source === 'vnas' && after.source === 'vnas') return 0
  const rate = climbRateBetween(before, after)
  if (rate === null || observations.length < 2) return 0
  const prevRate = climbRateBetween(observations[indexOfObservation(observations, before) - 1], before) ?? rate
  const nextRate = climbRateBetween(after, observations[indexOfObservation(observations, after) + 1]) ?? rate
  const rateChange = Math.max(Math.abs(rate - prevRate), Math.abs(rate - nextRate))
  return Math.min(0.7, rateChange / (RATE_CHANGE_THRESHOLD * 3))
}

/**
 * Compute interpolated/extrapolated state for an aircraft
 *
 * @param timeline - The aircraft's observation timeline
 * @param now - Current time in milliseconds
 * @param left - What earlier frames left for this aircraft
 * @returns Interpolation result, updated heading, reconciliation and display delay state
 */
export function interpolateTimeline(
  timeline: AircraftTimeline,
  now: number,
  left: PriorFrameState,
): {
  result: TimelineInterpolationResult
  newLastKnownHeading: number
  newReconciliation: ReconciliationState | null
  newDynamicDelay: DynamicDelayState | null
} | null {
  const { observations: allObservations, lastSource, callsign } = timeline
  const { dynamicDelay } = left

  if (allObservations.length === 0) {
    return null
  }

  // Filter observations to prefer vNAS when recent.
  // vNAS stops sending updates for idle/parked aircraft to save bandwidth, but we keep
  // VATSIM observations in the timeline as a fallback. When vNAS data is fresh (within
  // VNAS_PREFERENCE_THRESHOLD_MS), we use only vNAS observations for interpolation.
  // This provides smooth 1Hz interpolation when vNAS is active, and seamless fallback
  // to VATSIM's 15s updates when vNAS goes quiet.
  // A drop hold and a carried anchor are live only: replay, imported playback and buffer-replay seeks draw without
  const liveState = dynamicDelay && useReplayStore.getState().playbackMode === 'live' ? dynamicDelay : null
  const { stored, hold, observations } = drawnList(timeline, now, liveState)
  const newestObs = observations[observations.length - 1]
  const metadata = drawnMetadata(timeline, newestObs.source)
  const onClock = priorOnClock(left, liveState, timeline, newestObs.source, now)
  const { lastRenderedPos, lastKnownHeading } = onClock
  const holdExpired = hold === null && expiredHoldEases(liveState, now, lastRenderedPos)
  const oldestObs = anchorSampleOf(stored)

  // Display delay always comes from the dynamic-delay state, which adapts to per-aircraft
  // observation cadence and rate-limits both increases and decreases for smooth transitions.
  // Imported timelines have no dynamicDelay state — fall back to the observation's recorded displayDelay (0 for
  // replay). An instant replay has the lag of its track, a source with a fixed delay its own clock.
  const { anchor, delayMs: displayDelay } = frameTiming(timeline, now, {
    newest: newestObs,
    anchor: oldestObs,
    delayMs: displayDelayFor(newestObs, lastSource, dynamicDelay),
  })

  // Calculate displayTime on the clock of the drawn source, which stamps observedAt: VATSIM's own for its reports, this
  // PC's for vNAS. Anchoring to a report's observed and received times takes out the skew between that clock and this PC's.
  //
  // CRITICAL: We anchor to the OLDEST on-time observation, not the newest. This ensures displayTime
  // progresses continuously with local time, regardless of when new observations arrive.
  //
  // If we anchored to newestObs, displayTime would jump whenever a new observation arrives:
  // - Before obs3: displayTime = obs2.observedAt - delay + 15000ms (waited 15s for update)
  // - After obs3: displayTime = obs3.observedAt - delay + 0ms (just received)
  // This causes a ~15s forward jump in displayTime, making aircraft visually snap.
  //
  // By anchoring to oldestObs, displayTime advances smoothly with local time:
  //   displayTime = oldestObs.observedAt + (now - oldestObs.receivedAt) - displayDelay
  //
  // As observations are pruned (MAX_OBSERVATIONS_PER_AIRCRAFT), the anchor stays fresh. A live aircraft's display
  // time is carried over a backward change of the anchor, and held at a drop's point while nothing newer is drawn
  // (`frameDisplayTime`). Display time reaching the first report drawn after a hold's point releases the hold.
  const holdUntil = hold && observations.length === 1 ? hold.point.observedAt : null
  const displayTime = frameDisplayTime(anchor, now, displayDelay, liveState, holdUntil)
  const releasesHold = hold !== null && observations.length > 1 && displayTime >= observations[1].observedAt

  // Find bracketing observations
  const [before, after] = findBracketingObservations(observations, displayTime)
  const drawnFrom = { timeline, observations, liveState, now, displayTime }
  const { t, ramps, held, prior, headingT, redrawn, isRedrawnNow } = frameBracket(drawnFrom, [before, after], onClock)

  // DEBUG: Log interpolation state for ONE moving aircraft
  // Tracks position frame-to-frame to detect snaps
  // Only enabled when advanced.enableInterpolationDebugLogs is true in settings
  const debugLogsEnabled = useSettingsStore.getState().advanced?.enableInterpolationDebugLogs
  if (debugLogsEnabled) {
    const debugState = globalThis as Record<string, unknown>

    // Setup visibility change listener (once)
    if (!debugState.__visibilityListenerAdded && typeof document !== 'undefined') {
      debugState.__visibilityListenerAdded = true
      debugState.__lastVisibilityState = document.visibilityState
      document.addEventListener('visibilitychange', () => {
        const prevState = debugState.__lastVisibilityState
        const newState = document.visibilityState
        const ts = new Date().toISOString().slice(11, 23) // HH:MM:SS.mmm
        console.log(`[Interp] ${ts} 👁️ VISIBILITY: ${prevState} → ${newState}`)
        debugState.__lastVisibilityState = newState
        if (newState === 'visible') {
          debugState.__justBecameVisible = Date.now()
        }
      })
    }

    // Track the followed aircraft from viewport store
    // When user follows a new aircraft, switch debug logging to that aircraft
    const followedCallsign = useViewportStore.getState().getMainViewport()?.cameraState?.followingCallsign
    const currentTime = Date.now()

    // Check if current aircraft is the one we're tracking - update last seen time
    if (callsign === debugState.__interpDebugCallsign) {
      debugState.__interpDebugLastSeen = currentTime
    }

    // Auto-clear stale debug target when not following anyone
    // If we haven't seen the tracked aircraft in 5 seconds, clear it so we can pick a new one
    const STALE_THRESHOLD_MS = 5000
    const PICK_COOLDOWN_MS = 3000
    const lastSeen = debugState.__interpDebugLastSeen as number | undefined
    const lastPickAttempt = debugState.__interpDebugLastPickAttempt as number | undefined
    const isStale = debugState.__interpDebugCallsign && lastSeen && currentTime - lastSeen > STALE_THRESHOLD_MS

    if (isStale && !followedCallsign) {
      // Tracked aircraft disconnected and we're not following anyone - clear it
      const ts = new Date().toISOString().slice(11, 23)
      console.log(
        `[Interp] ${ts} DEBUG Aircraft ${debugState.__interpDebugCallsign} disconnected, will auto-pick new target`,
      )
      debugState.__interpDebugCallsign = null
      debugState.__interpDebugLastSeen = null
    }

    if (followedCallsign && followedCallsign !== debugState.__interpDebugCallsign) {
      // User started following a new aircraft - switch to tracking it
      debugState.__interpDebugCallsign = followedCallsign
      debugState.__interpDebugCounter = 0
      debugState.__interpLastLat = null
      debugState.__interpLastLon = null
      debugState.__interpLastObsCount = 0
      debugState.__interpLastOldestObsAt = null
      debugState.__interpLastNow = null
      debugState.__interpDebugLastSeen = currentTime
      debugState.__interpDebugLastPickAttempt = currentTime
      const ts = new Date().toISOString().slice(11, 23)
      console.log(`[Interp] ${ts} DEBUG Now tracking (followed): ${followedCallsign}`)
    } else if (!debugState.__interpDebugCallsign && newestObs.groundspeed > 50) {
      // Fallback: auto-pick first aircraft with positive airspeed if not following anyone
      // But only if we haven't tried recently (cooldown to avoid spam)
      const canPick = !lastPickAttempt || currentTime - lastPickAttempt > PICK_COOLDOWN_MS
      if (canPick) {
        debugState.__interpDebugCallsign = callsign
        debugState.__interpDebugCounter = 0
        debugState.__interpLastLat = null
        debugState.__interpLastLon = null
        debugState.__interpLastObsCount = 0
        debugState.__interpLastOldestObsAt = null
        debugState.__interpLastNow = null
        debugState.__interpDebugLastSeen = currentTime
        debugState.__interpDebugLastPickAttempt = currentTime
        const ts = new Date().toISOString().slice(11, 23)
        console.log(`[Interp] ${ts} DEBUG Now tracking: ${callsign} (gs=${newestObs.groundspeed.toFixed(0)}kts)`)
      }
    }

    if (callsign === debugState.__interpDebugCallsign) {
      debugState.__interpDebugCounter = ((debugState.__interpDebugCounter as number) || 0) + 1
      const counter = debugState.__interpDebugCounter as number
      const ts = new Date().toISOString().slice(11, 23) // HH:MM:SS.mmm

      // Calculate interpolation details
      const mode = before && after ? 'INTERP' : before ? 'EXTRAP_FWD' : after ? 'EXTRAP_BWD' : 'NONE'
      const interval = before && after ? after.observedAt - before.observedAt : 0

      // Detect oldestObs change (anchor point shift)
      const prevOldestObsAt = debugState.__interpLastOldestObsAt as number | null
      const oldestObsChanged = prevOldestObsAt !== null && prevOldestObsAt !== oldestObs.observedAt

      // Detect now jump (time skip from background)
      const prevNow = debugState.__interpLastNow as number | null
      const nowDelta = prevNow !== null ? now - prevNow : 0
      const nowJumped = nowDelta > 100 // More than 100ms between frames = suspicious

      // Log every 60 frames (~1 second) OR when observation count changes OR anchor changes OR now jumps
      const obsCountChanged = observations.length !== debugState.__interpLastObsCount
      const shouldLog = counter % 60 === 1 || obsCountChanged || oldestObsChanged || nowJumped

      if (shouldLog) {
        const dtFromNewest = displayTime - newestObs.observedAt
        const visibility = typeof document !== 'undefined' ? document.visibilityState : 'unknown'
        const justVisible = debugState.__justBecameVisible && now - (debugState.__justBecameVisible as number) < 1000

        // Build info tags
        const tags: string[] = []
        if (obsCountChanged) tags.push('NEW_OBS')
        if (oldestObsChanged) tags.push(`ANCHOR_SHIFT(${prevOldestObsAt}→${oldestObs.observedAt})`)
        if (nowJumped) tags.push(`NOW_JUMP(+${nowDelta}ms)`)
        if (justVisible) tags.push('JUST_VISIBLE')
        if (visibility === 'hidden') tags.push('HIDDEN')

        const tagStr = tags.length > 0 ? ` [${tags.join(', ')}]` : ''

        console.log(
          `[Interp] ${ts} ${callsign} ${mode} t=${t.toFixed(3)} obs=${observations.length} ` +
            `interval=${(interval / 1000).toFixed(1)}s dtNewest=${Math.round(dtFromNewest)}ms ` +
            `now=${now}${tagStr}`,
        )

        // Log observation timestamps when new data arrives or anchor changes
        if ((obsCountChanged || oldestObsChanged) && observations.length >= 2) {
          const obsInfo = observations
            .slice(0, 2)
            .concat(observations.slice(-2))
            .map((o, i) => `${i < 2 ? 'oldest' : 'newest'}[${i % 2}]: ${o.observedAt}`)
          console.log(`[Interp] ${ts}   Observations: ${obsInfo.join(', ')}`)
          console.log(
            `[Interp] ${ts}   displayTime=${displayTime} anchor=(obsAt=${oldestObs.observedAt}, rcvAt=${oldestObs.receivedAt})`,
          )
        }

        debugState.__interpLastObsCount = observations.length
      }

      // Update tracking state
      debugState.__interpLastOldestObsAt = oldestObs.observedAt
      debugState.__interpLastNow = now
    }
  }

  let latitude: number
  let longitude: number
  let altitude: number
  let groundspeed: number
  let groundTrack: number | null
  let groundFlagSource: AircraftObservation
  let pitch: number | null
  let roll: number | null
  let verticalRate: number | null
  let isExtrapolating = false
  let newReconciliation: ReconciliationState | null = null

  // Derive heading using our smart logic
  const { heading, isReliable } = deriveHeading(observations, before, after, lastKnownHeading)
  const anchorObservedAt = oldestObs.observedAt
  const reportFrame = { timeline, observations, liveState, now, displayTime, anchorObservedAt, holdExpired, heading }

  if (before && after) {
    // INTERPOLATION: displayTime is between two observations; back from buffer replay, from the bracket
    const { reconciliation, lastRenderedPos } = bracketPriorFrame(timeline, liveState, prior)
    const interval = after.observedAt - before.observedAt

    // Restart the reconciliation on a new 'after' target, a shifted anchor (startDisplayTime was taken against the old
    // one, and displayTime has jumped), or a change of `ramps` (its start time and floor were chosen for that hold)
    const restarts = reconciliationRestarts(reconciliation, after.observedAt, oldestObs.observedAt, ramps)

    if (restarts) {
      if (lastRenderedPos && !isLastBeforeGone(before) && !arrivesAtBefore(reconciliation, before, liveState)) {
        // We know exactly where the aircraft was, and when - use that as start point
        newReconciliation = {
          targetObservedAt: after.observedAt,
          targetSample: after,
          startLat: lastRenderedPos.latitude,
          startLon: lastRenderedPos.longitude,
          startAlt: lastRenderedPos.altitude,
          startDisplayTime: rampStartDisplayTime(lastDrawnDisplayTime(reportFrame, prior), after, ramps),
          anchorObservedAt: oldestObs.observedAt,
          ramps,
        }
        // Debug: log when starting new reconciliation
        const debugState = globalThis as Record<string, unknown>
        if (callsign === debugState.__interpDebugCallsign) {
          const ts = new Date().toISOString().slice(11, 23)
          const reason = restartReason(reconciliation, after.observedAt, oldestObs.observedAt, ramps)
          console.log(
            `[Interp] ${ts} ${callsign} ${reason} - using lastRenderedPos ` +
              `(${lastRenderedPos.latitude.toFixed(4)}, ${lastRenderedPos.longitude.toFixed(4)}) ` +
              `targetObs=${after.observedAt}`,
          )
        }
      } else {
        // First time seeing this aircraft, held at the sample it was gone after, or arriving at 'before' - start there
        newReconciliation = {
          targetObservedAt: after.observedAt,
          targetSample: after,
          startLat: before.latitude,
          startLon: before.longitude,
          startAlt: before.altitude,
          startDisplayTime: rampStartDisplayTime(before.observedAt, after, ramps),
          anchorObservedAt: oldestObs.observedAt,
          ramps,
        }
        // Debug
        const debugState = globalThis as Record<string, unknown>
        if (callsign === debugState.__interpDebugCallsign) {
          const ts = new Date().toISOString().slice(11, 23)
          console.log(
            `[Interp] ${ts} ${callsign} NEW TARGET - using before ` +
              `(${before.latitude.toFixed(4)}, ${before.longitude.toFixed(4)}) targetObs=${after.observedAt}`,
          )
        }
      }
    } else {
      // Continue with existing reconciliation
      newReconciliation = reconciliation!
    }

    // Interpolate from start position to 'after' over the remaining time
    const reconT = held ? 0 : reconciliationFraction(newReconciliation.startDisplayTime, after, displayTime, ramps)

    latitude = lerp(newReconciliation.startLat, after.latitude, reconT)
    longitude = lerp(newReconciliation.startLon, after.longitude, reconT)

    const altitudeBlend = phaseChangeBlend(observations, before, after)
    // A heading, or a height after extrapolation, drawn off the bracket's closes on it
    const place = { before, after, t, reconT, altitudeBlend, redrawn }
    newReconciliation = withBracketGap(newReconciliation, place, reportFrame, prior)
    altitude = bracketAltitude(newReconciliation, place, now)
    groundTrack = bracketGroundTrack(before, after, t, held)

    // Interpolate ADS-B data if available on both observations
    groundFlagSource = held ? before : after // The later observation's ground state once the bracket moves
    pitch =
      before.pitch !== null && after.pitch !== null ? lerp(before.pitch, after.pitch, t) : (after.pitch ?? before.pitch)
    roll = before.roll !== null && after.roll !== null ? lerp(before.roll, after.roll, t) : (after.roll ?? before.roll)

    // Speed and vertical rate use the bracket fraction; the rate of a bracket held until its last cadence spans that
    const rateSpanMs = ramps ? heldBracketMs(after) : interval
    ;({ groundspeed, verticalRate } = bracketRates(before, after, t, held, rateSpanMs))
  } else if (hold && (before ?? after) === hold.point) {
    // HELD AT A DROP: the hold's point with nothing on its other side, drawn as the aircraft last moved there: its
    // speed, track and attitude. Holding is not extrapolation, so it does not bump the display delay.
    const dropHeld = heldAtDropPosition(hold.point, reportFrame, holdEaseFrom(hold.point, reportFrame, prior))
    newReconciliation = dropHeld.reconciliation
    latitude = dropHeld.position.latitude
    longitude = dropHeld.position.longitude
    altitude = dropHeld.position.altitude
    groundspeed = hold.point.groundspeed
    groundTrack = hold.point.groundTrack
    groundFlagSource = hold.point
    pitch = hold.point.pitch
    roll = hold.point.roll
    verticalRate = hold.point.verticalRate
  } else if (
    before &&
    before === observations[observations.length - 1] &&
    (stoodUntilEnd(before) ||
      isParkedAdsb(before, reportFrame, prior) ||
      isStoppedVnasSample(observations, observations.length - 1, callsign, metadata.aircraftType))
  ) {
    // PARKED: vNAS goes silent for an aircraft that stands still, so the silence after a stopped sample (only the
    // newest observation) is held at that sample, not extrapolated, and so is that after a stopped ADS-B one. A recording
    // marks it (`stoodUntilEnd`), as it can lack the samples that showed the stop. Report what is drawn: no speed, no
    // track, and no bump of the display delay.
    latitude = before.latitude
    longitude = before.longitude
    newReconciliation = parkedReconciliation(before, reportFrame, prior)
    altitude = parkedAltitude(before, newReconciliation, now)
    groundspeed = 0
    groundTrack = null
    groundFlagSource = before
    pitch = before.pitch
    roll = before.roll
    verticalRate = 0
  } else if (before) {
    // EXTRAPOLATION FORWARD: displayTime is after all observations
    // A change of the report it is extrapolated from, or a drop hold's expiry, is eased from where it was drawn
    const drawn = drawFromReport(before, reportFrame, prior)
    ;({ latitude, longitude, altitude } = drawn.position)
    groundTrack = before.groundTrack

    // FALLBACK: Calculate groundTrack from position change if not provided (e.g., VATSIM)
    // Use the last two observations to determine direction of travel
    if (groundTrack === null && observations.length >= 2) {
      const prev = observations[observations.length - 2]
      const obsInterval = before.observedAt - prev.observedAt

      if (obsInterval > 0) {
        const distanceMeters =
          haversineDistanceFt(prev.latitude, prev.longitude, before.latitude, before.longitude) * FEET_TO_METERS

        // Same threshold logic as interpolation case
        const intervalSeconds = obsInterval / 1000
        const minDistanceForInterval = Math.max(3.0, 0.5 * intervalSeconds)

        if (distanceMeters > minDistanceForInterval) {
          groundTrack = calculateBearing(prev.latitude, prev.longitude, before.latitude, before.longitude)
        }
      }
    }

    // Pass through ADS-B data from last observation
    groundFlagSource = before
    pitch = before.pitch
    roll = before.roll

    // Kept for the next frame that extrapolates; a bracket starts fresh from lastRenderedPos (tracked by caller)
    newReconciliation = drawn.reconciliation

    // Vertical rate: prefer ADS-B data, otherwise estimate from recent observations
    if (before.verticalRate !== null) {
      verticalRate = before.verticalRate
    } else if (observations.length >= 2) {
      // Calculate from the last two observations
      const prev = observations[observations.length - 2]
      const interval = before.observedAt - prev.observedAt
      if (interval > 0) {
        const altitudeDeltaMeters = before.altitude - prev.altitude
        const intervalMinutes = interval / 60000
        const verticalRateMetersPerMin = altitudeDeltaMeters / intervalMinutes
        verticalRate = verticalRateMetersPerMin / 0.3048 // Convert to fpm
      } else {
        verticalRate = null
      }
    } else {
      verticalRate = null
    }
    ;({ groundspeed, groundTrack, verticalRate } = ratesPastSample(drawn.motion, groundTrack, verticalRate))
    isExtrapolating = true
  } else if (after) {
    // HELD: displayTime is before all observations (a new aircraft, until display time reaches its first report, or
    // one a drop left a single report). Holding is not extrapolation, so it does not bump the display delay.
    const drawn = drawBeforeFirstReport(after, reportFrame, prior)
    ;({ latitude, longitude, altitude } = drawn.position)
    ;({ groundspeed, groundTrack, verticalRate } = drawn.rates)
    newReconciliation = drawn.reconciliation
    // Pass through ADS-B data
    groundFlagSource = after
    pitch = after.pitch
    roll = after.roll
  } else {
    // No observations (shouldn't happen if we checked length > 0)
    return null
  }

  // Interpolate heading between observations for smooth animation
  // We always interpolate when we have two observations, even if headings are "unreliable"
  // (e.g., RealTraffic derived from track). This prevents jarring yaw snaps on ground.
  // The "unreliable" flag is for choosing which heading to trust, not for skipping interpolation.
  // What is left of a heading gap (to a new report, or to the bracket) is drawn on top
  const holdGap = newReconciliation?.holdGap
  const finalHeading = drawnHeading({ before, after, t: headingT }, heading, holdGap, now)

  // Update lastKnownHeading if this heading is reliable
  const newLastKnownHeading = isReliable ? finalHeading : (lastKnownHeading ?? finalHeading)

  // Calculate observation age (how old is the most recent observation)
  const mostRecent = observations[observations.length - 1]
  const observationAge = now - mostRecent.receivedAt

  // Debug: Log position delta from last frame (only for tracked aircraft)
  const debugState = globalThis as Record<string, unknown>
  if (callsign === debugState.__interpDebugCallsign && lastRenderedPos) {
    const latDelta = (latitude - lastRenderedPos.latitude) * 111320
    const lonDelta = (longitude - lastRenderedPos.longitude) * 111320 * Math.cos((latitude * Math.PI) / 180)
    const distance = Math.sqrt(latDelta * latDelta + lonDelta * lonDelta)
    if (distance > 50) {
      const ts = new Date().toISOString().slice(11, 23)
      const justVisible = debugState.__justBecameVisible && now - (debugState.__justBecameVisible as number) < 2000
      const visibility = typeof document !== 'undefined' ? document.visibilityState : 'unknown'
      console.log(
        `[Interp] ${ts} ${callsign} ⚠️ SNAP! delta=${distance.toFixed(1)}m ` +
          `from=(${lastRenderedPos.latitude.toFixed(5)}, ${lastRenderedPos.longitude.toFixed(5)}) ` +
          `to=(${latitude.toFixed(5)}, ${longitude.toFixed(5)}) ` +
          `visibility=${visibility}${justVisible ? ' JUST_VISIBLE' : ''}`,
      )
    }
  }

  const hovers = isHoveringType(metadata.aircraftType)
  const heightAboveGround = drawnHeightAboveGround(observations, { before, after, t }, now, hovers, holdGap)

  // Update dynamic delay state if enabled.
  // This applies smooth transitions and handles extrapolation bumps.
  // The updated state is returned so the caller can persist it for next frame.
  let newDynamicDelay: DynamicDelayState | null = null
  if (dynamicDelay) {
    // The stopped rate waits until display time reaches where the aircraft came to rest
    const newestStopped =
      isNewestStill(observations, callsign, metadata.aircraftType) &&
      displayTime >= stillRunStartAt(observations, hovers)
    newDynamicDelay = delayAfterFrame(dynamicDelay, liveState, {
      now,
      source: newestObs.source,
      isExtrapolating,
      newestStopped,
      hold: releasesHold ? null : hold,
      displayTime,
      position: { latitude, longitude, altitude, heading: finalHeading },
      heightAboveGround,
    })
  }

  // The run and the last two heights read samples up to the bracket's `after`, never beyond; while extrapolating or
  // held, up to `before`. Only an aircraft without a resting height of its own reads them: lane B reads the run, and
  // the pair confirms a resting height learned only from its type
  const laneB = heightAboveGround !== null && restingHeightSourceFor(callsign, metadata.aircraftType)?.source !== 'own'
  const runEnd = before && after && !held ? after : before
  const settleRun = laneB ? settleRunEndingAt(observations, runEnd) : undefined
  const lastTwoHeights = laneB ? lastTwoHeightsEndingAt(observations, runEnd) : undefined
  const raisedRestInput = heightAboveGround !== null ? raisedRestInputEndingAt(observations, runEnd) : undefined

  return {
    result: {
      callsign,
      latitude,
      longitude,
      altitude,
      heading: finalHeading,
      groundspeed,
      groundTrack,
      reportedGroundspeed: newestObs.groundspeed,
      // Extended ADS-B data
      onGround: drawingGroundFlag(groundFlagSource, heightAboveGround),
      reportedAirborne: heightAboveGround === null && reportedAirborneOf(observations, groundFlagSource),
      heightAboveGround,
      sourceGroundHeight: hovers ? sourceGroundHeightAt(observations, { before, after, t }) : null,
      sourceGroundIsCurrent: hovers && isSourceGroundCurrent({ before, after, t }, { latitude, longitude }),
      settleRun,
      lastTwoHeights,
      raisedRestInput,
      bracketStartStopped: movesFromStop(observations, { before, after, t }, holdGap, reportFrame, prior),
      displayAnchorOffsetMs: displayTime - now,
      heldAtDrop: hold !== null,
      isRedrawn: isRedrawnNow,
      isFromAdsb: newestObs.source === 'adsb',
      pitch,
      roll,
      verticalRate,
      // Metadata
      cid: metadata.cid,
      aircraftType: metadata.aircraftType,
      transponder: metadata.transponder,
      departure: metadata.departure,
      arrival: metadata.arrival,
      source: lastSource,
      displayDelay,
      isExtrapolating,
      observationAge,
      observationCount: observations.length,
      displayTime,
    },
    newLastKnownHeading,
    newReconciliation,
    newDynamicDelay,
  }
}
