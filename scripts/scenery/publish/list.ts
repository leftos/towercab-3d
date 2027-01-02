import { isModelAuthor } from '../../../src/renderer/utils/sceneryManifest.ts'
import { CARD } from './card.ts'
import {
  compareStrings,
  isRecord,
  messageOf,
  type ListedAirport,
  type ListedCab,
  type ListedCard,
  type ReleaseEntry,
  type ScannedAirport,
  type SceneryFile,
  type SceneryList,
} from './types.ts'
import { compareSceneryVersions, parseSceneryVersion, type SceneryVersion } from './version.ts'
import { orderedWater, parseWater, waterRefusals, waterWarnings, type WaterRelease } from './water.ts'

export interface ReleaseFile {
  name: string
  data: Buffer
}

/** An airport whose files changed: it gets a release of its own. */
export interface AirportRelease {
  kind: 'release'
  code: string
  name: string
  version: string
  previousVersion: string | null
  /** Whether its release is already public with these files, so that nothing is uploaded. */
  adopted: boolean
  files: ReleaseFile[]
}

/** An airport of which only the name in the list changed. */
export interface AirportRename {
  kind: 'name'
  code: string
  name: string
}

export type ChangedAirport = AirportRelease | AirportRename

/** What is on GitHub when the plan is made. */
export interface PublishedState {
  releases: ReleaseEntry[]
  tags: string[]
}

/** The published state with the files of the public releases that `releasesToCompare` names, by tag. */
export interface ComparedState extends PublishedState {
  files: ReadonlyMap<string, SceneryFile[]>
}

export interface ReleaseToCompare {
  release: ReleaseEntry
  files: SceneryFile[]
}

export interface PublicationPlan {
  list: SceneryList
  listBytes: Buffer
  changed: ChangedAirport[]
  /** The water to release; null when the list keeps the water of the one before. */
  water: WaterRelease | null
  warnings: string[]
  /** Whether a new list was asked for even when nothing changed. */
  again: boolean
  nothingChanged: boolean
}

interface AirportDecision {
  entry: ListedAirport
  change: ChangedAirport | null
  refusal: string | null
}

export const MAX_LIST_BYTES = 4 * 1024 * 1024

const ZERO_VERSION: SceneryVersion = { major: 0, minor: 0, patch: 0 }

export function airportTag(code: string, version: string): string {
  return `${code}-v${version}`
}

export function listTag(release: number): string {
  return `list-${release}`
}

/** The number in a list's tag, or null for any other tag. */
export function listNumber(tag: string): number | null {
  const match = /^list-([1-9]\d*)$/.exec(tag)
  return match ? Number(match[1]) : null
}

function sortedFiles(files: SceneryFile[]): SceneryFile[] {
  return [...files]
    .sort((a, b) => compareStrings(a.name, b.name))
    .map((file) => ({ name: file.name, size: file.size, sha256: file.sha256 }))
}

/** The files of a listed airport's release, as a scan of its folder gives them. */
function releaseFiles(airport: ListedAirport): SceneryFile[] {
  return airport.card ? [...airport.files, { name: CARD, ...airport.card }] : airport.files
}

/** Splits the files of a release into what the list names as files and the card. */
function listedFiles(files: SceneryFile[]): Pick<ListedAirport, 'files' | 'card'> {
  const card = files.find((file) => file.name === CARD)
  return {
    files: files.filter((file) => file !== card),
    ...(card && { card: { size: card.size, sha256: card.sha256 } }),
  }
}

export function serializeList(list: SceneryList): Buffer {
  const airports = [...list.airports]
    .sort((a, b) => compareStrings(a.code, b.code))
    .map((airport) => ({
      code: airport.code,
      name: airport.name,
      version: airport.version,
      format: airport.format,
      files: sortedFiles(airport.files),
      ...(airport.card && { card: { size: airport.card.size, sha256: airport.card.sha256 } }),
      ...(airport.cab && { cab: airport.cab }),
    }))
  const json = JSON.stringify(
    { release: list.release, airports, ...(list.water && { water: orderedWater(list.water) }) },
    null,
    2,
  )
  return Buffer.from(`${json}\n`, 'utf8')
}

