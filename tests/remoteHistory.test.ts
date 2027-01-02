/**
 * A browser that connects while an aircraft is pushed back shows the main window's tug, and so does its own inset: the real
 * stores of the three windows, the service of both pages, the SharedWorker and the browser's hook run together here. The
 * host's Rust side is a stand-in that hands on what it is given, in the order the commands come.
 */
import type * as Cesium from 'cesium'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { aircraftDimensionsService } from '@/services/AircraftDimensionsService'
import type { AircraftMetadata, AircraftObservation } from '@/types/aircraft-timeline'
import { tugStateAt } from '@/utils/aircraft/pushbackTug'
import { createTugTracker } from '@/utils/tugTracker'
import { flightSamples, type Leg } from '../scripts/dev/tugs/pushReplay'

const fs = (await import(`node:${'fs'}`)) as { readFileSync(path: URL, encoding: 'utf8'): string }

const { invoke, listeners } = vi.hoisted(() => ({
  invoke: vi.fn(),
  listeners: new Map<string, (event: { payload: number }) => void>(),
}))
vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('@tauri-apps/api/event', () => ({
  listen: async (name: string, listener: (event: { payload: number }) => void) => {
    listeners.set(name, listener)
    return () => listeners.delete(name)
  },
}))
// The hooks run without a renderer: their state is not read, and their effects run at once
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

type Message = { type: string; payload: unknown; viewportId?: string; source?: string }

/** One end of a SharedWorker connection, which hands its listener a copy of what is posted to it */
function fakePort() {
  const port = {
    peer: null as { onmessage: ((event: { data: Message }) => void) | null } | null,
    onmessage: null as ((event: { data: Message }) => void) | null,
    onmessageerror: null,
    start: () => {},
    postMessage: (message: Message) => port.peer?.onmessage?.({ data: structuredClone(message) }),
  }
  return port
}

/** The worker of the page that is being loaded or run */
const workerScope = { onconnect: null as ((event: { ports: unknown[] }) => void) | null }

function connect() {
  const [page, worker] = [fakePort(), fakePort()]
  page.peer = worker
  worker.peer = page
  workerScope.onconnect?.({ ports: [worker] })
  return page
}

class FakeSocket {
  static newest: FakeSocket | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  constructor() {
    FakeSocket.newest = this
  }
  close() {}
}

/** Lets the event loop take one turn */
const nextTurn = () => new Promise((resolve) => setTimeout(resolve, 0))

/** Waits for a condition by turns of the event loop; `vi.waitFor` would move the faked clock */
async function until(condition: () => boolean): Promise<void> {
  while (!condition()) await nextTurn()
}

const localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
const HOST_WINDOW = { __TAURI_INTERNALS__: {}, localStorage }
const BROWSER_WINDOW = Object.assign(new EventTarget(), { location: { origin: 'http://host:8765' }, localStorage })
vi.stubGlobal('window', HOST_WINDOW)
vi.stubGlobal('localStorage', localStorage)
vi.stubGlobal('self', workerScope)
vi.stubGlobal('document', new EventTarget())
vi.stubGlobal('WebSocket', FakeSocket)
vi.stubGlobal(
  'SharedWorker',
  class {
    port = connect()
  },
)

/** One window's own instances of the stores. vnasStore goes first: it resolves the store import cycle. */
async function loadWindow() {
  vi.resetModules()
  await import('@/stores/vnasStore')
  return {
    ...(await import('@/stores/aircraftTimelineStore')),
    ...(await import('@/stores/replayStore')),
    ...(await import('@/stores/viewportStore')),
  }
}

// The modules load at the top level, where collection runs them with no timeout (tests/setup/hookBudget.ts).
// Each import after a window's load shares that window's stores.
await import('@/workers/shared-data.worker')
const main = await loadWindow()
const { settingsSharedWorkerService: hostService } = await import('@/services/SettingsSharedWorkerService')
hostService.initialize()
await until(() => listeners.has('observations-socket-ready'))

