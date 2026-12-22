import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BuildingTypeAirportFile, BuildingTypeIndexFile } from '@/types/buildingTypes'
import { BuildingTypeService } from './BuildingTypeService'

const INDEX: BuildingTypeIndexFile = {
  _meta: { licence: 'test' },
  airports: ['KJFK', 'KSFO'],
  attribution: [],
}

const KSFO: BuildingTypeAirportFile = {
  _meta: { licence: 'test' },
  hints: [{ aeroway: 'terminal', building: 'transportation' }, { amenity: 'fire_station' }],
  elements: { r15730419: 0, w24294330: 1, w7: 1 },
}

const KJFK: BuildingTypeAirportFile = {
  _meta: { licence: 'test' },
  hints: [{ building: 'house' }],
  elements: { w1: 0 },
}

function jsonReply(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200 })
}

/** A fetch answering the index and the two airport files by path, every call recorded. */
function filesFetch(files: Record<string, unknown> = {}) {
  const all: Record<string, unknown> = {
    './building-types/index.json': INDEX,
    './building-types/KSFO.json': KSFO,
    './building-types/KJFK.json': KJFK,
    ...files,
  }
  return vi.fn<typeof fetch>(async (input) => {
    const url = String(input)
    return url in all ? jsonReply(all[url]) : new Response('missing', { status: 404, statusText: 'Not Found' })
  })
}

