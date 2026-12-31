import { useEffect, useMemo, useRef, useState } from 'react'
import { electronMigrationMessage, SETTINGS_IMPORTED_TEXT } from '@/components/UI/settings/panels/ImportExportPanel'
import type { ViewOrigin } from '@/types/mod'
import { fieldElevationFt } from '@/utils/fieldElevation'
import { useActiveViewportCamera } from '../../hooks/useActiveViewportCamera'
import { CAB_ITEM_LABEL, CAB_TITLE, useCabInUse } from '../../hooks/useCabInUse'
import { modService } from '../../services/ModService'
import { useAirportStore } from '../../stores/airportStore'
import { useMeasureStore } from '../../stores/measureStore'
import { useReplayStore } from '../../stores/replayStore'
import { useRunwayStore } from '../../stores/runwayStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { useUIFeedbackStore } from '../../stores/uiFeedbackStore'
import { useViewportStore } from '../../stores/viewportStore'
import type { RunwayEnd } from '../../types'
import { calculateShareable2dPosition, calculateShareable3dPosition } from '../../utils/cameraGeometry'
import { modApi } from '../../utils/tauriApi'
import { hasViewingContext } from '../../utils/viewingContext'
import BookmarkManagerModal from './BookmarkManagerModal'
import ContributeDialog, { type ContributeDialogData } from './ContributeDialog'
import ExportWizardModal from './ExportWizardModal'
import GlobalSearchPanel from './GlobalSearchPanel'
import ImportModal from './ImportModal'
import ModsModal from './ModsModal'
import type { MoreMenuSubmenuItem } from './MoreMenu'
import MoreMenu from './MoreMenu'
import ModsButton from './mods/ModsButton'
import ReplayControls from './ReplayControls'
import SettingsDrawer from './SettingsDrawer'
import './ControlsBar.css'

type BarMode = 'controls' | 'replay'

const MEASURE_ICON = (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M2 12h20M12 2v20M6 6l12 12M18 6L6 18" />
  </svg>
)

const BOOKMARKS_ICON = (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M4 6h16M4 12h16M4 18h16" />
    <path d="M19 4l-5 5M19 10l-5 5M19 16l-5 5" />
  </svg>
)

const INSET_ICON = (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
    <rect x="12" y="3" width="9" height="9" rx="1" ry="1" />
  </svg>
)

/** Why a control of the bar is disabled */
export const CONTROL_REASONS = {
  noView: 'Select an airport or follow an aircraft first',
  noAirport: 'Select an airport first',
  noDefault: {
    '3d': 'No default 3D view saved for this airport',
    topdown: 'No default top-down view saved for this airport',
  },
  noRunways: 'No runway data for this airport',
  runwaysFailed: 'Runway data could not be loaded',
  runwaysLoading: 'Runway data is still loading',
}

/** Why the runway list cannot be opened, or null when it can */
function runwayListReason(
  hasAirport: boolean,
  data: { isLoaded: boolean; error: string | null },
  runwayCount: number,
): string | null {
  if (!hasAirport) return CONTROL_REASONS.noAirport
  if (data.error) return CONTROL_REASONS.runwaysFailed
  if (!data.isLoaded) return CONTROL_REASONS.runwaysLoading
  return runwayCount === 0 ? CONTROL_REASONS.noRunways : null
}

/** What the Defaults button says: what it last did, or its name */
function defaultsButtonLabel(saved: boolean, loaded: boolean): string {
  if (saved) return 'Saved!'
  return loaded ? 'Loaded!' : 'Defaults'
}

/**
 * What the dialog offers for everybody. Its file keeps the view origin, which the user's own file
 * leaves out, because the offered file replaces the bundled one.
 */
function contribution<T extends { view3d?: object }>(
  data: { icao: string; viewLabel: string; fileContent: T },
  origin: ViewOrigin | undefined,
): ContributeDialogData {
  const { view3d } = data.fileContent
  if (!view3d || !origin) return data as ContributeDialogData
  const viewOrigin = { lat: origin.lat, lon: origin.lon, aglHeight: origin.height }
  return { ...data, fileContent: { ...data.fileContent, view3d: { ...view3d, viewOrigin } } }
}

