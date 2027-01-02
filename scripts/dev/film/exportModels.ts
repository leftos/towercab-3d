/**
 * Copies the converted FSLTL models that replays can show into a folder the dev API serves (`TC3D_MSFS_DIR`), with its
 * manifest. The models come from the desktop development build's cache on this PC, and their lights from the FSLTL
 * package in the Community folder its settings name.
 *
 *     node scripts/dev/film/exportModels.ts --replay <file> [--replay <file>] [--also <modelName>]... --out <folder>
 */

import {
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, sep } from 'node:path'
import { parseArgs } from 'node:util'
import type { ModelLights, MsfsManifestEntry } from '../msfsModels.ts'
import { devSettingsFile } from '../settingsView.ts'
import { isMainModule } from '../stills/browser.ts'

/** The converter version the page accepts (`CONVERTER_VERSION` of MSFSModelConversionService). */
export const ACCEPTED_CONVERTER_VERSION = 14

export interface ExportRequest {
  replays: string[]
  /** Model names to copy whatever the replays hold. */
  also: string[]
  out: string
  /** The folder holding `msfs_cache` and `fsltl_model_cache.json`. */
  dataDir: string
  /** The Community folder holding the FSLTL package, or null when the settings name none. */
  communityPath: string | null
}

export interface ExportReport {
  /** The pairs of airline and type with at least one model, and those without. */
  found: string[]
  missing: string[]
  /** The models whose lights could not be read. */
  withoutLights: string[]
  /** The first error in reading lights, or null when none was met: a package or folder that is not there may be none. */
  lightsError: string | null
  files: number
  bytes: number
}

interface IndexedModel {
  source: string
  modelName: string
  aircraftType: string
  airlineCode: string | null
  atcId: string | null
}

interface ConvertedFile {
  path: string
  file: string
  modifiedMs: number
  folderName: string
}

// The limits of what the host reads and answers (src-tauri/src/msfs/lights.rs).
const MAX_CFG_BYTES = 1024 * 1024
const MAX_LIGHTS = 128
const MAX_TEXT_CHARS = 512

/** The pairs `AIR TYPE` the replays show: each aircraft's type and the first three letters of its callsign. */
function replayPairs(files: string[]): string[] {
  const pairs = new Set<string>()
  for (const file of files) {
    const replay = JSON.parse(readFileSync(file, 'utf8'))
    if (replay?.version !== 2 || !Array.isArray(replay.timelines)) throw new Error(`${file} is no version 2 replay`)
    for (const { callsign, metadata } of replay.timelines) {
      if (metadata?.aircraftType) pairs.add(`${callsign.slice(0, 3)} ${metadata.aircraftType}`)
    }
  }
  return [...pairs].sort()
}

/** The `towercab3d` record of a GLB's JSON chunk, or null when the file has none. */
function glbRecord(path: string): { liveryTitle?: string; converterVersion?: number; folderName?: string } | null {
  const handle = openSync(path, 'r')
  try {
    const header = Buffer.alloc(20)
    readSync(handle, header, 0, 20, 0)
    if (header.toString('latin1', 0, 4) !== 'glTF' || header.toString('latin1', 16, 20) !== 'JSON') return null
    const chunk = Buffer.alloc(header.readUInt32LE(12))
    readSync(handle, chunk, 0, chunk.length, 20)
    return JSON.parse(chunk.toString('utf8')).asset?.extras?.towercab3d ?? null
  } finally {
    closeSync(handle)
  }
}

/** The cache's current FSLTL files by the model they name; of several for one model, the newest. */
function convertedFiles(cache: string): Map<string, ConvertedFile> {
  const files = new Map<string, ConvertedFile>()
  for (const file of readdirSync(cache)) {
    if (!file.startsWith('fsltl_') || !file.toLowerCase().endsWith('.glb')) continue
    const path = join(cache, file)
    const record = glbRecord(path)
    if (!record?.liveryTitle || record.converterVersion !== ACCEPTED_CONVERTER_VERSION) continue
    const modifiedMs = statSync(path).mtimeMs
    const previous = files.get(record.liveryTitle)
    if (!previous || previous.modifiedMs < modifiedMs) {
      files.set(record.liveryTitle, { path, file, modifiedMs, folderName: record.folderName ?? '' })
    }
  }
  return files
}

/** The resolved path of the entry of `dir` with that name in any case; null when there is none or it leads out of `root`. */
function entryInside(dir: string, name: string, root: string): string | null {
  const entry = readdirSync(dir).find((listed) => listed.toLowerCase() === name.toLowerCase())
  if (entry === undefined) return null
  const path = realpathSync.native(join(dir, entry))
  return path.startsWith(root + sep) ? path : null
}

