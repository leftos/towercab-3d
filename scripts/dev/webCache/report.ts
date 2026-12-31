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

/** The line that ends a run: the sum of all hosts, then each host. */
export function formatWebCacheLine(tallies: readonly HostTally[]): string {
  const sum = { hits: 0, rechecked: 0, misses: 0, failed: 0, cacheBytes: 0, networkBytes: 0 }
  for (const tally of tallies) {
    for (const name of Object.keys(sum) as (keyof typeof sum)[]) sum[name] += tally[name]
  }
  const hosts = tallies.map((tally) => `${tally.host}: ${counts(tally)}, ${traffic(tally)}`)
  return [`[web-cache] ${counts(sum)}, ${traffic(sum)}`, ...hosts].join('; ')
}
