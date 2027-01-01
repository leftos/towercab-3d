/**
 * Global settings synchronization utilities
 * Handles conversion between local and global viewport settings formats
 * and bidirectional sync with globalSettingsStore
 */

import { TOPDOWN_ALTITUDE_DEFAULT } from '../../constants'
import type {
  CameraBookmark,
  GlobalAirportViewportConfig,
  GlobalCameraBookmark,
  GlobalInsetCameraState,
  GlobalInsetViewport,
  GlobalViewModeDefaults,
  GlobalViewportSettings,
  ViewMode,
  Viewport,
  ViewportCameraState,
} from '../../types'
import type { DatablockPosition } from '../datablockPositionStore'
import type { AirportViewportConfig, GlobalOrbitSettings, ViewModeDefaults } from './viewportHelpers'
import { createMainViewport } from './viewportHelpers'

// =============================================================================
// State and Timers
// =============================================================================

/** Debounce timer for syncing to global settings */
let globalSyncTimer: ReturnType<typeof setTimeout> | null = null
const GLOBAL_SYNC_DELAY = 2000 // 2 seconds

/** Stores the pending sync function so it can be flushed on demand */
let pendingSyncFunc: (() => void) | null = null

/**
 * Flag to prevent bidirectional sync loops
 * When true, changes originated from global settings and should not be synced back
 */
let isLoadingFromGlobal = false

/**
 * Check if currently loading from global (to prevent sync loops)
 */
export const getIsLoadingFromGlobal = () => isLoadingFromGlobal

/**
 * Set the loading from global flag
 */
export const setIsLoadingFromGlobal = (value: boolean) => {
  isLoadingFromGlobal = value
}

/**
 * Flush any pending sync immediately (cancel debounce and sync now)
 * Call this before app closes to ensure changes are persisted
 */
export const flushPendingGlobalSync = () => {
  if (globalSyncTimer) {
    clearTimeout(globalSyncTimer)
    globalSyncTimer = null
  }
  if (pendingSyncFunc) {
    pendingSyncFunc()
    pendingSyncFunc = null
  }
}

// =============================================================================
// Conversion Functions: Local → Global
// =============================================================================

/**
 * Convert local ViewModeDefaults to global format
 */
export const toGlobalViewModeDefaults = (local: ViewModeDefaults): GlobalViewModeDefaults => ({
  heading: local.heading,
  pitch: local.pitch,
  fov: local.fov,
  positionOffsetX: local.positionOffsetX,
  positionOffsetY: local.positionOffsetY,
  positionOffsetZ: local.positionOffsetZ,
  topdownAltitude: local.topdownAltitude,
})

/**
 * Convert local CameraBookmark to global format
 */
export const toGlobalCameraBookmark = (local: CameraBookmark): GlobalCameraBookmark => ({
  name: local.name,
  heading: local.heading,
  pitch: local.pitch,
  fov: local.fov,
  positionOffsetX: local.positionOffsetX,
  positionOffsetY: local.positionOffsetY,
  positionOffsetZ: local.positionOffsetZ,
  viewMode: local.viewMode,
  topdownAltitude: local.topdownAltitude,
})

/**
 * Convert local AirportViewportConfig to global format
 * Exports what devices share: defaults, bookmarks and datablockPosition. The views stay on the device.
 * An empty bookmark list is exported too: it says that the last bookmark was deleted
 */
export const toGlobalAirportConfig = (local: AirportViewportConfig): GlobalAirportViewportConfig => {
  const global: GlobalAirportViewportConfig = {}

  if (local.default3d) {
    global.default3d = toGlobalViewModeDefaults(local.default3d)
  }
  if (local.default2d) {
    global.default2d = toGlobalViewModeDefaults(local.default2d)
  }
  if (local.bookmarks) {
    global.bookmarks = {}
    for (const [slotStr, bookmark] of Object.entries(local.bookmarks)) {
      const slot = parseInt(slotStr, 10)
      if (!Number.isNaN(slot)) {
        global.bookmarks[slot] = toGlobalCameraBookmark(bookmark)
      }
    }
  }
  if (local.datablockPosition !== undefined) {
    global.datablockPosition = local.datablockPosition
  }

  return global
}

/**
 * Convert all local airport configs to global format, leaving out airports with nothing to share
 */
export const toGlobalAirportConfigs = (
  airportConfigs: Record<string, AirportViewportConfig>,
): Record<string, GlobalAirportViewportConfig> =>
  Object.fromEntries(
    Object.entries(airportConfigs)
      .map(([icao, config]): [string, GlobalAirportViewportConfig] => [icao, toGlobalAirportConfig(config)])
      .filter(([, config]) => Object.keys(config).length > 0),
  )

/**
 * Convert the local viewport settings to global format
 */
export const toGlobalViewportSettings = (
  airportConfigs: Record<string, AirportViewportConfig>,
  orbitSettings: GlobalOrbitSettings,
  currentAirportIcao: string | null,
): GlobalViewportSettings => ({
  airportConfigs: toGlobalAirportConfigs(airportConfigs),
  orbitSettings,
  lastAirportIcao: currentAirportIcao,
})

// =============================================================================
// Conversion Functions: Global → Local
// =============================================================================

/**
 * Validate and convert viewMode string to ViewMode type
 */
