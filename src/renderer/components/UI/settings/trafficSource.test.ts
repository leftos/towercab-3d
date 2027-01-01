import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { connectRealTraffic, switchTrafficSource } from '@/components/UI/settings/trafficSource'
import { useAircraftTimelineStore } from '@/stores/aircraftTimelineStore'
import { useAirportStore } from '@/stores/airportStore'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { takeAsKnown } from '@/stores/hostSettings'
import { useRealTrafficStore } from '@/stores/realTrafficStore'
import { useVatsimStore } from '@/stores/vatsimStore'
import { useViewportStore } from '@/stores/viewportStore'
import { DEFAULT_GLOBAL_SETTINGS } from '@/types/settings'
import { globalSettingsApi } from '@/utils/tauriApi'

const vatsim = { startPolling: vi.fn(), stopPolling: vi.fn(), resetTimestamp: vi.fn(), setReferencePosition: vi.fn() }
const realTraffic = {
  authenticate: vi.fn<(key: string) => Promise<boolean>>(),
  startPolling: vi.fn(),
  stopPolling: vi.fn(),
}
const stopFollowing = vi.fn()
const deselectAirport = vi.fn()
const clearTimeline = vi.fn()

const AIRPORT = { icao: 'KTST', lat: 10, lon: 20 }

const setRealTraffic = (values: Partial<typeof DEFAULT_GLOBAL_SETTINGS.realtraffic>) =>
  useGlobalSettingsStore.setState({ realtraffic: { ...DEFAULT_GLOBAL_SETTINGS.realtraffic, ...values } })

const setFollowing = (followingCallsign: string | null) =>
  useViewportStore.setState((state) => ({
    viewports: state.viewports.map((viewport) => ({
      ...viewport,
      cameraState: { ...viewport.cameraState, followingCallsign },
    })),
  }))

const switchTo = (source: 'vatsim' | 'realtraffic') => switchTrafficSource(useGlobalSettingsStore.getState(), source)
const source = () => useGlobalSettingsStore.getState().realtraffic.dataSource

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  realTraffic.authenticate.mockResolvedValue(true)
  useVatsimStore.setState(vatsim)
  useRealTrafficStore.setState({ ...realTraffic, status: 'disconnected' })
  useViewportStore.setState({ stopFollowing })
  setFollowing(null)
  useAirportStore.setState({ currentAirport: AIRPORT as never, deselectAirport })
  useAircraftTimelineStore.setState({ clear: clearTimeline })
  useGlobalSettingsStore.setState({ ...structuredClone(DEFAULT_GLOBAL_SETTINGS), initialized: false })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('switching the traffic source', () => {
  it('does nothing when the source is already the chosen one', async () => {
    await switchTo('vatsim')
    expect(clearTimeline).not.toHaveBeenCalled()
    expect(vatsim.startPolling).not.toHaveBeenCalled()
  })

  it('to a connected RealTraffic stops VATSIM, drops its aircraft and polls', async () => {
    useRealTrafficStore.setState({ status: 'connected' })
    await switchTo('realtraffic')
    expect(source()).toBe('realtraffic')
    expect(vatsim.stopPolling).toHaveBeenCalledOnce()
    expect(clearTimeline).toHaveBeenCalledOnce()
    expect(realTraffic.startPolling).toHaveBeenCalledOnce()
    expect(realTraffic.authenticate).not.toHaveBeenCalled()
  })

  it('to RealTraffic signs in with the stored key first', async () => {
    setRealTraffic({ licenseKey: 'made-up' })
    await switchTo('realtraffic')
    expect(realTraffic.authenticate).toHaveBeenCalledWith('made-up')
    await vi.waitFor(() => expect(realTraffic.startPolling).toHaveBeenCalledOnce())
  })

  it('to RealTraffic waits for a key when none is stored', async () => {
    await switchTo('realtraffic')
    expect(realTraffic.authenticate).not.toHaveBeenCalled()
    expect(realTraffic.startPolling).not.toHaveBeenCalled()
  })

  it('back to VATSIM before the sign-in ends does not start RealTraffic', async () => {
    let signedIn!: (success: boolean) => void
    const signIn = new Promise<boolean>((resolve) => {
      signedIn = resolve
    })
    realTraffic.authenticate.mockReturnValue(signIn)
    setRealTraffic({ licenseKey: 'made-up' })
    await switchTo('realtraffic')
    await switchTo('vatsim')
    signedIn(true)
    await signIn
    await Promise.resolve()
    expect(realTraffic.startPolling).not.toHaveBeenCalled()
  })

  it('to VATSIM stops RealTraffic and polls VATSIM from the start', async () => {
    setRealTraffic({ dataSource: 'realtraffic' })
    await switchTo('vatsim')
    expect(source()).toBe('vatsim')
    expect(realTraffic.stopPolling).toHaveBeenCalledOnce()
    expect(vatsim.resetTimestamp).toHaveBeenCalledOnce()
    expect(vatsim.setReferencePosition).toHaveBeenCalledWith(10, 20)
    expect(vatsim.startPolling).toHaveBeenCalledOnce()
  })

  it.each([
    { airport: AIRPORT, following: 'TST1', stops: 1, deselects: 0 },
    { airport: null, following: 'TST1', stops: 1, deselects: 1 },
    { airport: null, following: null, stops: 0, deselects: 0 },
  ])('with airport $airport while following $following', async ({ airport, following, stops, deselects }) => {
    useAirportStore.setState({ currentAirport: airport as never })
    setFollowing(following)
    await switchTo('realtraffic')
    expect(stopFollowing).toHaveBeenCalledTimes(stops)
    expect(deselectAirport).toHaveBeenCalledTimes(deselects)
  })
})

