/**
 * The main window and its insets agree on which model each aircraft is drawn with: the real models hook, service,
 * SharedWorker and inset consumer run together here, joined by ports that deliver at once.
 */
import * as Cesium from 'cesium'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AircraftMetadata, AircraftObservation } from '@/types/aircraft-timeline'
import type { SerializedModelInfo } from '@/types/shared-worker'
import type { InterpolatedAircraftState } from '@/types/vatsim'

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }))
/** Whether an aircraft's model is still converting, and so has no URL yet */
const conversion = vi.hoisted(() => ({ isPending: false }))
vi.mock('@tauri-apps/api/core', () => ({ invoke }))
// The hooks run without a renderer: each is called once and its effects run at once
vi.mock('react', () => {
  const api = {
    useState: <T>(initial: T) => [initial, () => {}],
    useRef: <T>(initial: T) => ({ current: initial }),
    useCallback: <T>(callback: T) => callback,
    useEffect: (effect: () => unknown) => {
      effect()
    },
  }
  return { ...api, default: api }
})
// A store's selector reads the current state, since the hooks run outside a component
vi.mock('zustand', async () => {
  const { createStore } = await vi.importActual<typeof import('zustand/vanilla')>('zustand/vanilla')
  const make = (init: Parameters<typeof createStore>[0]) => {
    const api = createStore(init)
    const useStore = (selector: (state: unknown) => unknown = (state) => state) => selector(api.getState())
    return Object.assign(useStore, api)
  }
  return { create: (init?: Parameters<typeof createStore>[0]) => (init ? make(init) : make) }
})
vi.mock('@/services/AircraftModelService', () => ({
  aircraftModelService: {
    getModelInfo: (type: string) => ({
      modelUrl: conversion.isPending ? '' : `./${type}.glb`,
      scale: { x: 1, y: 1, z: 1 },
      isFsltl: false,
    }),
  },
}))
vi.mock('@/services/MSFSModelConversionService', () => ({
  MSFSModelConversionService: { setCameraPosition: () => {} },
}))
// Nothing is drawn: models are resolved for every aircraft, before culling
vi.mock('@/hooks/useRenderCulling', () => ({ filterAircraftForRendering: () => ({ filteredAircraft: new Map() }) }))
vi.mock('@/hooks/useInsetStoreSync', () => ({ isInsetContext: () => false }))
vi.spyOn(console, 'log').mockImplementation(() => {})

type Message = { type: string; payload: unknown }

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

const stored = new Map<string, string>()
const localStorage = {
  getItem: (name: string) => stored.get(name) ?? null,
  setItem: (name: string, value: string) => stored.set(name, value),
  removeItem: (name: string) => stored.delete(name),
}
vi.stubGlobal('window', {
  __TAURI_INTERNALS__: {},
  localStorage,
  addEventListener: () => {},
  removeEventListener: () => {},
})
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
  }
}

// The modules load at the top level, where collection runs them with no timeout (tests/setup/hookBudget.ts).
// Each import after a window's load shares that window's stores.
await import('@/workers/shared-data.worker')
const main = await loadWindow()
const { settingsSharedWorkerService } = await import('@/services/SettingsSharedWorkerService')
const { useAircraftModels } = await import('@/hooks/useAircraftModels')
const { addAircraftRemovalListener } = await import('@/stores/aircraftRemovalListeners')
const inset = await loadWindow()
const consumer = await import('@/hooks/useSharedWorkerConsumer')

settingsSharedWorkerService.initialize()
consumer.enableObservationAutoFeed()

const CS = 'UAL1'
const METADATA: AircraftMetadata = { cid: 1, aircraftType: 'a320', transponder: '1200', departure: null, arrival: null }

function observation(): AircraftObservation {
  const now = Date.now()
  return {
    latitude: 37.7,
    longitude: -122.2,
    altitude: 900,
    heading: 90,
    groundspeed: 140,
    groundTrack: 90,
    headingIsTrue: true,
    onGround: false,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt: now,
    receivedAt: now,
    source: 'vatsim',
    displayDelay: 0,
  }
}

const timelines = () => main.useAircraftTimelineStore.getState()
const report = () => timelines().addObservation(CS, observation(), METADATA)

/** The aircraft the main window draws, by callsign */
const drawn = new Map<string, InterpolatedAircraftState>()
const show = () => drawn.set(CS, { callsign: CS, aircraftType: 'a320' } as unknown as InterpolatedAircraftState)

/** Renders the main window's models hook once and returns what draws a frame. */
function useMainWindowModels(): () => void {
  let draw = () => {}
  const preRender = {
    addEventListener: (listener: () => void) => {
      draw = listener
      return () => {}
    },
  }
  const camera = { positionCartographic: new Cesium.Cartographic() }
  const viewer = { isDestroyed: () => false, scene: { preRender, highDynamicRange: false }, camera }
  const pool = {
    modelPool: { current: new Map() },
    modelPoolAssignments: { current: new Map() },
    modelPoolUrls: { current: new Map() },
    modelPoolIsFsltl: { current: new Map() },
    modelPoolLoading: { current: new Set<number>() },
    modelPoolReady: { current: true },
  }
  const light = { sunHeight: null, cloudCover: 0, nightFloor: 0.16 }
  useAircraftModels(viewer as unknown as Cesium.Viewer, pool, drawn, '3d', null, 0, null, light)
  return () => draw()
}

const drawFrame = useMainWindowModels()

const [mainView] = main.useViewportStore.getState().viewports
function openInsets(...ids: string[]): void {
  main.useViewportStore.setState({ viewports: [mainView, ...ids.map((id) => ({ ...mainView, id }))] })
}