function parseFileEntry(value: unknown, where: string): SceneryFile {
  if (!isRecord(value)) throw new Error(`${where} is not an object`)
  const { name, size, sha256 } = value
  if (typeof name !== 'string' || typeof size !== 'number' || typeof sha256 !== 'string') {
    throw new Error(`${where} has no name, size and sha256`)
  }
  return { name, size, sha256 }
}

function parseCard(value: unknown, where: string): ListedCard {
  if (!isRecord(value) || typeof value.size !== 'number' || typeof value.sha256 !== 'string') {
    throw new Error(`${where} has no size and sha256`)
  }
  return { size: value.size, sha256: value.sha256 }
}

function parseCab(value: unknown, where: string): ListedCab {
  if (!isRecord(value)) throw new Error(`${where} is not an object`)
  const { author } = value
  if (author === undefined) return {}
  if (!isModelAuthor(author)) throw new Error(`${where}.author is not a text of 1 to 60 characters`)
  return { author: author.trim() }
}

function parseListedVersion(value: unknown, where: string): string {
  const parsed = parseSceneryVersion(value)
  if (typeof value !== 'string' || !parsed) {
    throw new Error(`${where}: version is ${JSON.stringify(value)}, expected three numbers such as 1.0.0`)
  }
  if (compareSceneryVersions(parsed, ZERO_VERSION) === 0) {
    throw new Error(`${where}: version 0.0.0 is the dev copy's and is never published`)
  }
  return value
}

function parseAirportEntry(value: unknown, where: string): ListedAirport {
  if (!isRecord(value)) throw new Error(`${where} is not an object`)
  const { code, name, version, format, files, card, cab } = value
  if (
    typeof code !== 'string' ||
    typeof name !== 'string' ||
    typeof format !== 'number' ||
    !Array.isArray(files)
  ) {
    throw new Error(`${where} is not a listed airport`)
  }
  return {
    code,
    name,
    version: parseListedVersion(version, where),
    format,
    files: files.map((entry, at) => parseFileEntry(entry, `${where}.files[${at}]`)),
    ...(card !== undefined && { card: parseCard(card, `${where}.card`) }),
    ...(cab !== undefined && { cab: parseCab(cab, `${where}.cab`) }),
  }
}

export function parseListJson(bytes: Buffer): SceneryList {
  let parsed: unknown
  try {
    parsed = JSON.parse(bytes.toString('utf8'))
  } catch (error) {
    throw new Error(`the list is not valid JSON: ${messageOf(error)}`)
  }
  if (!isRecord(parsed) || typeof parsed.release !== 'number' || !Array.isArray(parsed.airports)) {
    throw new Error('the list has no release and airports')
  }
  return {
    release: parsed.release,
    airports: parsed.airports.map((entry, at) => parseAirportEntry(entry, `airports[${at}]`)),
    ...(parsed.water !== undefined && { water: parseWater(parsed.water, 'water') }),
  }
}

/** One above every list number ever used, by a tag, a release or the newest list that verifies. */
export function nextListNumber(published: PublishedState, previous: SceneryList | null): number {
  let highest = previous?.release ?? 0
  for (const tag of [...published.releases.map((release) => release.tag), ...published.tags]) {
    highest = Math.max(highest, listNumber(tag) ?? 0)
  }
  return highest + 1
}

/** The names of the files that only one side has or that differ; none when both hold the same files. */
export function differingFiles(expected: SceneryFile[], actual: SceneryFile[]): string[] {
  const actualByName = new Map(actual.map((file) => [file.name, file]))
  const names = new Set([...expected, ...actual].map((file) => file.name))
  for (const file of expected) {
    const found = actualByName.get(file.name)
    if (found && found.size === file.size && found.sha256 === file.sha256) names.delete(file.name)
  }
  return [...names].sort(compareStrings)
}

