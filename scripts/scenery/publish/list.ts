import { join } from 'node:path'
import {
  compareStrings,
  isRecord,
  messageOf,
  type ListedAirport,
  type ReleaseEntry,
  type ScannedAirport,
  type SceneryFile,
  type SceneryList,
} from './types.ts'

export interface PlannedUpload {
  code: string
  file: string
  assetName: string
  path: string
  size: number
  data: Buffer
}

export interface ChangedAirport {
  code: string
  name: string
  kind: 'new' | 'updated'
  files: number
}

export interface PublicationPlan {
  list: SceneryList
  listBytes: Buffer
  changed: ChangedAirport[]
  uploads: PlannedUpload[]
  nothingChanged: boolean
}

export const MAX_LIST_BYTES = 4 * 1024 * 1024

function sortedFiles(files: SceneryFile[]): SceneryFile[] {
  return [...files]
    .sort((a, b) => compareStrings(a.name, b.name))
    .map((file) => ({ name: file.name, size: file.size, sha256: file.sha256 }))
}

export function serializeList(list: SceneryList): Buffer {
  const airports = [...list.airports]
    .sort((a, b) => compareStrings(a.code, b.code))
    .map((airport) => ({
      code: airport.code,
      name: airport.name,
      release: airport.release,
      format: airport.format,
      files: sortedFiles(airport.files),
    }))
  const json = JSON.stringify({ release: list.release, airports }, null, 2)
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

function parseAirportEntry(value: unknown, where: string): ListedAirport {
  if (!isRecord(value)) throw new Error(`${where} is not an object`)
  const { code, name, release, format, files } = value
  if (
    typeof code !== 'string' ||
    typeof name !== 'string' ||
    typeof release !== 'number' ||
    typeof format !== 'number' ||
    !Array.isArray(files)
  ) {
    throw new Error(`${where} is not a listed airport`)
  }
  return {
    code,
    name,
    release,
    format,
    files: files.map((entry, at) => parseFileEntry(entry, `${where}.files[${at}]`)),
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
  }
}

export function nextReleaseNumber(releases: ReleaseEntry[], tags: string[] = []): number {
  let highest = 0
  for (const name of [...releases.map((release) => release.tag), ...tags]) {
    const match = /^r(\d+)$/.exec(name)
    if (match) highest = Math.max(highest, Number(match[1]))
  }
  return highest + 1
}

function filesEqual(previous: SceneryFile[], current: SceneryFile[]): boolean {
  const a = sortedFiles(previous)
  const b = sortedFiles(current)
  if (a.length !== b.length) return false
  return a.every((file, at) => file.name === b[at].name && file.size === b[at].size && file.sha256 === b[at].sha256)
}

function checkVanished(previous: SceneryList | null, current: ScannedAirport[]): void {
  if (!previous) return
  const currentCodes = new Set(current.map((airport) => airport.code))
  const vanished = previous.airports.filter((airport) => !currentCodes.has(airport.code))
  if (vanished.length === 0) return
  const names = vanished.map((airport) => `${airport.code} (${airport.name})`).join(', ')
  throw new Error(`airports in the previous list have no folder in scenery/: ${names}`)
}

function uploadsFor(airport: ScannedAirport, files: SceneryFile[]): PlannedUpload[] {
  return files.map((file) => {
    const data = airport.contents[file.name]
    if (!data) throw new Error(`${airport.code}/${file.name} has no snapshot to upload`)
    return {
      code: airport.code,
      file: file.name,
      assetName: `${airport.code}-${file.name}`,
      path: join(airport.folder, file.name),
      size: file.size,
      data,
    }
  })
}

export function planPublication(
  previous: SceneryList | null,
  current: ScannedAirport[],
  release: number,
  again: string[] = [],
): PublicationPlan {
  checkVanished(previous, current)
  const againSet = new Set(again)
  const previousByCode = new Map((previous?.airports ?? []).map((airport) => [airport.code, airport]))
  const sorted = [...current].sort((a, b) => compareStrings(a.code, b.code))
  const changed: ChangedAirport[] = []
  const uploads: PlannedUpload[] = []
  const airports: ListedAirport[] = []
  for (const airport of sorted) {
    const files = sortedFiles(airport.files)
    const before = previousByCode.get(airport.code)
    const forced = againSet.has(airport.code)
    const sameFiles = before !== undefined && filesEqual(before.files, files)
    const keptFiles = sameFiles && before !== undefined && !forced
    const airportRelease = keptFiles && before ? before.release : release
    const kind: ChangedAirport['kind'] = before ? 'updated' : 'new'
    if (!before || !sameFiles || before.name !== airport.name || forced) {
      changed.push({ code: airport.code, name: airport.name, kind, files: keptFiles ? 0 : files.length })
    }
    if (!keptFiles) uploads.push(...uploadsFor(airport, files))
    airports.push({ code: airport.code, name: airport.name, release: airportRelease, format: 1, files })
  }
  const nothingChanged = changed.length === 0
  const listRelease = nothingChanged && previous ? previous.release : release
  const list: SceneryList = { release: listRelease, airports }
  return { list, listBytes: serializeList(list), changed, uploads, nothingChanged }
}

export function noteLines(changed: ChangedAirport[]): string[] {
  return changed.map((change) => `${change.kind === 'new' ? 'New' : 'Updated'}: ${change.name} (${change.code})`)
}
