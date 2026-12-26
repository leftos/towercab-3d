import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { realTrafficService, type TrafficResult } from '@/services/RealTrafficService'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { useRealTrafficStore } from '@/stores/realTrafficStore'
import { DEFAULT_GLOBAL_SETTINGS } from '@/types/settings'

const invoke = vi.hoisted(() => vi.fn())

vi.mock('@tauri-apps/api/core', () => ({ invoke }))

vi.mock('@/utils/remoteMode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/remoteMode')>()),
  isRemoteMode: vi.fn(() => false),
}))

vi.mock('@/utils/tauriApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/tauriApi')>()),
  isTauri: vi.fn(() => true),
}))

const KEY = 'TEST-LICENSE-KEY'

const AUTH_A = { success: true, guid: 'GUID-A', isPro: true, trafficRateLimit: 1000, weatherRateLimit: 1000 }
const AUTH_B = { success: true, guid: 'GUID-B', isPro: false, trafficRateLimit: 1000, weatherRateLimit: 1000 }

function deferred<T>() {
  let resolve: (value: T) => void = () => {}
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

function setStatus(status: 'disconnected' | 'connecting' | 'connected' | 'error', isPolling = false): void {
  useRealTrafficStore.setState({
    status,
    isPolling,
    isLoading: false,
    error: null,
    referencePosition: status === 'connected' ? { latitude: 40, longitude: -74 } : null,
    pollingTimeout: null,
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  invoke.mockReset()
  realTrafficService.clearSession()
  useRealTrafficStore.setState({
    status: 'disconnected',
    isPro: false,
    error: null,
    trafficRateLimit: 1000,
    timeOffset: 0,
    referencePosition: null,
    lastUpdate: 0,
    updateInterval: 1000,
    isPolling: false,
    pollingTimeout: null,
    isLoading: false,
    totalAircraftFromApi: 0,
  })
  useGlobalSettingsStore.setState({
    realtraffic: { ...structuredClone(DEFAULT_GLOBAL_SETTINGS.realtraffic), licenseKey: KEY },
  })
})

afterEach(() => {
  useRealTrafficStore.getState().stopPolling()
  vi.useRealTimers()
  vi.restoreAllMocks()
  realTrafficService.clearSession()
  useGlobalSettingsStore.setState({ realtraffic: structuredClone(DEFAULT_GLOBAL_SETTINGS.realtraffic) })
})

describe('signOut', () => {
  it('stops polling and signs out a connected store, reporting that it was polling', async () => {
    const deauth = vi.spyOn(realTrafficService, 'deauthenticate').mockResolvedValue(true)
    setStatus('connected', true)
    const result = await useRealTrafficStore.getState().signOut()
    expect(result).toEqual({ wasPolling: true })
    expect(useRealTrafficStore.getState().status).toBe('disconnected')
    expect(useRealTrafficStore.getState().isPolling).toBe(false)
    expect(deauth).toHaveBeenCalledOnce()
  })

  it.each(['disconnected', 'connecting', 'error'] as const)(
    'returns null and signs nothing out when status is %s',
    async (status) => {
      const deauth = vi.spyOn(realTrafficService, 'deauthenticate').mockResolvedValue(true)
      setStatus(status)
      expect(await useRealTrafficStore.getState().signOut()).toBeNull()
      expect(deauth).not.toHaveBeenCalled()
      expect(useRealTrafficStore.getState().status).toBe(status)
    },
  )

  it('stops waiting after 3000 ms when deauthenticate never settles', async () => {
    vi.spyOn(realTrafficService, 'deauthenticate').mockReturnValue(new Promise<boolean>(() => {}))
    setStatus('connected', true)
    let settled = false
    const signingOut = useRealTrafficStore
      .getState()
      .signOut()
      .then((result) => {
        settled = true
        return result
      })
    await Promise.resolve()
    await vi.advanceTimersByTimeAsync(2999)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await expect(signingOut).resolves.toEqual({ wasPolling: true })
    expect(settled).toBe(true)
  })

  it('does not re-authenticate a fetch that fails after the sign-out', async () => {
    vi.spyOn(realTrafficService, 'deauthenticate').mockResolvedValue(true)
    const traffic = deferred<TrafficResult>()
    const fetchTraffic = vi.spyOn(realTrafficService, 'fetchTraffic').mockReturnValue(traffic.promise)
    const authenticate = vi
      .spyOn(realTrafficService, 'authenticate')
      .mockResolvedValue({ success: true, isPro: false, trafficRateLimit: 1000 })
    setStatus('connected', true)
    const fetching = useRealTrafficStore.getState().fetchData()
    expect(fetchTraffic).toHaveBeenCalledOnce()
    await useRealTrafficStore.getState().signOut()
    traffic.resolve({ success: false, error: 'Not authenticated' })
    await fetching
    expect(authenticate).not.toHaveBeenCalled()
    expect(useRealTrafficStore.getState().status).toBe('disconnected')
    expect(useRealTrafficStore.getState().isLoading).toBe(false)
  })

  it('still re-authenticates a session that expires while the store is connected', async () => {
    const authenticate = vi
      .spyOn(realTrafficService, 'authenticate')
      .mockResolvedValue({ success: true, isPro: false, trafficRateLimit: 1000 })
    vi.spyOn(realTrafficService, 'fetchTraffic')
      .mockResolvedValueOnce({ success: false, error: 'Session expired' })
      .mockReturnValue(new Promise<TrafficResult>(() => {}))
    setStatus('connected', false)
    await useRealTrafficStore.getState().fetchData()
    expect(authenticate).toHaveBeenCalledWith(KEY)
    expect(useRealTrafficStore.getState().status).toBe('connected')
    expect(useRealTrafficStore.getState().isPolling).toBe(true)
  })
})

describe('RealTrafficService.deauthenticate', () => {
  it('leaves a newer session alone when an earlier sign-out ends late', async () => {
    const deauth = deferred<void>()
    invoke.mockResolvedValueOnce(AUTH_A).mockReturnValueOnce(deauth.promise).mockResolvedValueOnce(AUTH_B)
    expect((await realTrafficService.authenticate(KEY)).success).toBe(true)
    const signingOut = realTrafficService.deauthenticate()
    expect((await realTrafficService.authenticate(KEY)).success).toBe(true)
    expect(realTrafficService.getSessionGuid()).toBe('GUID-B')
    deauth.resolve()
    await signingOut
    expect(realTrafficService.getSessionGuid()).toBe('GUID-B')
  })
})