function isUnchanged(airport: ScannedAirport, before: ListedAirport): boolean {
  return before.version === airport.version && differingFiles(releaseFiles(before), airport.files).length === 0
}

function airportsByCode(list: SceneryList | null): Map<string, ListedAirport> {
  return new Map((list?.airports ?? []).map((airport) => [airport.code, airport]))
}

function vanishedRefusals(previous: SceneryList | null, current: ScannedAirport[]): string[] {
  const currentCodes = new Set(current.map((airport) => airport.code))
  return (previous?.airports ?? [])
    .filter((airport) => !currentCodes.has(airport.code))
    .map((airport) => `${airport.code} (${airport.name}) is in the previous list but has no folder in scenery/`)
}

function filesToUpload(airport: ScannedAirport, files: SceneryFile[]): ReleaseFile[] {
  return files.map((file) => {
    const data = airport.contents[file.name]
    if (!data) throw new Error(`${airport.code}/${file.name} has no snapshot to upload`)
    return { name: file.name, data }
  })
}

function versionOf(airport: { code: string; version: string }): SceneryVersion {
  const version = parseSceneryVersion(airport.version)
  if (!version) throw new Error(`${airport.code}: ${airport.version} is not a version of three numbers`)
  return version
}

function isPublic(tag: string, published: PublishedState): boolean {
  return published.releases.some((release) => !release.draft && release.tag === tag)
}

function versionRefusal(airport: ScannedAirport, before: ListedAirport | undefined): string | null {
  if (!before) return null
  const { code, version } = airport
  const order = compareSceneryVersions(versionOf(airport), versionOf(before))
  if (order === 0) return `${code} changed since ${before.version}; raise its version`
  if (order < 0) return `${code} is ${version}, lower than the published ${before.version}; raise its version`
  return null
}

function tagRefusal(airport: ScannedAirport, published: ComparedState): string | null {
  const tag = airportTag(airport.code, airport.version)
  if (isPublic(tag, published)) {
    const files = published.files.get(tag)
    if (!files) throw new Error(`the files of the public ${tag} were not compared`)
    const differing = differingFiles(airport.files, files)
    if (differing.length === 0) return null
    return `${tag} is already public with other files (${differing.join(', ')}); raise the version`
  }
  if (published.tags.includes(tag)) return `${tag} is already used by a tag without a release; raise the version`
  return null
}

/** The public releases whose files decide whether a changed airport is adopted or refused. */
export function releasesToCompare(
  previous: SceneryList | null,
  current: ScannedAirport[],
  published: PublishedState,
): ReleaseToCompare[] {
  const previousByCode = airportsByCode(previous)
  return current.flatMap((airport) => {
    const before = previousByCode.get(airport.code)
    if ((before && isUnchanged(airport, before)) || versionRefusal(airport, before) !== null) return []
    const tag = airportTag(airport.code, airport.version)
    const release = published.releases.find((entry) => !entry.draft && entry.tag === tag)
    return release ? [{ release, files: airport.files }] : []
  })
}

function keepAirport(airport: ScannedAirport, before: ListedAirport, published: PublishedState): AirportDecision {
  const { code, name } = airport
  const tag = airportTag(code, before.version)
  return {
    entry: { ...before, name },
    change: before.name === name ? null : { kind: 'name', code, name },
    refusal: isPublic(tag, published)
      ? null
      : `${code} is unchanged, but its release ${tag} is not published; raise its version`,
  }
}

function decideAirport(
  airport: ScannedAirport,
  before: ListedAirport | undefined,
  published: ComparedState,
): AirportDecision {
  if (before && isUnchanged(airport, before)) {
    return keepAirport(airport, before, published)
  }
  const { code, name, version } = airport
  const files = sortedFiles(airport.files)
  return {
    entry: { code, name, version, format: 1, ...listedFiles(files), ...(airport.cab && { cab: airport.cab }) },
    change: {
      kind: 'release',
      code,
      name,
      version,
      previousVersion: before?.version ?? null,
      adopted: isPublic(airportTag(code, version), published),
      files: filesToUpload(airport, files),
    },
    refusal: versionRefusal(airport, before) ?? tagRefusal(airport, published),
  }
}