export const validateViewMode = (viewMode: string): ViewMode => {
  if (viewMode === '3d' || viewMode === 'topdown') {
    return viewMode
  }
  console.warn(`[GlobalSettingsSync] Invalid viewMode "${viewMode}", defaulting to "3d"`)
  return '3d'
}

/**
 * Convert global ViewModeDefaults to local format
 */
export const fromGlobalViewModeDefaults = (global: GlobalViewModeDefaults): ViewModeDefaults => ({
  heading: global.heading,
  pitch: global.pitch,
  fov: global.fov,
  positionOffsetX: global.positionOffsetX,
  positionOffsetY: global.positionOffsetY,
  positionOffsetZ: global.positionOffsetZ,
  topdownAltitude: global.topdownAltitude,
})

/**
 * Convert global CameraBookmark to local format
 */
export const fromGlobalCameraBookmark = (global: GlobalCameraBookmark): CameraBookmark => ({
  name: global.name,
  heading: global.heading,
  pitch: global.pitch,
  fov: global.fov,
  positionOffsetX: global.positionOffsetX,
  positionOffsetY: global.positionOffsetY,
  positionOffsetZ: global.positionOffsetZ,
  viewMode: validateViewMode(global.viewMode),
  topdownAltitude: global.topdownAltitude ?? TOPDOWN_ALTITUDE_DEFAULT,
})

/**
 * Validate and convert followMode string to FollowMode type
 */
const validateFollowMode = (followMode: string): 'tower' | 'orbit' => {
  if (followMode === 'tower' || followMode === 'orbit') {
    return followMode
  }
  return 'tower'
}

/**
 * Convert global camera state to local ViewportCameraState
 */
const fromGlobalCameraState = (global: GlobalInsetCameraState): ViewportCameraState => ({
  viewMode: validateViewMode(global.viewMode),
  heading: global.heading,
  pitch: global.pitch,
  fov: global.fov,
  positionOffsetX: global.positionOffsetX,
  positionOffsetY: global.positionOffsetY,
  positionOffsetZ: global.positionOffsetZ,
  topdownAltitude: global.topdownAltitude,
  followingCallsign: null,
  followMode: validateFollowMode(global.followMode),
  followZoom: global.followZoom,
  preFollowState: null,
  orbitDistance: global.orbitDistance,
  orbitHeading: global.orbitHeading,
  orbitPitch: global.orbitPitch,
  lookAtTarget: null,
  pendingLookAtPosition: null,
  cameraVersion: 0,
  savedMode3dState: null,
  savedMode2dState: null,
})

/**
 * Convert global inset viewport to local Viewport format
 */
const fromGlobalInsetViewport = ({ id, label, layout, cameraState }: GlobalInsetViewport): Viewport => ({
  id,
  label,
  layout: { x: layout.x, y: layout.y, width: layout.width, height: layout.height, zIndex: layout.zIndex },
  cameraState: fromGlobalCameraState(cameraState),
})

/**
 * The main view and insets a global config holds, or an empty list when it holds none
 */
export const viewsFromGlobal = ({ mainCamera, insets }: GlobalAirportViewportConfig): Viewport[] => {
  if (!mainCamera && !insets?.length) return []
  const main = createMainViewport()
  const cameraState = mainCamera ? fromGlobalCameraState(mainCamera) : main.cameraState
  return [{ ...main, cameraState }, ...(insets ?? []).map(fromGlobalInsetViewport)]
}

/**
 * The fields of a local config that the global one sets. The views are the device's own and never among them.
 * A bookmark list that is there is the truth, even an empty one; without one the device keeps its own
 */
export const mergeGlobalAirportConfig = (global: GlobalAirportViewportConfig): Partial<AirportViewportConfig> => {
  const updates: Partial<AirportViewportConfig> = {}

  if (global.default3d) {
    updates.default3d = fromGlobalViewModeDefaults(global.default3d)
  }
  if (global.default2d) {
    updates.default2d = fromGlobalViewModeDefaults(global.default2d)
  }
  if (global.bookmarks) {
    updates.bookmarks = {}
    for (const [slot, bookmark] of Object.entries(global.bookmarks)) {
      const slotNum = parseInt(slot, 10)
      if (!Number.isNaN(slotNum)) {
        updates.bookmarks[slotNum] = fromGlobalCameraBookmark(bookmark)
      }
    }
  }
  if (global.datablockPosition !== undefined) {
    updates.datablockPosition = global.datablockPosition as DatablockPosition
  }

  return updates
}

// =============================================================================
// Sync Functions
// =============================================================================

/**
 * Schedule a debounced sync to globalSettingsStore
 * Stores the sync function so it can be flushed immediately via flushPendingGlobalSync()
 */
export const scheduleGlobalSync = (syncFunc: () => void) => {
  // Don't schedule sync if we're currently loading from global (prevents sync loops)
  if (isLoadingFromGlobal) {
    return
  }
  // Store the function so it can be flushed on demand (e.g., before app closes)
  pendingSyncFunc = syncFunc
  if (globalSyncTimer) {
    clearTimeout(globalSyncTimer)
  }
  globalSyncTimer = setTimeout(() => {
    syncFunc()
    globalSyncTimer = null
    pendingSyncFunc = null
  }, GLOBAL_SYNC_DELAY)
}
