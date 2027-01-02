/**
 * Remote Observations WebSocket Hook
 *
 * Connects to the host's /api/observations/ws endpoint to receive unified
 * aircraft observations from all data sources (VATSIM, vNAS, RealTraffic).
 *
 * This hook is only active in remote mode (browser clients connecting to
 * the Tauri host). In host mode, observations are received directly from
 * the data sources.
 *
 * ## Message Types Received
 * - `init`: Initial state with session/subscription info
 * - `observations`: Batch of aircraft position updates
 * - `removals`: Aircraft that have disconnected
 * - `source_drops`: Sources whose data ended, with what each aircraft carries on from
 * - `history`: After connect, the earlier reports of one aircraft being pushed back
 * - `subscriptions`: Current vNAS subscriptions (when changed)
 * - `session_facilities`: The session's airports with the subscriptions, when the airports change
 * - `airport_sync`: Airport synchronization for RealTraffic mode
 * - `model_cache`: The model cache was cleared or its folder changed
 *
 * The socket itself, with its reconnects and the host's heartbeats, lives in `services/remoteSocket.ts`.
 *
 * ## Sending Messages
 * Remote clients can request:
 * - `subscribe`: Subscribe to a vNAS facility
 * - `unsubscribe`: Unsubscribe from a vNAS facility
 * - `set_airport`: Change the synced airport (RealTraffic mode only)
 */

import { useEffect } from 'react'
import { openRemoteSocket, type RemoteSocket } from '@/services/remoteSocket'
import type { PushHistory } from '@/stores/timeline/pushHistory'
import type { RemoteAircraftHistory, RemoteObservationData, RemoteSourceDrop } from '@/types/remote'
import { SOURCE_DISPLAY_DELAYS } from '../constants/aircraft-timeline'
import { useAircraftTimelineStore } from '../stores/aircraftTimelineStore'
import type { SourceDrop } from '../stores/heldUpdates'
import { useRemoteStatusStore } from '../stores/remoteStatusStore'
import { useVnasStore } from '../stores/vnasStore'
import type { AircraftDataSource, AircraftMetadata, AircraftObservation } from '../types/aircraft-timeline'
import { getApiBaseUrl, isRemoteMode } from '../utils/remoteMode'

/**
 * Map one observation from the host's WebSocket into the timeline store's observation and metadata.
 *
 * @param obs - The observation as the host sent it
 * @param now - Local receive time in ms, used for reconciliation
 * @returns The callsign, observation and metadata for `addObservationBatch`
 */
export function toTimelineObservation(
  obs: RemoteObservationData,
  now: number,
): { callsign: string; observation: AircraftObservation; metadata: AircraftMetadata } {
  const observation: AircraftObservation = {
    latitude: obs.latitude,
    longitude: obs.longitude,
    altitude: obs.altitude,
    heading: obs.heading,
    groundspeed: obs.groundspeed,
    groundspeedIsSeed: obs.groundspeedIsSeed ?? undefined,
    groundTrack: obs.groundTrack ?? null,
    verticalRate: obs.verticalRate ?? null,
    onGround: obs.onGround ?? null,
    heightAboveGround: obs.heightAboveGround ?? undefined,
    pitch: obs.pitch,
    roll: obs.roll,
    headingIsTrue:
      typeof obs.headingIsTrue === 'boolean' ? obs.headingIsTrue : obs.source === 'vnas' || obs.source === 'vatsim',
    source: obs.source as 'vatsim' | 'vnas' | 'realtraffic',
    observedAt: obs.observedAt,
    receivedAt: now, // Use local time for reconciliation
    roundMs: obs.roundMs ?? undefined,
    drawnDelayMs: obs.drawnDelayMs ?? undefined,
    displayDelay:
      SOURCE_DISPLAY_DELAYS[obs.source as keyof typeof SOURCE_DISPLAY_DELAYS] ?? SOURCE_DISPLAY_DELAYS.vatsim,
  }

  const metadata: AircraftMetadata = {
    cid: 0, // Unknown CID for remote observations
    aircraftType: obs.typeCode ?? 'UNKN',
    transponder: '', // Unknown transponder for remote observations
    departure: obs.origin,
    arrival: obs.destination,
  }

  return { callsign: obs.callsign, observation, metadata }
}

/**
 * Map a source-drops message from the host's WebSocket into the drops the timeline store takes. The times of a drop and
 * the receipt of its seed are moved to this browser's clock so that each keeps the age it had when the host sent it;
 * the seed's observed time stays the source's own.
 *
 * @param message - The message as the host sent it
 * @param now - Local receive time in ms
 * @returns The drops for `applySourceDrops`
 */
