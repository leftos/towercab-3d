/**
 * RealTraffic Store
 *
 * Zustand store for managing RealTraffic (RTAPI) state.
 * Provides real-world ADS-B aircraft data as an alternative to VATSIM.
 *
 * @see RealTrafficService - Service that handles API communication
 * @see useAircraftDataSource - Hook that unifies data sources
 */

import { create, type StoreApi } from 'zustand'
import { isInSession, useVnasStore } from '@/stores/vnasStore'
import { SOURCE_DISPLAY_DELAYS } from '../constants/aircraft-timeline'
import { REALTRAFFIC_DEFAULT_POLL_INTERVAL } from '../constants/realtraffic'
import { realTrafficService, type TrafficResult } from '../services/RealTrafficService'
import type { AircraftMetadata, AircraftObservation } from '../types/aircraft-timeline'
import type { RTConnectionStatus } from '../types/realtraffic'
import { isRemoteMode } from '../utils/remoteMode'
import { useAircraftTimelineStore } from './aircraftTimelineStore'
import { useGlobalSettingsStore } from './globalSettingsStore'

interface ReferencePosition {
  latitude: number
  longitude: number
}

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

type TrafficAircraft = NonNullable<TrafficResult['aircraft']>[number]
type SetRealTraffic = StoreApi<RealTrafficStore>['setState']
type GetRealTraffic = StoreApi<RealTrafficStore>['getState']

/** Whether a vNAS session keeps real-world traffic out: no request is made and no answer is taken */
function heldBySession(): boolean {
  return isInSession(useVnasStore.getState().status)
}

/** Ends a fetch whose answer came during a session, which drops it; false outside a session */
function dropIfHeld(set: SetRealTraffic): boolean {
  if (!heldBySession()) return false
  set({ isLoading: false })
  return true
}

/** Where the next fetch asks about, or null when none is to be made now */
function nextFetchPosition(get: GetRealTraffic): ReferencePosition | null {
  const { referencePosition, status, isLoading, isPolling } = get()

  // Skip if not connected - but clean up polling state to prevent silent death
  // This can happen if status changes (e.g., re-auth starts) while we're polling
  if (status !== 'connected') {
    if (isPolling) {
      console.warn('[RealTraffic] fetchData called but status is', status, '- stopping polling')
      get().stopPolling()
    }
    return null
  }

  if (heldBySession()) {
    if (isPolling) {
      console.log('[RealTraffic] In a vNAS session - stopping polling')
      get().stopPolling()
    }
    return null
  }

  // If no reference position yet, schedule next fetch and return
  // This keeps polling active while waiting for airport selection
  if (!referencePosition) {
    get().scheduleNextFetch()
    return null
  }

  // Prevent concurrent fetches - this avoids race conditions
  return isLoading ? null : referencePosition
}

/** Signs in again after the server ended the session, and resumes polling; gives up with an error */
async function signInAgain(set: SetRealTraffic, get: GetRealTraffic): Promise<void> {
  if (get().status !== 'connected') return
  console.log('[RealTraffic] Session expired, attempting automatic reconnection...')

  // Get the license key from settings and attempt re-authentication
  const licenseKey = useGlobalSettingsStore.getState().realtraffic.licenseKey
  if (licenseKey) {
    // Stop current polling before re-auth (authenticate() will handle this too, but be explicit)
    get().stopPolling()

    const authSuccess = await get().authenticate(licenseKey)
    if (authSuccess && !isRemoteMode()) {
      console.log('[RealTraffic] Automatic reconnection successful, resuming polling')
      get().startPolling()
      return
    }
  }

  // Re-auth failed or no license key - give up
  console.warn('[RealTraffic] Automatic reconnection failed')
  set({
    status: 'error',
    error: 'RealTraffic ended the session, and the app could not sign in again. Press Connect.',
  })
}

/** Signs in again when the session is gone; any other failure is shown and polling goes on */
async function handleFetchFailure(set: SetRealTraffic, get: GetRealTraffic, error: string | undefined): Promise<void> {
  // Handle authentication errors specially - attempt automatic reconnection
  if (error?.includes('Session expired') || error?.includes('Not authenticated')) {
    set({ isLoading: false })
    await signInAgain(set, get)
    return
  }

  // For other errors (rate limit, network), keep trying
  set({ error: error ?? 'Failed to fetch traffic data', isLoading: false })
  // Still schedule next fetch - don't stop polling on transient errors
  get().scheduleNextFetch()
}

