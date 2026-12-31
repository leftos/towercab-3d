import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { createServer, request, type IncomingHttpHeaders, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { connect, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CachePolicy from 'http-cache-semantics'
import { countsOnceSent } from '../scripts/dev/stills/session'
import { webCacheSettingsFromEnv } from '../scripts/dev/webCache/config'
import { decode, encode, type StoredEntry } from '../scripts/dev/webCache/entry'
import { entryKey } from '../scripts/dev/webCache/key'
import { createWebCacheHandler } from '../scripts/dev/webCache/plugin'
import { formatWebCacheLine, type SharedCounts, type WebCacheCounts } from '../scripts/dev/webCache/report'
import { createSharedClient, createSharedStore, type SharedClient } from '../scripts/dev/webCache/shared/client'
import { runService, type RunOptions } from '../scripts/dev/webCache/shared/main'
import { createSharedService, type SharedService } from '../scripts/dev/webCache/shared/service'
import { createFolderStore, type FolderStore } from '../scripts/dev/webCache/store'
import { createWebCache, type WebCache } from '../scripts/dev/webCache/webCache'

const START = Date.UTC(2026, 0, 15, 12)
const TERRAIN = 'assets.ion.cesium.com/us-east-1/asset_depot/1/CesiumWorldTerrain/v1.2/9/5/7.terrain'
const HERE = '127.0.0.1'
const BUILDER = '100.64.0.7'
const STRANGER = '100.64.0.8'
/** Under the runner's limit for a case, so that what hangs is named */
const HANG_MS = 45_000

/** A timer of the code under test, which ends when the test moves the clock past it. */
interface Timer {
  at: number
  end: () => void
}

let dir: string
let clock: number
/** Where the service takes a request to come from */
let source: string
let servers: Server[]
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
  dir = mkdtempSync(join(tmpdir(), 'tc3d-web-cache-shared-'))
  clock = START
  source = BUILDER
  servers = []
  timers = new Set()
})

afterEach(async () => {
  for (const server of servers) server.closeAllConnections()
  await Promise.all(servers.map((server) => new Promise((done) => server.close(done))))
  rmSync(dir, { recursive: true, force: true })
})

async function listen(server: Server): Promise<number> {
  servers.push(server)
  await new Promise<void>((done) => server.listen(0, HERE, done))
  return (server.address() as AddressInfo).port
}

function folderStore(name: string, warnings: string[] = []): FolderStore {
  return createFolderStore({
    dir: join(dir, name),
    maxBytes: 2 ** 30,
    now: () => clock,
    warn: (message) => warnings.push(message),
    note: () => {},
    freeBytes: async () => 100 * 2 ** 30,
  })
}

interface ServiceRig extends SharedService {
  port: number
  store: FolderStore
  log: string[]
}

/** The service on the folder `pc`, taking every caller for `source`. */
async function serviceRig(store = folderStore('pc')): Promise<ServiceRig> {
  const log: string[] = []
  const service = createSharedService({
    store,
    address: HERE,
    allowed: [BUILDER],
    build: 'a-commit',
    maxBytes: 2 ** 30,
    now: () => clock,
    log: (line) => log.push(line),
    sourceOf: () => source,
  })
  return { ...service, port: await listen(service.server), store, log }
}

interface Call {
  method?: string
  path?: string
  /** Null leaves out a header every call has */
  headers?: Record<string, string | null>
  body?: Buffer
}

interface Answer {
  status: number
  body: Buffer
  headers: IncomingHttpHeaders
}

/** Asks the service as a builder does, but for what the call changes; a header's absence is part of a call. */
function ask(port: number, { method = 'GET', path = '/v1/status', headers = {}, body }: Call = {}): Promise<Answer> {
  const all = { host: `${HERE}:${port}`, 'x-tc3d-web-cache': '1', ...(body && { 'content-length': String(body.length) }), ...headers }
  const sent = Object.fromEntries(Object.entries(all).filter((header): header is [string, string] => header[1] !== null))
  return new Promise((done, fail) => {
    const req = request({ host: HERE, port, method, path, headers: sent, setHost: false, agent: false }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('end', () => {
        done({ status: res.statusCode ?? 0, body: Buffer.concat(chunks), headers: res.headers })
        req.destroy()
      })
    })
    req.on('error', fail)
    if (body) req.end(body)
    // An upload whose length was only announced stays open; its answer has to come without the body.
    else if (sent['content-length']) req.flushHeaders()
    else req.end()
  })
}

/** The status of a call, or 0 when the connection was dropped before any answer. */
async function statusOr0(answer: Promise<Answer>): Promise<number> {
  try {
    return (await answer).status
  } catch (error) {
    expect(['ECONNRESET', 'EPIPE', 'ECONNABORTED']).toContain((error as NodeJS.ErrnoException).code)
    return 0
  }
}

const KEY = entryKey(new URL(`https://${TERRAIN}`), [], {})
const pathOf = (key: string): string => `/v1/entries/${key}`

/** The policy of a plain fresh reply, as http-cache-semantics writes it. */
function policy(over: Record<string, unknown> = {}): Record<string, unknown> {
  const resh = { 'cache-control': 'max-age=3600', etag: '"one"' }
  const kept = { v: 1, t: clock, sh: false, ch: 0.1, imm: 86_400_000, icc: false, st: 200, resh, rescc: { 'max-age': '3600' } }
  return { ...kept, m: 'GET', u: KEY, a: true, reqh: null, reqcc: {}, ...over }
}

function entryBytes(over: Record<string, unknown> = {}, body = 'tile'): Buffer {
  return encode({ meta: { policy: policy(over) }, body: Buffer.from(body) })
}

function filesIn(name: string): string[] {
  const folder = join(dir, name)
  if (!existsSync(folder)) return []
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
}

