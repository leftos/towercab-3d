import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReferencePositionOptions } from '@/hooks/useReferencePosition'
import type { Airport, InterpolatedAircraftState } from '@/types'

/**
 * Drives `useReferencePosition` without a DOM: react's hooks are replaced by a minimal renderer
 * that keeps refs and effect deps by call order and runs the queued effects after each render.
 */
const hookState = vi.hoisted(() => {
  interface Slot {
    deps?: unknown[]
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
    useRef<T>(initial: T): { current: T } {
      const target = slot()
      if (!target.ref) target.ref = { current: initial }
      return target.ref as { current: T }
    },
    useEffect(fn: () => void, deps?: unknown[]) {
      const target = slot()
      if (!depsChanged(target.deps, deps)) return
      target.deps = deps
      effects.push(fn)
    },
  }
})

vi.mock('react', () => {
  const api = {
    useRef: <T>(initial: T) => hookState.useRef(initial),
    useEffect: (fn: () => void, deps?: unknown[]) => hookState.useEffect(fn, deps),
  }
  return { ...api, default: api }
})

import { useReferencePosition } from '@/hooks/useReferencePosition'

const KOAK = { icao: 'KOAK', lat: 37.7213, lon: -122.2208, elevation: 9 } as Airport
const TOWER = { lat: 37.7252, lon: -122.2189, height: 60 }

/** The drawn aircraft with one aircraft in it, a new map as each interpolated frame gives. */
function aircraftAt(latitude: number, longitude: number): Map<string, InterpolatedAircraftState> {
  const state = { interpolatedLatitude: latitude, interpolatedLongitude: longitude } as InterpolatedAircraftState
  return new Map([['AAL1', state]])
}

const setReferencePosition = vi.fn<(lat: number, lon: number) => void>()

function render(overrides: Partial<ReferencePositionOptions>): void {
  hookState.begin()
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer above, one render per call
  useReferencePosition({
    currentAirport: null,
    towerHeight: 35,
    customTowerPosition: null,
    followMode: 'tower',
    followingCallsign: null,
    interpolatedAircraft: new Map(),
    setReferencePosition,
    ...overrides,
  })
  hookState.runEffects()
}

beforeEach(() => {
  hookState.reset()
  setReferencePosition.mockReset()
})

describe('useReferencePosition', () => {
  it("sets the tower's position on the first render", () => {
    render({ currentAirport: KOAK, customTowerPosition: TOWER })

    expect(setReferencePosition.mock.calls).toEqual([[TOWER.lat, TOWER.lon]])
  })

  it('follows an aircraft in orbit with no airport', () => {
    const orbit = { followMode: 'orbit', followingCallsign: 'AAL1' } as const
    render(orbit)
    expect(setReferencePosition).not.toHaveBeenCalled()

    render({ ...orbit, interpolatedAircraft: aircraftAt(40, -75) })
    render({ ...orbit, interpolatedAircraft: aircraftAt(40.01, -75.02) })

    expect(setReferencePosition.mock.calls).toEqual([
      [40, -75],
      [40.01, -75.02],
    ])
  })

  it('does not repeat a change under 0.0001 degrees', () => {
    const orbit = { followMode: 'orbit', followingCallsign: 'AAL1' } as const
    render({ ...orbit, interpolatedAircraft: aircraftAt(40, -75) })
    render({ ...orbit, interpolatedAircraft: aircraftAt(40.00006, -75.00006) })
    expect(setReferencePosition).toHaveBeenCalledTimes(1)

    // Past the threshold from the last position sent, though not from the last one seen.
    render({ ...orbit, interpolatedAircraft: aircraftAt(40.00012, -75) })
    expect(setReferencePosition.mock.calls).toEqual([
      [40, -75],
      [40.00012, -75],
    ])
  })
})
