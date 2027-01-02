/**
 * SettingsSharedWorkerService
 *
 * Service for broadcasting settings, weather, airport, Cesium token, and aircraft observations
 * to inset iframes via SharedWorker.
 *
 * This service acts as the main app's connection to the SharedWorker, enabling one-way
 * data flow to insets for:
 * - Settings (Cesium, graphics, camera, etc.)
 * - Weather data (fog, clouds)
 * - Airport info, with the airport's scenery
 * - Aircraft observations (for inset-local interpolation)
 * - The earlier samples of aircraft being pushed back, once to each new inset
 *
 * In the desktop app it also relays the aircraft to remote browsers, with the same earlier samples for each that connects.
 *
 * @see shared-data.worker.ts - SharedWorker implementation
 * @see useSharedWorkerConsumer - Inset consumer hook
 */

import { modService } from '@/services/ModService'
import { isLivePlayback } from '@/stores/timeline/drawnSamples'
import { type AircraftHistory, historiesOfPushes, type PushHistory } from '@/stores/timeline/pushHistory'
import { serializedWeather } from '@/utils/serializedWeather'
import { insetTowerHeight } from '@/utils/towerHeight'
import {
  registerBroadcastCallbacks,
  registerClearBroadcastCallback,
  registerDropBroadcastCallback,
  registerHistoryBroadcastCallback,
  useAircraftTimelineStore,
} from '../stores/aircraftTimelineStore'
import { useAirportStore } from '../stores/airportStore'
import { useGlobalSettingsStore } from '../stores/globalSettingsStore'
import type { SourceDrop } from '../stores/heldUpdates'
import { useSettingsStore } from '../stores/settingsStore'
import { useViewportStore } from '../stores/viewportStore'
import { useWeatherStore } from '../stores/weatherStore'
import type { AircraftMetadata, AircraftObservation } from '../types/aircraft-timeline'
import type { RemoteAircraftHistory, RemoteObservationData } from '../types/remote'
import type {
  SceneryErrorReport,
  SerializedAirport,
  SerializedImagery,
  SerializedModelInfo,
  SerializedSettings,
  SharedWorkerInboundMessage,
} from '../types/shared-worker'
import { isRemoteMode } from '../utils/remoteMode'
// Import worker URL using Vite's worker query - this ensures proper bundling
import SharedDataWorkerUrl from '../workers/shared-data.worker.ts?sharedworker&url'
import type { ModelInfo } from './AircraftModelService'

const SETTINGS_DEBOUNCE_MS = 100
/** The host's event for a browser that has connected, with the number of its socket (server/observations.rs) */
const SOCKET_READY_EVENT = 'observations-socket-ready'

/**
 * Convert one live observation into the shape the host broadcasts to remote browsers.
 *
 * Ground track, vertical rate and ground state are relayed as the source reported them: null when the source gives
 * none, so the remote timeline derives them from positions as the host does.
 */
export function toRemoteObservation({
  callsign,
  observation,
  metadata,
}: {
  callsign: string
  observation: AircraftObservation
  metadata: AircraftMetadata
}): RemoteObservationData {
  return {
    callsign,
    latitude: observation.latitude,
    longitude: observation.longitude,
    altitude: observation.altitude,
    heading: observation.heading,
    headingIsTrue: observation.headingIsTrue,
    groundspeed: observation.groundspeed,
    groundspeedIsSeed: observation.groundspeedIsSeed,
    groundTrack: observation.groundTrack,
    verticalRate: observation.verticalRate,
    onGround: observation.onGround,
    heightAboveGround: observation.heightAboveGround,
    pitch: observation.pitch,
    roll: observation.roll,
    source: observation.source,
    observedAt: observation.observedAt,
    receivedAt: observation.receivedAt,
    roundMs: observation.roundMs,
    drawnDelayMs: observation.drawnDelayMs,
    typeCode: metadata.aircraftType,
    origin: metadata.departure,
    destination: metadata.arrival,
    flightRules: null,
  }
}

