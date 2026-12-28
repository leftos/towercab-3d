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
  /** The list gives the airport a tower cab, with its author when it names one; null without a cab */
  cab: { author: string | null } | null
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

/** How an install ended: without an error when the listed version or a newer one is installed */
export interface SceneryDownloadEnd {
  code: string
  error: { kind: SceneryErrorKind; message: string } | null
}

export interface SceneryChange {
  code: string
}

/** What to do on each event of the host */
export interface SceneryHandlers {
  /** Every few percent and at the end of a download */
  onProgress: (progress: SceneryProgress) => void
  /** Once for every install the host took on, after the host has let go of it */
  onEnded: (end: SceneryDownloadEnd) => void
  /** An airport's installed version is another one than before, or gone */
  onChanged: (change: SceneryChange) => void
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** The form in which the host sends an error */
function isHostError(error: unknown): error is { kind: SceneryErrorKind; message: string } {
  return isRecord(error) && typeof error.kind === 'string' && typeof error.message === 'string'
}

function isChange(payload: unknown): payload is SceneryChange {
  return isRecord(payload) && typeof payload.code === 'string'
}

function isDownloadEnd(payload: unknown): payload is SceneryDownloadEnd {
  return isRecord(payload) && isChange(payload) && (payload.error === null || isHostError(payload.error))
}

function isProgress(payload: unknown): payload is SceneryProgress {
  if (!isRecord(payload) || !isChange(payload)) return false
  return [payload.progress, payload.doneBytes, payload.totalBytes].every(Number.isFinite)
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

type Listen = typeof import('@tauri-apps/api/event')['listen']

/** Passes on the payloads of one event that have the expected shape */
function listenTo<T>(
  listen: Listen,
  event: string,
  isExpected: (payload: unknown) => payload is T,
  handle: (payload: T) => void,
): Promise<() => void> {
  return listen<unknown>(event, ({ payload }) => {
    if (isExpected(payload)) handle(payload)
    else console.error(`[SceneryService] Ignoring a ${event} event with an unexpected payload:`, payload)
  })
}

/**
 * Listens to what the host tells about the scenery of every airport
 *
 * Resolves once all listeners stand. When one cannot be registered, none is left and the call fails.
 * @returns A function that removes the listeners
 */
export async function listenToScenery(handlers: SceneryHandlers): Promise<() => void> {
  requireHost()
  const { listen } = await import('@tauri-apps/api/event')
  const listeners = await Promise.allSettled([
    listenTo(listen, 'scenery-progress', isProgress, handlers.onProgress),
    listenTo(listen, 'scenery-download-ended', isDownloadEnd, handlers.onEnded),
    listenTo(listen, 'scenery-changed', isChange, handlers.onChanged),
  ])
  const stop = () => {
    for (const listener of listeners) if (listener.status === 'fulfilled') listener.value()
  }
  const refused = listeners.find((listener) => listener.status === 'rejected')
  if (refused) {
    stop()
    throw refused.reason
  }
  return stop
}

/**
 * Installs an airport's scenery, or updates it to the listed version
 *
 * Fails as `cancelled` when `cancelSceneryInstall` or `removeScenery` is called for the airport
 * before the scenery is installed, also when the host does not know of the install yet.
 * @param code Airport code, such as KSFO
 */
export async function installScenery(code: string): Promise<void> {
  requireHost()
  if (starting.has(code)) {
    throw new SceneryError('alreadyDownloading', "This airport's scenery is already downloading")
  }
  const start = new AbortController()
  starting.set(code, start)
  try {
    const { invoke } = await untilAborted(loadHost(), start.signal)
    start.signal.throwIfAborted()
    // From here to the call nothing else runs, so a cancel finds the install here or at the host
    starting.delete(code)
    await send<void>(invoke, 'scenery_install', { code })
  } finally {
    if (starting.get(code) === start) starting.delete(code)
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
