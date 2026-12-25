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

/**
 * Starts or stops the server, and has it start with the app only while it is on.
 *
 * @param status - The server's last known status, or null before the first read
 * @param setStatus - Takes the new status as soon as the server has changed
 * @returns Why it failed, or null
 */
export async function toggleServer(
  status: ServerStatus | null,
  setStatus: (status: ServerStatus) => void,
): Promise<string | null> {
  const { server, updateServer } = useGlobalSettingsStore.getState()
  try {
    if (status?.running) {
      await httpServerApi.setMinimizeToTray(false)
      await httpServerApi.stop()
      setStatus({ running: false, port: server.port, localUrl: null, lanUrls: [] })
      await updateServer({ enabled: false })
    } else {
      setStatus(await httpServerApi.start(server.port))
      await updateServer({ enabled: true })
      await syncTray()
    }
    return null
  } catch (error) {
    console.error('[Settings] Could not switch the server:', error)
    return error instanceof Error ? error.message : String(error)
  }
}
