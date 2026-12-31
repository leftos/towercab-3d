/**
 * The one time before which no request for RealTraffic aircraft may start. It lies the server's wait after the end of
 * the last request, whatever that request was for and however it ended, and nothing but time moves it closer.
 */

import { REALTRAFFIC_DEFAULT_POLL_INTERVAL, REALTRAFFIC_MIN_POLL_INTERVAL } from '@/constants/realtraffic'

/** The wait the server named last */
let serverWait = REALTRAFFIC_DEFAULT_POLL_INTERVAL
/** When the last request ended, by `performance.now()`, which no change of the computer's clock moves; null before it */
let lastEndedAt: number | null = null

/** Takes note that a request, a sign-in included, ended now, with the wait its answer named */
export function noteRequestEnded(wait: number | undefined): void {
  if (wait !== undefined && Number.isFinite(wait)) serverWait = Math.max(wait, REALTRAFFIC_MIN_POLL_INTERVAL)
  lastEndedAt = performance.now()
}

/** How long the next request still has to wait, in whole milliseconds; 0 when it may start */
export function msUntilNextRequest(): number {
  if (lastEndedAt === null) return 0
  return Math.max(0, Math.ceil(lastEndedAt + serverWait - performance.now()))
}

/** Forgets the last request, as at the start of the app */
export function resetPace(): void {
  serverWait = REALTRAFFIC_DEFAULT_POLL_INTERVAL
  lastEndedAt = null
}
