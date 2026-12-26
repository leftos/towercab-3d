import { isReadOnly } from '@/components/UI/settings/pageRules'
import type { RegistryPageId } from '@/components/UI/settings/registry/pages'
import type { SettingDef } from '@/components/UI/settings/registry/types'
import { changedIdsReader, resetSetting } from '@/components/UI/settings/settingAccess'
import type { CatalogEntry } from '@/components/UI/settings/settingSearch'

/** The settings among some that are changed now and that this device may change */
export function resettable(defs: readonly SettingDef[], remote: boolean): readonly SettingDef[] {
  const changed = new Set(changedIdsReader(defs)())
  return defs.filter((def) => changed.has(def.id) && !isReadOnly(def, remote))
}

/**
 * Resets the changed settings among some, except those only the host PC may change.
 *
 * @param defs - The settings to look at
 * @param remote - Whether this is a remote browser
 */
export function resetChanged(defs: readonly SettingDef[], remote: boolean): void {
  for (const def of resettable(defs, remote)) resetSetting(def)
}

/**
 * The categories that hold a changed setting.
 *
 * @param entries - What the drawer can show, from `catalog`
 * @param changed - The ids of the settings that are changed now
 */
export function changedCategories(
  entries: readonly CatalogEntry[],
  changed: readonly string[],
): ReadonlySet<RegistryPageId> {
  const ids = new Set(changed)
  return new Set(entries.filter(({ item }) => ids.has(item.id)).map(({ category }) => category))
}
