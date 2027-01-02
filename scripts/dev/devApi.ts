import { createReadStream, existsSync, readFileSync, realpathSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { BlockList, isIPv4, isIPv6 } from 'node:net'
import { join, resolve, sep } from 'node:path'
import type { Duplex } from 'node:stream'
import { pipeline } from 'node:stream'
import { createGunzip, gunzipSync } from 'node:zlib'
import { type Plugin, runnerImport } from 'vite'
import { parseSceneryVersion } from '../scenery/publish/version.ts'
import {
  devModsRoot,
  devSceneryRoot,
  discoverMods,
  isAirportCode,
  isInside,
  isSceneryFileName,
  officialSceneryFile,
  readTowerPositions,
  realFolder,
  towerPositionOverrides,
} from './mods'
import { createMsfsAnswers } from './msfsModels'
import { resolveUnderRoot } from './safePath'
import {
  devSettingsFile,
  ION_PLACEHOLDER,
  loadSettings,
  remoteView,
  SettingsShapeError,
  type StoredSettings,
} from './settingsView'
import { fetchCapped, metarTarget } from './upstream'

/**
 * The Vite mode that turns the dev API on (`pnpm run vite:headless`). A dev server started in any
 * other mode, and every build, leaves `/api/*` alone.
 */
export const DEV_API_MODE = 'headless'
export const DEV_API_PLUGIN_NAME = 'tc3d-dev-api'

/** Where the dev API's messages go; it never logs a request's URL, headers or body. */
export interface DevApiLogger {
  info(message: string): void
  warn(message: string): void
  error(message: string): void
}

/** What the dev API reads and calls. */
export interface DevApiOptions {
  /** The desktop app's global settings file, read fresh on every request and never written. */
  settingsFile: string
  /** A Cesium ion token that stands in for the settings file's, or null for the file's own. */
  ionToken: string | null
  /** The mods folder, or null for none. */
  modsRoot: string | null
  /** The official scenery folder (the serving tree's scenery/), or null for none. */
  sceneryRoot: string | null
  /** The folder of converted MSFS models and their manifest, or null for none. */
  msfsRoot: string | null
  /** The folder of cut water files (`water-{ICAO}.json.gz`), or none. */
  waterDir?: string | null
  /** The bundled `tower-positions` folder (src-tauri/resources/tower-positions). */
  bundledTowerPositionsDir: string
  /** The bundled `airport-surfaces.json.gz`. */
  airportSurfacesFile: string
  /** The bundled `aerodromes.json.gz`. */
  aerodromesFile: string
  /** How upstream calls (METAR, Cesium ion) are made. */
  fetch: typeof fetch
  logger: DevApiLogger
}

type Json = Record<string, unknown>

/** The settings as the pages see them, and the ion token in effect. */
interface EffectiveSettings {
  status: StoredSettings['status']
  view: Json
  token: string
}

/** A connect-style handler; the promise settles once the reply has been started. */
export type DevApiHandler = (req: IncomingMessage, res: ServerResponse, next: () => void) => Promise<void>

const LOOPBACK = new BlockList()
LOOPBACK.addSubnet('127.0.0.0', 8, 'ipv4')
LOOPBACK.addAddress('::1', 'ipv6')

const ION_SERVER = 'https://api.cesium.com'
const ION_ENDPOINT_ROUTE = /^\/api\/ion\/v1\/assets\/(\d+)\/endpoint$/
const MSFS_ROUTE = '/api/msfs/'
const WATER_ROUTE = '/api/water/'
const MOD_FILE_ROUTES: [prefix: string, subfolder: string][] = [
  ['/api/mods/file/', ''],
  ['/api/mods/aircraft/', 'aircraft'],
]
const MOD_FILE_TYPES: Record<string, string> = {
  '.json': 'application/json',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ktx2': 'image/ktx2',
}
const MOD_FILE_EXTENSIONS: ReadonlySet<string> = new Set(Object.keys(MOD_FILE_TYPES))
/** The most a water file unpacks to, as in the host's water.rs. */
const MAX_WATER_BYTES = 32 * 1024 * 1024
const METAR_LIMITS = { timeoutMs: 15_000, maxBytes: 5 * 1024 * 1024 }
const ION_LIMITS = { timeoutMs: 15_000, maxBytes: 1024 * 1024 }
const SETTINGS_UNREADABLE = { error: 'The dev settings file could not be read' }

/**
 * Whether a socket address is loopback: `127.0.0.0/8`, `::1`, or IPv4-mapped `::ffff:127.*`. The
 * desktop server also admits private LAN ranges; the dev API does not.
 */
export function isLoopbackAddress(address: string | undefined): boolean {
  if (!address) return false
  if (isIPv4(address)) return LOOPBACK.check(address, 'ipv4')
  return isIPv6(address) && LOOPBACK.check(address, 'ipv6')
}

/**
 * Why a request to `/api/*` is refused, or null: it must come from a loopback socket (forwarding
 * headers are ignored), name this server as `localhost`, `127.0.0.1` or `[::1]` with the port it
 * arrived on (refusing DNS-rebound pages whatever Vite's own Host check allows), carry no
 * `Origin` but this server's own, and not be marked by the browser as a navigation
 * (`Sec-Fetch-Mode: navigate`) or another site's request (`Sec-Fetch-Site: cross-site`). A request
 * without fetch metadata (Node, curl) passes that last check.
 */
export function requestRefusal(req: IncomingMessage): string | null {
  if (!isLoopbackAddress(req.socket.remoteAddress)) return 'The dev API answers loopback clients only'
  if (req.headers['sec-fetch-mode'] === 'navigate' || req.headers['sec-fetch-site'] === 'cross-site') {
    return 'The dev API answers the page’s own script calls only, not navigations or other sites'
  }
  const host = req.headers.host?.toLowerCase()
  const port = req.socket.localPort
  if (!host || ![`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`].includes(host)) {
    return 'The Host header does not name this dev server'
  }
  const origin = req.headers.origin
  if (origin !== undefined && origin.toLowerCase() !== `http://${host}`) return 'Requests from other origins are refused'
  return null
}

/** Whether the browser marks a request as this page's own script call (not a navigation or another site). */
export function isSameOriginCall(req: IncomingMessage): boolean {
  const mode = req.headers['sec-fetch-mode']
  return req.headers['sec-fetch-site'] === 'same-origin' && mode !== undefined && mode !== 'navigate'
}

export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}

