import type { Viewer } from 'cesium'
import { useCallback, useEffect, useState } from 'react'
import { folderMessage } from '@/services/msfsDetection'
import { useMeasureStore } from '@/stores/measureStore'
import { isMeasureToggleKey } from '@/utils/measureKey'
import CesiumViewer from './components/CesiumViewer/CesiumViewer'
import AircraftPanel from './components/UI/AircraftPanel'
import AircraftPanelDock from './components/UI/AircraftPanelDock'
import AircraftTimelineModal from './components/UI/AircraftTimelineModal'
import AirportSelector from './components/UI/AirportSelector'
import CommandInput from './components/UI/CommandInput'
import ControlsBar from './components/UI/ControlsBar'
import DataLoadingOverlay from './components/UI/DataLoadingOverlay'
import DeviceOptimizationPrompt from './components/UI/DeviceOptimizationPrompt'
import KeyboardCheatsheet from './components/UI/KeyboardCheatsheet'
import KeyboardCheatsheetTip from './components/UI/KeyboardCheatsheetTip'
import LoadingScreen, {
  type LoadingProgress,
  type LoadingStep,
  type SettingsFailure,
} from './components/UI/LoadingScreen'
import MagnificationIndicator from './components/UI/MagnificationIndicator'
import MeasuringTool from './components/UI/MeasuringTool'
import MetarOverlay from './components/UI/MetarOverlay'
import ModelMatchingModal from './components/UI/ModelMatchingModal'
import { MSFSIndexingModal } from './components/UI/MSFSIndexingModal'
import { PerformanceHUD } from './components/UI/PerformanceHUD'
import SceneryBanner from './components/UI/SceneryBanner'
import ScenerySplash from './components/UI/ScenerySplash'
import TokenPrompt from './components/UI/TokenPrompt'
import TopBar from './components/UI/TopBar'
import TouchControls, { TouchCommandInput } from './components/UI/TouchControls'
import TouchOnboarding from './components/UI/TouchOnboarding'
import TowerPositioningOverlay from './components/UI/TowerPositioningOverlay'
import UpdateNotification from './components/UI/UpdateNotification'
import { VnasPanel } from './components/UI/VnasPanel'
import { WeatherDebugPanel } from './components/UI/WeatherDebugPanel'
import ViewportManager from './components/Viewport/ViewportManager'
import { useAircraftInterpolation } from './hooks/useAircraftInterpolation'
import { useAirportSyncListener } from './hooks/useAirportSyncListener'
import { usePresenceWebSocket } from './hooks/usePresenceWebSocket'
import { useRemoteObservations } from './hooks/useRemoteObservations'
import { useRemoteVnasSubscription } from './hooks/useRemoteVnasSubscription'
import { useSceneryOfferGate } from './hooks/useSceneryOfferGate'
import { useTabletDockBehavior } from './hooks/useTabletDockBehavior'
import { startVatsimFeed, useVnasEvents } from './hooks/useVnasEvents'
import { useVnasSubscription } from './hooks/useVnasSubscription'
import { aircraftDimensionsService } from './services/AircraftDimensionsService'
import { airportService } from './services/AirportService'
import { followHostGeneration } from './services/hostModelCache'
import { isMigrationComplete, migrateFromElectron } from './services/MigrationService'
import { MSFSModelConversionService } from './services/MSFSModelConversionService'
import { realTrafficService } from './services/RealTrafficService'
import { settingsSharedWorkerService } from './services/SettingsSharedWorkerService'
import { loadModsAndFollowScenery } from './services/sceneryChanges'
import { listenForSharedAirports } from './services/sharedAirportNews'
import { userVMRService } from './services/UserVMRService'
import { useAircraftTimelineStore } from './stores/aircraftTimelineStore'
import { useAirportStore } from './stores/airportStore'
import { initializeGlobalSettings, useGlobalSettingsStore } from './stores/globalSettingsStore'
import { useRealTrafficStore } from './stores/realTrafficStore'
import { useRunwayStore } from './stores/runwayStore'
import { useSceneryStore } from './stores/sceneryStore'
import { useSettingsStore } from './stores/settingsStore'
import { useUIFeedbackStore } from './stores/uiFeedbackStore'
import { flushPendingGlobalSync, updateViewportCameraState } from './stores/viewport'
import { withUrlCamera } from './stores/viewport/deviceViews'
import { useViewportStore } from './stores/viewportStore'
import { useVnasStore } from './stores/vnasStore'
import { useWeatherStore } from './stores/weatherStore'
import { setIonAccessToken } from './utils/devIonServer'
import { stopFileLogging } from './utils/fileLogger'
import { urlWithoutQuery } from './utils/redactUrl'
import { isRemoteMode } from './utils/remoteMode'
import type { UrlCameraState } from './utils/urlParams'
import {
  flushUrlCameraSave,
  getUrlAirportParams,
  loadUrlCameraState,
  scheduleSaveUrlCameraState,
  updateUrlParams,
} from './utils/urlParams'
import { isOrbitWithoutAirport } from './utils/viewingContext'