vi.stubGlobal('window', BROWSER_WINDOW)
const browser = await loadWindow()
await import('@/workers/shared-data.worker')
const { settingsSharedWorkerService: browserService } = await import('@/services/SettingsSharedWorkerService')
const { useRemoteObservations } = await import('@/hooks/useRemoteObservations')
browserService.initialize()
// The check for a silent host would close the socket when a test moves the clock
const realSetInterval = globalThis.setInterval
vi.stubGlobal('setInterval', () => 0)
useRemoteObservations()
vi.stubGlobal('setInterval', realSetInterval)
const inset = await loadWindow()
const consumer = await import('@/hooks/useSharedWorkerConsumer')
consumer.enableObservationAutoFeed()
vi.stubGlobal('window', HOST_WINDOW)

type Window = typeof main

const CS = 'UAL1'
const METADATA: AircraftMetadata = { cid: 7, aircraftType: 'B738', transponder: '1200', departure: 'KSFO', arrival: null }
const PUSH_MPS = -1.39
/** Stands 10 s, goes straight back, then back in a turn until second 100 */
const LONG_PUSH: Leg[] = [
  { seconds: 30, mps: PUSH_MPS },
  { seconds: 60, mps: PUSH_MPS, turn: 1 },
]

/** The vNAS samples of an aircraft that stands 10 s and then moves over the legs, one a second */
function moving(legs: Leg[], lengthS: number): AircraftObservation[] {
  const stand = { latitude: 37.618844, longitude: -122.392559, heading: 196 }
  return flightSamples({ callsign: CS, type: 'B738', ...stand, legs }, lengthS)
}

const START = moving([], 0)[0].observedAt
const at = (second: number) => START + second * 1000
const SOCKET = 3

/** How far the browser's clock is ahead of the host's */
let skewMs = 0
let isConnected = false

const storeOf = (window: Window) => window.useAircraftTimelineStore.getState()
const timelineOf = (window: Window) => storeOf(window).timelines.get(CS)
const drawFrame = (window: Window) => storeOf(window).getInterpolatedStates(Date.now(), null).get(CS)

/** Runs something in the browser: on its clock, and in a page that is not the desktop app's */
function inBrowser<T>(run: () => T): T {
  const hostNow = Date.now()
  vi.setSystemTime(hostNow + skewMs)
  vi.stubGlobal('window', BROWSER_WINDOW)
  try {
    return run()
  } finally {
    vi.stubGlobal('window', HOST_WINDOW)
    vi.setSystemTime(hostNow)
  }
}

/** The message the host's Rust side makes of a command of the main window */
function messageOf(command: string, args: Record<string, unknown>) {
  if (command === 'broadcast_observations') return { type: 'observations', data: args.observations }
  if (command === 'broadcast_aircraft_removals') return { type: 'removals', callsigns: args.callsigns }
  if (command === 'send_aircraft_history' && args.socket === SOCKET) {
    return { type: 'history', aircraft: args.aircraft, sent_at: args.sentAt }
  }
  return null
}

/** Hands a command on to the browser, if one is connected */
async function handOn(command: string, args: Record<string, unknown>): Promise<void> {
  const message = messageOf(command, args)
  if (!message || !isConnected) return
  inBrowser(() => FakeSocket.newest?.onmessage?.({ data: JSON.stringify(message) }))
}

const commands = () => invoke.mock.calls.map(([command]) => command as string)

/** Waits until every relay asked for so far has reached the host: the relays are invoked in the order they are asked for */
async function relayed(): Promise<void> {
  const isSentinel = ([command, args]: unknown[]) =>
    command === 'broadcast_aircraft_removals' && (args as { callsigns: string[] }).callsigns[0] === 'SENTINEL'
  const before = invoke.mock.calls.filter(isSentinel).length
  hostService.broadcastRemovals(['SENTINEL'])
  await until(() => invoke.mock.calls.filter(isSentinel).length > before)
}

/** The main window gets the samples as they come and draws a frame after each, as the browser does while it is connected */
async function receive(samples: AircraftObservation[]): Promise<void> {
  for (const observation of samples) {
    vi.setSystemTime(observation.receivedAt)
    storeOf(main).addObservationBatch([{ callsign: CS, observation, metadata: METADATA }])
    drawFrame(main)
    await relayed()
    if (isConnected) inBrowser(() => drawFrame(browser))
  }
}

