import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { restartApp, restartToUpdate } from '@/services/UpdateService'
import { useUpdateStore } from '@/stores/updateStore'
import { isTauri } from '@/utils/tauriApi'

const invoke = vi.hoisted(() => vi.fn<(command: string) => Promise<void>>())

vi.mock('@tauri-apps/api/core', () => ({ invoke }))

vi.mock('@/utils/tauriApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/tauriApi')>()),
  isTauri: vi.fn(() => true),
}))

beforeEach(() => {
  vi.mocked(isTauri).mockReturnValue(true)
  invoke.mockReset().mockResolvedValue(undefined)
  useUpdateStore.setState({ status: 'idle', updateInfo: null, progress: null, error: null })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('restartApp', () => {
  it('rejects in browser mode without asking the host to restart', async () => {
    vi.mocked(isTauri).mockReturnValue(false)
    await expect(restartApp()).rejects.toThrow(new Error('Cannot restart the app in browser mode'))
    expect(invoke).not.toHaveBeenCalled()
  })

  it('rejects and leaves a store in status ready unchanged when the restart fails', async () => {
    useUpdateStore.setState({ status: 'ready', error: null })
    const before = useUpdateStore.getState()
    invoke.mockRejectedValueOnce(new Error('refused'))
    await expect(restartApp()).rejects.toThrow('refused')
    expect(useUpdateStore.getState()).toEqual(before)
  })

  it('asks the host to restart without changing the store', async () => {
    useUpdateStore.setState({ status: 'ready', error: null })
    const before = useUpdateStore.getState()
    await restartApp()
    expect(invoke).toHaveBeenCalledExactlyOnceWith('restart_app')
    expect(useUpdateStore.getState()).toEqual(before)
  })
})

describe('restartToUpdate', () => {
  it('sets status error with the reason message when the restart fails', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    useUpdateStore.setState({ status: 'ready', error: null })
    invoke.mockRejectedValueOnce(new Error('refused'))
    await restartToUpdate()
    expect(useUpdateStore.getState().status).toBe('error')
    expect(useUpdateStore.getState().error).toBe('refused')
    expect(errors).toHaveBeenCalledOnce()
  })

  it('sets the default error when the reason is not an Error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    useUpdateStore.setState({ status: 'ready', error: null })
    invoke.mockRejectedValueOnce('refused')
    await restartToUpdate()
    expect(useUpdateStore.getState().status).toBe('error')
    expect(useUpdateStore.getState().error).toMatch(/\S/)
    expect(useUpdateStore.getState().error).not.toContain('refused')
  })
})
