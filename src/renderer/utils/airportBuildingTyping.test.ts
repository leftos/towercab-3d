import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BuildingTypeLookup } from '@/types/buildingTypes'
import { type AirportTypingTarget, fenceArea, startAirportBuildingTyping } from '@/utils/airportBuildingTyping'
import { FenceSide, type ShapeFallbackArea } from '@/utils/buildingStyle'

const LOOKUP: BuildingTypeLookup = new Map([['w1', Object.freeze({ building: 'house' })]])

interface Deferred<T> {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (error: unknown) => void
}

function deferred<T>(): Deferred<T> {
  let resolve: (value: T) => void = () => {}
  let reject: (error: unknown) => void = () => {}
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

/** A target whose loads are settled by hand, with every call recorded. */
function fakeTarget() {
  const loads = new Map<string, Deferred<BuildingTypeLookup | null>>()
  const state = { area: null as ShapeFallbackArea | null, lookup: null as BuildingTypeLookup | null }
  const areas = new Map<string, ShapeFallbackArea>()
  const target = {
    load: vi.fn((icao: string) => {
      const load = deferred<BuildingTypeLookup | null>()
      loads.set(icao, load)
      return load.promise
    }),
    area: vi.fn((icao: string) => {
      const area = areas.get(icao) ?? (() => (icao === 'KSFO' ? FenceSide.INSIDE : FenceSide.OUTSIDE))
      areas.set(icao, area)
      return area
    }),
    setArea: vi.fn((area: ShapeFallbackArea | null) => {
      state.area = area
    }),
    setLookup: vi.fn((lookup: BuildingTypeLookup | null) => {
      state.lookup = lookup
    }),
    restyle: vi.fn(),
  } satisfies AirportTypingTarget
  return { target, loads, state, areas }
}

/** Lets every settled promise's handlers run. */
async function flush(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('startAirportBuildingTyping', () => {
  it('load resolves a lookup for the current airport → area and lookup set, one restyle', async () => {
    const { target, loads, state, areas } = fakeTarget()
    startAirportBuildingTyping('KSFO', false, target)
    expect(target.restyle).not.toHaveBeenCalled()

    loads.get('KSFO')?.resolve(LOOKUP)
    await flush()

    expect(state.area).toBe(areas.get('KSFO'))
    expect(state.lookup).toBe(LOOKUP)
    expect(target.restyle).toHaveBeenCalledTimes(1)
  })

  it('load resolves null (airport not in the index) → area set, lookup null, one restyle', async () => {
    const { target, loads, state, areas } = fakeTarget()
    startAirportBuildingTyping('KSFO', false, target)

    loads.get('KSFO')?.resolve(null)
    await flush()

    expect(state.area).toBe(areas.get('KSFO'))
    expect(state.lookup).toBeNull()
    expect(target.restyle).toHaveBeenCalledTimes(1)
  })

  it('load rejects → logged, area set, lookup null, one restyle', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { target, loads, state, areas } = fakeTarget()
    startAirportBuildingTyping('KSFO', false, target)

    loads.get('KSFO')?.reject(new Error('HTTP 500'))
    await flush()

    expect(warn).toHaveBeenCalled()
    expect(state.area).toBe(areas.get('KSFO'))
    expect(state.lookup).toBeNull()
    expect(target.restyle).toHaveBeenCalledTimes(1)
  })

  it('restyle throws after the load settles → logged with the ICAO, no unhandled rejection', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { target, loads } = fakeTarget()
    target.restyle.mockImplementation(() => {
      throw new Error('tileset gone')
    })
    startAirportBuildingTyping('KSFO', false, target)

    loads.get('KSFO')?.resolve(LOOKUP)
    await flush()

    expect(errorLog).toHaveBeenCalledWith(expect.stringContaining('KSFO'), expect.any(Error))
  })

  it('airport changes before the first load settles → only the second load applies', async () => {
    const { target, loads, state, areas } = fakeTarget()
    const stopFirst = startAirportBuildingTyping('KSFO', false, target)
    stopFirst()
    startAirportBuildingTyping('KOAK', false, target)

    loads.get('KSFO')?.resolve(LOOKUP)
    await flush()

    expect(state.area).toBeNull()
    expect(state.lookup).toBeNull()
    expect(target.restyle).not.toHaveBeenCalled()

    loads.get('KOAK')?.resolve(null)
    await flush()

    expect(state.area).toBe(areas.get('KOAK'))
    expect(state.lookup).toBeNull()
    expect(target.restyle).toHaveBeenCalledTimes(1)
  })

  it('cleaned up (unmount) before the load settles → nothing set, no restyle', async () => {
    const { target, loads } = fakeTarget()
    const stop = startAirportBuildingTyping('KSFO', true, target)
    stop()
    target.setArea.mockClear()
    target.setLookup.mockClear()

    loads.get('KSFO')?.resolve(LOOKUP)
    await flush()

    expect(target.setArea).not.toHaveBeenCalled()
    expect(target.setLookup).not.toHaveBeenCalled()
    expect(target.restyle).not.toHaveBeenCalled()
  })

  it('inset viewer cleanup keeps area and lookup; main viewer cleanup clears both', async () => {
    const { target, loads, state } = fakeTarget()
    const stopInset = startAirportBuildingTyping('KSFO', true, target)
    loads.get('KSFO')?.resolve(LOOKUP)
    await flush()

    stopInset()

    expect(state.area).not.toBeNull()
    expect(state.lookup).toBe(LOOKUP)

    const stopMain = startAirportBuildingTyping('KSFO', false, target)
    loads.get('KSFO')?.resolve(LOOKUP)
    await flush()
    stopMain()

    expect(state.area).toBeNull()
    expect(state.lookup).toBeNull()
  })

  it('no airport selected → no fetch; area and lookup null, one restyle', () => {
    const { target, state } = fakeTarget()
    state.area = () => FenceSide.INSIDE
    state.lookup = LOOKUP

    startAirportBuildingTyping(undefined, false, target)

    expect(target.load).not.toHaveBeenCalled()
    expect(state.area).toBeNull()
    expect(state.lookup).toBeNull()
    expect(target.restyle).toHaveBeenCalledTimes(1)
  })
})

describe('fenceArea', () => {
  /** Fence answers: KSFO holds positions with lon < 0, KOAK those with lon > 10. */
  const fences = {
    hasBoundary: (icao: string) => icao === 'KSFO' || icao === 'KOAK',
    contains: (icao: string, lon: number) => (icao === 'KSFO' ? lon < 0 : icao === 'KOAK' && lon > 10),
    containsAny: (lon: number) => lon < 0 || lon > 10,
  }

  it.each<[string, string, number, number, number]>([
    ['inside the selected fence → INSIDE', 'KSFO', -1, 0, FenceSide.INSIDE],
    ["inside another airport's fence → NEITHER", 'KSFO', 11, 0, FenceSide.NEITHER],
    ['outside every fence → OUTSIDE', 'KSFO', 5, 0, FenceSide.OUTSIDE],
    ['selected airport without a boundary → NEITHER', 'KXXX', 5, 0, FenceSide.NEITHER],
    ['NaN longitude → NEITHER', 'KSFO', Number.NaN, 0, FenceSide.NEITHER],
    ['NaN latitude → NEITHER', 'KSFO', 5, Number.NaN, FenceSide.NEITHER],
  ])('%s', (_name, icao, lon, lat, expected) => {
    expect(fenceArea(fences, icao)(lon, lat)).toBe(expected)
  })
})
