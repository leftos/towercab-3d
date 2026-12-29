import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SourceDrop } from '@/stores/heldUpdates'
import type { AircraftDataSource, AircraftMetadata, AircraftObservation } from '@/types/aircraft-timeline'
import type { SharedWorkerInboundMessage } from '@/types/shared-worker'
import type { PilotData } from '@/types/vatsim'

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }))
// The consumer hook runs without a renderer: its state is not read, and its effect runs at once
vi.mock('react', () => {
  const api = {
    useState: <T>(initial: T) => [initial, () => {}],
    useRef: <T>(initial: T) => ({ current: initial }),
    useEffect: (effect: () => unknown) => {
      effect()
    },
  }
  return { ...api, default: api }
})
vi.spyOn(console, 'log').mockImplementation(() => {})

/** A port of a SharedWorker connection that records what is posted to it. */
function fakePort() {
  const posted: Array<{ type: string; payload: unknown }> = []
  return {
    posted,
    onmessage: null as ((event: unknown) => void) | null,
    onmessageerror: null,
    start: () => {},
    postMessage: (message: { type: string; payload: unknown }) => {
      posted.push(message)
    },
  }
}

const connections: ReturnType<typeof fakePort>[] = []
vi.stubGlobal(
  'SharedWorker',
  class {
    port = fakePort()
    constructor() {
      connections.push(this.port)
    }
  },
)
// The service asks `window` whether this is the desktop app before it relays to remote browsers, and a persisted
// store writes to its `localStorage`
const stored = new Map<string, string>()
const localStorage = {
  getItem: (name: string) => stored.get(name) ?? null,
  setItem: (name: string, value: string) => stored.set(name, value),
  removeItem: (name: string) => stored.delete(name),
}
vi.stubGlobal('window', { __TAURI_INTERNALS__: {}, localStorage })
vi.stubGlobal('localStorage', localStorage)
const workerScope = { onconnect: null as ((event: { ports: unknown[] }) => void) | null }
vi.stubGlobal('self', workerScope)

/** One window's own instances of the stores. vnasStore goes first: it resolves the store import cycle. */
async function loadWindow() {
  vi.resetModules()
  await import('@/stores/vnasStore')
  return {
    ...(await import('@/stores/aircraftTimelineStore')),
    ...(await import('@/stores/vatsimStore')),
    ...(await import('@/stores/replayStore')),
    ...(await import('@/stores/viewportStore')),
  }
}

// The modules load at the top level, where collection runs them with no timeout (tests/setup/hookBudget.ts).
// Each import after a window's load shares that window's stores.
const main = await loadWindow()
const { settingsSharedWorkerService } = await import('@/services/SettingsSharedWorkerService')
const inset = await loadWindow()
const consumer = await import('@/hooks/useSharedWorkerConsumer')
await import('@/workers/shared-data.worker')

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const CS = 'GHOST41'
const METADATA: AircraftMetadata = { cid: 1234567, aircraftType: 'B738', transponder: '1200', departure: null, arrival: null }

function sample(source: AircraftDataSource, atS: number): AircraftObservation {
  return {
    latitude: 37.7,
    longitude: -122.2 + atS * 0.001,
    altitude: 900,
    heading: 90,
    groundspeed: 140,
    groundTrack: 90,
    headingIsTrue: true,
    onGround: false,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt: T0 + atS * 1000,
    receivedAt: T0 + atS * 1000,
    source,
    displayDelay: 0,
  }
}

/** VATSIM's pilot record of 5 s, older than the last vNAS sample. */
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

type Window = typeof main

function admitVnas(window: Window): void {
  for (let s = 0; s <= 20; s++) window.useAircraftTimelineStore.getState().addObservation(CS, sample('vnas', s), METADATA)
}

function listPilot(window: Window): void {
  window.useVatsimStore.setState({
    allPilots: [PILOT],
    lastVatsimTimestamp: T0 + 5000,
    isPolling: true,
    lastUpdate: new Date(T0 + 10_000),
  })
}

const drop = (window: Window) => window.useAircraftTimelineStore.getState().dropSourceObservations('vnas', [CS])
const observationsOf = (window: Window) => window.useAircraftTimelineStore.getState().timelines.get(CS)?.observations
const holdOf = (window: Window) => window.useAircraftTimelineStore.getState().dynamicDelays.get(CS)?.dropHold

/** The drop messages the main window sends, each delivered to the inset as a message is, as a copy. */
const sent = vi.fn((drops: SourceDrop[]) => inset.useAircraftTimelineStore.getState().applySourceDrops(structuredClone(drops)))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(T0 + 20_300)
  for (const window of [main, inset]) {
    window.useReplayStore.setState({ playbackMode: 'live' })
    window.useVatsimStore.setState({ allPilots: [], lastVatsimTimestamp: 0, isPolling: false, lastUpdate: null })
    window.useAircraftTimelineStore.getState().clear()
  }
  main.registerDropBroadcastCallback(sent)
  sent.mockClear()
  return () => {
    vi.useRealTimers()
  }
})

