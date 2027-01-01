/** The flights of a view's camera: which picks start one, what ends one early, and what the stores hear of it */

import * as Cesium from 'cesium'
import { useEffect } from 'react'
import {
  AIRPORT_FLYTO_DURATION,
  GLOBE_ARRIVAL_LOOK_DOWN_HEIGHT,
  GLOBE_FLYTO_DURATION,
  GLOBE_VIEW_HEIGHT,
} from '@/constants/camera'
import { useAirportStore } from '@/stores/airportStore'
import { cameraBeforeFlight, withFlightWritten } from '@/stores/viewport/deviceViews'
import { MAIN_VIEWPORT_ID, updateViewportCameraState } from '@/stores/viewport/viewportHelpers'
import { useViewportStore } from '@/stores/viewportStore'
import { onViewSet } from '@/stores/viewResets'
import type { ViewMode } from '@/types'

/** Where a flight leaves its view's own camera: at an airport, or back after a follow */
interface Landing {
  viewportId: string
  icao: string | null
  viewMode: ViewMode
  heading: number
  pitch: number
}

/** The way a view looks, in degrees */
interface Look {
  heading: number
  pitch: number
}

/**
 * Writes the flight's exact target, unless the view has since left the airport or the free camera. A mode chosen on
 * the way gets its own heading and pitch back, and a new camera version, so that the view is placed in it
 */
function holdTarget({ viewportId, icao, viewMode, heading, pitch }: Landing): void {
  if ((useAirportStore.getState().currentAirport?.icao ?? null) !== icao) return
  useViewportStore.setState((prev) => {
    const camera = prev.viewports.find((v) => v.id === viewportId)?.cameraState
    if (!camera || camera.followingCallsign) return prev
    if (camera.viewMode === viewMode) return withFlightWritten(prev, viewportId, { heading, pitch })
    const own = cameraBeforeFlight(prev, viewportId, camera)
    const placed = { heading: own.heading, pitch: own.pitch, cameraVersion: camera.cameraVersion + 1 }
    return { viewports: updateViewportCameraState(prev.viewports, viewportId, () => placed) }
  })
}

/** Tells the store that a flight of the main view starts: a first scenery install waits for it to end */
export function takeOff(viewportId: string, kind: 'airport' | 'followEnd'): void {
  if (viewportId === MAIN_VIEWPORT_ID) useViewportStore.getState().beginMainFlight(kind)
}

/** Lets the store see the flying view as it is, before the flight writes `written` over it */
export function checkFlight(viewportId: string, written: { heading?: number; pitch?: number }): void {
  if (viewportId === MAIN_VIEWPORT_ID) useViewportStore.getState().checkMainFlight(written)
}

/** Ends a flight that reached its target */
export function land(landing: Landing): void {
  checkFlight(landing.viewportId, {})
  holdTarget(landing)
  if (landing.viewportId === MAIN_VIEWPORT_ID) useViewportStore.getState().landMainFlight()
}

/** Ends a flight that was cut short: nothing that waited for its landing happens */
export function abortFlight(viewportId: string): void {
  if (viewportId === MAIN_VIEWPORT_ID) useViewportStore.getState().cancelMainFlight()
}

/** What the camera hook holds of the flight under way */
export interface FlightRefs {
  isFlyingToAirportRef: { current: boolean }
  isAnimatingToFollowRef: { current: boolean }
  fovAnimationRef: { current: FovAnimation | null }
  /** Set when a new camera ended a flight, until the next placement: it ends no follow with a flight back */
  isViewSetRef: { current: boolean }
}

/**
 * Ends a flight of the view when a bookmark, a reset or Back to Cab gives it a new camera, and asks for a placement,
 * also when the new camera has the very angles of the moment. The flight out to the globe goes on
 */
export function useFlightEndedByNewCamera(
  viewer: Cesium.Viewer | null,
  viewportId: string,
  refs: FlightRefs,
  setPlacementVersion: (next: (version: number) => number) => void,
): void {
  const { isFlyingToAirportRef, isAnimatingToFollowRef, isViewSetRef } = refs
  useEffect(() => {
    if (!viewer) return
    return onViewSet((setViewportId) => {
      const isFlying = isFlyingToAirportRef.current || isAnimatingToFollowRef.current
      if (setViewportId !== viewportId || !isFlying || !useAirportStore.getState().currentAirport) return
      isViewSetRef.current = true
      viewer.camera.cancelFlight()
      setPlacementVersion((version) => version + 1)
    })
  }, [viewer, viewportId, isFlyingToAirportRef, isAnimatingToFollowRef, isViewSetRef, setPlacementVersion])
}

/** Puts the heading and pitch of before the flight back into the main view; an inset has no record of its own */
function giveBackLook(viewportId: string): void {
  if (viewportId !== MAIN_VIEWPORT_ID) return
  useViewportStore.setState((prev) => {
    const camera = prev.viewports.find((v) => v.id === viewportId)?.cameraState
    if (!camera) return prev
    const { heading, pitch } = cameraBeforeFlight(prev, viewportId, camera)
    return {
      viewports: updateViewportCameraState(prev.viewports, viewportId, () => ({ heading, pitch })),
      flownView: null,
    }
  })
}