/** Convert the earlier samples of one aircraft into the shape the host sends a browser that has just connected. */
function toRemoteHistory({
  callsign,
  observations,
  metadata,
  metadataBySource,
  lastListedAt,
}: AircraftHistory): RemoteAircraftHistory {
  // The samples are never of ADS-B, so neither is what is told of them
  const told = metadataBySource?.others ?? metadata
  return {
    callsign,
    observations: observations.map((observation) => toRemoteObservation({ callsign, observation, metadata: told })),
    lastListedAt,
  }
}

/** What an inset draws an aircraft's model with, as one string: a model is sent again only when this changes. */
function modelKey({ modelUrl, wantedUrl, scale, rotationOffset, isFsltl }: ModelInfo): string {
  return `${modelUrl}|${wantedUrl ?? modelUrl}|${scale.x},${scale.y},${scale.z}|${rotationOffset ?? 0}|${isFsltl === true}`
}

function serializedModel(
  callsign: string,
  { modelUrl, wantedUrl, scale, rotationOffset, isFsltl }: ModelInfo,
): SerializedModelInfo {
  return {
    callsign,
    modelUrl,
    wantedUrl,
    scale: [scale.x, scale.y, scale.z],
    rotationOffset: rotationOffset ?? 0,
    isFsltl: isFsltl === true,
  }
}

class SettingsSharedWorkerService {
  private worker: SharedWorker | null = null
  private port: MessagePort | null = null
  private isInitialized = false
  private settingsDebounceTimer: ReturnType<typeof setTimeout> | null = null
  private unsubscribers: (() => void)[] = []
  /** The key of the model sent for each callsign. While an inset is open it holds what the worker's cache holds. */
  private sentModels = new Map<string, string>()
  /**
   * Settles, and never fails, once the host has taken every history sent to a browser so far. A later relay waits for it
   * before its own call: nothing keeps two calls to the host in order, and a small removal that overtook a large history
   * would bring the aircraft back.
   */
  private sentHistories: Promise<void> = Promise.resolve()

  /**
   * Initialize the service - creates SharedWorker and sets up subscriptions
   * Call this once from App.tsx on mount
   */
  initialize(): void {
    if (this.isInitialized) {
      console.log('[SettingsSharedWorkerService] Already initialized')
      return
    }

    console.log('[SettingsSharedWorkerService] Initializing...')

    try {
      // Create SharedWorker using Vite-bundled worker URL
      console.log('[SettingsSharedWorkerService] Creating SharedWorker:', SharedDataWorkerUrl)

      this.worker = new SharedWorker(SharedDataWorkerUrl, { type: 'module', name: 'towercab-shared' })

      this.worker.onerror = (error) => {
        console.error('[SettingsSharedWorkerService] SharedWorker error:', error)
      }

      this.port = this.worker.port

      this.port.onmessageerror = (error) => {
        console.error('[SettingsSharedWorkerService] Message error:', error)
      }

      // Set up message handler for messages from insets
      this.port.onmessage = (event: MessageEvent) => {
        const { type, payload, viewportId } = event.data || {}

        switch (type) {
          case 'inset-log':
            // Log messages forwarded from insets
            if (viewportId && payload) {
              this.handleInsetLog(viewportId, payload as string)
            }
            break
          case 'register-inset':
            if (viewportId) this.sendPushHistory(viewportId)
            break
          case 'inset-scenery-error':
            modService.listSceneryError(payload as SceneryErrorReport)
            break
          // Camera updates from insets could be handled here if needed
        }
      }

      // Start the port
      this.port.start()
      console.log('[SettingsSharedWorkerService] Port started')

      // Push Cesium Ion token immediately
      const cesiumToken = useGlobalSettingsStore.getState().cesiumIonToken
      console.log('[SettingsSharedWorkerService] Pushing token:', cesiumToken ? 'yes' : 'no')
      if (cesiumToken) {
        this.postMessage({
          type: 'cesium-token',
          payload: cesiumToken,
          source: 'main',
        })
      }

      // Push initial imagery settings
      this.postMessage({
        type: 'imagery-update',
        payload: this.serializeImagery(),
        source: 'main',
      })

      // Subscribe to viewport changes to push data when insets are added
      this.subscribeToViewportChanges()

      // Subscribe to settings/weather/airport changes
      this.subscribeToStoreChanges()

      this.registerTimelineCallbacks()
      void this.followNewBrowsers()

      this.isInitialized = true
      console.log('[SettingsSharedWorkerService] Initialization complete')
    } catch (error) {
      console.error('[SettingsSharedWorkerService] Failed to initialize:', error)
    }
  }

