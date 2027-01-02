import { execFileSync } from 'node:child_process'
import { type Dirent, existsSync, lstatSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path'
import { parseSceneryVersion } from '../scenery/publish/version.ts'
import { withoutIonToken } from './childEnv'

/** Why a `manifest.json` gives no mod (mods.rs `ManifestProblem`): a code, so that no host path leaves with it. */
type ManifestProblem = 'unreadable' | 'byteOrderMark' | 'invalidJson' | 'unknownType' | 'missingType'

/** A mod folder as `GET /api/mods/discover` lists it (the shape of mods.rs `DiscoveredMod`). */
export interface DiscoveredMod {
  /** `path` lowercased: how `disabledMods` names the mod. */
  id: string
  /** `mods/` and the folder's path under the mods root, with `/` separators. */
  path: string
  modType: 'aircraft' | 'tower' | 'scenery' | 'unknown'
  /** What is wrong with the manifest of a mod of an unknown type; null for every other mod. */
  problem: ManifestProblem | null
  isGitRepo: boolean
  repoName: string | null
  /** Whether this is official scenery from the scenery folder, not a folder the user put in the mods folder. */
  official: boolean
}

type Json = Record<string, unknown>

const OFFICIAL_FOLDER = '.official'
/** The device names the desktop app's list refuses in an airport code or a model name, on every platform. */
const DOS_DEVICE_NAME = /^(?:con|prn|aux|nul|(?:com|lpt)[0-9])$/i

/** Whether `code` is an airport code as list.rs accepts it: three or four capital letters or digits, not a device name. */
export function isAirportCode(code: string): boolean {
  return /^[A-Z0-9]{3,4}$/.test(code) && !DOS_DEVICE_NAME.test(code)
}

/** Whether `name` is a scenery file name as list.rs accepts it: `manifest.json` or `[a-z0-9-]+.glb`. */
export function isSceneryFileName(name: string): boolean {
  if (name === 'manifest.json') return true
  if (!name.endsWith('.glb')) return false
  const stem = name.slice(0, -4)
  return /^[a-z0-9-]+$/.test(stem) && !DOS_DEVICE_NAME.test(stem)
}

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isMissingEntry(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException).code
  return code === 'ENOENT' || code === 'ENOTDIR'
}

/** The resolved folder (the mods root, a subfolder of it, the bundled positions), or null when it is unset or does not exist. */
export function realFolder(folder: string | null): string | null {
  if (!folder) return null
  try {
    const real = realpathSync.native(folder)
    return statSync(real).isDirectory() ? real : null
  } catch (error) {
    if (isMissingEntry(error)) return null
    throw error
  }
}

/** Whether the resolved `realPath` lies strictly inside the resolved folder `realRoot` (a drive root included). */
export function isInside(realPath: string, realRoot: string): boolean {
  return realPath.startsWith(join(realRoot, sep))
}

/** How a plain folder or file looks without following a link; links count as missing. */
type EntryState = 'own' | 'missing' | 'unreadable'

function entryState(path: string, kind: 'folder' | 'file'): EntryState {
  try {
    const stats = lstatSync(path)
    const own = kind === 'folder' ? stats.isDirectory() : stats.isFile()
    return own ? 'own' : 'missing'
  } catch (error) {
    return isMissingEntry(error) ? 'missing' : 'unreadable'
  }
}

/** Whether `manifest` is the scenery manifest of `code`. */
function isSceneryManifest(manifest: unknown, code: string): boolean {
  return isObject(manifest) && manifest.type === 'scenery' && manifest.airport === code
}

type ManifestLook =
  | { state: 'own'; version: string | null }
  | { state: 'missing' }
  | { state: 'unreadable' }

/** How the `manifest.json` of official scenery for `code` in `dir` looks, and its allowed version when it has one. */
function manifestState(dir: string, code: string): ManifestLook {
  const path = join(dir, 'manifest.json')
  const state = entryState(path, 'file')
  if (state !== 'own') return { state }
  let text: string
  try {
    text = readFileSync(path, 'utf8')
  } catch (error) {
    return { state: isMissingEntry(error) ? 'missing' : 'unreadable' }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    // A manifest that does not parse is not scenery; the desktop app skips such a folder too.
    return { state: 'missing' }
  }
  if (!isSceneryManifest(parsed, code)) return { state: 'missing' }
  const version = (parsed as Json).version
  if (typeof version !== 'string' || parseSceneryVersion(version) === null) return { state: 'own', version: null }
  return { state: 'own', version }
}

