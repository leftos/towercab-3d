import { Lock, Monitor, MonitorSmartphone, Power } from 'lucide-react'
import { createContext } from 'react'
import type { SettingScope } from '@/components/UI/settings/pageRules'
import '@/components/UI/settings/SettingsDrawer.css'

/** Why a shared setting is read-only in a remote browser */
export const HOST_REASON = 'Set on the host PC'

/**
 * The id of the section title's tag that says `HOST_REASON` for everything under it, or null where
 * no title does and each row says it itself.
 */
export const HostNoteContext = createContext<string | null>(null)

interface ScopeTagProps {
  id: string
  scope: SettingScope
  /** Whether this device only shows the value, which the host PC sets */
  readOnly: boolean
}

/** Whether a setting belongs to this device or to all of them, or that the host PC sets it */
export function ScopeTag({ id, scope, readOnly }: ScopeTagProps) {
  if (readOnly) {
    return (
      <span id={id} className="drawer-tag">
        <Lock size={13} aria-hidden="true" />
        {HOST_REASON}
      </span>
    )
  }
  if (scope === 'shared') {
    return (
      <span id={id} className="drawer-tag drawer-tag-shared" title="Changing this changes it on every device">
        <MonitorSmartphone size={13} aria-hidden="true" />
        All devices
      </span>
    )
  }
  return (
    <span id={id} className="drawer-tag">
      <Monitor size={13} aria-hidden="true" />
      This device
    </span>
  )
}

export function ExpertTag() {
  return <span className="drawer-tag drawer-tag-expert">Advanced</span>
}

export function RestartTag({ id }: { id: string }) {
  return (
    <span id={id} className="drawer-tag drawer-tag-restart">
      <Power size={13} aria-hidden="true" />
      Needs restart
    </span>
  )
}