  /** Have the timeline store tell of its observations, removals, source drops and clears as they happen */
  private registerTimelineCallbacks(): void {
    registerBroadcastCallbacks(
      (observations) => this.broadcastObservations(observations),
      (callsigns) => this.broadcastRemovals(callsigns),
    )
    registerDropBroadcastCallback((drops) => this.broadcastSourceDrops(drops))
    registerHistoryBroadcastCallback((history) => this.broadcastHistory(history))
    registerClearBroadcastCallback(() => this.broadcastCleared())
  }

  /** Have the host tell of each browser that connects, to send it a history (desktop app only) */
  private async followNewBrowsers(): Promise<void> {
    try {
      if (isRemoteMode()) return
      const { listen } = await import('@tauri-apps/api/event')
      const unlisten = await listen<number>(SOCKET_READY_EVENT, ({ payload }) => this.sendHistoryToBrowser(payload))
      this.unsubscribers.push(unlisten)
    } catch (error) {
      console.error('[SettingsSharedWorkerService] New browsers get no earlier reports; listening failed:', error)
    }
  }

  /**
   * Subscribe to viewport changes - push initial data when insets are added
   */
  private subscribeToViewportChanges(): void {
    let prevInsetCount = useViewportStore.getState().viewports.length - 1

    const unsubscribe = useViewportStore.subscribe((state) => {
      const insetCount = state.viewports.length - 1

      // Push initial data when first inset is added
      if (prevInsetCount === 0 && insetCount > 0) {
        console.log('[SettingsSharedWorkerService] First inset added, pushing initial data')
        this.pushInitialData()
      }

      prevInsetCount = insetCount
    })

    this.unsubscribers.push(unsubscribe)
  }

  /**
   * Subscribe to store changes to push updates
   */
  private subscribeToStoreChanges(): void {
    // Settings changes (debounced)
    const unsubSettings = useSettingsStore.subscribe(() => {
      if (!this.hasInsets()) return

      if (this.settingsDebounceTimer) {
        clearTimeout(this.settingsDebounceTimer)
      }
      this.settingsDebounceTimer = setTimeout(() => {
        this.postMessage({
          type: 'settings-update',
          payload: this.serializeSettings(),
          source: 'main',
        })
      }, SETTINGS_DEBOUNCE_MS)
    })
    this.unsubscribers.push(unsubSettings)

    // Global settings changes (token, imagery, display)
    const unsubGlobal = useGlobalSettingsStore.subscribe((state, prevState) => {
      // Token changes
      if (state.cesiumIonToken !== prevState.cesiumIonToken) {
        this.postMessage({
          type: 'cesium-token',
          payload: state.cesiumIonToken,
          source: 'main',
        })
      }

      // Imagery changes
      if (state.imagery !== prevState.imagery) {
        this.postMessage({
          type: 'imagery-update',
          payload: this.serializeImagery(),
          source: 'main',
        })
      }

      // Display settings changes
      if (state.display !== prevState.display && this.hasInsets()) {
        if (this.settingsDebounceTimer) {
          clearTimeout(this.settingsDebounceTimer)
        }
        this.settingsDebounceTimer = setTimeout(() => {
          this.postMessage({
            type: 'settings-update',
            payload: this.serializeSettings(),
            source: 'main',
          })
        }, SETTINGS_DEBOUNCE_MS)
      }
    })
    this.unsubscribers.push(unsubGlobal)

    // Weather changes
    const unsubWeather = useWeatherStore.subscribe(() => {
      if (!this.hasInsets()) return

      this.postMessage({
        type: 'weather-update',
        payload: serializedWeather(useWeatherStore.getState()),
        source: 'main',
      })
    })
    this.unsubscribers.push(unsubWeather)

    // Airport changes
    const unsubAirport = useAirportStore.subscribe((state, prevState) => {
      if (!this.hasInsets()) return

      if (
        state.currentAirport !== prevState.currentAirport ||
        state.towerHeight !== prevState.towerHeight ||
        state.customTowerPosition?.viewOrigin?.height !== prevState.customTowerPosition?.viewOrigin?.height
      ) {
        this.postMessage({
          type: 'airport-update',
          payload: this.serializeAirport(),
          source: 'main',
        })
      }
    })
    this.unsubscribers.push(unsubAirport)

    // Registry changes, so an inset gets the scenery of an airport chosen before the mods loaded
    const unsubRegistry = modService.subscribe(() => {
      if (!this.hasInsets() || !useAirportStore.getState().currentAirport) return

      this.postMessage({
        type: 'airport-update',
        payload: this.serializeAirport(),
        source: 'main',
      })
    })
    this.unsubscribers.push(unsubRegistry)
  }

