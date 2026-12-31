import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { build } from 'vite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { unregisterTileCacheServiceWorker } from '@/utils/serviceWorkerRegistration'
import { installWebCacheShim, webCacheAddress } from '@/utils/webCacheShim'
import { WEB_CACHE_PREFIX, WEB_CACHE_ROUTES, webCachePageConfig } from '../scripts/dev/webCache/config'

const REPO = resolve(__dirname, '..')
const PAGE = 'http://localhost:5174/inset.html?viewportId=1'
const OWN = 'http://localhost:5174/api/web-cache/'
const CONFIG = { prefix: WEB_CACHE_PREFIX, routes: WEB_CACHE_ROUTES }

const LISTED = [
  'https://assets.ion.cesium.com/a/9/5/7.terrain?extensions=x&v=1',
  'https://ecn.t3.tiles.virtualearth.net/tiles/a0231.jpeg?g=1',
  'https://tile.googleapis.com/v1/2dtiles/3/2/1?session=s&key=k',
  'https://raw.githubusercontent.com/mwgg/Airports/master/airports.json',
  'https://davidmegginson.github.io/ourairports-data/runways.csv',
]

const DIRECT = [
  'https://api.cesium.com/v1/me',
  'https://tile.googleapis.com/v1/createSession?key=k',
  'https://tile.googleapis.com/tile/v1/viewport?key=k',
  'https://dev.virtualearth.net/REST/v1/Imagery/Metadata/Aerial?key=k',
  'https://data.vatsim.net/v3/vatsim-data.json',
  'http://assets.ion.cesium.com:8080/a',
  'https://assets.ion.cesium.com:444/a',
  'https://assets.ion.cesium.com.evil.example/a',
  '/api/dev-health',
  'cesium-package/Assets/x.json',
  'data:image/png;base64,AA',
  'blob:http://localhost:5174/1',
]

class FakeXhr {
  calls: unknown[][] = []
  open(...args: unknown[]): void {
    this.calls.push(['open', ...args])
  }
  setRequestHeader(...args: unknown[]): void {
    this.calls.push(['header', ...args])
  }
}

function page(href = PAGE) {
  const fetched: [RequestInfo | URL, RequestInit | undefined][] = []
  const scope = {
    XMLHttpRequest: class extends FakeXhr {},
    Request,
    location: { href },
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      fetched.push([input, init])
      return new Response()
    },
  }
  installWebCacheShim(scope as unknown as Parameters<typeof installWebCacheShim>[0], CONFIG)
  return { scope, fetched }
}

describe('web cache shim', () => {
  it('rewritesListedHostsOnly', async () => {
    const { scope, fetched } = page()
    for (const address of LISTED) {
      const routed = OWN + address.slice('https://'.length)
      const xhr = new scope.XMLHttpRequest()
      xhr.open('GET', address, true)
      expect(xhr.calls).toEqual([['open', 'GET', routed, true]])
      await scope.fetch(address)
      await scope.fetch(new URL(address))
      expect(fetched.splice(0).map(([input]) => input)).toEqual([routed, routed])
      expect(webCacheAddress(address, 'POST', PAGE, CONFIG)).toBeNull()
    }
    for (const address of DIRECT) {
      const xhr = new scope.XMLHttpRequest()
      xhr.open('GET', address, true)
      expect(xhr.calls).toEqual([['open', 'GET', address, true]])
      await scope.fetch(address)
      expect(fetched.splice(0)).toEqual([[address, undefined]])
    }
  })

  it('takesTheHttpTilesBingGivesAPageOnHttp', () => {
    const tile = 'ecn.t0.tiles.virtualearth.net/tiles/a0231.jpeg?g=1&n=z'
    const { scope } = page()
    const xhr = new scope.XMLHttpRequest()
    xhr.open('GET', `http://${tile}`, true)
    expect(xhr.calls).toEqual([['open', 'GET', OWN + tile, true]])
  })

  it('isInstalledOnLoopbackNamesOnly', () => {
    const cases: [string, boolean][] = [
      ['http://localhost:5174/', true],
      ['http://127.0.0.1:5174/', true],
      ['http://[::1]:5174/', true],
      ['http://192.168.1.20:5174/', false],
      ['http://my-pc:5174/', false],
      ['http://localhost.evil.example:5174/', false],
    ]
    for (const [href, isRouted] of cases) {
      const { scope } = page(href)
      const xhr = new scope.XMLHttpRequest()
      xhr.open('GET', LISTED[0], true)
      const address = isRouted ? `${href}api/web-cache/${LISTED[0].slice('https://'.length)}` : LISTED[0]
      expect(xhr.calls).toEqual([['open', 'GET', address, true]])
    }
  })

  it('takesAwayTheOldServiceWorkerAndItsTiles', async () => {
    const unregister = vi.fn(async () => true)
    const remove = vi.fn(async () => true)
    vi.stubGlobal('navigator', { serviceWorker: { getRegistrations: async () => [{ unregister }, { unregister }] } })
    const caches = { delete: remove }
    vi.stubGlobal('window', { caches })
    vi.stubGlobal('caches', caches)
    await unregisterTileCacheServiceWorker()
    vi.unstubAllGlobals()
    expect(unregister).toHaveBeenCalledTimes(2)
    expect(remove.mock.calls).toEqual([['cesium-tiles-v1']])
  })

  it('leavesEveryOtherMethodAlone', async () => {
    const { scope, fetched } = page()
    const xhr = new scope.XMLHttpRequest()
    xhr.open('HEAD', LISTED[0])
    expect(xhr.calls).toEqual([['open', 'HEAD', LISTED[0]]])
    await scope.fetch(LISTED[0], { method: 'POST' })
    const posted = new Request(LISTED[0], { method: 'POST' })
    await scope.fetch(posted)
    expect(fetched.map(([input]) => input)).toEqual([LISTED[0], posted])
  })

  it('keepsAuthorizationHeader', async () => {
    const { scope, fetched } = page()
    const xhr = new scope.XMLHttpRequest()
    xhr.open('GET', LISTED[0], true)
    xhr.setRequestHeader('Authorization', 'Bearer one')
    expect(xhr.calls[1]).toEqual(['header', 'Authorization', 'Bearer one'])
    const init = { headers: { Authorization: 'Bearer two' } }
    await scope.fetch(LISTED[0], init)
    expect(fetched[0][1]).toBe(init)
    await scope.fetch(new Request(LISTED[0], { headers: { Authorization: 'Bearer three' } }))
    const request = fetched[1][0] as Request
    expect([request.url, request.headers.get('authorization')]).toEqual([OWN + LISTED[0].slice(8), 'Bearer three'])
  })
})

