import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AerodromeBoundary, AerodromeData, AerodromeRing } from '@/types'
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

/** A service loaded from a reply holding `data`. */
async function loaded(data: AerodromeData): Promise<AerodromeService> {
  stubRemote(vi.fn<typeof fetch>(async () => new Response(JSON.stringify(data), { status: 200 })))
  const service = new AerodromeService()
  await service.load()
  return service
}

/** A service loaded with `data` as the parsed object, so counting rings reach it unchanged. */
async function loadedAsIs(data: AerodromeData): Promise<AerodromeService> {
  vi.stubGlobal('window', {})
  const reply = { ok: true, json: async () => data } as unknown as Response
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async () => reply),
  )
  const service = new AerodromeService()
  await service.load()
  return service
}

/** A ring array that counts its reads, to tell whether an inside test touched a boundary. */
interface CountedRing {
  ring: AerodromeRing
  reads(): number
  reset(): void
}

function countingRing(ring: AerodromeRing): CountedRing {
  let reads = 0
  const proxy = new Proxy(ring, {
    get(target, property, receiver) {
      if (typeof property === 'string') reads++
      return Reflect.get(target, property, receiver)
    },
  })
  return {
    ring: proxy,
    reads: () => reads,
    reset: () => {
      reads = 0
    },
  }
}

/** How many counted rings were read, one per inside test that reached a ring. */
function touchedRings(rings: readonly CountedRing[]): number {
  return rings.filter((entry) => entry.reads() > 0).length
}

/** Reads the shipped aerodromes file without pulling Node's globals into the web type check. */
async function readShippedAerodromes(): Promise<{ text: string; data: AerodromeData }> {
  const fs = (await import(`node:${'fs'}`)) as { readFileSync(path: URL): Uint8Array }
  const zlib = (await import(`node:${'zlib'}`)) as { gunzipSync(data: Uint8Array): Uint8Array }
  const file = new URL('../../../src-tauri/resources/aerodromes.json.gz', import.meta.url)
  const text = new TextDecoder().decode(zlib.gunzipSync(fs.readFileSync(file)))
  return { text, data: JSON.parse(text) as AerodromeData }
}

/** The shipped aerodromes file and its parsed data, read at the file's top level. */
const SHIPPED_AERODROMES = await readShippedAerodromes()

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

  it('fenceOf is null for an airport with no boundary', () => {
    expect(aerodromeService.fenceOf('KXXX')).toBeNull()
  })
})