/** False for an invalid callsign (empty or the string "null") and for a ground operations vehicle ("OPS") */
function isTrafficCallsign(state: TrafficAircraft): boolean {
  const { callsign } = state
  return !!callsign && callsign !== 'null' && callsign.trim() !== '' && !callsign.toUpperCase().startsWith('OPS')
}

/** The active aircraft with up to `max` parked ones around `position` added; unchanged when those cannot be read */
async function addParkedAircraft(
  active: TrafficAircraft[],
  position: ReferencePosition,
  radiusNm: number,
  max: number,
): Promise<TrafficAircraft[]> {
  const result = await realTrafficService.fetchParkedTraffic(position.latitude, position.longitude, radiusNm)
  if (!result.success || !result.aircraft) return active

  const parked = result.aircraft.filter(isTrafficCallsign).slice(0, max)
  // Active aircraft already on the ground might be among the parked ones
  const activeCallsigns = new Set(active.map((a) => a.callsign))
  return [...active, ...parked.filter((p) => !activeCallsigns.has(p.callsign))]
}

/** One aircraft's position as the timeline takes it; `observedAtSeconds` is when ADS-B saw it */
function toObservation(state: TrafficAircraft, observedAtSeconds: number, receivedAt: number): AircraftObservation {
  return {
    latitude: state.latitude,
    longitude: state.longitude,
    altitude: state.altitude,
    heading: state.heading,
    groundspeed: state.groundspeed,
    groundTrack: state.groundTrack ?? null,
    // Only trust heading when true_heading was available from ADS-B
    // If trueHeading is null, heading was derived from track or is a fallback
    headingIsTrue: state.trueHeading != null,
    // Extended ADS-B data
    onGround: state.onGround != null ? state.onGround === 1 : null,
    pitch: null, // Not provided by RealTraffic ADS-B
    roll: state.roll ?? null,
    verticalRate: state.baroRate ?? null, // Actual ADS-B vertical rate in fpm
    observedAt: observedAtSeconds * 1000,
    receivedAt,
    source: 'realtraffic',
    displayDelay: SOURCE_DISPLAY_DELAYS.realtraffic,
  }
}

function toMetadata(state: TrafficAircraft): AircraftMetadata {
  return {
    cid: state.cid,
    aircraftType: state.aircraftType,
    transponder: state.transponder,
    departure: state.departure,
    arrival: state.arrival,
    isParked: state.isParked,
  }
}

/** Feeds the aircraft into the unified timeline store, leaving out those with no time of observation */
function addToTimeline(aircraft: TrafficAircraft[], receivedAt: number): void {
  const batch: Array<{ callsign: string; observation: AircraftObservation; metadata: AircraftMetadata }> = []
  for (const state of aircraft) {
    if (state.apiTimestamp && state.apiTimestamp > 0) {
      const observation = toObservation(state, state.apiTimestamp, receivedAt)
      batch.push({ callsign: state.callsign, observation, metadata: toMetadata(state) })
    }
  }
  if (batch.length > 0) {
    useAircraftTimelineStore.getState().addObservationBatch(batch)
  }
}

/** Takes a fetch's aircraft, answered at `now`, into the timeline and the store, then schedules the next fetch */
function recordTraffic(
  set: SetRealTraffic,
  get: GetRealTraffic,
  aircraft: TrafficAircraft[],
  rateLimit: number | undefined,
  now: number,
): void {
  addToTimeline(aircraft, now)

  // Guard against NaN/undefined - keep existing rate limit if new one is invalid
  const newRateLimit = typeof rateLimit === 'number' && !Number.isNaN(rateLimit) ? rateLimit : get().trafficRateLimit

  // Calculate actual interval for timing reference
  const lastUpdate = get().lastUpdate
  const actualInterval = lastUpdate > 0 ? now - lastUpdate : newRateLimit

  set({
    lastUpdate: now,
    updateInterval: actualInterval,
    trafficRateLimit: newRateLimit,
    totalAircraftFromApi: aircraft.length,
    isLoading: false,
    error: null,
  })

  // Schedule next fetch if polling is active
  // Use setTimeout chained after completion to ensure proper timing
  get().scheduleNextFetch()
}

