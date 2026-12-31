import CachePolicy from 'http-cache-semantics'
import { entryRefusal, KEPT_HEADERS } from './entry.ts'
import type { StoredEntry } from './entry.ts'
import { cacheAddress, credentialsOf, entryKey, foldedHost, varyNames } from './key.ts'
import type { HostTally } from './report.ts'
import { errorCode } from './store.ts'
import type { WebCacheStore } from './store.ts'
import { askUpstream } from './upstream.ts'
import type { HeaderMap, Upstream, UpstreamReply } from './upstream.ts'

/** What a page is answered. */
export interface WebCacheAnswer {
  status: number
  headers: HeaderMap
  body: Buffer
}

export interface WebCacheOptions extends Upstream {
  store: WebCacheStore
  now: () => number
  /** Says one thing about the cache itself; never given an address or a credential */
  warn: (message: string) => void
}

export interface WebCache {
  /**
   * Answers a page's GET of a listed address, from the cache while the reply is fresh.
   *
   * Raises:
   *     Error: Upstream gave no usable reply; the message may quote the address and is not for a log or a page.
   */
  answer(target: URL, asked: NodeJS.Dict<string | string[]>): Promise<WebCacheAnswer>
  tallies(): HostTally[]
  /** Resolves once every reply on its way to the store is there */
  idle(): Promise<void>
}

interface PageRequest {
  target: URL
  /** What upstream is sent */
  headers: HeaderMap
  /** What the cache's rules are applied to: `headers` without the credential, with the page's Cache-Control */
  judged: { method: 'GET'; url: string; headers: HeaderMap }
}

interface Found {
  key: string
  policy: CachePolicy
  body: Buffer
}

interface Kept {
  policy: ReturnType<CachePolicy['toObject']>
}

/** An entry that holds no reply but the request headers its address's replies vary by. */
interface VaryNote {
  vary: string[]
}

interface Outcome {
  answer: WebCacheAnswer
  /** Set while the reply is on its way to the store */
  written?: Promise<void>
}

const FORWARDED = ['accept', 'accept-language', 'authorization', 'range']

function pick(headers: Headers, names: readonly string[]): HeaderMap {
  return Object.fromEntries(names.flatMap((name) => (headers.has(name) ? [[name, headers.get(name) ?? '']] : [])))
}

/** The reply headers the rules of caching are applied to; the rules know directives in lower case only. */
function judgedHeaders(headers: Headers): HeaderMap {
  const picked = pick(headers, KEPT_HEADERS)
  for (const name of ['cache-control', 'pragma']) if (picked[name]) picked[name] = picked[name].toLowerCase()
  return picked
}

/** The origin of the page, which is what a browser tells another host of where a request comes from. */
function pageOrigin(referer: string | string[] | undefined): HeaderMap {
  return typeof referer === 'string' && URL.canParse(referer) ? { referer: `${new URL(referer).origin}/` } : {}
}

function pageRequest(target: URL, asked: NodeJS.Dict<string | string[]>): PageRequest {
  const headers: HeaderMap = pageOrigin(asked.referer)
  for (const [name, value] of Object.entries(asked)) {
    if (typeof value === 'string' && (FORWARDED.includes(name) || name.startsWith('x-cesium-'))) headers[name] = value
  }
  const { authorization: _authorization, ...judged } = headers
  const directives = String(asked['cache-control'] ?? '')
  if (/no-cache|no-store/i.test(directives)) judged['cache-control'] = directives.toLowerCase()
  return { target, headers, judged: { method: 'GET', url: entryKey(target, [], {}), headers: judged } }
}

/** Whether a body quotes one of the credentials its request carried. */
function quotesCredential(body: Buffer, { target, headers }: PageRequest): boolean {
  return credentialsOf(target, headers.authorization).some((credential) => body.includes(credential))
}

function answerOf(status: number, headers: HeaderMap, body: Buffer): WebCacheAnswer {
  return { status, headers: { 'content-type': headers['content-type'] ?? 'application/octet-stream' }, body }
}

/** What the page gets of a reply that is not kept; an error page that quotes a credential loses its body. */
function plainAnswer(reply: UpstreamReply, request: PageRequest): WebCacheAnswer {
  // A body the cache could not decode cannot be searched either.
  const isOpaque = reply.headers.has('content-encoding')
  const isWithheld = reply.status >= 400 && (isOpaque || quotesCredential(reply.body, request))
  const answer = answerOf(reply.status, pick(reply.headers, KEPT_HEADERS), isWithheld ? Buffer.alloc(0) : reply.body)
  return { ...answer, headers: { ...answer.headers, ...pick(reply.headers, ['content-encoding', 'content-range', 'accept-ranges']) } }
}

/** The rules of caching on a clock that is given. */
function policiesOn(now: () => number): typeof CachePolicy {
  return class extends CachePolicy {
    override now(): number {
      return now()
    }
  }
}

