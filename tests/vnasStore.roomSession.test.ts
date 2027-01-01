import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { FOREIGN_SIGN_IN_LINK, NOT_A_SIGN_IN_LINK } from '@/stores/vnasCallbackLink'

/** A Tauri-shaped window before the store modules load; see vnasStore.subscribe.test.ts. */
const { invokeMock } = vi.hoisted(() => {
  const invoke = vi.fn()
  globalThis.window = { __TAURI_INTERNALS__: { invoke } } as unknown as Window & typeof globalThis
  return { invokeMock: invoke }
})

/** The airport store as the connect reads it: the airport in view. */
const airportState = vi.hoisted(() => ({ currentAirport: null as { icao: string } | null }))

/** Cuts the aircraftTimelineStore → viewportStore → airportStore → vnasStore cycle; see vnasStore.subscribe.test.ts. */
vi.mock('../src/renderer/stores/airportStore', () => ({
  useAirportStore: { getState: () => airportState },
}))

import { useAircraftTimelineStore } from '../src/renderer/stores/aircraftTimelineStore'
import { useVnasStore } from '../src/renderer/stores/vnasStore'
import type { VnasStatus } from '../src/renderer/types/vnas'
import { getVnasErrorLine, getVnasSessionEndNote } from '../src/renderer/utils/vnasStatusText'

const ROOM_STATUS: VnasStatus = {
  state: 'connected',
  environment: 'yaat1',
  subscribedFacilities: ['OAK'],
  error: null,
  available: true,
  lastSessionEnd: null,
  sessionKind: 'room',
  sessionSerial: 1,
}

/** What `vnas_get_status` returns: the host's status. */
let hostStatus: VnasStatus = ROOM_STATUS
/** What `vnas_get_session_airports` returns. */
let hostAirports: string[] = []

/**
 * Hold the next `vnas_get_status` and answer it with `status` once released; later reads
 * answer `hostStatus` at once. `requested` resolves when the held read is made.
 */
function heldFirstStatusRead(status: VnasStatus): { requested: Promise<void>; release: () => void } {
  let requestedResolve: () => void = () => {}
  const requested = new Promise<void>((resolve) => {
    requestedResolve = resolve
  })
  let release: () => void = () => {}
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  let held = false
  invokeMock.mockImplementation(async (command: string) => {
    if (command === 'vnas_get_status' && !held) {
      held = true
      requestedResolve()
      await released
      return status
    }
    if (command === 'vnas_get_status') {
      return hostStatus
    }
    return command === 'vnas_get_session_airports' ? hostAirports : null
  })
  return { requested, release }
}

/** Two aircraft the session in progress reports. */
function twoSessionAircraft() {
  return new Map([
    ['OAK1', {} as never],
    ['OAK2', {} as never],
  ])
}

function subscribeCalls(): unknown[] {
  return invokeMock.mock.calls.filter(([command]) => command === 'vnas_subscribe_facility').map(([, args]) => args)
}