describe('a vNAS drop on the main window, told to an inset', () => {
  it('leaves the inset with the same samples and hold, seeded from the main window pilot list', () => {
    admitVnas(main)
    admitVnas(inset)
    listPilot(main)

    drop(main)

    expect(inset.useVatsimStore.getState().allPilots).toEqual([])
    expect(observationsOf(main)?.map((o) => o.source)).toEqual(['vatsim'])
    expect(observationsOf(inset)).toEqual(observationsOf(main))
    expect(holdOf(main)).toBeDefined()
    expect(holdOf(inset)).toEqual(holdOf(main))
  })

  it('removes an aircraft without a seed from both, and a removal that follows does nothing', () => {
    admitVnas(main)
    admitVnas(inset)

    drop(main)

    expect(observationsOf(main)).toBeUndefined()
    expect(observationsOf(inset)).toBeUndefined()
    const { timelines, recentlyRemoved } = inset.useAircraftTimelineStore.getState()
    inset.useAircraftTimelineStore.getState().removeAircraft(CS)
    expect(inset.useAircraftTimelineStore.getState().timelines).toBe(timelines)
    expect(inset.useAircraftTimelineStore.getState().recentlyRemoved).toBe(recentlyRemoved)
  })

  it('goes out once, at the drop, when the main window watches a replay', () => {
    admitVnas(main)
    admitVnas(inset)
    listPilot(main)
    main.useReplayStore.setState({ playbackMode: 'replay' })

    drop(main)

    expect(sent).toHaveBeenCalledTimes(1)
    expect(observationsOf(inset)?.map((o) => o.source)).toEqual(['vatsim'])
    expect(observationsOf(main)?.every((o) => o.source === 'vnas')).toBe(true)

    main.useReplayStore.getState().goLive()

    expect(sent).toHaveBeenCalledTimes(1)
    expect(observationsOf(main)).toEqual(observationsOf(inset))
  })

  it('is not sent with an imported file open, or for an aircraft without samples of the source', () => {
    main.useAircraftTimelineStore.getState().addObservation(CS, sample('vatsim', 5), METADATA)
    drop(main)
    admitVnas(main)
    main.useReplayStore.setState({ playbackMode: 'imported' })
    drop(main)

    expect(sent).not.toHaveBeenCalled()
  })

  it('creates no timeline for an aircraft the inset does not know', () => {
    const seed = { callsign: CS, observation: sample('vatsim', 5), metadata: METADATA }

    inset.useAircraftTimelineStore.getState().applySourceDrops([{ callsign: CS, source: 'vnas', seed, at: Date.now() }])

    expect(inset.useAircraftTimelineStore.getState().timelines.size).toBe(0)
  })
})

describe('the source-drops message', () => {
  const DROPS: SourceDrop[] = [{ callsign: CS, source: 'vnas', seed: null, at: T0 }]

  /** Connects a port to the worker and returns how to post through it and what it received. */
  function connect() {
    const port = fakePort()
    workerScope.onconnect?.({ ports: [port] })
    const post = (message: SharedWorkerInboundMessage) => port.onmessage?.({ data: message })
    const received = (type: string) => port.posted.filter((message) => message.type === type).map((message) => message.payload)
    return { post, received }
  }

  it('is forwarded by the worker from the main window to every inset, leaving the cached models', () => {
    const fromMain = connect()
    const [first, second] = ['inset-1', 'inset-2'].map((viewportId) => {
      const port = connect()
      port.post({ type: 'register-inset', viewportId, source: 'inset', payload: null })
      return port
    })
    const model = { callsign: CS, modelUrl: null, scale: [1, 1, 1], rotationOffset: 0, isFsltl: false }
    fromMain.post({ type: 'model-info-update', source: 'main', payload: { models: [model], timestamp: T0 } })

    fromMain.post({ type: 'source-drops', source: 'main', payload: DROPS })
    first.post({ type: 'source-drops', source: 'inset', payload: DROPS })

    expect(first.received('source-drops')).toEqual([DROPS])
    expect(second.received('source-drops')).toEqual([DROPS])
    const later = connect()
    later.post({ type: 'register-inset', viewportId: 'inset-3', source: 'inset', payload: null })
    expect(later.received('model-info-update')).toMatchObject([{ models: [model] }])
  })

  it('strips the aircraft in an inset that receives it', () => {
    consumer.enableObservationAutoFeed()
    consumer.useSharedWorkerConsumer('inset-1')
    admitVnas(inset)

    connections.at(-1)?.onmessage?.({ data: { type: 'source-drops', payload: DROPS, timestamp: T0 } })

    expect(observationsOf(inset)).toBeUndefined()
  })

  it('is posted by the main window while there are insets, and not without', () => {
    settingsSharedWorkerService.initialize()
    const port = connections.at(-1)
    const posted = () => port?.posted.filter((message) => message.type === 'source-drops').map((message) => message.payload)
    const [view] = main.useViewportStore.getState().viewports

    admitVnas(main)
    drop(main)
    expect(posted()).toEqual([])

    main.useViewportStore.setState({ viewports: [view, { ...view, id: 'inset-1' }] })
    main.useAircraftTimelineStore.getState().clear()
    admitVnas(main)
    drop(main)

    expect(posted()).toEqual([[{ callsign: CS, source: 'vnas', seed: null, at: T0 + 20_300 }]])
    main.useViewportStore.setState({ viewports: [view] })
  })

  it('is posted by a remote browser to its insets', () => {
    settingsSharedWorkerService.initialize()
    const posted = () => connections.flatMap((port) => port.posted).filter((message) => message.type === 'source-drops')
    const [view] = main.useViewportStore.getState().viewports
    main.useViewportStore.setState({ viewports: [view, { ...view, id: 'inset-1' }] })
    const before = posted().length
    vi.stubGlobal('window', { localStorage })

    settingsSharedWorkerService.broadcastSourceDrops(DROPS)

    vi.stubGlobal('window', { __TAURI_INTERNALS__: {}, localStorage })
    expect(posted().slice(before).map((message) => message.payload)).toEqual([DROPS])
    main.useViewportStore.setState({ viewports: [view] })
  })
})
