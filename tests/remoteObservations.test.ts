// @vitest-environment node
/**
 * A remote browser maps the host's WebSocket observation into the timeline observation, carrying the height above
 * ground when the host sends it and leaving it absent when the key is missing (an older host, or a source without
 * a height). The host relays ground track, vertical rate and ground state as unknown when its source gives none,
 * so the remote timeline derives them from positions the way the host does.
 *
 * A drop of a source on the host reaches the browser with its seed, whose times keep their age on the browser's clock,
 * and the browser strips, holds or removes the aircraft as the host does.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SourceDrop } from '@/stores/heldUpdates'
import type { AircraftMetadata, AircraftObservation, RemoteObservationData } from '@/types'
import type { RemoteSourceDrop } from '@/types/remote'
import type { PilotData } from '@/types/vatsim'

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }))
vi.mock('@tauri-apps/api/core', () => ({ invoke }))
// The remote hook runs without a renderer: its effect runs at once
vi.mock('react', () => {
  const api = {
    useRef: <T>(initial: T) => ({ current: initial }),
    useEffect: (effect: () => unknown) => {
      effect()
    },
    useCallback: <T>(callback: T) => callback,
  }
  return { ...api, default: api }
})
vi.spyOn(console, 'log').mockImplementation(() => {})
// A store's selector reads the current state, since the hook runs outside a component
vi.mock('zustand', async () => {
  const { createStore } = await vi.importActual<typeof import('zustand/vanilla')>('zustand/vanilla')
  const make = (init: Parameters<typeof createStore>[0]) => {
    const api = createStore(init)
    const useStore = (selector: (state: unknown) => unknown = (state) => state) => selector(api.getState())
    return Object.assign(useStore, api)
  }
  return { create: (init?: Parameters<typeof createStore>[0]) => (init ? make(init) : make) }
})

type RemoteModule = typeof import('@/hooks/useRemoteObservations')
type ServiceModule = typeof import('@/services/SettingsSharedWorkerService')
type TimelineModule = typeof import('@/stores/aircraftTimelineStore')

const NOW = 1_700_000_000_000

// The modules load at the top level, where collection runs them with no timeout (tests/setup/hookBudget.ts).
// vnasStore registers a removal listener at module init; loading it first resolves the store import cycle in the
// order the app does.
await import('@/stores/vnasStore')
const { toTimelineObservation }: RemoteModule = await import('@/hooks/useRemoteObservations')
const { settingsSharedWorkerService, toRemoteObservation }: ServiceModule = await import(
  '@/services/SettingsSharedWorkerService'
)
const { useAircraftTimelineStore }: TimelineModule = await import('@/stores/aircraftTimelineStore')
const { restingHeightFor } = await import('@/utils/aircraft/restingHeight')
const { useVatsimStore } = await import('@/stores/vatsimStore')
const { registerDropBroadcastCallback: registerHostDrops }: TimelineModule = await import('@/stores/aircraftTimelineStore')

/** A remote browser's own stores, with the socket its hook opened to the host. */
async function loadBrowser() {
  const sockets: FakeSocket[] = []
  class FakeSocket {
    onmessage: ((event: { data: string }) => void) | null = null
    constructor() {
      sockets.push(this)
    }
    close() {}
  }
  vi.resetModules()
  await import('@/stores/vnasStore')
  const timeline = await import('@/stores/aircraftTimelineStore')
  const { useRemoteObservations } = await import('@/hooks/useRemoteObservations')
  vi.stubGlobal('WebSocket', FakeSocket)
  vi.stubGlobal('window', Object.assign(new EventTarget(), { location: { origin: 'http://host:8765' } }))
  vi.stubGlobal('document', new EventTarget())
  useRemoteObservations()
  vi.unstubAllGlobals()
  const receive = (message: object) => sockets[0].onmessage?.({ data: JSON.stringify(message) })
  return { ...timeline, receive }
}

const browser = await loadBrowser()
const { toSourceDrops }: RemoteModule = await import('@/hooks/useRemoteObservations')

