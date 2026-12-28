/**
 * Official scenery as its screen shows it: the airports, the installs and removals under way, and what failed.
 *
 * The store owns the calls to the host, so closing the screen changes nothing. Desktop window only, never persisted;
 * in a remote browser it is never started, and every airport reads as not installed.
 *
 * Two rules keep it in line with the host:
 * - A status answer is dropped, and read again, when anything ended or changed while it was under way.
 * - An install of this page ends by its own call; any other ends by the host's event. The two come in either order,
 *   so the event of an install whose call has ended is awaited, and then ignored.
 */

import { create, type StoreApi } from 'zustand'
import {
  cancelSceneryInstall,
  getSceneryStatus,
  installScenery,
  listenToScenery,
  refreshSceneryList,
  removeScenery,
  type SceneryAirport,
  type SceneryDownload,
  type SceneryDownloadEnd,
  SceneryError,
  type SceneryErrorKind,
  type SceneryProgress,
  type SceneryReadState,
  type SceneryStatus,
} from '@/services/SceneryService'

export interface SceneryFailure {
  /** Null when the call failed outside the host's scenery commands */
  kind: SceneryErrorKind | null
  message: string
}

/** An install that is queued or running */
export interface SceneryJob {
  /** This page's call waits for it. One found at the host, as after a reload, is not the page's own. */
  own: boolean
  /** The host's event of its end has come, and the page's own call has yet to end */
  hasEnded: boolean
  /** The user cancelled it, and the host has not let go of it yet */
  cancelling: boolean
  /** The page knows no more of it: it succeeded, or another install has the airport. The next status answer decides. */
  settled: boolean
  doneBytes: number
  /** Null while it waits for its turn */
  totalBytes: number | null
}

export interface SceneryRemoval {
  /** It succeeded; the next status answer shows the result */
  settled: boolean
}

/** The fetch of the list: `idle` once one has succeeded, `notFetched` before the first */
export type SceneryRefreshState =
  | { phase: 'notFetched' }
  | { phase: 'fetching' }
  | { phase: 'idle' }
  | { phase: 'failed'; error: SceneryFailure }

export type SceneryCardState =
  | 'removing'
  | 'waiting'
  | 'downloading'
  | 'needsNewerApp'
  | 'failed'
  | 'updateAvailable'
  | 'installed'
  | 'notInstalled'

type ByCode<T> = Readonly<Record<string, T>>

export interface SceneryData {
  /** By code: every airport that is listed or installed, or has a job */
  airports: SceneryAirport[]
  /** How the saved list could be read */
  list: SceneryReadState
  /** How the installed versions could be read */
  store: SceneryReadState
  refreshState: SceneryRefreshState
  jobs: ByCode<SceneryJob>
  /** Why the last install failed, until it is retried, the scenery is removed or the airport is no longer listed */
  failures: ByCode<SceneryFailure>
  removals: ByCode<SceneryRemoval>
  /** Whether a status answer has been applied; before that, no airports does not mean there are none */
  hasAnswer: boolean
  /**
   * The airports whose last install by this page has ended before the host's event of it came. One that the host
   * refused at once gets no event, and stays until the next install or event of the airport.
   */
  awaitedEnds: ByCode<true>
}

interface SceneryStore extends SceneryData {
  /** Listens to the host, then reads the status; only the first call does anything */
  start: () => Promise<void>
  /** Fetches the list; ends, without ever failing, when the status read after it has been applied */
  refresh: () => Promise<void>
  /** Installs or updates an airport, unless it has a job or is being removed; a failure goes to `failures` */
  install: (code: string) => Promise<void>
  /** The same as `install` */
  retry: (code: string) => Promise<void>
  /** Installs every listed airport that has no scenery, all at once; never updates */
  installAll: () => void
  cancel: (code: string) => Promise<void>
  /** Removes an airport's scenery. Rejects when that fails; the card is then as before. */
  remove: (code: string) => Promise<void>
  cardState: (code: string) => SceneryCardState
  /** How many airports can be updated and are not busy or failed */
  updateCount: () => number
}