/**
 * Drops the flight under way when the view's viewer is replaced or the view goes away: the old camera neither lands
 * nor cancels, and the next viewer's camera is placed as one that never flew
 */
export function useFlightDroppedWithViewer(viewer: Cesium.Viewer | null, viewportId: string, refs: FlightRefs): void {
  const { isFlyingToAirportRef, isAnimatingToFollowRef, fovAnimationRef } = refs
  useEffect(() => {
    if (!viewer) return
    return () => {
      if (!isFlyingToAirportRef.current && !isAnimatingToFollowRef.current) return
      isFlyingToAirportRef.current = false
      isAnimatingToFollowRef.current = false
      fovAnimationRef.current = null
      giveBackLook(viewportId)
      abortFlight(viewportId)
    }
  }, [viewer, viewportId, isFlyingToAirportRef, isAnimatingToFollowRef, fovAnimationRef])
}

/**
 * Whether the camera flies to the airport now on screen, instead of being placed there at once
 * An inset is placed at its first airport, and so is a page at the airport it opens with.
 * @param previousIcao - The airport the view showed before, or null for none
 * @param icao - The airport it shows now, or null for none
 */
export function isFlownTo(viewportId: string, previousIcao: string | null, icao: string | null): boolean {
  if (icao === null || icao === previousIcao || useAirportStore.getState().placeAtOnce) return false
  return previousIcao !== null || viewportId === MAIN_VIEWPORT_ID
}

/**
 * The height above which a flight that starts now looks down, so that the Earth stays in the picture
 * @returns The height in metres, or undefined for a flight that starts below it, which turns evenly all the way
 */
export function lookDownHeight(viewer: Cesium.Viewer): number | undefined {
  const { height } = viewer.camera.positionCartographic
  return height > GLOBE_ARRIVAL_LOOK_DOWN_HEIGHT ? GLOBE_ARRIVAL_LOOK_DOWN_HEIGHT : undefined
}

/** A change of the field of view over a flight, in degrees and seconds: Cesium's flyTo leaves it alone */
export interface FovAnimation {
  startFov: number
  targetFov: number
  startTime: number
  duration: number
}

/** The change to fly to an airport with, or null when the field of view waits for the landing */
export function airportFovAnimation(
  viewer: Cesium.Viewer,
  isOnTheWay: boolean,
  targetFov: number,
): FovAnimation | null {
  return isOnTheWay ? fovAnimationTo(viewer, targetFov, AIRPORT_FLYTO_DURATION) : null
}

/** The change from the camera's field of view now to `targetFov`, over `duration` seconds */
export function fovAnimationTo(viewer: Cesium.Viewer, targetFov: number, duration: number): FovAnimation {
  const { frustum } = viewer.camera
  const hasFov = frustum instanceof Cesium.PerspectiveFrustum && frustum.fov !== undefined
  const startFov = hasFov ? Cesium.Math.toDegrees(frustum.fov as number) : 60
  return { startFov, targetFov, startTime: Date.now(), duration }
}

/**
 * Whether a flight to an airport changes the field of view on its way, instead of at the landing: one from the globe
 * does, and so does one that cuts such a flight short
 * @param previousIcao - The airport the view showed before, or null for none
 * @param isFlyingToAirport - Whether a flight to an airport or the globe is under way
 * @param running - The change of the field of view under way, or null for none
 */
export function changesFovOnTheWay(
  previousIcao: string | null,
  isFlyingToAirport: boolean,
  running: FovAnimation | null,
): boolean {
  return previousIcao === null || (isFlyingToAirport && running !== null)
}

/**
 * Whether the flight under way goes on. One whose airport is no longer the one on screen is cancelled, which also
 * clears what it set, so call this before a new flight sets anything
 */
export function isFlightKept(viewer: Cesium.Viewer, isFlying: boolean, airportChanged: boolean): boolean {
  if (!isFlying) return false
  if (!airportChanged) return true
  viewer.camera.cancelFlight()
  return false
}

/** Whether two ways to look differ by more than a degree */
export function isTurned(from: Look, to: Look): boolean {
  return Math.abs(to.heading - from.heading) > 1 || Math.abs(to.pitch - from.pitch) > 1
}

/** Flies straight up from where the camera is, until the whole Earth shows */
export function flyToGlobe(viewer: Cesium.Viewer, isFlyingRef: { current: boolean }): void {
  const { longitude, latitude } = viewer.camera.positionCartographic
  const end = () => {
    isFlyingRef.current = false
  }
  isFlyingRef.current = true
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromRadians(longitude, latitude, GLOBE_VIEW_HEIGHT),
    orientation: { heading: 0, pitch: Cesium.Math.toRadians(-90), roll: 0 },
    duration: GLOBE_FLYTO_DURATION,
    complete: end,
    cancel: end,
  })
}