function calledUrls(spy: ReturnType<typeof filesFetch>): string[] {
  return spy.mock.calls.map(([input]) => String(input))
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('BuildingTypeService', () => {
  it('loads the index once and resolves frozen hints by element key', async () => {
    const fetchSpy = filesFetch()
    vi.stubGlobal('fetch', fetchSpy)
    const service = new BuildingTypeService()

    const [ksfo, again, kjfk] = await Promise.all([service.load('ksfo'), service.load('KSFO'), service.load('KJFK')])

    expect(calledUrls(fetchSpy).filter((url) => url.endsWith('index.json'))).toHaveLength(1)
    expect(calledUrls(fetchSpy).filter((url) => url.endsWith('KSFO.json'))).toHaveLength(1)
    expect(again).toBe(ksfo)
    expect(ksfo?.get('r15730419')).toEqual({ aeroway: 'terminal', building: 'transportation' })
    expect(ksfo?.get('w24294330')).toEqual({ amenity: 'fire_station' })
    expect(ksfo?.get('w7')).toBe(ksfo?.get('w24294330'))
    expect(Object.isFrozen(ksfo?.get('w7'))).toBe(true)
    expect(ksfo?.get('r7')).toBeUndefined()
    expect(kjfk?.get('w1')).toEqual({ building: 'house' })
  })

  it('resolves null with no airport fetch for an ICAO not in the index', async () => {
    const fetchSpy = filesFetch()
    vi.stubGlobal('fetch', fetchSpy)
    const service = new BuildingTypeService()

    await expect(service.load('KOAK')).resolves.toBeNull()

    expect(calledUrls(fetchSpy)).toEqual(['./building-types/index.json'])
  })

  it('rejects and logs a failed load, and the next call fetches again', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    const working = filesFetch()
    const fetchSpy = vi.fn<typeof fetch>(working)
    fetchSpy.mockResolvedValueOnce(new Response('boom', { status: 500, statusText: 'Server error' }))
    vi.stubGlobal('fetch', fetchSpy)
    const service = new BuildingTypeService()

    await expect(service.load('KSFO')).rejects.toThrow('HTTP 500')
    expect(errorLog).toHaveBeenCalled()

    const lookup = await service.load('KSFO')

    expect(lookup?.get('r15730419')).toEqual({ aeroway: 'terminal', building: 'transportation' })
    expect(calledUrls(fetchSpy).filter((url) => url.endsWith('index.json'))).toHaveLength(2)
  })

  it('an airport file that fails once loads on the next call', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const working = filesFetch()
    let failedOnce = false
    const fetchSpy = vi.fn<typeof fetch>(async (input, init) => {
      if (String(input).endsWith('KSFO.json') && !failedOnce) {
        failedOnce = true
        return new Response('boom', { status: 500, statusText: 'Server error' })
      }
      return working(input, init)
    })
    vi.stubGlobal('fetch', fetchSpy)
    const service = new BuildingTypeService()

    await expect(service.load('KSFO')).rejects.toThrow('KSFO')
    const lookup = await service.load('KSFO')

    expect(lookup?.get('r15730419')).toEqual({ aeroway: 'terminal', building: 'transportation' })
    expect(calledUrls(fetchSpy).filter((url) => url.endsWith('KSFO.json'))).toHaveLength(2)
  })

  it('rejects a malformed index naming index.json', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal(
      'fetch',
      filesFetch({ './building-types/index.json': { _meta: {}, airports: 'KSFO', attribution: [] } }),
    )
    const service = new BuildingTypeService()

    await expect(service.load('KSFO')).rejects.toThrow('index.json')
  })

  it('rejects a cut-short airport file with the ICAO in the message', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const working = filesFetch()
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) =>
        String(input).endsWith('KSFO.json') ? new Response('{"hints": [{"buil', { status: 200 }) : working(input, init),
      ),
    )
    const service = new BuildingTypeService()

    const error = await service.load('KSFO').catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toContain('KSFO')
    expect((error as Error).cause).toBeInstanceOf(SyntaxError)
  })

  it('rejects a missing airport file (404) with the ICAO in the message', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const working = filesFetch()
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) =>
        String(input).endsWith('KSFO.json')
          ? new Response('missing', { status: 404, statusText: 'Not Found' })
          : working(input, init),
      ),
    )
    const service = new BuildingTypeService()

    await expect(service.load('KSFO')).rejects.toThrow(/KSFO.*HTTP 404/)
  })

  it('rejects a failed index fetch naming index.json', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () => new Response('boom', { status: 500, statusText: 'Server error' })),
    )
    const service = new BuildingTypeService()

    await expect(service.load('KSFO')).rejects.toThrow(/index\.json.*HTTP 500/)
  })

  it.each<[string, unknown]>([
    ['not an object', [1, 2]],
    ['no hints table', { _meta: {}, elements: { w1: 0 } }],
    ['an index past the hints table', { _meta: {}, hints: [{ building: 'house' }], elements: { w1: 1 } }],
    ['a hint value that is not a string', { _meta: {}, hints: [{ 'building:levels': 5 }], elements: { w1: 0 } }],
  ])('rejects a malformed file (%s) with the ICAO in the message', async (_name, body) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', filesFetch({ './building-types/KSFO.json': body }))
    const service = new BuildingTypeService()

    await expect(service.load('KSFO')).rejects.toThrow('KSFO')
  })

  it('loadAttribution returns the index attribution lines with no airport fetch', async () => {
    const lines = [
      'Data from Meta. Available under CDLA Permissive 2.0.',
      'Data from AllThePlaces. Available under CC0 1.0.',
    ]
    const fetchSpy = filesFetch({ './building-types/index.json': { ...INDEX, attribution: lines } })
    vi.stubGlobal('fetch', fetchSpy)
    const service = new BuildingTypeService()

    await expect(service.loadAttribution()).resolves.toEqual(lines)

    expect(calledUrls(fetchSpy)).toEqual(['./building-types/index.json'])
  })

  it('load and loadAttribution together fetch index.json once', async () => {
    const lines = ['Data from Meta. Available under CDLA Permissive 2.0.']
    const fetchSpy = filesFetch({ './building-types/index.json': { ...INDEX, attribution: lines } })
    vi.stubGlobal('fetch', fetchSpy)
    const service = new BuildingTypeService()

    const [lookup, loaded] = await Promise.all([service.load('KSFO'), service.loadAttribution()])
    const again = await service.loadAttribution()

    expect(calledUrls(fetchSpy).filter((url) => url.endsWith('index.json'))).toHaveLength(1)
    expect(lookup?.get('r15730419')).toEqual({ aeroway: 'terminal', building: 'transportation' })
    expect(loaded).toEqual(lines)
    expect(again).toEqual(lines)
  })

  it('rejects and logs a failed attribution load, and the next call fetches again', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    const working = filesFetch()
    const fetchSpy = vi.fn<typeof fetch>(working)
    fetchSpy.mockResolvedValueOnce(new Response('boom', { status: 500, statusText: 'Server error' }))
    vi.stubGlobal('fetch', fetchSpy)
    const service = new BuildingTypeService()

    await expect(service.loadAttribution()).rejects.toThrow('HTTP 500')
    expect(errorLog).toHaveBeenCalled()

    await expect(service.loadAttribution()).resolves.toEqual([])
    expect(calledUrls(fetchSpy).filter((url) => url.endsWith('index.json'))).toHaveLength(2)
  })

  it('an empty attribution list gives an empty list', async () => {
    vi.stubGlobal('fetch', filesFetch())
    const service = new BuildingTypeService()

    await expect(service.loadAttribution()).resolves.toEqual([])
  })

  it.each<[string, unknown]>([
    ['missing', undefined],
    ['null', null],
    ['a string', 'Data from Meta.'],
    ['a non-string entry', [1]],
  ])('rejects attribution that is %s with the named message', async (_name, attribution) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const body = { _meta: { licence: 'test' }, airports: ['KJFK'], attribution }
    vi.stubGlobal('fetch', filesFetch({ './building-types/index.json': body }))
    const service = new BuildingTypeService()

    await expect(service.loadAttribution()).rejects.toThrow(
      '[BuildingTypeService] Malformed building-types/index.json: no attribution list',
    )
  })
})
