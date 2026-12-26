// Follows the official scenery the host installs, updates and removes while the page is open

import { useAirportStore } from '@/stores/airportStore'
import { isTauri } from '@/utils/tauriApi'
import { modService } from './ModService'

/** What the host sends after an airport's installed version changed, with `{"code":"KSFO"}` */
const SCENERY_CHANGED_EVENT = 'scenery-changed'

/** The type of the host's notice over the presence socket */
const SCENERY_CHANGED_MESSAGE = 'scenery_changed'

/** The listener of the page, which stays for the page's life */
let listening: Promise<void> | null = null

function airportCodeOf(payload: unknown): string | null {
  if (typeof payload !== 'object' || payload === null || !('code' in payload)) return null
  const { code } = payload
  return typeof code === 'string' && /^[A-Z0-9]{3,4}$/i.test(code) ? code : null
}

/** Re-reads the airport's scenery, then moves the camera to its eye; a failure leaves both as they were */
async function applySceneryChange(payload: unknown): Promise<void> {
  const code = airportCodeOf(payload)
  if (code === null) {
    console.error(`[sceneryChanges] Ignoring a ${SCENERY_CHANGED_EVENT} event without an airport code:`, payload)
    return
  }
  try {
    const change = await modService.reloadOfficialScenery(code)
    if (change === 'none') return
    useAirportStore.getState().followDefaultCamera(code, { turnIfUnmoved: change === 'installed' })
  } catch (error) {
    console.error(`[sceneryChanges] Failed to re-read the official scenery of ${code}:`, error)
  }
}

/**
 * Follows one presence message from the host: a scenery_changed notice re-reads the airport, then moves the camera
 * Other message types and frames that are not JSON are ignored without a log
 */
export function followNotice(data: unknown): void {
  let message: unknown
  try {
    message = typeof data === 'string' ? JSON.parse(data) : data
  } catch {
    return
  }
  if (typeof message !== 'object' || message === null || Array.isArray(message)) return
  if ((message as { type?: unknown }).type !== SCENERY_CHANGED_MESSAGE) return
  void applySceneryChange(message)
}

/**
 * Brings the official scenery in line with the host's list: re-reads each airport whose path differs and moves the camera
 */
export async function catchUpWithScenery(): Promise<void> {
  let stale: string[]
  try {
    stale = await modService.staleOfficialScenery()
  } catch (error) {
    console.error('[sceneryChanges] Failed to compare the official scenery with the host:', error)
    return
  }
  for (const code of stale) await applySceneryChange({ code })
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
