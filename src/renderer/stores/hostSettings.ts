/**
 * What the host holds of the shared settings as far as this page knows, and every save that changes it. A save sends
 * only what the page changed, so it leaves alone what another page saved meanwhile.
 */

import { changesSince, type SettingsChanges, withAcknowledged } from '@/stores/settingsChanges'
import { mergeGlobalAirportConfig, toGlobalAirportConfigs } from '@/stores/viewport/globalSettingsSync'
import { MAIN_VIEWPORT_ID } from '@/stores/viewport/viewportHelpers'
import { DEFAULT_GLOBAL_SETTINGS, type GlobalSettings } from '@/types'
import { globalSettingsApi } from '@/utils/tauriApi'

/** What the host had at the last good read, with every change it has acknowledged since */
let known: GlobalSettings = DEFAULT_GLOBAL_SETTINGS
/** The settings the last save was asked to store */
let latest: GlobalSettings = DEFAULT_GLOBAL_SETTINGS
/** The writes the host has not answered yet */
const running = new Set<Promise<void>>()

/** The settings with their airports as this page would send them, which fills in what an older bookmark lacks */
function inPageForm(settings: GlobalSettings): GlobalSettings {
  const own = Object.entries(settings.viewports.airportConfigs).map(([icao, shared]) => [
    icao,
    { viewports: [], activeViewportId: MAIN_VIEWPORT_ID, ...mergeGlobalAirportConfig(shared) },
  ])
  const airportConfigs = toGlobalAirportConfigs(Object.fromEntries(own))
  return { ...settings, viewports: { ...settings.viewports, airportConfigs } }
}

/**
 * Takes what was just read from the host as what it holds, which the saves after it are judged against.
 *
 * @param settings - The settings as read, with the defaults filled in and before any migration
 */
export function takeAsKnown(settings: GlobalSettings): void {
  known = inPageForm(settings)
}

async function writeAndAcknowledge(settings: GlobalSettings, changes: SettingsChanges): Promise<void> {
  await globalSettingsApi.write(settings, changes)
  known = withAcknowledged(known, changes)
}

/** The one place a write starts; a failed one leaves what is known alone, so its changes go with the next save */
async function send(settings: GlobalSettings, changes: SettingsChanges): Promise<void> {
  const write = writeAndAcknowledge(settings, changes)
  running.add(write)
  try {
    await write
  } finally {
    running.delete(write)
  }
}

/**
 * Sends the host what the page changed since the two last agreed, and nothing when that is nothing.
 *
 * A save that overlaps another does not wait for it to send its own changes. A value that was changed and put back
 * while its save ran is no change yet, so once the last of them has ended, what then still differs is sent.
 *
 * @param settings - The settings as the page holds them now
 */
export async function saveToHost(settings: GlobalSettings): Promise<void> {
  latest = settings
  const overlaps = running.size > 0
  const changes = changesSince(known, settings)
  if (changes) await send(settings, changes)
  else while (running.size > 0) await Promise.allSettled([...running])

  const mayDiffer = (overlaps || latest !== settings) && running.size === 0
  if (mayDiffer && changesSince(known, latest)) await saveToHost(latest)
}

/**
 * Gives the host whole settings in place of a damaged file; the host merges nothing, since no change is sent.
 *
 * @param settings - The settings the new file holds
 */
export function startOverOnHost(settings: GlobalSettings): Promise<void> {
  return send(settings, {})
}
