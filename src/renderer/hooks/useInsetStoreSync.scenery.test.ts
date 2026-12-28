import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LoadedScenery } from '@/types/mod'
import type { SerializedAirport } from '@/types/shared-worker'

// Every render runs every effect: the values written are under test, not when React skips an effect.
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useEffect: (effect: () => void) => effect(),
  useRef: <T>(current: T) => ({ current }),
}))
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }))

// The modules load at the top level, where collection runs them with no timeout (tests/setup/hookBudget.ts).
// vnasStore goes first: it resolves the store import cycle in the order the app does.
await import('@/stores/vnasStore')
const { useInsetStoreSync } = await import('@/hooks/useInsetStoreSync')
const { useInsetSceneryStore } = await import('@/stores/insetSceneryStore')

function sceneryAt(icao: string): LoadedScenery {
  return {
    icao,
    modId: `mods/.official/${icao.toLowerCase()}`,
    official: true,
    models: [],
    cameraPosition: null,
    groundPlace: null,
    removesKeys: ['w1'],
    replacedByTowerMod: [],
  }
}

function airportWith(icao: string, scenery: LoadedScenery | null, towerHeight = 60): SerializedAirport {
  return {
    icao,
    name: icao,
    latitude: 37.6,
    longitude: -122.3,
    elevation: 13,
    towerHeight,
    tz: 'America/Los_Angeles',
    scenery,
  }
}

function receive(airport: SerializedAirport | null): LoadedScenery | null {
  // biome-ignore lint/correctness/useHookAtTopLevel: the react hooks are replaced above by ones that run anywhere
  useInsetStoreSync({ settings: null, weather: null, cesiumToken: null, imagery: null, airport })
  return useInsetSceneryStore.getState().scenery
}

beforeEach(() => {
  useInsetSceneryStore.setState({ scenery: null })
})

describe('the scenery an inset holds', () => {
  it('is that of the airport received', () => {
    expect(receive(airportWith('KSFO', sceneryAt('KSFO')))).toEqual(sceneryAt('KSFO'))
    expect(receive(airportWith('KOAK', sceneryAt('KOAK')))).toEqual(sceneryAt('KOAK'))
  })

  it('goes when the next airport has none, and when the airport is cleared', () => {
    receive(airportWith('KSFO', sceneryAt('KSFO')))
    expect(receive(airportWith('KHWD', null))).toBeNull()
    receive(airportWith('KSFO', sceneryAt('KSFO')))
    expect(receive(null)).toBeNull()
  })

  it('stays the same object when the airport comes again with only its tower height changed', () => {
    const held = receive(airportWith('KSFO', sceneryAt('KSFO'), 60))
    expect(receive(airportWith('KSFO', sceneryAt('KSFO'), 70))).toBe(held)
  })
})
