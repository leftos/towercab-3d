import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { utimes } from 'node:fs/promises'
import { createServer, request, type Server, type ServerResponse } from 'node:http'
import { createServer as createNetServer, type AddressInfo, type Server as NetServer, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isListed, webCacheSettingsFromEnv } from '../scripts/dev/webCache/config'
import { entryKey } from '../scripts/dev/webCache/key'
import { rawFetch } from '../scripts/dev/webCache/rawFetch'
import { createWebCacheHandler, warnOnce } from '../scripts/dev/webCache/plugin'
import { formatWebCacheLine } from '../scripts/dev/webCache/report'
import { createFolderStore, type FolderStore, type FolderStoreOptions } from '../scripts/dev/webCache/store'
import { createWebCache, type WebCache } from '../scripts/dev/webCache/webCache'

vi.mock('node:fs/promises', async (original) => {
  const actual = await original<typeof import('node:fs/promises')>()
  return { ...actual, utimes: vi.fn(actual.utimes) }
})

const HOUR = 3_600_000
const START = Date.UTC(2026, 0, 15, 12)
const TERRAIN = 'assets.ion.cesium.com/us-east-1/asset_depot/1/CesiumWorldTerrain/v1.2/9/5/7.terrain'
const FRESH = { 'cache-control': 'public, max-age=3600', etag: '"one"' }
const SAME_ORIGIN = { 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors' }

interface Reply {
  status: number
  body: string
  headers: Record<string, string | string[] | undefined>
}

interface Rig {
  port: number
  cache: WebCache
  store: FolderStore
  upstream: ReturnType<typeof vi.fn<typeof fetch>>
  warnings: string[]
  notes: string[]
}

/** A timer of the cache, which ends when the test moves the clock past it. */
interface Timer {
  at: number
  end: () => void
}

let dir: string
let clock: number
let servers: NetServer[]
let timers: Set<Timer>

function startTimer(ms: number, end: () => void): () => void {
  const timer = { at: clock + ms, end }
  timers.add(timer)
  return () => timers.delete(timer)
}

function moveClock(ms: number): void {
  clock += ms
  for (const timer of [...timers]) {
    if (timer.at > clock) continue
    timers.delete(timer)
    timer.end()
  }
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tc3d-web-cache-test-'))
  clock = START
  servers = []
  timers = new Set()
})

afterEach(async () => {
  for (const server of servers) (server as Partial<Server>).closeAllConnections?.()
  await Promise.all(servers.map((server) => new Promise((done) => server.close(done))))
  rmSync(dir, { recursive: true, force: true })
})

async function listen(server: NetServer): Promise<number> {
  servers.push(server)
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  return (server.address() as AddressInfo).port
}

function reply(body: string | Buffer, headers: Record<string, string> = FRESH, status = 200): Response {
  const hasBody = ![204, 304].includes(status)
  const sent = new Headers({ date: new Date(clock).toUTCString(), ...headers })
  if (hasBody && !sent.has('content-length')) sent.set('content-length', String(Buffer.byteLength(body)))
  return new Response(hasBody ? (body as BodyInit) : null, { status, headers: sent })
}

/** A dev server with only the web cache on it, on the folder `dir` unless told otherwise. */
async function rig(answer: (url: string, init?: RequestInit) => Response | Promise<Response>, over: Partial<FolderStoreOptions> = {}): Promise<Rig> {
  const warnings: string[] = []
  const notes: string[] = []
  const warn = warnOnce({ warn: (message) => warnings.push(message) })
  const store = createFolderStore({
    dir: join(dir, 'store'),
    maxBytes: 2 ** 30,
    now: () => clock,
    warn,
    note: (message) => notes.push(message),
    freeBytes: async () => 100 * 2 ** 30,
    ...over,
  })
  const upstream = vi.fn<typeof fetch>(async (input, init) => answer(String(input), init))
  const cache = createWebCache({ store, fetch: upstream, now: () => clock, startTimer, warn })
  const handler = createWebCacheHandler(cache, () => ({ hosts: cache.tallies(), shared: null }))
  const server = createServer((req, res) => {
    void handler(req, res, () => {
      res.statusCode = 299
      res.end('next')
    })
  })
  return { port: await listen(server), cache, store, upstream, warnings, notes }
}

function get(port: number, path: string, headers: Record<string, string> = {}, method = 'GET'): Promise<Reply> {
  return new Promise((done, fail) => {
    const all = { host: `localhost:${port}`, ...SAME_ORIGIN, ...headers }
    const req = request({ host: '127.0.0.1', port, path, method, headers: all }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('end', () => done({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString(), headers: res.headers }))
    })
    req.on('error', fail)
    req.end()
  })
}

/** Loads an address through the cache and waits until what is kept of it is on disk. */
async function load(at: Rig, address: string, headers: Record<string, string> = {}): Promise<Reply> {
  const answer = await get(at.port, `/api/web-cache/${address}`, headers)
  await at.cache.idle()
  return answer
}

function filesIn(folder = join(dir, 'store')): string[] {
  if (!existsSync(folder)) return []
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
}

