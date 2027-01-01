import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { admitAllHeld, outcomeOf, pinClockAndSettings, randomScene, releaseHeldUpdates } from './replayReleaseRig'

// Tauri-shaped window before the store modules load, as in dropPlayback.test.ts
vi.hoisted(() => {
  const saved = new Map<string, string>()
  const localStorage = {
    getItem: (name: string) => saved.get(name) ?? null,
    setItem: (name: string, value: string) => saved.set(name, value),
    removeItem: (name: string) => saved.delete(name),
  }
  const tauri = { invoke: async () => null }
  globalThis.window = { __TAURI_INTERNALS__: tauri, localStorage } as unknown as Window & typeof globalThis
})

// Cuts the import cycle airportStore closes, as in dropPlayback.test.ts
vi.mock('@/stores/airportStore', () => ({
  useAirportStore: { getState: () => ({ currentAirport: null }) },
}))

beforeEach(pinClockAndSettings)

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('LIVE leaves what admitting every held sample leaves, in random scenes 135 to 200', () => {
  for (let seed = 135; seed <= 200; seed++) {
    const { state } = outcomeOf(randomScene(seed), releaseHeldUpdates)
    expect(state, `scene ${seed}`).toEqual(outcomeOf(randomScene(seed), admitAllHeld).state)
  }
}, 300_000)