describe('the service', () => {
  it('refusesEveryCallerButTheBuilders', async () => {
    const at = await serviceRig()
    const cases: [string, string, Record<string, string | null>, number][] = [
      ['a builder', BUILDER, {}, 404],
      ['a builder in the longer form', `::ffff:${BUILDER}`, {}, 404],
      ['another device', STRANGER, {}, 0],
      ['another device in the longer form', `::ffff:${STRANGER}`, {}, 0],
      ['an address that only begins alike', `${BUILDER}7`, {}, 0],
      ['no address', '', {}, 0],
      ['the PC itself', HERE, {}, 403],
      ['a rebound name', BUILDER, { host: `evil.example:${at.port}` }, 403],
      ['another port in Host', BUILDER, { host: `${HERE}:1` }, 403],
      ['a page', BUILDER, { origin: 'http://localhost:5174' }, 403],
      ['a page without an origin', BUILDER, { origin: 'null' }, 403],
      ['a page of the same site', BUILDER, { 'sec-fetch-site': 'same-origin' }, 403],
      ['a navigation', BUILDER, { 'sec-fetch-site': 'none' }, 403],
      ['no header of ours', BUILDER, { 'x-tc3d-web-cache': null }, 403],
      ['another value of it', BUILDER, { 'x-tc3d-web-cache': '2' }, 403],
    ]
    for (const [name, from, headers, status] of cases) {
      source = from
      const read = await statusOr0(ask(at.port, { path: pathOf(KEY), headers }))
      expect({ name, status: read }).toEqual({ name, status })
      if (status === 404) continue
      const written = await statusOr0(ask(at.port, { method: 'PUT', path: pathOf(KEY), headers, body: entryBytes() }))
      expect({ name, status: written, files: filesIn('pc') }).toEqual({ name, status, files: [] })
    }
    // The address is looked at again with each request, not only when the connection is made.
    source = BUILDER
    at.server.once('connection', () => {
      source = STRANGER
    })
    const answer = await ask(at.port, { path: pathOf(KEY) })
    expect([answer.status, answer.headers['x-tc3d-web-cache']]).toEqual([403, '1'])
  })

  it('strangersCannotUseUpTheConnections', async () => {
    const at = await serviceRig()
    source = STRANGER
    let seen = 0
    const all = new Promise<void>((done) => {
      const count = (): void => {
        if (++seen === 70) done()
      }
      at.server.on('connection', count).on('drop', count)
    })
    const sockets = Array.from({ length: 70 }, () => connect(at.port, HERE).on('error', () => {}))
    await all
    source = BUILDER
    expect(await statusOr0(ask(at.port))).toBe(200)
    for (const socket of sockets) socket.destroy()
    expect(at.log).toEqual([`refused ${STRANGER}: not a caller on the list`])
    source = STRANGER
    clock += 3_599_999
    expect(await statusOr0(ask(at.port))).toBe(0)
    expect(at.log).toHaveLength(1)
    clock += 1
    expect(await statusOr0(ask(at.port))).toBe(0)
    expect(at.log).toHaveLength(2)
  })

  it('ownAddressMayOnlyAskForStatus', async () => {
    const at = await serviceRig()
    at.setBytesAtStart(4096)
    source = `::ffff:${HERE}`
    expect((await ask(at.port)).status).toBe(200)
    source = HERE
    const status = await ask(at.port)
    expect(status.status).toBe(200)
    expect(JSON.parse(status.body.toString())).toMatchObject({
      api: 1,
      build: 'a-commit',
      startedAt: new Date(START).toISOString(),
      bytesAtStart: 4096,
      maxBytes: 2 ** 30,
      counts: { hits: 0, taken: 0, refused: 0 },
    })
    expect((await ask(at.port, { path: pathOf(KEY) })).status).toBe(403)
    expect((await ask(at.port, { method: 'PUT', path: pathOf(KEY), body: entryBytes() })).status).toBe(403)
    expect((await ask(at.port, { headers: { origin: 'http://localhost:5174' } })).status).toBe(403)
    expect(filesIn('pc')).toEqual([])
  })

  it('preflightGetsNoCorsHeader', async () => {
    const at = await serviceRig()
    const preflight = {
      origin: 'http://localhost:5174',
      'access-control-request-method': 'PUT',
      'access-control-request-headers': 'x-tc3d-web-cache',
      'access-control-request-private-network': 'true',
      'x-tc3d-web-cache': null,
    }
    const calls: Call[] = [{ method: 'OPTIONS', path: pathOf(KEY), headers: preflight }, { method: 'OPTIONS', path: pathOf(KEY) }, {}]
    for (const from of [BUILDER, HERE]) {
      source = from
      for (const call of calls) {
        const { headers } = await ask(at.port, call)
        expect(Object.keys(headers).filter((name) => name.startsWith('access-control'))).toEqual([])
      }
      expect((await ask(at.port, calls[0])).status).toBe(403)
    }
  })

  it('keyThatIsNotAHashNeverReachesTheDisk', async () => {
    const store = folderStore('pc')
    const read = vi.spyOn(store, 'readBytes')
    const write = vi.spyOn(store, 'writeBytes')
    const at = await serviceRig(store)
    const names = ['', '..', '../../secret', '%2e%2e%2fsecret', KEY.slice(1), `${KEY}0`, KEY.toUpperCase(), `${KEY}?x=1`, `${KEY}/`, `${KEY}%0a`]
    for (const name of names) {
      for (const call of [{}, { method: 'PUT', body: entryBytes() }]) {
        expect({ name, status: (await ask(at.port, { ...call, path: pathOf(name) })).status }).toEqual({ name, status: 400 })
      }
    }
    expect((await ask(at.port, { path: `/${KEY}` })).status).toBe(404)
    expect([read.mock.calls, write.mock.calls, filesIn('pc')]).toEqual([[], [], []])
  })

  it('refusesDamagedOversizedOrLengthlessEntries', async () => {
    const at = await serviceRig()
    const whole = entryBytes()
    const put = (body: Buffer | undefined, headers: Record<string, string> = {}): Promise<Answer> =>
      ask(at.port, { method: 'PUT', path: pathOf(KEY), headers, body })
    const damaged: [string, Buffer][] = [
      ['nothing', Buffer.alloc(0)],
      ['no head', Buffer.from('tile')],
      ['no JSON', Buffer.from('tile\n')],
      ['a head of null', Buffer.from('null\ntile')],
      ['cut short', whole.subarray(0, whole.length - 1)],
      ['another byte', Buffer.concat([whole.subarray(0, whole.length - 1), Buffer.from('X')])],
      ['more than its length', Buffer.concat([whole, Buffer.from('X')])],
      ['more in its head', Buffer.from(whole.toString().replace('{"v":1,', '{"v":1,"token":"SECRET",'))],
    ]
    for (const [name, body] of damaged) expect({ name, status: (await put(body)).status }).toEqual({ name, status: 400 })
    expect((await put(undefined, { 'content-length': String(32 * 2 ** 20 + 1) })).status).toBe(413)
    expect((await put(undefined, { 'transfer-encoding': 'chunked' })).status).toBe(411)
    expect(filesIn('pc')).toEqual([])
    expect((await put(whole)).status).toBe(204)
    const back = await ask(at.port, { path: pathOf(KEY) })
    expect([back.status, back.body.equals(whole)]).toEqual([200, true])
  })

  it('refusesNoStoreUnknownHeadersWrongKeyAndFutureEntries', async () => {
    const at = await serviceRig()
    const other = 'ab'.repeat(32)
    const text = (meta: unknown, body = ''): Buffer => encode({ meta, body: Buffer.from(body) })
    const cases: [string, Buffer, number][] = [
      ['no-store as a header', entryBytes({ resh: { 'cache-control': 'No-Store' } }), 400],
      ['no-store as a rule', entryBytes({ rescc: { 'no-store': true } }), 400],
      ['a request that forbids it', entryBytes({ reqcc: { 'no-store': true } }), 400],
      ['a cookie', entryBytes({ resh: { 'set-cookie': 'a=SECRET' } }), 400],
      ['a header that is no text', entryBytes({ resh: { etag: { a: 1 } } }), 400],
      ['a credential of the request', entryBytes({ reqh: { authorization: 'Bearer SECRET' } }), 400],
      ['a field more', entryBytes({ token: 'SECRET' }), 400],
      ['a field less', entryBytes({ rescc: undefined }), 400],
      ['another method', entryBytes({ m: 'POST' }), 400],
      ['another status', entryBytes({ st: 404 }), 400],
      ['an address for a name', entryBytes({ u: `https://${TERRAIN}` }), 400],
      ['another name', entryBytes({ u: other }), 400],
      ['over a minute ahead', entryBytes({ t: clock + 60_001 }), 400],
      ['a time that is none', entryBytes({ t: 'soon' }), 400],
      ['no policy', text({ policy: null }), 400],
      ['a note and a policy', text({ policy: policy(), vary: ['accept'] }), 400],
      ['a note with a body', text({ vary: ['accept'] }, 'tile'), 400],
      ['a note of nothing', text({ vary: [] }), 400],
      ['neither', text({ i: 1 }), 400],
      ['a minute ahead', entryBytes({ t: clock + 60_000 }), 204],
      ['a reply that varies', entryBytes({ u: other, resh: { vary: 'accept' }, reqh: { accept: 'image/*', 'x-cesium-client': 'a' } }), 204],
      ['a note', text({ vary: ['accept'] }), 204],
    ]
    for (const [name, body, status] of cases) {
      const answer = await ask(at.port, { method: 'PUT', path: pathOf(KEY), body })
      expect({ name, status: answer.status, files: filesIn('pc').length }).toEqual({ name, status, files: status === 204 ? 1 : 0 })
    }
  })

  it('uploadCutShortLeavesNoEntry', async () => {
    const at = await serviceRig()
    const whole = entryBytes()
    const headers = { host: `${HERE}:${at.port}`, 'x-tc3d-web-cache': '1', 'content-length': String(whole.length) }
    const arrived = new Promise((done) => at.server.once('request', done))
    const req = request({ host: HERE, port: at.port, method: 'PUT', path: pathOf(KEY), headers })
    const gone = new Promise((done) => req.once('error', done))
    req.write(whole.subarray(0, 20))
    await arrived
    req.destroy(new Error('the builder was stopped'))
    await gone
    await vi.waitFor(() => expect(at.log).toEqual([expect.stringContaining('broke off')]), HANG_MS)
    expect([filesIn('pc'), at.counts().taken]).toEqual([[], 0])
    expect((await ask(at.port, { path: pathOf(KEY) })).status).toBe(404)
  })

  it('logNamesNoKeyPathOrHeader', async () => {
    const at = await serviceRig()
    const headers = { origin: 'https://SECRET.example' }
    const refusals: Call[] = [
      { path: pathOf(KEY), headers },
      { path: pathOf('SECRET') },
      { path: '/SECRET' },
      { method: 'PUT', path: pathOf(KEY), body: Buffer.from('SECRET') },
      { method: 'PUT', path: pathOf(KEY), body: entryBytes({ resh: { 'x-SECRET': 'SECRET' } }) },
      { method: 'DELETE', path: pathOf(KEY) },
    ]
    for (const call of [...refusals, ...refusals]) await ask(at.port, call)
    expect(at.log).toHaveLength(refusals.length)
    for (const line of at.log) expect(line).toContain(`refused ${BUILDER}: `)
    clock += 60_000
    await ask(at.port, refusals[0])
    expect(at.log).toHaveLength(refusals.length + 1)
    writeFileSync(join(dir, 'pc'), 'a file where the folder belongs')
    expect((await ask(at.port, { method: 'PUT', path: pathOf(KEY), body: entryBytes() })).status).toBe(500)
    expect(at.log.at(-1)).toMatch(/\(E[A-Z]+\)$/)
    expect(at.log.join('\n')).not.toMatch(new RegExp(`SECRET|${KEY}|/v1|${dir.replaceAll('\\', '\\\\')}`, 'i'))
  })
})

