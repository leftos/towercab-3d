import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  dueAfterSave,
  dueToSave,
  runPanelAction,
  savedField,
  settledField,
  trackPanelLoad,
  typedField,
} from '@/components/UI/settings/panels/panelAction'

describe('runPanelAction', () => {
  it('clears the error as the action starts and writes a problem it ends with', async () => {
    const writes: (string | null)[] = []
    await runPanelAction(
      (error) => writes.push(error),
      async () => 'boom',
    )
    expect(writes).toEqual([null, 'boom'])
  })

  it('leaves an error from another action in place when the action ends without a problem', async () => {
    let error: string | null = null
    const setError = (next: string | null) => {
      error = next
    }
    let resolveSlow: (problem: string | null) => void = () => {}
    const slow = new Promise<string | null>((resolve) => {
      resolveSlow = resolve
    })
    const first = runPanelAction(setError, () => slow)
    await runPanelAction(setError, async () => 'other failed')
    resolveSlow(null)
    await first
    expect(error).toBe('other failed')
  })
})

describe('a text whose save failed', () => {
  it.each([
    { name: 'a changed text', text: 'new', saved: 'old', failed: null, due: true },
    { name: 'the saved text', text: 'old', saved: 'old', failed: null, due: false },
    { name: 'the failed text', text: 'new', saved: 'new', failed: 'new', due: true },
    { name: 'the saved text while another failed', text: 'old', saved: 'old', failed: 'new', due: false },
  ])('is due to save for $name', ({ text, saved, failed, due }) => {
    expect(dueToSave(text, saved, failed)).toBe(due)
  })

  it('stays due after a failed save and clears once one succeeds', () => {
    expect(dueAfterSave('new', 'Could not save the token')).toBe('new')
    expect(dueAfterSave('new', null)).toBeNull()
  })

  it('keeps the failed text through typing another text and typing it back', () => {
    const typed = typedField(savedField('old'), 'new', 'old')
    const failed = settledField(typed, 'new', 'Could not save the token')
    expect(failed).toEqual({ text: 'new', of: 'old', error: 'Could not save the token', failed: 'new' })
    const other = typedField(failed, 'other', 'new')
    expect(other).toMatchObject({ text: 'other', of: 'new', error: null, failed: 'new' })
    const back = typedField(other, 'new', 'new')
    expect(back.failed).toBe('new')
    expect(dueToSave(back.text, 'new', back.failed)).toBe(true)
    const done = settledField(back, 'new', null)
    expect(done).toMatchObject({ error: null, failed: null })
    expect(dueToSave(done.text, 'new', done.failed)).toBe(false)
  })
})

describe('trackPanelLoad', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('logs a failure under the panel name instead of leaving it unhandled', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    await trackPanelLoad('ModelCachePanel', Promise.reject(new Error('boom')))
    expect(error).toHaveBeenCalledWith('[ModelCachePanel] Failed to load:', expect.any(Error))
  })

  it('logs nothing when the load succeeds', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    await trackPanelLoad('ModelSourcesPanel', Promise.resolve())
    expect(error).not.toHaveBeenCalled()
  })
})
