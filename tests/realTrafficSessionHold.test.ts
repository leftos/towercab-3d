import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** A Tauri-shaped window before the store modules load; see vnasStore.subscribe.test.ts. */
vi.hoisted(() => {
  globalThis.window = { __TAURI_INTERNALS__: { invoke: vi.fn(), transformCallback: () => 0 } } as unknown as Window & typeof globalThis
})

type AirportListener = (state: { currentAirport: unknown }, previous: { currentAirport: unknown }) => void

/** The airport in view; the real store closes an import cycle with vnasStore */
const { airportState, airportListeners } = vi.hoisted(() => ({
  airportState: {
    currentAirport: null as { icao: string; lat: number; lon: number } | null,
    deselectAirport: (): void => {},
  },
  airportListeners: new Set<AirportListener>(),
}))
vi.mock('@/stores/airportStore', () => ({
  useAirportStore: Object.assign((selector: (state: typeof airportState) => unknown) => selector(airportState), {
    getState: () => airportState,
    subscribe: (listener: AirportListener) => {
      airportListeners.add(listener)
      return () => airportListeners.delete(listener)
    },
  }),
}))

/** A restart that fails, so that RealTraffic is signed in again */
vi.mock('@/services/UpdateService', () => ({ restartApp: vi.fn(() => Promise.reject(new Error('no restart'))) }))

vi.mock('@/utils/remoteMode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/remoteMode')>()),
  isRemoteMode: vi.fn(() => false),
}))

import { restartNow } from '@/components/UI/settings/restartWait'
import { connectRealTraffic, switchTrafficSource } from '@/components/UI/settings/trafficSource'
import '@/hooks/useVnasEvents'
import { type AuthResult, realTrafficService, type TrafficResult } from '@/services/RealTrafficService'
import { resetRealTrafficPoller } from '@/services/realTrafficPoller'
import { useAircraftTimelineStore } from '@/stores/aircraftTimelineStore'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { useRealTrafficStore } from '@/stores/realTrafficStore'
import { useVatsimStore } from '@/stores/vatsimStore'
import { useVnasStore } from '@/stores/vnasStore'
import { DEFAULT_GLOBAL_SETTINGS } from '@/types/settings'
import type { VnasEnvironment, VnasSessionState } from '@/types/vnas'

const KEY = 'TEST-LICENSE-KEY'
const INTERVAL = 1000
const SIGNED_IN: AuthResult = { success: true, isPro: true, trafficRateLimit: INTERVAL }

function aircraft(callsign: string) {
  return { callsign, latitude: 40, longitude: -74, altitude: 100, heading: 90, groundspeed: 10, apiTimestamp: Date.now() / 1000 }
}

function traffic(callsign: string): TrafficResult {
  return { success: true, aircraft: [aircraft(callsign)] as unknown as TrafficResult['aircraft'], trafficRateLimit: INTERVAL }
}

function deferred<T>() {
  let resolve: (value: T) => void = () => {}
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

/** Lets every pending continuation run without moving the clock on */
const settle = () => vi.advanceTimersByTimeAsync(0)

const realTraffic = () => useRealTrafficStore.getState()
const landed = (callsign: string) => useAircraftTimelineStore.getState().getTimeline(callsign) !== undefined

function session(state: VnasSessionState, environment: VnasEnvironment = 'live'): void {
  useVnasStore.setState((store) => ({ status: { ...store.status, state, environment } }))
}

const join = (environment?: VnasEnvironment) => session('subscribing', environment)
const leave = () => session('disconnected')

function useSource(dataSource: 'vatsim' | 'realtraffic', maxParkedAircraft = 0): void {
  useGlobalSettingsStore.setState({
    realtraffic: { ...structuredClone(DEFAULT_GLOBAL_SETTINGS.realtraffic), licenseKey: KEY, dataSource, maxParkedAircraft },
  })
}

function signedIn(): void {
  useRealTrafficStore.setState({ status: 'connected' })
}

function changeAirport(icao: string, lat: number, lon: number): void {
  const previous = { ...airportState }
  airportState.currentAirport = { icao, lat, lon }
  for (const listener of airportListeners) listener(airportState, previous)
}

function fetchSpy() {
  return vi.spyOn(realTrafficService, 'fetchTraffic').mockImplementation(async () => traffic('DAL1'))
}

/** Exactly one loop: a request, a timer armed, and one request more per interval */
async function expectOneLoop(fetch: ReturnType<typeof fetchSpy>): Promise<void> {
  await settle()
  expect(realTraffic().isPolling).toBe(true)
  const before = fetch.mock.calls.length
  await vi.advanceTimersByTimeAsync(INTERVAL)
  expect(fetch.mock.calls.length).toBe(before + 1)
  await vi.advanceTimersByTimeAsync(INTERVAL)
  expect(fetch.mock.calls.length).toBe(before + 2)
}

async function expectNoRequests(fetch: ReturnType<typeof fetchSpy>): Promise<void> {
  const before = fetch.mock.calls.length
  await vi.advanceTimersByTimeAsync(INTERVAL * 3)
  expect(fetch.mock.calls.length).toBe(before)
  expect(realTraffic().isPolling).toBe(false)
  expect(realTraffic().pollingTimeout).toBeNull()
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(realTrafficService, 'deauthenticate').mockResolvedValue(true)
  airportState.currentAirport = { icao: 'KJFK', lat: 40, lon: -74 }
  useAircraftTimelineStore.getState().clear()
  useSource('realtraffic')
  useRealTrafficStore.setState({
    status: 'disconnected',
    isPro: true,
    error: null,
    isPolling: false,
    pollingTimeout: null,
    isLoading: false,
  })
  resetRealTrafficPoller()
  leave()
})

