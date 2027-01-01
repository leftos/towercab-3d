/**
 * The per-aircraft display delay: the target its samples give, how the delay eases toward it, and what a drawn frame
 * leaves in its state.
 */
import {
  DYNAMIC_DELAY_EXTRAPOLATION_BUMP_MS,
  DYNAMIC_DELAY_EXTRAPOLATION_DECAY_RATE,
  DYNAMIC_DELAY_INTERVAL_WINDOW,
  DYNAMIC_DELAY_JITTER_BUFFER_MS,
  DYNAMIC_DELAY_MAX_DECREASE_RATE,
  DYNAMIC_DELAY_MAX_ELAPSED_MS,
  DYNAMIC_DELAY_MAX_INCREASE_RATE,
  DYNAMIC_DELAY_MAX_MS,
  DYNAMIC_DELAY_MIN_MS,
  DYNAMIC_DELAY_MIN_OBSERVATIONS,
  DYNAMIC_DELAY_STOPPED_DECREASE_RATE,
  FIXED_DELAY_SOURCES,
  SOURCE_CLOCK_RATE_MS_PER_S,
  SOURCE_DISPLAY_DELAYS,
  VNAS_CADENCE_MS,
} from '@/constants'
import { oldestOnTimeSample } from '@/stores/observationSearch'
import { filterObservationsForSource } from '@/stores/timeline/drawnSamples'
import { delayAt, delayAtReceipt, offsetAt } from '@/stores/timeline/sourceClock'
import {
  type CadenceIntervals,
  calculateObservationIntervals,
  isNewestStill,
  stillRunStartAt,
} from '@/stores/timeline/vnasStillness'
import type { AircraftDataSource, AircraftObservation, DropHold, DynamicDelayState } from '@/types/aircraft-timeline'
import type { DrawnPose, DrawnPosition } from '@/utils/aircraft/reportEase'
import { isHoveringType } from '@/utils/aircraft/restingHeight'

/** The delay state with the display time it carries moved by a step of the host's clock (`onSteppedClock`). */
export function delayOnSteppedClock(
  state: DynamicDelayState | undefined,
  clockStepMs: number,
): DynamicDelayState | undefined {
  if (!state || clockStepMs === 0) return state
  const { lastAnchorOffsetMs, lastDisplayTime } = state
  return {
    ...state,
    lastAnchorOffsetMs: lastAnchorOffsetMs === undefined ? undefined : lastAnchorOffsetMs + clockStepMs,
    lastDisplayTime: lastDisplayTime === undefined ? undefined : lastDisplayTime + clockStepMs,
  }
}

/** The delay every aircraft of a source is drawn with at `now` (ms), or null for a source whose samples set each aircraft's. */
export function fixedDelayOf(source: AircraftDataSource, now: number): number | null {
  return FIXED_DELAY_SOURCES.has(source) ? delayAt(now) : null
}

/** The offset of the clock a source's aircraft are drawn by (ms), or undefined for a source without one. */
function clockOffsetOf(source: AircraftDataSource, now: number): number | undefined {
  return FIXED_DELAY_SOURCES.has(source) ? (offsetAt(now) ?? undefined) : undefined
}

/** How much further than its slide the source's clock, or its delay, may lie from the last frame's before it counts as a snap (ms) */
const CLOCK_SNAP_TOLERANCE_MS = 1

/**
 * Whether the source's clock snapped since the last live frame: that frame and this one, whose newest sample is of
 * `source`, both draw by it, and its offset or its delay moved by more than it slides in the time between
 * (SOURCE_CLOCK_RATE_MS_PER_S).
 */
export function clockSnapped(liveState: DynamicDelayState | null, source: AircraftDataSource, now: number): boolean {
  const last = liveState?.lastClockOffsetMs
  const offsetMs = clockOffsetOf(source, now)
  if (!liveState || last === undefined || offsetMs === undefined) return false
  const slideMs = (Math.abs(now - liveState.lastUpdateTime) / 1000) * SOURCE_CLOCK_RATE_MS_PER_S
  const isSnap = (changeMs: number) => Math.abs(changeMs) > slideMs + CLOCK_SNAP_TOLERANCE_MS
  return isSnap(offsetMs - last) || isSnap(delayAt(now) - (liveState.lastClockDelayMs ?? delayAt(now)))
}

