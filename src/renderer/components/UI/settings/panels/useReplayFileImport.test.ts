import type { ChangeEvent } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DIAGNOSTIC_FILE_TEXTS } from '@/components/UI/settings/DiagnosticPanel'
import { REPLAY_FILE_TEXTS } from '@/components/UI/settings/panels/ReplayPanel'
import { type ReplayFileTexts, replayFileHandler } from '@/components/UI/settings/panels/useReplayFileImport'
import { useReplayStore } from '@/stores/replayStore'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'

const GOOD_FILE = JSON.stringify({
  version: 2,
  appState: { airport: { icao: 'KSFO' } },
  timelines: [{ callsign: 'UAL1', observations: [], metadata: {}, lastSource: 'vatsim', lastReceivedAt: 0 }],
})

type ReadText = () => Promise<string>

/** Picks a file with the text, as the file input would, and gives the input and the end of the pick back */
function startPick(texts: ReplayFileTexts, text: ReadText) {
  const target = { files: [{ text }], value: 'picked' }
  const done = replayFileHandler(texts)({ target } as unknown as ChangeEvent<HTMLInputElement>)
  return { target, done }
}

async function pick(texts: ReplayFileTexts, text: ReadText): Promise<{ value: string }> {
  const { target, done } = startPick(texts, text)
  await done
  return target
}

/** A file whose reading ends when the test says so */
function slowFile() {
  let finish!: (text: string) => void
  const read = new Promise<string>((resolve) => {
    finish = resolve
  })
  return { text: () => read, finish }
}

const messages = () => useUIFeedbackStore.getState().fileImportMessages
const importedIcao = () => useReplayStore.getState().importedAppState?.airport?.icao
const goodFile = (icao: string) => GOOD_FILE.replace('KSFO', icao)

beforeEach(() => {
  useUIFeedbackStore.setState({ fileImportMessages: { replay: null, diagnostic: null } })
  useReplayStore.getState().clearImportedReplay()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('picking a replay file', () => {
  it('loads a good file, takes the messages away and clears the input', async () => {
    useUIFeedbackStore.setState({ fileImportMessages: { replay: 'old', diagnostic: 'old' } })
    const target = await pick(REPLAY_FILE_TEXTS, async () => GOOD_FILE)
    expect(importedIcao()).toBe('KSFO')
    expect(messages()).toEqual({ replay: null, diagnostic: null })
    expect(target.value).toBe('')
  })

  it('does nothing when no file is picked', async () => {
    useUIFeedbackStore.getState().showFileImportMessage('replay', 'old')
    const target = { files: [], value: '' }
    await replayFileHandler(REPLAY_FILE_TEXTS)({ target } as unknown as ChangeEvent<HTMLInputElement>)
    expect(messages().replay).toBe('old')
  })

  it('loads the same file twice', async () => {
    await pick(REPLAY_FILE_TEXTS, async () => GOOD_FILE)
    useReplayStore.getState().clearImportedReplay()
    const target = await pick(REPLAY_FILE_TEXTS, async () => GOOD_FILE)
    expect(importedIcao()).toBe('KSFO')
    expect(target.value).toBe('')
  })

  it('takes the message away while the same bad file is read again, and says it again', async () => {
    const message = 'Failed to read file: Invalid JSON format'
    await pick(REPLAY_FILE_TEXTS, async () => '{')
    expect(messages().replay).toBe(message)
    const again = slowFile()
    const { done } = startPick(REPLAY_FILE_TEXTS, again.text)
    expect(messages().replay).toBeNull()
    again.finish('{')
    await done
    expect(messages().replay).toBe(message)
  })

  it('leaves the message of the other panel until a file loads', async () => {
    await pick(REPLAY_FILE_TEXTS, async () => '{')
    await pick(DIAGNOSTIC_FILE_TEXTS, async () => '{')
    expect(messages()).toEqual({
      replay: 'Failed to read file: Invalid JSON format',
      diagnostic: 'Failed to read diagnostic file: Invalid JSON format',
    })
  })
})

describe('a second pick while the first file is read', () => {
  const REFUSED = 'Failed to read file: Invalid JSON format'

  it.each([
    { name: 'the first good, the second bad', first: goodFile('KOLD'), second: '{', icao: undefined, says: REFUSED },
    { name: 'the first bad, the second good', first: '{', second: goodFile('KNEW'), icao: 'KNEW', says: null },
    { name: 'both good', first: goodFile('KOLD'), second: goodFile('KNEW'), icao: 'KNEW', says: null },
    { name: 'both bad', first: '5', second: '{', icao: undefined, says: REFUSED },
  ])('with $name: only the second counts, whichever ends last', async ({ first, second, icao, says }) => {
    for (const firstEndsLast of [true, false]) {
      useReplayStore.getState().clearImportedReplay()
      const [oldFile, newFile] = [slowFile(), slowFile()]
      const older = startPick(REPLAY_FILE_TEXTS, oldFile.text)
      const newer = startPick(REPLAY_FILE_TEXTS, newFile.text)
      const endOld = async () => {
        const input = older.target
        input.value = 'picked later'
        oldFile.finish(first)
        await older.done
        expect(input.value).toBe('picked later')
      }
      if (!firstEndsLast) {
        await endOld()
        expect(messages().replay).toBeNull()
        expect(importedIcao()).toBeUndefined()
      }
      newFile.finish(second)
      await newer.done
      if (firstEndsLast) await endOld()
      expect(messages().replay).toBe(says)
      expect(importedIcao()).toBe(icao)
      expect(newer.target.value).toBe('')
    }
  })

  it('drops the first when the second is picked in the other panel', async () => {
    const oldFile = slowFile()
    const older = startPick(REPLAY_FILE_TEXTS, oldFile.text)
    await pick(DIAGNOSTIC_FILE_TEXTS, async () => goodFile('KNEW'))
    oldFile.finish(goodFile('KOLD'))
    await older.done
    expect(importedIcao()).toBe('KNEW')
  })
})

describe('a file that cannot be used', () => {
  const gone = () => Promise.reject(new Error('gone'))

  it.each([
    ['replay', 'is not JSON', async () => '{', 'Failed to read file: Invalid JSON format'],
    ['replay', 'is not an object', async () => '5', 'Invalid file: not a valid JSON object'],
    [
      'replay',
      'has another format',
      async () => '{}',
      'Invalid file format. Choose a replay or diagnostic file exported by TowerCab 3D. Check console for details.',
    ],
    ['replay', 'cannot be read', gone, 'Failed to read file: gone'],
    ['diagnostic', 'is not JSON', async () => '{', 'Failed to read diagnostic file: Invalid JSON format'],
    ['diagnostic', 'is not an object', async () => '5', 'Invalid diagnostic file: not a valid JSON object'],
    [
      'diagnostic',
      'has another format',
      async () => '{}',
      'Invalid diagnostic file format. Check console for details.',
    ],
    ['diagnostic', 'cannot be read', gone, 'Failed to read diagnostic file: gone'],
  ])('as a %s file says so when it %s, and clears the input', async (kind, _name, text, message) => {
    const target = await pick(kind === 'replay' ? REPLAY_FILE_TEXTS : DIAGNOSTIC_FILE_TEXTS, text)
    expect(messages()).toEqual({ replay: null, diagnostic: null, [kind]: message })
    expect(useReplayStore.getState().importedAppState).toBeNull()
    expect(console.error).toHaveBeenCalled()
    expect(target.value).toBe('')
  })
})
