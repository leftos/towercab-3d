/**
 * Aerodrome Service
 *
 * Loads the aerodrome boundary polygons (OSM `aeroway=aerodrome`) of the towered airports and
 * answers whether a position lies inside one.
 *
 * Data source: OpenStreetMap planet (ODbL 1.0, © OpenStreetMap contributors)
 * Compressed file: aerodromes.json.gz (~518 KB)
 *
 * In Tauri desktop mode: loads via Tauri's resource API with local decompression.
 * In remote browser mode: fetches from /api/aerodromes (pre-decompressed).
 */

import type { AerodromeBoundary, AerodromeData, AerodromeRing } from '@/types'
import { isTauri } from '../utils/tauriApi'

/** Timeout for fetch requests in milliseconds */
const FETCH_TIMEOUT = 30000

/**
 * Whether a position lies inside one ring, by even-odd ray casting east along the parallel.
 */
function ringContains(ring: AerodromeRing, lon: number, lat: number): boolean {
  let inside = false
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
    const [lonA, latA] = ring[previous]
    const [lonB, latB] = ring[index]
    if (latA > lat !== latB > lat && lon < ((lonB - lonA) * (lat - latA)) / (latB - latA) + lonA) {
      inside = !inside
    }
  }
  return inside
}

/** Whether a position lies inside any one of the rings. */
function ringsContain(rings: readonly AerodromeRing[], lon: number, lat: number): boolean {
  for (const ring of rings) {
    if (ringContains(ring, lon, lat)) return true
  }
  return false
}

/**
 * Whether a position lies inside a boundary: inside one polygon's outer ring and inside none of
 * that polygon's holes.
 *
 * @param boundary - The airport's boundary polygons
 * @param lon - Longitude in degrees
 * @param lat - Latitude in degrees
 * @returns true when the position is inside the aerodrome
 */
export function pointInBoundary(boundary: AerodromeBoundary, lon: number, lat: number): boolean {
  for (const polygon of boundary.polygons) {
    if (!ringContains(polygon.outer, lon, lat)) continue
    if (ringsContain(polygon.holes ?? [], lon, lat)) continue
    return true
  }
  return false
}

/** A boundary's bounding box in degrees: west, south, east, north. */
type BoundingBox = readonly [number, number, number, number]

/** Each boundary's bounding box, computed on its first test. */
const BOUNDING_BOXES = new WeakMap<AerodromeBoundary, BoundingBox>()

/** The bounding box of a boundary's outer rings. */
function boundingBox(boundary: AerodromeBoundary): BoundingBox {
  let box = BOUNDING_BOXES.get(boundary)
  if (box === undefined) {
    let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity]
    for (const polygon of boundary.polygons) {
      for (const [lon, lat] of polygon.outer) {
        west = Math.min(west, lon)
        east = Math.max(east, lon)
        south = Math.min(south, lat)
        north = Math.max(north, lat)
      }
    }
    box = [west, south, east, north]
    BOUNDING_BOXES.set(boundary, box)
  }
  return box
}

/** Whether a position lies inside a boundary, testing its bounding box before its rings. */
function boundaryContains(boundary: AerodromeBoundary, lon: number, lat: number): boolean {
  const [west, south, east, north] = boundingBox(boundary)
  return lon >= west && lon <= east && lat >= south && lat <= north && pointInBoundary(boundary, lon, lat)
}

/** The one-degree cell key of a position in degrees. */
function cellKey(lon: number, lat: number): number {
  return (Math.floor(lat) + 90) * 361 + Math.floor(lon) + 180
}

/**
 * Aerodrome Service
 *
 * Loads the aerodrome boundaries once and answers inside-the-fence questions.
 */
export class AerodromeService {
  /** Cached aerodrome data */
  private data: AerodromeData | null = null

  /** Whether the data is currently being loaded */
  private loading = false

  /** Promise that resolves when loading completes */
  private loadPromise: Promise<void> | null = null

  /** The boundaries listed under each one-degree cell, for `containsAny` */
  private cells = new Map<number, AerodromeBoundary[]>()

  /** The data set `cells` indexes */
  private boundariesOf: AerodromeData | null = null

  /**
   * Load the aerodrome boundary data
   *
   * This fetches and caches the data on the first call, and a call made while that fetch runs
   * waits on the same one. A failed load logs and rethrows, and the next call fetches again: only
   * a success is kept.
   */
  async load(): Promise<void> {
    if (this.data) return
    if (this.loading && this.loadPromise) {
      return this.loadPromise
    }

    this.loading = true
    this.loadPromise = this.doLoad()
    return this.loadPromise
  }

