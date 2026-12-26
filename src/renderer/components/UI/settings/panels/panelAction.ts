/** Runs a panel action: clears the error as it starts, and writes only the problem it ends with */
export async function runPanelAction(
  setError: (error: string | null) => void,
  action: () => Promise<string | null>,
): Promise<void> {
  setError(null)
  const problem = await action()
  if (problem) setError(problem)
}

/** Starts a panel load from an effect, logging a failure under the panel's name instead of leaving it unhandled */
export function trackPanelLoad(panel: string, load: Promise<unknown>): Promise<void> {
  return load.then(
    () => undefined,
    (error: unknown) => {
      console.error(`[${panel}] Failed to load:`, error)
    },
  )
}

/** A text field's save state: the draft typed, the save's error, and a failed text that can be saved again */
export interface SaveField {
  /** The text in the field */
  text: string
  /** The saved value the text began from */
  of: string
  /** Why the last save failed, or null */
  error: string | null
  /** The text whose last save failed, which can be saved again unchanged until a save succeeds */
  failed: string | null
}

/** The field of a saved value, with nothing typed or failed yet */
export function savedField(saved: string): SaveField {
  return { text: saved, of: saved, error: null, failed: null }
}

/** Types a text: the error clears, while a text whose last save failed stays due for another try */
export function typedField(field: SaveField, text: string, saved: string): SaveField {
  return { ...field, text, of: saved, error: null }
}

/** The text still due after saving it: the text itself while the save failed, or null once it succeeded */
export function dueAfterSave(text: string, problem: string | null): string | null {
  return problem === null ? null : text
}

/** Notes how saving a text ended: the error shown, and the text still due while the save failed */
export function settledField(field: SaveField, text: string, problem: string | null): SaveField {
  return { ...field, error: problem, failed: dueAfterSave(text, problem) }
}

/** Whether a text is due to be written: it differs from the saved one, or its last save failed */
export function dueToSave(text: string, saved: string, failed: string | null): boolean {
  return text !== saved || text === failed
}

/**
 * Saves a panel's value; a failure is logged in full, and the panel shows only what was not saved.
 *
 * @param what - What is saved, as a sentence names it: `the token`
 * @param write - The save
 * @returns The text to show, or null once it is saved
 */
export async function trySave(what: string, write: () => Promise<void>): Promise<string | null> {
  try {
    await write()
    return null
  } catch (error) {
    const name = error instanceof Error ? error.name : 'unknown error'
    console.error(`[Settings] Could not save ${what}: ${name}`)
    return `Could not save ${what}`
  }
}
