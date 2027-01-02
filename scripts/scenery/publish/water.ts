import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { describeFile, isAirportCode } from './checks.ts'
import type { PublishedState, ReleaseFile } from './list.ts'
import {
  compareStrings,
  isRecord,
  messageOf,
  type ListedWater,
  type ListedWaterAirport,
  type SceneryFile,
} from './types.ts'

export const WATER_ARCHIVE = 'water.bin'

const MAX_NAMED_CODES = 10
const INDEX_FILE = 'index.json'
const WATER_FILE_PATTERN = /^water-.*\.json\.gz$/

/** The water files of a folder, joined into one archive. */
export interface WaterCut {
  /** The list's section without the number of a release. */
  section: Omit<ListedWater, 'release'>
  archive: Buffer
  /** The map data the files were made from. */
  source: string
}

/** Water that differs from the previous list's: it gets a release of its own. */
export interface WaterRelease {
  section: ListedWater
  archive: Buffer
  source: string
  /** Whether its release is already public with this archive, so that nothing is uploaded. */
  adopted: boolean
}

interface WaterIndex {
  format: number
  files: Array<SceneryFile & { code: string }>
}

export function waterTag(release: number): string {
  return `water-${release}`
}

/** The number in a water release's tag, or null for any other tag. */
export function waterNumber(tag: string): number | null {
  const match = /^water-([1-9]\d*)$/.exec(tag)
  return match ? Number(match[1]) : null
}

/** One above every water number ever used, by a tag, a release or the previous list. */
export function nextWaterNumber(published: PublishedState, previous: ListedWater | undefined): number {
  const tags = [...published.releases.map((release) => release.tag), ...published.tags]
  return tags.reduce((highest, tag) => Math.max(highest, waterNumber(tag) ?? 0), previous?.release ?? 0) + 1
}

/** The section as the list writes it: its keys in their order, its airports by code. */
export function orderedWater(water: ListedWater): ListedWater {
  const { release, format, size, sha256 } = water
  const airports = [...water.airports]
    .sort((a, b) => compareStrings(a.code, b.code))
    .map((airport) => ({
      code: airport.code,
      offset: airport.offset,
      size: airport.size,
      sha256: airport.sha256,
    }))
  return { release, format, size, sha256, airports }
}

function parseWaterAirport(value: unknown, where: string): ListedWaterAirport {
  if (!isRecord(value)) throw new Error(`${where} is not an object`)
  const { code, offset, size, sha256 } = value
  if (
    typeof code !== 'string' ||
    typeof offset !== 'number' ||
    typeof size !== 'number' ||
    typeof sha256 !== 'string'
  ) {
    throw new Error(`${where} has no code, offset, size and sha256`)
  }
  return { code, offset, size, sha256 }
}

export function parseWater(value: unknown, where: string): ListedWater {
  if (!isRecord(value)) throw new Error(`${where} is not an object`)
  const { release, format, size, sha256, airports } = value
  if (
    typeof release !== 'number' ||
    typeof format !== 'number' ||
    typeof size !== 'number' ||
    typeof sha256 !== 'string' ||
    !Array.isArray(airports)
  ) {
    throw new Error(`${where} has no release, format, size, sha256 and airports`)
  }
  return {
    release,
    format,
    size,
    sha256,
    airports: airports.map((entry, at) => parseWaterAirport(entry, `${where}.airports[${at}]`)),
  }
}

function parseIndexEntry(value: unknown, where: string): SceneryFile & { code: string } {
  if (!isRecord(value)) throw new Error(`${where} is not an object`)
  const { icao, size, sha256 } = value
  if (typeof icao !== 'string' || typeof size !== 'number' || typeof sha256 !== 'string') {
    throw new Error(`${where} has no icao, size and sha256`)
  }
  if (!isAirportCode(icao)) throw new Error(`${where}: ${JSON.stringify(icao)} is not an airport code`)
  return { code: icao, name: `water-${icao}.json.gz`, size, sha256 }
}

