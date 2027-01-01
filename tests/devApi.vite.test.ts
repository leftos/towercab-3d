import fs, { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer as createHttpServer, request, type Server } from 'node:http'
import { syncBuiltinESMExports } from 'node:module'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { build, createLogger, createServer, type InlineConfig, type Plugin, resolveConfig, type ViteDevServer } from 'vite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEV_API_MODE,
  DEV_API_PLUGIN_NAME,
  devApiOptionsFromEnv,
  devApiPlugin,
  type DevApiLogger,
  type DevApiOptions,
} from '../scripts/dev/devApi'
import { ION_PLACEHOLDER } from '../scripts/dev/settingsView'
import { WEB_CACHE_PLUGIN_NAME, webCachePlugin } from '../scripts/dev/webCache/plugin'

const REPO = resolve(__dirname, '..')
const CONFIG_FILE = join(REPO, 'vite.config.ts')
const CLIENT_ION_BRANCH = join(REPO, 'src/renderer/utils/devIonServer.ts')
const SETTINGS = { cesiumIonToken: 'SECRET-ion', imagery: { provider: 'cesium', googleMapsApiKey: 'SECRET-google' } }

let dir: string
let settingsFile: string
let vite: ViteDevServer | undefined
let http: Server | undefined
const savedEnv = { ...process.env }

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tc3d-devapi-vite-'))
  settingsFile = join(dir, 'global-settings.json')
  writeFileSync(settingsFile, JSON.stringify(SETTINGS))
})

afterEach(async () => {
  await new Promise((done) => (http ? http.close(done) : done(undefined)))
  await vite?.close()
  http = undefined
  vite = undefined
  process.env = { ...savedEnv }
  rmSync(dir, { recursive: true, force: true })
})

/** A middleware-mode Vite server carrying only the dev API plugin, with Vite's own Host check off. */
async function startVite(
  logger = createLogger('silent'),
  optionsFor?: (viteLogger: DevApiLogger) => DevApiOptions,
): Promise<number> {
  // The settings file sits beside the served root, never inside it (the plugin refuses that at start).
  const root = join(dir, 'root')
  mkdirSync(root)
  vite = await createServer({
    configFile: false,
    root,
    mode: DEV_API_MODE,
    logLevel: 'silent',
    customLogger: logger,
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, allowedHosts: true, ws: false, fs: { allow: [root] } },
    plugins: [
      devApiPlugin(
        optionsFor ??
          ((viteLogger) => ({
            settingsFile,
            ionToken: null,
            modsRoot: null,
            sceneryRoot: null,
            msfsRoot: null,
            bundledTowerPositionsDir: join(dir, 'none'),
            airportSurfacesFile: join(dir, 'none.gz'),
            aerodromesFile: join(dir, 'none.gz'),
            fetch: vi.fn<typeof fetch>(),
            logger: viteLogger,
          })),
      ),
    ],
  })
  const server = createHttpServer(vite.middlewares)
  http = server
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  return (server.address() as AddressInfo).port
}

function get(port: number, path: string, headers: Record<string, string>): Promise<{ status: number; body: string }> {
  return send(port, path, { headers })
}

function send(
  port: number,
  path: string,
  { method = 'GET', headers, body: sent }: { method?: string; headers: Record<string, string>; body?: string },
): Promise<{ status: number; body: string }> {
  return new Promise((done, fail) => {
    const req = request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', (chunk: string) => {
        body += chunk
      })
      res.on('end', () => done({ status: res.statusCode ?? 0, body }))
    })
    req.on('error', fail)
    req.end(sent)
  })
}

/** Vite drops a null of the inline config when it merges a config file, so the watcher is turned off once resolved. */
const watchOff: Plugin = {
  name: 'tc3d-test-watch-off',
  configResolved(config) {
    config.server.watch = null
  },
}

/** What starting a dev server from the config given comes to: its error, or what the web cache's counts route answers. */
async function startOutcome(inline: InlineConfig): Promise<string> {
  let server: ViteDevServer
  try {
    server = await createServer({
      logLevel: 'silent',
      optimizeDeps: { noDiscovery: true, include: [] },
      server: { middlewareMode: true, ws: false, watch: null },
      ...inline,
    })
  } catch (error) {
    return String(error)
  }
  const listener = createHttpServer(server.middlewares)
  await new Promise<void>((done) => listener.listen(0, '127.0.0.1', done))
  const { port } = listener.address() as AddressInfo
  const { status } = await get(port, '/api/web-cache', { host: `localhost:${port}` })
  await new Promise((done) => listener.close(done))
  await server.close()
  return `counts ${status}`
}