function sendBytes(res: ServerResponse, status: number, contentType: string, body: Buffer): void {
  res.statusCode = status
  res.setHeader('Content-Type', contentType)
  res.setHeader('Cache-Control', 'no-store')
  res.end(body)
}

/**
 * Reads the request body to its end and drops it, unparsed. Answering before the body is read
 * would leave the connection to be reset under the client's next request. Rejects when the stream
 * fails or closes before its end.
 */
function discardBody(req: IncomingMessage): Promise<void> {
  if (req.readableEnded) return Promise.resolve()
  return new Promise((done, fail) => {
    req.once('error', fail)
    req.once('end', done)
    req.once('close', () => {
      if (!req.readableEnded) fail(new Error('the request closed before its body ended'))
    })
    req.resume()
  })
}

/** The settings after a page's changes, as the page itself takes them in (`withAcknowledged`) */
type MergeChanges = (known: Json, changes: Json) => Json

const RENDERER = join(import.meta.dirname, '..', '..', 'src', 'renderer')

/** Loads the page's own merge rule, which lies behind the renderer's `@/` imports. */
async function loadMergeChanges(): Promise<MergeChanges> {
  const config = { root: RENDERER, configFile: false as const, resolve: { alias: { '@': RENDERER } } }
  const { module } = await runnerImport<{ withAcknowledged: MergeChanges }>(
    join(RENDERER, 'stores', 'settingsChanges.ts'),
    config,
  )
  return module.withAcknowledged
}