describe('starting the service', () => {
  it('secondCopyExitsWithoutTouchingTheFolder', async () => {
    const log: string[] = []
    const addresses: string[] = []
    const shard = join(dir, 'pc', KEY.slice(0, 2))
    const leftover = join(shard, `${KEY}.${'0'.repeat(16)}.tmp`)
    mkdirSync(shard, { recursive: true })
    const leave = (): void => {
      writeFileSync(leftover, 'half')
      utimesSync(leftover, START / 1000 - 7200, START / 1000 - 7200)
    }
    const options: RunOptions = {
      address: HERE,
      port: 0,
      allowed: [BUILDER],
      build: 'a-commit',
      folder: { dir: join(dir, 'pc'), maxBytes: 2 ** 30 },
      log: (line) => log.push(line),
      now: () => clock,
      startTimer,
      addresses: () => addresses,
    }
    leave()
    const starting = runService(options)
    await vi.waitFor(() => expect(timers.size).toBe(1), HANG_MS)
    addresses.push(HERE)
    moveClock(5000)
    const first = await starting
    if (typeof first === 'number') throw new Error(`the first copy ended with ${first}`)
    servers.push(first.server)
    await vi.waitFor(() => expect(existsSync(leftover)).toBe(false), HANG_MS)

    leave()
    const { port } = first.server.address() as AddressInfo
    expect(await runService({ ...options, port })).toBe(0)
    const foreign = await listen(createServer((_req, res) => res.end('{"api":1}')))
    expect(await runService({ ...options, port: foreign })).toBe(1)
    expect(existsSync(leftover)).toBe(true)
    expect(log.join('\n')).not.toContain(dir)
  })

  it('runsFromItsCopiedFolderWithoutPackages', async () => {
    const source = resolve(__dirname, '../scripts/dev/webCache')
    const manifest = join(source, 'shared', 'package.json')
    const app = join(dir, 'app')
    cpSync(manifest, join(app, 'package.json'))
    for (const name of JSON.parse(readFileSync(manifest, 'utf8')).files) cpSync(join(source, name), join(app, name))
    const logFile = join(dir, 'service', 'service.log')
    const args = ['--address', HERE, '--port', '0', '--allow', BUILDER, '--build', 'a-commit', '--log', logFile]
    const child = spawn(process.execPath, [join(app, 'shared', 'main.ts'), ...args], {
      env: { ...process.env, TC3D_WEB_CACHE_DIR: join(dir, 'pc') },
      stdio: ['ignore', 'ignore', 'pipe'],
    })
    const ended = once(child, 'exit')
    let errors = ''
    child.stderr.on('data', (chunk: Buffer) => {
      errors += chunk
    })
    try {
      const said = vi.waitUntil(() => existsSync(logFile) && / started on 127\.0\.0\.1:(\d+)/.exec(readFileSync(logFile, 'utf8')), HANG_MS)
      const started = await Promise.race([said, ended])
      if (!started || !('input' in started)) throw new Error(`the copy ended: ${errors}`)
      const status = await ask(Number(started[1]))
      expect(status.status).toBe(200)
      expect(JSON.parse(status.body.toString())).toMatchObject({ api: 1, build: 'a-commit' })
    } finally {
      child.kill()
      await ended
    }
    const wrong = spawn(process.execPath, [join(app, 'shared', 'main.ts'), ...args], {
      env: { ...process.env, TC3D_WEB_CACHE_DIR: join(dir, 'pc'), TC3D_WEB_CACHE_MAX_GB: 'much' },
      stdio: 'ignore',
    })
    const refused = once(wrong, 'exit', { signal: AbortSignal.timeout(HANG_MS) })
    try {
      expect((await refused)[0]).toBe(1)
      expect(readFileSync(logFile, 'utf8')).toMatch(/TC3D_WEB_CACHE_MAX_GB.*\n$/)
    } finally {
      wrong.kill()
    }
  })
})