const METADATA: AircraftMetadata = {
  cid: 1234567,
  aircraftType: 'B738',
  transponder: '1200',
  departure: 'KLAX',
  arrival: 'KOAK',
}

function wireObservation(extra: Partial<RemoteObservationData> = {}): RemoteObservationData {
  return {
    callsign: 'DAL123',
    latitude: 37.72,
    longitude: -122.22,
    altitude: 10,
    heading: 90,
    groundspeed: 140,
    groundTrack: 90,
    verticalRate: 0,
    onGround: false,
    pitch: null,
    roll: null,
    source: 'vnas',
    observedAt: NOW - 500,
    receivedAt: NOW - 400,
    typeCode: 'B738',
    origin: 'KLAX',
    destination: 'KOAK',
    flightRules: null,
    ...extra,
  }
}

function hostObservation(
  source: AircraftObservation['source'],
  extra: Partial<AircraftObservation> = {},
): AircraftObservation {
  return {
    latitude: 37.72,
    longitude: -122.22,
    altitude: 10,
    heading: 90,
    groundspeed: 140,
    groundTrack: null,
    headingIsTrue: source === 'vnas' || source === 'vatsim',
    onGround: null,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt: NOW - 500,
    receivedAt: NOW - 400,
    source,
    displayDelay: 0,
    ...extra,
  }
}

function relay(observation: AircraftObservation): RemoteObservationData {
  return toRemoteObservation({ callsign: 'DAL123', observation, metadata: METADATA })
}

describe('toRemoteObservation', () => {
  it('relays a VATSIM observation with unknown ground track, vertical rate and ground state', () => {
    const remote = relay(hostObservation('vatsim'))
    expect(remote.groundTrack).toBeNull()
    expect(remote.verticalRate).toBeNull()
    expect(remote.onGround).toBeNull()
  })

  it('relays a RealTraffic observation as reported', () => {
    const remote = relay(
      hostObservation('realtraffic', {
        groundTrack: 87,
        verticalRate: -640,
        onGround: false,
        pitch: 1.5,
        roll: -3.5,
      }),
    )
    expect(remote.groundTrack).toBe(87)
    expect(remote.verticalRate).toBe(-640)
    expect(remote.onGround).toBe(false)
    expect(remote.pitch).toBe(1.5)
    expect(remote.roll).toBe(-3.5)
  })

  it('relays a vNAS observation with its ground track, ground state and height above ground', () => {
    const remote = relay(
      hostObservation('vnas', {
        groundTrack: 90,
        verticalRate: null,
        onGround: true,
        heightAboveGround: 1.25,
      }),
    )
    expect(remote.groundTrack).toBe(90)
    expect(remote.verticalRate).toBeNull()
    expect(remote.onGround).toBe(true)
    expect(remote.heightAboveGround).toBe(1.25)
  })

  it('relays the flag of a seeded groundspeed', () => {
    expect(relay(hostObservation('vnas', { groundspeedIsSeed: true })).groundspeedIsSeed).toBe(true)
  })

  it('leaves the flag undefined for a measured groundspeed', () => {
    expect(relay(hostObservation('vnas')).groundspeedIsSeed).toBeUndefined()
  })
})

