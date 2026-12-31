/**
 * Hook to set up vNAS Tauri event listeners and auto-restore session.
 *
 * This hook:
 * - Sets up event listeners for real-time updates from the Rust backend
 * - Attempts to restore a previous vNAS session on app startup
 * - Auto-connects if valid tokens are found
 *
 * Should be called once at app initialization (e.g., in App.tsx).
 */
import { useEffect } from 'react'
import { useRealTrafficStore } from '@/stores/realTrafficStore'
import { useAirportStore } from '../stores/airportStore'
import { useGlobalSettingsStore } from '../stores/globalSettingsStore'
import { useUIFeedbackStore } from '../stores/uiFeedbackStore'
import { useVatsimStore } from '../stores/vatsimStore'
import { isInSession, sessionEnvironment, useVnasStore } from '../stores/vnasStore'
import type { VnasAircraft, VnasEnvironment, VnasStateChange } from '../types/vnas'
import { isRemoteMode } from '../utils/remoteMode'
import { decideRoomAirport } from '../utils/roomAirport'
import { getRoomAirportNotice } from '../utils/vnasStatusText'

/** How long the toast saying a room's airport has no tower view stays up */
const ROOM_AIRPORT_NOTICE_TOAST_MS = 5000

/**
 * Follow the session `serial` names (after the store has read its kind and airports):
 * a YAAT room takes the view to its airport, or keeps the current one with a notice when
 * that airport has no tower view. Then subscribe the airport in view, since the hub dropped
 * the old session's subscriptions. Runs once per join, and not at all once a newer join or
 * a disconnect has replaced it; a `connected` from the same session does not stop it.
 */
async function followJoinedSession(serial: number | null): Promise<void> {
  const vnas = useVnasStore.getState()
  if (vnas.status.sessionSerial !== serial || !vnas.followPending) {
    return
  }
  vnas.clearFollowPending()
  if (vnas.status.state !== 'subscribing' && vnas.status.state !== 'connected') {
    return
  }
  const airportStore = useAirportStore.getState()
  const decision = decideRoomAirport({
    sessionKind: vnas.status.sessionKind,
    isRemote: isRemoteMode(),
    facilityId: vnas.sessionFacilities[0] ?? '',
    hasAirport: (icao) => airportStore.airports.has(icao),
    currentIcao: airportStore.currentAirport?.icao ?? null,
  })
  if (decision.action === 'switch') {
    console.log('[vNAS] Following the room to its airport:', decision.icao)
    // RealTraffic remote browsers stay at their own airport when the room moves this one
    airportStore.selectAirport(decision.icao, { skipRealTrafficBroadcast: true })
  } else if (decision.action === 'notice') {
    const notice = getRoomAirportNotice(decision.facilityId)
    console.log(`[vNAS] ${notice}`)
    vnas.setRoomAirportNotice(notice)
    useUIFeedbackStore.getState().showFeedback(notice, 'info', ROOM_AIRPORT_NOTICE_TOAST_MS)
  }

  const icao = useAirportStore.getState().currentAirport?.icao
  if (icao) {
    await vnas.subscribeToFacility(icao, { fromFollow: true }).catch((err) => {
      console.warn('[vNAS] Failed to subscribe after joining a session:', err)
    })
  }
}

/** Whether the feed is off only because of a session: `applySessionFeed` stopped it, or `startVatsimFeed` skipped it */
let feedHeld = false

/** Whether VATSIM is the data source, so its feed may run at all */
function isVatsimSource(): boolean {
  return useGlobalSettingsStore.getState().realtraffic.dataSource === 'vatsim'
}

/**
 * Start the VATSIM feed, unless the page is in a session that is outside Live, whose traffic it
 * would blend with, or whose environment has not been read yet, so that nothing is fetched for a
 * session outside Live (an answer that comes after a later stop is dropped). A start held back is
 * made up for once a session turns out to be Live (`applySessionFeed`) or vNAS disconnects. Every
 * start of the feed goes through here.
 */
export function startVatsimFeed(): void {
  const store = useVnasStore.getState()
  feedHeld = isInSession(store.status) && sessionEnvironment(store) !== 'live'
  if (feedHeld) {
    console.log('[vNAS] In a session outside Live, or not read yet — holding back VATSIM data feed polling')
    return
  }
  useVatsimStore.getState().startPolling()
}

/**
 * Set the VATSIM feed by the environment read for the session the page is in: stopped outside
 * Live, and in Live started again when a session is why it is off. A feed that is off for
 * another reason (the app's start-up has not reached it, RealTraffic is the source) stays off.
 */
function applySessionFeed(environment: VnasEnvironment): void {
  if (environment === 'live') {
    if (feedHeld && isVatsimSource()) {
      console.log('[vNAS] In a Live session — resuming VATSIM data feed polling')
      startVatsimFeed()
    }
    return
  }
  const { isPolling, stopPolling } = useVatsimStore.getState()
  if (isPolling) {
    console.log(`[vNAS] In a ${environment} session — stopping VATSIM data feed polling`)
    feedHeld = true
    stopPolling()
  }
}

