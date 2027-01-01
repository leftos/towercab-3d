import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { msfsUpdatesSaved, useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { takeAsKnown } from '@/stores/hostSettings'
import { DEFAULT_GLOBAL_SETTINGS } from '@/types/settings'
import { globalSettingsApi } from '@/utils/tauriApi'

vi.mock('@/services/AircraftModelService', () => ({ aircraftModelService: { clearCache: vi.fn() } }))
vi.mock('@/services/MSFSModelConversionService', () => ({
  MSFSModelConversionService: { indexSourceOnDemand: vi.fn() },
}))
vi.mock('@/stores/indexingStore', () => ({
  useIndexingStore: {
    getState: () => ({ startIndexing: vi.fn(), updateProgress: vi.fn(), finishIndexing: vi.fn(), cancel: vi.fn() }),
  },
}))

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('window', { dispatchEvent: vi.fn() })
  useGlobalSettingsStore.setState({ ...structuredClone(DEFAULT_GLOBAL_SETTINGS), initialized: true })
  takeAsKnown(DEFAULT_GLOBAL_SETTINGS)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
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

describe('msfsUpdatesSaved', () => {
  /** Ends each save a test holds, so that a failed test leaves none running for the next */
  const releases: (() => void)[] = []

  /** Lets everything that waits on no held save end */
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

  afterEach(async () => {
    for (const release of releases.splice(0)) release()
    await settle()
  })

  it('resolves at once when no model update is saving', async () => {
    await expect(msfsUpdatesSaved()).resolves.toBeUndefined()
  })

  it('waits for a model update that has not saved yet', async () => {
    let release: () => void = () => {}
    const slow = new Promise<void>((resolve) => {
      release = resolve
    })
    vi.spyOn(globalSettingsApi, 'write').mockReturnValueOnce(slow)
    const updating = useGlobalSettingsStore.getState().updateMsfsModels({ textureScale: '2k' })
    let saved = false
    const waiting = msfsUpdatesSaved().then(() => {
      saved = true
    })
    await Promise.resolve()
    await Promise.resolve()
    expect(saved).toBe(false)
    release()
    await updating
    await waiting
    expect(saved).toBe(true)
  })

  it('waits as well for a model update that starts during the wait', async () => {
    vi.spyOn(globalSettingsApi, 'write').mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          releases.push(resolve)
        }),
    )
    const { updateMsfsModels } = useGlobalSettingsStore.getState()
    const first = updateMsfsModels({ textureScale: '2k' })
    let saved = false
    const waiting = msfsUpdatesSaved().then(() => {
      saved = true
    })
    await settle()
    const second = updateMsfsModels({ textureScale: '512' })
    await settle()
    expect(releases).toHaveLength(2)
    releases[0]?.()
    await first
    await settle()
    expect(saved).toBe(false)
    releases[1]?.()
    await second
    await waiting
    expect(saved).toBe(true)
  })

  it('counts a failed model save as settled while its caller still gets the failure', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const failure = new Error('disk full')
    vi.spyOn(globalSettingsApi, 'write').mockRejectedValueOnce(failure)
    const updating = useGlobalSettingsStore.getState().updateMsfsModels({ textureScale: '2k' })
    const caught = updating.catch((error: unknown) => error)
    await expect(msfsUpdatesSaved()).resolves.toBeUndefined()
    expect(await caught).toBe(failure)
    expect(errors).toHaveBeenCalled()
  })
})
