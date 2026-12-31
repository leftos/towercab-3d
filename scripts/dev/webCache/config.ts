import { isIPv4 } from 'node:net'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

/** What a page may load through the web cache: a host, and what the path on it has to begin with. */
export interface WebCacheRoute {
  host: string
  path: string
}

/** What a page's shim gets of the web cache (`__WEB_CACHE__`). */
export interface WebCachePageConfig {
  prefix: string
  routes: readonly WebCacheRoute[]
}

/** Where the dev server answers for the web cache; an address follows without its `https://`. */
export const WEB_CACHE_PREFIX = '/api/web-cache/'

/**
 * The addresses that go through the web cache. An address left out here is never sent to the cache's route and is
 * refused there: the ion endpoint call and the rest of api.cesium.com, Google's createSession and viewport, Bing's
 * metadata, VATSIM and METAR are left out on purpose, whatever their headers allow.
 */
export const WEB_CACHE_ROUTES: readonly WebCacheRoute[] = [
  { host: 'assets.ion.cesium.com', path: '/' },
  { host: 'ecn.t0.tiles.virtualearth.net', path: '/tiles/' },
  { host: 'ecn.t1.tiles.virtualearth.net', path: '/tiles/' },
  { host: 'ecn.t2.tiles.virtualearth.net', path: '/tiles/' },
  { host: 'ecn.t3.tiles.virtualearth.net', path: '/tiles/' },
  { host: 'tile.googleapis.com', path: '/v1/2dtiles/' },
  { host: 'raw.githubusercontent.com', path: '/' },
  { host: 'davidmegginson.github.io', path: '/' },
]

/** Whether an address is https, on its standard port, without a user name, and on the list. */
export function isListed(url: URL): boolean {
  if (url.protocol !== 'https:' || url.port !== '' || url.username !== '' || url.password !== '') return false
  return WEB_CACHE_ROUTES.some(({ host, path }) => url.hostname === host && url.pathname.startsWith(path))
}

/** Where the service that shares one cache between machines answers. */
export interface SharedAddress {
  host: string
  port: number
}

export interface WebCacheSettings {
  dir: string
  /** Whether `TC3D_WEB_CACHE_DIR` names the folder */
  isDirSet: boolean
  maxBytes: number
  /** Null without a `TC3D_WEB_CACHE_URL` */
  shared: SharedAddress | null
}

const DEFAULT_MAX_GB = 20
const GB = 2 ** 30
const FOLDER_NAME = 'tc3d-web-cache'

function defaultDir(env: NodeJS.ProcessEnv, platform: NodeJS.Platform, home: string): string {
  if (platform === 'win32') return join(env.LOCALAPPDATA?.trim() || join(home, 'AppData', 'Local'), FOLDER_NAME)
  if (platform === 'darwin') return join(home, 'Library', 'Caches', FOLDER_NAME)
  return join(home, '.cache', FOLDER_NAME)
}

function isOff(env: NodeJS.ProcessEnv): boolean {
  return env.TC3D_WEB_CACHE?.trim().toLowerCase() === 'off'
}

/**
 * Whether an address is in the range Tailscale gives out (100.64.0.0/10). Internet providers use the range inside their own
 * networks too, so without Tailscale another machine might answer; the service's marker tells it from this one.
 */
function isTailnetAddress(host: string): boolean {
  const [first, second] = host.split('.').map(Number)
  return isIPv4(host) && first === 100 && second >= 64 && second <= 127
}

function sharedAddress(given: string | undefined): SharedAddress | null {
  const url = given?.trim()
  if (!url) return null
  const [, host = '', digits = ''] = /^http:\/\/([\d.]+):(\d{1,5})\/?$/.exec(url) ?? []
  const port = Number(digits)
  if (isTailnetAddress(host) && port > 0 && port <= 65535) return { host, port }
  throw new Error('[web-cache] TC3D_WEB_CACHE_URL has to be http://<tailnet address>:<port>, with an address of 100.64.0.0/10')
}

/**
 * The web cache's settings from `TC3D_WEB_CACHE_DIR`, `TC3D_WEB_CACHE_MAX_GB` and `TC3D_WEB_CACHE_URL`, or null with
 * `TC3D_WEB_CACHE=off`.
 *
 * Raises:
 *     Error: `TC3D_WEB_CACHE_MAX_GB` is not a number above 0, or `TC3D_WEB_CACHE_URL` names no address of the tailnet.
 */
export function webCacheSettingsFromEnv(
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform = process.platform,
  home: string = homedir(),
): WebCacheSettings | null {
  if (isOff(env)) return null
  const givenDir = env.TC3D_WEB_CACHE_DIR?.trim()
  const givenMax = env.TC3D_WEB_CACHE_MAX_GB?.trim()
  const maxGb = givenMax ? Number(givenMax) : DEFAULT_MAX_GB
  if (!Number.isFinite(maxGb) || maxGb <= 0) throw new Error('[web-cache] TC3D_WEB_CACHE_MAX_GB has to be a number above 0')
  return {
    dir: givenDir ? resolve(givenDir) : defaultDir(env, platform, home),
    isDirSet: Boolean(givenDir),
    maxBytes: maxGb * GB,
    shared: sharedAddress(env.TC3D_WEB_CACHE_URL),
  }
}

/** Set to 1 for a build with the dev tools whose page goes through the web cache of the server that serves it. */
export const WEB_CACHE_PAGE_VARIABLE = 'TC3D_WEB_CACHE_PAGE'

/**
 * What `__WEB_CACHE__` is in a page: the shim's configuration in a page of a development server and in a film's build,
 * null in every other build and with the cache off.
 */
export function webCachePageConfig(
  env: NodeJS.ProcessEnv,
  { command, isPreview }: { command: 'serve' | 'build'; isPreview?: boolean },
): WebCachePageConfig | null {
  const isFilmBuild = env.TC3D_DEV_TOOLS === '1' && env[WEB_CACHE_PAGE_VARIABLE] === '1'
  const hasRoute = command === 'serve' ? !isPreview : isFilmBuild
  return hasRoute && !isOff(env) ? { prefix: WEB_CACHE_PREFIX, routes: WEB_CACHE_ROUTES } : null
}
