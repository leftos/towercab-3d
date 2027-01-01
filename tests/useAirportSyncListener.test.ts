import { beforeEach, describe, expect, it, vi } from 'vitest'
import { hookState } from '@/hooks/hookRenderer.testing'
import { useAirportSyncListener } from '@/hooks/useAirportSyncListener'

vi.mock('react', async () => (await import('@/hooks/hookRenderer.testing')).reactFake)
vi.mock('@/utils/remoteMode', () => ({ isRemoteMode: () => true }))

const stores = vi.hoisted(() => ({
  airport: {} as Record<string, unknown>,
  remote: {} as Record<string, unknown>,
}))
const fakeStore = vi.hoisted(() => (read: () => Record<string, unknown>) => {
  const hook = <T>(selector: (state: Record<string, unknown>) => T): T => selector(read())
  return Object.assign(hook, { getState: read })
})
vi.mock('@/stores/airportStore', () => ({ useAirportStore: fakeStore(() => stores.airport) }))
vi.mock('@/stores/remoteStatusStore', () => ({ useRemoteStatusStore: fakeStore(() => stores.remote) }))

/** How each airport the page took over from its host was selected */
const taken: [string, boolean][] = []

function selectAirport(icao: string, options: { atOnce?: boolean } = {}): void {
  taken.push([icao, options.atOnce === true])
  stores.airport.currentAirport = { icao }
}

function render(): void {
  hookState.begin()
  useAirportSyncListener()
  hookState.runEffects()
}

function hostShows(syncedAirport: string | null, realtrafficActive = true): void {
  stores.remote = { syncedAirport, realtrafficActive }
  render()
}

function userShows(icao: string | null): void {
  stores.airport.currentAirport = icao && { icao }
  render()
}

describe("the host's airport in a browser", () => {
  beforeEach(() => {
    hookState.reset()
    taken.length = 0
    stores.airport = { currentAirport: null, selectAirport, isLoaded: true }
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  it('is shown at once as the page starts, and a later one is flown to', () => {
    hostShows('KOAK')
    render()
    hostShows('KSFO')
    expect(taken).toEqual([
      ['KOAK', true],
      ['KSFO', false],
    ])
  })

  it('is flown to when the page has shown an airport before', () => {
    hostShows(null, false)
    userShows('KPDX')
    userShows(null)
    hostShows('KOAK')
    expect(taken).toEqual([['KOAK', false]])
  })

  it('is flown to when the host picks its first one after the page started', () => {
    hostShows(null)
    hostShows('KOAK')
    expect(taken).toEqual([['KOAK', false]])
  })
})
