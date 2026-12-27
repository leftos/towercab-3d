import { beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  SceneryAirport,
  SceneryDownload,
  SceneryErrorKind,
  SceneryHandlers,
  SceneryStatus,
} from '@/services/SceneryService'
import { SceneryError } from '@/services/SceneryService'
import { createSceneryStore } from '@/stores/sceneryStore'

const host = vi.hoisted(() => ({
  listenToScenery: vi.fn<(handlers: SceneryHandlers) => Promise<() => void>>(),
  getSceneryStatus: vi.fn<() => Promise<SceneryStatus>>(),
  refreshSceneryList: vi.fn<() => Promise<void>>(),
  installScenery: vi.fn<(code: string) => Promise<void>>(),
  cancelSceneryInstall: vi.fn<(code: string) => Promise<void>>(),
  removeScenery: vi.fn<(code: string) => Promise<void>>(),
}))

vi.mock('@/services/SceneryService', async (importActual) => ({
  ...(await importActual<typeof import('@/services/SceneryService')>()),
  ...host,
}))

/** The calls to the host that wait for the test to settle them, oldest first */
interface Pending<T> {
  resolve: (value: T) => void
  reject: (error: unknown) => void
}

function pendingCalls<T>(call: { mockImplementation: (fake: () => Promise<T>) => unknown }): Pending<T>[] {
  const calls: Pending<T>[] = []
  call.mockImplementation(
    () =>
      new Promise<T>((resolve, reject) => {
        calls.push({ resolve, reject })
      }),
  )
  return calls
}

/** As many turns as anything pending could need */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 40; turn++) await Promise.resolve()
}

function next<T>(calls: Pending<T>[]): Pending<T> {
  const call = calls.shift()
  if (!call) throw new Error('The store made no such call')
  return call
}

let store: ReturnType<typeof createSceneryStore>
let listening: Pending<() => void>[]
let reads: Pending<SceneryStatus>[]
let refreshes: Pending<void>[]
let installs: Pending<void>[]
let removes: Pending<void>[]

beforeEach(() => {
  vi.restoreAllMocks()
  for (const call of Object.values(host)) call.mockReset()
  listening = pendingCalls(host.listenToScenery)
  reads = pendingCalls(host.getSceneryStatus)
  refreshes = pendingCalls(host.refreshSceneryList)
  installs = pendingCalls(host.installScenery)
  removes = pendingCalls(host.removeScenery)
  host.cancelSceneryInstall.mockResolvedValue(undefined)
  store = createSceneryStore()
})

function airport(code: string, more: Partial<SceneryAirport> = {}): SceneryAirport {
  return {
    code,
    name: `Name of ${code}`,
    installedVersion: null,
    listedVersion: '1.0.0',
    listedSize: 100,
    updateAvailable: false,
    needsNewerApp: false,
    hasCard: false,
    ...more,
  }
}

const installed = (code: string) => airport(code, { installedVersion: '1.0.0' })
const outdated = (code: string) =>
  airport(code, { installedVersion: '1.0.0', listedVersion: '1.1.0', updateAvailable: true })
const waiting = (code: string): SceneryDownload => ({ code, doneBytes: 0, totalBytes: null })
const running = (code: string, doneBytes = 10): SceneryDownload => ({ code, doneBytes, totalBytes: 100 })

function status(airports: SceneryAirport[], more: Partial<SceneryStatus> = {}): SceneryStatus {
  return { airports, store: 'ok', list: 'ok', downloads: [], ...more }
}

const failure = (kind: SceneryErrorKind) => ({ kind, message: `It is ${kind}` })
const hostError = (kind: SceneryErrorKind) => new SceneryError(kind, failure(kind).message)
const cardState = (code: string) => store.getState().cardState(code)

/** The host's answer to the oldest status read */
async function answer(...args: Parameters<typeof status>): Promise<void> {
  next(reads).resolve(status(...args))
  await settle()
}

/** The same answer to every read, until the store asks for no more */
async function answerAll(...args: Parameters<typeof status>): Promise<void> {
  while (reads.length > 0) await answer(...args)
}

/** What the store hears from the host */
const events = () => host.listenToScenery.mock.calls[0][0]

