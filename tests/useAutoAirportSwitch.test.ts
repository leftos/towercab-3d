import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAutoAirportSwitch } from '@/hooks/useAutoAirportSwitch'
import type { Airport } from '@/types/airport'

/** One render: every ref is new and every effect runs once */
vi.mock('react', () => ({
  useRef: <T>(initial: T) => ({ current: initial }),
  useState: <T>(initial: T) => [initial, () => {}],
  useCallback: <T>(fn: T) => fn,
  useEffect: (fn: () => void) => fn(),
}))

const stores = vi.hoisted(() => ({
  airport: {} as Record<string, unknown>,
  viewport: { mainFlight: null } as Record<string, unknown>,
}))
const fakeStore = vi.hoisted(() => (read: () => Record<string, unknown>) => {
  const hook = <T>(selector: (state: Record<string, unknown>) => T): T => selector(read())
  return Object.assign(hook, { getState: read })
})
vi.mock('@/stores/airportStore', () => ({ useAirportStore: fakeStore(() => stores.airport) }))
vi.mock('@/stores/viewportStore', () => ({ useViewportStore: fakeStore(() => stores.viewport) }))

const KOAK = { icao: 'KOAK', lat: 37.7213, lon: -122.2207 } as Airport
const KMRY = { icao: 'KMRY', lat: 36.587, lon: -121.843 } as Airport
const selectAirport = vi.fn()

/** Shows the hook a camera about 3 NM from KOAK, far from KMRY */
function lookNearKoak(currentAirport: Airport | null, mainFlight: object | null): void {
  stores.airport = {
    airports: new Map([KOAK, KMRY].map((airport) => [airport.icao, airport])),
    currentAirport,
    selectAirport,
  }
  stores.viewport = { mainFlight }
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the fake react above, one render per call
  useAutoAirportSwitch({ cameraPosition: { lat: KOAK.lat + 0.05, lon: KOAK.lon }, enabled: true })
}

describe('the switch to the nearest airport', () => {
  beforeEach(() => selectAirport.mockClear())

  it('picks a nearer airport when the camera has moved there', () => {
    lookNearKoak(KMRY, null)
    expect(selectAirport).toHaveBeenCalledExactlyOnceWith('KOAK')
  })

  it('leaves the airport alone during a flight of the main view', () => {
    lookNearKoak(KMRY, { kind: 'airport' })
    expect(selectAirport).not.toHaveBeenCalled()
  })

  it('picks nothing without an airport, while the camera flies out to the globe or rests there', () => {
    lookNearKoak(null, null)
    expect(selectAirport).not.toHaveBeenCalled()
  })
})
