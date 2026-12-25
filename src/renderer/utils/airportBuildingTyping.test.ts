import { afterEach, describe, expect, it, vi } from 'vitest'
import { AerodromeService } from '@/services/AerodromeService'
import type { BuildingTypeLookup } from '@/types'
import {
  type AirportTypingTarget,
  type FenceQueries,
  fenceArea,
  startAirportBuildingTyping,
} from '@/utils/airportBuildingTyping'
import { FenceSide, isShapeFallbackOn, type ShapeFallbackArea, setShapeFallbackArea } from '@/utils/buildingStyle'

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
  const fenceLoads: Deferred<void>[] = []
  const state = { area: null as ShapeFallbackArea | null, lookup: null as BuildingTypeLookup | null }
  const areas = new Map<string, ShapeFallbackArea>()
  const target = {
    loadFences: vi.fn(() => {
      const load = deferred<void>()
      fenceLoads.push(load)
      return load.promise
    }),
    load: vi.fn((icao: string) => {
      const load = deferred<BuildingTypeLookup | null>()
      loads.set(icao, load)
      return load.promise
    }),
    area: vi.fn((icao: string): ShapeFallbackArea | null => {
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
  return { target, loads, fenceLoads, state, areas }
}

/** Lets every settled promise's handlers run. */
async function flush(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

afterEach(() => {
  setShapeFallbackArea(null)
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

    expect(target.loadFences).not.toHaveBeenCalled()
    expect(target.load).not.toHaveBeenCalled()
    expect(state.area).toBeNull()
    expect(state.lookup).toBeNull()
    expect(target.restyle).toHaveBeenCalledTimes(1)
  })

  it('fences load before the lookup → loadFences called first, area and lookup set, one restyle', async () => {
    const { target, loads, fenceLoads, state, areas } = fakeTarget()
    startAirportBuildingTyping('KSFO', false, target)

    expect(target.loadFences).toHaveBeenCalledTimes(1)
    const fenceOrder = target.loadFences.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY
    const lookupOrder = target.load.mock.invocationCallOrder[0] ?? 0
    expect(fenceOrder).toBeLessThan(lookupOrder)

    fenceLoads[0]?.resolve()
    await flush()
    expect(target.restyle).not.toHaveBeenCalled()

    loads.get('KSFO')?.resolve(LOOKUP)
    await flush()

    expect(state.area).toBe(areas.get('KSFO'))
    expect(state.lookup).toBe(LOOKUP)
    expect(target.restyle).toHaveBeenCalledTimes(1)
  })

  it('fences load after the lookup applied → area set again with the new area before the second restyle', async () => {
    const { target, loads, fenceLoads, state } = fakeTarget()
    const boundaryArea = () => FenceSide.INSIDE
    target.area.mockReturnValueOnce(null).mockReturnValueOnce(boundaryArea)
    startAirportBuildingTyping('KSFO', false, target)
    loads.get('KSFO')?.resolve(LOOKUP)
    await flush()
    expect(state.area).toBeNull()
    expect(target.restyle).toHaveBeenCalledTimes(1)

    fenceLoads[0]?.resolve()
    await flush()

    expect(target.setArea).toHaveBeenCalledTimes(2)
    expect(target.setArea).toHaveBeenLastCalledWith(boundaryArea)
    expect(state.area).toBe(boundaryArea)
    expect(target.restyle).toHaveBeenCalledTimes(2)
    const secondSetArea = target.setArea.mock.invocationCallOrder[1] ?? Number.POSITIVE_INFINITY
    const secondRestyle = target.restyle.mock.invocationCallOrder[1] ?? 0
    expect(secondSetArea).toBeLessThan(secondRestyle)
  })

  it('fences load after the lookup applied and the airport has no boundary → no second set or restyle', async () => {
    const { target, loads, fenceLoads, state } = fakeTarget()
    target.area.mockReturnValue(null)
    startAirportBuildingTyping('KSFO', false, target)
    loads.get('KSFO')?.resolve(LOOKUP)
    await flush()
    expect(state.area).toBeNull()
    expect(target.setArea).toHaveBeenCalledTimes(1)
    expect(target.restyle).toHaveBeenCalledTimes(1)

    fenceLoads[0]?.resolve()
    await flush()

    expect(target.setArea).toHaveBeenCalledTimes(1)
    expect(target.restyle).toHaveBeenCalledTimes(1)
  })

  it('airport without a boundary through the real setShapeFallbackArea → shape fallback off after the lookup applied', async () => {
    const { target, loads } = fakeTarget()
    const service = new AerodromeService()
    target.area.mockImplementation((icao) => fenceArea(service, icao))
    target.setArea.mockImplementation(setShapeFallbackArea)
    setShapeFallbackArea(() => FenceSide.OUTSIDE)
    startAirportBuildingTyping('KXXX', false, target)

    loads.get('KXXX')?.resolve(null)
    await flush()

    expect(target.setArea).toHaveBeenCalledWith(null)
    expect(isShapeFallbackOn()).toBe(false)
  })

  it('fences load rejects → logged with the ICAO, area and lookup still set, one restyle', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { target, loads, fenceLoads, state, areas } = fakeTarget()
    startAirportBuildingTyping('KSFO', false, target)

    const cause = new Error('HTTP 500')
    fenceLoads[0]?.reject(cause)
    await flush()
    loads.get('KSFO')?.resolve(LOOKUP)
    await flush()

    expect(errorLog).toHaveBeenCalledWith(
      '[airportBuildingTyping] Aerodrome boundaries failed to load; hangars, garages and houses near KSFO are typed by tags and lookup only',
      cause,
    )
    expect(target.setArea).toHaveBeenCalledTimes(1)
    expect(state.area).toBe(areas.get('KSFO'))
    expect(state.lookup).toBe(LOOKUP)
    expect(target.restyle).toHaveBeenCalledTimes(1)
  })

  it('fences load rejects after the lookup applied → area not set again, one restyle', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { target, loads, fenceLoads, state } = fakeTarget()
    startAirportBuildingTyping('KSFO', false, target)
    loads.get('KSFO')?.resolve(LOOKUP)
    await flush()
    const area = state.area

    fenceLoads[0]?.reject(new Error('HTTP 500'))
    await flush()

    expect(errorLog).toHaveBeenCalled()
    expect(target.setArea).toHaveBeenCalledTimes(1)
    expect(state.area).toBe(area)
    expect(target.restyle).toHaveBeenCalledTimes(1)
  })

  it('fences load settles after stop → nothing set, no restyle', async () => {
    const { target, loads, fenceLoads } = fakeTarget()
    const stop = startAirportBuildingTyping('KSFO', false, target)
    loads.get('KSFO')?.resolve(LOOKUP)
    await flush()
    stop()
    target.setArea.mockClear()
    target.setLookup.mockClear()
    target.restyle.mockClear()

    fenceLoads[0]?.resolve()
    await flush()

    expect(target.setArea).not.toHaveBeenCalled()
    expect(target.setLookup).not.toHaveBeenCalled()
    expect(target.restyle).not.toHaveBeenCalled()
  })

  it('fences load rejects after stop → nothing logged', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { target, loads, fenceLoads } = fakeTarget()
    const stop = startAirportBuildingTyping('KSFO', false, target)
    loads.get('KSFO')?.resolve(LOOKUP)
    await flush()
    stop()

    fenceLoads[0]?.reject(new Error('HTTP 500'))
    await flush()

    expect(errorLog).not.toHaveBeenCalled()
  })

  it('a second airport calls loadFences again', () => {
    const { target } = fakeTarget()
    const stopFirst = startAirportBuildingTyping('KSFO', false, target)
    stopFirst()
    startAirportBuildingTyping('KOAK', false, target)

    expect(target.loadFences).toHaveBeenCalledTimes(2)
  })
})

