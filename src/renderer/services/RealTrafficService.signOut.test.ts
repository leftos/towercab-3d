import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { realTrafficService } from '@/services/RealTrafficService'

vi.mock('@/utils/tauriApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/tauriApi')>()),
  isTauri: vi.fn(() => false),
}))

const KEY = 'TEST-LICENSE-KEY'

const signInAnswer = (guid: string) => Response.json({ status: 200, type: 1, GUID: guid, rrl: 2000, wrrl: 2000 })

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  realTrafficService.clearSession()
})

afterEach(() => {
  realTrafficService.clearSession()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('signing out in a browser', () => {
  it('leaves a newer session alone when the earlier sign-out ends late with a network error', async () => {
    let failSignOut: (error: Error) => void = () => {}
    const signOutAnswer = new Promise<Response>((_resolve, reject) => {
      failSignOut = reject
    })
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(signInAnswer('GUID-A'))
        .mockReturnValueOnce(signOutAnswer)
        .mockResolvedValueOnce(signInAnswer('GUID-B')),
    )
    expect((await realTrafficService.authenticate(KEY)).success).toBe(true)
    const signingOut = realTrafficService.deauthenticate()
    expect((await realTrafficService.authenticate(KEY)).success).toBe(true)
    failSignOut(new TypeError('Failed to fetch'))
    expect(await signingOut).toBe(false)
    expect(realTrafficService.getSessionGuid()).toBe('GUID-B')
  })
})
