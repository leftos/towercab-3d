import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const reactMock = vi.hoisted(() => ({ effects: [] as (() => undefined | (() => void))[] }))
vi.mock('react', () => ({
  useEffect: (effect: () => undefined | (() => void)) => {
    reactMock.effects.push(effect)
  },
  useCallback: <T>(callback: T) => callback,
  useRef: <T>(initial: T) => ({ current: initial }),
}))

const stores = vi.hoisted(() => {
  const storeOf = <T extends object>(state: T) =>
    Object.assign((selector: (state: T) => unknown) => selector(state), { getState: () => state })
  const timeline = { addObservationBatch: vi.fn(), removeAircraft: vi.fn(), applySourceDrops: vi.fn() }
  const vnas = { setSubscribedFacilities: vi.fn(), setSessionFacilities: vi.fn(), setStateOnly: vi.fn() }
  const status = { setWsConnected: vi.fn(), recordObservation: vi.fn(), setAirportSync: vi.fn() }
  return { timeline, vnas, status, storeOf }
})
vi.mock('@/stores/aircraftTimelineStore', () => ({ useAircraftTimelineStore: stores.storeOf(stores.timeline) }))
vi.mock('@/stores/vnasStore', () => ({ useVnasStore: stores.storeOf(stores.vnas) }))
vi.mock('@/stores/remoteStatusStore', () => ({ useRemoteStatusStore: stores.storeOf(stores.status) }))

const hostGeneration = vi.hoisted(() => vi.fn<(generation: number | undefined) => void>())
vi.mock('@/services/MSFSModelConversionService', () => ({ MSFSModelConversionService: { hostGeneration } }))

import { requestRemoteSubscription, useRemoteObservations } from '@/hooks/useRemoteObservations'

class FakeSocket {
  static readonly OPEN = 1
  static instances: FakeSocket[] = []
  readyState = 0
  sent: string[] = []
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onclose: ((event: { code: number; reason: string }) => void) | null = null
  onerror: ((error: unknown) => void) | null = null

  constructor(readonly url: string) {
    FakeSocket.instances.push(this)
  }

  /** As in a browser, the close event comes later, when the test calls `disconnect`. */
  close() {
    this.readyState = 2
  }

  send(text: string) {
    this.sent.push(text)
  }

  open() {
    this.readyState = 1
    this.onopen?.()
  }

  message(message: object) {
    this.onmessage?.({ data: JSON.stringify(message) })
  }

  disconnect() {
    this.readyState = 3
    this.onclose?.({ code: 1006, reason: '' })
  }
}

const HEARTBEAT = { type: 'heartbeat' }
const VNAS_STATE = { type: 'vnas_state', state: 'connected' }
/** What the host sends as a socket opens */
const GREETING = [
  { type: 'init', session_facilities: [], subscribed_facilities: [], vnas_state: 'connected' },
  { type: 'airport_sync', icao: null, realtraffic_active: false },
  HEARTBEAT,
]
const START = Date.UTC(2026, 0, 1)

let fakeWindow: EventTarget
let fakeDocument: EventTarget & { visibilityState: 'visible' | 'hidden' }
let unmount: () => void

const socketCount = () => FakeSocket.instances.length
const latest = () => FakeSocket.instances[FakeSocket.instances.length - 1]
const liveSockets = () => FakeSocket.instances.filter((socket) => socket.readyState < 2)

function show() {
  fakeDocument.visibilityState = 'visible'
  fakeDocument.dispatchEvent(new Event('visibilitychange'))
}

function hide() {
  fakeDocument.visibilityState = 'hidden'
  fakeDocument.dispatchEvent(new Event('visibilitychange'))
}

const comeOnline = () => fakeWindow.dispatchEvent(new Event('online'))

/** Let time pass with every timer stopped, as while a laptop sleeps. */
const sleepFor = (ms: number) => vi.setSystemTime(Date.now() + ms)