async function ended(code: string, error: SceneryErrorKind | null): Promise<void> {
  events().onEnded({ code, error: error && failure(error) })
  await settle()
}

async function progress(code: string, doneBytes: number): Promise<void> {
  events().onProgress({ code, progress: doneBytes, doneBytes, totalBytes: 100 })
  await settle()
}

async function resolve(calls: Pending<void>[]): Promise<void> {
  next(calls).resolve()
  await settle()
}

async function reject(calls: Pending<void>[], kind: SceneryErrorKind): Promise<void> {
  next(calls).reject(hostError(kind))
  await settle()
}

/** A started store with its first answer */
async function startWith(...args: Parameters<typeof status>): Promise<void> {
  void store.getState().start()
  next(listening).resolve(() => {})
  await settle()
  await answer(...args)
}

async function installOwn(code: string): Promise<void> {
  void store.getState().install(code)
  await settle()
}

describe('start', () => {
  it('reads the status once the listeners stand, however often it is called', async () => {
    void store.getState().start()
    void store.getState().start()
    await settle()
    expect(reads).toHaveLength(0)
    next(listening).resolve(() => {})
    await settle()
    expect(reads).toHaveLength(1)
    expect(store.getState().hasAnswer).toBe(false)
    await answer([airport('KSFO')])
    expect(store.getState().hasAnswer).toBe(true)
    expect(host.listenToScenery).toHaveBeenCalledOnce()
    expect(host.getSceneryStatus).toHaveBeenCalledOnce()
  })

  it('logs listeners that fail, and still reads the status', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    void store.getState().start()
    next(listening).reject(new Error('no listener'))
    await settle()
    await answer([installed('KSFO')])
    expect(logged).toHaveBeenCalledOnce()
    expect(cardState('KSFO')).toBe('installed')
  })

  it('logs a read that fails, and reads again at the next event', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    void store.getState().start()
    next(listening).resolve(() => {})
    await settle()
    next(reads).reject(hostError('disk'))
    await settle()
    expect(logged).toHaveBeenCalledOnce()
    expect(store.getState()).toMatchObject({ hasAnswer: false, refreshState: { phase: 'notFetched' } })
    events().onChanged({ code: 'KSFO' })
    await answer([installed('KSFO')])
    expect(cardState('KSFO')).toBe('installed')
  })
})

describe('a download the page did not start', () => {
  beforeEach(() => startWith([airport('KLAX'), airport('KSFO')], { downloads: [waiting('KLAX'), running('KSFO')] }))

  it('shows after a reload, waiting or downloading, and can be cancelled', async () => {
    expect(cardState('KSFO')).toBe('downloading')
    expect(cardState('KLAX')).toBe('waiting')
    void store.getState().cancel('KLAX')
    void store.getState().cancel('KSFO')
    expect(host.cancelSceneryInstall.mock.calls).toEqual([['KLAX'], ['KSFO']])
  })

  it('an answer read while it ended is dropped, and its failure stays', async () => {
    events().onChanged({ code: 'KOAK' })
    await ended('KSFO', 'damaged')
    expect(cardState('KSFO')).toBe('failed')
    await answer([airport('KSFO')], { downloads: [running('KSFO')] })
    expect(cardState('KSFO')).toBe('failed')
    expect(reads).toHaveLength(1)
    await answer([airport('KSFO')])
    expect(cardState('KSFO')).toBe('failed')
    expect(store.getState().failures.KSFO).toEqual(failure('damaged'))
  })

  it('stays downloading after its end until the next answer shows it installed', async () => {
    await ended('KSFO', null)
    expect(cardState('KSFO')).toBe('downloading')
    await answer([installed('KSFO')])
    expect(cardState('KSFO')).toBe('installed')
  })

  it('goes back to the state before when it was cancelled', async () => {
    await ended('KSFO', 'cancelled')
    expect(cardState('KSFO')).toBe('notInstalled')
    expect(store.getState().failures).toEqual({})
  })

  it('goes back to the state before when it failed with its cancel under way', async () => {
    void store.getState().cancel('KSFO')
    await ended('KSFO', 'damaged')
    expect(cardState('KSFO')).toBe('notInstalled')
    expect(store.getState().failures).toEqual({})
  })

  it('that failed before the page knew of it still shows its failure', async () => {
    await ended('KOAK', 'damaged')
    expect(store.getState().failures).toEqual({ KOAK: failure('damaged') })
  })

  it('stays with its cancel under way, until it has ended, when an answer no longer lists it', async () => {
    void store.getState().cancel('KSFO')
    events().onChanged({ code: 'KOAK' })
    await answer([airport('KSFO')])
    expect(cardState('KSFO')).toBe('downloading')
    expect(store.getState().jobs.KSFO.cancelling).toBe(true)
    await ended('KSFO', 'cancelled')
    expect(cardState('KSFO')).toBe('notInstalled')
  })

  it('never goes back to fewer bytes', async () => {
    await progress('KSFO', 45)
    events().onChanged({ code: 'KOAK' })
    await answer([airport('KSFO')], { downloads: [running('KSFO', 40)] })
    expect(store.getState().jobs.KSFO).toMatchObject({ doneBytes: 45, totalBytes: 100 })
  })

  it('asks for a read when its progress is the first that is heard of it, unless one is running', async () => {
    await progress('KOAK', 5)
    await progress('KOAK', 10)
    expect(host.getSceneryStatus).toHaveBeenCalledTimes(2)
    await answer([airport('KOAK')], { downloads: [running('KOAK')] })
    expect(cardState('KOAK')).toBe('downloading')
    expect(reads).toHaveLength(0)
  })
})

