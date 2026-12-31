import { Agent, request as httpRequest } from 'node:http'
import type { IncomingHttpHeaders, IncomingMessage } from 'node:http'
import type { SharedAddress } from '../config.ts'
import { CLOCK_TOLERANCE_MS, decode, encode, entryRefusal } from '../entry.ts'
import type { StoredEntry } from '../entry.ts'
import type { AwayReason, SharedCounts } from '../report.ts'
import { errorCode } from '../store.ts'
import type { WebCacheStore } from '../store.ts'
import type { StartTimer } from '../upstream.ts'
import { ENTRIES_PATH, MARKER, MARKER_VALUE, MAX_ENTRY_BYTES, SERVICE_API, STATUS_PATH } from './service.ts'

/** A machine that is off or asleep never answers; the check at the start normally ends before a browser is up. */
const STATUS_MS = 2000
/** Many round trips over the tailnet (one is about 6 ms), so only a service that hangs or is gone passes it */
const FIRST_BYTE_MS = 1000
/** The largest entry seen, 9 MB, at 15 Mbit/s */
const READ_MS = 5000
/** An upload costs no page anything; the limit frees its place for the next */
const UPLOAD_MS = 10_000
/** What a read may take without being held against the service: about what the own folder and one round trip take */
const FREE_READ_MS = 25
/** What all reads of a run together may take beyond that, before the service costs more than it saves */
const ALLOWANCE_MS = 10_000
const UPLOADS_AT_ONCE = 4
const MAX_WAITING_BYTES = 64 * 2 ** 20

export interface SharedClientOptions extends SharedAddress {
  now: () => number
  startTimer: StartTimer
  /** Says once that the service is left, and why */
  say: (line: string) => void
}

export interface SharedClient {
  /** The entry the service has under this name, or null; never fails, and answers at once when the service is left */
  read(key: string): Promise<StoredEntry | null>
  /** Uploads an entry in the background, or counts it as not sent */
  send(key: string, entry: StoredEntry): void
  counts(): SharedCounts
  /** Lets go of what is under way, so that it holds up no process that ends */
  stop(): void
}

interface Call {
  method: 'GET' | 'PUT'
  path: string
  body?: Buffer
  /** How long the headers of the answer may take, when that is less than the whole call */
  firstByteMs?: number
  totalMs: number
}

interface Reply {
  status: number
  headers: IncomingHttpHeaders
  body: Buffer
}

/** How a call ended without a reply. */
type Loss = 'broken' | 'silent' | 'late' | 'too large' | 'released'

/** Reads an answer to its end; `lose` is told of one that has none, or no end in sight. */
function collect(res: IncomingMessage, done: (body: Buffer) => void, lose: (loss: Loss) => void): void {
  const chunks: Buffer[] = []
  let length = 0
  res.on('data', (chunk: Buffer) => {
    chunks.push(chunk)
    length += chunk.length
    if (length > MAX_ENTRY_BYTES) lose('too large')
  })
  res.on('end', () => done(Buffer.concat(chunks)))
  res.on('error', () => lose('broken'))
  res.on('close', () => lose('broken'))
}

/** The connections to the service and the calls that are under way on them. */
class Line {
  private readonly options: SharedClientOptions
  private readonly agent = new Agent({ keepAlive: true })
  private readonly open = new Set<() => void>()

  constructor(options: SharedClientOptions) {
    this.options = options
  }

  /** Ends every call at once. */
  release(): void {
    for (const end of [...this.open]) end()
    this.agent.destroy()
  }

  call(call: Call, agent: Agent | false = this.agent): Promise<Reply | Loss> {
    const { host, port, startTimer } = this.options
    const { method, path, body, firstByteMs, totalMs } = call
    return new Promise((done) => {
      const stops: (() => void)[] = []
      let isOver = false
      const end = (result: Reply | Loss | Promise<Reply | Loss>): void => {
        if (isOver) return
        isOver = true
        for (const stop of stops) stop()
        this.open.delete(release)
        if (typeof result === 'string') request.destroy()
        done(result)
      }
      const release = (): void => end('released')
      const headers = { [MARKER]: MARKER_VALUE, ...(body && { 'content-length': body.length }) }
      const request = httpRequest({ host, port, method, path, headers, agent })
      this.open.add(release)
      stops.push(startTimer(totalMs, () => end('late')))
      const stopFirst = firstByteMs === undefined ? () => {} : startTimer(firstByteMs, () => end('silent'))
      stops.push(stopFirst)
      request.on('response', (res) => {
        stopFirst()
        collect(res, (bytes) => end({ status: res.statusCode ?? 0, headers: res.headers, body: bytes }), end)
      })
      request.on('error', (error) => {
        // A kept connection the service closed just as it was used again: asked once more, on a connection of its own.
        const isStale = request.reusedSocket && ['ECONNRESET', 'EPIPE'].includes(errorCode(error))
        end(isStale && !isOver ? this.call(call, false) : 'broken')
      })
      request.end(body)
    })
  }
}

interface Upload {
  key: string
  bytes: Buffer
}

class RunClient implements SharedClient {
  private readonly options: SharedClientOptions
  private readonly line: Line
  private readonly tally: Omit<SharedCounts, 'pending'> = { hits: 0, sent: 0, notSent: 0, requests: 0, waitedMs: 0, away: null }
  private readonly known: Promise<void>
  private readonly queue: Upload[] = []
  private state: 'checking' | 'in use' | 'left' = 'checking'
  private uploading = 0
  private waitingBytes = 0
  private spentMs = 0

  constructor(options: SharedClientOptions) {
    this.options = options
    this.line = new Line(options)
    this.known = this.check()
  }