function readIndex(folder: string): WaterIndex {
  const path = join(folder, INDEX_FILE)
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    throw new Error(`could not read ${path}: ${messageOf(error)}`, { cause: error })
  }
  if (!isRecord(parsed) || typeof parsed.v !== 'number' || !Array.isArray(parsed.airports)) {
    throw new Error(`${path} has no v and airports`)
  }
  if (parsed.airports.length === 0) throw new Error(`${path} names no airports`)
  const files = parsed.airports.map((entry, at) => parseIndexEntry(entry, `${path}: airports[${at}]`))
  return { format: parsed.v, files: files.sort((a, b) => compareStrings(a.code, b.code)) }
}

/** Reads a file the index names; throws when it is missing or is not the one the index describes. */
function readListedFile(folder: string, listed: SceneryFile): Buffer {
  const path = join(folder, listed.name)
  let bytes: Buffer
  try {
    bytes = readFileSync(path)
  } catch (error) {
    throw new Error(`could not read ${path}, which ${INDEX_FILE} names: ${messageOf(error)}`, { cause: error })
  }
  const found = describeFile(listed.name, bytes)
  if (found.size !== listed.size) {
    throw new Error(`${path} has ${found.size} bytes, but ${INDEX_FILE} says ${listed.size}`)
  }
  if (found.sha256 !== listed.sha256) throw new Error(`${path} does not have the SHA-256 that ${INDEX_FILE} says`)
  return bytes
}

function readSource(path: string, bytes: Buffer): string {
  let parsed: unknown
  try {
    parsed = JSON.parse(gunzipSync(bytes).toString('utf8'))
  } catch (error) {
    throw new Error(`${path} does not parse: ${messageOf(error)}`, { cause: error })
  }
  if (!isRecord(parsed) || typeof parsed.source !== 'string') throw new Error(`${path} names no source`)
  return parsed.source
}

/**
 * Reads a folder as build-water.py writes it and joins its files into the archive.
 *
 * Throws:
 *     Error: The index or a file it names cannot be read or does not match, or a water file is not in the index.
 */
export function readWaterFolder(folder: string): WaterCut {
  const { format, files } = readIndex(folder)
  const named = new Set(files.map((file) => file.name))
  const unnamed = readdirSync(folder).filter((name) => WATER_FILE_PATTERN.test(name) && !named.has(name))
  if (unnamed.length > 0) {
    throw new Error(unnamed.map((name) => `${join(folder, name)} is not in ${INDEX_FILE}`).join('\n'))
  }
  const parts = files.map((file) => readListedFile(folder, file))
  let offset = 0
  const airports = files.map(({ code, size, sha256 }) => {
    const airport = { code, offset, size, sha256 }
    offset += size
    return airport
  })
  const archive = Buffer.concat(parts)
  const { size, sha256 } = describeFile(WATER_ARCHIVE, archive)
  return {
    section: { format, size, sha256, airports },
    archive,
    source: readSource(join(folder, files[0].name), parts[0]),
  }
}

function isPublic(release: number, published: PublishedState): boolean {
  return published.releases.some(({ draft, tag }) => !draft && tag === waterTag(release))
}

/** Refuses to keep the water of the previous list when its release is no longer public. */
export function waterRefusals(
  previous: ListedWater | undefined,
  water: WaterRelease | null,
  published: PublishedState,
): string[] {
  if (water || !previous || isPublic(previous.release, published)) return []
  return [
    `the lakes and rivers are unchanged, but their release ${waterTag(previous.release)} is not published; ` +
      'publish them again with --water <folder>',
  ]
}

/** Warns when public water is above what the list keeps, since no list leads to it. */
function higherWaterWarning(previous: ListedWater | undefined, published: PublishedState): string[] {
  const numbers = published.releases.map(({ draft, tag }) => (draft ? 0 : (waterNumber(tag) ?? 0)))
  const highest = Math.max(0, ...numbers)
  if (highest <= (previous?.release ?? 0)) return []
  const named = previous ? waterTag(previous.release) : 'no water'
  return [`warning: ${waterTag(highest)} is public but not in the list; the list names ${named}`]
}

