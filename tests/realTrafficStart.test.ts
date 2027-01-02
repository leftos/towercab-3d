import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** A window before the app's modules load, which read it */
vi.hoisted(() => {
  const listeners = { addEventListener: () => {}, removeEventListener: () => {} }
  globalThis.window = { ...listeners, location: { search: '', href: 'http://localhost/' } } as unknown as Window & typeof globalThis
})

vi.mock('@/services/RealTrafficService', () => ({ realTrafficService: { authenticate: vi.fn(), deauthenticate: vi.fn() } }))

import { finishLoading, loadingMessages, REALTRAFFIC_STEP_TEXT, startRealTraffic } from '@/App'
import { useRealTrafficStore } from '@/stores/realTrafficStore'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'

describe('the RealTraffic step of the loading screen', () => {
  const startPolling = vi.fn()

  beforeEach(() => {
    startPolling.mockClear()
  })

  it.each(['connected', 'error', 'disconnected'] as const)('says how the sign-in went: %s', async (status) => {
    const authenticate = vi.fn(async () => {
      useRealTrafficStore.setState({ status })
      return status === 'connected'
    })
    useRealTrafficStore.setState({ status: 'disconnected', authenticate, startPolling })

    const text = await startRealTraffic('key')

    const isConnected = status === 'connected'
    expect(authenticate).toHaveBeenCalledExactlyOnceWith('key')
    expect(text).toBe(isConnected ? REALTRAFFIC_STEP_TEXT.connected : REALTRAFFIC_STEP_TEXT.notConnected)
    expect(startPolling).toHaveBeenCalledTimes(isConnected ? 1 : 0)
  })

  it('asks for the licence key without trying to sign in when there is none', async () => {
    const authenticate = vi.fn(async () => true)
    useRealTrafficStore.setState({ authenticate, startPolling })

    expect(await startRealTraffic('')).toBe(REALTRAFFIC_STEP_TEXT.noKey)
    expect(authenticate).not.toHaveBeenCalled()
    expect(startPolling).not.toHaveBeenCalled()
  })
})

describe('the end of the loading screen', () => {
  const setIsLoading = vi.fn<(isLoading: boolean) => void>()
  const showFeedback = vi.fn<(message: string, type: string, durationMs?: number) => void>()

  beforeEach(() => {
    setIsLoading.mockClear()
    showFeedback.mockClear()
    useUIFeedbackStore.setState({ showFeedback })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const FOLDER = 'the folder cannot be reached'

  it.each(['notConnected', 'noKey'] as const)('says %s once the view is open', (state) => {
    finishLoading(loadingMessages(REALTRAFFIC_STEP_TEXT[state], undefined), setIsLoading)

    expect(setIsLoading).toHaveBeenCalledExactlyOnceWith(false)
    expect(showFeedback).toHaveBeenCalledExactlyOnceWith(REALTRAFFIC_STEP_TEXT[state], 'error', 8000)
    expect(showFeedback.mock.invocationCallOrder[0]).toBeGreaterThan(setIsLoading.mock.invocationCallOrder[0])
  })

  it.each([
    ['RealTraffic is connected', REALTRAFFIC_STEP_TEXT.connected],
    ['RealTraffic is not the source', undefined],
  ])('says nothing when %s', (_case, text) => {
    finishLoading(loadingMessages(text, undefined), setIsLoading)

    expect(setIsLoading).toHaveBeenCalledExactlyOnceWith(false)
    expect(showFeedback).not.toHaveBeenCalled()
  })

  it.each([
    ['RealTraffic is connected', REALTRAFFIC_STEP_TEXT.connected],
    ['RealTraffic is not the source', undefined],
  ])('says one thing of the folder when %s', (_case, text) => {
    finishLoading(loadingMessages(text, FOLDER), setIsLoading)

    expect(showFeedback).toHaveBeenCalledExactlyOnceWith(FOLDER, 'error', 8000)
  })

  it("says RealTraffic's message first and the folder's 8 seconds later", () => {
    vi.useFakeTimers()

    finishLoading(loadingMessages(REALTRAFFIC_STEP_TEXT.notConnected, FOLDER), setIsLoading)

    expect(showFeedback).toHaveBeenCalledExactlyOnceWith(REALTRAFFIC_STEP_TEXT.notConnected, 'error', 8000)
    vi.advanceTimersByTime(7999)
    expect(showFeedback).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    expect(showFeedback).toHaveBeenLastCalledWith(FOLDER, 'error', 8000)
  })
})
