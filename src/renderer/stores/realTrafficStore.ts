/**
 * RealTraffic Store
 *
 * Zustand store for managing RealTraffic (RTAPI) state.
 * Provides real-world ADS-B aircraft data as an alternative to VATSIM.
 *
 * It holds what the screen reads and the actions others call; the requests are made in `realTrafficPoller`.
 *
 * @see realTrafficPoller - The loop that loads the traffic
 * @see realTrafficSignIn - The sign-in and the app's own tries to repeat it
 * @see RealTrafficService - Service that handles API communication
 * @see useAircraftDataSource - Hook that unifies data sources
 */

import { create } from 'zustand'
import { armNextTurn, disarm, forgetBeforeRestart, watchForPoller } from '@/services/realTrafficPoller'
import { realTrafficService } from '../services/RealTrafficService'
import { heldBySession, isRealTrafficSource } from '../services/realTrafficConditions'
import { endSignIn, signInForUser } from '../services/realTrafficSignIn'
import type { RTConnectionStatus } from '../types/realtraffic'

const SIGN_OUT_WAIT_MS = 3000

/** Waits for the service's sign-out, or the bound when it does not end in time */
async function deauthenticateWithin(ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const bound = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, ms)
  })
  const signOut = realTrafficService.deauthenticate().catch((error: unknown) => {
    console.warn('[RealTraffic] Deauth during sign-out failed:', error)
  })
  try {
    await Promise.race([signOut, bound])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

interface RealTrafficStore {
  // Connection state
  status: RTConnectionStatus
  isPro: boolean
  error: string | null
  /** Whether the app is trying to sign in by itself: a try is under way or waits for its time */
  isRetrying: boolean

  /** When traffic last arrived, in epoch milliseconds; 0 before the first answer */
  lastUpdate: number

  // Polling
  /** Whether the poller is switched on */
  isPolling: boolean
  /** The timer of the next request, or null when none is armed */
  pollingTimeout: number | null
  /** Whether a request for aircraft is in flight */
  isLoading: boolean

  // Stats
  totalAircraftFromApi: number

  // Actions
  authenticate: (licenseKey: string) => Promise<boolean>
  disconnect: () => void
  signOut: () => Promise<{ wasPolling: boolean } | null>
  startPolling: () => void
  stopPolling: () => void
}

export const useRealTrafficStore = create<RealTrafficStore>((set, get) => ({
  // Initial state
  status: 'disconnected',
  isPro: false,
  error: null,
  isRetrying: false,
  lastUpdate: 0,
  isPolling: false,
  pollingTimeout: null,
  isLoading: false,
  totalAircraftFromApi: 0,

  /**
   * Authenticate with RealTraffic API
   *
   * While RealTraffic is the source, a server that cannot be reached is tried again until it answers; the poller then
   * starts by itself.
   *
   * @param licenseKey - RealTraffic license key
   * @returns true if authentication succeeded
   */
  authenticate: async (licenseKey: string): Promise<boolean> => {
    watchForPoller()
    // The new session replaces the one the poller asks under
    if (get().isPolling) get().stopPolling()
    return signInForUser(licenseKey)
  },

  /**
   * Disconnect from RealTraffic API
   * Deauthenticates the session on the server to allow immediate reconnection
   */
  disconnect: () => {
    endSignIn()
    disarm()

    // Deauthenticate from the server (fire-and-forget)
    realTrafficService.deauthenticate().catch((err) => {
      console.warn('[RealTraffic] Deauth during disconnect failed:', err)
    })

    // Reset state (don't wait for deauth to complete)
    set({ status: 'disconnected', isPro: false, error: null, isPolling: false, totalAircraftFromApi: 0 })
  },

  /**
   * Sign out of RealTraffic, waiting a bounded time for the server to release the session. It also ends the app's own
   * tries to sign in again.
   *
   * @returns Whether polling is to resume after another sign-in: it was running, the app was trying to get it running,
   *   or a session held it back while RealTraffic is the source; null when neither connected nor trying to be
   */
  signOut: async (): Promise<{ wasPolling: boolean } | null> => {
    const { status, isPolling, isRetrying } = get()
    if (status !== 'connected' && !isRetrying) return null
    // A session holds polling off, so the choice of source says whether it is to come back
    const wasPolling = isPolling || isRetrying || (heldBySession() && isRealTrafficSource())
    endSignIn()
    get().stopPolling()
    set({ status: 'disconnected', error: null })
    await deauthenticateWithin(SIGN_OUT_WAIT_MS)
    return { wasPolling }
  },

  /**
   * Switch the poller on. It asks for the traffic around the open airport as soon as the server allows it, and waits
   * while there is no airport.
   */
  startPolling: () => {
    const { status } = get()

    if (status !== 'connected') {
      console.log('[RealTraffic] startPolling() skipped: status=', status)
      return
    }

    if (heldBySession()) {
      console.log('[RealTraffic] startPolling() skipped: in a vNAS session')
      return
    }

    console.log('[RealTraffic] Starting polling')
    watchForPoller()
    if (!get().isPolling) forgetBeforeRestart()
    set({ isPolling: true })
    armNextTurn()
  },

  /**
   * Switch the poller off
   */
  stopPolling: () => {
    console.log('[RealTraffic] Stopping polling')
    disarm()
    set({ isPolling: false })
  },
}))

/**
 * Selector for checking if RealTraffic is active and connected
 */
export const selectIsRealTrafficActive = (state: RealTrafficStore): boolean => {
  return state.status === 'connected' && state.totalAircraftFromApi > 0
}