  /**
   * Push initial settings/weather/airport data, after emptying the worker of aircraft from before: it was told of no
   * removal while there was no inset
   */
  private pushInitialData(): void {
    this.broadcastCleared()

    this.postMessage({
      type: 'settings-update',
      payload: this.serializeSettings(),
      source: 'main',
    })

    this.postMessage({
      type: 'weather-update',
      payload: serializedWeather(useWeatherStore.getState()),
      source: 'main',
    })

    const airport = this.serializeAirport()
    if (airport) {
      this.postMessage({
        type: 'airport-update',
        payload: airport,
        source: 'main',
      })
    }
  }

  /**
   * Check if there are any inset viewports
   */
  private hasInsets(): boolean {
    return useViewportStore.getState().viewports.length > 1
  }

  /**
   * Post a message to the SharedWorker
   */
  private postMessage(message: SharedWorkerInboundMessage): void {
    if (this.port) {
      try {
        this.port.postMessage(message)
      } catch (error) {
        console.error('[SettingsSharedWorkerService] Failed to post message:', error)
      }
    }
  }

  // Serialization helpers

  private serializeSettings(): SerializedSettings {
    const settings = useSettingsStore.getState()
    const globalSettings = useGlobalSettingsStore.getState()
    return {
      cesium: settings.cesium,
      graphics: settings.graphics,
      camera: settings.camera,
      weather: settings.weather,
      memory: settings.memory,
      aircraft: settings.aircraft,
      ui: settings.ui,
      display: globalSettings.display,
    }
  }

  private serializeAirport(): SerializedAirport | null {
    const airportState = useAirportStore.getState()
    const airport = airportState.currentAirport
    if (!airport) return null

    return {
      icao: airport.icao,
      name: airport.name,
      latitude: airport.lat,
      longitude: airport.lon,
      elevation: airport.elevation ?? 0,
      towerHeight: insetTowerHeight(airportState.towerHeight, airportState.customTowerPosition),
      tz: airport.tz ?? '',
      scenery: modService.getInsetScenery(airport.icao),
    }
  }

  private serializeImagery(): SerializedImagery {
    const globalSettings = useGlobalSettingsStore.getState()
    const imagery = globalSettings.imagery
    return {
      provider: imagery.provider,
      googleMapsApiKey: imagery.googleMapsApiKey,
      cesiumAdjustments: imagery.cesiumAdjustments,
      googleAdjustments: imagery.googleAdjustments,
    }
  }

  // ============================================================================
  // OBSERVATION BROADCASTING
  // ============================================================================
  // These methods are called by the timeline store when observations are added.
  // Observations are broadcast to insets which maintain their own timelines.

