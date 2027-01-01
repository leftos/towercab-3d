/**
 * Copies the converted FSLTL models that replays can show into a folder the dev API serves (`TC3D_MSFS_DIR`), with its
 * manifest. The models come from the desktop development build's cache on this PC.
 *
 *     node scripts/dev/film/exportModels.ts --replay <file> [--replay <file>] [--also <modelName>]... --out <folder>
 */

import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parseArgs } from 'node:util'
import type { MsfsManifestEntry } from '../msfsModels.ts'
import { devSettingsFile } from '../settingsView.ts'
import { isMainModule } from '../stills/browser.ts'

/** The converter version the page accepts (`CONVERTER_VERSION` of MSFSModelConversionService). */
export const ACCEPTED_CONVERTER_VERSION = 12

export interface ExportRequest {
  replays: string[]
  /** Model names to copy whatever the replays hold. */
  also: string[]
  out: string
  /** The folder holding `msfs_cache` and `fsltl_model_cache.json`. */
  dataDir: string
}

export interface ExportReport {
  /** The pairs of airline and type with at least one model, and those without. */
  found: string[]
  missing: string[]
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
}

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
function glbRecord(path: string): { liveryTitle?: string; converterVersion?: number } | null {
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
    if (!previous || previous.modifiedMs < modifiedMs) files.set(record.liveryTitle, { path, file, modifiedMs })
  }
  return files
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
export function exportModels({ replays, also, out, dataDir }: ExportRequest): ExportReport {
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
  const manifest = chosen.map(({ modelName, aircraftType, airlineCode, atcId }): MsfsManifestEntry => {
    const { path, file } = converted.get(modelName) as ConvertedFile
    copyFileSync(path, join(out, file))
    bytes += statSync(path).size
    return { modelName, aircraftType, airlineCode, atcId, file, converterVersion: ACCEPTED_CONVERTER_VERSION }
  })
  writeFileSync(join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)

  const covered = new Set(chosen.map(pairOf))
  return {
    found: pairs.filter((pair) => covered.has(pair)),
    missing: pairs.filter((pair) => !covered.has(pair)),
    files: chosen.length,
    bytes,
  }
}

function main(): void {
  const { values } = parseArgs({
    options: { replay: { type: 'string', multiple: true }, also: { type: 'string', multiple: true }, out: { type: 'string' } },
  })
  if (!values.replay || !values.out) throw new Error('usage: exportModels.ts --replay <file>... [--also <modelName>]... --out <folder>')
  const dataDir = dirname(devSettingsFile(process.env, process.platform))
  const report = exportModels({ replays: values.replay, also: values.also ?? [], out: values.out, dataDir })
  console.log(`pairs with a model (${report.found.length}): ${report.found.join(', ')}`)
  console.log(`pairs without a model (${report.missing.length}): ${report.missing.join(', ')}`)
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