describe('AerodromeService load and fenceOf', () => {
  it('answers from the loaded boundaries, by upper-cased ICAO code', async () => {
    stubRemote(vi.fn<typeof fetch>(async () => jsonReply()))
    const service = new AerodromeService()

    await service.load()

    expect(service.fenceOf('ksfo')?.(5, 5)).toBe(true)
    expect(service.fenceOf('KSFO')?.(15, 5)).toBe(false)
    expect(service.fenceOf('KXXX')).toBeNull()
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

  it('containsAny is false and fenceOf is null before the boundaries load', () => {
    const service = new AerodromeService()

    expect(service.containsAny(5, 5)).toBe(false)
    expect(service.fenceOf('KSFO')).toBeNull()
  })

  it('fenceOf: a test for a loaded airport by upper-cased ICAO code, null for one without', async () => {
    stubRemote(vi.fn<typeof fetch>(async () => jsonReply()))
    const service = new AerodromeService()

    await service.load()

    expect(service.fenceOf('ksfo')).not.toBeNull()
    expect(service.fenceOf('KXXX')).toBeNull()
  })

  it('fenceOf: a position inside a hole is outside', async () => {
    const data: AerodromeData = {
      ...DATA,
      airports: { KSFO: { polygons: [{ outer: AIRPORT, holes: [square(4, 4, 6, 6)] }] } },
    }
    stubRemote(vi.fn<typeof fetch>(async () => new Response(JSON.stringify(data), { status: 200 })))
    const service = new AerodromeService()

    await service.load()
    const fence = service.fenceOf('KSFO')

    expect(fence?.(5, 5)).toBe(false)
    expect(fence?.(2, 2)).toBe(true)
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
    const fence = service.fenceOf('KSFO')

    expect(fence?.(5, 5)).toBe(false)
    expect(service.containsAny(5, 5)).toBe(false)
    expect(fence?.(1, 5)).toBe(true)
    expect(fence?.(11, 1)).toBe(false)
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
    expect(service.fenceOf('KSFO')).toBeNull()

    await service.load()

    expect(fetchSpy).toHaveBeenCalledTimes(2)
    expect(service.fenceOf('KSFO')?.(5, 5)).toBe(true)
  })
})

describe('AerodromeService containsAny cell index', () => {
  it('matches the walk over every boundary on the shipped aerodromes', async () => {
    const { text, data } = SHIPPED_AERODROMES
    stubRemote(vi.fn<typeof fetch>(async () => new Response(text, { status: 200 })))
    const service = new AerodromeService()
    await service.load()

    const boundaries = Object.values(data.airports)
    const boxes = new WeakMap<AerodromeBoundary, readonly [number, number, number, number]>()
    const boxOf = (boundary: AerodromeBoundary) => {
      let box = boxes.get(boundary)
      if (box === undefined) {
        let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity]
        for (const polygon of boundary.polygons) {
          for (const [lon, lat] of polygon.outer) {
            west = Math.min(west, lon)
            east = Math.max(east, lon)
            south = Math.min(south, lat)
            north = Math.max(north, lat)
          }
        }
        box = [west, south, east, north]
        boxes.set(boundary, box)
      }
      return box
    }
    const walkContainsAny = (lon: number, lat: number) =>
      boundaries.some((boundary) => {
        const [west, south, east, north] = boxOf(boundary)
        return lon >= west && lon <= east && lat >= south && lat <= north && pointInBoundary(boundary, lon, lat)
      })

    const places: [number, number][] = []
    for (const boundary of boundaries) {
      const [west, south, east, north] = boxOf(boundary)
      const midLon = (west + east) / 2
      const midLat = (south + north) / 2
      places.push([midLon, midLat], [west, south], [east, south], [east, north], [west, north])
    }
    const [ksfoWest, ksfoSouth, ksfoEast, ksfoNorth] = boxOf(data.airports.KSFO)
    const margin = 0.25
    const west = ksfoWest - margin
    const south = ksfoSouth - margin
    const east = ksfoEast + margin
    const north = ksfoNorth + margin
    let state = 0x2f6e2b1
    const next = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      return state / 0x100000000
    }
    for (let i = 0; i < 20000; i++) {
      places.push([west + next() * (east - west), south + next() * (north - south)])
    }

    let mismatches = 0
    let inside = 0
    for (const [lon, lat] of places) {
      const expected = walkContainsAny(lon, lat)
      if (expected) inside++
      if (service.containsAny(lon, lat) !== expected) mismatches++
    }

    expect(mismatches).toBe(0)
    expect(inside).toBeGreaterThan(0)
  })

  it('a boundary spanning two cells in each direction is found from every cell it touches', async () => {
    const service = await loaded({ ...DATA, airports: { KX: { polygons: [{ outer: square(9.5, 9.5, 10.5, 10.5) }] } } })

    expect(service.containsAny(9.6, 9.6)).toBe(true)
    expect(service.containsAny(10.4, 10.4)).toBe(true)
    expect(service.containsAny(10.4, 9.6)).toBe(true)
    expect(service.containsAny(9.6, 10.4)).toBe(true)
    expect(service.containsAny(9.1, 9.1)).toBe(false)
  })

  it('a place exactly on a whole degree that is a box edge is tested against the boundary', async () => {
    const boundary: AerodromeBoundary = { polygons: [{ outer: square(10, 10, 11, 11) }] }
    const service = await loaded({ ...DATA, airports: { KX: boundary } })

    expect(service.containsAny(10, 10.5)).toBe(true)
    expect(service.containsAny(10.5, 10)).toBe(true)
    expect(service.containsAny(11, 10.5)).toBe(pointInBoundary(boundary, 11, 10.5))
    expect(service.containsAny(10.5, 11)).toBe(pointInBoundary(boundary, 10.5, 11))
  })

  it('finds boundaries at negative and positive longitudes', async () => {
    const service = await loaded({
      ...DATA,
      airports: {
        KWEST: { polygons: [{ outer: square(-122.4, 37.6, -122.3, 37.7) }] },
        KEAST: { polygons: [{ outer: square(139.6, 35.6, 139.8, 35.8) }] },
      },
    })

    expect(service.containsAny(-122.35, 37.65)).toBe(true)
    expect(service.containsAny(139.7, 35.7)).toBe(true)
    expect(service.containsAny(-122.2, 37.65)).toBe(false)
    expect(service.containsAny(139.5, 35.7)).toBe(false)
  })

  it('two overlapping boundaries in one cell are both found', async () => {
    const service = await loaded({
      ...DATA,
      airports: {
        KA: { polygons: [{ outer: square(10, 10, 10.6, 10.6) }] },
        KB: { polygons: [{ outer: square(10.4, 10.4, 10.9, 10.9) }] },
      },
    })

    expect(service.containsAny(10.2, 10.2)).toBe(true)
    expect(service.containsAny(10.5, 10.5)).toBe(true)
    expect(service.containsAny(10.8, 10.8)).toBe(true)
    expect(service.containsAny(10.1, 10.8)).toBe(false)
  })

  it('a place in a cell with a boundary but outside it is false', async () => {
    const service = await loaded({ ...DATA, airports: { KX: { polygons: [{ outer: square(10, 10, 10.5, 10.5) }] } } })

    expect(service.containsAny(10.8, 10.8)).toBe(false)
  })

  it('NaN is false', async () => {
    const service = await loaded(DATA)

    expect(service.containsAny(Number.NaN, 5)).toBe(false)
    expect(service.containsAny(5, Number.NaN)).toBe(false)
  })

  it('tests only the boundaries of the place cell', async () => {
    const near = countingRing(square(10.1, 10.1, 10.2, 10.2))
    const far = countingRing(square(40.1, 40.1, 40.2, 40.2))
    const data: AerodromeData = {
      _meta: DATA._meta,
      airports: {
        KNEAR: { polygons: [{ outer: near.ring }] },
        KFAR: { polygons: [{ outer: far.ring }] },
      },
    }
    const service = await loadedAsIs(data)
    service.containsAny(20.5, 20.5)
    near.reset()
    far.reset()

    expect(service.containsAny(20.5, 20.5)).toBe(false)
    expect(touchedRings([near, far])).toBe(0)

    near.reset()
    far.reset()
    expect(service.containsAny(10.15, 10.15)).toBe(true)
    expect(touchedRings([near, far])).toBeLessThanOrEqual(1)
    expect(near.reads()).toBeGreaterThan(0)
    expect(far.reads()).toBe(0)
  })

  it('another load replaces the index', async () => {
    stubRemote(vi.fn<typeof fetch>(async () => jsonReply()))
    const service = new AerodromeService()
    await service.load()
    expect(service.containsAny(5, 5)).toBe(true)

    const next: AerodromeData = {
      ...DATA,
      airports: { KOAK: { polygons: [{ outer: square(20, 20, 30, 30) }] } },
    }
    stubRemote(vi.fn<typeof fetch>(async () => new Response(JSON.stringify(next), { status: 200 })))
    ;(service as unknown as { data: AerodromeData | null }).data = null
    await service.load()

    expect(service.containsAny(5, 5)).toBe(false)
    expect(service.containsAny(25, 25)).toBe(true)
  })
})
