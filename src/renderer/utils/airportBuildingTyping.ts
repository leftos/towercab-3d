/**
 * The selected airport's building typing: the shape fallback area and the building-type lookup,
 * applied together once the airport's lookup load settles.
 */

import type { BuildingTypeLookup } from '@/types'
import { FenceSide, type ShapeFallbackArea } from '@/utils/buildingStyle'

/** The aerodrome boundary questions `fenceArea` asks; `AerodromeService` answers them. */
export interface FenceQueries {
  /** The inside test for an airport's loaded boundary, or null when it has none. */
  fenceOf(icao: string): ((lon: number, lat: number) => boolean) | null
  containsAny(lon: number, lat: number): boolean
}

/**
 * The shape fallback area of a selected airport: INSIDE its fence, OUTSIDE every loaded fence, or
 * NEITHER when that is not known: no position, or inside another airport's fence. Null when the
 * airport has no loaded boundary, which turns the shape fallback off.
 *
 * @param fences - The loaded aerodrome boundaries
 * @param icao - The selected airport
 * @returns Where a longitude and latitude in degrees lie against the fences, or null with no boundary
 */
export function fenceArea(fences: FenceQueries, icao: string): ShapeFallbackArea | null {
  const inside = fences.fenceOf(icao)
  if (inside === null) return null
  return (lon, lat) => {
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) return FenceSide.NEITHER
    if (inside(lon, lat)) return FenceSide.INSIDE
    return fences.containsAny(lon, lat) ? FenceSide.NEITHER : FenceSide.OUTSIDE
  }
}

/** What the airport typing reads and sets; the viewer passes the real services and setters. */
export interface AirportTypingTarget {
  /** Loads the aerodrome boundaries; a failed load is tried again by the next call. */
  loadFences(): Promise<void>
  /** Loads the airport's lookup; null when it has none. */
  load(icao: string): Promise<BuildingTypeLookup | null>
  /** The airport's shape fallback area, or null when it has no loaded boundary. */
  area(icao: string): ShapeFallbackArea | null
  setArea(area: ShapeFallbackArea | null): void
  setLookup(lookup: BuildingTypeLookup | null): void
  /** Restyles this viewer's tileset. */
  restyle(): void
}

/**
 * Starts typing an airport's buildings: loads the aerodrome boundaries and the airport's lookup side
 * by side. When the lookup load settles (a lookup, none, or a failure, which logs and counts as
 * none), and only if the returned stop has not run, it sets the shape area and the lookup and
 * restyles once. When the boundaries arrive after that, and stop has not run, it makes the area
 * again and, when that area exists, sets it and restyles once more, since the first area was null
 * without them; an airport without a boundary sets and restyles nothing, and a failed load logs
 * and changes nothing else. With no airport, it clears both and restyles at once, and loads
 * nothing.
 *
 * Each window (the main one or an inset iframe) holds its own area and lookup, set by its viewers;
 * only the main window's viewer clears them when stopped.
 *
 * @param icao - The selected airport, or undefined for none
 * @param isInset - Whether the viewer is an inset
 * @param target - The loaders, setters and restyle to use
 * @returns Stops the typing: a later settle applies nothing
 */
export function startAirportBuildingTyping(
  icao: string | undefined,
  isInset: boolean,
  target: AirportTypingTarget,
): () => void {
  let stopped = false
  let applied = false
  const stop = () => {
    stopped = true
    if (!isInset) {
      target.setArea(null)
      target.setLookup(null)
    }
  }
  if (!icao) {
    target.setArea(null)
    target.setLookup(null)
    target.restyle()
    return stop
  }
  const apply = (lookup: BuildingTypeLookup | null) => {
    if (stopped) return
    target.setArea(target.area(icao))
    target.setLookup(lookup)
    applied = true
    target.restyle()
  }
  target
    .loadFences()
    .then(
      () => {
        if (stopped || !applied) return
        const area = target.area(icao)
        if (area === null) return
        target.setArea(area)
        target.restyle()
      },
      (error: unknown) => {
        if (stopped) return
        console.error(
          `[airportBuildingTyping] Aerodrome boundaries failed to load; hangars, garages and houses near ${icao} are typed by tags and lookup only`,
          error,
        )
      },
    )
    .catch((error: unknown) => {
      if (stopped) return
      console.error(`[airportBuildingTyping] Could not apply the building typing for ${icao}:`, error)
    })
  target
    .load(icao)
    .then(apply, (error: unknown) => {
      console.warn(`[airportBuildingTyping] No building-type lookup for ${icao}; typing by tags and shape only:`, error)
      apply(null)
    })
    .catch((error: unknown) => {
      console.error(`[airportBuildingTyping] Could not apply the building typing for ${icao}:`, error)
    })
  return stop
}
