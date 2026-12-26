import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { DEFAULT_GLOBAL_SETTINGS } from '@/types/settings'
import { globalSettingsApi } from '@/utils/tauriApi'

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  useGlobalSettingsStore.setState({ ...structuredClone(DEFAULT_GLOBAL_SETTINGS), initialized: true })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('a failed shared save', () => {
  it('logs the fixed text and the error name, not the error or its message, and rethrows', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const hostError = new RangeError('host rejected value secret-value-1234')
    vi.spyOn(globalSettingsApi, 'write').mockRejectedValueOnce(hostError)
    await expect(useGlobalSettingsStore.getState().updateDisplay({ labelVisibilityDistance: 50 })).rejects.toBe(
      hostError,
    )
    expect(errors.mock.calls).toEqual([['[GlobalSettings] Failed to save settings: RangeError']])
  })

  it('logs unknown error for a thrown string and never its text', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(globalSettingsApi, 'write').mockRejectedValueOnce('host rejected secret-string-5678')
    await expect(useGlobalSettingsStore.getState().updateDisplay({ labelVisibilityDistance: 50 })).rejects.toBe(
      'host rejected secret-string-5678',
    )
    expect(errors.mock.calls).toEqual([['[GlobalSettings] Failed to save settings: unknown error']])
  })
})