// The read that brings a session's environment can be any status read (the join's, a connect's, a
// subscribe's), so the feed follows the store rather than one caller. A state event alone brings none.
useVnasStore.subscribe((store, previous) => {
  const environment = sessionEnvironment(store)
  if (environment !== null && environment !== sessionEnvironment(previous)) {
    applySessionFeed(environment)
  }
})

/**
 * Start the VATSIM feed after a disconnect, when VATSIM is the data source. Only a disconnect
 * leaves the environment: a session that ends to waiting leaves the feed as it is.
 */
function resumeFeedAfterDisconnect(): void {
  if (isVatsimSource()) {
    console.log('[vNAS] Disconnected — resuming VATSIM data feed polling')
    startVatsimFeed()
  }
}

/** Stop RealTraffic on joining a session, and start it again on leaving when it is the source and signed in */
function applySessionToRealTraffic(inSession: boolean): void {
  const { isPolling, status, startPolling, stopPolling } = useRealTrafficStore.getState()
  if (inSession) {
    if (isPolling) {
      console.log('[vNAS] In a session — stopping RealTraffic polling')
      stopPolling()
    }
    return
  }
  if (useGlobalSettingsStore.getState().realtraffic.dataSource === 'realtraffic' && status === 'connected') {
    console.log('[vNAS] Left the session — resuming RealTraffic polling')
    startPolling()
  }
}

useVnasStore.subscribe((store, previous) => {
  const inSession = isInSession(store.status)
  if (inSession !== isInSession(previous.status)) {
    applySessionToRealTraffic(inSession)
  }
})

/** Fetch the joined session's ARTCC and log it; the store logs the airports wherever it asks for them */
async function logSessionInfo(): Promise<void> {
  try {
    const artcc = await useVnasStore.getState().getSessionArtcc()
    console.log('[vNAS] Session info - ARTCC:', artcc)
  } catch (err) {
    console.warn('[vNAS] Failed to fetch session info:', err)
  }
}

/**
 * Ask for the session's airports again while the list is empty. A join looks them up once, so a
 * failed Data API answer leaves none, and a page reloaded onto a connected session saw no join.
 */
async function askForMissingAirports(): Promise<void> {
  const vnas = useVnasStore.getState()
  if (vnas.sessionFacilities.length === 0) {
    await vnas.getSessionAirports()
  }
}

/**
 * Handle one `vnas-state-changed` event: apply the state, tell remote browsers, resume the
 * VATSIM feed after a disconnect, and follow a joined session.
 */
export async function handleSessionStateEvent(change: VnasStateChange): Promise<void> {
  const { state, sessionSerial } = change
  console.log('[vNAS] State changed:', state)
  // Applies the state and its session's serial now; the status re-read that goes with it
  // (how the last session ended, the joined session's kind) is awaited below
  const following = useVnasStore.getState().followSessionState(change)

  // Broadcast vNAS state to remote browsers
  const { invoke } = await import('@tauri-apps/api/core')
  invoke('broadcast_vnas_state', { state }).catch(() => {})

  if (state === 'disconnected') {
    resumeFeedAfterDisconnect()
  }

  await following
  if (state === 'subscribing') {
    await followJoinedSession(sessionSerial)
  }
  if (state === 'subscribing' || state === 'connected') {
    await logSessionInfo()
  }
  // Not at subscribing, where the join's own lookup is under way
  if (state === 'connected') {
    await askForMissingAirports()
  }
}

// Module-level flag to prevent double initialization from React Strict Mode.
// Using module-level instead of useRef because Strict Mode unmount/remount
// would reset the ref, but we want to prevent the second initialization entirely.
let vnasInitialized = false

