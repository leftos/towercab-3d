import { useEffect, useState } from 'react'
import { correctHeightAndAttitude } from '@/hooks/interpolation/correctHeight'
import { sharedInterpolatedStates } from '@/hooks/interpolation/frameState'
import { handlePlaybackModeChange, removeStaleEntries, restartWhenRedrawn } from '@/hooks/interpolation/playbackMode'
import { setTimelineFrameTime, timelineToInterpolatedState } from '@/hooks/interpolation/timelineState'
import { useAircraftTimelineStore } from '@/stores/aircraftTimelineStore'
import { isLoneMovingReport } from '@/stores/recordedObservations'
import type { DrawRange, TimelineInterpolationResult } from '@/types/aircraft-timeline'
import { noteInterpolationWork } from '@/utils/interpolationWork'
import { useReplayStore } from '../stores/replayStore'
import { useSettingsStore } from '../stores/settingsStore'
import { useVatsimStore } from '../stores/vatsimStore'
import { useViewportStore } from '../stores/viewportStore'
import type { InterpolatedAircraftState } from '../types/vatsim'
import { calculateDistanceNM } from '../utils/geoMath'
import { performanceMonitor } from '../utils/performanceMonitor'
import { noteInterpolationFrame } from './interpolation/interpolationClock'
import { getAircraftDataSource } from './useAircraftDataSource'

// SINGLETON: Shared animation loop
// This ensures only ONE interpolation loop runs, even if hook is called multiple times
let animationLoopRunning = false
let animationFrameId: number | null = null
let hookInstanceCount = 0

// Shared state for animation loop (accessed by singleton loop)
const sharedOrientationEnabledRef = { current: true }
const sharedOrientationIntensityRef = { current: 1.0 }
const sharedLastAircraftCountRef = { current: 0 }

// Shared state for distance filtering (only interpolate aircraft in range)
// Reference position comes from vatsimStore (set when airport is selected)
// Distance radius comes from settingsStore.memory.aircraftDataRadiusNM
const sharedReferencePositionRef = { current: null as { latitude: number; longitude: number } | null }
const sharedAircraftDataRadiusNMRef = { current: 250 } // Default, updated from settings

// Store subscribers for triggering re-renders
const subscribers = new Set<() => void>()

// Singleton animation loop function
function updateInterpolation() {
  const start = performance.now()
  try {
    runInterpolationFrame()
  } catch (error) {
    // Don't let a single bad frame kill the singleton loop for the whole app.
    // Without this, any throw inside the body permanently stops aircraft updates.
    console.error('[Interpolation] Frame failed, continuing loop:', error)
  } finally {
    noteInterpolationWork(performance.now() - start)
    animationFrameId = requestAnimationFrame(updateInterpolation)
  }
}

/**
 * The range this window draws aircraft in: the data radius around the reference position, and at any distance every
 * aircraft a viewport follows (the main window's viewports include the insets'). Null while no reference is set.
 */
function currentDrawRange(): DrawRange | null {
  const reference = sharedReferencePositionRef.current
  if (!reference) return null
  const keepCallsigns = new Set<string>()
  for (const { cameraState } of useViewportStore.getState().viewports) {
    if (cameraState.followingCallsign) keepCallsigns.add(cameraState.followingCallsign)
  }
  const { latitude, longitude } = reference
  return { latitude, longitude, radiusNM: sharedAircraftDataRadiusNMRef.current, keepCallsigns }
}

/** Whether an aircraft's drawn position is beyond the exact radius and no viewport follows it. */
function isOutsideDrawRadius(state: TimelineInterpolationResult, range: DrawRange): boolean {
  if (range.keepCallsigns.has(state.callsign)) return false
  return calculateDistanceNM(range.latitude, range.longitude, state.latitude, state.longitude) > range.radiusNM
}

/** Whether the frame draws an aircraft the timeline store worked out. */
function isDrawnThisFrame(callsign: string, timeline: TimelineInterpolationResult, range: DrawRange | null): boolean {
  // Skip aircraft with fewer than 2 observations - we need at least 2 data points
  // to interpolate smoothly. Aircraft will "spawn in" once they have enough data.
  // Exception: Allow stopped aircraft (groundspeed < STOPPED_SPEED_KTS) with only
  // 1 observation. vNAS doesn't send updates for stationary aircraft, so they would
  // otherwise never appear. Since they're not moving, interpolation isn't needed -
  // their VATSIM position is valid as-is. The reported speed decides, not the held groundspeed of 0, so an
  // aircraft first seen moving is not drawn held and then hidden when display time passes its first report. An
  // aircraft a vNAS drop holds is drawn at the hold's point, the only sample in its drawn list until a newer arrives.
  // One the previous frame drew stays drawn with the single report a vNAS drop leaves it: the store eases it there.
  const isLone = isLoneMovingReport(timeline.observationCount, timeline.reportedGroundspeed)
  if (isLone && !timeline.heldAtDrop && !sharedInterpolatedStates.has(callsign)) return false

  // Still require at least 1 observation
  if (timeline.observationCount < 1) return false

  // Skip aircraft drawn outside the user-configured range: the store works out a margin beyond it
  return !(range && isOutsideDrawRadius(timeline, range))
}

