/**
 * The sign-in to RealTraffic: the user's own, and the app's tries to get a session back by itself. One sign-in counts
 * at a time; a later one, a sign-out or a change of source ends the tries, whose answers then change nothing.
 */

import {
  REALTRAFFIC_REFUSED_TRIES,
  REALTRAFFIC_REFUSED_WAIT,
  REALTRAFFIC_SIGN_IN_FIRST_WAIT,
  REALTRAFFIC_SIGN_IN_MAX_WAIT,
} from '@/constants/realtraffic'
import { type AuthResult, realTrafficService } from '@/services/RealTrafficService'
import { heldBySession, isRealTrafficSource } from '@/services/realTrafficConditions'
import { noteRequestEnded } from '@/services/realTrafficPace'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { useRealTrafficStore } from '@/stores/realTrafficStore'

const REFUSED_ERROR = 'Could not sign in to RealTraffic. Check the license key.'
const SESSION_LOST_ERROR = 'RealTraffic ended the session, and the app could not sign in again. Press Connect.'
const KEEPS_TRYING = 'The app keeps trying.'

/** The app's own tries to sign in */
interface Tries {
  licenseKey: string
  /** Whether these tries replace a lost session, whose place the server can still hold */
  hadSession: boolean
  refusals: number
  /** The wait before the next try, should this one not reach the server */
  nextWait: number
  timer: ReturnType<typeof setTimeout> | null
  /** Whether a try came due during a vNAS session, which it waits out */
  isDue: boolean
}

let tries: Tries | null = null
let signIn = 0
/**
 * The last sign-in whose answer never came, until one succeeds or the tries end, with the time of `performance.now()`
 * it ended at. The server can hold a session it granted then, and refuses others for as long, so it counts for as long
 * as the tries against a refusal take and no more.
 */
let unanswered: { licenseKey: string; at: number } | null = null

function setTries(next: Tries | null): void {
  tries = next
  useRealTrafficStore.setState({ isRetrying: next !== null })
}

/** The sign-in that counts now; it changes when one begins, is lost or ends */
export function currentSignIn(): number {
  return signIn
}

/** Ends the sign-in that counts now, and the app's own tries with it */
export function endSignIn(): void {
  if (tries?.timer) clearTimeout(tries.timer)
  setTries(null)
  signIn += 1
}

/** Forgets every sign-in, as at the start of the app */
export function resetSignIn(): void {
  endSignIn()
  unanswered = null
}

function beginTries(licenseKey: string, hadSession: boolean): Tries {
  const next: Tries = {
    licenseKey,
    hadSession,
    refusals: 0,
    nextWait: REALTRAFFIC_SIGN_IN_FIRST_WAIT,
    timer: null,
    isDue: false,
  }
  setTries(next)
  return next
}

/** Says why there is no session, and that the app goes on trying */
function showTrying(reason: string): void {
  const sentence = reason.replace(/[.\s]*$/, '.')
  useRealTrafficStore.setState({ status: 'error', error: `${sentence} ${KEEPS_TRYING}` })
}

function giveUp(error: string): void {
  endSignIn()
  useRealTrafficStore.getState().stopPolling()
  console.warn('[RealTraffic] Authentication failed:', error)
  useRealTrafficStore.setState({ status: 'error', error })
}

function takeSession(result: AuthResult): void {
  console.log('[RealTraffic] Authentication successful, isPro:', result.isPro)
  useRealTrafficStore.setState({ status: 'connected', isPro: result.isPro ?? false, error: null })
}

function tryAfter(current: Tries, wait: number, reason: string | undefined): void {
  console.warn(`[RealTraffic] Signing in again in ${wait / 1000} s:`, reason)
  showTrying(reason ?? REFUSED_ERROR)
  current.timer = setTimeout(() => void tryNow(current), wait)
}

/** Asks the server for a session, and notes what its answer means for later requests */
async function askForSession(licenseKey: string): Promise<AuthResult> {
  const result = await realTrafficService.authenticate(licenseKey)
  noteRequestEnded(result.trafficRateLimit)
  if (result.success) unanswered = null
  else if (result.failure === 'unreachable') unanswered = { licenseKey, at: performance.now() }
  return result
}

/** Whether the server can still hold a session it granted to a sign-in with this key whose answer never came */
function mayStillBeGranted(licenseKey: string): boolean {
  if (unanswered?.licenseKey !== licenseKey) return false
  return performance.now() - unanswered.at < REALTRAFFIC_REFUSED_TRIES * REALTRAFFIC_REFUSED_WAIT
}

/**
 * Waits for the next try after one that failed. Gives up when the server refuses though it holds no session of the app,
 * or has refused often enough for it to have let go of one.
 */
function goOnTrying(current: Tries, result: AuthResult): void {
  if (result.failure === 'unreachable') {
    // The server may hold a session it granted to this try, for as long as any before
    current.refusals = 0
    const wait = current.nextWait
    current.nextWait = Math.min(wait * 2, REALTRAFFIC_SIGN_IN_MAX_WAIT)
    tryAfter(current, wait, result.error)
    return
  }
  current.refusals += 1
  current.nextWait = REALTRAFFIC_SIGN_IN_FIRST_WAIT
  const mayHoldSession = current.hadSession || mayStillBeGranted(current.licenseKey)
  if (mayHoldSession && current.refusals < REALTRAFFIC_REFUSED_TRIES) {
    tryAfter(current, REALTRAFFIC_REFUSED_WAIT, result.error)
    return
  }
  unanswered = null
  giveUp(current.hadSession ? SESSION_LOST_ERROR : (result.error ?? REFUSED_ERROR))
}

async function tryNow(current: Tries): Promise<void> {
  current.timer = null
  current.isDue = heldBySession()
  if (current.isDue) return
  const result = await askForSession(current.licenseKey).catch(
    (error: unknown): AuthResult => ({
      success: false,
      failure: 'unreachable',
      error: `Could not sign in to RealTraffic: ${String(error)}`,
    }),
  )
  if (tries !== current) return
  if (!result.success) {
    goOnTrying(current, result)
    return
  }
  setTries(null)
  takeSession(result)
  useRealTrafficStore.getState().startPolling()
}

/** Makes the try that came due during a vNAS session */
export function tryAfterSession(): void {
  if (tries?.isDue) void tryNow(tries)
}

/**
 * Signs in for the user, in place of any sign-in before. While RealTraffic is the source, the app goes on trying by
 * itself when the server cannot be reached, or refuses after an answer of it was lost.
 *
 * @param licenseKey - RealTraffic license key
 * @returns Whether this sign-in succeeded and still counts
 */
export async function signInForUser(licenseKey: string): Promise<boolean> {
  endSignIn()
  const own = signIn
  useRealTrafficStore.setState({ status: 'connecting', error: null })
  const result = await askForSession(licenseKey)
  if (own !== signIn) return false
  if (result.success) {
    takeSession(result)
    return true
  }
  if (isRealTrafficSource()) goOnTrying(beginTries(licenseKey, false), result)
  else giveUp(result.error ?? REFUSED_ERROR)
  return false
}

/** Gets a new session with the stored license key after the server ended the last one */
export async function replaceLostSession(): Promise<void> {
  endSignIn()
  const { licenseKey } = useGlobalSettingsStore.getState().realtraffic
  if (!licenseKey) {
    giveUp(SESSION_LOST_ERROR)
    return
  }
  console.log('[RealTraffic] Session expired, signing in again')
  showTrying('RealTraffic ended the session')
  await tryNow(beginTries(licenseKey, true))
}
