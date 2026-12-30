// Update service for checking and installing app updates
// Uses Tauri's updater plugin with GitHub Releases
// Note: Updates are only available in Tauri (desktop) mode, not in browser mode

import { invoke } from '@tauri-apps/api/core'
import type { Update } from '@tauri-apps/plugin-updater'
import { useUpdateStore } from '@/stores/updateStore'
import { isTauri } from '@/utils/tauriApi'

// Auto-check interval: 4 hours in milliseconds
const AUTO_CHECK_INTERVAL = 4 * 60 * 60 * 1000

// Store reference to current update for download/install
let currentUpdate: Update | null = null

// Timer IDs for auto-update checks
let initialDelayTimer: ReturnType<typeof setTimeout> | null = null
let autoCheckTimer: ReturnType<typeof setInterval> | null = null

/**
 * Check for available updates
 * @returns true if an update is available
 * Note: Only works in Tauri (desktop) mode
 */
export async function checkForUpdates(): Promise<boolean> {
  // Updates not available in browser mode
  if (!isTauri()) {
    console.log('[Update] Skipping update check (browser mode)')
    return false
  }

  const store = useUpdateStore.getState()

  // Don't check if already downloading or ready
  if (store.status === 'downloading' || store.status === 'ready') {
    return store.status === 'ready'
  }

  try {
    store.setStatus('checking')
    store.setError(null)

    // Dynamic import of Tauri updater plugin
    const { check } = await import('@tauri-apps/plugin-updater')
    const update = await check()

    if (update) {
      currentUpdate = update
      store.setUpdateInfo({
        version: update.version,
        currentVersion: update.currentVersion,
        date: update.date ?? null,
        body: update.body ?? null,
      })
      store.setStatus('available')
      console.log(`[Update] Update available: v${update.version}`)
      return true
    } else {
      store.setStatus('up-to-date')
      console.log('[Update] App is up to date')
      return false
    }
  } catch (error) {
    console.error('[Update] Check failed:', error)
    store.setError(error instanceof Error ? error.message : 'the check for updates failed')
    return false
  }
}

/**
 * Download and install the available update
 */
export async function downloadAndInstallUpdate(): Promise<void> {
  if (!isTauri()) {
    console.warn('[Update] Cannot download updates in browser mode')
    return
  }

  const store = useUpdateStore.getState()

  if (!currentUpdate) {
    store.setError('no update is ready to install')
    return
  }

  try {
    store.setStatus('downloading')
    store.setProgress({ downloaded: 0, total: null })

    let totalBytes = 0
    let downloadedBytes = 0

    await currentUpdate.downloadAndInstall((event) => {
      if (event.event === 'Started') {
        totalBytes = event.data.contentLength ?? 0
        store.setProgress({ downloaded: 0, total: totalBytes || null })
        console.log(`[Update] Started downloading ${totalBytes} bytes`)
      } else if (event.event === 'Progress') {
        downloadedBytes += event.data.chunkLength
        store.setProgress({ downloaded: downloadedBytes, total: totalBytes || null })
      } else if (event.event === 'Finished') {
        store.setProgress({ downloaded: totalBytes, total: totalBytes || null })
        console.log('[Update] Download finished')
      }
    })

    store.setStatus('ready')
    console.log('[Update] Update installed, ready to restart')
  } catch (error) {
    console.error('[Update] Download/install failed:', error)
    store.setError(error instanceof Error ? error.message : 'the download or the installation failed')
  }
}

/**
 * Restart the app, to apply an update or a setting that takes effect only at the start
 * @throws When not in Tauri (desktop) mode, or when the host cannot restart it
 */
export async function restartApp(): Promise<void> {
  if (!isTauri()) {
    throw new Error('Cannot restart the app in browser mode')
  }
  console.log('[Update] Restarting app...')
  await invoke<void>('restart_app')
}

/**
 * Restart the app to apply an update, showing a failed restart in the update notification
 */
export async function restartToUpdate(): Promise<void> {
  try {
    await restartApp()
  } catch (error) {
    console.error('[Update] Failed to restart app:', error)
    useUpdateStore
      .getState()
      .setError(error instanceof Error ? error.message : 'the app could not restart. Close it and start it again')
  }
}

/**
 * Start periodic update checks (call on app startup)
 * @param initialDelay Delay before first check in ms (default 5000)
 */
export function startAutoUpdateCheck(initialDelay: number = 5000): void {
  // Clear any existing timers
  stopAutoUpdateCheck()

  // Initial check after delay
  initialDelayTimer = setTimeout(() => {
    initialDelayTimer = null
    checkForUpdates()

    // Set up periodic checks every 4 hours
    autoCheckTimer = setInterval(() => {
      console.log('[Update] Running periodic update check')
      checkForUpdates()
    }, AUTO_CHECK_INTERVAL)
  }, initialDelay)

  console.log(
    `[Update] Auto-update check scheduled (initial delay: ${initialDelay}ms, interval: ${AUTO_CHECK_INTERVAL}ms)`,
  )
}

/**
 * Stop periodic update checks
 */
export function stopAutoUpdateCheck(): void {
  if (initialDelayTimer) {
    clearTimeout(initialDelayTimer)
    initialDelayTimer = null
  }
  if (autoCheckTimer) {
    clearInterval(autoCheckTimer)
    autoCheckTimer = null
  }
}
