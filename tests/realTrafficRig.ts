/**
 * The app's real stores, signed in to a pretend RealTraffic server on a fake clock, and what a user does to them.
 */

import { vi } from 'vitest'
import { host } from './tauriWindow'
import { PretendRealTraffic } from './pretendRealTraffic'
import { connectRealTraffic, switchTrafficSource } from '@/components/UI/settings/trafficSource'
import '@/hooks/useVnasEvents'
import { realTrafficService } from '@/services/RealTrafficService'
import { resetRealTrafficPoller } from '@/services/realTrafficPoller'
import { useAircraftTimelineStore } from '@/stores/aircraftTimelineStore'
import { useAirportStore } from '@/stores/airportStore'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { useRealTrafficStore } from '@/stores/realTrafficStore'
import { useVatsimStore } from '@/stores/vatsimStore'
import { mainViewOnly } from '@/stores/viewport/mainViewOnly'
import { useViewportStore } from '@/stores/viewportStore'
import { useVnasStore } from '@/stores/vnasStore'
import type { Airport } from '@/types/airport'
import { DEFAULT_GLOBAL_SETTINGS } from '@/types/settings'

const airport = (icao: string, lat: number, lon: number): Airport =>
  ({ icao, iata: '', name: icao, city: '', state: '', country: 'US', elevation: 10, lat, lon, tz: '' }) as Airport

/** Two airports whose boxes overlap, and one far from both */
export const AIRPORTS = { KAAA: airport('KAAA', 40, -74), KNEA: airport('KNEA', 41, -74), KFAR: airport('KFAR', 10, 20) }
export type Icao = keyof typeof AIRPORTS

export const RADIUS_NM = 100
export const KEY = 'TEST-LICENSE-KEY'
/** The wait the pretend server asks for unless a test changes it */
export const WAIT = 3000
/** The time of day the fake clock starts at */
const START = Date.UTC(2030, 0, 1)

type Batch = Parameters<ReturnType<typeof useAircraftTimelineStore.getState>['addObservationBatch']>[0]
const { addObservationBatch } = useAircraftTimelineStore.getState()

/** Shows every batch the timeline is given to `look` first, until the next `startRig` */
export function watchTimeline(look: (batch: Batch) => void): void {
  useAircraftTimelineStore.setState({
    addObservationBatch: (batch) => {
      look(batch)
      addObservationBatch(batch)
    },
  })
}

export const realTraffic = () => useRealTrafficStore.getState()
export const landed = (callsign: string) => useAircraftTimelineStore.getState().getTimeline(callsign) !== undefined
/** The time since the test began */
export const elapsed = () => Date.now() - START

/** Lets every pending continuation run without moving the clock on */
export const settle = () => vi.advanceTimersByTimeAsync(0)
export const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms)

export const pick = (icao: Icao) => useAirportStore.getState().selectAirport(icao)
export const close = () => useAirportStore.getState().deselectAirport()
export const connect = () => connectRealTraffic('', false)
export const switchTo = (source: 'vatsim' | 'realtraffic') => switchTrafficSource(useGlobalSettingsStore.getState(), source)

/** Signs in and lets the wait pass that starts with it, so that the next request may start at once */
export async function signIn(): Promise<void> {
  await connect()
  await advance(WAIT)
}

/** Follows an aircraft in orbit in the main view or in all insets, or ends the follow with null */
export function follow(where: 'main' | 'insets', followingCallsign: string | null): void {
  useViewportStore.setState((state) => ({
    viewports: state.viewports.map((viewport) =>
      (viewport.id === 'main') === (where === 'main')
        ? { ...viewport, cameraState: { ...viewport.cameraState, followMode: 'orbit' as const, followingCallsign } }
        : viewport,
    ),
  }))
}

/** Opens an inset, which becomes the active view */
export const openInset = () => useViewportStore.getState().addViewport()
export const closeInset = () => {
  const inset = useViewportStore.getState().viewports[1]
  if (inset) useViewportStore.getState().removeViewport(inset.id)
}

let slept = 0
/** The computer sleeps: time passes and no timer runs */
export function sleepPc(ms: number): void {
  slept += ms
  vi.setSystemTime(Date.now() + ms)
}
/** The user or a time sync sets the computer's clock, by this much */
export const setClock = (by: number) => vi.setSystemTime(Date.now() + by)

/** Makes the page's own clock run on through `sleepPc` */
function runClockThroughSleep(): void {
  slept = 0
  const now = performance.now.bind(performance)
  vi.spyOn(performance, 'now').mockImplementation(() => now() + slept)
}

function session(state: 'subscribing' | 'disconnected'): void {
  useVnasStore.setState((store) => ({ status: { ...store.status, state, environment: 'live' } }))
}
export const join = () => session('subscribing')
export const leave = () => session('disconnected')

/** Starts the app anew with RealTraffic as the source and a stored key, not signed in yet, before a new server */
export function startRig(maxParkedAircraft = 0): PretendRealTraffic {
  vi.useFakeTimers()
  vi.setSystemTime(START)
  for (const method of ['log', 'warn', 'debug'] as const) vi.spyOn(console, method).mockImplementation(() => {})
  runClockThroughSleep()
  const server = new PretendRealTraffic()
  host.invoke = server.invoke
  leave()
  useViewportStore.setState(({ viewports }) => ({
    ...mainViewOnly(viewports),
    airportViewportConfigs: {},
    currentAirportIcao: null,
  }))
  follow('main', null)
  useAirportStore.setState({ currentAirport: null })
  useAirportStore.getState().loadAirports(AIRPORTS)
  useGlobalSettingsStore.setState({
    initialized: false,
    realtraffic: {
      ...structuredClone(DEFAULT_GLOBAL_SETTINGS.realtraffic),
      licenseKey: KEY,
      dataSource: 'realtraffic',
      radiusNm: RADIUS_NM,
      maxParkedAircraft,
    },
  })
  useVatsimStore.setState({ allPilots: [], startPolling: () => {}, stopPolling: () => {} })
  resetRealTrafficPoller()
  realTrafficService.clearSession()
  useRealTrafficStore.setState({
    status: 'disconnected',
    error: null,
    isPolling: false,
    pollingTimeout: null,
    isLoading: false,
    totalAircraftFromApi: 0,
  })
  useAircraftTimelineStore.setState({ addObservationBatch })
  useAircraftTimelineStore.getState().clear()
  return server
}

export function stopRig(): void {
  realTraffic().stopPolling()
  resetRealTrafficPoller()
  // The clock's spy goes before the fake clock it stands on
  vi.restoreAllMocks()
  vi.useRealTimers()
}