/**
 * Whether the last live frame drew the aircraft from ADS-B samples and this one, whose newest sample is of `source`, from
 * another source's, or the other way round: only the one is drawn by a source's clock.
 */
export function clockTakenOver(liveState: DynamicDelayState | null, source: AircraftDataSource, now: number): boolean {
  if (!liveState?.lastDrawnPosition) return false
  return (liveState.lastClockOffsetMs === undefined) !== (clockOffsetOf(source, now) === undefined)
}

/** The delay state at its source's fixed delay, with nothing on the way and no extrapolation bump. */
function onFixedDelay(state: DynamicDelayState, fixedMs: number): DynamicDelayState {
  return { ...state, currentDelayMs: fixedMs, targetDelayMs: fixedMs, extrapolationBumpMs: 0 }
}

// ============================================================================
// DYNAMIC DISPLAY DELAY
// ============================================================================

/**
 * Calculate the target display delay from observation intervals.
 * Uses the maximum recent interval plus a jitter buffer to ensure
 * we always have enough time for interpolation.
 *
 * Until there are enough observations to measure, the source's display delay is the target. When no interval in the
 * window carries cadence (a still aircraft, a change of source), the current target stays; a new aircraft takes the
 * source's delay.
 *
 * While the newest sample is stopped, a measured target is at least the vNAS cadence's (VNAS_CADENCE_MS plus the
 * jitter buffer).
 *
 * @param observations - Observations the intervals were measured from (the drawn list)
 * @param intervals - Recent observation intervals in ms that carry cadence
 * @param currentTarget - The aircraft's target delay so far, or null for a new aircraft
 * @param newestStopped - Whether the drawn list's newest sample is a stopped vNAS sample
 * @returns Target delay in milliseconds
 */
function calculateTargetDelay(
  observations: AircraftObservation[],
  intervals: number[],
  currentTarget: number | null,
  newestStopped: boolean,
): number {
  const tooFew = observations.length < DYNAMIC_DELAY_MIN_OBSERVATIONS
  if (!tooFew && intervals.length === 0 && currentTarget !== null) return currentTarget
  if (tooFew || intervals.length === 0) {
    const newest = observations[observations.length - 1]
    const sourceDelay = newest.displayDelay ?? SOURCE_DISPLAY_DELAYS[newest.source]
    return Math.max(DYNAMIC_DELAY_MIN_MS, Math.min(DYNAMIC_DELAY_MAX_MS, sourceDelay))
  }

  // Use max interval to handle worst-case timing
  const maxInterval = Math.max(...intervals, newestStopped ? VNAS_CADENCE_MS : 0)

  // Add jitter buffer and clamp to bounds
  const targetDelay = maxInterval + DYNAMIC_DELAY_JITTER_BUFFER_MS

  return Math.max(DYNAMIC_DELAY_MIN_MS, Math.min(DYNAMIC_DELAY_MAX_MS, targetDelay))
}

/**
 * The target delay a drawn list gives, for a source with a fixed one that of its newest sample's receipt
 * (`delayAtReceipt`), else a measured one (`calculateTargetDelay`), and the intervals of the list.
 */
export function measuredDelay(
  drawn: AircraftObservation[],
  currentTarget: number | null,
  { callsign, aircraftType }: { callsign: string; aircraftType: string | null },
): CadenceIntervals & { targetDelayMs: number } {
  const newestStopped = isNewestStill(drawn, callsign, aircraftType)
  const hovers = isHoveringType(aircraftType)
  const cadence = calculateObservationIntervals(drawn, DYNAMIC_DELAY_INTERVAL_WINDOW, newestStopped, hovers)
  const newest = drawn[drawn.length - 1]
  const targetDelayMs = FIXED_DELAY_SOURCES.has(newest.source)
    ? delayAtReceipt(newest)
    : calculateTargetDelay(drawn, cadence.intervals, currentTarget, newestStopped)
  return { ...cadence, targetDelayMs }
}

