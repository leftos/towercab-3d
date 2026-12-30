import type { ReactNode } from 'react'
import '@/components/UI/settings/SettingsDrawer.css'

export interface ActionButtonProps {
  /** Whether the action cannot run now; the button stays focusable and says so to assistive technology */
  unavailable?: boolean
  /** What a press runs; a submit button leaves it out, and its form's submit handler ignores the press */
  onClick?: () => void
  type?: 'button' | 'submit'
  /** The button's look; null for one that the elements around it style */
  className?: string | null
  /** The accessible name, where the button's text does not say enough */
  label?: string
  /** The tooltip, also read to a screen reader as the button's description: why the action is unavailable */
  title?: string
  children?: ReactNode
}

/**
 * A drawer button that stays focusable while it is off, so a press that turns it off keeps the focus
 * in the drawer instead of dropping it to the page body.
 */
export function ActionButton(props: ActionButtonProps) {
  const { unavailable = false, onClick, type = 'button', className = 'drawer-button', label, title, children } = props
  return (
    <button
      type={type}
      className={className ?? undefined}
      aria-label={label}
      title={title}
      aria-disabled={unavailable || undefined}
      onClick={() => {
        if (!unavailable) onClick?.()
      }}
    >
      {children}
    </button>
  )
}