/** The host tells the main window of a browser that has connected */
function announceBrowser(): void {
  isConnected = true
  const listener = listeners.get('observations-socket-ready') ?? expect.fail('the main window does not listen')
  listener({ payload: SOCKET })
}

async function connectBrowser(): Promise<void> {
  announceBrowser()
  await relayed()
}

/** The tug a tracker that has seen no frame yet draws from a window's samples, the aircraft being drawn alike in all */
function freshTug(window: Window, displayTime: number) {
  const pose = storeOf(main).getInterpolatedState(CS, Date.now())
  const samples = timelineOf(window)?.observations
  if (!pose || !samples) throw new Error(`no ${CS} in the window`)
  const facts = { isOnRunwayAt: () => false, droppedAt: null }
  const { latitude, longitude, heading } = pose
  const tug = createTugTracker().update({
    callsign: CS,
    aircraft: {
      model: {} as Cesium.Model,
      url: './b738.glb',
      placement: { rotationOffset: 0, scale: { x: 1, y: 1, z: 1 } },
      altitudeM: 3,
      displayTime,
      isStandIn: false,
      latitude,
      longitude,
      heading,
    },
    typeCode: timelineOf(window)?.metadata.aircraftType ?? null,
    samples,
    samplesKey: samples,
    runwayKey: null,
    nose: { aheadM: 15.6, rightM: 0, tipAheadM: 4.1, rule: 1 },
    ...facts,
  })
  return { tug, state: tugStateAt(samples, displayTime, facts) }
}

/** The main window's samples as the browser should hold them: received on its clock, with their ages kept */
const onBrowserClock = () =>
  timelineOf(main)?.observations.map((sample) => ({ ...sample, receivedAt: sample.receivedAt + skewMs }))

/** Expects a window to answer the same tug as the main window at the instant that one draws, and returns that tug */
function expectSameTug(window: Window) {
  const displayTime = drawFrame(main)?.displayTime ?? expect.fail('the main window draws no aircraft')
  const shown = freshTug(main, displayTime)
  expect(shown.tug).not.toBeNull()
  expect(freshTug(window, displayTime)).toEqual(shown)
  return shown.state
}

beforeAll(async () => {
  const table = new URL('../src/renderer/public/aircraft-dimensions.json', import.meta.url)
  const json = fs.readFileSync(table, 'utf8')
  const realFetch = globalThis.fetch
  vi.stubGlobal('fetch', async () => new Response(json))
  await aircraftDimensionsService.load()
  vi.stubGlobal('fetch', realFetch)
})

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(START)
  skewMs = 0
  isConnected = false
  for (const window of [main, browser, inset]) {
    window.useReplayStore.setState({ playbackMode: 'live' })
    storeOf(window).clear()
  }
  const [view] = browser.useViewportStore.getState().viewports
  browser.useViewportStore.setState({ viewports: [view] })
  invoke.mockReset()
  invoke.mockImplementation(handOn)
  return () => {
    vi.useRealTimers()
  }
})