describe('toTimelineObservation', () => {
  it('carries heightAboveGround into the observation', () => {
    const { callsign, observation } = toTimelineObservation(wireObservation({ heightAboveGround: 1.25 }), NOW)
    expect(callsign).toBe('DAL123')
    expect(observation.heightAboveGround).toBe(1.25)
  })

  it('leaves heightAboveGround absent when the message has no such key', () => {
    const { observation } = toTimelineObservation(wireObservation(), NOW)
    expect(observation.heightAboveGround).toBeUndefined()
    expect(observation.receivedAt).toBe(NOW)
  })

  it('carries groundspeedIsSeed into the observation', () => {
    const { observation } = toTimelineObservation(wireObservation({ groundspeedIsSeed: true }), NOW)
    expect(observation.groundspeedIsSeed).toBe(true)
  })

  it('leaves groundspeedIsSeed absent when the message has no such key', () => {
    const { observation } = toTimelineObservation(wireObservation(), NOW)
    expect(observation.groundspeedIsSeed).toBeUndefined()
  })

  it('leaves groundspeedIsSeed absent when the message has it null', () => {
    const { observation } = toTimelineObservation(wireObservation({ groundspeedIsSeed: null }), NOW)
    expect(observation.groundspeedIsSeed).toBeUndefined()
  })

  it('keeps the three unknown values null', () => {
    const wire = wireObservation({ groundTrack: null, verticalRate: null, onGround: null })
    const { observation } = toTimelineObservation(wire, NOW)
    expect(observation.groundTrack).toBeNull()
    expect(observation.verticalRate).toBeNull()
    expect(observation.onGround).toBeNull()
  })

  it('reads a message without the three keys as null', () => {
    const legacy: Record<string, unknown> = { ...wireObservation() }
    delete legacy.groundTrack
    delete legacy.verticalRate
    delete legacy.onGround
    const { observation } = toTimelineObservation(legacy as unknown as RemoteObservationData, NOW)
    expect(observation.groundTrack).toBeNull()
    expect(observation.verticalRate).toBeNull()
    expect(observation.onGround).toBeNull()
  })
})

describe('headingIsTrue through the relay', () => {
  it.each([true, false])('keeps a RealTraffic heading flag of %s', (headingIsTrue) => {
    const remote = relay(hostObservation('realtraffic', { headingIsTrue }))
    expect(remote.headingIsTrue).toBe(headingIsTrue)
    expect(toTimelineObservation(remote, NOW).observation.headingIsTrue).toBe(headingIsTrue)
  })

  it.each([true, false])("keeps a RealTraffic heading flag of %s in a source drop's seed", (headingIsTrue) => {
    const seed = relay(hostObservation('realtraffic', { headingIsTrue }))
    const [drop] = toSourceDrops({ drops: [{ callsign: 'DAL123', source: 'vnas', seed, at: NOW }], sent_at: NOW }, NOW)
    expect(drop.seed?.observation.headingIsTrue).toBe(headingIsTrue)
  })

  it.each([
    { source: 'vnas', expected: true },
    { source: 'vatsim', expected: true },
    { source: 'realtraffic', expected: false },
    { source: 'adsb', expected: false },
  ])('reads a $source message without the flag, or with null, as $expected', ({ source, expected }) => {
    for (const extra of [{}, { headingIsTrue: null }]) {
      const { observation } = toTimelineObservation(wireObservation({ source, ...extra }), NOW)
      expect(observation.headingIsTrue).toBe(expected)
    }
  })

  it('reads a VATSIM message that says false as false', () => {
    const { observation } = toTimelineObservation(wireObservation({ source: 'vatsim', headingIsTrue: false }), NOW)
    expect(observation.headingIsTrue).toBe(false)
  })
})

describe('the round through the relay', () => {
  it.each([16_100, undefined])('keeps a round of %s, also in the seed of a source drop', (roundMs) => {
    const sent = JSON.parse(JSON.stringify(relay(hostObservation('realtraffic', { roundMs }))))
    expect('roundMs' in sent).toBe(roundMs !== undefined)
    expect(toTimelineObservation(sent, NOW).observation.roundMs).toBe(roundMs)
    const drops = [{ callsign: 'DAL123', source: 'vnas', seed: sent, at: NOW }]
    expect(toSourceDrops({ drops, sent_at: NOW }, NOW)[0].seed?.observation.roundMs).toBe(roundMs)
  })
})

describe('the drawn delay of the host through the relay', () => {
  it.each([5597.25, undefined])('keeps a delay of %s', (drawnDelayMs) => {
    const sent = JSON.parse(JSON.stringify(relay(hostObservation('adsb', { drawnDelayMs }))))
    expect('drawnDelayMs' in sent).toBe(drawnDelayMs !== undefined)
    expect(toTimelineObservation(sent, NOW).observation.drawnDelayMs).toBe(drawnDelayMs)
  })
})

