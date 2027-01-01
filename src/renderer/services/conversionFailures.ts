/**
 * What a model conversion that did not succeed means: a failure blocks the model for a while; a busy
 * or unreachable host never counts as one and pauses the host instead.
 */

/** How long a first failure blocks a model; each further failure blocks twice as long as the last */
const FIRST_BLOCK_MS = 10 * 60_000

/** How long the host is left alone after it stayed busy */
const BUSY_PAUSE_MS = 5 * 60_000

/** Times a model the host refused for load (HTTP 503) is asked for again */
export const MAX_REFUSAL_RETRIES = 3

/** Seconds to wait after a refusal that carries no usable `Retry-After`, and after a first lost connection */
const DEFAULT_RETRY_AFTER_S = 30

/** Longest pause of a host that cannot be reached */
const MAX_OUTAGE_WAIT_S = 5 * 60

/** Which models are not to be converted for now */
export class ConversionFailures {
  private entries = new Map<string, { failures: number; until: number; byLoads: boolean }>()

  constructor(private readonly now: () => number) {}

  /** A conversion of the model failed */
  record(key: string): void {
    this.block(key, false)
  }

  /** The model's converted file failed to load as often as it is tried */
  recordLoads(key: string): void {
    this.block(key, true)
  }

  /** The host has a converted file of the model: lift the block, unless a file of it failed to load */
  onFile(key: string): void {
    if (!this.entries.get(key)?.byLoads) this.entries.delete(key)
  }

  private block(key: string, byLoads: boolean): void {
    const failures = (this.entries.get(key)?.failures ?? 0) + 1
    this.entries.set(key, { failures, until: this.now() + FIRST_BLOCK_MS * 2 ** (failures - 1), byLoads })
  }

  /** When a block that still runs ends, else null */
  blockedUntil(key: string): number | null {
    const until = this.entries.get(key)?.until
    return until !== undefined && until > this.now() ? until : null
  }

  succeeded(key: string): void {
    this.entries.delete(key)
  }

  clear(): void {
    this.entries.clear()
  }
}

/** Seconds to wait after a refusal with this `Retry-After` header */
export function refusalDelaySeconds(retryAfter: string | null): number {
  const seconds = Number.parseInt(retryAfter ?? '', 10)
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : DEFAULT_RETRY_AFTER_S
}

/** A wait shared by every model, while the host cannot be reached or stays busy */
export class HostPause {
  private outages = 0
  private until = 0

  constructor(private readonly now: () => number) {}

  /** The host was not reached: pause it, twice as long as the last time. Returns the seconds. */
  unreachable(): number {
    const seconds = Math.min(DEFAULT_RETRY_AFTER_S * 2 ** this.outages, MAX_OUTAGE_WAIT_S)
    this.outages++
    this.pause(seconds * 1000)
    return seconds
  }

  /** The host refused a model for load as often as it is asked */
  busy(): void {
    this.pause(BUSY_PAUSE_MS)
  }

  /** The host answered, so the next time it is not reached counts as the first */
  answered(): void {
    this.outages = 0
  }

  /** When a pause that still runs ends, else null */
  endsAt(): number | null {
    return this.until > this.now() ? this.until : null
  }

  private pause(ms: number): void {
    this.until = Math.max(this.until, this.now() + ms)
  }
}

/** What the host did with a remote browser's request to convert a model */
export type HostAnswer =
  | { kind: 'converted'; outputPath: string }
  | { kind: 'failed'; error: string }
  | { kind: 'refused'; retryAfter: string | null }
  | { kind: 'unreachable'; reason: string }

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Read a conversion answer's body */
async function readConversion(response: Response): Promise<HostAnswer> {
  try {
    const result = (await response.json()) as { success: boolean; output_path?: string; error?: string }
    if (result.success && result.output_path) return { kind: 'converted', outputPath: result.output_path }
    return { kind: 'failed', error: result.error || 'Unknown conversion error' }
  } catch (error) {
    // A body that is not JSON is an answer; anything else is a connection that dropped under it
    const reason = errorMessage(error)
    return error instanceof SyntaxError ? { kind: 'failed', error: reason } : { kind: 'unreachable', reason }
  }
}

/** Ask the host to convert a model */
export async function askHostToConvert(modelName: string, textureScale: string): Promise<HostAnswer> {
  let response: Response
  try {
    response = await fetch('/api/msfs/convert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model_name: modelName, texture_scale: textureScale }),
    })
  } catch (error) {
    return { kind: 'unreachable', reason: errorMessage(error) }
  }
  if (response.status === 503) return { kind: 'refused', retryAfter: response.headers.get('Retry-After') }
  // A gateway between the browser and the host that could not reach it
  if (response.status === 502 || response.status === 504)
    return { kind: 'unreachable', reason: `HTTP ${response.status}` }
  if (!response.ok) return { kind: 'failed', error: `HTTP ${response.status}` }
  return readConversion(response)
}
