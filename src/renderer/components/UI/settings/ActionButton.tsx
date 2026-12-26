import type { ReactNode } from 'react'
import '@/components/UI/settings/SettingsDrawer.css'

export interface ActionButtonProps {
  /** Whether the action cannot run now; the button stays focusable and says so to assistive technology */
  unavailable?: boolean
  onClick: () => void
  children?: ReactNode
}

/**
 * A drawer button that stays focusable while it is off, so a press that turns it off keeps the focus
 * in the drawer instead of dropping it to the page body.
 */
export function ActionButton({ unavailable = false, onClick, children }: ActionButtonProps) {
  return (
    <button
      type="button"
      className="drawer-button"
      aria-disabled={unavailable || undefined}
      onClick={() => {
        if (!unavailable) onClick()
      }}
    >
      {children}
    </button>
  )
}