/**
 * Update dynamic delay state based on new observations.
 * Called when adding observations to update the interval history
 * and recalculate the target delay.
 *
 * A stopped aircraft whose every counted interval is a still one takes its target at once when the delay is above it,
 * since nothing in its window moved: an aircraft first seen parked at VATSIM's delay drops to the vNAS one as soon as
 * its vNAS samples show the stop. It waits until display time (estimated from the last live frame's anchor
 * offset) reaches the first sample of the still run (`stillRunStartAt`), so a taxi still being drawn is not cut short.
 * A drop hold and the last anchor offset carry over. A source with a fixed delay has it at once.
 *
 * @param existingState - Current dynamic delay state (or undefined for new aircraft)
 * @param observations - Current observation array (after adding new observation)
 * @param now - Current timestamp
 * @param aircraft - The aircraft's callsign and type, which decide whether its newest sample is stopped
 * @returns Updated dynamic delay state
 */
export function updateDynamicDelayState(
  existingState: DynamicDelayState | undefined,
  observations: AircraftObservation[],
  now: number,
  aircraft: { callsign: string; aircraftType: string | null },
): DynamicDelayState {
  // Filter observations to prefer vNAS when active (same logic as interpolation)
  const filteredObs = filterObservationsForSource(observations, now)
  const hovers = isHoveringType(aircraft.aircraftType)
  const { intervals, allStill, ...measured } = measuredDelay(
    filteredObs,
    existingState?.targetDelayMs ?? null,
    aircraft,
  )
  const fixedMs = fixedDelayOf(filteredObs[filteredObs.length - 1].source, now)
  const targetDelayMs = fixedMs ?? measured.targetDelayMs

  if (!existingState) {
    // New aircraft - start at the target (the source's display delay until intervals can be measured),
    // so the delay never has to ramp up from a short bootstrap value at the rate limit
    return {
      currentDelayMs: targetDelayMs,
      targetDelayMs,
      lastUpdateTime: now,
      intervalHistory: intervals,
      extrapolationBumpMs: 0,
    }
  }

  if (fixedMs !== null) return { ...onFixedDelay(existingState, fixedMs), intervalHistory: intervals }

  // Return updated state (currentDelayMs and extrapolationBumpMs will be smoothed at interpolation time)
  const anchor = oldestOnTimeSample(filteredObs)
  const anchorOffsetMs = existingState.lastAnchorOffsetMs ?? anchor.observedAt - anchor.receivedAt
  const displayTime = now + anchorOffsetMs - existingState.currentDelayMs
  const snaps = allStill && displayTime >= stillRunStartAt(filteredObs, hovers)
  return {
    currentDelayMs: snaps ? Math.min(existingState.currentDelayMs, targetDelayMs) : existingState.currentDelayMs,
    targetDelayMs,
    lastUpdateTime: existingState.lastUpdateTime,
    intervalHistory: intervals,
    extrapolationBumpMs: existingState.extrapolationBumpMs,
    dropHold: existingState.dropHold,
    lastAnchorOffsetMs: existingState.lastAnchorOffsetMs,
    lastClockOffsetMs: existingState.lastClockOffsetMs,
    lastClockDelayMs: existingState.lastClockDelayMs,
    lastDisplayTime: existingState.lastDisplayTime,
    lastDrawnPosition: existingState.lastDrawnPosition,
    lastDrawnHeightM: existingState.lastDrawnHeightM,
  }
}