  /**
   * Broadcast a batch of observations to all insets.
   * Called by the timeline store when new observations arrive.
   *
   * Also relays to remote browsers via Tauri commands (in host mode).
   */
  broadcastObservations(
    observations: Array<{
      callsign: string
      observation: AircraftObservation
      metadata: AircraftMetadata
    }>,
  ): void {
    if (observations.length === 0) return

    // Broadcast to insets via SharedWorker
    if (this.hasInsets()) {
      this.postMessage({
        type: 'observations-update',
        payload: observations,
        source: 'main',
      })
    }

    // Relay to remote browsers via Tauri commands (only in host mode)
    if (!isRemoteMode()) {
      this.relayObservationsToRemote(observations)
    }
  }

  /**
   * Broadcast aircraft removals to all insets.
   * Called by the timeline store when aircraft are removed.
   *
   * Also relays to remote browsers via Tauri commands (in host mode).
   */
  broadcastRemovals(callsigns: string[]): void {
    if (callsigns.length === 0) return

    // Broadcast to insets via SharedWorker
    if (this.hasInsets()) {
      for (const callsign of callsigns) this.sentModels.delete(callsign)
      this.postMessage({
        type: 'aircraft-removals',
        payload: callsigns,
        source: 'main',
      })
    }

    // Relay to remote browsers via Tauri commands (only in host mode)
    if (!isRemoteMode()) {
      this.relayRemovalsToRemote(callsigns)
    }
  }

  /**
   * Empty all insets of their aircraft and models, and forget which models were sent.
   * Called by the timeline store when it is cleared. Remote browsers are not told.
   */
  private broadcastCleared(): void {
    if (!this.hasInsets()) return

    this.sentModels.clear()
    this.postMessage({ type: 'aircraft-cleared', payload: null, source: 'main' })
  }

  /**
   * The earlier samples of the aircraft being pushed back, or null when there is no such aircraft or while a replay or an
   * opened file plays. The store is read and the time taken in one go, so that the history stands at one point among the
   * live reports: the caller sends it, or has later reports wait for it, before it does anything else.
   */
  private readPushHistory(): PushHistory | null {
    if (!isLivePlayback()) return null
    const sentAt = Date.now()
    const { timelines, getInterpolatedState } = useAircraftTimelineStore.getState()
    const drawnAt = (callsign: string) => getInterpolatedState(callsign, sentAt)?.displayTime ?? null
    const aircraft = historiesOfPushes(timelines.values(), drawnAt)
    return aircraft.length > 0 ? { sentAt, aircraft } : null
  }

  /**
   * Send a new inset, and no other, the earlier samples of the aircraft being pushed back, so that it shows the same tugs.
   */
  private sendPushHistory(viewportId: string): void {
    const payload = this.readPushHistory()
    if (payload) this.postMessage({ type: 'aircraft-history', payload, viewportId, source: 'main' })
  }

  /** Hand a history that the host sent this browser's page on to each of its insets. */
  private broadcastHistory(payload: PushHistory): void {
    for (const { id } of useViewportStore.getState().getInsetViewports()) {
      this.postMessage({ type: 'aircraft-history', payload, viewportId: id, source: 'main' })
    }
  }

  /** Send the browser whose socket has this number, and no other, the earlier samples of the aircraft being pushed back. */
  private sendHistoryToBrowser(socket: number): void {
    const history = this.readPushHistory()
    if (!history) return
    const sent = this.relayHistoryToRemote(socket, history)
    this.sentHistories = this.sentHistories.then(() => sent)
  }

  /** Relay a history to one remote browser via Tauri commands, one for each aircraft. */
  private async relayHistoryToRemote(socket: number, { sentAt, aircraft }: PushHistory): Promise<void> {
    const relay = async (history: AircraftHistory): Promise<void> => {
      try {
        const { invoke } = await import('@tauri-apps/api/core')
        await invoke('send_aircraft_history', { socket, aircraft: toRemoteHistory(history), sentAt })
      } catch (error) {
        console.error(`[SettingsSharedWorkerService] Failed to relay the history of ${history.callsign}:`, error)
      }
    }
    await Promise.all(aircraft.map(relay))
  }