function pluginNames(config: { plugins: readonly { name: string }[] }): string[] {
  return config.plugins.map((plugin) => plugin.name)
}

describe('devApi', () => {
  it('refusesForeignHostOriginAndNavigation', async () => {
    const port = await startVite()
    const own = `localhost:${port}`
    const sameOrigin = { 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors' }
    const cases: [string, string, Record<string, string>, number][] = [
      ['own host', '/api/dev-health', { host: own }, 200],
      ['127.0.0.1 host', '/api/dev-health', { host: `127.0.0.1:${port}` }, 200],
      ['[::1] host', '/api/dev-health', { host: `[::1]:${port}` }, 200],
      ['own origin', '/api/dev-health', { host: own, origin: `http://${own}` }, 200],
      ['rebound name', '/api/dev-health', { host: `evil.example:${port}` }, 403],
      ['LAN literal', '/api/dev-health', { host: `192.168.1.20:${port}` }, 403],
      ['other port', '/api/dev-health', { host: 'localhost:5173' }, 403],
      ['no port', '/api/dev-health', { host: 'localhost' }, 403],
      ['other localhost origin', '/api/dev-health', { host: own, origin: 'http://localhost:3000' }, 403],
      ['foreign origin', '/api/dev-health', { host: own, origin: 'https://evil.example' }, 403],
      ['null origin', '/api/dev-health', { host: own, origin: 'null' }, 403],
      ['settings, same origin', '/api/global-settings', { host: own, ...sameOrigin }, 200],
      ['settings, no fetch metadata', '/api/global-settings', { host: own }, 403],
      ['settings, cross-site', '/api/global-settings', { host: own, 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'cors' }, 403],
      ['settings, same-site', '/api/global-settings', { host: own, 'sec-fetch-site': 'same-site', 'sec-fetch-mode': 'cors' }, 403],
      ['settings, navigation', '/api/global-settings', { host: own, 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'navigate' }, 403],
      ['settings, foreign host', '/api/global-settings', { host: `evil.example:${port}`, ...sameOrigin }, 403],
    ]
    for (const [name, path, headers, status] of cases) {
      const reply = await get(port, path, headers)
      expect({ name, status: reply.status }).toEqual({ name, status })
      if (status !== 200) expect(reply.body).not.toMatch(/SECRET-|placeholder/)
    }
  })

  it('mergesAPagesChangesThroughVite', async () => {
    const port = await startVite()
    const headers = { host: `localhost:${port}`, 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors' }
    const body = JSON.stringify({ display: { leaderDistance: 4 } })
    expect((await send(port, '/api/global-settings', { method: 'PATCH', headers, body })).status).toBe(200)
    expect(JSON.parse((await get(port, '/api/global-settings', headers)).body)).toMatchObject({ display: { leaderDistance: 4 } })
  })

  it('corruptSettingsNeverReachViteLoggerOrHmr', async () => {
    const logger = createLogger('silent')
    const logged = [vi.spyOn(logger, 'info'), vi.spyOn(logger, 'warn'), vi.spyOn(logger, 'error'), vi.spyOn(logger, 'warnOnce')]
    const port = await startVite(logger)
    const sends = [vi.spyOn(vite!.environments.client.hot, 'send'), vi.spyOn(vite!.ws, 'send')]
    writeFileSync(settingsFile, '{"cesiumIonToken":"SECRET-ion","imagery":')
    const reply = await get(port, '/api/global-settings', {
      host: `localhost:${port}`,
      'sec-fetch-site': 'same-origin',
      'sec-fetch-mode': 'cors',
    })
    expect(reply.status).toBe(500)
    expect(reply.body).not.toMatch(/SECRET-|Unexpected|JSON|tc3d-devapi/)
    for (const spy of sends) expect(spy).not.toHaveBeenCalled()
    expect(JSON.stringify(logged.map((spy) => spy.mock.calls))).not.toMatch(/SECRET-|Unexpected/)
  })

  it('envIonTokenNeverReachesAReplyOrTheLog', async () => {
    const logger = createLogger('silent')
    const logged = [vi.spyOn(logger, 'info'), vi.spyOn(logger, 'warn'), vi.spyOn(logger, 'error'), vi.spyOn(logger, 'warnOnce')]
    process.env.TC3D_ION_TOKEN = 'SECRET-env'
    process.env.TC3D_SETTINGS_FILE = join(dir, 'absent', 'global-settings.json')
    process.env.TC3D_MODS_DIR = dir
    rmSync(settingsFile)
    const replies = [
      new Response('{"type":"TERRAIN"}', { status: 200, headers: { 'content-type': 'application/json' } }),
      new Response('{"message":"token SECRET-env is invalid"}', { status: 400, headers: { 'content-type': 'application/json' } }),
    ]
    const upstream = vi.fn<typeof fetch>(async () => replies.shift() ?? new Response('{}'))
    const port = await startVite(logger, (viteLogger) => ({ ...devApiOptionsFromEnv(REPO, viteLogger), fetch: upstream }))
    const sends = [vi.spyOn(vite!.environments.client.hot, 'send'), vi.spyOn(vite!.ws, 'send')]
    const own = `localhost:${port}`
    const sameOrigin = { host: own, 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors' }

    const health = await get(port, '/api/dev-health', { host: own })
    expect(JSON.parse(health.body)).toEqual({ settings: 'missing', ionToken: true, modsRoot: 'found', sceneryRoot: 'found' })
    const settings = await get(port, '/api/global-settings', sameOrigin)
    expect(settings.status).toBe(200)
    expect(JSON.parse(settings.body)).toEqual({ cesiumIonToken: ION_PLACEHOLDER })
    const forwarded = await get(port, '/api/ion/v1/assets/1/endpoint', sameOrigin)
    expect(forwarded.status).toBe(200)
    expect(JSON.parse(forwarded.body)).toEqual({ type: 'TERRAIN' })
    const [, init] = upstream.mock.calls[0]
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer SECRET-env')
    const echoed = await get(port, '/api/ion/v1/assets/1/endpoint', sameOrigin)
    expect(echoed.status).toBe(502)

    const seen = [
      health.body,
      settings.body,
      forwarded.body,
      echoed.body,
      JSON.stringify(logged.map((spy) => spy.mock.calls)),
      JSON.stringify(sends.map((spy) => spy.mock.calls)),
    ]
    for (const text of seen) expect(text).not.toContain('SECRET-')
    for (const spy of sends) expect(spy).not.toHaveBeenCalled()
  })

  it('configLoadReadsNoSettings', async () => {
    process.env.TC3D_SETTINGS_FILE = settingsFile
    process.env.TC3D_MODS_DIR = dir
    // The bundled config imports `node:fs` as an ES module, so the spies are pushed into its bindings.
    const syncRead = vi.spyOn(fs, 'readFileSync')
    const asyncRead = vi.spyOn(fs.promises, 'readFile')
    syncBuiltinESMExports()
    let readPaths: string[]
    let config: Awaited<ReturnType<typeof resolveConfig>>
    try {
      config = await resolveConfig({ configFile: CONFIG_FILE, mode: DEV_API_MODE, logLevel: 'silent' }, 'serve')
    } finally {
      readPaths = [...syncRead.mock.calls, ...asyncRead.mock.calls].map(([path]) => String(path))
      syncRead.mockRestore()
      asyncRead.mockRestore()
      syncBuiltinESMExports()
    }
    expect(readPaths.length).toBeGreaterThan(0)
    expect(readPaths.filter((path) => resolve(path).toLowerCase() === settingsFile.toLowerCase())).toEqual([])
    expect(pluginNames(config)).toContain(DEV_API_PLUGIN_NAME)
    const seen = new WeakSet<object>()
    const text = JSON.stringify(config, (_key, value: unknown) => {
      if (typeof value === 'object' && value !== null) {
        if (seen.has(value)) return undefined
        seen.add(value)
      }
      return typeof value === 'function' ? undefined : value
    })
    expect(text).not.toMatch(/SECRET-/)
    expect(JSON.stringify(config.define)).not.toMatch(/SECRET-|cesiumIonToken/)
    expect(Object.keys(config.env).filter((key) => /ION|TOKEN|SECRET/i.test(key))).toEqual([])
  })

  it('settingsFileInsideServedFoldersRefusedAtStart', async () => {
    process.env.TC3D_MODS_DIR = dir
    const startHeadless = () =>
      createServer({
        configFile: CONFIG_FILE,
        mode: DEV_API_MODE,
        logLevel: 'silent',
        optimizeDeps: { noDiscovery: true, include: [] },
        server: { middlewareMode: true, ws: false, watch: null },
        plugins: [watchOff],
      })
    mkdirSync(join(REPO, '.tmp'), { recursive: true })
    const inTree = mkdtempSync(join(REPO, '.tmp', 'tc3d-devapi-served-'))
    try {
      const inside = join(inTree, 'global-settings.json')
      writeFileSync(inside, JSON.stringify(SETTINGS))
      process.env.TC3D_SETTINGS_FILE = inside
      const failure = await startHeadless().then(
        (server) => {
          vite = server
          return 'started'
        },
        (error: unknown) => String(error),
      )
      expect(failure).toMatch(/TC3D_SETTINGS_FILE/)
      expect(failure).not.toMatch(/SECRET-/)
      await vite?.close()
      vite = undefined
    } finally {
      rmSync(inTree, { recursive: true, force: true })
    }

    process.env.TC3D_SETTINGS_FILE = settingsFile
    vite = await startHeadless()
    expect(pluginNames(vite.config)).toContain(DEV_API_PLUGIN_NAME)
  })

  const filmConfig = join(REPO, 'scripts/dev/film/filmServe.config.ts')
  const cases: [string, string, string, string | undefined, number][] = [
    ['vite dev', CONFIG_FILE, 'development', undefined, 200],
    ['headless', CONFIG_FILE, DEV_API_MODE, undefined, 200],
    ['film', filmConfig, DEV_API_MODE, undefined, 200],
    ['headless, cache off', CONFIG_FILE, DEV_API_MODE, 'off', 404],
  ]
  it.each(cases)('webCacheRouteIsOnForViteDevAndHeadless: %s', async (name, configFile, mode, isOff, status) => {
    process.env.TC3D_SETTINGS_FILE = settingsFile
    process.env.TC3D_MODS_DIR = dir
    process.env.TC3D_WEB_CACHE_DIR = join(dir, 'web-cache')
    if (isOff) process.env.TC3D_WEB_CACHE = isOff
    const server = await createServer({
      configFile,
      mode,
      logLevel: 'silent',
      optimizeDeps: { noDiscovery: true, include: [] },
      server: { middlewareMode: true, ws: false, watch: null },
      plugins: [watchOff],
    })
    const listener = createHttpServer(server.middlewares)
    await new Promise<void>((done) => listener.listen(0, '127.0.0.1', done))
    const { port } = listener.address() as AddressInfo
    const reply = await get(port, '/api/web-cache', { host: `localhost:${port}` })
    await new Promise((done) => listener.close(done))
    await server.close()
    expect(pluginNames(server.config)).toContain(WEB_CACHE_PLUGIN_NAME)
    expect({ name, status: reply.status }).toEqual({ name, status })
    if (status === 200) expect(JSON.parse(reply.body)).toEqual({ hosts: [], shared: null })
  })

  it('repositoryServerWatchesNoFile', async () => {
    process.env.TC3D_SETTINGS_FILE = settingsFile
    process.env.TC3D_WEB_CACHE_DIR = join(dir, 'web-cache')
    vite = await createServer({
      configFile: CONFIG_FILE,
      logLevel: 'silent',
      optimizeDeps: { noDiscovery: true, include: [] },
      server: { middlewareMode: true, ws: false, watch: null },
      plugins: [watchOff],
    })
    expect(vite.config.server.watch).toBeNull()
  })

  it('webCacheFolderInsideServedFoldersRefusedAtStart', async () => {
    process.env.TC3D_SETTINGS_FILE = settingsFile
    mkdirSync(join(REPO, '.tmp'), { recursive: true })
    const link = join(dir, 'link')
    symlinkSync(join(REPO, '.tmp'), link, 'junction')
    const dangling = join(dir, 'dangling')
    symlinkSync(join(REPO, '.tmp', 'no-such-folder'), dangling, 'junction')
    const inside = [join(REPO, '.tmp', 'web-cache'), join(link, 'new', 'web-cache'), link, dangling]
    for (const folder of inside) {
      process.env.TC3D_WEB_CACHE_DIR = folder
      const started = await startOutcome({ configFile: CONFIG_FILE, plugins: [watchOff] })
      expect({ folder, started }).toEqual({ folder, started: expect.stringContaining('TC3D_WEB_CACHE_DIR') })
    }
    process.env.TC3D_WEB_CACHE_DIR = join(dir, 'web-cache')
    process.env.TC3D_WEB_CACHE_MAX_GB = 'much'
    expect(await startOutcome({ configFile: CONFIG_FILE, plugins: [watchOff] })).toContain('TC3D_WEB_CACHE_MAX_GB')
  })

  it('webCacheFolderOutOfReachWarnsOnceAndTheServerRuns', async () => {
    process.env.TC3D_SETTINGS_FILE = settingsFile
    const notAFolder = join(dir, 'a-file')
    writeFileSync(notAFolder, '')
    const unused = [...'ZYXWVUTSRQPONMLKJIHG'].find((letter) => !fs.existsSync(`${letter}:\\`))
    const unreachable = [join(notAFolder, 'web-cache'), notAFolder]
    if (process.platform === 'win32' && unused) unreachable.push(`${unused}:\\web-cache`)
    for (const folder of unreachable) {
      process.env.TC3D_WEB_CACHE_DIR = folder
      const logger = createLogger('silent')
      const warn = vi.spyOn(logger, 'warn')
      const started = await startOutcome({
        configFile: false,
        root: join(REPO, 'src/renderer'),
        publicDir: false,
        customLogger: logger,
        plugins: [webCachePlugin(process.env)],
      })
      expect({ folder, started }).toEqual({ folder, started: 'counts 200' })
      const said = warn.mock.calls.map(([line]) => line).filter((line) => line.includes('[web-cache]'))
      expect({ folder, said }).toEqual({ folder, said: [expect.stringContaining('TC3D_WEB_CACHE_DIR')] })
      expect(said[0]).not.toContain(dir)
    }
  })

  it('offWithoutOptIn', async () => {
    const serveDefault = await resolveConfig({ configFile: CONFIG_FILE, logLevel: 'silent' }, 'serve')
    expect(pluginNames(serveDefault)).not.toContain(DEV_API_PLUGIN_NAME)
    expect(serveDefault.server.port).toBe(5173)
    const buildHeadless = await resolveConfig({ configFile: CONFIG_FILE, mode: DEV_API_MODE, logLevel: 'silent' }, 'build')
    expect(pluginNames(buildHeadless)).not.toContain(DEV_API_PLUGIN_NAME)
    const serveHeadless = await resolveConfig({ configFile: CONFIG_FILE, mode: DEV_API_MODE, logLevel: 'silent' }, 'serve')
    expect(pluginNames(serveHeadless)).toContain(DEV_API_PLUGIN_NAME)

    const scripts = (JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8')) as { scripts: Record<string, string> })
      .scripts
    expect(scripts['vite:headless']).toBe(`vite --mode ${DEV_API_MODE} --port 5174 --strictPort`)
    for (const name of ['dev', 'vite:dev', 'serve', 'dev:server']) {
      expect({ name, script: scripts[name] }).not.toEqual({ name, script: expect.stringContaining(DEV_API_MODE) })
    }
  })

  it(
    'absentFromBuild',
    async () => {
      const clientSource = readFileSync(CLIENT_ION_BRANCH, 'utf8')
      expect(clientSource).toContain(ION_PLACEHOLDER)
      expect(clientSource).toContain('/api/ion/')
      // Vitest sets NODE_ENV=test, which Vite would keep, building with import.meta.env.DEV on.
      process.env.NODE_ENV = 'production'
      const outDir = join(dir, 'build')
      const inline: InlineConfig = {
        configFile: CONFIG_FILE,
        mode: 'production',
        logLevel: 'silent',
        publicDir: false,
        build: { outDir, emptyOutDir: true },
      }
      await build(inline)
      const emitted = readdirSync(outDir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && /\.(js|html|css|txt)$/.test(entry.name))
        .map((entry) => readFileSync(join(entry.parentPath, entry.name), 'utf8'))
      expect(emitted.length).toBeGreaterThan(0)
      for (const marker of [ION_PLACEHOLDER, '/api/ion/', 'api/dev-health', 'TC3D_SETTINGS_FILE']) {
        expect({ marker, found: emitted.some((text) => text.includes(marker)) }).toEqual({ marker, found: false })
      }
    },
    300_000,
  )
})