function ControlsBar() {
  const [showImportModal, setShowImportModal] = useState(false)
  const [showExportModal, setShowExportModal] = useState(false)
  const [showBookmarkModal, setShowBookmarkModal] = useState(false)
  const [showExitConfirm, setShowExitConfirm] = useState(false)
  const [showRunwayDropdown, setShowRunwayDropdown] = useState(false)
  const [showDefaultsDropdown, setShowDefaultsDropdown] = useState(false)
  const [barMode, setBarMode] = useState<BarMode>('controls')

  // Contribution dialog state
  const [contributeDialogData, setContributeDialogData] = useState<ContributeDialogData | null>(null)

  // Visual feedback for save/load default buttons
  const [defaultSaved, setDefaultSaved] = useState(false)
  const [defaultLoaded, setDefaultLoaded] = useState(false)

  // Track Shift key state for button label updates
  const [shiftPressed, setShiftPressed] = useState(false)

  // Settings store
  const askToContributePositions = useSettingsStore((state) => state.ui.askToContributePositions)
  const dockRunwayPanel = useSettingsStore((state) => state.ui.dockRunwayPanel)
  const updateUISettings = useSettingsStore((state) => state.updateUISettings)

  // Active viewport camera state (from viewportStore)
  const {
    viewMode,
    toggleViewMode,
    heading,
    pitch,
    fov,
    topdownAltitude,
    followingCallsign,
    followMode,
    followZoom,
    orbitDistance,
    positionOffsetX,
    positionOffsetY,
    positionOffsetZ,
  } = useActiveViewportCamera()

  // Viewport store - for default saving (shared across viewports)
  const saveCurrentAsDefault = useViewportStore((state) => state.saveCurrentAsDefault)
  const resetToDefault = useViewportStore((state) => state.resetToDefault)
  const resetToAppDefault = useViewportStore((state) => state.resetToAppDefault)
  const hasCustomDefault = useViewportStore((state) => state.hasCustomDefault)
  const goToCab = useViewportStore((state) => state.goToCab)
  const cabControl = useCabInUse()

  // Measure store
  const isMeasuring = useMeasureStore((state) => state.isActive)
  const toggleMeasuring = useMeasureStore((state) => state.toggleMeasuring)

  // Viewport store
  const insetCount = useViewportStore((state) => state.viewports.length - 1)
  const addViewport = useViewportStore((state) => state.addViewport)
  const currentAirport = useAirportStore((state) => state.currentAirport)
  const towerHeight = useAirportStore((state) => state.towerHeight)
  const deselectAirport = useAirportStore((state) => state.deselectAirport)
  const pushModal = useUIFeedbackStore((state) => state.pushModal)
  const popModal = useUIFeedbackStore((state) => state.popModal)
  const barScreen = useUIFeedbackStore((state) => state.barScreen)
  const openBarScreen = useUIFeedbackStore((state) => state.openBarScreen)
  const closeBarScreen = useUIFeedbackStore((state) => state.closeBarScreen)
  const toggleBarSettings = useUIFeedbackStore((state) => state.toggleBarSettings)
  const settingsOpenRequested = useUIFeedbackStore((state) => state.settingsOpenRequested)
  const settingsTransferRequested = useUIFeedbackStore((state) => state.settingsTransferRequested)
  const acknowledgeSettingsTransfer = useUIFeedbackStore((state) => state.acknowledgeSettingsTransfer)
  const showSettingsTransferMessage = useUIFeedbackStore((state) => state.showSettingsTransferMessage)

  useEffect(() => {
    if (settingsOpenRequested) openBarScreen('settings')
  }, [settingsOpenRequested, openBarScreen])

  useEffect(() => {
    if (!settingsTransferRequested) return
    if (settingsTransferRequested === 'import') {
      showSettingsTransferMessage(null)
      setShowImportModal(true)
    } else {
      setShowExportModal(true)
    }
    acknowledgeSettingsTransfer()
  }, [settingsTransferRequested, acknowledgeSettingsTransfer, showSettingsTransferMessage])

  // Determine if we have a valid reference point (airport or orbit-following)
  const hasReference = hasViewingContext(currentAirport, followMode, followingCallsign)

  // Replay store - for isLive indicator
  const playbackMode = useReplayStore((state) => state.playbackMode)
  const isLive = playbackMode === 'live'

  // Runway store - for look-at runway feature
  const getRunwaysWithCoordinates = useRunwayStore((state) => state.getRunwaysWithCoordinates)
  const runwaysLoaded = useRunwayStore((state) => state.isLoaded)
  const runwaysError = useRunwayStore((state) => state.error)

  // Get lookAtPosition from camera hook - calculates heading/pitch from active viewport's camera position
  const { lookAtPosition } = useActiveViewportCamera()

  // Get all runway thresholds for the current airport
  const runwayThresholds = useMemo((): MoreMenuSubmenuItem[] => {
    if (!currentAirport || !runwaysLoaded) return []

    const runways = getRunwaysWithCoordinates(currentAirport.icao)
    if (!runways.length) return []

    // Collect all valid thresholds
    const thresholds: { end: RunwayEnd; otherEnd: RunwayEnd; label: string }[] = []

    for (const runway of runways) {
      // Check if lowEnd has valid coordinates
      if (runway.lowEnd.lat !== 0 || runway.lowEnd.lon !== 0) {
        thresholds.push({ end: runway.lowEnd, otherEnd: runway.highEnd, label: runway.lowEnd.ident })
      }
      // Check if highEnd has valid coordinates
      if (runway.highEnd.lat !== 0 || runway.highEnd.lon !== 0) {
        thresholds.push({ end: runway.highEnd, otherEnd: runway.lowEnd, label: runway.highEnd.ident })
      }
    }

    // Sort by runway number (parse the numeric part)
    thresholds.sort((a, b) => {
      const numA = parseInt(a.label.replace(/[^0-9]/g, ''), 10) || 0
      const numB = parseInt(b.label.replace(/[^0-9]/g, ''), 10) || 0
      if (numA !== numB) return numA - numB
      // If same number, sort by suffix (L < C < R)
      return a.label.localeCompare(b.label)
    })

    return thresholds.map((t) => ({
      id: t.label,
      label: `RWY ${t.label}`,
      onClick: () => {
        // Pass geographic coordinates - lookAtPosition calculates heading/pitch
        // from the active viewport's camera position (works correctly for insets)
        const altitudeFt = t.end.elevationFt ?? fieldElevationFt(currentAirport) ?? t.otherEnd.elevationFt ?? 0
        lookAtPosition(t.end.lat, t.end.lon, altitudeFt)
        // Only close dropdown if not docked
        if (!dockRunwayPanel) {
          setShowRunwayDropdown(false)
        }
      },
    }))
  }, [currentAirport, runwaysLoaded, getRunwaysWithCoordinates, lookAtPosition, dockRunwayPanel])

  const runwayReason = runwayListReason(
    !!currentAirport,
    { isLoaded: runwaysLoaded, error: runwaysError },
    runwayThresholds.length,
  )
  const viewLabel = viewMode === '3d' ? '3D' : '2D'
  const defaultsLabel = defaultsButtonLabel(defaultSaved, defaultLoaded)

  // Refs for dropdowns to handle click outside
  const runwayDropdownRef = useRef<HTMLDivElement>(null)
  const defaultsDropdownRef = useRef<HTMLDivElement>(null)

  // Close runway dropdown when clicking outside (unless docked)
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (runwayDropdownRef.current && !runwayDropdownRef.current.contains(e.target as Node)) {
        // Don't close if docked
        if (!dockRunwayPanel) {
          setShowRunwayDropdown(false)
        }
      }
    }

    if (showRunwayDropdown) {
      document.addEventListener('mousedown', handleClickOutside)
      return () => document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [showRunwayDropdown, dockRunwayPanel])

  // Close defaults dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (defaultsDropdownRef.current && !defaultsDropdownRef.current.contains(e.target as Node)) {
        setShowDefaultsDropdown(false)
      }
    }

    if (showDefaultsDropdown) {
      document.addEventListener('mousedown', handleClickOutside)
      return () => document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [showDefaultsDropdown])

  // Track Shift key for button label updates
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShiftPressed(true)
    }
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShiftPressed(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
    }
  }, [])

  // Register modals with UI feedback store for keyboard blocking
  useEffect(() => {
    if (showBookmarkModal) {
      pushModal()
      return () => popModal()
    }
  }, [showBookmarkModal, pushModal, popModal])

  useEffect(() => {
    if (showImportModal) {
      pushModal()
      return () => popModal()
    }
  }, [showImportModal, pushModal, popModal])

  useEffect(() => {
    if (showExportModal) {
      pushModal()
      return () => popModal()
    }
  }, [showExportModal, pushModal, popModal])

  useEffect(() => {
    if (showExitConfirm) {
      pushModal()
      return () => popModal()
    }
  }, [showExitConfirm, pushModal, popModal])

  // Ctrl+B to open bookmark manager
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

      if (e.key.toLowerCase() === 'b' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        setShowBookmarkModal((prev) => !prev)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const handleSaveAsDefault = async (e: React.MouseEvent) => {
    // Shift+click saves to tower-positions/{ICAO}.json for sharing
    if (e.shiftKey && currentAirport) {
      const icao = currentAirport.icao.toUpperCase()
      const isTopdown = viewMode === 'topdown'
      const viewLabel = isTopdown ? 'top-down' : '3D'

      // Get existing positions for this airport
      const existing3d = modService.get3dPosition(icao)
      const existing2d = modService.get2dPosition(icao)

      try {
        // Check if this specific view already has a saved position
        const hasExisting = isTopdown ? !!existing2d : !!existing3d

        if (hasExisting) {
          // Show confirmation dialog
          const confirmed = window.confirm(`${icao} already has a ${viewLabel} tower position.\n\nReplace it?`)
          if (!confirmed) return
        }

        // Build the complete file content (preserving the other view if it exists)
        const fileContent: {
          view3d?: { lat: number; lon: number; height: number; heading?: number }
          view2d?: { lat: number; lon: number; altitude: number; heading?: number }
        } = {}

        const offset = { x: positionOffsetX, y: positionOffsetY, z: positionOffsetZ }

        if (isTopdown) {
          // Save 2D topdown position
          const shareablePos = calculateShareable2dPosition(
            { airport: currentAirport, view2d: existing2d ?? null, view3d: existing3d ?? null },
            offset,
            topdownAltitude,
            heading,
          )

          // Preserve existing 3D if present
          if (existing3d) {
            fileContent.view3d = {
              lat: existing3d.lat,
              lon: existing3d.lon,
              height: existing3d.height,
              heading: existing3d.heading,
            }
          }

          fileContent.view2d = {
            lat: shareablePos.lat,
            lon: shareablePos.lon,
            altitude: shareablePos.altitude,
            heading: shareablePos.heading,
          }

          await modApi.updateTowerPosition(icao, { view2d: fileContent.view2d })
          console.log(`[TowerPositions] Saved 2D position for ${icao}:`, shareablePos)
        } else {
          // Save 3D position: the offsets are from the camera position in use, which can come from a mod
          const shareablePos = calculateShareable3dPosition(
            useAirportStore.getState().customTowerPosition ?? {
              lat: currentAirport.lat,
              lon: currentAirport.lon,
              height: towerHeight,
            },
            offset,
            heading,
          )

          fileContent.view3d = {
            lat: shareablePos.lat,
            lon: shareablePos.lon,
            height: shareablePos.height,
            heading: shareablePos.heading,
          }

          // Preserve existing 2D if present
          if (existing2d) {
            fileContent.view2d = {
              lat: existing2d.lat ?? currentAirport.lat,
              lon: existing2d.lon ?? currentAirport.lon,
              altitude: existing2d.altitude,
              heading: existing2d.heading,
            }
          }

          await modApi.updateTowerPosition(icao, { view3d: fileContent.view3d })
          console.log(`[TowerPositions] Saved 3D position for ${icao}:`, shareablePos)
        }

        // Show visual feedback
        setDefaultSaved(true)
        setTimeout(() => setDefaultSaved(false), 1500)

        // Offer to contribute to GitHub (if setting is enabled)
        if (askToContributePositions) {
          setContributeDialogData(contribution({ icao, viewLabel, fileContent }, existing3d?.viewOrigin))
        }
      } catch (error) {
        console.error('[TowerPositions] Failed to save shareable position:', error)
        alert(
          `Could not save the ${viewLabel} tower position for ${icao}: ${error instanceof Error ? error.message : String(error)}`,
        )
      }
    } else {
      // Normal click saves to local settings
      saveCurrentAsDefault()
      // Show visual feedback
      setDefaultSaved(true)
      setTimeout(() => setDefaultSaved(false), 1500)
    }
  }

  const handleResetToDefault = (e: React.MouseEvent) => {
    if (e.shiftKey) {
      // Shift+click loads app default (from tower-positions/{ICAO}.json if exists, otherwise built-in default)
      // View-mode aware: uses view3d or view2d settings based on current view mode
      resetToAppDefault()
    } else {
      // Normal click loads user's saved default
      resetToDefault()
    }
    // Show visual feedback
    setDefaultLoaded(true)
    setTimeout(() => setDefaultLoaded(false), 1500)
  }

  const formatHeading = (angle: number) => {
    return Math.round(((angle % 360) + 360) % 360)
      .toString()
      .padStart(3, '0')
  }

  const formatPitch = (angle: number) => {
    const sign = angle >= 0 ? '+' : ''
    return `${sign + Math.round(angle)}°`
  }

  const handleImportSuccess = () => {
    showSettingsTransferMessage({ kind: 'success', text: SETTINGS_IMPORTED_TEXT })
    setTimeout(() => showSettingsTransferMessage(null), 3000)
  }

  const handleImportFromElectron = async () => {
    const { reimportFromElectron } = await import('../../services/MigrationService')
    const migrated = await reimportFromElectron()
    // The message shows on the General page, which the import modal covers
    setShowImportModal(false)
    showSettingsTransferMessage(electronMigrationMessage(migrated))
    if (migrated.settingsFound) {
      setTimeout(() => showSettingsTransferMessage(null), 3000)

      // Reload to apply settings
      setTimeout(() => window.location.reload(), 500)
    }
  }

  return (
    <>
      <div className={`controls-bar ${barMode === 'replay' ? 'replay-mode' : ''} ${isLive ? '' : 'in-replay'}`}>
        {/* Mode toggle button - always visible on the left */}
        <button
          type="button"
          className={`mode-toggle-btn ${barMode === 'replay' ? 'active' : ''}`}
          onClick={() => setBarMode(barMode === 'controls' ? 'replay' : 'controls')}
          title={barMode === 'controls' ? 'Show replay controls' : 'Show main controls'}
        >
          {barMode === 'controls' ? (
            <svg
              aria-hidden="true"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="12" cy="12" r="10" />
              <polygon points="10 8 16 12 10 16 10 8" />
            </svg>
          ) : (
            <svg
              aria-hidden="true"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
            </svg>
          )}
        </button>

        {barMode === 'controls' ? (
          <>
            {/* MAIN CONTROLS MODE */}
            <div className="controls-left">
              <button
                type="button"
                className="control-button"
                onClick={toggleViewMode}
                title={hasReference ? 'Switch between 3D and top-down view (T)' : CONTROL_REASONS.noView}
                disabled={!hasReference}
                aria-label={viewLabel}
              >
                {viewMode === '3d' ? (
                  <svg
                    aria-hidden="true"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M12 2L2 7l10 5 10-5-10-5z" />
                    <path d="M2 17l10 5 10-5" />
                    <path d="M2 12l10 5 10-5" />
                  </svg>
                ) : (
                  <svg
                    aria-hidden="true"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <rect x="3" y="3" width="18" height="18" rx="2" />
                    <line x1="12" y1="3" x2="12" y2="21" />
                    <line x1="3" y1="12" x2="21" y2="12" />
                  </svg>
                )}
                <span className="button-label">{viewLabel}</span>
              </button>

              {/* Defaults dropdown - Save as default / Go to default */}
              <div className="defaults-dropdown" ref={defaultsDropdownRef}>
                <button
                  type="button"
                  className={`control-button ${showDefaultsDropdown ? 'active' : ''} ${defaultSaved || defaultLoaded ? 'success' : ''}`}
                  onClick={() => setShowDefaultsDropdown(!showDefaultsDropdown)}
                  title={
                    currentAirport
                      ? 'Default view. Hold Shift to save a tower position or go to the app default'
                      : CONTROL_REASONS.noAirport
                  }
                  disabled={!currentAirport}
                  aria-label={defaultsLabel}
                >
                  <svg
                    aria-hidden="true"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                    <polyline points="9 22 9 12 15 12 15 22" />
                  </svg>
                  <span className="button-label">{defaultsLabel}</span>
                </button>
                {showDefaultsDropdown && (
                  <div className="defaults-dropdown-menu">
                    {cabControl !== 'hidden' && (
                      <button
                        type="button"
                        className={`defaults-dropdown-item ${cabControl === 'disabled' ? 'disabled' : ''}`}
                        data-testid="back-to-cab"
                        title={CAB_TITLE}
                        disabled={cabControl === 'disabled'}
                        onClick={() => {
                          goToCab()
                          setShowDefaultsDropdown(false)
                        }}
                      >
                        {CAB_ITEM_LABEL}
                      </button>
                    )}
                    <button
                      type="button"
                      className="defaults-dropdown-item"
                      title="Saves this camera as your default view. With Shift held, as this airport's shared tower position"
                      onClick={(e) => {
                        handleSaveAsDefault(e)
                        setShowDefaultsDropdown(false)
                      }}
                    >
                      {shiftPressed ? 'Save tower position' : 'Save as default'}
                    </button>
                    <button
                      type="button"
                      className={`defaults-dropdown-item ${!hasCustomDefault() && !shiftPressed ? 'disabled' : ''}`}
                      title={
                        hasCustomDefault() || shiftPressed
                          ? 'Goes to your default view (Home). With Shift held, to the app default (Shift+Home)'
                          : CONTROL_REASONS.noDefault[viewMode]
                      }
                      onClick={(e) => {
                        if (hasCustomDefault() || shiftPressed) {
                          handleResetToDefault(e)
                          setShowDefaultsDropdown(false)
                        }
                      }}
                      disabled={!hasCustomDefault() && !shiftPressed}
                    >
                      {shiftPressed ? 'Go to app default' : 'Go to default'}
                    </button>
                  </div>
                )}
              </div>

              {/* Look at Runway - dropdown button */}
              <div className={`runway-dropdown ${dockRunwayPanel ? 'docked' : ''}`} ref={runwayDropdownRef}>
                <button
                  type="button"
                  className={`control-button ${showRunwayDropdown ? 'active' : ''}`}
                  onClick={() => setShowRunwayDropdown(!showRunwayDropdown)}
                  title={runwayReason ?? 'Look at a runway'}
                  disabled={runwayReason !== null}
                  aria-label="Look at RWY"
                >
                  <svg
                    aria-hidden="true"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                  <span className="button-label">Look at RWY</span>
                </button>
                {showRunwayDropdown && runwayThresholds.length > 0 && (
                  <div className={`runway-dropdown-menu ${dockRunwayPanel ? 'docked' : ''}`}>
                    <div className="runway-dropdown-header">
                      <span className="runway-dropdown-title">Runways</span>
                      <button
                        type="button"
                        className={`runway-pin-btn ${dockRunwayPanel ? 'pinned' : ''}`}
                        onClick={() => updateUISettings({ dockRunwayPanel: !dockRunwayPanel })}
                        title={
                          dockRunwayPanel ? 'Unpin panel (close on selection)' : 'Pin panel (keep open on selection)'
                        }
                      >
                        <svg
                          aria-hidden="true"
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill={dockRunwayPanel ? 'currentColor' : 'none'}
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <path d="M12 2L12 12" />
                          <circle cx="12" cy="17" r="5" />
                        </svg>
                      </button>
                    </div>
                    <div className="runway-dropdown-list">
                      {runwayThresholds.map((item) => (
                        <button type="button" key={item.id} className="runway-dropdown-item" onClick={item.onClick}>
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Search - hidden on compact, has Ctrl+K shortcut */}
              <span className="hide-on-mobile">
                <GlobalSearchPanel />
              </span>

              {/* Left MoreMenu for compact screens - search only (defaults and look-at are always visible) */}
              <MoreMenu
                items={[
                  {
                    id: 'search',
                    label: 'Search aircraft',
                    icon: (
                      <svg
                        aria-hidden="true"
                        width="18"
                        height="18"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <circle cx="11" cy="11" r="8" />
                        <path d="m21 21-4.35-4.35" />
                      </svg>
                    ),
                    onClick: () => {
                      // Trigger Ctrl+K programmatically
                      const event = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true })
                      window.dispatchEvent(event)
                    },
                    disabled: false,
                  },
                ]}
                position="left"
              />

              <div className="camera-info">
                {viewMode === 'topdown' ? (
                  <>
                    <span className="info-item" title="Heading">
                      HDG {hasReference ? formatHeading(heading) : '--'}
                    </span>
                    <span className="info-item" title="Above ground level">
                      AGL {hasReference ? `${Math.round(topdownAltitude).toLocaleString()} ft` : '--'}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="info-item" title="Heading">
                      HDG {hasReference ? formatHeading(heading) : '--'}
                    </span>
                    <span className="info-item" title="Pitch">
                      PIT {hasReference ? formatPitch(pitch) : '--'}
                    </span>
                    <span className="info-item" title="Field of view">
                      FOV {hasReference ? `${Math.round(fov)}°` : '--'}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="controls-center">
              {followingCallsign && (
                <div className="follow-status">
                  <span className="follow-indicator-dot" aria-hidden="true" />
                  <span className="follow-indicator">Following: {followingCallsign}</span>
                  {followMode === 'tower' && (
                    <span className="follow-zoom-info">
                      Zoom: {followZoom.toFixed(1)}x<span className="follow-range">(0.5–20)</span>
                    </span>
                  )}
                  {followMode === 'orbit' && (
                    <span className="follow-zoom-info">
                      Distance:{' '}
                      {orbitDistance >= 1000
                        ? `${(orbitDistance / 1000).toFixed(1)} km`
                        : `${Math.round(orbitDistance)} m`}
                      <span className="follow-range">(50 m–5 km)</span>
                    </span>
                  )}
                  <span className="follow-hint">
                    Scroll to {followMode === 'tower' ? 'zoom' : 'adjust'} • O to switch • Esc to stop
                  </span>
                </div>
              )}
            </div>

            <div className="controls-right">
              {/* Buttons hidden on mobile - appear in MoreMenu instead */}
              <button
                type="button"
                className={`control-button hide-on-mobile ${isMeasuring ? 'active' : ''}`}
                onClick={toggleMeasuring}
                title="Measuring tool (M)"
              >
                {MEASURE_ICON}
              </button>

              <button
                type="button"
                className="control-button hide-on-mobile"
                onClick={() => setShowBookmarkModal(!showBookmarkModal)}
                title={
                  currentAirport
                    ? 'Bookmarks (Ctrl+B). Type .05 and Enter to load bookmark 05'
                    : CONTROL_REASONS.noAirport
                }
                aria-label="Bookmarks"
                disabled={!currentAirport}
              >
                {BOOKMARKS_ICON}
              </button>

              <button
                type="button"
                className="control-button hide-on-mobile"
                onClick={() => addViewport()}
                title={currentAirport ? `Add inset (${insetCount} open)` : CONTROL_REASONS.noAirport}
                aria-label="Add inset"
                disabled={!currentAirport}
              >
                {INSET_ICON}
                {insetCount > 0 && <span className="inset-count">{insetCount}</span>}
              </button>

              {/* Right MoreMenu for small screens - groups hidden right-side buttons */}
              <MoreMenu
                items={[
                  {
                    id: 'measure',
                    label: 'Measuring tool',
                    icon: MEASURE_ICON,
                    onClick: toggleMeasuring,
                    active: isMeasuring,
                  },
                  {
                    id: 'bookmarks',
                    label: 'Bookmarks',
                    icon: BOOKMARKS_ICON,
                    onClick: () => setShowBookmarkModal(true),
                    disabled: !currentAirport,
                    disabledReason: CONTROL_REASONS.noAirport,
                  },
                  {
                    id: 'inset',
                    label: 'Add inset',
                    icon: INSET_ICON,
                    onClick: () => addViewport(),
                    disabled: !currentAirport,
                    disabledReason: CONTROL_REASONS.noAirport,
                    badge: insetCount > 0 ? insetCount : undefined,
                  },
                ]}
                position="right"
              />

              <ModsButton />

              {currentAirport && (
                <button
                  type="button"
                  className="control-button"
                  onClick={() => setShowExitConfirm(true)}
                  title="Leave airport"
                >
                  <svg
                    aria-hidden="true"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M19 12H5M12 19l-7-7 7-7" />
                  </svg>
                </button>
              )}

              <button type="button" className="control-button" onClick={toggleBarSettings} title="Settings (Ctrl+,)">
                <svg
                  aria-hidden="true"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
              </button>
            </div>
          </>
        ) : (
          <ReplayControls onSettingsClick={toggleBarSettings} />
        )}
      </div>

      <SettingsDrawer isOpen={barScreen === 'settings'} onClose={closeBarScreen} />

      {/* Mods and Scenery screen */}
      {barScreen === 'mods' && <ModsModal onClose={closeBarScreen} />}

      {/* Import Settings Modal */}
      {showImportModal && (
        <ImportModal
          onClose={() => setShowImportModal(false)}
          onSuccess={handleImportSuccess}
          onElectronImport={handleImportFromElectron}
        />
      )}

      {/* Export Settings Wizard Modal */}
      {showExportModal && <ExportWizardModal onClose={() => setShowExportModal(false)} />}

      {/* Bookmark Manager Modal */}
      {showBookmarkModal && <BookmarkManagerModal onClose={() => setShowBookmarkModal(false)} />}

      {/* Contribution Dialog */}
      {contributeDialogData && (
        <ContributeDialog data={contributeDialogData} onClose={() => setContributeDialogData(null)} />
      )}

      {/* Exit Airport Confirmation Modal */}
      {showExitConfirm && (
        // biome-ignore lint/a11y/noStaticElementInteractions: modal overlay backdrop
        <div className="modal-overlay" role="presentation" onClick={() => setShowExitConfirm(false)}>
          {/* biome-ignore lint/a11y/useKeyWithClickEvents: stops click propagation to overlay */}
          <div className="modal exit-confirm-modal" role="dialog" onClick={(e) => e.stopPropagation()}>
            <h3>Leave {currentAirport?.icao}?</h3>
            <p>This takes you back to the airport list.</p>
            <div className="modal-buttons">
              <button type="button" className="modal-button cancel" onClick={() => setShowExitConfirm(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="modal-button confirm"
                onClick={() => {
                  setShowExitConfirm(false)
                  deselectAirport()
                }}
              >
                Leave airport
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export default ControlsBar
