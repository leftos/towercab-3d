import { trySave } from '@/components/UI/settings/panels/panelAction'
import type { SharedStore } from '@/components/UI/settings/registry/types'
import { startVatsimFeed } from '@/hooks/useVnasEvents'
import { useAircraftTimelineStore } from '@/stores/aircraftTimelineStore'
import { useAirportStore } from '@/stores/airportStore'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { useRealTrafficStore } from '@/stores/realTrafficStore'
import { useReplayStore } from '@/stores/replayStore'
import { useVatsimStore } from '@/stores/vatsimStore'
import { useViewportStore } from '@/stores/viewportStore'
import type { DataSourceType } from '@/types'

/** Ends the main view's follow, whose aircraft goes with its source; with no airport left to show, asks for one */
function leaveFollowedAircraft(): void {
  const { viewports, stopFollowing } = useViewportStore.getState()
  const main = viewports.find((viewport) => viewport.id === 'main')
  if (!main?.cameraState.followingCallsign) return
  stopFollowing(false)
  const { currentAirport, deselectAirport } = useAirportStore.getState()
  if (!currentAirport) deselectAirport()
}

/** Polls RealTraffic around the current airport, unless another source was chosen while it signed in */
function pollRealTraffic(): void {
  if (useGlobalSettingsStore.getState().realtraffic.dataSource !== 'realtraffic') return
  const airport = useAirportStore.getState().currentAirport
  const { setReferencePosition, startPolling } = useRealTrafficStore.getState()
  if (airport) setReferencePosition(airport.lat, airport.lon)
  startPolling()
}

async function signInAndPoll(licenseKey: string): Promise<void> {
  if (await useRealTrafficStore.getState().authenticate(licenseKey)) pollRealTraffic()
}

function startRealTraffic(): void {
  useVatsimStore.getState().stopPolling()
  if (useRealTrafficStore.getState().status === 'connected') {
    pollRealTraffic()
    return
  }
  const { licenseKey } = useGlobalSettingsStore.getState().realtraffic
  if (!licenseKey) return
  signInAndPoll(licenseKey).catch((error: unknown) => console.error('[Settings] RealTraffic sign-in failed:', error))
}

function startVatsim(): void {
  useRealTrafficStore.getState().stopPolling()
  const airport = useAirportStore.getState().currentAirport
  const { resetTimestamp, setReferencePosition } = useVatsimStore.getState()
  resetTimestamp()
  if (airport) setReferencePosition(airport.lat, airport.lon)
  startVatsimFeed()
}

/**
 * Empties the timelines and the recording, and leaves a buffer replay, which has nothing left to show. The timelines go
 * first: leaving the replay then finds no held updates to admit.
 */
function clearTraffic(): void {
  useAircraftTimelineStore.getState().clear()
  const { playbackMode, goLive, clearSnapshots } = useReplayStore.getState()
  if (playbackMode === 'replay') goLive()
  clearSnapshots()
}

/**
 * Saves the source of the traffic and switches to it: the old source stops and its aircraft go,
 * then the new one starts. When the source is already in use, only the save runs, so a previous
 * failed save can be retried.
 *
 * @param store - The store the choice is saved in
 * @param dataSource - The source to use from now on
 * @returns A promise that settles once the choice is saved
 */
export async function switchTrafficSource(store: SharedStore, dataSource: DataSourceType): Promise<void> {
  const switching = dataSource !== store.realtraffic.dataSource
  if (switching) leaveFollowedAircraft()
  const saved = store.updateRealTraffic({ dataSource })
  if (switching) {
    clearTraffic()
    if (dataSource === 'realtraffic') startRealTraffic()
    else startVatsim()
  }
  await saved
}

/**
 * Signs in to RealTraffic and starts its traffic.
 *
 * @param typedKey - The license key in the field, saved when it is new; a blank one means the stored key
 * @param retrySave - Whether the stored key still has to be saved, after an earlier save of it failed
 * @returns Why the key could not be saved, or null; how the sign-in went is in `realTrafficStore`
 */
export async function connectRealTraffic(typedKey: string, retrySave: boolean): Promise<string | null> {
  const { realtraffic, updateRealTraffic } = useGlobalSettingsStore.getState()
  const licenseKey = typedKey.trim() || realtraffic.licenseKey
  if (!licenseKey) return null
  const saved =
    licenseKey === realtraffic.licenseKey && !retrySave
      ? Promise.resolve(null)
      : trySave('the license key', () => updateRealTraffic({ licenseKey }))
  await signInAndPoll(licenseKey)
  return saved
}
