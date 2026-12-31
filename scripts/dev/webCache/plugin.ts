import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import { isSameOriginCall, requestRefusal, sendJson } from '../devApi.ts'
import type { DevApiHandler, DevApiLogger } from '../devApi.ts'
import { isListed, WEB_CACHE_PREFIX, webCachePageConfig, webCacheSettingsFromEnv } from './config.ts'
import type { WebCacheSettings } from './config.ts'
import { judgeCacheFolder } from './folder.ts'
import { rawFetch } from './rawFetch.ts'
import { formatWebCacheLine } from './report.ts'
import type { WebCacheCounts } from './report.ts'
import { createSharedClient, createSharedStore } from './shared/client.ts'
import { createFolderStore, errorCode, NO_STORE } from './store.ts'
import type { WebCacheStore } from './store.ts'
import { createWebCache } from './webCache.ts'
import type { WebCache, WebCacheAnswer } from './webCache.ts'
import type { StartTimer } from './upstream.ts'

export const WEB_CACHE_PLUGIN_NAME = 'tc3d-web-cache'

/** The route that answers with the run's counts, by host. */
const COUNTS_PATH = WEB_CACHE_PREFIX.slice(0, -1)

/** The listed address a request path asks for, or null when it is none. */
function targetOf(path: string): URL | null {
  const address = `https://${path.slice(WEB_CACHE_PREFIX.length)}`
  if (!URL.canParse(address)) return null
  const target = new URL(address)
  return isListed(target) ? target : null
}

function sendAnswer(res: ServerResponse, { status, headers, body }: WebCacheAnswer): void {
  res.statusCode = status
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value)
  // The one copy is the cache's; the browser asks again. A kept reply never runs as a page of this server.
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.end(status === 204 || status === 304 ? undefined : body)
}

/** Why a request to the web cache is refused, with the status to refuse it with, or null. */
function refusalOf(req: IncomingMessage, isCounts: boolean): [status: number, reason: string] | null {
  const refusal = requestRefusal(req)
  if (refusal) return [403, refusal]
  if ((req.method ?? 'GET') !== 'GET') return [405, 'The web cache only answers GET']
  if (!isCounts && !isSameOriginCall(req)) return [403, 'Only the page itself may use the web cache']
  return null
}

/**
 * Answers `/api/web-cache/<host><path>?<query>` with what `https://<host><path>?<query>` holds, for listed addresses,
 * and `/api/web-cache` with the counts of the run; every other path goes to `next`. No refusal or error names an address.
 */
export function createWebCacheHandler(cache: WebCache, counts: () => WebCacheCounts): DevApiHandler {
  return async (req, res, next) => {
    const address = req.url ?? '/'
    const isCounts = address === COUNTS_PATH
    if (!isCounts && !address.startsWith(WEB_CACHE_PREFIX)) {
      next()
      return
    }
    const refusal = refusalOf(req, isCounts)
    if (refusal) {
      req.resume()
      sendJson(res, refusal[0], { error: refusal[1] })
      return
    }
    if (isCounts) {
      sendJson(res, 200, counts())
      return
    }
    const target = targetOf(address)
    if (!target) {
      sendJson(res, 403, { error: 'The web cache does not serve this address' })
      return
    }
    try {
      sendAnswer(res, await cache.answer(target, req.headers))
    } catch {
      // The error may quote the address and with it a credential; the run's counts say that a request failed.
      if (res.headersSent) res.destroy()
      else sendJson(res, 502, { error: 'The address gave no usable reply' })
    }
  }
}

/** Passes on the first warning of a run only. */
export function warnOnce(logger: Pick<DevApiLogger, 'warn'>): (message: string) => void {
  let isSaid = false
  return (message) => {
    if (!isSaid) logger.warn(`[web-cache] ${message}`)
    isSaid = true
  }
}

function startLine({ isDirSet, maxBytes }: WebCacheSettings, usedBytes: number | null): string {
  const used = usedBytes === null ? 'size unknown' : `${(usedBytes / 2 ** 30).toFixed(2)} GB used`
  return `[web-cache] on; folder: ${isDirSet ? 'set' : 'default'}; limit: ${maxBytes / 2 ** 30} GB; ${used}`
}

const startTimer: StartTimer = (ms, end) => {
  const timer = setTimeout(end, ms)
  return () => clearTimeout(timer)
}

/** Opens the cache's folder; what is said about it comes once the folder has been measured. */
function openStore(settings: WebCacheSettings, logger: DevApiLogger, warn: (message: string) => void): WebCacheStore {
  const note = warnOnce({ warn: (message) => logger.info(message) })
  const store = createFolderStore({ dir: settings.dir, maxBytes: settings.maxBytes, now: Date.now, warn, note })
  store.start().then(
    (usedBytes) => logger.info(startLine(settings, usedBytes)),
    (error: unknown) => {
      logger.info(startLine(settings, null))
      warn(`could not look through the folder (${errorCode(error)}); see TC3D_WEB_CACHE_DIR`)
    },
  )
  return store
}

/**
 * The Vite plugin that gives every page of a development server the web cache: `__WEB_CACHE__` in the page, and the route
 * its shim sends listed addresses to. A build gets null there, but for the one a film is made from. The server refuses to
 * start when the cache's folder lies in a folder it serves, and runs without one when the folder cannot be reached.
 */
export function webCachePlugin(env: NodeJS.ProcessEnv): Plugin {
  return {
    name: WEB_CACHE_PLUGIN_NAME,
    config: (_config, configEnv) => ({ define: { __WEB_CACHE__: JSON.stringify(webCachePageConfig(env, configEnv)) } }),
    configureServer(server) {
      const { logger } = server.config
      const settings = webCacheSettingsFromEnv(env)
      if (!settings) {
        logger.info('[web-cache] off (TC3D_WEB_CACHE=off)')
        return
      }
      const folder = judgeCacheFolder(settings.dir, [...server.config.server.fs.allow, server.config.root])
      if (folder === 'served') {
        throw new Error(
          '[web-cache] the cache folder lies inside a folder the dev server serves (server.fs.allow or the project root); ' +
            'set TC3D_WEB_CACHE_DIR to a folder outside the repository',
        )
      }
      const warn = warnOnce(logger)
      if (folder === 'unreachable') warn('the cache folder cannot be reached, so nothing is kept in this run; see TC3D_WEB_CACHE_DIR')
      const own = folder === 'usable' ? openStore(settings, logger, warn) : NO_STORE
      const say = (line: string): void => logger.warn(`[web-cache] ${line}`)
      const client = settings.shared && createSharedClient({ ...settings.shared, now: Date.now, startTimer, say })
      const store = client ? createSharedStore(own, client, warn) : own
      const cache = createWebCache({ store, fetch: rawFetch, startTimer, now: Date.now, warn })
      const counts = (): WebCacheCounts => ({ hosts: cache.tallies(), shared: client?.counts() ?? null })
      server.middlewares.use(createWebCacheHandler(cache, counts))
      server.httpServer?.once('close', () => {
        client?.stop()
        logger.info(formatWebCacheLine(counts()))
      })
    },
  }
}
