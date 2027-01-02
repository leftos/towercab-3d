/**
 * Runway data service
 *
 * Fetches and parses runway data from OurAirports for use in smart sort
 * and other features that need runway geometry (threshold positions, headings).
 *
 * Data source: https://ourairports.com/data/
 * Format: CSV with ~45,000 runways worldwide
 */

import { RUNWAYS_DB_URL } from '../constants/api'
import type { RawRunwayCSV, Runway, RunwayEnd } from '../types/airport'
import { calculateBearing, haversineDistanceFt, headingDifference } from '../utils/aircraft/geoMath'
import { feetToMeters } from '../utils/cameraGeometry'
import { loadDataWithFallback } from '../utils/dataLoader'

/** The table of heights for the ends the runway file leaves empty, served beside the page. */
const ELEVATIONS_FILE = 'runway-elevations.json'

/** The table of positions for the ends the runway file places off the pavement, served beside the page. */
const POSITIONS_FILE = 'runway-positions.json'

/** Timeout for fetching a table in milliseconds */
const TABLE_TIMEOUT = 30000

/**
 * The ends of the runway the table holds lie no farther than this across from the line through the table's ends, and no
 * farther past either of them along it; a runway file's runway that has an end elsewhere is another one.
 */
const ACROSS_LINE_METERS = 200
const PAST_END_METERS = 2000

/** Values by airport ident and runway end ident. */
type EndTable<T> = Record<string, Record<string, T>>

/** Heights in feet MSL. */
type ElevationTable = EndTable<number>

/** Latitude and longitude in degrees of the end of the pavement. */
type Position = [number, number]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isHeight(value: unknown): value is number {
  return Number.isFinite(value)
}

function isPosition(value: unknown): value is Position {
  return Array.isArray(value) && value.length === 2 && value.every((degrees) => Number.isFinite(degrees))
}

/** The table's values by airport; throws when the body does not have the table's shape. */
function parseTable<T>(body: unknown, isValue: (value: unknown) => value is T): EndTable<T> {
  const airports = isRecord(body) ? body.airports : undefined
  if (!isRecord(airports)) throw new Error('malformed table: no airports record')
  for (const [icao, ends] of Object.entries(airports)) {
    if (!isRecord(ends) || !Object.values(ends).every(isValue)) {
      throw new Error(`malformed table: ${icao} is not a record of end values`)
    }
  }
  return airports as EndTable<T>
}

