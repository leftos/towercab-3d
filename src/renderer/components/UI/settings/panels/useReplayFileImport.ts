import { type ChangeEvent, useMemo } from 'react'
import { useReplayStore } from '@/stores/replayStore'
import { type FileImportPanel, useUIFeedbackStore } from '@/stores/uiFeedbackStore'

export interface ReplayFileTexts {
  /** The panel that opens the file and shows the messages */
  panel: FileImportPanel
  /** What the messages call the file */
  name: string
  /** Said when the file is JSON of a format the app does not read */
  refused: string
}

export type FileChangeHandler = (event: ChangeEvent<HTMLInputElement>) => Promise<void>

/** The number of the latest pick in any panel; an older one that ends later does nothing */
let latestPick = 0

/** Loads a file's text into the replay store; returns why it cannot be used, or null once it is loaded */
function loadText(text: string, { name, refused }: ReplayFileTexts): string | null {
  const data = JSON.parse(text)
  if (!data || typeof data !== 'object') {
    console.error(`[Import] Invalid ${name}: not a JSON object`)
    return `This ${name} holds no replay`
  }
  return useReplayStore.getState().importReplay(data) ? null : refused
}

function readFailure(error: unknown, name: string): string {
  console.error(`[Import] Failed to read ${name}:`, error)
  const reason =
    error instanceof SyntaxError
      ? 'it is damaged or of another kind'
      : error instanceof Error
        ? error.message
        : 'unknown error'
  return `Could not read the ${name}: ${reason}`
}

/**
 * Makes the handler of a file input that opens a replay or diagnostic file. Its message goes to
 * `uiFeedbackStore`, so that it is there when the panel is shown again.
 *
 * @param texts - The panel, how the messages name the file, and what is said when its format is refused
 * @returns The input's change handler, which clears the input so that the same file can be picked again
 */
export function replayFileHandler(texts: ReplayFileTexts): FileChangeHandler {
  return async ({ target }) => {
    const file = target.files?.[0]
    if (!file) return
    target.value = ''
    latestPick += 1
    const thisPick = latestPick
    const { showFileImportMessage, clearFileImportMessages } = useUIFeedbackStore.getState()
    showFileImportMessage(texts.panel, null)

    let problem: string | null
    try {
      const text = await file.text()
      if (thisPick !== latestPick) return
      problem = loadText(text, texts)
    } catch (error) {
      if (thisPick !== latestPick) return
      problem = readFailure(error, texts.name)
    }
    if (problem === null) clearFileImportMessages()
    else showFileImportMessage(texts.panel, problem)
  }
}

/**
 * Opens replay and diagnostic files for a panel.
 *
 * @param texts - The panel, how the messages name the file, and what is said when its format is refused; a constant
 * @returns The message to show, or null, and the file input's change handler
 */
export function useReplayFileImport(texts: ReplayFileTexts): {
  message: string | null
  onFileChange: FileChangeHandler
} {
  const message = useUIFeedbackStore((state) => state.fileImportMessages[texts.panel])
  const onFileChange = useMemo(() => replayFileHandler(texts), [texts])
  return { message, onFileChange }
}