describe('host to remote round trip', () => {
  const cases: Array<{ name: string; observation: AircraftObservation }> = [
    { name: 'VATSIM', observation: hostObservation('vatsim') },
    {
      name: 'vNAS',
      observation: hostObservation('vnas', {
        groundTrack: 90,
        verticalRate: null,
        onGround: true,
        heightAboveGround: 1.25,
      }),
    },
    {
      name: 'vNAS with a seeded groundspeed',
      observation: hostObservation('vnas', {
        groundTrack: 90,
        verticalRate: null,
        onGround: true,
        heightAboveGround: 1.25,
        groundspeedIsSeed: true,
      }),
    },
    {
      name: 'RealTraffic',
      observation: hostObservation('realtraffic', {
        groundTrack: 87,
        verticalRate: -640,
        onGround: false,
        pitch: 1.5,
        roll: -3.5,
      }),
    },
  ]

  for (const { name, observation } of cases) {
    it(`carries ${name} fields back unchanged`, () => {
      const remote = toRemoteObservation({ callsign: 'DAL123', observation, metadata: METADATA })
      const roundTripped = toTimelineObservation(remote, NOW).observation
      expect(roundTripped.groundTrack).toBe(observation.groundTrack)
      expect(roundTripped.verticalRate).toBe(observation.verticalRate)
      expect(roundTripped.onGround).toBe(observation.onGround)
      expect(roundTripped.heightAboveGround).toBe(observation.heightAboveGround)
      expect(roundTripped.groundspeedIsSeed).toBe(observation.groundspeedIsSeed)
      expect(roundTripped.pitch).toBe(observation.pitch)
      expect(roundTripped.roll).toBe(observation.roll)
    })
  }
})

describe('resting heights a remote screen learns from relayed samples', () => {
  const type = 'AT76'
  const restFt = 9
  const metres = restFt * 0.3048

  /** Relay three stopped vNAS samples from second `fromS` to the timeline store, as a remote browser files them. */
  function relayStopped(callsign: string, fromS: number, extra: Partial<AircraftObservation> = {}): void {
    for (let t = fromS; t < fromS + 3; t++) {
      const observation = hostObservation('vnas', {
        groundspeed: 0,
        onGround: true,
        heightAboveGround: metres,
        observedAt: NOW + t * 1000,
        ...extra,
      })
      const remote = toRemoteObservation({ callsign, observation, metadata: { ...METADATA, aircraftType: type } })
      useAircraftTimelineStore.getState().addObservationBatch([toTimelineObservation(remote, NOW + t * 1000)])
    }
  }

  it('learns nothing from seeded samples and learns from measured ones', () => {
    useAircraftTimelineStore.getState().clear()
    relayStopped('SEED753', 0, { groundspeedIsSeed: true })
    expect(restingHeightFor('SEED753', type)).toBeNull()

    relayStopped('SEED753', 3)
    expect(restingHeightFor('SEED753', type)).toBeCloseTo(metres, 9)
  })
})

describe('broadcastObservations', () => {
  it('sends the host observation to remote browsers with its unknown values null', async () => {
    const input = hostObservation('vatsim')
    const expected = toRemoteObservation({ callsign: 'DAL123', observation: input, metadata: METADATA })
    globalThis.window = { __TAURI_INTERNALS__: {} } as unknown as Window & typeof globalThis

    let resolveCall: (call: { cmd: string; args: unknown }) => void = () => {}
    const called = new Promise<{ cmd: string; args: unknown }>((resolve) => {
      resolveCall = resolve
    })
    invoke.mockReset()
    invoke.mockImplementation((cmd: string, args?: unknown) => {
      resolveCall({ cmd, args })
      return Promise.resolve()
    })

    settingsSharedWorkerService.broadcastObservations([{ callsign: 'DAL123', observation: input, metadata: METADATA }])

    const { cmd, args } = await called
    expect(cmd).toBe('broadcast_observations')
    const payload = args as { observations: RemoteObservationData[] }
    expect(payload.observations[0]).toEqual(expected)
    expect(payload.observations[0].groundTrack).toBeNull()
    expect(payload.observations[0].verticalRate).toBeNull()
    expect(payload.observations[0].onGround).toBeNull()
  })
})

