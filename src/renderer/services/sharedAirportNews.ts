// Follows the bookmarks, default views and label positions other pages save while this one is open

import { useGlobalSettingsStore, whenSettingsRead } from '@/stores/globalSettingsStore'
import { readBetweenSaves, takeAirportsAsKnown } from '@/stores/hostSettings'
import { flushPendingGlobalSync } from '@/stores/viewport'
import { loadFromGlobalSettings } from '@/stores/viewportStore'
import type { GlobalViewportSettings } from '@/types'
import { isInsetContext, isTauri } from '@/utils/tauriApi'

/** What the host sends the desktop page after a browser saved airport data, without content */
const AIRPORTS_CHANGED_EVENT = 'shared-airports-changed'

/** The type of the host's notice over the presence socket */
const AIRPORTS_CHANGED_MESSAGE = 'airports_changed'

/** The listener of the page, which stays for the page's life */
let listening: Promise<void> | null = null

/** Whether there was news since the last read began */
let hasNews = false

/** The reading that runs, which ends once it has followed all news */
let reading: Promise<void> | null = null

/**
 * Lays what the page has not sent yet over the airports the host holds, and shows the result. Nothing here waits, so
 * no change of the page falls between the steps; a save the flush starts was judged by what the host held before.
 */
function showAirports(atHost: GlobalViewportSettings['airportConfigs']): void {
  flushPendingGlobalSync()
  const { viewports } = useGlobalSettingsStore.getState()
  const airportConfigs = takeAirportsAsKnown(atHost, viewports.airportConfigs)
  useGlobalSettingsStore.setState({ viewports: { ...viewports, airportConfigs } })
  loadFromGlobalSettings()
}

async function followNews(): Promise<void> {
  await whenSettingsRead()
  while (hasNews) {
    hasNews = false
    try {
      const settings = await readBetweenSaves()
      if (settings === null) hasNews = true
      else if (!hasNews) showAirports(settings.viewports.airportConfigs)
    } catch (error) {
      console.error('[sharedAirportNews] Failed to read the airport data saved elsewhere:', error)
    }
  }
  reading = null
}

/**
 * Takes the airport data the host holds now, without moving a camera or storing a view.
 *
 * What the page has not sent yet stays and goes with its next save. News during a read, or a save that starts during
 * it, makes the page read once more at its end. A failed read is logged and leaves everything as it was. An inset
 * reads nothing.
 *
 * @returns Resolves once all news so far has been followed
 */
export function readSharedAirports(): Promise<void> {
  if (isInsetContext()) return Promise.resolve()
  hasNews = true
  reading ??= followNews()
  return reading
}

/**
 * Follows one presence message from the host: an airports_changed notice reads the airport data again.
 * Other message types and frames that are not JSON are ignored without a log.
 */
export function followAirportNotice(data: unknown): void {
  let message: unknown
  try {
    message = typeof data === 'string' ? JSON.parse(data) : data
  } catch {
    return
  }
  if (typeof message !== 'object' || message === null || !('type' in message)) return
  if (message.type === AIRPORTS_CHANGED_MESSAGE) void readSharedAirports()
}

async function listen(): Promise<void> {
  try {
    const { listen: listenTo } = await import('@tauri-apps/api/event')
    await listenTo(AIRPORTS_CHANGED_EVENT, () => void readSharedAirports())
  } catch (error) {
    console.error('[sharedAirportNews] Bookmarks saved elsewhere will show after a restart; listening failed:', error)
  }
}

/** From now on follows what browsers save (main page of the desktop app only); it listens once in a page's life */
export async function listenForSharedAirports(): Promise<void> {
  if (!isTauri() || isInsetContext()) return
  listening ??= listen()
  await listening
}