describe('vnasStore.followSessionState', () => {
  beforeEach(() => {
    hostStatus = ROOM_STATUS
    hostAirports = []
    airportState.currentAirport = null
    invokeMock.mockReset()
    invokeMock.mockImplementation(async (command: string) => {
      switch (command) {
        case 'vnas_get_status':
          return hostStatus
        case 'vnas_get_session_airports':
          return hostAirports
        default:
          return null
      }
    })
    useVnasStore.setState({
      status: ROOM_STATUS,
      sessionFacilities: [],
      roomAirportNotice: null,
      followPending: false,
      hostSessionKnown: true,
      environmentReadFor: null,
    })
  })

  it('keeps the kick reason through the disconnected transition', async () => {
    hostStatus = {
      ...ROOM_STATUS,
      state: 'disconnected',
      subscribedFacilities: [],
      sessionKind: null,
      sessionSerial: null,
      lastSessionEnd: { reason: 'Removed from the room', forcible: true },
    }

    await useVnasStore.getState().followSessionState({ state: 'disconnected', sessionSerial: null })
    // The host's vnas-error for the kick arrives after the state change
    useVnasStore.getState().setError('Removed from the room')

    const { status } = useVnasStore.getState()
    expect(status.state).toBe('disconnected')
    expect(status.lastSessionEnd).toEqual({ reason: 'Removed from the room', forcible: true })
    expect(status.sessionKind).toBeNull()
    expect(getVnasErrorLine(status)).toBe('Removed from the room by the instructor')
    expect(getVnasSessionEndNote(status)).toBeNull()
  })

  it('shows a room end reason as the dim note only while waiting for a session', async () => {
    hostStatus = {
      ...ROOM_STATUS,
      state: 'waitingForSession',
      subscribedFacilities: [],
      sessionKind: null,
      sessionSerial: null,
      lastSessionEnd: { reason: 'Room closed', forcible: false },
    }

    await useVnasStore.getState().followSessionState({ state: 'waitingForSession', sessionSerial: null })

    const { status } = useVnasStore.getState()
    expect(status.lastSessionEnd).toEqual({ reason: 'Room closed', forcible: false })
    expect(getVnasSessionEndNote(status)).toBe('Room closed')
    expect(getVnasErrorLine(status)).toBeNull()

    for (const state of ['disconnected', 'subscribing', 'connected'] as const) {
      expect(getVnasSessionEndNote({ ...status, state }), state).toBeNull()
    }
  })

  it('learns the session kind and airports when a session is joined', async () => {
    // The host knows the kind from the join, before any airport lookup
    invokeMock.mockImplementation(async (command: string) => {
      if (command === 'vnas_get_session_airports') {
        return ['OAK']
      }
      if (command === 'vnas_get_status') {
        return { ...ROOM_STATUS, state: 'subscribing', sessionSerial: 2, subscribedFacilities: [] }
      }
      return null
    })
    useVnasStore.setState({ status: { ...ROOM_STATUS, sessionKind: null }, roomAirportNotice: 'old notice' })

    await useVnasStore.getState().followSessionState({ state: 'subscribing', sessionSerial: 2 })

    const state = useVnasStore.getState()
    expect(state.status.sessionKind).toBe('room')
    expect(state.sessionFacilities).toEqual(['OAK'])
    expect(state.roomAirportNotice).toBeNull()
  })

  it("awaits a room join's airports before returning", async () => {
    let airportsRequested: () => void = () => {}
    const requested = new Promise<void>((resolve) => {
      airportsRequested = resolve
    })
    let releaseAirports: () => void = () => {}
    const released = new Promise<void>((resolve) => {
      releaseAirports = resolve
    })
    invokeMock.mockImplementation(async (command: string) => {
      if (command === 'vnas_get_session_airports') {
        airportsRequested()
        await released
        return ['OAK']
      }
      if (command === 'vnas_get_status') {
        return { ...ROOM_STATUS, state: 'subscribing', sessionSerial: 2, subscribedFacilities: [] }
      }
      return null
    })
    let returned = false
    const following = useVnasStore
      .getState()
      .followSessionState({ state: 'subscribing', sessionSerial: 2 })
      .then(() => {
        returned = true
      })

    await requested
    // Let every pending continuation run: an unawaited lookup would let the follow return
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(returned).toBe(false)

    releaseAirports()
    await following
    expect(useVnasStore.getState().sessionFacilities).toEqual(['OAK'])
  })

  it("drops the last session's kind and end reason at the next session's first state, before the host read", async () => {
    useVnasStore.setState({
      status: { ...ROOM_STATUS, lastSessionEnd: { reason: 'Room closed', forcible: false } },
      sessionFacilities: ['OAK'],
    })
    let releaseRead: () => void = () => {}
    const readHeld = new Promise<void>((resolve) => {
      releaseRead = resolve
    })
    invokeMock.mockImplementation(async (command: string) => {
      if (command === 'vnas_get_status') {
        await readHeld
        return { ...ROOM_STATUS, state: 'subscribing', sessionSerial: 2, subscribedFacilities: [], sessionKind: 'crc' }
      }
      return []
    })

    const following = useVnasStore.getState().followSessionState({ state: 'subscribing', sessionSerial: 2 })

    const { status, sessionFacilities } = useVnasStore.getState()
    expect(status.sessionKind).toBeNull()
    expect(status.lastSessionEnd).toBeNull()
    expect(status.subscribedFacilities).toEqual([])
    expect(sessionFacilities).toEqual([])

    releaseRead()
    await following
    expect(useVnasStore.getState().status.sessionKind).toBe('crc')
  })

  it("drops a waiting read that lands after the next session's join", async () => {
    // The first status read (for waitingForSession) is held until the room session is joined
    const firstRead = heldFirstStatusRead({
      ...ROOM_STATUS,
      state: 'waitingForSession',
      subscribedFacilities: [],
      sessionKind: null,
      sessionSerial: null,
      lastSessionEnd: { reason: 'Room closed', forcible: false },
    })
    hostStatus = { ...ROOM_STATUS, state: 'subscribing', sessionSerial: 2, subscribedFacilities: [] }

    const waiting = useVnasStore.getState().followSessionState({ state: 'waitingForSession', sessionSerial: null })
    await firstRead.requested
    await useVnasStore.getState().followSessionState({ state: 'subscribing', sessionSerial: 2 })
    firstRead.release()
    await waiting

    const { status } = useVnasStore.getState()
    expect(status.lastSessionEnd).toBeNull()
    expect(status.sessionKind).toBe('room')
  })

  it.each([
    ['behind the store, landing after a join', 1],
    ['ahead of the join event', 3],
    ['of no session', null],
  ])('takes only the environment from a status read %s', async (_case, sessionSerial) => {
    useVnasStore.setState({
      status: { ...ROOM_STATUS, environment: 'live', state: 'subscribing', subscribedFacilities: [], sessionSerial: 2 },
    })
    const before = useVnasStore.getState().status
    hostStatus = {
      ...ROOM_STATUS,
      environment: 'yaatlocal',
      subscribedFacilities: ['SFO'],
      error: 'no updates for SFO',
      sessionKind: 'crc',
      sessionSerial,
      lastSessionEnd: { reason: 'CRC closed', forcible: false },
    }

    await useVnasStore.getState().getStatus()

    expect(useVnasStore.getState().status).toEqual({ ...before, environment: 'yaatlocal' })
  })

  it("keeps the joined session's fields when a read from before the join lands", async () => {
    // getStatus's read, held until the room session is joined, still describes the CRC session
    const firstRead = heldFirstStatusRead({
      ...ROOM_STATUS,
      subscribedFacilities: ['SFO'],
      error: 'no updates for SFO',
      sessionKind: 'crc',
      lastSessionEnd: { reason: 'CRC closed', forcible: false },
    })
    hostStatus = { ...ROOM_STATUS, state: 'subscribing', sessionSerial: 2, subscribedFacilities: [] }

    const snapshot = useVnasStore.getState().getStatus()
    await firstRead.requested
    await useVnasStore.getState().followSessionState({ state: 'subscribing', sessionSerial: 2 })
    firstRead.release()
    await snapshot

    expect(useVnasStore.getState().status).toEqual(hostStatus)
  })

  it('drops a kind read from the ended session while waiting for the next one', async () => {
    // The host still read session 2 when the page had already been told of its end
    const read = heldFirstStatusRead({ ...ROOM_STATUS, state: 'subscribing', sessionSerial: 2, subscribedFacilities: [] })
    hostStatus = { ...ROOM_STATUS, state: 'waitingForSession', sessionSerial: null, subscribedFacilities: [], sessionKind: null }

    const joining = useVnasStore.getState().followSessionState({ state: 'subscribing', sessionSerial: 2 })
    await read.requested
    await useVnasStore.getState().followSessionState({ state: 'waitingForSession', sessionSerial: null })
    read.release()
    await joining

    expect(useVnasStore.getState().status.sessionKind).toBeNull()
  })

  it.each([
    ['asked for in the ended session', 'before'],
    ['asked for while waiting, answered from a join not announced yet', 'after'],
  ])('drops an airport list %s', async (_case, asked) => {
    let release: () => void = () => {}
    const released = new Promise<void>((resolve) => {
      release = resolve
    })
    hostStatus = { ...ROOM_STATUS, state: 'waitingForSession', sessionSerial: null, subscribedFacilities: [], sessionKind: null }
    invokeMock.mockImplementation(async (command: string) => {
      if (command === 'vnas_get_session_airports') {
        await released
        return ['OAK']
      }
      return command === 'vnas_get_status' ? hostStatus : null
    })
    const waiting = { state: 'waitingForSession', sessionSerial: null } as const

    if (asked === 'after') {
      await useVnasStore.getState().followSessionState(waiting)
    }
    const airports = useVnasStore.getState().getSessionAirports()
    if (asked === 'before') {
      await useVnasStore.getState().followSessionState(waiting)
    }
    release()
    await airports

    expect(useVnasStore.getState().sessionFacilities).toEqual([])
  })

  it.each(['connected', 'subscribing'] as const)('a page loaded into a %s host session adopts it', async (state) => {
    // A reloaded webview: the host's restore and connect find the session live and emit nothing
    useVnasStore.setState({
      status: { ...ROOM_STATUS, state: 'disconnected', subscribedFacilities: [], sessionKind: null, sessionSerial: null },
      hostSessionKnown: false,
    })
    airportState.currentAirport = { icao: 'KSFO' }
    hostStatus = { ...ROOM_STATUS, state, environment: 'live', subscribedFacilities: [], sessionKind: 'crc', sessionSerial: 5 }
    invokeMock.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
      if (command === 'vnas_subscribe_facility' && args?.sessionSerial === hostStatus.sessionSerial) {
        hostStatus = { ...hostStatus, subscribedFacilities: [String(args?.facilityId)] }
      }
      if (command === 'vnas_get_status') {
        return hostStatus
      }
      return command === 'vnas_try_restore_session' ? true : null
    })

    await useVnasStore.getState().tryConnectWithStoredTokens('live')

    expect(subscribeCalls()).toEqual([{ facilityId: 'SFO', sessionSerial: 5 }])
    expect(useVnasStore.getState().status).toEqual(hostStatus)
    expect(useVnasStore.getState().status.subscribedFacilities).toEqual(['SFO'])
  })

  describe('a failure during a sign-in', () => {
    /** The host answers as usual, but rejects `failing` */
    function rejectCommand(failing: string) {
      invokeMock.mockImplementation(async (command: string) => {
        if (command === failing) {
          throw new Error('refused')
        }
        return command === 'vnas_get_status' ? hostStatus : null
      })
    }

    beforeEach(() => {
      hostStatus = { ...ROOM_STATUS, subscribedFacilities: [] }
      useVnasStore.setState({ status: hostStatus })
      airportState.currentAirport = { icao: 'KSFO' }
    })

    it('stays in the session when only the first subscribe of the OAuth callback fails', async () => {
      rejectCommand('vnas_subscribe_facility')

      await useVnasStore.getState().handleOAuthCallback('tc3d://oauth/callback?code=a')

      const { status } = useVnasStore.getState()
      expect(status).toEqual({ ...hostStatus, error: expect.stringMatching(/KSFO.*: refused$/) })
    })

    it.each(['live', 'yaatlocal'] as const)('a failed first subscribe of a %s connect is no failed sign-in', async (env) => {
      invokeMock.mockImplementation(async (command: string) => {
        if (command === 'vnas_subscribe_facility') {
          throw new Error('refused')
        }
        if (command === 'vnas_try_restore_session') {
          return true
        }
        return command === 'vnas_get_status' ? hostStatus : null
      })

      // False would send the caller on to the browser sign-in
      await expect(useVnasStore.getState().tryConnectWithStoredTokens(env)).resolves.toBe(true)

      const { status } = useVnasStore.getState()
      expect(status).toEqual({ ...hostStatus, error: expect.stringMatching(/KSFO.*: refused$/) })
    })

    it('stays in the session when the status read after the connect fails', async () => {
      rejectCommand('vnas_get_status')

      await useVnasStore.getState().connect()

      expect(useVnasStore.getState().status).toEqual(hostStatus)
    })

    it('stays in the session when another YAAT Local sign-in is refused', async () => {
      rejectCommand('vnas_yaat_local_sign_in')

      await useVnasStore.getState().tryConnectWithStoredTokens('yaatlocal')

      const { status } = useVnasStore.getState()
      expect(status).toEqual({ ...hostStatus, error: expect.stringMatching(/YAAT Local.*: refused$/) })
    })

    it.each(['vnas_connect', 'vnas_handle_oauth_callback'])('is disconnected when %s fails', async (failing) => {
      useVnasStore.setState({
        status: { ...hostStatus, state: failing === 'vnas_connect' ? 'connecting' : 'authenticating', sessionSerial: null },
      })
      rejectCommand(failing)

      const callback = useVnasStore.getState().handleOAuthCallback(`tc3d://oauth/callback?code=${failing}`)
      await expect(callback).rejects.toThrow('refused')

      expect(useVnasStore.getState().status.state).toBe('disconnected')
    })
  })

  describe('a callback link of another sign-in', () => {
    const authenticating: VnasStatus = {
      ...ROOM_STATUS,
      state: 'authenticating',
      subscribedFacilities: [],
      sessionKind: null,
      sessionSerial: null,
    }

    function connectCalls(): number {
      return invokeMock.mock.calls.filter(([command]) => command === 'vnas_connect').length
    }

    beforeEach(() => {
      useVnasStore.setState({ status: authenticating })
      invokeMock.mockImplementation(async (command: string, args?: { callbackUrl?: string }) => {
        if (command === 'vnas_handle_oauth_callback') {
          return args?.callbackUrl?.endsWith('state=right') === true
        }
        return command === 'vnas_get_status' ? hostStatus : null
      })
    })

    it('is refused and leaves the sign-in pending', async () => {
      const callback = useVnasStore.getState().handleOAuthCallback('tc3d://oauth/callback?code=p1&state=wrong')
      await expect(callback).rejects.toThrow(FOREIGN_SIGN_IN_LINK)

      expect(useVnasStore.getState().status).toEqual({ ...authenticating, error: FOREIGN_SIGN_IN_LINK })
      expect(connectCalls()).toBe(0)
    })

    /** How often the host was handed `callbackUrl` */
    function handledCalls(callbackUrl: string): number {
      return invokeMock.mock.calls.filter(
        ([command, args]) => command === 'vnas_handle_oauth_callback' && args?.callbackUrl === callbackUrl
      ).length
    }

    it('is refused again when it comes again', async () => {
      const junk = 'tc3d://oauth/callback?code=twice&state=wrong'

      await expect(useVnasStore.getState().handleOAuthCallback(junk)).rejects.toThrow(FOREIGN_SIGN_IN_LINK)
      await expect(useVnasStore.getState().handleOAuthCallback(junk)).rejects.toThrow(FOREIGN_SIGN_IN_LINK)

      expect(useVnasStore.getState().status).toEqual({ ...authenticating, error: FOREIGN_SIGN_IN_LINK })
      expect(connectCalls()).toBe(0)
    })

    it('pasted text that is no sign-in link is refused each time and never reaches the host', async () => {
      for (const text of ['p1', 'https://auth.vatsim.net/?code=p1&state=right', 'p1']) {
        await expect(useVnasStore.getState().handleOAuthCallback(text)).rejects.toThrow(NOT_A_SIGN_IN_LINK)
        expect(useVnasStore.getState().status).toEqual({ ...authenticating, error: NOT_A_SIGN_IN_LINK })
        expect(handledCalls(text)).toBe(0)
      }
      expect(connectCalls()).toBe(0)
    })

    it('pasted text that is no sign-in link shows its refusal after a kick, once a new sign-in started', async () => {
      const kicked = { reason: 'Removed from the room', forcible: true }
      useVnasStore.setState({ status: { ...authenticating, state: 'disconnected', lastSessionEnd: kicked } })

      await useVnasStore.getState().startAuth('yaat1')
      await expect(useVnasStore.getState().handleOAuthCallback('p1')).rejects.toThrow(NOT_A_SIGN_IN_LINK)

      expect(getVnasErrorLine(useVnasStore.getState().status)).toBe(NOT_A_SIGN_IN_LINK)
    })

    it('does not let a right link still in flight through again', async () => {
      const right = 'tc3d://oauth/callback?code=flight&state=right'
      let answerRight: (accepted: boolean) => void = () => {}
      const rightAnswer = new Promise<boolean>((resolve) => {
        answerRight = resolve
      })
      invokeMock.mockImplementation(async (command: string, args?: { callbackUrl?: string }) => {
        if (command === 'vnas_handle_oauth_callback') {
          return args?.callbackUrl === right ? rightAnswer : false
        }
        return command === 'vnas_get_status' ? hostStatus : null
      })

      const first = useVnasStore.getState().handleOAuthCallback(right)
      const junk = useVnasStore.getState().handleOAuthCallback('tc3d://oauth/callback?code=flight&state=wrong')
      await expect(junk).rejects.toThrow(FOREIGN_SIGN_IN_LINK)
      const again = useVnasStore.getState().handleOAuthCallback(right)
      answerRight(true)
      await Promise.all([first, again])

      expect(handledCalls(right)).toBe(1)
      expect(connectCalls()).toBe(1)
    })

    it('leaves two right links at once to one connect', async () => {
      const right = 'tc3d://oauth/callback?code=atonce&state=right'

      await Promise.all([
        useVnasStore.getState().handleOAuthCallback(right),
        useVnasStore.getState().handleOAuthCallback(right),
      ])

      expect(handledCalls(right)).toBe(1)
      expect(connectCalls()).toBe(1)
    })

    it('leaves no link remembered once a new sign-in starts', async () => {
      const right = 'tc3d://oauth/callback?code=restart&state=right'
      const junk = 'tc3d://oauth/callback?code=restart&state=wrong'
      await useVnasStore.getState().handleOAuthCallback(right)
      await expect(useVnasStore.getState().handleOAuthCallback(junk)).rejects.toThrow(FOREIGN_SIGN_IN_LINK)

      await useVnasStore.getState().startAuth('live')

      await useVnasStore.getState().handleOAuthCallback(right)
      await expect(useVnasStore.getState().handleOAuthCallback(junk)).rejects.toThrow(FOREIGN_SIGN_IN_LINK)
      expect(handledCalls(right)).toBe(2)
      expect(handledCalls(junk)).toBe(2)
    })

    it('does not stop the right link after it from connecting', async () => {
      const refused = useVnasStore.getState().handleOAuthCallback('tc3d://oauth/callback?code=p2&state=wrong')
      await expect(refused).rejects.toThrow(FOREIGN_SIGN_IN_LINK)

      await useVnasStore.getState().handleOAuthCallback('tc3d://oauth/callback?code=p2&state=right')

      // The connected state itself comes with the host's event, not from the connect
      expect(connectCalls()).toBe(1)
      expect(useVnasStore.getState().status.error).toBeNull()
    })
  })

  it('does not go back to a session whose read lands after the disconnect', async () => {
    const read = heldFirstStatusRead(ROOM_STATUS)
    const reading = useVnasStore.getState().getStatus()
    await read.requested

    await useVnasStore.getState().disconnect()
    read.release()
    await reading

    const { status } = useVnasStore.getState()
    expect(status.state).toBe('disconnected')
    expect(status.sessionSerial).toBeNull()
    expect(status.subscribedFacilities).toEqual([])
  })

  it("drops the ended session's aircraft when the session ends to waiting", async () => {
    useVnasStore.setState({ aircraftStates: twoSessionAircraft() })

    await useVnasStore.getState().followSessionState({ state: 'waitingForSession', sessionSerial: null })

    expect(useVnasStore.getState().aircraftStates.size).toBe(0)
  })

  it("strips the ended session's vNAS observations from the timeline when the session ends to waiting", async () => {
    const dropSourceObservations = vi.spyOn(useAircraftTimelineStore.getState(), 'dropSourceObservations')
    onTestFinished(() => dropSourceObservations.mockRestore())

    await useVnasStore.getState().followSessionState({ state: 'waitingForSession', sessionSerial: null })

    expect(dropSourceObservations).toHaveBeenCalledWith('vnas')
  })

  it("drops the old session's aircraft on a room switch and keeps the join's serial and follow", async () => {
    // The store is in the old room session (connected): the switch reaches subscribing with no waitingForSession between
    useVnasStore.setState({ aircraftStates: twoSessionAircraft(), followPending: false })

    await useVnasStore.getState().followSessionState({ state: 'subscribing', sessionSerial: 2 })

    const state = useVnasStore.getState()
    expect(state.aircraftStates.size).toBe(0)
    expect(state.status.sessionSerial).toBe(2)
    expect(state.followPending).toBe(true)
  })

  it("drops the ended session's aircraft on a disconnect", async () => {
    useVnasStore.setState({ aircraftStates: twoSessionAircraft() })

    await useVnasStore.getState().followSessionState({ state: 'disconnected', sessionSerial: null })

    expect(useVnasStore.getState().aircraftStates.size).toBe(0)
  })

  it('keeps the aircraft through a state that is not a session change', async () => {
    useVnasStore.setState({ aircraftStates: twoSessionAircraft() })

    await useVnasStore.getState().followSessionState({ state: 'connected', sessionSerial: 1 })

    expect(useVnasStore.getState().aircraftStates.size).toBe(2)
  })
})
