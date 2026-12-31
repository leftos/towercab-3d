/** What one host's requests came to in a run. */
export interface HostTally {
  host: string
  /** Answered from the cache, those upstream was asked about again included */
  hits: number
  /** Hits whose time was up and which upstream said are unchanged */
  rechecked: number
  misses: number
  /** Without any reply from upstream */
  failed: number
  cacheBytes: number
  networkBytes: number
}

/** Why a run stopped asking the shared service. */
export type AwayReason = 'no answer' | 'slow' | 'refused' | 'clock' | 'version' | 'not our service'

/** What a run had of the service that shares the cache between machines. */
export interface SharedCounts {
  hits: number
  sent: number
  notSent: number
  /** Uploads that wait or are under way */
  pending: number
  /** Reads that went out, whatever came of them */
  requests: number
  /** What all reads together waited, at once or one after the other */
  waitedMs: number
  /** Set once the service is asked no more in this run */
  away: AwayReason | null
}

/** A run's counts, as `GET /api/web-cache` answers them. */
export interface WebCacheCounts {
  hosts: HostTally[]
  /** Null without a shared service */
  shared: SharedCounts | null
}

const MB = 2 ** 20

function megabytes(bytes: number): string {
  return (bytes / MB).toFixed(2)
}

function counts({ hits, rechecked, misses, failed }: Omit<HostTally, 'host'>): string {
  const again = rechecked > 0 ? ` (${rechecked} checked again)` : ''
  return `${hits} hits${again}, ${misses} misses${failed > 0 ? `, ${failed} failed` : ''}`
}

function traffic({ cacheBytes, networkBytes }: HostTally | Omit<HostTally, 'host'>): string {
  return `${megabytes(cacheBytes)} MB from the cache, ${megabytes(networkBytes)} MB from the network`
}

function sharedText(shared: SharedCounts | null): string {
  if (shared === null) return 'shared: not set'
  const { hits, sent, notSent, pending, requests, waitedMs, away } = shared
  if (away !== null) return `shared: away after ${requests} requests (${away})`
  const waiting = pending > 0 ? `${pending} waiting, ` : ''
  return `shared: ${hits} hits, ${sent} sent, ${notSent} not sent, ${waiting}${(waitedMs / 1000).toFixed(1)} s waited`
}

/** The line that ends a run: the sum of all hosts, the shared service, then each host. */
export function formatWebCacheLine({ hosts: tallies, shared }: WebCacheCounts): string {
  const sum = { hits: 0, rechecked: 0, misses: 0, failed: 0, cacheBytes: 0, networkBytes: 0 }
  for (const tally of tallies) {
    for (const name of Object.keys(sum) as (keyof typeof sum)[]) sum[name] += tally[name]
  }
  const hosts = tallies.map((tally) => `${tally.host}: ${counts(tally)}, ${traffic(tally)}`)
  return [`[web-cache] ${counts(sum)}, ${traffic(sum)}`, sharedText(shared), ...hosts].join('; ')
}
