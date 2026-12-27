import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** A Tauri-shaped window before the store modules load; see vnasStore.subscribe.test.ts. */
const { invokeMock } = vi.hoisted(() => {
  const invoke = vi.fn()
  // `transformCallback` is what the event API's `listen` registers its handler with
  globalThis.window = { __TAURI_INTERNALS__: { invoke, transformCallback: () => 0 } } as unknown as Window & typeof globalThis
  return { invokeMock: invoke }
})

/** The effects a hook call registered; a test runs them as React would after the first render */
const effects = vi.hoisted((): Array<() => unknown> => [])

/** The server render below runs the hook but never its effects, so they are taken here */
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useEffect: (effect: () => unknown) => effects.push(effect),
}))

/** The airport store as the follow reads it: the airport list, the airport in view and the picker. */
const airportState = vi.hoisted(() => ({
  airports: new Map<string, unknown>(),
  currentAirport: null as { icao: string } | null,
  selectAirport: (_icao: string, _options?: unknown): void => {},
}))

/** Cuts the aircraftTimelineStore → viewportStore → airportStore → vnasStore cycle; see vnasStore.subscribe.test.ts. */
vi.mock('../src/renderer/stores/airportStore', () => ({
  useAirportStore: Object.assign((selector: (state: typeof airportState) => unknown) => selector(airportState), {
    getState: () => airportState,
  }),
}))
/** The VATSIM feed: whether it runs, as the vNAS side starts and stops it */
const feed = vi.hoisted(() => ({ running: false }))
vi.mock('../src/renderer/stores/vatsimStore', () => ({
  useVatsimStore: {
    getState: () => ({
      isPolling: feed.running,
      startPolling: () => {
        feed.running = true
      },
      stopPolling: () => {
        feed.running = false
      },
    }),
  },
}))
/** The data source the settings hold */
const realtraffic = vi.hoisted(() => ({ dataSource: 'vatsim' as 'vatsim' | 'realtraffic' }))
vi.mock('../src/renderer/stores/globalSettingsStore', () => ({
  useGlobalSettingsStore: { getState: () => ({ realtraffic }) },
}))

import { handleSessionStateEvent, startVatsimFeed, useVnasEvents } from '../src/renderer/hooks/useVnasEvents'
import { useUIFeedbackStore } from '../src/renderer/stores/uiFeedbackStore'
import { useVnasStore } from '../src/renderer/stores/vnasStore'
import type { VnasEnvironment, VnasStatus } from '../src/renderer/types/vnas'

/** The host's status once a YAAT room session is joined */
const ROOM_JOINED: VnasStatus = {
  state: 'subscribing',
  environment: 'yaatlocal',
  subscribedFacilities: [],
  error: null,
  available: true,
  lastSessionEnd: null,
  sessionKind: 'room',
  sessionSerial: 1,
}

/** The state event the host announces that join with */
const JOIN_EVENT = { state: 'subscribing', sessionSerial: 1 } as const

const FOLLOW_OPTIONS = { skipRealTrafficBroadcast: true }

interface Deferred {
  promise: Promise<void>
  resolve: () => void
}