/** Open the page's socket and let the host send its first heartbeat. */
function openWithHeartbeat(): FakeSocket {
  const socket = latest()
  socket.open()
  socket.message(HEARTBEAT)
  return socket
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.useFakeTimers({ now: START })
  vi.clearAllMocks()
  FakeSocket.instances = []
  reactMock.effects = []
  fakeWindow = Object.assign(new EventTarget(), { location: { origin: 'http://host:8765' } })
  fakeDocument = Object.assign(new EventTarget(), { visibilityState: 'visible' as const })
  vi.stubGlobal('window', fakeWindow)
  vi.stubGlobal('document', fakeDocument)
  vi.stubGlobal('WebSocket', FakeSocket)
  useRemoteObservations()
  const cleanups = reactMock.effects.map((effect) => effect())
  unmount = () => {
    for (const cleanup of cleanups) cleanup?.()
  }
})

afterEach(() => {
  unmount()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the aircraft socket of a remote page', () => {
  it('connects once to the host and tells when it is connected', () => {
    expect(socketCount()).toBe(1)
    expect(latest().url).toBe('ws://host:8765/api/observations/ws')
    latest().open()
    expect(stores.status.setWsConnected).toHaveBeenLastCalledWith(true)
  })

  it.each([
    { trigger: 'becomes visible', wake: show },
    { trigger: 'comes online', wake: comeOnline },
  ])('is replaced when the page $trigger after 30 s of silence', ({ wake }) => {
    const first = openWithHeartbeat()

    sleepFor(29_999)
    wake()
    expect(socketCount()).toBe(1)

    sleepFor(1)
    wake()
    expect(socketCount()).toBe(2)
    expect(liveSockets()).toEqual([latest()])
    expect(first.readyState).toBe(2)
    expect(stores.status.setWsConnected).toHaveBeenLastCalledWith(false)

    latest().open()
    expect(stores.status.setWsConnected).toHaveBeenLastCalledWith(true)
  })

  it.each([
    { trigger: 'when the page becomes visible', wake: () => [sleepFor(30_000), show()] },
    { trigger: 'when the page comes online', wake: () => [sleepFor(30_000), comeOnline()] },
    { trigger: 'by the check of the page itself', wake: () => vi.advanceTimersByTime(30_000) },
  ])('is replaced $trigger after 30 s in which only the greeting came', ({ wake }) => {
    latest().open()
    for (const message of GREETING) latest().message(message)
    wake()
    expect(socketCount()).toBe(2)
    expect(liveSockets()).toEqual([latest()])
  })

  it('is replaced when the page becomes visible after the clock was set back', () => {
    openWithHeartbeat()
    sleepFor(-60_000)
    show()
    expect(socketCount()).toBe(2)
    expect(liveSockets()).toEqual([latest()])
  })

  it('stays when the page is hidden after 30 s of silence', () => {
    openWithHeartbeat()
    sleepFor(60_000)
    hide()
    expect(socketCount()).toBe(1)
  })

  it('is replaced by the check of the page itself after 30 s of silence', () => {
    openWithHeartbeat()
    vi.advanceTimersByTime(29_999)
    expect(socketCount()).toBe(1)
    vi.advanceTimersByTime(1)
    expect(socketCount()).toBe(2)
    expect(liveSockets()).toEqual([latest()])
  })

  it('stays while any message comes within 30 s', () => {
    const socket = openWithHeartbeat()
    for (let i = 0; i < 10; i++) {
      vi.advanceTimersByTime(20_000)
      socket.message(i % 2 === 0 ? HEARTBEAT : VNAS_STATE)
    }
    show()
    comeOnline()
    expect(socketCount()).toBe(1)
  })

  it('is replaced again when the new one never opens', () => {
    openWithHeartbeat()
    vi.advanceTimersByTime(30_000)
    expect(socketCount()).toBe(2)
    vi.advanceTimersByTime(30_000)
    expect(socketCount()).toBe(3)
    expect(liveSockets()).toEqual([latest()])
  })

  it('is never replaced for silence while the host has sent no heartbeat', () => {
    const socket = latest()
    socket.open()
    socket.message(VNAS_STATE)
    vi.advanceTimersByTime(600_000)
    show()
    comeOnline()
    expect(socketCount()).toBe(1)
    expect(socket.readyState).toBe(1)
  })

  it('is opened again three seconds after it closes', () => {
    openWithHeartbeat().disconnect()
    expect(stores.status.setWsConnected).toHaveBeenLastCalledWith(false)
    vi.advanceTimersByTime(2_999)
    expect(socketCount()).toBe(1)
    vi.advanceTimersByTime(1)
    expect(socketCount()).toBe(2)
  })

  it('is opened once when the page wakes while a reconnect waits', () => {
    openWithHeartbeat().disconnect()
    sleepFor(60_000)
    show()
    comeOnline()
    expect(socketCount()).toBe(2)
    latest().open()
    vi.advanceTimersByTime(20_000)
    expect(socketCount()).toBe(2)
  })

  it('changes nothing by the late events of a replaced socket', () => {
    const first = openWithHeartbeat()
    sleepFor(30_000)
    show()
    latest().open()
    vi.clearAllMocks()

    first.open()
    first.message(VNAS_STATE)
    first.disconnect()
    vi.advanceTimersByTime(20_000)

    expect(stores.vnas.setStateOnly).not.toHaveBeenCalled()
    expect(stores.status.setWsConnected).not.toHaveBeenCalled()
    expect(socketCount()).toBe(2)
  })

  it('carries a request over the replacing socket', () => {
    const first = openWithHeartbeat()
    sleepFor(30_000)
    show()
    latest().open()
    requestRemoteSubscription('SFO')
    expect(first.sent).toEqual([])
    expect(latest().sent.map((text) => JSON.parse(text))).toEqual([{ action: 'subscribe', facilityId: 'SFO' }])
  })

  it('is closed for good when the page unmounts', () => {
    const socket = openWithHeartbeat()
    unmount()
    expect(socket.readyState).toBe(2)
    socket.disconnect()
    vi.advanceTimersByTime(60_000)
    show()
    comeOnline()
    expect(socketCount()).toBe(1)
  })
})