const EMPTY: SceneryData = {
  airports: [],
  list: 'none',
  store: 'none',
  refreshState: { phase: 'notFetched' },
  jobs: {},
  failures: {},
  removals: {},
  hasAnswer: false,
  awaitedEnds: {},
}

const NEW_JOB: SceneryJob = {
  own: false,
  hasEnded: false,
  cancelling: false,
  settled: false,
  doneBytes: 0,
  totalBytes: null,
}

function filterByCode<T>(entries: ByCode<T>, isKept: (code: string, value: T) => boolean): ByCode<T> {
  return Object.fromEntries(Object.entries(entries).filter(([code, value]) => isKept(code, value)))
}

function without<T>(entries: ByCode<T>, code: string): ByCode<T> {
  return filterByCode(entries, (other) => other !== code)
}

function toFailure(error: unknown): SceneryFailure {
  if (error instanceof SceneryError) return { kind: error.kind, message: error.message }
  return { kind: null, message: error instanceof Error ? error.message : String(error) }
}

/** The card of a job whose airport is neither listed nor installed */
function unlistedAirport(code: string): SceneryAirport {
  return {
    code,
    name: code,
    installedVersion: null,
    listedVersion: null,
    listedSize: null,
    updateAvailable: false,
    needsNewerApp: false,
    hasCard: false,
    cab: null,
  }
}

/** The airports with those added that have a job but no row, so that every job can be cancelled */
function withJobRows(
  airports: SceneryAirport[],
  jobs: ByCode<SceneryJob>,
  previous: SceneryAirport[],
): SceneryAirport[] {
  const known = new Set(airports.map(({ code }) => code))
  const missing = Object.keys(jobs).filter((code) => !known.has(code))
  if (missing.length === 0) return airports
  const added = missing.map((code) => previous.find((airport) => airport.code === code) ?? unlistedAirport(code))
  return [...airports, ...added].sort((a, b) => (a.code < b.code ? -1 : 1))
}

/** A job with what the host tells of its bytes, which may be older than what is known */
function withBytes(job: SceneryJob, { doneBytes, totalBytes }: Pick<SceneryDownload, 'doneBytes' | 'totalBytes'>) {
  return { ...job, doneBytes: Math.max(job.doneBytes, doneBytes), totalBytes: totalBytes ?? job.totalBytes }
}

function mergeJobs(jobs: ByCode<SceneryJob>, downloads: SceneryDownload[]): ByCode<SceneryJob> {
  // The host leaves a cancelled job out of its answer before the job has ended
  const running = filterByCode(jobs, (_code, job) => !job.settled && (job.own || job.cancelling))
  const listed = downloads.map((download) => {
    const known = jobs[download.code]
    return [download.code, withBytes(known && !known.settled ? known : NEW_JOB, download)]
  })
  return { ...running, ...Object.fromEntries(listed) }
}

function mergeStatus(data: SceneryData, status: SceneryStatus): Partial<SceneryData> {
  const jobs = mergeJobs(data.jobs, status.downloads)
  const listed = new Set(status.airports.filter((row) => row.listedVersion !== null).map(({ code }) => code))
  return {
    airports: withJobRows(status.airports, jobs, data.airports),
    list: status.list,
    store: status.store,
    jobs,
    failures: filterByCode(data.failures, (code) => !jobs[code] && (status.list !== 'ok' || listed.has(code))),
    removals: filterByCode(data.removals, (_code, removal) => !removal.settled),
    hasAnswer: true,
  }
}

function setJob(data: SceneryData, code: string, change: Partial<SceneryJob>): Partial<SceneryData> {
  const job = data.jobs[code]
  return job ? { jobs: { ...data.jobs, [code]: { ...job, ...change } } } : {}
}

function startJob(data: SceneryData, code: string): Partial<SceneryData> {
  const jobs = { ...data.jobs, [code]: { ...NEW_JOB, own: true } }
  return {
    jobs,
    airports: withJobRows(data.airports, jobs, []),
    failures: without(data.failures, code),
    awaitedEnds: without(data.awaitedEnds, code),
  }
}