  counts(): SharedCounts {
    return { ...this.tally, pending: this.queue.length + this.uploading }
  }

  stop(): void {
    if (this.state === 'left') return
    this.state = 'left'
    this.tally.notSent += this.queue.length + this.uploading
    this.queue.length = 0
    this.uploading = 0
    this.line.release()
  }

  async read(key: string): Promise<StoredEntry | null> {
    const { now } = this.options
    const beganAt = now()
    await this.known
    const askedAt = now()
    const reply = await this.askFor(key)
    const answeredAt = now()
    this.tally.waitedMs += answeredAt - beganAt
    if (reply) this.spend(answeredAt - askedAt)
    const entry = reply?.status === 200 ? decode(reply.body) : null
    if (!entry || entryRefusal(key, entry, answeredAt) !== null) return null
    this.tally.hits += 1
    return entry
  }

  send(key: string, entry: StoredEntry): void {
    const bytes = encode(entry)
    if (this.state === 'left' || bytes.length > MAX_ENTRY_BYTES || this.waitingBytes + bytes.length > MAX_WAITING_BYTES) {
      this.tally.notSent += 1
      return
    }
    this.queue.push({ key, bytes })
    this.waitingBytes += bytes.length
    this.sendNext()
  }

  /** Learns whether the service is there and is the one this client knows; until then nothing else goes out. */
  private async check(): Promise<void> {
    const reply = await this.ask({ method: 'GET', path: STATUS_PATH, totalMs: STATUS_MS }, 'no answer')
    if (!reply) return
    if (reply.status !== 200 || !isKnownApi(reply.body)) {
      this.leave('version')
      return
    }
    this.state = 'in use'
    this.sendNext()
  }

  private askFor(key: string): Promise<Reply | null> {
    if (this.state === 'left') return Promise.resolve(null)
    this.tally.requests += 1
    return this.ask({ method: 'GET', path: ENTRIES_PATH + key, firstByteMs: FIRST_BYTE_MS, totalMs: READ_MS }, 'slow')
  }

  /** The service's answer, or null; whatever shows that the service is of no more use in this run leaves it. */
  private async ask(call: Call, whenLate: AwayReason | null): Promise<Reply | null> {
    const result = await this.line.call(call)
    const isReply = typeof result !== 'string'
    const reason = isReply ? this.faultOf(result) : reasonOf(result, whenLate)
    if (reason) this.leave(reason)
    return isReply && !reason ? result : null
  }

  private faultOf({ status, headers }: Reply): AwayReason | null {
    if (headers[MARKER] !== MARKER_VALUE) return 'not our service'
    if (status === 403) return 'refused'
    // An entry's age is counted on the clock of the machine that wrote it.
    const apart = Math.abs(Date.parse(headers.date ?? '') - this.options.now())
    return apart <= CLOCK_TOLERANCE_MS ? null : 'clock'
  }

  private spend(ms: number): void {
    this.spentMs = Math.max(0, this.spentMs + ms - FREE_READ_MS)
    if (this.spentMs > ALLOWANCE_MS) this.leave('slow')
  }

  private leave(reason: AwayReason): void {
    if (this.state === 'left') return
    this.tally.away = reason
    this.stop()
    this.options.say(`shared: away (${reason}); the rest of this run does without the service`)
  }

  private sendNext(): void {
    while (this.state === 'in use' && this.uploading < UPLOADS_AT_ONCE) {
      const upload = this.queue.shift()
      if (!upload) return
      void this.upload(upload)
    }
  }

  private async upload({ key, bytes }: Upload): Promise<void> {
    this.uploading += 1
    const reply = await this.ask({ method: 'PUT', path: ENTRIES_PATH + key, body: bytes, totalMs: UPLOAD_MS }, null)
    // Counted as not sent when the service was left.
    if (this.state === 'left') return
    this.uploading -= 1
    this.waitingBytes -= bytes.length
    if (reply?.status === 204) this.tally.sent += 1
    else this.tally.notSent += 1
    this.sendNext()
  }
}

function isKnownApi(body: Buffer): boolean {
  try {
    return (JSON.parse(body.toString()) as { api?: unknown } | null)?.api === SERVICE_API
  } catch {
    // Not a status this client can read, whatever else it is.
    return false
  }
}

function reasonOf(loss: Loss, whenLate: AwayReason | null): AwayReason | null {
  if (loss === 'late') return whenLate
  if (loss === 'too large') return 'not our service'
  return loss === 'released' ? null : 'no answer'
}

/** Asks the service for its status at once, and uses it for this run or until it is of no use. */
export function createSharedClient(options: SharedClientOptions): SharedClient {
  return new RunClient(options)
}

/**
 * The own folder with the shared service behind it: an entry is looked for in the folder, then with the service, which
 * fills the folder; what is kept goes to the folder, then to the service in the background.
 */
export function createSharedStore(own: WebCacheStore, client: SharedClient, warn: (message: string) => void): WebCacheStore {
  const fromFolder = async (key: string): Promise<StoredEntry | null> => {
    try {
      return await own.read(key)
    } catch (error) {
      warn(`could not read an entry (${errorCode(error)}); it is asked for elsewhere`)
      return null
    }
  }
  return {
    async read(key) {
      const kept = await fromFolder(key)
      if (kept) return kept
      const entry = await client.read(key)
      if (!entry) return null
      try {
        await own.write(key, entry)
      } catch (error) {
        warn(`could not keep a reply (${errorCode(error)}); it is asked for again next time`)
      }
      return entry
    },
    async write(key, entry) {
      try {
        await own.write(key, entry)
      } finally {
        client.send(key, entry)
      }
    },
  }
}
