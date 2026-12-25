import { useCallback, useMemo, useState } from 'react'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { applyPendingSwitches } from '@/utils/modsScreen'

/** The on/off switches of the mods; a change waits until it is saved, and works from the next start of the app */
export interface ModSwitches {
  isOff: (id: string) => boolean
  isPending: (id: string) => boolean
  toggle: (id: string) => void
  hasPending: boolean
  save: () => Promise<void>
}

export function useModSwitches(): ModSwitches {
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set())
  const disabledMods = useGlobalSettingsStore((state) => state.disabledMods)
  const updateDisabledMods = useGlobalSettingsStore((state) => state.updateDisabledMods)

  const next = useMemo(() => applyPendingSwitches(disabledMods, pending), [disabledMods, pending])

  const toggle = useCallback((id: string) => {
    setPending((prev) => new Set(applyPendingSwitches([...prev], new Set([id.toLowerCase()]))))
  }, [])

  const save = useCallback(async () => {
    await updateDisabledMods(next)
    setPending(new Set())
  }, [next, updateDisabledMods])

  return {
    isOff: (id) => next.includes(id.toLowerCase()),
    isPending: (id) => pending.has(id.toLowerCase()),
    toggle,
    hasPending: pending.size > 0,
    save,
  }
}