  private async doLoad(): Promise<void> {
    try {
      console.log('[AerodromeService] Loading aerodrome boundaries...')

      if (isTauri()) {
        // In Tauri mode, load from bundled resources
        await this.loadFromTauri()
      } else {
        // In remote browser mode, fetch from API
        await this.loadFromApi()
      }

      if (this.data) {
        console.log(`[AerodromeService] Loaded ${Object.keys(this.data.airports).length} aerodromes`)
      }
    } catch (error) {
      console.error('[AerodromeService] Failed to load aerodrome boundaries:', error)
      throw error
    } finally {
      this.loading = false
    }
  }

  /**
   * Load data from Tauri bundled resources
   */
  private async loadFromTauri(): Promise<void> {
    const [pathModule, fsModule] = await Promise.all([import('@tauri-apps/api/path'), import('@tauri-apps/plugin-fs')])

    // Read the compressed file (path must match tauri.conf.json resources entry)
    const resourcePath = await pathModule.resolveResource('resources/aerodromes.json.gz')
    const compressedData = await fsModule.readFile(resourcePath)

    // Decompress using the browser's DecompressionStream API
    const decompressedStream = new Blob([compressedData]).stream().pipeThrough(new DecompressionStream('gzip'))

    const reader = decompressedStream.getReader()
    const chunks: Uint8Array[] = []

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
    }

    // Combine chunks and decode as UTF-8
    const totalLength = chunks.reduce((acc, chunk) => acc + chunk.length, 0)
    const combined = new Uint8Array(totalLength)
    let offset = 0
    for (const chunk of chunks) {
      combined.set(chunk, offset)
      offset += chunk.length
    }

    const jsonText = new TextDecoder().decode(combined)
    this.data = JSON.parse(jsonText) as AerodromeData
  }

  /**
   * Load data from API endpoint (for remote browser mode)
   */
  private async loadFromApi(): Promise<void> {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT)

    try {
      const response = await fetch('/api/aerodromes', {
        signal: controller.signal,
      })
      clearTimeout(timeoutId)

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`)
      }

      this.data = (await response.json()) as AerodromeData
    } catch (error) {
      clearTimeout(timeoutId)
      throw error
    }
  }

  /**
   * The inside test for an airport's loaded boundary
   *
   * @param icao - Airport ICAO code (e.g., "KSFO")
   * @returns The inside test when the airport has a loaded boundary; null before the boundaries
   *   load, after a failed load, or for an airport without one
   */
  fenceOf(icao: string): ((lon: number, lat: number) => boolean) | null {
    const boundary = this.data?.airports[icao.toUpperCase()]
    if (boundary === undefined) return null
    return (lon, lat) => boundaryContains(boundary, lon, lat)
  }

  /**
   * Whether a position lies inside any loaded aerodrome boundary. Tests only the boundaries
   * indexed under the place's one-degree cell; the index is built once per loaded data set.
   *
   * @param lon - Longitude in degrees
   * @param lat - Latitude in degrees
   * @returns true when some airport's boundary holds the position; false before the boundaries
   *   load, for a position that is not finite, or when no boundary touches the place's cell
   */
  containsAny(lon: number, lat: number): boolean {
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) return false
    const data = this.data
    if (data === null) return false
    if (this.boundariesOf !== data) {
      this.cells = this.buildCells(data)
      this.boundariesOf = data
    }
    const listed = this.cells.get(cellKey(lon, lat))
    if (listed === undefined) return false
    for (const boundary of listed) {
      if (boundaryContains(boundary, lon, lat)) return true
    }
    return false
  }

  /** Every boundary listed under each one-degree cell its bounding box touches. */
  private buildCells(data: AerodromeData): Map<number, AerodromeBoundary[]> {
    const cells = new Map<number, AerodromeBoundary[]>()
    for (const boundary of Object.values(data.airports)) {
      const [west, south, east, north] = boundingBox(boundary)
      for (let cellLat = Math.floor(south); cellLat <= Math.floor(north); cellLat++) {
        for (let cellLon = Math.floor(west); cellLon <= Math.floor(east); cellLon++) {
          const key = cellKey(cellLon, cellLat)
          const listed = cells.get(key)
          if (listed === undefined) cells.set(key, [boundary])
          else listed.push(boundary)
        }
      }
    }
    return cells
  }
}

/** The app's one aerodrome boundary store. */
export const aerodromeService = new AerodromeService()
