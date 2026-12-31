import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { realTrafficService } from '@/services/RealTrafficService'
import { isTauri } from '@/utils/tauriApi'

vi.mock('@/utils/tauriApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/tauriApi')>()),
  isTauri: vi.fn(() => false),
}))

const desktop = vi.hoisted(() => ({ invoke: vi.fn() }))

vi.mock('@tauri-apps/api/core', () => ({ invoke: desktop.invoke }))

const KEY = 'TEST-LICENSE-KEY'

const signInAnswer = (guid: string) => ({
  success: true,
  guid,
  isPro: false,
  trafficRateLimit: 2000,
  weatherRateLimit: 2000,
})

beforeEach(() => {
  vi.mocked(isTauri).mockReturnValue(false)
  desktop.invoke.mockReset()
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  realTrafficService.clearSession()
})

afterEach(() => {
  realTrafficService.clearSession()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('signing in outside the desktop app', () => {
  it('refuses without sending a request', async () => {
    const fetchSpy = vi.fn<typeof fetch>().mockResolvedValue(Response.json({}))
    vi.stubGlobal('fetch', fetchSpy)

    const result = await realTrafficService.authenticate(KEY)

    expect(result.success).toBe(false)
    expect(result.error).toEqual(expect.stringMatching(/\S/))
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(desktop.invoke).not.toHaveBeenCalled()
  })
})

describe('signing out', () => {
  it('leaves a newer session alone when the earlier sign-out ends late with a network error', async () => {
    let failSignOut: (error: Error) => void = () => {}
    const signOutAnswer = new Promise<void>((_resolve, reject) => {
      failSignOut = reject
    })
    vi.mocked(isTauri).mockReturnValue(true)
    desktop.invoke
      .mockResolvedValueOnce(signInAnswer('GUID-A'))
      .mockReturnValueOnce(signOutAnswer)
      .mockResolvedValueOnce(signInAnswer('GUID-B'))
    expect((await realTrafficService.authenticate(KEY)).success).toBe(true)
    const signingOut = realTrafficService.deauthenticate()
    expect((await realTrafficService.authenticate(KEY)).success).toBe(true)
    failSignOut(new Error('Failed to reach RealTraffic'))
    expect(await signingOut).toBe(false)
    expect(realTrafficService.getSessionGuid()).toBe('GUID-B')
  })
})