export function toSourceDrops(message: { drops: RemoteSourceDrop[]; sent_at: number }, now: number): SourceDrop[] {
  const onThisClock = (hostTime: number) => now - (message.sent_at - hostTime)
  return message.drops.map(({ callsign, source, seed, at }) => ({
    callsign,
    source: source as AircraftDataSource,
    seed: seed ? toTimelineObservation(seed, onThisClock(seed.receivedAt)) : null,
    at: onThisClock(at),
  }))
}

/**
 * Map a history message from the host's WebSocket into what `addHistory` takes. Each receipt, and the time VATSIM last
 * listed the aircraft, is moved to this browser's clock so that it keeps the age it had when the host sent it; the
 * observed times stay the source's own.
 *
 * @param message - The message as the host sent it
 * @param now - Local receive time in ms
 * @returns The history of the one aircraft
 */
function toPushHistory({ aircraft, sent_at }: Omit<HistoryMessage, 'type'>, now: number): PushHistory {
  const onThisClock = (hostTime: number) => now - (sent_at - hostTime)
  const { callsign, lastListedAt } = aircraft
  const reports = aircraft.observations.map((obs) => toTimelineObservation(obs, onThisClock(obs.receivedAt)))
  const history = {
    callsign,
    observations: reports.map(({ observation }) => observation),
    // Every report names the same flight plan and type
    metadata: reports[0].metadata,
    lastListedAt: lastListedAt === null ? null : onThisClock(lastListedAt),
  }
  return { sentAt: now, aircraft: [history] }
}

// Types for WebSocket messages (match Rust types in server/observations.rs)

interface InitMessage {
  type: 'init'
  session_facilities: string[]
  subscribed_facilities: string[]
  vnas_state: string
  /** The number of the model cache; an older host leaves it out */
  cache_generation?: number
}

interface ObservationsMessage {
  type: 'observations'
  data: RemoteObservationData[]
}

interface RemovalsMessage {
  type: 'removals'
  callsigns: string[]
}

interface SourceDropsMessage {
  type: 'source_drops'
  drops: RemoteSourceDrop[]
  sent_at: number
}

interface HistoryMessage {
  type: 'history'
  aircraft: RemoteAircraftHistory
  sent_at: number
}

interface SubscriptionsMessage {
  type: 'subscriptions'
  facilities: string[]
}

interface SessionFacilitiesMessage {
  type: 'session_facilities'
  session_facilities: string[]
  subscribed_facilities: string[]
}

interface AirportSyncMessage {
  type: 'airport_sync'
  icao: string | null
  realtraffic_active: boolean
}

interface VnasStateMessage {
  type: 'vnas_state'
  state: string
}

interface ModelCacheMessage {
  type: 'model_cache'
  generation: number
}

type WebSocketMessage =
  | InitMessage
  | ObservationsMessage
  | RemovalsMessage
  | SourceDropsMessage
  | HistoryMessage
  | SubscriptionsMessage
  | SessionFacilitiesMessage
  | AirportSyncMessage
  | VnasStateMessage
  | ModelCacheMessage

type VnasState = ReturnType<typeof useVnasStore.getState>['status']['state']

// The page's socket, for the requests below
let remoteSocket: RemoteSocket | null = null

/**
 * Hook to receive observations from the host app via WebSocket.
 * Only active in remote mode.
 */
export function useRemoteObservations(): void {
  useEffect(() => {
    if (!isRemoteMode()) return

    // Convert http:// to ws:// for WebSocket
    const socket = openRemoteSocket(`${getApiBaseUrl().replace(/^http/, 'ws')}/api/observations/ws`, {
      onConnectedChange: (connected) => useRemoteStatusStore.getState().setWsConnected(connected),
      onMessage: (message) => applyMessage(message as WebSocketMessage),
    })
    remoteSocket = socket

    return () => {
      socket.stop()
      remoteSocket = null
    }
  }, [])
}

/** Apply one message of the host to the stores; a type this page does not know changes nothing. */
function applyMessage(message: WebSocketMessage): void {
  switch (message.type) {
    case 'init':
      applyInit(message)
      break

    case 'observations':
      applyObservations(message.data)
      break

    case 'removals':
      removeAll(message.callsigns)
      break

    case 'source_drops':
      useAircraftTimelineStore.getState().applySourceDrops(toSourceDrops(message, Date.now()))
      break

    case 'history':
      useAircraftTimelineStore.getState().addHistory(toPushHistory(message, Date.now()))
      break

    case 'subscriptions':
      console.log('[RemoteObservations] Subscriptions updated:', message.facilities)
      useVnasStore.getState().setSubscribedFacilities(message.facilities)
      break

    case 'session_facilities':
      console.log('[RemoteObservations] Session airports updated:', message.session_facilities)
      applySessionFacilities(message)
      break

    case 'airport_sync':
      console.log('[RemoteObservations] Airport sync:', message.icao, 'RT active:', message.realtraffic_active)
      useRemoteStatusStore.getState().setAirportSync(message.icao, message.realtraffic_active)
      break

    case 'vnas_state':
      console.log('[RemoteObservations] vNAS state changed:', message.state)
      useVnasStore.getState().setStateOnly(message.state as VnasState)
      break

    case 'model_cache':
      console.log('[RemoteObservations] Model cache changed:', message.generation)
      handOnGeneration(message.generation)
      break
  }
}

