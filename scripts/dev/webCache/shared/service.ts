import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import type { Socket } from 'node:net'
import { decode, ENTRY_VERSION, entryRefusal, isEntryKey } from '../entry.ts'
import { errorCode } from '../store.ts'
import type { FolderStore } from '../store.ts'

/** The version of the paths and answers below; what an entry holds has its own, in its name. */
export const SERVICE_API = 1
/** On every request and every answer: a page cannot send it unasked, and no other program's 404 passes for a miss. */
export const MARKER = 'x-tc3d-web-cache'
export const MARKER_VALUE = '1'
export const STATUS_PATH = '/v1/status'
export const ENTRIES_PATH = '/v1/entries/'

const MB = 2 ** 20
/** Over three times the largest entry seen, 9 MB */
export const MAX_ENTRY_BYTES = 32 * MB
const MAX_UPLOADING_BYTES = 128 * MB
const MAX_CONNECTIONS = 64
const HEADERS_TIMEOUT_MS = 5000
const REQUEST_TIMEOUT_MS = 30_000
const MINUTE_MS = 60_000
const HOUR_MS = 3_600_000

export interface ServiceCounts {
  hits: number
  misses: number
  taken: number
  takenBytes: number
  refused: number
  faults: number
}

export interface ServiceOptions {
  store: Pick<FolderStore, 'readBytes' | 'writeBytes'>
  /** The address the service listens on, whose own programs may ask for the status only */
  address: string
  /** The callers that may read and write */
  allowed: readonly string[]
  /** The commit the service was copied from */
  build: string
  maxBytes: number
  now: () => number
  log: (line: string) => void
  /** The address a connection comes from */
  sourceOf: (socket: Socket) => string | undefined
}

export interface SharedService {
  server: Server
  counts: () => ServiceCounts
  /** Tells the status what the folder held when it was looked through */
  setBytesAtStart: (bytes: number) => void
}

/** Passes each line on at most once in a time, a minute unless told otherwise. */
export function atMostOnce(log: (line: string) => void, now: () => number, everyMs = MINUTE_MS): (line: string) => void {
  const said = new Map<string, number>()
  return (line) => {
    for (const [text, at] of said) if (now() - at >= everyMs) said.delete(text)
    if (said.has(line)) return
    said.set(line, now())
    log(line)
  }
}

const NOT_LISTED = 'not a caller on the list'

/** An address as the list has it: a socket may give an IPv4 address in its IPv6 form. */
function plainAddress(address: string | undefined): string {
  return (address ?? '').replace(/^::ffff:/i, '')
}

/** Why a request is not one a builder's program makes, or null. A page is told from one by what its browser adds. */
function shapeRefusal({ headers, socket }: IncomingMessage, address: string): string | null {
  if (headers.host !== `${address}:${socket.localPort}`) return 'another name for this service'
  if (headers.origin !== undefined || headers['sec-fetch-site'] !== undefined) return 'a call from a page'
  return headers[MARKER] === MARKER_VALUE ? null : 'not a call of the web cache'
}

/** The length a request says its body has, or null when it says none. */
function lengthOf(req: IncomingMessage): number | null {
  const length = req.headers['content-length']
  return length === undefined ? null : Number(length)
}

async function bodyOf(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks)
}

class Service {
  private readonly options: ServiceOptions
  private readonly say: (line: string) => void
  private readonly sayHourly: (line: string) => void
  private readonly startedAt: string
  private readonly counts: ServiceCounts = { hits: 0, misses: 0, taken: 0, takenBytes: 0, refused: 0, faults: 0 }
  private bytesAtStart: number | null = null
  private uploading = 0

  constructor(options: ServiceOptions) {
    this.options = options
    this.say = atMostOnce(options.log, options.now)
    this.sayHourly = atMostOnce(options.log, options.now, HOUR_MS)
    this.startedAt = new Date(options.now()).toISOString()
  }

  tally(): ServiceCounts {
    return { ...this.counts }
  }

  setBytesAtStart(bytes: number): void {
    this.bytesAtStart = bytes
  }

  /** Who is at the other end of a connection: this PC, a listed caller, or null for anyone else. */
  private callerOf(socket: Socket): 'own' | 'listed' | null {
    const { address, allowed, sourceOf } = this.options
    const source = plainAddress(sourceOf(socket))
    if (source === address) return 'own'
    return allowed.includes(source) ? 'listed' : null
  }

  /** Drops the connection of a stranger at once, so that strangers cannot use up those there are. */
  admit(socket: Socket): void {
    if (this.callerOf(socket) !== null) return
    this.counts.refused += 1
    this.sayHourly(`refused ${this.nameOf(socket)}: ${NOT_LISTED}`)
    socket.destroy()
  }

  private nameOf(socket: Socket): string {
    return plainAddress(this.options.sourceOf(socket)) || 'a caller that is gone'
  }