/**
 * Apply smooth delay transition.
 * Both increases and decreases are rate-limited to prevent visible position jumps:
 * - Decreases at DYNAMIC_DELAY_MAX_DECREASE_RATE (avoid running out of buffer too fast)
 * - Increases at DYNAMIC_DELAY_MAX_INCREASE_RATE (avoid displayTime regressing on
 *   source flips like vNAS→VATSIM where target jumps from ~1.2s to ~15s)
 * Extrapolation bump is included and decays over time.
 * The elapsed time is clamped to [0, DYNAMIC_DELAY_MAX_ELAPSED_MS], so a backward scrub never runs the
 * limit in reverse and a long gap between frames (a return to live, a hidden tab) never snaps the delay.
 *
 * While the newest drawn sample is stopped, decreases run at DYNAMIC_DELAY_STOPPED_DECREASE_RATE instead.
 *
 * @param state - Current dynamic delay state
 * @param now - Current timestamp
 * @param isExtrapolating - Whether we're currently extrapolating
 * @param newestStopped - Whether the drawn list's newest sample is a stopped vNAS sample and display time has reached
 *                        the first sample of its still run
 * @returns Updated current delay and new state
 */
export function applyDelayTransition(
  state: DynamicDelayState,
  now: number,
  isExtrapolating: boolean,
  newestStopped: boolean,
): { delayMs: number; updatedState: DynamicDelayState } {
  const { currentDelayMs, targetDelayMs, lastUpdateTime, extrapolationBumpMs } = state
  const elapsed = Math.max(0, Math.min(DYNAMIC_DELAY_MAX_ELAPSED_MS, now - lastUpdateTime))

  // Calculate new extrapolation bump
  let newExtrapolationBump = extrapolationBumpMs

  if (isExtrapolating) {
    // Extrapolation detected - ensure we have at least the minimum bump.
    // Only set the bump if it's less than the target bump value (don't accumulate).
    // This prevents runaway delay increases while still reacting to extrapolation.
    newExtrapolationBump = Math.min(
      Math.max(newExtrapolationBump, DYNAMIC_DELAY_EXTRAPOLATION_BUMP_MS),
      DYNAMIC_DELAY_MAX_MS - targetDelayMs, // Don't exceed max
    )
  } else if (newExtrapolationBump > 0) {
    // Decay the bump when not extrapolating
    const decay = (elapsed / 1000) * DYNAMIC_DELAY_EXTRAPOLATION_DECAY_RATE
    newExtrapolationBump = Math.max(0, newExtrapolationBump - decay)
  }

  // Effective target includes the extrapolation bump
  const effectiveTarget = Math.min(DYNAMIC_DELAY_MAX_MS, targetDelayMs + newExtrapolationBump)

  let newDelay: number

  if (effectiveTarget >= currentDelayMs) {
    // Increasing delay - rate limit to prevent visible displayTime regression.
    // Aircraft will move slightly slower than wall-clock during the increase but won't jump.
    const maxIncrease = (elapsed / 1000) * DYNAMIC_DELAY_MAX_INCREASE_RATE
    newDelay = Math.min(effectiveTarget, currentDelayMs + maxIncrease)
  } else {
    // Decreasing delay - rate limit to avoid running out of buffer.
    const rate = newestStopped ? DYNAMIC_DELAY_STOPPED_DECREASE_RATE : DYNAMIC_DELAY_MAX_DECREASE_RATE
    const maxDecrease = (elapsed / 1000) * rate
    newDelay = Math.max(effectiveTarget, currentDelayMs - maxDecrease)
  }

  return {
    delayMs: newDelay,
    updatedState: {
      ...state,
      currentDelayMs: newDelay,
      lastUpdateTime: now,
      extrapolationBumpMs: newExtrapolationBump,
    },
  }
}

/** What a frame drew, which a live frame writes into the delay state. */
interface DrawnFrame {
  now: number
  /** The source of the drawn list's newest sample */
  source: AircraftDataSource
  isExtrapolating: boolean
  newestStopped: boolean
  /** The drop hold the frame leaves: null once released or expired */
  hold: DropHold | null
  displayTime: number
  position: DrawnPose
  heightAboveGround: number | null
}

