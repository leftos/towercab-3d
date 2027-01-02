/**
 * The dev API's converted MSFS models: a folder of GLBs and the manifest that names them, the two lists the page asks
 * for in a browser, the lights of a model, and the file a request names. Only a `.glb` directly in the folder leaves it,
 * no answer quotes a path, and no log line quotes one or anything from the manifest.
 */

import { readFileSync, realpathSync, statSync } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import { realFolder } from './mods'
import { isPlainSegment, type ResolvedPath, resolveUnderRoot } from './safePath'

/** The manifest's name in the folder. */
export const MSFS_MANIFEST = 'manifest.json'

/** The light lines of an aircraft, as the desktop app's host answers them (ModelLights in msfs/lights.rs). */
export interface ModelLights {
  lights: string[]
  datum: string | null
}

/** One model of the folder, as the manifest lists it. */
export interface MsfsManifestEntry {
  modelName: string
  aircraftType: string
  airlineCode: string | null
  atcId: string | null
  /** The GLB's name in the folder. */
  file: string
  converterVersion: number
  /** Absent when the package could not be read at the export. */
  lights?: ModelLights
}

/** How a request below the models' route is answered. */
export type MsfsAnswer = { kind: 'file'; path: string } | { kind: 'json'; status: number; body: unknown }

interface UsableModel {
  entry: MsfsManifestEntry
  size: number
}

const LIGHTS_ROUTE = 'lights/'
const GLB: ReadonlySet<string> = new Set(['.glb'])

function json(status: number, body: unknown): MsfsAnswer {
  return { kind: 'json', status, body }
}

function isPlainModelFile(name: string): boolean {
  return !/[/\\]/.test(name) && isPlainSegment(name) && GLB.has(extname(name).toLowerCase())
}

/** The `.glb` directly in `root` that a URL-encoded name leads to. */
function findGlb(root: string, encodedName: string): ResolvedPath {
  let name: string
  try {
    name = decodeURIComponent(encodedName)
  } catch {
    // A malformed escape is refused like any other name.
    return { kind: 'refused' }
  }
  if (!isPlainModelFile(name)) return { kind: 'refused' }
  const found = resolveUnderRoot(root, encodedName, GLB)
  if (found.kind !== 'file') return found
  const isDirect = dirname(found.path) === realpathSync.native(root) && GLB.has(extname(found.path).toLowerCase())
  // The resolved name can differ from the one asked for: a link or a Windows short name may lead to a dot-file.
  return isDirect && isPlainModelFile(basename(found.path)) ? found : { kind: 'refused' }
}

function isTextOrNull(value: unknown): boolean {
  return value === null || typeof value === 'string'
}

function isLightsOrAbsent(value: unknown): boolean {
  if (value === undefined) return true
  const { lights, datum } = (value ?? {}) as Partial<Record<keyof ModelLights, unknown>>
  return Array.isArray(lights) && lights.every((line) => typeof line === 'string') && isTextOrNull(datum)
}

function isEntry(value: unknown): value is MsfsManifestEntry {
  const entry = value as Partial<Record<keyof MsfsManifestEntry, unknown>> | null
  if (typeof entry !== 'object' || entry === null) return false
  const texts = [entry.modelName, entry.aircraftType, entry.file]
  return (
    texts.every((text) => typeof text === 'string') &&
    isTextOrNull(entry.airlineCode) &&
    isTextOrNull(entry.atcId) &&
    isLightsOrAbsent(entry.lights) &&
    typeof entry.converterVersion === 'number'
  )
}

/** The manifest's entries, or null when it is missing, no JSON or of the wrong shape. */
function readManifest(root: string): MsfsManifestEntry[] | null {
  try {
    const content: unknown = JSON.parse(readFileSync(join(root, MSFS_MANIFEST), 'utf8'))
    return Array.isArray(content) && content.every(isEntry) ? content : null
  } catch {
    // The error may quote the manifest or a path; the caller logs a fixed line instead.
    return null
  }
}

function usableModels(root: string, entries: MsfsManifestEntry[]): UsableModel[] {
  return entries.flatMap((entry) => {
    if (!isPlainModelFile(entry.file)) return []
    const found = findGlb(root, encodeURIComponent(entry.file))
    return found.kind === 'file' ? [{ entry, size: statSync(found.path).size }] : []
  })
}

function indexBody(models: UsableModel[]): unknown {
  const fsltl = models.map(({ entry: { modelName, aircraftType, airlineCode, atcId } }) => ({
    source: 'fsltl',
    modelName,
    aircraftType,
    airlineCode,
    atcId,
  }))
  return { fsltl, aig: [], totalCount: fsltl.length, complete: true }
}

function modelsBody(models: UsableModel[]): unknown {
  return models.map(({ entry, size }) => ({
    model_key: `fsltl_${entry.modelName}`,
    file_name: entry.file,
    file_size: size,
    converter_version: entry.converterVersion,
  }))
}

function fileAnswer(root: string, encodedName: string): MsfsAnswer {
  const found = findGlb(root, encodedName)
  if (found.kind === 'file') return found
  return found.kind === 'refused' ? json(403, { error: 'Access denied' }) : json(404, { error: 'File not found' })
}

/**
 * The answers for the folder `msfsRoot`, taking a request path below `/api/msfs/`. Every route is 404 while there is
 * no folder. The count of manifest entries left out is logged when it changes.
 */
export function createMsfsAnswers(msfsRoot: string | null, warn: (message: string) => void): (rest: string) => MsfsAnswer {
  let reportedLeftOut = 0

  function unreadableManifest(): MsfsAnswer {
    warn('[dev-api] the MSFS model manifest could not be read')
    return json(500, { error: 'The MSFS model manifest could not be read' })
  }

  function lightsAnswer(root: string, encodedName: string): MsfsAnswer {
    const entries = readManifest(root)
    if (!entries) return unreadableManifest()
    const lights = entries.find(({ file }) => encodeURIComponent(file) === encodedName)?.lights
    return lights ? json(200, lights) : json(404, { error: 'File not found' })
  }

  function listAnswer(root: string, body: (models: UsableModel[]) => unknown): MsfsAnswer {
    const entries = readManifest(root)
    if (!entries) return unreadableManifest()
    const models = usableModels(root, entries)
    const leftOut = entries.length - models.length
    if (leftOut > 0 && leftOut !== reportedLeftOut) {
      warn(`[dev-api] left out ${leftOut} MSFS manifest entries without a usable model file`)
    }
    reportedLeftOut = leftOut
    return json(200, body(models))
  }

  return (rest) => {
    const root = realFolder(msfsRoot)
    if (!root) return json(404, { error: 'File not found' })
    if (rest === 'index') return listAnswer(root, indexBody)
    if (rest === 'models') return listAnswer(root, modelsBody)
    if (rest.startsWith(LIGHTS_ROUTE)) return lightsAnswer(root, rest.slice(LIGHTS_ROUTE.length))
    return fileAnswer(root, rest)
  }
}