/** The changes a request's body holds, or null when it holds no JSON object. */
async function readChanges(req: IncomingMessage): Promise<Json | null> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  let changes: unknown
  try {
    changes = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return null
  }
  return typeof changes === 'object' && changes !== null && !Array.isArray(changes) ? (changes as Json) : null
}

/**
 * The remote view with the pages' changes merged in by `merge`. The result is held to the remote view's rules
 * again, so a change brings in no host path and no unknown block.
 *
 * Raises:
 *     SettingsShapeError: A change has the wrong type.
 */
function viewWithChanges(view: Json, changes: readonly Json[], merge: MergeChanges): Json {
  const known: Json = { ...view, viewports: { airportConfigs: {}, ...(view.viewports as Json | undefined) } }
  return remoteView(changes.reduce(merge, known))
}

/** Answers 204 once the request body has been read and dropped. */
async function drainAndAccept(req: IncomingMessage, res: ServerResponse): Promise<void> {
  await discardBody(req)
  res.statusCode = 204
  res.setHeader('Cache-Control', 'no-store')
  res.end()
}

/** Streams a file (gunzipped when asked), logging a fixed line if the stream fails midway. */
function streamFile(res: ServerResponse, path: string, contentType: string, logger: DevApiLogger, gunzip: boolean): void {
  res.statusCode = 200
  res.setHeader('Content-Type', contentType)
  res.setHeader('Cache-Control', 'no-store')
  const onDone = (error: Error | null) => {
    if (error) logger.error('[dev-api] streaming a file failed')
  }
  if (gunzip) pipeline(createReadStream(path), createGunzip(), res, onDone)
  else pipeline(createReadStream(path), res, onDone)
}

/**
 * The unpacked water file of an airport, or null when the folder has none.
 *
 * Raises:
 *     Error: `code` is no airport code, or its file cannot be read or unpacked.
 */
function readWater(folder: string | null, code: string): Buffer | null {
  if (!isAirportCode(code)) throw new Error('not an airport code')
  const path = folder === null ? null : join(folder, `water-${code}.json.gz`)
  if (path === null || !existsSync(path)) return null
  return gunzipSync(readFileSync(path), { maxOutputLength: MAX_WATER_BYTES })
}

/**
 * The dev API's request handler. It answers `/api/*` and hands every other path to `next`. Nothing
 * it does writes to disk (what pages change of the settings is held in memory until the server ends),
 * and no error it meets reaches Vite's error page, logger or HMR channel with anything but a fixed message.
 */