/** Shows the camera stored for a bookmark's address, else the bookmark; the address names the bookmark again */
function showBookmarkAddress(airport: string, bookmark: number): void {
  const stored = loadUrlCameraState(airport, bookmark)
  const { viewports, activeViewportId, loadBookmark, markCameraUnmoved } = useViewportStore.getState()
  if (stored) {
    updateUrlParams(airport, bookmark)
    useViewportStore.setState({
      viewports: updateViewportCameraState(viewports, activeViewportId, (camera) => withUrlCamera(camera, stored)),
    })
  } else if (!loadBookmark(bookmark)) {
    return
  }
  // The restored view is where this page starts; the user has moved nothing yet
  markCameraUnmoved()
}

/** What the loading screen shows while the global settings cannot be read, undefined when they can */
function useSettingsFailure(): SettingsFailure | undefined {
  const kind = useGlobalSettingsStore((state) => state.loadFailure)
  const busy = useGlobalSettingsStore((state) => state.loading)
  const startOverFailed = useGlobalSettingsStore((state) => state.startOverFailed)
  const onRetry = useGlobalSettingsStore((state) => state.initialize)
  const onStartOver = useGlobalSettingsStore((state) => state.startOverWithDefaults)
  if (!kind) return undefined
  return { kind, remote: isRemoteMode(), busy, startOverFailed, onRetry, onStartOver }
}

/** How the sign-in to RealTraffic went, on the loading screen */
export const REALTRAFFIC_STEP_TEXT = {
  connected: 'Connected to RealTraffic',
  notConnected: 'Could not sign in to RealTraffic. See Settings, under Connections',
  noKey: 'No RealTraffic license key: add it in Settings',
}

/** Signs in to RealTraffic and, once connected, starts its traffic; returns what the loading screen says of it */
export async function startRealTraffic(licenseKey: string): Promise<string> {
  if (!licenseKey) return REALTRAFFIC_STEP_TEXT.noKey
  const { authenticate, startPolling } = useRealTrafficStore.getState()
  await authenticate(licenseKey)
  if (useRealTrafficStore.getState().status !== 'connected') return REALTRAFFIC_STEP_TEXT.notConnected
  startPolling()
  return REALTRAFFIC_STEP_TEXT.connected
}

/** What is said on the view after the loading screen, in order: RealTraffic's failure, then the folder's */
export function loadingMessages(realTrafficText: string | undefined, folderText: string | undefined): string[] {
  const failure = realTrafficText === REALTRAFFIC_STEP_TEXT.connected ? undefined : realTrafficText
  return [failure, folderText].filter((text) => text !== undefined)
}

/**
 * Closes the loading screen and then shows the messages on the view, one after the other: the loading screen
 * is gone too soon to be read, and the view holds one message at a time.
 */
export function finishLoading(messages: readonly string[], setIsLoading: (isLoading: boolean) => void): void {
  setIsLoading(false)
  messages.forEach((message, index) => {
    const show = () => useUIFeedbackStore.getState().showFeedback(message, 'error', 8000)
    if (index === 0) show()
    else setTimeout(show, index * 8000)
  })
}