/** The delay state with its delay moved by a live frame: kept at the source's fixed delay, or eased toward its target. */
function delayMovedBy(state: DynamicDelayState, frame: DrawnFrame): DynamicDelayState {
  const fixedMs = fixedDelayOf(frame.source, frame.now)
  if (fixedMs !== null) return { ...onFixedDelay(state, fixedMs), lastUpdateTime: frame.now }
  return applyDelayTransition(state, frame.now, frame.isExtrapolating, frame.newestStopped).updatedState
}

/**
 * The delay state a frame leaves. A live frame moves the delay (`delayMovedBy`) and writes its drop hold,
 * anchor offset, display time, drawn position and height above ground. A non-live frame (buffer replay) leaves the whole state untouched,
 * so replay draws with the delay frozen at its live value and live resumes on its own clock and delay; a hold still
 * expires on the host clock.
 */
export function delayAfterFrame(
  state: DynamicDelayState,
  liveState: DynamicDelayState | null,
  frame: DrawnFrame,
): DynamicDelayState {
  if (!liveState) return state
  const updatedState = delayMovedBy(state, frame)
  return {
    ...updatedState,
    dropHold: frame.hold ?? undefined,
    lastAnchorOffsetMs: frame.displayTime - frame.now + updatedState.currentDelayMs,
    lastClockOffsetMs: clockOffsetOf(frame.source, frame.now),
    lastClockDelayMs: fixedDelayOf(frame.source, frame.now) ?? undefined,
    lastDisplayTime: frame.displayTime,
    lastDrawnPosition: frame.position,
    lastDrawnHeightM: frame.heightAboveGround ?? undefined,
  }
}

/**
 * Whether a live frame is the first after a non-live one: a buffer-replay frame drew the aircraft elsewhere, or a replay
 * step, the return to live, a snap of the source's clock or a change to or from ADS-B (`priorOnClock`) cleared where it
 * was drawn, so the last rendered position is no longer the last live frame's. That is a seek for every aircraft: it is
 * drawn at its reports at once, or at a drop hold's point, and an expired hold's release snaps.
 */
export function resumesLive(liveState: DynamicDelayState | null, lastRenderedPos: DrawnPosition | undefined): boolean {
  const drawn = liveState?.lastDrawnPosition
  if (!drawn) return false
  if (!lastRenderedPos) return true
  return (
    lastRenderedPos.latitude !== drawn.latitude ||
    lastRenderedPos.longitude !== drawn.longitude ||
    lastRenderedPos.altitude !== drawn.altitude
  )
}

/**
 * The display delay an aircraft is drawn with: its dynamic delay, or, for replay and imported timelines that have none,
 * the delay recorded with its newest drawn observation (0 for replay).
 */
export function displayDelayFor(
  newest: AircraftObservation,
  lastSource: AircraftDataSource,
  dynamicDelay: DynamicDelayState | undefined,
): number {
  if (dynamicDelay) return dynamicDelay.currentDelayMs
  return newest.displayDelay ?? SOURCE_DISPLAY_DELAYS[lastSource]
}

/** Whether a delay state is already as `settledDelay` leaves it. */
export function isDelaySettled(state: DynamicDelayState): boolean {
  return (
    state.currentDelayMs === state.targetDelayMs &&
    state.extrapolationBumpMs === 0 &&
    state.dropHold === undefined &&
    state.lastAnchorOffsetMs === undefined &&
    state.lastDisplayTime === undefined &&
    state.lastDrawnPosition === undefined
  )
}

/** The delay state of an aircraft no live frame draws: at its target, with nothing left of where it was last drawn. */
export function settledDelay(state: DynamicDelayState): DynamicDelayState {
  return {
    ...state,
    currentDelayMs: state.targetDelayMs,
    extrapolationBumpMs: 0,
    dropHold: undefined,
    lastAnchorOffsetMs: undefined,
    lastClockOffsetMs: undefined,
    lastClockDelayMs: undefined,
    lastDisplayTime: undefined,
    lastDrawnPosition: undefined,
    lastDrawnHeightM: undefined,
  }
}
