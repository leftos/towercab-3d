/**
 * An inset that opens while an aircraft is pushed back shows the main window's tug: the real stores of both windows, the
 * service, the SharedWorker and the inset's consumer run together here, joined by ports that deliver at once.
 */
import type * as Cesium from 'cesium'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { aircraftDimensionsService } from '@/services/AircraftDimensionsService'
import type { SourceDrop } from '@/stores/heldUpdates'
import type { PushHistory } from '@/stores/timeline/pushHistory'
import type { AircraftDataSource, AircraftMetadata, AircraftObservation } from '@/types/aircraft-timeline'
import { tugStateAt } from '@/utils/aircraft/pushbackTug'
import { createTugTracker } from '@/utils/tugTracker'
import { flightSamples, type Leg, placeFrom } from '../scripts/dev/tugs/pushReplay'

const fs = (await import(`node:${'fs'}`)) as { readFileSync(path: URL, encoding: 'utf8'): string }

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

type Message = { type: string; payload: unknown; viewportId?: string; source?: string }

/** One end of a SharedWorker connection. What is posted to it is kept, and handed to its listener as a copy. */
function fakePort() {
  const port = {
    received: [] as Message[],
    peer: null as { deliver: (message: Message) => void } | null,
    onmessage: null as ((event: { data: Message }) => void) | null,
    onmessageerror: null,
    start: () => {},
    postMessage: (message: Message) => port.peer?.deliver(structuredClone(message)),
    deliver: (message: Message) => {
      port.received.push(message)
      port.onmessage?.({ data: message })
    },
  }
  return port
}

const workerScope = { onconnect: null as ((event: { ports: unknown[] }) => void) | null }

/** Connects a page to the worker and returns the page's end. */
function connect() {
  const [page, worker] = [fakePort(), fakePort()]
  page.peer = worker
  worker.peer = page
  workerScope.onconnect?.({ ports: [worker] })
  return page
}

const localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
vi.stubGlobal('window', { __TAURI_INTERNALS__: {}, localStorage })
vi.stubGlobal('localStorage', localStorage)
vi.stubGlobal('self', workerScope)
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
    ...(await import('@/stores/timeline/sourceClock')),
  }
}

// The modules load at the top level, where collection runs them with no timeout (tests/setup/hookBudget.ts).
// Each import after a window's load shares that window's stores.
await import('@/workers/shared-data.worker')
const main = await loadWindow()
const { settingsSharedWorkerService } = await import('@/services/SettingsSharedWorkerService')
const inset = await loadWindow()
const consumer = await import('@/hooks/useSharedWorkerConsumer')

settingsSharedWorkerService.initialize()
consumer.enableObservationAutoFeed()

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
const from = (source: AircraftDataSource, sample: AircraftObservation, receivedAt = sample.receivedAt) => ({
  ...sample,
  source,
  receivedAt,
})

const storeOf = (window: Window) => window.useAircraftTimelineStore.getState()
const timelineOf = (window: Window) => storeOf(window).timelines.get(CS)
const delayOf = (window: Window) => storeOf(window).dynamicDelays.get(CS)
const drawFrame = (window: Window) => storeOf(window).getInterpolatedStates(Date.now(), null).get(CS)

/** The main window gets the samples as they come, and draws a frame after each */
function receive(samples: AircraftObservation[]): void {
  for (const observation of samples) {
    vi.setSystemTime(observation.receivedAt)
    storeOf(main).addObservationBatch([{ callsign: CS, observation, metadata: METADATA }])
    drawFrame(main)
  }
}

const [mainView] = main.useViewportStore.getState().viewports
const openInsets = (...ids: string[]) =>
  main.useViewportStore.setState({ viewports: [mainView, ...ids.map((id) => ({ ...mainView, id }))] })

/** Opens an inset whose page only records what it is sent */
function registerPage(viewportId: string) {
  const port = connect()
  port.postMessage({ type: 'register-inset', viewportId, source: 'inset', payload: null })
  return { histories: () => port.received.filter(({ type }) => type === 'aircraft-history').map(({ payload }) => payload) }
}