  /**
   * Broadcast source drops to all insets, each with the seed its aircraft carries on from.
   * Called by the timeline store when a source's data ends.
   *
   * Also relays to remote browsers via Tauri commands (in host mode).
   */
  broadcastSourceDrops(drops: SourceDrop[]): void {
    if (drops.length === 0) return

    // Broadcast to insets via SharedWorker
    if (this.hasInsets()) {
      this.postMessage({
        type: 'source-drops',
        payload: drops,
        source: 'main',
      })
    }

    // Relay to remote browsers via Tauri commands (only in host mode)
    if (!isRemoteMode()) {
      this.relaySourceDropsToRemote(drops)
    }
  }

  /**
   * Relay observations to remote browsers via Tauri command.
   * Converts to the ObservationData format expected by the backend.
   */
  private async relayObservationsToRemote(
    observations: Array<{
      callsign: string
      observation: AircraftObservation
      metadata: AircraftMetadata
    }>,
  ): Promise<void> {
    const earlierHistories = this.sentHistories
    try {
      const { invoke } = await import('@tauri-apps/api/core')

      // Convert to ObservationData format
      const data = observations.map(toRemoteObservation)

      await earlierHistories
      await invoke('broadcast_observations', { observations: data })
    } catch (error) {
      // Silently ignore - Tauri may not be available or command may fail
      console.debug('[SettingsSharedWorkerService] Failed to relay observations:', error)
    }
  }

  /**
   * Relay aircraft removals to remote browsers via Tauri command.
   */
  private async relayRemovalsToRemote(callsigns: string[]): Promise<void> {
    const earlierHistories = this.sentHistories
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      await earlierHistories
      await invoke('broadcast_aircraft_removals', { callsigns })
    } catch (error) {
      // Silently ignore
      console.debug('[SettingsSharedWorkerService] Failed to relay removals:', error)
    }
  }

  /**
   * Relay source drops to remote browsers via Tauri command, stamped with the time they are sent, from which a browser
   * reads the age of each drop and seed.
   */
  private async relaySourceDropsToRemote(drops: SourceDrop[]): Promise<void> {
    const earlierHistories = this.sentHistories
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      const data = drops.map((drop) => ({ ...drop, seed: drop.seed && toRemoteObservation(drop.seed) }))
      await earlierHistories
      await invoke('broadcast_source_drops', { drops: data, sentAt: Date.now() })
    } catch (error) {
      // Silently ignore
      console.debug('[SettingsSharedWorkerService] Failed to relay source drops:', error)
    }
  }

  /**
   * Send insets the models that changed since they were last sent; called with every frame. A model still converting
   * (no URL) and an aircraft without a timeline, whose removal would never be told, are left out.
   *
   * @param resolved - The model of each aircraft in the data, by callsign
   */
  broadcastModelInfo(resolved: ReadonlyMap<string, ModelInfo>): void {
    if (!this.port || !this.hasInsets()) return

    const { timelines } = useAircraftTimelineStore.getState()
    const models: SerializedModelInfo[] = []
    for (const [callsign, model] of resolved) {
      if (!model.modelUrl || !timelines.has(callsign)) continue
      const key = modelKey(model)
      if (this.sentModels.get(callsign) === key) continue
      this.sentModels.set(callsign, key)
      models.push(serializedModel(callsign, model))
    }
    if (models.length === 0) return

    this.postMessage({
      type: 'model-info-update',
      payload: {
        models,
        timestamp: Date.now(),
      },
      source: 'main',
    })
  }

  /**
   * Handle log messages from insets (forwarded via SharedWorker).
   */
  private handleInsetLog(viewportId: string, message: string): void {
    console.log(`[Inset:${viewportId}] ${message}`)
  }
}

// Export singleton instance
export const settingsSharedWorkerService = new SettingsSharedWorkerService()
