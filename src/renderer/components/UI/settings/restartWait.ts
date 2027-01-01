/**
 * Which settings wait for a restart of the app: those that take effect only at its start and differ from
 * the value they had then.
 */

import { shallow } from 'zustand/shallow'
import { SETTINGS } from '@/components/UI/settings/registry'
import type { SettingDef, SettingValue } from '@/components/UI/settings/registry/types'
import { currentSettings, isSecret, sameValue, settingParts } from '@/components/UI/settings/settingAccess'
import { restartApp } from '@/services/UpdateService'
import { msfsUpdatesSaved, useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { saveToHost } from '@/stores/hostSettings'
import { useRealTrafficStore } from '@/stores/realTrafficStore'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import { flushPendingGlobalSync } from '@/stores/viewport'
import { isRemoteMode } from '@/utils/remoteMode'
import { isInsetContext } from '@/utils/tauriApi'

/** Where the start values outlive a reload of the page: session storage ends with the app's window */
const STORAGE_KEY = 'settings-at-app-start'

export interface RestartWait {
  /** Takes each setting's start value as soon as the store that holds it has loaded; called once, at start */
  begin(): void
  /** The ids of the settings that wait now; the same array until one of them changes */
  waitingIds(): readonly string[]
}

/** The start values an earlier load of the page stored, by setting id; none when they cannot be read */
function readStored(): Readonly<Record<string, unknown>> {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '{}')
    if (typeof stored === 'object' && stored !== null && !Array.isArray(stored)) return { ...stored }
    console.warn('[Settings] The stored values of the app start are no object, so they are read afresh')
  } catch (error) {
    console.warn('[Settings] Could not read the values of the app start, so they are read afresh:', error)
  }
  return {}
}

function writeStored(values: Readonly<Record<string, unknown>>): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(values))
  } catch (error) {
    console.warn('[Settings] Could not store the values of the app start:', error)
  }
}

function isSameKind(value: unknown, like: SettingValue): boolean {
  if (typeof like !== 'object') return typeof value === typeof like
  return typeof value === 'object' && value !== null && 'invertX' in value && 'invertY' in value
}

/** Whether a stored entry has a value of the right kind for each part of its setting */
function fits(stored: unknown, fresh: readonly SettingValue[]): stored is readonly SettingValue[] {
  return (
    Array.isArray(stored) && stored.length === fresh.length && fresh.every((like, i) => isSameKind(stored[i], like))
  )
}

function valuesOf(def: SettingDef): readonly SettingValue[] {
  const settings = currentSettings()
  return settingParts(def).map((part) => part.read(settings))
}

/**
 * Compares the settings that need a restart with the values the running app started with. A remote browser
 * and an inset frame can neither change such a setting nor restart the app, so nothing waits there.
 *
 * @param defs - The settings to look at; those that work at once are left out
 */
export function createRestartWait(defs: readonly SettingDef[]): RestartWait {
  const watched = defs.filter((def) => def.restart)
  const atStart = new Map<string, readonly SettingValue[]>()
  let last: readonly string[] = []

  function take(scope: SettingDef['scope']): void {
    const stored = readStored()
    const secretIds = new Set(watched.filter(isSecret).map((def) => def.id))
    for (const def of watched.filter((def) => def.scope === scope)) {
      const fresh = valuesOf(def)
      const kept = isSecret(def) ? undefined : stored[def.id]
      const usable = fits(kept, fresh)
      if (kept !== undefined && !usable) {
        console.warn(`[Settings] The stored start value of ${def.id} is damaged, so it is read afresh`)
      }
      atStart.set(def.id, usable ? kept : fresh)
    }
    const storedRest = Object.fromEntries(Object.entries(stored).filter(([id]) => !secretIds.has(id)))
    const persisted = Object.fromEntries([...atStart].filter(([id]) => !secretIds.has(id)))
    writeStored({ ...storedRest, ...persisted })
  }

  function takeSharedOnceLoaded(): void {
    if (useGlobalSettingsStore.getState().initialized) {
      take('shared')
      return
    }
    const unsubscribe = useGlobalSettingsStore.subscribe(({ initialized }) => {
      if (!initialized) return
      unsubscribe()
      take('shared')
    })
  }

  function waits(def: SettingDef): boolean {
    const start = atStart.get(def.id)
    return start !== undefined && !valuesOf(def).every((value, i) => sameValue(value, start[i]))
  }

  return {
    begin: () => {
      if (isRemoteMode() || isInsetContext()) return
      take('device')
      takeSharedOnceLoaded()
    },
    waitingIds: () => {
      const next = watched.filter(waits).map((def) => def.id)
      if (!shallow(last, next)) last = next
      return last
    },
  }
}