/** Opens the inset whose stores the tests read */
function openInset(): void {
  openInsets('inset')
  consumer.useSharedWorkerConsumer('inset')
}

/** The tug a tracker that has seen no frame yet draws from a window's samples, the aircraft being drawn alike in both */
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

/** Expects the same samples and the same tug in both windows, and returns that tug */
function expectSameTug() {
  const displayTime = drawFrame(main)?.displayTime ?? expect.fail('the main window draws no aircraft')
  expect(timelineOf(inset)).toEqual(timelineOf(main))
  const shown = freshTug(main, displayTime)
  expect(shown.tug).not.toBeNull()
  expect(freshTug(inset, displayTime)).toEqual(shown)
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
  for (const window of [main, inset]) {
    window.useReplayStore.setState({ playbackMode: 'live' })
    storeOf(window).clear()
  }
  openInsets()
  return () => {
    vi.useRealTimers()
  }
})

describe('an inset that opens in mid-push', () => {
  it('shows the tug of a push of 90 s as the main window does', () => {
    receive(moving(LONG_PUSH, 95))

    openInset()

    expect(expectSameTug()).toMatchObject({ phase: 'hitched', side: 'left', source: 'vnas' })
    expect(drawFrame(inset)?.displayTime).toBe(drawFrame(main)?.displayTime)
  })

  it('takes a push with a pause of 20 s for one, from where it began', () => {
    receive(moving([{ seconds: 20, mps: PUSH_MPS }, { seconds: 20 }, { seconds: 20, mps: PUSH_MPS }], 65))

    openInset()

    expect(expectSameTug()?.pushStartedAt).toBeLessThan(at(30))
  })

  it('shows the tug driving off 40 s after the push ended, at the same place', () => {
    receive(moving([{ seconds: 30, mps: PUSH_MPS }], 80))

    openInset()

    expect(expectSameTug()?.phase).toBe('leaving')
  })

  it('goes on with the live reports that follow', () => {
    const samples = moving(LONG_PUSH, 90)
    receive(samples.slice(0, 60))
    openInset()

    receive(samples.slice(60))

    expect(expectSameTug()?.phase).toBe('hitched')
  })

  it('is told once, by a message of its own, when another inset is open already', () => {
    openInsets('inset-a', 'inset-b')
    const first = registerPage('inset-a')
    receive(moving(LONG_PUSH, 50))

    const second = registerPage('inset-b')

    expect(first.histories()).toEqual([])
    expect(second.histories()).toHaveLength(1)
    const [{ sentAt, aircraft }] = second.histories() as PushHistory[]
    expect(sentAt).toBe(Date.now())
    expect(aircraft.map(({ callsign }) => callsign)).toEqual([CS])
  })
})

describe('an inset is sent no history', () => {
  /** What an inset that opens now is sent */
  function sentNow() {
    openInsets('inset-a')
    return registerPage('inset-a').histories()
  }

  it('of an aircraft that taxis, is parked, or moved off forward and has lost its tug', () => {
    receive(moving([{ seconds: 30, mps: 6 }], 35))
    expect(sentNow()).toEqual([])

    storeOf(main).clear()
    receive(moving([], 35))
    expect(sentNow()).toEqual([])

    storeOf(main).clear()
    receive(moving([{ seconds: 20, mps: PUSH_MPS }, { seconds: 5 }, { seconds: 20, mps: 4 }], 50))
    expect(sentNow()).toEqual([])
  })

  it('of a parked RealTraffic aircraft whose place jitters backward now and then', () => {
    const jittering = moving([], 60)
      .filter((_, second) => second % 2 === 0)
      .map((sample, i) => from('realtraffic', { ...sample, ...placeFrom(sample, 196, i % 3 === 1 ? -4 : 0) }))
    receive(jittering)

    expect(sentNow()).toEqual([])
  })

  it('of an aircraft removed just before', () => {
    receive(moving(LONG_PUSH, 50))
    storeOf(main).removeAircraft(CS)

    expect(sentNow()).toEqual([])
  })

  it('while the main window plays a replay or an opened file', () => {
    receive(moving(LONG_PUSH, 50))

    for (const playbackMode of ['replay', 'imported'] as const) {
      main.useReplayStore.setState({ playbackMode })
      expect(sentNow()).toEqual([])
    }
  })
})

