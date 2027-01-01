/**
 * Viewport store data migrations
 * Handles one-time migrations from legacy data formats
 */

import type { GlobalAirportViewportConfig } from '@/types'
import { isTauri } from '@/utils/tauriApi'
import { loadPlainUrlCameras, removePlainUrlCamera } from '@/utils/urlParams'
import { type AirportConfigs, withSharedViews, withUrlCameraStored } from './deviceViews'
import type { AirportViewportConfig, GlobalOrbitSettings } from './viewportHelpers'

// v2 includes mainCamera which wasn't synced in v1
export const VIEWPORT_MIGRATION_KEY = 'viewport-store-global-migration-v2'

/** Set once the desktop has taken the views it once shared through the settings file */
const DEVICE_VIEWS_KEY = 'viewport-store-device-views'

// =============================================================================
// Migration: localStorage → globalSettingsStore
// =============================================================================

/**
 * Migrate viewport data from localStorage to global settings (one-time migration)
 * localStorage keeps its airportViewportConfigs, the home of the device's own views.
 */
export const migrateToGlobalSettings = (
  getGlobalSettingsState: () => {
    initialized: boolean
    viewports: { airportConfigs: Record<string, unknown> } | null
  },
  getViewportState: () => {
    airportViewportConfigs: Record<string, AirportViewportConfig>
    globalOrbitSettings: GlobalOrbitSettings
    currentAirportIcao: string | null
  },
  syncToGlobalSettings: () => void,
) => {
  if (localStorage.getItem(VIEWPORT_MIGRATION_KEY)) {
    return // Already migrated
  }

  // Host only: a remote browser's load never writes to the host, and its local configs stay
  if (!isTauri()) {
    return
  }

  const globalState = getGlobalSettingsState()
  if (!globalState.initialized) {
    // Global settings not ready yet, will be called again later
    return
  }

  // A migration that cannot be recorded does not run: running it again at every start
  // would put the page's stale views over the file's newer ones
  try {
    localStorage.setItem(VIEWPORT_MIGRATION_KEY, 'done')
  } catch (error) {
    console.error('[ViewportMigrations] Saved views not migrated: the migration could not be recorded:', error)
    return
  }

  // Get local viewport data
  const state = getViewportState()
  const localAirportCount = Object.keys(state.airportViewportConfigs).length

  // Migrate if local has data (the sync sends what the shared settings do not know)
  if (localAirportCount > 0) {
    console.log(`[ViewportMigrations] Migrating ${localAirportCount} airport configs to global settings...`)
    syncToGlobalSettings()
  }

  console.log('[ViewportMigrations] Migration to global settings complete')
}

// =============================================================================
// Views each device keeps itself
// =============================================================================

/** The part of the viewport store that holds the saved views */
interface ConfigsStore {
  getState: () => { airportViewportConfigs: AirportConfigs; globalOrbitSettings: GlobalOrbitSettings }
  setState: (state: { airportViewportConfigs: AirportConfigs }) => void
}

/**
 * Gives the desktop, once, the views the settings file still holds, where it has no view of its own
 *
 * @param store - The viewport store
 * @param shared - The file's airports as read, before any sync strips their views
 */
export const takeSharedViews = (
  store: ConfigsStore,
  shared: Record<string, GlobalAirportViewportConfig> | undefined,
): void => {
  if (!isTauri() || localStorage.getItem(DEVICE_VIEWS_KEY)) return

  // Taken again at every start, the file's views would come back after the user cleared the device's own
  try {
    localStorage.setItem(DEVICE_VIEWS_KEY, 'done')
  } catch (error) {
    console.error('[ViewportMigrations] Shared views not taken: that could not be recorded:', error)
    return
  }

  store.setState({ airportViewportConfigs: withSharedViews(store.getState().airportViewportConfigs, shared ?? {}) })
}

/**
 * Lays each camera a browser stored for an address without a bookmark over the airport's stored view, and removes
 * it; that it is gone is the record. One that cannot be read is only removed
 */
export const takePlainUrlCameras = (store: ConfigsStore): void => {
  for (const { airport, camera } of loadPlainUrlCameras()) {
    if (camera) {
      const { airportViewportConfigs: configs, globalOrbitSettings } = store.getState()
      const config = withUrlCameraStored(configs[airport], camera, globalOrbitSettings)
      store.setState({ airportViewportConfigs: { ...configs, [airport]: config } })
    }
    removePlainUrlCamera(airport)
  }
}