describe('a download of the page', () => {
  beforeEach(() => startWith([airport('KSFO'), outdated('KLAX')]))

  it('ends by its call: the event before a failure changes nothing', async () => {
    await installOwn('KSFO')
    expect(cardState('KSFO')).toBe('waiting')
    await progress('KSFO', 20)
    await ended('KSFO', 'damaged')
    expect(cardState('KSFO')).toBe('downloading')
    expect(store.getState().failures).toEqual({})
    await reject(installs, 'damaged')
    expect(cardState('KSFO')).toBe('failed')
    expect(store.getState().failures).toEqual({ KSFO: failure('damaged') })
  })

  it('a late event of the failed one leaves the retry alone', async () => {
    await installOwn('KSFO')
    await reject(installs, 'damaged')
    void store.getState().retry('KSFO')
    expect(cardState('KSFO')).toBe('waiting')
    await ended('KSFO', 'damaged')
    expect(cardState('KSFO')).toBe('waiting')
    expect(store.getState().failures).toEqual({})
    expect(host.installScenery).toHaveBeenCalledTimes(2)
  })

  const END_ORDERS: Record<string, readonly ('call' | 'event' | 'answers')[]> = {
    'its call first': ['call', 'event', 'answers'],
    'its call first, and an answer before its event': ['call', 'answers', 'event', 'answers'],
    'its event first': ['event', 'call', 'answers'],
  }
  const OUTCOMES = [
    ['succeeds', null, false, 'installed', {}],
    ['fails', 'damaged', false, 'failed', { KSFO: failure('damaged') }],
    ['fails after a cancel', 'damaged', true, 'notInstalled', {}],
  ] as const

  it.each(
    Object.entries(END_ORDERS).flatMap(([order, steps]) => OUTCOMES.map((outcome) => [order, ...outcome, steps] as const)),
  )('that ends, %s, and %s, ends once, and a later failure from elsewhere still shows', async (...row) => {
    const [, , error, isCancelled, state, failures, steps] = row
    await installOwn('KSFO')
    if (isCancelled) await store.getState().cancel('KSFO')
    const run = {
      call: () => (error ? reject(installs, error) : resolve(installs)),
      event: () => ended('KSFO', error),
      answers: () => answerAll([error ? airport('KSFO') : installed('KSFO')]),
    }
    for (const step of steps) await run[step]()
    expect(cardState('KSFO')).toBe(state)
    expect(store.getState().failures).toEqual(failures)
    await ended('KSFO', 'unavailable')
    expect(store.getState().failures).toEqual({ KSFO: failure('unavailable') })
  })

  it('that was refused, and so gets no event, leaves the next one its own end', async () => {
    await installOwn('KSFO')
    await reject(installs, 'notAvailable')
    expect(store.getState().failures).toEqual({ KSFO: failure('notAvailable') })
    await installOwn('KSFO')
    await store.getState().cancel('KSFO')
    await reject(installs, 'damaged')
    await ended('KSFO', 'damaged')
    expect(cardState('KSFO')).toBe('notInstalled')
    expect(store.getState().failures).toEqual({})
  })

  it('that was refused is forgotten when the next one finds the airport taken', async () => {
    await installOwn('KSFO')
    await reject(installs, 'notAvailable')
    await installOwn('KSFO')
    await reject(installs, 'alreadyDownloading')
    await answerAll([airport('KSFO')])
    await ended('KSFO', 'damaged')
    expect(store.getState().failures).toEqual({ KSFO: failure('damaged') })
  })

  it('goes back to the state before after a cancel, which can be given once', async () => {
    await installOwn('KSFO')
    void store.getState().cancel('KSFO')
    void store.getState().cancel('KSFO')
    expect(store.getState().jobs.KSFO.cancelling).toBe(true)
    expect(cardState('KSFO')).toBe('waiting')
    expect(host.cancelSceneryInstall).toHaveBeenCalledOnce()
    await reject(installs, 'cancelled')
    expect(cardState('KSFO')).toBe('notInstalled')
    expect(store.getState().failures).toEqual({})
  })

  it('goes back to the state before when it failed with its cancel under way', async () => {
    await installOwn('KLAX')
    void store.getState().cancel('KLAX')
    await reject(installs, 'unavailable')
    expect(cardState('KLAX')).toBe('updateAvailable')
    expect(store.getState().failures).toEqual({})
  })

  it('stays when an answer does not list it yet', async () => {
    await installOwn('KSFO')
    events().onChanged({ code: 'KOAK' })
    await answer([airport('KSFO')])
    expect(cardState('KSFO')).toBe('waiting')
  })

  it('shows installed when it was cancelled too late', async () => {
    await installOwn('KSFO')
    void store.getState().cancel('KSFO')
    await resolve(installs)
    expect(cardState('KSFO')).toBe('waiting')
    await answer([installed('KSFO')])
    expect(cardState('KSFO')).toBe('installed')
  })

  it('leaves the update available when an update was cancelled', async () => {
    await installOwn('KLAX')
    void store.getState().cancel('KLAX')
    await reject(installs, 'cancelled')
    expect(cardState('KLAX')).toBe('updateAvailable')
  })

  it('that the host had already becomes the one the host has', async () => {
    await installOwn('KSFO')
    void store.getState().cancel('KSFO')
    await reject(installs, 'alreadyDownloading')
    expect(store.getState().jobs.KSFO).toMatchObject({ own: false, cancelling: false })
    await answer([airport('KSFO')], { downloads: [running('KSFO')] })
    expect(cardState('KSFO')).toBe('downloading')
    await ended('KSFO', null)
    expect(cardState('KSFO')).toBe('downloading')
    await answer([installed('KSFO')])
    expect(cardState('KSFO')).toBe('installed')
  })

  it('that the host had already, but has no more, goes back to the state before', async () => {
    await installOwn('KSFO')
    await reject(installs, 'alreadyDownloading')
    await answer([airport('KSFO')])
    expect(cardState('KSFO')).toBe('notInstalled')
    expect(store.getState().failures).toEqual({})
  })

  it('starts once, and not during a removal', async () => {
    await installOwn('KSFO')
    await installOwn('KSFO')
    void store.getState().remove('KLAX')
    await installOwn('KLAX')
    expect(host.installScenery.mock.calls).toEqual([['KSFO']])
  })

  it('has a card, named by its code, for an airport without a row', async () => {
    await installOwn('KOAK')
    const names = store.getState().airports.map(({ code, name }) => [code, name])
    expect(names).toEqual([
      ['KLAX', 'Name of KLAX'],
      ['KOAK', 'KOAK'],
      ['KSFO', 'Name of KSFO'],
    ])
    void store.getState().cancel('KOAK')
    expect(host.cancelSceneryInstall).toHaveBeenCalledExactlyOnceWith('KOAK')
  })

  it('can be cancelled again when the cancel did not reach the host', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    host.cancelSceneryInstall.mockRejectedValueOnce(new Error('no host'))
    await installOwn('KSFO')
    await store.getState().cancel('KSFO')
    expect(store.getState().jobs.KSFO.cancelling).toBe(false)
  })

  it('that fails outside the host shows the message of the error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await installOwn('KSFO')
    next(installs).reject(new Error('no host'))
    await settle()
    expect(store.getState().failures.KSFO).toEqual({ kind: null, message: 'no host' })
  })
})