/** The registry's settings that wait for a restart of this app */
export const restartWait = createRestartWait(SETTINGS)

// On load, before anything is drawn, so that no change comes first; tests without a page have no start
if (typeof window !== 'undefined') restartWait.begin()

/** What the drawer's restart button says for a number of waiting changes */
export function restartText(count: number): string {
  return `${count === 1 ? '1 change waits' : `${count} changes wait`} for a restart. Restart now`
}

/** How long a restart waits for a running model-setting save to end */
const MSFS_SAVE_WAIT_MS = 10000

/** Resolves true once no model-setting save is running, false after the bound */
async function msfsUpdatesDone(): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timedOut = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), MSFS_SAVE_WAIT_MS)
  })
  try {
    return await Promise.race([msfsUpdatesSaved().then(() => true), timedOut])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

/** A RealTraffic session that was signed out for the restart; null when none was open */
type ClosedSession = { wasPolling: boolean } | null

/**
 * Signs RealTraffic out and waits until no model setting is saving. RealTraffic can be connected again during
 * that wait, so both are repeated until no session was left to close.
 *
 * @returns Whether the settings can be written now, and the last session closed
 */
async function closeSessionsAndSaves(): Promise<{ ready: boolean; session: ClosedSession }> {
  let session = await useRealTrafficStore.getState().signOut()
  if (!useGlobalSettingsStore.getState().initialized) return { ready: true, session }
  for (;;) {
    if (!(await msfsUpdatesDone())) {
      console.error('[Settings] Not saved before the restart: model settings are still saving')
      return { ready: false, session }
    }
    const newer = await useRealTrafficStore.getState().signOut()
    if (!newer) return { ready: true, session }
    session = newer
  }
}

/**
 * Saves what the host does not have yet of the shared settings. What a save that still runs carries counts as that,
 * since the restart may cut it off; this save is waited for.
 *
 * @returns Whether they are saved; true as well when none have been read, since the store then holds only defaults
 */
async function saveLatest(): Promise<boolean> {
  const { initialized, getSettings } = useGlobalSettingsStore.getState()
  if (!initialized) return true
  try {
    flushPendingGlobalSync()
    await saveToHost(getSettings())
    return true
  } catch (error) {
    console.error(`[Settings] Not saved before the restart: ${error instanceof Error ? error.name : 'unknown error'}`)
    return false
  }
}

const isRealTrafficChosen = () => useGlobalSettingsStore.getState().realtraffic.dataSource === 'realtraffic'

/**
 * Signs RealTraffic back in after a restart that failed, when a session was signed out and RealTraffic is
 * still the chosen source; a session that ends up unwanted, as another source was chosen meanwhile, is closed.
 * Any status but disconnected is the user's own later sign-in, which is left alone.
 */
async function resumeRealTraffic(session: ClosedSession): Promise<void> {
  const { licenseKey } = useGlobalSettingsStore.getState().realtraffic
  if (!session || !licenseKey || !isRealTrafficChosen()) return
  if (useRealTrafficStore.getState().status !== 'disconnected') return
  const signedIn = await useRealTrafficStore.getState().authenticate(licenseKey)
  if (!isRealTrafficChosen()) {
    useRealTrafficStore.getState().disconnect()
    return
  }
  if (signedIn && session.wasPolling) useRealTrafficStore.getState().startPolling()
}

/** Restarts the app as soon as the settings are written; false when either fails */
async function saveAndRestart(): Promise<boolean> {
  if (!(await saveLatest())) return false
  try {
    await restartApp()
    return true
  } catch (error) {
    console.error('[Settings] Could not restart the app:', error)
    return false
  }
}

/**
 * Signs RealTraffic out first, so that what the user changes during the waits is still written. Signing in
 * again after a failure is not waited for, so that the button is free at once.
 */
async function runRestart(): Promise<void> {
  const { ready, session } = await closeSessionsAndSaves()
  if (ready && (await saveAndRestart())) return
  useUIFeedbackStore.getState().showFeedback('Could not restart the app', 'error')
  resumeRealTraffic(session).catch((error: unknown) => {
    console.error('[Settings] Could not sign in to RealTraffic again:', error)
  })
}

let restarting: Promise<void> | null = null

/** Restarts the app once the settings are saved, and tells the user when either fails; a press during it joins it */
export function restartNow(): Promise<void> {
  if (restarting) return restarting
  restarting = runRestart().finally(() => {
    restarting = null
  })
  return restarting
}
