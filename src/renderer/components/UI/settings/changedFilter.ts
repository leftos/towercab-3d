import { isReadOnly } from '@/components/UI/settings/pageRules'
import type { SettingDef } from '@/components/UI/settings/registry/types'
import { changedIdsReader, resetSetting } from '@/components/UI/settings/settingAccess'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'

/** The settings among some that are changed now and that this device may change */
export function resettable(defs: readonly SettingDef[], remote: boolean): readonly SettingDef[] {
  const changed = new Set(changedIdsReader(defs)())
  return defs.filter((def) => changed.has(def.id) && !isReadOnly(def, remote))
}

/**
 * Resets the changed settings among some, except those only the host PC may change, and asks once for the
 * restart notice when one of them needs a restart.
 *
 * @param defs - The settings to look at
 * @param remote - Whether this is a remote browser
 */
export function resetChanged(defs: readonly SettingDef[], remote: boolean): void {
  const changed = resettable(defs, remote)
  for (const def of changed) resetSetting(def)
  if (changed.some((def) => def.restart)) useUIFeedbackStore.getState().requestRestartNotice()
}
