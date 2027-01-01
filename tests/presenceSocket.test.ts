import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const reactMock = vi.hoisted(() => ({ effect: null as null | (() => void | (() => void)) }))
vi.mock('react', () => ({
  useEffect: (effect: () => void | (() => void)) => {
    reactMock.effect = effect
  },
}))

const fakes = vi.hoisted(() => ({
  staleOfficialScenery: vi.fn<() => Promise<string[]>>(),
  reloadOfficialScenery: vi.fn<(code: string) => Promise<SceneryChange>>(),
  followDefaultCamera: vi.fn<(code: string, options: { turnIfUnmoved: boolean }) => void>(),
  readSharedAirports: vi.fn<() => Promise<void>>(),
  followAirportNotice: vi.fn<(data: unknown) => void>(),
}))
vi.mock('@/services/sharedAirportNews', () => ({
  readSharedAirports: fakes.readSharedAirports,
  followAirportNotice: fakes.followAirportNotice,
}))
vi.mock('@/utils/tauriApi', () => ({ isTauri: () => false }))
vi.mock('@/services/ModService', () => ({
  modService: {
    staleOfficialScenery: fakes.staleOfficialScenery,
    reloadOfficialScenery: fakes.reloadOfficialScenery,
  },
}))
vi.mock('@/stores/airportStore', () => ({
  useAirportStore: { getState: () => ({ followDefaultCamera: fakes.followDefaultCamera }) },
}))

import { openPresence, usePresenceWebSocket } from '@/hooks/usePresenceWebSocket'
import type { SceneryChange } from '@/services/ModService'

class FakeSocket {
  static instances: FakeSocket[] = []
  url: string
  closed = false
  onopen: (() => void) | null = null
  onmessage: ((event: { data: unknown }) => void) | null = null
  onclose: ((event: { code: number; reason: string }) => void) | null = null
  onerror: ((error: unknown) => void) | null = null

  constructor(url: string) {
    this.url = url
    FakeSocket.instances.push(this)
  }

  close() {
    this.closed = true
    this.onclose?.({ code: 1000, reason: '' })
  }

  open() {
    this.onopen?.()
  }

  message(data: unknown) {
    this.onmessage?.({ data })
  }

  disconnect() {
    this.onclose?.({ code: 1006, reason: '' })
  }
}

type Listener = () => void
let visibility: 'visible' | 'hidden' = 'visible'
const listeners = new Set<Listener>()
const fakeDocument = {
  get visibilityState() {
    return visibility
  },
  addEventListener: (type: string, listener: Listener) => {
    if (type === 'visibilitychange') listeners.add(listener)
  },
  removeEventListener: (type: string, listener: Listener) => {
    if (type === 'visibilitychange') listeners.delete(listener)
  },
}