/** The version `name` in `sceneryRoot` gives, or why it is not a usable official scenery folder. */
function officialSceneryFolder(sceneryRoot: string, name: string): { version: string } | { reason: string } {
  if (!isAirportCode(name)) return { reason: 'not an airport code' }
  const dir = join(sceneryRoot, name)
  const folder = entryState(dir, 'folder')
  if (folder === 'missing') return { reason: 'not a folder of its own' }
  if (folder === 'unreadable') return { reason: 'it could not be read' }
  const manifest = manifestState(dir, name)
  if (manifest.state === 'unreadable') return { reason: 'it could not be read' }
  if (manifest.state === 'missing') return { reason: 'its manifest is not scenery for this airport' }
  if (manifest.version === null) return { reason: 'its manifest has no allowed version' }
  return { version: manifest.version }
}

/** The scenery root as named, with how it looks without following a link in its place. */
function plainRoot(sceneryRoot: string | null): { path: string; state: EntryState } | null {
  if (!sceneryRoot) return null
  const path = resolve(sceneryRoot)
  return { path, state: entryState(path, 'folder') }
}

function readSceneryNames(path: string): string[] | null {
  try {
    return readdirSync(path).sort()
  } catch (error) {
    return isMissingEntry(error) ? [] : null
  }
}

function skipSceneryRoot(warn: (message: string) => void): DiscoveredMod[] {
  warn('[dev-api] skipping the scenery root: it could not be read')
  return []
}

/**
 * The official scenery folders in `sceneryRoot`: folders named for an airport code whose plain
 * manifest is scenery for that airport, by code. Links count as missing, and every entry left out
 * is named to `warn`, as the desktop app's store and mod list do. A root or airport folder that
 * cannot be read is named to `warn` once and left out.
 */
export function discoverOfficialScenery(sceneryRoot: string | null, warn: (message: string) => void): DiscoveredMod[] {
  const root = plainRoot(sceneryRoot)
  if (!root) return []
  if (root.state === 'missing') return []
  if (root.state === 'unreadable') return skipSceneryRoot(warn)
  const names = readSceneryNames(root.path)
  if (!names) return skipSceneryRoot(warn)
  const found: DiscoveredMod[] = []
  for (const name of names) {
    const folder = officialSceneryFolder(root.path, name)
    if ('reason' in folder) {
      warn(`[dev-api] skipping scenery folder ${name}: ${folder.reason}`)
      continue
    }
    found.push({
      id: `mods/${OFFICIAL_FOLDER}/${name.toLowerCase()}`,
      path: `mods/${OFFICIAL_FOLDER}/${name}/${folder.version}`,
      modType: 'scenery',
      problem: null,
      isGitRepo: false,
      repoName: null,
      official: true,
    })
  }
  return found
}

/** Where a file request for official scenery leads. */
export type OfficialSceneryLookup = { kind: 'file'; path: string } | { kind: 'refused' } | { kind: 'missing' }

/**
 * The file `code`/`file` of the official scenery root under `version`, which must be exactly the
 * version the airport's manifest names. A folder that is not plain scenery for `code`, a link
 * anywhere, or an unreadable entry is `missing`; a request for another version, or for a manifest
 * without an allowed version, is `refused`.
 */
export function officialSceneryFile(
  sceneryRoot: string | null,
  code: string,
  version: string,
  file: string,
): OfficialSceneryLookup {
  if (!isAirportCode(code) || !isSceneryFileName(file) || parseSceneryVersion(version) === null) {
    return { kind: 'refused' }
  }
  const root = plainRoot(sceneryRoot)
  if (!root || root.state !== 'own') return { kind: 'missing' }
  const airport = join(root.path, code)
  if (entryState(airport, 'folder') !== 'own') return { kind: 'missing' }
  const manifest = manifestState(airport, code)
  if (manifest.state !== 'own') return { kind: 'missing' }
  if (manifest.version !== version) return { kind: 'refused' }
  const path = join(airport, file)
  if (entryState(path, 'file') !== 'own') return { kind: 'missing' }
  return { kind: 'file', path }
}

/** Where an entry leads through links and junctions, when that is inside `realRoot`; else null. */
function realPathInside(path: string, realRoot: string): string | null {
  let real: string
  try {
    real = realpathSync.native(path)
  } catch (error) {
    if (isMissingEntry(error)) return null
    throw error
  }
  return isInside(real, realRoot) ? real : null
}

/** The resolved folder an entry leads to, when it is a folder inside `realRoot`; links are followed. */
function folderInside(path: string, realRoot: string): string | null {
  const real = realPathInside(path, realRoot)
  return real && statSync(real).isDirectory() ? real : null
}

/** The resolved file an entry leads to, when it is a file inside `realRoot`; links are followed. */
function fileInside(path: string, realRoot: string): string | null {
  const real = realPathInside(path, realRoot)
  return real && statSync(real).isFile() ? real : null
}

type ManifestReading = Pick<DiscoveredMod, 'modType' | 'problem'>

