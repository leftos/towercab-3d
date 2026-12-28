import { createHash } from 'node:crypto'
import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { parseSceneryManifest } from '../../../src/renderer/utils/sceneryManifest.ts'
import { CARD, NO_CARD, checkCard } from './card.ts'
import { compareStrings, isRecord, type ListedCab, messageOf, type ScannedAirport, type SceneryFile } from './types.ts'
import { parseSceneryVersion } from './version.ts'

export const MANIFEST = 'manifest.json'
export const MAX_FILE_BYTES = 100 * 1024 * 1024

const GLB_MAGIC = 'glTF'
const GLB_VERSION = 2
const GLB_JSON_CHUNK = 0x4e4f534a
const GLB_HEADER_BYTES = 20

interface FolderFile {
  name: string
  size: number
  bytes: Buffer | null
}

interface FolderReport {
  code: string
  errors: string[]
  airport: ScannedAirport | null
}

interface DirentLike {
  name: string
  isDirectory(): boolean
  isFile(): boolean
  isSymbolicLink(): boolean
}

export interface SceneryFileSystem {
  existsSync(path: string): boolean
  lstatSync(path: string): { isDirectory(): boolean; isFile(): boolean; isSymbolicLink(): boolean }
  readdirSync(path: string, options: { withFileTypes: true }): DirentLike[]
  readFileSync(path: string): Buffer
  statSync(path: string): { isDirectory(): boolean }
}

export const NODE_SCENERY_FILES: SceneryFileSystem = {
  existsSync: (path) => existsSync(path),
  lstatSync: (path) => lstatSync(path),
  readdirSync: (path, options) => readdirSync(path, options),
  readFileSync: (path) => readFileSync(path),
  statSync: (path) => statSync(path),
}

export function isDeviceName(name: string): boolean {
  const upper = name.toUpperCase()
  if (['CON', 'PRN', 'AUX', 'NUL'].includes(upper)) return true
  const numbered = (prefix: string) =>
    upper.length === prefix.length + 1 && upper.startsWith(prefix) && /^[0-9]$/.test(upper[prefix.length])
  return numbered('COM') || numbered('LPT')
}

export function isAirportCode(code: string): boolean {
  return /^[A-Z0-9]{3,4}$/.test(code) && !isDeviceName(code)
}

export function loadCities(text: string): Map<string, string> {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    throw new Error(`airports.json does not parse: ${messageOf(error)}`)
  }
  if (!isRecord(parsed)) throw new Error('airports.json is not an object keyed by ICAO')
  const cities = new Map<string, string>()
  for (const [code, entry] of Object.entries(parsed)) {
    if (!isRecord(entry)) continue
    cities.set(code, typeof entry.city === 'string' ? entry.city : '')
  }
  return cities
}

function collectFiles(folder: string, errors: string[], fs: SceneryFileSystem): FolderFile[] {
  const names = fs
    .readdirSync(folder, { withFileTypes: true })
    .map((entry) => entry.name)
    .sort(compareStrings)
  const files: FolderFile[] = []
  for (const name of names) {
    const path = join(folder, name)
    const stat = fs.lstatSync(path)
    if (stat.isSymbolicLink()) {
      errors.push(`${name}: links are not allowed`)
      continue
    }
    if (!stat.isFile()) {
      errors.push(`${name}: folders are not allowed`)
      continue
    }
    const bytes = fs.readFileSync(path)
    const size = bytes.length
    if (size < 1) errors.push(`${name}: file is empty`)
    if (size > MAX_FILE_BYTES) errors.push(`${name}: file is larger than 100 MB`)
    const usable = size >= 1 && size <= MAX_FILE_BYTES
    files.push({ name, size, bytes: usable ? bytes : null })
  }
  return files
}

function checkManifestVersion(version: unknown, errors: string[]): string | null {
  const parsed = parseSceneryVersion(version)
  if (!parsed) {
    errors.push(`${MANIFEST}: version is ${JSON.stringify(version)}, expected three numbers such as 1.0.0`)
    return null
  }
  if (parsed.major === 0 && parsed.minor === 0 && parsed.patch === 0) {
    errors.push(`${MANIFEST}: version 0.0.0 is the dev copy's; raise it`)
  }
  return version as string
}

