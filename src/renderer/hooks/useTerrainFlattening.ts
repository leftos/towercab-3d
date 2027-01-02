/**
 * Terrain Flattening Hook
 *
 * Flattens airport runway surfaces by modifying terrain mesh vertex heights.
 * Uses a custom terrain provider wrapper that intercepts tile requests and
 * adjusts heights for vertices inside runway polygons.
 *
 * ## How It Works
 * 1. Wraps the viewer's terrain provider with FlatteningTerrainProvider, whenever it arrives
 * 2. Generates polygons from the runways and the airport surface data, again when either comes late
 * 3. When tiles arrive, vertices inside polygons get flattened
 * 4. Reloads the globe's tiles when it may hold some of another shape
 * 5. Announces every ground change through the globe's terrainProviderChanged, so placed models
 *    sample their ground again
 */

import * as Cesium from 'cesium'
import { useEffect, useRef, useState } from 'react'
import { useAirportStore } from '@/stores/airportStore'
import { fieldElevationFt } from '@/utils/fieldElevation'
import { airportPolygonService } from '../services/AirportPolygonService'
import { airportSurfacesService } from '../services/AirportSurfacesService'
import { useViewportStore } from '../stores/viewportStore'
import { type FlatteningTerrainProvider, getFlatteningTerrainProvider } from '../terrain/FlatteningTerrainProvider'
import type { Runway } from '../types/airport'
import { announceGroundChange, FINE_TILE_LEVEL, hasFineTileIn, reloadGlobeTiles } from '../utils/terrainCache'

interface UseTerrainFlatteningOptions {
  /** Cesium viewer instance */
  viewer: Cesium.Viewer | null
  /** Current airport ICAO code */
  currentAirportIcao: string | null
  /** Runways for the current airport */
  runways: Runway[]
  /** Enable terrain flattening */
  enabled: boolean
  /** Edge blend distance in meters */
  blendDistance: number
}

/** What the polygons of an airport were last built from, and whether there were any */
interface PolygonBuild {
  icao: string
  runways: Runway[]
  surfacesLoaded: boolean
  hasPolygons: boolean
}

/** The flattened ground of one viewer on one terrain provider */
interface FlattenedGround {
  viewer: Cesium.Viewer
  provider: FlatteningTerrainProvider
  /** Null while flattening does not apply: switched off, or no airport */
  lastBuild: PolygonBuild | null
  /** False once the hook is unmounted or the viewer has another provider */
  active: boolean
}

/** What the ground of the current airport is made from */
interface GroundInputs extends Omit<UseTerrainFlatteningOptions, 'viewer'> {
  surfacesLoaded: boolean
  /** Height for runways whose ends have none */
  airportElevationFt: ReturnType<typeof fieldElevationFt>
}

interface GroundChange {
  reload: boolean
  announce: boolean
}

/** Loads the airport surface data; true once the load has ended, also when it failed. */
function useSurfacesLoaded(): boolean {
  const [surfacesLoaded, setSurfacesLoaded] = useState(airportSurfacesService.isLoaded())

  useEffect(() => {
    if (!surfacesLoaded) {
      airportSurfacesService
        .load()
        .then(() => {
          setSurfacesLoaded(true)
          console.log('[TerrainFlattening] Airport surfaces data loaded')
        })
        .catch((error) => {
          console.warn('[TerrainFlattening] Failed to load airport surfaces data:', error)
          // Still mark as loaded (empty) so flattening can proceed with just runways
          setSurfacesLoaded(true)
        })
    }
  }, [surfacesLoaded])

  return surfacesLoaded
}

/** The viewer's terrain provider, wrapped as soon as it arrives; null while there is no real terrain. */
function useFlatteningProvider(viewer: Cesium.Viewer | null): FlatteningTerrainProvider | null {
  const [terrain, setTerrain] = useState<{ viewer: Cesium.Viewer; provider: FlatteningTerrainProvider } | null>(null)

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return

    const follow = (provider: Cesium.TerrainProvider | undefined): void => {
      const wrapped = provider instanceof Cesium.CesiumTerrainProvider ? getFlatteningTerrainProvider(provider) : null
      setTerrain((previous) => {
        if (!wrapped) return null
        // An announced ground change keeps the provider, and must not cause another run
        return previous?.viewer === viewer && previous.provider === wrapped ? previous : { viewer, provider: wrapped }
      })
    }

    follow(viewer.terrainProvider)
    return viewer.scene.globe.terrainProviderChanged.addEventListener(follow)
  }, [viewer])

  return terrain?.viewer === viewer ? terrain.provider : null
}

function clearGround(ground: FlattenedGround): GroundChange | null {
  const { lastBuild, provider } = ground
  if (!lastBuild) return null

  provider.clearFlatteningPolygons()
  ground.lastBuild = null
  return { reload: true, announce: lastBuild.hasPolygons }
}

/** Whether the last build still holds. The blend distance alone does not make it stale. */
function isUpToDate(build: PolygonBuild | null, inputs: GroundInputs): boolean {
  if (build?.icao !== inputs.currentAirportIcao || build.runways !== inputs.runways) return false
  // A load that failed ends without data, and leaves nothing to add
  return build.surfacesLoaded || !inputs.surfacesLoaded || !airportSurfacesService.isLoaded()
}

