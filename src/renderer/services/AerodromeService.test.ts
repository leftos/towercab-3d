import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AerodromeBoundary, AerodromeData, AerodromeRing } from '@/types/aerodromes'
import { AerodromeService, aerodromeService, pointInBoundary } from './AerodromeService'

/** A closed axis-aligned ring, counter-clockwise, as the data file holds it: [lon, lat] pairs. */
function square(west: number, south: number, east: number, north: number): AerodromeRing {
  return [
    [west, south],
    [east, south],
    [east, north],
    [west, north],
    [west, south],
  ]
}

const AIRPORT = square(0, 0, 10, 10)

/** A reply holding one airport whose boundary is `AIRPORT`. */
const DATA: AerodromeData = {
  _meta: { generator: 'test', licence: 'test', source: 'test' },
  airports: { KSFO: { polygons: [{ outer: AIRPORT }] } },
}

function jsonReply(): Response {
  return new Response(JSON.stringify(DATA), { status: 200 })
}

/** Makes the service take the remote path, with `fetch` answering from `fetchSpy`. */
function stubRemote(fetchSpy: ReturnType<typeof vi.fn<typeof fetch>>): void {
  vi.stubGlobal('window', {})
  vi.stubGlobal('fetch', fetchSpy)
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('aerodrome boundaries', () => {
  it('inside an outer ring', () => {
    expect(pointInBoundary({ polygons: [{ outer: AIRPORT }] }, 5, 5)).toBe(true)
  })

  it('outside every ring', () => {
    expect(pointInBoundary({ polygons: [{ outer: AIRPORT }] }, 15, 5)).toBe(false)
    expect(pointInBoundary({ polygons: [{ outer: AIRPORT }] }, -1, -1)).toBe(false)
  })

  it('inside a hole is outside', () => {
    const boundary: AerodromeBoundary = { polygons: [{ outer: AIRPORT, holes: [square(4, 4, 6, 6)] }] }
    expect(pointInBoundary(boundary, 5, 5)).toBe(false)
    expect(pointInBoundary(boundary, 2, 2)).toBe(true)
  })

  it('a second outer ring counts', () => {
    const boundary: AerodromeBoundary = { polygons: [{ outer: AIRPORT }, { outer: square(20, 20, 30, 30) }] }
    expect(pointInBoundary(boundary, 25, 25)).toBe(true)
    expect(pointInBoundary(boundary, 15, 15)).toBe(false)
  })

  it("an island inside another polygon's hole is inside", () => {
    const boundary: AerodromeBoundary = {
      polygons: [{ outer: AIRPORT, holes: [square(4, 4, 6, 6)] }, { outer: square(4.5, 4.5, 5.5, 5.5) }],
    }
    expect(pointInBoundary(boundary, 5, 5)).toBe(true)
    expect(pointInBoundary(boundary, 4.2, 4.2)).toBe(false)
    expect(pointInBoundary(boundary, 1, 1)).toBe(true)
  })

  it('a ring inside another ring with no hole is inside', () => {
    const boundary: AerodromeBoundary = { polygons: [{ outer: AIRPORT }, { outer: square(4, 4, 6, 6) }] }
    expect(pointInBoundary(boundary, 5, 5)).toBe(true)
    expect(pointInBoundary(boundary, 1, 1)).toBe(true)
  })

  it('an airport with no boundary is false', () => {
    expect(aerodromeService.contains('KXXX', 5, 5)).toBe(false)
  })
})

describe('AerodromeService load and contains', () => {
  it('answers from the loaded boundaries, by upper-cased ICAO code', async () => {
    stubRemote(vi.fn<typeof fetch>(async () => jsonReply()))
    const service = new AerodromeService()

    await service.load()

    expect(service.contains('ksfo', 5, 5)).toBe(true)
    expect(service.contains('KSFO', 15, 5)).toBe(false)
    expect(service.contains('KXXX', 5, 5)).toBe(false)
  })

  it('containsAny: inside any loaded boundary, false outside all of them', async () => {
    const twoAirports: AerodromeData = {
      ...DATA,
      airports: { KSFO: { polygons: [{ outer: AIRPORT }] }, KOAK: { polygons: [{ outer: square(20, 20, 30, 30) }] } },
    }
    stubRemote(vi.fn<typeof fetch>(async () => new Response(JSON.stringify(twoAirports), { status: 200 })))
    const service = new AerodromeService()

    await service.load()

    expect(service.containsAny(5, 5)).toBe(true)
    expect(service.containsAny(25, 25)).toBe(true)
    expect(service.containsAny(15, 15)).toBe(false)
  })

  it('containsAny and hasBoundary are false before the boundaries load', () => {
    const service = new AerodromeService()

    expect(service.containsAny(5, 5)).toBe(false)
    expect(service.hasBoundary('KSFO')).toBe(false)
  })

  it('hasBoundary: true for a loaded airport by upper-cased ICAO code, false for one without', async () => {
    stubRemote(vi.fn<typeof fetch>(async () => jsonReply()))
    const service = new AerodromeService()

    await service.load()

    expect(service.hasBoundary('ksfo')).toBe(true)
    expect(service.hasBoundary('KXXX')).toBe(false)
  })

  it('a point inside the bounding box but outside an L-shaped ring is outside', async () => {
    const lShape: AerodromeRing = [
      [0, 0],
      [10, 0],
      [10, 2],
      [2, 2],
      [2, 10],
      [0, 10],
      [0, 0],
    ]
    const data: AerodromeData = { ...DATA, airports: { KSFO: { polygons: [{ outer: lShape }] } } }
    stubRemote(vi.fn<typeof fetch>(async () => new Response(JSON.stringify(data), { status: 200 })))
    const service = new AerodromeService()

    await service.load()

    expect(service.contains('KSFO', 5, 5)).toBe(false)
    expect(service.containsAny(5, 5)).toBe(false)
    expect(service.contains('KSFO', 1, 5)).toBe(true)
    expect(service.contains('KSFO', 11, 1)).toBe(false)
  })

  it('fetches once for two concurrent loads', async () => {
    const fetchSpy = vi.fn<typeof fetch>(async () => jsonReply())
    stubRemote(fetchSpy)
    const service = new AerodromeService()

    await Promise.all([service.load(), service.load()])

    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it('rejects and logs a failed load, and the next load fetches again', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchSpy = vi.fn<typeof fetch>()
    fetchSpy.mockResolvedValueOnce(new Response('boom', { status: 500, statusText: 'Server error' }))
    fetchSpy.mockResolvedValueOnce(jsonReply())
    stubRemote(fetchSpy)
    const service = new AerodromeService()

    await expect(service.load()).rejects.toThrow('HTTP 500')
    expect(errorLog).toHaveBeenCalled()
    expect(service.contains('KSFO', 5, 5)).toBe(false)

    await service.load()

    expect(fetchSpy).toHaveBeenCalledTimes(2)
    expect(service.contains('KSFO', 5, 5)).toBe(true)
  })
})