const key = (address: string): string => entryKey(new URL(`https://${address}`), [], {})

describe('key', () => {
  it('keyIgnoresAccessTokenKeyAndSession', () => {
    const plain = key(`${TERRAIN}?v=1`)
    expect(key(`${TERRAIN}?access_token=SECRET&v=1&key=SECRET&session=SECRET`)).toBe(plain)
    expect(key(`${TERRAIN}?v=2`)).not.toBe(plain)
  })

  it('keyIgnoresTheOrderOfTheQuery', () => {
    expect(key(`${TERRAIN}?b=2&a=1`)).toBe(key(`${TERRAIN}?a=1&b=2`))
  })

  it('keyFoldsBingSubdomains', () => {
    const tile = (n: number): string => key(`ecn.t${n}.tiles.virtualearth.net/tiles/a0231.jpeg?g=1`)
    expect(new Set([0, 1, 2, 3].map(tile)).size).toBe(1)
    expect(key('ecn.t0.tiles.virtualearth.net/tiles/a0232.jpeg?g=1')).not.toBe(tile(0))
  })
})

describe('what is kept', () => {
  it('secondRequestIsServedWithoutUpstream', async () => {
    const at = await rig(() => reply('tile', { ...FRESH, 'content-type': 'image/jpeg' }))
    const first = await load(at, TERRAIN)
    const second = await load(at, TERRAIN)
    expect([first.status, first.body, second.status, second.body]).toEqual([200, 'tile', 200, 'tile'])
    expect(second.headers).toMatchObject({ 'content-type': 'image/jpeg', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
    expect(at.upstream).toHaveBeenCalledTimes(1)
    expect(at.cache.tallies()).toMatchObject([{ host: 'assets.ion.cesium.com', hits: 1, misses: 1, cacheBytes: 4, networkBytes: 4 }])
  })

  it('anotherServerOnTheFolderIsServedWithoutUpstream', async () => {
    await load(await rig(() => reply('tile')), TERRAIN)
    const other = await rig(() => reply('other'))
    expect((await load(other, TERRAIN)).body).toBe('tile')
    expect(other.upstream).not.toHaveBeenCalled()
  })

  it('noCredentialReachesDiskOrLog', async () => {
    const at = await rig((url) => {
      if (url.includes('/refused')) return reply('no access for SECRET-key', {}, 403)
      if (url.includes('/echo')) return reply('{"tiles":"?access_token=SECRET-query"}')
      return reply('tile', { ...FRESH, vary: 'Authorization, Accept, X-Cesium-Client' })
    })
    const query = 'access_token=SECRET-query&key=SECRET-key&session=SECRET-session'
    const headers = { authorization: 'Bearer SECRET-header', accept: 'image/*' }
    const answers: Reply[] = []
    for (const path of ['/tile', '/refused', '/echo', '/echo']) {
      answers.push(await load(at, `assets.ion.cesium.com${path}?${query}`, headers))
    }
    expect(at.upstream.mock.calls[0][0]).toContain('SECRET-query')
    expect(new Headers(at.upstream.mock.calls[0][1]?.headers).get('authorization')).toBe('Bearer SECRET-header')
    expect(answers.map(({ status }) => status)).toEqual([200, 403, 200, 200])
    expect(answers[1].body).toBe('')
    expect(at.upstream).toHaveBeenCalledTimes(4)
    expect(filesIn().length).toBeGreaterThan(0)
    for (const path of filesIn()) expect(path + readFileSync(path, 'latin1')).not.toContain('SECRET')
    expect(JSON.stringify([at.warnings, at.cache.tallies(), formatWebCacheLine({ hosts: at.cache.tallies(), shared: null })])).not.toContain('SECRET')
  })

  it('neverStoresTheEndpointCallOrApiCesium', async () => {
    const at = await rig(() => reply('{}'))
    const addresses = [
      'api.cesium.com/v1/assets/1/endpoint',
      'api.cesium.com/v1/me',
      'tile.googleapis.com/v1/createSession',
      'tile.googleapis.com/tile/v1/viewport?key=SECRET',
      'dev.virtualearth.net/REST/v1/Imagery/Metadata/Aerial?key=SECRET',
      'data.vatsim.net/v3/vatsim-data.json',
      'aviationweather.gov/api/data/metar?ids=KSFO',
    ]
    for (const address of addresses) expect({ address, status: (await load(at, address)).status }).toEqual({ address, status: 403 })
    expect(at.upstream).not.toHaveBeenCalled()
    expect(filesIn()).toEqual([])
  })

  it('neverStoresNoStoreSetCookieOrNonOk', async () => {
    const cases: [string, () => Response, stored: boolean][] = [
      ['private', () => reply('x', { 'cache-control': 'private, max-age=60' }), true],
      ['no-store', () => reply('x', { 'cache-control': 'no-store, max-age=60' }), false],
      ['cookie', () => reply('x', { ...FRESH, 'set-cookie': 'a=b' }), false],
      ['vary-all', () => reply('x', { ...FRESH, vary: '*' }), false],
      ['missing', () => reply('x', FRESH, 404), false],
      ['no-content', () => reply('', FRESH, 204), false],
      ['error', () => reply('x', FRESH, 500), false],
      ['empty', () => reply(''), true],
    ]
    for (const [name, answer, stored] of cases) {
      const at = await rig(answer)
      const before = filesIn().length
      const { status } = await load(at, `assets.ion.cesium.com/${name}`)
      expect({ name, files: filesIn().length - before }).toEqual({ name, files: stored ? 1 : 0 })
      await load(at, `assets.ion.cesium.com/${name}`)
      expect({ name, status, stored: at.upstream.mock.calls.length === 1 }).toEqual({ name, status: answer().status, stored })
    }
  })

  it('rangeRequestsPassAndAreNotStored', async () => {
    const at = await rig(() => reply('ab', { ...FRESH, 'content-range': 'bytes 0-1/9' }, 206))
    for (let i = 0; i < 2; i++) {
      const answer = await load(at, TERRAIN, { range: 'bytes=0-1' })
      expect([answer.status, answer.body, answer.headers['content-range']]).toEqual([206, 'ab', 'bytes 0-1/9'])
    }
    expect(new Headers(at.upstream.mock.calls[1][1]?.headers).get('range')).toBe('bytes=0-1')
    expect(filesIn()).toEqual([])
  })

  it('rangeRequestOfAStoredAddressStillPasses', async () => {
    const at = await rig((_url, init) => (new Headers(init?.headers).has('range') ? reply('ab', FRESH, 206) : reply('abcd')))
    await load(at, TERRAIN)
    const part = await load(at, TERRAIN, { range: 'bytes=0-1' })
    expect([part.status, part.body, (await load(at, TERRAIN)).body]).toEqual([206, 'ab', 'abcd'])
  })

  it('keepsOneEntryPerHeaderTheReplyVariesBy', async () => {
    const at = await rig((_url, init) => reply(`as ${new Headers(init?.headers).get('accept')}`, { ...FRESH, vary: 'Accept' }))
    for (const accept of ['image/png', 'image/webp', 'image/png', 'image/webp']) {
      expect((await load(at, TERRAIN, { accept })).body).toBe(`as ${accept}`)
    }
    expect(at.upstream).toHaveBeenCalledTimes(2)
  })

  it('noStoreIsReadInAnyCase', async () => {
    const at = await rig(() => reply('x', { 'cache-control': 'No-Store, max-age=3600' }))
    expect((await load(at, TERRAIN)).body).toBe('x')
    expect(filesIn()).toEqual([])
  })

  it('noCacheIsReadInAnyCase', async () => {
    const at = await rig(() => reply('x', { ...FRESH, 'cache-control': 'max-age=3600, NO-CACHE' }))
    for (let i = 0; i < 2; i++) expect((await load(at, TERRAIN)).body).toBe('x')
    expect(at.upstream).toHaveBeenCalledTimes(2)
    expect(new Headers(at.upstream.mock.calls[1][1]?.headers).get('if-none-match')).toBe('"one"')
  })

  it('aRenewalIsReadInAnyCase', async () => {
    const answers = [reply('x'), reply('', { 'cache-control': 'max-age=3600, NO-CACHE' }, 304), reply('new')]
    const at = await rig(() => answers.shift() ?? reply('more'))
    await load(at, TERRAIN)
    clock += 2 * HOUR
    expect((await load(at, TERRAIN)).body).toBe('x')
    expect((await load(at, TERRAIN)).body).toBe('new')
  })

  it('encodedReplyIsStoredOnlyWhole', async () => {
    const whole = gzipSync('tile '.repeat(2000))
    const half = whole.subarray(0, whole.length / 2)
    const cases: [string, Buffer, Record<string, string>, body: string | RegExp, stored: boolean][] = [
      ['plain', Buffer.from('tile'), { 'content-length': '4' }, /^tile$/, true],
      ['gzip', whole, { 'content-encoding': 'gzip', 'content-length': String(whole.length) }, /^(tile ){2000}$/, true],
      ['GZip, no length', whole, { 'content-encoding': 'GZip' }, /^(tile ){2000}$/, true],
      ['half a gzip', half, { 'content-encoding': 'gzip', 'content-length': String(half.length) }, /^(tile )*t?i?l?e?$/, false],
      ['half a gzip, no length', half, { 'content-encoding': 'gzip' }, /^(tile )*t?i?l?e?$/, false],
      ['gzip that is none', Buffer.from('tile'), { 'content-encoding': 'gzip' }, /^$/, false],
      ['an encoding not asked for', Buffer.from('odd'), { 'content-encoding': 'x-odd' }, /^odd$/, false],
    ]
    for (const [name, bytes, headers, body, stored] of cases) {
      const port = await listen(
        createServer((_req, res) => {
          res.writeHead(200, { ...FRESH, ...headers })
          res.end(bytes)
        }),
      )
      const at = await rig((_url, init) => rawFetch(`http://127.0.0.1:${port}/`, init))
      const answer = await load(at, TERRAIN)
      expect({ name, status: answer.status, files: filesIn().length }).toEqual({ name, status: 200, files: stored ? 1 : 0 })
      expect(answer.body, name).toMatch(body)
      expect(answer.headers['content-encoding']).toBe(name.startsWith('an encoding') ? 'x-odd' : undefined)
      expect(at.cache.tallies()).toMatchObject([{ networkBytes: bytes.length }])
      rmSync(join(dir, 'store'), { recursive: true, force: true })
    }
  })

  it('encodedReplyWithAnotherLengthIsServedAndNotStored', async () => {
    const whole = gzipSync('tile')
    const headers = { ...FRESH, 'content-encoding': 'gzip', 'content-length': String(whole.length + 1) }
    const at = await rig(() => reply(whole, headers))
    expect((await load(at, TERRAIN)).body).toBe('tile')
    expect(filesIn()).toEqual([])
  })

  it('aPlainReplyWithoutALengthOrChunksIsServedAndNotStored', async () => {
    const head = `HTTP/1.1 200 OK\r\nCache-Control: public, max-age=3600\r\nETag: "one"\r\nDate: ${new Date(clock).toUTCString()}\r\n\r\n`
    const port = await listen(createNetServer((socket) => socket.once('data', () => socket.end(`${head}tile`))))
    const at = await rig((_url, init) => rawFetch(`http://127.0.0.1:${port}/`, init))
    for (let i = 0; i < 2; i++) {
      const answer = await load(at, TERRAIN)
      expect([answer.status, answer.body]).toEqual([200, 'tile'])
    }
    expect(filesIn()).toEqual([])
    expect(at.upstream).toHaveBeenCalledTimes(2)
  })

  it('storesTheDecodedBodyOfAGzippedReply', async () => {
    const port = await listen(
      createServer((_req, res) => {
        res.writeHead(200, { ...FRESH, 'content-encoding': 'gzip', 'content-type': 'application/json' })
        res.end(gzipSync('{"tiles":[]}'))
      }),
    )
    const at = await rig((_url, init) => rawFetch(`http://127.0.0.1:${port}/`, init))
    for (let i = 0; i < 2; i++) {
      const answer = await load(at, TERRAIN)
      expect([answer.body, answer.headers['content-encoding']]).toEqual(['{"tiles":[]}', undefined])
    }
    expect(at.upstream).toHaveBeenCalledTimes(1)
  })
})

describe('an entry whose time is up', () => {
  async function expired(answer: () => Response | Promise<Response>): Promise<Rig> {
    await load(await rig(() => reply('old', { ...FRESH, 'last-modified': new Date(START - HOUR).toUTCString() })), TERRAIN)
    clock += 2 * HOUR
    return rig(answer)
  }

  it('staleEntryIsRevalidated', async () => {
    const at = await expired(() => reply('', { 'cache-control': 'public, max-age=3600' }, 304))
    expect((await load(at, TERRAIN)).body).toBe('old')
    expect(new Headers(at.upstream.mock.calls[0][1]?.headers).get('if-none-match')).toBe('"one"')
    expect((await load(at, TERRAIN)).body).toBe('old')
    expect(at.upstream).toHaveBeenCalledTimes(1)
    expect(at.cache.tallies()).toMatchObject([{ hits: 2, rechecked: 1, misses: 0, networkBytes: 0 }])
  })

  it('staleEntryIsReplacedByANewReply', async () => {
    const at = await expired(() => reply('new', { ...FRESH, etag: '"two"' }))
    expect([(await load(at, TERRAIN)).body, (await load(at, TERRAIN)).body]).toEqual(['new', 'new'])
    expect(at.upstream).toHaveBeenCalledTimes(1)
  })

  it('anEntryIsNotRenewedByARuleItWasNotStoredWith', async () => {
    for (const directive of ['no-store', 'no-cache']) {
      const stored = { etag: '"one"', 'last-modified': new Date(clock - HOUR).toUTCString() }
      await load(await rig(() => reply('old', stored)), TERRAIN)
      clock += 2 * HOUR
      const at = await rig(() => reply('', { 'cache-control': directive }, 304))
      const bodies = [(await load(at, TERRAIN)).body, (await load(at, TERRAIN)).body]
      expect({ directive, bodies, calls: at.upstream.mock.calls.length }).toEqual({ directive, bodies: ['old', 'old'], calls: 2 })
      rmSync(join(dir, 'store'), { recursive: true })
    }
  })

  it('staleEntryIsNeverServedOffline', async () => {
    const at = await expired(() => Promise.reject(new Error('offline')))
    expect((await load(at, TERRAIN)).status).toBe(502)
    expect(at.cache.tallies()).toMatchObject([{ hits: 0, failed: 1 }])
  })

  it('staleEntryIsNeverServedWhileItIsRechecked', async () => {
    await load(await rig(() => reply('old', { 'cache-control': 'max-age=60, stale-while-revalidate=86400, stale-if-error=86400' })), TERRAIN)
    clock += HOUR
    expect((await load(await rig(() => reply('down', {}, 503)), TERRAIN)).status).toBe(503)
  })
})

describe('a reused connection', () => {
  interface Seen {
    url: string
    socket: Socket
  }

  /** A server that answers `/warm` at once, leaving a kept connection, and gives every other request to `other`. */
  async function keeping(other: (socket: Socket, res: ServerResponse, seen: Seen[]) => void): Promise<{ base: string; seen: Seen[] }> {
    const seen: Seen[] = []
    const server = createServer((req, res) => {
      seen.push({ url: req.url ?? '', socket: req.socket })
      if (req.url === '/warm' || req.url === '/after') res.end('ok')
      else other(req.socket, res, seen)
    })
    const base = `http://127.0.0.1:${await listen(server)}`
    expect(await (await rawFetch(`${base}/warm`)).text()).toBe('ok')
    return { base, seen }
  }

  const asksFor = (seen: Seen[], url: string): Seen[] => seen.filter((one) => one.url === url)

  it('isNotAskedAgainOnceAReplyHasBegun', async () => {
    const { base, seen } = await keeping((_socket, res) => {
      res.writeHead(200)
      res.write('half')
    })
    const response = await rawFetch(`${base}/cut`)
    const body = response.body!.getReader()
    expect(Buffer.from((await body.read()).value!).toString()).toBe('half')
    expect(seen[1].socket).toBe(seen[0].socket)
    seen[1].socket.resetAndDestroy()
    await expect(body.read()).rejects.toThrow()
    // A second try would have left before this request, so it has been counted once this one is answered.
    await (await rawFetch(`${base}/after`)).text()
    expect(asksFor(seen, '/cut')).toHaveLength(1)
  })

  it('isAskedOnceMoreWhenItIsResetBeforeAnyReply', async () => {
    const { base, seen } = await keeping((socket, res, all) => {
      if (asksFor(all, '/dropped').length === 1) socket.resetAndDestroy()
      else res.end('again')
    })
    expect(await (await rawFetch(`${base}/dropped`)).text()).toBe('again')
    expect(asksFor(seen, '/dropped')).toHaveLength(2)
    expect(seen[1].socket).toBe(seen[0].socket)
  })
})

describe('a failed exchange', () => {
  it('leavesNoConnectionOpen', async () => {
    const closed = Promise.withResolvers<void>()
    const port = await listen(
      createServer((req, res) => {
        req.socket.once('close', () => closed.resolve())
        res.writeHead(302, { location: 'http://[' })
        res.write('no end')
      }),
    )
    const at = await rig((_url, init) => rawFetch(`http://127.0.0.1:${port}/`, init))
    expect((await load(at, TERRAIN)).status).toBe(502)
    await closed.promise
  })
})

describe('faults', () => {
  it('truncatedEntryIsDroppedAndRefetched', async () => {
    const damages: ((file: Buffer) => Buffer)[] = [
      (file) => file.subarray(0, file.length - 1),
      (file) => Buffer.concat([file.subarray(0, file.length - 1), Buffer.from('X')]),
      () => Buffer.alloc(0),
      () => Buffer.from('not an entry\n'),
    ]
    for (const damage of damages) {
      const at = await rig(() => reply('whole'))
      await load(at, TERRAIN)
      const [path] = filesIn()
      writeFileSync(path, damage(readFileSync(path)))
      expect((await load(at, TERRAIN)).body).toBe('whole')
      expect((await load(at, TERRAIN)).body).toBe('whole')
      expect(at.upstream).toHaveBeenCalledTimes(2)
      expect(at.warnings).toEqual([])
      rmSync(join(dir, 'store'), { recursive: true })
    }
  })

  it('replyCutShortIsNotStored', async () => {
    const at = await rig(() => reply('half', { ...FRESH, 'content-length': '8' }))
    expect((await load(at, TERRAIN)).status).toBe(502)
    expect(filesIn()).toEqual([])
  })

  /** Waits until upstream was asked this often: the timers of that request are then set. */
  const asked = (at: Rig, times: number) => vi.waitFor(() => expect(at.upstream).toHaveBeenCalledTimes(times))

  it('upstreamThatNeverAnswersIsGivenUpAfter15Seconds', async () => {
    const at = await rig(() => new Promise<Response>(() => {}))
    const waiting = load(at, TERRAIN)
    let isAnswered = false
    void waiting.then(() => {
      isAnswered = true
    })
    await asked(at, 1)
    moveClock(14_999)
    // Another request goes all the way through the server meanwhile, so an answer would have been seen.
    expect((await get(at.port, '/api/web-cache')).status).toBe(200)
    expect(isAnswered).toBe(false)
    moveClock(1)
    expect((await waiting).status).toBe(502)
    expect(at.upstream.mock.calls[0][1]?.signal?.aborted).toBe(true)
    expect(at.cache.tallies()).toMatchObject([{ failed: 1, hits: 0 }])
    expect(timers.size).toBe(0)
  }, 10_000)

  it('upstreamThatStopsAmidItsBodyIsGivenUpAfter120Seconds', async () => {
    const pulled = Promise.withResolvers<void>()
    const body = new ReadableStream({
      start: (controller) => controller.enqueue(Buffer.from('half')),
      pull: () => pulled.resolve(),
    })
    const at = await rig(() => new Response(body, { headers: FRESH }))
    const waiting = load(at, TERRAIN)
    await asked(at, 1)
    await pulled.promise
    await vi.waitFor(() => expect(timers.size).toBe(1))
    moveClock(119_999)
    expect((await get(at.port, '/api/web-cache')).status).toBe(200)
    expect(at.upstream.mock.calls[0][1]?.signal?.aborted).toBe(false)
    moveClock(1)
    expect((await waiting).status).toBe(502)
    expect(filesIn()).toEqual([])
  }, 10_000)

  it('faultsInMarkingAsUsedLeaveTheWarningForOthers', async () => {
    const at = await rig(() => reply('tile'))
    await load(at, TERRAIN)
    vi.mocked(utimes).mockRejectedValueOnce(Object.assign(new Error(dir), { code: 'EPERM' }))
    expect((await load(at, TERRAIN)).body).toBe('tile')
    expect([at.warnings, at.notes]).toEqual([[], [expect.stringContaining('EPERM')]])
    expect(at.notes[0]).not.toContain(dir)
    const other = 'assets.ion.cesium.com/other'
    writeFileSync(join(dir, 'store', key(other).slice(0, 2)), 'a file where a folder belongs')
    expect((await load(at, other)).body).toBe('tile')
    expect(at.warnings).toHaveLength(1)
  })

  it('unwritableFolderStillAnswers', async () => {
    const file = join(dir, 'a-file')
    writeFileSync(file, '')
    const at = await rig(() => reply('tile'), { dir: file })
    for (const name of ['a', 'b', 'c']) expect((await load(at, `assets.ion.cesium.com/${name}`)).body).toBe('tile')
    expect(at.warnings).toHaveLength(1)
    expect(at.warnings[0]).not.toContain(dir)
  })

  it('fullDiskStillAnswersAndKeepsNothing', async () => {
    const at = await rig(() => reply('tile'), { freeBytes: async () => 5 * 2 ** 30 })
    for (const name of ['a', 'b']) expect((await load(at, `assets.ion.cesium.com/${name}`)).body).toBe('tile')
    expect(filesIn()).toEqual([])
    expect(at.warnings).toHaveLength(1)
  })

  it('replyLargerThanTheLimitIsServedAndNotStored', async () => {
    const at = await rig(() => reply('x'.repeat(5000)), { maxBytes: 4000 })
    expect((await load(at, TERRAIN)).body).toHaveLength(5000)
    expect(filesIn()).toEqual([])
    expect(at.warnings).toEqual([])
  })

  it('abortedPageRequestIsStillKept', async () => {
    let answerUpstream: (response: Response) => void = () => {}
    const asked = Promise.withResolvers<void>()
    const at = await rig(() => {
      asked.resolve()
      return new Promise((done) => {
        answerUpstream = done
      })
    })
    const headers = { host: `localhost:${at.port}`, ...SAME_ORIGIN }
    const req = request({ host: '127.0.0.1', port: at.port, path: `/api/web-cache/${TERRAIN}`, headers })
    const gone = new Promise((done) => req.on('error', done))
    req.end()
    await asked.promise
    req.destroy(new Error('the page let go'))
    await gone
    answerUpstream(reply('tile'))
    expect((await load(at, TERRAIN)).body).toBe('tile')
    expect(at.upstream).toHaveBeenCalledTimes(1)
  })
})

describe('at once', () => {
  it('twoRequestsAtOnceMakeOneUpstream', async () => {
    const both = Promise.withResolvers<void>()
    const at = await rig(async () => {
      await both.promise
      return reply('tile')
    })
    const answer = vi.spyOn(at.cache, 'answer')
    const pages = [load(at, `${TERRAIN}?access_token=a`), load(at, `${TERRAIN}?access_token=b`)]
    await vi.waitFor(() => expect(answer).toHaveBeenCalledTimes(2))
    both.resolve()
    expect((await Promise.all(pages)).map(({ body }) => body)).toEqual(['tile', 'tile'])
    expect(at.upstream).toHaveBeenCalledTimes(1)
  })

  it('aRefusalOfOnePageIsNotGivenToAnother', async () => {
    const both = Promise.withResolvers<void>()
    const at = await rig(async (_url, init) => {
      await both.promise
      return new Headers(init?.headers).get('authorization') === 'Bearer good' ? reply('tile') : reply('', {}, 401)
    })
    const answer = vi.spyOn(at.cache, 'answer')
    const refused = load(at, TERRAIN, { authorization: 'Bearer old' })
    await vi.waitFor(() => expect(answer).toHaveBeenCalledTimes(1))
    const given = load(at, TERRAIN, { authorization: 'Bearer good' })
    await vi.waitFor(() => expect(answer).toHaveBeenCalledTimes(2))
    both.resolve()
    expect([(await refused).status, (await given).status]).toEqual([401, 200])
  })

  it('concurrentWritersLeaveOneWholeEntry', async () => {
    const { store } = await rig(() => reply(''))
    const other = (await rig(() => reply(''))).store
    const name = 'ab'.repeat(32)
    const bodies = Array.from({ length: 20 }, (_, i) => Buffer.alloc(50_000, i))
    const work = bodies.flatMap((body, i) => [(i % 2 ? store : other).write(name, { meta: { i }, body }), store.read(name)])
    for (const read of await Promise.all(work)) if (read) expect(read.body.equals(bodies[(read.meta as { i: number }).i])).toBe(true)
    const left = await other.read(name)
    expect(left?.body.equals(bodies[(left.meta as { i: number }).i])).toBe(true)
    expect(filesIn()).toHaveLength(1)
  })
})

describe('the limit', () => {
  const names = ['a', 'b', 'c', 'd', 'e'].map((letter) => letter.repeat(64))
  const pathOf = (name: string): string => join(dir, 'store', name.slice(0, 2), name)

  async function fill(store: FolderStore): Promise<void> {
    for (const [i, name] of names.entries()) {
      await store.write(name, { meta: {}, body: Buffer.alloc(3000) })
      utimesSync(pathOf(name), (START + i * 1000) / 1000, (START + i * 1000) / 1000)
    }
  }

  it('prunesOldestPastTheLimit', async () => {
    await fill((await rig(() => reply(''))).store)
    const foreign = [join(dir, 'store', 'notes.txt'), join(dir, 'store', 'bb', 'notes.txt')]
    for (const path of foreign) {
      writeFileSync(path, 'not the cache’s')
      utimesSync(path, START / 1000, START / 1000)
    }
    clock += HOUR
    const { store } = await rig(() => reply(''), { maxBytes: 3.5 * 4096 })
    await store.read(names[0])
    expect(await store.start()).toBe(3 * 4096)
    expect(names.map((name) => existsSync(pathOf(name)))).toEqual([true, false, false, true, true])
    expect(foreign.map((path) => existsSync(path))).toEqual([true, true])
  })

  it('prunesWhileAnotherProcessReads', async () => {
    const reader = (await rig(() => reply(''))).store
    await fill(reader)
    const { store } = await rig(() => reply(''), { maxBytes: 4096 })
    const reads = names.flatMap((name) => [reader.read(name), reader.read(name)])
    await store.start()
    for (const entry of await Promise.all(reads)) expect(entry === null || entry.body.length === 3000).toBe(true)
  })

  it('leavesPruningToTheProcessThatHoldsTheLock', async () => {
    await fill((await rig(() => reply(''))).store)
    const lock = join(dir, 'store', 'prune.lock')
    writeFileSync(lock, '')
    utimesSync(lock, clock / 1000, clock / 1000)
    const { store } = await rig(() => reply(''), { maxBytes: 4096 * 2 })
    await store.start()
    expect(names.filter((name) => existsSync(pathOf(name)))).toHaveLength(5)
    clock += HOUR
    await store.start()
    expect(names.filter((name) => existsSync(pathOf(name)))).toHaveLength(1)
    expect(existsSync(lock)).toBe(false)
  })

  it('makesRoomOnADiskThatIsShortOfIt', async () => {
    await fill((await rig(() => reply(''))).store)
    const free = async (): Promise<number> => 10 * 2 ** 30 - 2 * 4096
    const { store } = await rig(() => reply(''), { freeBytes: free })
    expect(await store.start()).toBe(3 * 4096)
  })

  it('clearsAwayWhatKilledRunsLeft', async () => {
    const { store } = await rig(() => reply(''))
    await fill(store)
    const old = `${pathOf(names[0])}.${'0'.repeat(16)}.tmp`
    const young = `${pathOf(names[0])}.${'1'.repeat(16)}.tmp`
    for (const path of [old, young]) writeFileSync(path, 'half')
    utimesSync(old, (clock - 2 * HOUR) / 1000, (clock - 2 * HOUR) / 1000)
    utimesSync(young, clock / 1000, clock / 1000)
    await store.start()
    expect([existsSync(old), existsSync(young)]).toEqual([false, true])
  })

  it('startsWithoutAFolderAndMakesNone', async () => {
    const { store, warnings } = await rig(() => reply(''))
    expect(await store.start()).toBe(0)
    expect(existsSync(join(dir, 'store'))).toBe(false)
    expect(warnings).toEqual([])
  })
})

describe('who may ask, and for what', () => {
  it('refusesHostOffTheAllowList', async () => {
    const at = await rig(() => reply('x'))
    const paths = [
      'evil.example/tile?access_token=SECRET',
      'assets.ion.cesium.com:8080/x',
      'user@assets.ion.cesium.com/x',
      'assets.ion.cesium.com@evil.example/x',
      'assets.ion.cesium.com.evil.example/x',
      'ecn.t0.tiles.virtualearth.net/tiles/../other',
      '',
      '/',
      '%',
    ]
    for (const path of paths) {
      const answer = await load(at, path)
      expect({ path, status: answer.status }).toEqual({ path, status: 403 })
      expect(answer.body).not.toMatch(/SECRET|evil/)
    }
    expect(at.upstream).not.toHaveBeenCalled()
    expect(isListed(new URL('http://assets.ion.cesium.com/x'))).toBe(false)
  })

  it('refusesCrossSiteCaller', async () => {
    const at = await rig(() => reply('x'))
    const path = `/api/web-cache/${TERRAIN}?access_token=SECRET`
    const cases: [string, Record<string, string>][] = [
      ['another site', { 'sec-fetch-site': 'cross-site' }],
      ['another port', { 'sec-fetch-site': 'same-site' }],
      ['a navigation', { 'sec-fetch-mode': 'navigate' }],
      ['a foreign origin', { origin: 'https://evil.example' }],
      ['a rebound name', { host: `evil.example:${at.port}` }],
      ['another process', { 'sec-fetch-site': '', 'sec-fetch-mode': '' }],
    ]
    for (const [name, headers] of cases) {
      const answer = await get(at.port, path, headers)
      expect({ name, status: answer.status }).toEqual({ name, status: 403 })
      expect(answer.body).not.toContain('SECRET')
    }
    expect((await get(at.port, path, {}, 'POST')).status).toBe(405)
    expect((await get(at.port, '/api/dev-health')).status).toBe(299)
    expect((await get(at.port, '/api/web-cache', { 'sec-fetch-site': 'cross-site' })).status).toBe(403)
    expect(at.upstream).not.toHaveBeenCalled()
  })

  it('followsRedirectsOnlyWithinTheList', async () => {
    const cases: [string, status: number, calls: number][] = [
      ['https://raw.githubusercontent.com/a/b', 200, 2],
      ['/moved', 200, 2],
      ['https://evil.example/x', 502, 1],
      ['http://assets.ion.cesium.com/x', 502, 1],
      ['https://api.cesium.com/v1/me', 502, 1],
      ['https://localhost/x', 502, 1],
    ]
    for (const [location, status, calls] of cases) {
      const at = await rig((url) => (url.endsWith('/from') ? reply('', { location }, 302) : reply('moved')))
      const answer = await load(at, 'assets.ion.cesium.com/from', { authorization: 'Bearer SECRET' })
      expect({ location, status: answer.status, calls: at.upstream.mock.calls.length }).toEqual({ location, status, calls })
      expect(at.upstream.mock.calls.every(([, init]) => init?.redirect === 'manual')).toBe(true)
      const last = new Headers(at.upstream.mock.lastCall?.[1]?.headers)
      if (location.startsWith('https://raw')) expect(last.has('authorization')).toBe(false)
      expect(filesIn()).toEqual([])
    }
  })

  it('redirectsWithoutEndAreGivenUp', async () => {
    const at = await rig(() => reply('', { location: '/again' }, 302))
    expect((await load(at, TERRAIN)).status).toBe(502)
    expect(at.upstream).toHaveBeenCalledTimes(6)
  })

  it('upstreamErrorNamesNoAddress', async () => {
    const at = await rig((url) => Promise.reject(new Error(`fetch of ${url} failed`)))
    const answer = await load(at, `${TERRAIN}?access_token=SECRET`)
    expect([answer.status, answer.body.includes('SECRET'), at.warnings]).toEqual([502, false, []])
  })
})

describe('settings', () => {
  it('comeFromTheEnvironment', () => {
    const windows = webCacheSettingsFromEnv({ LOCALAPPDATA: dir }, 'win32', 'home')
    expect(windows).toEqual({ dir: join(dir, 'tc3d-web-cache'), isDirSet: false, maxBytes: 20 * 2 ** 30, shared: null })
    expect(webCacheSettingsFromEnv({}, 'darwin', 'home')?.dir).toBe(join('home', 'Library', 'Caches', 'tc3d-web-cache'))
    expect(webCacheSettingsFromEnv({}, 'linux', 'home')?.dir).toBe(join('home', '.cache', 'tc3d-web-cache'))
    const set = webCacheSettingsFromEnv({ TC3D_WEB_CACHE_DIR: dir, TC3D_WEB_CACHE_MAX_GB: '0.5' })
    expect(set).toEqual({ dir, isDirSet: true, maxBytes: 2 ** 29, shared: null })
    expect(webCacheSettingsFromEnv({ TC3D_WEB_CACHE: 'off' })).toBeNull()
    for (const wrong of ['0', '-1', 'much']) {
      expect(() => webCacheSettingsFromEnv({ TC3D_WEB_CACHE_MAX_GB: wrong })).toThrow('TC3D_WEB_CACHE_MAX_GB')
    }
  })

  it('theEndLineSumsTheHosts', () => {
    const tally = { hits: 2, rechecked: 1, misses: 1, failed: 0, cacheBytes: 2 ** 20, networkBytes: 2 ** 19 }
    expect(formatWebCacheLine({ hosts: [{ host: 'a', ...tally }, { host: 'b', ...tally, failed: 1 }], shared: null })).toBe(
      '[web-cache] 4 hits (2 checked again), 2 misses, 1 failed, 2.00 MB from the cache, 1.00 MB from the network; shared: not set; ' +
        'a: 2 hits (1 checked again), 1 misses, 1.00 MB from the cache, 0.50 MB from the network; ' +
        'b: 2 hits (1 checked again), 1 misses, 1 failed, 1.00 MB from the cache, 0.50 MB from the network',
    )
  })
})