/** Warns when a version above the one the new list names is public, since no list leads to it. */
function higherVersionWarning(entry: ListedAirport, published: PublishedState): string[] {
  const prefix = airportTag(entry.code, '')
  const listedVersion = versionOf(entry)
  let highest = listedVersion
  let highestTag: string | null = null
  for (const { tag, draft } of published.releases) {
    const version = !draft && tag.startsWith(prefix) ? parseSceneryVersion(tag.slice(prefix.length)) : null
    if (version && compareSceneryVersions(version, highest) > 0) {
      highest = version
      highestTag = tag
    }
  }
  if (highestTag === null) return []
  return [
    `warning: ${highestTag} is public but not in the list; the list names ${entry.code} ${entry.version}`,
  ]
}

/**
 * Compares the scenery with the previous list and decides what a publication releases.
 *
 * Args:
 *     previous: The newest list that verifies, or null for none.
 *     current: The checked airports of the scenery folder.
 *     published: The releases and tags on GitHub, with the files of those `releasesToCompare` names.
 *     again: Whether a new list is wanted even when nothing changed.
 *     water: The water to release; null keeps what the previous list says of it.
 *
 * Throws:
 *     Error: One line for each airport, and for the water, that stops the publication.
 */
export function planPublication(
  previous: SceneryList | null,
  current: ScannedAirport[],
  published: ComparedState,
  again: boolean,
  water: WaterRelease | null,
): PublicationPlan {
  const previousByCode = airportsByCode(previous)
  const decisions = [...current]
    .sort((a, b) => compareStrings(a.code, b.code))
    .map((airport) => decideAirport(airport, previousByCode.get(airport.code), published))
  const refusals = [
    ...vanishedRefusals(previous, current),
    ...decisions.flatMap((decision) => (decision.refusal === null ? [] : [decision.refusal])),
    ...waterRefusals(previous?.water, water, published),
  ]
  if (refusals.length > 0) throw new Error(refusals.join('\n'))
  const airports = decisions.map((decision) => decision.entry)
  const changed = decisions.flatMap((decision) => (decision.change === null ? [] : [decision.change]))
  const nothingChanged = changed.length === 0 && !water && !again
  const release = nothingChanged && previous ? previous.release : nextListNumber(published, previous)
  const listedWater = water?.section ?? previous?.water
  const list: SceneryList = { release, airports, ...(listedWater && { water: listedWater }) }
  const warnings = [
    ...airports.flatMap((entry) => higherVersionWarning(entry, published)),
    ...waterWarnings(previous?.water, water, published),
  ]
  return { list, listBytes: serializeList(list), changed, water, warnings, again, nothingChanged }
}

export function airportReleases(changed: ChangedAirport[]): AirportRelease[] {
  return changed.filter((change) => change.kind === 'release')
}

function airportLine(change: ChangedAirport, files: (release: AirportRelease) => string): string {
  if (change.kind === 'name') return `${change.code} ${change.name}: name only`
  const versions =
    change.previousVersion === null ? `new ${change.version}` : `${change.previousVersion} -> ${change.version}`
  return `${change.code} ${change.name} ${versions} (${files(change)})`
}

/** One line per changed airport, for the notes of the list's release. */
export function airportLines(changed: ChangedAirport[]): string[] {
  return changed.map((change) => airportLine(change, ({ files }) => `${files.length} files`))
}

/** The same lines for the summary, which also says what is already public and so not uploaded. */
export function summaryAirportLines(changed: ChangedAirport[]): string[] {
  return changed.map((change) =>
    airportLine(change, ({ files, adopted }) =>
      adopted ? `already public, ${files.length} files checked` : `${files.length} files`,
    ),
  )
}
