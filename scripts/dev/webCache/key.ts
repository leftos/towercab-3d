import { createHash } from 'node:crypto'
import { ENTRY_VERSION } from './entry.ts'

/** Query parameters that hold a credential: they reach the upstream host and nothing else. */
const CREDENTIAL_PARAMS: ReadonlySet<string> = new Set(['access_token', 'key', 'session'])

/** Request headers that never tell two entries apart: the one is a credential, the other changes no stored byte. */
const UNKEYED_HEADERS: ReadonlySet<string> = new Set(['authorization', 'accept-encoding'])

function isCredential(name: string): boolean {
  return CREDENTIAL_PARAMS.has(name.toLowerCase())
}

/** A host's name with Bing's four tile hosts, which serve the same tiles, as one. */
export function foldedHost(host: string): string {
  return host.replace(/^ecn\.t[0-3]\.tiles\.virtualearth\.net$/, 'ecn.t.tiles.virtualearth.net')
}

/** An address as the cache tells it from others: no credentials, one Bing host, and its query in a fixed order. */
export function cacheAddress(url: URL): string {
  const kept = new URLSearchParams([...url.searchParams].filter(([name]) => !isCredential(name)))
  kept.sort()
  return `https://${foldedHost(url.hostname)}${url.pathname}?${kept}`
}

/** The credentials a request carries, in its address and its Authorization header. */
export function credentialsOf(url: URL, authorization: string | undefined): string[] {
  const inAddress = [...url.searchParams].filter(([name]) => isCredential(name)).map(([, value]) => value)
  const inHeader = authorization?.replace(/^\S+\s+/, '') ?? ''
  return [...inAddress, inHeader].filter((value) => value !== '')
}

/** The request headers a reply's Vary names, as far as they tell entries apart; null for `*`, which no request matches. */
export function varyNames(vary: string | null | undefined): string[] | null {
  const names = (vary ?? '')
    .split(',')
    .map((name) => name.trim().toLowerCase())
    .filter((name) => name !== '' && !UNKEYED_HEADERS.has(name))
  return names.includes('*') ? null : [...new Set(names)].sort()
}

/** The name of an entry: a hash of the version of entries, the method, the address and the request headers in `names`. */
export function entryKey(url: URL, names: readonly string[], headers: Readonly<Record<string, string>>): string {
  const varied = names.map((name) => [name, headers[name] ?? null])
  return createHash('sha256')
    .update(JSON.stringify([ENTRY_VERSION, 'GET', cacheAddress(url), ...varied]))
    .digest('hex')
}