  /** Answers one request; the log and the answer name no key, path or header of it. */
  async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    res.setHeader(MARKER, MARKER_VALUE)
    res.setHeader('Date', new Date(this.options.now()).toUTCString())
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    try {
      const refusal = this.callerRefusal(req)
      if (refusal) this.refuse(req, res, 403, refusal)
      else await this.route(req, res)
    } catch (error) {
      this.counts.faults += 1
      this.say(`could not answer a request (${errorCode(error)})`)
      this.send(res, 500, { error: 'The service failed' })
    }
  }

  /** Why the caller is refused, or null. */
  private callerRefusal(req: IncomingMessage): string | null {
    const caller = this.callerOf(req.socket)
    if (caller === null) return NOT_LISTED
    if (caller === 'own' && req.url !== STATUS_PATH) return 'this PC may ask for the status only'
    return shapeRefusal(req, this.options.address)
  }

  private async route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const path = req.url ?? '/'
    if (path === STATUS_PATH) {
      if (req.method === 'GET') this.send(res, 200, this.status())
      else this.refuse(req, res, 405, 'the status is only read')
      return
    }
    if (!path.startsWith(ENTRIES_PATH)) {
      this.refuse(req, res, 404, 'no such path')
      return
    }
    const key = path.slice(ENTRIES_PATH.length)
    if (!isEntryKey(key)) this.refuse(req, res, 400, 'not the name of an entry')
    else if (req.method === 'GET') await this.give(res, key)
    else if (req.method === 'PUT') await this.take(req, res, key)
    else this.refuse(req, res, 405, 'entries are read and written only')
  }

  private status(): Record<string, unknown> {
    const { build, maxBytes } = this.options
    const { startedAt, bytesAtStart, counts } = this
    return { api: SERVICE_API, entryVersion: ENTRY_VERSION, build, startedAt, bytesAtStart, maxBytes, counts }
  }

  private async give(res: ServerResponse, key: string): Promise<void> {
    const bytes = await this.options.store.readBytes(key)
    if (bytes === null || bytes.length > MAX_ENTRY_BYTES) {
      this.counts.misses += 1
      this.send(res, 404, { error: 'No such entry' })
      return
    }
    this.counts.hits += 1
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': bytes.length })
    res.end(bytes)
  }

  private async take(req: IncomingMessage, res: ServerResponse, key: string): Promise<void> {
    const length = lengthOf(req)
    if (length === null) {
      this.refuse(req, res, 411, 'an upload that does not say its length')
      return
    }
    if (length > MAX_ENTRY_BYTES) {
      this.refuse(req, res, 413, 'an upload over the size limit')
      return
    }
    if (this.uploading + length > MAX_UPLOADING_BYTES) {
      this.refuse(req, res, 503, 'too many uploads at once')
      return
    }
    this.uploading += length
    try {
      await this.keep(req, res, key)
    } finally {
      this.uploading -= length
    }
  }

  private async keep(req: IncomingMessage, res: ServerResponse, key: string): Promise<void> {
    let bytes: Buffer
    try {
      bytes = await bodyOf(req)
    } catch (error) {
      // The caller is gone, so nobody is left to answer.
      this.say(`an upload broke off (${errorCode(error)})`)
      res.destroy()
      return
    }
    const entry = decode(bytes)
    const refusal = entry ? entryRefusal(key, entry, this.options.now()) : 'a damaged entry'
    if (refusal) {
      this.refuse(req, res, 400, refusal)
      return
    }
    await this.options.store.writeBytes(key, bytes)
    this.counts.taken += 1
    this.counts.takenBytes += bytes.length
    res.writeHead(204)
    res.end()
  }

  private refuse(req: IncomingMessage, res: ServerResponse, status: number, reason: string): void {
    this.counts.refused += 1
    this.say(`refused ${this.nameOf(req.socket)}: ${reason}`)
    // What is still coming is read and dropped, or the caller would see a reset in place of the answer.
    req.resume()
    this.send(res, status, { error: reason })
  }

  private send(res: ServerResponse, status: number, body: unknown): void {
    if (res.headersSent) {
      res.destroy()
      return
    }
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify(body))
  }
}

/**
 * The service that lets listed callers read and write the entries of one folder. It answers no page, whatever the page's
 * address, and never sends a CORS header. The server is not listening yet.
 */
export function createSharedService(options: ServiceOptions): SharedService {
  const service = new Service(options)
  const limits = {
    headersTimeout: HEADERS_TIMEOUT_MS,
    requestTimeout: REQUEST_TIMEOUT_MS,
    connectionsCheckingInterval: HEADERS_TIMEOUT_MS,
  }
  const server = createServer(limits, (req, res) => void service.handle(req, res))
  server.on('connection', (socket) => service.admit(socket))
  server.maxConnections = MAX_CONNECTIONS
  // A caller that stops reading its answer holds that answer in memory.
  server.timeout = REQUEST_TIMEOUT_MS
  return { server, counts: () => service.tally(), setBytesAtStart: (bytes) => service.setBytesAtStart(bytes) }
}
