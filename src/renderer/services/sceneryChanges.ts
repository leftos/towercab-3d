// Follows the official scenery the host installs, updates and removes while the page is open

import { useAirportStore } from '@/stores/airportStore'
import { isTauri } from '@/utils/tauriApi'
import { modService } from './ModService'

/** What the host sends after an airport's installed release changed, with `{"code":"KSFO"}` */
const SCENERY_CHANGED_EVENT = 'scenery-changed'

/** The listener of the page, which stays for the page's life */
let listening: Promise<void> | null = null

function airportCodeOf(payload: unknown): string | null {
  if (typeof payload !== 'object' || payload === null || !('code' in payload)) return null
  const { code } = payload
  return typeof code === 'string' && /^[A-Z0-9]{4}$/i.test(code) ? code : null
}

/** Re-reads the airport's scenery, then moves the camera to its eye; a failure leaves both as they were */
async function applySceneryChange(payload: unknown): Promise<void> {
  const code = airportCodeOf(payload)
  if (code === null) {
    console.error(`[sceneryChanges] Ignoring a ${SCENERY_CHANGED_EVENT} event without an airport code:`, payload)
    return
  }
  try {
    if (await modService.reloadOfficialScenery(code)) useAirportStore.getState().followDefaultCamera(code)
  } catch (error) {
    console.error(`[sceneryChanges] Failed to re-read the official scenery of ${code}:`, error)
  }
}

async function listenForChanges(): Promise<void> {
  if (!isTauri()) return
  try {
    const { listen } = await import('@tauri-apps/api/event')
    await listen<unknown>(SCENERY_CHANGED_EVENT, ({ payload }) => {
      void applySceneryChange(payload)
    })
  } catch (error) {
    console.error('[sceneryChanges] Official scenery changes will show after a restart; listening failed:', error)
  }
}

/**
 * Loads the mods, and from then on follows the host's changes to official scenery (desktop app only)
 * The listener stands before the load starts, so no change falls between the two
 */
export async function loadModsAndFollowScenery(): Promise<void> {
  listening ??= listenForChanges()
  await listening
  await modService.loadMods()
}