/** Fields that only a mod's manifest has, by which one whose author forgot the type is known. */
const MOD_FIELDS = ['models', 'airport', 'modelFile']

function broken(problem: ManifestProblem): ManifestReading {
  return { modType: 'unknown', problem }
}

function readingOfJson(manifest: Json): ManifestReading | null {
  const { type } = manifest
  if (type === 'aircraft' || type === 'tower' || type === 'scenery') return { modType: type, problem: null }
  if (type !== undefined) return broken('unknownType')
  if ('aircraftTypes' in manifest) return { modType: 'aircraft', problem: null }
  if ('airports' in manifest) return { modType: 'tower', problem: null }
  return MOD_FIELDS.some((field) => field in manifest) ? broken('missingType') : null
}

/** The type a manifest gives its mod, or its problem; null for JSON that is no mod's manifest. */
function readingOfManifest(manifestPath: string): ManifestReading | null {
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(readFileSync(manifestPath))
  } catch {
    return broken('unreadable')
  }
  if (text.startsWith('\ufeff')) return broken('byteOrderMark')
  let manifest: unknown
  try {
    manifest = JSON.parse(text)
  } catch {
    return broken('invalidJson')
  }
  return isObject(manifest) ? readingOfJson(manifest) : null
}

/** The git repository folder holding `dir`, looked for from `dir` up to (not including) the root. */
function gitRepoName(dir: string, realRoot: string): string | null {
  for (let current = dir; isInside(current, realRoot); current = dirname(current)) {
    if (existsSync(join(current, '.git'))) return basename(current)
  }
  return null
}

/** The mod a folder is; a bad manifest is left out in the folder of another mod, where it need not be a mod's. */
function readDiscoveredMod(dir: string, realRoot: string, isInsideMod: boolean): DiscoveredMod | null {
  const manifestPath = join(dir, 'manifest.json')
  if (!existsSync(manifestPath)) return null
  const reading = readingOfManifest(manifestPath)
  if (!reading || (reading.problem && isInsideMod)) return null
  const repoName = gitRepoName(dir, realRoot)
  const path = `mods/${relative(realRoot, dir).split(sep).join('/')}`
  return {
    id: path.toLowerCase(),
    path,
    ...reading,
    isGitRepo: repoName !== null,
    repoName,
    official: false,
  }
}

/** The entries of a folder; none of one that cannot be listed, which the desktop app skips too. */
function entriesOf(dir: string): Dirent[] {
  try {
    return readdirSync(dir, { withFileTypes: true })
  } catch (error) {
    if (isMissingEntry(error) || (error as NodeJS.ErrnoException).code === 'EACCES') return []
    throw error
  }
}

function discoverUnder(
  dir: string,
  realRoot: string,
  visited: Set<string>,
  found: DiscoveredMod[],
  isInsideMod: boolean,
): void {
  for (const entry of entriesOf(dir)) {
    if (entry.name.startsWith('.') || entry.name === 'tower-positions') continue
    const child = join(dir, entry.name)
    const real = folderInside(child, realRoot)
    if (!real || visited.has(real)) continue
    visited.add(real)
    const mod = readDiscoveredMod(child, realRoot, isInsideMod)
    if (mod) found.push(mod)
    discoverUnder(child, realRoot, visited, found, isInsideMod || mod !== null)
  }
}

/**
 * Every folder under the mods root holding a `manifest.json`, as mods.rs `discover_all_mods` finds
 * them: dot-folders and `tower-positions` skipped, the type taken from the manifest's `type`, else
 * `aircraftTypes`, else `airports` (scenery needs the explicit `type`). A bad manifest is listed with its
 * `problem`, unless a folder above it is listed. Links and junctions are followed only to folders inside the root,
 * and paths are given relative to it, so no host path leaves the server. The official scenery of
 * `sceneryRoot` follows the user's mods, by code, as the desktop app lists it.
 */
export function discoverMods(
  modsRoot: string | null,
  sceneryRoot: string | null,
  warn: (message: string) => void,
): DiscoveredMod[] {
  const realRoot = realFolder(modsRoot)
  const found: DiscoveredMod[] = []
  if (realRoot) discoverUnder(realRoot, realRoot, new Set([realRoot]), found, false)
  found.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  return [...found, ...discoverOfficialScenery(sceneryRoot, warn)]
}

function readJsonFile(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    // The desktop app skips a position file that does not read or parse; so does the dev server.
    return undefined
  }
}

/** `view3d` with its height under the one name `aglHeight`. */
function withAglHeight(view3d: Json): Json {
  const { height, ...rest } = view3d
  return height === undefined ? view3d : { ...rest, aglHeight: height }
}

