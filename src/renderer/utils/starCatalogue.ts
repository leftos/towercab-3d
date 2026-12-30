/**
 * The bright stars the app draws at night
 *
 * Data source: HYG database (CC BY-SA 4.0, David Nash; contains Hipparcos data, Credit: ESA), cut down by
 * `scripts/shipping/data-generation/build-bright-stars.py` into Vite's public folder. The table keeps that licence, so
 * none of its rows may be copied into the source.
 */

/** Where the table is served, relative to the page */
export const STAR_FILE = './stars/bright-stars.json'

/** Longest wait for the table, milliseconds */
const FETCH_TIMEOUT_MS = 30000

/** One star of the table */
export interface CatalogueStar {
  /** Place on the axes of J2000, degrees */
  readonly rightAscensionDeg: number
  readonly declinationDeg: number
  /** Brightness, smaller for a brighter star */
  readonly magnitude: number
  /** B-V: below 0 for a blue star, above 1 for an orange one */
  readonly colourIndex: number
}

const VALUES_PER_STAR = 4

function parseStar(row: unknown, index: number): CatalogueStar {
  if (!Array.isArray(row) || row.length !== VALUES_PER_STAR || !row.every(Number.isFinite)) {
    throw new Error(`star ${index} is not a row of ${VALUES_PER_STAR} numbers`)
  }
  const [rightAscensionDeg, declinationDeg, magnitude, colourIndex] = row as number[]
  return { rightAscensionDeg, declinationDeg, magnitude, colourIndex }
}

/**
 * Reads the table's contents
 *
 * @param body - The parsed JSON file
 * @returns Its stars, in the file's order
 * @throws {Error} When the file holds no star or a row is malformed
 */
export function parseStarCatalogue(body: unknown): CatalogueStar[] {
  const rows = (body as { stars?: unknown } | null)?.stars
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('it holds no list of stars')
  return rows.map(parseStar)
}

/**
 * Fetches the table
 *
 * @returns Its stars, brightest first
 * @throws {Error} When it cannot be fetched or read; the message names the file and the cause is kept
 */
export async function loadStarCatalogue(): Promise<CatalogueStar[]> {
  try {
    const response = await fetch(STAR_FILE, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`)
    return parseStarCatalogue(await response.json())
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    throw new Error(`Could not read ${STAR_FILE}: ${reason}`, { cause: error })
  }
}