export function createDevApiHandler(options: DevApiOptions): DevApiHandler {
  const { logger } = options
  /** What the pages changed of the settings, laid over the file at every read */
  const pageChanges: Json[] = []
  /** Loaded with the first change */
  let mergeChanges: MergeChanges | null = null
  const msfsAnswer = createMsfsAnswers(options.msfsRoot, (message) => logger.warn(message))

  function serveMsfs(res: ServerResponse, rest: string): void {
    const answer = msfsAnswer(rest)
    if (answer.kind === 'file') streamFile(res, answer.path, MOD_FILE_TYPES['.glb'], logger, false)
    else sendJson(res, answer.status, answer.body)
  }

  /**
   * The settings as this server sees them: the file read fresh, with `options.ionToken` standing in
   * for its token when set. `view` is the remote view (the file's, or an empty one for a missing
   * file) with `changes` merged in, and `token` is the token in effect, '' when there is none.
   */
  function effectiveSettings(changes: readonly Json[]): EffectiveSettings {
    const settings = loadSettings(options.settingsFile)
    const override = options.ionToken ? options.ionToken : null
    const fileToken = settings.status === 'found' ? settings.ionToken : ''
    const view = settings.status === 'found' ? settings.view : { cesiumIonToken: '' }
    return {
      status: settings.status,
      view: mergeChanges && changes.length > 0 ? viewWithChanges(view, changes, mergeChanges) : view,
      token: override ?? fileToken,
    }
  }

  function serveSettings(res: ServerResponse, settings: EffectiveSettings): void {
    if (settings.status === 'unreadable') {
      logger.warn('[dev-api] the dev settings file could not be read')
      sendJson(res, 500, SETTINGS_UNREADABLE)
      return
    }
    sendJson(res, 200, { ...settings.view, cesiumIonToken: settings.token ? ION_PLACEHOLDER : '' })
  }

  /** Merges a page's changes into the settings this server holds and answers with the remote view of the result. */
  async function takeChanges(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const changes = await readChanges(req)
    if (!changes) return sendJson(res, 400, { error: 'The body holds no settings changes' })
    mergeChanges ??= await loadMergeChanges()
    let settings: EffectiveSettings
    try {
      settings = effectiveSettings([...pageChanges, changes])
    } catch (error) {
      if (!(error instanceof SettingsShapeError)) throw error
      return sendJson(res, 400, { error: 'A settings change has the wrong type' })
    }
    if (settings.status !== 'unreadable') pageChanges.push(changes)
    serveSettings(res, settings)
  }

  function serveHealth(res: ServerResponse): void {
    const settings = effectiveSettings(pageChanges)
    sendJson(res, 200, {
      settings: settings.status,
      ionToken: settings.token !== '',
      modsRoot: realFolder(options.modsRoot) ? 'found' : 'missing',
      sceneryRoot: realFolder(options.sceneryRoot) ? 'found' : 'missing',
    })
  }

  /**
   * Serves an official scenery file named by the request path under `/api/mods/file/`: only the
   * exact spelling `.official/{ICAO}/{version}/{manifest.json or model.glb}` is served, from the
   * scenery root, with `version` exactly the version the airport's manifest names; any other
   * spelling is refused and nothing is looked up in the mods folder.
   */
  function serveOfficialFile(res: ServerResponse, encodedPath: string): void {
    const parts = encodedPath.split('/')
    const [folder, code, version, name] = parts
    if (
      parts.length !== 4 ||
      folder !== '.official' ||
      code === undefined ||
      version === undefined ||
      name === undefined ||
      !isAirportCode(code) ||
      parseSceneryVersion(version) === null ||
      !isSceneryFileName(name)
    ) {
      sendJson(res, 403, { error: 'Access denied' })
      return
    }
    const found = officialSceneryFile(options.sceneryRoot, code, version, name)
    if (found.kind === 'refused') {
      sendJson(res, 403, { error: 'Access denied' })
      return
    }
    if (found.kind === 'missing') {
      sendJson(res, 404, { error: 'File not found' })
      return
    }
    const extension = name.slice(name.lastIndexOf('.')).toLowerCase()
    streamFile(res, found.path, MOD_FILE_TYPES[extension], logger, false)
  }

  function serveModFile(res: ServerResponse, subfolder: string, encodedPath: string): void {
    if (subfolder === '' && encodedPath.split('/')[0] === '.official') {
      serveOfficialFile(res, encodedPath)
      return
    }
    const root = realFolder(options.modsRoot)
    if (!root) {
      sendJson(res, 404, { error: 'File not found' })
      return
    }
    // A subfolder route serves only that subfolder, and only while it resolves inside the mods root.
    const folder = join(root, subfolder)
    const base = realFolder(folder)
    if (base && base !== root && !isInside(base, root)) {
      sendJson(res, 403, { error: 'Access denied' })
      return
    }
    const resolved = resolveUnderRoot(base ?? folder, encodedPath, MOD_FILE_EXTENSIONS)
    if (resolved.kind === 'refused') {
      sendJson(res, 403, { error: 'Access denied' })
      return
    }
    if (resolved.kind === 'missing') {
      sendJson(res, 404, { error: 'File not found' })
      return
    }
    const extension = resolved.path.slice(resolved.path.lastIndexOf('.')).toLowerCase()
    streamFile(res, resolved.path, MOD_FILE_TYPES[extension], logger, false)
  }

  /** Answers the lakes and rivers of an airport with the statuses and texts of the host's route. */
  function serveWater(res: ServerResponse, code: string): void {
    let water: Buffer | null
    try {
      water = readWater(options.waterDir ?? null, code)
    } catch {
      logger.warn('[dev-api] the water of an airport could not be read')
      sendJson(res, 500, { error: 'Could not load lakes and rivers' })
      return
    }
    if (water) sendBytes(res, 200, 'application/json', water)
    else sendJson(res, 404, { error: 'No lakes and rivers for this airport' })
  }

  function serveAirportSurfaces(res: ServerResponse): void {
    if (!existsSync(options.airportSurfacesFile)) {
      sendJson(res, 404, { error: 'Airport surfaces data not found' })
      return
    }
    streamFile(res, options.airportSurfacesFile, 'application/json', logger, true)
  }

  function serveAerodromes(res: ServerResponse): void {
    if (!existsSync(options.aerodromesFile)) {
      sendJson(res, 404, { error: 'Aerodrome data not found' })
      return
    }
    streamFile(res, options.aerodromesFile, 'application/json', logger, true)
  }

  async function proxyMetar(res: ServerResponse, query: URLSearchParams): Promise<void> {
    const raw = query.get('url')
    if (raw === null) {
      sendJson(res, 400, { error: 'The url query parameter is missing' })
      return
    }
    const target = metarTarget(raw)
    if (!target) {
      sendJson(res, 403, { error: 'Only the aviationweather.gov METAR API is proxied' })
      return
    }
    try {
      const reply = await fetchCapped(options.fetch, target, { Accept: 'application/json' }, METAR_LIMITS)
      // Whatever type upstream claims, the browser is told JSON and not to sniff, so the reply never runs as a page.
      res.setHeader('X-Content-Type-Options', 'nosniff')
      sendBytes(res, reply.status, 'application/json; charset=utf-8', reply.body)
    } catch {
      logger.warn('[dev-api] the METAR API gave no usable reply')
      sendJson(res, 502, { error: 'The METAR API gave no usable reply' })
    }
  }

  async function forwardIonEndpoint(res: ServerResponse, assetId: string, query: URLSearchParams): Promise<void> {
    const settings = effectiveSettings(pageChanges)
    if (settings.status === 'unreadable') {
      logger.warn('[dev-api] the dev settings file could not be read')
      sendJson(res, 500, SETTINGS_UNREADABLE)
      return
    }
    const token = settings.token
    if (!token) {
      sendJson(res, 401, { error: 'Neither TC3D_ION_TOKEN nor the dev settings file holds a Cesium ion token' })
      return
    }
    const target = new URL(`${ION_SERVER}/v1/assets/${assetId}/endpoint`)
    for (const [key, value] of query) {
      if (key !== 'access_token') target.searchParams.append(key, value)
    }
    let reply: Awaited<ReturnType<typeof fetchCapped>>
    try {
      reply = await fetchCapped(options.fetch, target, { Accept: 'application/json', Authorization: `Bearer ${token}` }, ION_LIMITS)
    } catch {
      logger.warn('[dev-api] Cesium ion gave no usable reply to an asset endpoint call')
      sendJson(res, 502, { error: 'Cesium ion gave no usable reply' })
      return
    }
    if (reply.body.includes(token)) {
      logger.warn('[dev-api] Cesium ion echoed the token back; the reply was withheld')
      sendJson(res, 502, { error: 'Cesium ion gave no usable reply' })
      return
    }
    sendBytes(res, reply.status, reply.contentType, reply.body)
  }

  async function serveRead(req: IncomingMessage, res: ServerResponse, path: string, query: URLSearchParams) {
    for (const [prefix, subfolder] of MOD_FILE_ROUTES) {
      if (path.startsWith(prefix)) return serveModFile(res, subfolder, path.slice(prefix.length))
    }
    if (path.startsWith(MSFS_ROUTE)) return serveMsfs(res, path.slice(MSFS_ROUTE.length))
    if (path.startsWith(WATER_ROUTE)) return serveWater(res, path.slice(WATER_ROUTE.length))
    const ionEndpoint = ION_ENDPOINT_ROUTE.exec(path)
    if (ionEndpoint) {
      if (!isSameOriginCall(req)) return sendJson(res, 403, { error: 'Only the page itself may call Cesium ion' })
      return forwardIonEndpoint(res, ionEndpoint[1], query)
    }
    switch (path) {
      case '/api/global-settings':
        if (!isSameOriginCall(req)) return sendJson(res, 403, { error: 'Only the page itself may read the settings' })
        return serveSettings(res, effectiveSettings(pageChanges))
      case '/api/dev-health':
        return serveHealth(res)
      case '/api/mods/discover':
        return sendJson(res, 200, discoverMods(options.modsRoot, options.sceneryRoot, (message) => logger.warn(message)))
      case '/api/tower-positions':
        return sendJson(res, 200, readTowerPositions(options.bundledTowerPositionsDir, options.modsRoot))
      case '/api/tower-position-overrides':
        return sendJson(res, 200, towerPositionOverrides(options.modsRoot))
      case '/api/airport-surfaces':
        return serveAirportSurfaces(res)
      case '/api/aerodromes':
        return serveAerodromes(res)
      case '/api/proxy':
        return proxyMetar(res, query)
      default:
        return sendJson(res, 404, { error: 'No such dev API route' })
    }
  }

  async function route(req: IncomingMessage, res: ServerResponse, path: string, query: URLSearchParams) {
    const method = req.method ?? 'GET'
    const isSettingsWrite = path === '/api/global-settings' && method === 'PATCH'
    if (isSettingsWrite && isSameOriginCall(req)) return takeChanges(req, res)
    if (path === '/api/log' && method === 'POST') return drainAndAccept(req, res)
    if (method !== 'GET') {
      await discardBody(req)
      if (isSettingsWrite) {
        return sendJson(res, 403, { error: 'Only the page itself may write the settings' })
      }
      return sendJson(res, 405, { error: 'The dev API does not take this method here' })
    }
    return serveRead(req, res, path, query)
  }

  return async (req, res, next) => {
    const target = req.url ?? '/'
    const queryStart = target.indexOf('?')
    const path = queryStart === -1 ? target : target.slice(0, queryStart)
    const rawQuery = queryStart === -1 ? '' : target.slice(queryStart + 1)
    if (path !== '/api' && !path.startsWith('/api/')) {
      next()
      return
    }
    try {
      const refusal = requestRefusal(req)
      if (refusal) {
        if (req.method !== 'GET') await discardBody(req)
        sendJson(res, 403, { error: refusal })
        return
      }
      await route(req, res, path, new URLSearchParams(rawQuery))
    } catch {
      failRequest(res, logger)
    }
  }
}