/** A position with one without views of its own, the old form, as its 3D view; undefined when it is no object. */
function inOneForm(position: unknown): Json | undefined {
  if (!isObject(position)) return undefined
  const isOldForm = 'lat' in position && 'lon' in position && ('height' in position || 'aglHeight' in position)
  const file: Json = isOldForm ? { view3d: position } : position
  return isObject(file.view3d) ? { ...file, view3d: withAglHeight(file.view3d) } : file
}

/** The `*.json` positions in `dir`, reading only files whose links lead inside `realRoot`. */
function readPositionsDir(dir: string, realRoot: string): Record<string, Json> {
  let names: string[]
  try {
    names = readdirSync(dir)
  } catch (error) {
    if (isMissingEntry(error)) return {}
    throw error
  }
  const positions: Record<string, Json> = {}
  for (const name of names) {
    if (extname(name).toLowerCase() !== '.json') continue
    const file = fileInside(join(dir, name), realRoot)
    const position = file ? inOneForm(readJsonFile(file)) : undefined
    if (position !== undefined) positions[basename(name, extname(name)).toUpperCase()] = position
  }
  return positions
}

/**
 * The tower positions as tower_positions.rs `read_tower_positions` merges them, each view of an airport
 * from the last source that has it: the bundled `tower-positions/*.json`, the legacy
 * `mods/tower-positions.json`, then the user's `mods/tower-positions/*.json`; keys upper-cased.
 * `view3dInherited` marks a 3D view that the user's own file does not have, and `bundledViewOrigin` is the
 * view origin of the bundled 3D view. A file is read only when it resolves, through any link or junction,
 * inside its source folder (the bundled folder or the mods root).
 */
export function readTowerPositions(bundledDir: string, modsRoot: string | null): Json {
  const realBundled = realFolder(bundledDir)
  const positions = realBundled ? readPositionsDir(realBundled, realBundled) : {}
  for (const position of Object.values(positions)) {
    const viewOrigin = isObject(position.view3d) ? position.view3d.viewOrigin : undefined
    if (viewOrigin !== undefined) position.bundledViewOrigin = viewOrigin
  }
  const realRoot = realFolder(modsRoot)
  if (!realRoot) return positions
  const legacyFile = fileInside(join(realRoot, 'tower-positions.json'), realRoot)
  const legacy = legacyFile ? readJsonFile(legacyFile) : undefined
  if (isObject(legacy)) {
    for (const [icao, position] of Object.entries(legacy)) {
      const key = icao.toUpperCase()
      positions[key] = { ...positions[key], ...inOneForm(position) }
    }
  }
  for (const [icao, position] of Object.entries(readPositionsDir(join(realRoot, 'tower-positions'), realRoot))) {
    const below = positions[icao]
    const isInherited = below?.view3d !== undefined && position.view3d === undefined
    positions[icao] = { ...below, ...position, ...(isInherited && { view3dInherited: true }) }
  }
  return positions
}

/**
 * The airports with a tower position of the user's own, as tower_positions.rs `get_custom_tower_position_icaos`
 * lists them: the names of `mods/tower-positions/*.json`, upper-cased and sorted. A file counts only
 * when it resolves inside the mods root.
 */
export function towerPositionOverrides(modsRoot: string | null): string[] {
  const realRoot = realFolder(modsRoot)
  const dir = realRoot && folderInside(join(realRoot, 'tower-positions'), realRoot)
  if (!realRoot || !dir) return []
  return readdirSync(dir)
    .filter((name) => extname(name).toLowerCase() === '.json' && fileInside(join(dir, name), realRoot))
    .map((name) => basename(name, extname(name)).toUpperCase())
    .sort()
}

/**
 * The mods folder the dev server reads: `TC3D_MODS_DIR` when set, else the desktop dev build's
 * `src-tauri/target/debug/mods` in the main checkout (found through git, so a worktree reads the
 * same mods), or null outside a git checkout.
 */
export function devModsRoot(env: NodeJS.ProcessEnv, repoRoot: string): string | null {
  if (env.TC3D_MODS_DIR) return resolve(env.TC3D_MODS_DIR)
  let commonDir: string
  try {
    commonDir = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      env: withoutIonToken(env),
    }).trim()
  } catch {
    // Not a git checkout (or no git): there is no main checkout to take the dev build's mods from.
    return null
  }
  return join(dirname(commonDir), 'src-tauri', 'target', 'debug', 'mods')
}

/**
 * The official scenery folder the dev server reads: `TC3D_SCENERY_DIR` when set and not blank,
 * else the serving tree's `scenery/`.
 */
export function devSceneryRoot(env: NodeJS.ProcessEnv, repoRoot: string): string {
  const configured = env.TC3D_SCENERY_DIR?.trim()
  return configured ? resolve(configured) : join(repoRoot, 'scenery')
}
