import { afterEach, describe, expect, it, vi } from 'vitest'
import { runPanelAction, trackPanelLoad } from '@/components/UI/settings/panels/panelAction'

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