/** Warns when the new water has no file for airports that the previous list's water has. */
function missingAirportsWarning(previous: ListedWater | undefined, water: WaterRelease): string[] {
  if (!previous) return []
  const codes = new Set(water.section.airports.map((airport) => airport.code))
  const missing = previous.airports.map((airport) => airport.code).filter((code) => !codes.has(code))
  if (missing.length === 0) return []
  const named = missing.sort(compareStrings).slice(0, MAX_NAMED_CODES).join(', ')
  const more = missing.length > MAX_NAMED_CODES ? ` and ${missing.length - MAX_NAMED_CODES} more` : ''
  const before = waterTag(previous.release)
  return [`warning: the water files lack ${missing.length} airport(s) that ${before} has: ${named}${more}`]
}

/** The warnings of a publication of `water`, or of one that keeps the previous list's when it is null. */
export function waterWarnings(
  previous: ListedWater | undefined,
  water: WaterRelease | null,
  published: PublishedState,
): string[] {
  return water ? missingAirportsWarning(previous, water) : higherWaterWarning(previous, published)
}

/** The number of the newest public release, not yet in a list, whose archive has this size; null for none. */
function releaseToCompare(size: number, previous: ListedWater | undefined, published: PublishedState): number | null {
  const numbers = published.releases
    .filter(({ draft, files }) => !draft && files.some((file) => file.name === WATER_ARCHIVE && file.size === size))
    .map(({ tag }) => waterNumber(tag) ?? 0)
  const highest = Math.max(0, ...numbers)
  return highest > (previous?.release ?? 0) ? highest : null
}

/**
 * Decides what a publication releases of the water.
 *
 * Args:
 *     cut: The archive that `readWaterFolder` gave.
 *     previous: The water of the previous list.
 *     published: The releases and tags on GitHub.
 *     download: Reads a file of a public release.
 *
 * Returns:
 *     The release to make or to adopt, or null when the previous list already names this archive and it is public.
 */
export async function planWater(
  cut: WaterCut,
  previous: ListedWater | undefined,
  published: PublishedState,
  download: (tag: string, name: string) => Promise<Buffer>,
): Promise<WaterRelease | null> {
  const { section, archive, source } = cut
  const isListed = previous?.size === section.size && previous.sha256 === section.sha256
  if (isListed && isPublic(previous.release, published)) return null
  const candidate = releaseToCompare(section.size, previous, published)
  if (candidate !== null) {
    const tag = waterTag(candidate)
    let bytes: Buffer
    try {
      bytes = await download(tag, WATER_ARCHIVE)
    } catch (error) {
      throw new Error(
        `could not compare the public ${tag} with the water files: ${messageOf(error)}; nothing was published, try again`,
        { cause: error },
      )
    }
    if (bytes.equals(archive)) return { section: { release: candidate, ...section }, archive, source, adopted: true }
  }
  return { section: { release: nextWaterNumber(published, previous), ...section }, archive, source, adopted: false }
}

/** The release a publication makes of the water. */
export function waterDraft(water: WaterRelease): { tag: string; title: string; notes: string; files: ReleaseFile[] } {
  const { release, airports } = water.section
  return {
    tag: waterTag(release),
    title: `Lakes and rivers ${release}`,
    notes: `Lake and river shapes for ${airports.length} airports, from OpenStreetMap (${water.source}), ODbL 1.0.`,
    files: [{ name: WATER_ARCHIVE, data: water.archive }],
  }
}

/** The line for the notes of the list's release. */
export function waterNotesLine(water: WaterRelease): string {
  return `Lakes and rivers: ${water.section.airports.length} airports`
}

/** The summary's line when water was given; `water` is null when the previous list already names it. */
export function waterSummaryLine(water: WaterRelease | null): string {
  if (!water) return 'water: unchanged'
  const { release, airports, size } = water.section
  return `water ${release}: ${airports.length} airports, ${size} bytes${water.adopted ? ', already public' : ''}`
}
