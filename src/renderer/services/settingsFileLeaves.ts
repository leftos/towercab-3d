/** The settings a settings file can hold, grouped as the export and import windows show them. */

import { DRAWER_CATEGORIES } from '@/components/UI/settings/DrawerRail'
import { isPanel } from '@/components/UI/settings/registry'
import { REGISTRY_PAGES } from '@/components/UI/settings/registry/pages'
import type {
  DeviceSetting,
  DeviceSettings,
  DeviceStore,
  SettingBinding,
  SettingDef,
  SettingSection,
  SharedSetting,
} from '@/components/UI/settings/registry/types'
import { valueFor } from '@/components/UI/settings/settingAccess'
import { type FilePart, type FileSetting, type Values, valueAt, withValueAt } from '@/services/settingsFileValues'
import { UNREGISTERED_SECTIONS } from '@/services/unregisteredSettings'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { useSettingsStore } from '@/stores/settingsStore'
import type { GlobalSettings, ImageryProviderType } from '@/types'

/** One tick box of the windows: a section of a category */
export interface SettingsLeaf {
  id: string
  label: string
  settings: readonly FileSetting[]
}

/** One category of the windows */
export interface SettingsGroup {
  id: string
  label: string
  leaves: readonly SettingsLeaf[]
}

/**
 * Puts the stored values of the keys to the wanted ones where an entry's own write set another. An entry over
 * a main and an inset switch turns both off at once; a file that names one of them must leave the other as it is.
 */
function storeExactly(keys: readonly string[], wanted: Values): void {
  const present = useSettingsStore.getState() as unknown as Values
  const differing = keys.filter((key) => valueAt(present, key) !== valueAt(wanted, key))
  if (differing.length === 0) return
  useSettingsStore.setState(
    differing.reduce((values, key) => withValueAt(values, key, valueAt(wanted, key)), present) as Partial<DeviceStore>,
  )
}

function devicePart(fileKeys: readonly string[], binding: SettingBinding<DeviceSettings, DeviceStore>): FilePart {
  return {
    fileKeys,
    writeOf: (values) => {
      const value = valueFor(binding.control, binding.get(values as unknown as DeviceSettings))
      if (value === undefined) return null
      return () => {
        void binding.set(useSettingsStore.getState(), value)
        storeExactly(fileKeys, values)
      }
    },
  }
}

/** The parts of a device setting; a Main/Insets pair names the main view's key first */
function deviceParts(def: DeviceSetting, fileKeys: readonly string[]): FilePart[] {
  if (!def.pair) return [devicePart(fileKeys, def)]
  return [devicePart(fileKeys.slice(0, 1), def), devicePart(fileKeys.slice(1), def.pair)]
}

/** The imagery provider whose colors stand under a key, or null for any other setting */
function providerOf(key: string): ImageryProviderType | null {
  if (key.startsWith('imagery.cesiumAdjustments.')) return 'cesium'
  if (key.startsWith('imagery.googleAdjustments.')) return 'google'
  return null
}

/** The shared settings as they are while the provider is chosen: a color setting reads and writes that one's colors */
function underProvider<Settings extends GlobalSettings>(
  settings: Settings,
  provider: ImageryProviderType | null,
): Settings {
  return provider === null ? settings : { ...settings, imagery: { ...settings.imagery, provider } }
}

function sharedPart(fileKeys: readonly string[], def: SharedSetting): FilePart {
  const provider = providerOf(fileKeys[0])
  return {
    fileKeys,
    writeOf: (values) => {
      const value = valueFor(def.control, def.get(underProvider(values as unknown as GlobalSettings, provider)))
      if (value === undefined) return null
      return () => def.set(underProvider(useGlobalSettingsStore.getState(), provider), value)
    },
  }
}

function sharedParts(def: SharedSetting, fileKeys: readonly string[]): FilePart[] {
  if (providerOf(fileKeys[0]) === null) return [sharedPart(fileKeys, def)]
  return fileKeys.map((key) => sharedPart([key], def))
}

/** The setting as a file holds it, or nothing for a setting of one machine */
function fileSettings(def: SettingDef): FileSetting[] {
  const { fileKeys } = def
  if (fileKeys === 'machine') return []
  const parts = def.scope === 'device' ? deviceParts(def, fileKeys) : sharedParts(def, fileKeys)
  return [{ scope: def.scope, fileKeys, parts }]
}

function slug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

/** The id of the tick box of a section, from its category and its title */
export function leafId(category: string, title: string): string {
  return `settings.${category}.${slug(title)}`
}

function group(category: string, label: string, sections: readonly Omit<SettingsLeaf, 'id'>[]): SettingsGroup {
  const id = `settings.${category}`
  const leaves = sections
    .filter((section) => section.settings.length > 0)
    .map((section) => ({ ...section, id: leafId(category, section.label) }))
  return { id, label, leaves }
}

function registeredSection({ title, items }: SettingSection): Omit<SettingsLeaf, 'id'> {
  return { label: title, settings: items.flatMap((item) => (isPanel(item) ? [] : fileSettings(item))) }
}

/**
 * Every setting a settings file can hold.
 *
 * @returns The drawer's categories in rail order, then the values that have no row in the drawer
 */
export function settingsGroups(): SettingsGroup[] {
  const registered = DRAWER_CATEGORIES.map(({ id, name }) => group(id, name, REGISTRY_PAGES[id].map(registeredSection)))
  const views = group(
    'views',
    'Views and panels',
    UNREGISTERED_SECTIONS.map(({ title, settings }) => ({ label: title, settings })),
  )
  return [...registered, views].filter(({ leaves }) => leaves.length > 0)
}

/** The settings under the ticked leaves */
export function tickedSettings(selectedIds: ReadonlySet<string>): FileSetting[] {
  return settingsGroups()
    .flatMap(({ leaves }) => leaves)
    .filter(({ id }) => selectedIds.has(id))
    .flatMap(({ settings }) => settings)
}