describe('remove', () => {
  it('shows removing throughout, also over a download it cancels', async () => {
    await startWith([airport('KSFO')])
    await installOwn('KSFO')
    void store.getState().remove('KSFO')
    expect(cardState('KSFO')).toBe('removing')
    await reject(installs, 'cancelled')
    events().onChanged({ code: 'KSFO' })
    await answer([installed('KSFO')])
    await answer([installed('KSFO')])
    expect(cardState('KSFO')).toBe('removing')
    await resolve(removes)
    expect(cardState('KSFO')).toBe('removing')
    await answer([airport('KSFO')])
    expect(cardState('KSFO')).toBe('notInstalled')
  })

  it('that fails gives the page the error, and the card its state', async () => {
    await startWith([installed('KSFO')])
    const removal = store.getState().remove('KSFO')
    const error = hostError('disk')
    next(removes).reject(error)
    await expect(removal).rejects.toBe(error)
    expect(cardState('KSFO')).toBe('installed')
    expect(store.getState().failures).toEqual({})
  })

  it('that fails reads the status again', async () => {
    await startWith([installed('KSFO')])
    store
      .getState()
      .remove('KSFO')
      .catch(() => {})
    await reject(removes, 'disk')
    expect(reads).toHaveLength(1)
    await answer([airport('KSFO')])
    expect(cardState('KSFO')).toBe('notInstalled')
  })

  it('forgets the failure of an update', async () => {
    await startWith([outdated('KSFO')])
    await installOwn('KSFO')
    await reject(installs, 'unavailable')
    await answer([outdated('KSFO')])
    expect(cardState('KSFO')).toBe('failed')
    void store.getState().remove('KSFO')
    await resolve(removes)
    await answer([airport('KSFO')])
    expect(cardState('KSFO')).toBe('notInstalled')
  })
})