describe('a browser that connects in mid-push', () => {
  it('has the samples of the main window, each as old as there, and shows its tug', async () => {
    await receive(moving(LONG_PUSH, 50))

    await connectBrowser()

    expect(timelineOf(browser)?.observations).toEqual(onBrowserClock())
    expect(expectSameTug(browser)).toMatchObject({ phase: 'hitched', source: 'vnas' })
  })

  it.each([
    { clock: '2 min ahead', skew: 120_000 },
    { clock: '10 min behind', skew: -600_000 },
  ])('draws the same instant and tug on a clock $clock', async ({ skew }) => {
    skewMs = skew
    await receive(moving(LONG_PUSH, 50))

    await connectBrowser()

    expect(timelineOf(browser)?.observations).toEqual(onBrowserClock())
    expectSameTug(browser)
    expect(inBrowser(() => drawFrame(browser))?.displayTime).toBe(drawFrame(main)?.displayTime)
  })

  it('keeps the aircraft and its tug 35 s after the push when only VATSIM has listed it since', async () => {
    skewMs = 120_000
    const samples = moving([{ seconds: 35, mps: PUSH_MPS }], 46)
    await receive(samples)
    await receive([{ ...samples[30], source: 'vatsim', receivedAt: at(60) }])
    vi.setSystemTime(at(80))

    await connectBrowser()
    inBrowser(() => storeOf(browser).pruneStaleAircraft())

    expect(timelineOf(browser)?.lastListedAt).toBe(at(60) + skewMs)
    expect(expectSameTug(browser)?.phase).toBe('leaving')
  })

  it('fills the gap of 3 s it was away for, with each sample once and the delay it is drawn with', async () => {
    const samples = moving(LONG_PUSH, 50)
    await receive(samples.slice(0, 20))
    await connectBrowser()
    await receive(samples.slice(20, 47))
    isConnected = false
    await receive(samples.slice(47))
    const before = storeOf(browser).dynamicDelays.get(CS)
    expect(before?.lastDrawnPosition).toBeDefined()
    expect(timelineOf(browser)?.observations).toHaveLength(47)

    await connectBrowser()

    expect(timelineOf(browser)?.observations).toEqual(onBrowserClock())
    expect(storeOf(browser).dynamicDelays.get(CS)).toBe(before)
    expectSameTug(browser)
  })

  it('hands the samples on to its inset', async () => {
    const [view] = browser.useViewportStore.getState().viewports
    inBrowser(() => {
      browser.useViewportStore.setState({ viewports: [view, { ...view, id: 'inset' }] })
      consumer.useSharedWorkerConsumer('inset')
    })
    await receive(moving(LONG_PUSH, 50))

    await connectBrowser()

    expect(timelineOf(inset)?.observations).toEqual(timelineOf(browser)?.observations)
    expectSameTug(inset)
  })

  it('takes no history while it plays a replay itself', async () => {
    await receive(moving(LONG_PUSH, 50))
    browser.useReplayStore.setState({ playbackMode: 'replay' })
    const { timelines } = storeOf(browser)

    await connectBrowser()

    expect(commands()).toContain('send_aircraft_history')
    expect(storeOf(browser).timelines).toBe(timelines)
  })
})

describe('the main window', () => {
  it('has a removal wait until the host has taken the history', async () => {
    await receive(moving(LONG_PUSH, 50))
    invoke.mockClear()
    let finish: () => void = () => {}
    const taken = new Promise<void>((resolve) => {
      finish = resolve
    })
    invoke.mockImplementation(async (command: string, args: Record<string, unknown>) => {
      if (command === 'send_aircraft_history') await taken
      await handOn(command, args)
    })

    announceBrowser()
    storeOf(main).removeAircraft(CS)
    await until(() => commands().includes('send_aircraft_history'))
    // Longer than a relay that does not wait takes to reach its command
    for (let turn = 0; turn < 20; turn++) await nextTurn()
    expect(commands()).toEqual(['send_aircraft_history'])

    finish()
    await relayed()
    expect(commands().slice(0, 2)).toEqual(['send_aircraft_history', 'broadcast_aircraft_removals'])
    expect(timelineOf(browser)).toBeUndefined()
  })

  it('relays later reports after a history that failed, and logs the failure', async () => {
    const samples = moving(LONG_PUSH, 50)
    await receive(samples.slice(0, 50))
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const failure = new Error('no host')
    invoke.mockImplementation(async (command: string, args: Record<string, unknown>) => {
      if (command === 'send_aircraft_history') throw failure
      await handOn(command, args)
    })

    announceBrowser()
    await receive(samples.slice(50))

    expect(logged).toHaveBeenCalledWith(expect.any(String), failure)
    logged.mockRestore()
    expect(timelineOf(browser)?.observations.map(({ observedAt }) => observedAt)).toEqual([at(50)])
  })

  it('sends nothing while it plays a replay or an opened file', async () => {
    await receive(moving(LONG_PUSH, 50))

    for (const playbackMode of ['replay', 'imported'] as const) {
      main.useReplayStore.setState({ playbackMode })
      await connectBrowser()
    }

    expect(commands()).not.toContain('send_aircraft_history')
    expect(timelineOf(browser)).toBeUndefined()
  })
})
