/**
 * Viewport store data migrations
 * Handles one-time migrations from legacy data formats
 */

import { isTauri } from '@/utils/tauriApi'
import type { AirportViewportConfig, GlobalOrbitSettings } from './viewportHelpers'

// v2 includes mainCamera which wasn't synced in v1
export const VIEWPORT_MIGRATION_KEY = 'viewport-store-global-migration-v2'

// =============================================================================
// Migration: localStorage → globalSettingsStore
// =============================================================================

/**
 * Migrate viewport data from localStorage to global settings (one-time migration)
 * After migration, clears airportViewportConfigs from localStorage since all
 * viewport data should now be stored globally.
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

  // Migrate if local has data (the sync replaces the existing global data)
  if (localAirportCount > 0) {
    console.log(`[ViewportMigrations] Migrating ${localAirportCount} airport configs to global settings...`)
    syncToGlobalSettings()
  }

  // Clear airportViewportConfigs from localStorage after migration
  // The data is now in global-settings.json and should be the source of truth
  try {
    const viewportStoreRaw = localStorage.getItem('viewport-store')
    if (viewportStoreRaw) {
      const viewportStoreData = JSON.parse(viewportStoreRaw)
      if (viewportStoreData?.state?.airportViewportConfigs) {
        // Keep only essential state, clear the per-airport configs
        viewportStoreData.state.airportViewportConfigs = {}
        localStorage.setItem('viewport-store', JSON.stringify(viewportStoreData))
        console.log('[ViewportMigrations] Cleared airportViewportConfigs from localStorage')
      }
    }
  } catch (e) {
    console.error('[ViewportMigrations] Failed to clear localStorage:', e)
  }

  console.log('[ViewportMigrations] Migration to global settings complete')
}