afterEach(() => {
  realTraffic().stopPolling()
  useVatsimStore.getState().stopPolling()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('RealTraffic in a vNAS session', () => {
  it.each(['live', 'yaatlocal', 'sweatbox1'] as const)('stops polling on joining a %s session and polls again on leaving', async (environment) => {
    const fetch = fetchSpy()
    signedIn()
    realTraffic().startPolling()
    await settle()

    join(environment)
    await expectNoRequests(fetch)

    leave()
    await expectOneLoop(fetch)
  })

  it('drops the answer of a fetch in flight at the join', async () => {
    const answer = deferred<TrafficResult>()
    const fetch = fetchSpy().mockReturnValueOnce(answer.promise)
    signedIn()
    realTraffic().startPolling()
    join()
    answer.resolve(traffic('UAL2'))
    await settle()

    expect(landed('UAL2')).toBe(false)
    expect(realTraffic().isLoading).toBe(false)
    await expectNoRequests(fetch)
  })

  it('drops the parked answer when the join comes while its fetch is in flight', async () => {
    useSource('realtraffic', 5)
    const fetch = fetchSpy()
    const parked = deferred<TrafficResult>()
    const fetchParked = vi.spyOn(realTrafficService, 'fetchParkedTraffic').mockReturnValueOnce(parked.promise)
    signedIn()
    realTraffic().startPolling()
    await settle()
    await vi.advanceTimersByTimeAsync(INTERVAL)
    expect(fetchParked).toHaveBeenCalledOnce()

    join()
    parked.resolve(traffic('SWA3'))
    await settle()

    expect(landed('DAL1')).toBe(true)
    expect(landed('SWA3')).toBe(false)
    expect(realTraffic().isLoading).toBe(false)
    await expectNoRequests(fetch)
  })

  it('does not poll after a sign-in that ends in a session, and polls once on leaving', async () => {
    const auth = deferred<AuthResult>()
    vi.spyOn(realTrafficService, 'authenticate').mockReturnValue(auth.promise)
    const fetch = fetchSpy()
    const connecting = connectRealTraffic('', false)
    join()
    auth.resolve(SIGNED_IN)
    await connecting
    await expectNoRequests(fetch)
    expect(fetch).not.toHaveBeenCalled()

    leave()
    await expectOneLoop(fetch)
  })

  it('requests nothing when the airport changes in a session', async () => {
    const fetch = fetchSpy()
    signedIn()
    join()
    changeAirport('KLAX', 33.9, -118.4)
    await settle()

    expect(fetch).not.toHaveBeenCalled()
  })

  it('polls once on leaving a session in which RealTraffic was chosen as the source', async () => {
    useSource('vatsim')
    const fetch = fetchSpy()
    signedIn()
    join()
    await switchTrafficSource(
      {
        realtraffic: useGlobalSettingsStore.getState().realtraffic,
        updateRealTraffic: async () => useSource('realtraffic'),
      } as unknown as Parameters<typeof switchTrafficSource>[0],
      'realtraffic',
    )
    await expectNoRequests(fetch)

    leave()
    await expectOneLoop(fetch)
  })

  it.each([
    ['VATSIM is the source', () => useSource('vatsim')],
    ['RealTraffic was signed out', () => useRealTrafficStore.setState({ status: 'disconnected' })],
  ])('starts nothing on leaving when %s', async (_name, change) => {
    const fetch = fetchSpy()
    signedIn()
    join()
    change()
    leave()

    await expectNoRequests(fetch)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('stops once and starts nothing when a session goes from subscribing to connected', async () => {
    const fetch = fetchSpy()
    const { startPolling, stopPolling } = realTraffic()
    signedIn()
    realTraffic().startPolling()
    await settle()
    const start = vi.fn(startPolling)
    const stop = vi.fn(stopPolling)
    useRealTrafficStore.setState({ startPolling: start, stopPolling: stop })
    try {
      join()
      session('connected')

      expect(stop).toHaveBeenCalledOnce()
      expect(start).not.toHaveBeenCalled()
      await expectNoRequests(fetch)
    } finally {
      useRealTrafficStore.setState({ startPolling, stopPolling })
    }
  })

  it('stamps an answer with the time it came, not the time the parked request ended', async () => {
    useSource('realtraffic', 5)
    fetchSpy()
    const parked = deferred<TrafficResult>()
    vi.spyOn(realTrafficService, 'fetchParkedTraffic').mockReturnValueOnce(parked.promise)
    signedIn()
    const answeredAt = Date.now()
    realTraffic().startPolling()
    await vi.advanceTimersByTimeAsync(2000)
    parked.resolve(traffic('SWA3'))
    await settle()

    const timeline = useAircraftTimelineStore.getState().getTimeline('DAL1')
    expect(timeline?.observations.at(-1)?.receivedAt).toBe(answeredAt)
    expect(realTraffic().lastUpdate).toBe(answeredAt)
  })

  it('lets an answer land when the session was left before it came, with one loop after it', async () => {
    const answer = deferred<TrafficResult>()
    const fetch = fetchSpy().mockReturnValueOnce(answer.promise)
    signedIn()
    realTraffic().startPolling()
    join()
    leave()
    answer.resolve(traffic('UAL2'))
    await settle()

    expect(landed('UAL2')).toBe(true)
    expect(fetch).toHaveBeenCalledOnce()
    await expectOneLoop(fetch)
  })

  it('does not sign in again for an expired session answered during a hold', async () => {
    const authenticate = vi.spyOn(realTrafficService, 'authenticate').mockResolvedValue(SIGNED_IN)
    const answer = deferred<TrafficResult>()
    const fetch = fetchSpy().mockReturnValueOnce(answer.promise)
    signedIn()
    realTraffic().startPolling()
    join()
    answer.resolve({ success: false, error: 'Session expired' })
    await settle()

    expect(authenticate).not.toHaveBeenCalled()
    expect(realTraffic().status).toBe('connected')
    expect(realTraffic().isLoading).toBe(false)
    await expectNoRequests(fetch)
  })
})

describe('a restart during a hold', () => {
  /** Restarts while a session holds RealTraffic; the restart fails and the sign-in that follows waits */
  async function failedRestartInSession() {
    const auth = deferred<AuthResult>()
    const authenticate = vi.spyOn(realTrafficService, 'authenticate').mockReturnValue(auth.promise)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetch = fetchSpy()
    signedIn()
    join()
    await restartNow()
    expect(authenticate).toHaveBeenCalledOnce()
    return { fetch, finishSignIn: () => auth.resolve(SIGNED_IN) }
  }

  it('polls once when the session is left before the new sign-in ends', async () => {
    const { fetch, finishSignIn } = await failedRestartInSession()
    leave()
    finishSignIn()

    await expectOneLoop(fetch)
  })

  it('polls nothing until the session is left, then once', async () => {
    const { fetch, finishSignIn } = await failedRestartInSession()
    finishSignIn()
    await expectNoRequests(fetch)
    expect(fetch).not.toHaveBeenCalled()

    leave()
    await expectOneLoop(fetch)
  })

  it('reports no polling to resume when VATSIM is the source', async () => {
    useSource('vatsim')
    signedIn()
    join()

    expect(await realTraffic().signOut()).toEqual({ wasPolling: false })
  })
})

describe('the VATSIM feed once stopped', () => {
  it('drops an answer that arrives after stopPolling', async () => {
    const body = deferred<unknown>()
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: () => body.promise })))
    useVatsimStore.setState({ allPilots: [], lastVatsimTimestamp: 0 })
    useVatsimStore.getState().startPolling()
    await settle()

    useVatsimStore.getState().stopPolling()
    const pilot = { callsign: 'AAL4', cid: 1, latitude: 40, longitude: -74, altitude: 100, heading: 90, groundspeed: 10, transponder: '1200' }
    body.resolve({ general: { update_timestamp: '2030-01-01T00:00:00Z' }, pilots: [pilot] })
    await settle()

    expect(useVatsimStore.getState().allPilots).toEqual([])
    expect(useVatsimStore.getState().lastVatsimTimestamp).toBe(0)
    expect(useVatsimStore.getState().isLoading).toBe(false)
    expect(landed('AAL4')).toBe(false)
  })
})