describe('refresh', () => {
  /** A refresh whose fetch has succeeded, with its read still to be answered */
  async function refreshed(): Promise<void> {
    void store.getState().refresh()
    await settle()
    await resolve(refreshes)
  }

  it('keeps the card of a running airport the new list dropped, until it is installed', async () => {
    await startWith([airport('KLAX'), airport('KSFO')], { downloads: [running('KSFO')] })
    await refreshed()
    await answer([airport('KLAX')], { downloads: [running('KSFO')] })
    expect(store.getState().airports.map(({ name }) => name)).toEqual(['Name of KLAX', 'Name of KSFO'])
    expect(cardState('KSFO')).toBe('downloading')
    await ended('KSFO', null)
    await answer([airport('KLAX'), airport('KSFO', { installedVersion: '1.0.0', listedVersion: null })])
    expect(cardState('KSFO')).toBe('installed')
  })

  it.each([
    ['clears', 'ok', {}],
    ['keeps', 'unreadable', { KSFO: failure('damaged') }],
  ] as const)('%s the failure of an airport missing from a list that is %s', async (_verb, list, failures) => {
    await startWith([airport('KSFO')])
    await installOwn('KSFO')
    await reject(installs, 'damaged')
    await answer([], { list })
    expect(store.getState().failures).toEqual(failures)
  })

  it('clears the failure of an airport that is installed but no longer listed', async () => {
    await startWith([outdated('KSFO')])
    await installOwn('KSFO')
    await reject(installs, 'damaged')
    await answer([airport('KSFO', { installedVersion: '1.0.0', listedVersion: null })])
    expect(cardState('KSFO')).toBe('installed')
    expect(store.getState().failures).toEqual({})
  })

  it('is fetching until the answer with the new list is applied', async () => {
    await startWith([], { list: 'none' })
    void store.getState().refresh()
    expect(store.getState().refreshState).toEqual({ phase: 'fetching' })
    await settle()
    await resolve(refreshes)
    expect(store.getState()).toMatchObject({ airports: [], refreshState: { phase: 'fetching' } })
    const seen: string[] = []
    store.subscribe(({ airports, refreshState }) => seen.push(`${airports.length} ${refreshState.phase}`))
    await answer([airport('KSFO')])
    expect(seen).toEqual(['1 fetching', '1 idle'])
  })

  it.each([
    ['with', [airport('KSFO')]],
    ['without', []],
  ])('that fails %s cards keeps what is there, and the next one starts afresh', async (_with, airports) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    await startWith(airports)
    void store.getState().refresh()
    await settle()
    await reject(refreshes, 'unavailable')
    expect(store.getState()).toMatchObject({
      airports,
      refreshState: { phase: 'failed', error: failure('unavailable') },
    })
    void store.getState().refresh()
    expect(store.getState().refreshState).toEqual({ phase: 'fetching' })
    await settle()
    expect(refreshes).toHaveLength(1)
  })

  it('fails when the read after it fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await startWith([airport('KSFO')])
    await refreshed()
    next(reads).reject(hostError('disk'))
    await settle()
    expect(store.getState().refreshState).toEqual({ phase: 'failed', error: failure('disk') })
    expect(cardState('KSFO')).toBe('notInstalled')
  })

  it('is shared by calls that come while it runs, and starts the store first', async () => {
    const calls = [store.getState().refresh(), store.getState().refresh()]
    expect(store.getState().refreshState).toEqual({ phase: 'fetching' })
    await settle()
    expect(host.refreshSceneryList).not.toHaveBeenCalled()
    next(listening).resolve(() => {})
    await settle()
    await answer([], { list: 'none' })
    expect(host.refreshSceneryList).toHaveBeenCalledOnce()
    calls.push(store.getState().refresh())
    await resolve(refreshes)
    await answer([airport('KSFO')])
    await Promise.all(calls)
    expect(host.refreshSceneryList).toHaveBeenCalledOnce()
    expect(host.listenToScenery).toHaveBeenCalledOnce()
  })
})