/** What the list says of an accepted manifest's cab; undefined without one. */
function cabOf(judged: ReturnType<typeof parseSceneryManifest>): ListedCab | undefined {
  const cab = judged.ok ? judged.manifest.models.find((model) => model.role === 'cab') : undefined
  if (!cab) return undefined
  return cab.author === undefined ? {} : { author: cab.author }
}

function checkManifest(
  code: string,
  file: FolderFile,
  glbNames: Set<string>,
  errors: string[],
): { used: Set<string> | null; version: string | null; cab?: ListedCab } {
  if (!file.bytes) return { used: null, version: null }
  let parsed: unknown
  try {
    parsed = JSON.parse(file.bytes.toString('utf8'))
  } catch (error) {
    errors.push(`${MANIFEST}: does not parse: ${messageOf(error)}`)
    return { used: null, version: null }
  }
  const judged = parseSceneryManifest(parsed)
  if (!judged.ok) {
    for (const error of judged.errors) errors.push(`${MANIFEST}: ${error}`)
  }
  if (!isRecord(parsed)) return { used: null, version: null }
  if (parsed.type !== 'scenery') errors.push(`${MANIFEST}: type is ${JSON.stringify(parsed.type)}, expected "scenery"`)
  if (parsed.airport !== code) {
    errors.push(`${MANIFEST}: airport is ${JSON.stringify(parsed.airport)}, expected "${code}"`)
  }
  const version = checkManifestVersion(parsed.version, errors)
  const used = new Set<string>()
  const cab = cabOf(judged)
  if (!Array.isArray(parsed.models)) return { used, version }
  parsed.models.forEach((model, at) => {
    const modelFile = isRecord(model) ? model.modelFile : undefined
    if (typeof modelFile !== 'string') return
    if (!glbNames.has(modelFile)) {
      errors.push(`${MANIFEST}: model ${at} names ${modelFile}, which is not a .glb of the folder`)
      return
    }
    used.add(modelFile)
  })
  return { used, version, cab }
}

function checkExternalUris(name: string, parsed: unknown): string[] {
  if (!isRecord(parsed)) return []
  const errors: string[] = []
  for (const field of ['buffers', 'images']) {
    const entries = parsed[field]
    if (!Array.isArray(entries)) continue
    entries.forEach((entry, at) => {
      if (!isRecord(entry) || !('uri' in entry)) return
      const uri = entry.uri
      if (typeof uri !== 'string' || !uri.startsWith('data:')) {
        errors.push(`${name}: ${field}[${at}] has an external uri ${JSON.stringify(uri)}`)
      }
    })
  }
  return errors
}

function checkGlb(name: string, bytes: Buffer): string[] {
  if (bytes.length < GLB_HEADER_BYTES) return [`${name}: too short to be a GLB file`]
  const errors: string[] = []
  const magic = bytes.toString('latin1', 0, 4)
  if (magic !== GLB_MAGIC) errors.push(`${name}: magic is ${JSON.stringify(magic)}, expected "${GLB_MAGIC}"`)
  const version = bytes.readUInt32LE(4)
  if (version !== GLB_VERSION) errors.push(`${name}: glTF version is ${version}, expected ${GLB_VERSION}`)
  const length = bytes.readUInt32LE(8)
  if (length !== bytes.length) {
    errors.push(`${name}: header length ${length} does not equal the file size ${bytes.length}`)
  }
  const chunkLength = bytes.readUInt32LE(12)
  const chunkType = bytes.readUInt32LE(16)
  if (chunkType !== GLB_JSON_CHUNK) {
    errors.push(`${name}: first chunk is not JSON`)
    return errors
  }
  if (GLB_HEADER_BYTES + chunkLength > bytes.length) {
    errors.push(`${name}: JSON chunk runs past the end of the file`)
    return errors
  }
  const text = bytes.toString('utf8', GLB_HEADER_BYTES, GLB_HEADER_BYTES + chunkLength)
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    errors.push(`${name}: JSON chunk does not parse: ${messageOf(error)}`)
    return errors
  }
  errors.push(...checkExternalUris(name, parsed))
  return errors
}