describe('an inset that has reports of the aircraft already', () => {
  const samples = moving(LONG_PUSH, 50)
  /** Puts an update into the inset alone, as one that the worker passed on before the main window heard of the inset */
  function reachInset(observation: AircraftObservation): void {
    // The first inset's view empties every inset, so it is there before the report
    openInsets('inset')
    storeOf(inset).addObservationBatch([{ callsign: CS, observation: structuredClone(observation), metadata: METADATA }])
  }

  it('has every sample once, in order, when live reports came first', () => {
    receive(samples)
    for (const sample of samples.slice(-2)) reachInset(sample)
    const own = timelineOf(inset)?.observations

    openInset()

    expectSameTug()
    expect(timelineOf(inset)?.observations.at(-1)).toBe(own?.at(-1))
  })

  it('takes the delay of the vNAS reports when a VATSIM report came first and no frame was drawn', () => {
    const vatsim = { ...from('vatsim', samples[30], at(45)), displayDelay: 17_000 }
    receive(samples.slice(0, 45))
    receive([vatsim, ...samples.slice(45)])
    reachInset(vatsim)
    expect(delayOf(inset)?.targetDelayMs).toBe(17_000)

    openInset()

    expect(delayOf(inset)?.currentDelayMs).toBe(delayOf(main)?.targetDelayMs)
    expect(timelineOf(inset)?.lastListedAt).toBe(at(45))
    expectSameTug()
  })

  it('goes on with the delay it is drawn with', () => {
    receive(samples)
    for (const sample of samples.slice(-3)) reachInset(sample)
    drawFrame(inset)
    const delay = delayOf(inset)

    openInset()

    expect(delayOf(inset)).toBe(delay)
    expect(timelineOf(inset)).toEqual(timelineOf(main))
  })

  it('is sent no ADS-B sample, and keeps its own and the clock of that feed', () => {
    const mixed = samples.flatMap((sample) => [sample, from('adsb', { ...sample, answeredAt: sample.observedAt })])
    receive(mixed)
    for (const sample of mixed.slice(-2)) reachInset(sample)
    const offset = inset.offsetAt(Date.now())

    openInset()

    const bySource = (source: AircraftDataSource) => timelineOf(inset)?.observations.filter((o) => o.source === source)
    expect(bySource('vnas')).toEqual(samples)
    expect(bySource('adsb')).toEqual(mixed.slice(-1))
    expect(inset.offsetAt(Date.now())).toBe(offset)
  })

  it('takes none while it plays a replay itself', () => {
    receive(samples)
    inset.useReplayStore.setState({ playbackMode: 'replay' })

    openInset()

    expect(timelineOf(inset)).toBeUndefined()
  })
})

describe('after a history, the inset follows the main window', () => {
  beforeEach(() => {
    receive(moving(LONG_PUSH, 50))
    openInset()
    expect(timelineOf(inset)).toBeDefined()
  })

  it('when the aircraft is removed', () => {
    storeOf(main).removeAircraft(CS)

    expect(timelineOf(inset)).toBeUndefined()
  })

  it('when its feed is dropped', () => {
    const observation = from('vatsim', moving(LONG_PUSH, 48)[48])
    const seed = { callsign: CS, observation, metadata: METADATA }
    const drops: SourceDrop[] = [{ callsign: CS, source: 'vnas', seed, at: Date.now() }]
    drawFrame(inset)

    storeOf(main).applySourceDrops(drops)

    expect(timelineOf(main)?.observations).toEqual([observation])
    expect(timelineOf(inset)).toEqual(timelineOf(main))
  })

  it('when all aircraft are cleared', () => {
    storeOf(main).clear()

    expect(storeOf(inset).timelines.size).toBe(0)
  })
})