function deferred(): Deferred {
  let resolve!: () => void
  const promise = new Promise<void>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

/** What `vnas_get_status` returns; a subscribe naming its session adds its facility */
let hostStatus: VnasStatus = ROOM_JOINED
/** What `vnas_get_session_airports` returns: the joined session's airports */
let hostAirports: string[] = []
/** When set, every `vnas_get_status` waits for it before replying */
let statusGate: Deferred | null = null
/** Status reads still to reject */
let failingStatusReads = 0
/** When set, every `vnas_get_session_airports` waits for it before replying */
let airportsGate: Deferred | null = null
/** Runs inside `vnas_connect`, as the host's forwarder emits a join while the connect is under way */
let duringConnect: (() => void) | null = null
/** When set, `vnas_disconnect` waits for it before replying */
let disconnectGate: Deferred | null = null
/** Who waits for a command to be invoked */
const waiters = new Map<string, Array<() => void>>()

/** Resolves when `command` is next invoked */
function invoked(command: string): Promise<void> {
  return new Promise((resolve) => {
    waiters.set(command, [...(waiters.get(command) ?? []), resolve])
  })
}

async function fakeHost(command: string, args?: Record<string, unknown>): Promise<unknown> {
  for (const resolve of waiters.get(command) ?? []) {
    resolve()
  }
  waiters.delete(command)
  switch (command) {
    case 'vnas_get_status':
      if (failingStatusReads > 0) {
        failingStatusReads -= 1
        throw new Error('no status')
      }
      if (statusGate) {
        await statusGate.promise
      }
      return hostStatus
    case 'vnas_get_session_airports':
      if (airportsGate) {
        await airportsGate.promise
      }
      return hostAirports
    case 'vnas_subscribe_facility':
      if (args?.sessionSerial !== hostStatus.sessionSerial) {
        return null
      }
      hostStatus = {
        ...hostStatus,
        subscribedFacilities: [...hostStatus.subscribedFacilities, String(args?.facilityId)],
      }
      return null
    case 'vnas_try_restore_session':
      return true
    case 'vnas_connect':
      duringConnect?.()
      return null
    case 'vnas_disconnect':
      if (disconnectGate) {
        await disconnectGate.promise
      }
      return null
    default:
      return null
  }
}

/**
 * What the app's subscribe effects do for the airport in view on a render: `useVnasSubscription`
 * subscribes it when the session offers it, and the auto-subscribe effect in `useVnasEvents`
 * while `subscribing`; neither re-subscribes a facility already subscribed.
 */
function runSubscribeEffects(icao: string): Promise<void> {
  const vnas = useVnasStore.getState()
  const offered = vnas.canSubscribeTo(icao) || vnas.status.state === 'subscribing'
  if (!offered || vnas.isSubscribedTo(icao)) {
    return Promise.resolve()
  }
  return vnas.subscribeToFacility(icao)
}

function subscribeCalls(): unknown[] {
  return invokeMock.mock.calls
    .filter(([command]) => command === 'vnas_subscribe_facility')
    .map(([, args]) => (args as { facilityId: string }).facilityId)
}

const selectAirport = vi.fn((icao: string, _options?: unknown) => {
  airportState.currentAirport = { icao }
})
const showFeedback = vi.fn()
const realShowFeedback = useUIFeedbackStore.getState().showFeedback
const setRoomAirportNotice = vi.fn(useVnasStore.getState().setRoomAirportNotice)

beforeEach(() => {
  hostStatus = ROOM_JOINED
  hostAirports = ['OAK']
  statusGate = null
  airportsGate = null
  duringConnect = null
  disconnectGate = null
  waiters.clear()
  invokeMock.mockReset()
  invokeMock.mockImplementation(fakeHost)
  failingStatusReads = 0
  realtraffic.dataSource = 'vatsim'
  selectAirport.mockClear()
  showFeedback.mockClear()
  setRoomAirportNotice.mockClear()
  airportState.airports = new Map([
    ['KOAK', {}],
    ['KSFO', {}],
    ['KLAX', {}],
  ])
  airportState.currentAirport = { icao: 'KSFO' }
  airportState.selectAirport = selectAirport
  useUIFeedbackStore.setState({ showFeedback })
  useVnasStore.setState({
    status: { ...ROOM_JOINED, environment: 'live', state: 'connecting', sessionKind: null, sessionSerial: null },
    hostSessionKnown: true,
    environmentReadFor: null,
    sessionFacilities: [],
    roomAirportNotice: null,
    followPending: false,
    setRoomAirportNotice,
  })
  // App's start-up has started the feed, except where a test says otherwise
  startVatsimFeed()
})

afterEach(() => {
  useUIFeedbackStore.setState({ showFeedback: realShowFeedback })
  vi.useRealTimers()
})

describe('following a joined session', () => {
  it('switches to the room airport and subscribes it', async () => {
    await handleSessionStateEvent(JOIN_EVENT)

    expect(selectAirport).toHaveBeenCalledTimes(1)
    expect(selectAirport).toHaveBeenCalledWith('KOAK', FOLLOW_OPTIONS)
    expect(subscribeCalls()).toEqual(['OAK'])
    expect(useVnasStore.getState().roomAirportNotice).toBeNull()
    expect(showFeedback).not.toHaveBeenCalled()
  })

  it.each([
    ['CRC', { ...ROOM_JOINED, sessionKind: 'crc' } as const],
    ['room', ROOM_JOINED],
  ])('looks up the airports of a %s session once per join', async (_kind, joined) => {
    hostStatus = joined

    await handleSessionStateEvent(JOIN_EVENT)
    await handleSessionStateEvent({ state: 'connected', sessionSerial: 1 })

    const lookups = invokeMock.mock.calls.filter(([command]) => command === 'vnas_get_session_airports')
    expect(lookups).toHaveLength(1)
  })

  it('asks for a CRC session\'s airports again at connected when the join got none', async () => {
    hostStatus = { ...ROOM_JOINED, sessionKind: 'crc' }
    hostAirports = []
    await handleSessionStateEvent(JOIN_EVENT)

    hostAirports = ['OAK']
    await handleSessionStateEvent({ state: 'connected', sessionSerial: 1 })

    const lookups = invokeMock.mock.calls.filter(([command]) => command === 'vnas_get_session_airports')
    expect(lookups).toHaveLength(2)
    expect(useVnasStore.getState().sessionFacilities).toEqual(['OAK'])
  })

  // The hook sets up once per module, so this is the file's only test that calls it
  it('asks for the airports after restoring onto a host that is already connected', async () => {
    hostStatus = { ...ROOM_JOINED, state: 'connected', sessionKind: 'crc' }
    feed.running = false
    useVnasStore.setState({
      status: { ...ROOM_JOINED, environment: 'live', state: 'disconnected', sessionKind: null, sessionSerial: null },
      hostSessionKnown: false,
    })
    // The restore's last step, after everything it fetches
    const restored = new Promise<void>((resolve) => {
      vi.spyOn(console, 'log').mockImplementation((message: unknown) => {
        if (message === '[vNAS] Auto-subscribing to:') {
          resolve()
        }
      })
    })

    renderToStaticMarkup(
      createElement(() => {
        useVnasEvents()
        return null
      })
    )
    for (const effect of effects) {
      effect()
    }
    await restored
    vi.mocked(console.log).mockRestore()

    expect(useVnasStore.getState().sessionFacilities).toEqual(['OAK'])
    // App's start-up is still loading during the restore and reaches the feed after it
    startVatsimFeed()
    expect(feed.running).toBe(false)
  })

  it.each(['subscribing', 'connected'] as const)('starts no VATSIM feed while %s outside Live', (state) => {
    feed.running = false
    useVnasStore.setState({ status: { ...ROOM_JOINED, state }, environmentReadFor: 1 })

    startVatsimFeed()

    expect(feed.running).toBe(false)
  })

  it.each([
    ['a Live session', { ...ROOM_JOINED, environment: 'live', state: 'connected' }],
    ['no session', { ...ROOM_JOINED, state: 'disconnected', sessionKind: null, sessionSerial: null }],
    ['a YAAT connection still waiting for one', { ...ROOM_JOINED, state: 'waitingForSession', sessionKind: null, sessionSerial: null }],
  ] as const)('starts the VATSIM feed in %s', (_case, status) => {
    feed.running = false
    useVnasStore.setState({ status, environmentReadFor: 1 })

    startVatsimFeed()

    expect(feed.running).toBe(true)
  })

  it('starts the feed at the disconnect when the start-up had skipped it', async () => {
    feed.running = false
    useVnasStore.setState({ status: { ...ROOM_JOINED, state: 'connected' }, environmentReadFor: 1 })
    startVatsimFeed()
    hostStatus = { ...ROOM_JOINED, state: 'disconnected', sessionKind: null, sessionSerial: null }

    await handleSessionStateEvent({ state: 'disconnected', sessionSerial: null })

    expect(feed.running).toBe(true)
  })

  it.each([
    ['before the connect returns', false],
    ['and its status read lands last', true],
  ])('stops the VATSIM feed when a YAAT Local join lands during the connect, %s', async (_case, readsLast) => {
    let events: Promise<unknown> = Promise.resolve()
    if (readsLast) {
      statusGate = deferred()
    }
    duringConnect = () => {
      const joined = handleSessionStateEvent(JOIN_EVENT)
      hostStatus = { ...hostStatus, state: 'connected' }
      const connected = handleSessionStateEvent({ state: 'connected', sessionSerial: 1 })
      events = Promise.all([joined, connected])
      if (readsLast) {
        void connected.then(() => statusGate?.resolve())
      }
    }

    await useVnasStore.getState().tryConnectWithStoredTokens('yaatlocal')
    await events

    expect(useVnasStore.getState().status.environment).toBe('yaatlocal')
    expect(feed.running).toBe(false)
  })

  it('leaves the VATSIM feed running in a Live session', async () => {
    hostStatus = { ...ROOM_JOINED, environment: 'live', sessionKind: 'crc' }

    await handleSessionStateEvent(JOIN_EVENT)
    await handleSessionStateEvent({ state: 'connected', sessionSerial: 1 })

    expect(feed.running).toBe(true)
  })

  it('stays at the room airport when it is already in view', async () => {
    airportState.currentAirport = { icao: 'KOAK' }

    await handleSessionStateEvent(JOIN_EVENT)

    expect(selectAirport).not.toHaveBeenCalled()
    expect(subscribeCalls()).toEqual(['OAK'])
  })

  it('keeps the airport with a notice and a 5 s info toast when the room airport has no tower view', async () => {
    hostAirports = ['XYZ']
    const notice = 'No tower view for XYZ; showing your current airport'

    await handleSessionStateEvent(JOIN_EVENT)

    expect(selectAirport).not.toHaveBeenCalled()
    expect(useVnasStore.getState().roomAirportNotice).toBe(notice)
    expect(showFeedback).toHaveBeenCalledTimes(1)
    expect(showFeedback).toHaveBeenCalledWith(notice, 'info', 5000)
    expect(subscribeCalls()).toEqual(['SFO'])
  })

  it('re-subscribes the airport in view after joining a CRC session, without moving', async () => {
    hostStatus = { ...ROOM_JOINED, sessionKind: 'crc' }

    await handleSessionStateEvent(JOIN_EVENT)

    expect(selectAirport).not.toHaveBeenCalled()
    expect(showFeedback).not.toHaveBeenCalled()
    expect(subscribeCalls()).toEqual(['SFO'])
  })

  it('subscribes the airport in view after a CRC join whose airports never answer', async () => {
    hostStatus = { ...ROOM_JOINED, sessionKind: 'crc' }
    airportsGate = deferred()
    const subscribed = invoked('vnas_subscribe_facility')

    const handled = handleSessionStateEvent(JOIN_EVENT)
    await subscribed

    expect(selectAirport).not.toHaveBeenCalled()
    expect(subscribeCalls()).toEqual(['SFO'])
    expect(useVnasStore.getState().sessionFacilities).toEqual([])

    // Nothing awaits a CRC session's lookup, so wait for the store to take its answer
    const filled = new Promise<void>((resolve) => {
      const unsubscribe = useVnasStore.subscribe((store) => {
        if (store.sessionFacilities.length > 0) {
          unsubscribe()
          resolve()
        }
      })
    })
    airportsGate.resolve()
    await Promise.all([handled, filled])
    expect(useVnasStore.getState().sessionFacilities).toEqual(['OAK'])
  })

  it('still switches when the session connects before the status read lands', async () => {
    statusGate = deferred()
    const statusRead = invoked('vnas_get_status')
    const joined = handleSessionStateEvent(JOIN_EVENT)
    await statusRead

    await handleSessionStateEvent({ state: 'connected', sessionSerial: 1 })
    statusGate.resolve()
    await joined

    expect(selectAirport).toHaveBeenCalledWith('KOAK', FOLLOW_OPTIONS)
    expect(subscribeCalls()).toEqual(['OAK'])
  })

  it('subscribes only the room airport when the join lands during the YAAT Local connect', async () => {
    let joined: Promise<void> = Promise.resolve()
    duringConnect = () => {
      joined = handleSessionStateEvent(JOIN_EVENT)
    }

    // The connect's own status read already carries the room kind
    await useVnasStore.getState().tryConnectWithStoredTokens('yaatlocal')
    await joined

    expect(subscribeCalls()).toEqual(['OAK'])
    expect(airportState.currentAirport?.icao).toBe('KOAK')
  })

  it('follows a join announced twice once: one switch', async () => {
    const first = handleSessionStateEvent(JOIN_EVENT)
    const second = handleSessionStateEvent(JOIN_EVENT)
    await Promise.all([first, second])

    expect(selectAirport).toHaveBeenCalledTimes(1)
  })

  it('follows a join announced twice once: one notice and one toast', async () => {
    hostAirports = ['XYZ']

    const first = handleSessionStateEvent(JOIN_EVENT)
    const second = handleSessionStateEvent(JOIN_EVENT)
    await Promise.all([first, second])

    expect(setRoomAirportNotice).toHaveBeenCalledTimes(1)
    expect(showFeedback).toHaveBeenCalledTimes(1)
    expect(showFeedback).toHaveBeenCalledWith('No tower view for XYZ; showing your current airport', 'info', 5000)
  })

  it('does not re-subscribe the old room airport when one room session replaces another', async () => {
    useVnasStore.setState({
      status: { ...ROOM_JOINED, state: 'connected', subscribedFacilities: ['OAK'] },
      sessionFacilities: ['OAK'],
    })
    airportState.currentAirport = { icao: 'KOAK' }
    hostAirports = ['SFO']
    hostStatus = { ...ROOM_JOINED, sessionSerial: 2 }

    // The host emits vnas-state-changed, then vnas-subscriptions-changed []; each is its own
    // task, and React runs the subscribe effects after each, before the next one
    const joined = handleSessionStateEvent({ state: 'subscribing', sessionSerial: 2 })
    const afterState = runSubscribeEffects('KOAK')
    useVnasStore.getState().setSubscribedFacilities([])
    const afterList = runSubscribeEffects('KOAK')
    await Promise.all([joined, afterState, afterList])

    expect(subscribeCalls()).toEqual(['SFO'])
    expect(airportState.currentAirport?.icao).toBe('KSFO')
  })

  it('does not switch when disconnected while the follow reads the session', async () => {
    statusGate = deferred()
    disconnectGate = deferred()
    const statusRead = invoked('vnas_get_status')
    const joined = handleSessionStateEvent(JOIN_EVENT)
    await statusRead

    // The host is still disconnecting while the follow's read lands and the follow runs
    const disconnecting = useVnasStore.getState().disconnect()
    statusGate.resolve()
    await joined
    disconnectGate.resolve()
    await disconnecting

    expect(selectAirport).not.toHaveBeenCalled()
    expect(subscribeCalls()).toEqual([])
  })

  it('subscribes only the room airport when the connect reads the joined status before the join event', async () => {
    // vnas_get_status after vnas_connect already reports the room session; the
    // subscribing event is delivered only after the post-connect subscribe
    await useVnasStore.getState().tryConnectWithStoredTokens('yaatlocal')
    await handleSessionStateEvent(JOIN_EVENT)

    expect(subscribeCalls()).toEqual(['OAK'])
    expect(airportState.currentAirport?.icao).toBe('KOAK')
  })

  it('overrides a hand pick made before the follow with the room airport', async () => {
    statusGate = deferred()
    const statusRead = invoked('vnas_get_status')
    const joined = handleSessionStateEvent(JOIN_EVENT)
    await statusRead

    airportState.selectAirport('KLAX')
    // The hand pick's own subscribe, as airportStore.selectAirport makes it
    const handPick = useVnasStore.getState().subscribeToFacility('KLAX')
    statusGate.resolve()
    await Promise.all([joined, handPick])

    expect(selectAirport).toHaveBeenLastCalledWith('KOAK', FOLLOW_OPTIONS)
    expect(airportState.currentAirport?.icao).toBe('KOAK')
    expect(subscribeCalls()).toEqual(['OAK'])
  })
})

describe('the VATSIM feed by the session environment', () => {
  const NO_SESSION = { subscribedFacilities: [], sessionKind: null, sessionSerial: null }

  /** The host is in the session `serial` of `environment`, joined with no airport in view */
  function hostJoins(environment: VnasEnvironment, serial: number, state: VnasStatus['state'] = 'subscribing') {
    hostStatus = { ...ROOM_JOINED, environment, state, sessionKind: 'crc', sessionSerial: serial }
  }

  /** A whole earlier session of `environment`, joined and disconnected, then the next connect starts */
  async function earlierSession(environment: VnasEnvironment) {
    hostJoins(environment, 1)
    await handleSessionStateEvent({ state: 'subscribing', sessionSerial: 1 })
    hostStatus = { ...hostStatus, ...NO_SESSION, state: 'disconnected' }
    await handleSessionStateEvent({ state: 'disconnected', sessionSerial: null })
    await handleSessionStateEvent({ state: 'connecting', sessionSerial: null })
    expect(useVnasStore.getState().status.environment).toBe(environment)
  }

  /** Let every pending continuation run */
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

  /** What the settings tab does to the feed when the user picks a data source */
  function pickDataSource(source: 'vatsim' | 'realtraffic') {
    realtraffic.dataSource = source
    if (source === 'realtraffic') {
      feed.running = false
    } else {
      startVatsimFeed()
    }
  }

  beforeEach(() => {
    airportState.currentAirport = null
  })

  const PREVIOUS = ['none', 'live', 'yaatlocal', 'sweatbox1'] as const
  const NEXT = ['live', 'yaatlocal', 'sweatbox1'] as const
  const ORDERS = ['subscribing, then the read', 'the read, then subscribing', 'connected alone, then the read'] as const
  const STARTS = ['before both', 'between them', 'after both'] as const
  const CASES = PREVIOUS.flatMap((previous) =>
    NEXT.flatMap((next) => ORDERS.flatMap((order) => STARTS.map((start) => ({ previous, next, order, start })))),
  )

  it.each(CASES)('$previous to $next; $order; start-up $start', async ({ previous, next, order, start }) => {
    if (previous !== 'none') {
      await earlierSession(previous)
    }
    // An earlier disconnect has started the feed whatever the start-up did
    let running = previous !== 'none' || start === 'before both'
    feed.running = running
    const state = order === 'connected alone, then the read' ? 'connected' : 'subscribing'
    hostJoins(next, 2, state)
    const event = { state, sessionSerial: 2 } as const

    let handled: Promise<unknown> = Promise.resolve()
    const gate = deferred()
    if (order === 'the read, then subscribing') {
      await useVnasStore.getState().getStatus()
    } else {
      statusGate = gate
      handled = handleSessionStateEvent(event)
      await settle()
    }
    // Neither the event nor a read ahead of it decides
    expect(feed.running).toBe(running)

    if (start === 'between them') {
      startVatsimFeed()
      // With the session joined and its environment unknown the start waits for the read
      running = running || order === 'the read, then subscribing'
      expect(feed.running).toBe(running)
    }

    if (order === 'the read, then subscribing') {
      await handleSessionStateEvent(event)
    }
    gate.resolve()
    await handled

    // Before its own start-up reaches the feed, no session starts it
    expect(feed.running).toBe(next === 'live' && (running || start === 'between them'))
    if (start === 'after both') {
      startVatsimFeed()
    }
    expect(feed.running).toBe(next === 'live')
  })

  it.each([
    ['live', 'running'],
    ['live', 'held back'],
    ['yaatlocal', 'running'],
    ['yaatlocal', 'held back'],
  ] as const)('a failed read in a %s session keeps the feed %s until the next event', async (next, before) => {
    await earlierSession('yaatlocal')
    feed.running = before === 'running'
    hostJoins(next, 2)
    failingStatusReads = 1
    await handleSessionStateEvent({ state: 'subscribing', sessionSerial: 2 })
    if (before === 'held back') {
      startVatsimFeed()
    }
    expect(feed.running).toBe(before === 'running')

    await handleSessionStateEvent({ state: 'connected', sessionSerial: 2 })
    await settle()

    expect(feed.running).toBe(next === 'live')
  })

  it.each(NEXT)('comes back from RealTraffic by the environment of a %s session', async (next) => {
    await earlierSession('yaatlocal')
    hostJoins(next, 2)
    await handleSessionStateEvent({ state: 'subscribing', sessionSerial: 2 })

    pickDataSource('realtraffic')
    await handleSessionStateEvent({ state: 'connected', sessionSerial: 2 })
    expect(feed.running).toBe(false)

    pickDataSource('vatsim')
    expect(feed.running).toBe(next === 'live')
  })

  it.each(NEXT)('comes back from RealTraffic before the read of a %s session', async (next) => {
    hostJoins(next, 2)
    const gate = deferred()
    statusGate = gate
    const joined = handleSessionStateEvent({ state: 'subscribing', sessionSerial: 2 })
    await settle()
    pickDataSource('realtraffic')
    pickDataSource('vatsim')
    expect(feed.running).toBe(false)

    gate.resolve()
    await joined

    expect(feed.running).toBe(next === 'live')
  })

  it('a Live session starts no VATSIM feed while RealTraffic is the source', async () => {
    hostJoins('yaatlocal', 1)
    await handleSessionStateEvent({ state: 'subscribing', sessionSerial: 1 })
    pickDataSource('realtraffic')
    hostStatus = { ...hostStatus, ...NO_SESSION, state: 'disconnected' }
    await handleSessionStateEvent({ state: 'disconnected', sessionSerial: null })

    hostJoins('live', 2)
    await handleSessionStateEvent({ state: 'subscribing', sessionSerial: 2 })

    expect(feed.running).toBe(false)
  })

  it('a late read of the last YAAT session does not stop the feed of a Live one', async () => {
    const gate = deferred()
    hostJoins('yaatlocal', 1)
    const stale = hostStatus
    invokeMock.mockImplementationOnce(async () => {
      await gate.promise
      return stale
    })
    const reading = useVnasStore.getState().getStatus()
    await settle()
    hostJoins('live', 2)
    await handleSessionStateEvent({ state: 'subscribing', sessionSerial: 2 })

    gate.resolve()
    await reading
    await handleSessionStateEvent({ state: 'connected', sessionSerial: 2 })

    expect(useVnasStore.getState().status.environment).toBe('live')
    expect(feed.running).toBe(true)
  })
})

describe('the info toast', () => {
  it('stays up for the duration the call gives', () => {
    vi.useFakeTimers()
    useUIFeedbackStore.setState({ showFeedback: realShowFeedback })

    useUIFeedbackStore.getState().showFeedback('No tower view for XYZ; showing your current airport', 'info', 5000)
    vi.advanceTimersByTime(4999)
    expect(useUIFeedbackStore.getState().feedback).toEqual({
      message: 'No tower view for XYZ; showing your current airport',
      type: 'info',
    })

    vi.advanceTimersByTime(1)
    expect(useUIFeedbackStore.getState().feedback).toBeNull()
  })
})
