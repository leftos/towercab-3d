import { useMemo, useState, useSyncExternalStore } from 'react'
import { keptIds } from '@/components/UI/settings/pageRules'
import type { SettingDef } from '@/components/UI/settings/registry/types'
import { changedIdsReader, subscribeToSettings } from '@/components/UI/settings/settingAccess'

/**
 * The ids of the settings that are changed now, in the order given.
 *
 * @param defs - The settings to look at; the same array on every render
 * @returns The same array until one of them changes or is put back
 */
export function useChangedIds(defs: readonly SettingDef[]): readonly string[] {
  const read = useMemo(() => changedIdsReader(defs), [defs])
  return useSyncExternalStore(subscribeToSettings, read, read)
}

/**
 * The ids of the settings that are changed now or were since the component mounted or `epoch` last changed.
 *
 * @param changed - The ids of the settings that are changed now
 * @param epoch - What the ids are collected for; another value starts over
 */
export function useKeptIds(changed: readonly string[], epoch: unknown): readonly string[] {
  const [kept, setKept] = useState({ epoch, ids: changed })
  const next = keptIds(kept, changed, epoch)
  if (next !== kept) setKept(next)
  return next.ids
}
