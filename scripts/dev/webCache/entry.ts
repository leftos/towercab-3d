import { createHash } from 'node:crypto'
import { validateHeaderName, validateHeaderValue } from 'node:http'

/** A kept reply: what is known of it, as JSON, and its body. */
export interface StoredEntry {
  meta: unknown
  body: Buffer
}

/**
 * Part of the hash that names an entry, and written in each. It goes up with any change to what an entry is named by, to
 * what its `meta` holds or to the format of http-cache-semantics, so that code of either side never reads the other's.
 */
export const ENTRY_VERSION = 1

/** The reply headers kept with an entry: those the rules of caching read, and the type. */
export const KEPT_HEADERS: readonly string[] = [
  'age',
  'cache-control',
  'content-type',
  'date',
  'etag',
  'expires',
  'last-modified',
  'pragma',
]

function headLine(meta: unknown, body: Buffer): string {
  const sha256 = createHash('sha256').update(JSON.stringify(meta)).update(body).digest('hex')
  return JSON.stringify({ v: ENTRY_VERSION, length: body.length, sha256, meta })
}

/** An entry as a file holds it and as it travels: a line that says what it is, then the body. */
export function encode({ meta, body }: StoredEntry): Buffer {
  return Buffer.concat([Buffer.from(`${headLine(meta, body)}\n`), body])
}

/** The entry these bytes are, or null when they are damaged, cut short or hold anything `encode` does not write. */
export function decode(bytes: Buffer): StoredEntry | null {
  const end = bytes.indexOf('\n')
  if (end === -1) return null
  const line = bytes.toString('utf8', 0, end)
  let head: { meta?: unknown } | null
  try {
    head = JSON.parse(line)
  } catch {
    // Not the start of an entry: the bytes are damaged.
    return null
  }
  const meta = head?.meta
  const body = bytes.subarray(end + 1)
  return meta !== undefined && line === headLine(meta, body) ? { meta, body } : null
}

const KEY = /^[0-9a-f]{64}$/
/** How far the clocks of two machines may be apart. */
export const CLOCK_TOLERANCE_MS = 60_000

type Check = (value: unknown) => boolean

/** Whether text is the name of an entry, and with it safe to build a path from. */
export function isEntryKey(text: unknown): text is string {
  return typeof text === 'string' && KEY.test(text)
}

function isRecordOf(value: unknown, isName: Check, isValue: Check): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  return Object.entries(value).every(([name, held]) => isName(name) && isValue(held))
}

const isText: Check = (value) => typeof value === 'string'
const isNumber: Check = (value) => typeof value === 'number'
const isReplyHeader: Check = (name) => name === 'vary' || KEPT_HEADERS.includes(String(name))
const isRequestHeader: Check = (name) => /^(accept|accept-language|cache-control|referer|x-cesium-[a-z0-9-]+)$/.test(String(name))
const isDirectives: Check = (value) => isRecordOf(value, isText, (held) => isText(held) || held === true)

/** Whether Node would send this header; one it would not makes every later use of the entry fail. */
function isLegalHeader(name: string, value: string): boolean {
  try {
    validateHeaderName(name)
    validateHeaderValue(name, value)
    return true
  } catch {
    // Node says what is wrong by throwing; the caller refuses the entry.
    return false
  }
}

function isHeaders(value: unknown, isName: Check): value is Record<string, string> {
  return isRecordOf(value, isName, isText) && Object.entries(value).every(([name, held]) => isLegalHeader(name, String(held)))
}

function isListOfHeaders(names: unknown): boolean {
  return Array.isArray(names) && names.length > 0 && names.every((name) => isText(name) && isLegalHeader(name, ''))
}

/** What each field of a kept policy of http-cache-semantics has to be; a policy holds these fields and no other. */
const POLICY_FIELDS: Readonly<Record<string, Check>> = {
  v: (value) => value === 1,
  t: isNumber,
  sh: (value) => value === false,
  ch: isNumber,
  imm: isNumber,
  icc: (value) => value === false,
  st: (value) => value === 200,
  resh: (value) => isHeaders(value, isReplyHeader),
  rescc: isDirectives,
  m: (value) => value === 'GET',
  u: isEntryKey,
  a: (value) => value === true,
  reqh: (value) => value === null || isHeaders(value, isRequestHeader),
  reqcc: isDirectives,
}

interface KeptPolicy {
  t: number
  u: string
  resh: Record<string, string>
  rescc: Record<string, unknown>
  reqcc: Record<string, unknown>
  reqh: Record<string, string> | null
}

function isPolicy(value: unknown): value is KeptPolicy {
  if (!isRecordOf(value, (name) => Object.hasOwn(POLICY_FIELDS, String(name)), () => true)) return false
  return Object.entries(POLICY_FIELDS).every(([name, check]) => check(value[name]))
}

function isVaryNote({ meta, body }: StoredEntry): boolean {
  return isListOfHeaders((meta as { vary?: unknown }).vary) && body.length === 0
}

/** Whether a reply that varies by request headers names them, and has those of its own request. */
function isVaryMet({ resh, reqh }: KeptPolicy): boolean {
  if (resh.vary === undefined) return true
  return reqh !== null && isListOfHeaders(resh.vary.split(',').map((name) => name.trim()))
}

function isNoStore({ resh, rescc, reqcc }: KeptPolicy): boolean {
  return 'no-store' in rescc || 'no-store' in reqcc || /no-store/i.test(resh['cache-control'] ?? '')
}

function policyRefusal(key: string, policy: unknown, now: number): string | null {
  if (!isPolicy(policy)) return 'not a reply the cache keeps'
  if (!isVaryMet(policy)) return 'a reply that varies by what is not known'
  if (isNoStore(policy)) return 'a reply that forbids keeping it'
  if (policy.t > now + CLOCK_TOLERANCE_MS) return 'a reply from the future'
  // The name of a reply that varies holds request headers too, which only the machine that asked can tell.
  return policy.resh.vary === undefined && policy.u !== key ? 'a reply under another name' : null
}

/** Why an entry is not used or taken under this name, or null; the reason quotes nothing of the entry. */
export function entryRefusal(key: string, entry: StoredEntry, now: number): string | null {
  const { meta } = entry
  if (!isRecordOf(meta, (name) => name === 'policy' || name === 'vary', () => true) || Object.keys(meta).length !== 1) {
    return 'neither a reply nor a note'
  }
  if ('vary' in meta) return isVaryNote(entry) ? null : 'not a note of what replies vary by'
  return policyRefusal(key, meta.policy, now)
}
