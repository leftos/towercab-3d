/**
 * What the RealTraffic poller goes by in the other stores: the airports whose traffic is wanted, whether RealTraffic is
 * the source, and whether a vNAS session keeps it out.
 */

import { useAirportStore } from '@/stores/airportStore'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { useViewportStore } from '@/stores/viewportStore'
import { isInSession, useVnasStore } from '@/stores/vnasStore'
import type { Airport } from '@/types/airport'
import { isInTrafficBox } from '@/utils/trafficBox'
import { isOrbitFollowing } from '@/utils/viewingContext'

export type WantedAirport = Pick<Airport, 'icao' | 'lat' | 'lon'>

/** The airport last closed while the main view follows an aircraft in orbit; null as soon as that follow ends */
let closedAirport: WantedAirport | null = null

/** Whether a vNAS session keeps real-world traffic out: no request is made and no answer is taken */
export function heldBySession(): boolean {
  return isInSession(useVnasStore.getState().status)
}

export function isRealTrafficSource(): boolean {
  return useGlobalSettingsStore.getState().realtraffic.dataSource === 'realtraffic'
}

/** Whether the main view follows; an inset can be the active view, but closes with its airport */
function isFollowingInOrbit(): boolean {
  const { followMode, followingCallsign } = useViewportStore.getState().getMainViewport().cameraState
  return isOrbitFollowing(followMode, followingCallsign)
}

/**
 * The airports whose traffic is wanted now: the open one. While an aircraft is followed in orbit after its airport was
 * closed, that airport stays wanted, since the aircraft would vanish without its traffic.
 */
export function wantedAirports(): readonly WantedAirport[] {
  const { currentAirport } = useAirportStore.getState()
  if (currentAirport) return [currentAirport]
  return closedAirport && isFollowingInOrbit() ? [closedAirport] : []
}

/** Whether a position lies in the box of an airport that is wanted now */
export function isAroundWanted(position: { latitude: number; longitude: number }): boolean {
  const { radiusNm } = useGlobalSettingsStore.getState().realtraffic
  return wantedAirports().some((airport) => isInTrafficBox(position, airport, radiusNm))
}

function watchAirports(onChange: () => void): void {
  useAirportStore.subscribe(({ currentAirport }, previous) => {
    if (currentAirport === previous.currentAirport) return
    closedAirport = !currentAirport && isFollowingInOrbit() ? previous.currentAirport : null
    onChange()
  })
  useViewportStore.subscribe(() => {
    if (!closedAirport || isFollowingInOrbit()) return
    closedAirport = null
    onChange()
  })
}

/** What the poller does when a condition changes */
export interface ConditionListeners {
  wantedChanged: () => void
  sourceLeft: () => void
  sessionLeft: () => void
}

let isWatching = false

/**
 * Follows the conditions from the first call on. The poller calls it when it is first used, not when it is loaded:
 * the stores import each other in a circle, so one may not be there yet.
 */
export function watchConditions(listeners: ConditionListeners): void {
  if (isWatching) return
  isWatching = true
  watchAirports(listeners.wantedChanged)
  useGlobalSettingsStore.subscribe(({ realtraffic }, previous) => {
    const wasSource = previous.realtraffic.dataSource === 'realtraffic'
    if (wasSource && realtraffic.dataSource !== 'realtraffic') listeners.sourceLeft()
  })
  useVnasStore.subscribe(({ status }, previous) => {
    if (isInSession(previous.status) && !isInSession(status)) listeners.sessionLeft()
  })
}

/** Forgets the closed airport, as at the start of the app */
export function resetConditions(): void {
  closedAirport = null
}