function setVisibility(state: 'visible' | 'hidden') {
  visibility = state
  for (const listener of [...listeners]) listener()
}

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve()
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.useFakeTimers()
  FakeSocket.instances = []
  listeners.clear()
  visibility = 'visible'
  reactMock.effect = null
  fakes.staleOfficialScenery.mockReset().mockResolvedValue([])
  fakes.reloadOfficialScenery.mockReset().mockResolvedValue('changed')
  fakes.followDefaultCamera.mockReset()
  fakes.readSharedAirports.mockReset().mockResolvedValue()
  fakes.followAirportNotice.mockReset()
  vi.stubGlobal('window', { location: { protocol: 'http:', host: 'host:8765' } })
  vi.stubGlobal('document', fakeDocument)
  vi.stubGlobal('WebSocket', FakeSocket)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('openPresence', () => {
  it('compares with the host on every open', async () => {
    const stop = openPresence()
    expect(FakeSocket.instances).toHaveLength(1)
    expect(FakeSocket.instances[0].url).toBe('ws://host:8765/api/presence')
    const first = FakeSocket.instances[0]
    first.open()
    await settle()
    expect(fakes.staleOfficialScenery).toHaveBeenCalledTimes(1)
    expect(fakes.readSharedAirports).toHaveBeenCalledTimes(1)

    first.disconnect()
    vi.advanceTimersByTime(5000)
    expect(FakeSocket.instances).toHaveLength(2)
    const second = FakeSocket.instances[1]
    second.open()
    await settle()
    expect(fakes.staleOfficialScenery).toHaveBeenCalledTimes(2)
    expect(fakes.readSharedAirports).toHaveBeenCalledTimes(2)
    stop()
  })

  it('hands every message to the shared airport news', () => {
    const stop = openPresence()
    const socket = FakeSocket.instances[0]
    socket.open()
    const message = JSON.stringify({ type: 'airports_changed' })
    socket.message(message)
    expect(fakes.followAirportNotice).toHaveBeenCalledExactlyOnceWith(message)
    stop()
  })

  it('reconnects five seconds after the socket closes', () => {
    const stop = openPresence()
    const first = FakeSocket.instances[0]
    first.disconnect()
    vi.advanceTimersByTime(4999)
    expect(FakeSocket.instances).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(FakeSocket.instances).toHaveLength(2)
    stop()
  })

  it('a hidden page does nothing and a visible page replaces the socket', async () => {
    const stop = openPresence()
    const first = FakeSocket.instances[0]
    first.open()
    await settle()

    setVisibility('hidden')
    expect(FakeSocket.instances).toHaveLength(1)
    expect(first.closed).toBe(false)

    setVisibility('visible')
    expect(first.closed).toBe(true)
    expect(FakeSocket.instances).toHaveLength(2)
    const second = FakeSocket.instances[1]
    expect(second.closed).toBe(false)
    second.open()
    await settle()
    vi.advanceTimersByTime(60000)
    expect(FakeSocket.instances).toHaveLength(2)
    expect(fakes.staleOfficialScenery).toHaveBeenCalledTimes(2)
    expect(fakes.readSharedAirports).toHaveBeenCalledTimes(2)
    stop()
  })

  it('a page that becomes visible opens one socket when a reconnect was waiting', async () => {
    const stop = openPresence()
    const first = FakeSocket.instances[0]
    first.disconnect()
    setVisibility('hidden')
    setVisibility('visible')
    expect(FakeSocket.instances).toHaveLength(2)
    vi.advanceTimersByTime(60000)
    expect(FakeSocket.instances).toHaveLength(2)
    stop()
  })

  it('stop closes the socket and never reconnects', async () => {
    const stop = openPresence()
    const first = FakeSocket.instances[0]
    first.open()
    await settle()

    stop()
    expect(first.closed).toBe(true)
    vi.advanceTimersByTime(60000)
    setVisibility('hidden')
    setVisibility('visible')
    expect(FakeSocket.instances).toHaveLength(1)
    expect(fakes.staleOfficialScenery).toHaveBeenCalledTimes(1)
  })

  it('stop cancels a reconnect that was waiting', () => {
    const stop = openPresence()
    const first = FakeSocket.instances[0]
    first.disconnect()
    stop()
    vi.advanceTimersByTime(60000)
    expect(FakeSocket.instances).toHaveLength(1)
  })

  it('an unknown message and a frame that is not JSON change nothing', async () => {
    const stop = openPresence()
    const socket = FakeSocket.instances[0]
    socket.open()
    await settle()

    socket.message(JSON.stringify({ type: 'vnas_state', state: 'connected' }))
    socket.message('not json')
    await settle()

    expect(fakes.reloadOfficialScenery).not.toHaveBeenCalled()
    expect(fakes.followDefaultCamera).not.toHaveBeenCalled()
    expect(console.error).not.toHaveBeenCalled()
    stop()
  })

  it('follows a scenery_changed message from the host', async () => {
    const stop = openPresence()
    const socket = FakeSocket.instances[0]
    socket.open()
    await settle()

    socket.message(JSON.stringify({ type: 'scenery_changed', code: 'KSFO' }))
    await settle()

    expect(fakes.reloadOfficialScenery).toHaveBeenCalledWith('KSFO')
    expect(fakes.followDefaultCamera).toHaveBeenCalledWith('KSFO', { turnIfUnmoved: false })
    stop()
  })

  it('the desktop page opens no presence socket', () => {
    vi.stubGlobal('window', { location: { protocol: 'http:', host: 'host:8765' }, __TAURI__: {} })
    const stop = openPresence()
    expect(FakeSocket.instances).toHaveLength(0)
    stop()
  })
})

describe('usePresenceWebSocket', () => {
  it('the hook cleanup closes the socket and never reconnects', () => {
    usePresenceWebSocket()
    expect(reactMock.effect).not.toBeNull()
    const cleanup = reactMock.effect?.()
    expect(FakeSocket.instances).toHaveLength(1)
    const first = FakeSocket.instances[0]
    if (typeof cleanup !== 'function') throw new Error('the hook returned no cleanup')
    cleanup()
    expect(first.closed).toBe(true)
    vi.advanceTimersByTime(60000)
    expect(FakeSocket.instances).toHaveLength(1)
  })
})
