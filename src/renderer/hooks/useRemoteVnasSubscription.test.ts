import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** Runs a hook as renders of one component: refs last, an effect runs again when a dependency changed. */
const react = vi.hoisted(() => {
  type Effect = () => undefined | (() => void)
  const slots: unknown[] = []
  let next = 0
  return {
    effects: [] as Effect[],
    cleanups: [] as ((() => void) | undefined)[],
    reset() {
      slots.length = 0
      this.effects = []
      this.cleanups = []
    },
    render(hook: () => void) {
      next = 0
      hook()
      for (const effect of this.effects.splice(0)) this.cleanups.push(effect())
    },
    useRef<T>(initial: T): { current: T } {
      const slot = next++
      slots[slot] ??= { current: initial }
      return slots[slot] as { current: T }
    },
    useEffect(effect: Effect, deps?: unknown[]) {
      const slot = next++
      const before = slots[slot] as unknown[] | undefined
      if (!before || deps?.some((dep, i) => !Object.is(dep, before[i]))) this.effects.push(effect)
      slots[slot] = deps ?? []
    },
  }
})
vi.mock('react', () => ({
  useEffect: (effect: () => undefined | (() => void), deps?: unknown[]) => react.useEffect(effect, deps),
  useMemo: <T>(make: () => T) => make(),
  useRef: <T>(initial: T) => react.useRef(initial),
}))

/** Also cuts the store cycle through airportStore; see tests/vnasStore.subscribe.test.ts. */
const airportState = vi.hoisted(() => ({ currentAirport: { icao: 'KSFO' } }))
vi.mock('@/stores/airportStore', () => ({
  useAirportStore: Object.assign((selector: (state: typeof airportState) => unknown) => selector(airportState), {
    getState: () => airportState,
  }),
}))

/** The real store, read without React's subscription: each render here is made by the test. */
vi.mock('@/stores/vnasStore', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/stores/vnasStore')>()
  const read = (selector: (state: ReturnType<typeof real.useVnasStore.getState>) => unknown) =>
    selector(real.useVnasStore.getState())
  return { ...real, useVnasStore: Object.assign(read, real.useVnasStore) }
})

vi.mock('@/services/MSFSModelConversionService', () => ({ MSFSModelConversionService: { hostGeneration: vi.fn() } }))

import { useRemoteObservations } from '@/hooks/useRemoteObservations'
import { useRemoteVnasSubscription } from '@/hooks/useRemoteVnasSubscription'
import { useVnasStore } from '@/stores/vnasStore'

class FakeSocket {
  static readonly OPEN = 1
  static latest: FakeSocket
  readyState = 1
  sent: string[] = []
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null

  constructor() {
    FakeSocket.latest = this
  }

  close() {
    this.readyState = 2
  }

  send(text: string) {
    this.sent.push(text)
  }
}

let closeSocket: (() => void) | undefined

const requests = () => FakeSocket.latest.sent.map((text) => JSON.parse(text))
const SUBSCRIBE_SFO = { action: 'subscribe', facilityId: 'SFO' }

/** One message of the host, then the render it causes. */
function hostSends(type: 'init' | 'session_facilities', session: string[], subscribed: string[]) {
  const message = { type, session_facilities: session, subscribed_facilities: subscribed }
  FakeSocket.latest.onmessage?.({ data: JSON.stringify(message) })
  react.render(useRemoteVnasSubscription)
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.useFakeTimers()
  vi.stubGlobal('window', Object.assign(new EventTarget(), { location: { origin: 'http://host:8765' } }))
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }))
  vi.stubGlobal('WebSocket', FakeSocket)
  useVnasStore.getState().setSessionFacilities([])
  useVnasStore.getState().setSubscribedFacilities([])
  react.reset()
  useRemoteObservations()
  closeSocket = react.effects.splice(0)[0]?.()
  FakeSocket.latest.onopen?.()
  react.reset()
})

afterEach(() => {
  closeSocket?.()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe("a remote page's vNAS subscription to the airport in view", () => {
  it('a browser connected before the join asks for its airport once the list comes', () => {
    hostSends('init', [], [])
    expect(requests()).toEqual([])
    hostSends('session_facilities', ['SFO', 'OAK'], [])
    expect(requests()).toEqual([SUBSCRIBE_SFO])
  })

  it('asks again after a session change, though it was subscribed before', () => {
    hostSends('init', ['SFO'], ['SFO'])
    expect(requests()).toEqual([])
    hostSends('session_facilities', [], [])
    hostSends('session_facilities', ['SFO'], [])
    expect(requests()).toEqual([SUBSCRIBE_SFO])
  })

  it('asks for nothing while its airport is not in the list', () => {
    hostSends('init', [], [])
    hostSends('session_facilities', ['OAK'], [])
    expect(useVnasStore.getState().sessionFacilities).toEqual(['OAK'])
    expect(requests()).toEqual([])
  })
})