function classifyFiles(files: FolderFile[], errors: string[]): { manifest?: FolderFile; glbs: FolderFile[] } {
  const manifest = files.find((file) => file.name === MANIFEST)
  const glbs: FolderFile[] = []
  for (const file of files) {
    if (file.name === MANIFEST || file.name === CARD) continue
    if (!file.name.endsWith('.glb')) {
      errors.push(`${file.name}: unexpected file`)
      continue
    }
    const stem = file.name.slice(0, -4)
    if (!/^[a-z0-9-]+$/.test(stem)) {
      errors.push(`${file.name}: not a model file name ([a-z0-9-]+.glb)`)
      continue
    }
    if (isDeviceName(stem)) {
      errors.push(`${file.name}: ${stem} is a Windows device name`)
      continue
    }
    glbs.push(file)
  }
  if (glbs.length === 0) errors.push('no .glb model file')
  return { manifest, glbs }
}

function validateContents(
  code: string,
  files: FolderFile[],
  errors: string[],
): { version: string | null; cab?: ListedCab } {
  const { manifest, glbs } = classifyFiles(files, errors)
  if (!manifest) {
    errors.push(`no ${MANIFEST}`)
    return { version: null }
  }
  const names = new Set(glbs.map((glb) => glb.name))
  const { used, version, cab } = checkManifest(code, manifest, names, errors)
  if (used) {
    for (const glb of glbs) {
      if (!used.has(glb.name)) errors.push(`${glb.name}: is not used by ${MANIFEST}`)
    }
  }
  for (const glb of glbs) {
    if (glb.bytes) errors.push(...checkGlb(glb.name, glb.bytes))
  }
  return { version, cab }
}

function checkCardFile(files: FolderFile[]): string[] {
  const card = files.find((file) => file.name === CARD)
  if (!card) return [NO_CARD]
  return card.bytes ? checkCard(card.bytes) : []
}

/** A file as the list names it. */
export function describeFile(name: string, bytes: Buffer): SceneryFile {
  return { name, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }
}

function snapshotFiles(files: FolderFile[]): { files: SceneryFile[]; contents: Record<string, Buffer> } {
  const contents: Record<string, Buffer> = {}
  const listed: SceneryFile[] = []
  for (const file of files) {
    if (!file.bytes) continue
    contents[file.name] = file.bytes
    listed.push(describeFile(file.name, file.bytes))
  }
  listed.sort((a, b) => compareStrings(a.name, b.name))
  return { files: listed, contents }
}

function scanFolder(code: string, folder: string, cities: Map<string, string>, fs: SceneryFileSystem): FolderReport {
  const errors: string[] = []
  if (!isAirportCode(code)) {
    errors.push('not an airport code (three or four of A-Z and 0-9, not a device name)')
  } else {
    const city = cities.get(code)
    if (!city || city.trim() === '') errors.push(`no city for ${code} in airports.json`)
  }
  const files = collectFiles(folder, errors, fs)
  const { version, cab } = validateContents(code, files, errors)
  errors.push(...checkCardFile(files))
  if (errors.length > 0) return { code, errors, airport: null }
  if (version === null) throw new Error(`${code}: ${MANIFEST} has no version after the checks accepted it`)
  const name = cities.get(code) ?? ''
  return { code, errors, airport: { code, name, version, ...snapshotFiles(files), ...(cab && { cab }) } }
}

export function checkScenery(
  sourceRoot: string,
  cities: Map<string, string>,
  fs: SceneryFileSystem = NODE_SCENERY_FILES,
): ScannedAirport[] {
  if (!fs.existsSync(sourceRoot) || !fs.statSync(sourceRoot).isDirectory()) {
    throw new Error(`no scenery folder at ${sourceRoot}`)
  }
  const folders = fs
    .readdirSync(sourceRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort(compareStrings)
  const reports = folders.map((code) => scanFolder(code, join(sourceRoot, code), cities, fs))
  const failures = reports.filter((report) => report.errors.length > 0)
  if (failures.length > 0) {
    const lines = failures.flatMap((report) => report.errors.map((error) => `${report.code}: ${error}`))
    throw new Error(`scenery checks failed:\n${lines.join('\n')}`)
  }
  return reports
    .map((report) => report.airport!)
    .sort((a, b) => compareStrings(a.code, b.code))
}