function App() {
  // Drives auto-collapse of the aircraft panel into its edge-dock strip on
  // tablet-width viewports. Mounted once at the App root.
  useTabletDockBehavior()
  const loadAirports = useAirportStore((state) => state.loadAirports)
  const currentAirport = useAirportStore((state) => state.currentAirport)
  // Cesium token comes from global settings (shared across browsers)
  const setCesiumIonToken = useGlobalSettingsStore((state) => state.setCesiumIonToken)
  const showWeatherEffects = useSettingsStore((state) => state.weather.showWeatherEffects)
  const showMetarOverlay = useSettingsStore((state) => state.ui.showMetarOverlay)
  const updateUISettings = useSettingsStore((state) => state.updateUISettings)
  const followingCallsign = useViewportStore((state) => state.getActiveCameraState().followingCallsign)
  const followMode = useViewportStore((state) => state.getActiveCameraState().followMode)
  const fetchWeather = useWeatherStore((state) => state.fetchWeather)
  const startAutoRefresh = useWeatherStore((state) => state.startAutoRefresh)
  const startNearestAutoRefresh = useWeatherStore((state) => state.startNearestAutoRefresh)
  const stopAutoRefresh = useWeatherStore((state) => state.stopAutoRefresh)
  const clearWeather = useWeatherStore((state) => state.clearWeather)

  // Bookmark shortcuts
  const loadBookmark = useViewportStore((state) => state.loadBookmark)
  const currentAirportIcao = useViewportStore((state) => state.currentAirportIcao)
  const showFeedback = useUIFeedbackStore((state) => state.showFeedback)
  const pushModal = useUIFeedbackStore((state) => state.pushModal)
  const popModal = useUIFeedbackStore((state) => state.popModal)

  // Loading progress state
  const settingsFailure = useSettingsFailure()
  const [isLoading, setIsLoading] = useState(true)
  const [loadingProgress, setLoadingProgress] = useState<LoadingProgress>({
    currentStep: 0,
    totalSteps: 8,
    stepProgress: 0,
    status: 'Initializing...',
  })

  // Define loading steps with relative weights (heavier = takes longer)
  const loadingSteps: LoadingStep[] = [
    { id: 'settings', label: 'Loading settings', weight: 5 },
    { id: 'migration', label: 'Looking for old settings', weight: 5 },
    { id: 'mods', label: 'Loading mods', weight: 10 },
    { id: 'airports', label: 'Loading airports', weight: 25 },
    { id: 'msfs', label: 'Looking for MSFS aircraft models', weight: 30 },
    { id: 'vmr', label: 'Loading VMR rules', weight: 5 },
    { id: 'datasource', label: 'Connecting', weight: 15 },
    { id: 'finalize', label: 'Opening the view', weight: 5 },
  ]

  // Helper to update progress
  const updateProgress = useCallback(
    (step: number, stepProgress: number, status: string) => {
      setLoadingProgress({
        currentStep: step,
        totalSteps: loadingSteps.length,
        stepProgress,
        status,
      })
    },
    [loadingSteps.length],
  )

  // Track Cesium viewer for the measuring tool
  const [cesiumViewer, setCesiumViewer] = useState<Viewer | null>(null)

  // Debug overlays (from store, accessible by touch controls)
  const showPerformanceHUD = useUIFeedbackStore((state) => state.showPerformanceHUD)
  const togglePerformanceHUD = useUIFeedbackStore((state) => state.togglePerformanceHUD)
  const showModelMatchingModal = useUIFeedbackStore((state) => state.showModelMatchingModal)
  const toggleModelMatchingModal = useUIFeedbackStore((state) => state.toggleModelMatchingModal)
  const setShowModelMatchingModal = useUIFeedbackStore((state) => state.setShowModelMatchingModal)
  const showTimelineDebugModal = useUIFeedbackStore((state) => state.showTimelineDebugModal)
  const toggleTimelineDebugModal = useUIFeedbackStore((state) => state.toggleTimelineDebugModal)
  const setShowTimelineDebugModal = useUIFeedbackStore((state) => state.setShowTimelineDebugModal)

  // Cesium token prompt
  const [showTokenPrompt, setShowTokenPrompt] = useState(false)

  // Touch command modal state (opened from TopBar's MobileToolsFlyout)
  const [showTouchCommand, setShowTouchCommand] = useState(false)
  const isSceneryOfferClear = useSceneryOfferGate({
    isTokenPromptOpen: showTokenPrompt,
    isTouchCommandOpen: showTouchCommand,
  })

  // Keyboard cheatsheet modal state (opened via `?` key, TopBar help button or the settings drawer's request)
  const [showCheatsheet, setShowCheatsheet] = useState(false)
  const openCheatsheet = useCallback(() => {
    updateUISettings({ keyboardCheatsheetDismissed: true })
    setShowCheatsheet(true)
  }, [updateUISettings])
  const cheatsheetOpenRequested = useUIFeedbackStore((state) => state.cheatsheetOpenRequested)
  const acknowledgeOpenCheatsheet = useUIFeedbackStore((state) => state.acknowledgeOpenCheatsheet)
  useEffect(() => {
    if (!cheatsheetOpenRequested) return
    openCheatsheet()
    acknowledgeOpenCheatsheet()
  }, [cheatsheetOpenRequested, openCheatsheet, acknowledgeOpenCheatsheet])

  // Connect to presence WebSocket in remote mode (registers this client with the server)
  usePresenceWebSocket()

  // Set up vNAS event listeners (receives real-time aircraft updates from Rust backend)
  useVnasEvents()

  // Initialize aircraft interpolation (singleton pattern - shared with CesiumViewer)
  // Both main app and insets run this - observations are shared via SharedWorker
  useAircraftInterpolation()

  // Receive observations from host via WebSocket (remote mode only)
  // In remote mode, the host relays observations from data sources, so we don't poll directly
  useRemoteObservations()

  // Drop the converted models when the host's model cache was cleared or its folder changed (desktop app only)
  useEffect(() => followHostGeneration((generation) => MSFSModelConversionService.hostGeneration(generation)), [])

  // Auto-request vNAS subscription when viewing an airport in remote mode
  useRemoteVnasSubscription()

  // Listen for airport sync changes in remote mode (RealTraffic requires all clients at same airport)
  useAirportSyncListener()

  // Auto-request vNAS subscription when viewing an airport in host mode
  useVnasSubscription()

  // Initialize SettingsSharedWorkerService for inset iframes
  // Broadcasts settings, weather, airport, token, and aircraft observations via SharedWorker
  useEffect(() => {
    settingsSharedWorkerService.initialize()
  }, [])

  const handleViewerReady = useCallback((viewer: Viewer | null) => {
    setCesiumViewer(viewer)
  }, [])

  useEffect(() => {
    async function initialize() {
      try {
        // Step 0: Initialize global settings first (loads from host file system)
        // This also migrates cesiumIonToken and FSLTL settings from localStorage
        updateProgress(0, 0, 'Loading settings...')
        // The listener stands before the settings are read, so no save of a browser falls between the two
        await listenForSharedAirports()
        await initializeGlobalSettings()
        updateProgress(0, 100, 'Settings loaded')

        // Step 1: Migrate settings from Electron version (one-time, on first launch)
        updateProgress(1, 0, 'Looking for settings of the old Electron version...')
        if (!isMigrationComplete()) {
          const migrationResult = await migrateFromElectron()
          if (migrationResult.settingsFound) {
            console.log('Migrated settings from Electron version')
          }
        }
        updateProgress(1, 100, 'Search for old settings done')

        // Set Cesium Ion access token (from global settings)
        const token = useGlobalSettingsStore.getState().cesiumIonToken
        if (token) {
          setIonAccessToken(token)
        }

        // Step 2: Load mods (tower positions, custom aircraft, etc.)
        updateProgress(2, 0, 'Loading mods...')
        await loadModsAndFollowScenery()
        // Fetch the list of official scenery (non-blocking; the store keeps and logs a failure)
        if (!isRemoteMode()) {
          void useSceneryStore.getState().start()
          void useSceneryStore.getState().refresh()
        }
        updateProgress(2, 100, 'Mods loaded')

        // Step 3: Load airport database
        updateProgress(3, 0, 'Loading airport database...')
        const airports = await airportService.loadAirports()
        updateProgress(3, 80, 'Processing airports...')
        loadAirports(Object.fromEntries(airports))
        updateProgress(3, 100, 'Airports loaded')

        // Load runway database (non-blocking, used for smart sort)
        useRunwayStore.getState().loadRunways()

        // Load aircraft dimensions data (non-blocking)
        aircraftDimensionsService.load()

        // Step 4: Initialize MSFS model conversion service (detects FSLTL/AIG from Community folder)
        updateProgress(4, 0, 'Looking for MSFS aircraft models...')
        // Pass a progress callback that updates step progress
        await MSFSModelConversionService.initialize((status, progress) => {
          updateProgress(4, progress ?? 50, status)
        })
        updateProgress(4, 100, 'Search for MSFS aircraft models done')

        // Step 5: Load user VMR files (from Settings > Aircraft Models)
        updateProgress(5, 0, 'Loading VMR rules...')
        await userVMRService.loadVMRFiles((status, progress) => {
          updateProgress(5, progress, status)
        })
        updateProgress(5, 100, 'VMR rules loaded')

        // Always start the prune timer — it's the timeline's stale-aircraft GC and must
        // run regardless of which data source ends up active (or none, if RT auth fails
        // and the user later switches sources via Settings).
        useAircraftTimelineStore.getState().startPruneTimer()

        // Step 6: Start data source polling based on settings
        // In remote mode, the host relays observations via WebSocket, so we don't poll directly
        let realTrafficText: string | undefined
        if (isRemoteMode()) {
          updateProgress(6, 0, 'Connecting to the host PC...')
          updateProgress(6, 100, 'Receiving from the host PC')
        } else {
          const dataSource = useGlobalSettingsStore.getState().realtraffic.dataSource
          if (dataSource === 'realtraffic') {
            updateProgress(6, 0, 'Connecting to RealTraffic...')
            realTrafficText = await startRealTraffic(useGlobalSettingsStore.getState().realtraffic.licenseKey)
            updateProgress(6, 100, realTrafficText)
          } else {
            // VATSIM data source
            updateProgress(6, 0, 'Connecting to VATSIM...')
            startVatsimFeed()
            updateProgress(6, 100, 'VATSIM traffic started')
          }
        }

        // Step 7: Finalize
        updateProgress(7, 0, 'Opening the view...')
        updateProgress(7, 100, 'Ready')

        const { msfsModels } = useGlobalSettingsStore.getState()
        const communityPath = isRemoteMode() ? null : msfsModels.communityPath
        const folderText = folderMessage(MSFSModelConversionService.isCommunityUnreachable(), communityPath, msfsModels)
        finishLoading(loadingMessages(realTrafficText, folderText), setIsLoading)

        // Show token prompt if no Cesium Ion token is set (check global settings)
        const globalToken = useGlobalSettingsStore.getState().cesiumIonToken
        if (!globalToken) {
          setShowTokenPrompt(true)
        }
      } catch (error) {
        console.error('Initialization error:', error)
        // Keep current step, just update status to show error
        setLoadingProgress((prev) => ({
          ...prev,
          stepProgress: 0,
          status:
            `TowerCab 3D could not start: ${error instanceof Error ? error.message : 'unknown error'}` +
            '. Restart the app, or reload the page in a browser.',
        }))
      }
    }

    initialize()

    return () => {
      if (import.meta.env.DEV) {
        stopFileLogging().catch(() => {
          // Ignore errors during cleanup
        })
      }
    }
  }, [loadAirports, updateProgress])

  // Auto-select airport from URL params in remote browser mode (e.g., /?airport=KJFK&bookmark=3)
  const selectAirport = useAirportStore((state) => state.selectAirport)
  const airports = useAirportStore((state) => state.airports)

  // biome-ignore lint/correctness/useExhaustiveDependencies: one-time init after airports load — re-running this would clobber any user-driven camera state with the URL-param defaults
  useEffect(() => {
    if (isLoading || !isRemoteMode()) return

    const { airport, bookmark } = getUrlAirportParams()

    // Restore the view of the address's airport, when it names one the database knows
    if (airport && airports.has(airport)) {
      selectAirport(airport, { atOnce: true })

      // An address without a bookmark shows the view the selection restored. Apply a bookmark's view after a frame
      // delay so the airport camera is set up first
      if (bookmark !== null) requestAnimationFrame(() => showBookmarkAddress(airport, bookmark))
    }

    // Persist camera state changes under an address with a bookmark (debounced, 2s hysteresis)
    const unsubscribe = useViewportStore.subscribe(
      (state) => {
        const active = state.viewports.find((v) => v.id === state.activeViewportId)
        if (!active) return null
        const cam = active.cameraState
        return {
          viewMode: cam.viewMode,
          heading: cam.heading,
          pitch: cam.pitch,
          fov: cam.fov,
          positionOffsetX: cam.positionOffsetX,
          positionOffsetY: cam.positionOffsetY,
          positionOffsetZ: cam.positionOffsetZ,
          topdownAltitude: cam.topdownAltitude,
        } as UrlCameraState
      },
      (cameraState) => {
        if (cameraState) scheduleSaveUrlCameraState(cameraState)
      },
      { equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
    )

    return () => {
      unsubscribe()
      flushUrlCameraSave()
    }
  }, [isLoading])

  // Deep link handler for OAuth callbacks (tc3d://oauth/callback)
  useEffect(() => {
    // Only handle deep links in desktop mode (not remote browser)
    if (isRemoteMode()) return

    // Flag to prevent stale async operations (Strict Mode double-mount)
    let isActive = true
    let cleanup: (() => void) | undefined

    async function setupDeepLinkHandler() {
      try {
        const { onOpenUrl } = await import('@tauri-apps/plugin-deep-link')

        // Abort if effect was cleaned up while async import was pending
        if (!isActive) return

        cleanup = await onOpenUrl((urls) => {
          console.log('[App] Deep link received:', urls.map(urlWithoutQuery))

          for (const url of urls) {
            // Handle OAuth callback
            if (url.startsWith('tc3d://oauth/callback')) {
              console.log('[App] OAuth callback received, processing...')
              useVnasStore
                .getState()
                .handleOAuthCallback(url)
                .then(() => {
                  console.log('[App] OAuth callback processed successfully')
                  showFeedback('Signed in to vNAS', 'success')
                })
                .catch((error) => {
                  console.error('[App] OAuth callback failed:', error)
                  showFeedback(
                    `Could not sign in to vNAS: ${error instanceof Error ? error.message : String(error)}`,
                    'error',
                  )
                })
            }
          }
        })
      } catch (error) {
        // Deep link plugin may not be available (e.g., in dev mode without Tauri)
        console.warn('[App] Deep link handler not available:', error)
      }
    }

    setupDeepLinkHandler()

    return () => {
      isActive = false
      if (cleanup) cleanup()
    }
  }, [showFeedback])

  // Cleanup and save state when app is closing
  useEffect(() => {
    const handleBeforeUnload = () => {
      // Flush any pending viewport settings sync before closing
      // This ensures camera positions, insets, etc. are saved even if the
      // debounced sync timer (2s) hasn't fired yet
      flushPendingGlobalSync()
      flushUrlCameraSave()

      // Fire-and-forget deauth - we don't await since the window is closing
      realTrafficService.deauthenticate().catch(() => {
        // Ignore errors during shutdown
      })
    }

    window.addEventListener('beforeunload', handleBeforeUnload)

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
      // Also flush and deauth when the component unmounts (e.g., hot reload in dev)
      flushPendingGlobalSync()
      flushUrlCameraSave()
      realTrafficService.deauthenticate().catch(() => {})
    }
  }, [])

  // Fetch weather data when airport changes or weather effects are enabled
  // When no airport is selected but orbit-following an aircraft, use nearest METAR mode
  const currentIcao = currentAirport?.icao
  const currentLat = currentAirport?.lat
  const currentLon = currentAirport?.lon
  const orbitWithoutAirport = isOrbitWithoutAirport(currentAirport, followMode, followingCallsign)

  useEffect(() => {
    if (!showWeatherEffects) {
      stopAutoRefresh()
      clearWeather()
      return
    }

    if (currentIcao) {
      // Airport selected - use airport's METAR
      const position =
        currentLat !== undefined && currentLon !== undefined ? { lat: currentLat, lon: currentLon } : undefined
      fetchWeather(currentIcao, position)
      startAutoRefresh(currentIcao, position)
    } else if (orbitWithoutAirport) {
      // No airport but following aircraft - use nearest METAR mode
      // The actual position updates will come from CesiumViewer
      startNearestAutoRefresh()
    } else {
      // No airport and not following - stop weather
      stopAutoRefresh()
    }

    return () => {
      stopAutoRefresh()
    }
  }, [
    currentIcao,
    currentLat,
    currentLon,
    showWeatherEffects,
    orbitWithoutAirport,
    fetchWeather,
    startAutoRefresh,
    startNearestAutoRefresh,
    stopAutoRefresh,
    clearWeather,
  ])

  // Register modals with UI feedback store for keyboard blocking
  useEffect(() => {
    if (showModelMatchingModal) {
      pushModal()
      return () => popModal()
    }
  }, [showModelMatchingModal, pushModal, popModal])

  useEffect(() => {
    if (showTimelineDebugModal) {
      pushModal()
      return () => popModal()
    }
  }, [showTimelineDebugModal, pushModal, popModal])

  useEffect(() => {
    if (showTokenPrompt) {
      pushModal()
      return () => popModal()
    }
  }, [showTokenPrompt, pushModal, popModal])

  // Keyboard shortcuts for overlays and bookmarks
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Skip if typing in input field
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return
      }

      // Skip if any modal or command input is active
      if (useUIFeedbackStore.getState().isInputBlocked()) {
        return
      }

      if (e.key === 'F1') {
        e.preventDefault()
        togglePerformanceHUD()
      } else if (e.key === 'F3') {
        e.preventDefault()
        toggleModelMatchingModal()
      } else if (e.key === 'F4') {
        e.preventDefault()
        toggleTimelineDebugModal()
      } else if (e.key === '?') {
        e.preventDefault()
        openCheatsheet()
      } else if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault()
        useUIFeedbackStore.getState().requestOpenSettings()
      } else if (e.ctrlKey && e.key.toLowerCase() === 'm') {
        e.preventDefault()
        updateUISettings({ showMetarOverlay: !showMetarOverlay })
      } else if (isMeasureToggleKey(e)) {
        e.preventDefault()
        useMeasureStore.getState().toggleMeasuring()
      } else if (e.ctrlKey && e.key >= '0' && e.key <= '9') {
        // Ctrl+0-9: Quick load bookmarks 0-9
        e.preventDefault()
        const slot = parseInt(e.key, 10)

        if (!currentAirportIcao) {
          showFeedback('No airport selected', 'error')
          return
        }

        const success = loadBookmark(slot)
        if (success) {
          showFeedback(`Loaded bookmark .0${slot}`, 'success')
        } else {
          showFeedback(`No bookmark at .0${slot}`, 'error')
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [
    showMetarOverlay,
    updateUISettings,
    currentAirportIcao,
    loadBookmark,
    showFeedback,
    togglePerformanceHUD,
    toggleModelMatchingModal,
    toggleTimelineDebugModal,
    openCheatsheet,
  ])

  if (isLoading) {
    return <LoadingScreen progress={loadingProgress} steps={loadingSteps} settingsFailure={settingsFailure} />
  }

  return (
    <div className="app">
      <TopBar onCommandClick={() => setShowTouchCommand(true)} onHelpClick={openCheatsheet} />
      <UpdateNotification />
      <SceneryBanner isClear={isSceneryOfferClear} />
      <MetarOverlay />
      <MagnificationIndicator />
      <DataLoadingOverlay />
      <TowerPositioningOverlay />
      <div className="main-content">
        <ViewportManager
          mainViewportContent={<CesiumViewer areLabelClicksTaken={false} onViewerReady={handleViewerReady} />}
        >
          <CommandInput />
          {(currentAirport || followingCallsign) && (
            <>
              <AircraftPanel />
              <AircraftPanelDock />
            </>
          )}
        </ViewportManager>
      </div>
      <ControlsBar />
      <TouchControls />
      {/* Touch command input modal - shown on mobile when Commands button clicked */}
      <TouchCommandInput isOpen={showTouchCommand} onClose={() => setShowTouchCommand(false)} />
      {import.meta.env.DEV && <WeatherDebugPanel />}
      {import.meta.env.DEV && <VnasPanel />}
      <AirportSelector />
      <MeasuringTool cesiumViewer={cesiumViewer} />
      <PerformanceHUD visible={showPerformanceHUD} />
      {showModelMatchingModal && <ModelMatchingModal onClose={() => setShowModelMatchingModal(false)} />}
      {showTimelineDebugModal && <AircraftTimelineModal onClose={() => setShowTimelineDebugModal(false)} />}
      <MSFSIndexingModal />

      {showTokenPrompt && (
        <TokenPrompt
          onClose={() => setShowTokenPrompt(false)}
          onSave={async (token) => {
            await setCesiumIonToken(token)
            setIonAccessToken(token)
          }}
        />
      )}

      {/* Device Optimization Prompt for touch devices */}
      <DeviceOptimizationPrompt />

      {/* Touch onboarding (auto-shown after device prompt is dismissed) */}
      <TouchOnboarding />
      <ScenerySplash isClear={isSceneryOfferClear} />

      {/* Keyboard cheatsheet (? key, TopBar help button or the settings drawer) */}
      <KeyboardCheatsheet isOpen={showCheatsheet} onClose={() => setShowCheatsheet(false)} />
      <KeyboardCheatsheetTip onShow={openCheatsheet} />
    </div>
  )
}

export default App