describe('the messages of the host', () => {
  it.each(['disconnected', 'connected'])('applies the session state "%s" of the first message', (state) => {
    latest().open()
    latest().message({ type: 'init', session_facilities: [], subscribed_facilities: [], vnas_state: state })
    expect(stores.vnas.setStateOnly).toHaveBeenCalledExactlyOnceWith(state)
    expect(stores.vnas.setSessionFacilities).toHaveBeenCalledWith([])
  })

  it('takes the airports and subscriptions of a later message', () => {
    latest().open()
    latest().message({ type: 'session_facilities', session_facilities: ['SFO', 'OAK'], subscribed_facilities: ['OAK'] })
    expect(stores.vnas.setSessionFacilities).toHaveBeenCalledExactlyOnceWith(['SFO', 'OAK'])
    expect(stores.vnas.setSubscribedFacilities).toHaveBeenCalledExactlyOnceWith(['OAK'])
  })

  it('hands on the number of the model cache in the greeting and in its own message', async () => {
    latest().open()
    latest().message({ ...GREETING[0], cache_generation: 41 })
    latest().message({ type: 'model_cache', generation: 42 })
    await vi.dynamicImportSettled()
    expect(hostGeneration.mock.calls).toEqual([[41], [42]])
  })

  it('takes the greeting of a host without that number, and hands on none', async () => {
    latest().open()
    latest().message(GREETING[0])
    await vi.dynamicImportSettled()
    expect(stores.vnas.setSessionFacilities).toHaveBeenCalledWith([])
    expect(hostGeneration).not.toHaveBeenCalledWith(expect.anything())
  })

  it('takes a heartbeat for nothing but a sign of life', () => {
    openWithHeartbeat()
    const actions = [...Object.values(stores.timeline), ...Object.values(stores.vnas), stores.status.recordObservation]
    for (const action of actions) expect(action).not.toHaveBeenCalled()
    expect(console.error).not.toHaveBeenCalled()
  })
})