/** Update an entry field by field, to avoid object allocation. */
function updateStateInPlace(existing: InterpolatedAircraftState, interpolated: InterpolatedAircraftState): void {
  existing.callsign = interpolated.callsign
  existing.cid = interpolated.cid
  existing.transponder = interpolated.transponder
  existing.interpolatedLatitude = interpolated.interpolatedLatitude
  existing.interpolatedLongitude = interpolated.interpolatedLongitude
  existing.interpolatedAltitude = interpolated.interpolatedAltitude
  existing.reportedAltitude = interpolated.reportedAltitude
  existing.interpolatedGroundspeed = interpolated.interpolatedGroundspeed
  existing.interpolatedHeading = interpolated.interpolatedHeading
  existing.interpolatedPitch = interpolated.interpolatedPitch
  existing.interpolatedRoll = interpolated.interpolatedRoll
  existing.aircraftType = interpolated.aircraftType
  existing.departure = interpolated.departure
  existing.arrival = interpolated.arrival
  existing.isInterpolated = interpolated.isInterpolated
  existing.verticalRate = interpolated.verticalRate
  existing.turnRate = interpolated.turnRate
  existing.acceleration = interpolated.acceleration
  existing.track = interpolated.track
  existing.timestamp = interpolated.timestamp
  existing.displayDelay = interpolated.displayDelay
  existing.displayTime = interpolated.displayTime
  existing.isOnGround = interpolated.isOnGround
  existing.reportedAirborne = interpolated.reportedAirborne
  existing.heightAboveGround = interpolated.heightAboveGround
  existing.sourceGroundHeight = interpolated.sourceGroundHeight
  existing.sourceGroundIsCurrent = interpolated.sourceGroundIsCurrent
  existing.inContact = interpolated.inContact
  existing.groundBlendWeight = interpolated.groundBlendWeight
  existing.groundBlendDescending = interpolated.groundBlendDescending
  existing.isReplay = interpolated.isReplay
}

/**
 * Write the timeline store's states at the source's time into the shared map, adding each drawn callsign to
 * `activeCallsigns`.
 */
function collectTimelineStates(
  source: ReturnType<typeof getAircraftDataSource>,
  now: number,
  activeCallsigns: Set<string>,
  orientationEnabled: boolean,
  orientationIntensity: number,
): void {
  // The timeline store handles interpolation uniformly for all sources:
  // - Main app: Uses VATSIM/vNAS/RealTraffic with source-specific display delays
  // - Insets: Uses broadcast observations (fed from useBroadcastAircraft)
  // - Buffer replay: Scrubs through existing timeline with virtual "now" time
  // - Imported replay: Uses loaded snapshots with zero display delay
  // With no reference position (no airport selected yet) nothing is drawn, so nothing is worked out
  const range = currentDrawRange()
  const timelineStates: Map<string, TimelineInterpolationResult> = range
    ? useAircraftTimelineStore.getState().getInterpolatedStates(now, range)
    : new Map()

  for (const [callsign, timeline] of timelineStates) {
    if (!isDrawnThisFrame(callsign, timeline, range)) continue

    activeCallsigns.add(callsign)
    restartWhenRedrawn(timeline)

    // Convert timeline result to InterpolatedAircraftState
    // The replay flag comes from the same data-source read as `now`, so the frame's data time and flag agree
    const isReplay = source.playbackMode !== 'live'
    const interpolated = timelineToInterpolatedState(timeline, now, orientationEnabled, orientationIntensity, isReplay)

    // Reuse existing entry or create new one
    const existing = sharedInterpolatedStates.get(callsign)
    if (existing) {
      updateStateInPlace(existing, interpolated)
    } else {
      sharedInterpolatedStates.set(callsign, interpolated)
    }
  }
}

/** Trigger React re-render for subscribers when aircraft count changes. */
function notifyCountChange(): void {
  const currentCount = sharedInterpolatedStates.size
  if (currentCount !== sharedLastAircraftCountRef.current) {
    sharedLastAircraftCountRef.current = currentCount
    for (const callback of subscribers) {
      callback()
    }
  }
}

/** The playback speed while a replay is playing, null live or paused */
function playingSpeed(): number | null {
  const { isPlaying, playbackMode, playbackSpeed } = useReplayStore.getState()
  return isPlaying && playbackMode !== 'live' ? playbackSpeed : null
}

