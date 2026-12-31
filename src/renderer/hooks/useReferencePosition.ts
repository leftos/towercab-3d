import { useEffect, useRef } from 'react'
import type { Airport, InterpolatedAircraftState } from '@/types'
import type { FollowMode } from '@/types/camera'
import { getTowerPosition } from '@/utils/towerHeight'
import { isOrbitFollowing } from '@/utils/viewingContext'

/** A move of the reference position smaller than this (~10 m) is not sent. */
const MIN_CHANGE_DEG = 0.0001

interface GeoPosition {
  lat: number
  lon: number
}

/** Everything the reference position is chosen from, and where it is sent. */
export interface ReferencePositionOptions {
  currentAirport: Airport | null
  /** Tower height above the field in meters */
  towerHeight: number
  /** The tower's own camera position, or null to use the airport's */
  customTowerPosition: (GeoPosition & { height: number }) | null
  followMode: FollowMode
  followingCallsign: string | null
  interpolatedAircraft: ReadonlyMap<string, InterpolatedAircraftState>
  setReferencePosition: (lat: number, lon: number) => void
}

/** The tower with an airport, else the aircraft followed in orbit once it is drawn, else null. */
function findReference(options: Omit<ReferencePositionOptions, 'setReferencePosition'>): GeoPosition | null {
  const { currentAirport, followMode, followingCallsign } = options
  if (currentAirport) {
    const tower = getTowerPosition(currentAirport, options.towerHeight, options.customTowerPosition ?? undefined)
    return { lat: tower.latitude, lon: tower.longitude }
  }
  if (!isOrbitFollowing(followMode, followingCallsign) || !followingCallsign) return null
  const followed = options.interpolatedAircraft.get(followingCallsign)
  return followed ? { lat: followed.interpolatedLatitude, lon: followed.interpolatedLongitude } : null
}

/**
 * Keeps the point VATSIM traffic is loaded around at the tower, or at the aircraft followed in orbit without an airport.
 *
 * Each position sent refilters the traffic, so one within `MIN_CHANGE_DEG` of the last is not sent. The effect runs when
 * its inputs change, not as the followed aircraft moves: the aircraft map is one object changed in place.
 *
 * @param options - The view state the position is chosen from, and the store action that takes it.
 */
export function useReferencePosition(options: ReferencePositionOptions): void {
  const {
    currentAirport,
    towerHeight,
    customTowerPosition,
    followMode,
    followingCallsign,
    interpolatedAircraft,
    setReferencePosition,
  } = options
  const lastSentRef = useRef<GeoPosition | null>(null)

  useEffect(() => {
    const position = findReference({
      currentAirport,
      towerHeight,
      customTowerPosition,
      followMode,
      followingCallsign,
      interpolatedAircraft,
    })
    if (!position) return

    const last = lastSentRef.current
    const isMoved =
      !last || Math.abs(last.lat - position.lat) > MIN_CHANGE_DEG || Math.abs(last.lon - position.lon) > MIN_CHANGE_DEG
    if (!isMoved) return

    lastSentRef.current = position
    setReferencePosition(position.lat, position.lon)
  }, [
    currentAirport,
    towerHeight,
    customTowerPosition,
    followMode,
    followingCallsign,
    interpolatedAircraft,
    setReferencePosition,
  ])
}