/**
 * Widest blend the settings slider allows, in metres: a fine tile this close to the levelled areas
 * still shows the blended strip around them.
 */
const MAX_BLEND_DISTANCE_METERS = 100

/** Grows the polygon bounds by the widest blend strip the settings slider allows, on every side. */
function widenByBlendStrip(bounds: Cesium.Rectangle): Cesium.Rectangle {
  const { latitude } = Cesium.Rectangle.center(bounds)
  const latitudeMargin = MAX_BLEND_DISTANCE_METERS / Cesium.Ellipsoid.WGS84.maximumRadius
  const longitudeMargin = latitudeMargin / Math.cos(latitude)
  return new Cesium.Rectangle(
    bounds.west - longitudeMargin,
    bounds.south - latitudeMargin,
    bounds.east + longitudeMargin,
    bounds.north + latitudeMargin,
  )
}

function buildGround(ground: FlattenedGround, icao: string, inputs: GroundInputs): GroundChange {
  const { runways, airportElevationFt, blendDistance } = inputs
  const { provider, viewer } = ground
  const hadPolygons = ground.lastBuild?.hasPolygons ?? false
  const { polygons, bounds } = airportPolygonService.generateRunwayPolygons(
    icao,
    runways,
    airportElevationFt,
    blendDistance,
  )
  const hasPolygons = polygons.length > 0
  ground.lastBuild = { icao, runways, surfacesLoaded: airportSurfacesService.isLoaded(), hasPolygons }

  if (!hasPolygons) {
    console.log(`[TerrainFlattening] No polygons for ${icao}`)
    provider.clearFlatteningPolygons()
    return { reload: false, announce: hadPolygons }
  }

  provider.setFlatteningPolygons(polygons)
  const runwayCount = polygons.filter((p) => p.source === 'runway').length
  const pavementCount = polygons.length - runwayCount
  console.log(
    `[TerrainFlattening] Set ${polygons.length} polygons for ${icao} (${runwayCount} runways, ${pavementCount} pavements)`,
  )
  // New tiles come with the new polygons; only tiles the globe already holds there are of another shape
  const levelledArea = widenByBlendStrip(Cesium.Rectangle.fromDegrees(...bounds))
  return { reload: hasFineTileIn(viewer, levelledArea, FINE_TILE_LEVEL), announce: true }
}

/** Brings the polygons up to date with the inputs; null when they already were. */
function updateGround(ground: FlattenedGround, inputs: GroundInputs): GroundChange | null {
  const { currentAirportIcao, enabled } = inputs
  if (!enabled || !currentAirportIcao) return clearGround(ground)
  if (isUpToDate(ground.lastBuild, inputs)) return null
  return buildGround(ground, currentAirportIcao, inputs)
}

/** Makes the drawn globe and everything that stands on it follow a change of the polygons. */
function settleGround(ground: FlattenedGround, change: GroundChange, refreshCamera: () => void): void {
  const { viewer } = ground
  if (change.reload) {
    reloadGlobeTiles(viewer)
      .then(() => {
        if (ground.active && !viewer.isDestroyed()) refreshCamera()
      })
      .catch((error) => {
        console.error('[TerrainFlattening] Failed to reload the terrain tiles:', error)
      })
  }
  if (change.announce) announceGroundChange(viewer)
}

/**
 * Flatten runway surfaces by modifying terrain mesh heights
 *
 * @param options - Hook configuration options
 */
export function useTerrainFlattening({
  viewer,
  currentAirportIcao,
  runways,
  enabled,
  blendDistance,
}: UseTerrainFlatteningOptions): void {
  // Get refreshCamera action to trigger camera recalculation after terrain changes
  const refreshCamera = useViewportStore((state) => state.refreshCamera)
  const airportElevationFt = useAirportStore((state) => fieldElevationFt(state.currentAirport))
  const surfacesLoaded = useSurfacesLoaded()
  const provider = useFlatteningProvider(viewer)
  const groundRef = useRef<FlattenedGround | null>(null)

  // A new viewer or provider starts without polygons, so the next effect builds them for it
  useEffect(() => {
    if (!viewer || !provider) return

    const ground: FlattenedGround = { viewer, provider, lastBuild: null, active: true }
    groundRef.current = ground
    return () => {
      ground.active = false
      provider.clearFlatteningPolygons()
      groundRef.current = null
    }
  }, [viewer, provider])

  useEffect(() => {
    const ground = groundRef.current
    if (!ground || !viewer || !provider || viewer.isDestroyed()) return

    const change = updateGround(ground, {
      currentAirportIcao,
      runways,
      airportElevationFt,
      enabled,
      blendDistance,
      surfacesLoaded,
    })
    if (change) settleGround(ground, change, refreshCamera)
  }, [
    viewer,
    provider,
    currentAirportIcao,
    runways,
    airportElevationFt,
    enabled,
    blendDistance,
    refreshCamera,
    surfacesLoaded,
  ])
}

export default useTerrainFlattening
