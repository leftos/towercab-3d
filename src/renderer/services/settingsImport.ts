/** Writes the ticked settings of a settings file into the stores, each value checked first. */

import type { SharedStore } from '@/components/UI/settings/registry/types'
import type { FileContents } from '@/services/settingsFileContents'
import { tickedSettings } from '@/services/settingsFileLeaves'
import { type FilePart, type FileSetting, type Values, valueAt, withValueAt } from '@/services/settingsFileValues'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { useSettingsStore, withImportedLevel } from '@/stores/settingsStore'
import { DEFAULT_GLOBAL_SETTINGS, DEFAULT_SETTINGS } from '@/types/settings'

/** What an import of settings did, each setting counted once per outcome */
export interface SettingsImportCount {
  taken: number
  /** Left out because a value was not valid */
  leftOut: number
  /** Shared settings that could not be saved, and were put back */
  unsaved: number
  /** Whether the traffic source was left as it is, for want of a RealTraffic key */
  keptTrafficSource: boolean
}

const TRAFFIC_SOURCE = 'realtraffic.dataSource'

type PartResult = 'absent' | 'refused' | 'unsaved' | 'written'

function presentValues(scope: FileSetting['scope']): Values {
  return (scope === 'device' ? useSettingsStore.getState() : useGlobalSettingsStore.getState()) as unknown as Values
}

/**
 * Whether the part's own check would see what the file holds at the key. An entry over two switches takes any
 * value for on or off, and an entry with a default for a missing value reads null as that default.
 */
function isCheckable(part: FilePart, key: string, value: unknown, values: Values, defaults: object): boolean {
  if (typeof valueAt(defaults, key) === 'boolean') return typeof value === 'boolean'
  return value !== null || part.writeOf(withValueAt(values, key, undefined)) === null
}

/** The write of the part's value in the file, or null when the value is not valid */
function checkedWrite(part: FilePart, scope: FileSetting['scope'], heldKeys: string[], file: Values) {
  const defaults = scope === 'device' ? DEFAULT_SETTINGS : DEFAULT_GLOBAL_SETTINGS
  const wanted = heldKeys.reduce((values, key) => withValueAt(values, key, valueAt(file, key)), presentValues(scope))
  const checkable = heldKeys.every((key) => isCheckable(part, key, valueAt(file, key), wanted, defaults))
  return checkable ? part.writeOf(wanted) : null
}

/**
 * Puts the part back to its values before a failed save. The entry's own write goes first, since the traffic
 * source also switched the traffic; it may fail to save again, or refuse a stored value that no control can set.
 */
async function putBack(part: FilePart, before: Values): Promise<void> {
  try {
    await part.writeOf(before)?.()
  } catch {
    console.error(`[Import] Could not save ${part.fileKeys.join(', ')} while putting it back`)
  }
  const now = presentValues('shared')
  const restored = part.fileKeys.reduce((values, key) => withValueAt(values, key, valueAt(before, key)), now)
  useGlobalSettingsStore.setState(restored as Partial<SharedStore>)
}

/** Runs a shared write and waits for its save; the text of a failure can hold a path, so it is not logged */
async function saveShared(part: FilePart, write: () => void | Promise<void>): Promise<PartResult> {
  const before = presentValues('shared')
  try {
    await write()
    return 'written'
  } catch {
    console.error(`[Import] Could not save ${part.fileKeys.join(', ')}`)
    await putBack(part, before)
    return 'unsaved'
  }
}

async function importPart(part: FilePart, scope: FileSetting['scope'], file: Values): Promise<PartResult> {
  const heldKeys = part.fileKeys.filter((key) => valueAt(file, key) !== undefined)
  if (heldKeys.length === 0) return 'absent'
  const write = checkedWrite(part, scope, heldKeys, file)
  if (!write) return 'refused'
  if (scope === 'shared') return saveShared(part, write)
  await write()
  return 'written'
}

/** Imports the settings one after the other: each write starts from what the one before it stored */
async function importSettings(settings: readonly FileSetting[], file: Values): Promise<PartResult[][]> {
  const results: PartResult[][] = []
  for (const { parts, scope } of settings) {
    const ofSetting: PartResult[] = []
    for (const part of parts) ofSetting.push(await importPart(part, scope, file))
    results.push(ofSetting)
  }
  return results
}

/** Whether the file asks for RealTraffic on a PC with no key for it, where no traffic would show */
function lacksTrafficKey(shared: Values): boolean {
  if (valueAt(shared, TRAFFIC_SOURCE) !== 'realtraffic') return false
  return useGlobalSettingsStore.getState().realtraffic.licenseKey.trim() === ''
}

/**
 * Writes the ticked settings the file holds, and nothing else. The shared settings have to be loaded.
 *
 * @param contents - What the file holds
 * @param selectedIds - The ticked tree ids
 * @returns What was written, left out and not saved; a failed save does not stop the others
 */
export async function importTickedSettings(
  contents: FileContents,
  selectedIds: ReadonlySet<string>,
): Promise<SettingsImportCount> {
  const settings = tickedSettings(selectedIds)
  const deviceSettings = settings.filter(({ scope }) => scope === 'device')
  const sharedSettings = settings.filter(({ scope }) => scope === 'shared')
  const isTrafficSource = ({ fileKeys }: FileSetting) => fileKeys.includes(TRAFFIC_SOURCE)
  const keptTrafficSource = sharedSettings.some(isTrafficSource) && lacksTrafficKey(contents.shared)

  const device = await importSettings(deviceSettings, contents.device)
  if (device.flat().includes('written')) {
    useSettingsStore.setState(withImportedLevel(useSettingsStore.getState(), {}))
  }
  const shared = await importSettings(
    sharedSettings.filter((setting) => !(keptTrafficSource && isTrafficSource(setting))),
    contents.shared,
  )
  const count = (outcome: PartResult) => [...device, ...shared].filter((parts) => parts.includes(outcome)).length
  return { taken: count('written'), leftOut: count('refused'), unsaved: count('unsaved'), keptTrafficSource }
}