function createTallies(): { of: (target: URL) => HostTally; all: () => HostTally[] } {
  const byHost = new Map<string, HostTally>()
  const of = (target: URL): HostTally => {
    const host = foldedHost(target.hostname)
    const tally = byHost.get(host) ?? { host, hits: 0, rechecked: 0, misses: 0, failed: 0, cacheBytes: 0, networkBytes: 0 }
    byHost.set(host, tally)
    return tally
  }
  return { of, all: () => [...byHost.values()].map((tally) => ({ ...tally })) }
}

/** The policy an entry was kept with, tried on the request it is for; null for one that fails at it. */
function readPolicy(Policy: typeof CachePolicy, kept: Kept['policy'], judged: PageRequest['judged']): CachePolicy | null {
  try {
    const policy = Policy.fromObject(kept)
    policy.evaluateRequest(judged)
    policy.revalidationHeaders(judged)
    return policy
  } catch {
    // The error may quote the entry; the caller warns that there is one.
    return null
  }
}

/** The headers that ask upstream whether an entry still holds; empty for an entry without tags. */
function validatorsOf({ policy }: Found, request: PageRequest): HeaderMap {
  const asked = policy.revalidationHeaders(request.judged)
  return Object.fromEntries(
    ['if-none-match', 'if-modified-since'].flatMap((name) => (asked[name] ? [[name, asked[name]]] : [])),
  )
}

/** What a 304 says about an entry; it need not repeat the tags it was asked about. */
function renewedBy(reply: UpstreamReply, { policy }: Found, request: PageRequest): ReturnType<CachePolicy['revalidatedPolicy']> {
  const { etag, 'last-modified': modified } = policy.toObject().resh
  const received = judgedHeaders(reply.headers)
  const known: HeaderMap = received.etag || received['last-modified'] ? {} : { etag, 'last-modified': modified }
  return policy.revalidatedPolicy(request.judged, { status: 304, headers: { ...known, ...received } })
}

/** Whether a 304 says of an entry what forbids keeping it anew, or what the rules of caching would drop. */
function forbidsRenewal(reply: UpstreamReply, { policy }: Found): boolean {
  const said = reply.headers.get('cache-control')
  if (said === null) return false
  // The rules take over only those headers of a 304 that the stored reply had too.
  return /\bno-store\b/i.test(said) || policy.toObject().resh['cache-control'] === undefined
}

/** The kept replies: finds the one for a request, and keeps what may be kept. A fault of the store is only warned about. */
class Shelf {
  private readonly options: WebCacheOptions
  private readonly Policy: typeof CachePolicy
  private readonly writes = new Set<Promise<void>>()

  constructor(options: WebCacheOptions) {
    this.options = options
    this.Policy = policiesOn(options.now)
  }

  private async read(key: string): Promise<StoredEntry | null> {
    const { store, now, warn } = this.options
    try {
      const entry = await store.read(key)
      const refusal = entry && entryRefusal(key, entry, now())
      if (!refusal) return entry
      warn(`an entry cannot be used (${refusal}); it is downloaded`)
    } catch (error) {
      warn(`could not read an entry (${errorCode(error)}); it is downloaded`)
    }
    return null
  }

  async find({ target, judged }: PageRequest): Promise<Found | null> {
    let key = entryKey(target, [], {})
    let entry = await this.read(key)
    const names = (entry?.meta as Partial<VaryNote> | undefined)?.vary
    if (names) {
      key = entryKey(target, names, judged.headers)
      entry = await this.read(key)
    }
    const kept = (entry?.meta as Partial<Kept> | undefined)?.policy
    if (!entry || !kept) return null
    const policy = readPolicy(this.Policy, kept, judged)
    if (policy) return { key, policy, body: entry.body }
    this.options.warn('an entry has rules of caching that cannot be used; it is downloaded')
    return null
  }

  /** Hands entries to the store, one after the other. */
  private write(entries: readonly (readonly [string, StoredEntry])[]): Promise<void> {
    const { store, warn } = this.options
    const work = (async () => {
      try {
        for (const [key, entry] of entries) await store.write(key, entry)
      } catch (error) {
        warn(`could not keep a reply (${errorCode(error)}); it is downloaded again next time`)
      }
    })()
    this.writes.add(work)
    return work.finally(() => this.writes.delete(work))
  }

  /** Keeps a reply when it may be kept; undefined when it may not. */
  keep(request: PageRequest, reply: UpstreamReply): Promise<void> | undefined {
    const names = varyNames(reply.headers.get('vary'))
    const isBarred = reply.status !== 200 || !reply.isWhole || reply.isRedirected || reply.headers.has('set-cookie') || names === null
    if (isBarred || quotesCredential(reply.body, request)) return undefined
    const headers = { ...judgedHeaders(reply.headers), ...(names.length > 0 ? { vary: names.join(', ') } : {}) }
    const policy = new this.Policy(request.judged, { status: reply.status, headers }, { shared: false })
    if (!policy.storable()) return undefined
    const { target, judged } = request
    const entry = [entryKey(target, names, judged.headers), { meta: { policy: policy.toObject() }, body: reply.body }] as const
    const note = [entryKey(target, [], {}), { meta: { vary: names }, body: Buffer.alloc(0) }] as const
    return this.write(names.length > 0 ? [entry, note] : [entry])
  }