interface RealTrafficStore {
  // Connection state
  status: RTConnectionStatus
  isPro: boolean
  error: string | null

  // Rate limiting
  trafficRateLimit: number

  // Historical data (Pro license only)
  timeOffset: number

  // Reference position for bounding box queries
  referencePosition: ReferencePosition | null

  // Timing
  lastUpdate: number
  updateInterval: number

  // Polling
  isPolling: boolean // Flag indicating polling is active
  pollingTimeout: number | null // Timer for next fetch
  isLoading: boolean

  // Stats
  totalAircraftFromApi: number

  // Actions
  authenticate: (licenseKey: string) => Promise<boolean>
  disconnect: () => void
  signOut: () => Promise<{ wasPolling: boolean } | null>
  fetchData: () => Promise<void>
  scheduleNextFetch: () => void
  startPolling: () => void
  stopPolling: () => void
  setReferencePosition: (lat: number, lon: number) => void
  setTimeOffset: (minutes: number) => void
}

export const useRealTrafficStore = create<RealTrafficStore>((set, get) => ({
  // Initial state
  status: 'disconnected',
  isPro: false,
  error: null,
  trafficRateLimit: REALTRAFFIC_DEFAULT_POLL_INTERVAL,
  timeOffset: 0,
  referencePosition: null,
  lastUpdate: 0,
  updateInterval: REALTRAFFIC_DEFAULT_POLL_INTERVAL,
  isPolling: false,
  pollingTimeout: null,
  isLoading: false,
  totalAircraftFromApi: 0,

  /**
   * Authenticate with RealTraffic API
   *
   * @param licenseKey - RealTraffic license key
   * @returns true if authentication succeeded
   */
  authenticate: async (licenseKey: string): Promise<boolean> => {
    const { isPolling } = get()
    console.log('[RealTraffic] authenticate() called, current isPolling:', isPolling)

    // If we're currently polling, stop it first to prevent race conditions
    // This can happen during re-authentication or React StrictMode double-mount
    if (isPolling) {
      console.log('[RealTraffic] Stopping existing polling before re-authentication')
      get().stopPolling()
    }

    set({ status: 'connecting', error: null })

    const result = await realTrafficService.authenticate(licenseKey)

    if (result.success) {
      console.log('[RealTraffic] Authentication successful, isPro:', result.isPro)
      set({
        status: 'connected',
        isPro: result.isPro ?? false,
        trafficRateLimit: result.trafficRateLimit ?? REALTRAFFIC_DEFAULT_POLL_INTERVAL,
        updateInterval: result.trafficRateLimit ?? REALTRAFFIC_DEFAULT_POLL_INTERVAL,
        error: null,
      })
      return true
    } else {
      console.warn('[RealTraffic] Authentication failed:', result.error)
      set({
        status: 'error',
        error: result.error ?? 'Could not sign in to RealTraffic. Check the license key.',
      })
      return false
    }
  },

  /**
   * Disconnect from RealTraffic API
   * Deauthenticates the session on the server to allow immediate reconnection
   */
  disconnect: () => {
    const { pollingTimeout } = get()

    // Stop polling if active
    if (pollingTimeout) {
      clearTimeout(pollingTimeout)
    }

    // Deauthenticate from the server (fire-and-forget)
    realTrafficService.deauthenticate().catch((err) => {
      console.warn('[RealTraffic] Deauth during disconnect failed:', err)
    })

    // Reset state (don't wait for deauth to complete)
    set({
      status: 'disconnected',
      isPro: false,
      error: null,
      isPolling: false,
      pollingTimeout: null,
      totalAircraftFromApi: 0,
    })
  },

  /**
   * Sign out of RealTraffic, waiting a bounded time for the server to release the session
   *
   * @returns Whether polling is to resume after another sign-in: it was running, or a session held it
   *   back while RealTraffic is the source; null when not connected
   */
  signOut: async (): Promise<{ wasPolling: boolean } | null> => {
    if (get().status !== 'connected') return null
    // A session holds polling off, so the choice of source says whether it is to come back
    const isSource = useGlobalSettingsStore.getState().realtraffic.dataSource === 'realtraffic'
    const wasPolling = get().isPolling || (heldBySession() && isSource)
    get().stopPolling()
    set({ status: 'disconnected' })
    await deauthenticateWithin(SIGN_OUT_WAIT_MS)
    return { wasPolling }
  },

  /**
   * Fetch traffic data from RealTraffic API
   */
  fetchData: async () => {
    const position = nextFetchPosition(get)
    if (!position) return

    const { timeOffset } = get()
    set({ isLoading: true })

    // Get settings
    const rtSettings = useGlobalSettingsStore.getState().realtraffic
    const radiusNm = rtSettings.radiusNm
    const maxParkedAircraft = rtSettings.maxParkedAircraft ?? 0

    const result = await realTrafficService.fetchTraffic(position.latitude, position.longitude, radiusNm, timeOffset)
    if (dropIfHeld(set)) return
    const answeredAt = Date.now()

    if (!result.success) {
      await handleFetchFailure(set, get, result.error)
      return
    }

    let aircraft = (result.aircraft ?? []).filter(isTrafficCallsign)

    // Fetch parked aircraft if enabled (maxParkedAircraft > 0)
    if (maxParkedAircraft > 0) {
      aircraft = await addParkedAircraft(aircraft, position, radiusNm, maxParkedAircraft)
      if (dropIfHeld(set)) return
    }

    recordTraffic(set, get, aircraft, result.trafficRateLimit, answeredAt)
  },

  /**
   * Schedule the next fetch after the rate limit delay
   *
   * Called after each fetch completes. Uses setTimeout to ensure
   * the delay is measured from completion, not from scheduling.
   */
  scheduleNextFetch: () => {
    const { isPolling, pollingTimeout, status, trafficRateLimit } = get()

    // Only schedule if we're actively polling and connected
    if (!isPolling || status !== 'connected') {
      return
    }

    // Clear any existing timeout
    if (pollingTimeout) {
      clearTimeout(pollingTimeout)
    }

    // Wait the full rate limit after receiving the response.
    // Since we measure from after the response arrives, and the server measures
    // from when it receives our request, our next request should arrive at least
    // (rateLimit + networkLatency) after the previous one from the server's perspective.
    const timeout = setTimeout(() => {
      get().fetchData()
    }, trafficRateLimit)

    set({ pollingTimeout: timeout })
  },

  /**
   * Start polling for traffic data
   */
  startPolling: () => {
    const { isPolling, status } = get()

    // Don't start if already polling or not connected
    if (isPolling || status !== 'connected') {
      console.log('[RealTraffic] startPolling() skipped: isPolling=', isPolling, 'status=', status)
      return
    }

    if (heldBySession()) {
      console.log('[RealTraffic] startPolling() skipped: in a vNAS session')
      return
    }

    console.log('[RealTraffic] Starting polling')
    // Set polling flag and fetch immediately
    set({ isPolling: true })
    get().fetchData()
  },

  /**
   * Stop polling for traffic data
   */
  stopPolling: () => {
    console.log('[RealTraffic] Stopping polling')
    const { pollingTimeout } = get()
    if (pollingTimeout) {
      clearTimeout(pollingTimeout)
    }
    set({ isPolling: false, pollingTimeout: null })
  },

  /**
   * Set reference position for traffic queries
   *
   * Called when airport changes or camera moves significantly.
   */
  setReferencePosition: (latitude: number, longitude: number) => {
    set({ referencePosition: { latitude, longitude } })

    // Only fetch immediately if connected AND not already polling
    // (polling will pick up the new position on the next cycle)
    const { status, isPolling } = get()
    if (status === 'connected' && !isPolling) {
      get().fetchData()
    }
  },

  /**
   * Set time offset for historical data (Pro license only)
   *
   * @param minutes - Minutes into the past (0 = real-time)
   */
  setTimeOffset: (minutes: number) => {
    const { isPro } = get()

    // Only allow time offset for Pro licenses
    if (!isPro && minutes > 0) {
      return
    }

    set({ timeOffset: Math.max(0, Math.min(60, minutes)) })

    // Fetch with new time offset if connected
    if (get().status === 'connected') {
      get().fetchData()
    }
  },
}))

/**
 * Selector for checking if RealTraffic is active and connected
 */
export const selectIsRealTrafficActive = (state: RealTrafficStore): boolean => {
  return state.status === 'connected' && state.totalAircraftFromApi > 0
}
