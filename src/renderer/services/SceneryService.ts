/**
 * Official airport scenery on the host: what is listed and installed, and the commands to refresh
 * the list, to install, cancel, update and remove an airport's scenery, and to get its card picture.
 *
 * Desktop only. In a remote browser every call fails as `notAvailable`.
 */

import { isTauri } from '@/utils/tauriApi'

/** Why a scenery command failed */
export type SceneryErrorKind =
  | 'unavailable'
  | 'untrusted'
  | 'damaged'
  | 'notListed'
  | 'needsNewerApp'
  | 'alreadyDownloading'
  | 'notAvailable'
  | 'cancelled'
  | 'disk'

/** A failed scenery command, with a message fit for a user */
export class SceneryError extends Error {
  readonly kind: SceneryErrorKind

  constructor(kind: SceneryErrorKind, message: string) {
    super(message)
    this.name = 'SceneryError'
    this.kind = kind
  }
}

/**
 * How a part of the store could be read: `none` when nothing is there yet, or a list that a
 * refresh replaces; `unreadable` when something is there that could not be read, or only in part
 */
export type SceneryReadState = 'ok' | 'none' | 'unreadable'

export interface SceneryAirport {
  code: string
  /** The listed name, or the code when the airport is not listed */
  name: string
  /** Three numbers, such as `1.10.0`: compare them only as numbers */
  installedVersion: string | null
  listedVersion: string | null
  /** Bytes of all listed files */
  listedSize: number | null
  updateAvailable: boolean
  /** This app cannot draw the listed version, and refuses to install it */
  needsNewerApp: boolean
  /** The list gives a picture for the airport's card, which `sceneryCard` gets */
  hasCard: boolean
}

/** An install that is queued or running */
export interface SceneryDownload {
  code: string
  doneBytes: number
  /** Null before the first bytes arrive */
  totalBytes: number | null
}

export interface SceneryStatus {
  /** Every airport that is listed or installed, by code */
  airports: SceneryAirport[]
  /** The installed versions */
  store: SceneryReadState
  /** The saved list */
  list: SceneryReadState
  downloads: SceneryDownload[]
}

export interface SceneryProgress {
  code: string
  /** Percent, 0 to 100 */
  progress: number
  doneBytes: number
  totalBytes: number
}

/** The form in which the host sends an error */
function isHostError(error: unknown): error is { kind: SceneryErrorKind; message: string } {
  return typeof error === 'object' && error !== null && 'kind' in error && 'message' in error
}

function requireHost(): void {
  if (!isTauri()) {
    throw new SceneryError('notAvailable', 'Scenery downloads are not available in this version')
  }
}

function loadHost() {
  return import('@tauri-apps/api/core')
}

type Invoke = Awaited<ReturnType<typeof loadHost>>['invoke']

async function send<T>(invoke: Invoke, command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(command, args)
  } catch (error) {
    throw isHostError(error) ? new SceneryError(error.kind, error.message) : error
  }
}

async function callHost<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  requireHost()
  const { invoke } = await loadHost()
  return send<T>(invoke, command, args)
}

/** What is listed, installed and being installed. Needs no network. */
export async function getSceneryStatus(): Promise<SceneryStatus> {
  return callHost<SceneryStatus>('scenery_status')
}

/** Fetches the list of official scenery */
export async function refreshSceneryList(): Promise<void> {
  return callHost<void>('scenery_refresh')
}

/** The installs the host does not know of yet, by airport code */
const starting = new Map<string, AbortController>()

/** Ends an install the host does not know of yet; false when there is none */
function callOffStart(code: string): boolean {
  const start = starting.get(code)
  if (!start) return false
  starting.delete(code)
  start.abort(new SceneryError('cancelled', 'The download was cancelled'))
  return true
}

/** The outcome of `work`, or the signal's reason as soon as it is aborted */
function untilAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    work.then(resolve, reject)
  })
}

/** Passes on an airport's progress until the function it gives is called */
async function listenToProgress(code: string, onProgress?: (progress: SceneryProgress) => void): Promise<() => void> {
  if (!onProgress) return () => {}
  const { listen } = await import('@tauri-apps/api/event')
  return listen<SceneryProgress>('scenery-progress', ({ payload }) => {
    if (payload.code === code) onProgress(payload)
  })
}

/**
 * Installs an airport's scenery, or updates it to the listed version
 *
 * Fails as `cancelled` when `cancelSceneryInstall` or `removeScenery` is called for the airport
 * before the scenery is installed, also when the host does not know of the install yet.
 * @param code Airport code, such as KSFO
 * @param onProgress Called every few percent and at the end of the download
 */
export async function installScenery(code: string, onProgress?: (progress: SceneryProgress) => void): Promise<void> {
  requireHost()
  if (starting.has(code)) {
    throw new SceneryError('alreadyDownloading', "This airport's scenery is already downloading")
  }
  const start = new AbortController()
  starting.set(code, start)
  const listening = listenToProgress(code, onProgress)
  try {
    const [{ invoke }] = await untilAborted(Promise.all([loadHost(), listening]), start.signal)
    start.signal.throwIfAborted()
    // From here to the call nothing else runs, so a cancel finds the install here or at the host
    starting.delete(code)
    await send<void>(invoke, 'scenery_install', { code })
  } finally {
    if (starting.get(code) === start) starting.delete(code)
    listening.then(
      (unlisten) => unlisten(),
      (error) => console.warn('[SceneryService] No progress listener to remove:', error),
    )
  }
}

/** Stops an airport's install, if there is one; the pending `installScenery` tells how it ended */
export async function cancelSceneryInstall(code: string): Promise<void> {
  if (callOffStart(code)) return
  return callHost<void>('scenery_cancel', { code })
}

/**
 * The address of an airport's card picture, for an `<img>`
 *
 * The host fetches the picture when it does not have the one the list names. Fails as `notListed`
 * when the list has none for the airport.
 * @param code Airport code, such as KSFO
 */
export async function sceneryCard(code: string): Promise<string> {
  const path = await callHost<string>('scenery_card', { code })
  const { convertFileSrc } = await loadHost()
  return convertFileSrc(path)
}

/** Stops an airport's install, if there is one, and removes its scenery */
export async function removeScenery(code: string): Promise<void> {
  callOffStart(code)
  return callHost<void>('scenery_remove', { code })
}
