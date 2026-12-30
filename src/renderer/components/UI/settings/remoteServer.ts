import type { SharedStore } from '@/components/UI/settings/registry/types'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { httpServerApi, isTauri, type ServerStatus } from '@/utils/tauriApi'

/** Gives a running server the saved tray setting; a stopped one has no tray icon to set */
export async function syncTray(): Promise<void> {
  if (!isTauri()) return
  try {
    const { running } = await httpServerApi.getStatus()
    if (!running) return
    await httpServerApi.setMinimizeToTray(useGlobalSettingsStore.getState().server.minimizeToTray)
  } catch (error) {
    console.error('[Settings] Could not set the tray:', error)
  }
}

/** Saves whether closing the window keeps the server running in the tray, and applies it to a running server */
export function setMinimizeToTray(store: SharedStore, minimizeToTray: boolean): Promise<void> {
  const saved = store.updateServer({ minimizeToTray })
  void syncTray()
  return saved
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Saves whether the server starts with the app, after it was switched; returns what to say when that failed */
async function saveEnabled(enabled: boolean): Promise<string | null> {
  try {
    await useGlobalSettingsStore.getState().updateServer({ enabled })
    return null
  } catch (error) {
    console.error('[Settings] Could not save whether the server starts with the app:', error)
    const done = enabled ? 'started' : 'stopped'
    return `The server ${done}, but this could not be saved for the next start: ${reasonOf(error)}`
  }
}

/**
 * Starts or stops the server, and has it start with the app only while it is on.
 *
 * @param status - The server's last known status, or null before the first read
 * @param setStatus - Takes the new status as soon as the server has changed
 * @returns What to tell the user when the switch failed or only its save did, or null
 */
export async function toggleServer(
  status: ServerStatus | null,
  setStatus: (status: ServerStatus) => void,
): Promise<string | null> {
  const { server } = useGlobalSettingsStore.getState()
  const enabled = !status?.running
  try {
    if (enabled) {
      setStatus(await httpServerApi.start(server.port))
    } else {
      await httpServerApi.setMinimizeToTray(false)
      await httpServerApi.stop()
      setStatus({ running: false, port: server.port, localUrl: null, lanUrls: [] })
    }
  } catch (error) {
    console.error('[Settings] Could not switch the server:', error)
    return `Could not start or stop the server: ${reasonOf(error)}`
  }
  const problem = await saveEnabled(enabled)
  if (enabled) await syncTray()
  return problem
}