  /** Keeps an entry anew that upstream said still holds. */
  renew(request: PageRequest, found: Found, policy: CachePolicy, reply: UpstreamReply): Promise<void> | undefined {
    if (!policy.storable() || reply.headers.has('set-cookie') || forbidsRenewal(reply, found)) return undefined
    // Another request may have brought it, without the credential this one carries.
    if (quotesCredential(found.body, request)) return undefined
    return this.write([[found.key, { meta: { policy: policy.toObject() }, body: found.body }]])
  }

  async idle(): Promise<void> {
    while (this.writes.size > 0) await Promise.all(this.writes)
  }
}

class PrivateWebCache implements WebCache {
  private readonly options: WebCacheOptions
  private readonly shelf: Shelf
  private readonly counts = createTallies()
  private readonly flights = new Map<string, Promise<Outcome>>()

  constructor(options: WebCacheOptions) {
    this.options = options
    this.shelf = new Shelf(options)
  }

  tallies(): HostTally[] {
    return this.counts.all()
  }

  idle(): Promise<void> {
    return this.shelf.idle()
  }

  async answer(target: URL, asked: NodeJS.Dict<string | string[]>): Promise<WebCacheAnswer> {
    const request = pageRequest(target, asked)
    if (request.headers.range !== undefined) {
      const reply = await this.ask(request, {})
      this.counts.of(target).misses += 1
      return plainAnswer(reply, request)
    }
    const flight = JSON.stringify([cacheAddress(target), Object.entries(request.judged.headers).sort()])
    const running = this.flights.get(flight)
    const joined = running ? await this.join(running, request) : null
    return joined ?? (await this.takeOff(flight, request)).answer
  }

  private async join(running: Promise<Outcome>, request: PageRequest): Promise<WebCacheAnswer | null> {
    try {
      const { answer } = await running
      // What another page was refused, this one may be given: it asks with its own credential.
      if (answer.status !== 200) return null
      this.countHit(request, answer.body)
      return answer
    } catch {
      // The request that was joined says why it failed; this one asks for itself.
      return null
    }
  }

  /** Loads an address, and lets the same request join until the reply is in the store. */
  private takeOff(flight: string, request: PageRequest): Promise<Outcome> {
    const work = this.load(request)
    this.flights.set(flight, work)
    const land = (): void => {
      if (this.flights.get(flight) === work) this.flights.delete(flight)
    }
    work.then(({ written }) => (written ? written.then(land) : land()), land)
    return work
  }

  private async load(request: PageRequest): Promise<Outcome> {
    const found = await this.shelf.find(request)
    if (!found) return this.take(request, await this.ask(request, {}))
    if (!found.policy.evaluateRequest(request.judged).revalidation) return { answer: this.fromCache(request, found) }
    return this.recheck(request, found)
  }

  /** Asks upstream whether an entry whose time is up still holds. */
  private async recheck(request: PageRequest, found: Found): Promise<Outcome> {
    const reply = await this.ask(request, validatorsOf(found, request))
    if (reply.status !== 304) return this.take(request, reply)
    const renewed = renewedBy(reply, found, request)
    if (!renewed.matches) return this.take(request, await this.ask(request, {}))
    this.counts.of(request.target).rechecked += 1
    return { answer: this.fromCache(request, found), written: this.shelf.renew(request, found, renewed.policy, reply) }
  }

  private async ask(request: PageRequest, validators: HeaderMap): Promise<UpstreamReply> {
    const tally = this.counts.of(request.target)
    try {
      const reply = await askUpstream(this.options, request.target, { ...request.headers, ...validators })
      tally.networkBytes += reply.networkBytes
      return reply
    } catch (error) {
      tally.failed += 1
      throw error
    }
  }

  private take(request: PageRequest, reply: UpstreamReply): Outcome {
    this.counts.of(request.target).misses += 1
    return { answer: plainAnswer(reply, request), written: this.shelf.keep(request, reply) }
  }

  private fromCache(request: PageRequest, { policy, body }: Found): WebCacheAnswer {
    this.countHit(request, body)
    return answerOf(200, policy.toObject().resh, body)
  }

  private countHit({ target }: PageRequest, body: Buffer): void {
    const tally = this.counts.of(target)
    tally.hits += 1
    tally.cacheBytes += body.length
  }
}

/**
 * A general web cache for one person's own pages: replies are kept and used as their own headers allow a private cache,
 * and one whose time is up is never used without asking upstream. A fault of the store costs a warning, never an answer.
 */
export function createWebCache(options: WebCacheOptions): WebCache {
  return new PrivateWebCache(options)
}
