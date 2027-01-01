import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SourceModelInfo } from '@/services/MSFSModelConversionService'
import type { AircraftTimeline } from '@/types/aircraft-timeline'
import type { LoadedScenery } from '@/types/mod'
import type { SerializedAirport, SerializedModelInfo, SharedWorkerInboundMessage } from '@/types/shared-worker'

const getInsetScenery = vi.hoisted(() => vi.fn<(icao: string) => LoadedScenery | null>())
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }))

const posted: SharedWorkerInboundMessage[] = []
const workerPort = {
  onmessage: null as ((event: { data: SharedWorkerInboundMessage }) => void) | null,
  start: () => {},
  postMessage: (message: SharedWorkerInboundMessage) => posted.push(message),
}
vi.stubGlobal(
  'SharedWorker',
  class {
    port = workerPort
  },
)
vi.spyOn(console, 'log').mockImplementation(() => {})

// The modules load at the top level, where collection runs them with no timeout (tests/setup/hookBudget.ts).
// vnasStore goes first: it resolves the store import cycle in the order the app does.
await import('@/stores/vnasStore')
const { useAircraftTimelineStore } = await import('@/stores/aircraftTimelineStore')
const { useAirportStore } = await import('@/stores/airportStore')
const { useViewportStore } = await import('@/stores/viewportStore')
// The model services read the page's origin and tell the window of each conversion.
vi.stubGlobal('window', { location: { origin: 'http://localhost:8765' }, dispatchEvent: () => true })
const { aircraftModelService } = await import('@/services/AircraftModelService')
const { MSFSModelConversionService } = await import('@/services/MSFSModelConversionService')
const { modService } = await import('@/services/ModService')
const { settingsSharedWorkerService } = await import('@/services/SettingsSharedWorkerService')
vi.spyOn(modService, 'getInsetScenery').mockImplementation(getInsetScenery)
const registryListeners: Array<() => void> = []
vi.spyOn(modService, 'subscribe').mockImplementation((listener) => {
  registryListeners.push(listener)
  return () => {}
})
settingsSharedWorkerService.initialize()

/** Announces a registry change, as the end of a mod load does. */
function registryChanged(): void {
  for (const listener of registryListeners) listener()
}

const KSFO_SCENERY: LoadedScenery = {
  icao: 'KSFO',
  modId: 'mods/.official/ksfo',
  official: true,
  models: [],
  cameraPosition: null,
  groundPlace: null,
  removesKeys: ['w1'],
}

function chooseAirport(icao: string | null): void {
  const airport = { iata: '', city: '', state: '', country: '', lat: 37.6, lon: -122.3, elevation: 13, tz: '' }
  useAirportStore.setState({ currentAirport: icao === null ? null : { ...airport, icao, name: icao } })
}

function openInsets(count: number): void {
  const [main] = useViewportStore.getState().viewports
  const insets = Array.from({ length: count }, (_, i) => ({ ...main, id: `inset-${i}` }))
  useViewportStore.setState({ viewports: [main, ...insets] })
}

/** The airports posted since the last call. */
function postedAirports(): (SerializedAirport | null)[] {
  return posted
    .splice(0)
    .filter(({ type }) => type === 'airport-update')
    .map(({ payload }) => payload as SerializedAirport | null)
}

beforeEach(() => {
  getInsetScenery.mockImplementation((icao) => (icao === 'KSFO' ? KSFO_SCENERY : null))
  openInsets(0)
  chooseAirport(null)
  posted.length = 0
})

describe('the airport sent to the insets', () => {
  it('carries its scenery, and null when the next airport has none', () => {
    openInsets(1)
    chooseAirport('KSFO')
    chooseAirport('KOAK')
    expect(postedAirports()).toMatchObject([
      { icao: 'KSFO', scenery: KSFO_SCENERY },
      { icao: 'KOAK', scenery: null },
    ])
  })

  it('carries its scenery when the first inset opens after the airport was chosen', () => {
    chooseAirport('KSFO')
    expect(postedAirports()).toEqual([])
    openInsets(1)
    expect(postedAirports()).toMatchObject([{ icao: 'KSFO', scenery: KSFO_SCENERY }])
  })

  it('goes out once for two insets', () => {
    openInsets(2)
    chooseAirport('KSFO')
    expect(postedAirports()).toMatchObject([{ icao: 'KSFO', scenery: KSFO_SCENERY }])
  })

  it('carries the tower height resolved on the ground under the scenery tower', () => {
    openInsets(1)
    chooseAirport('KSFO')
    const eye = { lat: 37.6, lon: -122.3, height: 62, heightAboveGround: 63 }
    useAirportStore.setState({ customTowerPosition: eye, towerHeight: 62 })
    postedAirports()

    useAirportStore.getState().setTowerGround({ icao: 'KSFO', height: -20 })

    const { towerHeight } = useAirportStore.getState()
    expect(towerHeight).not.toBe(62)
    expect(postedAirports()).toMatchObject([{ icao: 'KSFO', towerHeight }])
    useAirportStore.setState({ customTowerPosition: null, towerHeight: 35, towerGround: null })
  })

  it('is null once the airport is cleared', () => {
    openInsets(1)
    chooseAirport('KSFO')
    chooseAirport(null)
    expect(postedAirports()).toMatchObject([{ icao: 'KSFO' }, null])
  })
})