/** Holds the card of a job that succeeded until the next answer, and drops one that did not; a cancelled one never fails */
function endJob(data: SceneryData, code: string, failure: SceneryFailure | null): Partial<SceneryData> {
  if (!failure) return { ...setJob(data, code, { settled: true }), failures: without(data.failures, code) }
  const jobs = without(data.jobs, code)
  const isCancelled = failure.kind === 'cancelled' || data.jobs[code]?.cancelling
  return isCancelled ? { jobs } : { jobs, failures: { ...data.failures, [code]: failure } }
}

/** The outcome of the page's own call */
function endOwnJob(data: SceneryData, code: string, failure: SceneryFailure | null): Partial<SceneryData> {
  // The host has another install of the airport, or had one a moment ago: the next answer tells
  if (failure?.kind === 'alreadyDownloading') {
    return setJob(data, code, { own: false, cancelling: false, settled: true })
  }
  const end = endJob(data, code, failure)
  return data.jobs[code]?.hasEnded ? end : { ...end, awaitedEnds: { ...data.awaitedEnds, [code]: true } }
}

function applyEnd(data: SceneryData, { code, error }: SceneryDownloadEnd): Partial<SceneryData> {
  const job = data.jobs[code]
  const awaitedEnds = without(data.awaitedEnds, code)
  if (job?.own) return { ...setJob(data, code, { hasEnded: true }), awaitedEnds }
  if (!job && data.awaitedEnds[code]) return { awaitedEnds }
  return endJob(data, code, error)
}

function applyProgress(data: SceneryData, progress: SceneryProgress): Partial<SceneryData> {
  const job = data.jobs[progress.code]
  return job ? setJob(data, progress.code, withBytes(job, progress)) : {}
}

function restingState(airport: SceneryAirport | undefined, hasFailed: boolean): SceneryCardState {
  if (airport?.needsNewerApp) return 'needsNewerApp'
  if (hasFailed) return 'failed'
  if (airport?.updateAvailable) return 'updateAvailable'
  return airport?.installedVersion ? 'installed' : 'notInstalled'
}

export function cardStateOf(data: SceneryData, code: string): SceneryCardState {
  if (data.removals[code]) return 'removing'
  const job = data.jobs[code]
  if (job) return job.totalBytes === null ? 'waiting' : 'downloading'
  const airport = data.airports.find((row) => row.code === code)
  return restingState(airport, code in data.failures)
}

/** Whether `installAll` takes the airport */
export function canInstallWithAll(data: SceneryData, airport: SceneryAirport): boolean {
  if (airport.installedVersion !== null || airport.listedVersion === null) return false
  const state = cardStateOf(data, airport.code)
  return state === 'notInstalled' || state === 'failed'
}

/** Reads the status, one read at a time, and hands on only answers that nothing has overtaken */
function createStatusReader(apply: (status: SceneryStatus) => void) {
  let reading: Promise<SceneryFailure | null> | null = null
  let isOvertaken = false

  async function readUntilCurrent(): Promise<SceneryFailure | null> {
    for (;;) {
      isOvertaken = false
      let status: SceneryStatus | null = null
      let failure: SceneryFailure | null = null
      try {
        status = await getSceneryStatus()
      } catch (error) {
        console.error('[sceneryStore] Failed to read the scenery status:', error)
        failure = toFailure(error)
      }
      if (isOvertaken) continue
      // Before the answer is applied, so that a request made from here on starts a new read
      reading = null
      if (status) apply(status)
      return failure
    }
  }

  return {
    isReading: () => reading !== null,
    /** Reads what the host has from now on; gives why that failed, once the answer has been applied */
    request(): Promise<SceneryFailure | null> {
      if (reading) isOvertaken = true
      else reading = readUntilCurrent()
      return reading
    },
  }
}