describe('VATSIM pushback through the relay round trip', () => {
  it('interpolates the derived westbound ground track between two reports', () => {
    useAircraftTimelineStore.getState().clear()
    const metresPerDegreeLongitude = 111_320 * Math.cos((37.72 * Math.PI) / 180)
    const first = hostObservation('vatsim', {
      latitude: 37.72,
      longitude: -122.22,
      observedAt: NOW,
      receivedAt: NOW + 1_000,
    })
    const second = hostObservation('vatsim', {
      latitude: 37.72,
      longitude: -122.22 - 20 / metresPerDegreeLongitude,
      observedAt: NOW + 15_000,
      receivedAt: NOW + 16_000,
    })

    for (const [host, receivedAt] of [
      [first, NOW],
      [second, NOW + 15_000],
    ] as const) {
      const remote = toRemoteObservation({ callsign: 'PUSH1', observation: host, metadata: METADATA })
      const { callsign, observation, metadata } = toTimelineObservation(remote, receivedAt)
      useAircraftTimelineStore.getState().addObservation(callsign, observation, metadata)
    }

    const result = useAircraftTimelineStore.getState().getInterpolatedState('PUSH1', NOW + 7_500 + 17_000)
    expect(result).not.toBeNull()
    const track = result?.groundTrack
    expect(track).not.toBeNull()
    const differenceFromWest = Math.abs((((track ?? 0) - 270 + 540) % 360) - 180)
    expect(differenceFromWest).toBeLessThanOrEqual(5)
  })
})

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const CS = 'GHOST41'
/** How far the browser's clock is ahead of the host's where both keep timelines. */
const SKEW_MS = 120_000

/** VATSIM's pilot record, older than the last vNAS sample. */
const PILOT: PilotData = {
  cid: 1234567,
  name: 'Test Pilot',
  callsign: CS,
  server: 'USA-WEST',
  pilot_rating: 0,
  latitude: 37.7,
  longitude: -122.195,
  altitude: 2953,
  groundspeed: 140,
  transponder: '1200',
  heading: 90,
  qnh_i_hg: 29.92,
  qnh_mb: 1013,
  flight_plan: null,
  logon_time: '2026-01-01T00:00:00Z',
  last_updated: '2026-01-01T00:00:00Z',
}

interface SourceDropsMessage {
  type: 'source_drops'
  drops: RemoteSourceDrop[]
  sent_at: number
}

function sample(atS: number): AircraftObservation {
  return hostObservation('vnas', {
    longitude: -122.2 + atS * 0.001,
    altitude: 900,
    groundTrack: 90,
    onGround: false,
    observedAt: T0 + atS * 1000,
    receivedAt: T0 + atS * 1000,
  })
}

function seededDrop(callsign: string, at: number): SourceDrop {
  const observation = hostObservation('vatsim', {
    onGround: true,
    heightAboveGround: 1.25,
    observedAt: at - 15_000,
    receivedAt: at - 12_000,
  })
  return { callsign, source: 'vnas', seed: { callsign, observation, metadata: METADATA }, at }
}

const asHostPage = () => vi.stubGlobal('window', { __TAURI_INTERNALS__: {} })

/**
 * Run `send` on the host and return the source-drops messages its relay made of it, as the browser parses them. A
 * removal sent after it marks the end: the relays are invoked in the order they are asked for.
 */