/** Fetches a table; one that cannot be read is logged as an error, with what follows from that, and null. */
async function loadTable<T>(
  fileName: string,
  isValue: (value: unknown) => value is T,
  consequence: string,
): Promise<EndTable<T> | null> {
  try {
    const response = await fetch(`./${fileName}`, { signal: AbortSignal.timeout(TABLE_TIMEOUT) })
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`)
    return parseTable(await response.json(), isValue)
  } catch (error) {
    console.error(`[RunwayService] Could not read ${fileName}; ${consequence}:`, error)
    return null
  }
}

/** An end ident without its leading zero, as the positions table is keyed: "6L" and "06L" are one end. */
function normIdent(ident: string): string {
  return ident.replace(/^0+/, '')
}

/** Whether an end has coordinates, which 0, 0 stands for having none. */
function hasCoordinates({ lat, lon }: RunwayEnd): boolean {
  return lat !== 0 || lon !== 0
}

/** Whether an end lies along the line between two positions: near it across, and not far past either end. */
function isAlong({ lat, lon }: RunwayEnd, [lowLat, lowLon]: Position, [highLat, highLon]: Position): boolean {
  const lineDeg = calculateBearing(lowLat, lowLon, highLat, highLon)
  const offRad = (headingDifference(lineDeg, calculateBearing(lowLat, lowLon, lat, lon)) * Math.PI) / 180
  const distance = feetToMeters(haversineDistanceFt(lowLat, lowLon, lat, lon))
  const along = distance * Math.cos(offRad)
  const lineLength = feetToMeters(haversineDistanceFt(lowLat, lowLon, highLat, highLon))
  return (
    Math.abs(distance * Math.sin(offRad)) <= ACROSS_LINE_METERS &&
    along >= -PAST_END_METERS &&
    along <= lineLength + PAST_END_METERS
  )
}

/** Puts an end on the table's position. That is the pavement's end, so no pavement lies beyond it. */
function moveEnd(end: RunwayEnd, [lat, lon]: Position): void {
  end.lat = lat
  end.lon = lon
  end.displacedThresholdFt = 0
}

/**
 * Puts both ends of a runway on the table's positions, each by its own ident, or neither; false when the table's line is
 * another runway's.
 *
 * @param runway The runway as the runway file has it, changed in place; its length and headings become the new line's
 * @param ends The airport's positions by end ident without its leading zero
 */
function moveRunway(runway: Runway, ends: Map<string, Position>): boolean {
  const { lowEnd, highEnd } = runway
  const low = ends.get(normIdent(lowEnd.ident))
  const high = ends.get(normIdent(highEnd.ident))
  if (!low || !high) return true
  if (![lowEnd, highEnd].every((end) => !hasCoordinates(end) || isAlong(end, low, high))) return false
  moveEnd(lowEnd, low)
  moveEnd(highEnd, high)
  // The file's heading may be a guess from the ident, or that of the other end where the ends are swapped
  lowEnd.headingTrue = calculateBearing(...low, ...high)
  highEnd.headingTrue = calculateBearing(...high, ...low)
  runway.lengthFt = Math.round(haversineDistanceFt(...low, ...high))
  return true
}

/** The height in a runway file cell, or null when the cell holds none. */
function parseElevation(elevation: string): number | null {
  const height = parseFloat(elevation)
  return Number.isFinite(height) ? height : null
}

class RunwayService {
  /** Index of runways by airport ICAO code */
  private runwaysByAirport: Map<string, Runway[]> = new Map()

  /** Whether the full database has been loaded */
  private loaded = false

  /** Whether loading is in progress */
  private loading = false

  /** Promise that resolves when loading completes */
  private loadPromise: Promise<void> | null = null

  /**
   * Load the complete runway database from OurAirports
   * This fetches ~3MB of CSV data and parses it into memory
   */
  async loadRunways(): Promise<void> {
    if (this.loaded) return
    if (this.loading && this.loadPromise) {
      return this.loadPromise
    }

    this.loading = true
    this.loadPromise = this.doLoad()
    return this.loadPromise
  }

  private async doLoad(): Promise<void> {
    try {
      console.log('[RunwayService] Loading runway database...')
      // Try to fetch fresh data, fall back to bundled runways.csv
      const [csvText, elevations, positions] = await Promise.all([
        loadDataWithFallback(RUNWAYS_DB_URL, 'runways.csv'),
        loadTable(ELEVATIONS_FILE, isHeight, 'runway ends without a height in the runway file stay unknown'),
        loadTable(POSITIONS_FILE, isPosition, 'runway ends stay where the runway file places them'),
      ])
      this.parseCSV(csvText)
      if (elevations) this.fillMissingElevations(elevations)
      if (positions) this.applyPositions(positions)
      const runwayCount = this.dropUnplacedRunways()

      console.log(`[RunwayService] Parsed ${runwayCount} runways`)
      this.loaded = true
      console.log(`[RunwayService] Indexed runways for ${this.runwaysByAirport.size} airports`)
    } catch (error) {
      console.error('[RunwayService] Failed to load runways:', error)
      throw error
    } finally {
      this.loading = false
    }
  }

  /** Gives each runway end without a height the table's height; a written height stays. */
  private fillMissingElevations(elevations: ElevationTable): void {
    for (const [icao, runways] of this.runwaysByAirport) {
      const heights = elevations[icao]
      if (!heights) continue
      for (const end of runways.flatMap((runway) => [runway.lowEnd, runway.highEnd])) {
        end.elevationFt ??= heights[end.ident] ?? null
      }
    }
  }

  /** Moves the runways the table holds onto its positions; those it places elsewhere are warned about once. */
  private applyPositions(positions: EndTable<Position>): void {
    const elsewhere: string[] = []
    for (const [icao, runways] of this.runwaysByAirport) {
      const table = positions[icao]
      if (!table) continue
      const ends = new Map(Object.entries(table).map(([ident, position]) => [normIdent(ident), position]))
      for (const runway of runways) {
        if (!moveRunway(runway, ends)) elsewhere.push(`${icao} ${runway.ident}`)
      }
    }
    if (elsewhere.length === 0) return
    console.warn(
      `[RunwayService] ${elsewhere.length} runway(s) do not lie along the line ${POSITIONS_FILE} gives them` +
        ` and stay as the runway file places them, the first ${elsewhere[0]}`,
    )
  }

  /** Drops the runways neither the runway file nor the table gives coordinates; returns how many are left. */
  private dropUnplacedRunways(): number {
    let count = 0
    for (const [icao, runways] of this.runwaysByAirport) {
      const placed = runways.filter(({ lowEnd, highEnd }) => hasCoordinates(lowEnd) || hasCoordinates(highEnd))
      if (placed.length === 0) this.runwaysByAirport.delete(icao)
      else this.runwaysByAirport.set(icao, placed)
      count += placed.length
    }
    return count
  }

  /**
   * Parse CSV text into runways and index them by airport
   */
  private parseCSV(csvText: string): void {
    const lines = csvText.split('\n')
    if (lines.length < 2) return

    // Parse header to get column indices
    const header = this.parseCSVLine(lines[0])
    const colIndex: Record<string, number> = {}
    header.forEach((col, i) => {
      colIndex[col] = i
    })

    // Validate required columns exist
    const requiredCols = [
      'airport_ident',
      'le_ident',
      'le_latitude_deg',
      'le_longitude_deg',
      'he_ident',
      'he_latitude_deg',
      'he_longitude_deg',
    ]
    const missingCols = requiredCols.filter((col) => colIndex[col] === undefined)
    if (missingCols.length > 0) {
      console.error(`[RunwayService] CSV missing required columns: ${missingCols.join(', ')}`)
      console.error('[RunwayService] Available columns:', header.join(', '))
      return
    }

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim()
      if (!line) continue

      const values = this.parseCSVLine(line)
      if (values.length < header.length) continue

      const raw: RawRunwayCSV = {
        id: values[colIndex.id] || '',
        airport_ref: values[colIndex.airport_ref] || '',
        airport_ident: values[colIndex.airport_ident] || '',
        length_ft: values[colIndex.length_ft] || '',
        width_ft: values[colIndex.width_ft] || '',
        surface: values[colIndex.surface] || '',
        lighted: values[colIndex.lighted] || '',
        closed: values[colIndex.closed] || '',
        le_ident: values[colIndex.le_ident] || '',
        le_latitude_deg: values[colIndex.le_latitude_deg] || '',
        le_longitude_deg: values[colIndex.le_longitude_deg] || '',
        le_elevation_ft: values[colIndex.le_elevation_ft] || '',
        le_heading_degT: values[colIndex.le_heading_degT] || '',
        le_displaced_threshold_ft: values[colIndex.le_displaced_threshold_ft] || '',
        he_ident: values[colIndex.he_ident] || '',
        he_latitude_deg: values[colIndex.he_latitude_deg] || '',
        he_longitude_deg: values[colIndex.he_longitude_deg] || '',
        he_elevation_ft: values[colIndex.he_elevation_ft] || '',
        he_heading_degT: values[colIndex.he_heading_degT] || '',
        he_displaced_threshold_ft: values[colIndex.he_displaced_threshold_ft] || '',
      }

      // Skip closed runways
      if (raw.closed === '1') continue

      const runway = this.parseRunway(raw)
      if (runway) {
        // Index by airport ICAO
        const icao = raw.airport_ident.toUpperCase()
        const existing = this.runwaysByAirport.get(icao) || []
        existing.push(runway)
        this.runwaysByAirport.set(icao, existing)
      }
    }
  }

  /**
   * Parse a single CSV line, handling quoted fields
   */
  private parseCSVLine(line: string): string[] {
    const result: string[] = []
    let current = ''
    let inQuotes = false

    for (let i = 0; i < line.length; i++) {
      const char = line[i]

      if (char === '"') {
        inQuotes = !inQuotes
      } else if (char === ',' && !inQuotes) {
        result.push(current.trim())
        current = ''
      } else {
        current += char
      }
    }

    result.push(current.trim())
    return result
  }

  /**
   * Convert raw CSV data to a Runway object
   */
  private parseRunway(raw: RawRunwayCSV): Runway | null {
    const lowEnd = this.parseRunwayEnd(
      raw.le_ident,
      raw.le_latitude_deg,
      raw.le_longitude_deg,
      raw.le_heading_degT,
      raw.le_elevation_ft,
      raw.le_displaced_threshold_ft,
    )

    const highEnd = this.parseRunwayEnd(
      raw.he_ident,
      raw.he_latitude_deg,
      raw.he_longitude_deg,
      raw.he_heading_degT,
      raw.he_elevation_ft,
      raw.he_displaced_threshold_ft,
    )

    // Need at least identifiers for both ends
    if (!lowEnd || !highEnd) return null

    return {
      ident: `${lowEnd.ident}/${highEnd.ident}`,
      lowEnd,
      highEnd,
      lengthFt: parseFloat(raw.length_ft) || 0,
      widthFt: parseFloat(raw.width_ft) || 0,
      surface: raw.surface || 'UNKNOWN',
      lighted: raw.lighted === '1',
      closed: raw.closed === '1',
    }
  }

  /**
   * Parse a single runway end from CSV fields
   */
  private parseRunwayEnd(
    ident: string,
    lat: string,
    lon: string,
    heading: string,
    elevation: string,
    displacedThreshold: string,
  ): RunwayEnd | null {
    if (!ident) return null

    // An end without both coordinates has none, which 0, 0 stands for
    const hasCoordinates = Number.isFinite(parseFloat(lat)) && Number.isFinite(parseFloat(lon))
    const parsedLat = hasCoordinates ? parseFloat(lat) : 0
    const parsedLon = hasCoordinates ? parseFloat(lon) : 0

    // Parse heading, calculate from ident if missing
    let parsedHeading = parseFloat(heading)
    if (Number.isNaN(parsedHeading)) {
      // Extract heading from runway identifier (e.g., "09L" -> 90, "27R" -> 270)
      const match = ident.match(/^(\d{1,2})/)
      if (match) {
        parsedHeading = parseInt(match[1], 10) * 10
      } else {
        parsedHeading = 0
      }
    }

    return {
      ident,
      lat: parsedLat,
      lon: parsedLon,
      headingTrue: parsedHeading,
      elevationFt: parseElevation(elevation),
      displacedThresholdFt: parseFloat(displacedThreshold) || 0,
    }
  }

  /**
   * Get runways for a specific airport
   * Returns empty array if airport not found or no runways available
   */
  getRunwaysForAirport(icao: string): Runway[] {
    return this.runwaysByAirport.get(icao.toUpperCase()) || []
  }

  /**
   * Get all runways with threshold coordinates for an airport
   * Filters out runways missing coordinate data
   */
  getRunwaysWithCoordinates(icao: string): Runway[] {
    const runways = this.getRunwaysForAirport(icao)
    return runways.filter((r) => hasCoordinates(r.lowEnd) && hasCoordinates(r.highEnd))
  }

  /**
   * Check if the database is loaded
   */
  isLoaded(): boolean {
    return this.loaded
  }

  /**
   * Get the number of airports with runway data
   */
  getAirportCount(): number {
    return this.runwaysByAirport.size
  }
}

// Export singleton instance
export const runwayService = new RunwayService()
export default runwayService
