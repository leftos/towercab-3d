import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * Drives `useInsetStoreSync` without a DOM: react's hooks are replaced by a minimal renderer
 * that keeps refs and effect deps by call order and runs the queued effects after each render.
 */
const hookState = vi.hoisted(() => {
  interface Slot {
    deps?: unknown[]
    cleanup?: (() => void) | undefined
    ref?: { current: unknown }
  }
  const slots: Slot[] = []
  let effects: Array<() => void> = []
  let index = 0
  const depsChanged = (a: unknown[] | undefined, b: unknown[] | undefined) =>
    !a || !b || a.length !== b.length || a.some((value, i) => !Object.is(value, b[i]))
  const slot = (): Slot => {
    if (!slots[index]) slots[index] = {}
    return slots[index++]
  }
  return {
    begin() {
      index = 0
      effects = []
    },
    runEffects() {
      const queued = effects.splice(0)
      for (const run of queued) run()
    },
    reset() {
      slots.length = 0
      index = 0
      effects = []
    },
    unmount() {
      for (const target of slots) {
        target.cleanup?.()
        target.cleanup = undefined
      }
    },
    useRef<T>(initial: T): { current: T } {
      const target = slot()
      if (!target.ref) target.ref = { current: initial }
      return target.ref as { current: T }
    },
    useEffect(fn: () => (() => void) | undefined, deps?: unknown[]) {
      const target = slot()
      if (!depsChanged(target.deps, deps)) return
      target.deps = deps
      effects.push(() => {
        target.cleanup?.()
        target.cleanup = fn() ?? undefined
      })
    },
  }
})

vi.mock('react', () => {
  const api = {
    useRef: <T>(initial: T) => hookState.useRef(initial),
    useEffect: (fn: () => (() => void) | undefined, deps?: unknown[]) => hookState.useEffect(fn, deps),
  }
  return { ...api, default: api }
})

import { useInsetStoreSync } from '@/hooks/useInsetStoreSync'
import { useAirportStore } from '@/stores/airportStore'

const SERIALIZED_AIRPORT = {
  icao: 'KSFO',
  name: 'San Francisco International',
  latitude: 37.6189,
  longitude: -122.375,
  elevation: 4,
  towerHeight: 67,
  tz: 'America/Los_Angeles',
  scenery: null,
}

afterEach(() => {
  hookState.unmount()
  hookState.reset()
  useAirportStore.setState({ currentAirport: null })
})

describe('useInsetStoreSync', () => {
  it("carries the airport's time zone to an inset", () => {
    hookState.begin()
    useInsetStoreSync({ settings: null, weather: null, cesiumToken: null, imagery: null, airport: SERIALIZED_AIRPORT })
    hookState.runEffects()

    expect(useAirportStore.getState().currentAirport?.tz).toBe('America/Los_Angeles')
  })
})