async function relayedDrops(send: () => void): Promise<SourceDropsMessage[]> {
  asHostPage()
  let finish: () => void = () => {}
  const finished = new Promise<void>((resolve) => {
    finish = resolve
  })
  const messages: SourceDropsMessage[] = []
  invoke.mockReset()
  invoke.mockImplementation((cmd: string, args?: { drops: RemoteSourceDrop[]; sentAt: number }) => {
    if (cmd === 'broadcast_source_drops' && args) {
      messages.push(JSON.parse(JSON.stringify({ type: 'source_drops', drops: args.drops, sent_at: args.sentAt })))
    }
    if (cmd === 'broadcast_aircraft_removals') finish()
    return Promise.resolve()
  })
  send()
  settingsSharedWorkerService.broadcastRemovals(['SENTINEL'])
  await finished
  return messages
}

/** Give the host and, through the relay, the browser the vNAS samples of seconds 0 to 20. */
function admitOnBoth(): void {
  for (let s = 0; s <= 20; s++) {
    vi.setSystemTime(T0 + s * 1000 + SKEW_MS)
    useAircraftTimelineStore.getState().addObservation(CS, sample(s), METADATA)
    const data = [toRemoteObservation({ callsign: CS, observation: sample(s), metadata: METADATA })]
    browser.receive({ type: 'observations', data })
  }
}

/** Drop vNAS on the host at second 20.3 and return the message, with the browser's clock set to its receipt. */
async function dropOnHost(): Promise<SourceDropsMessage | undefined> {
  vi.setSystemTime(T0 + 20_300)
  const [message] = await relayedDrops(() => useAircraftTimelineStore.getState().dropSourceObservations('vnas', [CS]))
  vi.setSystemTime(T0 + 20_300 + SKEW_MS)
  return message
}

function listPilot(): void {
  useVatsimStore.setState({
    allPilots: [PILOT],
    lastVatsimTimestamp: T0 + 5000,
    isPolling: true,
    lastUpdate: new Date(T0 + 10_000),
  })
}

type Timelines = typeof useAircraftTimelineStore
const observationsOf = (store: Timelines) => store.getState().timelines.get(CS)?.observations
const reportsOf = (store: Timelines) => observationsOf(store)?.map(({ observedAt, source }) => ({ observedAt, source }))
const holdOf = (store: Timelines) => store.getState().dynamicDelays.get(CS)?.dropHold

function holdPointOf(store: Timelines) {
  const point = holdOf(store)?.point
  return point && { latitude: point.latitude, longitude: point.longitude, altitude: point.altitude, observedAt: point.observedAt }
}