describe('which pages have the shim', () => {
  it('developmentServersAndFilmBuildsOnly', () => {
    const film = { TC3D_DEV_TOOLS: '1', TC3D_WEB_CACHE_PAGE: '1' }
    const cases: [string, NodeJS.ProcessEnv, Parameters<typeof webCachePageConfig>[1], boolean][] = [
      ['serve', {}, { command: 'serve' }, true],
      ['preview', {}, { command: 'serve', isPreview: true }, false],
      ['serve, cache off', { TC3D_WEB_CACHE: 'off' }, { command: 'serve' }, false],
      ['release', {}, { command: 'build' }, false],
      ['release with a stray variable', { TC3D_WEB_CACHE_PAGE: '1' }, { command: 'build' }, false],
      ['dev tools build', { TC3D_DEV_TOOLS: '1' }, { command: 'build' }, false],
      ['film build', film, { command: 'build' }, true],
      ['film build, cache off', { ...film, TC3D_WEB_CACHE: 'off' }, { command: 'build' }, false],
    ]
    for (const [name, env, command, has] of cases) {
      expect({ name, config: webCachePageConfig(env, command) }).toEqual({ name, config: has ? CONFIG : null })
    }
  })

  describe('built', () => {
    const saved = { ...process.env }
    let dir: string

    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'tc3d-web-cache-build-'))
      // Vitest sets NODE_ENV=test, which Vite would keep, building with import.meta.env.DEV on.
      process.env.NODE_ENV = 'production'
    })

    afterEach(() => {
      process.env = { ...saved }
      rmSync(dir, { recursive: true, force: true })
    })

    async function emitted(): Promise<string[]> {
      const outDir = join(dir, 'build')
      await build({
        configFile: join(REPO, 'vite.config.ts'),
        mode: 'production',
        logLevel: 'silent',
        publicDir: false,
        build: { outDir, emptyOutDir: true },
      })
      return readdirSync(outDir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && /\.(js|html)$/.test(entry.name))
        .map((entry) => readFileSync(join(entry.parentPath, entry.name), 'utf8'))
    }

    it('isLeftOutOfAProductionBuild', async () => {
      const release = await emitted()
      expect(release.length).toBeGreaterThan(0)
      for (const marker of ['web-cache', '__WEB_CACHE__', '2dtiles/"', 'Service worker removal failed']) {
        expect({ marker, found: release.some((text) => text.includes(marker)) }).toEqual({ marker, found: false })
      }
      expect(release.some((text) => text.includes('service-worker.js'))).toBe(true)
    }, 300_000)

    it('isInAFilmBuild', async () => {
      for (const name of Object.keys(process.env)) if (/^(CI|GITHUB_ACTIONS|TAURI_.*)$/.test(name)) delete process.env[name]
      Object.assign(process.env, { TC3D_DEV_TOOLS: '1', TC3D_WEB_CACHE_PAGE: '1' })
      const film = await emitted()
      expect(film.some((text) => text.includes('/api/web-cache/'))).toBe(true)
    }, 300_000)
  })
})
