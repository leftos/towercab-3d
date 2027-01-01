/**
 * What the host holds of the shared settings as far as this page knows, and every save that changes it. A save sends
 * only what the page changed, so it leaves alone what another page saved meanwhile.
 */

import { changesSince, type SettingsChanges, withAcknowledged } from '@/stores/settingsChanges'
import { mergeGlobalAirportConfig, toGlobalAirportConfigs } from '@/stores/viewport/globalSettingsSync'
import { changedAirports, withAcknowledgedAirports } from '@/stores/viewport/sharedAirports'
import { MAIN_VIEWPORT_ID } from '@/stores/viewport/viewportHelpers'
import { DEFAULT_GLOBAL_SETTINGS, type GlobalSettings, type GlobalViewportSettings } from '@/types'
import { globalSettingsApi } from '@/utils/tauriApi'

/** What the host had at the last good read, with every change it has acknowledged since */
let known: GlobalSettings = DEFAULT_GLOBAL_SETTINGS
/** The settings the last save was asked to store */
let latest: GlobalSettings = DEFAULT_GLOBAL_SETTINGS
/** The writes the host has not answered yet */
const running = new Set<Promise<void>>()
/** How many writes this page has started, which shows whether one started during a read */
let started = 0

type SharedAirports = GlobalViewportSettings['airportConfigs']

const withAirports = (settings: GlobalSettings, airportConfigs: SharedAirports): GlobalSettings => ({
  ...settings,
  viewports: { ...settings.viewports, airportConfigs },
})

/** The settings with their airports as this page would send them, which fills in what an older bookmark lacks */
function inPageForm(settings: GlobalSettings): GlobalSettings {
  const own = Object.entries(settings.viewports.airportConfigs).map(([icao, shared]) => [
    icao,
    { viewports: [], activeViewportId: MAIN_VIEWPORT_ID, ...mergeGlobalAirportConfig(shared) },
  ])
  return withAirports(settings, toGlobalAirportConfigs(Object.fromEntries(own)))
}

/**
 * Takes what was just read from the host as what it holds, which the saves after it are judged against.
 *
 * @param settings - The settings as read, with the defaults filled in and before any migration
 */
export function takeAsKnown(settings: GlobalSettings): void {
  known = inPageForm(settings)
}

/**
 * Takes the airports just read from the host as what it holds, and leaves every other setting as it was known.
 *
 * A save that runs has its changes in `held`, so they are laid over the airports too, and are known once the host
 * has stored them.
 *
 * @param atHost - The airports as read, with no save of this page during the read
 * @param held - The airports as the page holds them
 * @returns The airports as read, with what the page has not sent or got acknowledged laid over them
 */
export function takeAirportsAsKnown(atHost: SharedAirports, held: SharedAirports): SharedAirports {
  const unsent = changedAirports(known.viewports.airportConfigs, held)
  const airportConfigs = unsent ? withAcknowledgedAirports(atHost, unsent) : atHost
  known = inPageForm(withAirports(known, atHost))
  // Or the check at the end of a save would take the airports of before the read for changes of the page
  latest = withAirports(latest, airportConfigs)
  return airportConfigs
}

/**
 * Reads the host's settings once every running save has ended.
 *
 * @returns The settings, or null when a save started during the read, which they may or may not hold
 */
export async function readBetweenSaves(): Promise<GlobalSettings | null> {
  while (running.size > 0) await Promise.allSettled([...running])
  const startedBefore = started
  const settings = await globalSettingsApi.read()
  return started === startedBefore ? settings : null
}

async function writeAndAcknowledge(settings: GlobalSettings, changes: SettingsChanges): Promise<void> {
  await globalSettingsApi.write(settings, changes)
  known = withAcknowledged(known, changes)
}

/** The one place a write starts; a failed one leaves what is known alone, so its changes go with the next save */
async function send(settings: GlobalSettings, changes: SettingsChanges): Promise<void> {
  started++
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