describe('a vNAS drop on the host, told to a remote browser', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(T0)
    useVatsimStore.setState({ allPilots: [], lastVatsimTimestamp: 0, isPolling: false, lastUpdate: null })
    useAircraftTimelineStore.getState().clear()
    browser.useAircraftTimelineStore.getState().clear()
    registerHostDrops((drops) => settingsSharedWorkerService.broadcastSourceDrops(drops))
  })

  afterEach(() => {
    registerHostDrops(null)
    browser.registerDropBroadcastCallback(null)
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it.each([
    { clock: 'ahead', skew: 3_600_000, onTheWay: 0 },
    { clock: 'behind', skew: -3_600_000, onTheWay: 500 },
  ])('keeps the age of the seed and of the drop on a browser clock one hour $clock', async ({ skew, onTheWay }) => {
    const drop = seededDrop(CS, T0)
    vi.setSystemTime(T0 + onTheWay)
    const [message] = await relayedDrops(() => settingsSharedWorkerService.broadcastSourceDrops([drop]))
    const now = T0 + skew

    const [received] = message ? toSourceDrops(message, now) : []

    expect(received?.at).toBe(now - onTheWay)
    expect(received?.seed?.observation.receivedAt).toBe(now - onTheWay - 12_000)
    expect(received?.seed?.observation.observedAt).toBe(T0 - 15_000)
    expect(received?.seed?.observation.heightAboveGround).toBe(1.25)
    expect(received?.seed?.observation.onGround).toBe(true)
    expect(received?.seed?.observation.source).toBe('vatsim')
    expect({ callsign: received?.callsign, source: received?.source }).toEqual({ callsign: CS, source: 'vnas' })
  })

  it('leaves the browser with the same reports and hold, which ends 30 s after the drop on its own clock', async () => {
    admitOnBoth()
    listPilot()

    const message = await dropOnHost()
    if (message) browser.receive(message)

    expect(reportsOf(useAircraftTimelineStore)).toEqual([{ observedAt: T0 + 5000, source: 'vatsim' }])
    expect(reportsOf(browser.useAircraftTimelineStore)).toEqual(reportsOf(useAircraftTimelineStore))
    expect(holdPointOf(browser.useAircraftTimelineStore)).toEqual(holdPointOf(useAircraftTimelineStore))
    const since = T0 + 20_300 + SKEW_MS
    expect(holdOf(browser.useAircraftTimelineStore)?.since).toBe(since)
    const heldAt = (now: number) => browser.useAircraftTimelineStore.getState().getInterpolatedState(CS, now)?.heldAtDrop
    expect(heldAt(since + 29_999)).toBe(true)
    expect(heldAt(since + 30_000)).toBe(false)
  })

  it('removes an aircraft without a seed from the browser, in either order with the removal', async () => {
    admitOnBoth()
    const message = await dropOnHost()
    const removal = { type: 'removals', callsigns: [CS] }

    if (message) browser.receive(message)
    expect(observationsOf(browser.useAircraftTimelineStore)).toBeUndefined()
    const { timelines, recentlyRemoved } = browser.useAircraftTimelineStore.getState()
    browser.receive(removal)
    expect(browser.useAircraftTimelineStore.getState().timelines).toBe(timelines)
    expect(browser.useAircraftTimelineStore.getState().recentlyRemoved).toBe(recentlyRemoved)

    browser.useAircraftTimelineStore.getState().clear()
    useAircraftTimelineStore.getState().clear()
    admitOnBoth()
    browser.receive(removal)
    const after = browser.useAircraftTimelineStore.getState().timelines
    if (message) browser.receive(message)
    expect(observationsOf(browser.useAircraftTimelineStore)).toBeUndefined()
    expect(browser.useAircraftTimelineStore.getState().timelines).toBe(after)
  })

  it('does not move the aircraft back for an older vNAS sample that arrives after the drop', async () => {
    admitOnBoth()
    listPilot()
    const message = await dropOnHost()
    if (message) browser.receive(message)

    const data = [toRemoteObservation({ callsign: CS, observation: sample(12), metadata: METADATA })]
    browser.receive({ type: 'observations', data })

    const heldAt = holdOf(browser.useAircraftTimelineStore)?.point.longitude
    expect(heldAt).toBe(sample(20).longitude)
    const drawn = browser.useAircraftTimelineStore.getState().getInterpolatedState(CS, Date.now() + 10_000)
    expect(drawn?.longitude).toBe(heldAt)
  })

  it('is relayed by the host with no inset open, and not by a remote browser page', async () => {
    const fromBrowser = seededDrop('REMOTE1', T0)

    const messages = await relayedDrops(() => {
      vi.stubGlobal('window', {})
      settingsSharedWorkerService.broadcastSourceDrops([fromBrowser])
      asHostPage()
      settingsSharedWorkerService.broadcastSourceDrops([seededDrop(CS, T0)])
    })

    expect(messages.map((message) => message.drops.map((drop) => drop.callsign))).toEqual([[CS]])
  })

  it("calls the browser's own drop callback once for one message", async () => {
    const onDrops = vi.fn()
    browser.registerDropBroadcastCallback(onDrops)
    const [message] = await relayedDrops(() =>
      settingsSharedWorkerService.broadcastSourceDrops([seededDrop(CS, T0), seededDrop('DAL123', T0)]),
    )

    if (message) browser.receive(message)

    expect(onDrops).toHaveBeenCalledTimes(1)
    expect(onDrops.mock.calls[0][0].map((drop: SourceDrop) => drop.callsign)).toEqual([CS, 'DAL123'])
  })
})