describe('saving the traffic source', () => {
  it('saves again when a retry names the source the store already holds, without switching again', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const write = vi.spyOn(globalSettingsApi, 'write')
    useGlobalSettingsStore.setState({ initialized: true })
    write.mockRejectedValueOnce(new Error('disk full'))
    await expect(switchTo('realtraffic')).rejects.toThrow('disk full')
    expect(source()).toBe('realtraffic')
    expect(write).toHaveBeenCalledOnce()
    const clears = clearTimeline.mock.calls.length
    const stops = vatsim.stopPolling.mock.calls.length
    write.mockResolvedValueOnce(undefined)
    await expect(switchTo('realtraffic')).resolves.toBeUndefined()
    expect(write).toHaveBeenCalledTimes(2)
    expect(clearTimeline).toHaveBeenCalledTimes(clears)
    expect(vatsim.stopPolling).toHaveBeenCalledTimes(stops)
    expect(realTraffic.authenticate).not.toHaveBeenCalled()
    expect(errors).toHaveBeenCalledWith('[GlobalSettings] Failed to save settings: Error')
  })

  it('still saves when the source is already in use before the first try', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const write = vi.spyOn(globalSettingsApi, 'write').mockRejectedValueOnce(new Error('disk full'))
    useGlobalSettingsStore.setState({ initialized: true })
    const { realtraffic } = DEFAULT_GLOBAL_SETTINGS
    takeAsKnown({ ...DEFAULT_GLOBAL_SETTINGS, realtraffic: { ...realtraffic, dataSource: 'realtraffic' } })
    await expect(switchTo('vatsim')).rejects.toThrow('disk full')
    expect(write).toHaveBeenCalledOnce()
    write.mockResolvedValueOnce(undefined)
    await switchTo('vatsim')
    expect(write).toHaveBeenCalledTimes(2)
    expect(clearTimeline).not.toHaveBeenCalled()
    expect(vatsim.startPolling).not.toHaveBeenCalled()
  })
})

describe('connecting to RealTraffic', () => {
  beforeEach(() => setRealTraffic({ dataSource: 'realtraffic', licenseKey: 'stored' }))

  it('saves a new key without its spaces, signs in with it and polls', async () => {
    expect(await connectRealTraffic(' typed ', false)).toBeNull()
    expect(useGlobalSettingsStore.getState().realtraffic.licenseKey).toBe('typed')
    expect(realTraffic.authenticate).toHaveBeenCalledWith('typed')
    expect(realTraffic.startPolling).toHaveBeenCalledOnce()
  })

  it('signs in with the stored key when none is typed', async () => {
    await connectRealTraffic('  ', false)
    expect(realTraffic.authenticate).toHaveBeenCalledWith('stored')
    expect(useGlobalSettingsStore.getState().realtraffic.licenseKey).toBe('stored')
  })

  it('does not poll when the sign-in fails', async () => {
    realTraffic.authenticate.mockResolvedValue(false)
    await connectRealTraffic('typed', false)
    expect(realTraffic.startPolling).not.toHaveBeenCalled()
  })

  it('still connects when the key cannot be saved, and says so without the key', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const updateRealTraffic = vi.fn().mockRejectedValue(new Error('disk full'))
    const original = useGlobalSettingsStore.getState().updateRealTraffic
    useGlobalSettingsStore.setState({ updateRealTraffic })
    expect(await connectRealTraffic('typed', false)).toBe('Could not save the license key')
    useGlobalSettingsStore.setState({ updateRealTraffic: original })
    expect(realTraffic.startPolling).toHaveBeenCalledOnce()
    expect(JSON.stringify(error.mock.calls)).not.toContain('typed')
  })

  it('does not save the stored key again unless told its last save failed', async () => {
    const updateRealTraffic = vi.fn().mockResolvedValue(undefined)
    useGlobalSettingsStore.setState({ updateRealTraffic })
    expect(await connectRealTraffic('stored', false)).toBeNull()
    expect(updateRealTraffic).not.toHaveBeenCalled()
    expect(await connectRealTraffic('stored', true)).toBeNull()
    expect(updateRealTraffic).toHaveBeenCalledExactlyOnceWith({ licenseKey: 'stored' })
  })

  it('saves a failed key again when told to, until it is saved', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const updateRealTraffic = vi
      .fn()
      .mockRejectedValueOnce(new Error('disk full'))
      .mockRejectedValueOnce(new Error('disk full'))
      .mockResolvedValueOnce(undefined)
    useGlobalSettingsStore.setState({ updateRealTraffic })
    expect(await connectRealTraffic('stored', true)).toBe('Could not save the license key')
    expect(await connectRealTraffic('stored', true)).toBe('Could not save the license key')
    expect(await connectRealTraffic('stored', true)).toBeNull()
    expect(updateRealTraffic).toHaveBeenCalledTimes(3)
  })
})