function runInterpolationFrame() {
  performanceMonitor.startTimer('interpolation')

  // Get timing and mode info from unified source (handles live vs replay mode)
  const source = getAircraftDataSource()
  noteInterpolationFrame({ time: source.timestamp, replaySpeed: playingSpeed() })

  // Use source timestamp as "now" - for live mode this is Date.now(),
  // for replay mode this is calculated based on segment progress
  const now = source.timestamp

  // Track which callsigns are still active
  const activeCallsigns = new Set<string>()

  const orientationEnabled = sharedOrientationEnabledRef.current
  const orientationIntensity = sharedOrientationIntensityRef.current

  handlePlaybackModeChange(source.playbackMode)
  collectTimelineStates(source, now, activeCallsigns, orientationEnabled, orientationIntensity)

  // Update frame timestamp for rate calculations
  setTimelineFrameTime(now)

  for (const callsign of activeCallsigns) {
    const entry = sharedInterpolatedStates.get(callsign)
    if (!entry) continue // Safety check
    correctHeightAndAttitude(callsign, entry, now, orientationEnabled, orientationIntensity)
  }

  removeStaleEntries(activeCallsigns)
  notifyCountChange()

  performanceMonitor.endTimer('interpolation')
}

/**
 * Gives the aircraft as they are drawn, by callsign, kept up to date on every display frame by one animation loop.
 *
 * However many components call the hook, one loop runs and all of them get the same Map, so every viewport, label and
 * panel shows an aircraft at the same place. The loop starts with the first component and stops when the last one
 * unmounts. A component re-renders when the number of aircraft changes; anything that follows their motion reads the
 * Map on each frame, since its entries are updated in place.
 *
 * Each frame, at the time `getAircraftDataSource` gives (now, or the place in a replay):
 * - `aircraftTimelineStore` works out where each aircraft is from its observations, whatever their source, between them
 *   or past the newest one. Without a reference position in `vatsimStore` nothing is drawn; with one, the aircraft within
 *   the data radius of the settings and those a viewport follows.
 * - `timelineToInterpolatedState` limits how fast the heading turns, works out the smoothed rates and, unless the
 *   emulation is off in the settings, the pitch from the vertical rate and the roll from the bank angle or turn rate.
 *   An inset is drawn with the pitch and roll the main window sends it.
 * - `correctHeightAndAttitude` puts the aircraft over the sampled terrain and adds the landing flare.
 * - Aircraft no longer in the data are taken out.
 *
 * @returns The shared Map of callsign to drawn state, the same one on every call
 *
 * @example
 * const interpolatedAircraft = useAircraftInterpolation()
 * const aircraft = interpolatedAircraft.get('AAL123')
 * if (aircraft) {
 *   console.log(aircraft.interpolatedLatitude, aircraft.interpolatedLongitude, aircraft.interpolatedAltitude)
 * }
 *
 * @see docs/architecture/aircraft-timeline.md - data flow diagram
 */
export function useAircraftInterpolation(): Map<string, InterpolatedAircraftState> {
  // Version counter to trigger re-renders when data changes
  const [, setVersion] = useState(0)

  // Subscribe to store changes and manage singleton lifecycle
  useEffect(() => {
    hookInstanceCount++

    // Subscribe to settings for orientation emulation and distance filtering
    const unsubscribeSettings = useSettingsStore.subscribe((state) => {
      sharedOrientationEnabledRef.current = state.aircraft.orientationEmulation
      sharedOrientationIntensityRef.current = state.aircraft.orientationIntensity
      sharedAircraftDataRadiusNMRef.current = state.memory.aircraftDataRadiusNM
    })

    // Subscribe to vatsimStore for reference position (airport location)
    // This gates interpolation to only run after an airport is selected
    const unsubscribeVatsim = useVatsimStore.subscribe((state) => {
      sharedReferencePositionRef.current = state.referencePosition
    })

    // Initialize settings refs
    const settingsState = useSettingsStore.getState()
    sharedOrientationEnabledRef.current = settingsState.aircraft.orientationEmulation
    sharedOrientationIntensityRef.current = settingsState.aircraft.orientationIntensity
    sharedAircraftDataRadiusNMRef.current = settingsState.memory.aircraftDataRadiusNM

    // Initialize reference position from vatsimStore
    sharedReferencePositionRef.current = useVatsimStore.getState().referencePosition

    // Subscribe this component to updates (for React re-renders when aircraft count changes)
    const updateCallback = () => setVersion((v) => v + 1)
    subscribers.add(updateCallback)

    return () => {
      hookInstanceCount--
      unsubscribeSettings()
      unsubscribeVatsim()
      subscribers.delete(updateCallback)

      // Stop animation loop when last component unmounts
      if (hookInstanceCount === 0 && animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId)
        animationFrameId = null
        animationLoopRunning = false
      }
    }
  }, [])

  // Start singleton animation loop (only once, regardless of hook calls)
  // Both main app and insets now run the animation loop - insets use the timeline
  // store populated by useBroadcastAircraft for smooth interpolation.
  useEffect(() => {
    if (!animationLoopRunning) {
      animationLoopRunning = true
      animationFrameId = requestAnimationFrame(updateInterpolation)
    }
  }, [])

  return sharedInterpolatedStates
}