function cfgInside(dir: string, name: string, root: string): string | null {
  const path = entryInside(dir, name, root)
  if (path === null) return null
  if (statSync(path).size > MAX_CFG_BYTES) throw new Error(`${name} is too long`)
  const bytes = readFileSync(path)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    // The packages hold files in Windows' own code page too.
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

/** The key of a cfg line in lower case and its value, which is null when it is empty or the host would leave it out. */
function cfgLine(line: string): { key: string; value: string | null } {
  const equals = line.indexOf('=')
  const key = line.slice(0, Math.max(equals, 0)).trim().toLowerCase()
  const value = line.slice(equals + 1).split(';')[0].trim()
  const isSent = value !== '' && [...value].length <= MAX_TEXT_CHARS && !/[/\\]/.test(value)
  return { key, value: isSent ? value : null }
}

/** The lights of an aircraft of the FSLTL package, as the host answers them; null when its systems.cfg is not there. */
function packageLights(communityPath: string, folderName: string): ModelLights | null {
  const root = realpathSync.native(join(communityPath, 'fsltl-traffic-base'))
  let folder: string | null = root
  for (const name of ['SimObjects', 'Airplanes', folderName]) folder = folder && entryInside(folder, name, root)
  const systems = folder && cfgInside(folder, 'systems.cfg', root)
  if (!folder || systems === null) return null
  const lights = systems.split(/\r?\n/).flatMap((line) => {
    const { key, value } = cfgLine(line)
    const number = /^lightdef\.(\d+)$/.exec(key)?.[1]
    return number && value !== null ? [{ number: Number(number), value }] : []
  })
  lights.sort((a, b) => a.number - b.number)
  const flightModel = cfgInside(folder, 'flight_model.cfg', root)?.split(/\r?\n/) ?? []
  const datum = flightModel.map(cfgLine).find(({ key }) => key === 'reference_datum_position')?.value ?? null
  return { lights: lights.slice(0, MAX_LIGHTS).map(({ value }) => value), datum }
}

/** As `packageLights`, with null also for a package that cannot be read, whose error goes to `onError`. */
function lightsOrNull(communityPath: string | null, folderName: string, onError: (message: string) => void): ModelLights | null {
  try {
    return communityPath ? packageLights(communityPath, folderName) : null
  } catch (error) {
    onError((error as Error).message)
    return null
  }
}

/** The Community folder the settings file names, or null. */
function communityPathIn(settingsFile: string): string | null {
  return JSON.parse(readFileSync(settingsFile, 'utf8')).msfsModels?.communityPath ?? null
}

function indexedModels(dataDir: string): IndexedModel[] {
  const cache = JSON.parse(readFileSync(join(dataDir, 'fsltl_model_cache.json'), 'utf8'))
  return (cache.models as IndexedModel[]).filter((model) => model.source === 'fsltl')
}

function checkOutFolder(out: string): void {
  if (existsSync(out) && readdirSync(out).length > 0) throw new Error(`the output folder ${out} is not empty`)
}

/**
 * Copies the models and writes the manifest.
 *
 * Raises:
 *     Error: An `also` model has no current conversion or `out` is not empty; nothing has been copied then.
 */
export function exportModels({ replays, also, out, dataDir, communityPath }: ExportRequest): ExportReport {
  checkOutFolder(out)
  const pairs = replayPairs(replays)
  const converted = convertedFiles(join(dataDir, 'msfs_cache'))
  const available = indexedModels(dataDir).filter((model) => converted.has(model.modelName))
  const unknown = also.filter((name) => !available.some((model) => model.modelName === name))
  if (unknown.length > 0) throw new Error(`no converted model for --also ${unknown.join(', ')}`)
  const pairOf = (model: IndexedModel) => `${model.airlineCode} ${model.aircraftType}`
  const chosen = available.filter((model) => also.includes(model.modelName) || pairs.includes(pairOf(model)))

  mkdirSync(out, { recursive: true })
  let bytes = 0
  const withoutLights: string[] = []
  let lightsError: string | null = null
  const keepFirst = (message: string) => {
    lightsError ??= message
  }
  const manifest = chosen.map(({ modelName, aircraftType, airlineCode, atcId }): MsfsManifestEntry => {
    const { path, file, folderName } = converted.get(modelName) as ConvertedFile
    copyFileSync(path, join(out, file))
    bytes += statSync(path).size
    const lights = lightsOrNull(communityPath, folderName, keepFirst)
    if (!lights) withoutLights.push(modelName)
    const entry = { modelName, aircraftType, airlineCode, atcId, file, converterVersion: ACCEPTED_CONVERTER_VERSION }
    return lights ? { ...entry, lights } : entry
  })
  writeFileSync(join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)

  const covered = new Set(chosen.map(pairOf))
  return {
    found: pairs.filter((pair) => covered.has(pair)),
    missing: pairs.filter((pair) => !covered.has(pair)),
    withoutLights,
    lightsError,
    files: chosen.length,
    bytes,
  }
}

/** The line that names the models without lights and the first error, or null when every model has its lights. */
export function withoutLightsLine({ withoutLights, lightsError }: Pick<ExportReport, 'withoutLights' | 'lightsError'>): string | null {
  if (withoutLights.length === 0) return null
  const reason = lightsError === null ? '' : `; first error: ${lightsError}`
  return `models whose lights could not be read (${withoutLights.length}): ${withoutLights.join(', ')}${reason}`
}

function main(): void {
  const { values } = parseArgs({
    options: { replay: { type: 'string', multiple: true }, also: { type: 'string', multiple: true }, out: { type: 'string' } },
  })
  if (!values.replay || !values.out) throw new Error('usage: exportModels.ts --replay <file>... [--also <modelName>]... --out <folder>')
  const settingsFile = devSettingsFile(process.env, process.platform)
  const report = exportModels({
    replays: values.replay,
    also: values.also ?? [],
    out: values.out,
    dataDir: dirname(settingsFile),
    communityPath: communityPathIn(settingsFile),
  })
  console.log(`pairs with a model (${report.found.length}): ${report.found.join(', ')}`)
  console.log(`pairs without a model (${report.missing.length}): ${report.missing.join(', ')}`)
  const lightsLine = withoutLightsLine(report)
  if (lightsLine) console.log(lightsLine)
  console.log(`${report.files} files, ${(report.bytes / 1024 / 1024).toFixed(1)} MB`)
}

if (isMainModule(import.meta.url)) {
  try {
    main()
  } catch (error) {
    console.error(`exportModels: ${(error as Error).message}`)
    process.exit(1)
  }
}
