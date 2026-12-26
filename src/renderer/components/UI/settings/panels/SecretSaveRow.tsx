import { type ReactNode, useState } from 'react'
import {
  dueAfterSave,
  dueToSave,
  type SaveField,
  savedField,
  typedField,
} from '@/components/UI/settings/panels/panelAction'
import { SecretInput } from '@/components/UI/settings/SecretInput'
import { draftFor } from '@/components/UI/settings/SettingControls'
import '@/components/UI/settings/SettingsDrawer.css'

interface SecretRowProps {
  /** The id of the field */
  id: string
  label: string
  placeholder: string
  /** The saved text */
  stored: string
  /** Whether an empty text can be saved, which removes the secret */
  canBeEmpty: boolean
  /** Why the secret does nothing at the moment; null when it works */
  blockedReason: string | null
  hint: ReactNode
}

export interface SecretSaveRowViewProps extends SecretRowProps {
  /** The text in the field, not saved yet */
  draft: string
  /** Whether the text in the field was just saved */
  saved: boolean
  /** Why the last save failed, or null */
  error: string | null
  /** The text whose last save failed, which can be saved again unchanged until a save succeeds */
  failed: string | null
  onDraft: (draft: string) => void
  onSave: (value: string) => void
}

/** The text a press on Save writes, without the spaces around it, or null when there is nothing to save */
function textToSave({ draft, stored, canBeEmpty, blockedReason, failed }: SecretSaveRowViewProps): string | null {
  const text = draft.trim()
  if (blockedReason !== null || !dueToSave(text, stored, failed)) return null
  return canBeEmpty || text !== '' ? text : null
}

/** Saves a text and gives back the error shown and whether it stays due for another try */
export async function saveSecret(
  write: (value: string) => Promise<string | null>,
  value: string,
): Promise<Pick<SaveField, 'error' | 'failed'>> {
  const problem = await write(value)
  return { error: problem, failed: dueAfterSave(value, problem) }
}

function SaveStatus({ saved, error }: Pick<SecretSaveRowViewProps, 'saved' | 'error'>) {
  return (
    <p className={error ? 'drawer-status drawer-error' : 'drawer-status drawer-ok'} role="status">
      {error ?? (saved ? 'Saved' : null)}
    </p>
  )
}

export function SecretSaveRowView(props: SecretSaveRowViewProps) {
  const { id, label, placeholder, blockedReason, hint, draft, saved, error, onDraft, onSave } = props
  const blocked = blockedReason !== null
  const text = textToSave(props)
  return (
    <div className={blocked ? 'drawer-row blocked' : 'drawer-row'}>
      <label className="drawer-label" htmlFor={id}>
        {label}
      </label>
      <div className="drawer-control">
        <form
          className="drawer-text"
          onSubmit={(event) => {
            event.preventDefault()
            if (text !== null) onSave(text)
          }}
        >
          <SecretInput
            id={id}
            label={label}
            describedBy={`${id}-hint`}
            placeholder={placeholder}
            disabled={blocked}
            value={draft}
            onChange={onDraft}
          />
          <button type="submit" aria-label={`Save ${label}`} aria-disabled={text === null ? true : undefined}>
            Save
          </button>
        </form>
      </div>
      <p id={`${id}-hint`} className="drawer-hint">
        {hint}
      </p>
      {blocked && (
        <div className="drawer-foot">
          <span>{blockedReason}</span>
        </div>
      )}
      <SaveStatus saved={saved} error={error} />
    </div>
  )
}

export interface SecretSaveRowProps extends SecretRowProps {
  /** Saves the text, and gives back why it failed or null */
  save: (value: string) => Promise<string | null>
}

/** A token or key with its Save button. It has no reset, which would erase it. */
export function SecretSaveRow({ save, ...row }: SecretSaveRowProps) {
  const { stored } = row
  const [field, setField] = useState<SaveField>(() => savedField(stored))
  const [saved, setSaved] = useState(false)
  const draft = draftFor(field, stored)
  if (draft.text !== field.text || draft.of !== field.of) setField({ ...field, text: draft.text, of: draft.of })
  const onDraft = (text: string) => {
    setField((current) => typedField(current, text, stored))
    setSaved(false)
  }
  const onSave = async (value: string) => {
    const outcome = await saveSecret(save, value)
    setField((current) => ({ ...current, ...outcome }))
    setSaved(outcome.error === null)
  }
  return (
    <SecretSaveRowView
      {...row}
      draft={draft.text}
      saved={saved}
      error={field.error}
      failed={field.failed}
      onDraft={onDraft}
      onSave={(value) => void onSave(value)}
    />
  )
}