const FRESH = { 'cache-control': 'public, max-age=3600', etag: '"one"' }

function reply(body: string, headers: Record<string, string> = FRESH, status = 200): Response {
  const sent = { date: new Date(clock).toUTCString(), 'content-length': String(body.length), ...headers }
  return new Response(status === 304 ? null : body, { status, headers: sent })
}

interface Builder {
  cache: WebCache
  client: SharedClient
  upstream: ReturnType<typeof vi.fn<typeof fetch>>
  warnings: string[]
  said: string[]
  /** Loads an address and waits until the own folder has what is kept of it; its uploads may still be on their way */
  load: (address?: string, headers?: Record<string, string>) => Promise<string>
}

/** The web cache of a dev server on a builder, with a folder of its own and the service at a port of this machine. */
function builder(name: string, port: number, answer: () => Response = () => reply('tile')): Builder {
  const warnings: string[] = []
  const said: string[] = []
  const warn = (message: string): number => warnings.push(message)
  const client = createSharedClient({ host: HERE, port, now: () => clock, startTimer, say: (line) => said.push(line) })
  const store = createSharedStore(folderStore(name, warnings), client, warn)
  const upstream = vi.fn<typeof fetch>(async (_url, init) => {
    // Refuses, as the real one does, a header that is none
    new Headers(init?.headers)
    return answer()
  })
  const cache = createWebCache({ store, fetch: upstream, now: () => clock, startTimer, warn })
  const load = async (address = TERRAIN, headers: Record<string, string> = {}): Promise<string> => {
    const { body } = await cache.answer(new URL(`https://${address}`), headers)
    await cache.idle()
    return body.toString()
  }
  return { cache, client, upstream, warnings, said, load }
}

const until = (client: SharedClient, counts: Partial<SharedCounts>): Promise<void> =>
  vi.waitFor(() => expect(client.counts()).toMatchObject(counts), HANG_MS)

interface Fake {
  port: number
  /** The method and path of every request but the status */
  asked: string[]
}

/** A server that gives the service's status, and hands every other request to `answer`. */
async function fakeService(answer: (req: IncomingMessage, res: ServerResponse) => void, now = () => clock): Promise<Fake> {
  const asked: string[] = []
  const server = createServer((req, res) => {
    res.setHeader('x-tc3d-web-cache', '1')
    res.setHeader('date', new Date(now()).toUTCString())
    if (req.url === '/v1/status') {
      res.end('{"api":1}')
      return
    }
    asked.push(`${req.method} ${req.url}`)
    answer(req, res)
  })
  return { port: await listen(server), asked }
}