/**
 * Ends a request whose handling failed: a fixed log line and a fixed 500 (or a dropped connection
 * once the reply has started). The error may quote settings or upstream text, so none of it is used.
 */
function failRequest(res: ServerResponse, logger: DevApiLogger): void {
  logger.error('[dev-api] a request failed')
  if (res.headersSent) res.destroy()
  else sendJson(res, 500, { error: 'The dev API failed to answer' })
}

/** A path made comparable: absolute, through links when it exists, lower-case on Windows. */
function comparablePath(path: string): string {
  let real = resolve(path)
  try {
    real = realpathSync.native(real)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  return process.platform === 'win32' ? real.toLowerCase() : real
}

/** Whether a path is, or lies inside, any of `servedFolders`, where Vite would serve it raw through `/@fs/`. */
export function isInServedFolder(path: string, servedFolders: readonly string[]): boolean {
  const compared = comparablePath(path)
  return servedFolders.some((folder) => {
    const served = comparablePath(folder)
    return compared === served || compared.startsWith(join(served, sep))
  })
}

/**
 * Refuses a settings file Vite would serve raw through `/@fs/`: one inside any of `servedFolders`
 * (`server.fs.allow` and the project root).
 *
 * Raises:
 *     Error: The settings file lies inside a served folder; the message names the variable to change,
 *     never the file's contents.
 */
export function assertSettingsOutsideServedFolders(settingsFile: string, servedFolders: readonly string[]): void {
  if (!isInServedFolder(settingsFile, servedFolders)) return
  throw new Error(
    '[dev-api] the settings file lies inside a folder the dev server serves (server.fs.allow or the project root), ' +
      'where /@fs/ would hand it to any page; set TC3D_SETTINGS_FILE to a file outside the repository',
  )
}

/**
 * An HTTP `upgrade` listener closing WebSocket upgrades under `/api/` at once (the observations and
 * presence sockets the desktop server has), so a page served by the dev API sees no host. Other
 * upgrades, such as Vite's HMR socket, are left to their own listeners.
 */
export function refuseApiWebSocket(req: IncomingMessage, socket: Duplex): void {
  const path = (req.url ?? '').split('?')[0]
  if (path === '/api' || path.startsWith('/api/')) socket.destroy()
}

/**
 * The dev API's options from the environment: `TC3D_SETTINGS_FILE`, `TC3D_MODS_DIR` and
 * `TC3D_SCENERY_DIR` when set, else the desktop dev build's settings file and mods folder and the
 * serving tree's `scenery/`; `TC3D_ION_TOKEN` (trimmed; empty or unset as null) as the ion token;
 * `TC3D_MSFS_DIR` and `TC3D_WATER_DIR` (each trimmed; empty or unset as null) as the folders of
 * converted models and of cut water files; and the bundled resources in `repoRoot`.
 */
export function devApiOptionsFromEnv(repoRoot: string, logger: DevApiLogger): DevApiOptions {
  const trimmedIonToken = (process.env.TC3D_ION_TOKEN ?? '').trim()
  const trimmedMsfsDir = (process.env.TC3D_MSFS_DIR ?? '').trim()
  const trimmedWaterDir = (process.env.TC3D_WATER_DIR ?? '').trim()
  return {
    settingsFile: devSettingsFile(process.env, process.platform),
    ionToken: trimmedIonToken === '' ? null : trimmedIonToken,
    modsRoot: devModsRoot(process.env, repoRoot),
    sceneryRoot: devSceneryRoot(process.env, repoRoot),
    msfsRoot: trimmedMsfsDir === '' ? null : trimmedMsfsDir,
    waterDir: trimmedWaterDir === '' ? null : trimmedWaterDir,
    bundledTowerPositionsDir: join(repoRoot, 'src-tauri', 'resources', 'tower-positions'),
    airportSurfacesFile: join(repoRoot, 'src-tauri', 'resources', 'airport-surfaces.json.gz'),
    aerodromesFile: join(repoRoot, 'src-tauri', 'resources', 'aerodromes.json.gz'),
    fetch: globalThis.fetch,
    logger,
  }
}

/**
 * The Vite plugin serving the dev API, on only for `vite` (serve, never preview) in `DEV_API_MODE`.
 * `resolveOptions` runs when the server starts, never when the config loads, so loading the config
 * reads no settings. The server refuses to start when the settings file lies in a folder it serves.
 */
export function devApiPlugin(resolveOptions: (logger: DevApiLogger) => DevApiOptions): Plugin {
  return {
    name: DEV_API_PLUGIN_NAME,
    apply: (_config, env) => env.command === 'serve' && env.mode === DEV_API_MODE && !env.isPreview,
    configureServer(server) {
      const { logger } = server.config
      const options = resolveOptions(logger)
      assertSettingsOutsideServedFolders(options.settingsFile, [...server.config.server.fs.allow, server.config.root])
      const handler = createDevApiHandler(options)
      server.middlewares.use((req, res, next) => {
        handler(req, res, next).catch(() => failRequest(res, logger))
      })
      server.httpServer?.on('upgrade', refuseApiWebSocket)
      const found = (root: string | null) => (realFolder(root) ? 'found' : 'missing')
      logger.info(
        `[dev-api] serving /api/* to loopback clients; mods root: ${found(options.modsRoot)}; scenery root: ${found(options.sceneryRoot)}`,
      )
    },
  }
}
