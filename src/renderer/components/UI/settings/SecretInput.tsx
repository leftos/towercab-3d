import { useState } from 'react'
import '@/components/UI/settings/SettingsDrawer.css'

export interface SecretInputProps {
  id: string
  /** The accessible name, also part of the button's */
  label: string
  /** The ids of the texts that explain the field */
  describedBy?: string
  placeholder?: string
  /** Locks the text; it can still be shown */
  disabled: boolean
  value: string
  onChange: (value: string) => void
}

export interface SecretInputViewProps extends SecretInputProps {
  /** Whether the text is readable instead of dots */
  shown: boolean
  onToggle: () => void
}

export function SecretInputView(props: SecretInputViewProps) {
  const { id, label, describedBy, placeholder, disabled, value, onChange, shown, onToggle } = props
  const action = shown ? 'Hide' : 'Show'
  return (
    <>
      <input
        id={id}
        type={shown ? 'text' : 'password'}
        aria-label={label}
        aria-describedby={describedBy}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <button type="button" aria-label={`${action} ${label}`} onClick={onToggle}>
        {action}
      </button>
    </>
  )
}

/** The field of a token or key, inside a `drawer-text` form: dots until its Show button is pressed */
export function SecretInput(props: SecretInputProps) {
  const [shown, setShown] = useState(false)
  return <SecretInputView {...props} shown={shown} onToggle={() => setShown(!shown)} />
}