describe('the model sent to an inset after Clear Cache', () => {
  const PATH = 'C:/cache/OWN.glb'
  const OWN: SourceModelInfo = {
    source: 'fsltl',
    modelName: 'OWN',
    folderName: '',
    aircraftFolderPath: '',
    gltfPath: '',
    textureDirs: [],
    aircraftType: 'B738',
    airlineCode: 'UAL',
    atcId: null,
  }

  afterEach(() => {
    useAircraftTimelineStore.setState({ timelines: new Map() })
  })

  it('is the built-in stand-in, then the livery at its new address', async () => {
    let path: string | null = PATH
    vi.spyOn(MSFSModelConversionService, 'getCachedModel').mockImplementation(() => path)
    vi.spyOn(MSFSModelConversionService, 'isConverting').mockReturnValue(true)
    vi.spyOn(MSFSModelConversionService, 'matchCandidates').mockImplementation(function* () {
      yield { step: 'exact', model: OWN, mayConvert: true }
    })
    useAircraftTimelineStore.setState({ timelines: new Map([['UAL1', {} as AircraftTimeline]]) })
    openInsets(1)
    const sendFrame = () => {
      settingsSharedWorkerService.broadcastModelInfo(
        new Map([['UAL1', aircraftModelService.getModelInfo('B738', 'UAL1')]]),
      )
      return posted
        .splice(0)
        .filter(({ type }) => type === 'model-info-update')
        .flatMap(({ payload }) => (payload as { models: SerializedModelInfo[] }).models)
    }
    const [drawn] = sendFrame()

    path = null
    await MSFSModelConversionService.clearCache()
    expect(sendFrame()).toMatchObject([{ callsign: 'UAL1', modelUrl: './b738.glb', isFsltl: false }])
    path = PATH
    aircraftModelService.invalidateCacheForModel('OWN')

    expect(sendFrame()).toMatchObject([{ callsign: 'UAL1', modelUrl: `${drawn.modelUrl}?g=1`, isFsltl: true }])
  })
})

describe('a stand-in sent to an inset', () => {
  afterEach(() => useAircraftTimelineStore.setState({ timelines: new Map() }))

  it('is marked as one, and sent again once the same model is the aircraft’s own', () => {
    useAircraftTimelineStore.setState({ timelines: new Map([['UAL2', {} as AircraftTimeline]]) })
    openInsets(1)
    const own = {
      modelUrl: './b738.glb',
      scale: { x: 1, y: 1, z: 1 },
      matchType: 'exact' as const,
      dimensions: { wingspan: 36, length: 39 },
    }
    const send = (model: typeof own & { wantedUrl?: string }) => {
      settingsSharedWorkerService.broadcastModelInfo(new Map([['UAL2', model]]))
      return posted
        .splice(0)
        .filter(({ type }) => type === 'model-info-update')
        .flatMap(({ payload }) => (payload as { models: SerializedModelInfo[] }).models)
    }

    expect(send({ ...own, wantedUrl: '' })).toMatchObject([{ modelUrl: './b738.glb', wantedUrl: '' }])
    const [sent] = send(own)
    expect(sent.modelUrl).toBe('./b738.glb')
    expect(sent.wantedUrl).toBeUndefined()
  })
})

describe('the airport sent when the registry changes', () => {
  it('is sent once with its scenery while an inset is open and an airport is selected', () => {
    openInsets(1)
    chooseAirport('KSFO')
    postedAirports()

    registryChanged()

    expect(postedAirports()).toMatchObject([{ icao: 'KSFO', scenery: KSFO_SCENERY }])
  })

  it('is not sent with no inset, and nothing is sent with no airport', () => {
    chooseAirport('KSFO')
    postedAirports()
    registryChanged()
    expect(postedAirports()).toEqual([])

    openInsets(1)
    chooseAirport(null)
    postedAirports()
    registryChanged()
    expect(postedAirports()).toEqual([])
  })
})

describe('a scenery error from an inset', () => {
  it('is listed by the main window, without a viewport id', () => {
    const list = vi.spyOn(modService, 'listSceneryError').mockImplementation(() => {})
    const report = { modId: 'mods/scenery/ksfo', kind: 'load' as const, modelId: 'tower', error: 'e', fix: 'f' }

    workerPort.onmessage?.({ data: { type: 'inset-scenery-error', payload: report, source: 'inset' } })

    expect(list.mock.calls).toEqual([[report]])
    list.mockRestore()
  })
})