export function useVnasEvents(): void {
  const handleAircraftUpdate = useVnasStore((state) => state.handleAircraftUpdate)
  const removeAircraft = useVnasStore((state) => state.removeAircraft)
  const setError = useVnasStore((state) => state.setError)
  const tryRestoreSession = useVnasStore((state) => state.tryRestoreSession)
  const connect = useVnasStore((state) => state.connect)
  const subscribeToFacility = useVnasStore((state) => state.subscribeToFacility)
  const setSubscribedFacilities = useVnasStore((state) => state.setSubscribedFacilities)
  const isSubscribedTo = useVnasStore((state) => state.isSubscribedTo)
  const getSessionArtcc = useVnasStore((state) => state.getSessionArtcc)
  const vnasState = useVnasStore((state) => state.status.state)
  const subscribedFacilities = useVnasStore((state) => state.status.subscribedFacilities)
  const currentAirport = useAirportStore((state) => state.currentAirport)

  // Auto-subscribe when airport changes and vNAS is ready.
  // This handles the race condition where vNAS connects before airport is loaded.
  // subscribedFacilities is in deps so the effect re-fires when a sibling subscription
  // completes during the same 'subscribing' state — multiple concurrent facility subscriptions
  // are a real scenario. The !isSubscribedTo(icao) guard prevents double-fire.
  // biome-ignore lint/correctness/useExhaustiveDependencies: subscribedFacilities triggers re-evaluation when a concurrent sibling subscription completes
  useEffect(() => {
    if (isRemoteMode()) return

    // Only auto-subscribe when vNAS is in 'subscribing' state (connected but not subscribed yet)
    // and we have a current airport that we're not already subscribed to
    const icao = currentAirport?.icao
    if (vnasState === 'subscribing' && icao && !isSubscribedTo(icao)) {
      console.log('[vNAS] Auto-subscribing to airport:', icao)
      subscribeToFacility(icao).catch((err) => {
        console.warn('[vNAS] Failed to auto-subscribe to airport:', err)
      })
    }
  }, [vnasState, currentAirport?.icao, subscribeToFacility, isSubscribedTo, subscribedFacilities])

  useEffect(() => {
    // Only set up listeners in Tauri mode (not remote browser)
    if (isRemoteMode()) {
      return
    }

    // Prevent double initialization from React Strict Mode
    if (vnasInitialized) {
      console.log('[vNAS] Already initialized, skipping (Strict Mode protection)')
      return
    }
    vnasInitialized = true

    let unlistenState: (() => void) | null = null
    let unlistenAircraft: (() => void) | null = null
    let unlistenDisconnected: (() => void) | null = null
    let unlistenError: (() => void) | null = null
    let unlistenSubscriptions: (() => void) | null = null

    const setupListenersAndRestore = async () => {
      try {
        const { listen } = await import('@tauri-apps/api/event')

        // Listen for state changes
        unlistenState = await listen<VnasStateChange>('vnas-state-changed', (event) =>
          handleSessionStateEvent(event.payload),
        )

        // Listen for aircraft updates
        unlistenAircraft = await listen<VnasAircraft>('vnas-aircraft-update', (event) => {
          handleAircraftUpdate(event.payload)
        })

        // Listen for the host's subscribed-facility list (the source of truth).
        // The backend clears it when the session ends.
        unlistenSubscriptions = await listen<string[]>('vnas-subscriptions-changed', (event) => {
          setSubscribedFacilities(event.payload)
        })

        // Listen for aircraft disconnections
        // An explicit message from the SignalR hub that the aircraft's vNAS feed is
        // over — different from simply not receiving updates (idle aircraft at gate).
        // removeAircraft() drops its vNAS observations from the timeline, so it falls
        // back to VATSIM when VATSIM also reports it.
        unlistenDisconnected = await listen<string>('vnas-aircraft-disconnected', (event) => {
          console.log('[vNAS] Aircraft disconnected:', event.payload)
          removeAircraft(event.payload)
        })

        // Listen for errors
        unlistenError = await listen<string>('vnas-error', (event) => {
          console.error('[vNAS] Error:', event.payload)
          setError(event.payload)
        })

        console.log('[vNAS] Event listeners set up')

        // Try to restore previous session
        console.log('[vNAS] Attempting to restore previous session...')
        const restored = await tryRestoreSession('live')
        if (restored) {
          console.log('[vNAS] Session restored, connecting...')
          try {
            await connect()
            console.log('[vNAS] Connected after session restore')

            // Fetch the session's ARTCC and log it
            try {
              const artcc = await getSessionArtcc()
              console.log('[vNAS] Session info after restore - ARTCC:', artcc)
            } catch (err) {
              console.warn('[vNAS] Failed to fetch session info after restore:', err)
            }

            // A host that was already connected emits no join, so nothing else fetches the airports
            await askForMissingAirports()

            // Auto-subscribe to current airport if one is selected
            const currentAirport = useAirportStore.getState().currentAirport
            if (currentAirport?.icao) {
              console.log('[vNAS] Auto-subscribing to:', currentAirport.icao)
              await subscribeToFacility(currentAirport.icao)
            }
          } catch (err) {
            console.warn('[vNAS] Failed to connect after restore:', err)
          }
        } else {
          console.log('[vNAS] No valid session to restore')
        }
      } catch (error) {
        console.warn('[vNAS] Failed to set up event listeners:', error)
      }
    }

    setupListenersAndRestore()

    // Cleanup on unmount
    return () => {
      unlistenState?.()
      unlistenAircraft?.()
      unlistenDisconnected?.()
      unlistenError?.()
      unlistenSubscriptions?.()
    }
  }, [
    handleAircraftUpdate,
    removeAircraft,
    setError,
    tryRestoreSession,
    connect,
    subscribeToFacility,
    setSubscribedFacilities,
    getSessionArtcc,
  ])
}
