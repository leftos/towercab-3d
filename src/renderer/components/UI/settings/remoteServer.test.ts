import { beforeEach, describe, expect, it, vi } from 'vitest'
import { setMinimizeToTray, syncTray, toggleServer } from '@/components/UI/settings/remoteServer'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { DEFAULT_GLOBAL_SETTINGS } from '@/types/settings'
import { httpServerApi, isTauri, type ServerStatus } from '@/utils/tauriApi'

vi.mock('@/utils/tauriApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/tauriApi')>()),
  isTauri: vi.fn(() => true),
  httpServerApi: { start: vi.fn(), stop: vi.fn(), getStatus: vi.fn(), setMinimizeToTray: vi.fn() },
}))

const RUNNING: ServerStatus = {
  running: true,
  port: 8765,
  localUrl: 'http://localhost:8765',
  lanUrls: ['http://192.168.1.2:8765'],
}
const STOPPED: ServerStatus = { running: false, port: 8765, localUrl: null, lanUrls: [] }

const originalUpdateServer = useGlobalSettingsStore.getState().updateServer
const server = () => useGlobalSettingsStore.getState().server

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.mocked(isTauri).mockReturnValue(true)
  vi.mocked(httpServerApi.start).mockResolvedValue(RUNNING)
  vi.mocked(httpServerApi.getStatus).mockResolvedValue(RUNNING)
  useGlobalSettingsStore.setState({ ...structuredClone(DEFAULT_GLOBAL_SETTINGS), updateServer: originalUpdateServer })
})

describe('the tray setting', () => {
  it('is saved and reaches a running server at once', async () => {
    await setMinimizeToTray(useGlobalSettingsStore.getState(), false)
    expect(server().minimizeToTray).toBe(false)
    await vi.waitFor(() => expect(httpServerApi.setMinimizeToTray).toHaveBeenCalledExactlyOnceWith(false))
  })

  it('leaves the tray alone while the server is stopped', async () => {
    vi.mocked(httpServerApi.getStatus).mockResolvedValue(STOPPED)
    await syncTray()
    expect(httpServerApi.setMinimizeToTray).not.toHaveBeenCalled()
  })

  it('asks no server in a remote browser', async () => {
    vi.mocked(isTauri).mockReturnValue(false)
    await syncTray()
    expect(httpServerApi.getStatus).not.toHaveBeenCalled()
  })

  it('logs a tray that cannot be reached', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(httpServerApi.getStatus).mockRejectedValue(new Error('gone'))
    await syncTray()
    expect(error).toHaveBeenCalledOnce()
  })
})

describe('the server button', () => {
  it('starts a stopped server on the saved port, starts it with the app from now on and sets the tray', async () => {
    const setStatus = vi.fn()
    expect(await toggleServer(STOPPED, setStatus)).toBeNull()
    expect(httpServerApi.start).toHaveBeenCalledWith(8765)
    expect(setStatus).toHaveBeenCalledExactlyOnceWith(RUNNING)
    expect(server().enabled).toBe(true)
    expect(httpServerApi.setMinimizeToTray).toHaveBeenCalledWith(true)
  })

  it('stops a running server, after taking it out of the tray', async () => {
    useGlobalSettingsStore.setState((state) => ({ server: { ...state.server, enabled: true } }))
    const setStatus = vi.fn()
    expect(await toggleServer(RUNNING, setStatus)).toBeNull()
    expect(httpServerApi.setMinimizeToTray).toHaveBeenCalledExactlyOnceWith(false)
    expect(httpServerApi.stop).toHaveBeenCalledOnce()
    expect(setStatus).toHaveBeenCalledExactlyOnceWith(STOPPED)
    expect(server().enabled).toBe(false)
  })

  it.each([
    [new Error('port in use'), 'port in use'],
    ['port in use', 'port in use'],
  ])('gives back why it failed', async (failure, message) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(httpServerApi.start).mockRejectedValue(failure)
    const setStatus = vi.fn()
    expect(await toggleServer(null, setStatus)).toMatch(new RegExp(`: ${message}$`))
    expect(setStatus).not.toHaveBeenCalled()
    expect(server().enabled).toBe(false)
  })

  it.each([
    { name: 'started', status: STOPPED, now: RUNNING, other: 'stopped' },
    { name: 'stopped', status: RUNNING, now: STOPPED, other: 'started' },
  ])('that $name but could not be saved says so, not that it failed', async ({ name, status, now, other }) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    useGlobalSettingsStore.setState({ updateServer: vi.fn().mockRejectedValue(new Error('disk full')) })
    const setStatus = vi.fn()
    const problem = await toggleServer(status, setStatus)
    expect(setStatus).toHaveBeenCalledExactlyOnceWith(now)
    expect(problem).toMatch(/: disk full$/)
    expect(problem).toContain(name)
    expect(problem).not.toContain(other)
    vi.mocked(name === 'started' ? httpServerApi.start : httpServerApi.stop).mockRejectedValue(new Error('disk full'))
    expect(await toggleServer(status, vi.fn())).not.toBe(problem)
  })
})