type StoreAccess = Pick<StoreApi<SceneryStore>, 'getState' | 'setState'>
type StatusReader = ReturnType<typeof createStatusReader>

/** What keeps the store in line with the host: the listeners, the status reads and the fetch of the list */
function createFollowing({ getState, setState }: StoreAccess, reader: StatusReader) {
  let started: Promise<void> | null = null
  let refreshing: Promise<void> | null = null

  async function listenAndRead(): Promise<void> {
    try {
      await listenToScenery({
        onProgress: (progress) => {
          setState((data) => applyProgress(data, progress))
          if (!getState().jobs[progress.code] && !reader.isReading()) void reader.request()
        },
        onEnded: (end) => {
          setState((data) => applyEnd(data, end))
          void reader.request()
        },
        onChanged: () => void reader.request(),
      })
    } catch (error) {
      console.error('[sceneryStore] Scenery downloads will show no progress; listening failed:', error)
    }
    await reader.request()
  }

  async function fetchAndRead(): Promise<void> {
    setState({ refreshState: { phase: 'fetching' } })
    await getState().start()
    let failure: SceneryFailure | null
    try {
      await refreshSceneryList()
      failure = await reader.request()
    } catch (error) {
      console.warn('[sceneryStore] Failed to fetch the scenery list:', error)
      failure = toFailure(error)
    }
    refreshing = null
    setState({ refreshState: failure ? { phase: 'failed', error: failure } : { phase: 'idle' } })
  }

  return {
    start: () => {
      started ??= listenAndRead()
      return started
    },
    refresh: () => {
      refreshing ??= fetchAndRead()
      return refreshing
    },
  }
}

/** What the user can do with the scenery of an airport */
function createActions({ getState, setState }: StoreAccess, reader: StatusReader) {
  async function install(code: string): Promise<void> {
    if (getState().jobs[code] || getState().removals[code]) return
    setState((data) => startJob(data, code))
    let failure: SceneryFailure | null = null
    try {
      await installScenery(code)
    } catch (error) {
      failure = toFailure(error)
      if (failure.kind === null) console.error(`[sceneryStore] Failed to install the scenery of ${code}:`, error)
    }
    setState((data) => endOwnJob(data, code, failure))
    void reader.request()
  }

  function installAll(): void {
    const data = getState()
    // None waits for another: the host queues them, also when the page reloads
    for (const airport of data.airports) if (canInstallWithAll(data, airport)) void install(airport.code)
  }

  async function cancel(code: string): Promise<void> {
    const job = getState().jobs[code]
    if (!job || job.settled || job.cancelling) return
    setState((data) => setJob(data, code, { cancelling: true }))
    try {
      await cancelSceneryInstall(code)
    } catch (error) {
      console.error(`[sceneryStore] Failed to cancel the download of ${code}:`, error)
      setState((data) => setJob(data, code, { cancelling: false }))
    }
  }

  async function remove(code: string): Promise<void> {
    if (getState().removals[code]) return
    setState((data) => ({ removals: { ...data.removals, [code]: { settled: false } } }))
    try {
      await removeScenery(code)
      setState((data) => ({
        removals: { ...data.removals, [code]: { settled: true } },
        failures: without(data.failures, code),
      }))
    } catch (error) {
      setState((data) => ({ removals: without(data.removals, code) }))
      throw error
    } finally {
      void reader.request()
    }
  }

  return { install, retry: install, installAll, cancel, remove }
}

/** A store of its own state and calls; the app uses `useSceneryStore` */
export function createSceneryStore() {
  return create<SceneryStore>((setState, getState) => {
    const reader = createStatusReader((status) => setState((data) => mergeStatus(data, status)))
    const access = { getState, setState }
    return {
      ...EMPTY,
      ...createFollowing(access, reader),
      ...createActions(access, reader),
      cardState: (code) => cardStateOf(getState(), code),
      updateCount: () => {
        const data = getState()
        return data.airports.filter(({ code }) => cardStateOf(data, code) === 'updateAvailable').length
      },
    }
  })
}

export const useSceneryStore = createSceneryStore()