function answerWith(res: ServerResponse, status: number, body: Buffer | string = ''): void {
  res.statusCode = status
  res.end(body)
}

/** What the page gets of an address, through the dev server's own route. */
async function pageLoads({ cache, client }: Builder, address = TERRAIN): Promise<[number, string]> {
  const handler = createWebCacheHandler(cache, () => ({ hosts: cache.tallies(), shared: client.counts() }))
  const port = await listen(createServer((req, res) => void handler(req, res, () => res.end())))
  const headers = { host: `localhost:${port}`, 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors' }
  const { status, body } = await ask(port, { path: `/api/web-cache/${address}`, headers })
  await cache.idle()
  return [status, body.toString()]
}

const ASSET = 'assets.ion.cesium.com/'

describe('a builder', () => {
  it('entryFromOneBuilderIsServedToAnotherWithoutUpstream', async () => {
    const at = await serviceRig()
    const varied = { ...FRESH, vary: 'Accept' }
    const one = builder('one', at.port, () => reply('tile', varied))
    expect(await one.load(TERRAIN, { accept: 'image/*' })).toBe('tile')
    await until(one.client, { sent: 2, notSent: 0 })
    const two = builder('two', at.port, () => reply('', FRESH, 304))
    expect(await two.load(TERRAIN, { accept: 'image/*' })).toBe('tile')
    expect(two.upstream).not.toHaveBeenCalled()
    expect(two.client.counts()).toMatchObject({ hits: 2, sent: 0, away: null })

    // Past its time, the entry is asked about once, and what upstream confirmed serves the next builder.
    clock += 2 * 3_600_000
    expect(await two.load(TERRAIN, { accept: 'image/*' })).toBe('tile')
    expect(two.upstream).toHaveBeenCalledTimes(1)
    await until(two.client, { sent: 1 })
    const three = builder('three', at.port)
    expect(await three.load(TERRAIN, { accept: 'image/*' })).toBe('tile')
    expect(three.upstream).not.toHaveBeenCalled()
    expect(at.log).toEqual([])
  })

  it('ownFolderAnswersWithoutAskingTheService', async () => {
    const at = await fakeService((req, res) => answerWith(res, req.method === 'PUT' ? 204 : 404))
    const one = builder('one', at.port)
    await one.load()
    await until(one.client, { sent: 1 })
    expect(at.asked).toEqual([`GET ${pathOf(KEY)}`, `PUT ${pathOf(KEY)}`])
    expect(await one.load()).toBe('tile')
    expect(at.asked).toHaveLength(2)
    expect(one.upstream).toHaveBeenCalledTimes(1)
  })

  it('serviceHitIsKeptInTheOwnFolder', async () => {
    const at = await fakeService((_req, res) => answerWith(res, 200, entryBytes()))
    expect(await builder('one', at.port).load()).toBe('tile')
    const later = builder('one', at.port)
    expect(await later.load()).toBe('tile')
    expect(later.upstream).not.toHaveBeenCalled()
    expect(at.asked).toEqual([`GET ${pathOf(KEY)}`])
  })

  it('hungServiceReleasesAllWaitingReadsAndIsNotAskedAgain', async () => {
    const at = await fakeService(() => {})
    const one = builder('one', at.port)
    const loads = ['a', 'b', 'c'].map((name) => one.load(ASSET + name))
    await vi.waitFor(() => expect(at.asked).toHaveLength(3), HANG_MS)
    moveClock(999)
    expect(one.client.counts().away).toBeNull()
    // These have nearly all of their own time left when the first three give up.
    loads.push(...['d', 'e', 'f'].map((name) => one.load(ASSET + name)))
    await vi.waitFor(() => expect(at.asked).toHaveLength(6), HANG_MS)
    moveClock(1)
    expect(await Promise.all(loads)).toEqual(Array(6).fill('tile'))
    expect(await one.load(`${ASSET}g`)).toBe('tile')
    expect(at.asked).toHaveLength(6)
    expect(one.client.counts()).toMatchObject({ away: 'no answer', requests: 6, notSent: 7 })
    expect(one.said).toEqual([expect.stringContaining('away (no answer)')])
    expect([one.warnings, timers.size]).toEqual([[], 0])
  })

  it('slowServiceIsLeftOnceItsAllowanceIsSpent', async () => {
    let delay = 25
    const at = await fakeService((req, res) => {
      if (req.method === 'GET') clock += delay
      answerWith(res, req.method === 'PUT' ? 204 : 404)
    })
    const one = builder('one', at.port)
    let loaded = 0
    const loadSome = async (count: number): Promise<void> => {
      for (let i = 0; i < count; i++) await one.load(ASSET + loaded++)
    }
    await loadSome(50)
    delay = 825
    await loadSome(12)
    expect(one.client.counts().away).toBeNull()
    await loadSome(1)
    expect(one.client.counts()).toMatchObject({ away: 'slow', waitedMs: 50 * 25 + 13 * 825 })

    const dripping = await fakeService((_req, res) => res.write('{'))
    const two = builder('two', dripping.port)
    const load = two.load()
    // The headers have arrived once only the timer of the whole read is left.
    await vi.waitFor(() => expect([dripping.asked.length, timers.size]).toEqual([1, 1]), HANG_MS)
    moveClock(5000)
    expect(await load).toBe('tile')
    expect(two.client.counts().away).toBe('slow')
  })

  it('damagedReplyIsAMiss', async () => {
    const whole = entryBytes()
    const cases: [string, (res: ServerResponse) => void, SharedCounts['away']][] = [
      ['damaged', (res) => answerWith(res, 200, whole.subarray(0, whole.length - 1)), null],
      ['no entry', (res) => answerWith(res, 200, '<html>'), null],
      ['under another name', (res) => answerWith(res, 200, entryBytes({ u: 'ab'.repeat(32) })), null],
      ['from the future', (res) => answerWith(res, 200, entryBytes({ t: clock + 60_001 })), null],
      ['a fault', (res) => answerWith(res, 500, whole), null],
      ['cut off', (res) => res.writeHead(200, { 'content-length': whole.length }).write(whole.subarray(0, 9), () => res.destroy()), 'no answer'],
    ]
    for (const [name, answer, away] of cases) {
      const at = await fakeService((req, res) => (req.method === 'PUT' ? answerWith(res, 204) : answer(res)))
      const one = builder(name, at.port, () => reply('from upstream'))
      expect({ name, body: await one.load() }).toEqual({ name, body: 'from upstream' })
      expect({ name, ...one.client.counts() }).toMatchObject({ name, hits: 0, away })
      expect({ name, warnings: one.warnings }).toEqual({ name, warnings: [] })
    }
  })

  it('entryThatCannotBeUsedIsAMissOnEveryPath', async () => {
    const resh = { 'cache-control': 'max-age=3600' }
    const past = { t: START - 7_200_000, rescc: { 'max-age': '60' } }
    const bad: [string, Record<string, unknown>][] = [
      ['varies by nothing known', { resh: { ...resh, vary: 'accept' }, reqh: null }],
      ['a type of two lines', { resh: { ...resh, 'content-type': 'text/html\r\nx: y' } }],
      ['a tag of two lines, past its time', { ...past, resh: { 'cache-control': 'max-age=60', etag: '"a\nb"' } }],
      ['varies by no name', { resh: { ...resh, vary: 'accept, a b' }, reqh: { accept: 'a' } }],
      ['a request of two lines', { resh: { ...resh, vary: 'accept' }, reqh: { accept: 'a\nb' } }],
    ]
    const at = await serviceRig()
    const strange = (bytes: Buffer): Promise<Fake> =>
      fakeService((req, res) => (req.method === 'PUT' ? answerWith(res, 204) : answerWith(res, 200, bytes)))
    for (const [name, over] of bad) {
      const bytes = entryBytes(over)
      expect({ name, status: (await ask(at.port, { method: 'PUT', path: pathOf(KEY), body: bytes })).status }).toEqual({ name, status: 400 })

      const own = `own, ${name}`
      await folderStore(own).writeBytes(KEY, bytes)
      const one = builder(own, at.port, () => reply('from upstream'))
      for (let i = 0; i < 2; i++) expect({ name, page: await pageLoads(one) }).toEqual({ name, page: [200, 'from upstream'] })
      expect({ name, calls: one.upstream.mock.calls.length, warnings: one.warnings.length }).toEqual({ name, calls: 1, warnings: 1 })
      await until(one.client, { sent: 1 })
      rmSync(join(dir, 'pc'), { recursive: true })

      const two = builder(`strange, ${name}`, (await strange(bytes)).port, () => reply('from upstream'))
      for (let i = 0; i < 2; i++) expect({ name, page: await pageLoads(two) }).toEqual({ name, page: [200, 'from upstream'] })
      expect({ name, calls: two.upstream.mock.calls.length, warnings: two.warnings }).toEqual({ name, calls: 1, warnings: [] })
    }
  })

  it('policyThatThrowsIsAMissAndIsLogged', async () => {
    const at = await fakeService((req, res) => answerWith(res, req.method === 'PUT' ? 204 : 404))
    await folderStore('one').writeBytes(KEY, entryBytes())
    const one = builder('one', at.port, () => reply('from upstream'))
    const evaluate = vi.spyOn(CachePolicy.prototype, 'evaluateRequest').mockImplementation(() => {
      throw new Error('SECRET')
    })
    try {
      expect(await pageLoads(one)).toEqual([200, 'from upstream'])
    } finally {
      evaluate.mockRestore()
    }
    expect(one.warnings).toEqual([expect.not.stringContaining('SECRET')])
    expect(await pageLoads(one)).toEqual([200, 'from upstream'])
    expect(one.upstream).toHaveBeenCalledTimes(1)
  })

  it('nothingIsSentBeforeTheServiceIsKnown', async () => {
    const asked: string[] = []
    const held: ServerResponse[] = []
    const port = await listen(
      createServer((req, res) => {
        asked.push(req.url ?? '')
        held.push(res)
      }),
    )
    const one = builder('one', port)
    const load = one.load()
    one.client.send(KEY, { meta: { vary: ['accept'] }, body: Buffer.alloc(0) })
    await vi.waitFor(() => expect(held).toHaveLength(1), HANG_MS)
    answerWith(held[0], 200, '{"api":1}')
    expect(await load).toBe('tile')
    expect(asked).toEqual(['/v1/status'])
    expect(one.client.counts()).toMatchObject({ away: 'not our service', requests: 0, sent: 0, notSent: 2 })

    const two = builder('two', port)
    const waiting = two.load()
    await vi.waitFor(() => expect(held).toHaveLength(2), HANG_MS)
    moveClock(2000)
    expect(await waiting).toBe('tile')
    expect([asked.length, two.client.counts().away]).toEqual([2, 'no answer'])
  })

  it('clockApartKeepsTheClientAway', async () => {
    for (const apart of [-61_000, -60_000, 60_000, 61_000]) {
      const at = await fakeService((_req, res) => answerWith(res, 404), () => clock + apart)
      const one = builder(String(apart), at.port)
      await one.load()
      const isAway = Math.abs(apart) > 60_000
      expect({ apart, away: one.client.counts().away }).toEqual({ apart, away: isAway ? 'clock' : null })
      expect({ apart, isAsked: at.asked.length > 0 }).toEqual({ apart, isAsked: !isAway })
    }
  })

  it('failedUploadNeverReachesThePage', async () => {
    const cases: [string, (res: ServerResponse) => void, SharedCounts['away']][] = [
      ['a refusal', (res) => answerWith(res, 400), null],
      ['a fault', (res) => answerWith(res, 500), null],
      ['a dropped connection', (res) => res.destroy(), 'no answer'],
      ['no answer', () => {}, null],
    ]
    for (const [name, answer, away] of cases) {
      const at = await fakeService((req, res) => (req.method === 'PUT' ? answer(res) : answerWith(res, 404)))
      const one = builder(name, at.port)
      expect(await one.load()).toBe('tile')
      if (name === 'no answer') {
        await vi.waitFor(() => expect(at.asked).toHaveLength(2), HANG_MS)
        moveClock(10_000)
      }
      await until(one.client, { notSent: 1, sent: 0, away })
      expect(await one.load()).toBe('tile')
      expect({ name, warnings: one.warnings, calls: one.upstream.mock.calls.length }).toEqual({ name, warnings: [], calls: 1 })
    }
  })

  it('uploadsOnTheirWayAreCountedAndWaitedFor', async () => {
    const at = await fakeService((req, res) => (req.method === 'PUT' ? undefined : answerWith(res, 404)))
    const one = builder('one', at.port)
    for (let i = 0; i < 6; i++) await one.load(ASSET + i)
    expect(one.client.counts()).toMatchObject({ pending: 6, sent: 0, notSent: 0 })
    one.client.stop()
    expect(one.client.counts()).toMatchObject({ pending: 0, sent: 0, notSent: 6 })
    await vi.waitFor(() => expect(timers.size).toBe(0), HANG_MS)
    expect(one.client.counts()).toMatchObject({ pending: 0, notSent: 6 })

    const countsOf = (pending: number): WebCacheCounts => ({ hosts: [], shared: { ...one.client.counts(), pending } })
    const cases: [string, number[], left: number, waitedMs: number][] = [
      ['none', [0], 0, 0],
      ['some', [6, 2, 0], 0, 500],
      ['a service that hangs', [6], 6, 10_000],
    ]
    for (const [name, pending, left, waitedMs] of cases) {
      const startedAt = clock
      const read = async (): Promise<WebCacheCounts> => countsOf(pending.length > 1 ? (pending.shift() ?? 0) : pending[0])
      const sleep = async (ms: number): Promise<void> => {
        clock += ms
      }
      const counts = await countsOnceSent(read, { now: () => clock, sleep })
      expect({ name, left: counts.shared?.pending, waitedMs: clock - startedAt }).toEqual({ name, left, waitedMs })
    }
    expect((await countsOnceSent(async () => ({ hosts: [], shared: null }), { now: () => clock, sleep: async () => {} })).shared).toBeNull()
  })

  it('noCredentialTravels', async () => {
    const travelled: string[] = []
    const at = await fakeService((req, res) => {
      const chunks: Buffer[] = [Buffer.from(`${req.url} ${req.rawHeaders}`)]
      req.on('data', (chunk: Buffer) => chunks.push(chunk))
      req.on('end', () => {
        travelled.push(Buffer.concat(chunks).toString('latin1'))
        answerWith(res, req.method === 'PUT' ? 204 : 404)
      })
    })
    const bodies = ['tile', '{"tiles":"?access_token=SECRET-query"}']
    const one = builder('one', at.port, () => reply(bodies.shift() ?? '', { ...FRESH, vary: 'Authorization, Accept' }))
    const query = '?access_token=SECRET-query&key=SECRET-key&session=SECRET-session'
    const headers = { authorization: 'Bearer SECRET-header', accept: 'image/*', referer: 'http://localhost:1/?token=SECRET' }
    await one.load(`${ASSET}tile${query}`, headers)
    await one.load(`${ASSET}echo${query}`, headers)
    await until(one.client, { sent: 2 })
    expect(travelled).toHaveLength(4)
    // A body kept before anyone knew its credential is not sent on once a request carries that one.
    const answers = [reply('{"for":"SECRET-later"}'), reply('', FRESH, 304)]
    const two = builder('two', at.port, () => answers.shift() ?? reply('more'))
    two.client.stop()
    await two.load(`${ASSET}later`)
    clock += 7_200_000
    const three = builder('two', at.port, () => answers.shift() ?? reply('more'))
    expect(await three.load(`${ASSET}later?key=SECRET-later`)).toContain('SECRET-later')
    expect(three.client.counts()).toMatchObject({ pending: 0, sent: 0, notSent: 0 })
    expect(travelled).toHaveLength(4)
    expect(travelled.join('\n')).not.toMatch(/SECRET|assets\.ion/)
  })

  it('endLineSaysWhyTheServiceWasLeft', async () => {
    const at = await serviceRig()
    const dead = await listen(createServer())
    await new Promise((done) => servers.pop()?.close(done))
    const statusOf = (status: number, body: string, marker = '1') =>
      listen(
        createServer((_req, res) => {
          res.setHeader('x-tc3d-web-cache', marker)
          res.setHeader('date', new Date(clock).toUTCString())
          answerWith(res, status, body)
        }),
      )
    const cases: [number, SharedCounts['away'], requests?: number][] = [
      [dead, 'no answer'],
      // The PC itself: its status is given, its reads are not
      [at.port, 'refused', 1],
      [await statusOf(200, '{"api":2}'), 'version'],
      [await statusOf(404, '{}'), 'version'],
      [await statusOf(200, 'hello'), 'version'],
      [await statusOf(200, '{"api":1}', 'other'), 'not our service'],
    ]
    source = HERE
    for (const [i, [port, away, requests = 0]] of cases.entries()) {
      const one = builder(String(i), port)
      expect(await one.load()).toBe('tile')
      const line = formatWebCacheLine({ hosts: [], shared: one.client.counts() })
      expect(line).toContain(`; shared: away after ${requests} requests (${away})`)
      expect(one.said).toEqual([expect.stringContaining(`away (${away})`)])
    }
    const shared: SharedCounts = { hits: 812, sent: 143, notSent: 2, requests: 900, waitedMs: 1949, pending: 4, away: null }
    expect(formatWebCacheLine({ hosts: [], shared })).toContain('; shared: 812 hits, 143 sent, 2 not sent, 4 waiting, 1.9 s waited')
    expect(formatWebCacheLine({ hosts: [], shared: { ...shared, pending: 0 } })).toContain(' 2 not sent, 1.9 s waited')
    expect(formatWebCacheLine({ hosts: [], shared: { ...shared, away: 'slow' } })).toContain('; shared: away after 900 requests (slow)')
    expect(formatWebCacheLine({ hosts: [], shared: null })).toContain('; shared: not set')
  })

  it('urlOffTheTailnetIsRefused', () => {
    const settings = (url: string) => webCacheSettingsFromEnv({ TC3D_WEB_CACHE_DIR: dir, TC3D_WEB_CACHE_URL: url })
    expect(settings('http://100.64.0.9:48765')?.shared).toEqual({ host: '100.64.0.9', port: 48765 })
    expect(settings(' http://100.127.255.255:1/ ')?.shared).toEqual({ host: '100.127.255.255', port: 1 })
    expect(settings('')?.shared).toBeNull()
    const wrong = [
      'https://100.64.0.9:48765',
      'http://100.64.0.9',
      'http://100.64.0.9:0',
      'http://100.64.0.9:65536',
      'http://100.63.255.255:48765',
      'http://100.128.0.0:48765',
      'http://192.168.0.9:48765',
      'http://127.0.0.1:48765',
      'http://100.64.0.999:48765',
      'http://a-machine:48765',
      'http://SECRET@100.64.0.9:48765',
      'http://100.64.0.9:48765/v1',
      'http://100.64.0.9:48765?key=SECRET',
      'SECRET',
    ]
    for (const url of wrong) {
      expect(() => settings(url), url).toThrow('TC3D_WEB_CACHE_URL')
      expect(() => settings(url), url).not.toThrow(/SECRET/)
    }
    expect(webCacheSettingsFromEnv({ TC3D_WEB_CACHE: 'off', TC3D_WEB_CACHE_URL: 'SECRET' })).toBeNull()
  })
})

/** The names and the bytes that both sides, on machines of different ages, have to agree on. */
const PINNED_VARY = '292eb4895297fe909cbb19d3740e4f07216419c20223e2379eaa3c9eb15b40be'
const PINNED: [string, string][] = [
  [
    'db0f4ef741a4c146c5db4da5216b22cc7baa366bf8eadabde5591047019ea083',
    '{"v":1,"length":4,"sha256":"c17265bb0c076e9776e3d8e35bf6a0e593b165dbd72ed3b457661d67c5fea99b","meta":{"policy":' +
      '{"v":1,"t":1768478400000,"sh":false,"ch":0.1,"imm":86400000,"icc":false,"st":200,' +
      '"resh":{"cache-control":"max-age=60","content-type":"text/plain;charset=UTF-8","vary":"accept"},"rescc":{"max-age":"60"},' +
      `"m":"GET","u":"${PINNED_VARY}","a":true,"reqh":{"accept":"image/*"},"reqcc":{}}}}\ntile`,
  ],
  [
    PINNED_VARY,
    '{"v":1,"length":0,"sha256":"e52e0ebd941219c62d9e0e3df9cfc4b782b945355ce03286cd3d38fd33aff169","meta":{"vary":["accept"]}}\n',
  ],
]

describe('both sides', () => {
  it('keyAndEntryFormatArePinned', async () => {
    const kept: [string, string][] = []
    const cache = createWebCache({
      store: {
        read: async () => null,
        write: async (key: string, entry: StoredEntry) => {
          kept.push([key, encode(entry).toString()])
        },
      },
      fetch: async () => new Response('tile', { headers: { 'cache-control': 'max-age=60', 'content-length': '4', vary: 'Accept' } }),
      startTimer: () => () => {},
      now: () => START,
      warn: () => {},
    })
    await cache.answer(new URL(`https://${TERRAIN}?v=1&key=SECRET`), { accept: 'image/*' })
    await cache.idle()
    // A red here is another name or format: ENTRY_VERSION goes up with it, and then these.
    expect(kept).toEqual(PINNED)
    for (const [, text] of kept) expect(decode(Buffer.from(text))).not.toBeNull()
  })

  it('serviceAndDevServerShareOneFolder', async () => {
    const limit = 12 * 4096
    const over = { dir: join(dir, 'pc'), maxBytes: limit, now: () => clock, warn: () => {}, note: () => {}, freeBytes: async () => 2 ** 40 }
    const [devServer, ofService] = [createFolderStore(over), createFolderStore(over)]
    const at = await serviceRig(ofService)
    const keys = Array.from({ length: 24 }, (_, i) => entryKey(new URL(`https://${ASSET}${i}`), [], {}))
    const entryOf = (key: string): StoredEntry => ({ meta: { policy: policy({ u: key }) }, body: Buffer.from(key.repeat(50)) })
    const isWhole = (key: string, entry: StoredEntry | null): boolean => entry === null || entry.body.equals(entryOf(key).body)

    await devServer.write(keys[0], entryOf(keys[0]))
    const first = await ask(at.port, { path: pathOf(keys[0]) })
    expect([first.status, isWhole(keys[0], decode(first.body))]).toEqual([200, true])

    /** Windows may refuse a file that another store renames or prunes just then; the entry is then not kept. */
    const orRefused = async (writing: Promise<void>): Promise<void> => {
      try {
        await writing
      } catch (error) {
        expect(['EPERM', 'EACCES', 'EBUSY', 'ENOENT']).toContain((error as NodeJS.ErrnoException).code)
      }
    }
    const statuses: number[] = []
    const work = keys.map(async (key, i) => {
      const other = keys[(i + 1) % keys.length]
      const [written, served, entry] = await Promise.all([
        ask(at.port, { method: 'PUT', path: pathOf(key), body: encode(entryOf(key)) }),
        ask(at.port, { path: pathOf(key) }),
        devServer.read(key),
        orRefused(devServer.write(other, entryOf(other))),
        i % 6 === 0 ? devServer.start() : null,
      ])
      statuses.push(written.status)
      const received = served.status === 200 ? decode(served.body) : null
      expect([served.status === 200, isWhole(key, received), isWhole(key, entry)]).toEqual([received !== null, true, true])
    })
    await Promise.all(work)
    expect(statuses).toContain(204)
    expect(statuses.filter((status) => status !== 204 && status !== 500)).toEqual([])
    expect(await devServer.start()).toBeLessThanOrEqual(limit)
    const left = filesIn('pc')
    expect(left.length).toBeGreaterThan(0)
    expect(left.filter((path) => decode(readFileSync(path)) === null)).toEqual([])
  })
})