/** An inset's page: registers with the worker and returns what it received, by type or in order. */
function registerInset(viewportId: string) {
  const port = connect()
  port.postMessage({ type: 'register-inset', viewportId, source: 'inset', payload: null } as Message)
  const of = (type: string) => port.received.filter((message) => message.type === type)
  return {
    types: (...wanted: string[]) => port.received.map(({ type }) => type).filter((type) => wanted.includes(type)),
    count: (type: string) => of(type).length,
    models: () =>
      of('model-info-update').flatMap(({ payload }) =>
        (payload as { models: SerializedModelInfo[] }).models.map(({ callsign, modelUrl }) => [callsign, modelUrl]),
      ),
  }
}

beforeEach(() => {
  conversion.isPending = false
  main.useReplayStore.setState({ playbackMode: 'live' })
  openInsets()
  timelines().clear()
  drawn.clear()
  drawFrame()
})

describe('the models an inset draws with', () => {
  it('reach an inset opened after the aircraft were first drawn', () => {
    report()
    show()
    drawFrame()

    openInsets('inset-a')
    drawFrame()

    expect(registerInset('inset-a').models()).toEqual([[CS, './a320.glb']])
  })

  it('are posted again for an aircraft removed and added again between two frames', () => {
    openInsets('inset-a')
    const page = registerInset('inset-a')
    report()
    show()
    drawFrame()

    timelines().removeAircraft(CS)
    report()
    drawFrame()

    expect(page.types('model-info-update', 'aircraft-removals')).toEqual([
      'model-info-update',
      'aircraft-removals',
      'model-info-update',
    ])
  })

  it('are posted again after the main window cleared its aircraft', () => {
    openInsets('inset-a')
    const page = registerInset('inset-a')
    report()
    show()
    drawFrame()

    timelines().clear()
    report()
    drawFrame()

    expect(page.types('model-info-update', 'aircraft-cleared')).toEqual([
      'model-info-update',
      'aircraft-cleared',
      'model-info-update',
    ])
  })

  it('leave out an aircraft that left while no inset was open', () => {
    openInsets('inset-a')
    report()
    show()
    drawFrame()
    expect(registerInset('inset-a').models()).toEqual([[CS, './a320.glb']])
    openInsets()
    timelines().removeAircraft(CS)
    drawn.clear()

    openInsets('inset-a')
    drawFrame()

    expect(registerInset('inset-a').models()).toEqual([])
  })

  it('leave out an aircraft drawn in a buffer replay that has no timeline', () => {
    openInsets('inset-a')
    const page = registerInset('inset-a')
    main.useReplayStore.setState({ playbackMode: 'replay' })
    show()

    drawFrame()

    expect(page.models()).toEqual([])
  })

  it('are posted once for two equal frames', () => {
    openInsets('inset-a')
    const page = registerInset('inset-a')
    report()
    show()

    drawFrame()
    drawFrame()

    expect(page.count('model-info-update')).toBe(1)
  })

  it('are sent once they have a URL, and not before', () => {
    openInsets('inset-a')
    const page = registerInset('inset-a')
    report()
    show()
    conversion.isPending = true
    drawFrame()
    expect(page.count('model-info-update')).toBe(0)
    expect(registerInset('inset-b').count('model-info-update')).toBe(0)

    conversion.isPending = false
    drawFrame()

    expect(page.models()).toEqual([[CS, './a320.glb']])
  })

  it('are not replayed to an inset that registers after a clear', () => {
    openInsets('inset-a')
    report()
    show()
    drawFrame()

    timelines().clear()

    expect(registerInset('inset-a').models()).toEqual([])
  })
})

describe('a clear of the main window', () => {
  it.each(['live', 'replay'] as const)('empties every open inset, in %s mode', (playbackMode) => {
    openInsets('inset-a', 'inset-b', 'inset-c')
    const pages = [registerInset('inset-a'), registerInset('inset-b')]
    consumer.useSharedWorkerConsumer('inset-c')
    report()
    show()
    drawFrame()
    expect(inset.useAircraftTimelineStore.getState().timelines.has(CS)).toBe(true)
    expect(consumer.getModelInfoForCallsign(CS)?.modelUrl).toBe('./a320.glb')
    main.useReplayStore.setState({ playbackMode })

    timelines().clear()

    expect(pages.map((page) => page.count('aircraft-cleared'))).toEqual([1, 1])
    expect(inset.useAircraftTimelineStore.getState().timelines.size).toBe(0)
    expect(consumer.getModelInfoForCallsign(CS)).toBeNull()
  })

  it('goes to no remote browser and calls no removal listener', async () => {
    openInsets('inset-a')
    report()
    const listener = vi.fn()
    const stopListening = addAircraftRemovalListener(listener)
    // A removal sent after the clear marks the end: the relays are invoked in the order they are asked for
    const relayed = await new Promise<unknown[]>((resolve) => {
      const calls: unknown[] = []
      invoke.mockImplementation((command: string, args: { callsigns?: string[] }) => {
        if (command !== 'broadcast_observations') calls.push([command, args])
        if (args.callsigns?.includes('SENTINEL')) resolve(calls)
        return Promise.resolve()
      })
      timelines().clear()
      settingsSharedWorkerService.broadcastRemovals(['SENTINEL'])
    })
    stopListening()

    expect(relayed).toEqual([['broadcast_aircraft_removals', { callsigns: ['SENTINEL'] }]])
    expect(listener).not.toHaveBeenCalled()
  })

  it('is not sent when a second inset opens', () => {
    openInsets('inset-a')
    const page = registerInset('inset-a')

    openInsets('inset-a', 'inset-b')

    expect(page.count('aircraft-cleared')).toBe(0)
  })
})
