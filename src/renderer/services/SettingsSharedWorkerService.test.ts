import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LoadedScenery } from '@/types/mod'
import type { SerializedAirport, SharedWorkerInboundMessage } from '@/types/shared-worker'

const getInsetScenery = vi.hoisted(() => vi.fn<(icao: string) => LoadedScenery | null>())
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }))

const posted: SharedWorkerInboundMessage[] = []
vi.stubGlobal(
  'SharedWorker',
  class {
    port = { start: () => {}, postMessage: (message: SharedWorkerInboundMessage) => posted.push(message) }
  },
)
vi.spyOn(console, 'log').mockImplementation(() => {})

// The modules load at the top level, where collection runs them with no timeout (tests/setup/hookBudget.ts).
// vnasStore goes first: it resolves the store import cycle in the order the app does.
await import('@/stores/vnasStore')
const { useAirportStore } = await import('@/stores/airportStore')
const { useViewportStore } = await import('@/stores/viewportStore')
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
  replacedByTowerMod: [],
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
