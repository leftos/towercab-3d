import { constants, gunzipSync } from 'node:zlib'
import { isListed } from './config.ts'

export type HeaderMap = Record<string, string>

/** Calls `end` after `ms`; what it returns stops the timer. */
export type StartTimer = (ms: number, end: () => void) => () => void

/** How upstream is asked. */
export interface Upstream {
  /** Gives a reply's body as it arrived, still in its Content-Encoding */
  fetch: typeof fetch
  startTimer: StartTimer
}

export interface UpstreamReply {
  status: number
  /** Without the Content-Encoding once the body is decoded */
  headers: Headers
  body: Buffer
  /** What arrived of the body, before it was decoded */
  networkBytes: number
  isRedirected: boolean
  /** Whether all of the body is known to be there; one that is not is never kept */
  isWhole: boolean
}

const HEADERS_TIMEOUT_MS = 15_000
const EXCHANGE_TIMEOUT_MS = 120_000
const MAX_REDIRECTS = 5
const REDIRECTS: ReadonlySet<number> = new Set([301, 302, 303, 307, 308])

function redirectTarget(response: Response, from: URL): URL | null {
  const location = response.headers.get('location')
  return REDIRECTS.has(response.status) && location !== null ? new URL(location, from) : null
}

/** The work, or a failure as soon as the signal is given, also when the work takes no notice of it. */
function orAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((done, fail) => {
    if (signal.aborted) fail(signal.reason)
    signal.addEventListener('abort', () => fail(signal.reason), { once: true })
    work.then(done, fail)
  })
}

/** The body as a page uses it, and whether it was whole: a gzip ends with a mark, its length and a checksum. */
function decoded(raw: Buffer, encoding: string | null): Pick<UpstreamReply, 'body' | 'isWhole'> & { isDecoded: boolean } {
  if (encoding === null) return { body: raw, isWhole: true, isDecoded: true }
  // Only gzip is asked for; a page can read what else a host may send, the cache cannot check it.
  if (encoding.trim().toLowerCase() !== 'gzip') return { body: raw, isWhole: false, isDecoded: false }
  try {
    return { body: gunzipSync(raw), isWhole: true, isDecoded: true }
  } catch {
    // Cut short or damaged: the page gets what a browser would make of it.
    return { body: gunzipStart(raw), isWhole: false, isDecoded: true }
  }
}

/** What can be read of a gzip that does not end; nothing of bytes that are none. */
function gunzipStart(raw: Buffer): Buffer {
  try {
    return gunzipSync(raw, { finishFlush: constants.Z_SYNC_FLUSH })
  } catch {
    return Buffer.alloc(0)
  }
}

/** Whether a reply says where its body ends; one that does not may have lost its end with the connection. */
function saysWhereItEnds(headers: Headers): boolean {
  return headers.has('content-length') || /(^|,)\s*chunked\s*$/i.test(headers.get('transfer-encoding') ?? '')
}

/**
 * Reads a reply whole.
 *
 * Raises:
 *     Error: The body broke off, or a plain one is not as long as its Content-Length says.
 */
async function readReply(response: Response, isRedirected: boolean): Promise<UpstreamReply> {
  const raw = Buffer.from(await response.arrayBuffer())
  const { status } = response
  const encoding = response.headers.get('content-encoding')
  const length = response.headers.get('content-length')
  const isFullLength = length === null || Number(length) === raw.length
  if (status === 200 && encoding === null && !isFullLength) throw new Error('cut short')
  // A part of an encoded body cannot be decoded by itself, and a reply without a body has nothing to decode.
  const isPlain = raw.length === 0 && status !== 200
  const { body, isWhole, isDecoded } = status === 206 || isPlain ? asItCame(raw, encoding) : decoded(raw, encoding)
  const headers = new Headers(response.headers)
  if (isDecoded) headers.delete('content-encoding')
  // A gzip proves its own end; a plain body has only what the reply says of it.
  const isProven = encoding !== null || saysWhereItEnds(response.headers)
  return { status, headers, body, networkBytes: raw.length, isRedirected, isWhole: isWhole && isFullLength && isProven }
}

function asItCame(raw: Buffer, encoding: string | null): ReturnType<typeof decoded> {
  return { body: raw, isWhole: false, isDecoded: encoding === null }
}

/**
 * GETs an address, following redirects only to listed addresses and taking the credential in a header to no other host.
 * The headers of each reply have 15 s to arrive, the whole exchange 120 s.
 *
 * Raises:
 *     Error: No reply in time, one cut short, or a redirect off the list.
 */
export async function askUpstream({ fetch, startTimer }: Upstream, target: URL, asked: HeaderMap): Promise<UpstreamReply> {
  const controller = new AbortController()
  const { signal } = controller
  const giveUp = (): void => controller.abort(new Error('upstream took too long'))
  const stopExchange = startTimer(EXCHANGE_TIMEOUT_MS, giveUp)
  const askOnce = async (url: URL, headers: HeaderMap): Promise<Response> => {
    const stopHeaders = startTimer(HEADERS_TIMEOUT_MS, giveUp)
    try {
      return await orAborted(fetch(url.href, { headers, redirect: 'manual', signal }), signal)
    } finally {
      stopHeaders()
    }
  }
  try {
    let url = target
    let headers: HeaderMap = { ...asked, 'accept-encoding': asked.range === undefined ? 'gzip' : 'identity' }
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const response = await askOnce(url, headers)
      const next = redirectTarget(response, url)
      if (next === null) return await orAborted(readReply(response, hop > 0), signal)
      await response.body?.cancel()
      if (!isListed(next)) throw new Error('redirected off the list')
      if (next.host !== url.host) headers = Object.fromEntries(Object.entries(headers).filter(([name]) => name !== 'authorization'))
      url = next
    }
    throw new Error('too many redirects')
  } catch (error) {
    // No connection outlives an exchange that failed.
    controller.abort(error)
    throw error
  } finally {
    stopExchange()
  }
}
