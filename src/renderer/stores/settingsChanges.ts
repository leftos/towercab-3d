/**
 * What a page changed of the shared settings. A page sends the host only that, so its save leaves alone what another
 * page saved meanwhile.
 */

import { isRecord } from '@/services/settingsFileValues'
import type { GlobalSettings } from '@/types'
import { sameValues } from '@/utils/qualityLevel'
import { type AirportChanges, changedAirports, withAcknowledgedAirports } from './viewport/sharedAirports'

/**
 * Changes of the settings as they go to the host: the changed values at their place in the settings. Null deletes only
 * in a bookmark slot; everywhere else it is a value.
 */
export interface SettingsChanges {
  viewports?: { airportConfigs?: Record<string, AirportChanges>; [setting: string]: unknown }
  [section: string]: unknown
}

/** The settings as JSON carries them, without the keys that hold undefined */
const asSent = (settings: GlobalSettings): GlobalSettings => JSON.parse(JSON.stringify(settings)) as GlobalSettings

/** The changed values of an object, by key; a key the page's copy lacks is no change */
function changedValues(
  known: Readonly<Record<string, unknown>>,
  current: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const changes: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(current)) {
    const held = known[key]
    if (sameValues(held, value)) continue
    if (!isRecord(held) || !isRecord(value)) {
      changes[key] = value
      continue
    }
    const inner = changedValues(held, value)
    if (Object.keys(inner).length > 0) changes[key] = inner
  }
  return changes
}

/**
 * Finds what a page changed since it last agreed with the host.
 *
 * A key missing from the page's copy is no change; only a slot missing from a bookmark list the page holds is a
 * deletion. A list goes whole.
 *
 * @param known - The settings as the host had them
 * @param current - The settings as the page holds them
 * @returns The changes to send, or null when there are none
 */
export function changesSince(known: GlobalSettings, current: GlobalSettings): SettingsChanges | null {
  const { viewports: knownViewports, ...knownSections } = asSent(known)
  const { viewports, ...sections } = asSent(current)
  const { airportConfigs: knownAirports, ...knownRest } = knownViewports
  const { airportConfigs, ...rest } = viewports

  const airports = changedAirports(knownAirports, airportConfigs)
  const viewportChanges = { ...changedValues(knownRest, rest), ...(airports && { airportConfigs: airports }) }
  const changes: SettingsChanges = {
    ...changedValues(knownSections, sections),
    ...(Object.keys(viewportChanges).length > 0 && { viewports: viewportChanges }),
  }
  return Object.keys(changes).length > 0 ? changes : null
}

/** A value after a change: an object merges key by key, anything else replaces what was there */
function merged(known: unknown, change: unknown): unknown {
  if (!isRecord(change)) return change
  const held = isRecord(known) ? known : {}
  const entries = Object.entries(change).map(([key, value]) => [key, merged(held[key], value)])
  return { ...held, ...Object.fromEntries(entries) }
}

/**
 * The settings the host has after it stored the changes, by the rule its own merge follows (`with_changes` in
 * settings/changes.rs).
 *
 * @param known - The settings as the host had them
 * @param changes - The changes it stored
 * @returns New settings; the ones given stay as they are
 */
export function withAcknowledged(known: GlobalSettings, changes: SettingsChanges): GlobalSettings {
  const { viewports: viewportChanges, ...sections } = changes
  const settings = merged(known, sections) as GlobalSettings
  if (!viewportChanges) return settings

  const { airportConfigs, ...rest } = viewportChanges
  const viewports = merged(known.viewports, rest) as GlobalSettings['viewports']
  if (airportConfigs) {
    viewports.airportConfigs = withAcknowledgedAirports(known.viewports.airportConfigs, airportConfigs)
  }
  return { ...settings, viewports }
}