describe('installAll', () => {
  it('sends every install at once, but none that runs, is being removed, needs a newer app or is an update', async () => {
    const rows = [
      airport('EGLL'),
      airport('KBOS'),
      airport('KDEN', { needsNewerApp: true }),
      installed('KJFK'),
      outdated('KLAX'),
      airport('KOAK'),
      airport('KSEA'),
      airport('KSFO'),
    ]
    await startWith(rows, { downloads: [running('KOAK')] })
    await installOwn('KSEA')
    await reject(installs, 'damaged')
    void store.getState().remove('KBOS')
    host.installScenery.mockClear()
    store.getState().installAll()
    expect(host.installScenery.mock.calls).toEqual([['EGLL'], ['KSEA'], ['KSFO']])
  })

  it('skips an airport that is installed but not listed', async () => {
    await startWith([airport('KLAX', { installedVersion: '1.0.0', listedVersion: null }), airport('KSFO')])
    store.getState().installAll()
    expect(host.installScenery.mock.calls).toEqual([['KSFO']])
  })

  it('leaves an update that failed to its own card', async () => {
    await startWith([outdated('KLAX')])
    await installOwn('KLAX')
    await reject(installs, 'damaged')
    host.installScenery.mockClear()
    store.getState().installAll()
    expect(cardState('KLAX')).toBe('failed')
    expect(host.installScenery).not.toHaveBeenCalled()
  })
})

describe('the selectors', () => {
  it('answer notInstalled and no updates in a store that was never started', () => {
    expect(cardState('KSFO')).toBe('notInstalled')
    expect(store.getState().updateCount()).toBe(0)
  })

  it('put a newer app before a failure, and count the updates that can be started', async () => {
    await startWith([airport('KDEN'), outdated('KLAX'), outdated('KSFO')])
    await installOwn('KDEN')
    await reject(installs, 'needsNewerApp')
    expect(cardState('KDEN')).toBe('failed')
    await answer([airport('KDEN', { needsNewerApp: true }), outdated('KLAX'), outdated('KSFO')])
    expect(cardState('KDEN')).toBe('needsNewerApp')
    expect(store.getState().updateCount()).toBe(2)
    await installOwn('KSFO')
    expect(store.getState().updateCount()).toBe(1)
  })
})