describe('fenceArea', () => {
  /** Fence answers: KSFO holds positions with lon < 0, KOAK those with lon > 10. */
  const fences: FenceQueries = {
    fenceOf: (icao) => (icao === 'KSFO' ? (lon) => lon < 0 : icao === 'KOAK' ? (lon) => lon > 10 : null),
    containsAny: (lon) => lon < 0 || lon > 10,
  }

  it.each<[string, string, number, number, number]>([
    ['inside the selected fence → INSIDE', 'KSFO', -1, 0, FenceSide.INSIDE],
    ["inside another airport's fence → NEITHER", 'KSFO', 11, 0, FenceSide.NEITHER],
    ['outside every fence → OUTSIDE', 'KSFO', 5, 0, FenceSide.OUTSIDE],
    ['NaN longitude → NEITHER', 'KSFO', Number.NaN, 0, FenceSide.NEITHER],
    ['NaN latitude → NEITHER', 'KSFO', 5, Number.NaN, FenceSide.NEITHER],
  ])('%s', (_name, icao, lon, lat, expected) => {
    expect(fenceArea(fences, icao)?.(lon, lat)).toBe(expected)
  })

  it('null for an airport without a boundary', () => {
    expect(fenceArea(fences, 'KXXX')).toBeNull()
  })

  it('fenceOf is called once for 1,000 places', () => {
    const fenceOf = vi.fn(fences.fenceOf)
    const area = fenceArea({ ...fences, fenceOf }, 'KSFO')

    for (let i = 0; i < 1000; i++) area?.(i - 500, 0)

    expect(fenceOf).toHaveBeenCalledTimes(1)
  })
})