function removeAll(callsigns: string[]): void {
  for (const callsign of callsigns) useAircraftTimelineStore.getState().removeAircraft(callsign)
}

/** Take over the session's airports and the subscriptions, which one message carries from the same moment. */
function applySessionFacilities(message: SessionFacilitiesMessage | InitMessage): void {
  const vnas = useVnasStore.getState()
  vnas.setSessionFacilities(message.session_facilities)
  vnas.setSubscribedFacilities(message.subscribed_facilities)
}

/** Take over the host's session as it is now, "disconnected" included: it may have ended while this page was away. */
function applyInit(message: InitMessage): void {
  console.log('[RemoteObservations] Received init:', message)
  applySessionFacilities(message)
  // An older host leaves the state out
  if (message.vnas_state) useVnasStore.getState().setStateOnly(message.vnas_state as VnasState)
  handOnGeneration(message.cache_generation)
}

/** Hand on the number of the host's model cache. The service is loaded late: the stores it needs load this module. */
function handOnGeneration(generation: number | undefined): void {
  import('@/services/MSFSModelConversionService')
    .then(({ MSFSModelConversionService }) => MSFSModelConversionService.hostGeneration(generation))
    .catch((error) => console.error('[RemoteObservations] Failed to hand on the model cache number:', error))
}

function applyObservations(data: RemoteObservationData[]): void {
  if (data.length === 0) return
  const now = Date.now()
  useAircraftTimelineStore.getState().addObservationBatch(data.map((obs) => toTimelineObservation(obs, now)))
  useRemoteStatusStore.getState().recordObservation(data.length, primarySource(data))
}

/** The source with the fastest updates, which sets the stale threshold. */
function primarySource(data: RemoteObservationData[]): 'vatsim' | 'vnas' | 'realtraffic' {
  const sources = data.map((obs) => obs.source)
  if (sources.includes('vnas')) return 'vnas'
  return sources.includes('realtraffic') ? 'realtraffic' : 'vatsim'
}

/**
 * Request a vNAS subscription from the host.
 * Call this when a remote client wants to subscribe to a different airport.
 * Only works in remote mode when the WebSocket is connected.
 *
 * @param facilityId - The facility ICAO code (e.g., "KJFK")
 */
export function requestRemoteSubscription(facilityId: string): void {
  if (!isRemoteMode()) {
    console.log('[RemoteObservations] Not in remote mode, ignoring subscription request')
    return
  }

  if (remoteSocket?.send({ action: 'subscribe', facilityId })) {
    console.log('[RemoteObservations] Requested subscription for:', facilityId)
  } else {
    console.log('[RemoteObservations] WebSocket not connected, cannot request subscription')
  }
}

/**
 * Request vNAS unsubscription from the host.
 * Call this when a remote client switches away from an airport.
 *
 * @param facilityId - The facility ICAO code (e.g., "KJFK")
 */
export function requestRemoteUnsubscription(facilityId: string): void {
  if (!isRemoteMode()) return

  if (remoteSocket?.send({ action: 'unsubscribe', facilityId })) {
    console.log('[RemoteObservations] Requested unsubscription for:', facilityId)
  }
}

/**
 * Request airport change for RealTraffic mode.
 * When RealTraffic is active, all clients must be synced to the same airport
 * because RealTraffic uses a bounding box query.
 *
 * This sends the request to the host, which broadcasts the change to all clients.
 *
 * @param icao - The airport ICAO code (e.g., "KJFK") or null to clear
 */
export function requestRemoteAirportChange(icao: string | null): void {
  if (!isRemoteMode()) {
    console.log('[RemoteObservations] Not in remote mode, ignoring airport change request')
    return
  }

  if (remoteSocket?.send({ action: 'set_airport', icao })) {
    console.log('[RemoteObservations] Requested airport change to:', icao)
  } else {
    console.log('[RemoteObservations] WebSocket not connected, cannot request airport change')
  }
}
